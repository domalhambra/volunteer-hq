import { and, eq, isNull } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { shortDateWords, shortName, todayIn, zonedInstant } from '../../schedule/dates';
import { droppedSince, isDrop, ownRows, sheetsOutFrom } from '../../schedule/handoffs';
import { sheetsInHand } from '../../schedule/sheetsTag';
import { plansFor } from './sheetPlan';
import { isLiveRun } from '../../schedule/custody';
import { syncStack } from '../sync/sheetLog';
import type { Writer } from '../sync/outbox';
import { flush } from './book';
import { deleteTracked, inGroup, insertTracked, newBatch, updateTracked } from './history';
import { appEdits, canChange, writesWorkbook } from './mode';
import { myShifts } from './volunteer';
import { MAX_ASK } from '../../schedule/moreWords';

export type SheetAsk = typeof schema.sheet_ask.$inferSelect;
type Group = typeof schema.org.$inferSelect;
type Run = typeof schema.sheet_run.$inferSelect;
type Person = typeof schema.person.$inferSelect;

/** The most sheets one ask takes (moreWords keeps it, so pure modules share it). */
export { MAX_ASK };

const blank = (v: string | null | undefined) => (v ?? '').trim() === '';
/** The address on People, with the unit, or null. */
const homeOf = (p: Person) => [p.home_address, p.unit].filter((v) => !blank(v)).map((v) => v!.trim()).join(', ') || null;
const sheetsWord = (n: number) => `${n} ${n === 1 ? 'sheet' : 'sheets'}`;
/** A run still waiting for a runner: an ask may change or drop it. */
const waiting = (r: Run | undefined): r is Run => !!r && !r.done_at && !r.runner_key && !r.runner && isLiveRun(r);

/**
 * "I need more sheets" (spec 4.5). One row per ask, with the next booked
 * shift; a second ask the same day (group time) changes the open row instead
 * (Review Focus 4). In a moved group a drop-off opens an unassigned delivery
 * run for the next shift's day (today with none) to the address on People; a
 * pickup opens none. In a synced group the ask starts a new lot of paper
 * (`sheet_stack`) with the count and writes it through `syncStack`, as a
 * booking's sheets answer does (13.5): the request reaches the Sheet log at
 * once, with its count, and the giver follows when named on the ask
 * (`giveAsk`, final review C1, 2026-12-09). One batch, under the group lock. Throws for mirror,
 * the petition off, an unknown person or a count outside 1 to 500: the page
 * checks those first.
 */
export async function askMore(
	db: Db,
	group: Group,
	personKey: string,
	a: { count: number; how: 'pickup' | 'dropoff' },
	now: Date,
	writer?: Writer
): Promise<{ id: string; comingShifts: number; needSheets: number }> {
	const sent = { queued: false };
	const result = await inGroup(db, group.id, async (t) => {
		const done = await askMoreIn(t, group, personKey, a, now, { by: `volunteer:${personKey}`, batch: newBatch() });
		sent.queued = done.queued;
		return { id: done.id, comingShifts: done.comingShifts, needSheets: done.needSheets };
	});
	if (sent.queued) await flush(db, group.id, now, writer);
	return result;
}

/**
 * `askMore` in the caller's transaction, which already holds the group's lock,
 * with its history lines in the caller's batch: the follow-up's Send asks in
 * the same transaction and batch as the report (D1), so one Undo takes back
 * both and no lock is taken twice. `queued` is true when a workbook write
 * waits: the caller sends it once its transaction commits. The same checks
 * and throws as `askMore`.
 */
export async function askMoreIn(
	t: Db,
	group: Group,
	personKey: string,
	a: { count: number; how: 'pickup' | 'dropoff' },
	now: Date,
	who: { by: string; batch: string }
): Promise<{ id: string; comingShifts: number; needSheets: number; queued: boolean }> {
	if (!canChange(group.mode) || !group.petition_on) throw new Error('more sheets is not on for this group');
	if (!Number.isInteger(a.count) || a.count < 1 || a.count > MAX_ASK) throw new Error('more sheets needs a count from 1 to 500');
	if (a.how !== 'pickup' && a.how !== 'dropoff') throw new Error('more sheets needs pickup or dropoff');
	const orgId = group.id;
	let queued = false;
	const scoped = forOrg(t, orgId);
	const [person] = await scoped.select(schema.person, eq(schema.person.source_key, personKey));
	if (!person) throw new Error('more sheets: no such person');
	const coming = (await myShifts(t, group, personKey, now)).filter((m) => m.state !== 'cancelled');
	const next = coming[0] ?? null;
	const today = todayIn(group.time_zone, now);
	const short = shortName(person.name);
	const open = await newestAsk(t, orgId, personKey);
	// Review Focus 4: a second ask the same day changes the first only while nobody has taken it on: no giver named
	// (a synced ask given is its own Sheet log row, fix round 2 N2) and still unanswered on the board's sense. Such an
	// ask has no row and no runner, so rewriting it is what the volunteer said last. Otherwise it is a new ask (N6).
	const same = open && todayIn(group.time_zone, open.asked_at) === today && !open.assigned_at && (await unanswered(t, group, open, now)) ? open : null;

	// A second press of Send (A7): the same count and way as the open ask, for the same shift, changes nothing and
	// keeps its time. A different answer is a real change and goes on below.
	if (same && same.count === a.count && same.how === a.how && same.booking_key === (next?.bookingKey ?? null)) {
		return { ...(await needSheetsOf(t, orgId, group, personKey, coming, today)), id: same.id, comingShifts: coming.length, queued: false };
	}

	// Moved: a drop-off has an unassigned delivery run; a pickup has none (4.5).
	let runId = same?.run_id ?? null;
	if (appEdits(group.mode)) {
		const [run] = runId ? await scoped.select(schema.sheet_run, eq(schema.sheet_run.id, runId)) : [];
		const date = next?.shift.date ?? today;
		const runWords = `Drop-off for ${short} by ${shortDateWords(date)}: no runner yet.`;
		if (a.how === 'dropoff') {
			if (waiting(run)) {
				if (run.sheets !== a.count || run.date !== date) await updateTracked(t, orgId, { ...who, words: runWords }, 'sheet_run', run.id, { sheets: a.count, date });
			} else if (!run) {
				const made = await insertTracked(t, orgId, { ...who, words: runWords }, 'sheet_run', {
					kind: 'delivery',
					person_key: personKey,
					runner: null,
					runner_key: null,
					date,
					where_text: homeOf(person),
					sheets: a.count,
					runner_knows: false
				});
				runId = String(made.row.id);
			}
		} else if (waiting(run)) {
			await deleteTracked(t, orgId, { ...who, words: `The drop-off for ${short} is off the plan.` }, 'sheet_run', run.id);
			runId = null;
		}
	}

	// Synced: a new lot of paper, written the way an answer's stack is (13.5).
	let stackId = same?.stack_id ?? null;
	if (writesWorkbook(group.mode)) {
		const stackWords = `A stack of ${sheetsWord(a.count)} for ${short}.`;
		if (stackId) {
			const [stack] = await scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, stackId));
			if (stack && stack.sheets !== a.count) await updateTracked(t, orgId, { ...who, words: stackWords }, 'sheet_stack', stackId, { sheets: a.count });
		} else {
			const made = await insertTracked(t, orgId, { ...who, words: stackWords }, 'sheet_stack', { person_key: personKey, sheets: a.count, opened_at: now });
			stackId = String(made.row.id);
		}
	}

	const fields = { count: a.count, how: a.how, asked_at: now, booking_key: next?.bookingKey ?? null, run_id: runId, stack_id: stackId };
	const words = `${short} asks for ${sheetsWord(a.count)} more, ${a.how === 'pickup' ? 'to pick up' : 'to be dropped off'}.`;
	let id: string;
	if (same) {
		await updateTracked(t, orgId, { ...who, words }, 'sheet_ask', same.id, fields);
		id = same.id;
	} else {
		const made = await insertTracked(t, orgId, { ...who, words }, 'sheet_ask', { ...fields, person_key: personKey });
		id = String(made.row.id);
	}
	// Written once the ask is saved: the ask is the stack's answer, so its request reaches the Sheet log at once (2026-12-09).
	if (stackId && writesWorkbook(group.mode)) {
		const r = await syncStack(t, orgId, stackId);
		if (r && r.queued.length > 0) queued = true;
	}
	const { needSheets } = await needSheetsOf(t, orgId, group, personKey, coming, today);
	return { id, comingShifts: coming.length, needSheets, queued };
}

/** The coming shifts with no sheets in hand: the ones the thanks says are not confirmed. Read as the tag reads, without this ask. */
async function needSheetsOf(t: Db, orgId: string, group: Group, personKey: string, coming: { bookingKey: string }[], today: string): Promise<{ needSheets: number }> {
	const { runs, handoffs } = await rowsOf(t, orgId, personKey);
	const plans = await plansFor(t, orgId, personKey);
	const delivered = runs.some((r) => r.kind === 'delivery' && !!r.done_at);
	const dropped = handoffs.filter((h) => h.date <= today);
	const needSheets = coming.filter((m) => {
		const plan = plans.find((p) => p.booking_key === m.bookingKey) ?? null;
		const gotBlank = !!plan && sheetsOutFrom(handoffs) > 0 && droppedSince(dropped, todayIn(group.time_zone, plan.answered_at));
		return !sheetsInHand({ petitionOn: true, has: plan?.has ?? null, delivered, gotBlank });
	}).length;
	return { needSheets };
}

/** The person's runs and handoffs, for the two ask rules. */
async function rowsOf(t: Db, orgId: string, personKey: string) {
	const scoped = forOrg(t, orgId);
	const runs = await scoped.select(schema.sheet_run, eq(schema.sheet_run.person_key, personKey));
	const handoffs = await scoped.select(schema.handoff, eq(schema.handoff.person_key, personKey));
	return { runs, handoffs };
}

/**
 * The board's rule (section 8): whether an ask still needs someone. A moved
 * drop-off needs someone while its run waits for a runner. An ask with no run
 * needs someone until a delivery is done after it, or a "Blank sheets
 * delivered" handoff is dated after the ask's day (group time), up to today.
 * A handoff carries a day and no time, so one dated the ask's own day may be
 * the morning's drop before the ask: it does not answer the ask here, so a
 * same-day ask always reaches the board and, in a synced group, the Sheet log
 * (fix round 2, N3). The board also drops an ask once a giver is named on it.
 */
export async function unanswered(t: Db, group: Group, ask: SheetAsk, now: Date): Promise<boolean> {
	const { runs, handoffs } = await rowsOf(t, group.id, ask.person_key);
	return unansweredFrom(ask, runs, handoffs, group.time_zone, now);
}

/**
 * `unanswered` from rows already loaded (the board reads every run and handoff
 * of the group once): the same rule, no queries. `runs` and `handoffs` may hold
 * other people's rows; only the ask's person's count.
 */
export function unansweredFrom(
	ask: SheetAsk,
	runs: Run[],
	handoffs: (typeof schema.handoff.$inferSelect)[],
	zone: string,
	now: Date
): boolean {
	if (ask.run_id) return waiting(runs.find((r) => r.id === ask.run_id));
	if (doneSince(ask, runs, now)) return false;
	const askDay = todayIn(zone, ask.asked_at);
	const today = todayIn(zone, now);
	return !drops(ask, handoffs).some((h) => h.date > askDay && h.date <= today);
}

/**
 * The tag's rule (4.4): whether blank sheets reached the person since the ask.
 * For an ask with a run (a moved drop-off), only that run done (N6). Otherwise
 * a delivery done after it (a runner's Done, an organizer's Mark done, or the
 * person's own "I got them"), or a "Blank sheets delivered" handoff dated the
 * ask's day or later, up to today: a handoff that day may have come after the
 * ask, so the tag does not hold "on the way" against sheets in hand (final
 * review I3). A runner named is not sheets reached (fix round 2, N1).
 */
export async function reached(t: Db, group: Group, ask: SheetAsk, now: Date): Promise<boolean> {
	const { runs, handoffs } = await rowsOf(t, group.id, ask.person_key);
	return reachedFrom(ask, runs, handoffs, group.time_zone, now);
}

/** `reached` from rows already loaded. */
export function reachedFrom(ask: SheetAsk, runs: Run[], handoffs: (typeof schema.handoff.$inferSelect)[], zone: string, now: Date): boolean {
	// An ask with a run (a moved drop-off): the run's own done time is the exact signal; handoffs are not read (N6).
	if (ask.run_id) {
		const run = runs.find((r) => r.id === ask.run_id);
		return !!run?.done_at && run.done_at <= now;
	}
	if (doneSince(ask, runs, now)) return true;
	const askDay = todayIn(zone, ask.asked_at);
	const today = todayIn(zone, now);
	return drops(ask, handoffs).some((h) => h.date >= askDay && h.date <= today);
}

const doneSince = (ask: SheetAsk, runs: Run[], now: Date) =>
	runs.some((r) => r.person_key === ask.person_key && r.kind === 'delivery' && !!r.done_at && r.done_at > ask.asked_at && r.done_at <= now);
const drops = (ask: SheetAsk, handoffs: (typeof schema.handoff.$inferSelect)[]) =>
	ownRows(handoffs.filter((h) => h.person_key === ask.person_key)).filter((h) => isDrop(h.what_happened));

/**
 * The group's open asks (no `closed_at`), newest first, answered or not: the
 * board reads them all, so a run keeps the shift its ask named, and shows an
 * ask as a card only while `unansweredFrom` says it still needs someone.
 */
export async function openAsks(db: Db, orgId: string): Promise<SheetAsk[]> {
	const rows = await forOrg(db, orgId).select(schema.sheet_ask, isNull(schema.sheet_ask.closed_at));
	return rows.sort((a, b) => b.asked_at.getTime() - a.asked_at.getTime());
}

/** A person's newest open ask, answered or not, or null. */
async function newestAsk(db: Db, orgId: string, personKey: string): Promise<SheetAsk | null> {
	const sa = schema.sheet_ask;
	const rows = await forOrg(db, orgId).select(sa, and(eq(sa.person_key, personKey), isNull(sa.closed_at)));
	return rows.sort((a, b) => b.asked_at.getTime() - a.asked_at.getTime())[0] ?? null;
}

/**
 * A person's newest open ask while no blank sheets have reached them since it
 * (`reached`, the tag's rule), or null: what turns their coming bookings back
 * to "on the way" (4.4). A runner named on its run does not end it; a done
 * delivery or a handoff dated its day or later does (fix round 2, N1).
 */
export async function newestOpenAsk(db: Db, group: Group, personKey: string, now: Date): Promise<SheetAsk | null> {
	const newest = await newestAsk(db, group.id, personKey);
	return newest && !(await reached(db, group, newest, now)) ? newest : null;
}
