import { beforeEach, describe, expect, test } from 'vitest';
import { and, eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { answer, movePerson, placePerson, takeSpots } from '../../src/lib/server/app/book';
import { inGroup, insertTracked, newBatch, undo, updateTracked } from '../../src/lib/server/app/history';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';

type Db = Awaited<ReturnType<typeof testDb>>;
const ZONE = 'America/New_York';
const NOW = new Date('2025-12-02T12:00:00Z');
const AVERY = 'email:avery@example.org';
const BLAKE = 'email:blake@example.org';
const CASEY = 'email:casey@example.org';
const DEVON = 'email:devon@example.org';
const MARKET_THU = 'shift:place:example market:2025-12-04:09:00-12:00';
const LIBRARY_THU = 'shift:place:sample library:2025-12-04:19:30-20:30';
const PLAZA_FRI = 'shift:place:test plaza:2025-12-05:11:00-14:00';

let db: Db;
let orgId: string;

beforeEach(async () => {
	db = await testDb();
	orgId = await seededGroup(db);
	await db.update(schema.org).set({ mode: 'moved' }).where(eq(schema.org.id, orgId));
});

const place = (personKey: string, shiftKey: string, pencil = false) =>
	placePerson(db, orgId, ZONE, { personKey, shiftKey, pencil, source: 'organizer', by: 'organizer@example.org', now: NOW });

const bookingOf = async (personKey: string, shiftKey: string) =>
	(await db.select().from(schema.booking).where(and(eq(schema.booking.person_key, personKey), eq(schema.booking.shift_key, shiftKey)))).sort(
		(a, b) => Number(b.source_key.startsWith('app:')) - Number(a.source_key.startsWith('app:'))
	)[0];

async function addShift(key: string, date: string, start: string, end: string, spots: number) {
	await db.insert(schema.shift).values({ org_id: orgId, source_key: key, source_row: 0, place_key: 'place:test plaza', date, start_time: start, end_time: end, spots });
}

describe('booking', () => {
	test('a free person is booked, with a history line, and the group is marked as changed', async () => {
		const done = await place(DEVON, PLAZA_FRI);
		expect(done).toMatchObject({ ok: true, words: 'Saved. Devon T. is at Test Plaza on Friday, 11 am to 2 pm.' });
		expect((await bookingOf(DEVON, PLAZA_FRI)).state).toBe('booked');
		const lines = await db.select().from(schema.change).where(eq(schema.change.org_id, orgId));
		expect(lines).toHaveLength(1);
		const [group] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
		expect(group.first_change_at).not.toBeNull();
	});

	test('two people for the last spot at once: one wins; a full shift refuses, and a pencil-in holds a spot', async () => {
		await addShift('shift:last', '2025-12-06', '09:00', '10:00', 1);
		const results = await Promise.all([place(DEVON, 'shift:last'), place(CASEY, 'shift:last')]);
		expect(results.filter((r) => r.ok)).toHaveLength(1);
		expect(results.find((r) => !r.ok)).toEqual({ ok: false, why: 'This shift is full. Every spot is taken.' });
		// One spot, pencilled in: the spot is held, so a booking is refused.
		await addShift('shift:pencil', '2025-12-07', '11:00', '12:00', 1);
		expect(await place(CASEY, 'shift:pencil', true)).toMatchObject({ ok: true });
		expect((await bookingOf(CASEY, 'shift:pencil')).state).toBe('pencilled');
		expect(await place(DEVON, 'shift:pencil')).toEqual({ ok: false, why: 'This shift is full. Every spot is taken.' });
	});

	test('an overlapping shift is refused and named; a pencil-in counts', async () => {
		await addShift('shift:evening', '2025-12-04', '19:00', '20:00', 3);
		const casey = await place(CASEY, 'shift:evening');
		expect(casey.ok).toBe(false);
		if (!casey.ok) expect(casey.why).toBe('That overlaps another shift: Sample Library on Thursday, 7:30 to 8:30 pm. Pick another time.');
		await addShift('shift:morning', '2025-12-04', '10:00', '11:00', 3);
		const blake = await place(BLAKE, 'shift:morning');
		expect(blake.ok).toBe(false);
		await addShift('shift:after', '2025-12-04', '12:00', '13:00', 3);
		expect((await place(BLAKE, 'shift:after')).ok).toBe(true);
	});

	test('a person already on the shift, a started shift, and an unknown person are refused', async () => {
		expect(await place(AVERY, MARKET_THU)).toEqual({ ok: false, why: 'That person is already on this shift.' });
		await addShift('shift:past', '2025-12-01', '09:00', '10:00', 3);
		expect(await place(DEVON, 'shift:past')).toEqual({ ok: false, why: 'That shift has already started.' });
		expect(await place('email:nobody@example.org', PLAZA_FRI)).toEqual({ ok: false, why: 'That person is not on your list.' });
	});
});

describe('answers', () => {
	const who = { by: 'organizer@example.org', as: 'organizer' as const };
	const act = (key: string, a: Parameters<typeof answer>[4]) => answer(db, orgId, ZONE, key, a, who, NOW);

	test('pencilled in, said yes, coming, cannot make it, put back', async () => {
		const b = (await bookingOf(BLAKE, MARKET_THU)).source_key;
		expect(await act(b, 'yes')).toMatchObject({ ok: true });
		expect((await bookingOf(BLAKE, MARKET_THU)).state).toBe('booked');
		expect(await act(b, 'yes')).toEqual({ ok: false, why: 'That person is already booked.' });
		expect(await act(b, 'confirm')).toMatchObject({ ok: true });
		expect(await act(b, 'cancel')).toMatchObject({ ok: true, words: "Saved. Blake S. can't make it to Example Market on Thursday, 9 am to noon. The spot is open." });
		expect((await bookingOf(BLAKE, MARKET_THU)).state).toBe('cancelled');
		expect(await act(b, 'putback')).toMatchObject({ ok: true });
		expect((await bookingOf(BLAKE, MARKET_THU)).state).toBe('booked');
	});

	test('put back in a moved group keeps the one plan on the same booking', async () => {
		const b = (await bookingOf(BLAKE, MARKET_THU)).source_key;
		await act(b, 'yes');
		await db.insert(schema.sheet_plan).values({ org_id: orgId, booking_key: b, person_key: BLAKE, shift_key: MARKET_THU, answered_at: NOW, answered_by: 'dana@example.org', has: 'print' });
		await act(b, 'cancel');
		expect(await act(b, 'putback')).toMatchObject({ ok: true });
		const plans = await db.select().from(schema.sheet_plan);
		expect(plans.map((p) => p.booking_key)).toEqual([(await bookingOf(BLAKE, MARKET_THU)).source_key]);
	});

	test('said no frees the spot; put back after the spot was taken is refused', async () => {
		const b = (await bookingOf(BLAKE, MARKET_THU)).source_key;
		await act(b, 'yes');
		await act(b, 'cancel');
		expect((await place(DEVON, MARKET_THU)).ok).toBe(true);
		const back = await act(b, 'putback');
		expect(back.ok).toBe(false);
		if (!back.ok) expect(back.why).toMatch(/^The spot is taken now/);
	});

	test('a plus one takes no spot', async () => {
		const a = (await bookingOf(AVERY, MARKET_THU)).source_key;
		expect(await act(a, 'plusone')).toMatchObject({ ok: true });
		expect((await bookingOf(AVERY, MARKET_THU)).plus_one).toBe(true);
	});

	test('moving makes the old booking Moved and a new one Booked', async () => {
		const c = (await bookingOf(CASEY, LIBRARY_THU)).source_key;
		const moved = await movePerson(db, orgId, ZONE, c, PLAZA_FRI, 'organizer@example.org', NOW);
		expect(moved).toMatchObject({ ok: true, words: 'Saved. Casey P. moved to Test Plaza on Friday, 11 am to 2 pm.' });
		expect((await bookingOf(CASEY, LIBRARY_THU)).state).toBe('moved');
		expect((await bookingOf(CASEY, PLAZA_FRI)).state).toBe('booked');
	});

});

describe('undo', () => {
	test('undo a booking removes it; undo again is refused', async () => {
		const done = await place(DEVON, PLAZA_FRI);
		if (!done.ok) throw new Error(done.why);
		expect(await undo(db, orgId, done.change, 'organizer@example.org')).toMatchObject({ ok: true });
		expect(await bookingOf(DEVON, PLAZA_FRI)).toBeUndefined();
		expect(await undo(db, orgId, done.change, 'organizer@example.org')).toEqual({ ok: false, why: 'That change was already undone.' });
	});

	test('undo is refused once the record changed again', async () => {
		const b = (await bookingOf(BLAKE, MARKET_THU)).source_key;
		const who = { by: 'organizer@example.org', as: 'organizer' as const };
		const yes = await answer(db, orgId, ZONE, b, 'yes', who, NOW);
		await answer(db, orgId, ZONE, b, 'confirm', who, NOW);
		if (!yes.ok) throw new Error(yes.why);
		expect(await undo(db, orgId, yes.change, 'organizer@example.org')).toEqual({
			ok: false,
			why: 'It has changed again since, so the app cannot put it back.'
		});
	});

	test('undo puts a state back', async () => {
		const b = (await bookingOf(BLAKE, MARKET_THU)).source_key;
		const yes = await answer(db, orgId, ZONE, b, 'yes', { by: 'o', as: 'organizer' }, NOW);
		if (!yes.ok) throw new Error(yes.why);
		expect(await undo(db, orgId, yes.change, 'o')).toMatchObject({ ok: true });
		expect((await bookingOf(BLAKE, MARKET_THU)).state).toBe('pencilled');
	});

	test('another group cannot undo this group change', async () => {
		const done = await place(DEVON, PLAZA_FRI);
		if (!done.ok) throw new Error(done.why);
		const other = await seededGroup(db, undefined, 'Other Group');
		expect(await undo(db, other, done.change, 'o')).toEqual({ ok: false, why: 'That change is not in the history.' });
	});
});

describe('undo of a batch (PF9)', () => {
	const who = (batch?: string) => ({ by: 'organizer@example.org', words: 'Saved a sheet plan.', ...(batch ? { batch } : {}) });
	const plan = (booking: string, person: string) => ({
		booking_key: booking,
		person_key: person,
		shift_key: MARKET_THU,
		has: 'have',
		answered_at: NOW,
		answered_by: 'organizer@example.org'
	});
	const plans = () => db.select().from(schema.sheet_plan);

	test('a sheet plan saved with insertTracked is undone by its history line', async () => {
		const saved = await inGroup(db, orgId, (t) => insertTracked(t, orgId, who(), 'sheet_plan', plan('b:1', AVERY)));
		expect(await plans()).toHaveLength(1);
		expect(await undo(db, orgId, saved.change, 'organizer@example.org')).toMatchObject({ ok: true });
		expect(await plans()).toHaveLength(0);
	});

	test('Undo of one line of a batch reverses every line of it, newest first', async () => {
		const batch = newBatch();
		const first = await inGroup(db, orgId, async (t) => {
			const a = await insertTracked(t, orgId, who(batch), 'sheet_plan', plan('b:1', AVERY));
			await insertTracked(t, orgId, who(batch), 'sheet_plan', plan('b:2', BLAKE));
			return a;
		});
		expect(await plans()).toHaveLength(2);
		// Undo from the older line: both go.
		expect(await undo(db, orgId, first.change, 'organizer@example.org')).toMatchObject({ ok: true });
		expect(await plans()).toHaveLength(0);
		const lines = await db.select().from(schema.change);
		const undone = lines.filter((l) => l.undoes);
		expect(undone).toHaveLength(2);
		expect(undone[0].batch).toBeTruthy();
		expect(undone[0].batch).toBe(undone[1].batch);
		expect(undone[0].batch).not.toBe(batch);
		expect(lines.filter((l) => !l.undoes).every((l) => l.undone_at)).toBe(true);
	});

	test('an Undo line of a batch cannot itself be undone', async () => {
		const batch = newBatch();
		const saved = await inGroup(db, orgId, async (t) => {
			const a = await insertTracked(t, orgId, who(batch), 'sheet_plan', plan('b:1', AVERY));
			await insertTracked(t, orgId, who(batch), 'sheet_plan', plan('b:2', BLAKE));
			return a;
		});
		await undo(db, orgId, saved.change, 'organizer@example.org');
		const [undoLine] = (await db.select().from(schema.change)).filter((l) => l.undoes);
		expect(await undo(db, orgId, undoLine.id, 'organizer@example.org')).toEqual({ ok: false, why: 'An Undo cannot itself be undone. Make the change again.' });
		expect(await plans()).toHaveLength(0);
	});

	test('two lines on one record in one batch (insert, then update) are undone newest first', async () => {
		const batch = newBatch();
		const saved = await inGroup(db, orgId, async (t) => {
			const a = await insertTracked(t, orgId, who(batch), 'sheet_plan', plan('b:1', AVERY));
			await updateTracked(t, orgId, who(batch), 'sheet_plan', String(a.row.id), { sheets: 20 });
			return a;
		});
		expect((await plans())[0].sheets).toBe(20);
		expect(await undo(db, orgId, saved.change, 'organizer@example.org')).toMatchObject({ ok: true });
		expect(await plans()).toHaveLength(0);
	});

	test('a batch with one record changed since is not undone at all', async () => {
		const batch = newBatch();
		const saved = await inGroup(db, orgId, async (t) => {
			const a = await insertTracked(t, orgId, who(batch), 'sheet_plan', plan('b:1', AVERY));
			const b = await insertTracked(t, orgId, who(batch), 'sheet_plan', plan('b:2', BLAKE));
			return { a, b };
		});
		await inGroup(db, orgId, (t) => updateTracked(t, orgId, who(), 'sheet_plan', String(saved.b.row.id), { sheets: 40 }));
		const r = await undo(db, orgId, saved.a.change, 'organizer@example.org');
		expect(r).toEqual({ ok: false, why: 'It has changed again since, so the app cannot put it back.' });
		expect(await plans()).toHaveLength(2);
		expect((await db.select().from(schema.change)).filter((l) => l.undoes)).toHaveLength(0);
	});
});

describe('put back and swap', () => {
	test('putting a swapped booking back clears the swapped reason', async () => {
		await place(DEVON, PLAZA_FRI);
		const key = (await bookingOf(DEVON, PLAZA_FRI)).source_key;
		await db.update(schema.booking).set({ state: 'cancelled', cancel_reason: 'swapped' }).where(eq(schema.booking.source_key, key));
		const done = await answer(db, orgId, ZONE, key, 'putback', { by: 'organizer@example.org', as: 'organizer' }, NOW);
		expect(done.ok).toBe(true);
		expect(await bookingOf(DEVON, PLAZA_FRI)).toMatchObject({ state: 'booked', cancel_reason: null });
	});

	test('a swap of a booking whose shift is already past is refused: the old booking stays', async () => {
		await addShift('shift:new', '2025-12-06', '09:00', '10:00', 2);
		await addShift('shift:past', '2025-12-01', '09:00', '12:00', 2);
		await place(DEVON, PLAZA_FRI).then(() => undefined);
		await db.insert(schema.booking).values({ org_id: orgId, source_key: 'app:past', sheet_id: 'x', source_row: 0, person_key: DEVON, shift_key: 'shift:past', state: 'booked', plus_one: false, source: 'organizer', changed_by: 'organizer' });
		const done = await takeSpots(db, orgId, ZONE, { personKey: DEVON, shiftKeys: ['shift:new'], swap: 'app:past', by: 'volunteer:x', now: NOW });
		expect(done.booked).toEqual(['shift:new']);
		expect(done.swapped).toBe(false);
		expect((await bookingOf(DEVON, 'shift:past')).state).toBe('booked');
	});

	test('a swap of a booking still ahead releases it when something new is booked', async () => {
		await addShift('shift:new', '2025-12-06', '09:00', '10:00', 2);
		await place(DEVON, PLAZA_FRI);
		const key = (await bookingOf(DEVON, PLAZA_FRI)).source_key;
		const done = await takeSpots(db, orgId, ZONE, { personKey: DEVON, shiftKeys: ['shift:new'], swap: key, by: 'volunteer:x', now: NOW });
		expect(done.swapped).toBe(true);
		expect(await bookingOf(DEVON, PLAZA_FRI)).toMatchObject({ state: 'cancelled', cancel_reason: 'swapped' });
	});
});

describe('plans change: runs are flagged, never deleted (S11, W12 in moved)', () => {
	const who = { by: 'organizer@example.org', as: 'organizer' as const };
	const runs = (person: string) => db.select().from(schema.sheet_run).where(and(eq(schema.sheet_run.org_id, orgId), eq(schema.sheet_run.person_key, person)));
	const delivery = async (person: string, date: string, runner: string | null = 'Alex Sample') =>
		(await db.insert(schema.sheet_run).values({ org_id: orgId, kind: 'delivery', person_key: person, runner, runner_key: runner ? 'email:alex@example.org' : null, date, sheets: 40 }).returning())[0];

	test('a cancelled shift flags its run and deletes nothing', async () => {
		const c = (await bookingOf(CASEY, LIBRARY_THU)).source_key;
		const run = await delivery(CASEY, '2025-12-03');
		expect(await answer(db, orgId, ZONE, c, 'cancel', who, NOW)).toMatchObject({ ok: true });
		const [after] = await runs(CASEY);
		expect(after).toMatchObject({ id: run.id, flag: 'cancelled', done_at: null, runner: 'Alex Sample' });
		// One Undo puts the booking and the run back.
		const [line] = await db.select().from(schema.change).where(and(eq(schema.change.org_id, orgId), eq(schema.change.table_name, 'booking')));
		await undo(db, orgId, line.id, 'organizer@example.org');
		expect((await runs(CASEY))[0].flag).toBeNull();
		expect((await bookingOf(CASEY, LIBRARY_THU)).state).toBe('booked');
	});

	test('a cancel in a synced group flags nothing', async () => {
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		const { flagForBooking } = await import('../../src/lib/server/app/runFlags');
		await delivery(CASEY, '2025-12-03');
		const b = await bookingOf(CASEY, LIBRARY_THU);
		expect(await inGroup(db, orgId, (t) => flagForBooking(t, orgId, { by: 'o', batch: newBatch() }, b, { kind: 'cancelled' }, '2025-12-02'))).toBe(0);
		expect((await runs(CASEY))[0].flag).toBeNull();
	});

	test('a moved shift flags its run and a delivery now on or after the shift day', async () => {
		await addShift('shift:wed', '2025-12-03', '15:00', '16:00', 3);
		const c = (await bookingOf(CASEY, LIBRARY_THU)).source_key;
		const served = await delivery(CASEY, '2025-12-03');
		// Planned for Friday: once Casey moves to Wednesday, it comes on or after the shift day.
		const late = await delivery(CASEY, '2025-12-05', null);
		expect(await movePerson(db, orgId, ZONE, c, 'shift:wed', 'organizer@example.org', NOW)).toMatchObject({ ok: true });
		const flags = new Map((await runs(CASEY)).map((r) => [r.id, r.flag]));
		expect(flags.get(served.id)).toBe('moved:2025-12-03');
		expect(flags.get(late.id)).toBe('moved:2025-12-03');
		expect(await runs(CASEY)).toHaveLength(2);
	});

	test("a swap for another spot flags the old spot's delivery with the new day", async () => {
		const c = (await bookingOf(CASEY, LIBRARY_THU)).source_key;
		const run = await delivery(CASEY, '2025-12-03');
		const done = await takeSpots(db, orgId, ZONE, { personKey: CASEY, shiftKeys: [PLAZA_FRI], swap: c, by: `volunteer:${CASEY}`, now: NOW });
		expect(done.swapped).toBe(true);
		expect((await runs(CASEY)).find((r) => r.id === run.id)?.flag).toBe('moved:2025-12-05');
	});
});

describe('book every pick and its sheets answer at once', () => {
	const DROP = { have: false, count: 3, how: 'dropoff' } as const;
	const plans = () => db.select().from(schema.sheet_plan).where(eq(schema.sheet_plan.org_id, orgId));
	const take = (shiftKeys: string[], sheets: Parameters<typeof takeSpots>[3]['sheets']) =>
		takeSpots(db, orgId, ZONE, { personKey: DEVON, shiftKeys, sheets, by: `volunteer:${DEVON}`, now: NOW });

	beforeEach(async () => {
		await addShift('shift:a', '2025-12-06', '09:00', '10:00', 2);
		await addShift('shift:b', '2025-12-07', '09:00', '10:00', 2);
	});

	test('takes every pick and saves one sheets answer on each new booking', async () => {
		const done = await take(['shift:a', 'shift:b'], DROP);
		expect(done.booked).toEqual(['shift:a', 'shift:b']);
		const rows = await plans();
		expect(rows).toHaveLength(2);
		expect(rows.map((r) => r.shift_key).sort()).toEqual(['shift:a', 'shift:b']);
		for (const r of rows) expect(r).toMatchObject({ has: 'dropoff', sheets: 3, person_key: DEVON });
		// One batch: a single Undo takes back both bookings and both plans.
		const batches = new Set((await db.select().from(schema.change).where(eq(schema.change.org_id, orgId))).map((c) => c.batch));
		expect(batches.size).toBe(1);
	});

	test('"have" saves has=have with no count', async () => {
		await take(['shift:a'], { have: true });
		expect(await plans()).toMatchObject([{ has: 'have', sheets: null, deliver_to: null }]);
	});

	test('a pick filled by someone else is counted in full and the rest still book', async () => {
		await addShift('shift:last', '2025-12-08', '09:00', '10:00', 1);
		await place(CASEY, 'shift:last');
		const done = await take(['shift:last', 'shift:a'], DROP);
		expect(done).toMatchObject({ booked: ['shift:a'], full: 1, gone: 1, already: [] });
		expect(await plans()).toHaveLength(1);
	});

	test('booking the same picks twice books nothing new and names them in already', async () => {
		await take(['shift:a', 'shift:b'], DROP);
		const again = await take(['shift:a', 'shift:b'], { have: false, count: 9, how: 'pickup' });
		expect(again).toMatchObject({ booked: [], gone: 0, already: ['shift:a', 'shift:b'] });
		const rows = await plans();
		expect(rows).toHaveLength(2);
		for (const r of rows) expect(r).toMatchObject({ has: 'dropoff', sheets: 3 });
	});

	test('a refused sheets answer keeps the bookings and says why in planError', async () => {
		const done = await take(['shift:a', 'shift:b'], { have: false, count: 10_001, how: 'pickup' });
		expect(done.booked).toEqual(['shift:a', 'shift:b']);
		expect(done.planError).toBe('Type a number of sheets.');
		expect(await plans()).toEqual([]);
		expect((await bookingOf(DEVON, 'shift:a')).state).toBe('booked');
		expect((await take(['shift:a'], null)).planError).toBeNull();
	});

	test('sheets null saves no sheet_plan', async () => {
		const done = await take(['shift:a'], null);
		expect(done.booked).toEqual(['shift:a']);
		expect(await plans()).toEqual([]);
	});
});
