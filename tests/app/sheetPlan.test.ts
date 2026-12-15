import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { undo } from '../../src/lib/server/app/history';
import { saveSheetSettings } from '../../src/lib/server/app/settings';
import { flush, takeSpots } from '../../src/lib/server/app/book';
import { runRead } from '../../src/lib/server/mirror/run';
import { undoWithSheetLog } from '../../src/lib/server/sync/sheetLog';
import { petitionState } from '../../src/lib/server/app/petition';
import { moveBookingKey } from '../../src/lib/server/app/bookingKey';
import { confirmOwn, markAssigned, planFor, plansFor, saveReturn, saveSheetPlan, stackOf } from '../../src/lib/server/app/sheetPlan';
import { sheetTag } from '../../src/lib/schedule/sheets';
import { type Workbook } from '../../src/lib/workbook/shape';
import { withExtraColumn } from '../fixtures/workbook';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { sheetsHolding, shown } from '../helpers/fakeSheets';
import { syncedCompute, syncedWorkbook } from '../helpers/syncedWorkbook';
import { token } from '../mirror/google';

type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;

const CASEY = 'email:casey@example.org';
const BLAKE = 'email:blake@example.org';
const AVERY = 'email:avery@example.org';
const NOW = new Date('2025-12-02T15:00:00Z');
const BY = 'dana@example.org';
const DROP = { has: 'dropoff' as const, sheets: 40, deliverTo: '12 Sample St NE', wantBy: '2025-12-03', pickupAt: null };

afterEach(() => vi.restoreAllMocks());

async function group(mode: 'moved' | 'synced' | 'mirror' = 'moved', wb?: Parameters<typeof seededGroup>[1]) {
	db = await testDb();
	orgId = await seededGroup(db, wb);
	await db.update(schema.org).set({ mode, petition_on: true }).where(eq(schema.org.id, orgId));
}

const scoped = () => forOrg(db, orgId);

/** The person's bookings that hold a spot, in shift order. */
async function bookingsOf(personKey: string) {
	const rows = await scoped().select(schema.booking, eq(schema.booking.person_key, personKey));
	const shifts = await scoped().select(schema.shift);
	const dateOf = (b: (typeof rows)[number]) => shifts.find((s) => s.source_key === b.shift_key)?.date ?? '';
	return rows
		.filter((b) => schema.HOLDS_SPOT.includes(b.state))
		.sort((a, b) => dateOf(a).localeCompare(dateOf(b)))
		.map((b) => ({ key: b.source_key, date: dateOf(b) }));
}

const save = (keys: string[], a: Parameters<typeof saveSheetPlan>[4] = DROP, by = BY) => saveSheetPlan(db, orgId, by, keys, a, { now: NOW });
const stacks = () => scoped().select(schema.sheet_stack);
const requestsOf = (personKey: string) => scoped().select(schema.sheet_request, eq(schema.sheet_request.person_key, personKey));
const runsOf = (personKey: string) => scoped().select(schema.sheet_run, eq(schema.sheet_run.person_key, personKey));

describe('saving a sheets plan (moved)', () => {
	beforeEach(() => group('moved'));

	test('one answer saves a plan on each booking taken together, on one stack', async () => {
		const [a, b] = await bookingsOf(CASEY);
		const r = await save([a.key, b.key]);
		expect(r).toMatchObject({ ok: true });
		const plans = await plansFor(db, orgId, CASEY);
		expect(plans).toHaveLength(2);
		expect((await stacks()).length).toBe(1);
		const [stack] = await stacks();
		expect(stack).toMatchObject({ person_key: CASEY, sheets: 40, closed_at: null });
		expect(plans.map((p) => p.stack_id)).toEqual([stack.id, stack.id]);
		expect(plans.every((p) => p.answered_by === BY && p.answered_at.getTime() === NOW.getTime())).toBe(true);
		expect((await stackOf(db, orgId, b.key))?.id).toBe(stack.id);
	});

	test('a new booking for someone with an open stack joins it', async () => {
		const [a, b] = await bookingsOf(CASEY);
		await save([a.key]);
		await save([b.key], { has: 'have', sheets: 10, deliverTo: null, wantBy: null, pickupAt: null });
		expect((await stacks()).length).toBe(1);
		expect((await planFor(db, orgId, b.key))?.stack_id).toBe((await planFor(db, orgId, a.key))?.stack_id);
	});

	test('a closed stack is not joined', async () => {
		const [a, b] = await bookingsOf(CASEY);
		await save([a.key]);
		const [first] = await stacks();
		await scoped().update(schema.sheet_stack, { closed_at: NOW }, eq(schema.sheet_stack.id, first.id));
		await save([b.key], { has: 'have', sheets: 10, deliverTo: null, wantBy: null, pickupAt: null });
		expect((await stacks()).length).toBe(2);
		expect((await planFor(db, orgId, b.key))?.stack_id).not.toBe(first.id);
	});

	test('a second answer replaces the first, with Undo', async () => {
		const [a] = await bookingsOf(CASEY);
		await save([a.key], { has: 'have', sheets: 20, deliverTo: null, wantBy: null, pickupAt: null });
		const second = await save([a.key], { has: 'pickup', sheets: 30, deliverTo: null, wantBy: null, pickupAt: 'office front desk' });
		expect(second).toMatchObject({ ok: true });
		let plans = await plansFor(db, orgId, CASEY);
		expect(plans).toHaveLength(1);
		expect(plans[0]).toMatchObject({ has: 'pickup', sheets: 30, pickup_at: 'office front desk' });
		if (!second.ok) throw new Error('saved');
		expect(await undo(db, orgId, second.change, BY)).toMatchObject({ ok: true });
		plans = await plansFor(db, orgId, CASEY);
		expect(plans).toHaveLength(1);
		expect(plans[0]).toMatchObject({ has: 'have', sheets: 20, pickup_at: null });
		// The pickup's waiting-list request went with it.
		expect((await requestsOf(CASEY)).filter((r) => !r.delivered)).toEqual([]);
	});

	test('a drop-off needs an address', async () => {
		const [a] = await bookingsOf(CASEY);
		expect(await save([a.key], { ...DROP, deliverTo: '  ' })).toEqual({ ok: false, why: 'We need an address to bring them to.' });
		expect(await plansFor(db, orgId, CASEY)).toEqual([]);
	});

	test('printing your own is refused unless the group allows it', async () => {
		const [a] = await bookingsOf(CASEY);
		const print = { has: 'print' as const, sheets: 15, deliverTo: null, wantBy: null, pickupAt: null };
		const refused = await save([a.key], print);
		expect(refused.ok).toBe(false);
		expect(await plansFor(db, orgId, CASEY)).toEqual([]);
		await db.update(schema.org).set({ print_own: true }).where(eq(schema.org.id, orgId));
		expect(await save([a.key], print)).toMatchObject({ ok: true });
	});

	test('a booking that holds no spot, or is another group\'s, is refused', async () => {
		const moved = (await scoped().select(schema.booking, eq(schema.booking.person_key, AVERY))).find((b) => b.state === 'moved')!;
		expect((await save([moved.source_key])).ok).toBe(false);
		const other = await seededGroup(db, undefined, 'Other Made-up Group');
		const [theirs] = await forOrg(db, other).select(schema.booking, eq(schema.booking.person_key, CASEY));
		await forOrg(db, other).update(schema.booking, { source_key: 'app:theirs-only' }, eq(schema.booking.id, theirs.id));
		expect((await save(['app:theirs-only'])).ok).toBe(false);
		expect(await scoped().select(schema.sheet_plan)).toEqual([]);
	});

	test('the return default is filled in from how the sheets come', async () => {
		const [a, b] = await bookingsOf(CASEY);
		await save([a.key]);
		expect(await planFor(db, orgId, a.key)).toMatchObject({ return_how: 'pickup', return_where: '12 Sample St NE' });
		await save([b.key], { has: 'pickup', sheets: 30, deliverTo: null, wantBy: null, pickupAt: 'office front desk' });
		expect(await planFor(db, orgId, b.key)).toMatchObject({ return_how: 'dropoff', return_where: 'office front desk' });
		// A way back already chosen is kept on a second answer.
		await saveReturn(db, orgId, BY, [b.key], { how: 'handover', where: null });
		await save([b.key], { has: 'pickup', sheets: 25, deliverTo: null, wantBy: null, pickupAt: 'office front desk' });
		expect(await planFor(db, orgId, b.key)).toMatchObject({ return_how: 'handover', return_where: null });
	});

	test('the day wanted defaults to the shift day', async () => {
		const [a] = await bookingsOf(CASEY);
		await save([a.key], { ...DROP, wantBy: null });
		expect((await planFor(db, orgId, a.key))?.want_by).toBe(a.date);
	});

	test('moved: a drop-off joins the waiting list once and makes one open delivery run', async () => {
		const [a, b] = await bookingsOf(CASEY);
		await save([a.key, b.key]);
		const waiting = (await requestsOf(CASEY)).filter((r) => !r.delivered);
		expect(waiting).toHaveLength(1);
		expect(waiting[0]).toMatchObject({ source_key: `app:plan:${CASEY}`, sheets_needed: 40, home_address: '12 Sample St NE', who_delivers: null });
		const runs = await runsOf(CASEY);
		expect(runs).toHaveLength(1);
		expect(runs[0]).toMatchObject({ kind: 'delivery', runner: null, runner_key: null, date: '2025-12-03', where_text: '12 Sample St NE', sheets: 40, done_at: null });
		// A second answer adds neither.
		await save([a.key, b.key], { ...DROP, sheets: 45 });
		expect((await requestsOf(CASEY)).filter((r) => !r.delivered)).toHaveLength(1);
		expect(await runsOf(CASEY)).toHaveLength(1);
		const [g] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
		const s = await petitionState(db, g, NOW);
		const w = s.waiting.find((x) => x.personKey === CASEY);
		expect(w?.delivery).toMatchObject({ id: runs[0].id, date: '2025-12-03', runner: 'No runner yet', open: true });
	});

	test('moved: a re-answer updates the waiting-list request and the open run', async () => {
		const [a, b] = await bookingsOf(CASEY);
		await save([a.key, b.key]);
		await save([a.key, b.key], { ...DROP, sheets: 45, deliverTo: '14 Sample St NE', wantBy: '2025-12-04' });
		const [req] = (await requestsOf(CASEY)).filter((r) => !r.delivered);
		expect(req).toMatchObject({ sheets_needed: 45, home_address: '14 Sample St NE' });
		const [run] = await runsOf(CASEY);
		expect(run).toMatchObject({ sheets: 45, where_text: '14 Sample St NE', date: '2025-12-04', runner: null });
		expect(await runsOf(CASEY)).toHaveLength(1);
	});

	test('moved: a drop-off that becomes "have" takes the open run and the request off, with Undo', async () => {
		const [a] = await bookingsOf(CASEY);
		await save([a.key]);
		const r = await save([a.key], { has: 'have', sheets: 20, deliverTo: null, wantBy: null, pickupAt: null });
		expect(await runsOf(CASEY)).toEqual([]);
		expect((await requestsOf(CASEY)).filter((x) => !x.delivered)).toEqual([]);
		if (!r.ok) throw new Error('saved');
		expect(await undo(db, orgId, r.change, BY)).toMatchObject({ ok: true });
		expect(await runsOf(CASEY)).toHaveLength(1);
		expect((await requestsOf(CASEY)).filter((x) => !x.delivered)).toHaveLength(1);
	});

	test('moved: another booking answered "have" keeps the drop-off for the first', async () => {
		const [a, b] = await bookingsOf(CASEY);
		await save([a.key]);
		await save([b.key], { has: 'have', sheets: 20, deliverTo: null, wantBy: null, pickupAt: null });
		expect(await runsOf(CASEY)).toHaveLength(1);
		expect((await requestsOf(CASEY)).filter((x) => !x.delivered)).toHaveLength(1);
	});

	test('moved: a run with a runner and a request from the workbook are left alone', async () => {
		const [a] = await bookingsOf(BLAKE);
		await save([a.key]);
		const [run] = await runsOf(BLAKE);
		await scoped().update(schema.sheet_run, { runner: 'Alex Sample' }, eq(schema.sheet_run.id, run.id));
		const before = (await requestsOf(BLAKE)).find((x) => x.source_key === 'sheetlog:S0004');
		await save([a.key], { ...DROP, sheets: 45, deliverTo: '14 Sample St NE' });
		expect((await runsOf(BLAKE))[0]).toMatchObject({ runner: 'Alex Sample', sheets: 40, where_text: '12 Sample St NE' });
		expect((await requestsOf(BLAKE)).find((x) => x.source_key === 'sheetlog:S0004')).toEqual(before);
		await save([a.key], { has: 'have', sheets: 20, deliverTo: null, wantBy: null, pickupAt: null });
		expect(await runsOf(BLAKE)).toHaveLength(1);
		expect((await requestsOf(BLAKE)).find((x) => x.source_key === 'sheetlog:S0004')).toEqual(before);
	});

	test('a re-answer on the same bookings sets the stack\'s count; another booking joining keeps it', async () => {
		const [a, b] = await bookingsOf(CASEY);
		await save([a.key]);
		const r = await save([a.key], { ...DROP, sheets: 45 });
		expect((await stacks())[0].sheets).toBe(45);
		await save([b.key], { ...DROP, sheets: 10 });
		expect((await stacks())[0].sheets).toBe(45);
		if (!r.ok) throw new Error('saved');
		// The count's change is in the answer's batch.
		const lines = await scoped().select(schema.change);
		const line = lines.find((l) => l.id === r.change)!;
		expect(lines.some((l) => l.table_name === 'sheet_stack' && l.batch === line.batch)).toBe(true);
	});

	test('an identical re-save saves, and its Undo leaves the answer', async () => {
		const [a] = await bookingsOf(CASEY);
		await save([a.key]);
		const r = await save([a.key]);
		expect(r).toMatchObject({ ok: true });
		if (!r.ok) throw new Error('saved');
		expect(typeof r.change).toBe('string');
		expect(await undo(db, orgId, r.change, BY)).toMatchObject({ ok: true });
		expect(await planFor(db, orgId, a.key)).toMatchObject({ has: 'dropoff', sheets: 40 });
		expect(await runsOf(CASEY)).toHaveLength(1);
	});

	test('moved: a pickup on one booking keeps the drop-off address another booking still needs (ledger Task 5)', async () => {
		const [a, b] = await bookingsOf(CASEY);
		await save([a.key]);
		await save([b.key], { has: 'pickup', sheets: 30, deliverTo: null, wantBy: null, pickupAt: 'office front desk' });
		const [req] = (await requestsOf(CASEY)).filter((r) => !r.delivered);
		expect(req).toMatchObject({ home_address: '12 Sample St NE', who_delivers: null, sheets_needed: 30 });
		expect((await runsOf(CASEY))[0]).toMatchObject({ where_text: '12 Sample St NE' });
		// Once the drop-off booking is a pickup too, the request follows the pickup.
		await save([a.key], { has: 'pickup', sheets: 30, deliverTo: null, wantBy: null, pickupAt: 'office front desk' });
		const [after] = (await requestsOf(CASEY)).filter((r) => !r.delivered);
		expect(after).toMatchObject({ home_address: 'office front desk', who_delivers: 'Volunteer picks up' });
	});

	test('moved: a cancelled booking\'s old drop-off does not hold the request against a new pickup', async () => {
		const [a, b] = await bookingsOf(CASEY);
		await save([a.key]);
		await forOrg(db, orgId).update(schema.booking, { state: 'cancelled' }, eq(schema.booking.source_key, a.key));
		await save([b.key], { has: 'pickup', sheets: 30, deliverTo: null, wantBy: null, pickupAt: 'office front desk' });
		const [req] = (await requestsOf(CASEY)).filter((r) => !r.delivered);
		expect(req).toMatchObject({ home_address: 'office front desk', who_delivers: 'Volunteer picks up' });
	});

	test('moved: a pickup joins the waiting list as "Volunteer picks up", with no run', async () => {
		const [a] = await bookingsOf(CASEY);
		await save([a.key], { has: 'pickup', sheets: 30, deliverTo: null, wantBy: null, pickupAt: 'office front desk' });
		const [req] = (await requestsOf(CASEY)).filter((r) => !r.delivered);
		expect(req).toMatchObject({ sheets_needed: 30, home_address: 'office front desk', who_delivers: 'Volunteer picks up' });
		expect(await runsOf(CASEY)).toEqual([]);
	});

	test('moved: an undelivered request from before the move is reused', async () => {
		const [a] = await bookingsOf(BLAKE);
		await save([a.key]);
		const waiting = (await requestsOf(BLAKE)).filter((r) => !r.delivered);
		expect(waiting.map((r) => r.source_key)).toEqual(['sheetlog:S0004']);
	});

	test('a matched person\'s drop-off with the address to come saves with no address', async () => {
		const [a] = await bookingsOf(CASEY);
		const r = await save([a.key], { ...DROP, deliverTo: null, addressLater: true }, `volunteer:${CASEY}`);
		expect(r).toMatchObject({ ok: true });
		const plan = (await planFor(db, orgId, a.key))!;
		expect(plan.deliver_to).toBeNull();
		expect(sheetTag({ plan, assigned: false, delivered: false, setupOnFile: null, hasAddress: !!plan.deliver_to, shiftDate: a.date, today: '2025-11-20' })).toEqual({
			words: 'No address',
			tone: 'act'
		});
	});

	test('Undo of an answer on two bookings removes both plans and the new stack', async () => {
		const [a, b] = await bookingsOf(CASEY);
		const r = await save([a.key, b.key]);
		if (!r.ok) throw new Error('saved');
		const lines = await scoped().select(schema.change);
		const batches = new Set(lines.filter((l) => l.table_name !== 'booking').map((l) => l.batch));
		expect(batches.size).toBe(1);
		expect([...batches][0]).not.toBeNull();
		expect(await undo(db, orgId, r.change, BY)).toMatchObject({ ok: true });
		expect(await plansFor(db, orgId, CASEY)).toEqual([]);
		expect(await stacks()).toEqual([]);
		expect((await requestsOf(CASEY)).filter((x) => !x.delivered)).toEqual([]);
		expect(await runsOf(CASEY)).toEqual([]);
	});

	test('no handoff is written by a plan', async () => {
		const before = (await scoped().select(schema.handoff)).length;
		const [a, b] = await bookingsOf(CASEY);
		await save([a.key]);
		await save([b.key], { has: 'have', sheets: 20, deliverTo: null, wantBy: null, pickupAt: null });
		expect((await scoped().select(schema.handoff)).length).toBe(before);
	});
});

describe('the way back', () => {
	beforeEach(() => group('moved'));

	test('a pickup needs an address, from the answer or People', async () => {
		const [a] = await bookingsOf(CASEY);
		await save([a.key], { has: 'have', sheets: 20, deliverTo: null, wantBy: null, pickupAt: null });
		const r = await saveReturn(db, orgId, BY, [a.key], { how: 'pickup', where: null });
		expect(r).toMatchObject({ ok: true });
		expect(await planFor(db, orgId, a.key)).toMatchObject({ return_how: 'pickup', return_where: '300 Example St NE' });
		await scoped().update(schema.person, { home_address: null, unit: null }, eq(schema.person.source_key, CASEY));
		expect(await saveReturn(db, orgId, BY, [a.key], { how: 'pickup', where: ' ' })).toEqual({ ok: false, why: 'We need an address to come to.' });
	});

	test('addressLater keeps a pickup with no address, never the one on People', async () => {
		const [a] = await bookingsOf(CASEY);
		await save([a.key], { has: 'have', sheets: 20, deliverTo: null, wantBy: null, pickupAt: null });
		expect(await saveReturn(db, orgId, BY, [a.key], { how: 'pickup', where: ' ', addressLater: true })).toMatchObject({ ok: true });
		expect(await planFor(db, orgId, a.key)).toMatchObject({ return_how: 'pickup', return_where: null });
		expect(await saveReturn(db, orgId, BY, [a.key], { how: 'pickup', where: '9 Made Up Rd', addressLater: true })).toMatchObject({ ok: true });
		expect(await planFor(db, orgId, a.key)).toMatchObject({ return_where: '9 Made Up Rd' });
	});

	test('one Undo reverses the way back on every booking', async () => {
		const [a, b] = await bookingsOf(CASEY);
		await save([a.key, b.key]);
		const r = await saveReturn(db, orgId, BY, [a.key, b.key], { how: 'dropoff', where: 'office front desk' });
		if (!r.ok) throw new Error('saved');
		expect((await plansFor(db, orgId, CASEY)).map((p) => p.return_how)).toEqual(['dropoff', 'dropoff']);
		expect(await undo(db, orgId, r.change, BY)).toMatchObject({ ok: true });
		expect((await plansFor(db, orgId, CASEY)).map((p) => p.return_how)).toEqual(['pickup', 'pickup']);
	});
});

describe('modes', () => {
	test('mirror refuses', async () => {
		await group('mirror');
		const [a] = await bookingsOf(CASEY);
		expect((await save([a.key])).ok).toBe(false);
		expect((await saveReturn(db, orgId, BY, [a.key], { how: 'later', where: null })).ok).toBe(false);
		expect(await scoped().select(schema.sheet_plan)).toEqual([]);
	});

	test('synced: the answer alone writes the request to the Sheet log, with no Who delivers (2026-12-09)', async () => {
		vi.spyOn(console, 'log').mockImplementation(() => {});
		const wb = syncedWorkbook();
		const sh = wb['Sheet log'][0] as string[];
		// Casey has no Sheet log row of their own, so the stack claims the open row S0009.
		wb['Sheet log'] = wb['Sheet log'].filter((r) => r[sh.indexOf('Circulator')] !== 'Casey Placeholder');
		wb['Sheet log'].push(sh.map((h) => (h === 'ID' ? 'S0009' : null)));
		await group('synced', shown(wb, syncedCompute));
		const g = sheetsHolding(wb, syncedCompute);
		const [a] = await bookingsOf(CASEY);
		const r = await saveSheetPlan(db, orgId, BY, [a.key], DROP, { now: NOW, writer: g.writer });
		expect(r).toMatchObject({ ok: true });
		// The answer reaches the Sheet log at once: the organizers work in the workbook (2026-12-09).
		const first = (await scoped().select(schema.sheet_write)).filter((w) => w.tab === 'Sheet log');
		expect(first.map((w) => w.sheet_id)).toEqual(['S0009']);
		expect(first[0].cells).toEqual({ Circulator: 'Casey Placeholder', Sheets: '40', 'Handoff location': '12 Sample St NE' });
		// No request and no run: a synced group's waiting list is the Sheet log.
		expect((await requestsOf(CASEY)).filter((x) => x.source_key.startsWith('app:'))).toEqual([]);
		expect(await runsOf(CASEY)).toEqual([]);
		// A re-answer on the same booking changes the count before a giver is named.
		await saveSheetPlan(db, orgId, BY, [a.key], { ...DROP, sheets: 45 }, { now: NOW, writer: g.writer });
		const counted = (await scoped().select(schema.sheet_write)).filter((w) => w.tab === 'Sheet log');
		expect(counted.at(-1)!.cells).toEqual({ Sheets: '45' });
		// Once a giver is named, the next save writes the stack: syncStack runs on every save.
		const plan = (await planFor(db, orgId, a.key))!;
		await scoped().update(
			schema.sheet_plan,
			{ assigned_at: NOW, giver_kind: 'runner', giver: 'Alex Sample' },
			eq(schema.sheet_plan.id, plan.id)
		);
		await saveSheetPlan(db, orgId, BY, [a.key], { ...DROP, sheets: 45 }, { now: NOW, writer: g.writer });
		const writes = (await scoped().select(schema.sheet_write)).filter((w) => w.tab === 'Sheet log');
		expect(new Set(writes.map((w) => w.sheet_id))).toEqual(new Set(['S0009']));
		const log = g.wb['Sheet log'];
		const h = log[0] as string[];
		const row = log.find((x) => x[h.indexOf('ID')] === 'S0009')!;
		expect({ sheets: String(row[h.indexOf('Sheets')]), who: row[h.indexOf('Who delivers')], to: row[h.indexOf('Handoff location')] }).toEqual({
			sheets: '45',
			who: 'Alex Sample',
			to: '12 Sample St NE'
		});
	});
});

describe('moving a booking key', () => {
	test('a plan, a report, and an open ask follow their booking; a closed ask stays put', async () => {
		await group('moved');
		const [a] = await bookingsOf(CASEY);
		await save([a.key]);
		await scoped().insert(schema.shift_report, { booking_key: a.key, person_key: CASEY, shift_key: 'shift:made-up', went: 'yes', answered_by: BY });
		const [openAsk] = await scoped().insert(schema.sheet_ask, { person_key: CASEY, count: 4, how: 'pickup', asked_at: NOW, booking_key: a.key });
		const [closedAsk] = await scoped().insert(schema.sheet_ask, { person_key: CASEY, count: 2, how: 'pickup', asked_at: NOW, booking_key: a.key, closed_at: NOW });
		await moveBookingKey(db, orgId, a.key, 'row:made-up-new');
		expect(await planFor(db, orgId, a.key)).toBeNull();
		expect((await planFor(db, orgId, 'row:made-up-new'))?.person_key).toBe(CASEY);
		const reports = await scoped().select(schema.shift_report);
		expect(reports.map((x) => x.booking_key)).toEqual(['row:made-up-new']);
		const asks = await scoped().select(schema.sheet_ask);
		expect(asks.find((x) => x.id === openAsk.id)?.booking_key).toBe('row:made-up-new');
		expect(asks.find((x) => x.id === closedAsk.id)?.booking_key).toBe(a.key);
	});
});

const ALEX = 'email:alex@example.org';
const SPOT = 'Sample Tenants Union';
const DAY = '2026-12-10';

/** Alex Sample, marked "Can deliver and pick up petition sheets", and the partner group as a drop spot. */
async function runnerAndSpot() {
	await scoped().insert(schema.person, { source_key: ALEX, source_row: 0, name: 'Alex Sample', can_run_sheets: true });
	await db.update(schema.org).set({ drop_spots: [{ name: SPOT, taker: null }], print_own: true }).where(eq(schema.org.id, orgId));
}

/**
 * A synced group where Casey has no Sheet log row, so the stack claims the open
 * row S0009; with `typed`, S0009 holds Casey's name as Dennis typed it, so the
 * stack links it and keeps it after a clear.
 */
async function syncedCasey(typed = false) {
	vi.spyOn(console, 'log').mockImplementation(() => {});
	const wb = syncedWorkbook();
	const sh = wb['Sheet log'][0] as string[];
	wb['Sheet log'] = wb['Sheet log'].filter((r) => r[sh.indexOf('Circulator')] !== 'Casey Placeholder');
	wb['Sheet log'].push(sh.map((h) => (h === 'ID' ? 'S0009' : typed && h === 'Circulator' ? 'Casey Placeholder' : null)));
	await group('synced', shown(wb, syncedCompute));
	await runnerAndSpot();
	return sheetsHolding(wb, syncedCompute);
}

describe('naming the giver (G8)', () => {
	const assign = (key: string, giver: Parameters<typeof markAssigned>[4], g?: ReturnType<typeof sheetsHolding>) =>
		markAssigned(db, orgId, BY, key, giver, { now: NOW, writer: g?.writer });

	test('every key to stop 3 names a giver', async () => {
		await group('moved');
		await runnerAndSpot();
		const [a] = await bookingsOf(CASEY);
		await save([a.key]);
		expect(await assign(a.key, { kind: 'spot', who: null, day: DAY })).toEqual({ ok: false, why: 'Choose who gets Casey the sheets.' });
		expect(await assign(a.key, { kind: 'member', who: '  ', day: null })).toEqual({ ok: false, why: 'Choose who gets Casey the sheets.' });
		expect(await planFor(db, orgId, a.key)).toMatchObject({ assigned_at: null, giver_kind: null, giver: null });
	});

	test('moved: a runner is named through a planned run, not here', async () => {
		await group('moved');
		await runnerAndSpot();
		const [a] = await bookingsOf(CASEY);
		await save([a.key]);
		expect(await assign(a.key, { kind: 'runner', who: ALEX, day: DAY })).toEqual({ ok: false, why: 'Plan the drop-off to name a runner.' });
		expect(await planFor(db, orgId, a.key)).toMatchObject({ assigned_at: null, giver_kind: null });
	});

	test('a sheets answer over the shared ceiling is refused (re-check 4)', async () => {
		await group('moved');
		const [a] = await bookingsOf(AVERY);
		expect(await save([a.key], { ...DROP, sheets: 10_001 })).toEqual({ ok: false, why: 'Type a number of sheets.' });
		expect(await save([a.key], { ...DROP, sheets: 10_000 })).toMatchObject({ ok: true });
	});

	test('confirming their own sheets needs a count of 1 or more', async () => {
		await group('moved');
		const [a] = await bookingsOf(AVERY);
		await save([a.key], { has: 'have', sheets: 20, deliverTo: null, wantBy: null, pickupAt: null });
		const before = (await scoped().select(schema.handoff)).length;
		for (const n of [0, -3, 2.5]) {
			expect(await confirmOwn(db, orgId, BY, AVERY, n, { now: NOW })).toEqual({ ok: false, why: 'Type a number of sheets.' });
		}
		expect((await scoped().select(schema.handoff)).length).toBe(before);
		expect(await planFor(db, orgId, a.key)).toMatchObject({ giver_kind: null });
	});

	test('mirror refuses', async () => {
		await group('mirror');
		const [a] = await bookingsOf(CASEY);
		expect(await assign(a.key, { kind: 'own', who: null, day: null })).toEqual({ ok: false, why: 'Change it in the workbook.' });
	});

	test('synced: naming a drop spot starts the stack on the Sheet log', async () => {
		const g = await syncedCasey();
		const [a] = await bookingsOf(CASEY);
		await saveSheetPlan(db, orgId, BY, [a.key], DROP, { now: NOW, writer: g.writer });
		// The answer took the row already (2026-12-09), with no Who delivers.
		const answered = await scoped().select(schema.sheet_write);
		expect(answered.map((w) => w.sheet_id)).toEqual(['S0009']);
		expect(answered[0].cells).not.toHaveProperty('Who delivers');
		const r = await assign(a.key, { kind: 'spot', who: SPOT, day: DAY }, g);
		expect(r).toMatchObject({ ok: true });
		expect(await planFor(db, orgId, a.key)).toMatchObject({ giver_kind: 'spot', giver: SPOT, giver_day: DAY, assigned_by: BY });
		const lines = await scoped().select(schema.change);
		expect(lines.some((l) => l.words === 'Sample Tenants Union hands Casey the sheets.')).toBe(true);
		const writes = await scoped().select(schema.sheet_write);
		expect(writes.map((w) => w.sheet_id)).toEqual(['S0009', 'S0009']);
		// Naming the giver writes the giver's name over the answer's cells, never a day (2026-12-09).
		expect(writes.find((w) => w.id !== answered[0].id)!.cells).toEqual({ 'Who delivers': SPOT });
		const log = g.wb['Sheet log'];
		const h = log[0] as string[];
		const row = log.find((x) => x[h.indexOf('ID')] === 'S0009')!;
		expect(row[h.indexOf('Circulator')]).toBe('Casey Placeholder');
		expect(String(row[h.indexOf('Sheets')])).toBe('40');
		expect(row[h.indexOf('Handoff location')]).toBe('12 Sample St NE');
	});

	test("synced: a runner's person key is a giver with no run", async () => {
		const g = await syncedCasey();
		const [a] = await bookingsOf(CASEY);
		await saveSheetPlan(db, orgId, BY, [a.key], DROP, { now: NOW, writer: g.writer });
		// A runner key of someone not marked to run sheets is refused.
		expect(await assign(a.key, { kind: 'runner', who: BLAKE, day: DAY }, g)).toEqual({ ok: false, why: 'That person is not marked "Can deliver and pick up petition sheets".' });
		expect(await assign(a.key, { kind: 'runner', who: ALEX, day: DAY }, g)).toMatchObject({ ok: true });
		expect(await planFor(db, orgId, a.key)).toMatchObject({ giver_kind: 'runner', giver: ALEX });
		const w = (await scoped().select(schema.sheet_write)).at(-1)!;
		expect(w.cells).toMatchObject({ 'Who delivers': 'Alex Sample' });
		expect(await scoped().select(schema.sheet_run)).toEqual([]);
	});

	test('synced: Sheets are ready for Jules writes Volunteer picks up and the place', async () => {
		const g = await syncedCasey();
		const [a] = await bookingsOf(CASEY);
		await saveSheetPlan(db, orgId, BY, [a.key], { has: 'pickup', sheets: 30, deliverTo: null, wantBy: null, pickupAt: 'office front desk' }, { now: NOW, writer: g.writer });
		expect(await assign(a.key, { kind: 'spot', who: SPOT, day: DAY }, g)).toMatchObject({ ok: true });
		const [w] = await scoped().select(schema.sheet_write);
		expect(w.cells).toMatchObject({ Circulator: 'Casey Placeholder', Sheets: '30', 'Who delivers': 'Volunteer picks up', 'Handoff location': 'office front desk' });
	});

	test('synced: Yes, Quinn prints their own sets the giver own and writes nothing', async () => {
		const g = await syncedCasey();
		const [a] = await bookingsOf(CASEY);
		await saveSheetPlan(db, orgId, BY, [a.key], { has: 'print', sheets: 15, deliverTo: null, wantBy: null, pickupAt: null }, { now: NOW, writer: g.writer });
		const before = (await scoped().select(schema.handoff)).length;
		const r = await confirmOwn(db, orgId, BY, CASEY, 15, { now: NOW, writer: g.writer });
		expect(r).toMatchObject({ ok: true });
		expect(await planFor(db, orgId, a.key)).toMatchObject({ giver_kind: 'own', giver: null, assigned_by: BY });
		expect((await planFor(db, orgId, a.key))?.assigned_at).not.toBeNull();
		expect(await scoped().select(schema.sheet_write)).toEqual([]);
		expect((await scoped().select(schema.handoff)).length).toBe(before);
	});

	test('moved: Yes, Avery has 20 writes one Blank sheets delivered handoff, with Undo', async () => {
		await group('moved');
		const [a] = await bookingsOf(AVERY);
		await save([a.key], { has: 'have', sheets: 20, deliverTo: null, wantBy: null, pickupAt: null });
		const before = await scoped().select(schema.handoff);
		const r = await confirmOwn(db, orgId, BY, AVERY, 20, { now: NOW });
		expect(r).toMatchObject({ ok: true });
		const added = (await scoped().select(schema.handoff)).filter((h) => !before.some((b) => b.id === h.id));
		expect(added).toHaveLength(1);
		expect(added[0]).toMatchObject({ person_key: AVERY, what_happened: 'Blank sheets delivered', handed_by_or_to: 'Already had them', sheets: 20, signatures: null });
		expect(await planFor(db, orgId, a.key)).toMatchObject({ giver_kind: 'own', giver: null });
		if (!r.ok) throw new Error('saved');
		expect(await undo(db, orgId, r.change, BY)).toMatchObject({ ok: true });
		expect((await scoped().select(schema.handoff)).length).toBe(before.length);
		expect(await planFor(db, orgId, a.key)).toMatchObject({ assigned_at: null, giver_kind: null });
	});

	test('synced: once the stack is linked, Undo of the giver and then of the answer both go through', async () => {
		const g = await syncedCasey(true);
		const [a] = await bookingsOf(CASEY);
		const saved = await saveSheetPlan(db, orgId, BY, [a.key], DROP, { now: NOW, writer: g.writer });
		if (!saved.ok) throw new Error('saved');
		const r = await assign(a.key, { kind: 'spot', who: SPOT, day: DAY }, g);
		if (!r.ok) throw new Error('assigned');
		const [stack] = await stacks();
		// The link is system state (PF10): it never blocks the answer's Undo.
		expect(stack.sheet_log_id).toBe('S0009');
		expect(await undoWithSheetLog(db, orgId, r.change, BY)).toMatchObject({ ok: true });
		await flush(db, orgId, NOW, g.writer);
		// Dennis typed Circulator, so the cleared row stays linked.
		expect((await stacks())[0].sheet_log_id).toBe('S0009');
		// The giver's Undo leaves the answer's own cells (2026-12-09) and clears the app's Who delivers.
		const log0 = g.wb['Sheet log'];
		const h0 = log0[0] as string[];
		const row0 = log0.find((x) => x[h0.indexOf('ID')] === 'S0009')!;
		expect(String(row0[h0.indexOf('Sheets')])).toBe('40');
		expect(row0[h0.indexOf('Who delivers')] ?? '').toBe('');
		expect(await undoWithSheetLog(db, orgId, saved.change, BY)).toMatchObject({ ok: true });
		await flush(db, orgId, NOW, g.writer);
		expect(await stacks()).toEqual([]);
		expect(await plansFor(db, orgId, CASEY)).toEqual([]);
		// The answer's Undo removes its stack and blanks the app's cells on the row it held, so no Sheet log cell is left behind.
		const log = g.wb['Sheet log'];
		const h = log[0] as string[];
		const row = log.find((x) => x[h.indexOf('ID')] === 'S0009')!;
		for (const header of ['Sheets', 'Drop-off/pickup scheduled', 'Who delivers', 'Handoff location']) expect(row[h.indexOf(header)] ?? '').toBe('');
	});

	test('Undo of naming the giver clears it', async () => {
		await group('moved');
		await runnerAndSpot();
		const [a, b] = await bookingsOf(CASEY);
		await save([a.key, b.key]);
		const r = await assign(a.key, { kind: 'spot', who: SPOT, day: DAY });
		if (!r.ok) throw new Error('saved');
		expect((await plansFor(db, orgId, CASEY)).map((p) => p.giver_kind)).toEqual(['spot', 'spot']);
		const lines = await scoped().select(schema.change);
		const batch = lines.find((l) => l.id === r.change)!.batch;
		expect(batch).not.toBeNull();
		expect(lines.filter((l) => l.batch === batch && l.table_name === 'sheet_plan')).toHaveLength(2);
		expect(await undo(db, orgId, r.change, BY)).toMatchObject({ ok: true });
		const plans = await plansFor(db, orgId, CASEY);
		expect(plans.map((p) => [p.giver_kind, p.giver, p.assigned_at, p.giver_day])).toEqual([
			[null, null, null, null],
			[null, null, null, null]
		]);
	});
});

describe('drop spot settings', () => {
	test('two drop spots with one name, in any case, are refused by name', async () => {
		await group('moved');
		const spots = [
			{ name: 'Sample Tenants Union', taker: null },
			{ name: '  sample tenants UNION ', taker: null }
		];
		expect(await saveSheetSettings(db, orgId, BY, { spots, printOwn: false })).toEqual({
			ok: false,
			why: 'Two places are both called Sample Tenants Union. Give each its own name.'
		});
		const [g] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
		expect(g.drop_spots ?? []).toEqual([]);
		expect(await saveSheetSettings(db, orgId, BY, { spots: [spots[0], { name: 'Sample Library', taker: null }], printOwn: false })).toMatchObject({ ok: true });
	});
});

describe('synced drop-off note fills People Drop-off instructions (2026-12-14)', () => {
	const PLAZA_EARLY = 'shift:place:test plaza:2025-12-05:07:00-08:00';

	function withPeopleIds(wb: Workbook): Workbook {
		const people = wb['People'].map((row, i) => [...row, i === 0 ? 'ID' : `pid${i + 1}`]);
		return { ...wb, People: people };
	}

	async function setupSynced(caseyDropOff: string | null = null) {
		vi.spyOn(console, 'log').mockImplementation(() => {});
		vi.spyOn(console, 'error').mockImplementation(() => {});
		let wb = withPeopleIds(syncedWorkbook());
		if (caseyDropOff !== null) {
			const ph = wb['People'][0] as string[];
			wb['People'].find((r) => r[ph.indexOf('Name')] === 'Casey Placeholder')![ph.indexOf('Drop-off instructions')] = caseyDropOff;
		}
		wb = withExtraColumn(wb, 'Sheet log', 'Delivery instructions', wb['Sheet log'][0].length);
		const sh = wb['Sheet log'][0] as string[];
		wb['Sheet log'] = wb['Sheet log'].filter((r) => r[sh.indexOf('Circulator')] !== 'Casey Placeholder');
		wb['Sheet log'].push(sh.map((h) => (h === 'ID' ? 'S0009' : null)));
		await group('synced', shown(wb, syncedCompute));
		return sheetsHolding(wb, syncedCompute);
	}

	const peopleCell = (g: ReturnType<typeof sheetsHolding>, name: string, header: string) => {
		const grid = g.wb['People'];
		const h = grid[0] as string[];
		return grid.find((r) => r[h.indexOf('Name')] === name)?.[h.indexOf(header)] ?? null;
	};
	const logCell = (g: ReturnType<typeof sheetsHolding>, id: string, header: string) => {
		const grid = g.wb['Sheet log'];
		const h = grid[0] as string[];
		return grid.find((r) => r[h.indexOf('ID')] === id)?.[h.indexOf(header)] ?? null;
	};

	test('booking with a note queues a People Drop-off instructions write when blank, and still writes the Sheet log', async () => {
		const g = await setupSynced();
		const taken = await takeSpots(db, orgId, 'America/New_York', {
			personKey: CASEY,
			shiftKeys: [PLAZA_EARLY],
			sheets: { have: false, count: 4, how: 'dropoff', instructions: 'Ring bell twice' },
			by: `volunteer:${CASEY}`,
			now: NOW,
			writer: g.writer
		});
		expect(taken.booked).toEqual([PLAZA_EARLY]);
		const writes = await scoped().select(schema.sheet_write);
		const peopleWrites = writes.filter((w) => w.tab === 'People');
		expect(peopleWrites).toHaveLength(1);
		expect(peopleWrites[0].cells).toEqual({ 'Drop-off instructions': 'Ring bell twice' });
		expect(peopleWrites[0].expect).toMatchObject({ Name: 'Casey Placeholder', 'Drop-off instructions': '' });
		expect(peopleWrites[0].written_at).not.toBeNull();
		expect(peopleCell(g, 'Casey Placeholder', 'Drop-off instructions')).toBe('Ring bell twice');
		expect(logCell(g, 'S0009', 'Delivery instructions')).toBe('Ring bell twice');
		expect((await scoped().select(schema.person, eq(schema.person.source_key, CASEY)))[0].drop_off_instructions).toBe('Ring bell twice');
		expect((await runRead(db, orgId, new Date(NOW.getTime() + 60_000), g.fetch, { token })).ok).toBe(true);
		expect((await scoped().select(schema.person, eq(schema.person.source_key, CASEY)))[0].drop_off_instructions).toBe('Ring bell twice');
	});

	test('booking with a note does not queue or overwrite People when the cell already has text', async () => {
		const g = await setupSynced('Leave on porch');
		const taken = await takeSpots(db, orgId, 'America/New_York', {
			personKey: CASEY,
			shiftKeys: [PLAZA_EARLY],
			sheets: { have: false, count: 4, how: 'dropoff', instructions: 'Use side gate' },
			by: `volunteer:${CASEY}`,
			now: NOW,
			writer: g.writer
		});
		expect(taken.booked).toEqual([PLAZA_EARLY]);
		const writes = await scoped().select(schema.sheet_write);
		expect(writes.filter((w) => w.tab === 'People')).toEqual([]);
		expect(peopleCell(g, 'Casey Placeholder', 'Drop-off instructions')).toBe('Leave on porch');
		expect(logCell(g, 'S0009', 'Delivery instructions')).toBe('Use side gate');
	});

	test('booking with a note queues no People write and does not error when People has no Drop-off instructions column', async () => {
		const g = await setupSynced();
		const [run] = await scoped().select(schema.import_run);
		const peopleCols = { ...run.columns!.People };
		delete peopleCols['Drop-off instructions'];
		await scoped().update(schema.import_run, { columns: { ...run.columns!, People: peopleCols } }, eq(schema.import_run.id, run.id));

		const taken = await takeSpots(db, orgId, 'America/New_York', {
			personKey: CASEY,
			shiftKeys: [PLAZA_EARLY],
			sheets: { have: false, count: 4, how: 'dropoff', instructions: 'Ring bell twice' },
			by: `volunteer:${CASEY}`,
			now: NOW,
			writer: g.writer
		});
		expect(taken.booked).toEqual([PLAZA_EARLY]);
		expect((await scoped().select(schema.sheet_write)).filter((w) => w.tab === 'People')).toEqual([]);
		expect(logCell(g, 'S0009', 'Delivery instructions')).toBe('Ring bell twice');
		expect((await scoped().select(schema.person, eq(schema.person.source_key, CASEY)))[0].drop_off_instructions).toBeNull();
	});

	test('booking with a note holds without overwriting when an organizer edited People after the last read, and never logs the note', async () => {
		const err = vi.spyOn(console, 'error').mockImplementation(() => {});
		const log = vi.spyOn(console, 'log').mockImplementation(() => {});
		const g = await setupSynced();
		const ph = g.wb['People'][0] as string[];
		g.wb['People'].find((r) => r[ph.indexOf('Name')] === 'Casey Placeholder')![ph.indexOf('Drop-off instructions')] = 'Call from lobby';

		const taken = await takeSpots(db, orgId, 'America/New_York', {
			personKey: CASEY,
			shiftKeys: [PLAZA_EARLY],
			sheets: { have: false, count: 4, how: 'dropoff', instructions: 'Secret gate 9876' },
			by: `volunteer:${CASEY}`,
			now: NOW,
			writer: g.writer
		});
		expect(taken.booked).toEqual([PLAZA_EARLY]);
		expect(peopleCell(g, 'Casey Placeholder', 'Drop-off instructions')).toBe('Call from lobby');
		const [pw] = (await scoped().select(schema.sheet_write)).filter((w) => w.tab === 'People');
		expect(pw.held_at).not.toBeNull();
		expect(pw.written_at).toBeNull();
		const logged = [...log.mock.calls, ...err.mock.calls].flat().join('\n');
		expect(logged).not.toContain('Secret gate 9876');
		expect(logged).not.toContain('Call from lobby');
	});
});
