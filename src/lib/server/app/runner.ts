/**
 * A runner's own link (9.2, G6, G11, G12, C3, C4): what they carry, their runs,
 * and the runs near them waiting for someone. Moved groups only.
 */
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { HOLDS_SPOT } from '../db/schema';
import { addDays, dayWords, shortDateWords, shortName, todayIn } from '../../schedule/dates';
import { handoffEffect, runnerStock } from '../../schedule/handoffs';
import { inGroup, insertTracked, newBatch, updateTracked } from './history';
import { appEdits } from './mode';
import { groupSettings } from './homeNumbers';
import { spotKeeper } from './settings';
import { firstName, HANDOFF_KINDS, isRunId, nameRunnerGiver, openRun } from './petition';
import { partOfTown } from './volunteer';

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
	return m ? m[1].trim() : null;
}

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
	sheets: number | null;
};

/**
 * Sheets to move near you (G6, C4): the live runs with no runner, not the
 * person's own, the person's part of town first, then the next part over, then
 * across town; soonest first within each. A delivery is listed from its day on
 * only while its day is ahead; a pickup until someone has the signatures. Only
 * the street and the part of town show.
 */
export async function openRunsNear(db: Db, orgId: string, personKey: string, today: string): Promise<NearRun[]> {
	const scoped = forOrg(db, orgId);
	const [runs, people] = await Promise.all([scoped.select(schema.sheet_run, isNull(schema.sheet_run.runner)), scoped.select(schema.person)]);
	const personOf = new Map(people.map((p) => [p.source_key, p]));
	const home = personOf.get(personKey)?.home_quadrant ?? null;
	return runs
		.filter((r) => openRun(r) && r.person_key !== personKey && (r.kind === 'pickup' || r.date >= today))
		.map((r): NearRun => {
			const p = personOf.get(r.person_key);
			const street = streetOf(runAddress(r, p)) ?? '';
			const area = partOfTown(p?.home_quadrant) ?? '';
			const what = r.kind === 'pickup' ? 'Pick up signed sheets' : 'Drop off blank sheets';
			return {
				runId: r.id,
				kind: r.kind,
				date: r.date,
				words: [what, street || area].filter(Boolean).join(', '),
				street,
				area,
				near: nearness(home, p?.home_quadrant),
				sheets: r.sheets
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

type Saved = { ok: true; words: string; change: string } | { ok: false; why: string };

/**
 * "I'll take it" (G6): the person becomes the run's runner, once, in one
 * transaction under the group's lock, so a second taker is told someone took
 * it first. The plans on the volunteer's open stack name the runner as their
 * giver in the same batch (G8), so one Undo on Updates puts the run back.
 * Refused for anyone not marked Can deliver and pick up. Null for no such run
 * or a group that has not moved over.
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
		if (run.runner || !openRun(run) || run.person_key === personKey) return { ok: false as const, why: TAKEN_FIRST };
		const [p] = await scoped.select(schema.person, eq(schema.person.source_key, run.person_key));
		const name = person.name ?? 'A runner';
		const words = `${name} took ${runWords(run, p)}.`;
		const who = { by: `volunteer:${personKey}`, batch: newBatch() };
		const upd = await updateTracked(t, orgId, { ...who, words }, 'sheet_run', run.id, { runner: name, runner_key: personKey, runner_knows: true });
		if (p) await nameRunnerGiver(t, orgId, who, p, { runner: name, runnerKey: personKey, date: run.date });
		return { ok: true as const, words: `You took ${runWords(run, p)}.`, change: upd!.change };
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
 * "I can't do it": the run loses its runner and goes back to Sheets to move
 * near you; the plans that named this runner as the giver no longer do. One
 * batch, with Undo. Nothing is deleted (S11).
 */
export async function cantDo(db: Db, orgId: string, personKey: string, runId: string): Promise<Saved | null> {
	return inGroup(db, orgId, async (t) => {
		const found = await runnerIn(t, orgId, personKey);
		if (!found) return null;
		const run = await myRun(t, orgId, personKey, runId);
		if (!run) return { ok: false as const, why: NOT_YOURS };
		const scoped = forOrg(t, orgId);
		const [p] = await scoped.select(schema.person, eq(schema.person.source_key, run.person_key));
		const who = { by: `volunteer:${personKey}`, batch: newBatch() };
		const upd = await updateTracked(t, orgId, { ...who, words: `${found.person.name ?? 'The runner'} can't do ${runWords(run, p)}. It needs a runner again.` }, 'sheet_run', run.id, {
			runner: null,
			runner_key: null,
			runner_knows: false
		});
		const stacks = await scoped.select(schema.sheet_stack, and(eq(schema.sheet_stack.person_key, run.person_key), isNull(schema.sheet_stack.closed_at)));
		const plans = stacks.length ? await scoped.select(schema.sheet_plan, inArray(schema.sheet_plan.stack_id, stacks.map((s) => s.id))) : [];
		for (const plan of plans.filter((x) => x.giver_kind === 'runner' && x.giver === personKey))
			await updateTracked(t, orgId, { ...who, words: `${shortName(p?.name)} has no giver yet.` }, 'sheet_plan', plan.id, { assigned_at: null, assigned_by: null, giver_kind: null, giver: null, giver_day: null });
		return { ok: true as const, words: 'Thanks for telling us. The run is open again for someone else.', change: upd!.change };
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
export type Carried = { blank: number | null; signed: { from: string; sheets: number; since: string; due: string; keeper: string | null }[] };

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
	const signed = handoffs
		.filter((h) => h.runner_key === personKey && h.what_happened === HANDOFF_KINDS['with-runner'])
		// Any receipt since the pickup (the keeper's, or the organizer's Got them) brings them back.
		.filter((h) => !handoffs.some((x) => x.person_key === h.person_key && x.date >= h.date && handoffEffect(x.what_happened) === 'back'))
		.sort((a, b) => a.date.localeCompare(b.date))
		.map((h) => ({
			from: firstName(people.find((p) => p.source_key === h.person_key)?.name ?? h.volunteer),
			sheets: h.sheets ?? 0,
			since: h.date,
			due: addDays(h.date, overdueDays),
			keeper: keeper?.first ?? null
		}));
	const blank = runnerStock(handoffs, personKey);
	return { blank: blank < 0 ? null : blank, signed };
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
		const more = short ? ` Get ${r.sheets - Math.max(0, left)} more from ${keeper ?? 'your organizer'} first.` : '';
		const line = { id: r.id, words: `Needs ${r.sheets}. ${have}${more}`, short };
		left -= r.sheets;
		after = r.first;
		return line;
	});
}

/** The keeper line on signed sheets (G11): "Bring the 10 signed sheets to Dana, the Petition Keeper, by Fri Dec 11. ..." */
export function keeperLine(s: { sheets: number; due: string; keeper: string | null }, spot: string | null): string {
	const n = `${s.sheets} signed ${s.sheets === 1 ? 'sheet' : 'sheets'}`;
	if (!s.keeper) return `Bring the ${n} to your organizer by ${formatDay(s.due)}. They count as back when your organizer says they arrived.`;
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
	knows: boolean;
};

/** Your runs: the live runs still to do whose runner is this person, soonest first. */
export async function myRuns(db: Db, orgId: string, personKey: string): Promise<MyRun[]> {
	const scoped = forOrg(db, orgId);
	const [runs, people] = await Promise.all([scoped.select(schema.sheet_run, eq(schema.sheet_run.runner_key, personKey)), scoped.select(schema.person)]);
	return runs
		.filter(openRun)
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
				knows: r.runner_knows
			};
		});
}
