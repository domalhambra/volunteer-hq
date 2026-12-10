import { and, eq, gte, inArray, isNotNull } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { HOLDS_SPOT } from '../db/schema';
import { forOrg } from '../db/scope';
import { eventKey, placeKey, shiftKey } from '../../workbook/keys';
import { addDays, shortDateWords, shortName, timeWords, weekday } from '../../schedule/dates';
import { describeShifts, type ShiftView } from './schedule';
import { inGroup, insertTracked, updateTracked } from './history';
import { wardOf, type Ward } from '../../schedule/wards';

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
/** How far ahead a place's repeating shifts exist. */
export const AHEAD_DAYS = 28;

type Rule = { weekday: number; start_time: string; end_time: string; spots: number };

/** "Fri and Sat, 10 am to noon"; several times are listed one after another. */
export function ruleWords(rules: Rule[]): string {
	if (rules.length === 0) return '';
	const byTime = new Map<string, number[]>();
	for (const r of rules) {
		const k = `${r.start_time}-${r.end_time}`;
		byTime.set(k, [...(byTime.get(k) ?? []), r.weekday]);
	}
	return [...byTime.entries()]
		.map(([k, days]) => {
			const [start, end] = k.split('-');
			const names = [...new Set(days)].sort().map((d) => WEEKDAYS[d - 1]);
			const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];
			return `${list}, ${timeWords(start, end)}`;
		})
		.join('; ');
}

/** One line per time, earliest first: the time, then its days ("Mon, Wed, Fri"). */
export function ruleLines(rules: Rule[]): { time: string; days: string }[] {
	const byTime = new Map<string, { start: string; end: string; days: Set<number> }>();
	for (const r of rules) {
		const k = `${r.start_time}-${r.end_time}`;
		const line = byTime.get(k) ?? { start: r.start_time, end: r.end_time, days: new Set<number>() };
		line.days.add(r.weekday);
		byTime.set(k, line);
	}
	return [...byTime.values()]
		.sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end))
		.map((l) => ({ time: timeWords(l.start, l.end), days: [...l.days].sort((a, b) => a - b).map((d) => WEEKDAYS[d - 1]).join(', ') }));
}

export type PlaceCard = {
	key: string;
	kind: 'place' | 'event';
	name: string;
	address: string | null;
	area: string | null;
	private: boolean;
	pattern: string;
	/** The hours, one line per time. Empty when there are none to list; `pattern` then says why. */
	lines: { time: string; days: string }[];
	spots: number | null;
	next: ShiftView | null;
};

/** Places, then one-time events from today on, each with its next shift. */
export async function placesList(db: Db, orgId: string, today: string, zone: string): Promise<PlaceCard[]> {
	const scoped = forOrg(db, orgId);
	const [places, events, rules, shifts] = await Promise.all([
		scoped.select(schema.place, eq(schema.place.archived, false)),
		scoped.select(schema.event, and(eq(schema.event.archived, false), gte(schema.event.date, today))),
		scoped.select(schema.shift_rule),
		scoped.select(schema.shift, gte(schema.shift.date, today))
	]);
	const views = await describeShifts(db, orgId, shifts, { seesPrivate: true }, zone);
	const nextOf = (key: string) => views.find((v) => v.where.key === key) ?? null;
	const cards: PlaceCard[] = places.map((p) => {
		const mine = rules.filter((r) => r.place_key === p.source_key);
		const next = nextOf(p.source_key);
		return {
			key: p.source_key,
			kind: 'place',
			name: p.name,
			address: p.address,
			area: p.area ?? p.quadrant,
			private: false,
			pattern: ruleWords(mine) || (p.days ? `${p.days}` : 'No regular days yet'),
			lines: ruleLines(mine),
			// The repeating shifts' spots, else the next Shifts row's, else 2.
			spots: mine[0]?.spots ?? next?.spots ?? 2,
			next
		};
	});
	const eventCards: PlaceCard[] = events.map((e) => {
		const next = nextOf(e.source_key);
		return {
			key: e.source_key,
			kind: 'event',
			name: e.event ?? 'An event',
			address: e.address,
			area: null,
			private: e.private,
			pattern: `${shortDateWords(e.date)}${e.start_time && e.end_time ? `, ${timeWords(e.start_time, e.end_time)}` : ''}`,
			lines: e.start_time && e.end_time ? [{ time: timeWords(e.start_time, e.end_time), days: shortDateWords(e.date) }] : [],
			spots: next?.spots ?? null,
			next
		};
	});
	return [
		...cards.sort((a, b) => a.name.localeCompare(b.name)),
		...eventCards.sort((a, b) => (a.next?.date ?? '').localeCompare(b.next?.date ?? ''))
	];
}

/** One place or event: the record, its rules, and its shifts for the next 28 days. */
export async function placeDetail(db: Db, orgId: string, key: string, today: string, zone: string) {
	const scoped = forOrg(db, orgId);
	const isEvent = key.startsWith('event:') || key.startsWith('app:event:');
	const [place] = isEvent ? [] : await scoped.select(schema.place, eq(schema.place.source_key, key));
	const [event] = isEvent ? await scoped.select(schema.event, eq(schema.event.source_key, key)) : [];
	if (!place && !event) return null;
	const rules = place ? await scoped.select(schema.shift_rule, eq(schema.shift_rule.place_key, key)) : [];
	// An event shows all its shifts, past ones too; a place shows from today.
	// (Postgres has no year 0, so "every date" is no date condition at all.)
	const shifts = isEvent
		? await scoped.select(schema.shift, eq(schema.shift.event_key, key))
		: await scoped.select(schema.shift, and(eq(schema.shift.place_key, key), gte(schema.shift.date, today)));
	const views = await describeShifts(db, orgId, shifts.filter((s) => s.date <= addDays(today, AHEAD_DAYS)), {
		seesPrivate: true
	}, zone);
	return {
		place: place ?? null,
		event: event ?? null,
		rules,
		said: await whatVolunteersSaid(db, orgId, key),
		// `booked` is the people who hold a spot: the stepper never goes below it.
		shifts: views.map((v) => ({ ...v, booked: v.people.length }))
	};
}

export type Said = { name: string; date: string; busy: string | null; goBack: string | null; note: string | null };

/** The last 5 finished reports at a place or event that say how busy, whether to go back, or a note; newest shift first. */
async function whatVolunteersSaid(db: Db, orgId: string, key: string): Promise<Said[]> {
	const scoped = forOrg(db, orgId);
	const isEvent = key.startsWith('event:') || key.startsWith('app:event:');
	const shifts = await scoped.select(schema.shift, eq(isEvent ? schema.shift.event_key : schema.shift.place_key, key));
	if (shifts.length === 0) return [];
	const dateOf = new Map(shifts.map((s) => [s.source_key, s.date]));
	const reports = await scoped.select(
		schema.shift_report,
		and(inArray(schema.shift_report.shift_key, [...dateOf.keys()]), isNotNull(schema.shift_report.finished_at))
	);
	const people = new Map((await scoped.select(schema.person, undefined)).map((p) => [p.source_key, p.name]));
	return reports
		.filter((r) => r.busy || r.go_back || r.note)
		.map((r) => ({ r, date: dateOf.get(r.shift_key)! }))
		.sort((a, b) => b.date.localeCompare(a.date) || b.r.finished_at!.getTime() - a.r.finished_at!.getTime())
		.slice(0, 5)
		.map(({ r, date }) => ({ name: shortName(people.get(r.person_key)), date, busy: r.busy, goBack: r.go_back, note: r.note }));
}

/**
 * Makes the shifts a place's rules call for, from today to 28 days ahead.
 * Existing shifts are left alone. Returns how many it made.
 */
export async function extendShifts(t: Db, orgId: string, today: string): Promise<number> {
	const scoped = forOrg(t, orgId);
	const rules = await scoped.select(schema.shift_rule);
	if (rules.length === 0) return 0;
	const places = await scoped.select(schema.place, eq(schema.place.archived, false));
	const live = new Set(places.map((p) => p.source_key));
	// A shift is the same when its place, date and times are, whatever its key.
	const slot = (place: string | null, date: string, start: string, end: string) => `${place}|${date}|${start}|${end}`;
	const future = await scoped.select(schema.shift, gte(schema.shift.date, today));
	const existing = new Set([
		...future.map((s) => s.source_key),
		...future.map((s) => slot(s.place_key, s.date, s.start_time, s.end_time))
	]);
	let made = 0;
	for (let i = 0; i <= AHEAD_DAYS; i++) {
		const date = addDays(today, i);
		for (const r of rules.filter((r) => r.weekday === weekday(date) && live.has(r.place_key))) {
			const key = shiftKey(r.place_key, date, r.start_time, r.end_time);
			const same = slot(r.place_key, date, r.start_time, r.end_time);
			if (existing.has(key) || existing.has(same)) continue;
			await scoped.insert(schema.shift, {
				source_key: key,
				source_row: 0,
				place_key: r.place_key,
				date,
				start_time: r.start_time,
				end_time: r.end_time,
				spots: r.spots
			});
			existing.add(key);
			existing.add(same);
			made++;
		}
	}
	return made;
}

/** Extends every moved group's shifts, under its lock. */
export async function extendAll(db: Db, orgId: string, today: string) {
	return inGroup(db, orgId, (t) => extendShifts(t, orgId, today));
}

export type NewPlace = {
	name: string;
	address: string | null;
	/** Part of town: the place's Quadrant (Northwest, ...). */
	quadrant: string | null;
	/** The place's Area: one of the eight wards (2026-12-09), or none. */
	ward: Ward | null;
	once: boolean;
	/** For a regular place: weekdays 1 to 7. */
	days: number[];
	/** For a one-time event. */
	date: string | null;
	times: { start: string; end: string }[];
	spots: number;
	private: boolean;
};

export function checkNewPlace(p: NewPlace): string | null {
	if (!p.name.trim()) return 'Write what you call it.';
	if (p.times.length === 0) return 'Pick at least one time.';
	if (p.times.some((t) => !/^\d{2}:\d{2}$/.test(t.start) || !/^\d{2}:\d{2}$/.test(t.end) || t.end <= t.start))
		return 'Each time needs a start and an end, with the end after the start.';
	if (!Number.isInteger(p.spots) || p.spots < 1 || p.spots > 99) return 'Pick how many people, from 1 to 99.';
	if (p.once && !p.date) return 'Pick the date.';
	if (!p.once && p.days.length === 0) return 'Pick at least one day.';
	return null;
}

/** Adds a place with its repeating shifts, or a one-time event with its shifts. */
export async function addPlace(db: Db, orgId: string, by: string, p: NewPlace, today: string) {
	return inGroup(db, orgId, async (t) => {
		const name = p.name.trim();
		const scoped = forOrg(t, orgId);
		if (p.once) {
			const key = `app:${eventKey(p.date!, name)}:${randomUUID().slice(0, 8)}`;
			const { change } = await insertTracked(t, orgId, { by, words: `Added ${name}.` }, 'event', {
				source_key: key,
				source_row: 0,
				date: p.date,
				event: name,
				address: p.address,
				start_time: p.times[0].start,
				end_time: p.times.at(-1)!.end,
				status: 'Going',
				bookable: !p.private,
				private: p.private
			});
			for (const time of p.times) {
				await scoped.insert(schema.shift, {
					source_key: shiftKey(key, p.date!, time.start, time.end),
					source_row: 0,
					event_key: key,
					date: p.date!,
					start_time: time.start,
					end_time: time.end,
					spots: p.spots
				});
			}
			return { key, words: `Saved. ${name} is on the schedule.`, change };
		}
		let key = placeKey(name);
		const [clash] = await scoped.select(schema.place, eq(schema.place.source_key, key));
		if (clash && !clash.archived) return { error: `You already have a place called ${clash.name}.` };
		if (clash) key = `app:${key}:${randomUUID().slice(0, 8)}`;
		const { change } = await insertTracked(t, orgId, { by, words: `Added ${name}.` }, 'place', {
			source_key: key,
			source_row: 0,
			name,
			address: p.address,
			area: p.ward,
			quadrant: p.quadrant,
			days: p.days.map((d) => WEEKDAYS[d - 1]).join(', '),
			people_wanted: p.spots
		});
		for (const d of p.days) {
			for (const time of p.times) {
				await scoped.insert(schema.shift_rule, {
					place_key: key,
					weekday: d,
					start_time: time.start,
					end_time: time.end,
					spots: p.spots
				});
			}
		}
		await extendShifts(t, orgId, today);
		return { key, words: `Saved. ${name} is on the schedule for the next 4 weeks.`, change };
	});
}

/**
 * Changes a place's days, times and spots. Future shifts with nobody on them
 * follow the change. A future shift with people on it stays as it is, and the
 * needs-you card asks about it.
 */
export async function changePlaceRules(
	db: Db,
	orgId: string,
	by: string,
	key: string,
	change: { days: number[]; times: { start: string; end: string }[]; spots: number; name?: string; address?: string | null; quadrant?: string | null; ward?: Ward | null },
	today: string
) {
	return inGroup(db, orgId, async (t) => {
		const scoped = forOrg(t, orgId);
		const [place] = await scoped.select(schema.place, eq(schema.place.source_key, key));
		if (!place) return null;
		const done = await updateTracked(t, orgId, { by, words: `Changed ${place.name}.` }, 'place', key, {
			name: change.name?.trim() || place.name,
			address: change.address ?? place.address,
			quadrant: change.quadrant ?? place.quadrant,
			// A ward chosen is the Area. No ward chosen clears a ward, but keeps an older Area that names none.
			area: change.ward === undefined ? place.area : (change.ward ?? (wardOf(place.area) ? null : place.area)),
			days: change.days.map((d) => WEEKDAYS[d - 1]).join(', '),
			people_wanted: change.spots
		});
		await scoped.delete(schema.shift_rule, eq(schema.shift_rule.place_key, key));
		for (const d of change.days) {
			for (const time of change.times) {
				await scoped.insert(schema.shift_rule, {
					place_key: key,
					weekday: d,
					start_time: time.start,
					end_time: time.end,
					spots: change.spots
				});
			}
		}
		const future = await scoped.select(
			schema.shift,
			and(eq(schema.shift.place_key, key), gte(schema.shift.date, today))
		);
		const held = await heldShiftKeys(t, orgId, future.map((s) => s.source_key));
		for (const s of future) {
			const fits = change.days.includes(weekday(s.date)) &&
				change.times.some((tm) => tm.start === s.start_time && tm.end === s.end_time);
			if (held.has(s.source_key)) continue;
			if (!fits) await scoped.delete(schema.shift, eq(schema.shift.source_key, s.source_key));
			else if (s.spots !== change.spots)
				await scoped.update(schema.shift, { spots: change.spots }, eq(schema.shift.source_key, s.source_key));
		}
		await extendShifts(t, orgId, today);
		return { words: `Saved. ${place.name} is changed. Shifts with nobody on them follow the change.`, change: done?.change };
	});
}

async function heldShiftKeys(t: Db, orgId: string, keys: string[]) {
	if (keys.length === 0) return new Set<string>();
	const bookings = await forOrg(t, orgId).select(schema.booking, inArray(schema.booking.shift_key, keys));
	return new Set(bookings.filter((b) => HOLDS_SPOT.includes(b.state)).map((b) => b.shift_key));
}

/** Removes a place: archives it and removes its empty future shifts. Shifts with people stay. */
export async function archivePlace(db: Db, orgId: string, by: string, key: string, today: string) {
	return inGroup(db, orgId, async (t) => {
		const scoped = forOrg(t, orgId);
		const isEvent = !!(await scoped.select(schema.event, eq(schema.event.source_key, key)))[0];
		const table = isEvent ? 'event' : 'place';
		const found = isEvent
			? (await scoped.select(schema.event, eq(schema.event.source_key, key)))[0]?.event
			: (await scoped.select(schema.place, eq(schema.place.source_key, key)))[0]?.name;
		if (found === undefined) return null;
		const done = await updateTracked(t, orgId, { by, words: `Removed ${found}.` }, table, key, { archived: true });
		const future = await scoped.select(
			schema.shift,
			and(eq(isEvent ? schema.shift.event_key : schema.shift.place_key, key), gte(schema.shift.date, today))
		);
		const held = await heldShiftKeys(t, orgId, future.map((s) => s.source_key));
		for (const s of future) {
			if (!held.has(s.source_key)) await scoped.delete(schema.shift, eq(schema.shift.source_key, s.source_key));
		}
		if (!isEvent) await scoped.delete(schema.shift_rule, eq(schema.shift_rule.place_key, key));
		return { words: `Saved. ${found} is removed. ${held.size ? `${held.size} shifts with people on them stay until you move those people.` : ''}`.trim(), change: done?.change, kept: held.size };
	});
}

/**
 * "Place to be confirmed" (spec 4.2, question 13.8 ruled: a flag on the
 * place): its shifts stay bookable, and a volunteer reads "Place to be
 * confirmed" and "We message you the place the day before." App-kept, so a
 * synced read leaves it (`KEPT_ON_READ`). One tracked line, with Undo. Null
 * for no such place.
 */
export async function setPlaceToConfirm(db: Db, orgId: string, by: string, key: string, on: boolean) {
	return inGroup(db, orgId, async (t) => {
		const [p] = await forOrg(t, orgId).select(schema.place, eq(schema.place.source_key, key));
		if (!p) return null;
		const words = on ? `${p.name}: place to be confirmed.` : `${p.name}: the place is set.`;
		if (p.to_confirm === on) return { words: `Saved. ${words}`, change: undefined };
		const done = await updateTracked(t, orgId, { by, words }, 'place', key, { to_confirm: on });
		return { words: `Saved. ${words}`, change: done?.change };
	});
}

/** Sets the spots on one shift. Never below the people who hold a spot. */
export async function setShiftSpots(db: Db, orgId: string, by: string, key: string, spots: number) {
	return inGroup(db, orgId, async (t) => {
		const scoped = forOrg(t, orgId);
		const [s] = await scoped.select(schema.shift, eq(schema.shift.source_key, key));
		if (!s) return null;
		const holding = (await heldCount(t, orgId, key));
		if (spots < holding) return { error: `${holding} ${holding === 1 ? 'person is' : 'people are'} booked. Move someone first.` };
		if (spots < 1 || spots > 99) return { error: 'Pick from 1 to 99 spots.' };
		const done = await updateTracked(t, orgId, { by, words: `Spots on that shift set to ${spots}.` }, 'shift', key, { spots });
		return { words: `Saved. That shift has ${spots} ${spots === 1 ? 'spot' : 'spots'}.`, change: done?.change };
	});
}

async function heldCount(t: Db, orgId: string, shiftKeyValue: string) {
	const rows = await forOrg(t, orgId).select(schema.booking, eq(schema.booking.shift_key, shiftKeyValue));
	return rows.filter((b) => HOLDS_SPOT.includes(b.state)).length;
}

/** Adds one more shift to an event: a long event cut into shifts. */
export async function addEventShift(
	db: Db,
	orgId: string,
	by: string,
	key: string,
	time: { start: string; end: string },
	spots: number
) {
	return inGroup(db, orgId, async (t) => {
		const scoped = forOrg(t, orgId);
		const [e] = await scoped.select(schema.event, eq(schema.event.source_key, key));
		if (!e) return null;
		const sKey = shiftKey(key, e.date, time.start, time.end);
		const [clash] = await scoped.select(schema.shift, eq(schema.shift.source_key, sKey));
		if (clash) return { error: 'That time is already a shift.' };
		const { change } = await insertTracked(t, orgId, { by, words: `Added a shift to ${e.event}, ${timeWords(time.start, time.end)}.` }, 'shift', {
			source_key: sKey,
			source_row: 0,
			event_key: key,
			date: e.date,
			start_time: time.start,
			end_time: time.end,
			spots
		});
		return { words: `Saved. ${e.event} has a shift ${timeWords(time.start, time.end)}.`, change };
	});
}

/**
 * At the move, each regular place gets repeating shifts from what the workbook
 * showed: every weekday and time it had a shift in the last 4 weeks and the
 * next 4, with the shifts' own spots.
 */
export async function rulesFromWorkbook(t: Db, orgId: string, today: string) {
	const scoped = forOrg(t, orgId);
	const [places, shifts, rules] = await Promise.all([
		scoped.select(schema.place),
		scoped.select(schema.shift, gte(schema.shift.date, addDays(today, -28))),
		scoped.select(schema.shift_rule)
	]);
	const has = new Set(rules.map((r) => r.place_key));
	let made = 0;
	for (const p of places.filter((p) => !has.has(p.source_key))) {
		const seen = new Map<string, Rule>();
		for (const s of shifts.filter((s) => s.place_key === p.source_key && s.date <= addDays(today, 28))) {
			const k = `${weekday(s.date)}|${s.start_time}|${s.end_time}`;
			if (!seen.has(k))
				seen.set(k, {
					weekday: weekday(s.date),
					start_time: s.start_time,
					end_time: s.end_time,
					spots: Math.max(1, Math.round(s.spots))
				});
		}
		for (const r of seen.values()) {
			await scoped.insert(schema.shift_rule, { place_key: p.source_key, ...r });
			made++;
		}
	}
	return made;
}

