import { beforeEach, describe, expect, test } from 'vitest';
import { and, eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { myShifts, openSpots } from '../../src/lib/server/app/volunteer';
import { fitContext, openBoard } from '../../src/lib/server/app/callList';
import { placeDetail, placesList } from '../../src/lib/server/app/places';
import { testDb } from '../helpers/db';
import { seededGroup, THU, WED_EVENING } from '../helpers/seed';
import { makeWorkbook, PLACES_HEADERS, SHIFTS_HEADERS, withPlaces } from '../fixtures/workbook';
import { applyRead } from '../../src/lib/server/mirror/store';
import { readWorkbook } from '../../src/lib/workbook/read';
import type { Cell, Workbook } from '../../src/lib/workbook/shape';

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

describe('a place with several Places rows', () => {
	const headers = [...new Set([...PLACES_HEADERS, 'Start time', 'End time', 'Priority'])];
	const FRI_SERIAL = 45996; // 2025-12-05
	/** Test Station: weekday mornings on the first row, Friday afternoons on the second, two open Friday shifts. */
	function station(first: boolean, second: boolean, priority: [boolean, boolean] = [false, false]): Workbook {
		const wb = withPlaces(undefined, headers);
		const placeRow = (days: string, start: string, end: string, on: boolean, pri: boolean): Cell[] => {
			const cells: Record<string, Cell> = { Name: 'Test Station', Type: 'Location', 'Days (locations)': days, 'Start time': start, 'End time': end, 'Send volunteers': on, Priority: pri };
			return headers.map((h) => cells[h] ?? null);
		};
		const shiftRow = (time: string): Cell[] => {
			const cells: Record<string, Cell> = { Date: FRI_SERIAL, Time: time, Location: 'Test Station', Spots: '0 of 1' };
			return SHIFTS_HEADERS.map((h) => cells[h] ?? null);
		};
		return {
			...wb,
			Places: [...wb['Places'], placeRow('Mon, Tue, Wed, Thu, Fri', '7am', '9am', first, priority[0]), placeRow('Fri', '2pm', '3:30pm', second, priority[1])],
			Shifts: [...wb['Shifts'], shiftRow('7–9am'), shiftRow('2–3:30pm')]
		};
	}
	const starts = async (orgId: string) =>
		(await openSpots(db, await group(orgId), WED_EVENING, 14)).filter((s) => s.where === 'Test Station').map((s) => s.start);

	test("unticking one row hides that row's shifts and leaves the others", async () => {
		expect(await starts(await seededGroup(db, station(true, true), 'Both on'))).toEqual(['07:00', '14:00']);
		expect(await starts(await seededGroup(db, station(true, false), 'Second off'))).toEqual(['07:00']);
		expect(await starts(await seededGroup(db, station(false, true), 'First off'))).toEqual(['14:00']);
		expect(await starts(await seededGroup(db, station(false, false), 'Both off'))).toEqual([]);
	});

	test('the open spots board follows the row too', async () => {
		const orgId = await seededGroup(db, station(true, false));
		const board = openBoard(await fitContext(db, orgId, '2025-12-05', ZONE, WED_EVENING));
		const cells = JSON.stringify(board.rows.filter((r) => r.key === 'place:test station'));
		expect(cells).toContain('07:00');
		expect(cells).not.toContain('14:00');
	});

	test('ticking the row again shows its shifts on the next read', async () => {
		const orgId = await seededGroup(db, station(true, false));
		const again = readWorkbook(station(true, true));
		if (!again.ok) throw new Error('the made-up workbook did not read');
		await applyRead(db, orgId, again, new Date('2025-12-01T13:00:00Z'));
		expect(await starts(orgId)).toEqual(['07:00', '14:00']);
	});

	const stars = async (orgId: string) =>
		(await openSpots(db, await group(orgId), WED_EVENING, 14)).filter((s) => s.where === 'Test Station').map((s) => [s.start, s.placePriority, s.priority]);

	test("Priority on one row stars only that row's shifts, whichever row comes first", async () => {
		expect(await stars(await seededGroup(db, station(true, true, [true, false]), 'First priority'))).toEqual([['07:00', true, 'place'], ['14:00', false, null]]);
		expect(await stars(await seededGroup(db, station(true, true, [false, true]), 'Second priority'))).toEqual([['07:00', false, null], ['14:00', true, 'place']]);
		expect(await stars(await seededGroup(db, station(true, true, [true, true]), 'Both priority'))).toEqual([['07:00', true, 'place'], ['14:00', true, 'place']]);
	});

	test('the open spots board stars only the ticked row, and unticking it clears the star on the next read', async () => {
		const orgId = await seededGroup(db, station(true, true, [true, false]));
		const cells = async () => openBoard(await fitContext(db, orgId, '2025-12-05', ZONE, WED_EVENING)).rows.find((r) => r.key === 'place:test station')!.cells;
		const kinds = async () => (await cells()).map((c) => c.priority);
		expect((await kinds()).filter((k) => k === 'place')).toHaveLength(1);
		const again = readWorkbook(station(true, true));
		if (!again.ok) throw new Error('the made-up workbook did not read');
		await applyRead(db, orgId, again, new Date('2025-12-01T13:00:00Z'));
		expect((await kinds()).filter((k) => k === 'place')).toHaveLength(0);
	});
});
