import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, test, vi } from 'vitest';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { placePerson } from '../../src/lib/server/app/book';
import { undo } from '../../src/lib/server/app/history';
import { askMore, newestOpenAsk, openAsks } from '../../src/lib/server/app/moreSheets';
import { FOR_SHIFT_HEADER, type Workbook } from '../../src/lib/workbook/shape';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { sheetsHolding, shown } from '../helpers/fakeSheets';
import { withExtraColumn } from '../fixtures/workbook';
import { syncedCompute, syncedWorkbook } from '../helpers/syncedWorkbook';

type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;

const ZONE = 'America/New_York';
const NOW = new Date('2025-12-02T15:00:00Z');
const DEVON = 'email:devon@example.org';
const CASEY = 'email:casey@example.org';
const PLAZA_FRI = 'shift:place:test plaza:2025-12-05:11:00-14:00';
const LATE = 'shift:place:test plaza:2025-12-09:11:00-14:00';
const CASEY_THU = 'row:id4';

afterEach(() => vi.restoreAllMocks());

async function group(mode: 'moved' | 'synced' = 'moved', wb?: Parameters<typeof seededGroup>[1]) {
	db = await testDb();
	orgId = await seededGroup(db, wb);
	await db.update(schema.org).set({ mode, petition_on: true }).where(eq(schema.org.id, orgId));
}

const scoped = () => forOrg(db, orgId);
const theGroup = async () => (await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0];
const ask = async (personKey: string, bookingKey: string, count: number, how: 'pickup' | 'dropoff', now = NOW, deliveryInstructions?: string | null) =>
	askMore(db, await theGroup(), personKey, { bookingKey, count, how, deliveryInstructions }, now);
const asks = () => scoped().select(schema.sheet_ask);
const runsOf = (personKey: string) => scoped().select(schema.sheet_run, eq(schema.sheet_run.person_key, personKey));

/** Devon booked on Friday and on the Tuesday after, by an organizer. */
async function devonBooked() {
	await scoped().insert(schema.shift, { source_key: LATE, source_row: 0, place_key: 'place:test plaza', date: '2025-12-09', start_time: '11:00', end_time: '14:00', spots: 3 });
	for (const shiftKey of [LATE, PLAZA_FRI]) {
		const r = await placePerson(db, orgId, ZONE, { personKey: DEVON, shiftKey, pencil: false, source: 'organizer', by: 'organizer@example.org', now: NOW });
		expect(r.ok).toBe(true);
	}
	const bookings = await scoped().select(schema.booking, eq(schema.booking.person_key, DEVON));
	return {
		fri: bookings.find((b) => b.shift_key === PLAZA_FRI && b.state === 'booked')!.source_key,
		tue: bookings.find((b) => b.shift_key === LATE && b.state === 'booked')!.source_key
	};
}

describe('I need more sheets (D2, spec 4.5), moved', () => {
	test('an ask stores one row tied to the chosen shift', async () => {
		await group('moved');
		const { tue } = await devonBooked();
		const done = await ask(DEVON, tue, 3, 'pickup');
		const rows = await asks();
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({ id: done.id, person_key: DEVON, count: 3, how: 'pickup', booking_key: tue, closed_at: null, asked_at: NOW });
	});

	test('a pickup opens no run', async () => {
		await group('moved');
		const { fri } = await devonBooked();
		await ask(DEVON, fri, 3, 'pickup');
		expect(await runsOf(DEVON)).toEqual([]);
		expect((await asks())[0].run_id).toBeNull();
	});

	test('a drop-off opens an unassigned delivery run for the chosen shift date and stores its id', async () => {
		await group('moved');
		const { tue } = await devonBooked();
		await ask(DEVON, tue, 4, 'dropoff');
		const runs = await runsOf(DEVON);
		expect(runs).toHaveLength(1);
		expect(runs[0]).toMatchObject({ kind: 'delivery', runner_key: null, runner: null, sheets: 4, date: '2025-12-09', done_at: null });
		expect((await asks())[0].run_id).toBe(runs[0].id);
	});

	test('a second ask the same day for the same shift changes the open row instead of adding one (Review Focus 4)', async () => {
		await group('moved');
		const { fri } = await devonBooked();
		const first = await ask(DEVON, fri, 3, 'dropoff');
		const second = await ask(DEVON, fri, 6, 'dropoff', new Date('2025-12-02T20:00:00Z'));
		expect(second.id).toBe(first.id);
		const rows = await asks();
		expect(rows).toHaveLength(1);
		expect(rows[0].count).toBe(6);
		// One run, with the new count.
		const runs = await runsOf(DEVON);
		expect(runs).toHaveLength(1);
		expect(runs[0].sheets).toBe(6);
	});

	test('an ask for a different shift the same day is a new row', async () => {
		await group('moved');
		const { fri, tue } = await devonBooked();
		const first = await ask(DEVON, fri, 3, 'dropoff');
		const second = await ask(DEVON, tue, 5, 'dropoff', new Date('2025-12-02T20:00:00Z'));
		expect(second.id).not.toBe(first.id);
		const rows = await asks();
		expect(rows).toHaveLength(2);
		expect(rows.map((r) => [r.booking_key, r.count])).toEqual(
			expect.arrayContaining([
				[fri, 3],
				[tue, 5]
			])
		);
	});

	test('a drop-off served the same day is answered: the next ask is a new row with its own run (I1)', async () => {
		await group('moved');
		const { fri } = await devonBooked();
		const first = await ask(DEVON, fri, 3, 'dropoff', new Date('2025-12-02T14:00:00Z'));
		const [run] = await runsOf(DEVON);
		await scoped().update(schema.sheet_run, { runner: 'Rowan Sample', runner_key: 'email:rowan@example.org', done_at: new Date('2025-12-02T19:00:00Z') }, eq(schema.sheet_run.id, run.id));
		const second = await ask(DEVON, fri, 5, 'dropoff', new Date('2025-12-03T00:00:00Z'));
		expect(second.id).not.toBe(first.id);
		const rows = await asks();
		expect(rows.map((r) => r.count).sort()).toEqual([3, 5]);
		const runs = await runsOf(DEVON);
		expect(runs).toHaveLength(2);
		const fresh = runs.find((r) => r.id !== run.id)!;
		expect(fresh).toMatchObject({ sheets: 5, runner_key: null, done_at: null });
		expect(rows.find((r) => r.id === second.id)!.run_id).toBe(fresh.id);
		expect((await runsOf(DEVON)).find((r) => r.id === run.id)!.sheets).toBe(3);
	});

	test('a drop-off with a runner already named is answered: the next ask gets its own run (I1)', async () => {
		await group('moved');
		const { fri } = await devonBooked();
		const first = await ask(DEVON, fri, 3, 'dropoff');
		const [run] = await runsOf(DEVON);
		await scoped().update(schema.sheet_run, { runner: 'Rowan Sample', runner_key: 'email:rowan@example.org' }, eq(schema.sheet_run.id, run.id));
		const second = await ask(DEVON, fri, 6, 'dropoff', new Date('2025-12-02T20:00:00Z'));
		expect(second.id).not.toBe(first.id);
		const runs = await runsOf(DEVON);
		expect(runs).toHaveLength(2);
		expect(runs.find((r) => r.id === run.id)!.sheets).toBe(3);
		expect(runs.find((r) => r.id !== run.id)).toMatchObject({ sheets: 6, runner_key: null });
	});

	test('a pickup answered by a delivery after it is not merged into (I1)', async () => {
		await group('moved');
		const { fri } = await devonBooked();
		const first = await ask(DEVON, fri, 3, 'pickup', new Date('2025-12-02T14:00:00Z'));
		await scoped().insert(schema.sheet_run, { kind: 'delivery', person_key: DEVON, runner: 'Rowan Sample', date: '2025-12-02', sheets: 3, done_at: new Date('2025-12-02T18:00:00Z') });
		const second = await ask(DEVON, fri, 4, 'pickup', new Date('2025-12-02T22:00:00Z'));
		expect(second.id).not.toBe(first.id);
		expect(await asks()).toHaveLength(2);
	});

	test('a handoff dated the day of the ask answers it for the tag; a revised ask that day still changes the ungiven ask (final review I3, N6)', async () => {
		await group('synced', shown(syncedWorkbook(), syncedCompute));
		const caseyKey = (await scoped().select(schema.booking, eq(schema.booking.person_key, CASEY))).find((b) => b.state === 'booked')!.source_key;
		const first = await ask(CASEY, caseyKey, 3, 'pickup', new Date('2025-12-02T14:00:00Z'));
		expect((await newestOpenAsk(db, await theGroup(), CASEY, new Date('2025-12-02T16:00:00Z')))?.id).toBe(first.id);
		await scoped().insert(schema.handoff, { source_key: 'h-same-day', source_row: 2, person_key: CASEY, date: '2025-12-02', what_happened: 'Blank sheets delivered', sheets: 3 });
		expect(await newestOpenAsk(db, await theGroup(), CASEY, new Date('2025-12-02T16:00:00Z'))).toBeNull();
		// Nobody is named for it and the board still shows it, so the revised ask that day changes it: one ask, one lot.
		const second = await ask(CASEY, caseyKey, 4, 'pickup', new Date('2025-12-02T22:00:00Z'));
		expect(second.id).toBe(first.id);
		expect(await asks()).toHaveLength(1);
		expect((await asks())[0].count).toBe(4);
		// The accepted inverse: the drop logged that day still reads as answering it for the tag (decisions.md).
		expect(await newestOpenAsk(db, await theGroup(), CASEY, new Date('2025-12-02T23:00:00Z'))).toBeNull();
	});

	test('a drop logged that morning does not split a revised same-day drop-off: one waiting run, the new count (N6)', async () => {
		await group('moved');
		const { fri } = await devonBooked();
		await scoped().insert(schema.handoff, { source_key: 'h-morning', source_row: 2, person_key: DEVON, date: '2025-12-02', what_happened: 'Blank sheets delivered', sheets: 5 });
		const first = await ask(DEVON, fri, 2, 'dropoff', new Date('2025-12-02T18:00:00Z'));
		const second = await ask(DEVON, fri, 3, 'dropoff', new Date('2025-12-02T20:00:00Z'));
		expect(second.id).toBe(first.id);
		expect(await asks()).toHaveLength(1);
		const runs = await runsOf(DEVON);
		expect(runs).toHaveLength(1);
		expect(runs[0]).toMatchObject({ sheets: 3, runner_key: null, done_at: null });
		// The tag still waits for that run: the morning drop does not answer it.
		expect((await newestOpenAsk(db, await theGroup(), DEVON, new Date('2025-12-02T21:00:00Z')))?.id).toBe(first.id);
	});

	test('a pickup with nothing come since is merged into', async () => {
		await group('moved');
		const { fri } = await devonBooked();
		// A delivery done before the first ask does not answer it.
		await scoped().insert(schema.sheet_run, { kind: 'delivery', person_key: DEVON, runner: 'Rowan Sample', date: '2025-12-01', sheets: 3, done_at: new Date('2025-12-01T18:00:00Z') });
		const first = await ask(DEVON, fri, 3, 'pickup');
		const second = await ask(DEVON, fri, 4, 'pickup', new Date('2025-12-02T22:00:00Z'));
		expect(second.id).toBe(first.id);
		expect((await asks())[0].count).toBe(4);
	});

	test('a pickup the same day after a drop-off takes the unassigned run off the plan', async () => {
		await group('moved');
		const { fri } = await devonBooked();
		await ask(DEVON, fri, 3, 'dropoff');
		await ask(DEVON, fri, 3, 'pickup');
		expect(await runsOf(DEVON)).toEqual([]);
		expect((await asks())[0]).toMatchObject({ how: 'pickup', run_id: null });
	});

	test('an ask on another day is a new row', async () => {
		await group('moved');
		const { fri } = await devonBooked();
		await ask(DEVON, fri, 3, 'pickup');
		await ask(DEVON, fri, 2, 'pickup', new Date('2025-12-03T15:00:00Z'));
		expect(await asks()).toHaveLength(2);
		const newest = await newestOpenAsk(db, await theGroup(), DEVON, new Date('2025-12-03T16:00:00Z'));
		expect(newest?.count).toBe(2);
	});

	test('an ask with no valid booked shift is refused', async () => {
		await group('moved');
		await expect(ask(DEVON, 'row:not-a-shift', 2, 'dropoff')).rejects.toThrow('more sheets: no such shift');
	});

	test('one Undo takes back the ask and its run', async () => {
		await group('moved');
		const { fri } = await devonBooked();
		await ask(DEVON, fri, 3, 'dropoff');
		const [line] = (await scoped().select(schema.change)).filter((c) => c.table_name === 'sheet_ask');
		expect((await undo(db, orgId, line.id, 'organizer@example.org')).ok).toBe(true);
		expect(await asks()).toEqual([]);
		expect(await runsOf(DEVON)).toEqual([]);
	});

	test('openAsks lists the open asks, newest first', async () => {
		await group('moved');
		const { fri } = await devonBooked();
		const caseyKey = (await scoped().select(schema.booking, eq(schema.booking.person_key, CASEY))).find((b) => b.state === 'booked')!.source_key;
		await ask(DEVON, fri, 3, 'pickup');
		await ask(CASEY, caseyKey, 5, 'pickup', new Date('2025-12-02T18:00:00Z'));
		const closed = await ask(DEVON, fri, 1, 'pickup', new Date('2025-12-03T15:00:00Z'));
		await scoped().update(schema.sheet_ask, { closed_at: new Date('2025-12-04T15:00:00Z') }, eq(schema.sheet_ask.id, closed.id));
		expect((await openAsks(db, orgId)).map((a) => [a.person_key, a.count])).toEqual([
			[CASEY, 5],
			[DEVON, 3]
		]);
	});

	test('mirror and petition off refuse', async () => {
		await group('moved');
		const { fri } = await devonBooked();
		await db.update(schema.org).set({ petition_on: false }).where(eq(schema.org.id, orgId));
		await expect(ask(DEVON, fri, 3, 'pickup')).rejects.toThrow('more sheets is not on for this group');
		await db.update(schema.org).set({ petition_on: true, mode: 'mirror' }).where(eq(schema.org.id, orgId));
		await expect(ask(DEVON, fri, 3, 'pickup')).rejects.toThrow('more sheets is not on for this group');
		expect(await asks()).toEqual([]);
	});

	test('a count that is not a whole number from 1 to 500 is refused', async () => {
		await group('moved');
		const { fri } = await devonBooked();
		const caseyKey = (await scoped().select(schema.booking, eq(schema.booking.person_key, CASEY))).find((b) => b.state === 'booked')!.source_key;
		for (const n of [0, -1, 2.5, 501]) await expect(ask(DEVON, fri, n, 'pickup'), String(n)).rejects.toThrow('more sheets needs a count from 1 to 500');
		// 1 and 500 are taken; nothing refused was saved.
		await ask(DEVON, fri, 1, 'pickup');
		await ask(CASEY, caseyKey, 500, 'pickup');
		expect((await asks()).map((x) => x.count).sort((x, y) => x - y)).toEqual([1, 500]);
	});

	test('N7: drop-off instructions fill People when blank and never overwrite existing ones', async () => {
		await group('moved');
		const { fri, tue } = await devonBooked();
		await scoped().update(schema.person, { drop_off_instructions: null }, eq(schema.person.source_key, DEVON));
		await ask(DEVON, fri, 3, 'dropoff', NOW, 'Leave behind planter');
		expect((await scoped().select(schema.person, eq(schema.person.source_key, DEVON)))[0].drop_off_instructions).toBe('Leave behind planter');
		expect((await asks())[0].delivery_instructions).toBe('Leave behind planter');

		// Existing instructions on People stay intact when another shift asks with new text.
		await ask(DEVON, tue, 2, 'dropoff', NOW, 'Use side door');
		expect((await scoped().select(schema.person, eq(schema.person.source_key, DEVON)))[0].drop_off_instructions).toBe('Leave behind planter');
	});
});

describe('I need more sheets (D2, spec 4.5), synced', () => {
	test('opens no run, starts a new lot of paper with For shift and Top-up Notes, keeps booking Stack ID untouched', async () => {
		vi.spyOn(console, 'log').mockImplementation(() => {});
		let wb = syncedWorkbook();
		wb = withExtraColumn(wb, 'Sheet log', FOR_SHIFT_HEADER, wb['Sheet log'][0].length);
		wb = withExtraColumn(wb, 'Sheet log', 'Delivery instructions', wb['Sheet log'][0].length);
		await group('synced', shown(wb, syncedCompute));
		const g = sheetsHolding(wb, syncedCompute);
		const log = () => {
			const grid = g.wb['Sheet log'];
			const h = grid[0] as string[];
			return (id: string, header: string) => grid.find((r) => r[h.indexOf('ID')] === id)?.[h.indexOf(header)] ?? null;
		};
		const before = await scoped().select(schema.sheet_stack, eq(schema.sheet_stack.person_key, CASEY));
		const peopleNote = (await scoped().select(schema.person, eq(schema.person.source_key, CASEY)))[0].drop_off_instructions;
		await askMore(db, await theGroup(), CASEY, { bookingKey: CASEY_THU, count: 7, how: 'dropoff', deliveryInstructions: 'Ring bell twice' }, NOW, g.writer);
		// Without a People ID column, People is not written; the typed note goes to the Sheet log only.
		expect((await scoped().select(schema.person, eq(schema.person.source_key, CASEY)))[0].drop_off_instructions).toBe(peopleNote);
		expect(await runsOf(CASEY)).toEqual([]);
		const [row] = await asks();
		expect(row).toMatchObject({ run_id: null, booking_key: CASEY_THU, delivery_instructions: 'Ring bell twice' });
		const stacks = await scoped().select(schema.sheet_stack, eq(schema.sheet_stack.person_key, CASEY));
		expect(stacks).toHaveLength(before.length + 1);
		const made = stacks.find((s) => s.id === row.stack_id)!;
		expect(made).toMatchObject({ sheets: 7, closed_at: null });
		// A new lot gets its own row: never Casey's older row, which is delivered already.
		expect(made.sheet_log_id).not.toBeNull();
		expect(made.sheet_log_id).not.toBe('S0003');
		// The booking's own Stack ID was NOT pointed at the top-up row.
		const [caseyBooking] = await scoped().select(schema.booking, eq(schema.booking.source_key, CASEY_THU));
		expect(caseyBooking.stack_sheet_id).not.toBe(made.sheet_log_id);
		const writes = (await scoped().select(schema.sheet_write)).filter((w) => w.tab === 'Sheet log');
		expect(writes).toHaveLength(1);
		expect(writes[0].cells).toEqual({
			Circulator: 'Casey Placeholder',
			Sheets: '7',
			'Handoff location': '300 Example St NE',
			'Delivery instructions': 'Ring bell twice',
			Notes: 'Top-up for Thu Dec 4, Sample Library',
			'For shift': 'id4'
		});
		expect(writes[0].written_at).not.toBeNull();
		const id = made.sheet_log_id!;
		expect(String(log()(id, 'Sheets'))).toBe('7');
		expect(log()(id, 'For shift')).toBe('id4');
		expect(log()(id, 'Notes')).toBe('Top-up for Thu Dec 4, Sample Library');
		expect(log()(id, 'Drop-off/pickup scheduled') ?? '').toBe('');

		// The same day again for the same shift, as a pickup: the same stack, the new count, Volunteer picks up, and the app's address/instructions cleared.
		await askMore(db, await theGroup(), CASEY, { bookingKey: CASEY_THU, count: 9, how: 'pickup' }, new Date('2025-12-02T19:00:00Z'), g.writer);
		const again = await scoped().select(schema.sheet_stack, eq(schema.sheet_stack.person_key, CASEY));
		expect(again).toHaveLength(before.length + 1);
		expect(again.find((s) => s.id === row.stack_id)!.sheets).toBe(9);
		expect(String(log()(id, 'Sheets'))).toBe('9');
		expect(log()(id, 'Who delivers')).toBe('Volunteer picks up');
		expect(log()(id, 'Handoff location') ?? '').toBe('');
		expect(log()(id, 'Delivery instructions') ?? '').toBe('');
		expect(log()(id, 'For shift')).toBe('id4');
		expect(log()(id, 'Notes')).toBe('Top-up for Thu Dec 4, Sample Library');
		expect(log()(id, 'Drop-off/pickup scheduled') ?? '').toBe('');

		// Back to a drop-off: the Volunteer picks up the app wrote is cleared, and the address comes back.
		await askMore(db, await theGroup(), CASEY, { bookingKey: CASEY_THU, count: 9, how: 'dropoff' }, new Date('2025-12-02T20:00:00Z'), g.writer);
		expect(log()(id, 'Who delivers') ?? '').toBe('');
		expect(log()(id, 'Handoff location')).toBe('300 Example St NE');
	});

	function withPeopleIds(wb: Workbook): Workbook {
		const people = wb['People'].map((row, i) => [...row, i === 0 ? 'ID' : `pid${i + 1}`]);
		return { ...wb, People: people };
	}

	async function setupSyncedWithIds() {
		vi.spyOn(console, 'log').mockImplementation(() => {});
		vi.spyOn(console, 'error').mockImplementation(() => {});
		let wb = withPeopleIds(syncedWorkbook());
		wb = withExtraColumn(wb, 'Sheet log', FOR_SHIFT_HEADER, wb['Sheet log'][0].length);
		wb = withExtraColumn(wb, 'Sheet log', 'Delivery instructions', wb['Sheet log'][0].length);
		await group('synced', shown(wb, syncedCompute));
		return sheetsHolding(wb, syncedCompute);
	}

	const peopleCell = (g: ReturnType<typeof sheetsHolding>, name: string, header: string) => {
		const grid = g.wb['People'];
		const h = grid[0] as string[];
		return grid.find((r) => r[h.indexOf('Name')] === name)?.[h.indexOf(header)] ?? null;
	};

	test('more sheets with a note queues a People Drop-off instructions write when blank, and still writes the Sheet log', async () => {
		const g = await setupSyncedWithIds();
		await askMore(db, await theGroup(), CASEY, { bookingKey: CASEY_THU, count: 7, how: 'dropoff', deliveryInstructions: 'Ring bell twice' }, NOW, g.writer);
		const writes = await scoped().select(schema.sheet_write);
		const peopleWrites = writes.filter((w) => w.tab === 'People');
		expect(peopleWrites).toHaveLength(1);
		expect(peopleWrites[0].cells).toEqual({ 'Drop-off instructions': 'Ring bell twice' });
		expect(peopleWrites[0].expect).toMatchObject({ Name: 'Casey Placeholder', 'Drop-off instructions': '' });
		expect(peopleWrites[0].written_at).not.toBeNull();
		expect(peopleCell(g, 'Casey Placeholder', 'Drop-off instructions')).toBe('Ring bell twice');
		const logWrites = writes.filter((w) => w.tab === 'Sheet log');
		expect(logWrites).toHaveLength(1);
		expect(logWrites[0].cells['Delivery instructions']).toBe('Ring bell twice');
		expect((await scoped().select(schema.person, eq(schema.person.source_key, CASEY)))[0].drop_off_instructions).toBe('Ring bell twice');
	});

	test('more sheets with a note does not queue or overwrite People when the cell already has text', async () => {
		const g = await setupSyncedWithIds();
		const ph = g.wb['People'][0] as string[];
		g.wb['People'].find((r) => r[ph.indexOf('Name')] === 'Casey Placeholder')![ph.indexOf('Drop-off instructions')] = 'Leave on porch';
		// Re-seed from the updated workbook so the last read has the organizer's text.
		await group('synced', shown(g.wb, syncedCompute));
		const g2 = sheetsHolding(g.wb, syncedCompute);
		await askMore(db, await theGroup(), CASEY, { bookingKey: CASEY_THU, count: 7, how: 'dropoff', deliveryInstructions: 'Ring bell twice' }, NOW, g2.writer);
		const writes = await scoped().select(schema.sheet_write);
		expect(writes.filter((w) => w.tab === 'People')).toEqual([]);
		expect(peopleCell(g2, 'Casey Placeholder', 'Drop-off instructions')).toBe('Leave on porch');
		const logWrites = writes.filter((w) => w.tab === 'Sheet log');
		expect(logWrites).toHaveLength(1);
		expect(logWrites[0].cells['Delivery instructions']).toBe('Ring bell twice');
	});

	test('more sheets with a note queues no People write and does not error when People has no Drop-off instructions column', async () => {
		const g = await setupSyncedWithIds();
		const [run] = await scoped().select(schema.import_run);
		const peopleCols = { ...run.columns!.People };
		delete peopleCols['Drop-off instructions'];
		await scoped().update(schema.import_run, { columns: { ...run.columns!, People: peopleCols } }, eq(schema.import_run.id, run.id));

		await askMore(db, await theGroup(), CASEY, { bookingKey: CASEY_THU, count: 7, how: 'dropoff', deliveryInstructions: 'Ring bell twice' }, NOW, g.writer);
		const writes = await scoped().select(schema.sheet_write);
		expect(writes.filter((w) => w.tab === 'People')).toEqual([]);
		const logWrites = writes.filter((w) => w.tab === 'Sheet log');
		expect(logWrites).toHaveLength(1);
		expect(logWrites[0].cells['Delivery instructions']).toBe('Ring bell twice');
		expect((await scoped().select(schema.person, eq(schema.person.source_key, CASEY)))[0].drop_off_instructions).toBeNull();
	});
});
