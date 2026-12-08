import { beforeEach, describe, expect, test } from 'vitest';
import { eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { pipeline } from '../../src/lib/server/app/pipeline';
import { planRun } from '../../src/lib/server/app/petition';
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
		expect(one.fix).toEqual({ head: 'To fix before you call: 3 records', why: '2 have no phone or email. 1 has no part of town.', n: 3 });
		expect(pl.people.get(1)!.find((r) => r.name === 'Finley Mock')!.gaps).toEqual(['No part of town']);
		expect(pl.stops.find((s) => s.n === 4)!.fix).toBeNull();
	});

	test('priority-place shifts come first (★ then ◆), then the soonest', async () => {
		await shift('s14', 'pl-sam', '2026-12-14');
		await shift('s18', 'pl-fix', '2026-12-18');
		await shift('s15', 'pl-sam', '2026-12-15');
		await db.insert(schema.priority_star).values({ org_id: orgId, place: 'Fixture Park', place_key: 'fixture park', date: '2026-12-18', row_number: 2 });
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
		// B2: once a runner is named, the recommendation is spent and the row no longer shows it.
		await db.update(schema.sheet_run).set({ runner: 'Morgan Fixture', runner_key: 'morgan' }).where(eq(schema.sheet_run.id, run.id));
		const after = await pipeline(db, await group(), NOW, 'week');
		expect([...after.people.values()].flat().find((r) => r.name === 'Rowan Example')!.recommends).toBeNull();
	});

	test('the recommendation note clears once a runner is named on the run (B2)', async () => {
		await shift('s16', 'pl-fix', '2026-12-16');
		await person('pj', 'Rowan Example');
		await person('alex', 'Alex Sample', { can_run_sheets: true });
		await person('morgan', 'Morgan Fixture', { can_run_sheets: true });
		await booking('bj', 'pj', 's16');
		await plan('bj', 'pj', 's16', { has: 'dropoff', sheets: 40, deliver_to: '12 Sample St NE' });
		const [run] = await db.insert(schema.sheet_run).values({ org_id: orgId, kind: 'delivery', person_key: 'pj', date: '2026-12-15', sheets: 40 }).returning();
		await db.insert(schema.run_suggestion).values({ org_id: orgId, run_id: run.id, by: 'morgan', person_key: 'alex', created_at: new Date('2026-12-09T15:00:00Z') });
		// The organizer names Alex through the plan form, not through "Make Alex the runner": the recommendation stays open.
		expect(await planRun(db, orgId, 'dana@example.org', { kind: 'delivery', personKey: 'pj', runner: 'Alex Sample', runnerKey: 'alex', date: '2026-12-15', where: null, sheets: null, runnerKnows: false, runId: run.id })).toMatchObject({ ok: true });
		const pl = await pipeline(db, await group(), NOW, 'week');
		const row = pl.people.get(3)!.find((r) => r.name === 'Rowan Example')!;
		expect(row.giver).toMatchObject({ kind: 'person', name: 'Alex Sample' });
		expect(row.recommends).toBeNull();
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

	test('stop 4: a volunteer who chose a pickup with nobody named gets Choose who picks up (c69b68e2)', async () => {
		await shift('s16', 'pl-fix', '2026-12-16');
		await person('pc', 'Avery Sample');
		await booking('bc', 'pc', 's16', { state: 'confirmed' });
		await plan('bc', 'pc', 's16', { has: 'have', sheets: 10, giver_kind: 'own', giver: 'own', assigned_at: new Date('2026-12-08T15:00:00Z'), return_how: 'pickup', return_where: '3 Sample Ave' });
		await db.insert(schema.handoff).values({ ...mirrored('h1'), person_key: 'pc', date: '2026-12-08', what_happened: 'Blank sheets delivered', sheets: 10 });
		const four = (await pipeline(db, await group(), NOW, 'week')).people.get(4)![0];
		expect(four.key).toMatchObject({ label: 'Choose who picks up', job: true, from: '/pipeline?stop=4' });
		expect(four.key!.href).toContain('/petition/collector?booking=bc');
		expect(four.peekKey).toBe(true);
		// Once someone is named, the pickup is settled and the key goes back to the day.
		await db.update(schema.sheet_plan).set({ collector: 'Alex Sample' }).where(eq(schema.sheet_plan.booking_key, 'bc'));
		const named = (await pipeline(db, await group(), NOW, 'week')).people.get(4)![0];
		expect(named.key).toMatchObject({ label: 'See the day', job: false });
		// Synced names the key as the collector page does.
		await db.update(schema.sheet_plan).set({ collector: null }).where(eq(schema.sheet_plan.booking_key, 'bc'));
		const synced = (await pipeline(db, await group({ mode: 'synced' }), NOW, 'week')).people.get(4)![0];
		expect(synced.key?.label).toBe('Name who picks up');
	});
});

describe('the Pipeline after review', () => {
	test('petition off: five stops, keyed by what each stop is', async () => {
		await group({ petition_on: false });
		await shift('s16', 'pl-fix', '2026-12-16');
		await shift('s08', 'pl-sam', '2026-12-08');
		await person('pa', 'Rowan Example');
		await booking('ba', 'pa', 's16');
		await person('pb', 'Avery Sample');
		await booking('bb', 'pb', 's08', { state: 'confirmed' });
		const pl = await pipeline(db, await group(), NOW, 'week');
		expect(pl.stops.map((s) => s.n)).toEqual([1, 2, 3, 4, 5]);
		const two = pl.people.get(2)!.find((r) => r.name === 'Rowan Example')!;
		expect(two.key).toMatchObject({ label: "Write Rowan's check-in", href: `/messages?from=${encodeURIComponent('/pipeline?stop=2')}`, job: true });
		expect(two.told).toBeNull();
		expect(two.giver).toBeNull();
		const four = pl.people.get(4)!.find((r) => r.name === 'Avery Sample')!;
		// Not asked yet: the ask comes first (10.1).
		expect(four.tag.words).toBe('Not asked yet');
		expect(four.key).toMatchObject({ label: 'Write the report ask', href: `/messages?only=${encodeURIComponent('report:bb')}&from=${encodeURIComponent('/pipeline?stop=4')}` });
		expect(pl.stops.every((s) => s.sheets === null)).toBe(true);
	});

	test("an earlier shift's done delivery never names the giver for a later shift", async () => {
		await shift('s-nov', 'pl-sam', '2026-11-20');
		await shift('s12', 'pl-fix', '2026-12-12');
		await person('pg', 'Rowan Example');
		await person('alex', 'Alex Sample', { can_run_sheets: true });
		await booking('b-nov', 'pg', 's-nov', { state: 'confirmed', after_done: true, retriever: 'Casey Placeholder', in_field_hands: 25 });
		await booking('b12', 'pg', 's12', { state: 'booked' });
		await plan('b12', 'pg', 's12', { has: 'dropoff', sheets: 40, deliver_to: '12 Sample St NE', giver_kind: 'runner', giver: 'Morgan Fixture', assigned_at: new Date('2026-12-08T15:00:00Z') });
		await db.insert(schema.sheet_run).values({ org_id: orgId, kind: 'delivery', person_key: 'pg', runner: 'Alex Sample', runner_key: 'alex', date: '2026-11-20', sheets: 40, done_at: new Date('2026-11-20T15:00:00Z') });
		const pl = await pipeline(db, await group(), NOW, 'everyone');
		const row = [...pl.people.values(), pl.alsoAt2].flat().find((r) => r.bookingKey === "b12")!;
		expect(row.stop).toBe(3);
		expect(row.giver).toMatchObject({ kind: 'person', name: 'Morgan Fixture', what: 'runner' });
		expect(row.steps?.[1]).toEqual({ label: 'On the way', done: false });
	});

	test('stop 3: the check-in works in synced; in moved "has them" is one press', async () => {
		await shift('s16', 'pl-fix', '2026-12-16');
		await person('pi', 'Rowan Example', { setup_on_file: true });
		await booking('bi', 'pi', 's16');
		await plan('bi', 'pi', 's16', { has: 'dropoff', sheets: 40, deliver_to: '12 Sample St NE', giver_kind: 'runner', giver: 'Morgan Fixture', assigned_at: new Date('2026-12-08T15:00:00Z') });
		const moved = (await pipeline(db, await group(), NOW, 'week')).people.get(3)![0];
		expect(moved.key).toMatchObject({ label: 'Rowan has them', href: null, post: '/petition/handoff?/save', job: false });
		expect(moved.key!.fields).toMatchObject({ personKey: 'pi', what: 'dropped-off', sheets: '40', from: '/pipeline?stop=3' });
		await person('ph', 'Avery Sample', { setup_on_file: true });
		await booking('bh', 'ph', 's16');
		await plan('bh', 'ph', 's16', { has: 'pickup', sheets: 20, giver_kind: 'runner', giver: 'Morgan Fixture', assigned_at: new Date('2026-12-08T15:00:00Z') });
		await db.insert(schema.handoff).values({ ...mirrored('h-ph'), person_key: 'ph', date: '2026-12-09', what_happened: 'Blank sheets delivered', sheets: 20 });
		const synced = await pipeline(db, await group({ mode: 'synced' }), NOW, 'everyone');
		const avery = [...synced.people.values()].flat().find((r) => r.name === 'Avery Sample')!;
		const rowan = synced.people.get(3)!.find((r) => r.name === 'Rowan Example')!;
		expect(rowan.note).toContain('type Delivered on');
		expect(avery.stop).toBe(3);
		expect(avery.key?.label).toBe("Write Avery's check-in");
	});

	test('where the answer was given, what they can do, and stop 7 counts no planned sheets as back', async () => {
		await person('pw', 'Rowan Example', { is_new: true });
		await db.insert(schema.availability).values({ ...mirrored('av1'), person_key: 'pw', week_of: '2026-12-07', times_they_can_do: 'Weekend mornings' });
		await shift('s16', 'pl-fix', '2026-12-16');
		await person('pt', 'Avery Sample');
		await db.insert(schema.signup_answer).values({ ...mirrored('su-pt'), tab: 'Signups', person_key: 'pt', submitted_on: '2026-12-07', answers: [] });
		await booking('bt', 'pt', 's16', { source: 'organizer' });
		await plan('bt', 'pt', 's16', { has: 'dropoff', sheets: 40, deliver_to: '12 Sample St NE' });
		await person('pl', 'Finley Mock');
		await booking('bl', 'pl', 's16');
		await plan('bl', 'pl', 's16', { has: 'pickup', sheets: 30, answered_at: new Date('2026-12-09T15:00:00Z') });
		await shift('s01', 'pl-sam', '2026-12-01');
		await person('pc', 'Dana Organizer');
		await booking('bc', 'pc', 's01', { state: 'confirmed', after_done: true, retriever: 'Casey Placeholder' });
		await plan('bc', 'pc', 's01', { has: 'have', sheets: 40 });
		const pl = await pipeline(db, await group(), NOW, 'everyone');
		const row = (name: string) => [...pl.people.values()].flat().find((r) => r.name === name)!;
		expect(row('Rowan Example').tag.words).toBe('Weekend mornings');
		expect(row('Avery Sample').told).toBe('Avery chose “Please drop some off” when signing up, Mon Dec 7');
		expect(row('Finley Mock').told).toBe('Finley chose “I\'ll pick some up” on their own link, Wed Dec 9');
		expect(row('Dana Organizer').stop).toBe(7);
		// No sheets counted back: the summary leaves the sheets out rather than say 0.
		expect(pl.stops.find((s) => s.n === 7)!.sheets).toBe('0 signatures in.');
	});
});

describe("Today's late line", () => {
	test('an old sign-up nobody called counts on the line', async () => {
		const { pipelineLate } = await import('../../src/lib/server/app/pipeline');
		await person('old', 'Rowan Example', { is_new: true });
		await db.insert(schema.signup_answer).values({ ...mirrored('su-old'), tab: 'Signups', person_key: 'old', submitted_on: '2026-10-01', answers: [] });
		expect(await pipelineLate(db, await group(), NOW)).toBe(1);
	});
});

describe('stop 3 and stop 5 keys and tags, as the spec words them (10.1, G9, S16)', () => {
	test('a member who hands sheets over at the shift: "Handed over"', async () => {
		await shift('s16', 'pl-fix', '2026-12-16');
		await db.insert(schema.member).values({ org_id: orgId, email: 'dana@example.org', role: 'organizer', name: 'Dana Organizer' });
		await person('pm', 'Rowan Example');
		await booking('bm', 'pm', 's16');
		await plan('bm', 'pm', 's16', { has: 'pickup', sheets: 25, giver_kind: 'member', giver: 'dana@example.org', assigned_at: new Date('2026-12-08T15:00:00Z') });
		const row = (await pipeline(db, await group(), NOW, 'week')).people.get(3)![0];
		expect(row.key).toMatchObject({ label: 'Handed over', post: '/petition/handoff?/save', job: false });
		expect(row.key!.fields).toMatchObject({ personKey: 'pm', what: 'dropped-off', other: 'Dana Organizer', sheets: '25' });
	});

	test('own sheets: the green tag, the badge, nobody needs to bring them, no chip', async () => {
		await shift('s16', 'pl-fix', '2026-12-16');
		await person('po', 'Avery Sample');
		await booking('bo', 'po', 's16');
		await plan('bo', 'po', 's16', { has: 'have', sheets: 20, giver_kind: 'own', giver: 'own', assigned_at: new Date('2026-12-08T15:00:00Z') });
		await db.insert(schema.handoff).values({ ...mirrored('h-po'), person_key: 'po', date: '2026-12-08', what_happened: 'Blank sheets delivered', sheets: 20 });
		const row = (await pipeline(db, await group(), NOW, 'week')).people.get(3)![0];
		expect(row.tag).toEqual({ words: 'Has their own sheets', tone: 'ready' });
		expect(row.own).toBe(true);
		expect(row.need).toEqual({ n: 20, unit: 'blank sheets', what: 'on the record', tone: 'own' });
		expect(row.giver).toBeNull();
		expect(row.steps).toBeNull();
	});

	test('stop 5: Not asked yet with Write the report ask; Ask sent <day> with Enter the report', async () => {
		await shift('s08', 'pl-sam', '2026-12-08');
		await person('pr', 'Finley Mock');
		await booking('br', 'pr', 's08', { state: 'confirmed' });
		const before = (await pipeline(db, await group(), NOW, 'week')).people.get(5)![0];
		expect(before.tag.words).toBe('Not asked yet');
		expect(before.key).toMatchObject({ label: 'Write the report ask', href: `/messages?only=${encodeURIComponent('report:br')}&from=${encodeURIComponent('/pipeline?stop=5')}`, job: true });
		await db.insert(schema.message_sent).values({ org_id: orgId, about: 'report:br', kind: 'report', person_key: 'pr', at: new Date('2026-12-06T15:00:00Z'), by: 'dana@example.org' });
		const after = (await pipeline(db, await group(), NOW, 'week')).people.get(5)![0];
		expect(after.tag.words).toBe('Ask sent Sunday');
		expect(after.key?.label).toBe("Enter Finley's report");
	});

	test('stop 5: Add the time opens the time form; synced says Name who picks up', async () => {
		await shift('s08', 'pl-sam', '2026-12-08');
		await person('pt', 'Finley Mock');
		await booking('bt', 'pt', 's08', { state: 'confirmed' });
		await plan('bt', 'pt', 's08', { has: 'have', sheets: 10, giver_kind: 'own', giver: 'own', assigned_at: new Date('2026-12-01T15:00:00Z') });
		await db.insert(schema.shift_report).values({ org_id: orgId, booking_key: 'bt', person_key: 'pt', shift_key: 's08', went: 'yes', signatures: 30, return_how: 'pickup', return_where: '12 Sample St NE', finished_at: new Date('2026-12-08T20:00:00Z'), answered_by: 'volunteer:pt' });
		const moved = (await pipeline(db, await group(), NOW, 'week')).people.get(5)![0];
		expect(moved.tag.words).toMatch(/no time/i);
		expect(moved.key).toMatchObject({ label: 'Add the time', job: true });
		expect(moved.key!.href).toMatch(/^\/petition\/collector\?booking=bt&job=time&from=/);
		await db.update(schema.shift_report).set({ return_when: 'after 5 pm' }).where(eq(schema.shift_report.booking_key, 'bt'));
		const synced = (await pipeline(db, await group({ mode: 'synced' }), NOW, 'week')).people.get(5)![0];
		expect(synced.key?.label).toBe('Name who picks up');
		expect(synced.key!.href).toMatch(/^\/petition\/collector\?booking=bt&from=/);
	});
});

describe('the stop rows as the mockup draws them (M7 to M11)', () => {
	test('stop 3: late handoffs first, then the soonest shift, even before a priority place (M9)', async () => {
		await shift('s14', 'pl-fix', '2026-12-14');
		await shift('s16', 'pl-sam', '2026-12-16');
		await db.insert(schema.priority_star).values({ org_id: orgId, place: 'Fixture Park', place_key: 'fixture park', date: '2026-12-14', row_number: 2 });
		await person('alex', 'Alex Sample', { can_run_sheets: true, home_quadrant: 'NE' });
		await person('morgan', 'Morgan Fixture', { can_run_sheets: true, home_quadrant: 'SE' });
		await person('pr', 'Rowan Example');
		await booking('br', 'pr', 's14');
		await plan('br', 'pr', 's14', { has: 'dropoff', sheets: 40, deliver_to: '12 Sample St NE' });
		await db.insert(schema.sheet_run).values({ org_id: orgId, kind: 'delivery', person_key: 'pr', runner: 'Alex Sample', runner_key: 'alex', date: '2026-12-12', sheets: 40 });
		await person('pa', 'Avery Sample');
		await booking('ba', 'pa', 's16');
		await plan('ba', 'pa', 's16', { has: 'dropoff', sheets: 30, deliver_to: '12 Sample St NE' });
		await db.insert(schema.sheet_run).values({ org_id: orgId, kind: 'delivery', person_key: 'pa', runner: 'Morgan Fixture', runner_key: 'morgan', date: '2026-12-08', sheets: 30 });
		const three = (await pipeline(db, await group(), NOW, 'week')).people.get(3)!;
		expect(three.map((r) => r.name)).toEqual(['Avery Sample', 'Rowan Example']);
		// M7: the sheet badge with the drop date; the late reason, red, under the bar.
		expect(three[0]).toMatchObject({
			need: { n: 30, unit: 'sheets', what: 'drop Tue Dec 8', tone: 'need' },
			lateLine: 'Late: due Tue Dec 8, not marked delivered.',
			shiftAt: 'Wed Dec 16, 10 am · Sample Library'
		});
		expect(three[1]).toMatchObject({ need: { n: 40, unit: 'sheets', what: 'drop Sat Dec 12', tone: 'need' }, lateLine: null });
	});

	test('stop 3, own sheets: the badge with the green edge and the check-in day (M8)', async () => {
		await shift('s16', 'pl-fix', '2026-12-16');
		await person('po', 'Avery Sample');
		await booking('bo', 'po', 's16');
		await plan('bo', 'po', 's16', { has: 'have', sheets: 20, giver_kind: 'own', giver: 'own', assigned_at: new Date('2026-12-08T15:00:00Z') });
		const row = (await pipeline(db, await group(), NOW, 'week')).people.get(3)![0];
		expect(row).toMatchObject({ own: true, need: { n: 20, unit: 'blank sheets', what: 'on the record', tone: 'own' }, checkIn: 'Check in Mon Dec 14.' });
	});

	test('stop 1 sorts the longest wait first, and the notes say how each stop sorts (M9, M10)', async () => {
		const { sortNote } = await import('../../src/lib/server/app/pipeline');
		await person('p1', 'Rowan Example', { is_new: true });
		await db.insert(schema.signup_answer).values({ ...mirrored('su1'), tab: 'Signups', person_key: 'p1', submitted_on: '2026-12-08', answers: [] });
		await person('p2', 'Avery Sample', { is_new: true });
		await db.insert(schema.signup_answer).values({ ...mirrored('su2'), tab: 'Signups', person_key: 'p2', submitted_on: '2026-12-05', answers: [] });
		const one = (await pipeline(db, await group(), NOW, 'week')).people.get(1)!;
		expect(one.map((r) => r.name)).toEqual(['Avery Sample', 'Rowan Example']);
		expect(sortNote('signup')).toBe('Longest wait first.');
		expect(sortNote('sheets')).toBe('Late handoffs first, then the soonest shift.');
		expect(sortNote('assigned')).toBe('Shifts at a priority place (★, then ◆) first, then the soonest shift.');
	});

	test('stop 3, sheets already in hand with no giver on record: a neutral in-hand chip, never the red "?"', async () => {
		await shift('s16', 'pl-fix', '2026-12-16');
		await person('ph', 'Avery Sample');
		await booking('bh', 'ph', 's16');
		await plan('bh', 'ph', 's16', { has: 'pickup', sheets: 20 });
		await db.insert(schema.handoff).values({ ...mirrored('h-ph'), person_key: 'ph', date: '2026-12-09', what_happened: 'Blank sheets delivered', sheets: 20 });
		const row = (await pipeline(db, await group(), NOW, 'week')).people.get(3)!.find((r) => r.name === 'Avery Sample')!;
		expect(row.tag.words).toBe('Has sheets, not confirmed');
		expect(row.giver).toEqual({ kind: 'hand', initials: 'AS', name: 'Sheets in hand', what: 'Avery has them' });
	});

	test('a row with a shift names its day and time (M11)', async () => {
		await shift('s18', 'pl-fix', '2026-12-18');
		await person('pb', 'Rowan Example');
		await booking('bb', 'pb', 's18');
		const row = (await pipeline(db, await group(), NOW, 'week')).people.get(2)![0];
		expect(row.shiftAt).toBe('Fri Dec 18, 10 am · Fixture Park');
	});

	test('keyFrom moves a key to another way back, and leaves a plain link alone', async () => {
		const { keyFrom } = await import('../../src/lib/server/app/pipeline');
		const from = '/pipeline?stop=2&all=1&saved=pj&at=3#saved';
		const jobKey = { label: 'Plan', href: `/petition/plan?person=pj&from=${encodeURIComponent('/pipeline?stop=2')}`, post: null, fields: {}, job: true, from: '/pipeline?stop=2' };
		expect(keyFrom(jobKey, from)).toMatchObject({ href: `/petition/plan?person=pj&from=${encodeURIComponent(from)}`, from });
		const pressKey = { label: 'Yes', href: null, post: '/petition/giver?/own', fields: { person: 'pj', from: '/pipeline?stop=2', back: '/pipeline?stop=2' }, job: false, from: '/pipeline?stop=2' };
		expect(keyFrom(pressKey, from)!.fields).toEqual({ person: 'pj', from, back: from });
		const plain = { label: 'See the day', href: '/schedule?day=2026-12-16', post: null, fields: {}, job: false, from: '/pipeline?stop=4' };
		expect(keyFrom(plain, from)!.href).toBe('/schedule?day=2026-12-16');
		expect(keyFrom(null, from)).toBeNull();
	});
});

describe('waitedWords', () => {
	test('counts calendar days in the group zone, so a wait reads the same all day', async () => {
		const { waitedWords } = await import('../../src/lib/server/app/pipeline');
		const zone = 'America/New_York';
		// Signed up at noon New York on Nov 27; just after midnight Dec 6 New York is 9 days, not 8.
		const since = new Date('2025-11-27T17:00:00Z');
		expect(waitedWords(since, new Date('2025-12-06T05:16:00Z'), zone)).toBe('9 days');
		expect(waitedWords(since, new Date('2025-12-06T04:30:00Z'), zone)).toBe('8 days');
		expect(waitedWords(since, new Date('2025-11-27T23:00:00Z'), zone)).toBe('today');
		expect(waitedWords(since, new Date('2025-11-28T05:30:00Z'), zone)).toBe('1 day');
		expect(waitedWords(null, new Date(), zone)).toBe('');
	});
});

describe('B13: a drop-off asked on the volunteer link while older sheets are still out', () => {
	async function averyWithSheetsOut() {
		// Tue Dec 8: went, 6 sheets still out, no report yet, so stop 5.
		await shift('s08', 'pl-sam', '2026-12-08');
		await person('pa', 'Avery Sample');
		await booking('ba', 'pa', 's08', { state: 'confirmed' });
		await plan('ba', 'pa', 's08', { has: 'dropoff', sheets: 6, deliver_to: '12 Sample St NE', giver_kind: 'member', giver: 'dana@example.org', assigned_at: new Date('2026-12-05T15:00:00Z') });
		// As the workbook keeps it: a Sheet log row with its Delivered on step, still open (not delivered back).
		await db.insert(schema.sheet_request).values({ ...mirrored('req-pa'), person_key: 'pa', date_asked: '2026-12-05', volunteer: 'Avery Sample', sheets_needed: 6, delivered: false });
		await db.insert(schema.handoff).values({ ...mirrored('req-pa:out'), person_key: 'pa', date: '2026-12-07', what_happened: 'Blank sheets delivered', sheets: 6 });
		// And a runner already named to pick up Tuesday's signed sheets.
		await db.insert(schema.sheet_run).values({ org_id: orgId, kind: 'pickup', person_key: 'pa', runner: 'Jordan Stub', date: '2026-12-11', booking_key: 'ba' });
		// Mon Dec 14: taken on the link, "Please drop some off", 40 sheets, saved through the link's own path.
		await shift('s14', 'pl-fix', '2026-12-14');
		await booking('ba2', 'pa', 's14');
		const { saveSheetPlan } = await import('../../src/lib/server/app/sheetPlan');
		const done = await saveSheetPlan(db, orgId, 'volunteer:pa', ['ba2'], { has: 'dropoff', sheets: 40, deliverTo: '12 Sample St NE', wantBy: null, pickupAt: null }, { now: NOW });
		expect(done.ok).toBe(true);
	}

	test('the new booking shows at 2, needing a runner, beside the old one at 5', async () => {
		await averyWithSheetsOut();
		const pl = await pipeline(db, await group(), NOW, 'week');
		expect(pl.people.get(5)!.map((r) => r.bookingKey)).toEqual(['ba']);
		const two = pl.alsoAt2.find((r) => r.personKey === 'pa');
		expect(two?.bookingKey).toBe('ba2');
		expect(two?.key?.label).toBe('Plan the drop-off');
		expect(two?.peekLabel).toBe('Choose who drops them off');
	});

	test('the person page tag reads Needs a drop-off, not Sheets delivered, until the new drop-off is done', async () => {
		await averyWithSheetsOut();
		const { bookingSheets } = await import('../../src/lib/schedule/bookingSheets');
		const { plansFor } = await import('../../src/lib/server/app/sheetPlan');
		const { droppedSince } = await import('../../src/lib/schedule/handoffs');
		const p = (await plansFor(db, orgId, 'pa')).find((x) => x.booking_key === 'ba2')!;
		const handoffs = await db.select().from(schema.handoff).where(eq(schema.handoff.person_key, 'pa'));
		const runs = await db.select().from(schema.sheet_run).where(eq(schema.sheet_run.person_key, 'pa'));
		const read = () =>
			bookingSheets({ plan: p, runs, sheetsOut: 6, droppedSince: droppedSince(handoffs, '2026-12-10'), workbookGiver: null, readsWorkbook: false, setupOnFile: null, home: null, shiftDate: '2026-12-14', today: '2026-12-10' });
		expect(read().assigned).toBe(false);
		expect(read().tag.words).not.toMatch(/delivered/i);
		// The new drop-off is logged: now it reads as in hand.
		handoffs.push({ ...handoffs[0], source_key: 'h-pa2', date: '2026-12-11', sheets: 40 });
		expect(read().tag.words).toMatch(/delivered/i);
	});
});

describe('P3: the drop-off line under the stop 2 badge', () => {
	test('names the address and, when it is before the shift, the day asked for', async () => {
		const { dropToWords } = await import('../../src/lib/server/app/pipeline');
		expect(dropToWords({ has: 'dropoff', deliver_to: '12 Sample St NE', want_by: '2026-12-10' }, '2026-12-12')).toBe('12 Sample St NE, by Thursday');
		expect(dropToWords({ has: 'dropoff', deliver_to: '12 Sample St NE', want_by: '2026-12-12' }, '2026-12-12')).toBe('12 Sample St NE');
		expect(dropToWords({ has: 'pickup', deliver_to: '12 Sample St NE', want_by: null }, '2026-12-12')).toBeNull();
	});
});
