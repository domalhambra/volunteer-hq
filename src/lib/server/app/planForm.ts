/**
 * The plan form's two questions, Who goes? and When? (thread f82a5a6b, 6be99818).
 *
 * Who goes? (G5, G18): the runners a plan form offers, nearest the volunteer
 * first, each with their part of town, the blank sheets on their record and
 * their runs this week, and the small map of the four parts of town. A runner
 * someone recommended for the run comes first, marked "recommended by <name>".
 * Runners are the people marked "Can deliver and pick up petition sheets";
 * their part is People's home quadrant. The app measures no distances.
 *
 * When? (thread 6be99818): a note with the shift the run serves (its day, time
 * and place) and the day the volunteer asked for, so nobody scrolls back up;
 * each day to choose says how it sits against the shift.
 */
import { and, eq, inArray, isNull } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { HOLDS_SPOT } from '../db/schema';
import { addDays, mondayOf, timeWords } from '../../schedule/dates';
import { partLetters, type Part, type PlanShift } from '../../schedule/planWords';
import { isLiveRun } from '../../schedule/custody';
import { runnerStock } from '../../schedule/handoffs';
import { firstName, openRun } from './petition';
import { formatDay, nearness, recommendedFor } from './runner';
import { describeShifts } from './schedule';

export type { Part, PlanShift };

/** The map's order: north on top, west on the left. */
export const PARTS: readonly Part[] = ['NW', 'NE', 'SW', 'SE'];

export type RunnerChoice = {
	key: string;
	name: string;
	/** One letter for the runner's dot on the map. */
	letter: string;
	part: Part | null;
	near: 'same' | 'next' | 'across';
	/** An area label on People names the volunteer's part (the older rule, kept as a tie-break). */
	covers: boolean;
	/** Blank sheets on the runner's record (C3); null when the record reads below zero, so not known. */
	blank: number | null;
	/** Live runs dated this week, Monday to Sunday. */
	runs: number;
	/** "Alex": who recommended this runner for the run (G18), or null. */
	recommendedBy: string | null;
};

export type TownMap = {
	/** The volunteer's part, shaded, with their first name. */
	home: Part | null;
	first: string;
	parts: { part: Part; here: boolean; letters: { letter: string; name: string }[] }[];
	/** The map in words, for a screen reader. */
	label: string;
};

const ORDER = { same: 0, next: 1, across: 2 } as const;

/** The map of the four parts: the volunteer's part shaded, each runner a dot. */
export function townMap(first: string, home: Part | null, runners: RunnerChoice[]): TownMap {
	const parts = PARTS.map((part) => ({
		part,
		here: part === home,
		letters: runners.filter((r) => r.part === part).map((r) => ({ letter: r.letter, name: r.name }))
	}));
	const names = (xs: { name: string }[]) => (xs.length < 2 ? (xs[0]?.name ?? '') : `${xs.slice(0, -1).map((x) => x.name).join(', ')} and ${xs[xs.length - 1].name}`);
	const said: string[] = ['Map of the four parts of town.'];
	if (home) {
		const with_ = parts.find((p) => p.part === home)!.letters;
		said.push(`${first} is in ${home}${with_.length ? `, with ${names(with_)}` : ''}.`);
	} else said.push(`${first} has no part of town on file.`);
	for (const p of parts.filter((x) => x.part !== home && x.letters.length)) said.push(`${names(p.letters)} ${p.letters.length === 1 ? 'is' : 'are'} in ${p.part}.`);
	const empty = parts.filter((x) => x.part !== home && x.letters.length === 0).map((x) => x.part);
	if (empty.length) said.push(`Nobody is in ${empty.length === 1 ? empty[0] : `${empty.slice(0, -1).join(', ')} or ${empty[empty.length - 1]}`}.`);
	const unknown = runners.filter((r) => !r.part).length;
	if (unknown) said.push(`${unknown} ${unknown === 1 ? 'runner has' : 'runners have'} no part of town on file.`);
	return { home, first, parts, label: said.join(' ') };
}

/**
 * The earliest open pickup run with no runner for a person, as "Choose who
 * picks up" fills it (`nameCollector`), or null.
 */
export async function openPickupRun(db: Db, orgId: string, personKey: string): Promise<string | null> {
	const run = schema.sheet_run;
	const live = (await forOrg(db, orgId).select(run, and(eq(run.person_key, personKey), eq(run.kind, 'pickup'), isNull(run.done_at))))
		.filter((r) => isLiveRun(r) && !r.runner)
		.sort((a, b) => a.date.localeCompare(b.date))[0];
	return live?.id ?? null;
}

/**
 * The runners for a plan form for `forPerson`: recommended for `runId` first,
 * then the same part of town, the next part over, across town; an area label
 * that covers the volunteer's part, then the name, breaks ties.
 */
export async function runnerChoices(
	db: Db,
	orgId: string,
	forPerson: string,
	today: string,
	runId: string | null = null
): Promise<{ runners: RunnerChoice[]; map: TownMap }> {
	const scoped = forOrg(db, orgId);
	const [people, labels, links, handoffs, runs, recommended] = await Promise.all([
		scoped.select(schema.person, eq(schema.person.archived, false)),
		scoped.select(schema.label),
		scoped.select(schema.person_label),
		scoped.select(schema.handoff),
		scoped.select(schema.sheet_run),
		runId ? recommendedFor(db, orgId, runId) : Promise.resolve([])
	]);
	const target = people.find((p) => p.source_key === forPerson);
	const home = partLetters(target?.home_quadrant);
	const area = (home ?? '').toLowerCase();
	const covers = (key: string) =>
		!!area &&
		links
			.filter((l) => l.person_key === key)
			.map((l) => labels.find((x) => x.id === l.label_id))
			.some((l) => l?.kind === 'area' && l.name.toLowerCase().startsWith(({ nw: 'northw', ne: 'northe', se: 'southe', sw: 'southw' } as Record<string, string>)[area]));
	const monday = mondayOf(today);
	const sunday = addDays(monday, 6);
	const byOf = new Map<string, string>();
	for (const r of recommended) if (r.personKey && !byOf.has(r.personKey)) byOf.set(r.personKey, r.by);
	const runners = people
		.filter((p) => p.can_run_sheets && p.source_key !== forPerson)
		.map((p): RunnerChoice => {
			const stock = runnerStock(handoffs, p.source_key);
			const name = p.name ?? 'Someone';
			return {
				key: p.source_key,
				name,
				letter: (firstName(name)[0] ?? '?').toUpperCase(),
				part: partLetters(p.home_quadrant),
				near: nearness(target?.home_quadrant, p.home_quadrant),
				covers: covers(p.source_key),
				blank: stock < 0 ? null : stock,
				runs: runs.filter((r) => r.runner_key === p.source_key && (openRun(r) || (!!r.done_at && isLiveRun(r))) && r.date >= monday && r.date <= sunday).length,
				recommendedBy: byOf.get(p.source_key) ?? null
			};
		})
		.sort(
			(a, b) =>
				Number(!!b.recommendedBy) - Number(!!a.recommendedBy) ||
				ORDER[a.near] - ORDER[b.near] ||
				Number(b.covers) - Number(a.covers) ||
				a.name.localeCompare(b.name)
		);
	return { runners, map: townMap(firstName(target?.name), home, runners) };
}

/**
 * The shift a run serves: for a delivery, the volunteer's next shift that
 * holds a spot, today or later; for a pickup, their latest one up to today
 * (the shift whose sheets come back). With the day the volunteer asked for.
 * Null with no such shift.
 */
export async function planShift(db: Db, orgId: string, personKey: string, kind: 'delivery' | 'pickup', today: string): Promise<PlanShift | null> {
	const scoped = forOrg(db, orgId);
	const bookings = (await scoped.select(schema.booking, eq(schema.booking.person_key, personKey))).filter((b) => HOLDS_SPOT.includes(b.state));
	if (bookings.length === 0) return null;
	const shifts = await scoped.select(schema.shift, inArray(schema.shift.source_key, bookings.map((b) => b.shift_key)));
	const dated = bookings
		.map((b) => ({ b, s: shifts.find((s) => s.source_key === b.shift_key) }))
		.filter((x): x is { b: (typeof bookings)[number]; s: (typeof shifts)[number] } => !!x.s)
		.sort((a, b) => a.s.date.localeCompare(b.s.date) || a.s.start_time.localeCompare(b.s.start_time));
	const found = kind === 'delivery' ? dated.find((x) => x.s.date >= today) : dated.filter((x) => x.s.date <= today).pop();
	if (!found) return null;
	const [view] = await describeShifts(db, orgId, [found.s], { seesPrivate: true }, 'UTC');
	const [plan] = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, found.b.source_key));
	return {
		day: formatDay(found.s.date),
		date: found.s.date,
		time: timeWords(found.s.start_time, ''),
		place: view?.where.name ?? '',
		askedBy: kind === 'delivery' ? (plan?.want_by ?? null) : null
	};
}
