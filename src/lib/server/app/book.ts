import { and, eq, inArray } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { HOLDS_SPOT, type BookingState } from '../db/schema';
import { forOrg } from '../db/scope';
import { shortName, timeWords, todayIn, whenWords, zonedInstant } from '../../schedule/dates';
import { inGroup, insertTracked, updateTracked } from './history';

type Shift = typeof schema.shift.$inferSelect;
type Booking = typeof schema.booking.$inferSelect;

export type BookResult =
	| { ok: true; words: string; change: string; bookingKey: string; personKey: string; shiftKey: string }
	| { ok: false; why: string };

const overlaps = (a: Shift, b: Shift) =>
	a.date === b.date && a.start_time < b.end_time && b.start_time < a.end_time;

async function where(t: Db, orgId: string, s: Shift) {
	const scoped = forOrg(t, orgId);
	if (s.place_key) {
		const [p] = await scoped.select(schema.place, eq(schema.place.source_key, s.place_key));
		return p?.name ?? 'that place';
	}
	const [e] = await scoped.select(schema.event, eq(schema.event.source_key, s.event_key!));
	return e?.event ?? 'that event';
}

/** "Example Market tomorrow, 9 am to noon". */
export async function shiftWords(t: Db, orgId: string, s: Shift, zone: string, now: Date = new Date()) {
	return `${await where(t, orgId, s)} ${whenWords(s.date, todayIn(zone, now))}, ${timeWords(s.start_time, s.end_time)}`;
}

async function holding(t: Db, orgId: string, personKey: string) {
	const scoped = forOrg(t, orgId);
	const mine = (await scoped.select(schema.booking, eq(schema.booking.person_key, personKey))).filter((b) =>
		HOLDS_SPOT.includes(b.state)
	);
	const keys = [...new Set(mine.map((b) => b.shift_key))];
	const shifts = keys.length ? await scoped.select(schema.shift, inArray(schema.shift.source_key, keys)) : [];
	return mine.map((b) => ({ booking: b, shift: shifts.find((s) => s.source_key === b.shift_key)! })).filter((x) => x.shift);
}

/**
 * Checks the two rules for one person on one shift, inside the caller's locked
 * transaction: the shift has a free spot, and the person holds no other shift
 * that overlaps it. A pencil-in counts for both. `except` is a booking to leave
 * out, for a move.
 */
async function check(t: Db, orgId: string, zone: string, personKey: string, s: Shift, except?: string, now: Date = new Date()): Promise<string | null> {
	const scoped = forOrg(t, orgId);
	const onShift = (await scoped.select(schema.booking, eq(schema.booking.shift_key, s.source_key))).filter(
		(b) => HOLDS_SPOT.includes(b.state) && b.source_key !== except
	);
	if (onShift.some((b) => b.person_key === personKey)) return 'That person is already on this shift.';
	if (onShift.length >= s.spots) return 'This shift is full. Every spot is taken.';
	for (const { booking, shift } of await holding(t, orgId, personKey)) {
		if (booking.source_key === except || shift.source_key === s.source_key) continue;
		if (overlaps(shift, s)) {
			return `That overlaps another shift: ${await shiftWords(t, orgId, shift, zone, now)}. Pick another time.`;
		}
	}
	return null;
}

async function personName(t: Db, orgId: string, key: string) {
	const [p] = await forOrg(t, orgId).select(schema.person, eq(schema.person.source_key, key));
	return p && !p.archived ? shortName(p.name ?? p.email) : null;
}

export type Place = {
	personKey: string;
	shiftKey: string;
	pencil?: boolean;
	plusOne?: boolean;
	source: 'organizer' | 'volunteer' | 'signup';
	by: string;
	now?: Date;
};

/** Books or pencils in one person on one shift, under the group's lock (Review Focus 1 and 2). */
export async function placePerson(db: Db, orgId: string, zone: string, p: Place): Promise<BookResult> {
	const now = p.now ?? new Date();
	return inGroup(db, orgId, async (t) => {
		const scoped = forOrg(t, orgId);
		const [s] = await scoped.select(schema.shift, eq(schema.shift.source_key, p.shiftKey));
		if (!s) return { ok: false, why: 'That shift is not on the schedule.' };
		if (zonedInstant(s.date, s.start_time, zone) <= now) return { ok: false, why: 'That shift has already started.' };
		const name = await personName(t, orgId, p.personKey);
		if (!name) return { ok: false, why: 'That person is not on your list.' };
		const problem = await check(t, orgId, zone, p.personKey, s, undefined, now);
		if (problem) return { ok: false, why: problem };
		const state: BookingState = p.pencil ? 'pencilled' : 'booked';
		const key = `app:${randomUUID()}`;
		const at = await shiftWords(t, orgId, s, zone, now);
		const words = p.pencil ? `${name} is pencilled in at ${at}.` : `${name} is at ${at}.`;
		const { change } = await insertTracked(t, orgId, { by: p.by, words }, 'booking', {
			source_key: key,
			source_row: 0,
			person_key: p.personKey,
			shift_key: s.source_key,
			state,
			plus_one: !!p.plusOne,
			asked_at: p.pencil ? now : null,
			source: p.source,
			changed_by: p.source === 'organizer' ? 'organizer' : 'volunteer'
		});
		return { ok: true, words: `Saved. ${words}`, change, bookingKey: key, personKey: p.personKey, shiftKey: s.source_key };
	});
}

export type Answer = 'yes' | 'no' | 'confirm' | 'cancel' | 'putback' | 'remove' | 'plusone' | 'noplusone';

/** Which states each answer may start from. */
const FROM: Record<Answer, BookingState[]> = {
	yes: ['pencilled'],
	no: ['pencilled'],
	confirm: ['booked'],
	cancel: ['booked', 'confirmed', 'pencilled'],
	putback: ['cancelled'],
	remove: ['pencilled', 'booked', 'confirmed'],
	plusone: ['pencilled', 'booked', 'confirmed'],
	noplusone: ['pencilled', 'booked', 'confirmed']
};

/**
 * Moves one booking through spec section 7's states. `who` is organizer or
 * volunteer: an organizer answering for a volunteer does what the volunteer's
 * own button does. "Put me back" checks the spot and the overlap again.
 */
export async function answer(
	db: Db,
	orgId: string,
	zone: string,
	bookingKey: string,
	action: Answer,
	who: { by: string; as: 'organizer' | 'volunteer' },
	now: Date = new Date()
): Promise<BookResult> {
	return inGroup(db, orgId, async (t) => {
		const scoped = forOrg(t, orgId);
		const [b] = await scoped.select(schema.booking, eq(schema.booking.source_key, bookingKey));
		if (!b) return { ok: false, why: 'That booking is not on the schedule.' };
		const [s] = await scoped.select(schema.shift, eq(schema.shift.source_key, b.shift_key));
		if (!s) return { ok: false, why: 'That shift is not on the schedule.' };
		if (!FROM[action].includes(b.state)) return { ok: false, why: stale(b.state) };
		const started = zonedInstant(s.date, s.start_time, zone) <= now;
		if (started && action !== 'plusone' && action !== 'noplusone')
			return { ok: false, why: 'That shift has already started.' };
		const name = (await personName(t, orgId, b.person_key)) ?? 'Someone';
		const at = await shiftWords(t, orgId, s, zone, now);
		if (action === 'putback') {
			const problem = await check(t, orgId, zone, b.person_key, s, b.source_key, now);
			if (problem) return { ok: false, why: `The spot is taken now. ${problem === 'This shift is full. Every spot is taken.' ? '' : problem}`.trim() };
		}
		const next: Partial<Booking> = { changed_by: who.as };
		let words = '';
		switch (action) {
			case 'yes':
				Object.assign(next, { state: 'booked', answered_at: now });
				words = `${name} said yes. ${name} is at ${at}.`;
				break;
			case 'no':
				Object.assign(next, { state: 'declined', answered_at: now });
				words = `${name} said no to ${at}. The spot is open.`;
				break;
			case 'confirm':
				Object.assign(next, { state: 'confirmed', answered_at: now });
				words = `${name} is coming to ${at}.`;
				break;
			case 'cancel':
				Object.assign(next, { state: b.state === 'pencilled' ? 'declined' : 'cancelled', answered_at: now });
				words = `${name} can't make it to ${at}. The spot is open.`;
				break;
			case 'putback':
				Object.assign(next, { state: 'booked' });
				words = `${name} is back on ${at}.`;
				break;
			case 'remove':
				Object.assign(next, { state: 'cancelled' });
				words = `${name} is off ${at}. The spot is open.`;
				break;
			case 'plusone':
				Object.assign(next, { plus_one: true, changed_by: b.changed_by });
				words = `${name} is bringing one more person to ${at}.`;
				break;
			case 'noplusone':
				Object.assign(next, { plus_one: false, changed_by: b.changed_by });
				words = `${name} is coming alone to ${at}.`;
				break;
		}
		const done = await updateTracked(t, orgId, { by: who.by, words }, 'booking', bookingKey, next);
		return { ok: true, words: `Saved. ${words}`, change: done!.change, bookingKey, personKey: b.person_key, shiftKey: s.source_key };
	});
}

function stale(state: BookingState) {
	switch (state) {
		case 'cancelled':
			return 'That person already said they cannot make it.';
		case 'declined':
			return 'That person already said no.';
		case 'confirmed':
			return 'That person already said they are coming.';
		case 'booked':
			return 'That person is already booked.';
		case 'moved':
			return 'That person was moved to another shift.';
		case 'lapsed':
			return 'That ask ran out when the shift started.';
		default:
			return 'That cannot be done now.';
	}
}

/** Moves a person to another shift: the old booking becomes Moved, a new one is Booked. */
export async function movePerson(
	db: Db,
	orgId: string,
	zone: string,
	bookingKey: string,
	toShiftKey: string,
	by: string,
	now: Date = new Date()
): Promise<BookResult> {
	return inGroup(db, orgId, async (t) => {
		const scoped = forOrg(t, orgId);
		const [b] = await scoped.select(schema.booking, eq(schema.booking.source_key, bookingKey));
		if (!b || !HOLDS_SPOT.includes(b.state)) return { ok: false, why: 'That person is not on that shift now.' };
		const [to] = await scoped.select(schema.shift, eq(schema.shift.source_key, toShiftKey));
		if (!to) return { ok: false, why: 'That shift is not on the schedule.' };
		if (zonedInstant(to.date, to.start_time, zone) <= now) return { ok: false, why: 'That shift has already started.' };
		const problem = await check(t, orgId, zone, b.person_key, to, b.source_key, now);
		if (problem) return { ok: false, why: problem };
		const name = (await personName(t, orgId, b.person_key)) ?? 'Someone';
		const at = await shiftWords(t, orgId, to, zone, now);
		await updateTracked(t, orgId, { by, words: `${name} moved from this shift.` }, 'booking', bookingKey, {
			state: 'moved',
			changed_by: 'organizer'
		});
		const key = `app:${randomUUID()}`;
		const words = `${name} moved to ${at}.`;
		const { change } = await insertTracked(t, orgId, { by, words }, 'booking', {
			source_key: key,
			source_row: 0,
			person_key: b.person_key,
			shift_key: to.source_key,
			state: 'booked',
			plus_one: b.plus_one,
			source: 'move',
			changed_by: 'organizer'
		});
		return { ok: true, words: `Saved. ${words}`, change, bookingKey: key, personKey: b.person_key, shiftKey: to.source_key };
	});
}

/** Pencil-ins whose shift has started with no answer become Lapsed. Returns how many. */
export async function lapsePencils(db: Db, orgId: string, zone: string, now: Date = new Date()) {
	return inGroup(db, orgId, async (t) => {
		const scoped = forOrg(t, orgId);
		const pencils = await scoped.select(schema.booking, eq(schema.booking.state, 'pencilled'));
		if (pencils.length === 0) return 0;
		const shifts = await scoped.select(schema.shift, inArray(schema.shift.source_key, [...new Set(pencils.map((p) => p.shift_key))]));
		let n = 0;
		for (const b of pencils) {
			const s = shifts.find((x) => x.source_key === b.shift_key);
			if (s && zonedInstant(s.date, s.start_time, zone) <= now) {
				await scoped.update(schema.booking, { state: 'lapsed' }, and(eq(schema.booking.source_key, b.source_key), eq(schema.booking.state, 'pencilled')));
				n++;
			}
		}
		return n;
	});
}
