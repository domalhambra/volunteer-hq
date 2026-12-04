import { and, eq, getTableColumns, getTableName, gte, isNotNull, isNull, lt, lte, or } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { writesWorkbook } from '../app/mode';
import { ServiceAccountConfigError } from '../mirror/fetch';
import { norm } from '../../workbook/keys';
import { parseDate } from '../../workbook/cells';
import { ID_HEADER } from '../../workbook/shape';
import { dateWords, timeWords } from '../../schedule/dates';
import { appendRow, writeRow, type Cells, type SheetOptions, type WriteResult } from './sheets';

/** Give up after this many failed tries. */
export const MAX_TRIES = 5;
/** A drain that takes a write holds it this long, longer than one call's timeout, so no other drain sends it meanwhile. */
const LEASE_MS = 2 * 60_000;
/** Minutes before the next try after `tries` failures: 1, 2, 4, 8. */
const backoffMs = (tries: number) => 2 ** (tries - 1) * 60_000;

export type Writer = { writeRow: typeof writeRow; appendRow: typeof appendRow };

/** The writer a scheduled run uses, with its Google options (token, fetch). */
export const writerFor = (opts: SheetOptions = {}): Writer => ({
	writeRow: (w, t, i, c, o = {}) => writeRow(w, t, i, c, { ...opts, ...o }),
	appendRow: (w, t, i, c, o = {}) => appendRow(w, t, i, c, { ...opts, ...o })
});

/** The mirrored table each writable tab's rows live in. */
const TABLE_FOR_TAB = {
	Shifts: schema.booking,
	People: schema.person,
	Locations: schema.place,
	Events: schema.event,
	Availability: schema.availability
} as const;
type TabTable = (typeof TABLE_FOR_TAB)[keyof typeof TABLE_FOR_TAB];
const tableFor = (tab: string): TabTable | undefined => TABLE_FOR_TAB[tab as keyof typeof TABLE_FOR_TAB];

async function groupOf(db: Db, orgId: string) {
	// `org` has no org_id, so it is read by its id.
	const [group] = await db
		.select({ mode: schema.org.mode, workbookId: schema.org.workbook_id, lastMatchedAt: schema.org.last_matched_at })
		.from(schema.org)
		.where(eq(schema.org.id, orgId));
	return group;
}

/**
 * The cells that say which row a write is for, per tab. An update checks they
 * still read as the app last saw them, so an ID that moved to another row (a
 * sort of part of the columns) or a row retyped by hand is held, not written.
 */
const IDENTITY: Record<string, readonly string[]> = { Shifts: ['Date', 'Location', 'Start', 'Volunteer'] };

const cellText = (v: unknown) => (v === null || v === undefined ? '' : String(v));

/**
 * The identity cells of one row as the app last saw them: the last good read's
 * copy of the row, then each cell the app wrote or queued for it since that
 * read began, oldest first. Held and given-up writes never landed, so they are
 * left out. A cell known from neither is not checked.
 */
async function identityOf(t: Db, orgId: string, tab: string, sheetId: string): Promise<Cells> {
	const headers = IDENTITY[tab];
	if (!headers) return {};
	const scoped = forOrg(t, orgId);
	const out: Cells = {};
	const runs = (await scoped.select(schema.import_run, eq(schema.import_run.ok, true))).sort(
		(a, b) => b.started_at.getTime() - a.started_at.getTime()
	);
	const latest = runs[0];
	const columns = latest?.columns?.[tab];
	const idCol = columns ? columnOf(columns, ID_HEADER) : undefined;
	if (latest && columns && idCol !== undefined) {
		const rows = await scoped.select(schema.import_row, and(eq(schema.import_row.run_id, latest.id), eq(schema.import_row.tab, tab)));
		const row = rows.find((r) => textOf(r.cells[idCol]) === sheetId);
		if (row)
			for (const h of headers) {
				const col = columnOf(columns, h);
				if (col !== undefined) out[h] = cellText(row.cells[col]);
			}
	}
	const sw = schema.sheet_write;
	const since = latest?.started_at;
	const later = await scoped.select(
		sw,
		and(
			eq(sw.tab, tab),
			eq(sw.sheet_id, sheetId),
			isNull(sw.held_at),
			isNull(sw.given_up_at),
			since ? or(isNull(sw.written_at), gte(sw.written_at, since)) : undefined
		)
	);
	later.sort((a, b) => a.created_at.getTime() - b.created_at.getTime());
	for (const w of later) for (const h of headers) if (h in w.cells) out[h] = w.cells[h];
	return out;
}

/**
 * A booking in words, for the Problems line of a write that did not land: the
 * person's name, the place or event, the date and the times. Null when the
 * person or the shift is not known.
 */
async function bookingAbout(t: Db, orgId: string, record: Record<string, unknown>): Promise<string | null> {
	const scoped = forOrg(t, orgId);
	const [person] = await scoped.select(schema.person, eq(schema.person.source_key, String(record.person_key ?? '')));
	const [shift] = await scoped.select(schema.shift, eq(schema.shift.source_key, String(record.shift_key ?? '')));
	if (!person || !shift) return null;
	const [where] = shift.place_key
		? (await scoped.select(schema.place, eq(schema.place.source_key, shift.place_key))).map((p) => p.name)
		: (await scoped.select(schema.event, eq(schema.event.source_key, shift.event_key ?? ''))).map((e) => e.event);
	const who = person.name?.trim() || person.email || 'Someone';
	return `${who} at ${where ?? 'a place not on the schedule'}, ${dateWords(shift.date)}, ${timeWords(shift.start_time, shift.end_time)}`;
}

/**
 * Queues one change for the workbook, in the caller's transaction. Does nothing
 * for a group that does not write its workbook. Keeps the app's copy of the
 * record as it is now, so a read that lands before the write keeps it. An update
 * also expects the row's identity cells as the app last saw them (`identityOf`);
 * the caller's own `expect` wins where both name a cell. The caller drains after
 * its transaction commits.
 */
export async function queueWrite(
	t: Db,
	orgId: string,
	w: { tab: string; sheetId: string; kind: 'update' | 'append'; cells: Cells; recordKey: string; expect?: Cells }
): Promise<void> {
	const group = await groupOf(t, orgId);
	if (!group || !writesWorkbook(group.mode)) return;
	const table = tableFor(w.tab);
	const [row] = table ? await forOrg(t, orgId).select(table, eq(table.source_key, w.recordKey)) : [];
	const record = row ? (Object.fromEntries(Object.entries(row).filter(([k]) => k !== 'org_id')) as Record<string, unknown>) : null;
	const about = record && table === schema.booking ? await bookingAbout(t, orgId, record) : null;
	const expect = w.kind === 'update' ? { ...(await identityOf(t, orgId, w.tab, w.sheetId)), ...(w.expect ?? {}) } : (w.expect ?? {});
	await forOrg(t, orgId).insert(schema.sheet_write, {
		tab: w.tab,
		sheet_id: w.sheetId,
		kind: w.kind,
		cells: w.cells,
		expect: Object.keys(expect).length > 0 ? expect : null,
		about,
		record_key: w.recordKey,
		record,
		created_at: new Date(),
		next_try_at: null
	});
}

const pending = () =>
	and(isNull(schema.sheet_write.written_at), isNull(schema.sheet_write.given_up_at), isNull(schema.sheet_write.held_at));

/** A drain holds the group this long at most. Longer than any function may run, so a stopped one lets go. */
const DRAIN_LEASE_MS = 2 * 60_000;
/** Writes one drain sends at most, so a run ends well inside a function's time limit. The rest go on the next. */
export const MAX_PER_DRAIN = 5;

/**
 * Sends the writes that are due, oldest first, at most `MAX_PER_DRAIN`. A write
 * that lands is marked written. One answered `changed` (the row moved on in the
 * sheet) or `duplicate` (two rows carry its ID) is held, not retried, and listed
 * for an organizer. Any other failure is tried again after 1, 2, 4 and 8
 * minutes, and after 5 tries is given up and listed as "Not written to the
 * workbook". An append that may have landed before is found by its ID
 * (`appendRow`), so a retry never adds the row twice.
 *
 * No database transaction is held across a call to Google: each outcome is
 * saved as soon as it is known. A run stopped after Google took a write but
 * before it was saved leaves the write leased, not lost; its next try finds the
 * cells already there (`writeRow`) and marks it written. One drain runs at a
 * time per group, so two adds never pick the same free row: a drain takes the
 * group's lease (`org.drain_until`) or, while another holds it, returns at once,
 * so a volunteer's request never waits on another drain. The minute check sends
 * what is left. Does nothing for a group that does not write its workbook. `now`
 * is when the drain began and times the backoff; `clock` is read after a write
 * lands and dates it. Logs ids, tabs and reasons, never a cell.
 */
export async function drainWrites(
	db: Db,
	orgId: string,
	now: Date,
	writer: Writer = { writeRow, appendRow },
	clock: () => Date = () => new Date()
): Promise<{ written: number; failed: number }> {
	const group = await groupOf(db, orgId);
	if (!group || !writesWorkbook(group.mode) || !group.workbookId) return { written: 0, failed: 0 };
	const lease = await db
		.update(schema.org)
		.set({ drain_until: new Date(now.getTime() + DRAIN_LEASE_MS) })
		.where(and(eq(schema.org.id, orgId), or(isNull(schema.org.drain_until), lte(schema.org.drain_until, now))))
		.returning({ id: schema.org.id });
	if (lease.length === 0) return { written: 0, failed: 0 };
	try {
		return await drainLeased(db, orgId, group.workbookId, now, writer, clock);
	} finally {
		await db.update(schema.org).set({ drain_until: null }).where(eq(schema.org.id, orgId));
	}
}

async function drainLeased(
	db: Db,
	orgId: string,
	workbookId: string,
	now: Date,
	writer: Writer,
	clock: () => Date
): Promise<{ written: number; failed: number }> {
	const counts = { written: 0, failed: 0 };
	const sw = schema.sheet_write;
	const due = and(pending(), or(isNull(sw.next_try_at), lte(sw.next_try_at, now)));
	const list = await forOrg(db, orgId).select(sw, due);
	list.sort((a, b) => a.created_at.getTime() - b.created_at.getTime());

	for (const w of list.slice(0, MAX_PER_DRAIN)) {
		// Take the write: only one drain moves its next try on. Saved before the
		// call, so a run stopped mid-call leaves it leased until the lease ends.
		const taken = await db
			.update(sw)
			.set({ next_try_at: new Date(now.getTime() + LEASE_MS) })
			.where(and(eq(sw.org_id, orgId), eq(sw.id, w.id), due))
			.returning({ id: sw.id });
		if (taken.length === 0) continue;

		let result: WriteResult;
		try {
			// A retry: an earlier try failed, or was taken and never recorded (`w` was
			// selected before this drain took it, so a first try has no next_try_at).
			const retried = w.tries > 0 || w.next_try_at !== null;
			result = w.kind === 'append' ? await writer.appendRow(workbookId, w.tab, w.sheet_id, w.cells, w.expect && Object.keys(w.expect).length ? { when: w.expect } : {}) : await writer.writeRow(workbookId, w.tab, w.sheet_id, w.cells, { ...(w.expect ? { expect: w.expect } : {}), ...(retried ? { retried } : {}) });
		} catch (error) {
			if (!(error instanceof ServiceAccountConfigError)) throw error;
			// Not a try: the app has no Google key. Leave every write as it was.
			await forOrg(db, orgId).update(sw, { next_try_at: w.next_try_at, last_error: 'not-configured' }, eq(sw.id, w.id));
			console.error(`write not sent: group ${orgId}, not-configured`);
			break;
		}

		if (result.ok) {
			// The time the write landed, read after the call: a read that began before it may not show it.
			await forOrg(db, orgId).update(sw, { written_at: clock(), last_error: null }, eq(sw.id, w.id));
			counts.written++;
			continue;
		}
		counts.failed++;
		if (result.why === 'changed' || result.why === 'duplicate') {
			await forOrg(db, orgId).update(sw, { held_at: now, last_error: result.why }, eq(sw.id, w.id));
			console.error(`write held: group ${orgId}, write ${w.id}, ${w.tab}, ${result.why === 'changed' ? 'the row changed' : 'two rows share the ID'}`);
			continue;
		}
		const tries = w.tries + 1;
		const givenUp = tries >= MAX_TRIES;
		await forOrg(db, orgId).update(
			sw,
			givenUp
				? { tries, last_error: result.why, given_up_at: now }
				: { tries, last_error: result.why, next_try_at: new Date(now.getTime() + backoffMs(tries)) },
			eq(sw.id, w.id)
		);
		console.error(`write failed: group ${orgId}, write ${w.id}, ${w.tab}, ${result.why}, try ${tries}${givenUp ? ', given up' : ''}`);
	}
	return counts;
}

/** Timestamp columns come back from jsonb as text. */
function revive(table: TabTable, record: Record<string, unknown>): Record<string, unknown> {
	const columns = getTableColumns(table) as Record<string, PgColumn>;
	return Object.fromEntries(
		Object.entries(record)
			.filter(([k]) => k in columns)
			.map(([k, v]) => [k, columns[k].columnType === 'PgTimestamp' && typeof v === 'string' ? new Date(v) : v])
	);
}

/**
 * After a read, in its transaction: puts back the app's copy of every record
 * with a write the read cannot show yet (not written, or written after the read
 * began). A record the read removed comes back whole, with its id; one the read
 * changed gets the app's values again, except the columns only the app writes,
 * which a read already kept. Held and given-up writes are left to the organizer.
 * Answers how many records it put back. Does nothing for a group that does not
 * write its workbook.
 */
export async function reapplyPending(t: Db, orgId: string): Promise<number> {
	const group = await groupOf(t, orgId);
	if (!group || !writesWorkbook(group.mode)) return 0;
	const sw = schema.sheet_write;
	const since = group.lastMatchedAt;
	const writes = await forOrg(t, orgId).select(
		sw,
		and(
			isNull(sw.given_up_at),
			isNull(sw.held_at),
			isNotNull(sw.record),
			since ? or(isNull(sw.written_at), gte(sw.written_at, since)) : undefined
		)
	);
	writes.sort((a, b) => a.created_at.getTime() - b.created_at.getTime());
	const scoped = forOrg(t, orgId);
	let count = 0;
	for (const w of writes) {
		const table = tableFor(w.tab);
		if (!table || !w.record) continue;
		const values = revive(table, w.record);
		const [now] = await scoped.select(table, eq(table.source_key, w.record_key));
		if (now) {
			const kept = KEPT(table);
			const set = Object.fromEntries(Object.entries(values).filter(([k]) => !['id', 'source_key', ...kept].includes(k)));
			await scoped.update(table, set as never, eq(table.source_key, w.record_key));
		} else {
			// The write's key is current (a re-key moves it); the copy's own key may be older.
			const { id, source_key: _old, ...rest } = values;
			const [sameId] = id ? await scoped.select(table, eq(table.id, String(id))) : [];
			if (sameId) {
				const kept = KEPT(table);
				const set = Object.fromEntries(Object.entries(rest).filter(([k]) => !kept.includes(k)));
				await scoped.update(table, { ...set, source_key: w.record_key } as never, eq(table.id, String(id)));
			} else {
				await scoped.insert(table, { ...rest, ...(id ? { id } : {}), source_key: w.record_key } as never);
			}
		}
		count++;
	}
	return count;
}

const KEPT = (table: TabTable) => schema.KEPT_ON_READ[getTableName(table)] ?? [];

const textOf = (v: unknown) => String(v ?? '').trim();
/**
 * A cell matches what was written when its text matches, or both read as the
 * same number, or a date written as `2026-12-10` reads as that day's serial
 * (Sheets stores a typed date as a serial number).
 */
function same(cell: unknown, written: string): boolean {
	const a = textOf(cell);
	const b = written.trim();
	if (a === b) return true;
	if (/^\d{4}-\d{2}-\d{2}$/.test(b) && typeof cell === 'number') {
		const day = parseDate(cell);
		return day.ok && day.iso === b;
	}
	return a !== '' && b !== '' && Number.isFinite(Number(a)) && Number(a) === Number(b);
}

/** The column of a header on a read tab: an exact match first, then equal under `norm`. */
function columnOf(columns: Record<string, number>, header: string): number | undefined {
	if (header in columns) return columns[header];
	const found = Object.keys(columns).find((h) => norm(h) === norm(header));
	return found === undefined ? undefined : columns[found];
}

async function parity(db: Db, orgId: string): Promise<{ tab: string; recordKey: string; column: string }[]> {
	const scoped = forOrg(db, orgId);
	const runs = (await scoped.select(schema.import_run, eq(schema.import_run.ok, true))).sort(
		(a, b) => b.started_at.getTime() - a.started_at.getTime()
	);
	const [latest, previous] = runs;
	if (!latest?.columns) return [];
	const sw = schema.sheet_write;
	const written = await scoped.select(
		sw,
		and(
			isNotNull(sw.written_at),
			lt(sw.written_at, latest.started_at),
			previous ? gte(sw.written_at, previous.started_at) : undefined
		)
	);
	written.sort((a, b) => a.written_at!.getTime() - b.written_at!.getTime());
	// The last value written to each cell since the read before.
	const cells = new Map<string, { tab: string; sheetId: string; recordKey: string; column: string; value: string }>();
	for (const w of written) {
		for (const [column, value] of Object.entries(w.cells)) {
			cells.set(`${w.tab}\n${w.sheet_id}\n${column}`, { tab: w.tab, sheetId: w.sheet_id, recordKey: w.record_key, column, value });
		}
	}
	if (cells.size === 0) return [];
	const rows = await scoped.select(schema.import_row, eq(schema.import_row.run_id, latest.id));
	const out: { tab: string; recordKey: string; column: string }[] = [];
	const missing = new Set<string>();
	for (const c of cells.values()) {
		const columns = latest.columns[c.tab];
		const idCol = columns ? columnOf(columns, ID_HEADER) : undefined;
		if (!columns || idCol === undefined) continue;
		const row = rows.find((r) => r.tab === c.tab && textOf(r.cells[idCol]) === c.sheetId);
		if (!row) {
			if (!missing.has(`${c.tab}\n${c.sheetId}`)) out.push({ tab: c.tab, recordKey: c.recordKey, column: ID_HEADER });
			missing.add(`${c.tab}\n${c.sheetId}`);
			continue;
		}
		const col = columnOf(columns, c.column);
		if (col !== undefined && !same(row.cells[col], c.value)) out.push({ tab: c.tab, recordKey: c.recordKey, column: c.column });
	}
	return out;
}

/**
 * The parity check: each cell the app wrote since the read before last, which
 * the last read shows differently. A row the read did not find at all is listed
 * once, under the ID column. Header names and keys only, never a value.
 */
export async function parityProblems(db: Db, orgId: string): Promise<{ recordKey: string; column: string }[]> {
	return (await parity(db, orgId)).map(({ recordKey, column }) => ({ recordKey, column }));
}

export type WriteProblem = {
	/** The write's id, for a held or given-up write an organizer can dismiss. */
	id?: string;
	/** For a held or given-up booking: the person and the shift, in words. Shown to an organizer, never logged. */
	about?: string | null;
	tab: string;
	recordKey: string;
	kind: 'not-written' | 'held' | 'differs';
	column?: string;
	words: string;
};

export const WRITE_PROBLEM_WORDS: Record<WriteProblem['kind'], string> = {
	'not-written': 'Not written to the workbook',
	held: 'Held: the row changed in the workbook first',
	differs: 'The workbook shows something else here'
};

/** A held write's words when two rows carry its ID (a copied row): which one is meant is not known. */
export const HELD_DUPLICATE_WORDS = 'Held: two rows in the workbook have the same ID';

/** What the Problems screen lists about writes: given up, held, then cells the last read shows differently. */
export async function writeProblems(db: Db, orgId: string): Promise<WriteProblem[]> {
	const sw = schema.sheet_write;
	const stuck = await forOrg(db, orgId).select(sw, and(or(isNotNull(sw.given_up_at), isNotNull(sw.held_at)), isNull(sw.dismissed_at)));
	stuck.sort((a, b) => Number(Boolean(a.held_at)) - Number(Boolean(b.held_at)) || a.created_at.getTime() - b.created_at.getTime());
	const out: WriteProblem[] = stuck.map((w) => {
		const kind = w.held_at ? 'held' : 'not-written';
		const words = kind === 'held' && w.last_error === 'duplicate' ? HELD_DUPLICATE_WORDS : WRITE_PROBLEM_WORDS[kind];
		return { id: w.id, tab: w.tab, recordKey: w.record_key, kind, about: w.about, words };
	});
	for (const p of await parity(db, orgId)) {
		out.push({ tab: p.tab, recordKey: p.recordKey, kind: 'differs', column: p.column, words: WRITE_PROBLEM_WORDS.differs });
	}
	return out;
}

/**
 * Sets aside a held or given-up write an organizer has dealt with: it leaves the
 * Problems list. A write still waiting to be sent is not touched. Answers
 * whether one was dismissed.
 */
export async function dismissWrite(db: Db, orgId: string, writeId: string, at: Date = new Date()): Promise<boolean> {
	if (!/^[0-9a-f-]{36}$/i.test(writeId)) return false;
	const sw = schema.sheet_write;
	const done = await db
		.update(sw)
		.set({ dismissed_at: at })
		.where(and(eq(sw.org_id, orgId), eq(sw.id, writeId), isNull(sw.dismissed_at), or(isNotNull(sw.held_at), isNotNull(sw.given_up_at))))
		.returning({ id: sw.id });
	return done.length > 0;
}

/** Whether the group has a change still waiting to go into the workbook (retrying counts; held and given up do not). */
export async function hasPendingWrites(db: Db, orgId: string): Promise<boolean> {
	const rows = await forOrg(db, orgId).select(schema.sheet_write, pending());
	return rows.length > 0;
}
