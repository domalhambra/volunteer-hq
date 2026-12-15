import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, test, vi } from 'vitest';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { undo } from '../../src/lib/server/app/history';
import { collectList, homeNumbers, stillOut } from '../../src/lib/server/app/homeNumbers';
import { needsFor } from '../../src/lib/server/app/needs';
import { petitionState, planRun } from '../../src/lib/server/app/petition';
import { heldSheetsLine, holdsSheets, nameCollector, reportDue, reportNoteOf, saveBlank, saveReport, saveWayBack, sendReport, type Collector, type WayBack } from '../../src/lib/server/app/report';
import { newestOpenAsk } from '../../src/lib/server/app/moreSheets';
import { placeOf, wentElsewhere, type FollowUp } from '../../src/lib/schedule/followUp';
import { enterReport, reportFormFor } from '../../src/lib/server/app/reportEntry';
import { stopMove, stopNow } from '../../src/lib/server/app/pipeline';
import { markAssigned, saveSheetPlan } from '../../src/lib/server/app/sheetPlan';
import { queueOwnRow } from '../../src/lib/server/sync/outbox';
import { saveAfter } from '../../src/lib/server/app/after';
import { runRead } from '../../src/lib/server/mirror/run';
import { reportNext } from '../../src/lib/schedule/sheets';
import { returnPlanned } from '../../src/lib/schedule/custody';
import { wayBackPart } from '../../src/lib/schedule/sheets';
import { updatesFor } from '../../src/lib/server/app/updates';
import { sheetsOutFrom } from '../../src/lib/schedule/handoffs';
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
		// The ceiling every public count shares (re-check 4).
		expect(await step('count', { signatures: 10_001 })).toEqual({ ok: false, why: 'Type a number of signatures.' });
		expect(await step('count', { signatures: 3, sheets: 10_001 })).toEqual({ ok: false, why: 'Type a number of sheets.' });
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

	test('holdsSheets ignores a cancelled booking even when its stack is still open', async () => {
		await moved();
		await saveSheetPlan(db, orgId, DANA, [BOOKING], { has: 'have', sheets: null, deliverTo: null, wantBy: null, pickupAt: null }, { now: NOW });
		expect(await holdsSheets(db, orgId, FINLEY)).toBe(true);
		await scoped().update(schema.booking, { state: 'cancelled' }, eq(schema.booking.source_key, BOOKING));
		expect(await holdsSheets(db, orgId, FINLEY)).toBe(false);
	});

	test('heldSheetsLine describes handoffs, printing, assigned giver, or own sheets, and returns null for non-holders', async () => {
		await moved();
		expect(await heldSheetsLine(db, orgId, FINLEY)).toBeNull();

		// Own sheets plan -> volunteerSheetLine wording
		await saveSheetPlan(db, orgId, DANA, [BOOKING], { has: 'have', sheets: null, deliverTo: null, wantBy: null, pickupAt: null }, { now: NOW });
		expect(await heldSheetsLine(db, orgId, FINLEY)).toBe('You have your own petition sheets. Bring them to your shift, with a pen.');

		// Print own -> whatHappensNext('print') wording
		await db.update(schema.org).set({ print_own: true }).where(eq(schema.org.id, orgId));
		expect(await saveSheetPlan(db, orgId, DANA, [BOOKING], { has: 'print', sheets: null, deliverTo: null, wantBy: null, pickupAt: null }, { now: NOW })).toMatchObject({ ok: true });
		expect(await heldSheetsLine(db, orgId, FINLEY)).toBe('You print your own: bring them all back after, used or not.');

		// Assigned drop spot
		await db.update(schema.org).set({ drop_spots: [{ name: 'Office front desk', taker: null }] }).where(eq(schema.org.id, orgId));
		expect(await saveSheetPlan(db, orgId, DANA, [BOOKING], { has: 'pickup', sheets: 5, deliverTo: null, wantBy: null, pickupAt: 'Office front desk' }, { now: NOW })).toMatchObject({ ok: true });
		expect(await markAssigned(db, orgId, DANA, BOOKING, { kind: 'spot', who: 'Office front desk', day: '2026-12-15' }, { now: NOW })).toMatchObject({ ok: true });
		expect(await heldSheetsLine(db, orgId, FINLEY)).toBe('Sheets are ready at Office front desk (Tue, Dec 15).');

		// Assigned member
		await scoped().insert(schema.member, { email: DANA, name: 'Dana Organizer', role: 'organizer' });
		expect(await markAssigned(db, orgId, DANA, BOOKING, { kind: 'member', who: DANA, day: null }, { now: NOW })).toMatchObject({ ok: true });
		expect(await heldSheetsLine(db, orgId, FINLEY)).toBe('Dana is bringing you sheets.');

		// Delivery run via sheetsComing (moved group runner)
		expect(await heldSheetsLine(db, orgId, FINLEY, [{ giver: 'Blake', notCome: false }])).toBe('Blake is bringing you sheets.');

		// Handoffs out (5 sheets -> plural; 1 sheet -> singular)
		await scoped().insert(schema.handoff, { source_key: 'h-drop-5', source_row: 0, person_key: FINLEY, date: '2026-12-15', what_happened: 'Blank sheets delivered', sheets: 5 });
		expect(await heldSheetsLine(db, orgId, FINLEY)).toBe('You have 5 sheets from Tue, Dec 15.');
		await scoped().insert(schema.handoff, { source_key: 'h-back-4', source_row: 0, person_key: FINLEY, date: '2026-12-16', what_happened: 'Filled sheets picked up', sheets: 4 });
		expect(await heldSheetsLine(db, orgId, FINLEY)).toBe('You have 1 sheet from Tue, Dec 15.');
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

	test("a runner's stock coming back is not a receipt that locks their own report (C3, PF11)", async () => {
		await moved();
		await step('went', { went: 'yes' });
		// Finley runs sheets too: stock returned to the keeper the day after the shift is a stock row, not Finley's signatures.
		await scoped().insert(schema.handoff, { source_key: 'app:h-stock-back', source_row: 0, person_key: FINLEY, runner_key: FINLEY, date: '2025-12-07', what_happened: 'Filled sheets turned in', sheets: 20 });
		expect(await step('count', { signatures: 40 })).toEqual({ ok: true, next: expect.any(String) });
	});

	test('a volunteer cannot report before the shift ends; an organizer may', async () => {
		await moved();
		/** Saturday, 11 am in New York: the 10 am to noon shift is under way. */
		const during = new Date('2025-12-06T16:00:00Z');
		expect(await step('went', { went: 'no' }, BOOKING, { now: during })).toEqual({ ok: false, why: 'You can tell us how it went once the shift is over.' });
		expect(await reportOf()).toBeUndefined();
		expect((await bookingOf()).attendance).toBeNull();
		expect(await saveReport(db, orgId, DANA, BOOKING, 'went', { went: 'yes' }, { now: during })).toMatchObject({ ok: true });
	});

	test('changing Yes, 30 to No clears the counts the report put on the booking', async () => {
		await moved();
		await step('went', { went: 'yes' });
		await step('count', { signatures: 30 });
		expect(await bookingOf()).toMatchObject({ signatures: 30, with_circulator: 30 });
		const before = await homeNumbers(db, await group(), NOW);
		expect(await step('went', { went: 'no' })).toMatchObject({ ok: true });
		expect(await bookingOf()).toMatchObject({ attendance: 'no-show', signatures: null, with_circulator: null });
		expect(before.total - (await homeNumbers(db, await group(), NOW)).total).toBe(30);
		// The report's own count goes too, so the Petition stops counting it.
		expect(await reportOf()).toMatchObject({ went: 'no', signatures: null, sheets: null });
	});

	test('a No leaves counts the report did not set', async () => {
		await moved();
		await scoped().update(schema.booking, { signatures: 12, with_circulator: 12 }, eq(schema.booking.source_key, BOOKING));
		await step('went', { went: 'no' });
		expect(await bookingOf()).toMatchObject({ signatures: 12, with_circulator: 12 });
	});

	test('an entered report refused part way saves nothing', async () => {
		await moved();
		const form = new FormData();
		for (const [k, v] of Object.entries({ booking: BOOKING, went: 'yes', signatures: '30', way: 'dropoff:Nowhere Sample' })) form.set(k, v);
		expect(await enterReport(db, await group(), DANA, FINLEY, form)).toEqual({ ok: false, why: 'Choose where you will drop them.' });
		expect(await reportOf()).toBeUndefined();
		expect(await bookingOf()).toMatchObject({ attendance: null, signatures: null, with_circulator: null });
		expect(await scoped().select(schema.change)).toEqual([]);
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
		// Custody moved: the report is read only, so it is not offered (D1).
		await scoped().update(schema.booking, { retriever: 'Alex Sample' }, eq(schema.booking.source_key, BOOKING));
		expect(await reportDue(db, await group(), FINLEY, NOW)).toEqual([]);
	});

	test('reportDue and Send with no end time wait 3 hours after start on the same day', async () => {
		await moved();
		await finleyShift('app:b-noend', SAT, '10:00', '');
		// 12:59 pm in New York (EST, UTC-5 = 17:59Z) is 2h59m after 10 am: not due yet.
		const before = new Date('2025-12-06T17:59:00Z');
		expect((await reportDue(db, await group(), FINLEY, before)).map((d) => d.bookingKey)).toEqual([BOOKING]);
		expect(await sendReport(db, await group(), FINLEY, 'app:b-noend', { went: 'yes', signatures: 10, back: 'bring', blank: null, place: 'good', time: null, note: null }, before)).toEqual({
			ok: false,
			why: 'You can tell us how it went once the shift is over.'
		});
		// 1:00 pm in New York (18:00Z) is 3 hours after start: due and accepted.
		const after = new Date('2025-12-06T18:00:00Z');
		expect((await reportDue(db, await group(), FINLEY, after)).map((d) => d.bookingKey)).toEqual([BOOKING, 'app:b-noend']);
		expect(await sendReport(db, await group(), FINLEY, 'app:b-noend', { went: 'yes', signatures: 10, back: 'bring', blank: null, place: 'good', time: null, note: null }, after)).toEqual({
			ok: true,
			next: 'thanks'
		});
	});
});

describe("the organizer's report form: the pickup box (B5, 2026-12-12)", () => {
	test('starts from the address on file in the app\'s format, with no stray comma for a blank part', async () => {
		await moved();
		const box = async () => (await reportFormFor(db, await group(), FINLEY, BOOKING))!.values.pickupWhere;
		await scoped().update(schema.person, { home_address: '100 Example St NW, Washington, DC', unit: '800', zip: '20009' }, eq(schema.person.source_key, FINLEY));
		expect(await box()).toBe('100 Example St NW, Unit 800, Washington, DC 20009');
		// No ZIP and no unit: nothing dangles after DC.
		await scoped().update(schema.person, { unit: null, zip: null }, eq(schema.person.source_key, FINLEY));
		expect(await box()).toBe('100 Example St NW, Washington, DC');
		// No street: an empty box.
		await scoped().update(schema.person, { home_address: null, unit: '800', zip: '20009' }, eq(schema.person.source_key, FINLEY));
		expect(await box()).toBe('');
	});
});

describe('the fresh start for reports (B16, 2026-12-12)', () => {
	test('reportDue offers no shift dated before 11 December 2026, once that day has come', async () => {
		await moved();
		await finleyShift('app:b-dec9', '2026-12-09');
		await finleyShift('app:b-dec10', '2026-12-10', '18:00', '20:00');
		await finleyShift('app:b-dec11', '2026-12-11');
		await finleyShift('app:b-dec12', '2026-12-12');
		// Saturday 12 December 2026, 3 pm in New York: every one of them has ended.
		const dec12 = new Date('2026-12-12T20:00:00Z');
		expect((await reportDue(db, await group(), FINLEY, dec12)).map((d) => d.bookingKey)).toEqual(['app:b-dec11', 'app:b-dec12']);
		// The day before the fresh start, the old shifts were still asked about, as they were then.
		const dec10 = new Date('2026-12-11T03:00:00Z');
		expect((await reportDue(db, await group(), FINLEY, dec10)).map((d) => d.bookingKey)).toEqual(['app:b-dec9', 'app:b-dec10']);
		// The report itself still opens and saves from a link already sent.
		expect(await sendReport(db, await group(), FINLEY, 'app:b-dec9', { went: 'yes', signatures: 4, back: 'bring', blank: null, place: 'good', time: null, note: null }, dec12)).toEqual({
			ok: true,
			next: 'thanks'
		});
	});
});

// ---- Synced: Casey's Thursday shift at Sample Library (row id4), 7:30 to 8:30 pm ----

const CASEY = 'email:casey@example.org';
const CASEY_THU = 'row:id4';
/** What the app writes since the pipeline restructure (With circulator before 2026-12-08). */
const SR = 'Signatures reported';
const CIRC = SR;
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
	test('synced: the count is queued for Signatures reported and kept on the report', async () => {
		const { g, cell } = await synced();
		await caseyStep('went', { went: 'yes' }, g);
		expect(await caseyStep('count', { signatures: 34, sheets: 6 }, g)).toEqual({ ok: true, next: 'place' });
		expect(await reportOf(CASEY_THU)).toMatchObject({ signatures: 34, sheets: 6, w2_skipped: false });
		const own = await writesTo('id4');
		expect(own.map((w) => w.cells)).toEqual([{ [SR]: '34' }]);
		expect(cell('id4', CIRC)).toBe(34);
		// The booking's own Signatures cell is never written; the app's copy of Signatures reported follows the write.
		expect(await bookingOf(CASEY_THU)).toMatchObject({ signatures: null, with_circulator: 34 });
		// The Sheet log row is never given the count since 2026-12-08: the workbook sums Shifts by Stack ID.
		const log = await writesTo('S0009');
		expect(log.some((w) => 'Signatures reported' in w.cells)).toBe(false);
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

// ---- The way back and the blank sheets (Task 9a) ----

const DANA_ORGANIZER = 'Dana Organizer';
const back = (w: Partial<WayBack>, key = BOOKING) =>
	saveWayBack(db, orgId, BY, key, { how: 'unsure', where: null, when: null, whoKey: null, laterBooking: null, ...w }, { now: NOW });
const blankStep = (a: Parameters<typeof saveBlank>[4], w?: WayBack, key = BOOKING) => saveBlank(db, orgId, BY, key, a, w, { now: NOW });

/** Finley went, counted 34 and skipped the place: the way back is next. */
async function counted() {
	await step('went', { went: 'yes' });
	await step('count', { signatures: 34 });
	expect(await step('place')).toEqual({ ok: true, next: 'back' });
}

const planned = (r: Awaited<ReturnType<typeof reportOf>>, memberId: string) =>
	returnPlanned({
		how: r.return_how,
		where: r.return_where,
		when: r.return_when,
		keptForDay: null,
		run: null,
		spotTaker: null,
		collector: r.return_where,
		handoverToMember: r.return_how === 'handover' && r.return_who_key === memberId,
		workbookCollector: null
	}).planned;

describe('the way back (moved)', () => {
	test('a pickup way back needs an address', async () => {
		await moved();
		await scoped().update(schema.person, { home_address: null }, eq(schema.person.source_key, FINLEY));
		await counted();
		expect(await back({ how: 'pickup' })).toEqual({ ok: false, why: 'We need an address to come to.' });
		expect((await reportOf()).return_how).toBeNull();
		expect(await back({ how: 'pickup', where: ' 5 Example Ave ' })).toEqual({ ok: true, next: 'thanks' });
		expect(await reportOf()).toMatchObject({ return_how: 'pickup', return_where: '5 Example Ave' });

		// With an address on People, a pickup with no address takes it, in the format volunteers read
		// everywhere: unit labelled, ZIP after DC (Dennis, 2026-12-12).
		await moved();
		await scoped().update(schema.person, { home_address: '12 Sample St NE, Washington, DC', unit: '4', zip: '20002' }, eq(schema.person.source_key, FINLEY));
		await counted();
		expect(await back({ how: 'pickup', when: 'after 5 pm' })).toEqual({ ok: true, next: 'thanks' });
		expect(await reportOf()).toMatchObject({ return_how: 'pickup', return_where: '12 Sample St NE, Unit 4, Washington, DC 20002', return_when: 'after 5 pm' });
	}, 20_000);

	test('a member chosen from the list is a collector at once; a typed name is not', async () => {
		await moved();
		const [m] = await scoped().insert(schema.member, { email: DANA, name: DANA_ORGANIZER, role: 'organizer' });
		await counted();
		expect(await back({ how: 'handover', whoKey: m.id })).toEqual({ ok: true, next: 'thanks' });
		const toMember = await reportOf();
		expect(toMember).toMatchObject({ return_how: 'handover', return_who_key: m.id, return_where: DANA_ORGANIZER });
		expect(planned(toMember, m.id)).toBe(true);

		expect(await back({ how: 'handover', where: 'Casey Placeholder' })).toEqual({ ok: true, next: 'thanks' });
		const typed = await reportOf();
		expect(typed).toMatchObject({ return_how: 'handover', return_who_key: null, return_where: 'Casey Placeholder' });
		expect(planned(typed, m.id)).toBe(false);

		// A person on People with no name: the raw key is never shown as the name.
		await scoped().insert(schema.person, { source_key: 'email:nameless@example.org', source_row: 0, name: null });
		expect(await back({ how: 'handover', whoKey: 'email:nameless@example.org' })).toEqual({ ok: true, next: 'thanks' });
		expect(await reportOf()).toMatchObject({ return_who_key: 'email:nameless@example.org', return_where: null });

		// A key that is nobody's is refused; a handover names someone.
		expect(await back({ how: 'handover', whoKey: 'not-a-member' })).toEqual({ ok: false, why: 'Choose who has them.' });
		expect(await back({ how: 'handover' })).toEqual({ ok: false, why: 'Type who has them.' });
	});

	test('keep for a later shift needs a later booking', async () => {
		await moved();
		await finleyShift('app:b-early', '2025-12-01');
		await counted();
		const later = 'Choose a later shift of yours.';
		expect(await back({ how: 'keep' })).toEqual({ ok: false, why: later });
		expect(await back({ how: 'keep', laterBooking: 'app:b-early' })).toEqual({ ok: false, why: later });
		await finleyShift('app:b-tue', '2025-12-09');
		await scoped().insert(schema.booking, { source_key: 'app:avery-tue', source_row: 0, person_key: 'email:avery@example.org', shift_key: 'app:b-tue-shift', state: 'booked' });
		expect(await back({ how: 'keep', laterBooking: 'app:avery-tue' })).toEqual({ ok: false, why: later });
		expect(await back({ how: 'keep', laterBooking: 'app:b-tue' })).toEqual({ ok: true, next: 'thanks' });
		expect(await reportOf()).toMatchObject({ return_how: 'keep', return_where: 'app:b-tue', return_who_key: null });

		// A shift later the same day counts; one earlier the same day does not.
		await finleyShift('app:b-morning', SAT, '08:00', '09:00');
		expect(await back({ how: 'keep', laterBooking: 'app:b-morning' })).toEqual({ ok: false, why: later });
		await finleyShift('app:b-evening', SAT, '16:00', '18:00');
		expect(await back({ how: 'keep', laterBooking: 'app:b-evening' })).toEqual({ ok: true, next: 'thanks' });
		expect((await reportOf()).return_where).toBe('app:b-evening');
		// A booking with no shift row is not later.
		await scoped().insert(schema.booking, { source_key: 'app:b-noshift', source_row: 0, person_key: FINLEY, shift_key: 'app:no-such-shift', state: 'booked' });
		expect(await back({ how: 'keep', laterBooking: 'app:b-noshift' })).toEqual({ ok: false, why: later });
	});

	test('moved: a pickup way back makes one open pickup run', async () => {
		await moved();
		await counted();
		await back({ how: 'pickup', when: 'after 5 pm' });
		await back({ how: 'pickup', when: 'Sunday morning' });
		const runs = await scoped().select(schema.sheet_run);
		expect(runs).toHaveLength(1);
		// Dated the report's day; the organizer sets the real day when naming the runner (PF15).
		expect(runs[0]).toMatchObject({ kind: 'pickup', person_key: FINLEY, runner: null, date: SAT, where_text: '12 Sample St NE, Sunday morning', done_at: null });
		// Another way back makes no run.
		await moved();
		await counted();
		await back({ how: 'unsure' });
		expect(await scoped().select(schema.sheet_run)).toEqual([]);
	}, 20_000);

	test('changing the way back from pickup leaves no live open run', async () => {
		await moved();
		await counted();
		await back({ how: 'pickup', when: 'after 5 pm' });
		// While the pickup stands, the Petition page lists it as open.
		expect((await petitionState(db, await group(), NOW)).runs.filter((r) => r.person_key === FINLEY)).toHaveLength(1);
		expect(await back({ how: 'unsure' })).toMatchObject({ ok: true });
		const live = (await scoped().select(schema.sheet_run)).filter((r) => r.runner === null && r.done_at === null && r.flag === null);
		expect(live).toEqual([]);
		// Flagged as a cancelled run is, not deleted (S11).
		const [stale] = await scoped().select(schema.sheet_run);
		expect(stale.flag).toBe('cancelled');
		// The Petition page lists no open pickup for Finley, and the run cannot be filled.
		const state = await petitionState(db, await group(), NOW);
		expect(state.runs.filter((r) => r.person_key === FINLEY)).toEqual([]);
		expect(state.late.filter((r) => r.person_key === FINLEY)).toEqual([]);
		const fill = { kind: 'pickup' as const, personKey: FINLEY, runner: 'Alex Sample', runnerKey: null, date: '2025-12-07', where: null, sheets: null, runnerKnows: false, runId: stale.id };
		expect(await planRun(db, orgId, DANA, fill)).toBeNull();
		expect((await scoped().select(schema.sheet_run, eq(schema.sheet_run.id, stale.id)))[0].runner).toBeNull();
		// A pickup again makes a new live run.
		await back({ how: 'pickup', when: 'Sunday' });
		const runs = await scoped().select(schema.sheet_run);
		expect(runs.filter((r) => r.flag === null).map((r) => r.where_text)).toEqual(['12 Sample St NE, Sunday']);
	});

	test('the last step of a report finishes it, whichever step that is', async () => {
		await moved();
		await counted();
		expect((await reportOf()).finished_at).toBeNull();
		expect(await scoped().select(schema.change)).toEqual([]);
		await back({ how: 'pickup' });
		expect((await reportOf()).finished_at).toEqual(NOW);
		expect((await bookingOf()).after_done).toBe(true);
		expect((await scoped().select(schema.change)).map((l) => l.words)).toEqual(['Finley reported 34 signatures from Sample Farmers Market.']);
		// A change after the finish writes no second line.
		await back({ how: 'unsure' });
		expect(await scoped().select(schema.change)).toHaveLength(1);

		// The blank sheets question last.
		await moved();
		await saveSheetPlan(db, orgId, DANA, [BOOKING], { has: 'have', sheets: 20, deliverTo: null, wantBy: null, pickupAt: null }, { now: NOW });
		const before = (await scoped().select(schema.change)).length;
		expect(await step('went', { went: 'no' })).toEqual({ ok: true, next: 'blank' });
		expect(await blankStep('keep')).toEqual({ ok: true, next: 'thanks' });
		expect(await reportOf()).toMatchObject({ return_how: 'keep', finished_at: NOW });
		expect((await bookingOf()).after_done).toBe(true);
		const after = await scoped().select(schema.change);
		expect(after).toHaveLength(before + 1);
		expect(after.some((l) => l.words === 'Finley reported not going to Sample Farmers Market.')).toBe(true);
	}, 20_000);

	test('got none and giving the blank sheets back makes a blank return', async () => {
		await moved();
		await saveSheetPlan(db, orgId, DANA, [BOOKING], { has: 'have', sheets: 20, deliverTo: null, wantBy: null, pickupAt: null }, { now: NOW });
		const handoffs = (await scoped().select(schema.handoff)).length;
		await step('went', { went: 'yes' });
		await step('none');
		expect(await step('place')).toEqual({ ok: true, next: 'blank' });
		// "Yes, and I'll give them back" leads to the way-back rows.
		expect(await blankStep('give-back')).toEqual({ ok: true, next: 'back' });
		expect(await reportOf()).toMatchObject({ return_how: null, finished_at: null });
		expect(await back({ how: 'pickup', when: 'Monday' })).toEqual({ ok: true, next: 'thanks' });
		expect(await reportOf()).toMatchObject({ signatures: 0, return_how: 'pickup', return_where: '12 Sample St NE', return_when: 'Monday', finished_at: NOW });
		// A volunteer's word is never a handoff (P1).
		expect((await scoped().select(schema.handoff)).length).toBe(handoffs);

		// Or with the way back in the same post.
		await moved();
		await saveSheetPlan(db, orgId, DANA, [BOOKING], { has: 'have', sheets: 20, deliverTo: null, wantBy: null, pickupAt: null }, { now: NOW });
		await step('went', { went: 'no' });
		// Giving them back is not keeping them.
		const kept: WayBack = { how: 'keep', where: null, when: null, whoKey: null, laterBooking: null };
		expect(await blankStep('give-back', kept)).toEqual({ ok: false, why: 'Choose how the sheets get back.' });
		const w: WayBack = { how: 'pickup', where: null, when: 'Monday', whoKey: null, laterBooking: null };
		expect(await blankStep('give-back', w)).toEqual({ ok: true, next: 'thanks' });
		expect(await reportOf()).toMatchObject({ return_how: 'pickup', return_where: '12 Sample St NE', finished_at: NOW });
	}, 20_000);

	test('says none while the record shows 40 out raises the mismatch', async () => {
		await moved();
		await scoped().insert(schema.handoff, { source_key: 'app:h-out', source_row: 0, person_key: FINLEY, date: '2025-12-01', what_happened: 'Blank sheets delivered', sheets: 40 });
		expect(await holdsSheets(db, orgId, FINLEY)).toBe(true);
		expect(await step('went', { went: 'no' })).toEqual({ ok: true, next: 'blank' });
		expect(await blankStep('none')).toEqual({ ok: true, next: 'thanks' });
		expect(await reportOf()).toMatchObject({ return_how: 'none', return_where: null, finished_at: NOW });
		// The record still shows 40 out: the volunteer's word changes no handoff (P1), so the two disagree.
		const handoffs = await scoped().select(schema.handoff, eq(schema.handoff.person_key, FINLEY));
		expect(handoffs).toHaveLength(1);
		expect(sheetsOutFrom(handoffs)).toBe(40);
		expect(await holdsSheets(db, orgId, FINLEY)).toBe(true);
	});

	test('the blank sheets question is for a report with no signatures', async () => {
		await moved();
		await counted();
		expect(await blankStep('none')).toEqual({ ok: false, why: 'Tell us how the signed sheets get back.' });
		expect((await reportOf()).return_how).toBeNull();
	});

	test('the way back is refused before the first answer, for another volunteer and once custody moved', async () => {
		await moved();
		expect(await back({ how: 'unsure' })).toEqual({ ok: false, why: 'Answer the first question first.' });
		await scoped().insert(schema.booking, { source_key: 'app:avery-sat', source_row: 0, person_key: 'email:avery@example.org', shift_key: SHIFT, state: 'booked' });
		expect(await back({ how: 'unsure' }, 'app:avery-sat')).toEqual({ ok: false, why: 'That shift is not yours.' });
		expect(await blankStep('none', undefined, 'app:avery-sat')).toEqual({ ok: false, why: 'That shift is not yours.' });
		await counted();
		await scoped().update(schema.booking, { retriever: 'Alex Sample' }, eq(schema.booking.source_key, BOOKING));
		expect(await back({ how: 'unsure' })).toEqual({ ok: false, why: 'Picked up. Thank you.' });
		await scoped().update(schema.booking, { retriever: null, state: 'cancelled' }, eq(schema.booking.source_key, BOOKING));
		expect(await back({ how: 'unsure' })).toEqual({ ok: false, why: 'That shift is not one of the bookings on your list.' });
	});
});

describe('the way back (synced)', () => {
	const caseyBack = (w: WayBack, g: ReturnType<typeof sheetsHolding>) =>
		saveWayBack(db, orgId, `volunteer:${CASEY}`, CASEY_THU, w, { now: FRI, writer: g.writer });

	test('synced: a drop spot with a keeper writes the collector cells with no press', async () => {
		const { g } = await synced();
		await scoped().insert(schema.member, { email: DANA, name: DANA_ORGANIZER, role: 'organizer' });
		await db.update(schema.org).set({ drop_spots: [{ name: SPOT, taker: DANA }] }).where(eq(schema.org.id, orgId));
		await caseyStep('went', { went: 'yes' }, g);
		await caseyStep('count', { signatures: 34 }, g);
		await caseyStep('place', {}, g);
		const w: WayBack = { how: 'dropoff', where: SPOT.toLowerCase(), when: 'Friday', whoKey: null, laterBooking: null };
		expect(await caseyBack(w, g)).toEqual({ ok: true, next: 'thanks' });
		expect(await reportOf(CASEY_THU)).toMatchObject({ return_how: 'dropoff', return_where: SPOT, return_when: 'Friday' });
		const log = g.wb['Sheet log'];
		const h = log[0] as string[];
		const row = log.find((r) => r[h.indexOf('ID')] === 'S0009')!;
		expect(row[h.indexOf('Who collects')]).toBe('Volunteer drops off');
		expect(row[h.indexOf('Collect at')]).toBe(SPOT);
		// Petition Keeper is the workbook's now (2026-12-08): the app leaves it.
		expect(row[h.indexOf('Petition Keeper')] ?? null).toBeNull();
		// No run in a synced group: the workbook holds the plan.
		expect(await scoped().select(schema.sheet_run)).toEqual([]);
	});

	test("synced: a drop spot is one of the group's", async () => {
		const { g } = await synced();
		await caseyStep('went', { went: 'yes' }, g);
		await caseyStep('count', { signatures: 34 }, g);
		const w: WayBack = { how: 'dropoff', where: 'Somewhere Else', when: null, whoKey: null, laterBooking: null };
		expect(await caseyBack(w, g)).toEqual({ ok: false, why: 'Choose where you will drop them.' });
	});
});

// ---- Naming who collects the signed sheets (Task 12g, G24, S10) ----

describe('naming the collector', () => {
	const ALEX = 'email:alex@example.org';
	const CASEY_ADDRESS = '300 Example St NE';
	const filledCell = (v: string | undefined) => (v ?? '').trim() !== '';
	const collect = (c: Partial<Collector>, key = CASEY_THU, g?: ReturnType<typeof sheetsHolding>, at = FRI) =>
		nameCollector(db, orgId, DANA, key, { who: '', whoKind: 'member', where: null, day: null, when: null, ...c }, { now: at, writer: g?.writer });
	const planOf = async (key = CASEY_THU) => (await scoped().select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, key)))[0];
	/** Stop 6 as the Pipeline reads it (9.1, S10): the report's way back, the plan's collector and day. */
	const stop6 = async (key = CASEY_THU) => {
		const r = await reportOf(key);
		const p = await planOf(key);
		return returnPlanned({
			how: r.return_how,
			where: r.return_where ?? p?.return_where ?? null,
			when: r.return_when ?? p?.collect_on ?? null,
			keptForDay: null,
			run: null,
			spotTaker: null,
			collector: p?.collector ?? null,
			handoverToMember: false,
			workbookCollector: null
		});
	};
	const logRow = (g: ReturnType<typeof sheetsHolding>) => {
		const log = g.wb['Sheet log'];
		const h = log[0] as string[];
		const row = log.find((r) => r[h.indexOf('ID')] === 'S0009')!;
		return (header: string) => row[h.indexOf(header)];
	};

	/** Casey reported 34 signatures and asked for a pickup at home. */
	async function caseyPickup(when: string | null = 'after 5 pm') {
		const s = await synced();
		await scoped().insert(schema.member, { email: DANA, name: DANA_ORGANIZER, role: 'organizer' });
		await caseyStep('went', { went: 'yes' }, s.g);
		await caseyStep('count', { signatures: 34 }, s.g);
		await caseyStep('place', {}, s.g);
		const w: WayBack = { how: 'pickup', where: CASEY_ADDRESS, when, whoKey: null, laterBooking: null };
		expect(await saveWayBack(db, orgId, `volunteer:${CASEY}`, CASEY_THU, w, { now: FRI, writer: s.g.writer })).toMatchObject({ ok: true });
		return s;
	}

	test('synced: Name who picks up moves the person to stop 6 and writes Who picks up, Pick up at and Due back', async () => {
		const { g } = await caseyPickup();
		expect(await stop6()).toEqual({ planned: false, gap: 'Nobody to pick up yet' });
		const done = await collect({ who: DANA, whoKind: 'member', day: '2025-12-08' }, CASEY_THU, g);
		expect(done).toMatchObject({ ok: true, words: 'Saved. Dana Organizer picks up from Casey on Dec 8.' });
		expect(await planOf()).toMatchObject({ collector: DANA, collect_on: '2025-12-08', return_how: 'pickup', return_where: CASEY_ADDRESS });
		expect(await stop6()).toEqual({ planned: true, gap: null });
		const cell = logRow(g);
		expect(cell('Who collects')).toBe(DANA_ORGANIZER);
		expect(cell('Collect at')).toBe(CASEY_ADDRESS);
		expect((await writesTo('S0009')).some((w) => w.cells['Collection scheduled'] === '2025-12-08')).toBe(true);
		// Never a receipt: no Retriever, no handoff (P1).
		expect((await bookingOf(CASEY_THU)).retriever).toBeFalsy();
		expect((await scoped().select(schema.handoff, eq(schema.handoff.person_key, CASEY))).some((h) => h.date >= '2025-12-05')).toBe(false);
		// A typed name and a runner are collectors too; a stranger is refused.
		await scoped().insert(schema.person, { source_key: ALEX, source_row: 0, name: 'Alex Sample', can_run_sheets: true });
		expect(await collect({ who: ALEX, whoKind: 'runner', day: '2025-12-09' }, CASEY_THU, g)).toMatchObject({ ok: true });
		expect(logRow(g)('Who collects')).toBe('Alex Sample');
		expect(await collect({ who: 'Morgan Fixture', whoKind: 'name' }, CASEY_THU, g)).toMatchObject({ ok: true });
		expect(logRow(g)('Who collects')).toBe('Morgan Fixture');
		expect(await collect({ who: 'nobody@example.org', whoKind: 'member' }, CASEY_THU, g)).toEqual({ ok: false, why: 'That member is not on your team.' });
		expect(await collect({ who: CASEY, whoKind: 'runner' }, CASEY_THU, g)).toEqual({ ok: false, why: 'That person is not marked "Can deliver and pick up petition sheets".' });
		expect(await collect({}, CASEY_THU, g)).toEqual({ ok: false, why: "Choose who collects Casey's sheets." });
	}, 20_000);

	test("synced: Add the time sets the way back's time with no Due back", async () => {
		const { g } = await caseyPickup(null);
		await collect({ who: DANA, whoKind: 'member' }, CASEY_THU, g);
		expect(await stop6()).toEqual({ planned: false, gap: 'Said pickup, no time set' });
		const done = await collect({ when: 'Saturday after 5 pm' }, CASEY_THU, g);
		expect(done).toMatchObject({ ok: true, words: 'Saved. Way back for Casey P.: Saturday after 5 pm.' });
		expect((await reportOf(CASEY_THU)).return_when).toBe('Saturday after 5 pm');
		expect((await planOf()).collect_on).toBeNull();
		expect(await stop6()).toEqual({ planned: true, gap: null });
		expect((await writesTo('S0009')).some((w) => filledCell(w.cells['Collection scheduled']))).toBe(false);
		// Undo takes the time back off.
		expect(await undo(db, orgId, (done as { change: string }).change, DANA)).toMatchObject({ ok: true });
		expect((await reportOf(CASEY_THU)).return_when).toBeNull();
	}, 20_000);

	test('naming the collector sets it on every plan of the stack', async () => {
		await moved();
		await scoped().insert(schema.member, { email: DANA, name: DANA_ORGANIZER, role: 'organizer' });
		await finleyShift('app:booking-finley-sun', '2025-12-07');
		const answer = { has: 'have' as const, sheets: 10, deliverTo: null, wantBy: null, pickupAt: null };
		expect(await saveSheetPlan(db, orgId, DANA, [BOOKING, 'app:booking-finley-sun'], answer, { now: NOW })).toMatchObject({ ok: true });
		// Sunday's plan keeps its own way back: a drop-off at the office.
		await scoped().update(schema.sheet_plan, { return_how: 'dropoff', return_where: 'office front desk' }, eq(schema.sheet_plan.booking_key, 'app:booking-finley-sun'));
		await counted();
		await back({ how: 'pickup', when: 'after 5 pm' });
		const done = await nameCollector(db, orgId, DANA, BOOKING, { who: DANA, whoKind: 'member', where: null, day: '2025-12-08', when: null }, { now: NOW });
		expect(done).toMatchObject({ ok: true });
		const plans = await scoped().select(schema.sheet_plan);
		expect(plans).toHaveLength(2);
		expect(new Set(plans.map((p) => p.stack_id)).size).toBe(1);
		for (const p of plans) expect(p).toMatchObject({ collector: DANA, collect_on: '2025-12-08' });
		// Only the named booking's plan follows the report's way back.
		expect(plans.find((p) => p.booking_key === BOOKING)).toMatchObject({ return_how: 'pickup' });
		expect(plans.find((p) => p.booking_key === 'app:booking-finley-sun')).toMatchObject({ return_how: 'dropoff', return_where: 'office front desk' });
		// One save, one batch: one Undo clears it on both (PF9).
		const lines = (await scoped().select(schema.change)).filter((l) => l.table_name === 'sheet_plan' && l.words.includes('picks up'));
		expect(lines).toHaveLength(2);
		expect(new Set(lines.map((l) => l.batch)).size).toBe(1);
		// The named booking's plan is set last, so the Sheet log's newest collector is its (PF30).
		const named = plans.find((p) => p.booking_key === BOOKING)!;
		expect([...lines].sort((a, b) => a.at.getTime() - b.at.getTime()).at(-1)!.record_key).toBe(named.id);
		expect(await undo(db, orgId, (done as { change: string }).change, DANA)).toMatchObject({ ok: true });
		for (const p of await scoped().select(schema.sheet_plan)) expect(p).toMatchObject({ collector: null, collect_on: null });
	});

	test('synced: no press writes Delivered on, Picked up on or Keeper received on', async () => {
		const { g } = await caseyPickup(null);
		await collect({ who: DANA, whoKind: 'member', day: '2025-12-08' }, CASEY_THU, g);
		await collect({ when: 'after 5 pm' }, CASEY_THU, g);
		const all = await scoped().select(schema.sheet_write);
		expect(all.length).toBeGreaterThan(0);
		for (const h of ['Delivered on', 'Collected on', 'Keeper received on', 'Signatures counted', 'Status', 'ID']) {
			expect(all.some((w) => h in w.cells)).toBe(false);
		}
		// The Shifts row gets only With circulator: no Retriever, no stage.
		expect((await writesTo('id4')).map((w) => Object.keys(w.cells))).toEqual([[SR]]);
	}, 20_000);

	test("synced: Dennis's different count is a count-differs item", async () => {
		const { g, setCell, readAt } = await synced();
		setCell('id4', CIRC, 30);
		expect(await readAt(secs(1))).toEqual({ ok: true });
		await caseyStep('went', { went: 'yes' }, g, secs(2));
		await caseyStep('count', { signatures: 34 }, g, secs(2));
		const items = (await needsFor(db, await group(), FRI)).items;
		const item = items.find((i) => i.id === `count-differs:${CASEY_THU}`);
		expect(item).toMatchObject({ kind: 'collect', words: 'Two counts for Casey on Thursday: 30 in the workbook, 34 from Casey.' });
		expect(item!.actions.map((a) => a.label)).toEqual(['See it on the workbook']);
		// The same count: no item.
		setCell('id4', CIRC, 34);
		expect(await readAt(secs(5))).toEqual({ ok: true });
		expect((await needsFor(db, await group(), FRI)).items.some((i) => i.id.startsWith('count-differs:'))).toBe(false);
	}, 20_000);

	test('synced: a count with no row ID is the words to type in With circulator', async () => {
		const { g } = await synced();
		await scoped().update(schema.booking, { source_key: 'app:casey-thu', sheet_id: null }, eq(schema.booking.source_key, CASEY_THU));
		await scoped().update(schema.sheet_plan, { booking_key: 'app:casey-thu' }, eq(schema.sheet_plan.booking_key, CASEY_THU));
		await saveReport(db, orgId, `volunteer:${CASEY}`, 'app:casey-thu', 'went', { went: 'yes' }, { now: FRI, writer: g.writer });
		await saveReport(db, orgId, `volunteer:${CASEY}`, 'app:casey-thu', 'count', { signatures: 34 }, { now: FRI, writer: g.writer });
		const out = await stillOut(db, orgId, '2025-12-05', 10);
		// Not in the workbook's count, so not among the shifts the Home tab counts.
		expect(out.shifts.some((o) => o.bookingKey === 'app:casey-thu')).toBe(false);
		const { collect: rows } = collectList(out, 'synced', '2025-12-05', 'America/New_York');
		const mine = rows.find((e) => e.rows[0].bookingKey === 'app:casey-thu')!;
		expect(mine.type).toBe("Type 34 in Signatures reported on Casey's Shifts row.");
	}, 20_000);

	test('moved: Choose who picks up fills the open pickup run', async () => {
		await moved();
		await scoped().insert(schema.person, { source_key: ALEX, source_row: 0, name: 'Alex Sample', can_run_sheets: true });
		await counted();
		await back({ how: 'pickup', when: 'after 5 pm' });
		const [open] = await scoped().select(schema.sheet_run);
		expect(open).toMatchObject({ kind: 'pickup', runner: null });
		const done = await nameCollector(db, orgId, DANA, BOOKING, { who: ALEX, whoKind: 'runner', where: null, day: '2025-12-07', when: null }, { now: NOW });
		expect(done).toMatchObject({ ok: true, words: 'Saved. Alex Sample picks up from Finley on Dec 7.' });
		const runs = await scoped().select(schema.sheet_run);
		expect(runs).toHaveLength(1);
		expect(runs[0]).toMatchObject({ id: open.id, runner: 'Alex Sample', runner_key: ALEX, date: '2025-12-07', where_text: '12 Sample St NE, after 5 pm' });
		// A runner fills the run; no receipt (P1).
		expect(await scoped().select(schema.handoff, eq(schema.handoff.person_key, FINLEY))).toEqual([]);
		expect((await bookingOf()).retriever).toBeFalsy();
	});

	test('moved: a saved collector is a planned return, so the person moves from stop 5 to 6 (S10)', async () => {
		await moved();
		await scoped().insert(schema.person, { source_key: ALEX, source_row: 0, name: 'Alex Sample', can_run_sheets: true });
		await counted();
		await back({ how: 'pickup', where: '12 Sample St NE', when: 'after 5 pm' });
		const g = await group();
		const before = await stopNow(db, g, FINLEY, NOW);
		expect(before).toBe(5);
		const done = await nameCollector(db, orgId, DANA, BOOKING, { who: ALEX, whoKind: 'runner', where: null, day: '2025-12-07', when: null }, { now: NOW });
		expect(done).toMatchObject({ ok: true });
		expect(await stopNow(db, g, FINLEY, NOW)).toBe(6);
		const move = await stopMove(db, g, FINLEY, before, NOW);
		expect(move?.words).toMatch(/^Finley moved to 6 Sheet return planned\./);
	});

	describe('a pickup names its shift and drop-off (Dom, 2026-12-06)', () => {
		const THU_KEY = 'app:booking-finley-thu';
		/** Finley held Thursday and Saturday; Thursday's report, entered on Saturday, asks for a pickup. */
		async function thursdayPickup() {
			await moved();
			await scoped().insert(schema.person, { source_key: ALEX, source_row: 0, name: 'Alex Sample', can_run_sheets: true });
			await finleyShift(THU_KEY, '2025-12-04');
			await step('went', { went: 'yes' }, THU_KEY);
			await step('count', { signatures: 34 }, THU_KEY);
			await step('place', {}, THU_KEY);
			expect(await back({ how: 'pickup', where: '12 Sample St NE', when: 'after 5 pm' }, THU_KEY)).toMatchObject({ ok: true });
		}
		const runs = async () => scoped().select(schema.sheet_run, eq(schema.sheet_run.kind, 'pickup'));

		test("Blake's case: Thursday's pickup, dated after Saturday, is Thursday's planned return", async () => {
			await thursdayPickup();
			const [open] = await runs();
			// Own sheets: nothing was dropped off, so the pickup names the booking alone.
			expect(open).toMatchObject({ booking_key: THU_KEY, closes_run: null, date: SAT });
			const g = await group();
			const before = await stopNow(db, g, FINLEY, NOW);
			expect(await nameCollector(db, orgId, DANA, THU_KEY, { who: ALEX, whoKind: 'runner', where: null, day: '2025-12-07', when: null }, { now: NOW })).toMatchObject({ ok: true });
			expect(await runs()).toEqual([expect.objectContaining({ id: open.id, runner: 'Alex Sample', booking_key: THU_KEY, date: '2025-12-07' })]);
			// Thursday is planned; Saturday has no report yet, so Finley stays at 5, and the line says why.
			const move = await stopMove(db, g, FINLEY, before, NOW);
			expect(move?.words).toBe('Finley is still at 5 After action: Volunteer signature collection report: not asked yet.');
			// Saturday's report makes Saturday's own pickup, never Thursday's.
			await counted();
			await back({ how: 'pickup', where: '12 Sample St NE', when: 'after 5 pm' });
			const both = await runs();
			expect(both).toHaveLength(2);
			expect(both.find((r) => r.id !== open.id)).toMatchObject({ booking_key: BOOKING, runner: null });
			expect((await stopMove(db, g, FINLEY, 5, NOW))?.words).toBe('Finley is still at 5 After action: Volunteer signature collection report: nobody to pick up yet.');
		});

		test('the plan form with no open pickup names the shift whose report asked for one', async () => {
			await thursdayPickup();
			await scoped().update(schema.sheet_run, { flag: 'cancelled' }, eq(schema.sheet_run.kind, 'pickup'));
			const made = await planRun(db, orgId, DANA, { kind: 'pickup', personKey: FINLEY, runner: 'Alex Sample', runnerKey: ALEX, date: '2025-12-08', where: null, sheets: null, runnerKnows: false });
			expect(made).toMatchObject({ ok: true });
			const [row] = await scoped().select(schema.sheet_run, eq(schema.sheet_run.id, (made as { id: string }).id));
			expect(row).toMatchObject({ booking_key: THU_KEY, closes_run: null });
		});

		test('a pickup after a drop-off names that drop-off', async () => {
			await moved();
			await scoped().insert(schema.person, { source_key: ALEX, source_row: 0, name: 'Alex Sample', can_run_sheets: true });
			const [drop] = await scoped().insert(schema.sheet_run, { kind: 'delivery', person_key: FINLEY, runner: 'Alex Sample', runner_key: ALEX, date: '2025-12-05', sheets: 10, done_at: new Date('2025-12-05T15:00:00Z') });
			// A delivery before an earlier shift is that shift's, not this one's.
			await scoped().insert(schema.sheet_run, { kind: 'delivery', person_key: FINLEY, runner: 'Alex Sample', runner_key: ALEX, date: '2025-11-20', sheets: 10 });
			await finleyShift('app:booking-finley-nov', '2025-11-22');
			await counted();
			await back({ how: 'pickup', where: '12 Sample St NE', when: 'after 5 pm' });
			expect((await runs())[0]).toMatchObject({ booking_key: BOOKING, closes_run: drop.id });
		});
	});
});

describe('the follow-up: Send (D1, spec 6)', () => {
	const NEXT = 'app:booking-finley-next';
	const send = async (r: Partial<FollowUp>, key = BOOKING, now = NOW, person = FINLEY) =>
		sendReport(db, await group(), person, key, { ...ANSWERED, ...r }, now);
	const ANSWERED: FollowUp = { went: 'yes', signatures: 34, back: 'pickup', blank: null, place: 'good', time: null, note: null };
	const counts = async () => ({
		reports: (await scoped().select(schema.shift_report)).length,
		changes: (await scoped().select(schema.change)).length,
		asks: (await scoped().select(schema.sheet_ask)).length,
		runs: (await scoped().select(schema.sheet_run)).length,
		writes: (await scoped().select(schema.sheet_write)).length
	});

	test("No, I couldn't go saves only went, and finishes the report", async () => {
		await moved();
		await finleyShift(NEXT, '2025-12-13');
		const r = await send({ went: 'no', signatures: 9, back: 'bring', blank: { count: 3, how: 'dropoff' }, place: 'no', time: 'y', note: 'z' });
		expect(r).toEqual({ ok: true, next: 'thanks' });
		const saved = await reportOf();
		expect(saved).toMatchObject({ went: 'no', signatures: null, sheets: null, busy: null, go_back: null, note: null, return_how: null, places: null, answered_by: BY });
		expect(saved.finished_at).toEqual(NOW);
		expect((await bookingOf()).attendance).toBe('no-show');
		expect(await scoped().select(schema.sheet_ask)).toEqual([]);
	});

	test('a full answer saves one shift_report, the count on the booking, and the way back', async () => {
		await moved();
		expect(await send({ note: 'By the doors' })).toEqual({ ok: true, next: 'thanks' });
		const rows = await scoped().select(schema.shift_report);
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({ booking_key: BOOKING, went: 'yes', signatures: 34, busy: 'busy', go_back: 'yes', note: 'By the doors', return_how: 'pickup', return_where: '12 Sample St NE', finished_at: NOW });
		expect(await bookingOf()).toMatchObject({ attendance: 'showed', signatures: 34, with_circulator: 34, after_done: true });
		// Moved: the pickup is an open run, as today's report makes one.
		const runs = await scoped().select(schema.sheet_run);
		expect(runs).toMatchObject([{ kind: 'pickup', person_key: FINLEY, runner: null, booking_key: BOOKING }]);
	});

	test('the place answers map to go back: good is yes, a different time is yes with the time in the note, not worth it is no', async () => {
		await moved();
		await send({ place: 'good' });
		expect(await reportOf()).toMatchObject({ busy: 'busy', go_back: 'yes', note: null });
		await moved();
		await send({ place: 'time', time: 'Weekday evenings', note: 'Shady' });
		expect(await reportOf()).toMatchObject({ busy: null, go_back: 'yes', note: 'Better time: Weekday evenings · Shady' });
		await moved();
		await send({ place: 'no' });
		expect(await reportOf()).toMatchObject({ busy: null, go_back: 'no', note: null });
	});

	test('I petitioned somewhere else: a Places name saves went_instead_to, a typed place goes in the note (B17)', async () => {
		await moved();
		await send({ went: 'place', instead: 'Metro Center' });
		expect(await reportOf()).toMatchObject({ went: 'yes', went_instead_to: 'Metro Center', note: null });
		expect((await bookingOf()).attendance).toBe('showed');
		// A place not on the list: Went instead to stays blank (it holds only Places names); the note names it.
		await moved();
		await send({ went: 'place', elsewhere: 'Corner of 14th and U', place: 'time', time: 'Mornings', note: 'Shady' });
		expect(await reportOf()).toMatchObject({ went: 'yes', went_instead_to: null, note: 'Went instead to: Corner of 14th and U · Better time: Mornings · Shady' });
		expect((await bookingOf()).attendance).toBe('showed');
		// Both: the list's name in went_instead_to, the typed words in the note.
		await moved();
		await send({ went: 'place', instead: 'Metro Center', elsewhere: 'North exit' });
		expect(await reportOf()).toMatchObject({ went_instead_to: 'Metro Center', note: 'Went instead to: North exit' });
		// Neither is refused with the step's words, and nothing is saved.
		await moved();
		expect(await send({ went: 'place', instead: '  ', elsewhere: null })).toEqual({ ok: false, why: 'Pick where you went, or type the place.' });
		expect(await scoped().select(schema.shift_report)).toEqual([]);
	});

	test('the dropped "at a different time" answer is refused, and a typed place is ignored for a plain Yes', async () => {
		await moved();
		expect(await send({ went: 'time' as never })).toEqual({ ok: false, why: 'Pick one answer.' });
		await moved();
		await send({ went: 'yes', instead: 'Metro Center', elsewhere: 'Library' });
		expect(await reportOf()).toMatchObject({ went: 'yes', went_instead_to: null, note: null });
	});

	test("I'll bring them to you is today's handover way back, with nobody named", async () => {
		await moved();
		await send({ back: 'bring' });
		expect(await reportOf()).toMatchObject({ return_how: 'handover', return_where: null, return_who_key: null });
		expect(await scoped().select(schema.sheet_run)).toEqual([]);
	});

	test('pick them up with no address on People still saves: the organizer messages to set where', async () => {
		await moved();
		await db.update(schema.person).set({ home_address: null }).where(eq(schema.person.source_key, FINLEY));
		expect(await send({ back: 'pickup' })).toEqual({ ok: true, next: 'thanks' });
		expect(await reportOf()).toMatchObject({ return_how: 'pickup', return_where: null });
		expect((await scoped().select(schema.sheet_run))[0]).toMatchObject({ kind: 'pickup', where_text: null });
	});

	test('no signatures: no way back is saved', async () => {
		await moved();
		await send({ signatures: 0, back: null });
		expect(await reportOf()).toMatchObject({ signatures: 0, return_how: null });
	});

	test('No, I need more asks for more sheets in the same Send: the ask, its run, and every coming booking on the way', async () => {
		await moved();
		await finleyShift(NEXT, '2025-12-13');
		await send({ blank: { count: 3, how: 'dropoff' } });
		const asks = await scoped().select(schema.sheet_ask);
		expect(asks).toMatchObject([{ person_key: FINLEY, count: 3, how: 'dropoff', booking_key: NEXT, asked_at: NOW, closed_at: null }]);
		const delivery = (await scoped().select(schema.sheet_run)).find((r) => r.kind === 'delivery');
		expect(delivery).toMatchObject({ id: asks[0].run_id, sheets: 3, date: '2025-12-13' });
		expect((await newestOpenAsk(db, (await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0], FINLEY, NOW))?.id).toBe(asks[0].id);
	});

	test('Yes, I have enough asks for nothing', async () => {
		await moved();
		await finleyShift(NEXT, '2025-12-13');
		await send({ blank: 'enough' });
		expect(await scoped().select(schema.sheet_ask)).toEqual([]);
	});

	test('one Send is one batch: one Undo takes back the report and the ask together', async () => {
		await moved();
		await finleyShift(NEXT, '2025-12-13');
		await send({ blank: { count: 3, how: 'pickup' } });
		const lines = await scoped().select(schema.change);
		expect(lines.length).toBeGreaterThan(1);
		expect(new Set(lines.map((l) => l.batch)).size).toBe(1);
		expect(lines[0].batch).not.toBeNull();
		expect((await undo(db, orgId, lines[0].id, DANA)).ok).toBe(true);
		expect(await reportOf()).toBeUndefined();
		expect(await scoped().select(schema.sheet_ask)).toEqual([]);
	});

	test('Send pressed twice saves once: the second changes nothing and still lands on thanks', async () => {
		await moved();
		await finleyShift(NEXT, '2025-12-13');
		await send({ blank: { count: 3, how: 'dropoff' } });
		const after = await counts();
		expect(await send({ signatures: 99, blank: { count: 7, how: 'pickup' } })).toEqual({ ok: true, next: 'thanks' });
		expect(await counts()).toEqual(after);
		expect(await reportOf()).toMatchObject({ signatures: 34 });
		// Two at once: the group lock lets one through, the other sees it finished.
		await moved();
		await finleyShift(NEXT, '2025-12-13');
		const both = await Promise.all([send({ blank: { count: 3, how: 'dropoff' } }), send({ blank: { count: 3, how: 'dropoff' } })]);
		expect(both).toEqual([{ ok: true, next: 'thanks' }, { ok: true, next: 'thanks' }]);
		expect(await scoped().select(schema.shift_report)).toHaveLength(1);
		expect(await scoped().select(schema.sheet_ask)).toHaveLength(1);
	});

	test('a report saved part way by the old steps is finished by Send', async () => {
		await moved();
		await step('went', { went: 'yes' });
		await send({ signatures: 12, back: 'bring' });
		expect(await reportOf()).toMatchObject({ went: 'yes', signatures: 12, return_how: 'handover', finished_at: NOW });
	});

	test('refused: before the shift ends, on another person, a bad count, after custody moved, in mirror; nothing is written', async () => {
		await moved();
		const before = await counts();
		expect(await send({}, BOOKING, new Date('2025-12-06T15:30:00Z'))).toEqual({ ok: false, why: 'You can tell us how it went once the shift is over.' });
		expect(await send({}, BOOKING, NOW, 'email:someone@example.org')).toEqual({ ok: false, why: 'That shift is not yours.' });
		for (const signatures of [-1, 2.5, 10_001]) expect(await send({ signatures })).toEqual({ ok: false, why: 'Type how many signatures you got. A guess is fine.' });
		expect(await send({ back: null })).toEqual({ ok: false, why: 'Pick how the signed sheets get back to us.' });
		expect(await send({ blank: { count: 0, how: 'pickup' } })).toEqual({ ok: false, why: 'Type how many sheets you would like.' });
		expect(await send({ blank: { count: 501, how: 'pickup' } })).toEqual({ ok: false, why: 'Type how many sheets you would like.' });
		expect(await send({ blank: { count: 2, how: 'post' as 'pickup' } })).toEqual({ ok: false, why: 'Pick how you want to get them.' });
		expect(await send({ place: null })).toEqual({ ok: false, why: 'Pick one answer about the place.' });
		expect(await send({ went: 'maybe' as 'yes' })).toEqual({ ok: false, why: 'Pick one answer.' });
		await db.update(schema.booking).set({ retriever: 'Alex Sample' }).where(eq(schema.booking.source_key, BOOKING));
		expect(await send({})).toEqual({ ok: false, why: 'Picked up. Thank you.' });
		expect(await counts()).toEqual(before);
		await moved(true, 'mirror');
		expect(await send({})).toEqual({ ok: false, why: 'Change it in the workbook.' });
		expect(await scoped().select(schema.shift_report)).toEqual([]);
	});

	test('the petition off: the count and the sheets answers are not saved', async () => {
		await moved(false);
		await send({ signatures: 34, back: 'pickup', blank: { count: 3, how: 'dropoff' }, flag: 'Missing date' });
		expect(await reportOf()).toMatchObject({ went: 'yes', signatures: null, return_how: null, go_back: 'yes', note: null });
		expect(await scoped().select(schema.sheet_ask)).toEqual([]);
	});

	test('reportNoteOf puts Sheets flagged last and keeps Went instead to first and Better time before it', () => {
		const fullNote = reportNoteOf({
			...ANSWERED,
			went: 'place',
			elsewhere: 'Corner of 14th and U',
			place: 'time',
			time: 'Mornings',
			note: 'Shady',
			flag: 'Missing signer date'
		});
		expect(fullNote).toBe('Went instead to: Corner of 14th and U · Better time: Mornings · Shady · Sheets flagged: Missing signer date');
		expect(wentElsewhere({ went_instead_to: null, note: fullNote })).toBe(true);
		expect(placeOf({ busy: null, go_back: 'yes', note: fullNote })).toEqual({
			words: 'Worth going back, at a different time',
			time: 'Mornings'
		});
		expect(reportNoteOf({ ...ANSWERED, flag: 'Missing signer date' })).toBe('Sheets flagged: Missing signer date');
		expect(reportNoteOf({ ...ANSWERED, signatures: 0, back: null, flag: 'Missing signer date' })).toBeNull();
		expect(reportNoteOf({ ...ANSWERED, went: 'no', flag: 'Missing signer date' })).toBeNull();
	});

	test('a Your sheets flag saves as Sheets flagged in shift_report.note', async () => {
		await moved();
		await send({ flag: 'Row 4 missing date' });
		expect(await reportOf()).toMatchObject({ went: 'yes', signatures: 34, note: 'Sheets flagged: Row 4 missing date' });
	});

	test('synced: Send queues the count for Signatures reported and Status Went, on one write', async () => {
		const { g } = await synced();
		const r = await sendReport(db, await group(), CASEY, CASEY_THU, { ...ANSWERED, back: 'bring' }, FRI, { writer: g.writer });
		expect(r).toEqual({ ok: true, next: 'thanks' });
		expect(await reportOf(CASEY_THU)).toMatchObject({ signatures: 34, return_how: 'handover', finished_at: FRI });
		const [w] = await writesTo('id4');
		expect(w.cells).toEqual({ [SR]: '34', Status: 'Went' });
		// Casey's row read Tentative: the Status write expects it.
		expect(w.expect?.Status).toBe('Tentative');
	});

	test("synced: the organizer's after-shift record queues Status Went or No-show on each row", async () => {
		await synced();
		const [b] = await forOrg(db, orgId).select(schema.booking, eq(schema.booking.source_key, CASEY_THU));
		await saveAfter(db, orgId, 'organizer@example.org', b.shift_key, [{ bookingKey: CASEY_THU, attendance: 'no-show', plusOne: false, signatures: null, dropWhere: null }], null);
		const own = await writesTo('id4');
		expect(own.map((w) => w.cells)).toEqual([{ Status: 'No-show' }]);
		expect(own[0].expect?.Status).toBe('Tentative');
	});

	test('synced: a row reading Cancelled is left as typed by hand', async () => {
		const { setCell, readAt } = await synced();
		// Avery's row, set to Cancelled by hand, is never written.
		setCell('id2', 'Status', 'Cancelled');
		await readAt(FRI);
		const own = await forOrg(db, orgId).select(schema.sheet_write);
		const before = own.length;
		await queueOwnRow(db, orgId, 'row:id2', { Status: 'Went' });
		expect((await forOrg(db, orgId).select(schema.sheet_write)).length).toBe(before);
	});
});

describe('the follow-up: fix round 1 (D1)', () => {
	const NEXT = 'app:booking-finley-next';
	const ANSWERED: FollowUp = { went: 'yes', signatures: 34, back: 'pickup', blank: null, place: 'good', time: null, note: null };
	const send = async (r: Partial<FollowUp>, now = NOW) => sendReport(db, await group(), FINLEY, BOOKING, { ...ANSWERED, ...r }, now);
	const collectFor = async (mode: 'moved' | 'synced' = 'moved') => {
		const out = await stillOut(db, orgId, SAT, 10);
		return collectList(out, mode, SAT, 'America/New_York').collect.find((e) => e.rows[0].bookingKey === BOOKING)!;
	};
	const plannedOf = async () => {
		const r = await reportOf();
		return returnPlanned({
			how: r.return_how,
			where: r.return_where,
			when: r.return_when,
			keptForDay: null,
			run: null,
			spotTaker: null,
			collector: r.return_how === 'handover' ? r.return_where : null,
			handoverToMember: false,
			workbookCollector: null
		});
	};

	test("I'll bring them to you reads as bringing them to an organizer, waiting to hear when", async () => {
		await moved();
		await send({ back: 'bring' });
		const entry = await collectFor();
		expect(entry.words).toBe('Finley brings 34 signatures to an organizer.');
		expect(entry.words).not.toContain('null');
		expect(entry.keys.map((k) => k.label)).toEqual(['Add the time', 'Got them']);
		expect(await plannedOf()).toEqual({ planned: false, gap: 'Waiting to hear when' });
		// Once the organizer adds the time, the way back is planned and the time shows.
		await scoped().update(schema.shift_report, { return_when: 'Monday after 5' }, eq(schema.shift_report.booking_key, BOOKING));
		expect((await collectFor()).words).toBe('Finley brings 34 signatures to an organizer, Monday after 5.');
		expect((await collectFor()).keys.map((k) => k.label)).toEqual(['Got them']);
		expect(await plannedOf()).toEqual({ planned: true, gap: null });
		// The person page's way back words.
		expect(wayBackPart(await reportOf())).toBe('brings them to an organizer');
	});

	test('the pickup run Send makes is in its batch, so Undo takes it back', async () => {
		await moved();
		await send({ back: 'pickup' });
		const lines = await scoped().select(schema.change);
		expect(lines.some((l) => l.table_name === 'sheet_run')).toBe(true);
		expect(new Set(lines.map((l) => l.batch)).size).toBe(1);
		expect((await undo(db, orgId, lines[0].id, DANA)).ok).toBe(true);
		expect(await scoped().select(schema.sheet_run)).toEqual([]);
		expect(await reportOf()).toBeUndefined();
	});

	test("No, or no signatures, calls off a pickup an old part-way report opened; Undo puts it back", async () => {
		for (const r of [{ went: 'no' as const }, { signatures: 0, back: null }]) {
			await moved();
			await step('went', { went: 'yes' });
			await step('count', { signatures: 12 });
			await saveWayBack(db, orgId, BY, BOOKING, { how: 'pickup', where: '12 Sample St NE', when: null, whoKey: null, laterBooking: null }, { now: NOW });
			// The old steps finished it; make it part way again, as a report started before this change.
			await scoped().update(schema.shift_report, { finished_at: null }, eq(schema.shift_report.booking_key, BOOKING));
			await scoped().delete(schema.change);
			expect((await scoped().select(schema.sheet_run))[0]).toMatchObject({ kind: 'pickup', flag: null });
			await send(r);
			expect((await scoped().select(schema.sheet_run))[0].flag).toBe('cancelled');
			const lines = await scoped().select(schema.change);
			expect((await undo(db, orgId, lines[0].id, DANA)).ok).toBe(true);
			expect((await scoped().select(schema.sheet_run))[0].flag).toBeNull();
		}
	});

	test('synced: No, I need more opens a stack, queues its Sheet log write, all in one batch', async () => {
		const { g } = await synced();
		const stacksBefore = (await scoped().select(schema.sheet_stack)).length;
		const r = await sendReport(db, await group(), CASEY, CASEY_THU, { ...ANSWERED, back: 'bring', blank: { count: 4, how: 'pickup' } }, FRI, { writer: g.writer });
		expect(r).toEqual({ ok: true, next: 'thanks' });
		const [ask] = await scoped().select(schema.sheet_ask);
		expect(ask).toMatchObject({ person_key: CASEY, count: 4, how: 'pickup' });
		const stacks = await scoped().select(schema.sheet_stack);
		expect(stacks.length).toBe(stacksBefore + 1);
		expect(stacks.find((s) => s.id === ask.stack_id)).toMatchObject({ person_key: CASEY, sheets: 4 });
		// The report's count went to Shifts; the Sheet log was written through syncStack.
		expect((await scoped().select(schema.sheet_write)).length).toBeGreaterThan(0);
		const lines = (await scoped().select(schema.change)).filter((l) => l.by === `volunteer:${CASEY}`);
		// "I'll bring them to you" is also the plan's way back (Return plan), in the same batch.
		expect(lines.map((l) => l.table_name).sort()).toEqual(['sheet_ask', 'sheet_plan', 'sheet_stack', 'shift_report']);
		expect(new Set(lines.map((l) => l.batch)).size).toBe(1);
	});
});

describe('the follow-up on Updates (spec 6, What organizers see)', () => {
	const NEXT = 'app:booking-finley-next';
	const ANSWERED: FollowUp = { went: 'yes', signatures: 34, back: 'pickup', blank: null, place: 'good', time: null, note: null };
	const SINCE = new Date('2025-12-05T00:00:00Z');
	const linesAt = async (now: Date) => (await updatesFor(db, await group(), SINCE, now)).days.flatMap((d) => d.lines);

	test('one line per Send, in the mockup words, the ask and the pickup folded into it', async () => {
		await moved();
		await finleyShift(NEXT, '2025-12-13');
		await sendReport(db, await group(), FINLEY, BOOKING, { ...ANSWERED, blank: { count: 3, how: 'dropoff' } }, NOW);
		const lines = (await linesAt(NOW)).filter((l) => l.kind === 'change');
		expect(lines.map((l) => l.words)).toEqual([
			'Finley: Saturday, Dec 6th at Sample Farmers Market done. 34 signatures. Signed sheets: pick up from Finley; message to set a time. Place: Busy. Worth going back. Needs 3 blank sheets before Saturday, Dec 13th: drop off.'
		]);
		expect(lines[0].canUndo).toBe(true);
	});

	test('bring, a different time, and No read as the mockup has them', async () => {
		await moved();
		await sendReport(db, await group(), FINLEY, BOOKING, { ...ANSWERED, back: 'bring', place: 'time', time: 'Mornings' }, NOW);
		expect((await linesAt(NOW)).find((l) => l.kind === 'change')?.words).toBe(
			'Finley: Saturday, Dec 6th at Sample Farmers Market done. 34 signatures. Signed sheets: Finley brings them; message to set a time. Place: Worth going back, at a different time (Mornings).'
		);
		await moved();
		await sendReport(db, await group(), FINLEY, BOOKING, { ...ANSWERED, went: 'no' }, NOW);
		expect((await linesAt(NOW)).find((l) => l.kind === 'change')?.words).toBe('Finley did not go to Saturday, Dec 6th at Sample Farmers Market.');
	});

	test("<name> hasn't said how <day> went: from the next evening, once, and gone when the report is sent", async () => {
		await moved();
		const said = async (now: Date) => (await linesAt(now)).filter((l) => l.id === `no-report:${BOOKING}`).map((l) => l.words);
		// Sunday 5 pm in New York: not yet.
		expect(await said(new Date('2025-12-07T22:00:00Z'))).toEqual([]);
		// Sunday 7 pm: the line, once.
		const evening = new Date('2025-12-08T00:00:00Z');
		expect(await said(evening)).toEqual(["Finley hasn't said how Saturday, Dec 6th went."]);
		expect(await said(new Date('2025-12-08T15:00:00Z'))).toEqual(["Finley hasn't said how Saturday, Dec 6th went."]);
		// Sent: gone.
		await sendReport(db, await group(), FINLEY, BOOKING, ANSWERED, evening);
		expect(await said(new Date('2025-12-08T15:00:00Z'))).toEqual([]);
		// An organizer's no-show counts as said; mirror says nothing.
		await moved();
		await scoped().update(schema.booking, { attendance: 'no-show' }, eq(schema.booking.source_key, BOOKING));
		expect(await said(evening)).toEqual([]);
		await moved(true, 'mirror');
		expect(await said(evening)).toEqual([]);
	});
});
