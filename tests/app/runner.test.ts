import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { cancelRun, finishRun, keeperReceived, petitionState, planRun, receiveSigned } from '../../src/lib/server/app/petition';
import { isPick, sheetsOutFrom } from '../../src/lib/schedule/handoffs';
import { giverFirst, keeperWho, keepForAnotherRun, personForOrganizer, setCarrying, settleNotCome, setWhenWhere, signedTotal } from '../../src/lib/server/app/runner';
import { calledOff, cameAfterAll, cantDo, carrying, closeSuggestion, recommend, recommendedFor, fromStock, gotBlank, gotItIllGo, myRuns, notCome, openRunsNear, runNeeds, runnerStock, stockAfter, streetOf, takeRun, yourSheets } from '../../src/lib/server/app/runner';
import { needsFor } from '../../src/lib/server/app/needs';
import { markAssigned, saveSheetPlan } from '../../src/lib/server/app/sheetPlan';
import { answer } from '../../src/lib/server/app/book';
import { undo } from '../../src/lib/server/app/history';
import { sheetLogLines } from '../../src/lib/server/app/exportBook';
import { chooseCount, chosenLine, sheetCounts, sheetsBackFor } from '../../src/lib/server/app/sheetCounts';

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
		.set({ mode: 'moved', petition_on: true, runner_pool: true, drop_spots: [{ name: 'Campaign office', taker: DANA }] })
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

/** An open run with no runner (C4), asked of the runners (spec 7: the pool is on in these tests). */
const openRunFor = async (person: string, kind: 'delivery' | 'pickup', date = '2025-12-09', where: string | null = null, sheets: number | null = null) =>
	(await scoped().insert(schema.sheet_run, { kind, person_key: person, runner: null, date, where_text: where, sheets, asked: true, assigned_by: DANA }))[0];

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

	test('a past-day delivery stays on offer once it lost its runner, and not otherwise', async () => {
		const past = (await openRunFor(JORDAN, 'delivery', '2025-11-20', '9 Fixture Rd SW', 30)).id;
		expect((await openRunsNear(db, orgId, ALEX, TODAY)).map((r) => r.runId)).not.toContain(past);
		for (const flag of ['dropped', 'not_come'] as const) {
			await forOrg(db, orgId).update(schema.sheet_run, { flag }, eq(schema.sheet_run.id, past));
			expect((await openRunsNear(db, orgId, ALEX, TODAY)).map((r) => r.runId)).toContain(past);
		}
	});

	test("a unit with no comma is cut, and the part of town comes from the run's own address (M3)", async () => {
		expect(streetOf('12 Mock Ave NE Apt 2')).toBe('Mock Ave NE');
		expect(streetOf('12 Mock Ave NE #4')).toBe('Mock Ave NE');
		expect(streetOf('12 Mock Ave NE Unit B')).toBe('Mock Ave NE');
		// Finley lives in NE; this pickup is at a Southwest address.
		await openRunFor(FINLEY, 'pickup', TODAY, '9 Fixture Rd SW Apt 3, after 5 pm');
		const [run] = await openRunsNear(db, orgId, ALEX, TODAY);
		expect([run.words, run.area, run.near]).toEqual(['Pick up signed sheets, Fixture Rd SW', 'Southwest', 'across']);
		expect(JSON.stringify(run)).not.toContain('Apt');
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
			signed: [{ from: 'Finley', sheets: 10, since: TODAY, due: '2025-12-18', keeper: 'Dana' }],
			signedTotal: 10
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
		expect(stockAfter([runs[0]], 30, null)[0]).toEqual({ id: 'a', words: 'Needs 40. You have 30. Get 10 more from the Petition Keeper first.', short: true });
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

describe("When a delivery does not come, or plans change (G14, S11)", () => {
	const deliver = async (date = TODAY, runner: { name: string; key: string } = { name: 'Alex Sample', key: ALEX }) => {
		const made = await planRun(db, orgId, DANA, { kind: 'delivery', personKey: ROWAN, runner: runner.name, runnerKey: runner.key, date, where: null, sheets: 40, runnerKnows: true });
		if (!made?.ok) throw new Error('not planned');
		return made.id;
	};
	const runOf = async (id: string) => (await scoped().select(schema.sheet_run, eq(schema.sheet_run.id, id)))[0];
	const updates = async () => (await needsFor(db, await group(), NOW)).items;

	test('I got them logs the handoff and closes the run', async () => {
		const id = await deliver();
		const [sheets] = await yourSheets(db, orgId, ROWAN, TODAY);
		expect(sheets).toMatchObject({ id, giver: 'Alex', initials: 'AS', badge: '40 sheets, Mon Dec 8 to 14 Sample St NE', canSayNotCome: true, notCome: false });
		expect(await gotBlank(db, orgId, ROWAN, id)).toMatchObject({ ok: true, words: 'Thank you. Your sheets are on the record.' });
		expect((await runOf(id)).done_at).not.toBeNull();
		const [h] = await scoped().select(schema.handoff, eq(schema.handoff.person_key, ROWAN));
		expect(h).toMatchObject({ what_happened: 'Blank sheets delivered', sheets: 40, runner_key: ALEX });
		expect(sheetsOutFrom(await scoped().select(schema.handoff, eq(schema.handoff.person_key, ROWAN)))).toBe(40);
		// Pressed again (A7): the same thanks, and nothing is logged twice.
		expect(await gotBlank(db, orgId, ROWAN, id)).toMatchObject({ ok: true, words: 'Thank you. Your sheets are on the record.' });
		expect(await scoped().select(schema.handoff, eq(schema.handoff.person_key, ROWAN))).toHaveLength(1);
		// Only the person the sheets are for may say so.
		expect(await gotBlank(db, orgId, ALEX, id)).toMatchObject({ ok: false });
		expect(await yourSheets(db, orgId, ROWAN, TODAY)).toEqual([]);
	});

	test("the runner's Done after They haven't come keeps both on Updates until the organizer settles it (G14)", async () => {
		const id = await deliver();
		expect(await notCome(db, orgId, ROWAN, id, TODAY)).toMatchObject({ ok: true });
		await finishRun(db, orgId, `volunteer:${ALEX}`, id, { sheets: null, signatures: null, where: null }, TODAY, { runnerKey: ALEX });
		const items = (await updates()).filter((i) => i.id.includes(id));
		expect(items.map((i) => i.id)).toEqual([`run-disputed:${id}`]);
		expect(items[0].words).toBe("Rowan says the 40 sheets haven't come. Alex marked them delivered Mon Dec 8.");
		expect(items[0].actions.map((a) => a.label)).toEqual(['Rowan has them', 'Call Rowan', 'Call Alex', 'Choose who drops them off']);
		const settled = await settleNotCome(db, orgId, DANA, id);
		expect(settled).toMatchObject({ ok: true });
		expect((await updates()).filter((i) => i.id.includes(id))).toEqual([]);
		expect(await settleNotCome(db, orgId, DANA, id)).toBeNull();
		// Undo puts the dispute back.
		expect((await undo(db, orgId, (settled as { change: string }).change, DANA)).ok).toBe(true);
		expect((await updates()).filter((i) => i.id.includes(id)).map((i) => i.id)).toEqual([`run-disputed:${id}`]);
	});

	test("I got them after They haven't come settles it: no dispute", async () => {
		const id = await deliver();
		await notCome(db, orgId, ROWAN, id, TODAY);
		expect(await gotBlank(db, orgId, ROWAN, id)).toMatchObject({ ok: true });
		expect((await runOf(id)).flag).toBeNull();
		expect((await updates()).filter((i) => i.id.includes(id))).toEqual([]);
	});

	test("I got them is Rowan's alone", async () => {
		const id = await deliver();
		expect(await gotBlank(db, orgId, FINLEY, id)).toMatchObject({ ok: false });
		expect((await runOf(id)).done_at).toBeNull();
	});

	test("They haven't come moves no sheets and is red on Updates at once", async () => {
		const tomorrow = await deliver('2025-12-09');
		// Not before the run's date.
		expect(await notCome(db, orgId, ROWAN, tomorrow, TODAY)).toMatchObject({ ok: false });
		expect((await yourSheets(db, orgId, ROWAN, TODAY))[0].canSayNotCome).toBe(false);
		await scoped().update(schema.sheet_run, { date: TODAY }, eq(schema.sheet_run.id, tomorrow));
		expect(await notCome(db, orgId, ROWAN, tomorrow, TODAY)).toMatchObject({ ok: true, words: 'Thanks, we told your organizer. Alex was due Mon Dec 8. Someone will be in touch before your shift.' });
		expect((await runOf(tomorrow)).flag).toBe('not_come');
		expect(await scoped().select(schema.handoff, eq(schema.handoff.person_key, ROWAN))).toEqual([]);
		const item = (await updates()).find((i) => i.id === `run-not-come:${tomorrow}`);
		expect(item).toMatchObject({ kind: 'sheets', late: true, words: "Rowan's 40 sheets haven't come. Alex was due Mon Dec 8." });
		expect(item?.actions.map((a) => a.label)).toEqual(['Call Alex', 'Choose who drops them off']);
		// B6: the item is about Rowan, not the runner its first key calls.
		expect(item?.person).toBe(ROWAN);
		// The runner sees a line on the run.
		expect((await myRuns(db, orgId, ALEX))[0].line).toBe("Rowan says the sheets haven't come. If you delivered them, press Done and your organizer sees both.");
	});

	test("with no press, run-not-come comes the day after the run's date and petition-late does not", async () => {
		const today = await deliver(TODAY);
		const yesterday = await deliver('2025-12-07', { name: 'Morgan Fixture', key: MORGAN });
		const ids = (await updates()).map((i) => i.id);
		expect(ids).toContain(`run-not-come:${yesterday}`);
		expect(ids).not.toContain(`petition-late:${yesterday}`);
		expect(ids).not.toContain(`run-not-come:${today}`);
		expect((await runNeeds(db, await group(), NOW)).find((i) => i.id === `run-not-come:${yesterday}`)?.words).toBe("Rowan's 40 sheets haven't come. Morgan was due Sun Dec 7.");
	});

	test('choosing a new giver closes the flagged run as replaced', async () => {
		const first = await deliver();
		await notCome(db, orgId, ROWAN, first, TODAY);
		const second = await deliver(TODAY, { name: 'Morgan Fixture', key: MORGAN });
		expect((await runOf(first)).flag).toBe('replaced');
		expect((await runOf(second)).flag).toBeNull();
		expect((await petitionState(db, await group(), NOW)).runs.map((r) => r.id)).not.toContain(first);
		expect(await myRuns(db, orgId, ALEX)).toEqual([]);
		expect((await updates()).some((i) => i.id === `run-not-come:${first}`)).toBe(false);
	});

	test('choosing a drop spot as the giver closes the flagged run as replaced too', async () => {
		await scoped().insert(schema.shift, { source_key: 'app:shift-rowan', source_row: 0, place_key: 'app:nowhere', date: '2025-12-12', start_time: '10:00', end_time: '12:00', spots: 2 });
		await scoped().insert(schema.booking, { source_key: 'app:booking-rowan', source_row: 0, person_key: ROWAN, shift_key: 'app:shift-rowan', state: 'booked' });
		expect(await saveSheetPlan(db, orgId, DANA, ['app:booking-rowan'], { has: 'dropoff', sheets: 40, deliverTo: '14 Sample St NE', wantBy: null, pickupAt: null })).toMatchObject({ ok: true });
		const [open] = await scoped().select(schema.sheet_run, eq(schema.sheet_run.person_key, ROWAN));
		await scoped().update(schema.sheet_run, { runner: 'Alex Sample', runner_key: ALEX, flag: 'not_come' }, eq(schema.sheet_run.id, open.id));
		expect(await markAssigned(db, orgId, DANA, 'app:booking-rowan', { kind: 'spot', who: 'Campaign office', day: null })).toMatchObject({ ok: true });
		expect((await runOf(open.id)).flag).toBe('replaced');
	});

	test("an organizer's cancelRun flags the run and deletes nothing; Undo puts it back", async () => {
		const id = await deliver('2025-12-10');
		const { cancelRun } = await import('../../src/lib/server/app/petition');
		const done = await cancelRun(db, orgId, DANA, id);
		expect(await runOf(id)).toMatchObject({ flag: 'cancelled', done_at: null });
		expect((await undo(db, orgId, done!.change, DANA)).ok).toBe(true);
		expect((await runOf(id)).flag).toBeNull();
	});

	test('They came after all clears the flag', async () => {
		const id = await deliver();
		await notCome(db, orgId, ROWAN, id, TODAY);
		expect((await yourSheets(db, orgId, ROWAN, TODAY))[0].notCome).toBe(true);
		expect(await cameAfterAll(db, orgId, ROWAN, id)).toMatchObject({ ok: true });
		expect((await runOf(id)).flag).toBeNull();
		expect((await yourSheets(db, orgId, ROWAN, TODAY))[0].notCome).toBe(false);
		expect((await updates()).some((i) => i.id === `run-not-come:${id}`)).toBe(false);
	});

	test("I can't do it puts an asked run back in the open list", async () => {
		const id = await deliver('2025-12-09');
		// Dana asked the runners about it (spec 7): it stays asked when Alex gives it back.
		await scoped().update(schema.sheet_run, { asked: true }, eq(schema.sheet_run.id, id));
		expect(await cantDo(db, orgId, ALEX, id)).toMatchObject({ ok: true });
		expect((await runOf(id)).runner).toBeNull();
		expect((await openRunsNear(db, orgId, MORGAN, TODAY)).map((r) => r.runId)).toContain(id);
		const item = (await updates()).find((i) => i.id === `run-dropped:${id}`);
		expect(item).toMatchObject({ late: true, words: "The runner can't do the delivery to Rowan on Tue Dec 9. It is open for another runner." });
		// Someone takes it: the item goes.
		expect(await takeRun(db, orgId, MORGAN, id)).toMatchObject({ ok: true });
		expect((await runOf(id)).flag).toBeNull();
		expect((await updates()).some((i) => i.id === `run-dropped:${id}`)).toBe(false);
	});

	test('a cancelled shift flags its run; the runner keeps the sheets for another run', async () => {
		await scoped().insert(schema.shift, { source_key: 'app:shift-rowan', source_row: 0, place_key: 'app:nowhere', date: '2025-12-12', start_time: '10:00', end_time: '12:00', spots: 2 });
		await scoped().insert(schema.booking, { source_key: 'app:booking-rowan', source_row: 0, person_key: ROWAN, shift_key: 'app:shift-rowan', state: 'booked' });
		const id = await deliver('2025-12-10');
		expect(await answer(db, orgId, 'America/New_York', 'app:booking-rowan', 'cancel', { by: `volunteer:${ROWAN}`, as: 'volunteer' }, NOW)).toMatchObject({ ok: true });
		expect(await runOf(id)).toMatchObject({ flag: 'cancelled', done_at: null });
		expect(await myRuns(db, orgId, ALEX)).toEqual([]);
		expect(await calledOff(db, orgId, ALEX, TODAY)).toEqual([{ id, title: 'Drop off 40 sheets to Rowan Example', when: 'Wed Dec 10', line: 'Rowan cancelled. Keep the 40 sheets for another run.' }]);
		const item = (await updates()).find((i) => i.id === `run-flagged:${id}`);
		expect(item?.words).toBe('Rowan cancelled. Keep the 40 sheets for another run.');
	});

	test('Keep them for another run settles the cancelled run: still flagged, never deleted, with Undo (S11)', async () => {
		await scoped().insert(schema.shift, { source_key: 'app:shift-rowan', source_row: 0, place_key: 'app:nowhere', date: '2025-12-12', start_time: '10:00', end_time: '12:00', spots: 2 });
		await scoped().insert(schema.booking, { source_key: 'app:booking-rowan', source_row: 0, person_key: ROWAN, shift_key: 'app:shift-rowan', state: 'booked' });
		const id = await deliver('2025-12-10');
		await answer(db, orgId, 'America/New_York', 'app:booking-rowan', 'cancel', { by: `volunteer:${ROWAN}`, as: 'volunteer' }, NOW);
		const item = (await updates()).find((i) => i.id === `run-flagged:${id}`);
		expect(item?.actions.map((a) => a.label)).toEqual(['Keep them for another run', 'Call Alex']);
		const kept = await keepForAnotherRun(db, orgId, DANA, id);
		expect(kept).toMatchObject({ ok: true, words: 'Saved. Alex keeps the 40 sheets for another run.' });
		expect(await runOf(id)).toMatchObject({ flag: 'cancelled-kept', done_at: null });
		expect((await updates()).some((i) => i.id === `run-flagged:${id}`)).toBe(false);
		// Still off the plan, and the runner still sees the line.
		expect(await myRuns(db, orgId, ALEX)).toEqual([]);
		expect((await calledOff(db, orgId, ALEX, TODAY)).map((o) => o.line)).toEqual(['Rowan cancelled. Keep the 40 sheets for another run.']);
		expect(await keepForAnotherRun(db, orgId, DANA, id)).toBeNull();
		expect((await undo(db, orgId, (kept as { change: string }).change, DANA)).ok).toBe(true);
		expect((await updates()).some((i) => i.id === `run-flagged:${id}`)).toBe(true);
	});

	test('a cancel whose drop-off has no run yet says a drop-off is still waiting', async () => {
		await scoped().insert(schema.shift, { source_key: 'app:shift-rowan', source_row: 0, place_key: 'app:nowhere', date: '2025-12-12', start_time: '10:00', end_time: '12:00', spots: 2 });
		await scoped().insert(schema.booking, { source_key: 'app:booking-rowan', source_row: 0, person_key: ROWAN, shift_key: 'app:shift-rowan', state: 'booked' });
		await scoped().insert(schema.sheet_request, { source_key: 'app:req-rowan', source_row: 0, person_key: ROWAN, date_asked: '2025-12-05', volunteer: 'Rowan Example', sheets_needed: 40, delivered: false });
		expect((await updates()).some((i) => i.id.startsWith('run-flagged:'))).toBe(false);
		await answer(db, orgId, 'America/New_York', 'app:booking-rowan', 'cancel', { by: `volunteer:${ROWAN}`, as: 'volunteer' }, NOW);
		const items = await updates();
		expect(items.find((i) => i.id === 'run-flagged:request:app:req-rowan')).toMatchObject({ late: true, words: 'Rowan cancelled. A drop-off is still waiting.' });
		// One item per job (G20): not also petition-deliver.
		expect(items.some((i) => i.id === 'petition-deliver:app:req-rowan' || i.id === 'petition-deliver')).toBe(false);
	});
});

describe('Two sheet counts for one pickup (G13)', () => {
	/** Finley reported 6 sheets and 140 signatures, a pickup way back; Alex picks up and counts `taken` on Done. */
	const pickedUp = async (taken: number | null) => {
		await scoped().insert(schema.shift, { source_key: 'app:shift-fin', source_row: 0, place_key: 'app:nowhere', date: '2025-12-06', start_time: '10:00', end_time: '12:00', spots: 2 });
		await scoped().insert(schema.booking, { source_key: 'app:booking-fin', source_row: 0, person_key: FINLEY, shift_key: 'app:shift-fin', state: 'booked', with_circulator: 140 });
		await scoped().insert(schema.shift_report, {
			booking_key: 'app:booking-fin',
			person_key: FINLEY,
			shift_key: 'app:shift-fin',
			went: 'yes',
			signatures: 140,
			sheets: 6,
			return_how: 'pickup',
			answered_by: `volunteer:${FINLEY}`
		});
		const made = await planRun(db, orgId, DANA, { kind: 'pickup', personKey: FINLEY, runner: 'Alex Sample', runnerKey: ALEX, date: TODAY, where: null, sheets: null, runnerKnows: true });
		if (!made?.ok) throw new Error('not planned');
		await finishRun(db, orgId, `volunteer:${ALEX}`, made.id, { sheets: taken, signatures: null, where: null, taken }, TODAY, { runnerKey: ALEX });
		return made.id;
	};
	const items = async () => (await runNeeds(db, await group(), NOW)).filter((i) => i.id.startsWith('sheet-counts-differ:'));
	const report = async () => (await scoped().select(schema.shift_report, eq(schema.shift_report.booking_key, 'app:booking-fin')))[0];

	test("Done on a pickup is prefilled with the volunteer's sheet count and stores the runner's", async () => {
		await scoped().insert(schema.shift, { source_key: 'app:shift-fin', source_row: 0, place_key: 'app:nowhere', date: '2025-12-06', start_time: '10:00', end_time: '12:00', spots: 2 });
		await scoped().insert(schema.booking, { source_key: 'app:booking-fin', source_row: 0, person_key: FINLEY, shift_key: 'app:shift-fin', state: 'booked' });
		await scoped().insert(schema.shift_report, { booking_key: 'app:booking-fin', person_key: FINLEY, shift_key: 'app:shift-fin', went: 'yes', sheets: 6, return_how: 'pickup', answered_by: `volunteer:${FINLEY}` });
		const made = await planRun(db, orgId, DANA, { kind: 'pickup', personKey: FINLEY, runner: 'Alex Sample', runnerKey: ALEX, date: TODAY, where: null, sheets: null, runnerKnows: true });
		if (!made?.ok) throw new Error('not planned');
		expect((await myRuns(db, orgId, ALEX)).find((r) => r.id === made.id)?.reported).toBe(6);
		await finishRun(db, orgId, `volunteer:${ALEX}`, made.id, { sheets: 5, signatures: null, where: null, taken: 5 }, TODAY, { runnerKey: ALEX });
		expect((await scoped().select(schema.sheet_run, eq(schema.sheet_run.id, made.id)))[0].taken).toBe(5);
	});

	test('a different sheet count raises sheet-counts-differ and totals use the lower', async () => {
		await pickedUp(5);
		const [item] = await items();
		expect(item).toMatchObject({
			id: 'sheet-counts-differ:app:booking-fin',
			words: 'Two sheet counts for Finley: 6 reported, 5 picked up by Alex.'
		});
		expect(item.actions.map((a) => a.label)).toEqual(["Alex's 5 is right", "Finley's 6 is right", 'A different number']);
		expect(await sheetsBackFor(db, orgId, FINLEY, 'app:booking-fin')).toBe(5);
		// The keeper's receipt with no count of its own takes the lower.
		expect(await keeperReceived(db, orgId, DANA, ALEX, [{ bookingKey: 'app:booking-fin', sheets: null }])).toMatchObject({ ok: true });
		const turned = (await handoffs()).find((h) => h.person_key === FINLEY && h.what_happened === 'Filled sheets turned in');
		expect(turned).toMatchObject({ sheets: 5, signatures: 140 });
	});

	test('the same count on both sides raises nothing', async () => {
		await pickedUp(6);
		expect(await items()).toEqual([]);
		expect(await sheetsBackFor(db, orgId, FINLEY, 'app:booking-fin')).toBeNull();
	});

	test('choosing a count clears the item and drives sheets back; Undo restores', async () => {
		await pickedUp(5);
		const chose = await chooseCount(db, orgId, DANA, 'app:booking-fin', 'report');
		expect(chose).toMatchObject({ ok: true, words: "Saved. Sheet count for Finley: 6 sheets, Finley's count." });
		expect(await report()).toMatchObject({ count_final: 6, count_from: 'report' });
		expect(await items()).toEqual([]);
		expect(await sheetsBackFor(db, orgId, FINLEY, 'app:booking-fin')).toBe(6);
		// The person page line: the chosen badge, who chose and when, the other count, and Undo.
		const [pair] = await sheetCounts(db, orgId, FINLEY);
		expect(await chosenLine(db, orgId, pair, DANA, 'America/New_York')).toEqual({
			n: 6,
			badge: '6 sheets',
			words: "Finley's count, chosen by you Mon Dec 8, 10 am",
			other: 'Alex picked up 5. That stays in the history.',
			undo: chose!.change
		});
		expect((await undo(db, orgId, (chose as { change: string }).change, DANA)).ok).toBe(true);
		expect(await report()).toMatchObject({ count_final: null, count_from: null });
		expect(await items()).toHaveLength(1);
		expect(await sheetsBackFor(db, orgId, FINLEY, 'app:booking-fin')).toBe(5);
	});

	test('A different number saves that count from other', async () => {
		await pickedUp(5);
		expect(await chooseCount(db, orgId, DANA, 'app:booking-fin', 'other')).toBeNull();
		expect(await chooseCount(db, orgId, DANA, 'app:booking-fin', 'other', 7)).toMatchObject({ ok: true });
		expect(await report()).toMatchObject({ count_final: 7, count_from: 'other' });
		expect(await sheetsBackFor(db, orgId, FINLEY, 'app:booking-fin')).toBe(7);
		expect(await items()).toEqual([]);
	});

	test("choosing after the keeper's receipt changes the sheets back; Undo restores", async () => {
		await pickedUp(5);
		await keeperReceived(db, orgId, DANA, ALEX, [{ bookingKey: 'app:booking-fin', sheets: null }]);
		const back = async () => (await handoffs()).filter((h) => h.person_key === FINLEY && isPick(h.what_happened)).map((h) => h.sheets);
		expect(await back()).toEqual([5]);
		const chose = await chooseCount(db, orgId, DANA, 'app:booking-fin', 'report');
		expect(await back()).toEqual([6]);
		expect((await undo(db, orgId, (chose as { change: string }).change, DANA)).ok).toBe(true);
		expect(await back()).toEqual([5]);
		expect(await report()).toMatchObject({ count_final: null, signatures: 140 });
	});

	test("a later choice moves that booking's own receipt, never a later unrelated one (red team 6)", async () => {
		await pickedUp(5);
		await keeperReceived(db, orgId, DANA, ALEX, [{ bookingKey: 'app:booking-fin', sheets: null }]);
		// A later receipt for another shift of Finley's.
		await scoped().insert(schema.handoff, { source_key: 'app:fin-later', source_row: 0, person_key: FINLEY, date: '2025-12-12', what_happened: 'Filled sheets dropped off', sheets: 8 });
		await chooseCount(db, orgId, DANA, 'app:booking-fin', 'report');
		const back = (await handoffs()).filter((h) => h.person_key === FINLEY && isPick(h.what_happened));
		expect(back.find((h) => h.source_key === 'app:fin-later')?.sheets).toBe(8);
		expect(back.find((h) => h.source_key !== 'app:fin-later')?.sheets).toBe(6);
	});

	test('with no tracked receipt, the choice falls back to the receipt on or after Done, else refuses with words (re-check 3)', async () => {
		await pickedUp(5);
		// Received before the move: the Retriever and the receipt were never tracked.
		await scoped().update(schema.booking, { retriever: 'Dana Organizer' }, eq(schema.booking.source_key, 'app:booking-fin'));
		await scoped().insert(schema.handoff, { source_key: 'app:fin-in', source_row: 0, person_key: FINLEY, date: TODAY, what_happened: 'Filled sheets dropped off', sheets: 5 });
		expect(await chooseCount(db, orgId, DANA, 'app:booking-fin', 'report')).toMatchObject({ ok: true });
		expect((await handoffs()).find((h) => h.source_key === 'app:fin-in')?.sheets).toBe(6);
		// No receipt at all: refused, and nothing is chosen.
		await scoped().update(schema.handoff, { what_happened: 'Turned in to campaign' }, eq(schema.handoff.source_key, 'app:fin-in'));
		expect(await chooseCount(db, orgId, DANA, 'app:booking-fin', 'run')).toMatchObject({ ok: false, why: "Finley's sheets are in, but no receipt for them is on the record. Correct the count on the handoff." });
		expect(await report()).toMatchObject({ count_final: 6, count_from: 'report' });
	});

	test("an organizer's Got them takes the lower count, and a later choice moves it", async () => {
		await pickedUp(5);
		expect(await receiveSigned(db, orgId, DANA, ['app:booking-fin'], null)).toMatchObject({ ok: true });
		const back = async () => (await handoffs()).filter((h) => h.person_key === FINLEY && isPick(h.what_happened)).map((h) => ({ sheets: h.sheets, signatures: h.signatures }));
		expect(await back()).toEqual([{ sheets: 5, signatures: 140 }]);
		await chooseCount(db, orgId, DANA, 'app:booking-fin', 'other', 7);
		expect(await back()).toEqual([{ sheets: 7, signatures: 140 }]);
	});

	test('a receipt for two bookings: the one with no two counts falls back to the sheets out (red team 3)', async () => {
		const addB = async () => {
			await scoped().insert(schema.handoff, { source_key: 'app:fin-out', source_row: 0, person_key: FINLEY, date: '2025-12-05', what_happened: 'Blank sheets delivered', sheets: 20 });
			await scoped().insert(schema.shift, { source_key: 'app:shift-fin-b', source_row: 0, place_key: 'app:nowhere', date: '2025-12-07', start_time: '10:00', end_time: '12:00', spots: 2 });
			await scoped().insert(schema.booking, { source_key: 'app:booking-fin-b', source_row: 0, person_key: FINLEY, shift_key: 'app:shift-fin-b', state: 'booked', with_circulator: 30 });
		};
		await pickedUp(5);
		await addB();
		expect(await receiveSigned(db, orgId, DANA, ['app:booking-fin', 'app:booking-fin-b'], null)).toMatchObject({ ok: true });
		const [back] = (await handoffs()).filter((h) => h.person_key === FINLEY && isPick(h.what_happened));
		// A: the lower of 6 and 5. B: what is left of the 20 out once A's 6 are set aside.
		expect(back.sheets).toBe(19);
	});

	test("the keeper's receipt for two bookings falls back the same way", async () => {
		await pickedUp(5);
		await scoped().insert(schema.handoff, { source_key: 'app:fin-out', source_row: 0, person_key: FINLEY, date: '2025-12-05', what_happened: 'Blank sheets delivered', sheets: 20 });
		await scoped().insert(schema.shift, { source_key: 'app:shift-fin-b', source_row: 0, place_key: 'app:nowhere', date: '2025-12-07', start_time: '10:00', end_time: '12:00', spots: 2 });
		await scoped().insert(schema.booking, { source_key: 'app:booking-fin-b', source_row: 0, person_key: FINLEY, shift_key: 'app:shift-fin-b', state: 'booked' });
		expect(await keeperReceived(db, orgId, DANA, ALEX, [{ bookingKey: 'app:booking-fin', sheets: null }, { bookingKey: 'app:booking-fin-b', sheets: null }])).toMatchObject({ ok: true });
		const [back] = (await handoffs()).filter((h) => h.person_key === FINLEY && isPick(h.what_happened));
		expect(back.sheets).toBe(19);
	});

	test('the signature count stays as the volunteer reported it', async () => {
		await pickedUp(5);
		await chooseCount(db, orgId, DANA, 'app:booking-fin', 'run');
		expect(await report()).toMatchObject({ signatures: 140, sheets: 6, count_final: 5, count_from: 'run' });
		expect((await scoped().select(schema.booking, eq(schema.booking.source_key, 'app:booking-fin')))[0].with_circulator).toBe(140);
	});
});

describe('Recommend someone else (G18)', () => {
	const open = async () => (await openRunFor(JORDAN, 'pickup', '2025-12-09', '9 Fixture Rd SW, after 5 pm'))!.id as string;
	const items = async () => (await runNeeds(db, await group(), NOW)).filter((i) => i.id.startsWith('run-suggested:'));
	const runOf = async (id: string) => (await scoped().select(schema.sheet_run, eq(schema.sheet_run.id, id)))[0];

	test('a recommendation reaches Updates and asks nobody', async () => {
		const run = await open();
		expect((await openRunsNear(db, orgId, ALEX, TODAY)).find((n) => n.runId === run)?.runners.map((r) => r.name)).toEqual(['Morgan Fixture']);
		// The pop-up's rows: part of town against the run's, and the runs named for them this week.
		await scoped().insert(schema.sheet_run, { kind: 'delivery', person_key: ROWAN, runner: 'Morgan Fixture', runner_key: MORGAN, date: '2025-12-10' });
		expect((await openRunsNear(db, orgId, ALEX, TODAY)).find((n) => n.runId === run)?.runners).toEqual([
			{ key: MORGAN, name: 'Morgan Fixture', area: 'NW · next part over', runs: 1 }
		]);
		expect(await recommend(db, orgId, ROWAN, run, { personKey: MORGAN }, null)).toMatchObject({ ok: false });
		expect(await recommend(db, orgId, ALEX, run, { personKey: ROWAN }, null)).toMatchObject({ ok: false });
		expect(await recommend(db, orgId, ALEX, run, { personKey: MORGAN }, 'Morgan is close by')).toMatchObject({ ok: true });
		expect(await runOf(run)).toMatchObject({ runner: null, runner_key: null });
		expect(await scoped().select(schema.message_sent)).toEqual([]);
		const [item] = await items();
		expect(item.words).toBe('Alex recommends Morgan Fixture for Jordan\'s pickup, tomorrow after 5 pm. "Morgan is close by."');
		expect(item.actions.map((a) => a.label)).toEqual(['Make Morgan the runner', 'Call Morgan', 'Not now']);
		expect(item.person).toBe(JORDAN);
		expect((await recommendedFor(db, orgId, run)).map((r) => r.words)).toEqual(['Alex recommends Morgan']);
	});

	test('the recommendation leads its Updates group, so a busy group does not hide it behind Show n more', async () => {
		// Five runs given back: five red items in the same group, as near as the recommendation.
		for (const who of [ROWAN, FINLEY, CASEY, ROWAN, FINLEY]) await scoped().insert(schema.sheet_run, { kind: 'delivery', person_key: who, runner: null, date: '2025-12-09', flag: 'dropped' });
		const run = await open();
		expect(await recommend(db, orgId, ALEX, run, { personKey: MORGAN }, 'Lives on Mock Ave.')).toMatchObject({ ok: true });
		const { items: all } = await needsFor(db, await group(), NOW, DANA);
		const sheets = all.filter((i) => i.kind === 'sheets');
		expect(sheets.length).toBeGreaterThan(4);
		expect(sheets[0].id).toMatch(/^run-suggested:/);
		expect(sheets[0].words).toBe('Alex recommends Morgan Fixture for Jordan\'s pickup, tomorrow after 5 pm. "Lives on Mock Ave."');
		expect(sheets[0].actions.map((a) => a.label)).toEqual(['Make Morgan the runner', 'Call Morgan', 'Not now']);
	});

	test('Make Morgan the runner fills the run and closes the suggestion', async () => {
		const run = await open();
		await recommend(db, orgId, ALEX, run, { personKey: MORGAN }, null);
		const [sg] = await scoped().select(schema.run_suggestion);
		const made = await closeSuggestion(db, orgId, DANA, sg.id, 'made-runner');
		expect(made).toMatchObject({ ok: true });
		expect(await runOf(run)).toMatchObject({ runner: 'Morgan Fixture', runner_key: MORGAN, runner_knows: false });
		expect((await scoped().select(schema.run_suggestion))[0].closed_at).not.toBeNull();
		expect(await items()).toEqual([]);
		expect(await recommendedFor(db, orgId, run)).toEqual([]);
		expect(await closeSuggestion(db, orgId, DANA, sg.id, 'made-runner')).toBeNull();
		// One Undo puts the run and the recommendation back.
		expect((await undo(db, orgId, (made as { change: string }).change, DANA)).ok).toBe(true);
		expect(await runOf(run)).toMatchObject({ runner: null });
		expect((await scoped().select(schema.run_suggestion))[0].closed_at).toBeNull();
		expect(await items()).toHaveLength(1);
	});

	test('Make Morgan the runner and Not now cannot both win; one is refused (I3)', async () => {
		const run = await open();
		await recommend(db, orgId, ALEX, run, { personKey: MORGAN }, null);
		const [sg] = await scoped().select(schema.run_suggestion);
		const both = await Promise.all([closeSuggestion(db, orgId, DANA, sg.id, 'not-now'), closeSuggestion(db, orgId, DANA, sg.id, 'made-runner')]);
		expect(both.filter((x) => x?.ok)).toHaveLength(1);
		expect(both.filter((x) => x === null)).toHaveLength(1);
		// Not now went first: the run still has no runner.
		expect((await runOf(run)).runner).toBeNull();
	});

	test('Make Morgan the runner is refused once Morgan no longer runs sheets; nobody recommends themselves', async () => {
		const run = await open();
		expect(await recommend(db, orgId, ALEX, run, { personKey: ALEX }, null)).toMatchObject({ ok: false });
		await recommend(db, orgId, ALEX, run, { personKey: MORGAN }, null);
		const [sg] = await scoped().select(schema.run_suggestion);
		await scoped().update(schema.person, { can_run_sheets: false }, eq(schema.person.source_key, MORGAN));
		expect(await closeSuggestion(db, orgId, DANA, sg.id, 'made-runner')).toMatchObject({ ok: false });
		await scoped().update(schema.person, { can_run_sheets: true, archived: true }, eq(schema.person.source_key, MORGAN));
		expect(await closeSuggestion(db, orgId, DANA, sg.id, 'made-runner')).toMatchObject({ ok: false });
		expect((await runOf(run)).runner).toBeNull();
		expect((await scoped().select(schema.run_suggestion))[0].closed_at).toBeNull();
	});

	test('a write-in is not a person until the organizer adds them', async () => {
		const run = await open();
		const before = (await scoped().select(schema.person)).length;
		expect(await recommend(db, orgId, ALEX, run, { name: '  ', phone: null }, null)).toMatchObject({ ok: false });
		expect(await recommend(db, orgId, ALEX, run, { name: 'Avery Sample', phone: '202-555-0109' }, null)).toMatchObject({ ok: true });
		expect((await scoped().select(schema.person)).length).toBe(before);
		const [item] = await items();
		expect(item.words).toBe("Alex recommends Avery Sample for Jordan's pickup, tomorrow after 5 pm.");
		expect(item.actions.map((a) => a.label)).toEqual(['Add Avery as a person', 'Call Avery', 'Not now']);
		const [sg] = await scoped().select(schema.run_suggestion);
		expect(await closeSuggestion(db, orgId, DANA, sg.id, 'made-runner')).toMatchObject({ ok: false });
		expect(await closeSuggestion(db, orgId, DANA, sg.id, 'added')).toMatchObject({ ok: true, words: 'Saved. Added Avery Sample.' });
		const added = (await scoped().select(schema.person)).find((p) => p.name === 'Avery Sample');
		expect(added).toMatchObject({ phone: '202-555-0109', can_run_sheets: false });
		expect(await items()).toEqual([]);
	});

	test('Not now closes a recommendation and changes nothing else', async () => {
		const run = await open();
		await recommend(db, orgId, ALEX, run, { personKey: MORGAN }, null);
		const [sg] = await scoped().select(schema.run_suggestion);
		expect(await closeSuggestion(db, orgId, DANA, sg.id, 'not-now')).toMatchObject({ ok: true });
		expect(await items()).toEqual([]);
		expect((await runOf(run)).runner).toBeNull();
	});
});

describe('red team: pickups and flags (data integrity)', () => {
	/** Finley's open stack, whose plan names member Dana as the giver. */
	const danaGives = async () => {
		const [stack] = await scoped().insert(schema.sheet_stack, { person_key: FINLEY, opened_at: NOW });
		await scoped().insert(schema.sheet_plan, {
			booking_key: 'app:booking-fin',
			person_key: FINLEY,
			shift_key: 'app:shift-fin',
			stack_id: stack.id,
			answered_at: NOW,
			answered_by: DANA,
			giver_kind: 'member',
			giver: DANA,
			giver_day: TODAY
		});
	};
	const plan = async () => (await scoped().select(schema.sheet_plan, eq(schema.sheet_plan.person_key, FINLEY)))[0];
	const runOf = async (id: string) => (await scoped().select(schema.sheet_run, eq(schema.sheet_run.id, id)))[0];

	test("a pickup never touches the plan's giver: taking it, or saying I can't do it", async () => {
		await danaGives();
		const run = await openRunFor(FINLEY, 'pickup');
		expect(await takeRun(db, orgId, ALEX, run.id)).toMatchObject({ ok: true });
		expect(await plan()).toMatchObject({ giver_kind: 'member', giver: DANA });
		expect(await cantDo(db, orgId, ALEX, run.id)).toMatchObject({ ok: true });
		expect(await plan()).toMatchObject({ giver_kind: 'member', giver: DANA });
		// The organizer filling the open pickup leaves the giver too.
		expect(await planRun(db, orgId, DANA, { kind: 'pickup', personKey: FINLEY, runner: 'Morgan Fixture', runnerKey: MORGAN, date: TODAY, where: null, sheets: null, runnerKnows: false, runId: run.id })).toMatchObject({ ok: true });
		expect(await plan()).toMatchObject({ giver_kind: 'member', giver: DANA });
	});

	test("I can't do it keeps an earlier moved or not_come flag; taking the run clears only dropped", async () => {
		const run = await openRunFor(ROWAN, 'delivery', '2025-12-09', '14 Sample St NE', 40);
		await scoped().update(schema.sheet_run, { runner: 'Alex Sample', runner_key: ALEX, flag: 'moved:2025-12-12' }, eq(schema.sheet_run.id, run.id));
		expect(await cantDo(db, orgId, ALEX, run.id)).toMatchObject({ ok: true });
		expect(await runOf(run.id)).toMatchObject({ runner: null, flag: 'moved:2025-12-12' });
		const moved = (await runNeeds(db, await group(), NOW)).find((i) => i.id === `run-flagged:${run.id}`);
		// With no runner now, the moved item also offers a runner.
		expect(moved?.actions.map((a) => a.label)).toContain('Choose a runner');
		expect(await takeRun(db, orgId, MORGAN, run.id)).toMatchObject({ ok: true });
		expect(await runOf(run.id)).toMatchObject({ runner: 'Morgan Fixture', flag: 'moved:2025-12-12' });
		// not_come: Rowan said they haven't come, then Alex can't do it. The run surfaces for another runner, and Rowan keeps a key.
		const late = await openRunFor(ROWAN, 'delivery', TODAY, '14 Sample St NE', 40);
		await scoped().update(schema.sheet_run, { runner: 'Alex Sample', runner_key: ALEX }, eq(schema.sheet_run.id, late.id));
		expect(await notCome(db, orgId, ROWAN, late.id, TODAY)).toMatchObject({ ok: true });
		expect(await cantDo(db, orgId, ALEX, late.id)).toMatchObject({ ok: true });
		expect(await runOf(late.id)).toMatchObject({ runner: null, flag: 'not_come' });
		const item = (await runNeeds(db, await group(), NOW)).find((i) => i.id.endsWith(late.id));
		expect(item).toMatchObject({ id: `run-dropped:${late.id}`, late: true });
		expect(item?.words).toBe("The runner can't do the delivery to Rowan on Mon Dec 8, and Rowan says the sheets haven't come. It is open for another runner.");
		const mine = (await yourSheets(db, orgId, ROWAN, TODAY)).find((x) => x.id === late.id);
		expect(mine).toMatchObject({ notCome: true });
		expect(await cameAfterAll(db, orgId, ROWAN, late.id)).toMatchObject({ ok: true });
		// A plain run given back is dropped; taken again, dropped clears.
		const other = await openRunFor(ROWAN, 'pickup');
		await takeRun(db, orgId, ALEX, other.id);
		await cantDo(db, orgId, ALEX, other.id);
		expect((await runOf(other.id)).flag).toBe('dropped');
		await takeRun(db, orgId, MORGAN, other.id);
		expect((await runOf(other.id)).flag).toBeNull();
	});
});

describe("red team: the campaign's receipt and the runner's pickup, in either order (4)", () => {
	const setup = async () => {
		await scoped().insert(schema.shift, { source_key: 'app:shift-fin', source_row: 0, place_key: 'app:nowhere', date: '2025-12-06', start_time: '10:00', end_time: '12:00', spots: 2 });
		await scoped().insert(schema.booking, { source_key: 'app:booking-fin', source_row: 0, person_key: FINLEY, shift_key: 'app:shift-fin', state: 'booked', with_circulator: 34 });
		const made = await planRun(db, orgId, DANA, { kind: 'pickup', personKey: FINLEY, runner: 'Alex Sample', runnerKey: ALEX, date: TODAY, where: null, sheets: 10, runnerKnows: true });
		if (!made?.ok) throw new Error('not planned');
		return made.id;
	};
	const withRunner = async () => (await handoffs()).filter((h) => h.what_happened === 'Signed sheets with runner');
	const receipts = async () => (await handoffs()).filter((h) => h.person_key === FINLEY && isPick(h.what_happened));

	test("Got them first: Alex's pickup is called off on Alex's link, and Done records nothing", async () => {
		const run = await setup();
		expect(await receiveSigned(db, orgId, DANA, ['app:booking-fin'], null)).toMatchObject({ ok: true });
		expect((await scoped().select(schema.sheet_run, eq(schema.sheet_run.id, run)))[0].flag).toBe('cancelled');
		expect((await myRuns(db, orgId, ALEX)).map((r) => r.id)).not.toContain(run);
		expect((await calledOff(db, orgId, ALEX, TODAY)).find((o) => o.id === run)?.line).toBe('The campaign has Finley\'s signed sheets. No pickup needed.');
		expect(await finishRun(db, orgId, `volunteer:${ALEX}`, run, { sheets: 10, signatures: 34, where: null }, TODAY, { runnerKey: ALEX })).toBeNull();
		expect(await withRunner()).toEqual([]);
		expect((await carrying(db, orgId, ALEX)).signed).toEqual([]);
		expect(await receipts()).toHaveLength(1);
	});

	test('Done on a pickup whose sheets are already in records no second receipt and leaves nothing carried', async () => {
		const run = await setup();
		await receiveSigned(db, orgId, DANA, ['app:booking-fin'], null);
		// The run was left on the plan (made before the receipt flagged pickups).
		await scoped().update(schema.sheet_run, { flag: null }, eq(schema.sheet_run.id, run));
		const done = await finishRun(db, orgId, `volunteer:${ALEX}`, run, { sheets: 10, signatures: 34, where: null }, TODAY, { runnerKey: ALEX });
		expect(done?.words).toBe('Saved. The campaign has these sheets already. Nothing to bring.');
		expect(await withRunner()).toEqual([]);
		expect((await carrying(db, orgId, ALEX)).signed).toEqual([]);
		expect(await receipts()).toHaveLength(1);
		expect((await myRuns(db, orgId, ALEX)).map((r) => r.id)).not.toContain(run);
	});

	test('Done first, then Got them: one receipt, nothing carried', async () => {
		const run = await setup();
		await finishRun(db, orgId, `volunteer:${ALEX}`, run, { sheets: 10, signatures: 34, where: null }, TODAY, { runnerKey: ALEX });
		expect((await carrying(db, orgId, ALEX)).signed).toHaveLength(1);
		expect(await receiveSigned(db, orgId, DANA, ['app:booking-fin'], null)).toMatchObject({ ok: true });
		expect((await carrying(db, orgId, ALEX)).signed).toEqual([]);
		expect(await receipts()).toHaveLength(1);
	});
});

describe('red team: Done checks the mode under the lock (7)', () => {
	test('a group that is not moved cannot finish a run', async () => {
		const made = await planRun(db, orgId, DANA, { kind: 'pickup', personKey: FINLEY, runner: 'Alex Sample', runnerKey: ALEX, date: TODAY, where: null, sheets: 10, runnerKnows: true });
		if (!made?.ok) throw new Error('not planned');
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		expect(await finishRun(db, orgId, `volunteer:${ALEX}`, made.id, { sheets: 10, signatures: null, where: null }, TODAY, { runnerKey: ALEX })).toBeNull();
		expect((await scoped().select(schema.sheet_run, eq(schema.sheet_run.id, made.id)))[0].done_at).toBeNull();
		expect((await handoffs()).filter((h) => h.person_key === FINLEY)).toEqual([]);
	});
});

describe('B3: who signed sheets go to reads the same everywhere', () => {
	test('the Petition Keeper by name when there is one, else your organizer', () => {
		expect(keeperWho('Dana')).toBe('Dana, the Petition Keeper');
		expect(keeperWho(null)).toBe('the Petition Keeper');
	});
});

describe('re-check: why a taken pickup is off (2)', () => {
	test("an organizer's cancel says who took it off; only a receipt says the campaign has the sheets", async () => {
		await scoped().insert(schema.shift, { source_key: 'app:shift-fin', source_row: 0, place_key: 'app:nowhere', date: '2025-12-06', start_time: '10:00', end_time: '12:00', spots: 2 });
		await scoped().insert(schema.booking, { source_key: 'app:booking-fin', source_row: 0, person_key: FINLEY, shift_key: 'app:shift-fin', state: 'booked', with_circulator: 34 });
		const made = await planRun(db, orgId, DANA, { kind: 'pickup', personKey: FINLEY, runner: 'Alex Sample', runnerKey: ALEX, date: TODAY, where: null, sheets: 10, runnerKnows: true });
		if (!made?.ok) throw new Error('not planned');
		expect(await cancelRun(db, orgId, DANA, made.id)).toMatchObject({ words: expect.any(String) });
		expect((await calledOff(db, orgId, ALEX, TODAY)).find((o) => o.id === made.id)?.line).toBe("Dana took this pickup off the plan. Nothing to collect. If you already have Finley's sheets, bring them to Dana, the Petition Keeper.");
	});
});

describe('last verification: a new runner after They haven\'t come (A)', () => {
	test('taking or filling a given-back not_come run clears not_come: a new delivery, and Rowan reads right', async () => {
		for (const fill of [false, true]) {
			const run = await openRunFor(ROWAN, 'delivery', TODAY, '14 Sample St NE', 40);
			await scoped().update(schema.sheet_run, { runner: 'Alex Sample', runner_key: ALEX }, eq(schema.sheet_run.id, run.id));
			await notCome(db, orgId, ROWAN, run.id, TODAY);
			await cantDo(db, orgId, ALEX, run.id);
			if (fill) expect(await planRun(db, orgId, DANA, { kind: 'delivery', personKey: ROWAN, runner: 'Morgan Fixture', runnerKey: MORGAN, date: TODAY, where: null, sheets: null, runnerKnows: false, runId: run.id })).toMatchObject({ ok: true });
			else expect(await takeRun(db, orgId, MORGAN, run.id)).toMatchObject({ ok: true });
			const row = (await scoped().select(schema.sheet_run, eq(schema.sheet_run.id, run.id)))[0];
			expect(row).toMatchObject({ runner: 'Morgan Fixture', flag: null });
			expect((await runNeeds(db, await group(), NOW)).filter((i) => i.id.endsWith(run.id))).toEqual([]);
			expect((await yourSheets(db, orgId, ROWAN, TODAY)).find((x) => x.id === run.id)).toMatchObject({ giver: 'Morgan', notCome: false });
			// Morgan's Done is a plain delivery, not a dispute.
			await finishRun(db, orgId, `volunteer:${MORGAN}`, run.id, { sheets: null, signatures: null, where: null }, TODAY, { runnerKey: MORGAN });
			expect((await runNeeds(db, await group(), NOW)).some((i) => i.id === `run-disputed:${run.id}`)).toBe(false);
		}
	});
});

describe('last verification: why a pickup was called off is read from what called it off (C)', () => {
	test('a receipt call-off keeps its line after Finley books a new shift', async () => {
		await scoped().insert(schema.shift, { source_key: 'app:shift-fin', source_row: 0, place_key: 'app:nowhere', date: '2025-12-06', start_time: '10:00', end_time: '12:00', spots: 2 });
		await scoped().insert(schema.booking, { source_key: 'app:booking-fin', source_row: 0, person_key: FINLEY, shift_key: 'app:shift-fin', state: 'booked', with_circulator: 34 });
		const made = await planRun(db, orgId, DANA, { kind: 'pickup', personKey: FINLEY, runner: 'Alex Sample', runnerKey: ALEX, date: TODAY, where: null, sheets: 10, runnerKnows: true });
		if (!made?.ok) throw new Error('not planned');
		await receiveSigned(db, orgId, DANA, ['app:booking-fin'], null);
		// Finley works another shift today, nothing reported yet.
		await scoped().insert(schema.shift, { source_key: 'app:shift-fin-2', source_row: 0, place_key: 'app:nowhere', date: TODAY, start_time: '09:00', end_time: '11:00', spots: 2 });
		await scoped().insert(schema.booking, { source_key: 'app:booking-fin-2', source_row: 0, person_key: FINLEY, shift_key: 'app:shift-fin-2', state: 'booked' });
		expect((await calledOff(db, orgId, ALEX, TODAY)).find((o) => o.id === made.id)?.line).toBe("The campaign has Finley's signed sheets. No pickup needed.");
	});
});

describe('last verification: one Updates item per run (D)', () => {
	test('a run given back, past its day, with its drop-off waiting, shows only run-dropped', async () => {
		await scoped().insert(schema.sheet_request, { source_key: 'app:req-rowan', source_row: 0, person_key: ROWAN, date_asked: '2025-12-01', volunteer: 'Rowan Example', sheets_needed: 40, delivered: false });
		for (const flag of ['not_come', 'dropped'] as const) {
			const run = await openRunFor(ROWAN, 'delivery', '2025-12-05', '14 Sample St NE', 40);
			await scoped().update(schema.sheet_run, { flag }, eq(schema.sheet_run.id, run.id));
			const ids = (await needsFor(db, await group(), NOW)).items.map((i) => i.id).filter((id) => id.includes(run.id));
			expect(ids).toEqual([`run-dropped:${run.id}`]);
			await scoped().update(schema.sheet_run, { flag: 'replaced' }, eq(schema.sheet_run.id, run.id));
		}
	});
});

describe('E2: the Sheet runs calendar (spec 7)', () => {
	const runOf = async (id: string) => (await scoped().select(schema.sheet_run, eq(schema.sheet_run.id, id)))[0];
	const pool = (on: boolean) => db.update(schema.org).set({ runner_pool: on }).where(eq(schema.org.id, orgId));
	const given = async (runner = { name: 'Alex Sample', key: ALEX }, by = DANA) => {
		const made = await planRun(db, orgId, by, { kind: 'delivery', personKey: ROWAN, runner: runner.name, runnerKey: runner.key, date: '2025-12-09', where: null, sheets: 40, runnerKnows: false });
		if (!made?.ok) throw new Error('not planned');
		return made.id;
	};

	test('with the pool off no run shows to the runners, and none can be taken', async () => {
		await pool(false);
		const run = await openRunFor(FINLEY, 'pickup', TODAY, '12 Mock Ave NE');
		expect(await openRunsNear(db, orgId, ALEX, TODAY)).toEqual([]);
		expect(await takeRun(db, orgId, ALEX, run.id)).toMatchObject({ ok: false });
		expect((await runOf(run.id)).runner).toBeNull();
	});

	test('with the pool on only the runs asked of the runners show, and only those can be taken', async () => {
		const asked = await openRunFor(FINLEY, 'pickup', TODAY, '12 Mock Ave NE');
		const quiet = (await scoped().insert(schema.sheet_run, { kind: 'delivery', person_key: JORDAN, runner: null, date: TODAY, where_text: '9 Fixture Rd SW', sheets: 20 }))[0];
		expect((await openRunsNear(db, orgId, ALEX, TODAY)).map((r) => r.runId)).toEqual([asked.id]);
		expect(await takeRun(db, orgId, ALEX, quiet.id)).toMatchObject({ ok: false });
		const took = await takeRun(db, orgId, ALEX, asked.id);
		expect(took).toMatchObject({ ok: true, words: "It's yours. Finley's number and address are on the run now. Your organizers see that you have it." });
	});

	test('a run an organizer gives records who gave it, and is no longer asked', async () => {
		const id = await given();
		expect(await runOf(id)).toMatchObject({ assigned_by: DANA, asked: false });
		// Filling an asked open run names the organizer too.
		const open = await openRunFor(FINLEY, 'pickup');
		await scoped().update(schema.sheet_run, { assigned_by: null }, eq(schema.sheet_run.id, open.id));
		expect(await planRun(db, orgId, DANA, { kind: 'pickup', personKey: FINLEY, runner: 'Morgan Fixture', runnerKey: MORGAN, date: TODAY, where: null, sheets: null, runnerKnows: false, runId: open.id })).toMatchObject({ ok: true });
		expect(await runOf(open.id)).toMatchObject({ assigned_by: DANA, asked: false });
		// A runner taking a run is not an organizer giving it.
		const taken = await openRunFor(JORDAN, 'pickup');
		await takeRun(db, orgId, ALEX, taken.id);
		expect((await runOf(taken.id)).assigned_by).toBe(DANA);
	});

	test('When and where saves the text, who and when; the runner or an organizer, nobody else', async () => {
		const id = await given();
		const saved = await setWhenWhere(db, orgId, `volunteer:${ALEX}`, id, "  Mon 9 am,   at Rowan's door ");
		expect(saved).toMatchObject({ ok: true, words: 'Saved. Dana sees when and where.' });
		const row = await runOf(id);
		expect(row).toMatchObject({ when_where: "Mon 9 am, at Rowan's door", when_where_by: `volunteer:${ALEX}`, runner_knows: true });
		expect(row.when_where_at).toEqual(NOW);
		// Tracked, with Undo.
		const [line] = await scoped().select(schema.change, eq(schema.change.id, saved!.ok ? saved!.change : ''));
		expect(line.words).toBe("When and where for the delivery to Rowan E., Dec 9: Mon 9 am, at Rowan's door");
		// An organizer changes it.
		expect(await setWhenWhere(db, orgId, DANA, id, 'Tue 6 pm, at the library')).toMatchObject({ ok: true, words: 'Saved. Alex sees it on the run too.' });
		expect(await runOf(id)).toMatchObject({ when_where: 'Tue 6 pm, at the library', when_where_by: DANA });
		// Another runner, a volunteer, an empty line: refused, nothing saved.
		expect(await setWhenWhere(db, orgId, `volunteer:${MORGAN}`, id, 'Wed')).toMatchObject({ ok: false });
		expect(await setWhenWhere(db, orgId, `volunteer:${ROWAN}`, id, 'Wed')).toMatchObject({ ok: false });
		expect(await setWhenWhere(db, orgId, 'stranger@example.org', id, 'Wed')).toMatchObject({ ok: false });
		expect(await setWhenWhere(db, orgId, `volunteer:${ALEX}`, id, '   ')).toMatchObject({ ok: false });
		expect((await runOf(id)).when_where).toBe('Tue 6 pm, at the library');
		await undo(db, orgId, line.id, DANA);
		// A synced group: none.
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		expect(await setWhenWhere(db, orgId, `volunteer:${ALEX}`, id, 'Wed')).toBeNull();
	});

	test('Undo works on a run once When and where is set: a second When and where, and I can\'t do it (final review I1)', async () => {
		const id = await given();
		await setWhenWhere(db, orgId, DANA, id, 'Mon 9 am, at the door');
		const second = await setWhenWhere(db, orgId, DANA, id, 'Tue 6 pm, at the library');
		if (!second?.ok) throw new Error('not saved');
		expect(await undo(db, orgId, second.change, DANA)).toMatchObject({ ok: true });
		const back = await runOf(id);
		expect(back.when_where).toBe('Mon 9 am, at the door');
		expect(back.when_where_at).toBeInstanceOf(Date);
		// Any later change to the run undoes too, with when_where_at put back as a time.
		const gave = await cantDo(db, orgId, ALEX, id);
		if (!gave?.ok) throw new Error('not given back');
		expect(await undo(db, orgId, gave.change, DANA)).toMatchObject({ ok: true });
		expect(await runOf(id)).toMatchObject({ runner_key: ALEX, when_where: 'Mon 9 am, at the door' });
	});

	test('setCarrying makes the ledger total equal the typed counts, one handoff each way', async () => {
		await stock(60);
		// Alex picked up 10 signed sheets from Finley.
		await scoped().insert(schema.handoff, { source_key: 'app:fin-pick', source_row: 0, person_key: FINLEY, date: TODAY, what_happened: 'Signed sheets with runner', sheets: 10, runner_key: ALEX });
		const before = (await handoffs()).length;
		const up = await setCarrying(db, orgId, ALEX, 72, 13);
		expect(up).toMatchObject({ ok: true, words: 'Saved. You have 72 blank and 13 signed sheets.' });
		let rows = await handoffs();
		expect(rows.length).toBe(before + 2);
		expect(runnerStock(rows, ALEX)).toBe(72);
		expect(signedTotal(rows, ALEX)).toBe(13);
		expect(await carrying(db, orgId, ALEX)).toMatchObject({ blank: 72, signedTotal: 13 });
		// Fewer: still one row each.
		expect(await setCarrying(db, orgId, ALEX, 20, 4)).toMatchObject({ ok: true });
		rows = await handoffs();
		expect(rows.length).toBe(before + 4);
		expect(runnerStock(rows, ALEX)).toBe(20);
		expect(signedTotal(rows, ALEX)).toBe(4);
		// Only one count changed: one row.
		expect(await setCarrying(db, orgId, ALEX, 25, 4)).toMatchObject({ ok: true });
		expect((await handoffs()).length).toBe(before + 5);
		// The same counts again: nothing written.
		expect(await setCarrying(db, orgId, ALEX, 25, 4)).toMatchObject({ ok: false });
		expect((await handoffs()).length).toBe(before + 5);
		// The stock rows are no one's volunteer ledger: Alex's own sheets out stay 0.
		expect(sheetsOutFrom((await handoffs()).filter((h) => h.person_key === ALEX))).toBe(0);
		// Not a runner, or not a count: refused.
		expect(await setCarrying(db, orgId, ROWAN, 5, 0)).toMatchObject({ ok: false });
		expect(await setCarrying(db, orgId, ALEX, -1, 0)).toMatchObject({ ok: false });
		// Undo takes the first save back, both rows in one batch.
		if (!up?.ok) throw new Error('not saved');
		const [line] = await scoped().select(schema.change, eq(schema.change.id, up.change));
		const batch = (await scoped().select(schema.change)).filter((c) => c.batch === line.batch);
		expect(batch).toHaveLength(2);
	});

	test('a stock never logged counts from zero, so the typed count stands', async () => {
		const id = await given({ name: 'Alex Sample', key: ALEX });
		await finishRun(db, orgId, `volunteer:${ALEX}`, id, { sheets: null, signatures: null, where: null }, TODAY);
		expect(runnerStock(await handoffs(), ALEX)).toBe(-40);
		expect(await setCarrying(db, orgId, ALEX, 15, 0)).toMatchObject({ ok: true });
		expect(runnerStock(await handoffs(), ALEX)).toBe(15);
	});

	test("I can't do it names the organizer who gave the run, and hands it back", async () => {
		const id = await given();
		const done = await cantDo(db, orgId, ALEX, id);
		expect(done).toMatchObject({ ok: true, words: "Done. Dana gets Tue 9 Dec's run for Rowan back to give to someone else." });
		expect(await runOf(id)).toMatchObject({ runner: null, runner_key: null, assigned_by: DANA, flag: 'dropped' });
		const [line] = await scoped().select(schema.change, eq(schema.change.id, done!.ok ? done!.change : ''));
		expect(line.words).toBe("Alex Sample can't do the delivery to Rowan E., Dec 9. It goes back to Dana.");
		// A run nobody gave: "Your organizer".
		const legacy = (await scoped().insert(schema.sheet_run, { kind: 'pickup', person_key: FINLEY, runner: 'Alex Sample', runner_key: ALEX, date: TODAY }))[0];
		expect(await cantDo(db, orgId, ALEX, legacy.id)).toMatchObject({ words: "Done. Your organizer gets Mon 8 Dec's run for Finley back to give to someone else." });
	});

	test('an organizer is matched to People by email: their name, and their runs on their own link', async () => {
		// Jo signs in with no name on file; People has Jo, a runner, by the same email.
		await scoped().insert(schema.member, { email: 'jo@example.org', role: 'organizer', name: null });
		await scoped().insert(schema.person, { source_key: 'email:jo@example.org', source_row: 0, name: 'Jo Organizer', email: ' Jo@Example.org ', can_run_sheets: true });
		expect((await personForOrganizer(db, orgId, 'JO@example.org'))?.source_key).toBe('email:jo@example.org');
		expect(await personForOrganizer(db, orgId, `volunteer:${ALEX}`)).toBeNull();
		expect(await giverFirst(db, orgId, 'jo@example.org')).toBe('Jo');
		expect(await giverFirst(db, orgId, DANA)).toBe('Dana');
		expect(await giverFirst(db, orgId, 'nobody@example.org')).toBeNull();
		// Jo gives Alex a run: Alex sees who, and I can't do it goes back to Jo by name.
		const id = await given({ name: 'Alex Sample', key: ALEX }, 'jo@example.org');
		expect((await myRuns(db, orgId, ALEX, TODAY)).find((r) => r.id === id)).toMatchObject({ giver: 'Jo', phone: '202-555-0102', whenWhere: null });
		expect(await cantDo(db, orgId, ALEX, id)).toMatchObject({ words: "Done. Jo gets Tue 9 Dec's run for Rowan back to give to someone else." });
		// Jo runs sheets as that person: a run given to Jo's person is on Jo's own runs.
		const own = await given({ name: 'Jo Organizer', key: 'email:jo@example.org' }, DANA);
		expect((await myRuns(db, orgId, 'email:jo@example.org', TODAY)).map((r) => r.id)).toEqual([own]);
	});
});
