import { and, eq, gte, inArray, lte } from 'drizzle-orm';
import { matchBuddy } from '../../schedule/buddy';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { HOLDS_SPOT, type BookingState } from '../db/schema';
import { forOrg } from '../db/scope';
import { shortName, todayIn } from '../../schedule/dates';
import { clearsNew, stillNew } from '../../schedule/personWords';
import { bookingSheets } from '../../schedule/bookingSheets';
import type { Tone } from '../../schedule/sheets';
import { workbookGivers } from '../sync/sheetLog';
import { droppedSince, sheetsOutFrom } from '../../schedule/handoffs';
import { keepsReading, writesWorkbook } from './mode';
import { wardOf, type Ward } from '../../schedule/wards';

export type PersonOnShift = {
	bookingKey: string;
	personKey: string;
	/** The full name, for organizers. Viewers get `short` only. */
	name: string;
	short: string;
	state: BookingState;
	/** Why it was cancelled when the app has a word for it: 'swapped'. */
	cancelReason: string | null;
	plusOne: boolean;
	askedAt: Date | null;
	attendance: string | null;
	afterDone: boolean;
	signatures: number | null;
	/** The date of the shift this booking is for. */
	shiftDate: string;
	/** The person came from a sign-up row and is not on People yet. */
	isNew: boolean;
	/** Where the booking came from: workbook, organizer, volunteer, signup. */
	source: string;
	/** The sheet tag (8.1) for a booking that holds a spot, with the petition on; null otherwise. */
	sheet: { words: string; tone: Tone } | null;
	/** Requested buddy: the matched buddy's first name ("with Sam"); null when none or no match. */
	buddy?: string | null;
	/** Shifts' Wants a buddy for this booking: true, false, or null when not asked (2026-12-07 call). */
	wantsBuddy?: boolean | null;
};

export type ShiftView = {
	key: string;
	date: string;
	start: string;
	end: string;
	spots: number;
	/** Shifts' Priority checkbox is ticked on at least one active or open row of this shift. */
	priority: boolean;
	where: {
		kind: 'place' | 'event';
		key: string;
		name: string;
		address: string | null;
		private: boolean;
		/**
		 * Offered for booking: a place's Send volunteers is ticked, an event is
		 * bookable. A place with several Places rows goes by the row this shift
		 * belongs to (`shift.offered`). Not offered, its open spots are offered nowhere; shifts with
		 * people on them still show to those people and to organizers.
		 */
		offered: boolean;
		/** Priority is ticked on Places (◆), by the row this shift belongs to when the place has several (`shift.place_priority`). */
		priority: boolean;
		/** A place's Quadrant as typed (NW, Northwest, ...); null for an event. */
		quadrant?: string | null;
		/** A place's ward, read from its Area ("Ward 6"); null for an event or an Area that names none. */
		ward?: Ward | null;
		/** A place whose spot is not set yet (the Place to be confirmed flag). */
		toConfirm?: boolean;
	};
	/** The people who hold a spot: pencilled in, booked or confirmed. */
	people: PersonOnShift[];
	/** Everyone else who was on it: moved, cancelled, declined. */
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
	declined: 5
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
	seen: Seen,
	zone: string,
	now: Date = new Date()
): Promise<ShiftView[]> {
	const scoped = forOrg(db, orgId);
	const shifts = await scoped.select(
		schema.shift,
		and(gte(schema.shift.date, from), lte(schema.shift.date, to))
	);
	return describeShifts(db, orgId, shifts, seen, zone, now);
}

const filled = (v: string | null | undefined) => (v ?? '').trim() !== '';

/**
 * The sheet tag of each booking that holds a spot, by booking key, when the
 * group has the petition on (8.1). Empty with it off, so no tag shows.
 */
async function sheetTags(
	db: Db,
	orgId: string,
	holding: { bookingKey: string; personKey: string; shiftDate: string }[],
	people: Map<string, typeof schema.person.$inferSelect>,
	today: string
): Promise<Map<string, { words: string; tone: Tone }>> {
	const out = new Map<string, { words: string; tone: Tone }>();
	if (holding.length === 0) return out;
	// `org` has no org_id, so it is read by its id.
	const [group] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
	if (!group?.petition_on) return out;
	const scoped = forOrg(db, orgId);
	const keys = [...new Set(holding.map((h) => h.personKey))];
	const reads = keepsReading(group.mode);
	const [plans, handoffs, runs, givers] = await Promise.all([
		scoped.select(schema.sheet_plan, inArray(schema.sheet_plan.booking_key, holding.map((h) => h.bookingKey))),
		scoped.select(schema.handoff, inArray(schema.handoff.person_key, keys)),
		scoped.select(schema.sheet_run, inArray(schema.sheet_run.person_key, keys)),
		// The workbook names a giver only in a group that still reads it (S14).
		reads ? workbookGivers(db, orgId) : new Map<string, string>()
	]);
	for (const h of holding) {
		const person = people.get(h.personKey);
		const plan = plans.find((p) => p.booking_key === h.bookingKey) ?? null;
		const theirs = handoffs.filter((x) => x.person_key === h.personKey);
		const { tag } = bookingSheets({
			plan,
			runs: runs.filter((r) => r.person_key === h.personKey),
			sheetsOut: sheetsOutFrom(theirs),
			droppedSince: !!plan && droppedSince(theirs, todayIn(group.time_zone, plan.answered_at)),
			workbookGiver: givers.get(h.bookingKey) ?? null,
			readsWorkbook: reads,
			setupOnFile: writesWorkbook(group.mode) ? !!person?.setup_on_file : null,
			home: [person?.home_address, person?.unit].filter(filled).join(', ') || null,
			shiftDate: h.shiftDate,
			today
		});
		out.set(h.bookingKey, tag);
	}
	return out;
}

/** Puts names, places and people on shift rows. */
export async function describeShifts(
	db: Db,
	orgId: string,
	shifts: (typeof schema.shift.$inferSelect)[],
	seen: Seen,
	zone: string,
	now: Date = new Date()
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
	// New clears at the first logged contact or first booking, the same rule People uses.
	const [contacts, theirBookings] = personKeys.length
		? await Promise.all([
				scoped.select(schema.contact, inArray(schema.contact.person_key, personKeys)),
				scoped.select(schema.booking, inArray(schema.booking.person_key, personKeys))
			])
		: [[], []];
	const theirShiftKeys = [...new Set(theirBookings.map((b) => b.shift_key))];
	const theirShifts = theirShiftKeys.length
		? await scoped.select(schema.shift, inArray(schema.shift.source_key, theirShiftKeys))
		: [];
	const theirDate = new Map(theirShifts.map((x) => [x.source_key, x.date]));
	const today = todayIn(zone, now);
	const contactCount = new Map<string, number>();
	for (const c of contacts) contactCount.set(c.person_key, (contactCount.get(c.person_key) ?? 0) + 1);
	const heldCount = new Map<string, number>();
	for (const b of theirBookings)
		if (clearsNew(b, theirDate.get(b.shift_key), today)) heldCount.set(b.person_key, (heldCount.get(b.person_key) ?? 0) + 1);
	const tags = await sheetTags(
		db,
		orgId,
		bookings
			.filter((b) => HOLDS_SPOT.includes(b.state))
			.map((b) => ({ bookingKey: b.source_key, personKey: b.person_key, shiftDate: shifts.find((s) => s.source_key === b.shift_key)?.date ?? '' }))
			.filter((h) => h.shiftDate),
		new Map(people.map((p) => [p.source_key, p])),
		today
	);
	const placeBy = new Map(places.map((p) => [p.source_key, p]));
	const eventBy = new Map(events.map((e) => [e.source_key, e]));
	const personBy = new Map(people.map((p) => [p.source_key, p]));
	// Requested buddy: matched against everyone on People, read only when someone on these shifts asked.
	const buddyOf = new Map<string, string>();
	if (people.some((p) => p.requested_buddy)) {
		const everyone = (await scoped.select(schema.person)).map((p) => ({ key: p.source_key, name: p.name, archived: p.archived, requestedBuddy: p.requested_buddy }));
		const nameOf = new Map(everyone.map((p) => [p.key, p.name]));
		for (const p of people) {
			const buddy = p.archived ? null : matchBuddy(p.requested_buddy, p.source_key, everyone);
			if (buddy) buddyOf.set(p.source_key, shortName(nameOf.get(buddy) ?? null).split(' ')[0]);
		}
	}

	const views: ShiftView[] = [];
	for (const s of shifts) {
		let where: ShiftView['where'] | null = null;
		if (s.place_key) {
			const p = placeBy.get(s.place_key);
			if (!p || p.archived) continue;
			where = { kind: 'place', key: p.source_key, name: p.name, address: p.address, private: false, offered: s.offered ?? p.send_volunteers, priority: s.place_priority ?? p.priority, quadrant: p.quadrant, ward: wardOf(p.area), toConfirm: p.to_confirm };
		} else if (s.event_key) {
			const e = eventBy.get(s.event_key);
			if (!e || e.archived) continue;
			if (e.private && !seen.seesPrivate) continue;
			where = {
				kind: 'event',
				key: e.source_key,
				name: e.event ?? 'An event',
				address: e.address,
				private: e.private,
				offered: s.offered ?? e.bookable,
				priority: s.place_priority ?? e.priority,
				ward: wardOf(e.area)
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
					cancelReason: b.cancel_reason,
					plusOne: b.plus_one,
					askedAt: b.asked_at,
					attendance: b.attendance,
					afterDone: b.after_done,
					signatures: b.signatures,
					shiftDate: s.date,
					isNew: stillNew({
						isNew: person?.is_new ?? false,
						contacts: contactCount.get(b.person_key) ?? 0,
						heldOrPast: heldCount.get(b.person_key) ?? 0
					}),
					source: b.source,
					sheet: tags.get(b.source_key) ?? null,
					buddy: buddyOf.get(b.person_key) ?? null,
					wantsBuddy: person?.wants_buddy ?? b.wants_buddy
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
			priority: s.priority,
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

/** One shift, described, or null. */
export async function describeShiftByKey(db: Db, orgId: string, key: string, zone: string): Promise<ShiftView | null> {
	const rows = await forOrg(db, orgId).select(schema.shift, eq(schema.shift.source_key, key));
	const [view] = await describeShifts(db, orgId, rows, { seesPrivate: true }, zone);
	return view ?? null;
}
