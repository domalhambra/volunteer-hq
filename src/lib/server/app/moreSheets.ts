import { and, eq, isNull } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { shortDateWords, shortName, todayIn, zonedInstant } from '../../schedule/dates';
import { isDrop, ownRows } from '../../schedule/handoffs';
import { isLiveRun } from '../../schedule/custody';
import { syncStack } from '../sync/sheetLog';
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
 * booking's sheets answer does (13.5): nothing reaches the Sheet log until a
 * giver is named on the ask (`giveAsk`, PF5, final review C1). One batch, under the group lock. Throws for mirror,
 * the petition off, an unknown person or a count outside 1 to 500: the page
 * checks those first.
 */
export async function askMore(
	db: Db,
	group: Group,
	personKey: string,
	a: { count: number; how: 'pickup' | 'dropoff' },
	now: Date
): Promise<{ id: string; comingShifts: number }> {
	const sent = { queued: false };
	const result = await inGroup(db, group.id, async (t) => {
		const done = await askMoreIn(t, group, personKey, a, now, { by: `volunteer:${personKey}`, batch: newBatch() });
		sent.queued = done.queued;
		return { id: done.id, comingShifts: done.comingShifts };
	});
	if (sent.queued) await flush(db, group.id, now);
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
): Promise<{ id: string; comingShifts: number; queued: boolean }> {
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
	const open = await newestOpenAsk(t, group, personKey, now);
	// Review Focus 4: a second ask the same day changes the first only while that one is unanswered (fix round 1, I1); newestOpenAsk answers only an unanswered one.
	const same = open && todayIn(group.time_zone, open.asked_at) === today ? open : null;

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
		const r = await syncStack(t, orgId, stackId);
		if (r && r.queued.length > 0) queued = true;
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
	return { id, comingShifts: coming.length, queued };
}

/**
 * Whether an open ask is still unanswered: its run still waits for a runner
 * (a moved drop-off), or it has no run and no blank sheets reached the person
 * after it, up to now: a done delivery's time after the ask, or a "Blank sheets
 * delivered" handoff dated the ask's day (group time) or later, up to today.
 * A handoff carries a day and no time, so one logged the day of the ask counts
 * as after it (final review I3). A handoff dated ahead has not happened yet.
 * Every reader of an ask uses this one rule: the status tag and a same-day
 * second ask (through `newestOpenAsk`) and the board (`unansweredFrom`).
 */
export async function unanswered(t: Db, group: Group, ask: SheetAsk, now: Date): Promise<boolean> {
	const scoped = forOrg(t, group.id);
	const runs = ask.run_id
		? await scoped.select(schema.sheet_run, eq(schema.sheet_run.id, ask.run_id))
		: await scoped.select(schema.sheet_run, eq(schema.sheet_run.person_key, ask.person_key));
	const handoffs = ask.run_id ? [] : await scoped.select(schema.handoff, eq(schema.handoff.person_key, ask.person_key));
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
	const mine = runs.filter((r) => r.person_key === ask.person_key);
	if (mine.some((r) => r.kind === 'delivery' && r.done_at && r.done_at > ask.asked_at && r.done_at <= now)) return false;
	const theirs = handoffs.filter((h) => h.person_key === ask.person_key);
	const askDay = todayIn(zone, ask.asked_at);
	const today = todayIn(zone, now);
	return !ownRows(theirs).some((h) => isDrop(h.what_happened) && h.date >= askDay && h.date <= today);
}

/**
 * The group's open asks (no `closed_at`), newest first, answered or not: the
 * board reads them all, so a run keeps the shift its ask named, and shows an
 * ask as a card only while `unansweredFrom` says it is unanswered.
 */
export async function openAsks(db: Db, orgId: string): Promise<SheetAsk[]> {
	const rows = await forOrg(db, orgId).select(schema.sheet_ask, isNull(schema.sheet_ask.closed_at));
	return rows.sort((a, b) => b.asked_at.getTime() - a.asked_at.getTime());
}

/**
 * A person's newest open ask while it is unanswered (`unanswered`), or null:
 * what turns their coming bookings back to "on the way" (4.4). Once blank
 * sheets reach them after it, it no longer counts, so the tag never stays on
 * the way after the sheets came (final review I3).
 */
export async function newestOpenAsk(db: Db, group: Group, personKey: string, now: Date): Promise<SheetAsk | null> {
	const sa = schema.sheet_ask;
	const rows = await forOrg(db, group.id).select(sa, and(eq(sa.person_key, personKey), isNull(sa.closed_at)));
	const newest = rows.sort((a, b) => b.asked_at.getTime() - a.asked_at.getTime())[0] ?? null;
	return newest && (await unanswered(db, group, newest, now)) ? newest : null;
}
