import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { finishRun, keeperReceived, petitionState, planRun } from '../../src/lib/server/app/petition';
import { sheetsOutFrom } from '../../src/lib/schedule/handoffs';
import { carrying, fromStock, gotItIllGo, openRunsNear, runnerStock, stockAfter, takeRun } from '../../src/lib/server/app/runner';
import { undo } from '../../src/lib/server/app/history';
import { sheetLogLines } from '../../src/lib/server/app/exportBook';

type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;
const NOW = new Date('2025-12-08T15:00:00Z');
const TODAY = '2025-12-08';
const ALEX = 'email:alex@example.org';
const MORGAN = 'email:morgan@example.org';
const ROWAN = 'email:rowan@example.org';
const FINLEY = 'email:finley@example.org';
const JORDAN = 'email:jordan@example.org';
const CASEY = 'email:casey-p@example.org';
const DANA = 'dana@example.org';
const scoped = () => forOrg(db, orgId);
const group = async () => (await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0];
const handoffs = () => scoped().select(schema.handoff);

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(NOW);
	db = await testDb();
	orgId = await seededGroup(db);
	await db
		.update(schema.org)
		.set({ mode: 'moved', petition_on: true, drop_spots: [{ name: 'Campaign office', taker: DANA }] })
		.where(eq(schema.org.id, orgId));
	await scoped().insert(schema.member, { email: DANA, role: 'organizer', name: 'Dana Organizer' });
	for (const p of [
		{ source_key: ALEX, source_row: 0, name: 'Alex Sample', home_quadrant: 'NE', home_address: '20 Sample Ave NE', can_run_sheets: true },
		{ source_key: MORGAN, source_row: 0, name: 'Morgan Fixture', home_quadrant: 'NW', can_run_sheets: true },
		{ source_key: ROWAN, source_row: 0, name: 'Rowan Example', home_quadrant: 'NE', home_address: '14 Sample St NE', phone: '202-555-0102' },
		{ source_key: FINLEY, source_row: 0, name: 'Finley Mock', home_quadrant: 'NE', home_address: '12 Mock Ave NE', phone: '202-555-0101' },
		{ source_key: JORDAN, source_row: 0, name: 'Jordan Sample', home_quadrant: 'SW', home_address: '9 Fixture Rd SW', phone: '202-555-0103' },
		{ source_key: CASEY, source_row: 0, name: 'Casey Placeholder', home_quadrant: 'SE', home_address: '33 Test Ct SE, Apt 2', phone: '202-555-0104' }
	])
		await scoped().insert(schema.person, p);
});
afterEach(() => vi.useRealTimers());

/** The organizer puts `sheets` blank sheets into Alex's stock: a row on Alex, with Alex's key (C3). */
const stock = (sheets: number, date = '2025-12-07') =>
	scoped().insert(schema.handoff, {
		source_key: `app:stock-${sheets}-${date}`,
		source_row: 0,
		person_key: ALEX,
		date,
		what_happened: 'Blank sheets delivered',
		volunteer: 'Alex Sample',
		handed_by_or_to: 'Dana Organizer',
		sheets,
		runner_key: ALEX
	});

/** An open run with no runner (C4). */
const openRunFor = async (person: string, kind: 'delivery' | 'pickup', date = '2025-12-09', where: string | null = null, sheets: number | null = null) =>
	(await scoped().insert(schema.sheet_run, { kind, person_key: person, runner: null, date, where_text: where, sheets }))[0];

describe('the two ledgers (C3, PF11)', () => {
	test('runner stock is its own ledger and never a holder', async () => {
		await stock(60);
		expect(runnerStock(await handoffs(), ALEX)).toBe(60);
		const s = await petitionState(db, await group(), NOW);
		expect(s.holders.some((h) => h.key === ALEX)).toBe(false);
		// What stopOf reads as the runner's own sheets out.
		expect(sheetsOutFrom((await handoffs()).filter((h) => h.person_key === ALEX))).toBe(0);
	});

	test("a runner's delivery puts the sheets in the volunteer's hands and takes them off the stock", async () => {
		await stock(60);
		const made = await planRun(db, orgId, DANA, { kind: 'delivery', personKey: ROWAN, runner: 'Alex Sample', runnerKey: ALEX, date: TODAY, where: null, sheets: 40, runnerKnows: true });
		if (!made?.ok) throw new Error('not planned');
		await finishRun(db, orgId, `volunteer:${ALEX}`, made.id, { sheets: null, signatures: null, where: null }, TODAY);
		const s = await petitionState(db, await group(), NOW);
		expect(s.holders.find((h) => h.key === ROWAN)?.sheetsOut).toBe(40);
		expect(s.holders.some((h) => h.key === ALEX)).toBe(false);
		expect(runnerStock(await handoffs(), ALEX)).toBe(20);
	});

	test("a runner's stock is no one's Sheet log row", async () => {
		await stock(60);
		expect(sheetLogLines([], await handoffs()).filter((l) => l.personKey === ALEX)).toEqual([]);
	});

	test("a runner's own shift takes sheets from stock", async () => {
		await stock(60);
		await scoped().insert(schema.shift, { source_key: 'app:shift-alex', source_row: 0, place_key: 'app:nowhere', date: '2025-12-10', start_time: '10:00', end_time: '12:00', spots: 2 });
		await scoped().insert(schema.booking, { source_key: 'app:booking-alex', source_row: 0, person_key: ALEX, shift_key: 'app:shift-alex', state: 'booked' });
		const done = await fromStock(db, orgId, ALEX, 'app:booking-alex', 20);
		expect(done).toMatchObject({ ok: true });
		const rows = await handoffs();
		expect(rows.find((h) => h.what_happened === 'Own shift, from stock')).toMatchObject({ person_key: ALEX, runner_key: ALEX, sheets: 20 });
		// It counts on both: 20 on Alex's own ledger, 20 off the stock.
		expect(sheetsOutFrom(rows.filter((h) => h.person_key === ALEX))).toBe(20);
		expect(runnerStock(rows, ALEX)).toBe(40);
		expect((await petitionState(db, await group(), NOW)).holders.find((h) => h.key === ALEX)?.sheetsOut).toBe(20);
		// Not someone else's booking, and not a count below one.
		expect(await fromStock(db, orgId, MORGAN, 'app:booking-alex', 5)).toMatchObject({ ok: false });
		expect(await fromStock(db, orgId, ALEX, 'app:booking-alex', 0)).toMatchObject({ ok: false });
		// Undo takes it back.
		if (!done?.ok) throw new Error('not saved');
		await undo(db, orgId, done.change, DANA);
		expect(runnerStock(await handoffs(), ALEX)).toBe(60);
	});
});

describe('Sheets to move near you (G6, C4)', () => {
	test('the open list shows the street and part of town, never a name or a house number', async () => {
		await openRunFor(FINLEY, 'pickup', TODAY, '12 Mock Ave NE, after 5 pm');
		await openRunFor(JORDAN, 'delivery', '2025-12-09', '9 Fixture Rd SW', 30);
		await openRunFor(CASEY, 'delivery', '2025-12-10', null, 25);
		const near = await openRunsNear(db, orgId, ALEX, TODAY);
		expect(near.map((r) => [r.words, r.street, r.area, r.near])).toEqual([
			['Pick up signed sheets, Mock Ave NE', 'Mock Ave NE', 'Northeast', 'same'],
			['Drop off blank sheets, Test Ct SE', 'Test Ct SE', 'Southeast', 'next'],
			['Drop off blank sheets, Fixture Rd SW', 'Fixture Rd SW', 'Southwest', 'across']
		]);
		expect(near[1].sheets).toBe(25);
		const said = JSON.stringify(near);
		for (const word of ['Finley', 'Jordan', 'Casey', 'Mock,', '12 ', '33 ', '9 Fixture', 'Apt']) expect(said).not.toContain(word);
	});

	test('a taken, done or called-off run is not on the list, nor the runner\'s own', async () => {
		const taken = await openRunFor(FINLEY, 'pickup');
		await scoped().update(schema.sheet_run, { runner: 'Morgan Fixture', runner_key: MORGAN }, eq(schema.sheet_run.id, taken.id));
		const off = await openRunFor(JORDAN, 'delivery');
		await scoped().update(schema.sheet_run, { flag: 'cancelled' }, eq(schema.sheet_run.id, off.id));
		await openRunFor(ALEX, 'delivery');
		expect(await openRunsNear(db, orgId, ALEX, TODAY)).toEqual([]);
	});

	test("I'll take it sets the runner once; a second taker is told someone took it first", async () => {
		const run = await openRunFor(ROWAN, 'delivery', '2025-12-09', '14 Sample St NE', 40);
		const first = await takeRun(db, orgId, ALEX, run.id);
		expect(first).toMatchObject({ ok: true });
		const [row] = await scoped().select(schema.sheet_run, eq(schema.sheet_run.id, run.id));
		expect(row).toMatchObject({ runner: 'Alex Sample', runner_key: ALEX, runner_knows: true });
		expect(await takeRun(db, orgId, MORGAN, run.id)).toEqual({ ok: false, why: 'Someone took that one first.' });
		// Updates carries the line, and Undo puts the run back on the open list.
		const [line] = await scoped().select(schema.change, eq(schema.change.id, first!.ok ? first!.change : ''));
		expect(line.words).toBe('Alex Sample took the delivery to Rowan E., Dec 9.');
		await undo(db, orgId, line.id, DANA);
		expect((await openRunsNear(db, orgId, MORGAN, TODAY)).map((r) => r.runId)).toEqual([run.id]);
	});

	test('a person not marked Can deliver and pick up cannot take a run', async () => {
		const run = await openRunFor(FINLEY, 'pickup');
		expect(await takeRun(db, orgId, ROWAN, run.id)).toEqual({ ok: false, why: 'Only people who deliver and pick up sheets can take a run.' });
		const [row] = await scoped().select(schema.sheet_run, eq(schema.sheet_run.id, run.id));
		expect(row.runner).toBeNull();
	});

	test("Got it, I'll go sets runner_knows", async () => {
		const made = await planRun(db, orgId, DANA, { kind: 'delivery', personKey: ROWAN, runner: 'Alex Sample', runnerKey: ALEX, date: '2025-12-09', where: null, sheets: 40, runnerKnows: false });
		if (!made?.ok) throw new Error('not planned');
		// Only the runner it is for.
		expect(await gotItIllGo(db, orgId, MORGAN, made.id)).toMatchObject({ ok: false });
		expect(await gotItIllGo(db, orgId, ALEX, made.id)).toMatchObject({ ok: true });
		const [row] = await scoped().select(schema.sheet_run, eq(schema.sheet_run.id, made.id));
		expect(row.runner_knows).toBe(true);
	});
});

describe("What you're carrying and the stock line (G11, G12)", () => {
	test("What you're carrying shows blank and signed sheets, the signed with the keeper line", async () => {
		await stock(60);
		await scoped().insert(schema.shift, { source_key: 'app:shift-fin', source_row: 0, place_key: 'app:nowhere', date: '2025-12-06', start_time: '10:00', end_time: '12:00', spots: 2 });
		await scoped().insert(schema.booking, { source_key: 'app:booking-fin', source_row: 0, person_key: FINLEY, shift_key: 'app:shift-fin', state: 'booked', with_circulator: 34 });
		const made = await planRun(db, orgId, DANA, { kind: 'pickup', personKey: FINLEY, runner: 'Alex Sample', runnerKey: ALEX, date: TODAY, where: null, sheets: 10, runnerKnows: true });
		if (!made?.ok) throw new Error('not planned');
		await finishRun(db, orgId, `volunteer:${ALEX}`, made.id, { sheets: 10, signatures: 34, where: null }, TODAY);
		expect(await carrying(db, orgId, ALEX)).toEqual({
			blank: 60,
			signed: [{ from: 'Finley', sheets: 10, since: TODAY, due: '2025-12-18', keeper: 'Dana' }]
		});
		// Once the keeper has them, they are not carried.
		expect(await keeperReceived(db, orgId, DANA, ALEX, [{ bookingKey: 'app:booking-fin', sheets: 10 }])).toMatchObject({ ok: true });
		expect((await carrying(db, orgId, ALEX)).signed).toEqual([]);
	});

	test('each run shows the stock before it and asks for more from the keeper', () => {
		const runs = [
			{ id: 'a', kind: 'delivery' as const, first: 'Rowan', sheets: 40 },
			{ id: 'b', kind: 'pickup' as const, first: 'Finley', sheets: 10 },
			{ id: 'c', kind: 'delivery' as const, first: 'Avery', sheets: 25 }
		];
		expect(stockAfter(runs, 60, 'Dana')).toEqual([
			{ id: 'a', words: 'Needs 40. You have 60.', short: false },
			{ id: 'b', words: null, short: false },
			{ id: 'c', words: "Needs 25. After Rowan's drop you have 20. Get 5 more from Dana first.", short: true }
		]);
		expect(stockAfter([runs[0]], 30, null)[0]).toEqual({ id: 'a', words: 'Needs 40. You have 30. Get 10 more from your organizer first.', short: true });
		// A shortfall carries on: the next run never reads a count below zero.
		expect(stockAfter([runs[0], { ...runs[2], first: 'Avery' }], 30, 'Dana')[1].words).toBe("Needs 25. After Rowan's drop you have 0. Get 25 more from Dana first.");
	});

	test('a stock never logged is not counted: no number, never a negative one', async () => {
		// No stock row for Alex; Alex delivers 40 to Rowan, so the ledger reads -40.
		const made = await planRun(db, orgId, DANA, { kind: 'delivery', personKey: ROWAN, runner: 'Alex Sample', runnerKey: ALEX, date: TODAY, where: null, sheets: 40, runnerKnows: true });
		if (!made?.ok) throw new Error('not planned');
		await finishRun(db, orgId, `volunteer:${ALEX}`, made.id, { sheets: null, signatures: null, where: null }, TODAY);
		expect(runnerStock(await handoffs(), ALEX)).toBe(-40);
		expect((await carrying(db, orgId, ALEX)).blank).toBeNull();
		expect(stockAfter([{ id: 'a', kind: 'delivery', first: 'Rowan', sheets: 40 }], null, 'Dana')).toEqual([{ id: 'a', words: 'Needs 40.', short: false }]);
	});

	test("Done from a runner's link is refused for a run given to someone else", async () => {
		const made = await planRun(db, orgId, DANA, { kind: 'delivery', personKey: ROWAN, runner: 'Morgan Fixture', runnerKey: MORGAN, date: TODAY, where: null, sheets: 40, runnerKnows: true });
		if (!made?.ok) throw new Error('not planned');
		expect(await finishRun(db, orgId, `volunteer:${ALEX}`, made.id, { sheets: null, signatures: null, where: null }, TODAY, { runnerKey: ALEX })).toBeNull();
		expect((await scoped().select(schema.sheet_run, eq(schema.sheet_run.id, made.id)))[0].done_at).toBeNull();
		expect(await finishRun(db, orgId, `volunteer:${MORGAN}`, made.id, { sheets: null, signatures: null, where: null }, TODAY, { runnerKey: MORGAN })).toMatchObject({ words: expect.any(String) });
	});
});
