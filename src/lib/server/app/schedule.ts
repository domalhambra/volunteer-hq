import { and, eq, gte, inArray, lte } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { HOLDS_SPOT, type BookingState } from '../db/schema';
import { forOrg } from '../db/scope';
import { shortName } from '../../schedule/dates';

export type PersonOnShift = {
	bookingKey: string;
	personKey: string;
	/** The full name, for organizers. Viewers get `short` only. */
	name: string;
	short: string;
	state: BookingState;
	plusOne: boolean;
	askedAt: Date | null;
	attendance: string | null;
	afterDone: boolean;
	signatures: number | null;
};

export type ShiftView = {
	key: string;
	date: string;
	start: string;
	end: string;
	spots: number;
	where: {
		kind: 'place' | 'event';
		key: string;
		name: string;
		address: string | null;
		private: boolean;
	};
	/** The people who hold a spot: pencilled in, booked or confirmed. */
	people: PersonOnShift[];
	/** Everyone else who was on it: moved, cancelled, declined, lapsed. */
	gone: PersonOnShift[];
	open: number;
};

export type Seen = { seesPrivate: boolean };

const stateOrder: Record<BookingState, number> = {
	confirmed: 0,
	booked: 1,
	pencilled: 2,
	moved: 3,
	cancelled: 4,
	declined: 5,
	lapsed: 6
};

/**
 * The shifts from `from` to `to` (inclusive), with their place or event and the
 * people on them. Shifts of private events are left out unless `seesPrivate`.
 * Archived places and events are left out.
 */
export async function shiftsBetween(
	db: Db,
	orgId: string,
	from: string,
	to: string,
	seen: Seen
): Promise<ShiftView[]> {
	const scoped = forOrg(db, orgId);
	const shifts = await scoped.select(
		schema.shift,
		and(gte(schema.shift.date, from), lte(schema.shift.date, to))
	);
	return describeShifts(db, orgId, shifts, seen);
}

/** Puts names, places and people on shift rows. */
export async function describeShifts(
	db: Db,
	orgId: string,
	shifts: (typeof schema.shift.$inferSelect)[],
	seen: Seen
): Promise<ShiftView[]> {
	if (shifts.length === 0) return [];
	const scoped = forOrg(db, orgId);
	const placeKeys = [...new Set(shifts.map((s) => s.place_key).filter((k): k is string => !!k))];
	const eventKeys = [...new Set(shifts.map((s) => s.event_key).filter((k): k is string => !!k))];
	const shiftKeys = shifts.map((s) => s.source_key);
	const [places, events, bookings] = await Promise.all([
		placeKeys.length ? scoped.select(schema.place, inArray(schema.place.source_key, placeKeys)) : [],
		eventKeys.length ? scoped.select(schema.event, inArray(schema.event.source_key, eventKeys)) : [],
		scoped.select(schema.booking, inArray(schema.booking.shift_key, shiftKeys))
	]);
	const personKeys = [...new Set(bookings.map((b) => b.person_key))];
	const people = personKeys.length
		? await scoped.select(schema.person, inArray(schema.person.source_key, personKeys))
		: [];
	const placeBy = new Map(places.map((p) => [p.source_key, p]));
	const eventBy = new Map(events.map((e) => [e.source_key, e]));
	const personBy = new Map(people.map((p) => [p.source_key, p]));

	const views: ShiftView[] = [];
	for (const s of shifts) {
		let where: ShiftView['where'] | null = null;
		if (s.place_key) {
			const p = placeBy.get(s.place_key);
			if (!p || p.archived) continue;
			where = { kind: 'place', key: p.source_key, name: p.name, address: p.address, private: false };
		} else if (s.event_key) {
			const e = eventBy.get(s.event_key);
			if (!e || e.archived) continue;
			if (e.private && !seen.seesPrivate) continue;
			where = {
				kind: 'event',
				key: e.source_key,
				name: e.event ?? 'An event',
				address: e.address,
				private: e.private
			};
		}
		if (!where) continue;
		const on = bookings
			.filter((b) => b.shift_key === s.source_key)
			.map((b): PersonOnShift => {
				const person = personBy.get(b.person_key);
				const name = person?.name ?? person?.email ?? 'Someone';
				return {
					bookingKey: b.source_key,
					personKey: b.person_key,
					name,
					short: shortName(person?.name ?? null),
					state: b.state,
					plusOne: b.plus_one,
					askedAt: b.asked_at,
					attendance: b.attendance,
					afterDone: b.after_done,
					signatures: b.signatures
				};
			})
			.sort((a, b) => stateOrder[a.state] - stateOrder[b.state] || a.name.localeCompare(b.name));
		const holding = on.filter((p) => HOLDS_SPOT.includes(p.state));
		views.push({
			key: s.source_key,
			date: s.date,
			start: s.start_time,
			end: s.end_time,
			spots: s.spots,
			where,
			people: holding,
			gone: on.filter((p) => !HOLDS_SPOT.includes(p.state)),
			open: Math.max(0, s.spots - holding.length)
		});
	}
	return views.sort(
		(a, b) =>
			a.date.localeCompare(b.date) ||
			a.start.localeCompare(b.start) ||
			a.where.name.localeCompare(b.where.name)
	);
}

/** "5 people are going out to 3 places. 1 spot is still open." */
export function daySentence(shifts: ShiftView[]): string {
	if (shifts.length === 0) return 'Nobody is going out. No shifts are on the schedule.';
	const people = new Set(shifts.flatMap((s) => s.people.map((p) => p.personKey))).size;
	const places = new Set(shifts.map((s) => s.where.key)).size;
	const open = shifts.reduce((n, s) => n + s.open, 0);
	const where = `${places} ${places === 1 ? 'place' : 'places'}`;
	const gap =
		open === 0
			? 'Every spot is filled.'
			: `${open} ${open === 1 ? 'spot is' : 'spots are'} still open.`;
	if (people === 0) return `Nobody has a spot yet at ${where}. ${gap}`;
	return `${people} ${people === 1 ? 'person is' : 'people are'} going out to ${where}. ${gap}`;
}

/** "9 shifts are filled. 10 spots are still open." */
export function rangeSentence(shifts: ShiftView[]): string {
	if (shifts.length === 0) return 'No shifts are on the schedule.';
	const filled = shifts.filter((s) => s.open === 0).length;
	const open = shifts.reduce((n, s) => n + s.open, 0);
	const a = `${filled} ${filled === 1 ? 'shift is' : 'shifts are'} filled.`;
	const b =
		open === 0
			? 'Every spot is filled.'
			: `${open} ${open === 1 ? 'spot is' : 'spots are'} still open.`;
	return `${a} ${b}`;
}

/** The words next to a name (screen 26). */
export function stateWords(state: BookingState): string {
	switch (state) {
		case 'confirmed':
			return 'Confirmed';
		case 'booked':
			return 'Booked. Has not answered the reminder yet';
		case 'pencilled':
			return 'Pencilled in. Waiting to hear back';
		case 'moved':
			return 'Moved';
		case 'cancelled':
			return 'Cancelled';
		case 'declined':
			return 'Said no';
		case 'lapsed':
			return 'Never answered';
	}
}

/** One shift, described, or null. */
export async function describeShiftByKey(db: Db, orgId: string, key: string): Promise<ShiftView | null> {
	const rows = await forOrg(db, orgId).select(schema.shift, eq(schema.shift.source_key, key));
	const [view] = await describeShifts(db, orgId, rows, { seesPrivate: true });
	return view ?? null;
}
