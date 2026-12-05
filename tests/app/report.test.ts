import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, test, vi } from 'vitest';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { undo } from '../../src/lib/server/app/history';
import { homeNumbers, stillOut } from '../../src/lib/server/app/homeNumbers';
import { petitionState } from '../../src/lib/server/app/petition';
import { holdsSheets, reportDue, saveReport } from '../../src/lib/server/app/report';
import { markAssigned, saveSheetPlan } from '../../src/lib/server/app/sheetPlan';
import { runRead } from '../../src/lib/server/mirror/run';
import { reportNext } from '../../src/lib/schedule/sheets';
import type { Cell } from '../../src/lib/workbook/shape';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { sheetsHolding, shown } from '../helpers/fakeSheets';
import { syncedCompute, syncedWorkbook } from '../helpers/syncedWorkbook';
import { token } from '../mirror/google';

type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;

afterEach(() => vi.restoreAllMocks());

const FINLEY = 'email:finley@example.org';
const BY = `volunteer:${FINLEY}`;
const DANA = 'dana@example.org';
const PLACE = 'app:place-sfm';
const SAT = '2025-12-06';
const SHIFT = 'app:shift-sat';
const BOOKING = 'app:booking-finley-sat';
/** Saturday, 3 pm in New York: the 10 am to noon shift has ended. */
const NOW = new Date('2025-12-06T20:00:00Z');

const scoped = () => forOrg(db, orgId);
const group = async () => (await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0];
const reportOf = async (key = BOOKING) => (await scoped().select(schema.shift_report, eq(schema.shift_report.booking_key, key)))[0];
const bookingOf = async (key = BOOKING) => (await scoped().select(schema.booking, eq(schema.booking.source_key, key)))[0];

/** A shift at Sample Farmers Market and Finley's booking on it. */
async function finleyShift(key: string, date: string, start = '10:00', end = '12:00') {
	await scoped().insert(schema.shift, { source_key: `${key}-shift`, source_row: 0, place_key: PLACE, date, start_time: start, end_time: end, spots: 2 });
	await scoped().insert(schema.booking, { source_key: key, source_row: 0, person_key: FINLEY, shift_key: `${key}-shift`, state: 'booked' });
}

/** A moved group with Finley Mock booked at Sample Farmers Market on Saturday, 10 am to noon. */
async function moved(petitionOn = true, mode: 'moved' | 'mirror' = 'moved') {
	db = await testDb();
	orgId = await seededGroup(db);
	await db.update(schema.org).set({ mode, petition_on: petitionOn }).where(eq(schema.org.id, orgId));
	await scoped().insert(schema.person, { source_key: FINLEY, source_row: 0, name: 'Finley Mock', home_address: '12 Sample St NE' });
	await scoped().insert(schema.place, { source_key: PLACE, source_row: 0, name: 'Sample Farmers Market' });
	await scoped().insert(schema.shift, { source_key: SHIFT, source_row: 0, place_key: PLACE, date: SAT, start_time: '10:00', end_time: '12:00', spots: 2 });
	await scoped().insert(schema.booking, { source_key: BOOKING, source_row: 0, person_key: FINLEY, shift_key: SHIFT, state: 'booked' });
}

const step = (s: Parameters<typeof saveReport>[4], values: Parameters<typeof saveReport>[5] = {}, key = BOOKING, opts: Parameters<typeof saveReport>[6] = {}) =>
	saveReport(db, orgId, BY, key, s, values, { now: NOW, ...opts });

describe('saving a report (moved)', () => {
	test('the first answer makes the report and the attendance', async () => {
		await moved();
		expect(await step('went', { went: 'no' })).toEqual({ ok: true, next: 'thanks' });
		expect(await reportOf()).toMatchObject({ went: 'no', person_key: FINLEY, shift_key: SHIFT, answered_by: BY, started_at: NOW });
		expect((await bookingOf()).attendance).toBe('no-show');
		expect(await scoped().select(schema.sheet_write)).toEqual([]);
	});

	test('a count reaches the tally at once in a moved group', async () => {
		await moved();
		const before = await homeNumbers(db, await group(), NOW);
		await step('went', { went: 'yes' });
		expect((await bookingOf()).attendance).toBe('showed');
		expect(await step('count', { signatures: 34, sheets: 6 })).toEqual({ ok: true, next: 'place' });
		expect(await bookingOf()).toMatchObject({ signatures: 34, with_circulator: 34 });
		const after = await homeNumbers(db, await group(), NOW);
		expect(after.total - before.total).toBe(34);
		const out = await stillOut(db, orgId, SAT, 10);
		expect(out.shifts.find((s) => s.bookingKey === BOOKING)).toMatchObject({ signatures: 34, where: 'Sample Farmers Market' });
	});

	test('the sheet count is saved beside the signatures', async () => {
		await moved();
		await step('went', { went: 'yes' });
		await step('count', { signatures: 34, sheets: 6 });
		expect(await reportOf()).toMatchObject({ signatures: 34, sheets: 6 });
	});

	test('a count must be a whole number; the sheet count may be skipped', async () => {
		await moved();
		expect(await step('count', { signatures: 3 })).toEqual({ ok: false, why: 'Answer the first question first.' });
		await step('went', { went: 'yes' });
		for (const n of [null, -1, 2.5]) {
			expect(await step('count', { signatures: n })).toEqual({ ok: false, why: 'Type a number of signatures.' });
		}
		expect(await step('count', { signatures: 3, sheets: -2 })).toEqual({ ok: false, why: 'Type a number of sheets.' });
		expect(await step('count', { signatures: 3 })).toMatchObject({ ok: true });
		expect(await reportOf()).toMatchObject({ signatures: 3, sheets: null });
	});

	test('"I got none" saves 0', async () => {
		await moved();
		await step('went', { went: 'yes' });
		expect(await step('none')).toEqual({ ok: true, next: 'place' });
		expect(await reportOf()).toMatchObject({ signatures: 0, sheets: 0 });
		expect(await bookingOf()).toMatchObject({ signatures: 0, with_circulator: 0 });
	});

	test('a finished report writes one history line', async () => {
		await moved(false);
		await step('went', { went: 'yes' });
		await step('count', { signatures: 34 });
		expect(await step('place', { busy: 'busy', goBack: 'yes', note: 'Busy by the gate' })).toEqual({ ok: true, next: 'thanks' });
		const lines = await scoped().select(schema.change);
		expect(lines).toHaveLength(1);
		const r = await reportOf();
		expect(lines[0]).toMatchObject({
			by: BY,
			words: 'Finley reported 34 signatures from Sample Farmers Market.',
			table_name: 'shift_report',
			record_key: r.id,
			before: null
		});
		// The line holds only what finishing set, so later answers do not block its Undo (PF10).
		expect(lines[0].after).toEqual({ id: r.id, finished_at: NOW.toISOString() });
		expect(r).toMatchObject({ signatures: 34, busy: 'busy', go_back: 'yes', note: 'Busy by the gate' });
		expect(r.finished_at).toEqual(NOW);
	});

	test("Undo of a finished report removes the report and keeps the booking's counts", async () => {
		await moved(false);
		await step('went', { went: 'yes' });
		await step('count', { signatures: 34 });
		await step('place');
		// An answer on the thanks screen after the finish does not block the Undo.
		expect(await step('places', { places: 'near the Sample library' })).toEqual({ ok: true, next: 'thanks' });
		const [line] = await scoped().select(schema.change);
		expect(await undo(db, orgId, line.id, DANA)).toMatchObject({ ok: true });
		expect(await reportOf()).toBeUndefined();
		expect(await bookingOf()).toMatchObject({ attendance: 'showed', signatures: 34, with_circulator: 34 });
	});

	test('Skip this on the place step moves on, and a resumed report does not ask it again', async () => {
		await moved();
		await step('went', { went: 'yes' });
		await step('count', { signatures: 34 });
		// With signatures and the petition on, the way back is next, not the place again.
		expect(await step('place')).toEqual({ ok: true, next: 'back' });
		expect(await reportOf()).toMatchObject({ busy: null, go_back: null, note: null });
		expect(await scoped().select(schema.change)).toEqual([]);

		// With the petition off, skipping the place ends the report; resumed, it reads thanks.
		await moved(false);
		await step('went', { went: 'yes' });
		await step('count', { signatures: 34 });
		expect(await step('place', { busy: null, goBack: null, note: '  ' })).toEqual({ ok: true, next: 'thanks' });
		const r = await reportOf();
		expect(r).toMatchObject({ busy: null, go_back: null, note: null });
		const resumed = reportNext({ went: r.went, signatures: r.signatures, return_how: r.return_how, finished: r.finished_at !== null }, false, false);
		expect(resumed).toBe('thanks');
	});

	test('a finished report with nothing to bring back closes the stack', async () => {
		await moved();
		await saveSheetPlan(db, orgId, DANA, [BOOKING], { has: 'dropoff', sheets: 20, deliverTo: '12 Sample St NE', wantBy: null, pickupAt: null }, { now: NOW });
		const [stack] = await scoped().select(schema.sheet_stack);
		expect(stack.closed_at).toBeNull();
		expect(await holdsSheets(db, orgId, FINLEY)).toBe(false);
		expect(await step('went', { went: 'no' })).toEqual({ ok: true, next: 'thanks' });
		const [closed] = await scoped().select(schema.sheet_stack);
		expect(closed.closed_at).toEqual(NOW);
	});

	test('a got-none report closes the stack', async () => {
		await moved();
		await saveSheetPlan(db, orgId, DANA, [BOOKING], { has: 'dropoff', sheets: 20, deliverTo: '12 Sample St NE', wantBy: null, pickupAt: null }, { now: NOW });
		await step('went', { went: 'yes' });
		await step('none');
		expect(await step('place')).toEqual({ ok: true, next: 'thanks' });
		const [closed] = await scoped().select(schema.sheet_stack);
		expect(closed.closed_at).toEqual(NOW);
	});

	test('a volunteer answers only for their own bookings that hold a spot', async () => {
		await moved();
		await scoped().insert(schema.booking, { source_key: 'app:avery-sat', source_row: 0, person_key: 'email:avery@example.org', shift_key: SHIFT, state: 'booked' });
		expect(await step('went', { went: 'yes' }, 'app:avery-sat')).toEqual({ ok: false, why: 'That shift is not yours.' });
		// An organizer may enter it.
		expect(await saveReport(db, orgId, DANA, 'app:avery-sat', 'went', { went: 'yes' }, { now: NOW })).toMatchObject({ ok: true });
		await scoped().update(schema.booking, { state: 'cancelled' }, eq(schema.booking.source_key, BOOKING));
		expect(await step('went', { went: 'yes' })).toEqual({ ok: false, why: 'That shift is not one of the bookings on your list.' });
		expect(await reportOf()).toBeUndefined();
	});

	test('a stack stays open while the volunteer holds sheets', async () => {
		await moved();
		await saveSheetPlan(db, orgId, DANA, [BOOKING], { has: 'have', sheets: 20, deliverTo: null, wantBy: null, pickupAt: null }, { now: NOW });
		expect(await holdsSheets(db, orgId, FINLEY)).toBe(true);
		expect(await step('went', { went: 'no' })).toEqual({ ok: true, next: 'blank' });
		expect((await reportOf()).finished_at).toBeNull();
		const [stack] = await scoped().select(schema.sheet_stack);
		expect(stack.closed_at).toBeNull();
	});

	test('reaching the end marks the after-record done', async () => {
		await moved();
		await step('went', { went: 'yes' });
		expect((await bookingOf()).after_done).toBe(false);
		await step('none');
		expect(await step('place')).toEqual({ ok: true, next: 'thanks' });
		expect((await bookingOf()).after_done).toBe(true);
		expect((await reportOf()).finished_at).toEqual(NOW);
		// A later answer on the thanks screen writes no second line.
		expect(await step('places', { places: 'near the Sample library' })).toEqual({ ok: true, next: 'thanks' });
		expect((await reportOf()).places).toBe('near the Sample library');
		expect(await scoped().select(schema.change)).toHaveLength(1);
	});

	test('the report locks once custody moved', async () => {
		await moved();
		await step('went', { went: 'yes' });
		await scoped().update(schema.booking, { retriever: 'Alex Sample' }, eq(schema.booking.source_key, BOOKING));
		const steps: [Parameters<typeof saveReport>[4], Parameters<typeof saveReport>[5]][] = [
			['went', { went: 'yes' }],
			['count', { signatures: 40 }],
			['none', {}],
			['place', { busy: 'quiet' }],
			['places', { places: 'near the Sample library' }]
		];
		for (const [s, v] of steps) expect(await step(s, v)).toEqual({ ok: false, why: 'Picked up. Thank you.' });
		expect(await reportOf()).toMatchObject({ signatures: null, busy: null, places: null });

		// A done pickup names its day.
		await scoped().update(schema.booking, { retriever: null }, eq(schema.booking.source_key, BOOKING));
		await scoped().insert(schema.sheet_run, { kind: 'pickup', person_key: FINLEY, runner: 'Alex Sample', date: '2025-12-07', done_at: NOW });
		expect(await step('count', { signatures: 40 })).toEqual({ ok: false, why: 'Picked up on Sunday. Thank you.' });
	});

	test('mirror refuses every step', async () => {
		await moved(true, 'mirror');
		expect(await step('went', { went: 'yes' })).toEqual({ ok: false, why: 'Change it in the workbook.' });
		expect(await reportOf()).toBeUndefined();
	});

	test('no volunteer step writes a handoff, a Retriever or In field hands', async () => {
		await moved();
		await saveSheetPlan(db, orgId, DANA, [BOOKING], { has: 'have', sheets: 20, deliverTo: null, wantBy: null, pickupAt: null }, { now: NOW });
		const handoffs = (await scoped().select(schema.handoff)).length;
		await step('went', { went: 'yes' });
		await step('count', { signatures: 34, sheets: 6 });
		await step('place', { busy: 'some' });
		await step('places', { places: 'near the Sample library' });
		expect((await scoped().select(schema.handoff)).length).toBe(handoffs);
		expect(await bookingOf()).toMatchObject({ retriever: null, in_field_hands: null, validated: null });
		expect(await scoped().select(schema.sheet_write)).toEqual([]);
	});

	test('reportDue offers ended shifts for 14 days, oldest first', async () => {
		await moved();
		await finleyShift('app:b-13', '2025-11-23');
		await finleyShift('app:b-15', '2025-11-21');
		await finleyShift('app:b-later', SAT, '16:00', '18:00');
		await finleyShift('app:b-done', '2025-12-05');
		await saveReport(db, orgId, BY, 'app:b-done', 'went', { went: 'no' }, { now: NOW });
		await step('went', { went: 'yes' });
		const due = await reportDue(db, await group(), FINLEY, NOW);
		expect(due.map((d) => [d.bookingKey, d.started])).toEqual([
			['app:b-13', false],
			[BOOKING, true]
		]);
		expect(due[1].shift).toMatchObject({ key: SHIFT, date: SAT, where: 'Sample Farmers Market', start: '10:00', end: '12:00' });
		// A cancelled booking is not offered.
		await scoped().update(schema.booking, { state: 'cancelled' }, eq(schema.booking.source_key, 'app:b-13'));
		expect((await reportDue(db, await group(), FINLEY, NOW)).map((d) => d.bookingKey)).toEqual([BOOKING]);
	});
});

// ---- Synced: Casey's Thursday shift at Sample Library (row id4), 7:30 to 8:30 pm ----

const CASEY = 'email:casey@example.org';
const CASEY_THU = 'row:id4';
const CIRC = 'With circulator';
const SPOT = 'Sample Tenants Union';
/** Friday morning in New York, after Casey's Thursday evening shift. */
const FRI = new Date('2025-12-05T15:00:00Z');
const secs = (n: number) => new Date(FRI.getTime() + n * 1000);

/** A synced group where Casey's stack, named to a drop spot, claimed the open Sheet log row S0009. */
async function synced() {
	vi.spyOn(console, 'log').mockImplementation(() => {});
	db = await testDb();
	const wb = syncedWorkbook();
	const sh = wb['Sheet log'][0] as string[];
	wb['Sheet log'] = wb['Sheet log'].filter((r) => r[sh.indexOf('Circulator')] !== 'Casey Placeholder');
	wb['Sheet log'].push(sh.map((h) => (h === 'ID' ? 'S0009' : null)));
	orgId = await seededGroup(db, shown(wb, syncedCompute));
	await db.update(schema.org).set({ mode: 'synced', petition_on: true, drop_spots: [{ name: SPOT, taker: null }] }).where(eq(schema.org.id, orgId));
	const g = sheetsHolding(wb, syncedCompute);
	const setCell = (id: string, header: string, value: Cell) => {
		const grid = g.wb['Shifts'];
		const h = grid[0] as string[];
		grid.find((r) => r[h.indexOf('ID')] === id)![h.indexOf(header)] = value;
	};
	const cell = (id: string, header: string) => {
		const grid = g.wb['Shifts'];
		const h = grid[0] as string[];
		return grid.find((r) => r[h.indexOf('ID')] === id)?.[h.indexOf(header)];
	};
	const readAt = (at: Date) => runRead(db, orgId, at, g.fetch, { token });
	await saveSheetPlan(db, orgId, DANA, [CASEY_THU], { has: 'dropoff', sheets: 40, deliverTo: '300 Example St NE', wantBy: null, pickupAt: null }, { now: FRI, writer: g.writer });
	await markAssigned(db, orgId, DANA, CASEY_THU, { kind: 'spot', who: SPOT, day: '2025-12-03' }, { now: FRI, writer: g.writer });
	return { g, setCell, cell, readAt };
}

const caseyStep = (s: Parameters<typeof saveReport>[4], values: Parameters<typeof saveReport>[5], g: ReturnType<typeof sheetsHolding>, at = FRI) =>
	saveReport(db, orgId, `volunteer:${CASEY}`, CASEY_THU, s, values, { now: at, writer: g.writer });

const writesTo = async (sheetId: string) => (await scoped().select(schema.sheet_write)).filter((w) => w.sheet_id === sheetId);

describe('saving a report (synced)', () => {
	test('synced: the count is queued for With circulator and kept on the report', async () => {
		const { g, cell } = await synced();
		await caseyStep('went', { went: 'yes' }, g);
		expect(await caseyStep('count', { signatures: 34, sheets: 6 }, g)).toEqual({ ok: true, next: 'place' });
		expect(await reportOf(CASEY_THU)).toMatchObject({ signatures: 34, sheets: 6, w2_skipped: false });
		const own = await writesTo('id4');
		expect(own.map((w) => w.cells)).toEqual([{ [CIRC]: '34' }]);
		expect(cell('id4', CIRC)).toBe(34);
		// The booking's own Signatures cell is never written; the app's copy of With circulator follows the write.
		expect(await bookingOf(CASEY_THU)).toMatchObject({ signatures: null, with_circulator: 34 });
		const log = await writesTo('S0009');
		expect(log.some((w) => w.cells['Signatures reported'] === '34')).toBe(true);
	});

	test("synced: after a read the Petition figures still count Casey's 34", async () => {
		const { g, readAt } = await synced();
		const before = (await petitionState(db, await group(), FRI)).numbers.collected;
		await caseyStep('went', { went: 'yes' }, g);
		await caseyStep('count', { signatures: 34 }, g);
		expect(await readAt(secs(5))).toEqual({ ok: true });
		expect(await bookingOf(CASEY_THU)).toMatchObject({ signatures: null, with_circulator: 34 });
		expect((await petitionState(db, await group(), FRI)).numbers.collected).toBe(before + 34);
	});

	test("synced: Dennis's typed count wins and Signatures reported is skipped too", async () => {
		const { g, setCell, cell, readAt } = await synced();
		setCell('id4', CIRC, 30);
		expect(await readAt(secs(1))).toEqual({ ok: true });
		await caseyStep('went', { went: 'yes' }, g, secs(2));
		expect(await caseyStep('count', { signatures: 34 }, g, secs(2))).toMatchObject({ ok: true });
		expect(await reportOf(CASEY_THU)).toMatchObject({ signatures: 34, w2_skipped: true });
		expect(await writesTo('id4')).toEqual([]);
		expect(cell('id4', CIRC)).toBe(30);
		expect((await bookingOf(CASEY_THU)).with_circulator).toBe(30);
		expect((await writesTo('S0009')).some((w) => 'Signatures reported' in w.cells)).toBe(false);
	});

	test('synced: a count with no row ID to write skips Signatures reported too', async () => {
		const { g } = await synced();
		// A booking the app holds with no Shifts row ID: W2 cannot write it.
		await scoped().update(schema.booking, { source_key: 'app:casey-thu', sheet_id: null }, eq(schema.booking.source_key, CASEY_THU));
		await saveReport(db, orgId, `volunteer:${CASEY}`, 'app:casey-thu', 'went', { went: 'yes' }, { now: FRI, writer: g.writer });
		await saveReport(db, orgId, `volunteer:${CASEY}`, 'app:casey-thu', 'count', { signatures: 34 }, { now: FRI, writer: g.writer });
		expect(await reportOf('app:casey-thu')).toMatchObject({ signatures: 34, w2_skipped: true });
	});

	test('synced: no Status is written for a no-show, and the stack closes', async () => {
		const { g } = await synced();
		// Casey holds no sheets: no handoffs out and no giver named yet, so the report ends at once.
		await scoped().delete(schema.handoff, eq(schema.handoff.person_key, CASEY));
		await scoped().update(schema.sheet_plan, { assigned_at: null, giver_kind: null, giver: null }, eq(schema.sheet_plan.booking_key, CASEY_THU));
		expect(await holdsSheets(db, orgId, CASEY)).toBe(false);
		expect(await caseyStep('went', { went: 'no' }, g)).toMatchObject({ ok: true });
		expect((await bookingOf(CASEY_THU)).attendance).toBe('no-show');
		const [stack] = await scoped().select(schema.sheet_stack, eq(schema.sheet_stack.person_key, CASEY));
		expect(stack.closed_at).toEqual(FRI);
		expect(await writesTo('id4')).toEqual([]);
		expect((await scoped().select(schema.sheet_write)).some((w) => 'Status' in w.cells)).toBe(false);
	});
});
