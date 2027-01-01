import { randomUUID } from 'node:crypto';
import { eq, getTableColumns, gt, sql } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { BOOKED } from '../mirror/firstSeen';

/**
 * The tables a history line can name, and the column that identifies a record:
 * `source_key` for the records the workbook brought, `id` for the app's own.
 */
export const TRACKED = {
	person: { table: schema.person, key: schema.person.source_key },
	place: { table: schema.place, key: schema.place.source_key },
	event: { table: schema.event, key: schema.event.source_key },
	shift: { table: schema.shift, key: schema.shift.source_key },
	booking: { table: schema.booking, key: schema.booking.source_key },
	availability: { table: schema.availability, key: schema.availability.source_key },
	priority: { table: schema.priority, key: schema.priority.source_key },
	sheet_request: { table: schema.sheet_request, key: schema.sheet_request.source_key },
	handoff: { table: schema.handoff, key: schema.handoff.source_key },
	shift_rule: { table: schema.shift_rule, key: schema.shift_rule.id },
	note: { table: schema.note, key: schema.note.id },
	contact: { table: schema.contact, key: schema.contact.id },
	follow_up: { table: schema.follow_up, key: schema.follow_up.id },
	person_label: { table: schema.person_label, key: schema.person_label.id },
	label: { table: schema.label, key: schema.label.id },
	sheet_run: { table: schema.sheet_run, key: schema.sheet_run.id },
	signature_batch: { table: schema.signature_batch, key: schema.signature_batch.id },
	goal: { table: schema.goal, key: schema.goal.id },
	message_sent: { table: schema.message_sent, key: schema.message_sent.id },
	sheet_plan: { table: schema.sheet_plan, key: schema.sheet_plan.id },
	shift_report: { table: schema.shift_report, key: schema.shift_report.id },
	sheet_stack: { table: schema.sheet_stack, key: schema.sheet_stack.id },
	run_suggestion: { table: schema.run_suggestion, key: schema.run_suggestion.id },
	sheet_ask: { table: schema.sheet_ask, key: schema.sheet_ask.id }
} as const satisfies Record<string, { table: PgTable & { org_id: PgColumn }; key: PgColumn }>;

export type OrgTracked = keyof typeof TRACKED;
export type Tracked = OrgTracked | 'org';
const isTracked = (table: string): table is Tracked => table === 'org' || table in TRACKED;
type Row = Record<string, unknown>;

/**
 * Dates become ISO text in a history line; Undo turns them back. The set is
 * every timestamp column of the table, read from the schema, so a new
 * timestamp column cannot be missed (final review I1: `when_where_at` was).
 */
function dateColumns(table: Tracked): Set<string> {
	const columns = getTableColumns(table === 'org' ? schema.org : TRACKED[table].table) as Record<string, PgColumn>;
	return new Set(Object.entries(columns).filter(([, c]) => c.columnType === 'PgTimestamp').map(([k]) => k));
}

function plain(row: Row | null | undefined): Row | null {
	if (!row) return null;
	const out: Row = {};
	for (const [k, v] of Object.entries(row)) {
		if (k === 'org_id') continue;
		out[k] = v instanceof Date ? v.toISOString() : v;
	}
	return out;
}

function revive(table: Tracked, row: Row): Row {
	const dates = dateColumns(table);
	const out: Row = {};
	for (const [k, v] of Object.entries(row)) {
		out[k] = dates.has(k) && typeof v === 'string' ? new Date(v) : v;
	}
	return out;
}

/**
 * Takes the group's lock for the rest of the transaction. Every change runs
 * under it, so two changes to one group never interleave (Review Focus 1).
 */
export const lockGroup = (t: Db, orgId: string) =>
	t.execute(sql`select pg_advisory_xact_lock(hashtext(${orgId}))`);

/**
 * Writes one history line, in the caller's transaction, and marks the group as
 * changed since the move (which ends the chance to move back). Returns its id.
 */
export async function logChange(
	t: Db,
	orgId: string,
	line: { by: string; words: string; batch?: string; table: Tracked; key: string; before: Row | null; after: Row | null; at?: Date }
): Promise<string> {
	// Lines of one batch get strictly increasing times, so Undo can put them back newest first.
	let at = line.at ?? new Date();
	if (line.batch) {
		const prior = await forOrg(t, orgId).select(schema.change, eq(schema.change.batch, line.batch));
		const last = Math.max(0, ...prior.map((l) => l.at.getTime()));
		if (at.getTime() <= last) at = new Date(last + 1);
	}
	const [row] = await forOrg(t, orgId).insert(schema.change, {
		at,
		by: line.by,
		words: line.words,
		table_name: line.table,
		record_key: line.key,
		before: plain(line.before),
		after: plain(line.after),
		batch: line.batch ?? null
	});
	await t
		.update(schema.org)
		.set({ first_change_at: sql`coalesce(${schema.org.first_change_at}, now())` })
		.where(eq(schema.org.id, orgId));
	return row.id;
}

/** One record of a tracked table by its key, or undefined. */
export async function findRecord(t: Db, orgId: string, table: Tracked, key: string) {
	if (table === 'org') {
		if (key !== orgId) return undefined;
		const [row] = await t.select().from(schema.org).where(eq(schema.org.id, orgId));
		return row as Row | undefined;
	}
	const spec = TRACKED[table];
	const [row] = await forOrg(t, orgId).select(spec.table, eq(spec.key, key));
	return row as Row | undefined;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export type UndoResult = { ok: true; words: string } | { ok: false; why: string };

/** A fresh batch id: every tracked write of one save shares it, and Undo reverses them together (PF9). */
export const newBatch = (): string => randomUUID();

/** One history line as stored. */
export type ChangeRow = typeof schema.change.$inferSelect;
type Line = ChangeRow;

/** Thrown inside the Undo transaction to roll back every reversal made so far. */
class Refused extends Error {}

/** The fields an edit's line changed. Null for a line that added or removed the record, or changed nothing. */
function changedFields(line: Line): string[] | null {
	const { before, after } = line;
	if (!before || !after) return null;
	const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((k) => !same(before[k], after[k]));
	return keys.length ? keys : null;
}

const pick = (row: Row, keys: string[] | null): Row => (keys ? Object.fromEntries(keys.map((k) => [k, row[k] ?? null])) : row);

/**
 * Why one line cannot be undone now, or null when its record is still as the line left it.
 * With `only`, just those fields have to be as the line left them.
 */
async function whyNot(t: Db, orgId: string, line: Line, only: string[] | null = null): Promise<string | null> {
	if (line.undone_at) return 'That change was already undone.';
	if (line.undoes) return 'An Undo cannot itself be undone. Make the change again.';
	if (!line.before && !line.after) return 'This change was a whole list at once, so it cannot be undone in one step.';
	const table = line.table_name as Tracked;
	if (!isTracked(table)) return 'That change cannot be undone.';
	const current = plain(await findRecord(t, orgId, table, line.record_key));
	const after = line.after;
	if (after && current) {
		// An insert's line written before its system columns were left out may still carry them (PF10).
		const system = line.before ? [] : (SYSTEM_COLUMNS[table] ?? []);
		for (const k of only ?? Object.keys(after)) {
			if (system.includes(k)) continue;
			if (!same(current[k], after[k])) return 'It has changed again since, so the app cannot put it back.';
		}
	}
	if (after && !current) return 'It has been removed since.';
	if (!after && current) return 'It is back already.';
	return null;
}

/**
 * Reverses one history line while the record is still as the line left it. A
 * line that belongs to a batch reverses every line of the batch, newest first,
 * each under that same check, all or nothing: one record changed since refuses
 * the whole Undo and reverses nothing. Writes its own lines, which point at the
 * ones they reversed; the lines of one batch's Undo share a new batch.
 *
 * `beforeUndo`, when given, runs inside the same locked transaction before any
 * line is reversed; returning a reason refuses the whole Undo without changing
 * any row. `afterUndo`, when given, runs inside the same transaction once every
 * line is reversed, with the lines it reversed, newest first. The synced Undo
 * step passes them in (`undoWithSheetLog`), so this module imports nothing from
 * sync (PF21).
 *
 * `onlyChanged` compares and restores just the fields each edit changed, so a later
 * change to something else on the same record neither blocks the Undo nor is lost by it.
 */
export async function undo(
	db: Db,
	orgId: string,
	changeId: string,
	by: string,
	afterUndo?: (t: Db, lines: ChangeRow[]) => Promise<void>,
	beforeUndo?: (t: Db, lines: ChangeRow[]) => Promise<string | null>,
	{ onlyChanged = false }: { onlyChanged?: boolean } = {}
): Promise<UndoResult> {
	try {
		return await db.transaction(async (tx) => {
			const t = tx as unknown as Db;
			await lockGroup(t, orgId);
			const scoped = forOrg(t, orgId);
			const [line] = await scoped.select(schema.change, eq(schema.change.id, changeId));
			if (!line) return { ok: false, why: 'That change is not in the history.' } as UndoResult;
			if (line.undoes) return { ok: false, why: 'An Undo cannot itself be undone. Make the change again.' } as UndoResult;
			// Newest first. logChange keeps `at` strictly increasing within a batch, so the order is exact.
			const lines = line.batch
				? (await scoped.select(schema.change, eq(schema.change.batch, line.batch)))
						.filter((l) => !l.undoes)
						.sort((a, b) => b.at.getTime() - a.at.getTime())
				: [line];
			if (lines.length === 0) return { ok: false, why: 'That change cannot be undone.' } as UndoResult;
			if (beforeUndo) {
				const why = await beforeUndo(t, lines);
				if (why) return { ok: false, why } as UndoResult;
			}
			const undoBatch = lines.length > 1 ? newBatch() : null;
			for (const l of lines) {
				const only = onlyChanged ? changedFields(l) : null;
				const why = await whyNot(t, orgId, l, only);
				if (why) throw new Refused(why);
				const before = l.before && pick(l.before, only);
				const after = l.after && pick(l.after, only);
				if (l.table_name === 'org') {
					const { id: _id, ...fields } = revive('org', before!);
					await t.update(schema.org).set(fields as never).where(eq(schema.org.id, orgId));
				} else {
					const spec = TRACKED[l.table_name as keyof typeof TRACKED];
					if (!before) {
						await scoped.delete(spec.table, eq(spec.key, l.record_key));
					} else if (!after) {
						await scoped.insert(spec.table as never, revive(l.table_name as Tracked, before) as never);
					} else {
						const { id: _id, ...fields } = revive(l.table_name as Tracked, before);
						await scoped.update(spec.table as never, fields as never, eq(spec.key, l.record_key));
					}
				}
				await scoped.update(schema.change, { undone_at: new Date() }, eq(schema.change.id, l.id));
				await scoped.insert(schema.change, {
					at: new Date(),
					by,
					words: `Undid: ${l.words}`,
					table_name: l.table_name,
					record_key: l.record_key,
					before: after,
					after: before,
					undoes: l.id,
					batch: undoBatch
				});
			}
			if (afterUndo) await afterUndo(t, lines);
			return { ok: true, words: `Undone. ${line.words}` } as UndoResult;
		});
	} catch (e) {
		if (e instanceof Refused) return { ok: false, why: e.message };
		throw e;
	}
}

/** The newest history lines first. */
export async function recentChanges(db: Db, orgId: string, since?: Date, limit = 200) {
	const rows = await forOrg(db, orgId).select(
		schema.change,
		since ? gt(schema.change.at, since) : undefined
	);
	return rows.sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, limit);
}

/** Runs `fn` in one transaction under the group's lock. */
export async function inGroup<T>(db: Db, orgId: string, fn: (t: Db) => Promise<T>): Promise<T> {
	return db.transaction(async (tx) => {
		const t = tx as unknown as Db;
		await lockGroup(t, orgId);
		return fn(t);
	});
}

type Who = { by: string; words: string; batch?: string };

/**
 * Columns a read, the drain or `syncStack` sets as system state, untracked
 * (PF10). An insert's line leaves them out, so a link made later never blocks
 * the insert's Undo.
 */
const SYSTEM_COLUMNS: Partial<Record<Tracked, string[]>> = {
	sheet_stack: ['sheet_log_id', 'unlinked_at', 'closed_at']
};

const booked = (state: unknown) => (BOOKED as readonly unknown[]).includes(state);

/**
 * The first-seen stamps the app sets as it writes (Messages by step): a booking
 * made booked or confirmed, and a person added. A booking that was booked
 * already, or carries a stamp, keeps what it has.
 */
function withFirstSeen(table: Tracked, values: Row, before: Row | null): Row {
	if (table === 'booking' && booked(values.state) && values.booked_seen_at == null) {
		// `== null` covers a stamp not in the values and one set to null: either way the app stamps it.
		if (!before || (!booked(before.state) && before.booked_seen_at == null)) return { ...values, booked_seen_at: new Date() };
	}
	if (table === 'person' && !before && values.first_seen_at == null) return { ...values, first_seen_at: new Date() };
	return values;
}

/** Inserts one record and logs it, without its system columns (PF10). */
export async function insertTracked(
	t: Db,
	orgId: string,
	who: Who,
	table: OrgTracked,
	values: Row
): Promise<{ row: Row; change: string }> {
	values = withFirstSeen(table, values, null);
	const spec = TRACKED[table];
	const [row] = (await forOrg(t, orgId).insert(spec.table as never, values as never)) as Row[];
	const key = String(row[spec.key.name]);
	const after = Object.fromEntries(Object.entries(row).filter(([k]) => !SYSTEM_COLUMNS[table]?.includes(k)));
	const change = await logChange(t, orgId, { ...who, table, key, before: null, after });
	return { row, change };
}

/** Changes one record and logs what it was and what it became. Null when there is no such record. */
export async function updateTracked(
	t: Db,
	orgId: string,
	who: Who,
	table: OrgTracked,
	key: string,
	set: Row
): Promise<{ before: Row; after: Row; change: string } | null> {
	const spec = TRACKED[table];
	const before = await findRecord(t, orgId, table, key);
	if (!before) return null;
	set = withFirstSeen(table, set, before);
	await forOrg(t, orgId).update(spec.table as never, set as never, eq(spec.key, key));
	const after = (await findRecord(t, orgId, table, key))!;
	const change = await logChange(t, orgId, { ...who, table, key, before, after });
	return { before, after, change };
}

/** Removes one record and logs it, so Undo can put it back. */
export async function deleteTracked(
	t: Db,
	orgId: string,
	who: Who,
	table: OrgTracked,
	key: string
): Promise<string | null> {
	const spec = TRACKED[table];
	const before = await findRecord(t, orgId, table, key);
	if (!before) return null;
	await forOrg(t, orgId).delete(spec.table, eq(spec.key, key));
	return logChange(t, orgId, { ...who, table, key, before, after: null });
}
