import { beforeEach, describe, expect, test } from 'vitest';
import { and, eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { callList, callRows, fitContext, openBoard } from '../../src/lib/server/app/callList';
import { testDb } from '../helpers/db';
import { seededGroup, THU } from '../helpers/seed';

type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;
const AVERY = 'email:avery@example.org';
const BLAKE = 'email:blake@example.org';
const CASEY = 'email:casey@example.org';
const DEVON = 'email:devon@example.org';
const NOW = new Date('2025-12-04T14:00:00Z');

const freePerson = (key: string) => db.update(schema.booking).set({ state: 'cancelled' }).where(eq(schema.booking.person_key, key));
const rowOf = async (key: string) => (await callList(db, orgId, THU, 'America/New_York', NOW)).find((r) => r.key === key);

beforeEach(async () => {
	db = await testDb();
	orgId = await seededGroup(db);
});

describe('the call list', () => {
	test('staff (Volunteer prospect N) are not on it', async () => {
		expect(await rowOf(BLAKE)).toBeUndefined();
	});

	test('someone with a shift coming up is grouped as booked, with the shift', async () => {
		const avery = await rowOf(AVERY);
		expect(avery?.tier).toBe('booked');
		expect(avery?.nextShift?.date).toBe(THU);
	});

	test('ticked free on Availability for a priority spot: first group, that spot first', async () => {
		await db.update(schema.shift).set({ priority: true }).where(and(eq(schema.shift.org_id, orgId), eq(schema.shift.place_key, 'place:example market')));
		await freePerson(AVERY);
		const avery = await rowOf(AVERY);
		expect(avery?.tier).toBe('ticked');
		// Freeing her reopens today's market spot, which comes first; Friday's plaza follows.
		expect(avery?.best).toMatchObject({ date: THU, where: 'Example Market', ticked: true, star: true });
		expect(avery?.more[0]).toMatchObject({ date: '2025-12-05', where: 'Test Plaza' });
	});

	test('free that day at another time of day is not ticked, but still fits', async () => {
		await freePerson(AVERY);
		await db.update(schema.availability).set({ times_they_can_do: 'Evenings' }).where(eq(schema.availability.person_key, AVERY));
		const avery = await rowOf(AVERY);
		// Today's market spot starts at 9 am: an evening person is not a sure fit there.
		expect(avery?.best).toMatchObject({ date: THU, where: 'Example Market', ticked: false });
		expect(avery?.tier).not.toBe('ticked');
		await db.update(schema.availability).set({ times_they_can_do: 'Mornings' }).where(eq(schema.availability.person_key, AVERY));
		expect((await rowOf(AVERY))?.best).toMatchObject({ where: 'Example Market', ticked: true });
	});

	test('usual days only: the usual group, and never a spot at a time already held', async () => {
		await db.update(schema.availability).set({ fri: false }).where(eq(schema.availability.person_key, CASEY));
		const casey = await rowOf(CASEY);
		// Casey holds Thursday and Saturday spots, so is booked; free those and Friday fits by usual days.
		expect(casey?.tier).toBe('booked');
		await freePerson(CASEY);
		const freed = await rowOf(CASEY);
		expect(freed?.best).toMatchObject({ date: '2025-12-05', usual: true, ticked: false });
	});

	test('no days known: ask which days; no phone and no email are flagged', async () => {
		await db.update(schema.person).set({ phone: null, email: null }).where(eq(schema.person.source_key, DEVON));
		const devon = await rowOf(DEVON);
		expect(devon?.tier).toBe('ask');
		expect(devon?.flags).toEqual({ phoneMissing: true, phoneCheck: false, emailMissing: true });
	});

	test('a short phone is flagged to check', async () => {
		await db.update(schema.person).set({ phone: '20255501' }).where(eq(schema.person.source_key, DEVON));
		expect((await rowOf(DEVON))?.flags.phoneCheck).toBe(true);
	});

	test('the groups come in order, and within a group a reachable person comes first', async () => {
		await freePerson(AVERY);
		await freePerson(CASEY);
		await db.update(schema.person).set({ phone: null, email: null }).where(eq(schema.person.source_key, CASEY));
		const rows = await callList(db, orgId, THU, 'America/New_York', NOW);
		const order = ['ticked', 'priority', 'usual', 'unreachable', 'ask', 'other-days', 'booked', 'said-no'];
		const tiers = rows.map((r) => order.indexOf(r.tier));
		expect([...tiers].sort((a, b) => a - b)).toEqual(tiers);
		expect(rows[0].key).toBe(AVERY);
	});

	test('said no comes last and is left off the board', async () => {
		await freePerson(AVERY);
		await db.update(schema.person).set({ status: 'No' }).where(eq(schema.person.source_key, AVERY));
		const ctx = await fitContext(db, orgId, THU, 'America/New_York', NOW);
		expect(callRows(ctx).at(-1)?.key).toBe(AVERY);
		const plaza = openBoard(ctx).rows.find((r) => r.name === 'Test Plaza');
		expect(plaza?.cells[0].names).not.toContain('Avery Example');
	});

	test('Currently Uninterested (case and extra spaces ignored) counts as said no', async () => {
		await freePerson(AVERY);
		await db.update(schema.person).set({ status: '  currently   Uninterested ' }).where(eq(schema.person.source_key, AVERY));
		const ctx = await fitContext(db, orgId, THU, 'America/New_York', NOW);
		const last = callRows(ctx).at(-1);
		expect(last?.key).toBe(AVERY);
		expect(last?.tier).toBe('said-no');
		const plaza = openBoard(ctx).rows.find((r) => r.name === 'Test Plaza');
		expect(plaza?.cells[0].names).not.toContain('Avery Example');
	});
});

describe('the open spots board', () => {
	test('priority places first, each open shift counted by who is free', async () => {
		await db.update(schema.shift).set({ priority: true }).where(and(eq(schema.shift.org_id, orgId), eq(schema.shift.place_key, 'place:test plaza')));
		await freePerson(AVERY);
		const board = openBoard(await fitContext(db, orgId, THU, 'America/New_York', NOW));
		expect(board.days).toHaveLength(14);
		expect(board.rows[0].star).toBe(true);
		const plaza = board.rows.find((r) => r.name === 'Test Plaza');
		expect(plaza?.cells[0]).toMatchObject({ date: '2025-12-05', ticked: 1 });
		expect(board.openSpots).toBeGreaterThan(0);
	});

	test('a shift nobody can take counts toward "nobody free"', async () => {
		// The seeded board has one open cell, Test Plaza on Friday: 3 open spots, one person ticked free.
		const before = openBoard(await fitContext(db, orgId, THU, 'America/New_York', NOW));
		expect(before.nobodyFree).toBe(0);
		// With no one's availability or usual days on file, all 3 spots count.
		await db.delete(schema.availability);
		await db.update(schema.person).set({ usual_days: null, usual_times: null });
		const after = openBoard(await fitContext(db, orgId, THU, 'America/New_York', NOW));
		expect(after.rows.flatMap((r) => r.cells).filter((c) => c.open).map((c) => [c.date, c.open, c.ticked, c.usual])).toEqual([['2025-12-05', 3, 0, 0]]);
		expect(after.nobodyFree).toBe(3);
	});

	test('ranks ★ shifts before ◆ Places before unstarred shifts', async () => {
		await freePerson(AVERY);
		await db.update(schema.shift).set({ priority: true }).where(and(eq(schema.shift.org_id, orgId), eq(schema.shift.place_key, 'place:test plaza')));
		await db.update(schema.place).set({ priority: true }).where(eq(schema.place.source_key, 'place:example market'));
		// The fair is offered (Send volunteers ticked); an event that is not is on no board.
		await db.update(schema.event).set({ bookable: true }).where(eq(schema.event.org_id, orgId));
		const board = openBoard(await fitContext(db, orgId, THU, 'America/New_York', NOW));
		expect(board.rows.map((r) => [r.name, r.priority])).toEqual([
			['Test Plaza', 'star'],
			['Example Market', 'place'],
			['Example Street Fair', null]
		]);
	});

	test('a place that is a priority twice (★ and the Places tick) comes before one with either (C4)', async () => {
		await freePerson(AVERY);
		await db.update(schema.shift).set({ priority: true }).where(and(eq(schema.shift.org_id, orgId), eq(schema.shift.place_key, 'place:test plaza')));
		await db.update(schema.shift).set({ priority: true }).where(and(eq(schema.shift.org_id, orgId), eq(schema.shift.place_key, 'place:example market')));
		// Test Plaza: star and tick. Example Market: star only. The fair: tick only.
		await db.update(schema.place).set({ priority: true }).where(eq(schema.place.source_key, 'place:test plaza'));
		await db.update(schema.event).set({ bookable: true, priority: true }).where(eq(schema.event.org_id, orgId));
		const board = openBoard(await fitContext(db, orgId, THU, 'America/New_York', NOW));
		expect(board.rows.map((r) => [r.name, r.priority])).toEqual([
			['Test Plaza', 'both'],
			['Example Market', 'star'],
			['Example Street Fair', 'place']
		]);
	});
});

describe('away until on the call list', () => {
	const DEC_15 = '2026-12-15';
	const DEC_15_NOW = new Date('2026-12-15T14:00:00Z');
	const callRowOnDec15 = async (key: string) => (await callList(db, orgId, DEC_15, 'America/New_York', DEC_15_NOW)).find((r) => r.key === key);

	test('away until 2026-12-20 is left out', async () => {
		await db.update(schema.person).set({ away_until: '2026-12-20' }).where(eq(schema.person.source_key, AVERY));
		expect(await callRowOnDec15(AVERY)).toBeUndefined();
	});

	test('away until today is still away', async () => {
		await db.update(schema.person).set({ away_until: DEC_15 }).where(eq(schema.person.source_key, AVERY));
		expect(await callRowOnDec15(AVERY)).toBeUndefined();
	});

	test('away date passed counts as Y', async () => {
		await db.update(schema.person).set({ away_until: '2026-12-14' }).where(eq(schema.person.source_key, AVERY));
		expect(await callRowOnDec15(AVERY)).toBeDefined();
	});

	test('staff stay out', async () => {
		await db.update(schema.person).set({ away_until: '2026-12-14' }).where(eq(schema.person.source_key, BLAKE));
		expect(await callRowOnDec15(BLAKE)).toBeUndefined();
	});
});
