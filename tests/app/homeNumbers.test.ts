import { beforeEach, describe, expect, test } from 'vitest';
import { and, eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { blankSheets, blankWords, collectList, groupSettings, homeNumbers, stillOut, DEFAULT_OVERDUE_DAYS } from '../../src/lib/server/app/homeNumbers';
import { forOrg } from '../../src/lib/server/db/scope';
import { COLLECT_STAGES, DELIVER_STAGES, runsAhead, stackCards, stageOf, STAGES } from '../../src/lib/server/app/stages';
import { testDb } from '../helpers/db';
import { seededGroup, THU } from '../helpers/seed';
import { makeWorkbook, withExtraColumn, withRenamedHeader } from '../fixtures/workbook';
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
	['When', 'Source', 'With circulator', 'In field hands', 'Validated', 'Total', 'Change', 'Note', '', 'Setting', 'Value', '', 'Source now', 'Now with circulator', 'Now in field hands', 'Now validated', 'Now as of', 'Setting key'],
	[45985.4, 'Online', null, null, 100, 100, null, 'Starting point, Nov 24: counts in the total, not in any week.', '', 'Signature goal', 5000, '', 'Online', null, null, 129, 45994, 'goal'],
	[45994.6, 'Online', null, null, 129, 129, 29, null, '', 'Goal deadline', 46030, '', 'Paid (estimate)', 130, null, null, 45993, 'deadline'],
	[45995.2, 'Paid (estimate)', 130, null, null, 130, 130, null, '', 'Weekly goal', 500, null, null, null, null, null, null, 'weekly'],
	[null, null, null, null, null, null, null, null, '', 'Days out before a pickup is overdue', 7, null, null, null, null, null, null, 'overdue']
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
	test('total is the three stages, the new rule (2026-12-08), plus every typed count', async () => {
		await withHome();
		// The Shifts In field hands and Validated cells no longer count: the Sheet log says those stages.
		await db
			.update(schema.booking)
			.set({ with_circulator: 10, in_field_hands: 5, validated: 1 })
			.where(and(eq(schema.booking.person_key, AVERY), eq(schema.booking.shift_key, MARKET_THU)));
		const n = await homeNumbers(db, await group(), NOW);
		// The made-up Sheet log: S0001 has 31 counted, not verified.
		expect(n.stages).toEqual({ withCirculator: 140, inFieldHands: 31, validated: 129 });
		expect(n.total).toBe(300);
		expect(n.bySource).toEqual([
			{ name: 'Shifts', n: 41 },
			{ name: 'Online', n: 129 },
			{ name: 'Estimates', n: 130 },
			{ name: 'Others', n: 0 }
		]);
		expect(n.stillNeeded).toBe(5000 - 300);
	});

	test('one stack in each state: with the circulator, counted, verified', async () => {
		const wb = makeWorkbook();
		const sh = wb['Shifts'][0] as string[];
		wb['Shifts'] = wb['Shifts'].map((r, i) => (i === 0 ? [...r, 'Stack ID'] : [...r, null]));
		const log = wb['Sheet log'];
		const lh = log[0] as string[];
		const set = (id: string, header: string, v: number | null) => {
			log.find((r) => r[lh.indexOf('ID')] === id)![lh.indexOf(header)] = v;
		};
		// S0001 counted and verified; S0002 counted only; S0003 not counted.
		set('S0001', 'Signatures counted', 31);
		set('S0001', 'Signatures verified', 28);
		set('S0002', 'Signatures counted', 19);
		set('S0003', 'Signatures counted', null);
		const stackCol = (wb['Shifts'][0] as string[]).indexOf('Stack ID');
		const volCol = sh.indexOf('Volunteer');
		const rows = wb['Shifts'].slice(1).filter((r) => r[volCol]);
		// Three filled rows: one per stack, each reporting 10.
		const circ = sh.indexOf('Signatures reported');
		['S0001', 'S0002', 'S0003'].forEach((id, i) => {
			rows[i][stackCol] = id;
			rows[i][circ] = 10;
		});
		for (const r of rows.slice(3)) r[circ] = null;
		const result = readWorkbook(wb);
		if (!result.ok) throw new Error('no read');
		await applyRead(db, orgId, result, new Date('2025-12-04T12:00:00Z'));
		const n = await homeNumbers(db, await group(), NOW);
		expect(n.stages).toEqual({ withCirculator: 10, inFieldHands: 19, validated: 28 });
		expect(n.total).toBe(57);
	});

	test('a stack verified with no count typed counts once, at its verified count (L-18)', async () => {
		const wb = makeWorkbook();
		const sh = wb['Shifts'][0] as string[];
		wb['Shifts'] = wb['Shifts'].map((r, i) => (i === 0 ? [...r, 'Stack ID'] : [...r, null]));
		const log = wb['Sheet log'];
		const lh = log[0] as string[];
		const set = (id: string, header: string, v: number | null) => {
			log.find((r) => r[lh.indexOf('ID')] === id)![lh.indexOf(header)] = v;
		};
		// S0001 verified only; S0002 counted 19, its shift reported 10; S0003 reported only.
		set('S0001', 'Signatures counted', null);
		set('S0001', 'Signatures verified', 28);
		set('S0002', 'Signatures counted', 19);
		set('S0003', 'Signatures counted', null);
		const stackCol = (wb['Shifts'][0] as string[]).indexOf('Stack ID');
		const rows = wb['Shifts'].slice(1).filter((r) => r[sh.indexOf('Volunteer')]);
		const circ = sh.indexOf('Signatures reported');
		['S0001', 'S0002', 'S0003'].forEach((id, i) => {
			rows[i][stackCol] = id;
			rows[i][circ] = 10;
		});
		for (const r of rows.slice(3)) r[circ] = null;
		const result = readWorkbook(wb);
		if (!result.ok) throw new Error('no read');
		await applyRead(db, orgId, result, new Date('2025-12-04T12:00:00Z'));
		const n = await homeNumbers(db, await group(), NOW);
		// The verified stack's reported 10 is not added beside its 28; the counted stack's 19 wins over its reported 10.
		expect(n.stages).toEqual({ withCirculator: 10, inFieldHands: 19, validated: 28 });
		expect(n.total).toBe(57);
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
		// 4,700 still needed over 35 days left, five weeks: 940 a week.
		expect([n.stillNeeded, n.daysLeft, n.neededThisWeek]).toEqual([4700, 35, 940]);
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

describe('the collect list (9, C2, C5)', () => {
	// Thursday's Example Market shift; today is the Monday after.
	const MON = '2025-12-08';
	const ZONE = 'America/New_York';
	const scoped = () => forOrg(db, orgId);
	const PEOPLE = [
		['email:finley@example.org', 'Finley Mock', 34],
		['email:rowan@example.org', 'Rowan Example', 30],
		['email:shay@example.org', 'Shay Sample', 21]
	] as const;
	async function onThursday(mode: 'moved' | 'synced' | 'mirror' = 'moved') {
		await db.update(schema.org).set({ mode, petition_on: true }).where(eq(schema.org.id, orgId));
		for (const [key, name, n] of PEOPLE) {
			await scoped().insert(schema.person, { source_key: key, source_row: 0, name, phone: '202-555-0111' });
			await scoped().insert(schema.booking, { source_key: `b:${key}`, source_row: 0, person_key: key, shift_key: MARKET_THU, state: 'confirmed', with_circulator: n });
		}
	}
	const report = (key: string, r: Partial<typeof schema.shift_report.$inferInsert>) =>
		scoped().insert(schema.shift_report, { booking_key: `b:${key}`, person_key: key, shift_key: MARKET_THU, went: 'yes', answered_by: 'o', finished_at: new Date('2025-12-04T20:00:00Z'), ...r });
	const list = async (mode: 'moved' | 'synced' | 'mirror' = 'moved', viewer: string | null = null) => collectList(await stillOut(db, orgId, MON, 10), mode, MON, ZONE, viewer);
	const jobHref = (key: string, extra = '') => `/petition/collector?booking=${encodeURIComponent(key)}${extra}&from=${encodeURIComponent('/petition/sheets#still-out')}`;

	test('the collect list groups volunteers whose sheets went to one person', async () => {
		await onThursday();
		for (const [key, , n] of PEOPLE) await report(key, { signatures: n, return_how: 'handover', return_where: 'Casey' });
		const out = await stillOut(db, orgId, MON, 10);
		expect(out.shifts.map((o) => o.group)).toEqual(Array(3).fill(`${MARKET_THU}|handover|casey`));
		expect(out.shifts[0]).toMatchObject({ way: { how: 'handover', who: 'Casey' }, toMember: false, withRunner: null });
		const { collect, dropoffs } = await list();
		expect(dropoffs).toEqual([]);
		expect(collect).toHaveLength(1);
		expect(collect[0].words).toBe('Example Market, Thursday: 3 people, about 85 signatures, all with Casey.');
		expect(collect[0].keys).toEqual([{ label: 'Got them from Casey', post: '/petition/sheets?/received', fields: { bookings: JSON.stringify(collect[0].rows.map((r) => r.bookingKey)) } }]);
		expect(collect[0].rows).toHaveLength(3);
		// One way back of its own is its own row.
		await scoped().update(schema.shift_report, { return_how: 'pickup', return_where: '12 Sample St NE', return_when: 'after 5 pm' }, eq(schema.shift_report.booking_key, 'b:email:finley@example.org'));
		const two = (await list()).collect;
		expect(two.map((e) => e.words)).toContain('Pick up 34 signatures from Finley at 12 Sample St NE, after 5 pm.');
		const pickup = two.find((e) => e.words.startsWith('Pick up'))!;
		expect(pickup.late).toBe('Nobody to pick up yet');
		// Moved: the collector job page, which fills the open pickup run with a runner.
		expect(pickup.keys).toEqual([{ label: 'Choose who picks up', href: jobHref('b:email:finley@example.org') }]);
	});

	test('signed sheets with a runner stay on the collect list as with Alex', async () => {
		await onThursday();
		await db.insert(schema.member).values({ org_id: orgId, email: 'dana@example.org', role: 'organizer', name: 'Dana Organizer' });
		await db.update(schema.org).set({ drop_spots: [{ name: 'Office front desk', taker: 'dana@example.org' }] }).where(eq(schema.org.id, orgId));
		const FINLEY = PEOPLE[0][0];
		await report(FINLEY, { signatures: 34, return_how: 'pickup', return_where: '12 Sample St NE' });
		await scoped().insert(schema.sheet_run, { kind: 'pickup', person_key: FINLEY, runner: 'Alex Sample', date: '2025-12-05', done_at: new Date('2025-12-05T18:00:00Z') });
		const out = await stillOut(db, orgId, MON, 10);
		const row = out.shifts.find((o) => o.personKey === FINLEY)!;
		expect(row.withRunner).toBe('with Alex');
		expect(out.keeper).toEqual({ email: 'dana@example.org', name: 'Dana Organizer' });
		const entry = (await list()).collect.find((e) => e.rows[0].personKey === FINLEY)!;
		expect(entry.words).toBe('34 signatures from Finley with Alex, for Dana Organizer.');
		expect(entry.late).toBeNull();
		// Another organizer's press is Got them, the organizer's receipt (C1).
		expect(entry.keys).toEqual([{ label: 'Got them', post: '/petition/sheets?/received', fields: { bookings: JSON.stringify([`b:${FINLEY}`]) } }]);
		// The keeper sees Got them from Alex; this run names no person, so it is the organizer's receipt underneath.
		const kept = (await list('moved', 'dana@example.org')).collect.find((e) => e.rows[0].personKey === FINLEY)!;
		expect(kept.keys).toEqual([{ label: 'Got them from Alex', post: '/petition/sheets?/received', fields: { bookings: JSON.stringify([`b:${FINLEY}`]) } }]);
		// A Retriever is the receipt: off the list.
		await scoped().update(schema.booking, { retriever: 'Dana' }, eq(schema.booking.source_key, `b:${FINLEY}`));
		expect((await stillOut(db, orgId, MON, 10)).shifts.some((o) => o.personKey === FINLEY)).toBe(false);
	});

	test('Drop-offs to expect and Blank sheets to collect list their rows', async () => {
		await onThursday();
		await db.update(schema.org).set({ drop_spots: [{ name: 'office front desk', taker: null }] }).where(eq(schema.org.id, orgId));
		const [FINLEY, ROWAN] = [PEOPLE[0][0], PEOPLE[1][0]];
		await report(FINLEY, { signatures: 34, return_how: 'dropoff', return_where: 'office front desk', return_when: 'Monday' });
		const { collect, dropoffs } = await list();
		expect(dropoffs.map((e) => e.words)).toEqual(['Finley drops 34 signatures at the office front desk, Monday.']);
		// Nobody takes sheets at that spot (9.1, S10): Choose who receives them, beside the receipt.
		const receive = { label: 'Choose who receives them', href: jobHref(`b:${FINLEY}`, '&job=receive') };
		const got = { label: 'Got them', post: '/petition/sheets?/received', fields: { bookings: JSON.stringify([`b:${FINLEY}`]) } };
		expect(dropoffs[0].keys).toEqual([receive, got]);
		expect(dropoffs[0].late).toBe('Nobody to take them at the office front desk');
		expect(collect.some((e) => e.rows[0].personKey === FINLEY)).toBe(false);
		expect((await list('synced')).dropoffs[0]).toMatchObject({ keys: [receive], type: null, late: 'Nobody to take them at the office front desk' });
		// A keeper at the spot takes them: the receipt alone in moved, and in synced the words to type for the cells the app never writes.
		await db.insert(schema.member).values({ org_id: orgId, email: 'dana@example.org', role: 'organizer', name: 'Dana Organizer' });
		await db.update(schema.org).set({ drop_spots: [{ name: 'office front desk', taker: 'dana@example.org' }] }).where(eq(schema.org.id, orgId));
		expect((await list()).dropoffs[0]).toMatchObject({ keys: [got], late: null });
		const synced = (await list('synced')).dropoffs[0];
		expect(synced.keys).toEqual([]);
		expect(synced.type).toBe("When they arrive, type Collected on on Finley's Sheet log row.");

		// Rowan got none and gives 40 blank sheets back.
		await scoped().update(schema.booking, { with_circulator: 0 }, eq(schema.booking.source_key, `b:${ROWAN}`));
		await scoped().insert(schema.handoff, { source_key: 'h1', source_row: 0, person_key: ROWAN, date: '2025-12-01', what_happened: 'Blank sheets delivered', sheets: 40 });
		await report(ROWAN, { signatures: 0, return_how: 'dropoff', return_where: 'office front desk' });
		const blanks = await blankSheets(db, orgId);
		expect(blanks.back.map(blankWords)).toEqual(['Rowan brings 40 blank sheets back to the office front desk.']);
		expect(blanks.mismatch).toEqual([]);
		await scoped().insert(schema.handoff, { source_key: 'h2', source_row: 0, person_key: ROWAN, date: '2025-12-06', what_happened: 'Sheets left at a drop spot', sheets: 40 });
		expect((await blankSheets(db, orgId)).back).toEqual([]);
	});
});

describe('the Sheet log stages', () => {
	const line = { planToDeliver: null, deliveredOn: null, dueBack: null, pickedUpOn: null, signaturesCounted: null, signaturesVerified: null };
	test("the workbook's Status words (2026-12-09), furthest first", () => {
		expect(STAGES).toEqual([
			'Verified',
			'Counted',
			'Collected',
			'Collection scheduled',
			'Due for pickup',
			'In use',
			'Shift cancelled, sheets out',
			'Drop-off/pickup scheduled',
			'Need sheets',
			'Cancelled'
		]);
		expect(stageOf(line, THU, 7).stage).toBe('Need sheets');
		expect(stageOf({ ...line, planToDeliver: '2025-12-08' }, THU, 7).stage).toBe('Drop-off/pickup scheduled');
		expect(stageOf({ ...line, sheets: 0 }, THU, 7).stage).toBe('Cancelled');
		expect(stageOf({ ...line, planToDeliver: '2025-12-08', sheets: 0 }, THU, 7).stage).toBe('Cancelled');
		expect(stageOf({ ...line, planToDeliver: '2025-12-08', shiftsOff: true }, THU, 7).stage).toBe('Cancelled');
		expect(stageOf({ ...line, deliveredOn: '2025-12-01' }, THU, 7)).toEqual({ stage: 'In use', due: '2025-12-08' });
		expect(stageOf({ ...line, deliveredOn: '2025-12-01', shiftsOff: true }, THU, 7).stage).toBe('Shift cancelled, sheets out');
		expect(stageOf({ ...line, deliveredOn: '2025-11-20', dueBack: '2025-12-10', shiftsOff: true }, THU, 7).stage).toBe('Shift cancelled, sheets out');
		expect(stageOf({ ...line, deliveredOn: '2025-11-20', pickedUpOn: '2025-12-01', shiftsOff: true }, THU, 7).stage).toBe('Collected');
		expect(stageOf({ ...line, deliveredOn: '2025-11-20', pickedUpOn: '2025-12-01', signaturesCounted: 5, shiftsOff: true }, THU, 7).stage).toBe('Counted');
		expect(stageOf({ ...line, deliveredOn: '2025-11-20', pickedUpOn: '2025-12-01', signaturesVerified: 5, shiftsOff: true }, THU, 7).stage).toBe('Verified');
		// Due for pickup from the due day on: today, and after it.
		expect(stageOf({ ...line, deliveredOn: '2025-11-27' }, THU, 7)).toEqual({ stage: 'Due for pickup', due: THU });
		expect(stageOf({ ...line, deliveredOn: '2025-11-20' }, THU, 7).stage).toBe('Due for pickup');
		// A typed Collection scheduled, with Delivered on, is its own step, past due or not.
		expect(stageOf({ ...line, deliveredOn: '2025-11-20', dueBack: '2025-12-10' }, THU, 7)).toEqual({ stage: 'Collection scheduled', due: '2025-12-10' });
		expect(stageOf({ ...line, deliveredOn: '2025-11-20', dueBack: '2025-12-01' }, THU, 7).stage).toBe('Collection scheduled');
		expect(stageOf({ ...line, dueBack: '2025-12-10' }, THU, 7).stage).toBe('Need sheets');
		expect(stageOf({ ...line, deliveredOn: '2025-11-20', pickedUpOn: '2025-12-01' }, THU, 7).stage).toBe('Collected');
		expect(stageOf({ ...line, deliveredOn: '2025-11-20', pickedUpOn: '2025-12-01', signaturesCounted: 30 }, THU, 7).stage).toBe('Counted');
		expect(stageOf({ ...line, pickedUpOn: '2025-12-01', signaturesCounted: 30, signaturesVerified: 28 }, THU, 7).stage).toBe('Verified');
	});

	test('the Collected on date alone moves a stack to Collected; a count is the Counted step', () => {
		// No Delivered on, no Collection scheduled, no count: the date alone (Dom, 2026-12-09).
		expect(stageOf({ ...line, pickedUpOn: '2025-12-01' }, THU, 7).stage).toBe('Collected');
		expect(stageOf({ ...line, deliveredOn: '2025-11-20', dueBack: '2025-12-10', pickedUpOn: '2025-12-01' }, THU, 7).stage).toBe('Collected');
		expect(stageOf({ ...line, pickedUpOn: '2025-12-01', signaturesCounted: 0 }, THU, 7).stage).toBe('Counted');
		expect(stageOf({ ...line, pickedUpOn: '2025-12-01', signaturesVerified: 28 }, THU, 7).stage).toBe('Verified');
	});

	test('the due day: Collection scheduled, else the day after the last held shift, else Delivered on plus the overdue days', () => {
		const out = { ...line, deliveredOn: '2025-11-27' };
		expect(stageOf(out, THU, 7, '2025-12-05')).toEqual({ stage: 'In use', due: '2025-12-06' });
		expect(stageOf(out, THU, 7, '2025-12-02')).toEqual({ stage: 'Due for pickup', due: '2025-12-03' });
		expect(stageOf({ ...out, dueBack: '2025-12-12' }, THU, 7, '2025-12-02').due).toBe('2025-12-12');
		expect(stageOf(out, THU, 7, null).due).toBe(THU);
	});

	test('an own-sheets row or a row with reported signatures counts as out without Delivered on (audit row 33)', () => {
		const own = { ...line, notes: 'Own sheets', sheets: null };
		expect(stageOf(own, THU, 7)).toEqual({ stage: 'In use', due: null });
		expect(stageOf({ ...own, sheets: 0 }, THU, 7)).toEqual({ stage: 'In use', due: null });
		expect(stageOf({ ...line, notes: ' own sheets ' }, THU, 7, '2025-12-05')).toEqual({ stage: 'In use', due: '2025-12-06' });
		expect(stageOf(own, THU, 7, '2025-12-03')).toEqual({ stage: 'Due for pickup', due: THU });
		expect(stageOf(own, THU, 7, '2025-12-02')).toEqual({ stage: 'Due for pickup', due: '2025-12-03' });
		expect(stageOf({ ...own, dueBack: '2025-12-10' }, THU, 7, '2025-12-02')).toEqual({ stage: 'Collection scheduled', due: '2025-12-10' });
		expect(stageOf({ ...own, shiftsOff: true }, THU, 7).stage).toBe('Shift cancelled, sheets out');
		expect(stageOf({ ...own, pickedUpOn: '2025-12-04' }, THU, 7).stage).toBe('Collected');
		expect(stageOf({ ...own, pickedUpOn: '2025-12-04', signaturesCounted: 7 }, THU, 7).stage).toBe('Counted');
		expect(stageOf({ ...own, pickedUpOn: '2025-12-04', signaturesCounted: 7, signaturesVerified: 7 }, THU, 7).stage).toBe('Verified');

		// Pickup-only stack with reported signatures above 0 (no Delivered on, no Own sheets note).
		const pickup = { ...line, signaturesReported: 7, sheets: null };
		expect(stageOf(pickup, THU, 7, '2025-12-05')).toEqual({ stage: 'In use', due: '2025-12-06' });
		expect(stageOf(pickup, THU, 7, '2025-12-03')).toEqual({ stage: 'Due for pickup', due: THU });
		expect(stageOf({ ...pickup, sheets: 0 }, THU, 7, '2025-12-05').stage).toBe('In use');
		expect(stageOf({ ...pickup, dueBack: '2025-12-10' }, THU, 7).stage).toBe('Collection scheduled');
		expect(stageOf({ ...pickup, shiftsOff: true }, THU, 7).stage).toBe('Shift cancelled, sheets out');
		expect(stageOf({ ...pickup, pickedUpOn: '2025-12-04' }, THU, 7).stage).toBe('Collected');

		// Zero reported signatures without Delivered on or Own sheets stays pre-delivery.
		expect(stageOf({ ...line, signaturesReported: 0 }, THU, 7).stage).toBe('Need sheets');
		expect(stageOf({ ...line, signaturesReported: 0, sheets: 0 }, THU, 7).stage).toBe('Cancelled');
	});

	test('every stack is a card; a next step with nobody set to go is Not assigned', async () => {
		const cards = await stackCards(db, orgId, THU, 7);
		// Only the stack in use with nobody set to collect is Not assigned; a counted stack has no next step.
		expect(cards.map((c) => [c.stage, c.runner, c.notAssigned])).toEqual([
			['Counted', null, false],
			['Collection scheduled', 'Blake Sample', false],
			['In use', null, true],
			['Drop-off/pickup scheduled', 'Volunteer picks up', false]
		]);
		const runs = runsAhead(cards, THU);
		expect(runs.every((c) => c.stage !== 'Collected' && c.stage !== 'Counted' && c.stage !== 'Verified')).toBe(true);
	});

	/** The fixture read, with Shifts Stack ID naming Casey's stack (S0003) on Casey's Thursday and Saturday shifts. */
	const readWithStackIds = async (satStatus = 'Tentative', sheetLog?: (wb: ReturnType<typeof makeWorkbook>) => ReturnType<typeof makeWorkbook>) => {
		let wb = makeWorkbook();
		const shifts = wb.Shifts;
		wb = withExtraColumn(wb, 'Shifts', 'Stack ID', shifts[0].length);
		const col = wb.Shifts[0].indexOf('Stack ID');
		const status = wb.Shifts[0].indexOf('Status');
		wb.Shifts[3][col] = 'S0003';
		wb.Shifts[7][col] = 'S0003';
		wb.Shifts[7][status] = satStatus;
		if (sheetLog) wb = sheetLog(wb);
		const result = readWorkbook(wb);
		if (!result.ok) throw new Error('no read');
		await applyRead(db, orgId, result, new Date('2025-12-08T12:00:00Z'));
	};
	const MON = '2025-12-08';

	test("a read group's cards take the typed dates from the read, and the last held shift on the stack", async () => {
		await readWithStackIds();
		const cards = await stackCards(db, orgId, MON, 7);
		const of = (id: string) => cards.find((c) => c.key === id)!;
		expect(of('S0001').stage).toBe('Counted');
		expect(of('S0002')).toMatchObject({ stage: 'Collection scheduled', due: '2025-12-08' });
		// Casey's last held shift is Saturday the 6th (Stack ID S0003): due Sunday, overdue on Monday.
		expect(of('S0003')).toMatchObject({ stage: 'Due for pickup', due: '2025-12-07', overdue: true });
		expect(of('S0004').stage).toBe('Drop-off/pickup scheduled');
		expect(runsAhead(cards, MON)[0].key).toBe('S0003');
	});

	/** Sets one Sheet log cell of the fixture, by ID and header. */
	const logCell = (id: string, header: string, v: number | null) => (wb: ReturnType<typeof makeWorkbook>) => {
		const log = wb['Sheet log'];
		const h = log[0] as string[];
		log.find((r) => r[h.indexOf('ID')] === id)![h.indexOf(header)] = v;
		return wb;
	};

	test('a card shows the most validated count: verified, else counted, else reported (L-18)', async () => {
		await readWithStackIds('Asked', (wb) => {
			// Casey's Thursday shift, on S0003, reported 7.
			wb.Shifts[3][wb.Shifts[0].indexOf('Signatures reported')] = 7;
			return wb;
		});
		const cards = await stackCards(db, orgId, MON, 7);
		const sigs = Object.fromEntries(cards.map((c) => [c.key, c.signatures]));
		// S0001: counted 31 differs from the 30 reported; the count wins. S0002: reported only.
		// S0003: no Reported on shifts cell, so the shifts on the stack. S0004: none.
		expect(sigs).toMatchObject({ S0001: 31, S0002: 20, S0003: 7, S0004: null });
	});

	test('a verified stack shows its verified count; a collected stack with no count shows what was reported', async () => {
		await readWithStackIds('Asked', (wb) => logCell('S0002', 'Signatures verified', 18)(logCell('S0001', 'Signatures counted', null)(wb)));
		const cards = await stackCards(db, orgId, MON, 7);
		const of = (id: string) => cards.find((c) => c.key === id)!;
		expect(of('S0001')).toMatchObject({ stage: 'Collected', signatures: 30 });
		// Verified with no count and no Collected on: still Verified, at 18 (the 20 reported is not added).
		expect(of('S0002')).toMatchObject({ stage: 'Verified', signatures: 18 });
	});

	test('a Cancelled, Rescheduled or No-show shift is not held: the due day falls back to the last held one', async () => {
		await readWithStackIds('Cancelled');
		const cards = await stackCards(db, orgId, MON, 7);
		expect(cards.find((c) => c.key === 'S0003')).toMatchObject({ stage: 'Due for pickup', due: '2025-12-05' });
	});

	test('stackCards marks rows whose shifts are all off as Cancelled or Shift cancelled, sheets out (via Stack ID or For shift), and Sheets = 0 as Cancelled', async () => {
		expect(DELIVER_STAGES).not.toContain('Cancelled');
		expect(COLLECT_STAGES).toContain('Shift cancelled, sheets out');

		await readWithStackIds('Cancelled', (wb) => {
			// Give Shifts an ID column and add For shift to Sheet log so S0004 names shift id4 (Casey, Thu).
			wb = withExtraColumn(wb, 'Shifts', 'ID', wb.Shifts[0].length);
			const idCol = wb.Shifts[0].indexOf('ID');
			const statusCol = wb.Shifts[0].indexOf('Status');
			wb.Shifts[3][idCol] = 'id3';
			wb.Shifts[3][statusCol] = 'Cancelled';
			wb.Shifts[4][idCol] = 'id4';
			wb.Shifts[4][statusCol] = 'No-show';
			wb.Shifts[7][idCol] = 'id7';
			wb.Shifts[7][statusCol] = 'Rescheduled';

			wb = withExtraColumn(wb, 'Sheet log', 'For shift', wb['Sheet log'][0].length);
			const log = wb['Sheet log'];
			const h = log[0] as string[];
			// S0004 (undelivered, Drop-off/pickup scheduled filled) names id4 via For shift -> Cancelled.
			const s4 = log.find((r) => r[h.indexOf('ID')] === 'S0004')!;
			s4[h.indexOf('For shift')] = 'id4';
			// Add S0005 with Sheets = 0, undelivered -> Cancelled.
			log.push(h.map((col) => (col === 'ID' ? 'S0005' : col === 'Circulator' ? 'Devon Testwell' : col === 'Sheets' ? 0 : null)));
			return wb;
		});

		const cards = await stackCards(db, orgId, MON, 7);
		const of = (id: string) => cards.find((c) => c.key === id)!;
		// S0003 is delivered and both its shifts (id3 Cancelled, id7 Rescheduled) are off -> Shift cancelled, sheets out.
		expect(of('S0003')).toMatchObject({ stage: 'Shift cancelled, sheets out', notAssigned: true });
		// S0004 is undelivered and For shift id4 is No-show -> Cancelled, not in runsAhead.
		expect(of('S0004')).toMatchObject({ stage: 'Cancelled', notAssigned: false });
		// S0005 has Sheets = 0 and undelivered -> Cancelled.
		expect(of('S0005')).toMatchObject({ stage: 'Cancelled', notAssigned: false });
		const ahead = runsAhead(cards, MON).map((c) => c.key);
		expect(ahead).toContain('S0003');
		expect(ahead).not.toContain('S0004');
		expect(ahead).not.toContain('S0005');
	});

	test('since the changeover cleanup (D9-36), a Sheet log under its old header names does not read', async () => {
		const OLD: Record<string, string> = {
			'Drop-off/pickup scheduled': 'Plan to deliver',
			'Handoff location': 'Deliver to',
			'Collection scheduled': 'Due back',
			'Collected on': 'Picked up on',
			'Who collects': 'Who picks up',
			'Collect at': 'Pick up at'
		};
		await expect(readWithStackIds('Tentative', (wb) => Object.entries(OLD).reduce((w, [now, old]) => withRenamedHeader(w, 'Sheet log', now, old), wb))).rejects.toThrow('no read');
	});
});
