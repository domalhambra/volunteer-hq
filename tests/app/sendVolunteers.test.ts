import { beforeEach, describe, expect, test } from 'vitest';
import { and, eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { myShifts, openSpots } from '../../src/lib/server/app/volunteer';
import { fitContext, openBoard } from '../../src/lib/server/app/callList';
import { placeDetail, placesList } from '../../src/lib/server/app/places';
import { testDb } from '../helpers/db';
import { seededGroup, THU, WED_EVENING } from '../helpers/seed';
import { makeWorkbook, withPlaces } from '../fixtures/workbook';

// Every name here is made up. On `withPlaces`, Test Plaza's Send volunteers is unticked.
type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
const ZONE = 'America/New_York';
const AVERY = 'email:avery@example.org';
const PLAZA = 'place:test plaza';
const MARKET = 'place:example market';

const group = async (orgId: string) => (await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0];
const offeredAt = async (orgId: string) =>
	new Set((await openSpots(db, await group(orgId), WED_EVENING, 14)).map((s) => s.where));
const setSending = (orgId: string, key: string, on: boolean) =>
	db
		.update(schema.place)
		.set({ send_volunteers: on })
		.where(and(eq(schema.place.org_id, orgId), eq(schema.place.source_key, key)));
const tick = (orgId: string, key: string) =>
	db
		.update(schema.place)
		.set({ priority: true })
		.where(and(eq(schema.place.org_id, orgId), eq(schema.place.source_key, key)));

beforeEach(async () => {
	db = await testDb();
});

describe('Send volunteers is the on/off switch for a place', () => {
	test('a read keeps whether Send volunteers is ticked, per place', async () => {
		const orgId = await seededGroup(db, withPlaces());
		const places = await db.select().from(schema.place).where(eq(schema.place.org_id, orgId));
		expect(Object.fromEntries(places.map((p) => [p.name, p.send_volunteers]))).toEqual({
			'Example Market': true,
			'Sample Library': true,
			'Test Plaza': false
		});
		const events = await db.select().from(schema.event).where(eq(schema.event.org_id, orgId));
		expect(Object.fromEntries(events.map((e) => [e.event, [e.bookable, e.private]]))).toEqual({
			'Example Street Fair': [true, false],
			'Sample Festival': [false, false],
			'Test Concert': [false, false]
		});
	});

	test("an unticked location's shifts are not offered to volunteers", async () => {
		const old = await seededGroup(db, makeWorkbook(), 'Old tabs');
		expect(await offeredAt(old)).toContain('Test Plaza');
		const orgId = await seededGroup(db, withPlaces(), 'Trimmed Places');
		expect(await offeredAt(orgId)).not.toContain('Test Plaza');
		await setSending(orgId, PLAZA, true);
		expect(await offeredAt(orgId)).toContain('Test Plaza');
	});

	test("an unticked location's open spots are not on the organizer's open spots board", async () => {
		const orgId = await seededGroup(db, withPlaces());
		const board = openBoard(await fitContext(db, orgId, THU, ZONE, WED_EVENING));
		expect(board.rows.map((r) => r.key)).not.toContain(PLAZA);
		await setSending(orgId, PLAZA, true);
		const again = openBoard(await fitContext(db, orgId, THU, ZONE, WED_EVENING));
		expect(again.rows.map((r) => r.key)).toContain(PLAZA);
	});

	test('a shift already booked at an unticked place still shows to the person booked and to organizers', async () => {
		const orgId = await seededGroup(db, withPlaces());
		await setSending(orgId, MARKET, false);
		const mine = await myShifts(db, await group(orgId), AVERY, WED_EVENING);
		expect(mine.map((m) => m.shift.where)).toContain('Example Market');
		const detail = await placeDetail(db, orgId, MARKET, THU, ZONE);
		expect(detail?.shifts.length).toBeGreaterThan(0);
	});

	test("a place's spots come from its shifts, else 2, never from People wanted per shift", async () => {
		const wb = withPlaces();
		const h = wb['Shifts'][0] as string[];
		const extra = (loc: string) => h.map((col) => ({ Date: 45996, Time: '11am–2pm', Location: loc, Spots: '1 of 3' })[col] ?? null);
		wb['Shifts'] = [...wb['Shifts'], extra('Test Plaza'), extra('Test Plaza'), extra('Test Plaza')];
		const orgId = await seededGroup(db, wb);
		const cards = await placesList(db, orgId, THU, ZONE);
		const spots = Object.fromEntries(cards.filter((c) => c.kind === 'place').map((c) => [c.name, c.spots]));
		// Spots on Shifts: Example Market "1 of 2" (2 rows), Test Plaza "1 of 3" (3 rows).
		expect(spots['Example Market']).toBe(2);
		expect(spots['Test Plaza']).toBe(3);
		await db
			.delete(schema.shift)
			.where(and(eq(schema.shift.org_id, orgId), eq(schema.shift.place_key, PLAZA)));
		const after = await placesList(db, orgId, THU, ZONE);
		expect(after.find((c) => c.key === PLAZA)?.spots).toBe(2);
	});
});

describe('open spots carry the Places Priority and Shifts Priority ticks', () => {
	test('a spot at a ticked place has placePriority; others do not', async () => {
		const orgId = await seededGroup(db, makeWorkbook());
		await tick(orgId, MARKET);
		const spots = await openSpots(db, await group(orgId), WED_EVENING, 14);
		expect(spots.length).toBeGreaterThan(0);
		for (const s of spots) expect(s.placePriority).toBe(false);
		await tick(orgId, PLAZA);
		const again = await openSpots(db, await group(orgId), WED_EVENING, 14);
		for (const s of again) expect(s.placePriority).toBe(s.where === 'Test Plaza');
		expect(again.some((s) => s.placePriority)).toBe(true);
	});
	test('a shift ticked on Shifts has shiftPriority and star without setting placePriority', async () => {
		const orgId = await seededGroup(db, makeWorkbook());
		await db.update(schema.shift).set({ priority: true }).where(and(eq(schema.shift.org_id, orgId), eq(schema.shift.place_key, PLAZA)));
		const plaza = (await openSpots(db, await group(orgId), WED_EVENING, 14)).find((s) => s.where === 'Test Plaza')!;
		expect(plaza.priority).toBe('star');
		expect(plaza.shiftPriority).toBe(true);
		expect(plaza.placePriority).toBe(false);
	});
	test('a ticked place with Shifts Priority ticked is a priority twice on the staff side (C4)', async () => {
		const orgId = await seededGroup(db, makeWorkbook());
		await tick(orgId, PLAZA);
		await db.update(schema.shift).set({ priority: true }).where(and(eq(schema.shift.org_id, orgId), eq(schema.shift.place_key, PLAZA)));
		const plaza = (await openSpots(db, await group(orgId), WED_EVENING, 14)).find((s) => s.where === 'Test Plaza')!;
		expect(plaza.priority).toBe('both');
		expect(plaza.placePriority).toBe(true);
		expect(plaza.shiftPriority).toBe(true);
	});
});
