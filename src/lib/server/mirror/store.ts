import { randomUUID } from 'node:crypto';
import { shiftWords } from '../app/book';
import { keepPendingBuddies } from '../app/buddy';
import { logChange } from '../app/history';
import { queuePendingReports } from '../app/report';
import { and, eq, getTableColumns, getTableName, gte, inArray, isNotNull, isNull, lt, notInArray, or, sql } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { isBlank } from '../../workbook/cells';
import type { ReadResult } from '../../workbook/read';
import { norm } from '../../workbook/keys';
import { BUDDY_COLUMN, ID_HEADER, LINK_HEADER, TABS, type Cell } from '../../workbook/shape';
import { writesWorkbook } from '../app/mode';
import { checkTemplate } from '../../schedule/templates';
import { moveBookingKey } from '../app/bookingKey';
import { captureStuckBookings, markDroppedBookings, queueWrite, reapplyPending } from '../sync/outbox';
import { rowIdOf } from '../sync/shiftCells';
import { checkStackLinks, sheetLogRowsInFlight } from '../sync/sheetLog';
import { newlyAdded, newlyBooked } from './firstSeen';
import {
	detectPeopleSort,
	detectSheetLogSort,
	detectShiftsSort,
	PeopleSortedError,
	SheetLogSortedError,
	sheetLogIdentityFromCells,
	ShiftsSortedError,
	shiftIdentityFromCells,
	type IncomingPersonIdentity,
	type StoredPersonIdentity
} from './peopleSortGuard';

export { PeopleSortedError, SheetLogSortedError, ShiftsSortedError };

/** A read that found every tab and header. */
export type ReadOk = Extract<ReadResult, { ok: true }>;

/** The rows on a tab with an ID column whose ID cell is blank, so a later step can stamp them. */
export function rowsMissingIds(result: ReadOk): { tab: string; sourceRow: number }[] {
	return result.missingIds;
}

/** The group has moved over: the app is the place to edit, and the workbook is no longer read. */
export class GroupMovedError extends Error {
	constructor() {
		super('the group has moved over, so the workbook is no longer read');
		this.name = 'GroupMovedError';
	}
}

/** The workbook was disconnected or changed after it was fetched, so the read is dropped. Nothing was written. */
export class WorkbookChangedError extends Error {
	constructor() {
		super('the workbook was disconnected or changed during the read');
		this.name = 'WorkbookChangedError';
	}
}

/**
 * A newer read already landed (the group's `last_matched_at` is later than this
 * read's start), so this older one is dropped. Nothing was written.
 */
export class NewerReadError extends Error {
	constructor() {
		super('a newer read already landed');
		this.name = 'NewerReadError';
	}
}

/**
 * Storing failed and nothing changed. Carries the Postgres error code only:
 * the driver's own error holds the query's parameters, which are cell values.
 */
export class StoreError extends Error {
	constructor(readonly code: string | undefined) {
		super(`storing the read failed${code ? ` (Postgres ${code})` : ''}`);
		this.name = 'StoreError';
	}
}

const KEEP_RUNS_MS = 7 * 86_400_000;
/** Rows per insert, well under Postgres's limit of 65,535 parameters for the widest table. */
const CHUNK = 500;

type MirroredTable =
	| typeof schema.person
	| typeof schema.place
	| typeof schema.event
	| typeof schema.shift
	| typeof schema.booking
	| typeof schema.availability
	| typeof schema.sheet_request
	| typeof schema.handoff
	| typeof schema.count_change
	| typeof schema.count_source
	| typeof schema.home_setting
	| typeof schema.email_template;

type Batch = { table: MirroredTable; rows: { source_key: string }[] };
/** Pairs a table with its rows so the types check each mapping. */
const batch = <T extends MirroredTable>(
	table: T,
	rows: Omit<T['$inferInsert'], 'id' | 'org_id'>[]
): Batch => ({ table, rows });

const chunks = <T>(list: T[]) =>
	Array.from({ length: Math.ceil(list.length / CHUNK) }, (_, i) =>
		list.slice(i * CHUNK, (i + 1) * CHUNK)
	);

/**
 * Stores one good read as the group's mirror, in one transaction. A second read
 * for the same group waits on the lock. Each mirrored table is upserted by key,
 * so a row keeps its id from read to read, and rows the read no longer has are
 * deleted. The original rows and the Problems list are replaced whole. Nothing
 * is logged. Throws `GroupMovedError` for a group that has moved over,
 * `WorkbookChangedError` when the workbook changed after the fetch,
 * `NewerReadError` when a read that started later already stored, and
 * `StoreError` for anything else; in every case the last good read stays whole.
 */
export async function applyRead(
	db: Db,
	orgId: string,
	result: ReadOk,
	now: Date,
	fetchedWorkbookId?: string
): Promise<{ runId: string; excludedOpenIds: Set<string> }> {
	try {
		return await store(db, orgId, result, now, fetchedWorkbookId);
	} catch (error) {
		if (
			error instanceof GroupMovedError ||
			error instanceof WorkbookChangedError ||
			error instanceof NewerReadError ||
			error instanceof PeopleSortedError ||
			error instanceof ShiftsSortedError ||
			error instanceof SheetLogSortedError
		)
			throw error;
		throw new StoreError(postgresCode(error));
	}
}

/** The SQLSTATE of a Postgres error, here or as the cause of the driver's error. */
function postgresCode(error: unknown): string | undefined {
	for (let e = error; e && typeof e === 'object'; e = (e as { cause?: unknown }).cause) {
		const code = (e as { code?: unknown }).code;
		if (typeof code === 'string') return code;
	}
	return undefined;
}

async function store(
	db: Db,
	orgId: string,
	result: ReadOk,
	now: Date,
	fetchedWorkbookId?: string
) {
	return db.transaction(async (tx) => {
		const t = tx as unknown as Db;
		await t.execute(sql`select pg_advisory_xact_lock(hashtext(${orgId}))`);

		// `org` has no org_id, so it is read and changed by its id.
		const [group] = await t
			.select({
				mode: schema.org.mode,
				workbookId: schema.org.workbook_id,
				lastMatchedAt: schema.org.last_matched_at,
				timeZone: schema.org.time_zone,
				peopleSortAcceptedAt: schema.org.people_sort_accepted_at,
				shiftsSortAcceptedAt: schema.org.shifts_sort_accepted_at,
				sheetLogSortAcceptedAt: schema.org.sheet_log_sort_accepted_at
			})
			.from(schema.org)
			.where(eq(schema.org.id, orgId));
		if (!group) throw new Error('no such group');
		if (group.mode === 'moved') throw new GroupMovedError();
		// A read that fetched before a stop or a change must not write after it.
		if (fetchedWorkbookId !== undefined && group.workbookId !== fetchedWorkbookId) {
			throw new WorkbookChangedError();
		}
		// A read that started earlier than the one already stored is older news.
		if (group.lastMatchedAt && group.lastMatchedAt > now) throw new NewerReadError();

		const scoped = forOrg(t, orgId);
		const latestOk =
			!group.peopleSortAcceptedAt || !group.shiftsSortAcceptedAt || !group.sheetLogSortAcceptedAt
				? await latestOkRun(t, orgId)
				: undefined;
		if (!group.peopleSortAcceptedAt) {
			const sortCheck = detectPeopleSort(
				await storedPeopleIdentities(t, orgId, latestOk),
				incomingPeopleIdentities(result)
			);
			if (sortCheck.suspected) throw new PeopleSortedError(sortCheck.changed, sortCheck.anchored);
		}
		if (!group.shiftsSortAcceptedAt) {
			const sortCheck = detectShiftsSort(
				await storedTabRows(t, orgId, latestOk, TABS.shifts.name, shiftIdentityFromCells),
				incomingTabRows(result, TABS.shifts.name, shiftIdentityFromCells)
			);
			if (sortCheck.suspected) throw new ShiftsSortedError(sortCheck.changed, sortCheck.anchored);
		}
		if (!group.sheetLogSortAcceptedAt) {
			const sortCheck = detectSheetLogSort(
				await storedTabRows(t, orgId, latestOk, TABS.sheetLog.name, sheetLogIdentityFromCells),
				incomingTabRows(result, TABS.sheetLog.name, sheetLogIdentityFromCells)
			);
			if (sortCheck.suspected) throw new SheetLogSortedError(sortCheck.changed, sortCheck.anchored);
		}
		await rekeyPeople(t, orgId, result);
		const synced = writesWorkbook(group.mode);
		const stuck = synced ? await captureStuckBookings(t, orgId) : [];
		const clearedCancels = synced ? await findClearedCancels(t, orgId, result) : [];
		const excludedOpenIds = new Set(clearedCancels.map((c) => c.sheetId));
		for (const { table, rows } of mirrorBatches(result, now, excludedOpenIds)) {
			if (table === schema.booking) {
				await carryOverKeys(t, orgId, rows as BookingRow[]);
				await releaseGoneBookings(t, orgId, rows as BookingRow[], now);
			}
			const fresh = await firstSeenKeys(t, orgId, table, rows);
			// A workbook without Buddy on its tab leaves the app's answer as it is.
			const hasShiftBuddy = result.columns[TABS.shifts.name]?.[BUDDY_COLUMN] !== undefined;
			const hasPersonBuddy = result.columns[TABS.people.name]?.[BUDDY_COLUMN] !== undefined;
			const alsoKept: string[] = [];
			if (table === schema.booking) {
				if (!hasShiftBuddy) alsoKept.push('wants_buddy');
			}
			// People's Requested buddy left in phase 4 (2026-12-08): a request is the app's, and a read keeps it.
			// People's Buddy holds Wants Buddy or No Buddy Wanted (2026-12-10).
			if (table === schema.person) {
				alsoKept.push('requested_buddy');
				if (!hasPersonBuddy) alsoKept.push('wants_buddy');
			}
			await upsert(t, orgId, table, rows, alsoKept);
			// Went and No-show on Shifts (2026-12-08) set the after-shift record; any other status leaves the app's.
			if (table === schema.booking) {
				for (const b of result.bookings) {
					if (!b.attendance) continue;
					await scoped.update(schema.booking, { attendance: b.attendance === 'came' ? 'showed' : 'no-show' }, eq(schema.booking.source_key, b.key));
				}
			}
			await stampFirstSeen(t, orgId, table, fresh, now);
			// One statement removes the rows this read no longer has, with no round trip to list them.
			const keep = rows.map((r) => r.source_key);
			await scoped.delete(table, keep.length ? notInArray(table.source_key, keep) : undefined);
		}

		await scoped.delete(schema.import_row);
		await scoped.delete(schema.problem);
		await scoped.delete(schema.priority_star);
		for (const part of chunks(result.priorityStars)) {
			await t.insert(schema.priority_star).values(
				part.map((s) => ({
					org_id: orgId,
					place: s.place,
					place_key: norm(s.place),
					date: s.date,
					row_number: s.row
				}))
			);
		}
		await scoped.delete(
			schema.import_run,
			lt(schema.import_run.started_at, new Date(now.getTime() - KEEP_RUNS_MS))
		);
		// The pre-stamped Sheet log rows, replaced whole; an ID on two rows is left
		// out, and so is a row with an app write this read cannot show yet (PF3).
		await scoped.delete(schema.sheet_log_open);
		const flying = await sheetLogRowsInFlight(t, orgId, now);
		for (const o of openSheetLogRows(result)) if (!flying.has(o.sheet_id)) await scoped.insert(schema.sheet_log_open, o);
		const [run] = await scoped.insert(schema.import_run, {
			started_at: now,
			ok: true,
			error_kind: null,
			counts: result.counts,
			columns: result.columns
		});

		// Bulk inserts: forOrg inserts one row at a time, so these set org_id themselves.
		for (const part of chunks(result.originals)) {
			await t.insert(schema.import_row).values(
				part.map((o) => ({
					org_id: orgId,
					run_id: run.id,
					tab: o.tab,
					row_number: o.row,
					cells: o.cells,
					target_table: o.targetTable,
					target_key: o.targetKey
				}))
			);
		}
		const extraProblems = [
			...(result.columns[TABS.people.name]?.[ID_HEADER] === undefined
				? [{ tab: TABS.people.name, row: 1, kind: 'no-id-column' as const, column: ID_HEADER }]
				: []),
			...(result.columns[TABS.shifts.name]?.[ID_HEADER] === undefined
				? [{ tab: TABS.shifts.name, row: 1, kind: 'no-id-column' as const, column: ID_HEADER }]
				: [])
		];
		for (const part of chunks([...result.problems, ...extraProblems])) {
			await t.insert(schema.problem).values(
				part.map((p) => ({
					org_id: orgId,
					tab: p.tab,
					row_number: p.row,
					kind: p.kind,
					column_name: p.column ?? null
				}))
			);
		}

		await scoped.update(
			schema.import_run,
			{ finished_at: new Date() },
			eq(schema.import_run.id, run.id)
		);
		await t
			.update(schema.org)
			.set({
				last_matched_at: now,
				last_read_error: null,
				people_sort_accepted_at: null,
				shifts_sort_accepted_at: null,
				sheet_log_sort_accepted_at: null
			})
			.where(eq(schema.org.id, orgId));
		// A synced group's writes the sheet does not show yet stay in the app; cleared
		// cancels are restored as Cancelled before pending writes reapply, and each
		// stack's Sheet log row is checked against its person (W5).
		if (synced) {
			await reapplyPending(t, orgId);
			await handleClearedCancels(t, orgId, group.timeZone, now, clearedCancels);
			await markDroppedBookings(t, orgId, stuck, now);
			await keepPendingBuddies(t, orgId, now);
			await checkStackLinks(t, orgId, now);
			await queuePendingReports(t, orgId);
		}
		return { runId: run.id, excludedOpenIds };
	});
}

type ClearedCancel = {
	booking: typeof schema.booking.$inferSelect;
	shift: typeof schema.shift.$inferSelect | undefined;
	sheetId: string;
};

/**
 * Finds cancelled bookings in a synced group whose Shifts row X was cleared in
 * the workbook (both Volunteer and Status blank) while its replacement row R
 * (written by `reopenRow`) still exists in the read.
 */
async function findClearedCancels(t: Db, orgId: string, result: ReadOk): Promise<ClearedCancel[]> {
	const scoped = forOrg(t, orgId);
	const cancelled = await scoped.select(schema.booking, eq(schema.booking.state, 'cancelled'));
	const candidates = cancelled
		.map((booking) => ({ booking, sheetId: rowIdOf(booking) }))
		.filter((c): c is { booking: typeof schema.booking.$inferSelect; sheetId: string } => !!c.sheetId);
	if (candidates.length === 0) return [];

	const cols = result.columns[TABS.shifts.name];
	const idCol = cols?.[ID_HEADER];
	const volCol = cols?.['Volunteer'];
	const stCol = cols?.['Status'];
	if (idCol === undefined || volCol === undefined || stCol === undefined) return [];

	const rowsById = new Map<string, ReadOk['originals'][number][]>();
	for (const o of result.originals) {
		if (o.tab !== TABS.shifts.name) continue;
		const id = String(o.cells[idCol] ?? '').trim();
		if (!id) continue;
		const list = rowsById.get(id);
		if (list) list.push(o);
		else rowsById.set(id, [o]);
	}

	const sw = schema.sheet_write;
	const appends = await scoped.select(
		sw,
		and(eq(sw.tab, TABS.shifts.name), eq(sw.kind, 'append'), isNotNull(sw.written_at))
	);
	appends.sort(
		(a, b) =>
			(b.written_at?.getTime() ?? 0) - (a.written_at?.getTime() ?? 0) ||
			b.created_at.getTime() - a.created_at.getTime()
	);
	const replacementById = new Map<string, string>();
	for (const w of appends) {
		const target = w.expect?.[ID_HEADER];
		if (target && !replacementById.has(target)) replacementById.set(target, w.sheet_id);
	}

	const shiftKeys = [...new Set(candidates.map((c) => c.booking.shift_key))];
	const shifts = shiftKeys.length
		? await scoped.select(schema.shift, inArray(schema.shift.source_key, shiftKeys))
		: [];
	const shiftByKey = new Map(shifts.map((s) => [s.source_key, s]));

	const out: ClearedCancel[] = [];
	const seenIds = new Set<string>();
	for (const { booking, sheetId } of candidates) {
		if (seenIds.has(sheetId)) continue;
		const rows = rowsById.get(sheetId);
		if (rows?.length !== 1) continue;
		const row = rows[0];
		if (!isBlank(row.cells[volCol]) || !isBlank(row.cells[stCol])) continue;
		const replacementId = replacementById.get(sheetId);
		if (!replacementId || !rowsById.has(replacementId)) continue;
		seenIds.add(sheetId);
		out.push({ booking, shift: shiftByKey.get(booking.shift_key), sheetId });
	}
	return out;
}

/**
 * Queues `{ Status: 'Cancelled' }` expecting `{ Volunteer: '', Status: '' }`
 * for each cleared cancel that does not already have a pending update write,
 * keeps its booking record so future reads remember it until drained, and logs
 * an organizer-facing change entry.
 */
async function handleClearedCancels(
	t: Db,
	orgId: string,
	timeZone: string,
	now: Date,
	clearedCancels: ClearedCancel[]
): Promise<void> {
	if (clearedCancels.length === 0) return;
	const scoped = forOrg(t, orgId);
	const sw = schema.sheet_write;
	const pendingWrites = await scoped.select(
		sw,
		and(
			eq(sw.tab, TABS.shifts.name),
			eq(sw.kind, 'update'),
			isNull(sw.written_at),
			isNull(sw.held_at),
			isNull(sw.given_up_at)
		)
	);
	const pendingIds = new Set(pendingWrites.map((w) => w.sheet_id));

	for (const { booking, shift, sheetId } of clearedCancels) {
		if (pendingIds.has(sheetId)) continue;
		const [existing] = await scoped.select(schema.booking, eq(schema.booking.source_key, booking.source_key));
		if (!existing) {
			const { org_id: _org, ...rest } = booking;
			await scoped.insert(schema.booking, rest);
		}
		await queueWrite(t, orgId, {
			tab: TABS.shifts.name,
			sheetId,
			kind: 'update',
			recordKey: booking.source_key,
			cells: { Status: 'Cancelled' },
			expect: { Volunteer: '', Status: '' }
		});
		pendingIds.add(sheetId);
		const [currentShift] = await scoped.select(schema.shift, eq(schema.shift.source_key, booking.shift_key));
		const s = currentShift ?? shift;
		const label = s ? await shiftWords(t, orgId, s, timeZone, now) : 'A shift';
		await logChange(t, orgId, {
			by: 'The app',
			words: `${label}: a cancelled row was cleared, so it would have added an extra spot. It is marked Cancelled again.`,
			table: 'booking',
			key: booking.source_key,
			before: null,
			after: null
		});
	}
}

/** Open Sheet log rows whose ID is on no other Sheet log row, stamped or not. */
function openSheetLogRows(result: ReadOk): { sheet_id: string; row: number }[] {
	const idCol = result.columns[TABS.sheetLog.name]?.[ID_HEADER];
	const seen = new Map<string, number>();
	const bump = (id: string) => seen.set(id, (seen.get(id) ?? 0) + 1);
	for (const o of result.openSheetLogIds) bump(o.sheetId);
	if (idCol !== undefined) {
		for (const o of result.originals) {
			const id = o.tab === TABS.sheetLog.name ? String(o.cells[idCol] ?? '').trim() : '';
			if (id) bump(id);
		}
	}
	return result.openSheetLogIds
		.filter((o) => seen.get(o.sheetId) === 1)
		.map((o) => ({ sheet_id: o.sheetId, row: o.row }));
}

type BookingRow = { source_key: string; source_row: number; person_key: string; shift_key: string; state: string };

/**
 * When a Shifts row gains an ID (the app stamped it, or someone typed one), its
 * booking's key changes from `booking:<person>|<shift>` to `row:<ID>`. Before the
 * read stores, each new `row:` booking takes over the booking this read drops
 * for the same person on the same shift (the same sheet row first), so it keeps
 * its id, the columns only the app writes, and everything the app tied to the
 * old key: messages marked sent or dismissed, "Not now", history
 * lines and queued writes. Runs in the read's transaction.
 */
async function carryOverKeys(t: Db, orgId: string, incoming: BookingRow[]) {
	const scoped = forOrg(t, orgId);
	const existing = await scoped.select(schema.booking);
	const had = new Set(existing.map((b) => b.source_key));
	const keeps = new Set(incoming.map((b) => b.source_key));
	const dropped = existing.filter((b) => b.source_key.startsWith('booking:') && !keeps.has(b.source_key));
	for (const b of incoming) {
		if (!b.source_key.startsWith('row:') || had.has(b.source_key)) continue;
		const same = dropped.filter((d) => d.person_key === b.person_key && d.shift_key === b.shift_key);
		const old = same.find((d) => d.source_row === b.source_row) ?? same[0];
		if (!old) continue;
		dropped.splice(dropped.indexOf(old), 1);
		await rekey(t, orgId, old.source_key, b.source_key);
	}
}

/**
 * After `carryOverKeys`, before the read stores: a plan or report on a Shifts
 * row whose volunteer changed moves to a `gone:` key. Otherwise the next person on that Shifts row would take
 * over the last person's sheets answer. Runs in the read's transaction.
 */
async function releaseGoneBookings(t: Db, orgId: string, incoming: BookingRow[], readAt: Date) {
	const scoped = forOrg(t, orgId);
	const seen = new Map(incoming.map((b) => [b.source_key, b.person_key]));
	// A booking whose own write this read cannot show yet (waiting, or landed after it began) is the app's news: it keeps its plan.
	const sw = schema.sheet_write;
	const flying = new Set(
		(await scoped.select(sw, and(isNull(sw.held_at), isNull(sw.given_up_at), or(isNull(sw.written_at), gte(sw.written_at, readAt))))).map((w) => w.record_key)
	);
	for (const table of [schema.sheet_plan, schema.shift_report] as const) {
		for (const row of await scoped.select(table)) {
			const key = row.booking_key;
			// Only keys the workbook backs: an app record (`app:`, `gone:`) is the app's own.
			if (!key.startsWith('row:') && !key.startsWith('booking:')) continue;
			if (flying.has(key)) continue;
			const person = seen.get(key);
			// The row now holds someone else. A booking only gone from the read keeps its plan:
			// organizers still act on a cleared booking's stack by its key (11).
			const stale = person !== undefined && person !== row.person_key;
			if (stale) await scoped.update(table, { booking_key: `gone:${randomUUID()}` }, eq(table.id, row.id));
		}
	}
}

/**
 * The keys of the rows this read sees for the first time: bookings now booked
 * or confirmed that were absent or not booked before, and people that were
 * absent. Read before the upsert. An empty table (a first read, or a reconnect
 * after Stop) gives none. For bookings it runs after `carryOverKeys`, so a row
 * that gained an ID counts as seen under its new key. None for other tables.
 */
async function firstSeenKeys(t: Db, orgId: string, table: MirroredTable, rows: { source_key: string }[]) {
	const scoped = forOrg(t, orgId);
	if (table === schema.booking) {
		const had = await scoped.select(schema.booking);
		const before = had.length ? new Map(had.map((b) => [b.source_key, b.state as string])) : null;
		return newlyBooked(before, (rows as BookingRow[]).map((b) => ({ key: b.source_key, state: b.state })));
	}
	if (table === schema.person) {
		const had = await scoped.select(schema.person);
		return newlyAdded(had.length ? new Set(had.map((p) => p.source_key)) : null, rows.map((p) => p.source_key));
	}
	return [];
}

/** Stamps those rows with the read's time, after the upsert. A row stamped already keeps its stamp. */
async function stampFirstSeen(t: Db, orgId: string, table: MirroredTable, keys: string[], now: Date) {
	const scoped = forOrg(t, orgId);
	for (const part of chunks(keys)) {
		if (table === schema.booking) {
			const b = schema.booking;
			await scoped.update(b, { booked_seen_at: now }, and(inArray(b.source_key, part), isNull(b.booked_seen_at)));
		} else if (table === schema.person) {
			const p = schema.person;
			await scoped.update(p, { first_seen_at: now }, and(inArray(p.source_key, part), isNull(p.first_seen_at)));
		}
	}
}

/** Moves one booking and every app record tied to its key from `from` to `to`. */
async function rekey(t: Db, orgId: string, from: string, to: string) {
	const scoped = forOrg(t, orgId);
	await scoped.update(schema.booking, { source_key: to }, eq(schema.booking.source_key, from));
	await scoped.update(
		schema.change,
		{ record_key: to },
		and(eq(schema.change.table_name, 'booking'), eq(schema.change.record_key, from))
	);
	await scoped.update(schema.sheet_write, { record_key: to }, eq(schema.sheet_write.record_key, from));
	// The sheets plan and the after-event report follow the booking (11).
	await moveBookingKey(t, orgId, from, to);
	// Messages and "Not now" items name a booking as `<kind>:<key>`.
	const suffix = `:${from}`;
	await t.execute(sql`update message_sent set about = left(about, length(about) - ${from.length}) || ${to}
		where org_id = ${orgId} and right(about, ${suffix.length}) = ${suffix}`);
	await t.execute(sql`update snooze set item = left(item, length(item) - ${from.length}) || ${to}
		where org_id = ${orgId} and right(item, ${suffix.length}) = ${suffix}`);
}

/**
 * When a People row keeps its hidden ID (`sheet_id`) under a new `source_key`
 * (for example, its email changed), moves the existing person and every record
 * keyed by `person_key` to the new key inside the read's transaction.
 * Rows without an ID, duplicate IDs, or keys that already belong to another
 * person keep today's behaviour.
 */
async function rekeyPeople(t: Db, orgId: string, result: ReadOk) {
	const scoped = forOrg(t, orgId);
	const existing = await scoped.select(schema.person);
	if (existing.length === 0) return;

	const incomingIdCount = new Map<string, number>();
	for (const p of result.people) {
		if (p.sheetId) incomingIdCount.set(p.sheetId, (incomingIdCount.get(p.sheetId) ?? 0) + 1);
	}
	const existingById = new Map<string, typeof schema.person.$inferSelect>();
	const existingIdCount = new Map<string, number>();
	const existingKeys = new Set<string>();
	for (const p of existing) {
		existingKeys.add(p.source_key);
		if (!p.sheet_id) continue;
		existingIdCount.set(p.sheet_id, (existingIdCount.get(p.sheet_id) ?? 0) + 1);
		existingById.set(p.sheet_id, p);
	}

	for (const p of result.people) {
		if (!p.sheetId || incomingIdCount.get(p.sheetId) !== 1 || existingIdCount.get(p.sheetId) !== 1) continue;
		const old = existingById.get(p.sheetId)!;
		if (old.source_key === p.key) continue;
		// Two rows merged or a key clash: do not move, leave today's behaviour.
		if (existingKeys.has(p.key)) continue;
		existingKeys.add(p.key);
		await rekeyPerson(t, orgId, old.source_key, p.key);
	}
}

function rekeyMessageAbout(about: string, from: string, to: string): string | null {
	if (about === `setup:${from}`) return `setup:${to}`;
	const linkPrefix = `link:${from}:`;
	if (about.startsWith(linkPrefix)) return `link:${to}:${about.slice(linkPrefix.length)}`;
	return null;
}

function rekeySnoozeItem(item: string, from: string, to: string): string | null {
	const aside = item.startsWith('aside:') ? 'aside:' : '';
	const rest = aside ? item.slice('aside:'.length) : item;
	if (rest === `blank-mismatch:${from}`) return `${aside}blank-mismatch:${to}`;
	if (rest === `sheets-unlogged:${from}`) return `${aside}sheets-unlogged:${to}`;
	for (const prefix of ['buddy:', 'petition-held:']) {
		const full = `${prefix}${from}:`;
		if (rest.startsWith(full)) return `${aside}${prefix}${to}:${rest.slice(full.length)}`;
	}
	return null;
}

/** Moves one person and every record tied to `from` to `to`, using `forOrg` for every query. */
async function rekeyPerson(t: Db, orgId: string, from: string, to: string) {
	if (from === to) return;
	const scoped = forOrg(t, orgId);

	await scoped.update(schema.person, { source_key: to }, eq(schema.person.source_key, from));

	for (const table of [
		schema.sheet_request,
		schema.signup_answer,
		schema.person_label,
		schema.note,
		schema.contact,
		schema.follow_up,
		schema.token,
		schema.sheet_stack,
		schema.run_suggestion,
		schema.sheet_ask
	] as const) {
		await scoped.update(table, { person_key: to }, eq(table.person_key, from));
	}

	await scoped.update(schema.handoff, { person_key: to }, eq(schema.handoff.person_key, from));
	await scoped.update(schema.handoff, { runner_key: to }, eq(schema.handoff.runner_key, from));
	await scoped.update(schema.sheet_run, { person_key: to }, eq(schema.sheet_run.person_key, from));
	await scoped.update(schema.sheet_run, { runner_key: to }, eq(schema.sheet_run.runner_key, from));

	const oldVolunteer = `volunteer:${from}`;
	const newVolunteer = `volunteer:${to}`;
	await scoped.update(schema.sheet_plan, { person_key: to }, eq(schema.sheet_plan.person_key, from));
	await scoped.update(schema.sheet_plan, { answered_by: newVolunteer }, eq(schema.sheet_plan.answered_by, oldVolunteer));
	await scoped.update(schema.shift_report, { person_key: to }, eq(schema.shift_report.person_key, from));
	await scoped.update(schema.shift_report, { return_who_key: to }, eq(schema.shift_report.return_who_key, from));
	await scoped.update(schema.shift_report, { answered_by: newVolunteer }, eq(schema.shift_report.answered_by, oldVolunteer));

	await scoped.update(
		schema.change,
		{ record_key: to },
		and(eq(schema.change.table_name, 'person'), eq(schema.change.record_key, from))
	);

	const avails = await scoped.select(schema.availability);
	const availKeys = new Set(avails.map((a) => a.source_key));
	const oldAvailPrefix = `availability:${from}:`;
	for (const a of avails) {
		if (a.person_key !== from) continue;
		let nextKey: string | undefined;
		if (a.source_key.startsWith(oldAvailPrefix)) {
			const candidate = `availability:${to}:${a.source_key.slice(oldAvailPrefix.length)}`;
			if (!availKeys.has(candidate)) {
				availKeys.add(candidate);
				nextKey = candidate;
			}
		}
		await scoped.update(
			schema.availability,
			{ person_key: to, ...(nextKey ? { source_key: nextKey } : {}) },
			eq(schema.availability.id, a.id)
		);
	}

	const bookings = await scoped.select(schema.booking);
	const bookingKeys = new Set(bookings.map((b) => b.source_key));
	const oldBookingPrefix = `booking:${from}|`;
	await scoped.update(schema.booking, { person_key: to }, eq(schema.booking.person_key, from));
	for (const b of bookings) {
		if (b.person_key !== from || !b.source_key.startsWith(oldBookingPrefix)) continue;
		const candidate = `booking:${to}|${b.source_key.slice(oldBookingPrefix.length)}`;
		if (bookingKeys.has(candidate)) continue;
		bookingKeys.add(candidate);
		await rekey(t, orgId, b.source_key, candidate);
	}

	const messages = await scoped.select(schema.message_sent);
	const abouts = new Set(messages.map((m) => m.about));
	for (const m of messages) {
		const nextAbout = rekeyMessageAbout(m.about, from, to);
		const moveAbout = nextAbout !== null && !abouts.has(nextAbout);
		if (moveAbout) abouts.add(nextAbout);
		if (m.person_key !== from && !moveAbout) continue;
		await scoped.update(
			schema.message_sent,
			{
				...(m.person_key === from ? { person_key: to } : {}),
				...(moveAbout ? { about: nextAbout } : {})
			},
			eq(schema.message_sent.id, m.id)
		);
	}

	const snoozes = await scoped.select(schema.snooze);
	const items = new Set(snoozes.map((s) => s.item));
	for (const s of snoozes) {
		const nextItem = rekeySnoozeItem(s.item, from, to);
		if (!nextItem || items.has(nextItem)) continue;
		items.add(nextItem);
		await scoped.update(schema.snooze, { item: nextItem }, eq(schema.snooze.id, s.id));
	}

	for (const w of await scoped.select(schema.sheet_write)) {
		const moveRecordKey = w.tab === 'People' && w.record_key === from;
		const rec = w.record;
		const hasRecPerson = !!rec && rec.person_key === from;
		const hasRecSource = moveRecordKey && !!rec && rec.source_key === from;
		if (!moveRecordKey && !hasRecPerson && !hasRecSource) continue;
		const nextRec =
			rec && (hasRecPerson || hasRecSource)
				? {
						...rec,
						...(hasRecPerson ? { person_key: to } : {}),
						...(hasRecSource ? { source_key: to } : {})
					}
				: undefined;
		await scoped.update(
			schema.sheet_write,
			{
				...(moveRecordKey ? { record_key: to } : {}),
				...(nextRec ? { record: nextRec } : {})
			},
			eq(schema.sheet_write.id, w.id)
		);
	}
}

/**
 * Inserts the group's rows, or updates the group's row with the same key. Every
 * row carries this org_id and the conflict target includes it, so the statement
 * reaches no other group's rows. The id is never changed.
 */
async function upsert(db: Db, orgId: string, table: MirroredTable, rows: object[], alsoKept: readonly string[] = []) {
	const columns = getTableColumns(table) as Record<string, PgColumn>;
	const kept = [...(schema.KEPT_ON_READ[getTableName(table)] ?? []), ...alsoKept];
	const set = Object.fromEntries(
		Object.entries(columns)
			.filter(([key]) => !['id', 'org_id', 'source_key', ...kept].includes(key))
			.map(([key, column]) => [key, sql.raw(`excluded."${column.name}"`)])
	);
	for (const part of chunks(rows)) {
		await db
			.insert(table)
			.values(part.map((row) => ({ ...row, org_id: orgId })) as never)
			.onConflictDoUpdate({ target: [columns.org_id, columns.source_key], set });
	}
}

/** Each mirrored table with its rows from the read: one column per record field. */
function mirrorBatches(r: ReadOk, now: Date = new Date(), excludedOpenIds: ReadonlySet<string> = new Set()): Batch[] {
	// Who collects, from the Sheet log row a booking's Stack ID names (2026-12-08).
	const pickerOf = new Map(r.sheetRequests.filter((s) => s.sheetId).map((s) => [s.sheetId!, s.whoPicksUp]));
	const home = r.homeData;
	const homeBatches = [
		batch(
			schema.count_change,
			(home?.changes ?? []).map((c) => ({
				source_key: `home:change:${c.row}`,
				source_row: c.row,
				sheet_id: null,
				on: c.on,
				source: c.source,
				with_circulator: c.withCirculator,
				in_field_hands: c.inFieldHands,
				validated: c.validated,
				change: c.change
			}))
		),
		batch(
			schema.count_source,
			(home?.sources ?? []).map((c) => ({
				source_key: `home:source:${c.row}`,
				source_row: c.row,
				sheet_id: null,
				source: c.source,
				with_circulator: c.withCirculator,
				in_field_hands: c.inFieldHands,
				validated: c.validated,
				as_of: c.asOf
			}))
		),
		batch(
			schema.home_setting,
			home
				? [
						{
							source_key: 'home:settings',
							source_row: 1,
							sheet_id: null,
							goal: home.settings.goal,
							deadline: home.settings.deadline,
							weekly_goal: home.settings.weeklyGoal,
							campaign_start: home.settings.campaignStart,
							campaign_end: home.settings.campaignEnd,
							overdue_days: home.settings.overdueDays
						}
					]
				: []
		)
	];
	const emailBatch = batch(
		schema.email_template,
		(r.emailTemplates ?? []).map((e) => {
			const c = checkTemplate(e.key, { subject: e.subject, body: e.body });
			return { source_key: e.key, source_row: e.row, sheet_id: null, subject: e.subject, body: e.body, tone: c.tone, check: c.kind };
		})
	);
	return [
		emailBatch,
		batch(
			schema.person,
			r.people.map((p) => ({
				source_key: p.key,
				source_row: p.sourceRow,
				sheet_id: p.sheetId ?? null,
				name: p.name,
				phone: p.phone,
				email: p.email,
				status: p.status,
				last_contact: p.lastContact,
				next_step: p.nextStep,
				ankits_category: p.ankitsCategory,
				volunteer_prospect: p.volunteerProspect,
				wants_to_petition_near: p.wantsToPetitionNear,
				home_quadrant: p.homeQuadrant,
				home_address: p.homeAddress,
				zip: p.zip,
				dc_resident: p.dcResident,
				notes: p.notes,
				ward: p.ward,
				list_year: p.listYear,
				van_id: p.vanId,
				unit: p.unit,
				drop_off_instructions: p.dropOffInstructions,
				usual_days: p.usualDays,
				usual_times: p.usualTimes,
				setup_on_file: p.setupOnFile,
				requested_buddy: null,
				wants_buddy: p.wantsBuddy,
				welcome_sent: p.welcomeSent,
				source_tab: p.sourceTab,
				is_new: p.isNew
			}))
		),
		batch(
			schema.place,
			r.places.map((p) => ({
				source_key: p.key,
				source_row: p.sourceRow,
				sheet_id: p.sheetId ?? null,
				name: p.name,
				area: p.area,
				quadrant: p.quadrant,
				days: p.days,
				people_wanted: p.peopleWanted,
				send_volunteers: p.sendVolunteers,
				address: p.address,
				priority: p.priority
			}))
		),
		batch(
			schema.event,
			r.events.map((e) => ({
				source_key: e.key,
				source_row: e.sourceRow,
				sheet_id: e.sheetId ?? null,
				date: e.date,
				event: e.event,
				address: e.address,
				start_time: e.start,
				end_time: e.end,
				est_crowd: e.estCrowd,
				est_dc_residents: e.estDcResidents,
				whos_going: e.whosGoing,
				status: e.status,
				notes: e.notes,
				shifts_placed: e.shiftsPlaced,
				confidential: e.confidential,
				bookable: e.bookable,
				private: e.private,
				priority: e.priority
			}))
		),
		batch(
			schema.shift,
			r.shifts.map((s) => ({
				source_key: s.key,
				source_row: s.sourceRow,
				sheet_id: s.sheetId ?? null,
				place_key: s.placeKey,
				event_key: s.eventKey,
				date: s.date,
				start_time: s.start,
				end_time: s.end,
				spots: s.spots,
				open_sheet_ids: excludedOpenIds.size ? s.openSheetIds.filter((id) => !excludedOpenIds.has(id)) : s.openSheetIds
			}))
		),
		batch(
			schema.booking,
			r.bookings.map((b) => ({
				source_key: b.key,
				source_row: b.sourceRow,
				sheet_id: b.sheetId ?? null,
				person_key: b.personKey,
				shift_key: b.shiftKey,
				state: b.state,
				// Signatures, In field hands, Validated, Campaign contact and Wants to petition near left
				// Shifts in phase 4 (2026-12-08), and Caller on 2026-12-09: their database columns stay,
				// and a read leaves them blank.
				with_circulator: b.withCirculator,
				// Who collects of the stack's Sheet log row.
				retriever: (b.stackId && pickerOf.get(b.stackId)) || null,
				notes: b.notes,
				wants_buddy: b.wantsBuddy,
				stack_sheet_id: b.stackId
			}))
		),
		batch(
			schema.availability,
			r.availability.map((a) => ({
				source_key: a.key,
				source_row: a.sourceRow,
				sheet_id: a.sheetId ?? null,
				person_key: a.personKey,
				name: a.name,
				week_of: a.weekOf,
				mon: a.mon,
				tue: a.tue,
				wed: a.wed,
				thu: a.thu,
				fri: a.fri,
				sat: a.sat,
				sun: a.sun,
				times_they_can_do: a.timesTheyCanDo,
				areas_theyd_go_to: a.areasTheydGoTo,
				asked_on: a.askedOn,
				placed_that_week: a.placedThatWeek,
				notes: a.notes
			}))
		),
		batch(
			schema.sheet_request,
			r.sheetRequests.map((s) => ({
				source_key: s.key,
				source_row: s.sourceRow,
				sheet_id: s.sheetId ?? null,
				person_key: s.personKey,
				date_asked: s.dateAsked,
				volunteer: s.volunteer,
				home_address: s.homeAddress,
				home_quadrant: s.homeQuadrant,
				zip: s.zip,
				sheets_needed: s.sheetsNeeded,
				who_delivers: s.whoDelivers,
				delivered: s.delivered,
				notes: s.notes,
				who_picks_up: s.whoPicksUp,
				next_pickup: s.nextPickup,
				signatures_on_hand: s.signaturesOnHand,
				estimate_as_of: s.estimateAsOf
			}))
		),
		batch(
			schema.handoff,
			r.handoffs.map((h) => ({
				source_key: h.key,
				source_row: h.sourceRow,
				sheet_id: h.sheetId ?? null,
				person_key: h.personKey,
				date: h.date,
				what_happened: h.whatHappened,
				volunteer: h.volunteer,
				handed_by_or_to: h.handedByOrTo,
				sheets: h.sheets,
				signatures: h.signatures,
				where_text: h.where,
				notes: h.notes
			}))
		),
		...homeBatches
	];
}

type ImportRunRow = typeof schema.import_run.$inferSelect;

async function latestOkRun(t: Db, orgId: string): Promise<ImportRunRow | undefined> {
	const r = schema.import_run;
	const runs = await forOrg(t, orgId).select(
		r,
		and(eq(r.ok, true), sql`${r.started_at} = (select max(i.started_at) from import_run i where i.org_id = ${orgId} and i.ok)`)
	);
	return runs.sort((a, b) => b.started_at.getTime() - a.started_at.getTime())[0];
}

async function storedTabRows<T>(
	t: Db,
	orgId: string,
	latest: ImportRunRow | undefined,
	tab: string,
	mapRow: (cells: Cell[], cols: Record<string, number>) => T
): Promise<T[]> {
	const cols = latest?.columns?.[tab];
	if (!latest || !cols) return [];
	const rows = await forOrg(t, orgId).select(
		schema.import_row,
		and(eq(schema.import_row.run_id, latest.id), eq(schema.import_row.tab, tab))
	);
	return rows.map((r) => mapRow(r.cells, cols));
}

function incomingTabRows<T>(
	result: ReadOk,
	tab: string,
	mapRow: (cells: Cell[], cols: Record<string, number>) => T
): T[] {
	const cols = result.columns[tab];
	if (!cols) return [];
	return result.originals.filter((o) => o.tab === tab).map((o) => mapRow(o.cells, cols));
}

async function storedPeopleIdentities(
	t: Db,
	orgId: string,
	latest: ImportRunRow | undefined
): Promise<StoredPersonIdentity[]> {
	const scoped = forOrg(t, orgId);
	const cols = latest?.columns?.[TABS.people.name];
	if (latest && cols) {
		const rows = await scoped.select(
			schema.import_row,
			and(eq(schema.import_row.run_id, latest.id), eq(schema.import_row.tab, TABS.people.name))
		);
		if (rows.length > 0) {
			const at = (cells: Cell[], header: string): string | undefined => {
				const col = cols[header];
				if (col === undefined) return undefined;
				const v = cells[col];
				return v === null || v === undefined ? '' : String(v);
			};
			return rows.map((r) => ({
				sheetId: at(r.cells, ID_HEADER),
				name: at(r.cells, 'Name'),
				email: at(r.cells, 'Email'),
				phone: at(r.cells, 'Phone'),
				webAppLink: at(r.cells, LINK_HEADER),
				status: at(r.cells, 'Status')
			}));
		}
	}
	return (await scoped.select(schema.person)).map((p) => ({
		sheetId: p.sheet_id,
		name: p.name ?? '',
		email: p.email ?? '',
		phone: p.phone ?? '',
		webAppLink: undefined,
		status: p.status ?? ''
	}));
}

function incomingPeopleIdentities(result: ReadOk): IncomingPersonIdentity[] {
	const cols = result.columns[TABS.people.name] ?? {};
	const hasLink = cols[LINK_HEADER] !== undefined;
	return result.people.map((p) => ({
		sheetId: p.sheetId,
		name: p.name ?? '',
		email: p.email ?? '',
		phone: p.phone ?? '',
		webAppLink: hasLink ? (p.webAppLink ?? '') : undefined,
		status: p.status ?? ''
	}));
}
