import { beforeEach, describe, expect, test } from 'vitest';
import { and, eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { groupSettings, homeNumbers, stillOut, DEFAULT_OVERDUE_DAYS } from '../../src/lib/server/app/homeNumbers';
import { runsAhead, stackCards, stageOf } from '../../src/lib/server/app/stages';
import { testDb } from '../helpers/db';
import { seededGroup, THU } from '../helpers/seed';
import { makeWorkbook } from '../fixtures/workbook';
import { readWorkbook } from '../../src/lib/workbook/read';
import { applyRead } from '../../src/lib/server/mirror/store';
import { moveOver } from '../../src/lib/server/app/settings';

type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;
const NOW = new Date('2025-12-04T15:00:00Z');
const MARKET_THU = 'shift:place:example market:2025-12-04:09:00-12:00';
const AVERY = 'email:avery@example.org';
const group = async () => (await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0];

// Serial 45995 is Thursday 2025-12-04; 45992 Monday 2025-12-01; 45985 the Monday before.
const homeData = () => [
	['When', 'Source', 'With circulator', 'In field hands', 'Validated', 'Total', 'Change', 'Note', '', 'Setting', 'Value', '', 'Source now', 'Now with circulator', 'Now in field hands', 'Now validated', 'Now as of'],
	[45985.4, 'Online', null, null, 100, 100, null, 'Starting point, Nov 24: counts in the total, not in any week.', '', 'Signature goal', 5000, '', 'Online', null, null, 129, 45994],
	[45994.6, 'Online', null, null, 129, 129, 29, null, '', 'Goal deadline', 46030, '', 'Paid (estimate)', 130, null, null, 45993],
	[45995.2, 'Paid (estimate)', 130, null, null, 130, 130, null, '', 'Weekly goal', 500],
	[null, null, null, null, null, null, null, null, '', 'Days out before a pickup is overdue', 7]
];

const withHome = async () => {
	const wb = makeWorkbook();
	wb['Home data'] = homeData();
	const result = readWorkbook(wb);
	if (!result.ok) throw new Error('no read');
	await applyRead(db, orgId, result, new Date('2025-12-04T12:00:00Z'));
};

beforeEach(async () => {
	db = await testDb();
	orgId = await seededGroup(db);
});

describe("Home's settings", () => {
	test('with no Home data, the app keeps its own rule', async () => {
		const s = await groupSettings(db, await group());
		expect(s).toMatchObject({ from: 'app', overdueDays: DEFAULT_OVERDUE_DAYS, weeklyGoal: null });
	});

	test("while the workbook is read, Home's Settings win", async () => {
		await db.insert(schema.goal).values({ org_id: orgId, signatures: 9999, by_date: '2026-02-01' });
		await withHome();
		expect(await groupSettings(db, await group())).toEqual({ goal: 5000, deadline: '2026-01-08', weeklyGoal: 500, overdueDays: 7, from: 'workbook' });
	});

	test('after the move, the app Settings win', async () => {
		await db.insert(schema.goal).values({ org_id: orgId, signatures: 9999, by_date: '2026-02-01', weekly_signatures: 300 });
		await withHome();
		await db.update(schema.org).set({ mode: 'moved' }).where(eq(schema.org.id, orgId));
		expect(await groupSettings(db, await group())).toMatchObject({ goal: 9999, weeklyGoal: 300, from: 'app' });
	});

	test("at the move, Home's Settings become the app's own", async () => {
		await withHome();
		await moveOver(db, orgId, NOW);
		expect(await groupSettings(db, await group())).toEqual({ goal: 5000, deadline: '2026-01-08', weeklyGoal: 500, overdueDays: 7, from: 'app' });
	});

	test('a read without the tab clears what an earlier read stored', async () => {
		await withHome();
		const result = readWorkbook(makeWorkbook());
		if (!result.ok) throw new Error('no read');
		await applyRead(db, orgId, result, new Date('2025-12-04T13:00:00Z'));
		expect(await db.select().from(schema.count_source)).toEqual([]);
		expect((await groupSettings(db, await group())).from).toBe('app');
	});
});

describe("the signature numbers, Home's way", () => {
	test('total is the three Shifts stages plus every typed count', async () => {
		await withHome();
		await db
			.update(schema.booking)
			.set({ with_circulator: 10, in_field_hands: 5, validated: 1 })
			.where(and(eq(schema.booking.person_key, AVERY), eq(schema.booking.shift_key, MARKET_THU)));
		const n = await homeNumbers(db, await group(), NOW);
		expect(n.stages).toEqual({ withCirculator: 140, inFieldHands: 5, validated: 130 });
		expect(n.total).toBe(275);
		expect(n.bySource).toEqual([
			{ name: 'Shifts', n: 16 },
			{ name: 'Online', n: 129 },
			{ name: 'Estimates', n: 130 },
			{ name: 'Others', n: 0 }
		]);
		expect(n.stillNeeded).toBe(5000 - 275);
	});

	test('this week: shifts dated this week plus changes logged this week; a starting point counts in no week', async () => {
		await withHome();
		await db
			.update(schema.booking)
			.set({ with_circulator: 10 })
			.where(and(eq(schema.booking.person_key, AVERY), eq(schema.booking.shift_key, MARKET_THU)));
		const n = await homeNumbers(db, await group(), NOW);
		expect(n.thisWeek).toBe(10 + 29 + 130);
		expect(n.weeks.find((w) => w.monday === '2025-11-24')?.fromTyped).toBe(0);
		expect(n.neededThisWeek).toBe(Math.ceil(n.stillNeeded! / (n.daysLeft! / 7)));
	});
});

describe('signatures still with shift volunteers', () => {
	test('a past shift with signatures with the circulator and no retriever; late past the setting', async () => {
		await db
			.update(schema.booking)
			.set({ with_circulator: 12, retriever: null })
			.where(and(eq(schema.booking.person_key, AVERY), eq(schema.booking.shift_key, MARKET_THU)));
		const soon = await stillOut(db, orgId, THU, 7);
		expect(soon.shifts).toHaveLength(1);
		expect(soon.shifts[0]).toMatchObject({ name: 'Avery Example', signatures: 12, days: 0, late: false, where: 'Example Market' });
		expect((await stillOut(db, orgId, '2025-12-20', 7)).late).toBe(1);
		await db.update(schema.booking).set({ retriever: 'Stuart' }).where(eq(schema.booking.person_key, AVERY));
		expect((await stillOut(db, orgId, THU, 7)).shifts).toEqual([]);
	});
});

describe('the Sheet log stages', () => {
	const line = { sheets: 5, deliveredOn: null, dueBack: null, pickedUpOn: null, keeperReceivedOn: null, signaturesVerified: null };
	test("the workbook's Status words, in its order", () => {
		expect(stageOf({ ...line, sheets: null }, THU, 7).stage).toBe('Needs a sheet count');
		expect(stageOf(line, THU, 7).stage).toBe('Waiting to go out');
		expect(stageOf({ ...line, deliveredOn: '2025-12-01' }, THU, 7)).toEqual({ stage: 'Out', due: '2025-12-08' });
		expect(stageOf({ ...line, deliveredOn: '2025-11-27' }, THU, 7).stage).toBe('Pickup due today');
		expect(stageOf({ ...line, deliveredOn: '2025-11-20' }, THU, 7).stage).toBe('Pickup overdue');
		expect(stageOf({ ...line, deliveredOn: '2025-11-20', dueBack: '2025-12-10' }, THU, 7).stage).toBe('Out');
		expect(stageOf({ ...line, deliveredOn: '2025-11-20', pickedUpOn: '2025-12-01' }, THU, 7).stage).toBe('Back');
		expect(stageOf({ ...line, deliveredOn: '2025-11-20', pickedUpOn: '2025-12-01', keeperReceivedOn: '2025-12-02' }, THU, 7).stage).toBe('With the Petition Keeper');
		expect(stageOf({ ...line, keeperReceivedOn: '2025-12-02', signaturesVerified: 40 }, THU, 7).stage).toBe('Verified');
	});

	test('every stack is a card; a next step with nobody set to go is Not assigned', async () => {
		const cards = await stackCards(db, orgId, THU, 7);
		expect(cards.length).toBeGreaterThan(0);
		for (const c of cards) {
			const step = ['Needs a sheet count', 'Waiting to go out', 'Out', 'Pickup due today', 'Pickup overdue'].includes(c.stage);
			expect(c.notAssigned).toBe(step && !c.runner);
		}
		const runs = runsAhead(cards, THU);
		expect(runs.every((c) => c.stage !== 'Back' && c.stage !== 'Verified')).toBe(true);
	});
});
