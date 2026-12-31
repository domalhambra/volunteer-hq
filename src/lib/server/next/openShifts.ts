/**
 * Loads open shifts for a volunteer (for in-place booking and `/next/people/[key]/book`)
 * and volunteers who fit an open shift (for `fillShift`).
 * Uses `forOrg` and `clockNow()` everywhere; never calls `new Date()`.
 */
import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { HOLDS_SPOT } from '../db/schema';
import { forOrg } from '../db/scope';
import { weekday, zonedInstant } from '../../schedule/dates';
import { readUsualDays, slotsFit, USUAL_DAY_TOKENS } from '../../schedule/usualDays';
import { wardOf, wardsIn, type Ward } from '../../schedule/wards';
import type { FitVolunteer, OpenShiftOption, PersonShiftsData, ShiftVolunteersData } from '../../next/forms/booking';
import { now as clockNow } from './clock';
import { isDrop, ownRows, sheetsOutFrom } from '../../schedule/handoffs';
import { blankSheetsCountWords, canWorkWords, plural, shiftRangeWords, shiftWhenWords, shortDayWords, wardsWords } from './words';

type Group = typeof schema.org.$inferSelect;
type ShiftRow = typeof schema.shift.$inferSelect;
type PlaceRow = typeof schema.place.$inferSelect;
type EventRow = typeof schema.event.$inferSelect;

const HOLDS = new Set<string>(HOLDS_SPOT);
const DEFAULT_SHIFT_MINUTES = 120;

function toMinutes(hhmm: string | null | undefined): number | null {
	if (!hhmm || !/^\d{1,2}:\d{2}$/.test(hhmm.trim())) return null;
	const [h, m] = hhmm.trim().split(':').map(Number);
	return h * 60 + m;
}

/** True when two shifts on the same date overlap in clock time. */
export function shiftsOverlap(a: Pick<ShiftRow, 'date' | 'start_time' | 'end_time'>, b: Pick<ShiftRow, 'date' | 'start_time' | 'end_time'>): boolean {
	if (a.date !== b.date) return false;
	const aStart = toMinutes(a.start_time);
	const bStart = toMinutes(b.start_time);
	if (aStart === null || bStart === null) return true;
	const aEnd = toMinutes(a.end_time) ?? aStart + DEFAULT_SHIFT_MINUTES;
	const bEnd = toMinutes(b.end_time) ?? bStart + DEFAULT_SHIFT_MINUTES;
	return aStart < bEnd && bStart < aEnd;
}

function isUninterestedStatus(status: string | null): boolean {
	const s = (status ?? '').trim().toLowerCase();
	return s === 'currently uninterested' || s === 'no';
}

function resolvePlace(
	sh: ShiftRow,
	placeByKey: Map<string, PlaceRow>,
	eventByKey: Map<string, EventRow>
): { name: string; ward: string | null; wardLabel: Ward | null; bookable: boolean; priority: boolean } {
	if (sh.place_key) {
		const pl = placeByKey.get(sh.place_key);
		const w = wardOf(pl?.area);
		return {
			name: pl?.name ?? 'Location',
			ward: w ? w.replace(/^Ward\s*/i, '') : null,
			wardLabel: w,
			bookable: sh.offered ?? pl?.send_volunteers ?? true,
			priority: Boolean(sh.priority || sh.place_priority || pl?.priority)
		};
	}
	if (sh.event_key) {
		const ev = eventByKey.get(sh.event_key);
		const w = wardOf(ev?.area);
		return {
			name: ev?.event ?? 'Event',
			ward: w ? w.replace(/^Ward\s*/i, '') : null,
			wardLabel: w,
			bookable: sh.offered ?? ev?.bookable ?? true,
			priority: Boolean(sh.priority || sh.place_priority || ev?.priority)
		};
	}
	return { name: 'Location', ward: null, wardLabel: null, bookable: true, priority: Boolean(sh.priority || sh.place_priority) };
}

/** Open upcoming shifts for one volunteer: suggested first, then every open shift by day. */
export async function shiftsForPerson(db: Db, org: Group, personKey: string): Promise<PersonShiftsData | null> {
	const currentNow = clockNow();
	const zone = org.time_zone;
	const scoped = forOrg(db, org.id);

	const [people, shifts, bookings, places, events, handoffs] = await Promise.all([
		scoped.select(schema.person, eq(schema.person.source_key, personKey)),
		scoped.select(schema.shift),
		scoped.select(schema.booking),
		scoped.select(schema.place),
		scoped.select(schema.event),
		scoped.select(schema.handoff, eq(schema.handoff.person_key, personKey))
	]);

	const person = people.find((p) => !p.archived);
	if (!person) return null;

	const placeByKey = new Map(places.map((p) => [p.source_key, p]));
	const eventByKey = new Map(events.map((e) => [e.source_key, e]));
	const shiftByKey = new Map(shifts.map((s) => [s.source_key, s]));

	const activeBookings = bookings.filter((b) => HOLDS.has(b.state) && b.attendance !== 'no-show');
	const bookedCountByShift = new Map<string, number>();
	for (const b of activeBookings) {
		bookedCountByShift.set(b.shift_key, (bookedCountByShift.get(b.shift_key) ?? 0) + 1);
	}

	const personBookings = activeBookings
		.filter((b) => b.person_key === person.source_key)
		.map((b) => {
			const sh = shiftByKey.get(b.shift_key);
			return sh ? { booking: b, shift: sh, place: resolvePlace(sh, placeByKey, eventByKey) } : null;
		})
		.filter((x): x is NonNullable<typeof x> => x !== null);

	const sheetsOut = sheetsOutFrom(handoffs);
	const lastGiven = ownRows(handoffs)
		.filter((h) => isDrop(h.what_happened))
		.map((h) => h.date)
		.sort()
		.at(-1);
	const blanks =
		sheetsOut > 0
			? { count: sheetsOut, words: `${person.name?.trim() || 'The volunteer'} already has ${blankSheetsCountWords(sheetsOut)} on record${lastGiven ? `, last given on ${shortDayWords(lastGiven)}` : ''}.` }
			: null;

	const personShiftKeys = new Set(personBookings.map((b) => b.shift.source_key));
	const personWards = wardsIn(person.wants_to_petition_near);
	const personWardNums = personWards.map((w) => w.replace(/^Ward\s*/i, ''));
	const usualDays = readUsualDays(person.usual_days);
	const hasWardPref = personWardNums.length > 0;
	const hasDayPref = usualDays.length > 0;
	const canWork = canWorkWords(person.usual_days, person.usual_times);

	const all: OpenShiftOption[] = [];
	const wardSet = new Set<string>();

	const sortedShifts = [...shifts].sort(
		(a, b) =>
			a.date.localeCompare(b.date) ||
			a.start_time.localeCompare(b.start_time) ||
			resolvePlace(a, placeByKey, eventByKey).name.localeCompare(resolvePlace(b, placeByKey, eventByKey).name)
	);

	for (const sh of sortedShifts) {
		if (personShiftKeys.has(sh.source_key)) continue;
		const start = zonedInstant(sh.date, sh.start_time, zone);
		if (start <= currentNow) continue;
		const place = resolvePlace(sh, placeByKey, eventByKey);
		if (!place.bookable) continue;
		const openSpots = Math.max(0, (sh.spots ?? 1) - (bookedCountByShift.get(sh.source_key) ?? 0));
		if (openSpots <= 0) continue;

		if (place.ward) wardSet.add(place.ward);

		const overlapping = personBookings.find((b) => shiftsOverlap(b.shift, sh));
		const overlap = overlapping
			? `Overlaps with ${shiftWhenWords(overlapping.shift.date, overlapping.shift.start_time, overlapping.shift.end_time)} at ${overlapping.place.name}.`
			: null;

		const dayToken = USUAL_DAY_TOKENS[weekday(sh.date) - 1];
		const wardMatch = !hasWardPref || (place.ward !== null && personWardNums.includes(place.ward));
		const dayMatch = !hasDayPref || usualDays.includes(dayToken);
		const timeFit = slotsFit(person.usual_times, sh.start_time);
		const timeMatch = timeFit !== false;

		const suggested = !overlap && wardMatch && dayMatch && timeMatch && (hasWardPref || hasDayPref || place.priority);
		const reasonParts: string[] = [];
		if (place.wardLabel && hasWardPref && personWardNums.includes(place.ward!)) reasonParts.push(place.wardLabel);
		if (hasDayPref && usualDays.includes(dayToken)) reasonParts.push(shortDayWords(sh.date).split(',')[0]);
		if (place.priority) reasonParts.push('Priority location');

		all.push({
			shift: sh.source_key,
			date: sh.date,
			dayLabel: shortDayWords(sh.date),
			timeLabel: shiftRangeWords(sh.start_time, sh.end_time),
			whenLabel: shiftWhenWords(sh.date, sh.start_time, sh.end_time),
			place: place.name,
			ward: place.ward,
			wardLabel: place.wardLabel,
			openSpots,
			priority: place.priority,
			suggested,
			reason: reasonParts.length > 0 ? reasonParts.join(' · ') : null,
			overlap
		});
	}

	const suggested = all
		.filter((s) => s.suggested)
		.sort((a, b) => Number(b.priority) - Number(a.priority) || a.date.localeCompare(b.date) || a.timeLabel.localeCompare(b.timeLabel))
		.slice(0, 6);

	const wards = [...wardSet].sort((a, b) => Number(a) - Number(b));

	return {
		person: {
			key: person.source_key,
			name: person.name ?? 'Someone',
			href: `/next/people/${encodeURIComponent(person.source_key)}`,
			wards: personWardNums,
			wardsLine: wardsWords(personWards),
			blanks,
			canWork
		},
		suggested,
		all,
		wards
	};
}

/** Volunteers who fit an open shift: free that day by usual days, in the ward, not booked at that hour, soonest free first. */
export async function volunteersForShift(db: Db, org: Group, shiftKey: string): Promise<ShiftVolunteersData | null> {
	const currentNow = clockNow();
	const zone = org.time_zone;
	const scoped = forOrg(db, org.id);

	const [people, shifts, bookings, places, events] = await Promise.all([
		scoped.select(schema.person, eq(schema.person.archived, false)),
		scoped.select(schema.shift),
		scoped.select(schema.booking),
		scoped.select(schema.place),
		scoped.select(schema.event)
	]);

	const shiftByKey = new Map(shifts.map((s) => [s.source_key, s]));
	const sh = shiftByKey.get(shiftKey);
	if (!sh) return null;

	const placeByKey = new Map(places.map((p) => [p.source_key, p]));
	const eventByKey = new Map(events.map((e) => [e.source_key, e]));
	const place = resolvePlace(sh, placeByKey, eventByKey);

	const activeBookings = bookings.filter((b) => HOLDS.has(b.state) && b.attendance !== 'no-show');
	const bookedOnShift = activeBookings.filter((b) => b.shift_key === sh.source_key).length;
	const openSpots = Math.max(0, (sh.spots ?? 1) - bookedOnShift);

	const bookingsByPerson = new Map<string, ShiftRow[]>();
	for (const b of activeBookings) {
		const bShift = shiftByKey.get(b.shift_key);
		if (!bShift) continue;
		const list = bookingsByPerson.get(b.person_key) ?? [];
		list.push(bShift);
		bookingsByPerson.set(b.person_key, list);
	}

	const dayToken = USUAL_DAY_TOKENS[weekday(sh.date) - 1];
	const shiftWardLabel = place.wardLabel;

	const ranked: (FitVolunteer & { bookedThatDay: boolean; explicitMatch: boolean })[] = [];

	for (const p of people) {
		if (isUninterestedStatus(p.status)) continue;
		if (p.away_until && sh.date < p.away_until) continue;

		const theirShifts = bookingsByPerson.get(p.source_key) ?? [];
		if (theirShifts.some((s) => s.source_key === sh.source_key || shiftsOverlap(s, sh))) continue;

		const usualDays = readUsualDays(p.usual_days);
		if (usualDays.length > 0 && !usualDays.includes(dayToken)) continue;
		if (slotsFit(p.usual_times, sh.start_time) === false) continue;

		const personWards = wardsIn(p.wants_to_petition_near);
		if (shiftWardLabel && personWards.length > 0 && !personWards.includes(shiftWardLabel)) continue;

		const upcoming = theirShifts.filter((s) => zonedInstant(s.date, s.start_time, zone) > currentNow);
		const bookedThatDay = theirShifts.some((s) => s.date === sh.date);
		const explicitMatch = usualDays.length > 0 && (!shiftWardLabel || personWards.includes(shiftWardLabel));

		const canWork = canWorkWords(p.usual_days, p.usual_times);
		const wardsLine = wardsWords(personWards);
		const parts: string[] = [];
		if (shiftWardLabel && personWards.includes(shiftWardLabel)) parts.push(shiftWardLabel);
		else if (wardsLine) parts.push(wardsLine);
		if (canWork) parts.push(canWork);
		parts.push(upcoming.length === 0 ? 'No upcoming shift' : `${plural(upcoming.length, 'upcoming shift', 'upcoming shifts')}`);

		ranked.push({
			key: p.source_key,
			name: p.name ?? 'Someone',
			href: `/next/people/${encodeURIComponent(p.source_key)}`,
			wardsLine,
			canWork,
			reason: parts.join(' · '),
			upcomingCount: upcoming.length,
			bookedThatDay,
			explicitMatch
		});
	}

	ranked.sort(
		(a, b) =>
			Number(a.bookedThatDay) - Number(b.bookedThatDay) ||
			a.upcomingCount - b.upcomingCount ||
			Number(b.explicitMatch) - Number(a.explicitMatch) ||
			a.name.localeCompare(b.name)
	);

	return {
		shift: {
			key: sh.source_key,
			date: sh.date,
			dayLabel: shortDayWords(sh.date),
			timeLabel: shiftRangeWords(sh.start_time, sh.end_time),
			whenLabel: shiftWhenWords(sh.date, sh.start_time, sh.end_time),
			place: place.name,
			ward: place.ward,
			wardLabel: place.wardLabel,
			priority: place.priority,
			openSpots
		},
		volunteers: ranked.map(({ bookedThatDay: _b, explicitMatch: _e, ...v }) => v)
	};
}
