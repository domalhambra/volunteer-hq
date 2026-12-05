import { and, eq, inArray, isNull } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { HOLDS_SPOT } from '../db/schema';
import { forOrg } from '../db/scope';
import { shiftEnd } from '../../workbook/cells';
import { weekdayWords, zonedInstant } from '../../schedule/dates';
import { LATE, nothingToBring, reportLocked } from '../../schedule/custody';
import { reportNext, type ReportStep } from '../../schedule/sheets';
import { knownCell, queueOwnRow, SHEET_LOG_TAB, type Writer } from '../sync/outbox';
import { syncStack } from '../sync/sheetLog';
import { flush } from './book';
import { inGroup, logChange } from './history';
import { appEdits, canChange, writesWorkbook } from './mode';
import { handoffEffect, sheetsOutFrom } from '../../schedule/handoffs';
import { describeShifts } from './schedule';
import { firstOf } from './signupNote';
import { publicShift, type PublicShift } from './volunteer';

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

/** For tests and callers that send the workbook writes themselves. */
type Options = { now?: Date; writer?: Writer };

const NOT_YOURS = 'That shift is not one of the bookings on your list.';
const NOT_THEIRS = 'That shift is not yours.';
const FIRST = 'Answer the first question first.';
const blank = (v: string | null | undefined) => (v ?? '').trim() === '';
const text = (v: string | null | undefined) => (blank(v) ? null : v!.trim());
const count = (n: number | null | undefined) => typeof n === 'number' && Number.isInteger(n) && n >= 0;

/**
 * Whether the person holds sheets now (R4's "the record or the plan says the
 * volunteer holds sheets"): sheets out on their own ledger (a runner's stock,
 * rows where the person is the runner, never counts, C3), or a plan on an open
 * stack that has them bring their own or names who gives them.
 */
export async function holdsSheets(db: Db, orgId: string, personKey: string): Promise<boolean> {
	const scoped = forOrg(db, orgId);
	const handoffs = await scoped.select(schema.handoff, eq(schema.handoff.person_key, personKey));
	if (sheetsOutFrom(handoffs.filter((h) => h.runner_key !== personKey)) > 0) return true;
	const st = schema.sheet_stack;
	const open = await scoped.select(st, and(eq(st.person_key, personKey), isNull(st.closed_at)));
	if (open.length === 0) return false;
	const plans = await scoped.select(schema.sheet_plan, inArray(schema.sheet_plan.stack_id, open.map((s) => s.id)));
	return plans.some((p) => p.has === 'have' || p.has === 'print' || (p.assigned_at !== null && p.giver_kind !== null));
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
			pickedUpOn = text(await knownCell(t, group.id, SHEET_LOG_TAB, stack.sheet_log_id, 'Picked up on'));
			keeperReceivedOn = text(await knownCell(t, group.id, SHEET_LOG_TAB, stack.sheet_log_id, 'Keeper received on'));
		}
	}
	const handoffs = await scoped.select(schema.handoff, eq(schema.handoff.person_key, b.person_key));
	const received = handoffs.filter((h) => h.date >= since && handoffEffect(h.what_happened) === 'back').sort((x, y) => x.date.localeCompare(y.date))[0];
	const runs = await scoped.select(schema.sheet_run, eq(schema.sheet_run.person_key, b.person_key));
	const done = runs.filter((r) => r.kind === 'pickup' && r.done_at !== null && r.date >= since).sort((x, y) => x.date.localeCompare(y.date))[0];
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
export async function finishIfDone(t: Db, orgId: string, by: string, bookingKey: string, after?: ReportStep, now: Date = new Date()): Promise<boolean> {
	const group = await groupOf(t, orgId);
	const report = await reportFor(t, orgId, bookingKey);
	if (!group || !report || report.finished_at) return false;
	const holds = await holdsSheets(t, orgId, report.person_key);
	if (reportNext(view(report), holds, group.petition_on, after) !== 'thanks') return false;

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
	await logChange(t, orgId, { by, words, table: 'shift_report', key: done.id, before: null, after: { id: done.id, finished_at: done.finished_at } });

	const [booking] = await scoped.select(schema.booking, eq(schema.booking.source_key, bookingKey));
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
	return true;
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
	const result = await inGroup(db, orgId, async (t): Promise<ReportResult> => {
		const group = await groupOf(t, orgId);
		if (!group || !canChange(group.mode)) return no('Change it in the workbook.');
		const scoped = forOrg(t, orgId);
		const [booking] = await scoped.select(schema.booking, eq(schema.booking.source_key, bookingKey));
		if (!booking || !HOLDS_SPOT.includes(booking.state)) return no(NOT_YOURS);
		// A volunteer answers only for their own bookings; an organizer for anyone's.
		if (by.startsWith('volunteer:') && by.slice('volunteer:'.length) !== booking.person_key) return no(NOT_THEIRS);
		const [shift] = await scoped.select(schema.shift, eq(schema.shift.source_key, booking.shift_key));
		const locked = await lockedWords(t, group, booking, shift);
		if (locked) return no(locked);

		const sr = schema.shift_report;
		const report = await reportFor(t, orgId, bookingKey);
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
			after = 'went';
		} else {
			if (!report) return no(FIRST);
			if (step === 'count' || step === 'none') {
				const signatures = step === 'none' ? 0 : values.signatures;
				const sheets = step === 'none' ? 0 : (values.sheets ?? null);
				if (!count(signatures)) return no('Type a number of signatures.');
				if (sheets !== null && !count(sheets)) return no('Type a number of sheets.');
				await setReport({ signatures, sheets, answered_by: by });
				if (appEdits(group.mode)) {
					await setBooking({ signatures, with_circulator: signatures });
				} else if (writesWorkbook(group.mode)) {
					// The app's copy of the row carries the count the write sends, so a read before it lands keeps it.
					await setBooking({ with_circulator: signatures });
					const own = await queueOwnRow(t, orgId, bookingKey, { 'With circulator': String(signatures) });
					if (own.queued.length > 0) sent.queued = true;
					else await setBooking({ with_circulator: booking.with_circulator });
					// Any skip but not-synced leaves With circulator unwritten, so Signatures reported skips too (W10).
					await setReport({ w2_skipped: own.skipped.some((s) => s.why !== 'not-synced') });
					const [plan] = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, bookingKey));
					if (plan?.stack_id) {
						const log = await syncStack(t, orgId, plan.stack_id);
						if (log && log.queued.length > 0) sent.queued = true;
					}
				}
				after = 'count';
			} else if (step === 'place') {
				const place = { busy: values.busy ?? null, go_back: values.goBack ?? null, note: text(values.note) };
				if (place.busy !== null || place.go_back !== null || place.note !== null) await setReport({ ...place, answered_by: by });
				after = 'place';
			} else {
				await setReport({ places: text(values.places) });
			}
		}

		await finishIfDone(t, orgId, by, bookingKey, after, now);
		const r = await reportFor(t, orgId, bookingKey);
		return { ok: true, next: reportNext(view(r), await holdsSheets(t, orgId, booking.person_key), group.petition_on, after) };
	});
	if (sent.queued) await flush(db, orgId, now, opts.writer);
	return result;
}

/**
 * The reports a person is offered on the own link (6.1, S12): bookings that
 * held a spot, from the shift's end until `LATE.reportOfferDays` after, with no
 * finished report, oldest first. `started` when a report is saved part way.
 * The offer only: the Pipeline keeps everyone until the signatures are back.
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
	const due: { bookingKey: string; shift: PublicShift; started: boolean; end: Date }[] = [];
	for (const b of bookings) {
		const s = views.find((v) => v.key === b.shift_key);
		if (!s) continue;
		const end = zonedInstant(s.date, shiftEnd(s.start, s.end), group.time_zone);
		if (end > now || now.getTime() - end.getTime() > offerMs) continue;
		const r = reports.find((x) => x.booking_key === b.source_key);
		if (r?.finished_at) continue;
		due.push({ bookingKey: b.source_key, shift: publicShift(s), started: !!r, end });
	}
	return due.sort((a, b) => a.end.getTime() - b.end.getTime()).map(({ end: _end, ...d }) => d);
}
