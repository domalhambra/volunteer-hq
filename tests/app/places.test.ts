import { beforeEach, describe, expect, test } from 'vitest';
import { and, eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { addPlace, archivePlace, changePlaceRules, extendShifts, placeDetail, ruleWords } from '../../src/lib/server/app/places';
import { placePerson } from '../../src/lib/server/app/book';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';

type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;
const TODAY = '2025-12-01';

beforeEach(async () => {
	db = await testDb();
	orgId = await seededGroup(db);
	await db.update(schema.org).set({ mode: 'moved' }).where(eq(schema.org.id, orgId));
});

const shiftsAt = async (key: string) =>
	(await db.select().from(schema.shift).where(and(eq(schema.shift.org_id, orgId), eq(schema.shift.place_key, key)))).sort((a, b) => a.date.localeCompare(b.date));

describe('places', () => {
	test('a new regular place has its shifts for the next 4 weeks', async () => {
		const done = await addPlace(db, orgId, 'o', { name: 'Takoma Example', address: null, area: 'Northwest', once: false, days: [1, 3], date: null, times: [{ start: '17:00', end: '19:00' }], spots: 2, private: false }, TODAY);
		if ('error' in done) throw new Error(done.error);
		const shifts = await shiftsAt(done.key);
		expect(shifts.length).toBe(9);
		expect(shifts[0]).toMatchObject({ date: '2025-12-01', start_time: '17:00', end_time: '19:00', spots: 2 });
		expect(await extendShifts(db, orgId, TODAY)).toBe(0);
	});

	test("an event's page opens and lists its shifts", async () => {
		const done = await addPlace(db, orgId, 'o', { name: 'Example Fair', address: null, area: null, once: true, days: [], date: '2025-12-10', times: [{ start: '08:00', end: '10:00' }], spots: 3, private: false }, TODAY);
		if ('error' in done) throw new Error(done.error);
		const detail = await placeDetail(db, orgId, done.key, TODAY);
		expect(detail?.event?.source_key).toBe(done.key);
		expect(detail?.shifts.length).toBe(1);
	});

	test('a one-time event can be cut into shifts', async () => {
		const done = await addPlace(db, orgId, 'o', { name: 'Example Fair', address: null, area: null, once: true, days: [], date: '2025-12-10', times: [{ start: '08:00', end: '10:00' }, { start: '10:00', end: '12:00' }], spots: 3, private: true }, TODAY);
		if ('error' in done) throw new Error(done.error);
		const shifts = await db.select().from(schema.shift).where(eq(schema.shift.event_key, done.key));
		expect(shifts.map((s) => s.start_time).sort()).toEqual(['08:00', '10:00']);
		const [ev] = await db.select().from(schema.event).where(eq(schema.event.source_key, done.key));
		expect(ev).toMatchObject({ private: true, bookable: false });
	});

	test('changing days moves empty shifts and keeps a shift with someone on it', async () => {
		const done = await addPlace(db, orgId, 'o', { name: 'Rule Place', address: null, area: null, once: false, days: [2], date: null, times: [{ start: '09:00', end: '10:00' }], spots: 2, private: false }, TODAY);
		if ('error' in done) throw new Error(done.error);
		const [first] = await shiftsAt(done.key);
		const booked = await placePerson(db, orgId, 'America/New_York', { personKey: 'email:devon@example.org', shiftKey: first.source_key, source: 'organizer', by: 'o', now: new Date('2025-12-01T12:00:00Z') });
		expect(booked.ok).toBe(true);
		await changePlaceRules(db, orgId, 'o', done.key, { days: [4], times: [{ start: '09:00', end: '10:00' }], spots: 3 }, TODAY);
		const after = await shiftsAt(done.key);
		expect(after.some((s) => s.source_key === first.source_key)).toBe(true);
		const others = after.filter((s) => s.source_key !== first.source_key);
		expect(others.every((s) => new Date(`${s.date}T00:00:00Z`).getUTCDay() === 4 && s.spots === 3)).toBe(true);
	});

	test('removing a place keeps only the shifts with people on them', async () => {
		const done = await addPlace(db, orgId, 'o', { name: 'Gone Place', address: null, area: null, once: false, days: [2], date: null, times: [{ start: '09:00', end: '10:00' }], spots: 2, private: false }, TODAY);
		if ('error' in done) throw new Error(done.error);
		const [first] = await shiftsAt(done.key);
		await placePerson(db, orgId, 'America/New_York', { personKey: 'email:devon@example.org', shiftKey: first.source_key, source: 'organizer', by: 'o', now: new Date('2025-12-01T12:00:00Z') });
		const r = await archivePlace(db, orgId, 'o', done.key, TODAY);
		expect(r?.kept).toBe(1);
		expect((await shiftsAt(done.key)).map((s) => s.source_key)).toEqual([first.source_key]);
		expect(await db.select().from(schema.shift_rule).where(eq(schema.shift_rule.place_key, done.key))).toEqual([]);
	});

	test('the same slot under another key is not made twice', async () => {
		await db.insert(schema.shift_rule).values({ org_id: orgId, place_key: 'place:example market', weekday: 4, start_time: '09:00', end_time: '12:00', spots: 2 });
		await db.update(schema.shift).set({ source_key: 'other-key' }).where(eq(schema.shift.source_key, 'shift:place:example market:2025-12-04:09:00-12:00'));
		await extendShifts(db, orgId, TODAY);
		const thu = (await shiftsAt('place:example market')).filter((s) => s.date === '2025-12-04' && s.start_time === '09:00');
		expect(thu).toHaveLength(1);
	});

	test('rule words', () => {
		expect(ruleWords([{ weekday: 5, start_time: '10:00', end_time: '12:00', spots: 2 }, { weekday: 6, start_time: '10:00', end_time: '12:00', spots: 2 }])).toBe('Fri and Sat, 10 am to noon');
	});
});
