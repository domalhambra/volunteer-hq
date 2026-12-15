import { and, eq, inArray, isNull } from 'drizzle-orm';
import { knownCell, readCellsOfRows, SHEET_LOG_TAB } from '../sync/outbox';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { HOLDS_SPOT, type GiverKind, type ReturnHow, type SheetHas } from '../db/schema';
import { forOrg } from '../db/scope';
import { shortDateWords, shortName, todayIn } from '../../schedule/dates';
import { returnDefault, returnLine, sheetLine } from '../../schedule/sheets';
import { isLiveRun } from '../../schedule/custody';
import { syncStack } from '../sync/sheetLog';
import { queuePersonDropOffCell } from '../sync/dropOffCell';
import { queuePlanCells, queueSheetsStatus } from '../sync/planCells';
import type { Writer } from '../sync/outbox';
import { flush } from './book';
import { releaseBookingKey } from './bookingKey';
import { insertHandoff } from './petition';
import { deleteTracked, inGroup, insertTracked, newBatch, updateTracked } from './history';
import { replaceFlagged } from './runFlags';
import { appEdits, writesWorkbook, type Mode } from './mode';
import { isCount } from '../../schedule/counts';
import { SCHEDULED_HEADER } from '../../workbook/shape';
import { reached } from './moreSheets';

export type SheetPlanRow = typeof schema.sheet_plan.$inferSelect;
type StackRow = typeof schema.sheet_stack.$inferSelect;
type AskRow = typeof schema.sheet_ask.$inferSelect;
type Booking = typeof schema.booking.$inferSelect;
type Person = typeof schema.person.$inferSelect;

export type PlanResult = { ok: true; words: string; change: string } | { ok: false; why: string };

export type SheetAnswer = {
	has: SheetHas;
	sheets: number | null;
	deliverTo: string | null;
	deliveryInstructions?: string | null;
	wantBy: string | null;
	pickupAt: string | null;
	/** A drop-off saves with no address: the sign-up page for a person matched by email or phone (S18, PF14), and booking all picks at once (`takeSpots`), where the address is asked for later. */
	addressLater?: true;
};

/** For tests and callers that send the workbook writes themselves. */
type Options = { now?: Date; writer?: Writer };

const VOLUNTEER_PICKS_UP = 'Volunteer picks up';
const blank = (v: string | null | undefined) => (v ?? '').trim() === '';
const text = (v: string | null | undefined) => (blank(v) ? null : v!.trim());

/** The address on People, with the unit, or null. */
const homeOf = (p: Person) => [p.home_address, p.unit].map(text).filter(Boolean).join(', ') || null;

/**
 * The bookings a save is for, all one person's, each holding a spot in this
 * group; with the group and the person. A refusal otherwise.
 */
async function bookingsFor(
	t: Db,
	orgId: string,
	bookingKeys: string[]
): Promise<{ ok: true; group: typeof schema.org.$inferSelect; bookings: Booking[]; person: Person } | { ok: false; why: string }> {
	// `org` has no org_id, so it is read by its id.
	const [group] = await t.select().from(schema.org).where(eq(schema.org.id, orgId));
	if (!group || group.mode === 'mirror') return { ok: false, why: 'Change it in the workbook.' };
	const keys = [...new Set(bookingKeys.filter((k) => !blank(k)))];
	if (keys.length === 0) return { ok: false, why: 'Choose a shift first.' };
	const scoped = forOrg(t, orgId);
	const bookings = await scoped.select(schema.booking, inArray(schema.booking.source_key, keys));
	if (bookings.length !== keys.length || bookings.some((b) => !HOLDS_SPOT.includes(b.state))) {
		return { ok: false, why: 'That shift is not one of the bookings on your list.' };
	}
	const personKey = bookings[0].person_key;
	if (bookings.some((b) => b.person_key !== personKey)) return { ok: false, why: 'Those shifts are not all one person\'s.' };
	const [person] = await scoped.select(schema.person, eq(schema.person.source_key, personKey));
	if (!person) return { ok: false, why: 'That person is not on your list.' };
	bookings.sort((a, b) => keys.indexOf(a.source_key) - keys.indexOf(b.source_key));
	return { ok: true, group, bookings, person };
}

/**
 * The person's open stack (no `closed_at`, PF8), the newest when there are
 * several. A stack an "I need more sheets" ask made is the ask's alone: no
 * plan joins it, so the ask's count never surfaces under a later booking and
 * an Undo of the ask never removes a stack a plan points to (C1, B1 M6).
 * A pickup or drop-off answer that would otherwise start a new Sheet log row
 * joins the open ask instead and adds its count to the ask's (`askToJoin`,
 * 2026-12-09).
 * An unlinked stack (its Sheet log row went away, W5) writes nothing until an
 * organizer links it again, so no new answer joins it: the answer opens a new
 * stack that claims its own row (2026-12-09).
 * A pickup-only stack (created for an after-shift pickup report, all plans
 * having `has` null and no giver) is never reused by a later sheets answer:
 * the answer opens a stack of its own so collecting the signed sheets does not
 * close the new delivery request.
 * With an answer in a synced group (a save, 2026-12-10): a pickup or drop-off joins the newest
 * stack that carries a request before one of only the person's own sheets; any
 * other answer skips a stack with a delivery planned for another booking
 * (`plannedForOthers`) and, with none left, opens a stack of its own.
 */
async function openStack(t: Db, orgId: string, personKey: string, answer?: { has: SheetHas; bookingKeys: string[]; mode: Mode }): Promise<StackRow | null> {
	const st = schema.sheet_stack;
	const scoped = forOrg(t, orgId);
	const open = await scoped.select(st, and(eq(st.person_key, personKey), isNull(st.closed_at), isNull(st.unlinked_at)));
	const asked = new Set((await scoped.select(schema.sheet_ask, eq(schema.sheet_ask.person_key, personKey))).map((a) => a.stack_id));
	const newest: StackRow[] = [];
	for (const s of open.filter((s) => !asked.has(s.id)).sort((a, b) => b.opened_at.getTime() - a.opened_at.getTime())) {
		if (await pickupOnly(t, orgId, s)) continue;
		newest.push(s);
	}
	// Only a group that writes its workbook has a Sheet log row to keep; a moved group joins the newest (W4).
	if (!answer || !writesWorkbook(answer.mode)) return newest[0] ?? null;
	if (needsSheets(answer.has)) {
		// A request joins the stack that carries one, before a stack of the person's own sheets (2026-12-10).
		for (const s of newest) if (!(await ownOnly(t, orgId, s))) return s;
		return newest[0] ?? null;
	}
	// "I already have sheets" (or prints, or is unsure) never takes over a stack with a delivery planned for
	// another booking: it would blank that request's cells on the Sheet log. It opens a stack of its own (2026-12-10).
	for (const s of newest) if (!(await plannedForOthers(t, orgId, s, answer.bookingKeys))) return s;
	return null;
}

const needsSheets = (has: SheetHas | null) => has === 'pickup' || has === 'dropoff';

/**
 * Whether a stack is pickup-only: every plan has `has` null and no giver, or
 * it has no plans and a `stack_sheet_id`-linked booking whose report asks for pickup.
 */
async function pickupOnly(t: Db, orgId: string, stack: StackRow): Promise<boolean> {
	const scoped = forOrg(t, orgId);
	const plans = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.stack_id, stack.id));
	if (plans.length > 0) return plans.every((p) => p.has === null && p.giver_kind === null);
	const logId = stack.sheet_log_id?.trim();
	if (!logId) return false;
	const linked = await scoped.select(schema.booking, eq(schema.booking.stack_sheet_id, logId));
	if (linked.length === 0) return false;
	const reports = await scoped.select(schema.shift_report, inArray(schema.shift_report.booking_key, linked.map((b) => b.source_key)));
	return reports.some((r) => r.return_how === 'pickup');
}

/** Whether every plan on a stack is the person's own sheets (have, print or unsure), with at least one plan. */
async function ownOnly(t: Db, orgId: string, stack: StackRow): Promise<boolean> {
	const plans = await forOrg(t, orgId).select(schema.sheet_plan, eq(schema.sheet_plan.stack_id, stack.id));
	return plans.length > 0 && plans.every((p) => !needsSheets(p.has));
}

/**
 * Whether a stack carries a delivery planned for bookings other than `bookingKeys`
 * (2026-12-10): none of those bookings is on it, and either a pickup or drop-off
 * plan on it belongs to a booking that holds its spot, or its Sheet log row is not
 * delivered yet (Delivered on blank) and shows a count or a Drop-off/pickup
 * scheduled date. A booking's own stack is never planned for others, so a
 * re-answer stays on it.
 */
async function plannedForOthers(t: Db, orgId: string, stack: StackRow, bookingKeys: string[]): Promise<boolean> {
	const scoped = forOrg(t, orgId);
	const plans = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.stack_id, stack.id));
	const others = plans.filter((p) => !bookingKeys.includes(p.booking_key));
	const need = others.filter((p) => needsSheets(p.has));
	if (need.length > 0) {
		const live = await scoped.select(schema.booking, inArray(schema.booking.source_key, need.map((p) => p.booking_key)));
		if (live.some((b) => HOLDS_SPOT.includes(b.state))) return true;
	}
	if (plans.some((p) => bookingKeys.includes(p.booking_key))) return false;
	const id = stack.sheet_log_id;
	if (!id) return false;
	if (!blank(await knownCell(t, orgId, SHEET_LOG_TAB, id, 'Delivered on'))) return false;
	return !blank(await knownCell(t, orgId, SHEET_LOG_TAB, id, 'Sheets')) || !blank(await knownCell(t, orgId, SHEET_LOG_TAB, id, SCHEDULED_HEADER));
}

/**
 * The person's newest open "I need more sheets" ask that a need answer on a
 * booking joins, with its stack, or null (Change uses the booking sheets
 * screen, 2026-12-09). Synced groups only: the ask has a stack there. The ask
 * has no giver named, no blank sheets have reached the person since it
 * (`reached`, the tag's rule), and its stack is open and linked to a Sheet log
 * row that shows no Delivered on, so a given ask or a delivered lot is never
 * rewritten.
 */
async function askToJoin(t: Db, group: typeof schema.org.$inferSelect, personKey: string, now: Date): Promise<{ ask: AskRow; stack: StackRow } | null> {
	if (!writesWorkbook(group.mode)) return null;
	const scoped = forOrg(t, group.id);
	const sa = schema.sheet_ask;
	const ask = (await scoped.select(sa, and(eq(sa.person_key, personKey), isNull(sa.closed_at)))).sort((a, b) => b.asked_at.getTime() - a.asked_at.getTime())[0];
	return ask ? rewritable(t, group, ask, now) : null;
}

/**
 * An open ask with its stack while a booking's answer may still change its
 * count, or null: no giver named, its stack open and linked to a Sheet log
 * row that shows no Delivered on, and no blank sheets reached the person since
 * it (`reached`). A given ask or a delivered lot is never rewritten.
 */
async function rewritable(t: Db, group: typeof schema.org.$inferSelect, ask: AskRow, now: Date): Promise<{ ask: AskRow; stack: StackRow } | null> {
	if (!ask.stack_id || ask.assigned_at || ask.closed_at) return null;
	const [stack] = await forOrg(t, group.id).select(schema.sheet_stack, eq(schema.sheet_stack.id, ask.stack_id));
	if (!stack || stack.closed_at || stack.unlinked_at || !stack.sheet_log_id) return null;
	if (!blank(await knownCell(t, group.id, SHEET_LOG_TAB, stack.sheet_log_id, 'Delivered on'))) return null;
	if (await reached(t, group, ask, now)) return null;
	return { ask, stack };
}

/**
 * The sheets that `going` (plans on an ask's stack) added to the ask and that
 * no plan in `staying` still needs: each lot once, a lot being the plans one
 * save answered together (the same `answered_at`, so the same count).
 */
function partOf(going: SheetPlanRow[], staying: SheetPlanRow[]): number {
	const kept = new Set(staying.map((p) => p.answered_at.getTime()));
	const lots = new Map<number, number>();
	for (const p of going) if (!kept.has(p.answered_at.getTime())) lots.set(p.answered_at.getTime(), p.sheets ?? 0);
	return [...lots.values()].reduce((sum, n) => sum + n, 0);
}

/** The history words of an ask at a count. */
const askWords = (short: string, count: number, how: 'pickup' | 'dropoff') =>
	`${short} asks for ${count} ${count === 1 ? 'sheet' : 'sheets'} more, ${how === 'pickup' ? 'to pick up' : 'to be dropped off'}.`;

/** Writes each stack's Sheet log cells in a synced group (a pickup or drop-off answer at once, 2026-12-09). Answers whether anything was queued. */
async function syncStacks(t: Db, orgId: string, mode: Mode, stackIds: (string | null)[]): Promise<boolean> {
	if (!writesWorkbook(mode)) return false;
	let queued = false;
	for (const id of new Set(stackIds.filter((s): s is string => !!s))) {
		const r = await syncStack(t, orgId, id);
		if (r && r.queued.length > 0) queued = true;
	}
	return queued;
}

/** A give's words when its Sheet log write did not land: the app keeps the giver, and the organizer learns the workbook does not show it yet. */
export const NOT_IN_WORKBOOK_WORDS = 'It is not in the workbook yet. Rows to fix lists it, and the app tries again.';

/**
 * After a give's drain: whether each stack's Sheet log write landed. A write
 * still waiting, held or given up answers false, as does a stack that should
 * hold a row and has none.
 */
async function landedOnSheetLog(db: Db, orgId: string, stackIds: (string | null)[]): Promise<boolean> {
	const scoped = forOrg(db, orgId);
	for (const id of new Set(stackIds.filter((s): s is string => !!s))) {
		const [stack] = await scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, id));
		if (!stack || stack.unlinked_at || stack.closed_at) continue;
		if (!stack.sheet_log_id) return false;
		const sw = schema.sheet_write;
		const writes = await scoped.select(sw, and(eq(sw.tab, SHEET_LOG_TAB), eq(sw.record_key, `stack:${id}`), isNull(sw.written_at), isNull(sw.dismissed_at)));
		if (writes.length > 0) return false;
	}
	return true;
}

/**
 * Saves one sheets answer on each booking taken together (5.3): one
 * `sheet_plan` per booking, inserted or replaced, with the way back filled in
 * from how the sheets come (P3) when the plan has none, all on one stack: the
 * person's open stack, else a new one with the count (W4, PF8). In a moved
 * group a pickup or drop-off joins the waiting list once (the person's
 * undelivered request, else a new `app:plan:` one), and a drop-off makes an
 * open delivery run with no runner for the day wanted when the person has none
 * (C4). In a synced group each save writes its stack through `syncStack`,
 * which writes a pickup or drop-off request at once (2026-12-09). Every tracked write
 * shares one batch, so one Undo reverses the whole answer (PF9). No handoff is
 * ever written here (P1).
 */
export async function saveSheetPlan(db: Db, orgId: string, by: string, bookingKeys: string[], a: SheetAnswer, opts: Options = {}): Promise<PlanResult> {
	const now = opts.now ?? new Date();
	const sent = { queued: false };
	const result = await inGroup(db, orgId, (t) => saveSheetPlanIn(t, orgId, by, bookingKeys, a, now, sent));
	if (sent.queued) await flush(db, orgId, now, opts.writer);
	return result;
}

/** `saveSheetPlan` inside the caller's transaction; `batch` joins the save to one the caller opened; `sent.queued` is set when a workbook write was queued. */
export async function saveSheetPlanIn(t: Db, orgId: string, by: string, bookingKeys: string[], a: SheetAnswer, now: Date, sent: { queued: boolean }, batch?: string): Promise<PlanResult> {
	const found = await bookingsFor(t, orgId, bookingKeys);
	if (!found.ok) return found;
	const { group, bookings, person } = found;
	if (a.has === 'print' && !group.print_own) return { ok: false, why: 'This group does not print its own sheets.' };
	if (a.sheets !== null && !isCount(a.sheets)) return { ok: false, why: 'Type a number of sheets.' };
	const deliverTo = a.has === 'dropoff' ? text(a.deliverTo) : null;
	if (a.has === 'dropoff' && !deliverTo && !a.addressLater) return { ok: false, why: 'We need an address to bring them to.' };
	const deliveryInstructions = a.has === 'dropoff' ? text(a.deliveryInstructions) : null;
	const pickupAt = a.has === 'pickup' ? text(a.pickupAt) : null;

	const scoped = forOrg(t, orgId);
	const who = { by, batch: batch ?? newBatch() };
	const short = shortName(person.name);
	const today = todayIn(group.time_zone, now);
	let first: string | null = null;
	const note = (change: string) => (first ??= change);

	let stack = await openStack(t, orgId, person.source_key, { has: a.has, bookingKeys: bookings.map((b) => b.source_key), mode: group.mode });
	// One request (2026-12-09): a pickup or drop-off answer that would start a Sheet log row of its own joins the
	// person's open "I need more sheets" ask instead, so the Sheet log keeps one row for the one request. The answer's
	// count adds to the ask's (ask 5, a booking needs 3: 8), and the plan keeps its own count so it can come out again
	// (B4); a re-answer from a booking already on the ask first takes its last count out. The ask takes the answer's
	// way and reads as asked now, which also keeps an Undo of the ask from removing the stack this plan now points to
	// (B1 M6): the ask has changed since, so that Undo is refused.
	const joined = (a.has === 'pickup' || a.has === 'dropoff') && !stack?.sheet_log_id ? await askToJoin(t, group, person.source_key, now) : null;
	if (joined && (a.has === 'pickup' || a.has === 'dropoff')) {
		stack = joined.stack;
		const onAsk = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.stack_id, stack.id));
		const keys = new Set(bookings.map((b) => b.source_key));
		const out = partOf(onAsk.filter((p) => keys.has(p.booking_key)), onAsk.filter((p) => !keys.has(p.booking_key)));
		const added = joined.ask.count - out + (a.sheets ?? 0);
		// An ask joined before counts added keeps its count rather than reach 0 (2026-12-09, asks add).
		const count = added >= 1 ? added : joined.ask.count;
		const upd = await updateTracked(t, orgId, { ...who, words: askWords(short, count, a.has) }, 'sheet_ask', joined.ask.id, { count, how: a.has, asked_at: now });
		if (upd) note(upd.change);
		if (stack.sheets !== count) {
			const st = await updateTracked(t, orgId, { ...who, words: `The stack of sheets for ${short} is now ${count}.` }, 'sheet_stack', stack.id, { sheets: count });
			if (st) note(st.change);
		}
	} else if (!stack) {
		const made = await insertTracked(t, orgId, { ...who, words: `A stack of sheets for ${short}.` }, 'sheet_stack', {
			person_key: person.source_key,
			sheets: a.sheets,
			opened_at: now
		});
		stack = made.row as StackRow;
		note(made.change);
	} else if (stack.sheets !== a.sheets) {
		// A re-answer for the stack's own bookings sets its count; another booking joining keeps it (W4). Since
		// an answer reaches the Sheet log at once (2026-12-09), a linked stack still takes a new count until a giver is named.
		// A plan left by a booking that no longer holds a spot (cancelled, then booked again: L-69) is no other booking's
		// count, so it does not hold the stack's count against the new answer, nor does a giver named for it. A pickup or
		// drop-off answer on a stack no plan is left on (the organizer kept or cleared it after a cancel) sets the count
		// too, so the new request reaches the Sheet log (2026-12-10).
		const onStack = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.stack_id, stack.id));
		const keys = new Set(bookings.map((b) => b.source_key));
		const others = onStack.filter((p) => !keys.has(p.booking_key));
		const holding = new Set(
			(await scoped.select(schema.booking, inArray(schema.booking.source_key, others.length ? others.map((p) => p.booking_key) : ['']))).filter((b) => HOLDS_SPOT.includes(b.state)).map((b) => b.source_key)
		);
		const assigned = onStack.some((p) => p.assigned_at !== null && (keys.has(p.booking_key) || holding.has(p.booking_key)));
		const needs = a.has === 'pickup' || a.has === 'dropoff';
		const stackDelivered = !!stack.sheet_log_id && !blank(await knownCell(t, orgId, SHEET_LOG_TAB, stack.sheet_log_id, 'Delivered on'));
		if (!stackDelivered && (!stack.sheet_log_id || !assigned || !needs) && (onStack.length > 0 || needs) && others.every((p) => !holding.has(p.booking_key))) {
			const upd = await updateTracked(t, orgId, { ...who, words: `The stack of sheets for ${short} is now ${a.sheets ?? 'no count'}.` }, 'sheet_stack', stack.id, {
				sheets: a.sheets
			});
			if (upd) note(upd.change);
		}
	}

	const delivered = !!stack.sheet_log_id && !blank(await knownCell(t, orgId, SHEET_LOG_TAB, stack.sheet_log_id, 'Delivered on'));

	const shifts = await scoped.select(schema.shift, inArray(schema.shift.source_key, bookings.map((b) => b.shift_key)));
	const wanted: string[] = [];
	// A plan leaving an ask's stack: that stack is written again, so its row reads the ask alone.
	const left = new Set<string>();
	// The plans leaving each ask's stack, as they were, so their count comes back out of the ask (B3).
	const leaving = new Map<string, SheetPlanRow[]>();
	let words = '';
	for (const b of bookings) {
		const shiftDate = shifts.find((s) => s.source_key === b.shift_key)?.date ?? null;
		const wantBy = a.has === 'dropoff' ? (text(a.wantBy) ?? shiftDate) : null;
		if (wantBy) wanted.push(wantBy);
		const fields = {
			has: a.has,
			sheets: a.sheets,
			deliver_to: deliverTo,
			delivery_instructions: deliveryInstructions,
			want_by: wantBy,
			pickup_at: pickupAt,
			answered_at: now,
			answered_by: by,
			stack_id: stack.id
		};
		// A plan left on this key by someone the row held before is never written over (2026-12-07).
		await releaseBookingKey(t, orgId, b.source_key, person.source_key);
		const [had] = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, b.source_key));
		if (had?.stack_id && had.stack_id !== stack.id && (await scoped.select(schema.sheet_ask, eq(schema.sheet_ask.stack_id, had.stack_id))).length > 0) {
			left.add(had.stack_id);
			leaving.set(had.stack_id, [...(leaving.get(had.stack_id) ?? []), had]);
		}
		// The way back already chosen stays; otherwise it follows how the sheets come (P3).
		const way = had?.return_how ? null : returnDefault({ has: a.has, deliver_to: deliverTo, pickup_at: pickupAt });
		const back = way ? { return_how: way.how, return_where: way.where } : {};
		const line = sheetLine({ ...fields, giver_day: had?.giver_day ?? null, return_how: null, return_where: null }, today);
		words = `Sheets for ${short}: ${line}.`;
		if (had) {
			const upd = await updateTracked(t, orgId, { ...who, words }, 'sheet_plan', had.id, { ...fields, ...back });
			if (upd) note(upd.change);
		} else {
			const made = await insertTracked(t, orgId, { ...who, words }, 'sheet_plan', {
				...fields,
				...back,
				booking_key: b.source_key,
				person_key: person.source_key,
				shift_key: b.shift_key
			});
			note(made.change);
		}
	}

	// Both moved and synced groups fill blank People Drop-off instructions from the volunteer's note (never overwriting existing text).
	if (deliveryInstructions && blank(person.drop_off_instructions)) {
		if (appEdits(group.mode)) {
			const inst = await updateTracked(t, orgId, { ...who, words: `Drop-off instructions for ${short}.` }, 'person', person.source_key, {
				drop_off_instructions: deliveryInstructions
			});
			if (inst) note(inst.change);
		} else if (writesWorkbook(group.mode)) {
			if (await queuePersonDropOffCell(t, orgId, person.source_key, deliveryInstructions, by)) sent.queued = true;
		}
	}

	// A booking that joined an ask and now answers otherwise ("I already have sheets", or a stack of its own) takes its
	// count back out of the ask and its stack (B3), while the ask may still be rewritten. When nothing of the ask's own
	// would be left (an ask joined before counts added), the ask stays as it is: no path closes an ask (2026-12-09, asks add).
	for (const [stackId, going] of leaving) {
		const [ask] = await scoped.select(schema.sheet_ask, eq(schema.sheet_ask.stack_id, stackId));
		const open = ask ? await rewritable(t, group, ask, now) : null;
		if (!open) continue;
		const staying = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.stack_id, stackId));
		const count = open.ask.count - partOf(going, staying);
		if (count < 1 || count === open.ask.count) continue;
		const upd = await updateTracked(t, orgId, { ...who, words: askWords(short, count, open.ask.how) }, 'sheet_ask', open.ask.id, { count });
		if (upd) note(upd.change);
		if (open.stack.sheets !== count) {
			const st = await updateTracked(t, orgId, { ...who, words: `The stack of sheets for ${short} is now ${count}.` }, 'sheet_stack', stackId, { sheets: count });
			if (st) note(st.change);
		}
	}

	const date = [...wanted].sort()[0] ?? today;
	if (appEdits(group.mode)) {
		const requests = await scoped.select(schema.sheet_request, eq(schema.sheet_request.person_key, person.source_key));
		const runs = await scoped.select(schema.sheet_run, eq(schema.sheet_run.person_key, person.source_key));
		// Only the app's own waiting-list request and a run still waiting for a runner follow a re-answer.
		const ownRequests = requests.filter((r) => !r.delivered && r.source_key.startsWith('app:plan:'));
		const openRuns = runs.filter((r) => r.kind === 'delivery' && !r.done_at && isLiveRun(r) && !r.runner);
		// Another booking's plan that still needs the paper keeps the request or the run.
		const keys = new Set(bookings.map((b) => b.source_key));
		// Only a live booking whose plan sits on an open stack still needs the paper: an old, cancelled or closed one does not.
		const mine = (await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.person_key, person.source_key))).filter((p) => !keys.has(p.booking_key));
		const held = new Set(
			(await scoped.select(schema.booking, inArray(schema.booking.source_key, mine.length ? mine.map((p) => p.booking_key) : ['']))).filter((b) => schema.HOLDS_SPOT.includes(b.state)).map((b) => b.source_key)
		);
		const openStacks = new Set((await scoped.select(schema.sheet_stack, and(eq(schema.sheet_stack.person_key, person.source_key), isNull(schema.sheet_stack.closed_at)))).map((st) => st.id));
		const others = mine.filter((p) => held.has(p.booking_key) && p.stack_id !== null && openStacks.has(p.stack_id));
		const keepRun = others.some((p) => p.has === 'dropoff');
		const keepRequest = others.some((p) => p.has === 'dropoff' || p.has === 'pickup');
		const changed = (row: Record<string, unknown>, set: Record<string, unknown>) => Object.entries(set).some(([k, v]) => row[k] !== v);
		if (a.has === 'pickup' || a.has === 'dropoff') {
			// A drop-off on another booking still needs its address on the waiting list: a pickup keeps it (the run has it too).
			const set =
				a.has === 'pickup' && keepRun
					? { sheets_needed: a.sheets }
					: {
							home_address: a.has === 'dropoff' ? deliverTo : pickupAt,
							sheets_needed: a.sheets,
							who_delivers: a.has === 'pickup' ? VOLUNTEER_PICKS_UP : null
						};
			for (const r of ownRequests.filter((r) => changed(r, set))) {
				const upd = await updateTracked(t, orgId, { ...who, words: `${short}'s request for sheets is changed.` }, 'sheet_request', r.source_key, set);
				if (upd) note(upd.change);
			}
		} else if (!keepRequest) {
			for (const r of ownRequests) {
				const gone = await deleteTracked(t, orgId, { ...who, words: `${short} is off the list waiting for sheets.` }, 'sheet_request', r.source_key);
				if (gone) note(gone);
			}
		}
		if (a.has === 'dropoff') {
			const set = { where_text: deliverTo, sheets: a.sheets, date };
			for (const r of openRuns.filter((r) => changed(r, set))) {
				const upd = await updateTracked(t, orgId, { ...who, words: `Drop-off for ${short} by ${shortDateWords(date)}: no runner yet.` }, 'sheet_run', r.id, set);
				if (upd) note(upd.change);
			}
		} else if (!keepRun) {
			for (const r of openRuns) {
				const gone = await deleteTracked(t, orgId, { ...who, words: `The drop-off for ${short} is off the plan.` }, 'sheet_run', r.id);
				if (gone) note(gone);
			}
		}
	}

	if (appEdits(group.mode) && (a.has === 'pickup' || a.has === 'dropoff')) {
		const requests = await scoped.select(schema.sheet_request, eq(schema.sheet_request.person_key, person.source_key));
		if (!requests.some((r) => !r.delivered)) {
			// A delivered `app:plan:` request keeps its key, so a later one takes a fresh suffix.
			const base = `app:plan:${person.source_key}`;
			const taken = new Set(requests.map((r) => r.source_key));
			let key = base;
			for (let n = 2; taken.has(key); n++) key = `${base}:${n}`;
			const made = await insertTracked(t, orgId, { ...who, words: `${short} joins the list waiting for sheets.` }, 'sheet_request', {
				source_key: key,
				source_row: 0,
				person_key: person.source_key,
				date_asked: today,
				volunteer: person.name,
				home_address: a.has === 'dropoff' ? deliverTo : pickupAt,
				sheets_needed: a.sheets,
				who_delivers: a.has === 'pickup' ? VOLUNTEER_PICKS_UP : null,
				delivered: false
			});
			note(made.change);
		}
		if (a.has === 'dropoff') {
			const runs = await scoped.select(schema.sheet_run, eq(schema.sheet_run.person_key, person.source_key));
			if (!runs.some((r) => r.kind === 'delivery' && !r.done_at && isLiveRun(r))) {
				const made = await insertTracked(t, orgId, { ...who, words: `Drop-off for ${short} by ${shortDateWords(date)}: no runner yet.` }, 'sheet_run', {
					kind: 'delivery',
					person_key: person.source_key,
					runner: null,
					runner_key: null,
					date,
					where_text: deliverTo,
					sheets: a.sheets,
					runner_knows: false
				});
				note(made.change);
			}
		}
	}

	const toSync = delivered && !needsSheets(a.has) ? [...left] : [stack.id, ...left];
	if (await syncStacks(t, orgId, group.mode, toSync)) sent.queued = true;
	for (const b of bookings) {
		if ((await queuePlanCells(t, orgId, b.source_key)).length > 0) sent.queued = true;
		if (await queueSheetsStatus(t, orgId, b.source_key, a.has)) sent.queued = true;
	}
	// Every save writes at least one plan line (an identical save too), so Undo always has a line.
	if (!first) throw new Error('a sheets answer wrote no history line');
	return { ok: true, words: `Saved. ${words}`, change: first };
}

/** A way back to save. `addressLater` keeps a pickup with no address given, unfilled. */
export type ReturnAnswer = { how: ReturnHow; where: string | null; addressLater?: true };

/**
 * Saves the way back on each booking's plan (S3). A pickup with no address
 * given takes the one on People, and refuses when there is none, unless
 * `addressLater`: the volunteer's Volunteer Scheduling Page, where the organizer calls to set it up (Dec 7). One batch per
 * save (PF9); in a synced group each plan's stack is written (`syncStack`).
 */
export async function saveReturn(db: Db, orgId: string, by: string, bookingKeys: string[], r: ReturnAnswer, opts: Options = {}): Promise<PlanResult> {
	const now = opts.now ?? new Date();
	const sent = { queued: false };
	const result = await inGroup(db, orgId, (t) => saveReturnIn(t, orgId, by, bookingKeys, r, now, sent));
	if (sent.queued) await flush(db, orgId, now, opts.writer);
	return result;
}

/** `saveReturn` inside the caller's transaction. */
export async function saveReturnIn(
	t: Db,
	orgId: string,
	by: string,
	bookingKeys: string[],
	r: ReturnAnswer,
	now: Date,
	sent: { queued: boolean }
): Promise<PlanResult> {
	const found = await bookingsFor(t, orgId, bookingKeys);
	if (!found.ok) return found;
	const { group, bookings, person } = found;
	const scoped = forOrg(t, orgId);
	const plans = await scoped.select(schema.sheet_plan, inArray(schema.sheet_plan.booking_key, bookings.map((b) => b.source_key)));
	if (plans.length !== bookings.length) return { ok: false, why: 'Answer the sheets question first.' };
	let where = r.how === 'pickup' || r.how === 'dropoff' ? text(r.where) : null;
	if (r.how === 'pickup' && !where && !r.addressLater) where = homeOf(person);
	if (r.how === 'pickup' && !where && !r.addressLater) return { ok: false, why: 'We need an address to come to.' };

	const who = { by, batch: newBatch() };
	const words = `Way back for ${shortName(person.name)}: ${returnLine(r.how, where)}.`;
	let first: string | null = null;
	for (const p of plans) {
		const upd = await updateTracked(t, orgId, { ...who, words }, 'sheet_plan', p.id, { return_how: r.how, return_where: where, return_answered_at: now });
		if (upd) first ??= upd.change;
	}
	if (await syncStacks(t, orgId, group.mode, plans.map((p) => p.stack_id))) sent.queued = true;
	for (const p of plans) if ((await queuePlanCells(t, orgId, p.booking_key)).length > 0) sent.queued = true;
	if (!first) throw new Error('a way back wrote no history line');
	return { ok: true, words: `Saved. ${words}`, change: first };
}

/** Who gets the volunteer the sheets (G8): a runner's person key, a drop spot's name, a member's email, or null for their own. */
export type Giver = { kind: GiverKind; who: string | null; day: string | null };

const GIVER_KINDS: readonly GiverKind[] = ['runner', 'spot', 'member', 'own'];
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const firstOf = (p: Person) => (p.name ?? '').trim().split(/\s+/)[0] || shortName(p.name);
/** What the team calls a member, as Settings does. */
const memberName = (m: { name: string | null; email: string }) => m.name?.trim() || m.email.split('@')[0];

type CheckedGiver = { ok: true; stored: string | null; words: string } | { ok: false; why: string };

/**
 * Checks a giver (G8) and answers what is stored and the history words. A
 * runner must be a person marked "Can deliver and pick up petition sheets"; a
 * drop spot one of the group's; a member one of the team. `prints` words a
 * giver `own` as printing their own.
 */
async function checkGiver(t: Db, orgId: string, group: typeof schema.org.$inferSelect, person: Person, giver: Giver, prints: boolean, pickup = false): Promise<CheckedGiver> {
	const first = firstOf(person);
	const none = { ok: false as const, why: `Choose who gets ${first} the sheets.` };
	if (!GIVER_KINDS.includes(giver.kind)) return none;
	const day = text(giver.day);
	if (day && !ISO_DAY.test(day)) return { ok: false, why: 'Pick the day.' };
	const scoped = forOrg(t, orgId);
	let stored: string | null = null;
	let name: string | null = null;
	if (giver.kind !== 'own') {
		stored = text(giver.who);
		if (!stored) return none;
		if (giver.kind === 'runner') {
			const [r] = await scoped.select(schema.person, eq(schema.person.source_key, stored));
			if (!r || !r.can_run_sheets || r.archived || r.source_key === person.source_key) {
				return { ok: false, why: 'That person is not marked "Can deliver and pick up petition sheets".' };
			}
			name = r.name?.trim() || shortName(r.name);
		} else if (giver.kind === 'spot') {
			const spot = group.drop_spots.find((s) => s.name.trim().toLowerCase() === stored!.toLowerCase());
			if (!spot) return { ok: false, why: 'That drop spot is not on your list.' };
			stored = name = spot.name;
		} else {
			const [m] = await scoped.select(schema.member, eq(schema.member.email, stored.toLowerCase()));
			if (!m) return { ok: false, why: 'That member is not on your team.' };
			stored = m.email;
			name = memberName(m);
		}
	}
	// A member on a pickup is "At the shift": that organizer hands them over there.
	const atShift = giver.kind === 'member' && pickup ? ' at the shift' : '';
	const words = giver.kind === 'own' ? (prints ? `${first} prints their own sheets.` : `${first} has their own sheets.`) : `${name} hands ${first} the sheets${atShift}.`;
	return { ok: true, stored, words };
}

/**
 * In the caller's transaction: checks the giver (`checkGiver`) and names it
 * on each plan given (G8), one tracked line per plan in the save's batch
 * (PF9). Answers the first line and the history words, or a refusal.
 */
async function nameGiver(
	t: Db,
	orgId: string,
	who: { by: string; batch: string },
	group: typeof schema.org.$inferSelect,
	person: Person,
	plans: SheetPlanRow[],
	giver: Giver,
	now: Date
): Promise<{ ok: true; words: string; change: string } | { ok: false; why: string }> {
	const checked = await checkGiver(t, orgId, group, person, giver, plans.some((p) => p.has === 'print'), plans.some((p) => p.has === 'pickup'));
	if (!checked.ok) return checked;
	const { words } = checked;
	let change: string | null = null;
	for (const p of plans) {
		const upd = await updateTracked(t, orgId, { ...who, words }, 'sheet_plan', p.id, {
			assigned_at: now,
			assigned_by: who.by,
			giver_kind: giver.kind,
			giver: checked.stored,
			giver_day: text(giver.day)
		});
		if (upd) change ??= upd.change;
	}
	if (!change) throw new Error('naming a giver wrote no history line');
	return { ok: true, words, change };
}

/**
 * Give it to on an "I need more sheets" card in a synced group (C1): names
 * who gets the person the asked-for sheets on the ask itself, never on a
 * booking's plan, so the older lot's Sheet log row keeps its Who delivers.
 * The ask's own stack then writes its Sheet log row (`syncStack` reads a given
 * ask as a plan of its stack). One batch under the group lock, with Undo.
 * Synced groups only: a moved group gives an ask through a run. A giver `own`
 * is refused: the person asked for more.
 */
export async function giveAsk(db: Db, orgId: string, by: string, askId: string, giver: Giver, opts: Options = {}): Promise<PlanResult> {
	const now = opts.now ?? new Date();
	const sent = { queued: false };
	const gone = { ok: false as const, why: 'That card has changed. Look again.' };
	let given: string | null = null;
	const result = await inGroup(db, orgId, async (t): Promise<PlanResult> => {
		// `org` has no org_id, so it is read by its id.
		const [group] = await t.select().from(schema.org).where(eq(schema.org.id, orgId));
		if (!group || !writesWorkbook(group.mode)) return { ok: false, why: 'Plan the drop-off to name a runner.' };
		const scoped = forOrg(t, orgId);
		const [ask] = await scoped.select(schema.sheet_ask, eq(schema.sheet_ask.id, askId));
		if (!ask || ask.closed_at || ask.assigned_at || !ask.stack_id) return gone;
		const [person] = await scoped.select(schema.person, eq(schema.person.source_key, ask.person_key));
		if (!person) return { ok: false, why: 'That person is not on your list.' };
		if (giver.kind === 'own') return { ok: false, why: `Choose who gets ${firstOf(person)} the sheets.` };
		const checked = await checkGiver(t, orgId, group, person, giver, false, ask.how === 'pickup');
		if (!checked.ok) return checked;
		const upd = await updateTracked(t, orgId, { by, batch: newBatch(), words: checked.words }, 'sheet_ask', ask.id, {
			assigned_at: now,
			assigned_by: by,
			giver_kind: giver.kind,
			giver: checked.stored,
			giver_day: text(giver.day)
		});
		if (!upd) throw new Error('giving an ask wrote no history line');
		if (await syncStacks(t, orgId, group.mode, [ask.stack_id])) sent.queued = true;
		given = ask.stack_id;
		return { ok: true, words: `Saved. ${checked.words}`, change: upd.change };
	});
	if (sent.queued) await flush(db, orgId, now, opts.writer);
	return honest(db, orgId, result, [given]);
}

/** A give's result, its words saying so when its Sheet log write did not land (the giver is kept in the app). */
async function honest(db: Db, orgId: string, result: PlanResult, stackIds: (string | null)[]): Promise<PlanResult> {
	if (!result.ok || stackIds.every((s) => !s)) return result;
	const [group] = await db.select({ mode: schema.org.mode }).from(schema.org).where(eq(schema.org.id, orgId));
	if (!group || !writesWorkbook(group.mode)) return result;
	if (await landedOnSheetLog(db, orgId, stackIds)) return result;
	return { ...result, words: `${result.words.replace(/^Saved\. /, 'Saved in the app. ')} ${NOT_IN_WORKBOOK_WORDS}` };
}

/** The plans on a plan's stack, the plan itself when it has none. */
async function stackPlans(t: Db, orgId: string, plan: SheetPlanRow): Promise<SheetPlanRow[]> {
	if (!plan.stack_id) return [plan];
	return forOrg(t, orgId).select(schema.sheet_plan, eq(schema.sheet_plan.stack_id, plan.stack_id));
}

/**
 * Names who gets the volunteer the sheets (G8), the key that moves a person
 * from stop 2 to stop 3: a runner, a drop spot, a member at the shift, or
 * their own sheets. Sets the giver on every plan of the booking's stack in one
 * batch, so one Undo clears it on each (PF9). Refuses mirror and a missing
 * giver, and a runner in a moved group, where a runner is named through a
 * planned run. In a synced group the stack's Sheet log cells are written
 * (`syncStack`): a runner's person key names Who delivers with no run, and a
 * giver `own` writes no row (W9).
 */
export async function markAssigned(db: Db, orgId: string, by: string, bookingKey: string, giver: Giver, opts: Options = {}): Promise<PlanResult> {
	const now = opts.now ?? new Date();
	const sent = { queued: false };
	let given: string | null = null;
	const result = await inGroup(db, orgId, async (t): Promise<PlanResult> => {
		const found = await bookingsFor(t, orgId, [bookingKey]);
		if (!found.ok) return found;
		const { group, bookings, person } = found;
		const [plan] = await forOrg(t, orgId).select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, bookings[0].source_key));
		if (!plan) return { ok: false, why: 'Answer the sheets question first.' };
		// A moved group names a runner through a planned run; only a synced group, which has no runs, names one here (G8).
		if (giver.kind === 'runner' && appEdits(group.mode)) return { ok: false, why: 'Plan the drop-off to name a runner.' };
		const who = { by, batch: newBatch() };
		const named = await nameGiver(t, orgId, who, group, person, await stackPlans(t, orgId, plan), giver, now);
		if (!named.ok) return named;
		// G14: the delivery that did not come (or was moved) closes as replaced, in the same batch (PF29).
		if (appEdits(group.mode)) await replaceFlagged(t, orgId, who, person.source_key);
		if (await syncStacks(t, orgId, group.mode, [plan.stack_id])) sent.queued = true;
		// A giver `own` writes no row (W9), so there is nothing to land.
		if (giver.kind !== 'own') given = plan.stack_id;
		return { ok: true, words: `Saved. ${named.words}`, change: named.change };
	});
	if (sent.queued) await flush(db, orgId, now, opts.writer);
	return honest(db, orgId, result, [given]);
}

/**
 * "Yes, Avery has 20" and "Yes, Quinn prints their own": the organizer
 * confirms the volunteer's own sheets. The plans on the person's open stack
 * get giver `own` (G8). In a moved group, a person who said they have sheets
 * also gets one Blank sheets delivered handoff (other "Already had them", the
 * count), so the sheets are on the record (P1); it shares the save's batch, so
 * one Undo reverses both. In a synced group it stays in the app (W9).
 */
export async function confirmOwn(db: Db, orgId: string, by: string, personKey: string, count: number | null, opts: Options = {}): Promise<PlanResult> {
	const now = opts.now ?? new Date();
	const sent = { queued: false };
	const result = await inGroup(db, orgId, async (t): Promise<PlanResult> => {
		// `org` has no org_id, so it is read by its id.
		const [group] = await t.select().from(schema.org).where(eq(schema.org.id, orgId));
		if (!group || group.mode === 'mirror') return { ok: false, why: 'Change it in the workbook.' };
		// A count given is a whole number of 1 or more. Only "Prints their own" may go without one (5.4).
		if (count !== null && (!Number.isInteger(count) || count < 1)) return { ok: false, why: 'Type a number of sheets.' };
		const scoped = forOrg(t, orgId);
		const [person] = await scoped.select(schema.person, eq(schema.person.source_key, personKey));
		if (!person) return { ok: false, why: 'That person is not on your list.' };
		const stack = await openStack(t, orgId, person.source_key);
		const plans = stack ? await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.stack_id, stack.id)) : [];
		if (plans.length === 0) return { ok: false, why: 'Answer the sheets question first.' };
		if (count === null && !plans.every((p) => p.has === 'print')) return { ok: false, why: 'Type a number of sheets.' };
		const who = { by, batch: newBatch() };
		const named = await nameGiver(t, orgId, who, group, person, plans, { kind: 'own', who: null, day: null }, now);
		if (!named.ok) return named;
		let words = named.words;
		if (appEdits(group.mode) && count !== null && plans.some((p) => p.has === 'have')) {
			words = `${firstOf(person)} has ${count} ${count === 1 ? 'sheet' : 'sheets'} of their own.`;
			await insertHandoff(t, orgId, { ...who, words: `Handoff logged for ${shortName(person.name)}: Blank sheets delivered, ${count} ${count === 1 ? 'sheet' : 'sheets'}.` }, person, {
				date: todayIn(group.time_zone, now),
				kind: 'dropped-off',
				other: 'Already had them',
				sheets: count,
				signatures: null,
				where: null
			});
		}
		if (await syncStacks(t, orgId, group.mode, [stack!.id])) sent.queued = true;
		return { ok: true, words: `Saved. ${words}`, change: named.change };
	});
	if (sent.queued) await flush(db, orgId, now, opts.writer);
	return result;
}

/** A person's plans, oldest answer first. */
export async function plansFor(db: Db, orgId: string, personKey: string): Promise<SheetPlanRow[]> {
	const rows = await forOrg(db, orgId).select(schema.sheet_plan, eq(schema.sheet_plan.person_key, personKey));
	return rows.sort((a, b) => a.answered_at.getTime() - b.answered_at.getTime() || a.shift_key.localeCompare(b.shift_key));
}

/**
 * B7 (2026-12-12): the bookings, of those given, whose sheets the Sheet log
 * shows as scheduled and not yet delivered: the row of the booking's stack
 * (Shifts Stack ID, else its plan's stack) has Drop-off/pickup scheduled
 * filled and Delivered on blank. The organizer types both; the app never
 * writes them, so the last good read is the truth. Synced groups only; one
 * read of the Sheet log rows for every booking.
 */
export async function scheduledOnSheetLog(
	db: Db,
	orgId: string,
	bookings: { source_key: string; stack_sheet_id: string | null }[],
	plans: Pick<SheetPlanRow, 'booking_key' | 'stack_id'>[]
): Promise<Set<string>> {
	const out = new Set<string>();
	const stackIds = [...new Set(plans.map((p) => p.stack_id).filter((v): v is string => !!v))];
	const stacks = stackIds.length ? await forOrg(db, orgId).select(schema.sheet_stack, inArray(schema.sheet_stack.id, stackIds)) : [];
	const logIdOfStack = new Map(stacks.map((s) => [s.id, s.sheet_log_id]));
	const rowOf = new Map<string, string>();
	for (const b of bookings) {
		const stack = plans.find((p) => p.booking_key === b.source_key)?.stack_id ?? null;
		const id = b.stack_sheet_id || (stack ? logIdOfStack.get(stack) : null);
		if (id) rowOf.set(b.source_key, id);
	}
	if (!rowOf.size) return out;
	const cells = await readCellsOfRows(db, orgId, SHEET_LOG_TAB, [...rowOf.values()], [SCHEDULED_HEADER, 'Delivered on']);
	for (const [key, id] of rowOf) {
		const c = cells.get(id);
		if (c && !blank(c[SCHEDULED_HEADER]) && blank(c['Delivered on'])) out.add(key);
	}
	return out;
}

/** A booking's plan, or null. */
export async function planFor(db: Db, orgId: string, bookingKey: string): Promise<SheetPlanRow | null> {
	const [row] = await forOrg(db, orgId).select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, bookingKey));
	return row ?? null;
}

/** The stack a booking's plan is on, or null. */
export async function stackOf(db: Db, orgId: string, bookingKey: string): Promise<StackRow | null> {
	const plan = await planFor(db, orgId, bookingKey);
	if (!plan?.stack_id) return null;
	const [row] = await forOrg(db, orgId).select(schema.sheet_stack, eq(schema.sheet_stack.id, plan.stack_id));
	return row ?? null;
}
