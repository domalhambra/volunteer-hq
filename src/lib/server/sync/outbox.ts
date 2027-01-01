import { and, eq, getTableColumns, getTableName, gte, inArray, isNotNull, isNull, lt, lte, or } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { latestGoodRun, latestGoodRuns } from '../mirror/latestRun';
import { writesWorkbook } from '../app/mode';
import { ServiceAccountConfigError } from '../mirror/fetch';
import { norm, shiftKey } from '../../workbook/keys';
import { statusKey } from '../../workbook/cells';
import {
	BUDDY_COLUMN,
	CAN_DELIVER_HEADER,
	DROP_OFF_INSTRUCTIONS_HEADER,
	FOLLOW_UP_ON_HEADER,
	headerNames,
	ID_HEADER,
	INTERACTION_NOTES_HEADER,
	LINK_HEADER,
	PRIORITY_HEADER,
	REPORT_NOTE_HEADER,
	TABS,
	WENT_INSTEAD_TO_HEADER,
	WORTH_GOING_BACK_HEADER
} from '../../workbook/shape';
import { dateWords, dayMonthWords, timeWords } from '../../schedule/dates';
import { parseReadError } from '../../words';
import { isAnySortHeld } from '../mirror/peopleSortGuard';
import { EMAIL_TEMPLATES } from '../../workbook/tabs/emailTemplates';
import {
	appendRow,
	checkRow,
	IDENTITY,
	PLACES_ROW_MATCH_HEADERS,
	same,
	samePlaceCell,
	writeKeyedCells,
	writePlaceRow,
	writeRow,
	type Cells,
	type SheetOptions,
	type WriteResult
} from './sheets';
import { rowIdOf } from './shiftCells';
import { firstOf } from '../app/signupNote';

export { same };

/** Give up after this many failed tries. */
export const MAX_TRIES = 5;
/** A drain that takes a write holds it this long, longer than one call's timeout, so no other drain sends it meanwhile. */
const LEASE_MS = 2 * 60_000;
/** Minutes before the next try after `tries` failures: 1, 2, 4, 8. */
const backoffMs = (tries: number) => 2 ** (tries - 1) * 60_000;

export const EMAIL_TEMPLATES_TAB = EMAIL_TEMPLATES.name;

export type Writer = {
	writeRow: typeof writeRow;
	appendRow: typeof appendRow;
	checkRow?: typeof checkRow;
	writeKeyedCells?: typeof writeKeyedCells;
	writePlaceRow?: typeof writePlaceRow;
};

/** The writer a scheduled run uses, with its Google options (token, fetch). */
export const writerFor = (opts: SheetOptions = {}): Writer => ({
	writeRow: (w, t, i, c, o = {}) => writeRow(w, t, i, c, { ...opts, ...o }),
	appendRow: (w, t, i, c, o = {}) => appendRow(w, t, i, c, { ...opts, ...o }),
	checkRow: (w, t, i, e, o = {}) => checkRow(w, t, i, e, { ...opts, ...o }),
	writeKeyedCells: (w, t, c, o = {}) => writeKeyedCells(w, t, c, { ...opts, ...o }),
	writePlaceRow: (w, t, c, o = {}) => writePlaceRow(w, t, c, { ...opts, ...o })
});

/** The mirrored table each writable tab's rows live in. */
const TABLE_FOR_TAB = {
	Shifts: schema.booking,
	People: schema.person,
	Places: schema.place,
	Locations: schema.place,
	Events: schema.event,
	[EMAIL_TEMPLATES_TAB]: schema.email_template
} as const;
type TabTable = (typeof TABLE_FOR_TAB)[keyof typeof TABLE_FOR_TAB] | typeof schema.shift;
const tableFor = (tab: string, recordKey?: string): TabTable | undefined =>
	tab === 'Shifts' && recordKey?.startsWith('shift:')
		? schema.shift
		: tab === TABS.places.name && recordKey && (recordKey.startsWith('event:') || recordKey.startsWith('app:event:'))
			? schema.event
			: TABLE_FOR_TAB[tab as keyof typeof TABLE_FOR_TAB];

/** The People headers the app writes, and the person field each one holds. */
export const PEOPLE_FIELD: Record<string, string> = {
	// My usual days on the Volunteer Scheduling Page (2026-12-08).
	'Usual days': 'usual_days',
	'Usual times': 'usual_times',
	// People's Buddy column (moved from Shifts to People, 2026-12-10).
	[BUDDY_COLUMN]: 'wants_buddy',
	// People's Drop-off instructions filled from a volunteer's drop-off note (2026-12-14).
	[DROP_OFF_INSTRUCTIONS_HEADER]: 'drop_off_instructions',
	// Organizer edits on a person's row from /next (2026-12-30).
	Name: 'name',
	Phone: 'phone',
	Email: 'email',
	Status: 'status',
	'Last contact': 'last_contact',
	'Next step': 'next_step',
	'Away until': 'away_until',
	'Preferred areas to volunteer': 'wants_to_petition_near',
	'Home quadrant': 'home_quadrant',
	'Home address': 'home_address',
	Unit: 'unit',
	ZIP: 'zip',
	[PRIORITY_HEADER]: 'priority',
	[CAN_DELIVER_HEADER]: 'can_run_sheets',
	[FOLLOW_UP_ON_HEADER]: 'follow_up_on',
	[INTERACTION_NOTES_HEADER]: 'interaction_notes'
};

async function groupOf(db: Db, orgId: string) {
	// `org` has no org_id, so it is read by its id.
	const [group] = await db
		.select({
			mode: schema.org.mode,
			workbookId: schema.org.workbook_id,
			lastMatchedAt: schema.org.last_matched_at,
			lastReadError: schema.org.last_read_error,
			syncSince: schema.org.sync_since
		})
		.from(schema.org)
		.where(eq(schema.org.id, orgId));
	return group;
}

/** The identity cells of one row as the app last saw them (`knownCells`). A cell known from neither is not checked. */

const cellText = (v: unknown) => (v === null || v === undefined ? '' : String(v));

/**
 * Cells of one row as the app last knew them: the last good read's copy of the
 * row, then each cell the app wrote or queued for it since that read began,
 * landed or pending, oldest first. Held and given-up writes never landed, so
 * they are left out. A cell known from neither is left out too.
 */
/**
 * The key a write's cells hold a header under: the header, else one of its
 * other names on the tab (`headerNames`), so a write queued before a rename
 * still counts as the app's (2026-12-09). Undefined when the write has none.
 */
function keyIn(cells: Cells, tab: string, header: string): string | undefined {
	return headerNames(tab, header).find((h) => h in cells);
}

export async function knownCells(t: Db, orgId: string, tab: string, sheetId: string, headers: readonly string[]): Promise<Cells> {
	const scoped = forOrg(t, orgId);
	const out: Cells = {};
	const latest = await latestGoodRun(t, orgId);
	const columns = latest?.columns?.[tab];
	const idCol = columns ? columnOf(columns, ID_HEADER) : undefined;
	if (latest && columns && idCol !== undefined) {
		const rows = await scoped.select(schema.import_row, and(eq(schema.import_row.run_id, latest.id), eq(schema.import_row.tab, tab)));
		const row = rows.find((r) => textOf(r.cells[idCol]) === sheetId);
		if (row)
			for (const h of headers) {
				const col = columnOf(columns, h, tab);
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
	for (const w of later)
		for (const h of headers) {
			const k = keyIn(w.cells, tab, h);
			if (k !== undefined) out[h] = w.cells[k];
		}
	return out;
}

/**
 * Cells of several rows as the last good read saw them, in one pass: one read
 * of the import tables, not one per row (B7, 2026-12-12: the Volunteer
 * Scheduling Page reads every booking's Sheet log row). Writes are not laid
 * over, so use it only for cells the app never writes, such as Drop-off/pickup
 * scheduled and Delivered on. A row the read did not see is left out.
 */
export async function readCellsOfRows(t: Db, orgId: string, tab: string, sheetIds: readonly string[], headers: readonly string[]): Promise<Map<string, Cells>> {
	const out = new Map<string, Cells>();
	const wanted = new Set(sheetIds.filter(Boolean));
	if (!wanted.size) return out;
	const scoped = forOrg(t, orgId);
	const latest = await latestGoodRun(t, orgId);
	const columns = latest?.columns?.[tab];
	const idCol = columns ? columnOf(columns, ID_HEADER) : undefined;
	if (!latest || !columns || idCol === undefined) return out;
	const rows = await scoped.select(schema.import_row, and(eq(schema.import_row.run_id, latest.id), eq(schema.import_row.tab, tab)));
	for (const row of rows) {
		const id = textOf(row.cells[idCol]);
		if (!wanted.has(id)) continue;
		const cells: Cells = {};
		for (const h of headers) {
			const col = columnOf(columns, h, tab);
			if (col !== undefined) cells[h] = cellText(row.cells[col]);
		}
		out.set(id, cells);
	}
	return out;
}

/** The identity cells of one row as the app last saw them (`knownCells`). A cell known from neither is not checked. */
async function identityOf(t: Db, orgId: string, tab: string, sheetId: string): Promise<Cells> {
	const headers = IDENTITY[tab];
	return headers ? knownCells(t, orgId, tab, sheetId, headers) : {};
}

/**
 * One cell as the app last knew it (W7): the last good read's value, then each
 * write for that cell since that read began that is not held or given up,
 * landed or pending, oldest first. So a second change queued while the first is
 * in a drain's call expects the first's value. Blank when known from neither.
 */
export async function knownCell(t: Db, orgId: string, tab: string, sheetId: string, header: string): Promise<string> {
	return (await knownCells(t, orgId, tab, sheetId, [header]))[header] ?? '';
}

/**
 * The newest value the app wrote or queued for one cell: landed and pending
 * writes count; held and given-up writes do not, nor writes made before sync
 * was last turned on (`org.sync_since`, 5.7). Null when there is none.
 */
export async function lastAppValue(t: Db, orgId: string, tab: string, sheetId: string, header: string): Promise<string | null> {
	const group = await groupOf(t, orgId);
	const sw = schema.sheet_write;
	const mine = await forOrg(t, orgId).select(
		sw,
		and(
			eq(sw.tab, tab),
			eq(sw.sheet_id, sheetId),
			isNull(sw.held_at),
			isNull(sw.given_up_at),
			group?.syncSince ? gte(sw.created_at, group.syncSince) : undefined
		)
	);
	const newest = mine.filter((w) => keyIn(w.cells, tab, header) !== undefined).sort((a, b) => b.created_at.getTime() - a.created_at.getTime())[0];
	return newest ? newest.cells[keyIn(newest.cells, tab, header)!] : null;
}

/**
 * `lastAppValue` for every row of a tab at once, by row ID: one read in place
 * of one per row, for pages that ask about every open row. A row the app never
 * wrote the header on is absent.
 */
export async function lastAppValues(t: Db, orgId: string, tab: string, header: string): Promise<Map<string, string>> {
	const group = await groupOf(t, orgId);
	const sw = schema.sheet_write;
	const mine = await forOrg(t, orgId).select(
		sw,
		and(eq(sw.tab, tab), isNull(sw.held_at), isNull(sw.given_up_at), group?.syncSince ? gte(sw.created_at, group.syncSince) : undefined)
	);
	const newest = new Map<string, { at: number; value: string }>();
	for (const w of mine) {
		const k = keyIn(w.cells, tab, header);
		if (k === undefined) continue;
		const at = w.created_at.getTime();
		const had = newest.get(w.sheet_id);
		if (!had || at > had.at) newest.set(w.sheet_id, { at, value: w.cells[k] });
	}
	return new Map([...newest].map(([id, v]) => [id, v.value]));
}

/** The app's copy of the record a write is for, as it is now, without its org_id. Null when the tab has no table or the record is gone. */
async function recordOf(t: Db, orgId: string, tab: string, recordKey: string): Promise<Record<string, unknown> | null> {
	const table = tableFor(tab, recordKey);
	const [row] = table ? await forOrg(t, orgId).select(table, eq(table.source_key, recordKey)) : [];
	return row ? (Object.fromEntries(Object.entries(row).filter(([k]) => k !== 'org_id')) as Record<string, unknown>) : null;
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
 * the caller's own `expect` wins where both name a cell. `about` says whose the
 * write is, for Problems ("Rowan's stack, 40 sheets"); without it, a booking's
 * write is named by its person and shift. Kept in the database, never logged.
 * The caller drains after its transaction commits.
 */
export async function queueWrite(
	t: Db,
	orgId: string,
	w: { tab: string; sheetId: string; kind: 'update' | 'append'; cells: Cells; recordKey: string; expect?: Cells; about?: string; priorStatus?: string; record?: Record<string, unknown> }
): Promise<void> {
	const group = await groupOf(t, orgId);
	if (!group || !writesWorkbook(group.mode)) return;
	const baseRecord = w.record ?? (await recordOf(t, orgId, w.tab, w.recordKey));
	const record = baseRecord && w.priorStatus !== undefined ? { ...baseRecord, prior_status: w.priorStatus } : baseRecord;
	const about = w.about ?? (record && tableFor(w.tab, w.recordKey) === schema.booking ? await bookingAbout(t, orgId, record) : null);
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

/**
 * Folds a change into the newest pending write for its row, while no drain has
 * tried it (W7): one conditional update, so a write a drain has taken is never
 * changed under it. The cells merge, the new value winning a header both hold;
 * the expect stays the old write's, plus the new expect for headers the old
 * write neither writes nor expects, since the old write still lands first
 * (PF4). The app's copy of the record is taken again. Answers whether it
 * replaced; false when there is no such write, and the caller queues a new one.
 * Callers hold the group (`inGroup`), so two replaces never race.
 */
export async function replaceUntried(t: Db, orgId: string, w: { tab: string; sheetId: string; cells: Cells; expect: Cells }): Promise<boolean> {
	const group = await groupOf(t, orgId);
	if (!group || !writesWorkbook(group.mode)) return false;
	const sw = schema.sheet_write;
	const mine = await forOrg(t, orgId).select(sw, and(eq(sw.tab, w.tab), eq(sw.sheet_id, w.sheetId), pending()));
	const old = mine.sort((a, b) => b.created_at.getTime() - a.created_at.getTime())[0];
	if (!old) return false;
	if (old.kind === 'append') {
		if (old.tab !== SHEET_LOG_TAB && old.tab !== 'People' && old.tab !== TABS.places.name) return false;
		// A Sheet log or People row still to be added takes the change into its own cells. It keeps its own
		// condition: a Sheet log or People append has none, and a Shifts reopen waits on its cancelled row.
		const done = await forOrg(t, orgId).updateReturning(
			sw,
			{ cells: { ...old.cells, ...w.cells }, record: (await recordOf(t, orgId, old.tab, old.record_key)) ?? old.record },
			and(eq(sw.id, old.id), pending(), isNull(sw.next_try_at), eq(sw.tries, 0))
		);
		return done.length > 0;
	}
	if (old.kind !== 'update') return false;
	const touched = new Set([...Object.keys(old.cells), ...Object.keys(old.expect ?? {})]);
	const mergedExpect = { ...(await identityOf(t, orgId, w.tab, w.sheetId)), ...w.expect };
	const added = Object.entries(mergedExpect).filter(([h]) => !touched.has(h));
	const expect = { ...(old.expect ?? {}), ...Object.fromEntries(added) };
	const done = await forOrg(t, orgId).updateReturning(
		sw,
		{
			cells: { ...old.cells, ...w.cells },
			expect: Object.keys(expect).length > 0 ? expect : null,
			record: (await recordOf(t, orgId, old.tab, old.record_key)) ?? old.record
		},
		and(eq(sw.id, old.id), pending(), isNull(sw.next_try_at), eq(sw.tries, 0))
	);
	return done.length > 0;
}

/** Why `queueOwnRow` wrote nothing to a cell. */
export type OwnRowSkip = { header: string; why: 'not-synced' | 'no-row-id' | 'cleared' | 'typed-by-hand' | 'retrieved' | 'no-column' };

/** The report's place cells on Shifts: optional headers, written only when the latest read saw them. */
const PLACE_CELLS: readonly string[] = [WORTH_GOING_BACK_HEADER, REPORT_NOTE_HEADER, WENT_INSTEAD_TO_HEADER];

/** Whether the latest good read found a header on Shifts. */
export async function shiftsHas(t: Db, orgId: string, header: string): Promise<boolean> {
	const run = await latestGoodRun(t, orgId);
	const columns = run?.columns?.['Shifts'];
	return !!columns && columnOf(columns, header, 'Shifts') !== undefined;
}

const filled = (v: string | null) => (v ?? '').trim() !== '';

/**
 * The Status words the after-shift report may write Went or No-show over: a
 * booking still held (2026-12-09), not a word typed after.
 */
export const STATUS_OVER = [
	'tentative',
	'confirmed, sheets scheduled',
	'confirmed with sheets'
];

/** The Sheet log ID of a booking's stack: its Stack ID, else the stack its sheets plan names. */
async function stackRowOf(t: Db, orgId: string, b: typeof schema.booking.$inferSelect): Promise<string | null> {
	if (filled(b.stack_sheet_id)) return b.stack_sheet_id!.trim();
	const scoped = forOrg(t, orgId);
	const [plan] = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, b.source_key));
	if (!plan?.stack_id) return null;
	const [stack] = await scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, plan.stack_id));
	return stack?.sheet_log_id ?? null;
}

/**
 * Queues cells on a booking's own Shifts row, found by its ID (W2): Signatures
 * reported (With circulator before the rename; `columnOf` finds either), and
 * since the pipeline restructure (2026-12-08) Status Went or No-show from the
 * after-shift check-in. Nothing for a group that does not write its workbook,
 * for a booking with no row ID, or for a booking the app cleared (a no: its
 * row reads open again and may be another person's next). The count
 * is skipped once the booking's stack row on the Sheet log has Signatures
 * counted (a later count would be counted twice on Home). Status is written
 * only over a held word (`STATUS_OVER`); any other word is left (typed by hand). A
 * count cell is skipped when it holds a value that is not the app's last
 * (Dennis typed it). Since 2026-12-09 the report's place answer and note go
 * to Worth going back and Report note, each only when the latest read found
 * the column and the cell is blank or holds the app's last value. Each is
 * written expecting the cell as the app last knew it (`knownCell`), replacing
 * an untried write for the row (`replaceUntried`) or queued as a new update.
 * In the caller's transaction; the caller drains after it commits.
 */
export async function queueOwnRow(
	t: Db,
	orgId: string,
	bookingKey: string,
	cells: {
		'Signatures reported'?: string;
		Status?: 'Went' | 'No-show';
		'Worth going back'?: 'Yes' | 'No';
		'Report note'?: string;
		'Went instead to'?: string;
	}
): Promise<{ queued: string[]; skipped: OwnRowSkip[] }> {
	const headers = Object.keys(cells);
	const none = (why: OwnRowSkip['why']) => ({ queued: [], skipped: headers.map((header) => ({ header, why })) });
	const group = await groupOf(t, orgId);
	if (!group || !writesWorkbook(group.mode)) return none('not-synced');
	const [b] = await forOrg(t, orgId).select(schema.booking, eq(schema.booking.source_key, bookingKey));
	const sheetId = b ? rowIdOf(b) : null;
	if (!b || !sheetId) return none('no-row-id');
	if (schema.CLEARED.includes(b.state)) return none('cleared');

	const send: Cells = {};
	const expect: Cells = {};
	const skipped: OwnRowSkip[] = [];
	for (const [header, value] of Object.entries(cells) as [string, string][]) {
		const known = await knownCell(t, orgId, 'Shifts', sheetId, header);
		if (header === 'Status') {
			if (same(known, value)) continue;
			if (!STATUS_OVER.includes(statusKey(known))) {
				skipped.push({ header, why: 'typed-by-hand' });
				continue;
			}
		} else if (PLACE_CELLS.includes(header)) {
			if (!(await shiftsHas(t, orgId, header))) {
				skipped.push({ header, why: 'no-column' });
				continue;
			}
			if (same(known, value)) continue;
			const last = await lastAppValue(t, orgId, 'Shifts', sheetId, header);
			if (known.trim() !== '' && (last === null || !same(known, last))) {
				skipped.push({ header, why: 'typed-by-hand' });
				continue;
			}
		} else {
			const stackRow = await stackRowOf(t, orgId, b);
			if (stackRow && (await knownCell(t, orgId, SHEET_LOG_TAB, stackRow, 'Signatures counted')).trim() !== '') {
				skipped.push({ header, why: 'retrieved' });
				continue;
			}
			const last = await lastAppValue(t, orgId, 'Shifts', sheetId, header);
			if (known.trim() !== '' && (last === null || !same(known, last))) {
				skipped.push({ header, why: 'typed-by-hand' });
				continue;
			}
		}
		send[header] = value;
		expect[header] = known;
	}
	const queued = Object.keys(send);
	if (queued.length === 0) return { queued, skipped };
	if (!(await replaceUntried(t, orgId, { tab: 'Shifts', sheetId, cells: send, expect }))) {
		await queueWrite(t, orgId, { tab: 'Shifts', sheetId, kind: 'update', cells: send, expect, recordKey: bookingKey });
	}
	return { queued, skipped };
}

/** The Sheet log tab, which the app writes by a stack's row (W3). */
export const SHEET_LOG_TAB = 'Sheet log';

/**
 * A stack in words, for Problems: "Rowan's stack, 40 sheets". Kept in the
 * database and shown to an organizer, never logged.
 */
export const stackAbout = (name: string | null | undefined, sheets: number | string | null | undefined): string => {
	const who = firstOf(name) || 'Someone';
	const count = sheets === null || sheets === undefined || String(sheets).trim() === '' ? '' : `, ${sheets} sheets`;
	return `${who}'s stack${count}`;
};

/**
 * Drops a stack's Sheet log link (W5): the stack holding that row ID loses it,
 * and is marked unlinked, so it claims nothing until an organizer links it
 * again. System state, not tracked (PF10). The drain calls it, so it lives here
 * and the Sheet log writer imports it (PF21).
 */
export async function releaseLink(t: Db, orgId: string, sheetId: string, at: Date): Promise<void> {
	await forOrg(t, orgId).update(schema.sheet_stack, { sheet_log_id: null, unlinked_at: at }, eq(schema.sheet_stack.sheet_log_id, sheetId));
}

/**
 * Takes a row whose claim failed off the open rows, so the next stack does not
 * claim it too and fail the same way (Dennis typed into it). The next read
 * lists it again if it is still open.
 */
async function forgetOpenRow(t: Db, orgId: string, sheetId: string): Promise<void> {
	await forOrg(t, orgId).delete(schema.sheet_log_open, eq(schema.sheet_log_open.sheet_id, sheetId));
}

/**
 * The write that claims an open Sheet log row: it puts Circulator on a row the
 * app expects blank there. Any other Sheet log write expects the stack person's
 * name.
 */
const isClaim = (tab: string, cells: Cells, expect: Cells | null) =>
	tab === SHEET_LOG_TAB && 'Circulator' in cells && expect?.Circulator === '';

/**
 * Stacks that wait for an open Sheet log row (W6): in a synced group, not
 * closed, not unlinked, with no row yet, and a plan of the stack (or the ask
 * that made it) assigned to a giver other than the person's own sheets. A
 * stack with only an answer, no giver yet, is written when it is answered
 * (`stackCells`, 2026-12-09) and is not listed here: it waits only for a count.
 */
export async function stacksWaitingForRow(db: Db, orgId: string): Promise<(typeof schema.sheet_stack.$inferSelect)[]> {
	const group = await groupOf(db, orgId);
	if (!group || !writesWorkbook(group.mode)) return [];
	const scoped = forOrg(db, orgId);
	const st = schema.sheet_stack;
	const stacks = await scoped.select(st, and(isNull(st.sheet_log_id), isNull(st.closed_at), isNull(st.unlinked_at)));
	if (stacks.length === 0) return [];
	const sp = schema.sheet_plan;
	const plans = await scoped.select(sp, and(isNotNull(sp.assigned_at), isNotNull(sp.stack_id)));
	const given = new Set(plans.filter((p) => p.giver_kind && p.giver_kind !== 'own').map((p) => p.stack_id));
	return stacks.filter((s) => given.has(s.id)).sort((a, b) => a.opened_at.getTime() - b.opened_at.getTime());
}

const pending = () =>
	and(isNull(schema.sheet_write.written_at), isNull(schema.sheet_write.given_up_at), isNull(schema.sheet_write.held_at));

/** A drain holds the group this long at most. Longer than any function may run, so a stopped one lets go. */
const DRAIN_LEASE_MS = 2 * 60_000;
/** Writes one drain sends at most, so a run ends well inside a function's time limit. The rest go on the next. */
export const MAX_PER_DRAIN = 5;

/**
 * Sends the writes that are due, Shifts spot writes ahead of other updates and
 * People link back-fills, oldest first within each tier, at most `MAX_PER_DRAIN`.
 * A write that lands is marked written. One answered `changed` (the row moved on in the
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
	writer: Writer = { writeRow, appendRow, writeKeyedCells, writePlaceRow },
	clock: () => Date = () => new Date()
): Promise<{ written: number; failed: number }> {
	const group = await groupOf(db, orgId);
	if (!group || !writesWorkbook(group.mode) || !group.workbookId) return { written: 0, failed: 0 };
	if (await isAnySortHeld(db, orgId)) {
		return { written: 0, failed: 0 };
	}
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

/** Advertises a reopened Shifts row on its shift once the append actually lands in the workbook. */
async function advertiseReopenedRow(db: Db, orgId: string, expect: Cells | null, sheetId: string): Promise<void> {
	const cancelledId = expect?.[ID_HEADER];
	if (!cancelledId) return;
	const scoped = forOrg(db, orgId);
	const [cancelled] = await scoped.select(
		schema.booking,
		or(eq(schema.booking.sheet_id, cancelledId), eq(schema.booking.source_key, `row:${cancelledId}`))
	);
	if (!cancelled) return;
	const [s] = await scoped.select(schema.shift, eq(schema.shift.source_key, cancelled.shift_key));
	if (!s) return;
	const current = s.open_sheet_ids ?? [];
	if (current.includes(sheetId)) return;
	await scoped.update(schema.shift, { open_sheet_ids: [...current, sheetId] }, eq(schema.shift.source_key, s.source_key));
}

/** Whether a queued write only fills People's Web app link column. */
const isLinkBackfill = (w: typeof schema.sheet_write.$inferSelect): boolean => {
	if (w.tab !== 'People') return false;
	const keys = Object.keys(w.cells as Cells);
	return keys.length === 1 && keys[0] === LINK_HEADER;
};

const writePriority = (w: typeof schema.sheet_write.$inferSelect): number => {
	if (w.tab === 'Shifts') return 0;
	if (!isLinkBackfill(w)) return 1;
	return 2;
};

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
	list.sort((a, b) => writePriority(a) - writePriority(b) || a.created_at.getTime() - b.created_at.getTime());
	// An update on a row whose append has not landed yet must wait for the append, not hold as no-row.
	const pendingAppends = new Set(
		(await forOrg(db, orgId).select(sw, and(eq(sw.kind, 'append'), pending()))).map((a) => `${a.tab}\n${a.sheet_id}`)
	);

	let attempted = 0;
	for (const w of list) {
		if (attempted >= MAX_PER_DRAIN) break;
		if (w.kind === 'update' && pendingAppends.has(`${w.tab}\n${w.sheet_id}`)) continue;
		// Take the write: only one drain moves its next try on. Saved before the
		// call, so a run stopped mid-call leaves it leased until the lease ends.
		// The cells sent are the ones taken: an untried write replaced since the
		// list was read (`replaceUntried`) goes out as replaced.
		const taken = await forOrg(db, orgId).updateReturning(sw, { next_try_at: new Date(now.getTime() + LEASE_MS) }, and(eq(sw.id, w.id), due));
		if (taken.length === 0) continue;
		attempted++;
		const [{ cells, expect }] = taken;

		let result: WriteResult;
		try {
			// A retry: an earlier try failed, or was taken and never recorded (`w` was
			// selected before this drain took it, so a first try has no next_try_at).
			const retried = w.tries > 0 || w.next_try_at !== null;
			result =
				w.tab === EMAIL_TEMPLATES_TAB
					? await (writer.writeKeyedCells ?? writeKeyedCells)(workbookId, w.tab, cells, {
							...(expect ? { expect } : {}),
							...(retried ? { retried } : {})
						})
					: w.kind === 'append'
						? await writer.appendRow(workbookId, w.tab, w.sheet_id, cells, expect && Object.keys(expect).length ? { when: expect } : {})
						: w.tab === TABS.places.name
							? await (writer.writePlaceRow ?? writePlaceRow)(workbookId, w.tab, cells, {
									...(expect ? { expect } : {}),
									...(retried ? { retried } : {})
								})
							: await writer.writeRow(workbookId, w.tab, w.sheet_id, cells, { ...(expect ? { expect } : {}), ...(retried ? { retried } : {}) });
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
			if (w.kind === 'append') pendingAppends.delete(`${w.tab}\n${w.sheet_id}`);
			if (w.tab === 'Shifts' && w.kind === 'append') await advertiseReopenedRow(db, orgId, expect, w.sheet_id);
			counts.written++;
			continue;
		}
		counts.failed++;
		// W5 as PF2 reads it: a Sheet log row gone or copied releases the stack's
		// link, and so does any failure of the claim itself. A linked row answered
		// `changed` (Dennis typed Delivered on) is only held; the next read decides.
		const sheetLog = w.tab === SHEET_LOG_TAB;
		const claim = isClaim(w.tab, cells, expect);
		const hold =
			result.why === 'changed' ||
			result.why === 'duplicate' ||
			result.why === 'no-row' ||
			result.why === 'no-column' ||
			result.why === 'formula' ||
			result.why === 'refused';
		if (hold) {
			const rowNumber = 'row' in result && typeof result.row === 'number' ? result.row : null;
			const inPlace = result.why === 'changed' && Boolean(result.inPlace);
			const errorKind = inPlace ? 'edited' : result.why;
			await forOrg(db, orgId).update(sw, { held_at: now, last_error: errorKind, row_number: rowNumber }, eq(sw.id, w.id));
			const words = inPlace
				? 'a cell changed in place'
				: result.why === 'changed'
					? 'the row moved'
					: result.why === 'duplicate'
						? 'two rows share the ID'
						: result.why === 'no-row'
							? 'no row has the ID'
							: result.why === 'no-column'
								? 'a column is missing'
								: result.why === 'refused'
									? 'the cell cannot be written by the app'
									: 'the cell holds a formula';
			const where = rowNumber ? `, row ${rowNumber}` : '';
			console.error(`write held: group ${orgId}, write ${w.id}, ${w.tab}${where}, ${words}`);
			if (sheetLog && (claim || result.why === 'duplicate' || result.why === 'no-row')) await releaseLink(db, orgId, w.sheet_id, now);
			if (claim) await forgetOpenRow(db, orgId, w.sheet_id);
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
		if (givenUp && claim) {
			await releaseLink(db, orgId, w.sheet_id, now);
			await forgetOpenRow(db, orgId, w.sheet_id);
		}
	}
	return counts;
}

/**
 * Timestamp columns come back from jsonb as text. `org_id` is left out: a scoped write sets its own, and
 * refuses a copy that carries one, which would stop the whole read while such a write waits.
 */
function revive(table: TabTable, record: Record<string, unknown>): Record<string, unknown> {
	const columns = getTableColumns(table) as Record<string, PgColumn>;
	return Object.fromEntries(
		Object.entries(record)
			.filter(([k]) => k in columns && k !== 'org_id')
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
		const table = tableFor(w.tab, w.record_key);
		if (!table || !w.record) continue;
		// Only a whole copy of a record is put back. A suggested place keeps just who suggested it
		// (`suggestPlace.ts`), so the read's own row stands.
		if (!('source_key' in w.record)) continue;
		const values = revive(table, w.record);
		const [now] = await scoped.select(table, eq(table.source_key, w.record_key));
		if (table === schema.shift) {
			const locKey = (values.place_key as string | null | undefined) ?? (values.event_key as string | null | undefined);
			const targetKey =
				locKey && typeof values.date === 'string' && typeof values.start_time === 'string'
					? shiftKey(locKey, values.date, values.start_time, typeof values.end_time === 'string' ? values.end_time : '')
					: w.record_key;
			if (targetKey !== w.record_key) {
				const [atTarget] = await scoped.select(schema.shift, eq(schema.shift.source_key, targetKey));
				if (atTarget) {
					const kept = KEPT(table);
					const set = Object.fromEntries(Object.entries(values).filter(([k]) => !['id', 'source_key', ...kept].includes(k)));
					await scoped.update(schema.shift, set as never, eq(schema.shift.source_key, targetKey));
					if (now) {
						await scoped.update(schema.booking, { shift_key: targetKey }, eq(schema.booking.shift_key, now.source_key));
						await scoped.delete(schema.shift, eq(schema.shift.source_key, now.source_key));
					}
					count++;
					continue;
				}
			}
		}
		if (w.tab === 'People') {
			// A People update carries only its own cells back: the rest of the row is the workbook's, as just read.
			// A pending People append that has not landed yet restores the whole newly added person row.
			if (!now) {
				if (w.kind !== 'append') continue;
				const { id, source_key: _old, ...rest } = values;
				const [sameId] = id ? await scoped.select(table, eq(table.id, String(id))) : [];
				if (sameId) {
					const kept = KEPT(table);
					const set = Object.fromEntries(Object.entries(rest).filter(([k]) => !kept.includes(k)));
					await scoped.update(table, { ...set, source_key: w.record_key } as never, eq(table.id, String(id)));
				} else {
					await scoped.insert(table, { ...rest, ...(id ? { id } : {}), source_key: w.record_key } as never);
				}
				count++;
				continue;
			}
			const set = Object.fromEntries(
				Object.keys(w.cells as Cells).flatMap((h) => (PEOPLE_FIELD[h] ? [[PEOPLE_FIELD[h], values[PEOPLE_FIELD[h]]]] : []))
			);
			if (Object.keys(set).length) await scoped.update(table, set as never, eq(table.source_key, w.record_key));
			count++;
			continue;
		}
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
 * The column of a header on a read tab: an exact match first, then equal under
 * `norm`; then the same for each other name the header goes by on `tab`
 * (`headerNames`), so a write queued under an old name still finds its column.
 */
export function columnOf(columns: Record<string, number>, header: string, tab = ''): number | undefined {
	for (const each of headerNames(tab, header)) {
		if (each in columns) return columns[each];
		const found = Object.keys(columns).find((h) => norm(h) === norm(each));
		if (found !== undefined) return columns[found];
	}
	return undefined;
}

async function parity(db: Db, orgId: string): Promise<{ tab: string; recordKey: string; column: string }[]> {
	const scoped = forOrg(db, orgId);
	const runs = await latestGoodRuns(db, orgId, 2);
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
	// A Sheet log row whose last app write was a clear (every cell it wrote
	// blank) may be freed and taken by another stack: parity leaves it out.
	const cleared = new Set<string>();
	for (const w of written) {
		if (w.tab !== SHEET_LOG_TAB) continue;
		if (Object.values(w.cells).every((v) => v.trim() === '')) cleared.add(w.sheet_id);
		else cleared.delete(w.sheet_id);
	}
	// The last value written to each cell since the read before.
	const cells = new Map<string, { tab: string; sheetId: string; recordKey: string; column: string; value: string }>();
	for (const w of written) {
		if (w.tab === SHEET_LOG_TAB && cleared.has(w.sheet_id)) continue;
		for (const [column, value] of Object.entries(w.cells)) {
			cells.set(`${w.tab}\n${w.sheet_id}\n${column}`, { tab: w.tab, sheetId: w.sheet_id, recordKey: w.record_key, column, value });
		}
	}
	if (cells.size === 0) return [];
	const rows = await scoped.select(schema.import_row, eq(schema.import_row.run_id, latest.id));
	const byWrite = new Map<string, Map<string, string>>();
	for (const c of cells.values()) {
		const k = `${c.tab}\n${c.sheetId}`;
		const m = byWrite.get(k) ?? new Map<string, string>();
		m.set(c.column, c.value);
		byWrite.set(k, m);
	}
	const out: { tab: string; recordKey: string; column: string }[] = [];
	const missing = new Set<string>();
	for (const c of cells.values()) {
		const columns = latest.columns[c.tab];
		if (!columns) continue;
		const idCol = columnOf(columns, ID_HEADER);
		let row: (typeof rows)[number] | undefined;
		let missingCol = ID_HEADER;
		if (c.tab !== TABS.places.name && idCol !== undefined) {
			row = rows.find((r) => r.tab === c.tab && textOf(r.cells[idCol]) === c.sheetId);
		} else if (c.tab === TABS.places.name) {
			missingCol = 'Name';
			const writtenCells = byWrite.get(`${c.tab}\n${c.sheetId}`);
			const placeWrite = written
				.filter((w) => w.tab === TABS.places.name && w.sheet_id === c.sheetId)
				.at(-1);
			const matchSource: Cells = { ...(placeWrite?.expect ?? {}), ...(placeWrite?.cells ?? {}) };
			const matchers = PLACES_ROW_MATCH_HEADERS.flatMap((h) => {
				const col = columnOf(columns, h, c.tab);
				const val = matchSource[h] ?? writtenCells?.get(h);
				return col !== undefined && val !== undefined ? [{ col, val }] : [];
			});
			if (matchers.length === 0) continue;
			row = rows.find((r) => r.tab === c.tab && matchers.every(({ col, val }) => samePlaceCell(r.cells[col], val)));
		} else {
			continue;
		}
		if (!row) {
			if (!missing.has(`${c.tab}\n${c.sheetId}`)) out.push({ tab: c.tab, recordKey: c.recordKey, column: missingCol });
			missing.add(`${c.tab}\n${c.sheetId}`);
			continue;
		}
		const col = columnOf(columns, c.column, c.tab);
		if (col === undefined || same(row.cells[col], c.value)) continue;
		// A Sheet log cell Dennis typed other words into is an "other words" item, not a parity one.
		if (c.tab === SHEET_LOG_TAB && textOf(row.cells[col]) !== '') continue;
		out.push({ tab: c.tab, recordKey: c.recordKey, column: c.column });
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
	kind: 'not-written' | 'held' | 'differs' | 'no-count';
	column?: string;
	row?: number;
	words: string;
};

export const WRITE_PROBLEM_WORDS: Record<WriteProblem['kind'], string> = {
	'not-written': 'Not written to the workbook',
	held: 'Held: the row changed in the workbook first',
	differs: 'The workbook shows something else here',
	'no-count': 'Type a sheet count so the stack can take a Sheet log row'
};

/** A held write's words when two rows carry its ID (a copied row): which one is meant is not known. */
export const HELD_DUPLICATE_WORDS = 'Held: two rows in the workbook have the same ID';

/** A held Sheet log write's words when no row has its ID any more (Dennis deleted the row). */
export const HELD_NO_ROW_WORDS = 'Held: the row is gone from the Sheet log';

const MOVED_WORDS: Record<string, string> = {
	Shifts: 'Row moved: ID beside a different shift',
	People: 'Row moved: ID beside a different person',
	'Sheet log': 'Row moved: ID beside a different stack'
};

const GIVEN_UP_CAUSE: Record<string, (tab: string) => string> = {
	'google-error': () => 'Google Sheets returned an error',
	timeout: () => 'Google Sheets took too long to answer',
	waiting: () => 'waited for another workbook row to update first',
	'not-configured': () => 'Google access is not set up',
	'no-row': (tab) => (tab === SHEET_LOG_TAB ? 'the row is gone from the Sheet log' : `the row is gone from ${tab}`),
	'no-column': (tab) => `a column is missing from ${tab}`,
	formula: () => 'the cell holds a formula'
};

/** The words of a held or given-up write: each cause gets plain words, never a cell value. */
function stuckWords(w: { held_at: Date | null; last_error: string | null; tab: string; dropped_at?: Date | null }): string {
	const dropped = w.dropped_at ? ' The booking was dropped when the workbook was read.' : '';
	if (!w.held_at) {
		const cause = w.last_error && GIVEN_UP_CAUSE[w.last_error] ? `: ${GIVEN_UP_CAUSE[w.last_error](w.tab)}` : '';
		return `${WRITE_PROBLEM_WORDS['not-written']}${cause}${dropped}`;
	}
	if (w.last_error === 'duplicate') {
		if (w.tab === EMAIL_TEMPLATES_TAB) return 'Held: two rows on Email templates share the same key';
		if (w.tab === TABS.places.name) return 'Held: two rows on Places say the same';
		return `${HELD_DUPLICATE_WORDS}${dropped}`;
	}
	if (w.last_error === 'refused') return `Held: only email subject and body cells on Email templates can be written${dropped}`;
	if (w.last_error === 'no-row') {
		if (w.tab === SHEET_LOG_TAB) return HELD_NO_ROW_WORDS;
		return `Held: the row is gone from ${w.tab}${dropped}`;
	}
	if (w.last_error === 'no-column') return `Held: a column is missing from ${w.tab}${dropped}`;
	if (w.last_error === 'formula') return `Held: the cell holds a formula${dropped}`;
	if (w.last_error === 'edited') {
		if (w.tab === EMAIL_TEMPLATES_TAB) return 'Held: the words changed in the spreadsheet since';
		if (w.tab === TABS.places.name) return 'Held: the row changed on the Places tab since the last check';
		return `${WRITE_PROBLEM_WORDS.held}${dropped}`;
	}
	if (w.last_error === 'changed') {
		if (w.tab === TABS.places.name) return 'Held: the row changed on the Places tab since the last check';
		return `${MOVED_WORDS[w.tab] ?? 'Row moved: ID beside a different row'}${dropped}`;
	}
	return `${WRITE_PROBLEM_WORDS.held}${dropped}`;
}

export type StuckBooking = { id: string; personKey: string; shiftKey: string; notice: string | null };

/**
 * Before a read replaces the mirror: finds held or given-up Shifts booking
 * fills that have not been dropped yet and still hold a spot in the app, and
 * builds each volunteer's plain notice from the app's own shift and place data
 * (never from sheet cell text).
 */
export async function captureStuckBookings(t: Db, orgId: string): Promise<StuckBooking[]> {
	const group = await groupOf(t, orgId);
	if (!group || !writesWorkbook(group.mode)) return [];
	const sw = schema.sheet_write;
	const scoped = forOrg(t, orgId);
	const stuck = await scoped.select(
		sw,
		and(eq(sw.tab, 'Shifts'), or(isNotNull(sw.held_at), isNotNull(sw.given_up_at)), isNull(sw.dropped_at), isNotNull(sw.record))
	);
	const fills = stuck.filter((w) => {
		const rec = w.record;
		const cells = w.cells as Cells;
		return (
			typeof rec?.person_key === 'string' &&
			typeof rec?.shift_key === 'string' &&
			typeof rec?.state === 'string' &&
			schema.HOLDS_SPOT.includes(rec.state as schema.BookingState) &&
			typeof cells.Volunteer === 'string' &&
			cells.Volunteer.trim() !== ''
		);
	});
	if (fills.length === 0) return [];

	const personKeys = [...new Set(fills.map((w) => String(w.record!.person_key)))];
	const shiftKeys = [...new Set(fills.map((w) => String(w.record!.shift_key)))];
	const [bookings, shifts] = await Promise.all([
		scoped.select(schema.booking, inArray(schema.booking.person_key, personKeys)),
		scoped.select(schema.shift, inArray(schema.shift.source_key, shiftKeys))
	]);
	const held = new Set(bookings.filter((b) => schema.HOLDS_SPOT.includes(b.state)).map((b) => `${b.person_key}\n${b.shift_key}`));
	const live = fills.filter((w) => held.has(`${w.record!.person_key}\n${w.record!.shift_key}`));
	if (live.length === 0) return [];

	const placeKeys = [...new Set(shifts.map((s) => s.place_key).filter((k): k is string => !!k))];
	const eventKeys = [...new Set(shifts.map((s) => s.event_key).filter((k): k is string => !!k))];
	const [places, events] = await Promise.all([
		placeKeys.length ? scoped.select(schema.place, inArray(schema.place.source_key, placeKeys)) : [],
		eventKeys.length ? scoped.select(schema.event, inArray(schema.event.source_key, eventKeys)) : []
	]);
	const shiftBy = new Map(shifts.map((s) => [s.source_key, s]));
	const placeBy = new Map(places.map((p) => [p.source_key, p]));
	const eventBy = new Map(events.map((e) => [e.source_key, e]));

	return live.map((w) => {
		const personKey = String(w.record!.person_key);
		const shiftKey = String(w.record!.shift_key);
		const sh = shiftBy.get(shiftKey);
		const date = sh?.date ?? /\b(\d{4}-\d{2}-\d{2})\b/.exec(shiftKey)?.[1] ?? '';
		const day = date ? dayMonthWords(date) : 'that day';
		const place = sh?.place_key ? placeBy.get(sh.place_key) : null;
		const event = sh?.event_key ? eventBy.get(sh.event_key) : null;
		const where = place ? (place.to_confirm ? 'Place to be confirmed' : place.name) : (event?.event ?? 'that place');
		const taken = w.last_error === 'changed' || w.last_error === 'edited' || w.last_error === 'duplicate';
		const notice = schema.HOLDS_SPOT.includes(w.record!.state as schema.BookingState)
			? taken
				? `Your spot on ${day} at ${where} was taken in the sheet before it saved. Pick another.`
				: `Your spot on ${day} at ${where} did not save to the sheet before it updated. Pick another.`
			: null;
		return { id: w.id, personKey, shiftKey, notice };
	});
}

/**
 * After a read and `reapplyPending`: marks any captured stuck booking whose
 * volunteer no longer holds a spot on that shift as dropped, saving the
 * volunteer's notice for their next visit.
 */
export async function markDroppedBookings(t: Db, orgId: string, captured: StuckBooking[], at: Date): Promise<number> {
	if (captured.length === 0) return 0;
	const scoped = forOrg(t, orgId);
	const personKeys = [...new Set(captured.map((c) => c.personKey))];
	const bookings = await scoped.select(schema.booking, inArray(schema.booking.person_key, personKeys));
	const stillHeld = new Set(bookings.filter((b) => schema.HOLDS_SPOT.includes(b.state)).map((b) => `${b.person_key}\n${b.shift_key}`));
	let dropped = 0;
	for (const c of captured) {
		if (stillHeld.has(`${c.personKey}\n${c.shiftKey}`)) continue;
		await scoped.update(
			schema.sheet_write,
			{ dropped_at: at, dismissed_at: null, ...(c.notice ? { volunteer_notice: c.notice } : {}) },
			and(eq(schema.sheet_write.id, c.id), isNull(schema.sheet_write.dropped_at))
		);
		dropped++;
	}
	return dropped;
}

/** Unseen notices for one volunteer whose un-saved booking was dropped by a workbook read. */
export async function volunteerNotices(db: Db, orgId: string, personKey: string): Promise<{ id: string; words: string }[]> {
	const sw = schema.sheet_write;
	const rows = await forOrg(db, orgId).select(
		sw,
		and(eq(sw.tab, 'Shifts'), isNotNull(sw.dropped_at), isNotNull(sw.volunteer_notice), isNull(sw.notice_seen_at))
	);
	return rows
		.filter((w) => w.record?.person_key === personKey && w.volunteer_notice)
		.sort((a, b) => a.dropped_at!.getTime() - b.dropped_at!.getTime())
		.map((w) => ({ id: w.id, words: w.volunteer_notice! }));
}

/** Marks one (or all, when `writeId` is omitted) dropped-booking notices seen by the volunteer. */
export async function dismissVolunteerNotice(db: Db, orgId: string, personKey: string, writeId?: string, at: Date = new Date()): Promise<boolean> {
	if (writeId !== undefined && !/^[0-9a-f-]{36}$/i.test(writeId)) return false;
	const sw = schema.sheet_write;
	const scoped = forOrg(db, orgId);
	const rows = await scoped.select(
		sw,
		and(
			eq(sw.tab, 'Shifts'),
			isNotNull(sw.dropped_at),
			isNotNull(sw.volunteer_notice),
			isNull(sw.notice_seen_at),
			writeId ? eq(sw.id, writeId) : undefined
		)
	);
	const ids = rows.filter((w) => w.record?.person_key === personKey).map((w) => w.id);
	if (ids.length === 0) return false;
	await scoped.update(sw, { notice_seen_at: at }, inArray(sw.id, ids));
	return true;
}

/** Held or given-up Shifts writes dropped on a read that an organizer has not dismissed yet, for Updates. */
export async function droppedBookingWrites(db: Db, orgId: string) {
	const sw = schema.sheet_write;
	const rows = await forOrg(db, orgId).select(
		sw,
		and(
			eq(sw.tab, 'Shifts'),
			or(isNotNull(sw.held_at), isNotNull(sw.given_up_at)),
			isNotNull(sw.dropped_at),
			or(isNull(sw.dismissed_at), lt(sw.dismissed_at, sw.dropped_at))
		)
	);
	return rows
		.sort((a, b) => a.dropped_at!.getTime() - b.dropped_at!.getTime())
		.map((w) => ({
			id: w.id,
			tab: w.tab,
			row: w.row_number,
			kind: (w.held_at ? 'held' : 'not-written') as 'held' | 'not-written',
			about: w.about,
			personKey: typeof w.record?.person_key === 'string' ? w.record.person_key : null,
			at: w.dropped_at!
		}));
}

/** What the Problems screen lists about writes: given up, held, cells the last read shows differently, then stacks that cannot take a Sheet log row for want of a sheet count. */
export async function writeProblems(db: Db, orgId: string): Promise<WriteProblem[]> {
	const sw = schema.sheet_write;
	const stuck = await forOrg(db, orgId).select(sw, and(or(isNotNull(sw.given_up_at), isNotNull(sw.held_at)), isNull(sw.dismissed_at)));
	stuck.sort((a, b) => Number(Boolean(a.held_at)) - Number(Boolean(b.held_at)) || a.created_at.getTime() - b.created_at.getTime());
	const out: WriteProblem[] = stuck.map((w) => {
		const kind = w.held_at ? 'held' : 'not-written';
		return {
			id: w.id,
			tab: w.tab,
			recordKey: w.record_key,
			kind,
			...(w.row_number !== null ? { row: w.row_number } : {}),
			about: w.about,
			words: stuckWords(w)
		};
	});
	for (const p of await parity(db, orgId)) {
		out.push({ tab: p.tab, recordKey: p.recordKey, kind: 'differs', column: p.column, words: WRITE_PROBLEM_WORDS.differs });
	}
	const waiting = await stacksWaitingForRow(db, orgId);
	if (waiting.length === 0) return out;
	// A stack claims a row only with a sheet count, so one without a count asks
	// for the count. A counted stack takes an open row, or adds one, on its next
	// write, so it is never listed (W6, reversed 2026-12-07).
	const scoped = forOrg(db, orgId);
	const sp = schema.sheet_plan;
	const counted = new Set(
		(await scoped.select(sp, and(isNotNull(sp.stack_id), isNotNull(sp.sheets)))).map((p) => p.stack_id)
	);
	for (const s of waiting) {
		if (s.sheets !== null || counted.has(s.id)) continue;
		const [person] = await scoped.select(schema.person, eq(schema.person.source_key, s.person_key));
		out.push({ tab: SHEET_LOG_TAB, recordKey: `stack:${s.id}`, kind: 'no-count', about: stackAbout(person?.name, s.sheets), words: WRITE_PROBLEM_WORDS['no-count'] });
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
	const done = await forOrg(db, orgId).updateReturning(
		sw,
		{ dismissed_at: at },
		and(eq(sw.id, writeId), isNull(sw.dismissed_at), or(isNotNull(sw.held_at), isNotNull(sw.given_up_at)))
	);
	return done.length > 0;
}

/** Whether the group has a change still waiting to go into the workbook (retrying counts; held and given up do not). */
export async function hasPendingWrites(db: Db, orgId: string): Promise<boolean> {
	const rows = await forOrg(db, orgId).select(schema.sheet_write, pending());
	return rows.length > 0;
}
