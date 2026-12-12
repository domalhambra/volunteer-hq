/**
 * A runner's scheduling link (9.2, G6, G11, G12, C3, C4): what they carry, their runs,
 * and the runs near them waiting for someone. Moved groups only.
 */
import { and, desc, eq, gte, inArray, isNull } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { HOLDS_SPOT } from '../db/schema';
import { addDays, dayWords, mondayOf, shortDateWords, shortName, todayIn, weekdayWords, whenWords, zonedInstant } from '../../schedule/dates';
import { areaWords, partLetters } from '../../schedule/planWords';
import { isBlankPickup, isLiveRun } from '../../schedule/custody';
import { handoffEffect, runnerStock } from '../../schedule/handoffs';
import { inGroup, insertTracked, newBatch, updateTracked } from './history';
import { revokeRunnerTokens } from './tokens';
import { appEdits } from './mode';
import { groupSettings } from './homeNumbers';
import { spotKeeper } from './settings';
import { firstName, HANDOFF_KINDS, isRunId, TURNED_IN, logDelivered, nameRunnerGiver, openRun, planRunIn, RECEIVED_OFF } from './petition';
import { partOfTown } from './volunteer';
import { bookingsWithDays, movedTo, notComeDue, servedBy } from './runFlags';
import type { NeedItem } from '../../schedule/needs';
import { reportedSheets, sheetCounts } from './sheetCounts';

export { runnerStock };

type Run = typeof schema.sheet_run.$inferSelect;
type Person = typeof schema.person.$inferSelect;

const filled = (v: string | null | undefined) => (v ?? '').trim() !== '';
/** "Fri Dec 11". */
export const formatDay = (iso: string) => `${dayWords(iso).split(' ')[0]} ${shortDateWords(iso)}`;

/** The refusal a second taker gets (G6: first come). */
export const TAKEN_FIRST = 'Someone took that one first.';
const NOT_A_RUNNER = 'Only people who deliver and pick up sheets can take a run.';
const NOT_YOURS = 'That run is not yours.';
const NOT_ASKED = 'That run is not open to take. Your organizer gives each run.';

/** "NE" as the two letters of a part of town, or null. */
const letters = (quadrant: string | null | undefined): string | null => {
	const part = partOfTown(quadrant);
	return part ? (part.startsWith('North') ? 'n' : 's') + (part.endsWith('east') ? 'e' : 'w') : null;
};

/** Same part of town, the next part over (one side shared), or across town. Unknown is across. */
export function nearness(a: string | null | undefined, b: string | null | undefined): 'same' | 'next' | 'across' {
	const x = letters(a);
	const y = letters(b);
	if (!x || !y) return 'across';
	if (x === y) return 'same';
	return x[0] === y[0] || x[1] === y[1] ? 'next' : 'across';
}
const ORDER = { same: 0, next: 1, across: 2 } as const;

/**
 * The street of an address with no house number and no unit (C4):
 * "12 Mock Ave NE, Apt 2" is "Mock Ave NE". Null for text that is not an
 * address, such as "after 5 pm".
 */
export function streetOf(address: string | null | undefined): string | null {
	const first = (address ?? '').split(',')[0].trim();
	const m = /^\d+[a-z]?(?:-\d+[a-z]?)?\s+(.+)$/i.exec(first);
	// A unit with no comma before it ("Apt 2", "#4", "Unit B") is cut too (M3).
	return m ? m[1].replace(/\s+(?:apt\.?|apartment|unit|suite|ste\.?|#)\s*\S*.*$/i, '').replace(/\s+#\S*.*$/, '').trim() || null : null;
}

/** The quadrant an address names ("NE" in "Mock Ave NE"), or null. */
const quadrantOf = (street: string | null) => /\b(NE|NW|SE|SW)\b/i.exec(street ?? '')?.[1].toUpperCase() ?? null;

/** The person a run is for, and their address: the run's own if it reads as one, else their home. */
const runAddress = (run: Run, p: Person | undefined) => {
	const own = (run.where_text ?? '').split(',')[0].trim();
	if (streetOf(own)) return own;
	return [p?.home_address, p?.unit].filter(filled).join(', ') || null;
};

export type NearRun = {
	runId: string;
	kind: 'delivery' | 'pickup';
	date: string;
	/** "Pick up signed sheets, Mock Ave NE": no house number, no name (C4). */
	words: string;
	street: string;
	area: string;
	near: 'same' | 'next' | 'across';
	/** M14: "NE", the run's part of town in letters, or null. */
	part: string | null;
	/** M14: a delivery's shift day (ISO), the shift it serves; null for a pickup or none found. */
	forShift: string | null;
	sheets: number | null;
	/** Spec 7: the first name of the organizer who asked the runners, for "Lea asked the runners"; null when not known. */
	askedBy: string | null;
	/** G18: the group's other runners, nearest the run first, for "Recommend someone else", with their part of town against the run and their runs this week. */
	runners: { key: string; name: string; area: string; runs: number }[];
};

/**
 * The runs asked of the runners (spec 7; was Sheets to move near you, G6, C4):
 * with the group's runner pool on, the live runs an organizer chose "Ask the
 * runners" on, with no runner, not the person's own, the person's part of town first, then the next part over, then
 * across town; soonest first within each. A delivery is listed while its day
 * is ahead, or past it once it lost its runner (dropped, never came); a pickup
 * until someone has the signatures. Only
 * the street and the part of town show.
 */
export async function openRunsNear(db: Db, orgId: string, personKey: string, today: string): Promise<NearRun[]> {
	// Spec 7: runs are given by an organizer. Only with the group's pool on does a run an organizer chose "Ask the runners" on show to every runner.
	const [group] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
	if (!group?.runner_pool) return [];
	const scoped = forOrg(db, orgId);
	const [all, people, bookings, shifts] = await Promise.all([scoped.select(schema.sheet_run), scoped.select(schema.person), scoped.select(schema.booking), scoped.select(schema.shift)]);
	const runs = all.filter((r) => !r.runner && r.asked);
	// M14: each person's held bookings with their days, for the shift a delivery serves.
	const dayOf = new Map(shifts.map((x) => [x.source_key, x.date]));
	const daysOf = (key: string) => bookings.filter((b) => b.person_key === key && dayOf.has(b.shift_key)).map((b) => ({ b, date: dayOf.get(b.shift_key)! }));
	const personOf = new Map(people.map((p) => [p.source_key, p]));
	const home = personOf.get(personKey)?.home_quadrant ?? null;
	// Runs this week, Monday to Sunday, for each runner a recommendation could name.
	const monday = mondayOf(today);
	const runsThisWeek = (key: string) => all.filter((r) => r.runner_key === key && isLiveRun(r) && r.date >= monday && r.date <= addDays(monday, 6)).length;
	const askers = new Map<string, string | null>();
	for (const r of runs) if (r.assigned_by && !askers.has(r.assigned_by)) askers.set(r.assigned_by, await giverFirst(db, orgId, r.assigned_by));
	return runs
		// A delivery that lost its runner (dropped, or the volunteer said it never came) stays on offer past its day.
		.filter((r) => openRun(r) && r.person_key !== personKey && (r.kind === 'pickup' || r.date >= today || r.flag === 'dropped' || r.flag === 'not_come'))
		.map((r): NearRun => {
			const p = personOf.get(r.person_key);
			const street = streetOf(runAddress(r, p)) ?? '';
			// The part of town of the run's own address, else of the volunteer's home (M3).
			const where = quadrantOf(street) ?? p?.home_quadrant ?? null;
			const area = partOfTown(where) ?? '';
			const what = isBlankPickup(r) ? 'Pick up blank sheets' : r.kind === 'pickup' ? 'Pick up signed sheets' : 'Drop off blank sheets';
			const served = r.kind === 'delivery' ? servedBy(r, daysOf(r.person_key), today, HOLDS_SPOT) : null;
			return {
				runId: r.id,
				kind: r.kind,
				date: r.date,
				words: [what, street || area].filter(Boolean).join(', '),
				street,
				area,
				near: nearness(home, where),
				part: partLetters(where),
				forShift: served ? dayOf.get(served.shift_key)! : null,
				sheets: r.sheets,
				askedBy: r.assigned_by ? (askers.get(r.assigned_by) ?? null) : null,
				runners: people
					.filter((x) => x.can_run_sheets && !x.archived && x.source_key !== personKey && x.source_key !== r.person_key)
					.sort((a, b) => ORDER[nearness(where, a.home_quadrant)] - ORDER[nearness(where, b.home_quadrant)] || (a.name ?? '').localeCompare(b.name ?? ''))
					.map((x) => ({
						key: x.source_key,
						name: x.name ?? 'A runner',
						area: areaWords({ part: partLetters(x.home_quadrant), near: nearness(where, x.home_quadrant) }),
						runs: runsThisWeek(x.source_key)
					}))
			};
		})
		.sort((a, b) => ORDER[a.near] - ORDER[b.near] || a.date.localeCompare(b.date));
}

/** The runner as the group knows them, when they may run sheets in a moved group; null otherwise. */
async function runnerIn(t: Db, orgId: string, personKey: string) {
	const [group] = await t.select().from(schema.org).where(eq(schema.org.id, orgId));
	if (!group || !appEdits(group.mode)) return null;
	const [p] = await forOrg(t, orgId).select(schema.person, eq(schema.person.source_key, personKey));
	return p && !p.archived ? { group, person: p } : null;
}

/** "the delivery to Rowan E., Dec 9" */
const runWords = (run: Run, p: Person | undefined) =>
	`the ${run.kind} ${run.kind === 'delivery' ? 'to' : 'from'} ${shortName(p?.name)}, ${shortDateWords(run.date)}`;

export type Saved = { ok: true; words: string; change: string } | { ok: false; why: string };

/** The newest history line on a record that is still standing, or null. */
async function lastLine(t: Db, orgId: string, table: string, key: string) {
	const c = schema.change;
	const rows = await forOrg(t, orgId).select(c, and(eq(c.table_name, table), eq(c.record_key, key), isNull(c.undone_at)));
	return rows.sort((a, b) => b.at.getTime() - a.at.getTime())[0] ?? null;
}

/**
 * "I'll call them" (spec 7; was "I'll take it", G6): the person becomes the run's runner, once, in one
 * transaction under the group's lock, so a second taker is told someone took
 * it first. The plans on the volunteer's open stack name the runner as their
 * giver in the same batch (G8), so one Undo on Updates puts the run back.
 * Refused for anyone not marked Can deliver and pick up, and for a run not
 * asked of the runners or a group with the pool off. Null for no such run or a
 * group that has not moved over.
 */
export async function takeRun(db: Db, orgId: string, personKey: string, runId: string): Promise<Saved | null> {
	if (!isRunId(runId)) return null;
	return inGroup(db, orgId, async (t) => {
		const found = await runnerIn(t, orgId, personKey);
		if (!found) return null;
		const { person } = found;
		if (!person.can_run_sheets) return { ok: false as const, why: NOT_A_RUNNER };
		const scoped = forOrg(t, orgId);
		const [run] = await scoped.select(schema.sheet_run, eq(schema.sheet_run.id, runId));
		if (!run) return null;
		const name = person.name ?? 'A runner';
		const [p] = await scoped.select(schema.person, eq(schema.person.source_key, run.person_key));
		const yours = `It's yours. ${firstName(p?.name)}'s number and address are on the run now. Your organizers see that you have it.`;
		// A second press (A7): the run is already this runner's, so say the same thing and write nothing.
		if (run.runner_key === personKey && openRun(run)) return { ok: true as const, words: yours, change: (await lastLine(t, orgId, 'sheet_run', run.id))?.id ?? '' };
		if (run.runner || !openRun(run) || run.person_key === personKey) return { ok: false as const, why: TAKEN_FIRST };
		// Spec 7: only a run asked of the runners, with the pool on, is anyone's to take.
		if (!found.group.runner_pool || !run.asked) return { ok: false as const, why: NOT_ASKED };
		const words = `${name} took ${runWords(run, p)}.`;
		const who = { by: `volunteer:${personKey}`, batch: newBatch() };
		await revokeRunnerTokens(t, orgId, run.id);
		const upd = await updateTracked(t, orgId, { ...who, words }, 'sheet_run', run.id, { runner: name, runner_key: personKey, runner_knows: true, // A new runner is a new delivery: `dropped` and `not_come` clear; `moved:` stays (S11, G14).
			...(run.flag === 'dropped' || run.flag === 'not_come' ? { flag: null } : {}) });
		// A pickup collects; only a delivery makes its runner the plan's giver (G8).
		if (p && run.kind === 'delivery') await nameRunnerGiver(t, orgId, who, p, { runner: name, runnerKey: personKey, date: run.date });
		// The mockup's words: the volunteer's number and address are on the run now.
		return { ok: true as const, words: yours, change: upd!.change };
	});
}

/** A live run still to do whose runner is this person, or null. */
async function myRun(t: Db, orgId: string, personKey: string, runId: string) {
	if (!isRunId(runId)) return null;
	const [run] = await forOrg(t, orgId).select(schema.sheet_run, eq(schema.sheet_run.id, runId));
	return run && run.runner_key === personKey && openRun(run) ? run : null;
}

/** "Got it, I'll go": the runner knows of the run (`runner_knows`), which On the way reads (G9). */
export async function gotItIllGo(db: Db, orgId: string, personKey: string, runId: string): Promise<Saved | null> {
	return inGroup(db, orgId, async (t) => {
		const found = await runnerIn(t, orgId, personKey);
		if (!found) return null;
		const run = await myRun(t, orgId, personKey, runId);
		if (!run) return { ok: false as const, why: NOT_YOURS };
		const [p] = await forOrg(t, orgId).select(schema.person, eq(schema.person.source_key, run.person_key));
		const upd = await updateTracked(t, orgId, { by: `volunteer:${personKey}`, words: `${found.person.name ?? 'The runner'} is going: ${runWords(run, p)}.` }, 'sheet_run', run.id, { runner_knows: true });
		return { ok: true as const, words: `Thank you. You are down for ${runWords(run, p)}.`, change: upd!.change };
	});
}

/**
 * The person on People an organizer runs sheets as (spec 7, Decision): matched
 * to their sign-in email, case and spaces ignored, not archived. Null for an
 * identity that is not an email, or an organizer with no such person.
 */
export async function personForOrganizer(t: Db, orgId: string, email: string | null | undefined): Promise<Person | null> {
	const key = (email ?? '').trim().toLowerCase();
	if (!key || key.startsWith('volunteer:') || !key.includes('@')) return null;
	const people = await forOrg(t, orgId).select(schema.person);
	return people.find((p) => !p.archived && (p.email ?? '').trim().toLowerCase() === key) ?? null;
}

/**
 * The first name of the organizer who gave a run (`assigned_by`, the same
 * identity `who.by` writes): the member's name, else the person on People
 * matched to their email, else null.
 */
export async function giverFirst(t: Db, orgId: string, by: string | null | undefined): Promise<string | null> {
	const key = (by ?? '').trim().toLowerCase();
	if (!key || key.startsWith('volunteer:')) return null;
	const [m] = await forOrg(t, orgId).select(schema.member, eq(schema.member.email, key));
	if (m?.name) return firstName(m.name);
	const p = await personForOrganizer(t, orgId, key);
	return p?.name ? firstName(p.name) : null;
}

/** "Tue 9 Dec": a run's day in the mockup's short words. */
export const runDayWords = (iso: string) => `${dayWords(iso)} ${shortDateWords(iso).split(' ')[0]}`;

/**
 * "I can't do it" (spec 7): the run loses its runner and goes back to the
 * organizer who gave it (`assigned_by`), named in the words; the plans that
 * named this runner as the giver no longer do. One batch, with Undo. Nothing is
 * deleted (S11). A run asked of the runners stays asked.
 */
export async function cantDo(db: Db, orgId: string, personKey: string, runId: string): Promise<Saved | null> {
	return inGroup(db, orgId, async (t) => {
		const found = await runnerIn(t, orgId, personKey);
		if (!found) return null;
		const run = await myRun(t, orgId, personKey, runId);
		if (!run) {
			// A second press (A7): the run went back and nobody has touched it since, so say the same thing and write nothing.
			const [gone] = isRunId(runId) ? await forOrg(t, orgId).select(schema.sheet_run, eq(schema.sheet_run.id, runId)) : [];
			const line = gone && !gone.runner_key && !gone.runner && openRun(gone) ? await lastLine(t, orgId, 'sheet_run', gone.id) : null;
			if (gone && line?.by === `volunteer:${personKey}`) {
				const [q] = await forOrg(t, orgId).select(schema.person, eq(schema.person.source_key, gone.person_key));
				const back = (await giverFirst(t, orgId, gone.assigned_by)) ?? 'Your organizer';
				return { ok: true as const, words: `Done. ${back} gets ${runDayWords(gone.date)}'s run for ${firstName(q?.name)} back to give to someone else.`, change: line.id };
			}
			return { ok: false as const, why: NOT_YOURS };
		}
		const scoped = forOrg(t, orgId);
		const [p] = await scoped.select(schema.person, eq(schema.person.source_key, run.person_key));
		const giver = (await giverFirst(t, orgId, run.assigned_by)) ?? 'Your organizer';
		const who = { by: `volunteer:${personKey}`, batch: newBatch() };
		// `dropped` keeps the red Updates item up until someone takes the run (S11). The old runner's links stop (C1).
		await revokeRunnerTokens(t, orgId, run.id);
		const upd = await updateTracked(t, orgId, { ...who, words: `${found.person.name ?? 'The runner'} can't do ${runWords(run, p)}. It goes back to ${giver}.` }, 'sheet_run', run.id, {
			runner: null,
			runner_key: null,
			runner_knows: false,
			// An earlier flag (moved, not_come) stays, so its item stays (S11); a plain run is dropped.
			flag: run.flag ?? 'dropped'
		});
		const stacks = await scoped.select(schema.sheet_stack, and(eq(schema.sheet_stack.person_key, run.person_key), isNull(schema.sheet_stack.closed_at)));
		const plans = stacks.length ? await scoped.select(schema.sheet_plan, inArray(schema.sheet_plan.stack_id, stacks.map((s) => s.id))) : [];
		// Only a delivery named its runner the giver; a pickup never touched the plan.
		for (const plan of plans.filter((x) => run.kind === 'delivery' && x.giver_kind === 'runner' && x.giver === personKey))
			await updateTracked(t, orgId, { ...who, words: `${shortName(p?.name)} has no giver yet.` }, 'sheet_plan', plan.id, { assigned_at: null, assigned_by: null, giver_kind: null, giver: null, giver_day: null });
		// The mockup's words: "Done. Lea gets Mon 14 Dec's run for Sam back to give to someone else."
		return { ok: true as const, words: `Done. ${giver} gets ${runDayWords(run.date)}'s run for ${firstName(p?.name)} back to give to someone else.`, change: upd!.change };
	});
}

/**
 * The Petition Keeper a runner brings signed sheets to and gets blank sheets
 * from: the first drop spot whose taker is a member (`spotKeeper`, as Settings
 * reads it), by first name, with the spot. Null with none.
 */
async function keeperOf(t: Db, group: typeof schema.org.$inferSelect): Promise<{ first: string; spot: string } | null> {
	const team = await forOrg(t, group.id).select(schema.member);
	for (const spot of group.drop_spots) {
		const k = spotKeeper(spot, team);
		if (k) return { first: firstName(k.name), spot: spot.name };
	}
	return null;
}

/** The group's Petition Keeper (G12, G17), or null. */
export async function petitionKeeper(db: Db, orgId: string): Promise<{ first: string; spot: string } | null> {
	const [group] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
	return group ? keeperOf(db, group) : null;
}

/** A blank count is null when the ledger reads below zero: stock never logged is not known, and never shows negative. */
export type Carried = { blank: number | null; signed: { from: string; sheets: number; since: string; due: string; keeper: string | null }[]; signedTotal: number };

/**
 * What you're carrying (G11): blank sheets on the runner ledger (C3), and the
 * signed sheets the runner picked up ("Signed sheets with runner" with their
 * key) that no receipt has taken back yet. `due` is the overdue days setting
 * from the pickup; `keeper` the Petition Keeper's first name.
 */
export async function carrying(db: Db, orgId: string, personKey: string): Promise<Carried> {
	const [group] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
	const scoped = forOrg(db, orgId);
	const [handoffs, people] = await Promise.all([scoped.select(schema.handoff), scoped.select(schema.person)]);
	const { overdueDays } = await groupSettings(db, group);
	const keeper = await keeperOf(db, group);
	const blank = runnerStock(handoffs, personKey);
	return { blank: blank < 0 ? null : blank, signed: signedHeld(handoffs, people, personKey, overdueDays, keeper?.first ?? null), signedTotal: signedTotal(handoffs, personKey) };
}

/** The signed sheets a runner picked up that no receipt has taken back yet, oldest first (G11). Pure: `carrying` and the Runners tab read it. */
export function signedHeld(
	handoffs: (typeof schema.handoff.$inferSelect)[],
	people: Person[],
	personKey: string,
	overdueDays: number,
	keeper: string | null
): Carried['signed'] {
	return handoffs
		// A row on the runner themselves is a count the runner corrected (`setCarrying`), not a pickup: `signedTotal` reads it.
		.filter((h) => h.runner_key === personKey && h.person_key !== personKey && h.what_happened === HANDOFF_KINDS['with-runner'])
		// Any receipt since the pickup (the keeper's, or the organizer's Got them) brings them back.
		.filter((h) => !handoffs.some((x) => x.person_key === h.person_key && x.date >= h.date && handoffEffect(x.what_happened) === 'back'))
		.sort((a, b) => a.date.localeCompare(b.date))
		.map((h) => ({
			from: firstName(people.find((p) => p.source_key === h.person_key)?.name ?? h.volunteer),
			sheets: h.sheets ?? 0,
			since: h.date,
			due: addDays(h.date, overdueDays),
			keeper
		}));
}

/**
 * The signed sheets a runner has with them (spec 7): the pickups not taken back
 * (`signedHeld`), plus the counts the runner corrected (`setCarrying`, rows on
 * the runner, more or fewer) since the keeper last took sheets from them.
 * Never below zero.
 */
export function signedTotal(handoffs: (typeof schema.handoff.$inferSelect)[], runnerKey: string): number {
	const held = handoffs
		.filter((h) => h.runner_key === runnerKey && h.person_key !== runnerKey && h.what_happened === HANDOFF_KINDS['with-runner'])
		.filter((h) => !handoffs.some((x) => x.person_key === h.person_key && x.date >= h.date && handoffEffect(x.what_happened) === 'back'))
		.reduce((n, h) => n + (h.sheets ?? 0), 0);
	// A hand-in to the keeper empties the car: a correction before the last one no longer counts.
	const lastIn = handoffs.filter((h) => h.runner_key === runnerKey && h.what_happened === TURNED_IN).reduce((d, h) => (h.date > d ? h.date : d), '');
	const fixed = handoffs
		.filter((h) => h.runner_key === runnerKey && h.person_key === runnerKey && h.what_happened === HANDOFF_KINDS['with-runner'] && h.date >= lastIn)
		.reduce((n, h) => n + (h.sheets ?? 0), 0);
	return Math.max(0, held + fixed);
}

export type StockLine = { id: string; words: string | null; short: boolean };

/**
 * Stock against runs (G12): each delivery ahead with the blank sheets left
 * before it. "Needs 40. You have 60." or, short, "Needs 25. After Rowan's drop
 * you have 20. Get 5 more from Dana first." A pickup needs no blank sheets and
 * has no line. Short is a note, not a refusal. With the stock not known
 * (`blank` null), the line is the need alone: "Needs 40." No count shows below zero.
 */
export function stockAfter(runs: { id: string; kind: 'delivery' | 'pickup'; first: string; sheets: number | null }[], blank: number | null, keeper: string | null): StockLine[] {
	let left = blank ?? 0;
	let after: string | null = null;
	return runs.map((r) => {
		if (r.kind !== 'delivery' || r.sheets === null) return { id: r.id, words: null, short: false };
		if (blank === null) return { id: r.id, words: `Needs ${r.sheets}.`, short: false };
		const shown = Math.max(0, left);
		const have = after ? `After ${after}'s drop you have ${shown}.` : `You have ${shown}.`;
		const short = r.sheets > left;
		const more = short ? ` Get ${r.sheets - Math.max(0, left)} more from ${keeper ?? 'the Petition Keeper'} first.` : '';
		const line = { id: r.id, words: `Needs ${r.sheets}. ${have}${more}`, short };
		left -= r.sheets;
		after = r.first;
		return line;
	});
}

/** B3: who signed sheets go to, in one sentence's words: "Dana, the Petition Keeper", else "the Petition Keeper". */
export const keeperWho = (keeper: string | null) => (keeper ? `${keeper}, the Petition Keeper` : 'the Petition Keeper');

/** The keeper line on signed sheets (G11): "Bring the 10 signed sheets to Dana, the Petition Keeper, by Fri Dec 11. ..." */
export function keeperLine(s: { sheets: number; due: string; keeper: string | null }, spot: string | null): string {
	const n = `${s.sheets} signed ${s.sheets === 1 ? 'sheet' : 'sheets'}`;
	// B3: the Petition Keeper is a person (Dom, 2026-12-06): named where on file, never "your organizer".
	if (!s.keeper) return `Bring the ${n} to the Petition Keeper by ${formatDay(s.due)}. They count as back when the Petition Keeper says they arrived.`;
	const at = spot ? ` ${s.keeper} is at ${placeWords(spot)}.` : '';
	return `Bring the ${n} to ${s.keeper}, the Petition Keeper, by ${formatDay(s.due)}.${at} They count as back when ${s.keeper} says they arrived.`;
}

/** A drop spot in a sentence: "Campaign office" reads "the campaign office"; a name with capitals stays as typed. */
export function placeWords(spot: string): string {
	const words = spot.trim().split(/\s+/);
	if (words.length > 1 && words.slice(1).every((w) => w === w.toLowerCase())) return `the ${words[0].toLowerCase()} ${words.slice(1).join(' ')}`;
	return spot.trim();
}

/**
 * "Own shift, from stock" (C3): a runner's own shift takes `sheets` from their
 * stock. One handoff on the runner with their key, so it counts on both
 * ledgers: out on their own, off the stock. With Undo. Refused for a booking
 * that is not theirs or a count below one.
 */
export async function fromStock(db: Db, orgId: string, runnerKey: string, bookingKey: string, sheets: number): Promise<Saved | null> {
	return inGroup(db, orgId, async (t) => {
		const found = await runnerIn(t, orgId, runnerKey);
		if (!found) return null;
		const { group, person } = found;
		if (!person.can_run_sheets) return { ok: false as const, why: NOT_A_RUNNER };
		if (!Number.isInteger(sheets) || sheets < 1) return { ok: false as const, why: 'Write how many sheets, 1 or more.' };
		const scoped = forOrg(t, orgId);
		const [b] = await scoped.select(schema.booking, eq(schema.booking.source_key, bookingKey));
		if (!b || b.person_key !== runnerKey || !HOLDS_SPOT.includes(b.state)) return { ok: false as const, why: 'That shift is not yours.' };
		const [shift] = await scoped.select(schema.shift, eq(schema.shift.source_key, b.shift_key));
		const n = `${sheets} ${sheets === 1 ? 'sheet' : 'sheets'}`;
		const words = `${shortName(person.name)} took ${n} from stock for their shift${shift ? ` on ${shortDateWords(shift.date)}` : ''}.`;
		// A second press (A7): the same words by the same runner in the last few minutes are the same press.
		const c = schema.change;
		const recent = (await scoped.select(c, and(eq(c.table_name, 'handoff'), eq(c.by, `volunteer:${runnerKey}`), eq(c.words, words), isNull(c.undone_at), gte(c.at, new Date(Date.now() - 5 * 60_000))))).sort((x, y) => y.at.getTime() - x.at.getTime())[0];
		if (recent) return { ok: true as const, words: `Saved. ${n} from your stock for your shift.`, change: recent.id };
		const { change } = await insertTracked(t, orgId, { by: `volunteer:${runnerKey}`, words }, 'handoff', {
			source_key: `app:${randomUUID()}`,
			source_row: 0,
			person_key: runnerKey,
			date: todayIn(group.time_zone),
			what_happened: HANDOFF_KINDS['own-from-stock'],
			volunteer: person.name,
			handed_by_or_to: null,
			sheets,
			signatures: null,
			where_text: null,
			runner_key: runnerKey
		});
		return { ok: true as const, words: `Saved. ${n} from your stock for your shift.`, change };
	});
}

/** The longest When and where line kept: one line for people, not a note. */
export const WHEN_WHERE_MAX = 200;

/**
 * When and where (spec 7, 10): one free-text line on a live run, saved by its
 * runner (`by` is `volunteer:<their key>`) or by an organizer of the group
 * (`by` is the member's email), with who saved it and when. A runner who saves
 * it knows of the run (`runner_knows`). Tracked, with Undo, under the group's
 * lock. Moved groups only (runs are moved-only today); null for no such run
 * or another mode.
 */
export async function setWhenWhere(db: Db, orgId: string, by: string, runId: string, text: string): Promise<Saved | null> {
	if (!isRunId(runId)) return null;
	const line = text.replace(/\s+/g, ' ').trim();
	return inGroup(db, orgId, async (t) => {
		const [group] = await t.select().from(schema.org).where(eq(schema.org.id, orgId));
		if (!group || !appEdits(group.mode)) return null;
		const scoped = forOrg(t, orgId);
		const [run] = await scoped.select(schema.sheet_run, eq(schema.sheet_run.id, runId));
		if (!run || !openRun(run)) return null;
		const runner = by.startsWith('volunteer:') ? by.slice('volunteer:'.length) : null;
		if (runner !== null) {
			if (run.runner_key !== runner) return { ok: false as const, why: NOT_YOURS };
		} else {
			const [m] = await scoped.select(schema.member, eq(schema.member.email, by.trim().toLowerCase()));
			if (m?.role !== 'organizer') return { ok: false as const, why: 'Only an organizer or the runner can set when and where.' };
		}
		if (!line) return { ok: false as const, why: "Type when and where, for example Mon 9 am, at Sam's door." };
		if (line.length > WHEN_WHERE_MAX) return { ok: false as const, why: `Keep it to one line, ${WHEN_WHERE_MAX} letters or fewer.` };
		const [p] = await scoped.select(schema.person, eq(schema.person.source_key, run.person_key));
		// The same line again from the same person (A7) saves nothing new: the stamp stays as it was.
		const same = run.when_where === line && run.when_where_by === by && (runner === null || run.runner_knows);
		const upd = same
			? { change: (await lastLine(t, orgId, 'sheet_run', run.id))?.id ?? '' }
			: await updateTracked(t, orgId, { by, words: `When and where for ${runWords(run, p)}: ${line}` }, 'sheet_run', run.id, {
			when_where: line,
			when_where_by: by,
			when_where_at: new Date(),
			...(runner !== null ? { runner_knows: true } : {})
		}).then((u) => u!);
		const giver = runner !== null ? await giverFirst(t, orgId, run.assigned_by) : null;
		const sees = runner === null ? (run.runner ? `${firstName(run.runner)} sees it on the run too.` : '') : `${giver ?? 'Your organizer'} sees when and where.`;
		return { ok: true as const, words: `Saved.${sees ? ` ${sees}` : ''}`, change: upd.change };
	});
}

/**
 * "How many sheets do you have with you right now?" (spec 7): the runner's
 * typed counts become the ledger's. The difference is written as at most one
 * handoff each way, in one batch with Undo: blank sheets as a stock row on the
 * runner (more: "Blank sheets delivered"; fewer: "Sheets passed to someone
 * else"), signed sheets as one "Signed sheets with runner" row on the runner
 * holding the difference, which `signedTotal` reads. Nothing written when the
 * counts already match. A blank ledger never logged counts from zero.
 */
export async function setCarrying(db: Db, orgId: string, runnerKey: string, blank: number, signed: number): Promise<Saved | null> {
	return inGroup(db, orgId, async (t) => {
		const found = await runnerIn(t, orgId, runnerKey);
		if (!found) return null;
		const { group, person } = found;
		if (!person.can_run_sheets) return { ok: false as const, why: NOT_A_RUNNER };
		const whole = (n: number) => Number.isInteger(n) && n >= 0 && n <= 10_000;
		if (!whole(blank) || !whole(signed)) return { ok: false as const, why: 'Type both numbers.' };
		const scoped = forOrg(t, orgId);
		const rows = await scoped.select(schema.handoff);
		const nowSigned = signedTotal(rows, runnerKey);
		const today = todayIn(group.time_zone);
		const who = { by: `volunteer:${runnerKey}`, batch: newBatch() };
		const name = person.name ?? 'The runner';
		const sheetsN = (n: number, kind: string) => `${n} ${kind} ${n === 1 ? 'sheet' : 'sheets'}`;
		const row = (what: string, sheets: number) => ({
			source_key: `app:${randomUUID()}`,
			source_row: 0,
			person_key: runnerKey,
			date: today,
			what_happened: what,
			volunteer: person.name,
			handed_by_or_to: person.name,
			sheets,
			signatures: null,
			where_text: null,
			runner_key: runnerKey
		});
		let change: string | null = null;
		// The stock row moves the ledger to the typed count, so a stock never logged (below zero) ends at what was typed too.
		const blankDiff = blank - runnerStock(rows, runnerKey);
		if (blankDiff !== 0) {
			const more = blankDiff > 0;
			const words = `${name} says they have ${sheetsN(blank, 'blank')} (${more ? 'up' : 'down'} ${Math.abs(blankDiff)}).`;
			const made = await insertTracked(t, orgId, { ...who, words }, 'handoff', row(more ? HANDOFF_KINDS['dropped-off'] : HANDOFF_KINDS['passed-on'], Math.abs(blankDiff)));
			change ??= made.change;
		}
		const signedDiff = signed - nowSigned;
		if (signedDiff !== 0) {
			const words = `${name} says they have ${sheetsN(signed, 'signed')} (${signedDiff > 0 ? 'up' : 'down'} ${Math.abs(signedDiff)}).`;
			const made = await insertTracked(t, orgId, { ...who, words }, 'handoff', row(HANDOFF_KINDS['with-runner'], signedDiff));
			change ??= made.change;
		}
		if (!change) return { ok: false as const, why: `Those are the counts we have: ${blank} blank and ${signed} signed sheets.` };
		return { ok: true as const, words: `Saved. You have ${blank} blank and ${signed} signed sheets.`, change };
	});
}

/** A run of this runner's, with the full name and address now it is theirs (C4). */
export type MyRun = {
	id: string;
	kind: 'delivery' | 'pickup';
	date: string;
	name: string;
	first: string;
	address: string | null;
	note: string | null;
	sheets: number | null;
	/** On a pickup: the sheet count the volunteer reported, the prefill for Done (G13). */
	reported: number | null;
	knows: boolean;
	/** A line about a flag on the run: "Rowan says the sheets haven't come." (G14) or "Rowan moved to Sat Dec 12." (S11). */
	line: string | null;
	/** The volunteer's phone, for Call and Text (spec 7): only on the runner's own runs. */
	phone: string | null;
	/** When and where (spec 7), or null before anyone saved it. */
	whenWhere: string | null;
	/** The first name of the organizer who gave the run, for "Assigned to you by <name>"; null when none did. */
	giver: string | null;
	/** The volunteer's shift the run serves: its day, time and place, or null when none is found. */
	shift: { date: string; start: string; end: string; place: string | null } | null;
	/** Blank sheets back from a dropped shift (`isBlankPickup`), not signed sheets. */
	blank: boolean;
};

/** Your runs: the live runs still to do whose runner is this person, soonest first. */
export async function myRuns(db: Db, orgId: string, personKey: string, today?: string): Promise<MyRun[]> {
	const scoped = forOrg(db, orgId);
	const [runs, people] = await Promise.all([scoped.select(schema.sheet_run, eq(schema.sheet_run.runner_key, personKey)), scoped.select(schema.person)]);
	const open = runs.filter(openRun);
	const reported = new Map(await Promise.all(open.map(async (r) => [r.id, await reportedSheets(db, orgId, r)] as const)));
	const givers = new Map<string, string | null>();
	for (const r of open) if (r.assigned_by && !givers.has(r.assigned_by)) givers.set(r.assigned_by, await giverFirst(db, orgId, r.assigned_by));
	const shifts = new Map<string, MyRun['shift']>();
	for (const r of open) shifts.set(r.id, await runShift(db, orgId, r, today ?? r.date));
	return open
		.sort((a, b) => a.date.localeCompare(b.date))
		.map((r) => {
			const p = people.find((x) => x.source_key === r.person_key);
			const address = runAddress(r, p);
			// The run's words past the address ("after 5 pm"), shown as a note.
			const text = (r.where_text ?? '').trim();
			const note = address && text.startsWith(address) ? text.slice(address.length).replace(/^[,\s]+/, '') : text;
			return {
				id: r.id,
				kind: r.kind,
				date: r.date,
				name: p?.name ?? 'Someone',
				first: firstName(p?.name),
				address,
				note: note || null,
				sheets: r.sheets,
				reported: reported.get(r.id) ?? null,
				knows: r.runner_knows,
				line: runLine(r, firstName(p?.name)),
				phone: p?.phone?.trim() || null,
				whenWhere: r.when_where,
				giver: r.assigned_by ? (givers.get(r.assigned_by) ?? null) : null,
				shift: shifts.get(r.id) ?? null,
				blank: isBlankPickup(r)
			};
		});
}

/** The volunteer's shift a run serves (spec 7): a pickup's own booking, else the booking the delivery is for. */
async function runShift(db: Db, orgId: string, r: Run, from: string): Promise<MyRun['shift']> {
	const scoped = forOrg(db, orgId);
	const days = await bookingsWithDays(db, orgId, r.person_key);
	const b = r.kind === 'pickup' && r.booking_key ? days.find((x) => x.b.source_key === r.booking_key)?.b : servedBy(r, days, from, HOLDS_SPOT);
	if (!b) return null;
	const [shift] = await scoped.select(schema.shift, eq(schema.shift.source_key, b.shift_key));
	if (!shift) return null;
	const [place] = shift.place_key ? await scoped.select(schema.place, eq(schema.place.source_key, shift.place_key)) : [];
	return { date: shift.date, start: shift.start_time, end: shift.end_time, place: place?.name ?? null };
}

/** The runner's line on a flagged run (G14, S11), or null. */
function runLine(r: Run, first: string): string | null {
	// The mockup's words (thread 8a360375): the runner learns what to do if they did deliver.
	if (r.flag === 'not_come') return `${first} says the sheets haven't come. If you delivered them, press Done and your organizer sees both.`;
	const to = movedTo(r.flag);
	return to ? `${first} moved to ${formatDay(to)}. Your organizer may change this run.` : null;
}

const sheetsWord = (n: number | null) => (n === null ? 'sheets' : `${n} ${n === 1 ? 'sheet' : 'sheets'}`);

/**
 * Deliveries of this runner's that are off the plan, still ahead (S11): "Rowan
 * cancelled. Keep the 40 sheets for another run." when the shift the delivery
 * served was cancelled, else that the run is off. No keys.
 */
export async function calledOff(db: Db, orgId: string, personKey: string, today: string): Promise<{ id: string; title: string; when: string; line: string }[]> {
	const scoped = forOrg(db, orgId);
	const runs = (await scoped.select(schema.sheet_run, eq(schema.sheet_run.runner_key, personKey))).filter(
		// A called-off pickup shows for a week past its day, so the runner learns the sheets are in.
		(r) => !r.done_at && (r.flag === 'cancelled' || r.flag === 'cancelled-kept') && r.date >= (r.kind === 'delivery' ? today : addDays(today, -7))
	);
	const out = [];
	for (const r of runs.sort((a, b) => a.date.localeCompare(b.date))) {
		const [p] = await scoped.select(schema.person, eq(schema.person.source_key, r.person_key));
		const first = firstName(p?.name);
		if (r.kind === 'pickup') {
			// Blank sheets back are never called off by a receipt (callOffPickup leaves them alone).
			if (r.blank) {
				out.push({ id: r.id, title: `Pick up blank sheets from ${p?.name ?? 'Someone'}`, when: formatDay(r.date), line: 'Your organizer took this pickup off the plan. Nothing to collect.' });
				continue;
			}
			// Only a receipt means the campaign has the sheets; otherwise an organizer took the run off the plan.
			const off = await whoCalledOff(db, orgId, r.id);
			const line = off.received ? `The campaign has ${first}'s signed sheets. No pickup needed.` : `${off.who} took this pickup off the plan. Nothing to collect. If you already have ${first}'s sheets, bring them to ${keeperWho((await petitionKeeper(db, orgId))?.first ?? null)}.`;
			out.push({ id: r.id, title: `Pick up signed sheets from ${p?.name ?? 'Someone'}`, when: formatDay(r.date), line });
			continue;
		}
		const keep = `Keep the ${sheetsWord(r.sheets)} for another run.`;
		out.push({
			id: r.id,
			title: `Drop off ${sheetsWord(r.sheets)} to ${p?.name ?? 'Someone'}`,
			when: formatDay(r.date),
			line: (await cancelledByBooking(db, orgId, r, today)) ? `${first} cancelled. ${keep}` : `This run is off. ${keep}`
		});
	}
	return out;
}

/** Whether the shift a delivery served was cancelled: of the person's bookings held or cancelled, the one it served is cancelled. */
async function cancelledByBooking(t: Db, orgId: string, r: Run, today: string): Promise<boolean> {
	const days = await bookingsWithDays(t, orgId, r.person_key);
	return servedBy(r, days, today, [...HOLDS_SPOT, 'cancelled'])?.state === 'cancelled';
}

/** A delivery to this volunteer still to do, with a runner named, or null. */
async function myDelivery(t: Db, orgId: string, personKey: string, runId: string) {
	if (!isRunId(runId)) return null;
	const [run] = await forOrg(t, orgId).select(schema.sheet_run, eq(schema.sheet_run.id, runId));
	return run && run.person_key === personKey && run.kind === 'delivery' && (!!run.runner || run.flag === 'not_come') && openRun(run) ? run : null;
}

/** The volunteer's scheduling link may say what came: a moved group with the petition on. */
async function volunteerIn(t: Db, orgId: string, personKey: string) {
	const [group] = await t.select().from(schema.org).where(eq(schema.org.id, orgId));
	if (!group || !appEdits(group.mode) || !group.petition_on) return null;
	const [p] = await forOrg(t, orgId).select(schema.person, eq(schema.person.source_key, personKey));
	return p ? { group, person: p } : null;
}

const NOT_YOUR_SHEETS = 'Those sheets are not on your list any more.';

/**
 * "I got them" (G14, C2): the one who received says so (P1). Logs Blank
 * sheets delivered and closes the run through `logDelivered` (PF28), the same
 * helper the runner's Done uses, in one batch with Undo.
 */
export async function gotBlank(db: Db, orgId: string, personKey: string, runId: string): Promise<Saved | null> {
	return inGroup(db, orgId, async (t) => {
		if (!(await volunteerIn(t, orgId, personKey))) return null;
		const run = await myDelivery(t, orgId, personKey, runId);
		if (!run) {
			// A second press (A7): this volunteer's own delivery is already on the record, so say the same thing and write nothing.
			const [done] = isRunId(runId) ? await forOrg(t, orgId).select(schema.sheet_run, eq(schema.sheet_run.id, runId)) : [];
			if (done && done.person_key === personKey && done.kind === 'delivery' && done.done_at && done.runner) return { ok: true as const, words: 'Thank you. Your sheets are on the record.', change: (await lastLine(t, orgId, 'sheet_run', done.id))?.id ?? '' };
			return { ok: false as const, why: NOT_YOUR_SHEETS };
		}
		const batch = newBatch();
		// The volunteer has them: a "haven't come" they said earlier is settled by them (G14).
		if (run.flag === 'not_come') await updateTracked(t, orgId, { by: `volunteer:${personKey}`, batch, words: `${run.runner ? `${shortName(run.runner)}'s sheets` : 'The sheets'} came after all.` }, 'sheet_run', run.id, { flag: null });
		const change = await logDelivered(t, orgId, `volunteer:${personKey}`, run.id, batch);
		return { ok: true as const, words: 'Thank you. Your sheets are on the record.', change };
	});
}

/**
 * "They haven't come" (G14): from the run's date on, flags the run
 * `not_come`. No sheets move (nobody received any). Updates shows
 * `run-not-come` at once.
 */
export async function notCome(db: Db, orgId: string, personKey: string, runId: string, today: string): Promise<Saved | null> {
	return inGroup(db, orgId, async (t) => {
		const found = await volunteerIn(t, orgId, personKey);
		if (!found) return null;
		const run = await myDelivery(t, orgId, personKey, runId);
		if (!run) return { ok: false as const, why: NOT_YOUR_SHEETS };
		// A second press (A7): already said, so say the same thank-you and write nothing.
		if (run.flag === 'not_come') return { ok: true as const, words: notComeThanks(run), change: (await lastLine(t, orgId, 'sheet_run', run.id))?.id ?? '' };
		if (run.date > today) return { ok: false as const, why: `The sheets are due ${formatDay(run.date)}. Tell us then if they have not come.` };
		const words = `${shortName(found.person.name)} says the ${sheetsWord(run.sheets)} from ${run.runner} haven't come.`;
		const upd = await updateTracked(t, orgId, { by: `volunteer:${personKey}`, words }, 'sheet_run', run.id, { flag: 'not_come' });
		return { ok: true as const, words: notComeThanks(run), change: upd!.change };
	});
}

/** M17: the one thank-you after "They haven't come", with the giver and the day they were due. */
function notComeThanks(r: Pick<Run, 'runner' | 'date'>): string {
	const who = r.runner ? `${firstName(r.runner)} was due ${formatDay(r.date)}. ` : '';
	return `Thanks, we told your organizer. ${who}Someone will be in touch before your shift.`;
}

/** "They came after all" (G14): clears `not_come`, so "I got them" shows again. */
export async function cameAfterAll(db: Db, orgId: string, personKey: string, runId: string): Promise<Saved | null> {
	return inGroup(db, orgId, async (t) => {
		const found = await volunteerIn(t, orgId, personKey);
		if (!found) return null;
		const run = await myDelivery(t, orgId, personKey, runId);
		if (!run) return { ok: false as const, why: NOT_YOUR_SHEETS };
		const again = 'Good. Press I got them when you have them in hand.';
		// A second press (A7): the flag is already clear, so say the same thing and write nothing.
		if (run.flag !== 'not_come') return { ok: true as const, words: again, change: (await lastLine(t, orgId, 'sheet_run', run.id))?.id ?? '' };
		const words = `${shortName(found.person.name)} says the sheets${run.runner ? ` from ${run.runner}` : ''} came after all.`;
		const upd = await updateTracked(t, orgId, { by: `volunteer:${personKey}`, words }, 'sheet_run', run.id, { flag: null });
		return { ok: true as const, words: again, change: upd!.change };
	});
}

export type YourSheets = {
	id: string;
	/** "Saturday": the day of the shift the sheets are for. */
	day: string;
	/** The runner's first name, for the giver chip. */
	giver: string;
	initials: string;
	/** "40 sheets, Thu Dec 10 to 12 Sample St NE". */
	badge: string;
	/** The booking the sheets are for (B15), or null. */
	bookingKey: string | null;
	sheets: number | null;
	/** "Thu Dec 10 to 12 Sample St NE", under the count on the badge (M16). */
	what: string;
	/** "Thanks, we told your organizer. Dell was due Thu Dec 10. ..." once they said the sheets have not come (M17). */
	thanks: string;
	/** "They haven't come" shows from the run's date on. */
	canSayNotCome: boolean;
	notCome: boolean;
	/** Due today or past: "I got them" may lead the page (G21). */
	due: boolean;
};

/**
 * Your sheets (G14): each delivery to the volunteer with a runner named, still
 * to do, soonest first, for the shift it serves.
 */
export async function yourSheets(db: Db, orgId: string, personKey: string, today: string): Promise<YourSheets[]> {
	const scoped = forOrg(db, orgId);
	const [runs, [p], days] = await Promise.all([
		scoped.select(schema.sheet_run, and(eq(schema.sheet_run.person_key, personKey), eq(schema.sheet_run.kind, 'delivery'))),
		scoped.select(schema.person, eq(schema.person.source_key, personKey)),
		bookingsWithDays(db, orgId, personKey)
	]);
	return runs
		// A run whose runner gave it back after "They haven't come" stays, so the volunteer keeps "They came after all".
		.filter((r) => (!!r.runner || r.flag === 'not_come') && openRun(r))
		.sort((a, b) => a.date.localeCompare(b.date))
		.map((r) => {
			const served = servedBy(r, days, today, HOLDS_SPOT);
			const day = served ? days.find((x) => x.b.source_key === served.source_key)!.date : r.date;
			const to = runAddress(r, p);
			const giver = r.runner ? firstName(r.runner) : 'Not named yet';
			const what = `${formatDay(r.date)}${to ? ` to ${to}` : ''}`;
			return {
				id: r.id,
				bookingKey: served?.source_key ?? null,
				sheets: r.sheets,
				what,
				thanks: notComeThanks(r),
				day: weekdayWords(day),
				giver,
				initials: (r.runner ?? '')
					.trim()
					.split(/\s+/)
					.map((w) => w[0] ?? '')
					.join('')
					.slice(0, 2)
					.toUpperCase(),
				badge: `${sheetsWord(r.sheets)}, ${what}`,
				canSayNotCome: r.date <= today,
				notCome: r.flag === 'not_come',
				due: r.date <= today
			};
		});
}

const q = encodeURIComponent;

/**
 * Updates items for runs whose plans changed (moved groups, G14, S11), red:
 * `run-not-come:<run>` once the volunteer says the sheets have not come, or
 * the day after a delivery's date with no press from either side;
 * `run-dropped:<run>` while a run its runner gave back waits for another;
 * `run-flagged:<run>` for a delivery whose shift was cancelled (until its day
 * passes) or moved; `run-flagged:request:<request>` for a cancel whose
 * drop-off request has no run (PF27). Kind `sheets`.
 */
export async function runNeeds(db: Db, group: typeof schema.org.$inferSelect, now: Date): Promise<NeedItem[]> {
	if (!appEdits(group.mode) || !group.petition_on) return [];
	const today = todayIn(group.time_zone, now);
	const scoped = forOrg(db, group.id);
	const [runs, people, requests] = await Promise.all([scoped.select(schema.sheet_run), scoped.select(schema.person), scoped.select(schema.sheet_request)]);
	const personOf = new Map(people.map((p) => [p.source_key, p]));
	const at = zonedInstant(today, '12:00', group.time_zone);
	const items: NeedItem[] = [];
	const plan = (personKey: string) => ({ label: 'Choose who drops them off', href: `/petition/plan?kind=delivery&person=${q(personKey)}` });
	const call = (r: Run) => ({ label: `Call ${firstName(r.runner)}`, href: r.runner_key ? `/people/${q(r.runner_key)}/call` : '/petition/sheets' });
	for (const r of runs) {
		const p = personOf.get(r.person_key);
		const first = firstName(p?.name);
		if (disputed(r)) {
			// G14, G13: the volunteer said they haven't come, then the runner pressed Done. Both stand until the organizer settles it.
			items.push({
				id: `run-disputed:${r.id}`,
				kind: 'sheets',
				who: first,
				person: r.person_key,
				words: `${first} says the ${sheetsWord(r.sheets)} haven't come. ${firstName(r.runner)} marked them delivered ${formatDay(todayIn(group.time_zone, r.done_at!))}.`,
				actions: [
					{ label: `${first} has them`, post: '/updates?/settle', fields: { run: r.id } },
					{ label: `Call ${first}`, href: `/people/${q(r.person_key)}/call` },
					call(r),
					plan(r.person_key)
				],
				at,
				late: true
			});
		} else if (notComeDue(r, today)) {
			const served = servedBy(r, await bookingsWithDays(db, group.id, r.person_key), today, HOLDS_SPOT);
			const shiftDay = served ? (await scoped.select(schema.shift, eq(schema.shift.source_key, served.shift_key)))[0]?.date : undefined;
			items.push({
				id: `run-not-come:${r.id}`,
				kind: 'sheets',
				who: first,
				person: r.person_key,
				words: `${first}'s ${sheetsWord(r.sheets)} haven't come. ${firstName(r.runner)} was due ${formatDay(r.date)}.${shiftDay ? ` ${first}'s shift is ${formatDay(shiftDay)}.` : ''}`,
				actions: [call(r), plan(r.person_key)],
				at,
				late: true
			});
		} else if ((r.flag === 'dropped' || r.flag === 'not_come') && !r.runner && openRun(r)) {
			// A run given back, including one the volunteer said had not come: it needs another runner.
			const said = r.flag === 'not_come' ? `, and ${first} says the sheets haven't come` : '';
			items.push({
				id: `run-dropped:${r.id}`,
				kind: 'sheets',
				who: first,
				person: r.person_key,
				words: `The runner can't do the ${r.kind} ${r.kind === 'delivery' ? 'to' : 'from'} ${first} on ${formatDay(r.date)}${said}. It is open for another runner.`,
				actions: [{ label: 'Choose a runner', href: `/petition/plan?fill=${q(r.id)}` }],
				at,
				late: true
			});
		} else if (r.kind === 'delivery' && !r.done_at && movedTo(r.flag)) {
			items.push({
				id: `run-flagged:${r.id}`,
				kind: 'sheets',
				who: first,
				person: r.person_key,
				words: `${first} moved to ${formatDay(movedTo(r.flag)!)}. The ${sheetsWord(r.sheets)} ${r.runner ? `${firstName(r.runner)} brings` : 'planned'} for ${formatDay(r.date)} may need a new day.`,
				actions: [plan(r.person_key), ...(r.runner ? [call(r)] : [{ label: 'Choose a runner', href: `/petition/plan?fill=${q(r.id)}` }])],
				at,
				late: true
			});
		} else if (r.kind === 'delivery' && !r.done_at && r.flag === 'cancelled' && r.runner && r.date >= today && (await cancelledByBooking(db, group.id, r, today))) {
			items.push({
				id: `run-flagged:${r.id}`,
				kind: 'sheets',
				who: first,
				person: r.person_key,
				// The spec's words (M1): the same line the runner sees.
				words: `${first} cancelled. Keep the ${sheetsWord(r.sheets)} for another run.`,
				actions: [{ label: 'Keep them for another run', post: '/updates?/keep', fields: { run: r.id } }, call(r)],
				at,
				late: true
			});
		}
	}
	// PF27: a cancel whose drop-off is still on the waiting list with no run for it.
	for (const req of requests.filter((x) => !x.delivered)) {
		const theirs = runs.filter((r) => r.person_key === req.person_key && r.kind === 'delivery' && !r.done_at);
		if (theirs.some((r) => openRun(r) || ((r.flag === 'cancelled' || r.flag === 'cancelled-kept') && !!r.runner))) continue;
		const days = await bookingsWithDays(db, group.id, req.person_key);
		if (days.some((x) => HOLDS_SPOT.includes(x.b.state) && x.date >= today)) continue;
		if (!days.some((x) => x.b.state === 'cancelled' && x.date >= (req.date_asked ?? ''))) continue;
		const first = firstName(personOf.get(req.person_key)?.name ?? req.volunteer);
		items.push({
			id: `run-flagged:request:${req.source_key}`,
			kind: 'sheets',
			who: first,
			person: req.person_key,
			words: `${first} cancelled. A drop-off is still waiting.`,
			actions: [{ label: 'See who has sheets', href: '/petition/sheets?show=asked' }],
			at,
			late: true
		});
	}
	// G18: a runner's recommendation, until the organizer decides.
	items.push(...(await suggestionNeeds(db, group.id, today)));
	// G13: a pickup whose two sheet counts differ, until the organizer chooses.
	for (const c of (await sheetCounts(db, group.id)).filter((x) => !x.chosen)) {
		const fields = { booking: c.bookingKey };
		items.push({
			id: `sheet-counts-differ:${c.bookingKey}`,
			kind: 'collect',
			who: c.first,
			words: `Two sheet counts for ${c.first}: ${c.reported} reported, ${c.taken} picked up by ${c.runner}.`,
			actions: [
				{ label: `${c.runner}'s ${c.taken} is right`, post: '/petition/count?/choose', fields: { ...fields, from: 'run' } },
				{ label: `${c.first}'s ${c.reported} is right`, post: '/petition/count?/choose', fields: { ...fields, from: 'report' } },
				{ label: 'A different number', href: `/petition/count?booking=${q(c.bookingKey)}` }
			],
			at,
			late: false
		});
	}
	return items;
}

/**
 * G21 & P-5: the one filled key on the scheduling link: a picked shift in the tray
 * takes primary while picking, else in order of harm: a report due, then "I got them"
 * for a delivery due today or past, then Done on the next run due, then the open spots.
 * Every other key is outlined.
 */
export function primaryKey(i: { reportDue: boolean; deliveryDue: boolean; runDue: boolean; picked?: boolean }): 'report' | 'got-them' | 'done' | 'spots' {
	if (i.picked) return 'spots';
	if (i.reportDue) return 'report';
	if (i.deliveryDue) return 'got-them';
	if (i.runDue) return 'done';
	return 'spots';
}

type Suggestion = typeof schema.run_suggestion.$inferSelect;

/** "Morgan" for a runner in the group, the write-in's first name otherwise. */
const suggestedFirst = (sg: Suggestion, people: Map<string, Person>) => firstName(sg.person_key ? people.get(sg.person_key)?.name : sg.name);

/**
 * "Recommend someone else" (G18): a runner on their scheduling link names another
 * runner in the group, or writes someone in with a name, a phone if known, and
 * a note, for a live run with no runner. One `run_suggestion` row: it asks
 * nobody and books nobody; the organizer decides. Moved only; null for a run
 * that is not open, or a person who is not a runner here.
 */
export async function recommend(
	db: Db,
	orgId: string,
	byPersonKey: string,
	runId: string,
	who: { personKey: string } | { name: string; phone: string | null },
	note: string | null
): Promise<Saved | null> {
	if (!isRunId(runId)) return null;
	return inGroup(db, orgId, async (t) => {
		const found = await runnerIn(t, orgId, byPersonKey);
		if (!found) return null;
		if (!found.person.can_run_sheets) return { ok: false as const, why: NOT_A_RUNNER };
		const scoped = forOrg(t, orgId);
		const [run] = await scoped.select(schema.sheet_run, eq(schema.sheet_run.id, runId));
		if (!run || run.runner || !openRun(run)) return { ok: false as const, why: TAKEN_FIRST };
		const [p] = await scoped.select(schema.person, eq(schema.person.source_key, run.person_key));
		let named: string;
		const row = { run_id: run.id, by: byPersonKey, note: note?.trim() || null, created_at: new Date() };
		let fields: Partial<Suggestion>;
		if ('personKey' in who) {
			const [r] = await scoped.select(schema.person, eq(schema.person.source_key, who.personKey));
			if (r?.source_key === byPersonKey) return { ok: false as const, why: "To do it yourself, press I'll take it." };
			if (!r || r.archived || !r.can_run_sheets || r.source_key === run.person_key) return { ok: false as const, why: 'Choose a runner from the list.' };
			named = r.name ?? 'a runner';
			fields = { person_key: r.source_key };
		} else {
			const name = who.name.trim();
			if (!name) return { ok: false as const, why: 'Write their name.' };
			named = name;
			fields = { name, phone: who.phone?.trim() || null };
		}
		const words = `${found.person.name ?? 'A runner'} recommends ${named} for ${runWords(run, p)}.`;
		const { change } = await insertTracked(t, orgId, { by: `volunteer:${byPersonKey}`, words }, 'run_suggestion', { ...row, ...fields });
		return { ok: true as const, words: `Sent to your organizer. Nobody is asked until your organizer decides.`, change };
	});
}

/**
 * The organizer decides on a recommendation (G18). `made-runner` fills the
 * run's runner as Choose who picks up (or drops them off) would (`planRun` on
 * the open run), `added` adds a write-in as a person, `not-now` only closes
 * it. Each sets `closed_at` in the same batch as its change, so one Undo
 * reverses both. Null when the suggestion is gone or already closed; a run
 * someone took meanwhile is refused.
 */
export async function closeSuggestion(db: Db, orgId: string, by: string, id: string, how: 'made-runner' | 'added' | 'not-now'): Promise<Saved | null> {
	if (!isRunId(id)) return null;
	// One transaction under the group's lock: Not now and Make the runner cannot both win (I3).
	return inGroup(db, orgId, async (t) => {
		const scoped = forOrg(t, orgId);
		const [sg] = await scoped.select(schema.run_suggestion, eq(schema.run_suggestion.id, id));
		if (!sg || sg.closed_at) return null;
		const batch = newBatch();
		let first: { words: string; change: string } | null = null;
		if (how === 'made-runner') {
			if (!sg.person_key) return { ok: false as const, why: 'Add them as a person first.' };
			const [run] = await scoped.select(schema.sheet_run, eq(schema.sheet_run.id, sg.run_id));
			const [r] = await scoped.select(schema.person, eq(schema.person.source_key, sg.person_key));
			if (!run) return null;
			if (!r || r.archived || !r.can_run_sheets) return { ok: false as const, why: `${firstName(r?.name)} does not deliver and pick up sheets any more.` };
			const made = await planRunIn(t, orgId, by, { kind: run.kind, personKey: run.person_key, runner: r.name ?? 'A runner', runnerKey: r.source_key, date: run.date, where: null, sheets: null, runnerKnows: false, runId: run.id }, batch);
			if (!made) return { ok: false as const, why: TAKEN_FIRST };
			if (!made.ok) return made;
			first = { words: made.words, change: made.change };
		} else if (how === 'added') {
			if (!sg.name) return { ok: false as const, why: 'They are already a person in the group.' };
			// A write-in becomes a person only here, as Add a person would add them.
			const name = sg.name.trim();
			const { change } = await insertTracked(t, orgId, { by, batch, words: `Added ${name}.` }, 'person', {
				source_key: `app:${randomUUID()}`,
				source_row: 0,
				name,
				phone: sg.phone?.trim() || null,
				source_tab: 'App',
				is_new: true
			});
			first = { words: `Saved. Added ${name}.`, change };
		}
		const upd = await updateTracked(t, orgId, { by, batch, words: how === 'not-now' ? 'The recommendation is closed: not now.' : 'The recommendation is closed.' }, 'run_suggestion', sg.id, { closed_at: new Date() });
		return { ok: true as const, words: first?.words ?? 'Saved. The recommendation is closed.', change: first?.change ?? upd!.change };
	});
}

/**
 * The open recommendations for a run, for the Pipeline row (G18): "Alex
 * recommends Morgan". Only while the run is open with no runner, as the
 * Updates item (`suggestionNeeds`): once anyone is named, by the plan form or
 * "Make Morgan the runner", the note has nothing left to ask.
 */
export async function recommendedFor(
	db: Db,
	orgId: string,
	runId: string,
	/** Rows a caller already read (the Pipeline), so nothing is read again. */
	pre?: { suggestions: Suggestion[]; people: Map<string, Person>; runs: (typeof schema.sheet_run.$inferSelect)[] }
): Promise<{ id: string; personKey: string | null; by: string; name: string; words: string }[]> {
	if (!isRunId(runId)) return [];
	const scoped = forOrg(db, orgId);
	const [run] = pre ? pre.runs.filter((r) => r.id === runId) : await scoped.select(schema.sheet_run, eq(schema.sheet_run.id, runId));
	if (!run || run.runner || !openRun(run)) return [];
	const mine = pre ? pre.suggestions.filter((x) => x.run_id === runId) : await scoped.select(schema.run_suggestion, eq(schema.run_suggestion.run_id, runId));
	const open = mine.filter((x) => !x.closed_at).sort((a, b) => a.created_at.getTime() - b.created_at.getTime());
	if (open.length === 0) return [];
	const people = pre ? pre.people : new Map((await scoped.select(schema.person)).map((p) => [p.source_key, p]));
	return open.map((sg) => {
		const by = firstName(people.get(sg.by)?.name);
		const name = suggestedFirst(sg, people);
		return { id: sg.id, personKey: sg.person_key, by, name, words: `${by} recommends ${name}` };
	});
}

/** ", today after 5 pm": the run's day, and the time the run's own words give, if any (G18). */
function runWhen(run: Run, today: string): string {
	const day = whenWords(run.date, today).replace(/^on /, '');
	const time = /\b(?:after|before|by|around|at)\s+\d{1,2}(?::\d{2})?(?:\s*[ap]\.?m\.?)?/i.exec(run.where_text ?? '')?.[0];
	return `, ${day}${time ? ` ${time}` : ''}`;
}

/** A note as a sentence: "Lives on Mock Ave" ends with a period. */
const sentence = (note: string) => (/[.!?]$/.test(note.trim()) ? note.trim() : `${note.trim()}.`);

/**
 * G18: one Updates item per open recommendation on a run still open with no
 * runner. "Alex recommends Morgan Fixture for Jordan's pickup." with "Make
 * Morgan the runner" and "Call Morgan", or for a write-in "Add Sam as a person"
 * and "Call Sam"; "Not now" closes it.
 */
async function suggestionNeeds(db: Db, orgId: string, today: string): Promise<NeedItem[]> {
	const scoped = forOrg(db, orgId);
	const open = (await scoped.select(schema.run_suggestion, isNull(schema.run_suggestion.closed_at))).sort((a, b) => a.created_at.getTime() - b.created_at.getTime());
	if (open.length === 0) return [];
	const [runs, people] = await Promise.all([scoped.select(schema.sheet_run, inArray(schema.sheet_run.id, open.map((x) => x.run_id))), scoped.select(schema.person)]);
	const personOf = new Map(people.map((p) => [p.source_key, p]));
	const items: NeedItem[] = [];
	for (const sg of open) {
		const run = runs.find((r) => r.id === sg.run_id);
		if (!run || run.runner || !openRun(run)) continue;
		const by = firstName(personOf.get(sg.by)?.name);
		const forWhom = firstName(personOf.get(run.person_key)?.name);
		const named = sg.person_key ? (personOf.get(sg.person_key)?.name ?? 'someone') : (sg.name ?? 'someone');
		const first = suggestedFirst(sg, personOf);
		const fields = { suggestion: sg.id };
		const phone = sg.person_key ? personOf.get(sg.person_key)?.phone : sg.phone;
		const call = sg.person_key
			? { label: `Call ${first}`, href: `/people/${q(sg.person_key)}` }
			: phone
				? { label: `Call ${first}`, href: `tel:${phone.replace(/[^\d+]/g, '')}` }
				: null;
		items.push({
			id: `run-suggested:${sg.id}`,
			kind: 'sheets',
			who: forWhom,
			person: run.person_key,
			words: `${by} recommends ${named} for ${forWhom}'s ${run.kind}${runWhen(run, today)}.${sg.note ? ` "${sentence(sg.note)}"` : ''}`,
			actions: [
				sg.person_key
					? { label: `Make ${first} the runner`, post: '/updates?/suggestion', fields: { ...fields, how: 'made-runner' } }
					: { label: `Add ${first} as a person`, post: '/updates?/suggestion', fields: { ...fields, how: 'added' } },
				...(call ? [call] : []),
				{ label: 'Not now', post: '/updates?/suggestion', fields: { ...fields, how: 'not-now' } }
			],
			// Dated when it was sent, so a fresh recommendation sits above older rows and is not folded under "Show n more".
			at: sg.created_at,
			late: false,
			// Ahead of the group's other rows: a busy "Sheets to distribute" hid it behind "Show n more".
			leads: true
		});
	}
	return items;
}

/** G14: a delivery the volunteer said has not come that the runner then marked done. */
export const disputed = (r: Pick<Run, 'kind' | 'done_at' | 'flag'>) => r.kind === 'delivery' && !!r.done_at && r.flag === 'not_come';

/**
 * The organizer settles a disputed delivery (G14): "<first> has them" clears
 * `not_come`, so the runner's Done stands. Tracked, with Undo. Null for a run
 * that is not disputed.
 */
export async function settleNotCome(db: Db, orgId: string, by: string, runId: string): Promise<Saved | null> {
	if (!isRunId(runId)) return null;
	return inGroup(db, orgId, async (t) => {
		const [run] = await forOrg(t, orgId).select(schema.sheet_run, eq(schema.sheet_run.id, runId));
		if (!run || !disputed(run)) return null;
		const [p] = await forOrg(t, orgId).select(schema.person, eq(schema.person.source_key, run.person_key));
		const words = `${shortName(p?.name)} has the sheets ${firstName(run.runner)} delivered.`;
		const upd = await updateTracked(t, orgId, { by, words }, 'sheet_run', run.id, { flag: null });
		return { ok: true as const, words: `Saved. ${words}`, change: upd!.change };
	});
}

/**
 * "Keep them for another run" (S11): the organizer settles a delivery called
 * off by a cancel. The run stays flagged, never deleted, now `cancelled-kept`,
 * so the Updates item closes and the runner's line stays. Tracked, with Undo.
 * Null for a run that is not a cancelled delivery with a runner.
 */
export async function keepForAnotherRun(db: Db, orgId: string, by: string, runId: string): Promise<Saved | null> {
	if (!isRunId(runId)) return null;
	return inGroup(db, orgId, async (t) => {
		const [run] = await forOrg(t, orgId).select(schema.sheet_run, eq(schema.sheet_run.id, runId));
		if (!run || run.kind !== 'delivery' || run.done_at || run.flag !== 'cancelled' || !run.runner) return null;
		const words = `${firstName(run.runner)} keeps the ${sheetsWord(run.sheets)} for another run.`;
		const upd = await updateTracked(t, orgId, { by, words }, 'sheet_run', run.id, { flag: 'cancelled-kept' });
		return { ok: true as const, words: `Saved. ${words}`, change: upd!.change };
	});
}

/**
 * What called a run off, read from the history line that flagged it
 * `cancelled` (C): a receipt (its words end with `RECEIVED_OFF`), else the
 * member who did, by first name, else "Your organizer".
 */
async function whoCalledOff(db: Db, orgId: string, runId: string): Promise<{ received: boolean; who: string }> {
	const scoped = forOrg(db, orgId);
	const [line] = (await scoped.select(schema.change, eq(schema.change.record_key, runId)))
		.filter((l) => l.table_name === 'sheet_run' && !l.undone_at && !l.undoes && l.after?.flag === 'cancelled' && l.before?.flag !== 'cancelled')
		.sort((a, b) => b.at.getTime() - a.at.getTime());
	if (!line) return { received: false, who: 'Your organizer' };
	if (line.words.endsWith(RECEIVED_OFF)) return { received: true, who: '' };
	const [m] = await scoped.select(schema.member, eq(schema.member.email, line.by));
	return { received: false, who: m?.name ? firstName(m.name) : 'Your organizer' };
}
