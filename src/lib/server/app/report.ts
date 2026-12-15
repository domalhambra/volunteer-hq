import { and, eq, inArray, isNotNull, isNull, or } from 'drizzle-orm';
import { COLLECTED_HEADER } from '../../workbook/shape';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { HOLDS_SPOT, type ReportReturn, type ReturnHow } from '../db/schema';
import { forOrg } from '../db/scope';
import { pickupLink } from './pickupLink';
import { shortDateWords, shortName, shortWeekdayWords, todayIn, weekdayWords, zonedInstant } from '../../schedule/dates';
import { isLiveRun, LATE, nothingToBring, reportLocked } from '../../schedule/custody';
import { reportNext, returnLine, volunteerSheetLine, whatHappensNext, type ReportStep } from '../../schedule/sheets';
import { knownCell, queueOwnRow, SHEET_LOG_TAB, type Writer } from '../sync/outbox';
import { rowIdOf } from '../sync/shiftCells';
import { syncStack } from '../sync/sheetLog';
import { linkPickupToOpenRow, linkToOpenStack, openSheetLogRows, queuePlanCells } from '../sync/planCells';
import { moveBookingKey } from './bookingKey';
import { followBookingKey } from '../../workbook/keys';
import { flush } from './book';
import { inGroup, insertTracked, logChange, newBatch, updateTracked } from './history';
import { revokeRunnerTokens } from './tokens';
import { appEdits, canChange, writesWorkbook } from './mode';
import { handoffEffect, isDrop, ownRows, sheetsOutFrom } from '../../schedule/handoffs';
import { describeShifts } from './schedule';
import { firstOf } from './signupNote';
import { myShifts, publicShift, type PublicShift } from './volunteer';
import { isCount } from '../../schedule/counts';
import { beforeReportsFrom, ELSEWHERE_NOTE, FLAG_NOTE, MAX_TEXT, MISSING, type FollowUp } from '../../schedule/followUp';
import { addressOnFileOf, askMoreIn } from './moreSheets';
import { MAX_ASK } from '../../schedule/moreWords';

type Group = typeof schema.org.$inferSelect;
type Booking = typeof schema.booking.$inferSelect;
type Shift = typeof schema.shift.$inferSelect;
type Report = typeof schema.shift_report.$inferSelect;

/** What one report step posts. Each step reads only its own fields. */
export type ReportValues = {
	went?: 'yes' | 'no' | null;
	signatures?: number | null;
	sheets?: number | null;
	busy?: 'busy' | 'some' | 'quiet' | null;
	goBack?: 'yes' | 'maybe' | 'no' | null;
	note?: string | null;
	places?: string | null;
};

/** The steps a volunteer posts: `none` is "I got none" on the count step, `places` the thank-you screen's suggestion. */
export type ReportPost = 'went' | 'count' | 'none' | 'place' | 'places';

export type ReportResult = { ok: true; next: ReportStep } | { ok: false; why: string };

/**
 * For tests and callers that send the workbook writes themselves. `within`
 * runs the step in a transaction the caller holds under the group's lock, and
 * leaves the send to the caller: `queued` turns true when a write waits for it.
 */
export type Within = { t: Db; queued: boolean };
type Options = { now?: Date; writer?: Writer; within?: Within };

/** Runs a step in the caller's transaction when there is one, or its own under the group's lock. */
const stepIn = <T>(db: Db, orgId: string, opts: Options, fn: (t: Db) => Promise<T>) => (opts.within ? fn(opts.within.t) : inGroup(db, orgId, fn));

/** Sends what a step queued once its transaction commits, or tells the caller who holds it. */
async function sendAfter(db: Db, orgId: string, now: Date, opts: Options) {
	if (opts.within) opts.within.queued = true;
	else await flush(db, orgId, now, opts.writer);
}

const NOT_YOURS = 'That shift is not one of the bookings on your list.';
const NOT_THEIRS = 'That shift is not yours.';
const FIRST = 'Answer the first question first.';
const NOT_YET = 'You can tell us how it went once the shift is over.';
const REPORT_START_ONLY_HOURS = 3;

/** When a shift ends for the after-shift report: its end time, or start + 3 hours with no end time. */
export function reportEndInstant(date: string, start: string, end: string | null | undefined, zone: string): Date {
	if (end && end.trim() !== '') return zonedInstant(date, end, zone);
	return new Date(zonedInstant(date, start, zone).getTime() + REPORT_START_ONLY_HOURS * 3_600_000);
}
const blank = (v: string | null | undefined) => (v ?? '').trim() === '';
const text = (v: string | null | undefined) => (blank(v) ? null : v!.trim());
const count = isCount;

async function openLivePlans(db: Db, orgId: string, personKey: string) {
	const scoped = forOrg(db, orgId);
	const open = await scoped.select(schema.sheet_stack, and(eq(schema.sheet_stack.person_key, personKey), isNull(schema.sheet_stack.closed_at)));
	if (open.length === 0) return [];
	const plans = await scoped.select(schema.sheet_plan, inArray(schema.sheet_plan.stack_id, open.map((s) => s.id)));
	if (plans.length === 0) return [];
	const bookings = await scoped.select(schema.booking, inArray(schema.booking.source_key, plans.map((p) => p.booking_key)));
	const live = new Set(bookings.filter((b) => schema.HOLDS_SPOT.includes(b.state)).map((b) => b.source_key));
	return plans.filter((p) => live.has(p.booking_key));
}

/**
 * Whether the person holds sheets now (R4's "the record or the plan says the
 * volunteer holds sheets"): sheets out on their own ledger (a runner's stock,
 * rows where the person is the runner, never counts, C3), or a plan on an open
 * stack that has them bring their own or names who gives them.
 */
export async function holdsSheets(db: Db, orgId: string, personKey: string): Promise<boolean> {
	const scoped = forOrg(db, orgId);
	const handoffs = await scoped.select(schema.handoff, eq(schema.handoff.person_key, personKey));
	if (sheetsOutFrom(handoffs) > 0) return true;
	const plans = await openLivePlans(db, orgId, personKey);
	return plans.some((p) => p.has === 'have' || p.has === 'print' || (p.assigned_at !== null && p.giver_kind !== null));
}

/**
 * One plain-English line for the Sheets step describing what sheets the
 * volunteer holds (handoffs out, an assigned giver, printing their own, or
 * their own sheets), or null when they hold none.
 */
export async function heldSheetsLine(
	db: Db,
	orgId: string,
	personKey: string,
	sheetsComing: { giver: string; notCome?: boolean }[] = []
): Promise<string | null> {
	const scoped = forOrg(db, orgId);
	const [handoffs, livePlans] = await Promise.all([
		scoped.select(schema.handoff, eq(schema.handoff.person_key, personKey)),
		openLivePlans(db, orgId, personKey)
	]);
	const out = sheetsOutFrom(handoffs);
	if (out > 0) {
		const lastDrop = ownRows(handoffs)
			.filter((h) => isDrop(h.what_happened))
			.sort((a, b) => a.date.localeCompare(b.date))
			.at(-1);
		const unit = out === 1 ? 'sheet' : 'sheets';
		return lastDrop?.date
			? `You have ${out} ${unit} from ${shortWeekdayWords(lastDrop.date)}, ${shortDateWords(lastDrop.date)}.`
			: `You have ${out} ${unit}.`;
	}
	const activeRun = sheetsComing.find((x) => !x.notCome);
	if (activeRun) return `${activeRun.giver} is bringing you sheets.`;
	const sorted = [...livePlans].sort((a, b) => b.answered_at.getTime() - a.answered_at.getTime());
	const assigned = sorted.find((p) => p.assigned_at !== null && p.giver_kind !== null && p.giver_kind !== 'own');
	if (assigned) {
		if (assigned.giver_kind === 'spot' && assigned.giver) {
			return assigned.giver_day
				? `Sheets are ready at ${assigned.giver} (${shortWeekdayWords(assigned.giver_day)}, ${shortDateWords(assigned.giver_day)}).`
				: `Sheets are ready at ${assigned.giver}.`;
		}
		let name = 'Someone';
		if (assigned.giver_kind === 'runner' && assigned.giver) {
			const [runner] = await scoped.select(schema.person, eq(schema.person.source_key, assigned.giver));
			if (runner?.name) name = firstOf(runner.name) || 'Someone';
		} else if (assigned.giver_kind === 'member' && assigned.giver) {
			const [member] = await scoped.select(schema.member, eq(schema.member.email, assigned.giver));
			const raw = member?.name?.trim() || member?.email.split('@')[0];
			if (raw) name = firstOf(raw) || 'Someone';
		}
		return `${name} is bringing you sheets.`;
	}
	const print = sorted.find((p) => p.has === 'print');
	if (print) return whatHappensNext('print');
	const have = sorted.find((p) => p.has === 'have' || p.giver_kind === 'own');
	if (have) return volunteerSheetLine(have, '', { inHand: true, scheduled: false });
	return null;
}

/**
 * R6: why the report is read only, or null while it can change. Custody moved
 * once Retriever, In field hands or Validated is filled, the stack's Picked up
 * on or Keeper received on is known (synced), a receipt is on the record or a
 * pickup run is done (on or after the shift's day). Names the day when one is known.
 */
export async function lockedWords(t: Db, group: Group, b: Booking, shift: Shift | undefined): Promise<string | null> {
	const scoped = forOrg(t, group.id);
	const since = shift?.date ?? '';
	let pickedUpOn: string | null = null;
	let keeperReceivedOn: string | null = null;
	if (writesWorkbook(group.mode)) {
		const [plan] = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, b.source_key));
		const [stack] = plan?.stack_id ? await scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, plan.stack_id)) : [];
		if (stack?.sheet_log_id) {
			pickedUpOn = text(await knownCell(t, group.id, SHEET_LOG_TAB, stack.sheet_log_id, COLLECTED_HEADER));
			keeperReceivedOn = text(await knownCell(t, group.id, SHEET_LOG_TAB, stack.sheet_log_id, 'Keeper received on'));
		}
	}
	const handoffs = await scoped.select(schema.handoff, eq(schema.handoff.person_key, b.person_key));
	// A runner's stock coming back is not a receipt of their own signatures (C3, PF11).
	const received = ownRows(handoffs).filter((h) => h.date >= since && handoffEffect(h.what_happened) === 'back').sort((x, y) => x.date.localeCompare(y.date))[0];
	const runs = await scoped.select(schema.sheet_run, eq(schema.sheet_run.person_key, b.person_key));
	// A pickup linked to another booking is that booking's (Dom, 2026-12-06); an unlinked old row keeps the date rule.
	const done = runs
		.filter((r) => r.kind === 'pickup' && !r.blank && r.done_at !== null && (r.booking_key ? r.booking_key === b.source_key : r.date >= since))
		.sort((x, y) => x.date.localeCompare(y.date))[0];
	const locked = reportLocked({
		retriever: b.retriever,
		inFieldHands: b.in_field_hands,
		validated: b.validated,
		pickedUpOn,
		keeperReceivedOn,
		keeperReceipt: !!received,
		runDone: !!done
	});
	if (!locked) return null;
	const day = [pickedUpOn, keeperReceivedOn, received?.date, done?.date].find((d) => d && /^\d{4}-\d{2}-\d{2}$/.test(d));
	return day ? `Picked up on ${weekdayWords(day)}. Thank you.` : 'Picked up. Thank you.';
}

const view = (r: Report | undefined) =>
	r ? { went: r.went, signatures: r.signatures, return_how: r.return_how, finished: r.finished_at !== null } : null;

async function groupOf(t: Db, orgId: string): Promise<Group | undefined> {
	// `org` has no org_id, so it is read by its id.
	return (await t.select().from(schema.org).where(eq(schema.org.id, orgId)))[0];
}

async function reportFor(t: Db, orgId: string, bookingKey: string): Promise<Report | undefined> {
	return (await forOrg(t, orgId).select(schema.shift_report, eq(schema.shift_report.booking_key, bookingKey)))[0];
}

/** Where a shift is, by name: the place's, or the event's. */
async function whereOf(t: Db, orgId: string, s: Shift | undefined): Promise<string> {
	const scoped = forOrg(t, orgId);
	if (s?.place_key) return (await scoped.select(schema.place, eq(schema.place.source_key, s.place_key)))[0]?.name ?? 'the shift';
	if (s?.event_key) return (await scoped.select(schema.event, eq(schema.event.source_key, s.event_key)))[0]?.event ?? 'the shift';
	return 'the shift';
}

/**
 * Finishes the report when the step just posted (`after`) leads to thanks and
 * it is not finished yet (PF17): sets `finished_at` and the booking's
 * `after_done` (R2), writes the one history line, "Finley reported 34
 * signatures from Sample Farmers Market.", as an insert-style line on
 * `shift_report` (before null, PF10), so its Undo removes the report and leaves
 * the booking as it is. The line's `after` holds only what finishing set (the
 * id and `finished_at`), so a later answer on the thanks screen does not block
 * that Undo. A report with nothing to bring back (S13) closes its stack (PF8),
 * in moved and synced. Called by every step that can end a report. True when
 * it finished it.
 */
export async function finishIfDone(t: Db, orgId: string, by: string, bookingKey: string, after?: ReportStep, now: Date = new Date(), sent?: { queued: boolean }): Promise<boolean> {
	const group = await groupOf(t, orgId);
	const report = await reportFor(t, orgId, bookingKey);
	if (!group || !report || report.finished_at) return false;
	const holds = await holdsSheets(t, orgId, report.person_key);
	if (reportNext(view(report), holds, group.petition_on, after) !== 'thanks') return false;
	await finishReport(t, orgId, by, report, now, undefined, sent);
	return true;
}

/**
 * Finishes a report that is not finished yet, as `finishIfDone` describes:
 * `finished_at`, the booking's `after_done`, the one history line (in `batch`
 * when given, so the follow-up's Send is one Undo, D1), and a stack with
 * nothing to bring back closed.
 */
async function finishReport(t: Db, orgId: string, by: string, report: Report, now: Date, batch?: string, sent?: { queued: boolean }): Promise<void> {
	const bookingKey = report.booking_key;
	const scoped = forOrg(t, orgId);
	const sr = schema.shift_report;
	await scoped.update(sr, { finished_at: now }, eq(sr.id, report.id));
	await scoped.update(schema.booking, { after_done: true }, eq(schema.booking.source_key, bookingKey));
	const done = (await reportFor(t, orgId, bookingKey))!;

	const [person] = await scoped.select(schema.person, eq(schema.person.source_key, report.person_key));
	const [shift] = await scoped.select(schema.shift, eq(schema.shift.source_key, report.shift_key));
	const who = firstOf(person?.name) || 'Someone';
	const where = await whereOf(t, orgId, shift);
	const words =
		done.went === 'no'
			? `${who} reported not going to ${where}.`
			: done.signatures === null
				? `${who} reported on ${where}.`
				: `${who} reported ${done.signatures} ${done.signatures === 1 ? 'signature' : 'signatures'} from ${where}.`;
	await logChange(t, orgId, { by, words, batch, table: 'shift_report', key: done.id, before: null, after: { id: done.id, finished_at: done.finished_at } });

	const [booking] = await scoped.select(schema.booking, eq(schema.booking.source_key, bookingKey));
	const group = await groupOf(t, orgId);
	if (group && writesWorkbook(group.mode) && booking && rowIdOf(booking) && done.pending_cells) {
		if (await queueReportCells(t, group, booking, done) && sent) sent.queued = true;
	}
	const nothing = nothingToBring({
		attendance: booking?.attendance ?? null,
		withCirculator: booking?.with_circulator ?? null,
		went: done.went,
		signatures: done.signatures,
		returnHow: done.return_how
	});
	if (nothing) {
		const [plan] = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, bookingKey));
		if (plan?.stack_id) {
			const st = schema.sheet_stack;
			await scoped.update(st, { closed_at: now }, and(eq(st.id, plan.stack_id), isNull(st.closed_at)));
		}
	}
}

type Opened =
	| { ok: true; group: Group; booking: Booking; shift: Shift | undefined; report: Report | undefined }
	| { ok: false; why: string };

/**
 * The checks every report step makes, in the caller's transaction: the group
 * can change (not mirror), the booking holds a spot, a volunteer answers only
 * for their own bookings (an organizer for anyone's) and only once the shift
 * has ended (an organizer may enter early), and custody has not moved (R6).
 */
async function opened(t: Db, orgId: string, by: string, bookingKey: string, now: Date): Promise<Opened> {
	const no = (why: string) => ({ ok: false as const, why });
	const group = await groupOf(t, orgId);
	if (!group || !canChange(group.mode)) return no('Change it in the workbook.');
	const scoped = forOrg(t, orgId);
	const [booking] = await scoped.select(schema.booking, eq(schema.booking.source_key, bookingKey));
	if (!booking || !HOLDS_SPOT.includes(booking.state)) return no(NOT_YOURS);
	if (by.startsWith('volunteer:') && by.slice('volunteer:'.length) !== booking.person_key) return no(NOT_THEIRS);
	const [shift] = await scoped.select(schema.shift, eq(schema.shift.source_key, booking.shift_key));
	if (by.startsWith('volunteer:') && shift && reportEndInstant(shift.date, shift.start_time, shift.end_time, group.time_zone) > now) return no(NOT_YET);
	const locked = await lockedWords(t, group, booking, shift);
	if (locked) return no(locked);
	return { ok: true, group, booking, shift, report: await reportFor(t, orgId, bookingKey) };
}

/**
 * The count's side of a report, once the report row holds it: in a moved group
 * it goes on the booking at once (signatures, With circulator); in a synced
 * group it is queued for With circulator on the booking's own row (W2), the
 * app's copy set with it only when the write is queued, `w2_skipped` set when
 * the write is skipped (W10), and the stack's Sheet log row written. A count
 * above 0 on a booking of no stack, not a No, first links it to the person's
 * one open stack (`linkToOpenStack`, 2026-12-09). True when a workbook write
 * was queued.
 */
async function putCount(t: Db, group: Group, booking: Booking, signatures: number, reportId?: string): Promise<boolean> {
	const orgId = group.id;
	const bookingKey = booking.source_key;
	const scoped = forOrg(t, orgId);
	const setBooking = (set: Partial<typeof schema.booking.$inferInsert>) => scoped.update(schema.booking, set, eq(schema.booking.source_key, bookingKey));
	let queued = false;
	if (appEdits(group.mode)) {
		await setBooking({ signatures, with_circulator: signatures });
	} else if (writesWorkbook(group.mode)) {
		// The app's copy of the row carries the count the write sends, so a read before it lands keeps it.
		await setBooking({ with_circulator: signatures });
		const own = await queueOwnRow(t, orgId, bookingKey, { 'Signatures reported': String(signatures) });
		if (own.queued.length > 0) queued = true;
		else await setBooking({ with_circulator: booking.with_circulator });
		// Any skip but not-synced leaves With circulator unwritten, so Signatures reported skips too (W10).
		const sr = schema.shift_report;
		const whereReport = reportId ? eq(sr.id, reportId) : eq(sr.booking_key, bookingKey);
		const update: Partial<typeof sr.$inferInsert> = { w2_skipped: own.skipped.some((s) => s.why !== 'not-synced') };
		if (own.skipped.some((s) => s.why === 'no-row-id')) {
			const [current] = await scoped.select(sr, whereReport);
			update.pending_cells = { ...(current?.pending_cells ?? {}), 'Signatures reported': String(signatures) };
		}
		await scoped.update(sr, update, whereReport);
		const [plan] = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, bookingKey));
		let stackId = plan?.stack_id ?? null;
		// A count on a booking of no stack joins the person's one open stack (2026-12-09), so Home counts it once.
		if (!stackId && signatures > 0) {
			const [report] = await scoped.select(sr, whereReport);
			if (report && report.went !== 'no') {
				stackId = await linkToOpenStack(t, orgId, bookingKey);
				if (stackId) queued = true;
			}
		}
		if (stackId) {
			const log = await syncStack(t, orgId, stackId);
			if (log && (log.queued.length > 0 || !!log.shiftsQueued)) queued = true;
		}
	}
	return queued;
}

/**
 * Queues the Shifts cells of one finished report that were skipped for
 * `no-row-id`, once its booking has a row ID, and clears `pending_cells` so
 * each cell is queued at most once. Uses `queueOwnRow` and `putCount`, holding
 * any cell typed by hand or already retrieved.
 */
async function queueReportCells(t: Db, group: Group, booking: Booking, report: Report): Promise<boolean> {
	const cells = report.pending_cells;
	const scoped = forOrg(t, group.id);
	const sr = schema.shift_report;
	if (!cells || Object.keys(cells).length === 0) {
		if (cells !== null) await scoped.update(sr, { pending_cells: null }, eq(sr.id, report.id));
		return false;
	}
	let queued = false;
	const { 'Signatures reported': countText, ...rest } = cells;
	const ownCells: Parameters<typeof queueOwnRow>[3] = {};
	if (rest.Status === 'Went' || rest.Status === 'No-show') ownCells.Status = rest.Status;
	if (rest['Worth going back'] === 'Yes' || rest['Worth going back'] === 'No') ownCells['Worth going back'] = rest['Worth going back'];
	if (typeof rest['Report note'] === 'string') ownCells['Report note'] = rest['Report note'];
	if (typeof rest['Went instead to'] === 'string') ownCells['Went instead to'] = rest['Went instead to'];
	if (Object.keys(ownCells).length > 0) {
		const own = await queueOwnRow(t, group.id, booking.source_key, ownCells);
		if (own.queued.length > 0) queued = true;
	}
	if (countText !== undefined) {
		const signatures = Number(countText);
		if (Number.isInteger(signatures) && signatures >= 0) {
			if (await putCount(t, group, booking, signatures, report.id)) queued = true;
		}
	}
	await scoped.update(sr, { pending_cells: null }, eq(sr.id, report.id));
	return queued;
}

/**
 * In a synced read's transaction, after the bookings and latest read are stored:
 * any finished report whose Shifts cells were skipped for `no-row-id` gets them
 * queued once its booking has a row ID, following `booking:` keys to their live
 * booking after a re-key. Each cell is queued once and `pending_cells` cleared.
 */
export async function queuePendingReports(t: Db, orgId: string): Promise<boolean> {
	const group = await groupOf(t, orgId);
	if (!group || !writesWorkbook(group.mode)) return false;
	const scoped = forOrg(t, orgId);
	const sr = schema.shift_report;
	const pending = await scoped.select(sr, and(isNotNull(sr.finished_at), isNotNull(sr.pending_cells)));
	if (pending.length === 0) return false;
	const bookings = await scoped.select(
		schema.booking,
		inArray(schema.booking.person_key, [...new Set(pending.map((r) => r.person_key))])
	);
	let queued = false;
	for (const r of pending) {
		const mine = bookings
			.filter((b) => b.person_key === r.person_key)
			.map((b) => ({ key: b.source_key, shiftKey: b.shift_key, live: HOLDS_SPOT.includes(b.state) }));
		const bookingKey = followBookingKey(r.booking_key, r.person_key, mine);
		const booking = bookings.find((b) => b.source_key === bookingKey);
		if (!booking || !rowIdOf(booking)) continue;
		if (r.booking_key !== booking.source_key) await moveBookingKey(t, orgId, r.booking_key, booking.source_key);
		if (await queueReportCells(t, group, booking, r)) queued = true;
	}
	return queued;
}

/**
 * Saves one step of a volunteer's report (6.2), untracked inside `inGroup`
 * with no history line of its own (PF10): `went` makes the row and the
 * booking's attendance; `count` the signatures and the sheet count (R3), and
 * `none` a count of 0. In a moved group the count goes on the booking at once
 * (signatures, With circulator); in a synced group it stays on the report (R7)
 * and is queued for With circulator on the booking's own row (W2), the app's
 * copy of that cell set with it only when the write is queued, the report
 * marked `w2_skipped` when that write is skipped (W10), and the stack's Sheet
 * log row written. `place` with nothing is "Skip this" and saves nothing;
 * `places` is the thank-you screen's suggestion. Every step then finishes the
 * report when it is done (`finishIfDone`) and answers the next step
 * (`reportNext`, with the step just posted, PF16). Refused once custody moved
 * (R6) and in mirror. No step writes a handoff, a Retriever or In field hands (P1).
 */
export async function saveReport(
	db: Db,
	orgId: string,
	by: string,
	bookingKey: string,
	step: ReportPost,
	values: ReportValues = {},
	opts: Options = {}
): Promise<ReportResult> {
	const now = opts.now ?? new Date();
	const sent = { queued: false };
	const no = (why: string): ReportResult => ({ ok: false, why });
	const result = await stepIn(db, orgId, opts, async (t): Promise<ReportResult> => {
		const open = await opened(t, orgId, by, bookingKey, now);
		if (!open.ok) return open;
		const { group, booking, report } = open;
		const scoped = forOrg(t, orgId);
		const sr = schema.shift_report;
		const setReport = (set: Partial<typeof sr.$inferInsert>) => scoped.update(sr, set, eq(sr.booking_key, bookingKey));
		const setBooking = (set: Partial<typeof schema.booking.$inferInsert>) =>
			scoped.update(schema.booking, set, eq(schema.booking.source_key, bookingKey));
		let after: ReportStep | undefined;

		if (step === 'went') {
			const went = values.went;
			if (went !== 'yes' && went !== 'no') return no('Choose Yes or No.');
			if (!report) {
				await scoped.insert(sr, {
					booking_key: bookingKey,
					person_key: booking.person_key,
					shift_key: booking.shift_key,
					went,
					started_at: now,
					answered_by: by
				});
			} else await setReport({ went, answered_by: by });
			// An organizer's "late" stands when the volunteer says they went.
			await setBooking({ attendance: went === 'no' ? 'no-show' : booking.attendance === 'late' ? 'late' : 'showed' });
			// A "No" after a count takes back what the count put on the booking (moved), and nothing typed there since,
			// and the report's own count, so the Petition stops counting it and a later "Yes" asks for the count again.
			const n = report?.signatures ?? null;
			if (went === 'no' && n !== null && appEdits(group.mode) && booking.signatures === n && booking.with_circulator === n) {
				await setBooking({ signatures: null, with_circulator: null });
				await setReport({ signatures: null, sheets: null });
			}
			after = 'went';
		} else {
			if (!report) return no(FIRST);
			if (step === 'count' || step === 'none') {
				const signatures = step === 'none' ? 0 : values.signatures;
				const sheets = step === 'none' ? 0 : (values.sheets ?? null);
				if (!count(signatures)) return no('Type a number of signatures.');
				if (sheets !== null && !count(sheets)) return no('Type a number of sheets.');
				await setReport({ signatures, sheets, answered_by: by });
				if (await putCount(t, group, booking, signatures)) sent.queued = true;
				after = 'count';
			} else if (step === 'place') {
				const place = { busy: values.busy ?? null, go_back: values.goBack ?? null, note: text(values.note) };
				if (place.busy !== null || place.go_back !== null || place.note !== null) await setReport({ ...place, answered_by: by });
				after = 'place';
			} else {
				await setReport({ places: text(values.places) });
			}
		}

		await finishIfDone(t, orgId, by, bookingKey, after, now, sent);
		const r = await reportFor(t, orgId, bookingKey);
		return { ok: true, next: reportNext(view(r), await holdsSheets(t, orgId, booking.person_key), group.petition_on, after) };
	});
	if (sent.queued) await sendAfter(db, orgId, now, opts);
	return result;
}

/** R4's way back as a volunteer posts it: who is a member's id or a person key, laterBooking the booking kept for. */
export type WayBack = { how: ReportReturn; where: string | null; when: string | null; whoKey: string | null; laterBooking: string | null };

/**
 * The way back as the report forms post it, the volunteer's and the
 * organizer's alike: `way` is pickup, dropoff:<spot>, member:<id>, given,
 * keep:<booking> or unsure, with `pickup_where`, `pickup_when`,
 * `dropoff_when_<i>` and `given_name` beside it. Any other kind passes
 * through for the saver to refuse; no `way` is null.
 */
export function readWayBack(f: FormData, spots: { name: string }[]): WayBack | null {
	const field = (v: FormDataEntryValue | string | null) => text(v === null ? null : String(v));
	const way = field(f.get('way'));
	if (!way) return null;
	const colon = way.indexOf(':');
	const kind = colon < 0 ? way : way.slice(0, colon);
	const rest = colon < 0 ? null : field(way.slice(colon + 1));
	const none = { where: null, when: null, whoKey: null, laterBooking: null };
	if (kind === 'pickup') return { ...none, how: 'pickup', where: field(f.get('pickup_where')), when: field(f.get('pickup_when')) };
	if (kind === 'dropoff') {
		const i = spots.findIndex((s) => s.name === rest);
		return { ...none, how: 'dropoff', where: rest, when: i < 0 ? null : field(f.get(`dropoff_when_${i}`)) };
	}
	if (kind === 'member') return { ...none, how: 'handover', whoKey: rest };
	if (kind === 'given') return { ...none, how: 'handover', where: field(f.get('given_name')) };
	if (kind === 'keep') return { ...none, how: 'keep', laterBooking: rest };
	if (kind === 'unsure') return { ...none, how: 'unsure' };
	return { ...none, how: kind as WayBack['how'] };
}

type WayBackRow = Pick<Report, 'return_how' | 'return_where' | 'return_who_key' | 'return_when'>;

const WAYS: readonly ReportReturn[] = ['pickup', 'dropoff', 'handover', 'keep', 'unsure'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LATER = 'Choose a later shift of yours.';
/** The person's address on People, in the format volunteers read everywhere (Dennis, 2026-12-12):
 * "1234 X St NW, Unit 800, Washington, DC 20009". A unit with no street falls back to the bare unit. */
const homeOf = (p: { home_address: string | null; unit: string | null; zip?: string | null } | undefined) =>
	p ? addressOnFileOf({ home_address: p.home_address, unit: p.unit, zip: p.zip ?? null }) ?? ([p.home_address, p.unit].map(text).filter(Boolean).join(', ') || null) : null;
/** What the team calls a member, as Settings does. */
const memberName = (m: { name: string | null; email: string }) => m.name?.trim() || m.email.split('@')[0];

/** A shift's day and start, so a later shift on the same day sorts after an earlier one. */
const startOf = (s: Shift) => `${s.date} ${s.start_time ?? ''}`;

/**
 * The person's next booking after this shift that holds a spot, or the one
 * named when it is such a booking. A shift later the same day counts; with no
 * shift row on either side, no booking counts as later.
 */
async function laterBookingOf(t: Db, orgId: string, booking: Booking, shift: Shift | undefined, named: string | null): Promise<string | null> {
	if (!shift) return null;
	const scoped = forOrg(t, orgId);
	const mine = (await scoped.select(schema.booking, eq(schema.booking.person_key, booking.person_key))).filter(
		(b) => HOLDS_SPOT.includes(b.state) && b.source_key !== booking.source_key && (named === null || b.source_key === named)
	);
	if (mine.length === 0) return null;
	const shifts = await scoped.select(schema.shift, inArray(schema.shift.source_key, mine.map((b) => b.shift_key)));
	const since = startOf(shift);
	const later = mine
		.flatMap((b) => {
			const s = shifts.find((x) => x.source_key === b.shift_key);
			return s ? [{ key: b.source_key, at: startOf(s) }] : [];
		})
		.filter((b) => b.at > since)
		.sort((x, y) => x.at.localeCompare(y.at));
	return later[0]?.key ?? null;
}

/**
 * Checks a way back and answers the report's columns for it (R4, R5): a
 * pickup takes the People address when none is given and refuses with none;
 * a drop-off is one of the group's drop spots, by its own name; a handover is
 * a member chosen from the list (its id, which counts for S7), a person on
 * People, or a typed name kept in `return_where`; keep names a later booking
 * of the person's.
 */
async function wayBackRow(t: Db, group: Group, booking: Booking, shift: Shift | undefined, w: WayBack): Promise<{ ok: true; row: WayBackRow } | { ok: false; why: string }> {
	const scoped = forOrg(t, group.id);
	const no = (why: string) => ({ ok: false as const, why });
	if (!WAYS.includes(w.how)) return no('Choose how the sheets get back.');
	const row: WayBackRow = { return_how: w.how, return_where: null, return_who_key: null, return_when: null };
	if (w.how === 'pickup') {
		const [person] = await scoped.select(schema.person, eq(schema.person.source_key, booking.person_key));
		row.return_where = text(w.where) ?? homeOf(person);
		if (!row.return_where) return no('We need an address to come to.');
		row.return_when = text(w.when);
	} else if (w.how === 'dropoff') {
		const asked = (text(w.where) ?? '').toLowerCase();
		const spot = group.drop_spots.find((s) => s.name.trim().toLowerCase() === asked);
		if (!spot) return no('Choose where you will drop them.');
		row.return_where = spot.name.trim();
		row.return_when = text(w.when);
	} else if (w.how === 'handover') {
		const who = text(w.whoKey);
		if (who) {
			const [member] = UUID.test(who) ? await scoped.select(schema.member, eq(schema.member.id, who)) : [];
			const [person] = member ? [] : await scoped.select(schema.person, eq(schema.person.source_key, who));
			if (!member && !person) return no('Choose who has them.');
			row.return_who_key = who;
			// The name as People has it, never the raw key.
			row.return_where = member ? memberName(member) : text(person!.name);
		} else {
			row.return_where = text(w.where);
			if (!row.return_where) return no('Type who has them.');
		}
	} else if (w.how === 'keep') {
		const named = text(w.laterBooking);
		const later = named ? await laterBookingOf(t, group.id, booking, shift, named) : null;
		if (!later) return no(LATER);
		row.return_where = later;
	}
	return { ok: true, row };
}

/**
 * Saves a way back on the report and its side effects, in the caller's
 * transaction. Moved: a pickup adds an open pickup run (runner null, C4),
 * dated the report's day in the group's zone with the place and the
 * volunteer's time in its words (PF15), or updates the person's open one.
 * Synced: writes the stack's Sheet log row, so a collector the report names
 * (a drop spot's keeper, a member) goes out with no press (PF6, W3). True
 * when a workbook write was queued.
 */
async function putWayBack(t: Db, group: Group, by: string, booking: Booking, row: WayBackRow, now: Date, track?: Track): Promise<boolean> {
	const scoped = forOrg(t, group.id);
	const sr = schema.shift_report;
	await scoped.update(sr, { ...row, answered_by: by }, eq(sr.booking_key, booking.source_key));
	await putPickupRun(t, group, booking, row.return_how === 'pickup' ? row : null, now, track);
	if (!writesWorkbook(group.mode)) return false;
	const [plan] = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, booking.source_key));
	// The answer is the plan's way back too (eight-volunteer run, 2026-12-07).
	let queued = false;
	const how = planReturn(row.return_how);
	if (plan && how && (plan.return_how !== how || !plan.return_answered_at)) {
		const set = { return_how: how, return_where: how === 'handover' ? null : row.return_where, return_answered_at: now };
		if (track) await updateTracked(t, group.id, { by: track.by, batch: track.batch, words: `Way back for ${track.short}: ${returnLine(how, set.return_where)}.` }, 'sheet_plan', plan.id, set);
		else await scoped.update(schema.sheet_plan, set, eq(schema.sheet_plan.id, plan.id));
		if ((plan.has !== null || plan.giver_kind !== null) && (await queuePlanCells(t, group.id, booking.source_key)).length > 0) queued = true;
	}
	let stackId = plan?.stack_id ?? (await linkedStackOf(t, group.id, booking.source_key));
	if (!stackId && row.return_how === 'pickup') {
		const open = await openSheetLogRows(t, group.id, booking.person_key);
		if (open.length === 1) {
			const linked = await linkPickupToOpenRow(t, group.id, booking.source_key, now);
			stackId = linked.stackId;
			if (linked.queued) queued = true;
		} else if (open.length === 0) {
			const rep = await reportFor(t, group.id, booking.source_key);
			const stackFields = { person_key: booking.person_key, sheets: rep?.sheets ?? null, opened_at: now };
			if (track) {
				const made = await insertTracked(t, group.id, { by: track.by, batch: track.batch, words: `A stack of sheets for ${track.short}.` }, 'sheet_stack', stackFields);
				stackId = (made.row as typeof schema.sheet_stack.$inferSelect).id;
			} else {
				const [made] = await scoped.insert(schema.sheet_stack, stackFields);
				stackId = made.id;
			}
			const planFields = {
				stack_id: stackId,
				return_how: 'pickup' as const,
				return_where: row.return_where,
				return_answered_at: now,
				answered_at: now,
				answered_by: by
			};
			if (plan) {
				if (track) await updateTracked(t, group.id, { by: track.by, batch: track.batch, words: `Way back for ${track.short}: ${returnLine('pickup', row.return_where)}.` }, 'sheet_plan', plan.id, planFields);
				else await scoped.update(schema.sheet_plan, planFields, eq(schema.sheet_plan.id, plan.id));
			} else {
				const insertPlan = { ...planFields, booking_key: booking.source_key, person_key: booking.person_key, shift_key: booking.shift_key, has: null, sheets: rep?.sheets ?? null };
				if (track) await insertTracked(t, group.id, { by: track.by, batch: track.batch, words: `Way back for ${track.short}: ${returnLine('pickup', row.return_where)}.` }, 'sheet_plan', insertPlan);
				else await scoped.insert(schema.sheet_plan, insertPlan);
			}
		}
		// open.length >= 2: write nothing new (never guess); ambiguousPickups surfaces it on Updates.
	}
	if (!stackId) return queued;
	const log = await syncStack(t, group.id, stackId);
	return (!!log && (log.queued.length > 0 || !!log.shiftsQueued)) || queued;
}

/**
 * The stack a booking with no plan on a stack belongs to through its Stack ID
 * (a report linked to the person's open stack, 2026-12-09, or an ID typed in
 * the workbook): the linked stack whose Sheet log row it names, or null.
 */
async function linkedStackOf(t: Db, orgId: string, bookingKey: string): Promise<string | null> {
	const scoped = forOrg(t, orgId);
	const [b] = await scoped.select(schema.booking, eq(schema.booking.source_key, bookingKey));
	const id = b?.stack_sheet_id?.trim();
	if (!id) return null;
	const st = schema.sheet_stack;
	const [stack] = await scoped.select(st, and(eq(st.sheet_log_id, id), isNull(st.unlinked_at)));
	return stack?.id ?? null;
}

/** A report's way back as a plan's (W14): pickup, dropoff or handover; keep, none and unsure leave the plan as it is. */
const planReturn = (how: ReportReturn | null): ReturnHow | null => (how === 'pickup' || how === 'dropoff' || how === 'handover' ? how : null);

/** A tracked save's history: who, the batch, and the person's short name for the lines. */
type Track = { by: string; batch: string; short: string };

/**
 * Moved only: a pickup way back adds an open pickup run (runner null, C4) or
 * updates the booking's live one; any other way back, or none (`pickup`
 * null), calls the live one off, flagged as a cancelled run is (S11). With
 * `track` every run write is a history line in that batch, so the follow-up's
 * Undo takes it back (D1 fix round 1); without it the writes stay untracked
 * like every report step (PF10).
 */
async function putPickupRun(t: Db, group: Group, booking: Booking, pickup: WayBackRow | null, now: Date, track?: Track): Promise<void> {
	const scoped = forOrg(t, group.id);
	if (!appEdits(group.mode)) return;
	const run = schema.sheet_run;
	// This booking's live open pickup: no runner, not done, not flagged; or an old one with no booking yet. Only a report makes one (C4).
	const live = and(
		eq(run.person_key, booking.person_key),
		eq(run.kind, 'pickup'),
		eq(run.blank, false),
		isNull(run.runner),
		isNull(run.done_at),
		isNull(run.flag),
		or(eq(run.booking_key, booking.source_key), isNull(run.booking_key))
	);
	if (pickup) {
		const words = [pickup.return_where, pickup.return_when].filter(Boolean).join(', ') || null;
		const open = (await scoped.select(run, live))[0];
		const today = todayIn(group.time_zone, now);
		// The pickup names this booking and its drop-off (Dom, 2026-12-06).
		const link = open?.booking_key ? {} : await pickupLink(t, group.id, booking.person_key, booking.source_key, today);
		const set = { where_text: words, ...link };
		const made = { kind: 'pickup' as const, person_key: booking.person_key, runner: null, date: today, where_text: words, ...link };
		const line = track ? { by: track.by, batch: track.batch, words: `Pickup from ${track.short}: no runner yet.` } : null;
		if (open) {
			if (line) await updateTracked(t, group.id, line, 'sheet_run', open.id, set);
			else await scoped.update(run, set, eq(run.id, open.id));
		} else if (line) await insertTracked(t, group.id, line, 'sheet_run', made);
		else await scoped.insert(run, made);
	} else if (track) {
		// Another way back, or none, calls the pickup off, flagged as a cancelled run is, not deleted (S11).
		for (const r of await scoped.select(run, live)) {
			await updateTracked(t, group.id, { by: track.by, batch: track.batch, words: `The pickup from ${track.short} is off the plan.` }, 'sheet_run', r.id, { flag: 'cancelled' });
		}
	} else {
		await scoped.update(run, { flag: 'cancelled' }, live);
	}
}

/**
 * R4's way back (6.2): saved on the report untracked, like every report step
 * (PF10), then the report finishes when this was its last step (PF17). The
 * same checks as `saveReport`. Never a handoff or a receipt (P1).
 */
export async function saveWayBack(db: Db, orgId: string, by: string, bookingKey: string, w: WayBack, opts: Options = {}): Promise<ReportResult> {
	const now = opts.now ?? new Date();
	const sent = { queued: false };
	const result = await stepIn(db, orgId, opts, async (t): Promise<ReportResult> => {
		const open = await opened(t, orgId, by, bookingKey, now);
		if (!open.ok) return open;
		const { group, booking, shift, report } = open;
		if (!report) return { ok: false, why: FIRST };
		const way = await wayBackRow(t, group, booking, shift, w);
		if (!way.ok) return way;
		if (await putWayBack(t, group, by, booking, way.row, now)) sent.queued = true;
		await finishIfDone(t, orgId, by, bookingKey, 'back', now, sent);
		const r = await reportFor(t, orgId, bookingKey);
		return { ok: true, next: reportNext(view(r), await holdsSheets(t, orgId, booking.person_key), group.petition_on, 'back') };
	});
	if (sent.queued) await sendAfter(db, orgId, now, opts);
	return result;
}

/**
 * "Do you still have the blank sheets?" (R4 with no signatures, C5). `keep`
 * leaves the sheets out on the record and keeps them for the next shift, when
 * there is one. `give-back` makes a blank-sheets return from the way back
 * given; with none given it saves nothing and the way-back rows come next.
 * `none` saves `return_how` none, which against a record of sheets out is
 * the `blank-mismatch` item; the record itself is not touched (P1). Refused
 * when the report has signatures: those take the way back. Ends like every
 * step (PF17).
 */
export async function saveBlank(
	db: Db,
	orgId: string,
	by: string,
	bookingKey: string,
	a: 'keep' | 'give-back' | 'none',
	w?: WayBack,
	opts: Options = {}
): Promise<ReportResult> {
	const now = opts.now ?? new Date();
	const sent = { queued: false };
	const result = await stepIn(db, orgId, opts, async (t): Promise<ReportResult> => {
		const open = await opened(t, orgId, by, bookingKey, now);
		if (!open.ok) return open;
		const { group, booking, shift, report } = open;
		if (!report) return { ok: false, why: FIRST };
		if (a !== 'keep' && a !== 'give-back' && a !== 'none') return { ok: false, why: 'Choose one.' };
		if ((report.signatures ?? 0) > 0) return { ok: false, why: 'Tell us how the signed sheets get back.' };
		const nothing: WayBackRow = { return_how: null, return_where: null, return_who_key: null, return_when: null };
		let row: WayBackRow | null = null;
		if (a === 'keep') row = { ...nothing, return_how: 'keep', return_where: await laterBookingOf(t, orgId, booking, shift, null) };
		else if (a === 'none') row = { ...nothing, return_how: 'none' };
		else if (w) {
			// Giving them back is not keeping them: that is its own answer.
			if (w.how === 'keep') return { ok: false, why: 'Choose how the sheets get back.' };
			const way = await wayBackRow(t, group, booking, shift, w);
			if (!way.ok) return way;
			row = way.row;
		}
		if (row && (await putWayBack(t, group, by, booking, row, now))) sent.queued = true;
		// Giving them back with no way back yet is not the last step: the way-back rows follow.
		await finishIfDone(t, orgId, by, bookingKey, row ? 'blank' : undefined, now, sent);
		const v = view(await reportFor(t, orgId, bookingKey));
		const holds = await holdsSheets(t, orgId, booking.person_key);
		return { ok: true, next: reportNext(v && { ...v, giveBack: a === 'give-back' }, holds, group.petition_on, 'blank') };
	});
	if (sent.queued) await sendAfter(db, orgId, now, opts);
	return result;
}

/** The follow-up's answers Send refuses, in the words its steps use, or null. Only what the group asks is checked. */
function followUpProblem(r: FollowUp, petitionOn: boolean): string | null {
	if (r.went !== 'yes' && r.went !== 'place' && r.went !== 'no') return MISSING.went;
	if (r.went === 'no') return null;
	if (r.went === 'place' && !kept(r.instead) && !kept(r.elsewhere)) return MISSING.instead;
	if (petitionOn) {
		if (!isCount(r.signatures)) return MISSING.signatures;
		if (r.signatures > 0 && r.back !== 'pickup' && r.back !== 'bring') return MISSING.back;
		const b = r.blank;
		if (b !== null && b !== 'enough') {
			if (typeof b !== 'object') return MISSING.blank;
			if (!Number.isInteger(b.count) || b.count < 1 || b.count > MAX_ASK) return MISSING.count;
			if (b.how !== 'pickup' && b.how !== 'dropoff') return MISSING.how;
		}
	}
	if (r.place !== 'good' && r.place !== 'time' && r.place !== 'no') return MISSING.place;
	return null;
}

/** Free text as Send keeps it: trimmed, at most `MAX_TEXT` long, or null. */
const kept = (v: string | null | undefined) => {
	const t = text(v);
	return t === null ? null : t.slice(0, MAX_TEXT);
};

/**
 * The report's one note, as Send saves it and Shifts Report note gets it: a
 * place typed under "I petitioned somewhere else" ("Went instead to: ...",
 * B17), the "Better time: ..." words when the place answer was a different
 * time, the volunteer's "Anything else about the place?", then any flag from
 * Your sheets ("Sheets flagged: ...", 2026-12-14). Null for a No, or when all
 * are blank.
 */
export function reportNoteOf(r: FollowUp): string | null {
	if (r.went === 'no') return null;
	const elsewhere = r.went === 'place' ? kept(r.elsewhere) : null;
	const flag = r.signatures !== null && r.signatures > 0 ? kept(r.flag) : null;
	return (
		[
			elsewhere ? `${ELSEWHERE_NOTE}${elsewhere}` : null,
			r.place === 'time' && kept(r.time) ? `Better time: ${kept(r.time)}` : null,
			kept(r.note),
			flag ? `${FLAG_NOTE}${flag}` : null
		]
			.filter(Boolean)
			.join(' · ') || null
	);
}

/**
 * The Shifts cells a Send's place answer writes (Dom, 2026-12-09): Worth going
 * back Yes for "Busy. Worth going back." and "at a different time", No for "Not
 * worth going back" (the app never writes Maybe), and Report note (`reportNoteOf`).
 * After "I petitioned somewhere else" (B17), Worth going back is left off for
 * the booked place, and Went instead to gets the place picked from the Places
 * list (only a Places name, so it keeps matching Places); a place typed because
 * it is not on the list goes in Report note instead. Nothing for a No report,
 * and no note when it is blank.
 */
export function placeCells(r: FollowUp): { 'Worth going back'?: 'Yes' | 'No'; 'Report note'?: string; 'Went instead to'?: string } {
	if (r.went === 'no') return {};
	const out: { 'Worth going back'?: 'Yes' | 'No'; 'Report note'?: string; 'Went instead to'?: string } = {};
	if (r.went === 'place') {
		const instead = kept(r.instead);
		if (instead) out['Went instead to'] = instead;
	} else {
		if (r.place === 'good' || r.place === 'time') out['Worth going back'] = 'Yes';
		else if (r.place === 'no') out['Worth going back'] = 'No';
	}
	const note = reportNoteOf(r);
	if (note) out['Report note'] = note;
	return out;
}

/**
 * The follow-up's Send (spec 6, D1): every answer in one transaction under the
 * group's lock, so nothing is saved before it. Did you go: "I petitioned
 * somewhere else" is a Yes, with the Places name in `went_instead_to` and a
 * typed place in the note (B17); a No saves only that (and takes back a count
 * an old part-way report put on the booking). Sheets, with the
 * petition on: the count as a report step saves it (`putCount`); "Please pick
 * them up from me" is today's pickup (the People address when there is one, no
 * address otherwise: the organizer messages to set where) and "I'll bring them
 * to you" today's handover with nobody named; "No, I need more" asks for more
 * sheets (`askMoreIn`) in this same transaction. The place: good is go back
 * yes and busy, a different time is go back yes with "Better time: ..." in the
 * note, not worth it is no; a synced group also queues Shifts Worth going back
 * and Report note (`placeCells`) with Status and the count. The report then finishes, its line and the ask's
 * lines in one batch, so one Undo takes back the Send. A report already
 * finished (Send pressed twice, or Back then Send) writes nothing and answers
 * thanks. The same refusals as a report step (`opened`), then the answers'
 * own. Workbook writes go once the transaction commits.
 */
export async function sendReport(
	db: Db,
	group: Group,
	personKey: string,
	bookingKey: string,
	r: FollowUp,
	now: Date,
	opts: { writer?: Writer } = {}
): Promise<ReportResult> {
	const by = `volunteer:${personKey}`;
	const orgId = group.id;
	const sent = { queued: false };
	const result = await inGroup(db, orgId, async (t): Promise<ReportResult> => {
		const open = await opened(t, orgId, by, bookingKey, now);
		if (!open.ok) return open;
		const { group: g, booking, report } = open;
		if (report?.finished_at) return { ok: true, next: 'thanks' };
		const why = followUpProblem(r, g.petition_on);
		if (why) return { ok: false, why };

		const scoped = forOrg(t, orgId);
		const sr = schema.shift_report;
		const setBooking = (set: Partial<typeof schema.booking.$inferInsert>) => scoped.update(schema.booking, set, eq(schema.booking.source_key, bookingKey));
		const went: 'yes' | 'no' = r.went === 'no' ? 'no' : 'yes';
		const wentInstead = r.went === 'place' ? kept(r.instead) : null;
		const sheets = went === 'yes' && g.petition_on;
		const signatures = sheets ? r.signatures : null;
		const place = went === 'yes' ? r.place : null;
		const clean = sheets ? r : { ...r, flag: null };
		const note = reportNoteOf(clean);
		const row = {
			went,
			signatures,
			sheets: null,
			busy: place === 'good' ? ('busy' as const) : null,
			go_back: place === 'good' || place === 'time' ? ('yes' as const) : place === 'no' ? ('no' as const) : null,
			note,
			went_instead_to: wentInstead,
			return_how: null,
			return_where: null,
			return_who_key: null,
			return_when: null,
			answered_by: by,
			pending_cells: null
		};
		if (report) await scoped.update(sr, row, eq(sr.booking_key, bookingKey));
		else await scoped.insert(sr, { ...row, booking_key: bookingKey, person_key: booking.person_key, shift_key: booking.shift_key, started_at: now });
		// An organizer's "late" stands when the volunteer says they went.
		await setBooking({ attendance: went === 'no' ? 'no-show' : booking.attendance === 'late' ? 'late' : 'showed' });
		// A synced group: Shifts Status takes Went or No-show (2026-12-08), only over Tentative or Confirmed, and with
		// it Worth going back and Report note (2026-12-09), in the one write the count joins.
		const ownCells = { Status: went === 'no' ? ('No-show' as const) : ('Went' as const), ...placeCells(clean) };
		const own = await queueOwnRow(t, orgId, bookingKey, ownCells);
		if (own.queued.length > 0) sent.queued = true;
		const skipped = Object.fromEntries(
			own.skipped.filter((s) => s.why === 'no-row-id').map((s) => [s.header, ownCells[s.header as keyof typeof ownCells]!])
		);
		if (Object.keys(skipped).length > 0) await scoped.update(sr, { pending_cells: skipped }, eq(sr.booking_key, bookingKey));
		// A No takes back what an old part-way report's count put on the booking (moved), and nothing typed there since.
		const old = report?.signatures ?? null;
		if (went === 'no' && old !== null && appEdits(g.mode) && booking.signatures === old && booking.with_circulator === old) {
			await setBooking({ signatures: null, with_circulator: null });
		}

		if (signatures !== null && (await putCount(t, g, booking, signatures))) sent.queued = true;
		const batch = newBatch();
		const [person] = await scoped.select(schema.person, eq(schema.person.source_key, booking.person_key));
		const track: Track = { by, batch, short: shortName(person?.name) };
		if (signatures !== null && signatures > 0) {
			const way: WayBackRow =
				r.back === 'pickup'
					? { return_how: 'pickup', return_where: homeOf(person), return_who_key: null, return_when: null }
					: { return_how: 'handover', return_where: null, return_who_key: null, return_when: null };
			if (await putWayBack(t, g, by, booking, way, now, track)) sent.queued = true;
		} else {
			// No way back (No, or no signatures): a pickup an old part-way report opened is off the plan (D1 fix round 1).
			await putPickupRun(t, g, booking, null, now, track);
		}

		if (sheets && r.blank !== null && typeof r.blank === 'object') {
			const next = (await myShifts(t, g, booking.person_key, now)).find((m) => m.state !== 'cancelled' && m.bookingKey !== bookingKey);
			const asked = await askMoreIn(t, g, booking.person_key, { ...r.blank, bookingKey: next?.bookingKey ?? bookingKey }, now, { by, batch });
			if (asked.queued) sent.queued = true;
		}
		await finishReport(t, orgId, by, (await reportFor(t, orgId, bookingKey))!, now, batch);
		return { ok: true, next: 'thanks' };
	});
	if (sent.queued) await flush(db, orgId, now, opts.writer);
	return result;
}

/** Who collects the signed sheets (9, S10): a member's email, a runner's person key or a typed name, with where, the day and the volunteer's time. */
export type Collector = {
	who: string;
	whoKind: 'member' | 'runner' | 'name';
	where: string | null;
	day: string | null;
	when: string | null;
};

export type CollectorResult = { ok: true; words: string; change: string } | { ok: false; why: string };

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const WHO_KINDS: readonly Collector['whoKind'][] = ['member', 'runner', 'name'];

/**
 * "Name who picks up", "Choose who picks up", "Choose who receives them" and
 * "Add the time" (9, S10, G24). The collector is checked (a member of the
 * team, a person marked "Can deliver and pick up petition sheets", or a typed
 * name) and set as `collector` and `collect_on` (the day) on every plan of the
 * booking's stack, as `markAssigned` sets a giver, because the stack's one
 * Sheet log row has one Who collects (PF30). The plans' way back follows the
 * report's, with `where` as its place (Collect at). In a moved group a runner
 * fills the person's open pickup run instead (a new one when none is open).
 * `when` is the report's `return_when` ("Add the time"), never Collection scheduled; a
 * blank `who` with a `when` adds the time alone. Every tracked write shares one
 * batch, so one Undo reverses the whole save (PF9). In a synced group the
 * stack's Sheet log row is written (`syncStack`): Who collects, Collect at and
 * Collection scheduled (only from `day`). Refused in mirror and once custody moved (R6).
 * Never a handoff, a Retriever or a receipt (P1).
 */
export async function nameCollector(db: Db, orgId: string, by: string, bookingKey: string, c: Collector, opts: Options = {}): Promise<CollectorResult> {
	const now = opts.now ?? new Date();
	const sent = { queued: false };
	const no = (why: string): CollectorResult => ({ ok: false, why });
	const result = await inGroup(db, orgId, async (t): Promise<CollectorResult> => {
		const open = await opened(t, orgId, by, bookingKey, now);
		if (!open.ok) return open;
		const { group, booking, report } = open;
		const scoped = forOrg(t, orgId);
		const [person] = await scoped.select(schema.person, eq(schema.person.source_key, booking.person_key));
		const first = firstOf(person?.name) || 'Someone';
		const short = shortName(person?.name);
		const day = text(c.day);
		if (day && !ISO_DAY.test(day)) return no('Pick the day.');
		const when = text(c.when);
		const where = text(c.where);
		let who = text(c.who);
		const none = `Choose who collects ${first}'s sheets.`;
		if (!who && !when) return no(none);
		if (who && !WHO_KINDS.includes(c.whoKind)) return no(none);
		if (when && !report) return no(`Enter ${first}'s report first.`);

		// The collector, checked, and the name the history line uses.
		let name = who ?? '';
		let runnerKey: string | null = null;
		if (who && c.whoKind === 'runner') {
			const [r] = await scoped.select(schema.person, eq(schema.person.source_key, who));
			if (!r || !r.can_run_sheets || r.archived || r.source_key === booking.person_key) {
				return no('That person is not marked "Can deliver and pick up petition sheets".');
			}
			runnerKey = r.source_key;
			name = r.name?.trim() || shortName(r.name);
		} else if (who && c.whoKind === 'member') {
			const [m] = await scoped.select(schema.member, eq(schema.member.email, who.toLowerCase()));
			if (!m) return no('That member is not on your team.');
			who = m.email;
			name = memberName(m);
		}

		const [plan] = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, bookingKey));
		const plans = !plan ? [] : plan.stack_id ? await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.stack_id, plan.stack_id)) : [plan];
		// A moved group names a runner through the pickup run, as the plan form does.
		const runFill = who !== null && c.whoKind === 'runner' && appEdits(group.mode);
		if (who && !runFill && plans.length === 0) return no('Answer the sheets question first.');

		const batch = { by, batch: newBatch() };
		let change: string | null = null;
		const note = (id: string | null | undefined) => {
			change ??= id ?? null;
		};
		const way = report?.return_how ?? null;
		const how = way === 'pickup' || way === 'dropoff' || way === 'handover' ? way : null;
		const place = where ?? (how === 'pickup' || how === 'dropoff' ? text(report?.return_where) : null);
		const on = day ? ` on ${shortDateWords(day)}` : '';
		const words = !who
			? `Way back for ${short}: ${when}.`
			: how === 'dropoff'
				? `${name} receives ${first}'s sheets${place ? ` at the ${place}` : ''}${on}.`
				: `${name} picks up from ${first}${on}.`;

		if (runFill) {
			const run = schema.sheet_run;
			const live = (await scoped.select(run, and(eq(run.person_key, booking.person_key), eq(run.kind, 'pickup'), eq(run.blank, false), isNull(run.done_at))))
				.filter((r) => isLiveRun(r) && !r.runner && (!r.booking_key || r.booking_key === bookingKey))
				.sort((a, b) => Number(b.booking_key === bookingKey) - Number(a.booking_key === bookingKey) || a.date.localeCompare(b.date))[0];
			const date = day ?? live?.date ?? todayIn(group.time_zone, now);
			const at = where ?? live?.where_text ?? ([report?.return_where, report?.return_when].filter(Boolean).join(', ') || null);
			const runWords = `Pickup planned: ${name} to ${short} on ${shortDateWords(date)}.`;
			// The pickup names this booking and its drop-off (Dom, 2026-12-06).
			const link = live?.booking_key ? {} : await pickupLink(t, orgId, booking.person_key, bookingKey, todayIn(group.time_zone, now));
			const set = { runner: name, runner_key: runnerKey, date, where_text: at, ...link };
			if (live) {
				if (live.runner_key !== runnerKey) await revokeRunnerTokens(t, orgId, live.id);
				note((await updateTracked(t, orgId, { ...batch, words: runWords }, 'sheet_run', live.id, set))?.change);
			}
			else {
				const made = await insertTracked(t, orgId, { ...batch, words: runWords }, 'sheet_run', {
					...set,
					kind: 'pickup',
					person_key: booking.person_key,
					runner_knows: false
				});
				note(made.change);
			}
		} else if (who) {
			// The named booking's plan last: lines of one batch get increasing times, so its collector is the
			// stack's newest and its way back names Who collects (PF30).
			const ordered = [...plans.filter((p) => p.booking_key !== bookingKey), ...plans.filter((p) => p.booking_key === bookingKey)];
			for (const p of ordered) {
				const set: Partial<typeof schema.sheet_plan.$inferInsert> = { collector: who, collect_on: day };
				// Only the named booking's plan follows its report's way back (W3); the stack's other plans keep theirs.
				if (p.booking_key === bookingKey) {
					if (how) Object.assign(set, { return_how: how, return_where: place ?? (how === p.return_how ? p.return_where : null) });
					else if (place) set.return_where = place;
				}
				note((await updateTracked(t, orgId, { ...batch, words }, 'sheet_plan', p.id, set))?.change);
			}
		}
		if (when && report) note((await updateTracked(t, orgId, { ...batch, words }, 'shift_report', report.id, { return_when: when }))?.change);
		if (!change) throw new Error('naming a collector wrote no history line');
		if (writesWorkbook(group.mode) && plan?.stack_id) {
			const log = await syncStack(t, orgId, plan.stack_id);
			if (log && (log.queued.length > 0 || !!log.shiftsQueued)) sent.queued = true;
		}
		return { ok: true, words: `Saved. ${words}`, change };
	});
	if (sent.queued) await flush(db, orgId, now, opts.writer);
	return result;
}

/**
 * The reports a person is offered on the scheduling link (6.1, S12): bookings that
 * held a spot, from the shift's end until `LATE.reportOfferDays` after, with no
 * finished report and custody not moved (R6: a read-only report is no ask), oldest first. `started` when a report is saved part way.
 * A shift dated before the fresh start (`REPORTS_FROM`, B16) is not offered: the band never shows for it.
 * The offer only: the Pipeline keeps everyone until the signatures are back, and a report link already sent still opens.
 */
export async function reportDue(
	db: Db,
	group: Group,
	personKey: string,
	now: Date
): Promise<{ bookingKey: string; shift: PublicShift; started: boolean }[]> {
	const scoped = forOrg(db, group.id);
	const bookings = (await scoped.select(schema.booking, eq(schema.booking.person_key, personKey))).filter((b) => HOLDS_SPOT.includes(b.state));
	if (bookings.length === 0) return [];
	const shifts = await scoped.select(schema.shift, inArray(schema.shift.source_key, [...new Set(bookings.map((b) => b.shift_key))]));
	const views = await describeShifts(db, group.id, shifts, { seesPrivate: true }, group.time_zone, now);
	const reports = await scoped.select(schema.shift_report, inArray(schema.shift_report.booking_key, bookings.map((b) => b.source_key)));
	const offerMs = LATE.reportOfferDays * 86_400_000;
	const today = todayIn(group.time_zone, now);
	const due: { bookingKey: string; shift: PublicShift; started: boolean; end: Date }[] = [];
	for (const b of bookings) {
		const s = views.find((v) => v.key === b.shift_key);
		if (!s || beforeReportsFrom(s.date, today)) continue;
		const end = reportEndInstant(s.date, s.start, s.end, group.time_zone);
		if (end > now || now.getTime() - end.getTime() > offerMs) continue;
		const r = reports.find((x) => x.booking_key === b.source_key);
		if (r?.finished_at) continue;
		// Custody moved: the report is read only, so it is not offered (D1).
		if (await lockedWords(db, group, b, shifts.find((x) => x.source_key === b.shift_key))) continue;
		due.push({ bookingKey: b.source_key, shift: publicShift(s), started: !!r, end });
	}
	return due.sort((a, b) => a.end.getTime() - b.end.getTime()).map(({ end: _end, ...d }) => d);
}
