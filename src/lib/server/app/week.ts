import { and, eq, gte, lte } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';

import { forOrg } from '../db/scope';
import { addDays, shortName, timeWords, todayIn, weekday } from '../../schedule/dates';
import { priorityOfSpot, priorityRank, type PriorityKind } from '../../schedule/priorities';
import { loadPrioritySource } from './priorities';
import { shiftsBetween, type ShiftView } from './schedule';
import { inGroup, insertTracked, updateTracked } from './history';

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export type PriorityView = {
	rank: number;
	priority: PriorityKind;
	typed: string;
	key: string | null;
	name: string;
	shifts: ShiftView[];
	booked: number;
	pencilled: number;
	open: number;
	/** "Mon, Wed, 5 to 7 pm". Empty when there are no shifts. */
	days: string;
	/** "2 booked, 1 pencilled in, 1 open". */
	counts: string;
};

/**
 * "Mon, Wed, 5 to 7 pm": days that share a time are named together, and a day
 * with more than one time lists them: "Sat, 10 am to 1 pm and 7 to 8 pm".
 */
export function daysWords(shifts: { date: string; start: string; end: string }[]): string {
	const daysOf = new Map<string, Set<number>>();
	for (const s of [...shifts].sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end))) {
		const k = `${s.start}-${s.end}`;
		daysOf.set(k, (daysOf.get(k) ?? new Set()).add(weekday(s.date)));
	}
	const timesOf = new Map<string, string[]>();
	for (const [k, days] of daysOf) {
		const names = [...days].sort((a, b) => a - b).map((d) => DAY_NAMES[d - 1]).join(', ');
		const [start, end] = k.split('-');
		timesOf.set(names, [...(timesOf.get(names) ?? []), timeWords(start, end)]);
	}
	return [...timesOf].map(([names, times]) => `${names}, ${times.join(' and ')}`).join('; ');
}

export type FreePerson = {
	key: string;
	name: string;
	short: string;
	days: boolean[];
	times: string | null;
	areas: string | null;
	askedOn: string | null;
	fits: { shift: ShiftView; words: string } | null;
};

/** The week's priorities, how many people each still needs, and who is free and not placed. */
type PriorityRecord = typeof schema.priority.$inferSelect;

/**
 * The row that sets a week's places when the workbook has more than one: the
 * first with a place typed, else the first. The reader lists the others.
 */
export function weekRow(rows: PriorityRecord[]): PriorityRecord | null {
	const sorted = [...rows].sort((a, b) => a.source_row - b.source_row);
	return sorted.find((p) => p.place_or_event_1 || p.place_or_event_2 || p.place_or_event_3 || p.place_or_event_4) ?? sorted[0] ?? null;
}

export async function weekPlan(db: Db, orgId: string, monday: string, zone: string, seesPrivate = true) {
	const sunday = addDays(monday, 6);
	const today = todayIn(zone);
	const scoped = forOrg(db, orgId);
	const [priorities, prioritySource, shifts, availability, people, priorityPlaces, priorityEvents] = await Promise.all([
		scoped.select(schema.priority, eq(schema.priority.week_of, monday)),
		loadPrioritySource(db, orgId, today),
		shiftsBetween(db, orgId, monday, sunday, { seesPrivate }, zone),
		scoped.select(schema.availability, eq(schema.availability.week_of, monday)),
		scoped.select(schema.person),
		scoped.select(schema.place, eq(schema.place.priority, true)),
		scoped.select(schema.event, eq(schema.event.priority, true))
	]);
	const row = weekRow(priorities);
	const byPlace = new Map<string, { key: string; name: string; priority: PriorityKind; shifts: ShiftView[] }>();
	for (const s of shifts) {
		const p = priorityOfSpot(prioritySource, s.where.name, s.date);
		if (!p) continue;
		const existing = byPlace.get(s.where.key) ?? { key: s.where.key, name: s.where.name, priority: p, shifts: [] };
		if (priorityRank(p) < priorityRank(existing.priority)) existing.priority = p;
		existing.shifts.push(s);
		byPlace.set(s.where.key, existing);
	}
	for (const p of priorityPlaces) {
		if (!p.archived && !byPlace.has(p.source_key)) {
			byPlace.set(p.source_key, { key: p.source_key, name: p.name, priority: 'place', shifts: shifts.filter((s) => s.where.key === p.source_key) });
		}
	}
	for (const e of priorityEvents) {
		if (!e.archived && e.date >= monday && e.date <= sunday && (seesPrivate || !e.private) && !byPlace.has(e.source_key)) {
			byPlace.set(e.source_key, { key: e.source_key, name: e.event ?? 'Event', priority: 'place', shifts: shifts.filter((s) => s.where.key === e.source_key) });
		}
	}
	const earliestDate = (x: { shifts: ShiftView[] }) => x.shifts[0]?.date ?? '9999-12-31';
	const ranked = [...byPlace.values()].sort(
		(a, b) =>
			priorityRank(a.priority) - priorityRank(b.priority) ||
			earliestDate(a).localeCompare(earliestDate(b)) ||
			a.name.localeCompare(b.name)
	);
	const slots: PriorityView[] = ranked.map((entry, i) => {
		const mine = entry.shifts;
		const booked = mine.reduce((n, s) => n + s.people.filter((p) => p.state !== 'pencilled').length, 0);
		const pencilled = mine.reduce((n, s) => n + s.people.filter((p) => p.state === 'pencilled').length, 0);
		const open = mine.reduce((n, s) => n + s.open, 0);
		return {
			rank: i + 1,
			priority: entry.priority,
			typed: entry.name,
			key: entry.key,
			name: entry.name,
			shifts: mine,
			booked,
			pencilled,
			open,
			days: daysWords(mine),
			counts: `${booked} booked, ${pencilled} tentative, ${open} open`
		};
	});
	const placed = new Set(shifts.flatMap((s) => s.people.map((p) => p.personKey)));
	const personBy = new Map(people.map((p) => [p.source_key, p]));
	const free: FreePerson[] = availability
		.filter((a) => DAYS.some((d) => a[d]) && !placed.has(a.person_key))
		.map((a) => {
			const p = personBy.get(a.person_key);
			const days = DAYS.map((d) => a[d] === true);
			const fit = slots
				.flatMap((s) => s.shifts)
				.filter((s) => s.open > 0 && s.where.offered && days[weekday(s.date) - 1])
				.sort(
					(a, b) =>
						priorityRank(priorityOfSpot(prioritySource, a.where.name, a.date)) -
							priorityRank(priorityOfSpot(prioritySource, b.where.name, b.date)) ||
						a.date.localeCompare(b.date) ||
						a.start.localeCompare(b.start)
				)[0];
			return {
				key: a.person_key,
				name: p?.name ?? a.name ?? 'Someone',
				short: shortName(p?.name ?? a.name),
				days,
				times: a.times_they_can_do,
				areas: a.areas_theyd_go_to,
				askedOn: a.asked_on,
				fits: fit ? { shift: fit, words: `${fit.where.name}, ${DAY_NAMES[weekday(fit.date) - 1]}` } : null
			};
		})
		.sort((a, b) => Number(!!b.fits) - Number(!!a.fits) || a.name.localeCompare(b.name));
	// Asked who is free this week, and no answer since: the row has the ask and no day.
	const askedNoAnswer = availability
		.filter((a) => a.asked_on && DAYS.every((d) => a[d] === null))
		.map((a) => ({ key: a.person_key, name: personBy.get(a.person_key)?.name ?? a.name ?? 'Someone', askedOn: a.asked_on! }))
		.sort((a, b) => a.name.localeCompare(b.name));
	const askedCount = availability.filter((a) => a.asked_on).length;
	return { row, slots, free, shifts, askedNoAnswer, askedCount };
}

/** "Free Sat and Sun". */
export const freeWords = (days: boolean[]) => {
	const names = DAY_NAMES.filter((_, i) => days[i]);
	return names.length > 1 ? `Free ${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : `Free ${names[0] ?? 'no days'}`;
};

/** The places and events that can be a priority in a week. */
export async function priorityChoices(db: Db, orgId: string, monday: string) {
	const scoped = forOrg(db, orgId);
	const [places, events] = await Promise.all([
		scoped.select(schema.place, eq(schema.place.archived, false)),
		scoped.select(
			schema.event,
			and(gte(schema.event.date, monday), lte(schema.event.date, addDays(monday, 6)), eq(schema.event.archived, false))
		)
	]);
	return [
		...places.map((p) => ({ key: p.source_key, name: p.name })),
		...events.map((e) => ({ key: e.source_key, name: `${e.event ?? 'Event'} (one-time)` }))
	].sort((a, b) => a.name.localeCompare(b.name));
}

/** Sets the week's priorities: up to four places or events, and a note. */
export async function setPriorities(
	db: Db,
	orgId: string,
	by: string,
	monday: string,
	keys: (string | null)[],
	note: string
) {
	const choices = await priorityChoices(db, orgId, monday);
	const nameOf = new Map(choices.map((c) => [c.key, c.name.replace(/ \(one-time\)$/, '')]));
	const clean = keys.slice(0, 4).map((k) => (k && nameOf.has(k) ? k : null));
	const values = {
		place_or_event_1: clean[0] ? nameOf.get(clean[0])! : null,
		place_or_event_2: clean[1] ? nameOf.get(clean[1])! : null,
		place_or_event_3: clean[2] ? nameOf.get(clean[2])! : null,
		place_or_event_4: clean[3] ? nameOf.get(clean[3])! : null,
		place_or_event_1_key: clean[0],
		place_or_event_2_key: clean[1],
		place_or_event_3_key: clean[2],
		place_or_event_4_key: clean[3],
		notes: note.trim() || null
	};
	return inGroup(db, orgId, async (t) => {
		const row = weekRow(await forOrg(t, orgId).select(schema.priority, eq(schema.priority.week_of, monday)));
		const words = `Priorities set for the week of ${monday}.`;
		if (row) {
			const done = await updateTracked(t, orgId, { by, words }, 'priority', row.source_key, values);
			return { words: `Saved. ${words}`, change: done?.change };
		}
		const { change } = await insertTracked(t, orgId, { by, words }, 'priority', {
			source_key: `app:priority:${monday}`,
			source_row: 0,
			week_of: monday,
			...values
		});
		return { words: `Saved. ${words}`, change };
	});
}

