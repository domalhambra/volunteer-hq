import { eq, gt, sql } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';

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
	message_sent: { table: schema.message_sent, key: schema.message_sent.id }
} as const satisfies Record<string, { table: PgTable & { org_id: PgColumn }; key: PgColumn }>;

export type Tracked = keyof typeof TRACKED;
type Row = Record<string, unknown>;

/** Dates become ISO text in a history line; Undo turns them back. */
const DATE_COLUMNS = new Set(['asked_at', 'answered_at', 'at', 'done_at', 'created_at', 'revoked_at', 'used_at']);

function plain(row: Row | null | undefined): Row | null {
	if (!row) return null;
	const out: Row = {};
	for (const [k, v] of Object.entries(row)) {
		if (k === 'org_id') continue;
		out[k] = v instanceof Date ? v.toISOString() : v;
	}
	return out;
}

function revive(row: Row): Row {
	const out: Row = {};
	for (const [k, v] of Object.entries(row)) {
		out[k] = DATE_COLUMNS.has(k) && typeof v === 'string' ? new Date(v) : v;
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
	line: { by: string; words: string; table: Tracked; key: string; before: Row | null; after: Row | null }
): Promise<string> {
	const [row] = await forOrg(t, orgId).insert(schema.change, {
		at: new Date(),
		by: line.by,
		words: line.words,
		table_name: line.table,
		record_key: line.key,
		before: plain(line.before),
		after: plain(line.after)
	});
	await t
		.update(schema.org)
		.set({ first_change_at: sql`coalesce(${schema.org.first_change_at}, now())` })
		.where(eq(schema.org.id, orgId));
	return row.id;
}

/** One record of a tracked table by its key, or undefined. */
export async function findRecord(t: Db, orgId: string, table: Tracked, key: string) {
	const spec = TRACKED[table];
	const [row] = await forOrg(t, orgId).select(spec.table, eq(spec.key, key));
	return row as Row | undefined;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export type UndoResult = { ok: true; words: string } | { ok: false; why: string };

/**
 * Reverses one history line while the record is still as the line left it.
 * Writes its own line, which points at the one it reversed.
 */
export async function undo(db: Db, orgId: string, changeId: string, by: string): Promise<UndoResult> {
	return db.transaction(async (tx) => {
		const t = tx as unknown as Db;
		await lockGroup(t, orgId);
		const scoped = forOrg(t, orgId);
		const [line] = await scoped.select(schema.change, eq(schema.change.id, changeId));
		if (!line) return { ok: false, why: 'That change is not in the history.' };
		if (line.undone_at) return { ok: false, why: 'That change was already undone.' };
		if (line.undoes) return { ok: false, why: 'An Undo cannot itself be undone. Make the change again.' };
		if (!line.before && !line.after) return { ok: false, why: 'This change was a whole list at once, so it cannot be undone in one step.' };
		const table = line.table_name as Tracked;
		const spec = TRACKED[table];
		if (!spec) return { ok: false, why: 'That change cannot be undone.' };
		const current = plain(await findRecord(t, orgId, table, line.record_key));
		const after = line.after;
		const before = line.before;
		if (after && current) {
			for (const k of Object.keys(after)) {
				if (!same(current[k], after[k])) {
					return { ok: false, why: 'It has changed again since, so the app cannot put it back.' };
				}
			}
		}
		if (after && !current) return { ok: false, why: 'It has been removed since.' };
		if (!after && current) return { ok: false, why: 'It is back already.' };

		if (!before) {
			await scoped.delete(spec.table, eq(spec.key, line.record_key));
		} else if (!after) {
			await scoped.insert(spec.table as never, revive(before) as never);
		} else {
			const { id: _id, ...fields } = revive(before);
			await scoped.update(spec.table as never, fields as never, eq(spec.key, line.record_key));
		}
		await scoped.update(schema.change, { undone_at: new Date() }, eq(schema.change.id, line.id));
		await scoped.insert(schema.change, {
			at: new Date(),
			by,
			words: `Undid: ${line.words}`,
			table_name: line.table_name,
			record_key: line.record_key,
			before: after,
			after: before,
			undoes: line.id
		});
		return { ok: true, words: `Undone. ${line.words}` };
	});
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

type Who = { by: string; words: string };

/** Inserts one record and logs it. */
export async function insertTracked(
	t: Db,
	orgId: string,
	who: Who,
	table: Tracked,
	values: Row
): Promise<{ row: Row; change: string }> {
	const spec = TRACKED[table];
	const [row] = (await forOrg(t, orgId).insert(spec.table as never, values as never)) as Row[];
	const key = String(row[spec.key.name]);
	const change = await logChange(t, orgId, { ...who, table, key, before: null, after: row });
	return { row, change };
}

/** Changes one record and logs what it was and what it became. Null when there is no such record. */
export async function updateTracked(
	t: Db,
	orgId: string,
	who: Who,
	table: Tracked,
	key: string,
	set: Row
): Promise<{ before: Row; after: Row; change: string } | null> {
	const spec = TRACKED[table];
	const before = await findRecord(t, orgId, table, key);
	if (!before) return null;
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
	table: Tracked,
	key: string
): Promise<string | null> {
	const spec = TRACKED[table];
	const before = await findRecord(t, orgId, table, key);
	if (!before) return null;
	await forOrg(t, orgId).delete(spec.table, eq(spec.key, key));
	return logChange(t, orgId, { ...who, table, key, before, after: null });
}
