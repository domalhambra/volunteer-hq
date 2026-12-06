import { beforeEach, describe, expect, test } from 'vitest';
import { eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { pipeline } from '../../src/lib/server/app/pipeline';
import { makeOrg, testDb } from '../helpers/db';

// Made-up people only. "Now" is Thu Dec 10 2026, 1 pm in New York.
type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;
const NOW = new Date('2026-12-10T18:00:00Z');
let row = 0;

async function group(set: Partial<typeof schema.org.$inferInsert> = {}) {
	if (Object.keys(set).length) await db.update(schema.org).set(set).where(eq(schema.org.id, orgId));
	return (await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0];
}

const mirrored = (key: string) => ({ org_id: orgId, source_key: key, source_row: ++row });

async function person(key: string, name: string, o: Partial<typeof schema.person.$inferInsert> = {}) {
	await db.insert(schema.person).values({ ...mirrored(key), name, phone: '202-555-0100', email: `${key}@example.org`, home_quadrant: 'NE', home_address: '12 Sample St NE', ...o });
}
async function place(key: string, name: string) {
	await db.insert(schema.place).values({ ...mirrored(key), name });
}
async function shift(key: string, placeKey: string, date: string) {
	await db.insert(schema.shift).values({ ...mirrored(key), place_key: placeKey, date, start_time: '10:00', end_time: '12:00', spots: 4 });
}
async function booking(key: string, personKey: string, shiftKey: string, o: Partial<typeof schema.booking.$inferInsert> = {}) {
	await db.insert(schema.booking).values({ ...mirrored(key), person_key: personKey, shift_key: shiftKey, state: 'booked', asked_at: new Date('2026-12-01T15:00:00Z'), ...o });
}
async function plan(bookingKey: string, personKey: string, shiftKey: string, o: Partial<typeof schema.sheet_plan.$inferInsert> = {}) {
	await db.insert(schema.sheet_plan).values({
		org_id: orgId,
		booking_key: bookingKey,
		person_key: personKey,
		shift_key: shiftKey,
		answered_at: new Date('2026-12-07T15:00:00Z'),
		answered_by: `volunteer:${personKey}`,
		...o
	});
}

beforeEach(async () => {
	db = await testDb();
	orgId = await makeOrg(db, 'Made-up Group');
	await group({ time_zone: 'America/New_York', mode: 'moved', petition_on: true });
	await place('pl-fix', 'Fixture Park');
	await place('pl-sam', 'Sample Library');
});

describe('the Pipeline rows', () => {
	test('the stops carry their counts, late counts and own paper', async () => {
		await person('p-new', 'Rowan Example', { is_new: true });
		await db.insert(schema.signup_answer).values({ ...mirrored('su1'), tab: 'Signups', person_key: 'p-new', submitted_on: '2026-12-04', answers: [] });
		await person('p-soon', 'Avery Sample');
		await shift('s12', 'pl-fix', '2026-12-12');
		await booking('b-soon', 'p-soon', 's12');
		await plan('b-soon', 'p-soon', 's12', { has: 'dropoff', sheets: 40, deliver_to: '12 Sample St NE' });
		await person('p-later', 'Finley Mock');
		await shift('s20', 'pl-sam', '2026-12-20');
		await booking('b-later', 'p-later', 's20');
		await plan('b-later', 'p-later', 's20', { has: 'pickup', sheets: 30 });

		const pl = await pipeline(db, await group(), NOW, 'week');
		const stop = (n: number) => pl.stops.find((s) => s.n === n)!;
		expect(pl.stops.map((s) => s.n)).toEqual([1, 2, 3, 4, 5, 6, 7]);
		expect(stop(1)).toMatchObject({ count: 1, late: 1, sheets: 'Sheets: none out yet.' });
		expect(stop(2)).toMatchObject({ count: 2, late: 1, sheets: 'About 70 sheets needed for their shifts.' });
		expect(stop(3).count).toBe(0);
		expect(pl.total).toBe(3);
		expect(pl.late).toBe(2);
	});

	test('a stop names the records missing what its next step needs', async () => {
		await person('p1', 'Rowan Example', { phone: null, email: null, is_new: true });
		await person('p2', 'Avery Sample', { phone: null, email: null, is_new: true });
		await person('p3', 'Finley Mock', { home_quadrant: null, is_new: true });
		const pl = await pipeline(db, await group(), NOW, 'everyone');
		const one = pl.stops.find((s) => s.n === 1)!;
		expect(one.fix).toEqual({ words: 'To fix before you call: 3 records. 2 have no phone or email. 1 has no part of town.', n: 3 });
		expect(pl.people.get(1)!.find((r) => r.name === 'Finley Mock')!.gaps).toEqual(['No part of town']);
		expect(pl.stops.find((s) => s.n === 4)!.fix).toBeNull();
	});

	test('priority-place shifts come first, then the soonest', async () => {
		await shift('s14', 'pl-sam', '2026-12-14');
		await shift('s18', 'pl-fix', '2026-12-18');
		await shift('s15', 'pl-sam', '2026-12-15');
		await db.insert(schema.priority).values({ ...mirrored('pr1'), week_of: '2026-12-14', place_or_event_1: 'Fixture Park', place_or_event_1_key: 'pl-fix' });
		await person('pa', 'Avery Sample');
		await person('pb', 'Rowan Example');
		await person('pc', 'Finley Mock');
		await booking('ba', 'pa', 's14');
		await booking('bb', 'pb', 's18');
		await booking('bc', 'pc', 's15');
		const pl = await pipeline(db, await group(), NOW, 'week');
		const two = pl.people.get(2)!;
		expect(two.map((r) => r.name)).toEqual(['Rowan Example', 'Avery Sample', 'Finley Mock']);
		expect(two[0]).toMatchObject({ star: true, shift: 'Fri Dec 18 · Fixture Park' });
	});

	test('the fold lists later shifts needing sheets and its red rows count late at stop 2', async () => {
		await person('pf', 'Morgan Fixture');
		await shift('s08', 'pl-fix', '2026-12-08');
		await shift('s12', 'pl-sam', '2026-12-12');
		await booking('b-past', 'pf', 's08');
		await booking('b-next', 'pf', 's12');
		const pl = await pipeline(db, await group(), NOW, 'week');
		expect(pl.people.get(5)!.map((r) => r.name)).toEqual(['Morgan Fixture']);
		expect(pl.alsoAt2.map((r) => [r.name, r.bookingKey, r.late])).toEqual([['Morgan Fixture', 'b-next', 'Shift soon, no sheets']]);
		const two = pl.stops.find((s) => s.n === 2)!;
		expect(two.count).toBe(0);
		expect(two.late).toBe(1);
	});

	test('the giver chip is a person, a place, or No runner yet', async () => {
		await shift('s14', 'pl-fix', '2026-12-14');
		await shift('s08', 'pl-sam', '2026-12-08');
		await person('ps', 'Rowan Example');
		await booking('bs', 'ps', 's14');
		await plan('bs', 'ps', 's14', { has: 'pickup', sheets: 20, giver_kind: 'spot', giver: 'Office', giver_day: '2026-12-09', assigned_at: new Date('2026-12-08T15:00:00Z') });
		await person('pr', 'Avery Sample');
		await person('runner', 'Alex Sample', { can_run_sheets: true, home_quadrant: 'NE' });
		await booking('br', 'pr', 's14');
		await plan('br', 'pr', 's14', { has: 'dropoff', sheets: 40, deliver_to: '12 Sample St NE' });
		await db.insert(schema.sheet_run).values({ org_id: orgId, kind: 'delivery', person_key: 'pr', runner: 'Alex Sample', runner_key: 'runner', date: '2026-12-13', sheets: 40 });
		await person('pn', 'Finley Mock');
		await booking('bn', 'pn', 's08');
		await db.insert(schema.shift_report).values({ org_id: orgId, booking_key: 'bn', person_key: 'pn', shift_key: 's08', went: 'yes', signatures: 30, return_how: 'pickup', return_where: '12 Sample St NE', finished_at: new Date('2026-12-08T20:00:00Z'), answered_by: 'volunteer:pn' });
		const pl = await pipeline(db, await group(), NOW, 'week');
		const three = pl.people.get(3)!;
		const spot = three.find((r) => r.name === 'Rowan Example')!;
		expect(spot.giver).toMatchObject({ kind: 'place', name: 'Office', what: 'drop spot' });
		expect(spot.setAside).toBe('Set aside at the desk Wed');
		expect(spot.steps).toEqual([
			{ label: 'Assigned', done: true },
			{ label: 'On the way', done: true },
			{ label: 'In hand', done: false }
		]);
		expect(three.find((r) => r.name === 'Avery Sample')!.giver).toMatchObject({ kind: 'person', initials: 'AS', name: 'Alex Sample', what: 'runner, NE' });
		const five = pl.people.get(5)!.find((r) => r.name === 'Finley Mock')!;
		expect(five.giver).toMatchObject({ kind: 'none', name: 'No runner yet' });
	});

	test('a recommended runner shows on the row', async () => {
		await shift('s16', 'pl-fix', '2026-12-16');
		await person('pj', 'Rowan Example');
		await person('alex', 'Alex Sample', { can_run_sheets: true });
		await person('morgan', 'Morgan Fixture', { can_run_sheets: true });
		await booking('bj', 'pj', 's16');
		await plan('bj', 'pj', 's16', { has: 'dropoff', sheets: 40, deliver_to: '12 Sample St NE' });
		const [run] = await db.insert(schema.sheet_run).values({ org_id: orgId, kind: 'delivery', person_key: 'pj', date: '2026-12-15', sheets: 40 }).returning();
		await db.insert(schema.run_suggestion).values({ org_id: orgId, run_id: run.id, by: 'alex', person_key: 'morgan', created_at: new Date('2026-12-09T15:00:00Z') });
		const pl = await pipeline(db, await group(), NOW, 'week');
		expect(pl.people.get(2)![0].recommends).toBe('Alex recommends Morgan');
	});

	test('mirror rows carry no keys; synced rows carry the keys that write the Sheet log', async () => {
		await shift('s16', 'pl-fix', '2026-12-16');
		await person('pj', 'Rowan Example', { setup_on_file: true });
		await booking('bj', 'pj', 's16');
		await plan('bj', 'pj', 's16', { has: 'dropoff', sheets: 40, deliver_to: '12 Sample St NE' });
		const mirror = await pipeline(db, await group({ mode: 'mirror' }), NOW, 'week');
		expect(mirror.people.get(2)![0]).toMatchObject({ key: null, note: 'Change it in the workbook.' });
		const synced = await pipeline(db, await group({ mode: 'synced' }), NOW, 'week');
		const key = synced.people.get(2)![0].key!;
		expect(key.label).toBe('Sheets are assigned');
		expect(key.href).toContain('/petition/giver?booking=bj');
	});

	test('job keys carry from=/pipeline?stop=n and are marked as jobs; Open stop and names are not', async () => {
		await shift('s16', 'pl-fix', '2026-12-16');
		await person('pj', 'Rowan Example');
		await booking('bj', 'pj', 's16');
		await plan('bj', 'pj', 's16', { has: 'dropoff', sheets: 40, deliver_to: '12 Sample St NE' });
		await person('pc', 'Avery Sample');
		await booking('bc', 'pc', 's16', { state: 'confirmed' });
		await plan('bc', 'pc', 's16', { has: 'have', sheets: 10, giver_kind: 'own', giver: 'own', assigned_at: new Date('2026-12-08T15:00:00Z') });
		await db.insert(schema.handoff).values({ ...mirrored('h1'), person_key: 'pc', date: '2026-12-08', what_happened: 'Blank sheets delivered', sheets: 10 });
		const pl = await pipeline(db, await group(), NOW, 'week');
		const two = pl.people.get(2)![0];
		expect(two.key).toMatchObject({ label: 'Plan the drop-off', job: true, from: '/pipeline?stop=2' });
		expect(two.key!.href).toContain(`from=${encodeURIComponent('/pipeline?stop=2')}`);
		expect(two.peekKey).toBe(true);
		expect(two.href).toBe('/people/pj');
		const four = pl.people.get(4)![0];
		expect(four.key).toMatchObject({ label: 'See the day', href: '/schedule?day=2026-12-16', job: false });
	});
});
