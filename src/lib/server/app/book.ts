import { and, eq, inArray, isNotNull, isNull } from 'drizzle-orm';
import { shiftEnd } from '../../workbook/cells';
import { randomUUID } from 'node:crypto';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { CLEARED, HOLDS_SPOT, type BookingState } from '../db/schema';
import { forOrg } from '../db/scope';
import { shortName, timeWords, todayIn, whenWords, zonedInstant } from '../../schedule/dates';
import { moveBookingKey, releaseBookingKey } from './bookingKey';
import { inGroup, insertTracked, newBatch, updateTracked } from './history';
import { flagForBooking } from './runFlags';
import { writesWorkbook } from './mode';
import { saveSheetPlanIn, type SheetAnswer } from './sheetPlan';
import type { SheetsPick } from '../../schedule/picks';
import { rowKey } from '../../workbook/keys';
import { EMAILS_SENT_HEADER, GOING_WITH_FRIEND_HEADER, ID_HEADER } from '../../workbook/shape';
import { INTERACTIVE_TIMEOUT_MS, ServiceAccountConfigError } from '../mirror/fetch';
import { drainWrites, knownCells, queueWrite, shiftsHas, type Writer } from '../sync/outbox';
import { queuePlanCells } from '../sync/planCells';
import { buddyColumn, peopleBuddyColumn, queuePersonBuddyCell, queueWantsBuddyCell } from '../sync/buddyCell';
import { queueGoingWithFriendCell } from '../sync/friendCell';
import { markPending } from '../sync/watch';
import { checkRow, newSheetId, same, type Cells } from '../sync/sheets';
import { clockCell, dateCell, rowIdOf } from '../sync/shiftCells';
import { syncStack } from '../sync/sheetLog';

type Shift = typeof schema.shift.$inferSelect;
type Booking = typeof schema.booking.$inferSelect;

export type BookResult =
	| { ok: true; words: string; change: string; bookingKey: string; personKey: string; shiftKey: string }
	| { ok: false; why: string };

const overlaps = (a: Shift, b: Shift) =>
	a.date === b.date && a.start_time < shiftEnd(b.start_time, b.end_time) && b.start_time < shiftEnd(a.start_time, a.end_time);

async function where(t: Db, orgId: string, s: Shift) {
	const scoped = forOrg(t, orgId);
	if (s.place_key) {
		const [p] = await scoped.select(schema.place, eq(schema.place.source_key, s.place_key));
		return p?.name ?? 'that place';
	}
	const [e] = await scoped.select(schema.event, eq(schema.event.source_key, s.event_key!));
	return e?.event ?? 'that event';
}

/** "Example Market tomorrow, 9 am to noon". */
export async function shiftWords(t: Db, orgId: string, s: Shift, zone: string, now: Date = new Date()) {
	return `${await where(t, orgId, s)} ${whenWords(s.date, todayIn(zone, now))}, ${timeWords(s.start_time, s.end_time)}`;
}

async function holding(t: Db, orgId: string, personKey: string) {
	const scoped = forOrg(t, orgId);
	const mine = (await scoped.select(schema.booking, eq(schema.booking.person_key, personKey))).filter((b) =>
		HOLDS_SPOT.includes(b.state)
	);
	const keys = [...new Set(mine.map((b) => b.shift_key))];
	const shifts = keys.length ? await scoped.select(schema.shift, inArray(schema.shift.source_key, keys)) : [];
	return mine.map((b) => ({ booking: b, shift: shifts.find((s) => s.source_key === b.shift_key)! })).filter((x) => x.shift);
}

type Conflict = { kind: 'there' | 'full' | 'overlap'; why: string; with?: Shift };

/**
 * Checks the two rules for one person on one shift, inside the caller's locked
 * transaction: the shift has a free spot, and the person holds no other shift
 * that overlaps it. A pencil-in counts for both. `except` is a booking to leave
 * out, for a move.
 */
async function conflict(t: Db, orgId: string, zone: string, personKey: string, s: Shift, except?: string, now: Date = new Date()): Promise<Conflict | null> {
	const scoped = forOrg(t, orgId);
	const onShift = (await scoped.select(schema.booking, eq(schema.booking.shift_key, s.source_key))).filter(
		(b) => HOLDS_SPOT.includes(b.state) && b.source_key !== except
	);
	if (onShift.some((b) => b.person_key === personKey)) return { kind: 'there', why: 'That person is already on this shift.' };
	if (onShift.length >= s.spots) return { kind: 'full', why: 'This shift is full. Every spot is taken.' };
	for (const { booking, shift } of await holding(t, orgId, personKey)) {
		if (booking.source_key === except || shift.source_key === s.source_key) continue;
		if (overlaps(shift, s)) {
			return { kind: 'overlap', why: `That overlaps another shift: ${await shiftWords(t, orgId, shift, zone, now)}. Pick another time.`, with: shift };
		}
	}
	return null;
}

const check = async (...a: Parameters<typeof conflict>) => (await conflict(...a))?.why ?? null;

async function personName(t: Db, orgId: string, key: string) {
	const [p] = await forOrg(t, orgId).select(schema.person, eq(schema.person.source_key, key));
	return p && !p.archived ? shortName(p.name ?? p.email) : null;
}

/**
 * The words a synced group answers someone it cannot book: not on People, or
 * archived. Since book-first (2026-12-08) the Onboarding form gates sheets, not booking.
 */
export const SETUP_FIRST = 'Fill in the Onboarding form first. Then you can pick a shift.';

/** The group writes its workbook: each change here is queued for Shifts. Read inside the transaction. */
async function writes(t: Db, orgId: string): Promise<boolean> {
	// `org` has no org_id, so it is read by its id.
	const [g] = await t.select({ mode: schema.org.mode }).from(schema.org).where(eq(schema.org.id, orgId));
	return !!g && writesWorkbook(g.mode);
}

/** The Location cell for a shift: the place's name, or the event's. */
async function locationName(t: Db, orgId: string, s: Shift): Promise<string | null> {
	const scoped = forOrg(t, orgId);
	if (s.place_key) return (await scoped.select(schema.place, eq(schema.place.source_key, s.place_key)))[0]?.name ?? null;
	return (await scoped.select(schema.event, eq(schema.event.source_key, s.event_key!)))[0]?.event ?? null;
}

/** A synced shift with no open row on Shifts: the organizer adds a row for each spot. */
export const NO_OPEN_ROW = 'This shift is full. Every spot is taken.';
/** Every open Shifts row of the shift was just taken or changed in the sheet before confirming. */
export const JUST_TAKEN = 'Just taken. Pick another.';

class RetryLiveCheck extends Error {}

type LiveCheck = {
	verifiedByShift: Map<string, string>;
	rejected: Set<string>;
	takenShifts: Set<string>;
};

/**
 * Re-reads each candidate open Shifts row from the sheet before confirming a
 * booking in a synced group, outside any DB transaction. Stops checking and
 * returns null if the sheet cannot be reached, so a Google outage never blocks
 * bookings.
 */
async function verifyOpenRows(
	db: Db,
	orgId: string,
	personKey: string,
	shiftKeys: string[],
	writer: Writer | undefined,
	rejected: Set<string>,
	prefer?: string | null
): Promise<LiveCheck | null> {
	if (shiftKeys.length === 0) return null;
	// `org` has no org_id, so it is read by its id.
	const [group] = await db
		.select({ mode: schema.org.mode, workbookId: schema.org.workbook_id })
		.from(schema.org)
		.where(eq(schema.org.id, orgId));
	if (!group || !writesWorkbook(group.mode) || !group.workbookId) return null;
	if (writer !== undefined && !writer.checkRow) return null;
	const checker: typeof checkRow = writer?.checkRow
		? writer.checkRow
		: (w, t, i, e, o = {}) => checkRow(w, t, i, e, { timeoutMs: INTERACTIVE_TIMEOUT_MS, ...o });

	const scoped = forOrg(db, orgId);
	const [person] = await scoped.select(schema.person, eq(schema.person.source_key, personKey));
	if (!person || person.archived) return null;

	const shifts = await scoped.select(schema.shift, inArray(schema.shift.source_key, shiftKeys));
	if (shifts.length === 0) return null;
	const bookings = await scoped.select(schema.booking, inArray(schema.booking.shift_key, shifts.map((s) => s.source_key)));
	const runs = (await scoped.select(schema.import_run, eq(schema.import_run.ok, true))).sort(
		(a, b) => b.started_at.getTime() - a.started_at.getTime()
	);
	const shiftCols = runs[0]?.columns?.['Shifts'];
	const hasStartCol = !!shiftCols && Object.keys(shiftCols).some((h) => h.trim().toLowerCase() === 'start');

	const verifiedByShift = new Map<string, string>();
	const takenShifts = new Set<string>();
	for (const s of shifts) {
		const onShift = bookings.filter((b) => b.shift_key === s.source_key);
		const allFree = freeRows(s, onShift);
		if (allFree.length === 0) continue;
		const rawCandidates = allFree.filter((id) => !rejected.has(id));
		const candidates = prefer && rawCandidates.includes(prefer) ? [prefer, ...rawCandidates.filter((id) => id !== prefer)] : rawCandidates;
		if (candidates.length === 0) {
			takenShifts.add(s.source_key);
			continue;
		}
		const fallbackLocation = await locationName(db, orgId, s);
		for (const rowId of candidates) {
			const known = await knownCells(db, orgId, 'Shifts', rowId, ['Date', 'Location', 'Start']);
			const date = known.Date ?? dateCell(s.date);
			const location = known.Location ?? fallbackLocation;
			if (!location) continue;
			const expect: Cells = { Volunteer: '', Status: '', Date: date, Location: location };
			if (known.Start !== undefined) expect.Start = known.Start;
			else if (hasStartCol) expect.Start = clockCell(s.start_time);

			let res: Awaited<ReturnType<typeof checkRow>>;
			try {
				res = await checker(group.workbookId, 'Shifts', rowId, expect);
			} catch (error) {
				if (error instanceof ServiceAccountConfigError) return null;
				throw error;
			}
			if (res.ok) {
				verifiedByShift.set(s.source_key, rowId);
				break;
			}
			if (res.why === 'google-error' || res.why === 'timeout' || res.why === 'no-column') return null;
			rejected.add(rowId);
		}
		if (!verifiedByShift.has(s.source_key)) takenShifts.add(s.source_key);
	}
	return { verifiedByShift, rejected, takenShifts };
}

/**
 * A synced shift's free rows on Shifts, in the order a booking takes them: the
 * open rows the last read saw (no Volunteer, no Status), in sheet order, then
 * rows the app cleared since (a no), less any row a booking still
 * holds. A shift read before open rows were kept falls back to its first row.
 */
export function freeRows(s: Pick<Shift, 'open_sheet_ids' | 'sheet_id'>, onShift: Booking[]): string[] {
	const held = new Set(onShift.filter((b) => !CLEARED.includes(b.state)).map(rowIdOf));
	const cleared = onShift.filter((b) => CLEARED.includes(b.state)).map(rowIdOf);
	const known = s.open_sheet_ids ?? (s.sheet_id ? [s.sheet_id] : []);
	return [...new Set([...known, ...cleared].filter((id): id is string => !!id))].filter((id) => !held.has(id));
}

type Write = Parameters<typeof queueWrite>[2];

/**
 * Picks the open Shifts row a synced booking fills, inside the caller's locked
 * transaction, and the write that fills it. One Shifts row per spot: a booking
 * fills an open row of its shift and never adds one (adding a row would add a
 * spot). Open rows are the ones the last read saw with no Volunteer and no
 * Status, in sheet order, plus rows the app cleared or added since. A row a
 * booking still holds is not open, so two bookings before the next read never
 * pick the same row. Needs the Onboarding form on file (D12).
 */
async function fillOpenRow(
	t: Db,
	orgId: string,
	s: Shift,
	personKey: string,
	status: BookStatus,
	live?: LiveCheck | null,
	prefer?: string | null
): Promise<{ ok: true; key: string; write: Write } | { ok: false; why: string }> {
	const scoped = forOrg(t, orgId);
	const [person] = await scoped.select(schema.person, eq(schema.person.source_key, personKey));
	if (!person || person.archived) return { ok: false, why: SETUP_FIRST };
	const volunteer = person.name?.trim();
	const location = await locationName(t, orgId, s);
	if (!volunteer || !location) return { ok: false, why: 'That shift cannot be written to the workbook.' };
	const all = await scoped.select(schema.booking, eq(schema.booking.shift_key, s.source_key));
	const candidates = freeRows(s, all).filter((id) => !live?.rejected.has(id));
	if (candidates.length === 0) {
		return { ok: false, why: live?.takenShifts.has(s.source_key) ? JUST_TAKEN : NO_OPEN_ROW };
	}
	let open: string;
	if (live) {
		const verified = live.verifiedByShift.get(s.source_key);
		if (verified && candidates.includes(verified)) {
			open = verified;
		} else if (live.takenShifts.has(s.source_key) && candidates.length === 0) {
			return { ok: false, why: JUST_TAKEN };
		} else {
			// A concurrent booking took the verified row (or a new open row appeared); re-verify outside the lock.
			throw new RetryLiveCheck();
		}
	} else {
		open = prefer && candidates.includes(prefer) ? prefer : candidates[0];
	}
	// A cleared booking gives up the row's key to the new one and stays as an app
	// record. Its queued clear follows it, so re-applying that never lands on the new booking.
	for (const b of all.filter((b) => rowIdOf(b) === open)) {
		const moved = `app:${randomUUID()}`;
		await scoped.update(schema.booking, { source_key: moved, sheet_id: null }, eq(schema.booking.id, b.id));
		await scoped.update(schema.sheet_write, { record_key: moved }, eq(schema.sheet_write.record_key, b.source_key));
		// Its sheets plan and report stay with it (11).
		await moveBookingKey(t, orgId, b.source_key, moved);
	}
	const key = rowKey(open);
	// A plan or report a past volunteer left on this row's key is never the new person's (2026-12-07).
	await releaseBookingKey(t, orgId, key, personKey);
	const cells: Cells = { Volunteer: volunteer, Status: status };
	// Emails sent belongs to the row's last person: cleared, so old chips never block the new person's emails (2026-12-09).
	if (await shiftsHas(t, orgId, EMAILS_SENT_HEADER)) cells[EMAILS_SENT_HEADER] = '';
	// Going with a friend belongs to the row's last person: cleared on an open row (2026-12-11).
	if (await shiftsHas(t, orgId, GOING_WITH_FRIEND_HEADER)) cells[GOING_WITH_FRIEND_HEADER] = '';
	return { ok: true, key, write: { tab: 'Shifts', sheetId: open, kind: 'update', recordKey: key, cells, expect: { Volunteer: '', Status: '' } } };
}


/**
 * A cancelled booking's spot, reopened the way the workbook's own script does it
 * when a person types Cancelled (it never runs for the app's writes): one new open
 * row with the same Date, Start, End and Location, and a new ID, sent once the
 * cancelled row reads Cancelled. The ID joins the shift's open rows once the
 * append lands, so a held or given-up cancel never advertises a phantom spot.
 * The cancelled row stays as the record.
 */
async function reopenRow(t: Db, orgId: string, s: Shift, cancelledId: string): Promise<Write | null> {
	const location = await locationName(t, orgId, s);
	if (!location) return null;
	const id = newSheetId();
	const cells: Cells = { Date: dateCell(s.date), Start: clockCell(s.start_time) };
	if (s.end_time) cells.End = clockCell(s.end_time);
	cells.Location = location;
	// Sent only once the cancelled row reads Cancelled: a held cancel adds no spot.
	return { tab: 'Shifts', sheetId: id, kind: 'append', recordKey: rowKey(id), cells, expect: { [ID_HEADER]: cancelledId, Status: 'Cancelled' } };
}

/** The Shifts row ID that `reopenRow` appended for `cancelledId` once landed, or null. */
async function reopenedRowId(t: Db, orgId: string, cancelledId: string | null): Promise<string | null> {
	if (!cancelledId) return null;
	const rows = await forOrg(t, orgId).select(
		schema.sheet_write,
		and(
			eq(schema.sheet_write.tab, 'Shifts'),
			eq(schema.sheet_write.kind, 'append'),
			isNotNull(schema.sheet_write.written_at),
			isNull(schema.sheet_write.held_at),
			isNull(schema.sheet_write.given_up_at)
		)
	);
	const match = rows
		.filter((w) => w.expect?.[ID_HEADER] === cancelledId)
		.sort((a, b) => b.created_at.getTime() - a.created_at.getTime())[0];
	return match?.sheet_id ?? null;
}

/**
 * When a cancelled booking's own cancel write is still unsent, waiting or held
 * (never landed and not given up) and its reopen append has not landed either,
 * returns the IDs of those queued writes so undo can remove them and keep the
 * volunteer on the original row without writing to the sheet.
 */
async function unlandedCancelWrites(t: Db, orgId: string, b: Booking): Promise<string[] | null> {
	const rowId = rowIdOf(b);
	if (!rowId) return null;
	const scoped = forOrg(t, orgId);
	const sw = schema.sheet_write;
	const rowWrites = (await scoped.select(sw, and(eq(sw.tab, 'Shifts'), eq(sw.sheet_id, rowId)))).sort(
		(a, b) => b.created_at.getTime() - a.created_at.getTime()
	);
	const cancelWrite = rowWrites.find((w) => w.kind === 'update' && same(w.cells.Status ?? '', 'Cancelled'));
	if (!cancelWrite || cancelWrite.written_at !== null || cancelWrite.given_up_at !== null) return null;
	const appends = (
		await scoped.select(sw, and(eq(sw.tab, 'Shifts'), eq(sw.kind, 'append')))
	).filter((w) => w.expect?.[ID_HEADER] === rowId);
	if (appends.some((w) => w.written_at !== null)) return null;
	return [cancelWrite.id, ...appends.map((w) => w.id)];
}

/** The Status a synced putback writes: Confirmed with sheets when the booking had it before cancelling, else Tentative. */
async function putbackStatus(t: Db, orgId: string, b: Booking): Promise<BookStatus> {
	const scoped = forOrg(t, orgId);
	const rowId = rowIdOf(b);
	if (rowId) {
		const sw = schema.sheet_write;
		const rowWrites = (await scoped.select(sw, and(eq(sw.tab, 'Shifts'), eq(sw.sheet_id, rowId)))).sort(
			(a, b) => b.created_at.getTime() - a.created_at.getTime()
		);
		const cancelWrite = rowWrites.find((w) => w.kind === 'update' && same(w.cells.Status ?? '', 'Cancelled'));
		const recordedPrior =
			typeof cancelWrite?.record?.prior_status === 'string' && cancelWrite.record.prior_status.trim() !== ''
				? cancelWrite.record.prior_status
				: cancelWrite?.expect?.Status !== undefined && cancelWrite.expect.Status.trim() !== ''
					? cancelWrite.expect.Status
					: null;
		if (recordedPrior !== null) {
			return same(recordedPrior, 'Confirmed with sheets') ? 'Confirmed with sheets' : 'Tentative';
		}
		const statusWrite = rowWrites.find(
			(w) => !w.held_at && !w.given_up_at && w.cells.Status !== undefined && !same(w.cells.Status, 'Cancelled')
		);
		if (statusWrite) {
			return same(statusWrite.cells.Status, 'Confirmed with sheets') ? 'Confirmed with sheets' : 'Tentative';
		}
	}
	const changes = (
		await scoped.select(schema.change, and(eq(schema.change.table_name, 'booking'), eq(schema.change.record_key, b.source_key)))
	).sort((a, b) => b.at.getTime() - a.at.getTime());
	const cancelChange = changes.find((c) => c.after?.state === 'cancelled');
	if (cancelChange?.before?.state === 'confirmed') return 'Confirmed with sheets';
	const [plan] = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, b.source_key));
	if (plan?.has === 'have') return 'Confirmed with sheets';
	return 'Tentative';
}

const sameSlot = (a: Shift, b: Shift) =>
	a.date === b.date &&
	a.start_time === b.start_time &&
	a.end_time === b.end_time &&
	(a.place_key ?? null) === (b.place_key ?? null) &&
	(a.event_key ?? null) === (b.event_key ?? null);

/**
 * Moves any open top-up ask (`sheet_ask` with no `closed_at`) whose cancelled
 * booking has the same date, start, end and place as one of the person's
 * freshly booked shifts to that new booking. Answers the stack IDs to re-sync.
 */
async function followCancelledAsks(
	t: Db,
	orgId: string,
	personKey: string,
	booked: { bookingKey: string; shift: Shift }[]
): Promise<string[]> {
	const scoped = forOrg(t, orgId);
	const openAsks = (await scoped.select(schema.sheet_ask, and(eq(schema.sheet_ask.person_key, personKey), isNull(schema.sheet_ask.closed_at)))).filter(
		(a) => !!a.booking_key
	);
	if (openAsks.length === 0) return [];
	const askBookingKeys = [...new Set(openAsks.map((a) => a.booking_key!))];
	const askBookings = await scoped.select(schema.booking, inArray(schema.booking.source_key, askBookingKeys));
	const cancelled = new Map(askBookings.filter((b) => !HOLDS_SPOT.includes(b.state)).map((b) => [b.source_key, b]));
	if (cancelled.size === 0) return [];
	const shiftKeys = [...new Set([...cancelled.values()].map((b) => b.shift_key))];
	const askShifts = new Map((await scoped.select(schema.shift, inArray(schema.shift.source_key, shiftKeys))).map((s) => [s.source_key, s]));
	const stacks: string[] = [];
	for (const ask of openAsks) {
		const cb = cancelled.get(ask.booking_key!);
		if (!cb) continue;
		const cs = askShifts.get(cb.shift_key);
		if (!cs) continue;
		const match = booked.find((x) => sameSlot(x.shift, cs));
		if (!match) continue;
		await scoped.update(schema.sheet_ask, { booking_key: match.bookingKey }, eq(schema.sheet_ask.id, ask.id));
		if (ask.stack_id) stacks.push(ask.stack_id);
	}
	return [...new Set(stacks)];
}

/**
 * Sends what was queued, after the transaction committed, so the row lands right
 * away. A write that fails stays queued for the next try; the booking stands.
 */
export async function flush(db: Db, orgId: string, now: Date, writer?: Writer) {
	// Flag it for the minute check first, so a drain that never runs still gets sent.
	await markPending(orgId);
	try {
		await drainWrites(db, orgId, now, writer);
	} catch {
		console.error(`write drain failed: group ${orgId}`);
	}
}

export type Place = {
	personKey: string;
	shiftKey: string;
	pencil?: boolean;
	plusOne?: boolean;
	/** `fallback`: a volunteer found by phone or email, without their link (D13). */
	source: 'organizer' | 'volunteer' | 'signup' | 'fallback';
	by: string;
	now?: Date;
	/** The workbook writer, for tests. */
	writer?: Writer;
	/** Joins the booking's history line to a batch the caller opened, so one Undo reverses the whole save. */
	batch?: string;
	/** Want a buddy? as the volunteer answered it when booking; null or left out when not asked (2026-12-07 call). */
	wantsBuddy?: boolean | null;
	/** The volunteer said they already have sheets: a synced row reads Confirmed with sheets, not Tentative (2026-12-09). */
	hasSheets?: boolean;
};

/** The Status words a booking writes to its Shifts row (2026-12-09). */
export type BookStatus = 'Tentative' | 'Confirmed with sheets';

/**
 * Books or pencils in one person on one shift, under the group's lock (Review
 * Focus 1 and 2). In a synced group the booking is also written to Shifts, as
 * Tentative (a pencil-in too), or Confirmed with sheets for a self-scheduler
 * booking whose volunteer has sheets in hand: it fills one of the shift's open rows (one
 * row per spot), taking its ID; with no open row the shift is full. The
 * write is queued in the transaction and sent once it commits. A synced group
 * books no one without the Onboarding form on file (D12).
 */
export async function placePerson(db: Db, orgId: string, zone: string, p: Place): Promise<BookResult> {
	const now = p.now ?? new Date();
	const rejected = new Set<string>();
	for (let attempt = 0; attempt < 3; attempt++) {
		const live = await verifyOpenRows(db, orgId, p.personKey, [p.shiftKey], p.writer, rejected);
		const sent = { queued: false };
		try {
			const result = await inGroup(db, orgId, (t) => placeIn(t, orgId, zone, p, now, sent, undefined, live));
			if (sent.queued) await flush(db, orgId, now, p.writer);
			return result;
		} catch (error) {
			if (error instanceof RetryLiveCheck && attempt < 2) continue;
			if (error instanceof RetryLiveCheck) return { ok: false, why: JUST_TAKEN };
			throw error;
		}
	}
	return { ok: false, why: JUST_TAKEN };
}

/** One booking inside the caller's locked transaction. `except` is a booking of this person's to leave out of the overlap check. */
async function placeIn(t: Db, orgId: string, zone: string, p: Place, now: Date, sent: { queued: boolean }, except?: string, live?: LiveCheck | null): Promise<BookResult> {
	const scoped = forOrg(t, orgId);
	const [s] = await scoped.select(schema.shift, eq(schema.shift.source_key, p.shiftKey));
	if (!s) return { ok: false, why: 'That shift is not on the schedule.' };
	if (zonedInstant(s.date, s.start_time, zone) <= now) return { ok: false, why: 'That shift has already started.' };
	const name = await personName(t, orgId, p.personKey);
	if (!name) return { ok: false, why: 'That person is not on your list.' };
	const problem = await check(t, orgId, zone, p.personKey, s, except, now);
	if (problem) return { ok: false, why: problem };
	const state: BookingState = p.pencil ? 'pencilled' : 'booked';
	const synced = await writes(t, orgId);
	let key = `app:${randomUUID()}`;
	let write: Write | null = null;
	if (synced) {
		const filled = await fillOpenRow(t, orgId, s, p.personKey, !p.pencil && p.hasSheets ? 'Confirmed with sheets' : 'Tentative', live);
		if (!filled.ok) return { ok: false, why: filled.why };
		({ key, write } = filled);
	}
	const at = await shiftWords(t, orgId, s, zone, now);
	const words = p.pencil ? `${name} is tentative at ${at}.` : `${name} is at ${at}.`;
	const { change } = await insertTracked(t, orgId, { by: p.by, words, batch: p.batch }, 'booking', {
		source_key: key,
		sheet_id: write?.sheetId ?? null,
		source_row: 0,
		person_key: p.personKey,
		shift_key: s.source_key,
		state,
		plus_one: !!p.plusOne,
		wants_buddy: p.wantsBuddy ?? null,
		asked_at: p.pencil ? now : null,
		source: p.source,
		changed_by: p.source === 'organizer' ? 'organizer' : 'volunteer'
	});
	if (write) {
		await queueWrite(t, orgId, write);
		sent.queued = true;
	}
	return { ok: true, words: `Saved. ${words}`, change, bookingKey: key, personKey: p.personKey, shiftKey: s.source_key };
}

export type TakeResult = {
	/** The spots booked, in start order. */
	booked: string[];
	/** Spots someone else filled first, or that started or are not on the schedule. */
	gone: number;
	/** Of those, the spots that were full when booked. The rest were held, started, missing or failed. */
	full: number;
	/** Spots whose open Shifts rows were just taken or changed in the sheet before confirming. */
	justTaken: string[];
	/** Spots left out because they sit at the same time as another: "<place>, <time>" and the place it clashes with. */
	skipped: { spot: string; with: string }[];
	/** Whether a swap released the old booking. */
	swapped: boolean;
	/** Picks the person already holds, in start order. Not booked again, and not counted in `gone`. */
	already: string[];
	/** Why the sheets answer was not saved, or null. The bookings stand either way. */
	planError: string | null;
};

/**
 * The sentences that tell a volunteer what a take did not book, shared by the scheduling link and the sign-up page.
 * `full` spots were taken by someone else first; `other` were not open any more; each overlap names the spot and its clash.
 */
export function takeNotes(skipped: TakeResult['skipped'], full: number, other: number): string[] {
	return [
		full ? `${full} ${full === 1 ? 'was' : 'were'} taken by someone else first.` : '',
		other > 0 ? `${other} of those spots ${other === 1 ? 'was' : 'were'} not open any more.` : '',
		...skipped.map((s) => `${s.spot} was skipped: it is at the same time as ${s.with}.`)
	].filter(Boolean);
}

/** "Example Market, 9 am to noon": the place and the time, for a message to the volunteer. */
async function placeAndTime(t: Db, orgId: string, s: Shift) {
	return `${(await locationName(t, orgId, s)) ?? 'That spot'}, ${timeWords(s.start_time, s.end_time)}`;
}

/** A sheets pick as the answer the sheet-plan save takes. A drop-off saves with no address: the person's own is on People. */
function answerOf(pick: SheetsPick): SheetAnswer {
	if (pick.have) return { has: 'have', sheets: null, deliverTo: null, wantBy: null, pickupAt: null };
	return {
		has: pick.how,
		sheets: pick.count,
		deliverTo: null,
		deliveryInstructions: pick.how === 'dropoff' ? (pick.instructions ?? null) : null,
		wantBy: null,
		pickupAt: null,
		...(pick.how === 'dropoff' ? { addressLater: true as const } : {})
	};
}

/**
 * A volunteer takes several spots in one post, in one transaction under the
 * group's lock. Each still-open, non-overlapping one is booked in start order;
 * a spot that overlaps one booked in this post is skipped, and one someone else
 * filled is counted as gone. `swap` is one of this person's own bookings: it is
 * released (cancelled, reason `swapped`) in the same transaction, only when at
 * least one new spot was booked, and its own time does not count against the new
 * spots. A synced group's bookings are written to Shifts with no dependent
 * writes, so a swap there is ignored and the old booking stays. A spot the
 * person already holds is named in `already`, neither booked again nor gone.
 *
 * `sheets` is the one answer to the sheets question for every spot booked here:
 * it is saved on each new booking through `saveSheetPlanIn`, in the same
 * transaction and batch, so one Undo reverses the bookings and the plans. A
 * refused plan writes nothing and keeps the bookings: the reason is `planError`. In a synced group a booking fills an
 * open Shifts row and never adds one; the plan's workbook writes are queued and
 * flushed with the booking writes. With no new booking, or `sheets` null, no
 * plan is saved.
 */
export async function takeSpots(
	db: Db,
	orgId: string,
	zone: string,
	p: { personKey: string; shiftKeys: string[]; swap?: string | null; sheets?: SheetsPick | null; wantsBuddy?: boolean | null; by: string; source?: 'volunteer' | 'signup'; now?: Date; writer?: Writer }
): Promise<TakeResult> {
	const now = p.now ?? new Date();
	const rejected = new Set<string>();
	for (let attempt = 0; attempt < 3; attempt++) {
		const live = await verifyOpenRows(db, orgId, p.personKey, [...new Set(p.shiftKeys)], p.writer, rejected);
		const sent = { queued: false };
		let result: TakeResult;
		try {
			result = await inGroup(db, orgId, async (t): Promise<TakeResult> => {
				const scoped = forOrg(t, orgId);
				const out: TakeResult = { booked: [], gone: 0, full: 0, justTaken: [], skipped: [], swapped: false, already: [], planError: null };
				// One batch for the bookings, the plans and the swap: one Undo reverses the whole save.
				const batch = newBatch();
				const bookingKeys: string[] = [];
				const bookedPairs: { bookingKey: string; shift: Shift }[] = [];
				// The booking to swap out: this person's own, holding a spot, in a group that does not write its workbook.
				let old: Booking | null = null;
				if (p.swap && !(await writes(t, orgId))) {
					const [b] = await scoped.select(schema.booking, eq(schema.booking.source_key, p.swap));
					if (b && b.person_key === p.personKey && HOLDS_SPOT.includes(b.state)) {
						// Only a spot still ahead can be swapped out.
						const [os] = await scoped.select(schema.shift, eq(schema.shift.source_key, b.shift_key));
						if (os && zonedInstant(os.date, os.start_time, zone) > now) old = b;
					}
				}
				const shifts = (await scoped.select(schema.shift, inArray(schema.shift.source_key, p.shiftKeys.length ? p.shiftKeys : ['']))).sort(
					(a, b) => a.date.localeCompare(b.date) || a.start_time.localeCompare(b.start_time) || a.source_key.localeCompare(b.source_key)
				);
				out.gone += new Set(p.shiftKeys).size - shifts.length;
				for (const s of shifts) {
					const clash = await conflict(t, orgId, zone, p.personKey, s, old?.source_key, now);
					if (clash?.kind === 'overlap') {
						out.skipped.push({ spot: await placeAndTime(t, orgId, s), with: (await locationName(t, orgId, clash.with!)) ?? 'another spot' });
						continue;
					}
					if (clash?.kind === 'there') {
						out.already.push(s.source_key);
						continue;
					}
					if (clash) {
						out.gone += 1;
						if (clash.kind === 'full') out.full += 1;
						continue;
					}
					const placed = await placeIn(t, orgId, zone, { personKey: p.personKey, shiftKey: s.source_key, source: p.source ?? 'volunteer', by: p.by, now, batch, wantsBuddy: p.wantsBuddy ?? null, hasSheets: !!p.sheets?.have }, now, sent, old?.source_key, live);
					if (placed.ok) {
						out.booked.push(placed.shiftKey);
						bookingKeys.push(placed.bookingKey);
						bookedPairs.push({ bookingKey: placed.bookingKey, shift: s });
					}
					else {
						out.gone += 1;
						if (placed.why === NO_OPEN_ROW) out.full += 1;
						if (placed.why === JUST_TAKEN) out.justTaken.push(s.source_key);
					}
				}
				if (old && out.booked.length) {
					const [os] = await scoped.select(schema.shift, eq(schema.shift.source_key, old.shift_key));
					const name = (await personName(t, orgId, p.personKey)) ?? 'Someone';
					const at = os ? await shiftWords(t, orgId, os, zone, now) : 'a spot';
					// S11: a swap moves the person; the delivery that served the old spot is flagged with the new spot's day.
					const first = shifts.find((s) => out.booked.includes(s.source_key));
					if (first) await flagForBooking(t, orgId, { by: p.by, batch }, old, { kind: 'moved', date: first.date }, todayIn(zone, now), out.booked);
					await updateTracked(t, orgId, { by: p.by, batch, words: `${name} swapped ${at} for another spot. The spot is open.` }, 'booking', old.source_key, {
						state: 'cancelled',
						cancel_reason: 'swapped',
						answered_at: now,
						changed_by: 'volunteer'
					});
					out.swapped = true;
				}
				const movedAskStacks = bookedPairs.length ? await followCancelledAsks(t, orgId, p.personKey, bookedPairs) : [];
				if (p.sheets && bookingKeys.length) {
					const saved = await saveSheetPlanIn(t, orgId, p.by, bookingKeys, answerOf(p.sheets), now, sent, batch);
					// A refusal comes before any plan write, so the bookings stand and the caller says why (4.3).
					if (!saved.ok) out.planError = saved.why;
				}
				if (movedAskStacks.length && (await writes(t, orgId))) {
					for (const stackId of movedAskStacks) {
						const r = await syncStack(t, orgId, stackId);
						if (r && r.queued.length > 0) sent.queued = true;
					}
				}
				// Buddy preference lives on People (2026-12-10); save on person and write People Buddy when present (or when no legacy Shifts Buddy column exists), else fall back to Shifts Buddy.
				if (bookingKeys.length && p.wantsBuddy !== null && p.wantsBuddy !== undefined) {
					const hasPeopleBuddy = !!(await peopleBuddyColumn(t, orgId));
					const hasShiftBuddy = !hasPeopleBuddy && !!(await buddyColumn(t, orgId));
					if (!hasShiftBuddy) {
						const [person] = await scoped.select(schema.person, eq(schema.person.source_key, p.personKey));
						if (person && person.wants_buddy !== p.wantsBuddy) {
							const first = (person.name ?? '').split(' ')[0] || 'Someone';
							await updateTracked(t, orgId, { by: p.by, batch, words: `${first} ${p.wantsBuddy ? 'wants a buddy' : 'prefers to go alone'}.` }, 'person', p.personKey, {
								wants_buddy: p.wantsBuddy
							});
						}
						if (hasPeopleBuddy && (await queuePersonBuddyCell(t, orgId, p.personKey))) sent.queued = true;
					} else {
						for (const key of bookingKeys) if (await queueWantsBuddyCell(t, orgId, key)) sent.queued = true;
					}
				}
				return out;
			});
		} catch (error) {
			if (error instanceof RetryLiveCheck && attempt < 2) continue;
			if (error instanceof RetryLiveCheck) {
				return { booked: [], gone: p.shiftKeys.length, full: 0, justTaken: p.shiftKeys, skipped: [], swapped: false, already: [], planError: null };
			}
			throw error;
		}
		if (sent.queued) await flush(db, orgId, now, p.writer);
		return result;
	}
	return { booked: [], gone: p.shiftKeys.length, full: 0, justTaken: p.shiftKeys, skipped: [], swapped: false, already: [], planError: null };
}

/**
 * What a synced group writes to a booking's Shifts row when its state changes.
 * Tentative and Cancelled are workbook words; a no clears the row so its spot
 * reads open again. Null: nothing to write.
 */
function cellsFor(to: BookingState): Cells | null {
	switch (to) {
		case 'booked':
			return { Status: 'Tentative' };
		case 'cancelled':
			return { Status: 'Cancelled' };
		case 'declined':
			return { Volunteer: '', Status: '' };
		default:
			return null;
	}
}

export type Answer = 'yes' | 'no' | 'confirm' | 'cancel' | 'putback' | 'remove' | 'plusone' | 'noplusone';

/** Which states each answer may start from. */
const FROM: Record<Answer, BookingState[]> = {
	yes: ['pencilled'],
	no: ['pencilled'],
	confirm: ['booked'],
	cancel: ['booked', 'confirmed', 'pencilled'],
	putback: ['cancelled'],
	remove: ['pencilled', 'booked', 'confirmed'],
	plusone: ['pencilled', 'booked', 'confirmed'],
	noplusone: ['pencilled', 'booked', 'confirmed']
};

/**
 * Moves one booking through spec section 7's states. `who` is organizer or
 * volunteer: an organizer answering for a volunteer does what the volunteer's
 * own button does. "Put me back" checks the spot and the overlap again.
 */
export async function answer(
	db: Db,
	orgId: string,
	zone: string,
	bookingKey: string,
	action: Answer,
	who: { by: string; as: 'organizer' | 'volunteer' },
	now: Date = new Date(),
	writer?: Writer
): Promise<BookResult> {
	const rejected = new Set<string>();
	const attempts = action === 'putback' ? 3 : 1;
	for (let attempt = 0; attempt < attempts; attempt++) {
		let live: LiveCheck | null = null;
		if (action === 'putback') {
			const [existing] = await forOrg(db, orgId).select(schema.booking, eq(schema.booking.source_key, bookingKey));
			if (existing && existing.state === 'cancelled' && !(await unlandedCancelWrites(db, orgId, existing))) {
				const prefer = await reopenedRowId(db, orgId, rowIdOf(existing));
				live = await verifyOpenRows(db, orgId, existing.person_key, [existing.shift_key], writer, rejected, prefer);
			}
		}
		let queued = false;
		try {
			const result = await inGroup(db, orgId, async (t): Promise<BookResult> => {
				const scoped = forOrg(t, orgId);
				const [b] = await scoped.select(schema.booking, eq(schema.booking.source_key, bookingKey));
				if (!b) return { ok: false, why: 'That booking is not on the schedule.' };
				const synced = await writes(t, orgId);
				// A confirmed Status in the workbook comes from sheets: in hand, or a drop-off or pickup date (2026-12-09).
				if (synced && action === 'confirm') return { ok: false, why: CONFIRM_LATER };
				const [s] = await scoped.select(schema.shift, eq(schema.shift.source_key, b.shift_key));
				if (!s) return { ok: false, why: 'That shift is not on the schedule.' };
				if (!FROM[action].includes(b.state)) return { ok: false, why: stale(b.state) };
				const started = zonedInstant(s.date, s.start_time, zone) <= now;
				if (started && action !== 'plusone' && action !== 'noplusone')
					return { ok: false, why: 'That shift has already started.' };
				const name = (await personName(t, orgId, b.person_key)) ?? 'Someone';
				const at = await shiftWords(t, orgId, s, zone, now);
				if (action === 'putback') {
					const problem = await check(t, orgId, zone, b.person_key, s, b.source_key, now);
					if (problem) return { ok: false, why: `The spot is taken now. ${problem === 'This shift is full. Every spot is taken.' ? '' : problem}`.trim() };
				}
				const next: Partial<Booking> = { changed_by: who.as };
				let words = '';
				switch (action) {
					case 'yes':
						Object.assign(next, { state: 'booked', answered_at: now });
						words = `${name} said yes. ${name} is at ${at}.`;
						break;
					case 'no':
						Object.assign(next, { state: 'declined', answered_at: now });
						words = `${name} said no to ${at}. The spot is open.`;
						break;
					case 'confirm':
						Object.assign(next, { state: 'confirmed', answered_at: now });
						words = `${name} is coming to ${at}.`;
						break;
					case 'cancel':
						Object.assign(next, { state: b.state === 'pencilled' ? 'declined' : 'cancelled', answered_at: now });
						words = `${name} can't make it to ${at}. The spot is open.`;
						break;
					case 'putback':
						Object.assign(next, { state: 'booked', cancel_reason: null });
						words = `${name} is back on ${at}.`;
						break;
					case 'remove':
						Object.assign(next, { state: 'cancelled' });
						words = `${name} is off ${at}. The spot is open.`;
						break;
					case 'plusone':
						Object.assign(next, { plus_one: true, changed_by: b.changed_by });
						words = `${name} is bringing one more person to ${at}.`;
						break;
					case 'noplusone':
						Object.assign(next, { plus_one: false, changed_by: b.changed_by });
						words = `${name} is coming alone to ${at}.`;
						break;
				}
				if (synced && action === 'putback') {
					// If the cancel write (and its reopen append) has not landed yet, drop those
					// queued writes and keep the volunteer on the original row: nothing to write.
					const unlanded = await unlandedCancelWrites(t, orgId, b);
					if (unlanded) {
						await scoped.delete(schema.sheet_write, inArray(schema.sheet_write.id, unlanded));
						const changes = (
							await scoped.select(schema.change, and(eq(schema.change.table_name, 'booking'), eq(schema.change.record_key, b.source_key)))
						).sort((a, b) => b.at.getTime() - a.at.getTime());
						const cancelChange = changes.find((c) => c.after?.state === 'cancelled');
						const restoredState: BookingState = cancelChange?.before?.state === 'confirmed' ? 'confirmed' : 'booked';
						const done = await updateTracked(t, orgId, { by: who.by, words }, 'booking', bookingKey, {
							state: restoredState,
							cancel_reason: null,
							changed_by: who.as
						});
						return { ok: true, words: `Saved. ${words}`, change: done!.change, bookingKey, personKey: b.person_key, shiftKey: s.source_key };
					}
					// The cancelled row stays Cancelled, as the record. Put me back fills the open
					// row the cancel added when it is still free, else any open row of the shift,
					// as a new booking; with none free, the spot is taken.
					const prefer = await reopenedRowId(t, orgId, rowIdOf(b));
					const status = await putbackStatus(t, orgId, b);
					const filled = await fillOpenRow(t, orgId, s, b.person_key, status, live, prefer);
					if (!filled.ok) return { ok: false, why: filled.why === NO_OPEN_ROW ? 'The spot is taken now.' : filled.why };
					const { change } = await insertTracked(t, orgId, { by: who.by, words }, 'booking', {
						source_key: filled.key,
						sheet_id: filled.write.sheetId,
						source_row: 0,
						person_key: b.person_key,
						shift_key: s.source_key,
						state: status === 'Confirmed with sheets' ? 'confirmed' : 'booked',
						plus_one: b.plus_one,
						wants_buddy: b.wants_buddy,
						going_with_friend: b.going_with_friend,
						source: b.source,
						changed_by: who.as
					});
					// The old booking's plan, report and open top-up asks move to the new key, stack link and all; it is never copied (11).
					// Re-read the old booking: a row it held may have just given its key up.
					const [was] = await scoped.select(schema.booking, eq(schema.booking.id, b.id));
					await moveBookingKey(t, orgId, was?.source_key ?? b.source_key, filled.key);
					const movedAsks = await scoped.select(
						schema.sheet_ask,
						and(eq(schema.sheet_ask.booking_key, filled.key), isNull(schema.sheet_ask.closed_at))
					);
					for (const ask of movedAsks) {
						if (ask.stack_id) await syncStack(t, orgId, ask.stack_id);
					}
					await queueWrite(t, orgId, filled.write);
					// The new row carries the plan's Stack ID, as the cancelled row did.
					await queuePlanCells(t, orgId, filled.key);
					if (!(await peopleBuddyColumn(t, orgId))) await queueWantsBuddyCell(t, orgId, filled.key);
					await queueGoingWithFriendCell(t, orgId, filled.key);
					queued = true;
					return { ok: true, words: `Saved. ${words}`, change, bookingKey: filled.key, personKey: b.person_key, shiftKey: s.source_key };
				}
				const cells = synced && next.state ? cellsFor(next.state) : null;
				const rowId = rowIdOf(b);
				if (cells && !rowId) return { ok: false, why: 'That shift cannot be changed here until the workbook is read again.' };
				// S11: a cancel flags the delivery that serves the booking (moved groups), in the same batch, so Undo puts both back.
				const batch = newBatch();
				if (next.state === 'cancelled') await flagForBooking(t, orgId, { by: who.by, batch }, b, { kind: 'cancelled' }, todayIn(zone, now));
				const done = await updateTracked(t, orgId, { by: who.by, words, batch }, 'booking', bookingKey, next);
				if (cells && rowId) {
					const priorStatus = next.state === 'cancelled' ? (await knownCells(t, orgId, 'Shifts', rowId, ['Status'])).Status : undefined;
					await queueWrite(t, orgId, {
						tab: 'Shifts',
						sheetId: rowId,
						kind: 'update',
						recordKey: bookingKey,
						cells,
						...(priorStatus !== undefined ? { priorStatus } : {})
					});
					// A Cancelled row leaves Spots, so the spot comes back as a new open row.
					const reopen = next.state === 'cancelled' ? await reopenRow(t, orgId, s, rowId) : null;
					if (reopen) await queueWrite(t, orgId, reopen);
					queued = true;
				}
				return { ok: true, words: `Saved. ${words}`, change: done!.change, bookingKey, personKey: b.person_key, shiftKey: s.source_key };
			});
			if (queued) await flush(db, orgId, now, writer);
			return result;
		} catch (error) {
			if (error instanceof RetryLiveCheck && attempt < attempts - 1) continue;
			if (error instanceof RetryLiveCheck) return { ok: false, why: JUST_TAKEN };
			throw error;
		}
	}
	return { ok: false, why: JUST_TAKEN };
}

/** A synced group's answer to "I'm coming": a shift is confirmed once the sheets are sorted out. */
export const CONFIRM_LATER = 'You are booked. The shift is confirmed once your sheets are sorted out.';

function stale(state: BookingState) {
	switch (state) {
		case 'cancelled':
			return 'That person already said they cannot make it.';
		case 'declined':
			return 'That person already said no.';
		case 'confirmed':
			return 'That person already said they are coming.';
		case 'booked':
			return 'That person is already booked.';
		case 'moved':
			return 'That person was moved to another shift.';
		default:
			return 'That cannot be done now.';
	}
}

/** Moves a person to another shift: the old booking becomes Moved, a new one is Booked. */
export async function movePerson(
	db: Db,
	orgId: string,
	zone: string,
	bookingKey: string,
	toShiftKey: string,
	by: string,
	now: Date = new Date()
): Promise<BookResult> {
	return inGroup(db, orgId, async (t) => {
		const scoped = forOrg(t, orgId);
		const [b] = await scoped.select(schema.booking, eq(schema.booking.source_key, bookingKey));
		if (!b || !HOLDS_SPOT.includes(b.state)) return { ok: false, why: 'That person is not on that shift now.' };
		const [to] = await scoped.select(schema.shift, eq(schema.shift.source_key, toShiftKey));
		if (!to) return { ok: false, why: 'That shift is not on the schedule.' };
		if (zonedInstant(to.date, to.start_time, zone) <= now) return { ok: false, why: 'That shift has already started.' };
		const problem = await check(t, orgId, zone, b.person_key, to, b.source_key, now);
		if (problem) return { ok: false, why: problem };
		const name = (await personName(t, orgId, b.person_key)) ?? 'Someone';
		const at = await shiftWords(t, orgId, to, zone, now);
		// S11: the delivery that served the old shift is flagged with the new day.
		const batch = newBatch();
		await flagForBooking(t, orgId, { by, batch }, b, { kind: 'moved', date: to.date }, todayIn(zone, now));
		await updateTracked(t, orgId, { by, batch, words: `${name} moved from this shift.` }, 'booking', bookingKey, {
			state: 'moved',
			changed_by: 'organizer'
		});
		const key = `app:${randomUUID()}`;
		const words = `${name} moved to ${at}.`;
		const { change } = await insertTracked(t, orgId, { by, words }, 'booking', {
			source_key: key,
			source_row: 0,
			person_key: b.person_key,
			shift_key: to.source_key,
			state: 'booked',
			plus_one: b.plus_one,
			going_with_friend: b.going_with_friend,
			source: 'move',
			changed_by: 'organizer'
		});
		return { ok: true, words: `Saved. ${words}`, change, bookingKey: key, personKey: b.person_key, shiftKey: to.source_key };
	});
}

/**
 * Saves a volunteer's per-shift "Going with a friend?" Yes/No answer (2026-12-11),
 * separate from People's Buddy (campaign pairing). Safe on a repeat press (A7):
 * no duplicate history or outbox write when the answer is already saved.
 */
export async function saveGoingWithFriend(
	db: Db,
	orgId: string,
	zone: string,
	personKey: string,
	bookingKey: string,
	going: boolean,
	by: string,
	now: Date = new Date(),
	writer?: Writer
): Promise<{ ok: true; changed: boolean; words: string } | { ok: false; why: string }> {
	let queued = false;
	const result = await inGroup(db, orgId, async (t) => {
		const scoped = forOrg(t, orgId);
		const [b] = await scoped.select(schema.booking, eq(schema.booking.source_key, bookingKey));
		if (!b || b.person_key !== personKey || !HOLDS_SPOT.includes(b.state)) {
			return { ok: false as const, why: 'That shift is not yours.' };
		}
		const [s] = await scoped.select(schema.shift, eq(schema.shift.source_key, b.shift_key));
		const name = (await personName(t, orgId, b.person_key)) ?? 'Someone';
		const at = s ? await shiftWords(t, orgId, s, zone, now) : 'that shift';
		const words = going ? 'Saved. You are down as going with a friend.' : 'Saved. You are down as going solo.';
		if (b.going_with_friend === going) return { ok: true as const, changed: false, words };
		const histWords = going ? `${name} is going with a friend to ${at}.` : `${name} is not going with a friend to ${at}.`;
		await updateTracked(t, orgId, { by, words: histWords }, 'booking', bookingKey, { going_with_friend: going });
		queued = await queueGoingWithFriendCell(t, orgId, bookingKey);
		return { ok: true as const, changed: true, words };
	});
	if (queued) await flush(db, orgId, now, writer);
	return result;
}
