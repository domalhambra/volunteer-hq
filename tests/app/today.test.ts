import { beforeEach, describe, expect, test } from 'vitest';
import { eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { signatureLine, todayBoard } from '../../src/lib/server/app/today';
import { headlineOf, homeNumbers } from '../../src/lib/server/app/homeNumbers';
import { petitionState } from '../../src/lib/server/app/petition';
import { forOrg } from '../../src/lib/server/db/scope';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { makeWorkbook } from '../fixtures/workbook';

type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;
const NOW = new Date('2025-12-04T14:00:00Z');
const group = async () => (await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0];

beforeEach(async () => {
	db = await testDb();
	orgId = await seededGroup(db);
});

describe('the Today board', () => {
	test('one tile per job in pipeline order, each a link; zero is quiet', async () => {
		const tiles = await todayBoard(db, await group(), NOW);
		expect(tiles.map((t) => t.key)).toEqual(['call', 'new', 'open', 'checkin', 'phone', 'fix']);
		for (const t of tiles) {
			expect(t.href.startsWith('/')).toBe(true);
			if (t.n === 0) expect(t.state).toBe('done');
		}
	});

	test('a booked person within 2 days who has not confirmed is a check-in, in red', async () => {
		const tiles = await todayBoard(db, await group(), NOW);
		const checkIn = tiles.find((t) => t.key === 'checkin')!;
		expect(checkIn.n).toBeGreaterThan(0);
		expect(checkIn.state).toBe('act');
	});

	test('with the petition on, the sheet tiles join, after the schedule ones', async () => {
		await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
		const keys = (await todayBoard(db, await group(), NOW)).map((t) => t.key);
		expect(keys).toEqual(['call', 'new', 'open', 'checkin', 'runs', 'overdue', 'still-out', 'phone', 'fix']);
	});
});

describe('the Today panel and the Pipeline (PF24)', () => {
	test('the Today panel gains one line and nothing else', async () => {
		const { pipelineLate } = await import('../../src/lib/server/app/pipeline');
		await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
		const tiles = await todayBoard(db, await group(), NOW);
		expect(tiles.map((t) => t.key)).toEqual(['call', 'new', 'open', 'checkin', 'runs', 'overdue', 'still-out', 'phone', 'fix']);
		const late = await pipelineLate(db, await group(), NOW);
		expect(Number.isInteger(late)).toBe(true);
		expect(late).toBeGreaterThanOrEqual(0);
	});
});

describe('the signature total on the Today panel (Dom, 2026-12-06)', () => {
	// Made-up Home data: a goal of 5000, Online 129 and Paid (estimate) 130 now.
	const homeData = () => [
		['When', 'Source', 'With circulator', 'In field hands', 'Validated', 'Total', 'Change', 'Note', '', 'Setting', 'Value', '', 'Source now', 'Now with circulator', 'Now in field hands', 'Now validated', 'Now as of'],
		[45985.4, 'Online', null, null, 100, 100, null, null, '', 'Signature goal', 5000, '', 'Online', null, null, 129, 45994],
		[45994.6, 'Online', null, null, 129, 129, 29, null, '', 'Goal deadline', 46030, '', 'Paid (estimate)', 130, null, null, 45993]
	];

	test('with the petition off there is no line', async () => {
		expect(await signatureLine(db, await group(), NOW)).toBeNull();
	});

	test("with Home's counts, the line is Home's total against Home's goal, as the Petition page reads it (5.1)", async () => {
		const wb = makeWorkbook();
		wb['Home data'] = homeData();
		orgId = await seededGroup(db, wb, 'Home Group');
		await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
		const g = await group();
		const home = await homeNumbers(db, g, NOW);
		const line = await signatureLine(db, g, NOW);
		expect(line).toEqual({ total: home.total, goal: { signatures: 5000, byDate: home.settings.deadline }, href: '/petition' });
		expect(line!.total).toBeGreaterThanOrEqual(259);
	});

	test('with no Home counts, the line is the handoff count, the same as the Petition page', async () => {
		await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
		await forOrg(db, orgId).insert(schema.goal, { signatures: 1000, by_date: '2026-01-31' });
		const g = await group();
		const s = await petitionState(db, g, NOW);
		const home = await homeNumbers(db, g, NOW);
		const line = await signatureLine(db, g, NOW);
		const h = headlineOf(home, s.goal, s.numbers.inHand);
		expect(h.fromHome).toBe(false);
		expect(line).toEqual({ total: h.total, goal: h.goal, href: '/petition' });
		expect(line).toMatchObject({ total: s.numbers.inHand, goal: { signatures: 1000, byDate: '2026-01-31' } });
	});
});

describe('headlineOf: one rule for the Petition page and Today', () => {
	const home = (total: number, hasHomeData: boolean, goal: number | null) => ({ total, hasHomeData, settings: { goal, deadline: '2026-01-31' } });
	test("Home's total wins whenever Home has a count (5.1)", () => {
		expect(headlineOf(home(275, true, 5000), null, 40)).toEqual({ total: 275, goal: { signatures: 5000, byDate: '2026-01-31' }, fromHome: true });
		expect(headlineOf(home(0, true, 5000), null, 40)).toMatchObject({ total: 0, fromHome: true });
	});
	test('with no Home counts, the handoffs, and a goal of no signatures is no goal', () => {
		expect(headlineOf(home(0, false, null), { signatures: 1000, by_date: null }, 40)).toEqual({ total: 40, goal: { signatures: 1000, byDate: null }, fromHome: false });
		expect(headlineOf(home(0, false, null), { signatures: 0, by_date: null }, 40).goal).toBeNull();
	});
});
