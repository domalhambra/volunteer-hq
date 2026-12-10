import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, test, vi } from 'vitest';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { placePerson } from '../../src/lib/server/app/book';
import { undo } from '../../src/lib/server/app/history';
import { askMore, newestOpenAsk, openAsks } from '../../src/lib/server/app/moreSheets';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { sheetsHolding, shown } from '../helpers/fakeSheets';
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

afterEach(() => vi.restoreAllMocks());

async function group(mode: 'moved' | 'synced' = 'moved', wb?: Parameters<typeof seededGroup>[1]) {
	db = await testDb();
	orgId = await seededGroup(db, wb);
	await db.update(schema.org).set({ mode, petition_on: true }).where(eq(schema.org.id, orgId));
}

const scoped = () => forOrg(db, orgId);
const theGroup = async () => (await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0];
const ask = async (personKey: string, count: number, how: 'pickup' | 'dropoff', now = NOW) => askMore(db, await theGroup(), personKey, { count, how }, now);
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
	return { fri: bookings.find((b) => b.shift_key === PLAZA_FRI && b.state === 'booked')!.source_key };
}

describe('I need more sheets (4.5), moved', () => {
	test('an ask stores one row with the next booked shift, and counts the shifts ahead', async () => {
		await group('moved');
		const { fri } = await devonBooked();
		const done = await ask(DEVON, 3, 'pickup');
		expect(done.comingShifts).toBe(2);
		const rows = await asks();
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({ id: done.id, person_key: DEVON, count: 3, how: 'pickup', booking_key: fri, closed_at: null, asked_at: NOW });
	});

	test('a pickup opens no run', async () => {
		await group('moved');
		await devonBooked();
		await ask(DEVON, 3, 'pickup');
		expect(await runsOf(DEVON)).toEqual([]);
		expect((await asks())[0].run_id).toBeNull();
	});

	test('a drop-off opens an unassigned delivery run and stores its id', async () => {
		await group('moved');
		await devonBooked();
		await ask(DEVON, 4, 'dropoff');
		const runs = await runsOf(DEVON);
		expect(runs).toHaveLength(1);
		expect(runs[0]).toMatchObject({ kind: 'delivery', runner_key: null, runner: null, sheets: 4, date: '2025-12-05', done_at: null });
		expect((await asks())[0].run_id).toBe(runs[0].id);
	});

	test('a second ask the same day changes the open row instead of adding one (Review Focus 4)', async () => {
		await group('moved');
		await devonBooked();
		const first = await ask(DEVON, 3, 'dropoff');
		const second = await ask(DEVON, 6, 'dropoff', new Date('2025-12-02T20:00:00Z'));
		expect(second.id).toBe(first.id);
		const rows = await asks();
		expect(rows).toHaveLength(1);
		expect(rows[0].count).toBe(6);
		// One run, with the new count.
		const runs = await runsOf(DEVON);
		expect(runs).toHaveLength(1);
		expect(runs[0].sheets).toBe(6);
	});

	test('a drop-off served the same day is answered: the next ask is a new row with its own run (I1)', async () => {
		await group('moved');
		await devonBooked();
		const first = await ask(DEVON, 3, 'dropoff', new Date('2025-12-02T14:00:00Z'));
		const [run] = await runsOf(DEVON);
		await scoped().update(schema.sheet_run, { runner: 'Rowan Sample', runner_key: 'email:rowan@example.org', done_at: new Date('2025-12-02T19:00:00Z') }, eq(schema.sheet_run.id, run.id));
		const second = await ask(DEVON, 5, 'dropoff', new Date('2025-12-03T00:00:00Z'));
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
		await devonBooked();
		const first = await ask(DEVON, 3, 'dropoff');
		const [run] = await runsOf(DEVON);
		await scoped().update(schema.sheet_run, { runner: 'Rowan Sample', runner_key: 'email:rowan@example.org' }, eq(schema.sheet_run.id, run.id));
		const second = await ask(DEVON, 6, 'dropoff', new Date('2025-12-02T20:00:00Z'));
		expect(second.id).not.toBe(first.id);
		const runs = await runsOf(DEVON);
		expect(runs).toHaveLength(2);
		expect(runs.find((r) => r.id === run.id)!.sheets).toBe(3);
		expect(runs.find((r) => r.id !== run.id)).toMatchObject({ sheets: 6, runner_key: null });
	});

	test('a pickup answered by a delivery after it is not merged into (I1)', async () => {
		await group('moved');
		await devonBooked();
		const first = await ask(DEVON, 3, 'pickup', new Date('2025-12-02T14:00:00Z'));
		await scoped().insert(schema.sheet_run, { kind: 'delivery', person_key: DEVON, runner: 'Rowan Sample', date: '2025-12-02', sheets: 3, done_at: new Date('2025-12-02T18:00:00Z') });
		const second = await ask(DEVON, 4, 'pickup', new Date('2025-12-02T22:00:00Z'));
		expect(second.id).not.toBe(first.id);
		expect(await asks()).toHaveLength(2);
	});

	test('a handoff dated the day of the ask answers it for the tag; a revised ask that day still changes the ungiven ask (final review I3, N6)', async () => {
		await group('synced');
		const first = await ask(DEVON, 3, 'pickup', new Date('2025-12-02T14:00:00Z'));
		expect((await newestOpenAsk(db, await theGroup(), DEVON, new Date('2025-12-02T16:00:00Z')))?.id).toBe(first.id);
		await scoped().insert(schema.handoff, { source_key: 'h-same-day', source_row: 2, person_key: DEVON, date: '2025-12-02', what_happened: 'Blank sheets delivered', sheets: 3 });
		expect(await newestOpenAsk(db, await theGroup(), DEVON, new Date('2025-12-02T16:00:00Z'))).toBeNull();
		// Nobody is named for it and the board still shows it, so the revised ask that day changes it: one ask, one lot.
		const second = await ask(DEVON, 4, 'pickup', new Date('2025-12-02T22:00:00Z'));
		expect(second.id).toBe(first.id);
		expect(await asks()).toHaveLength(1);
		expect((await asks())[0].count).toBe(4);
		// The accepted inverse: the drop logged that day still reads as answering it for the tag (decisions.md).
		expect(await newestOpenAsk(db, await theGroup(), DEVON, new Date('2025-12-02T23:00:00Z'))).toBeNull();
	});

	test('a drop logged that morning does not split a revised same-day drop-off: one waiting run, the new count (N6)', async () => {
		await group('moved');
		await devonBooked();
		await scoped().insert(schema.handoff, { source_key: 'h-morning', source_row: 2, person_key: DEVON, date: '2025-12-02', what_happened: 'Blank sheets delivered', sheets: 5 });
		const first = await ask(DEVON, 2, 'dropoff', new Date('2025-12-02T18:00:00Z'));
		const second = await ask(DEVON, 3, 'dropoff', new Date('2025-12-02T20:00:00Z'));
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
		await devonBooked();
		// A delivery done before the first ask does not answer it.
		await scoped().insert(schema.sheet_run, { kind: 'delivery', person_key: DEVON, runner: 'Rowan Sample', date: '2025-12-01', sheets: 3, done_at: new Date('2025-12-01T18:00:00Z') });
		const first = await ask(DEVON, 3, 'pickup');
		const second = await ask(DEVON, 4, 'pickup', new Date('2025-12-02T22:00:00Z'));
		expect(second.id).toBe(first.id);
		expect((await asks())[0].count).toBe(4);
	});

	test('a same-day re-ask into a waiting run moves its date to the next shift (M3)', async () => {
		await group('moved');
		await ask(DEVON, 3, 'dropoff');
		expect((await runsOf(DEVON))[0].date).toBe('2025-12-02');
		await devonBooked();
		await ask(DEVON, 4, 'dropoff', new Date('2025-12-02T20:00:00Z'));
		const runs = await runsOf(DEVON);
		expect(runs).toHaveLength(1);
		expect(runs[0]).toMatchObject({ sheets: 4, date: '2025-12-05' });
	});

	test('a pickup the same day after a drop-off takes the unassigned run off the plan', async () => {
		await group('moved');
		await devonBooked();
		await ask(DEVON, 3, 'dropoff');
		await ask(DEVON, 3, 'pickup');
		expect(await runsOf(DEVON)).toEqual([]);
		expect((await asks())[0]).toMatchObject({ how: 'pickup', run_id: null });
	});

	test('an ask on another day is a new row', async () => {
		await group('moved');
		await devonBooked();
		await ask(DEVON, 3, 'pickup');
		await ask(DEVON, 2, 'pickup', new Date('2025-12-03T15:00:00Z'));
		expect(await asks()).toHaveLength(2);
		const newest = await newestOpenAsk(db, await theGroup(), DEVON, new Date('2025-12-03T16:00:00Z'));
		expect(newest?.count).toBe(2);
	});

	test('an ask with no shift ahead stores no booking, and opens a run for today', async () => {
		await group('moved');
		const done = await ask(DEVON, 2, 'dropoff');
		expect(done.comingShifts).toBe(0);
		expect((await asks())[0].booking_key).toBeNull();
		expect((await runsOf(DEVON))[0].date).toBe('2025-12-02');
	});

	test('one Undo takes back the ask and its run', async () => {
		await group('moved');
		await devonBooked();
		await ask(DEVON, 3, 'dropoff');
		const [line] = (await scoped().select(schema.change)).filter((c) => c.table_name === 'sheet_ask');
		expect((await undo(db, orgId, line.id, 'organizer@example.org')).ok).toBe(true);
		expect(await asks()).toEqual([]);
		expect(await runsOf(DEVON)).toEqual([]);
	});

	test('openAsks lists the open asks, newest first', async () => {
		await group('moved');
		await ask(DEVON, 3, 'pickup');
		await ask(CASEY, 5, 'pickup', new Date('2025-12-02T18:00:00Z'));
		const closed = await ask(DEVON, 1, 'pickup', new Date('2025-12-03T15:00:00Z'));
		await scoped().update(schema.sheet_ask, { closed_at: new Date('2025-12-04T15:00:00Z') }, eq(schema.sheet_ask.id, closed.id));
		expect((await openAsks(db, orgId)).map((a) => [a.person_key, a.count])).toEqual([
			[CASEY, 5],
			[DEVON, 3]
		]);
	});

	test('mirror and petition off refuse', async () => {
		await group('moved');
		await db.update(schema.org).set({ petition_on: false }).where(eq(schema.org.id, orgId));
		await expect(ask(DEVON, 3, 'pickup')).rejects.toThrow('more sheets is not on for this group');
		await db.update(schema.org).set({ petition_on: true, mode: 'mirror' }).where(eq(schema.org.id, orgId));
		await expect(ask(DEVON, 3, 'pickup')).rejects.toThrow('more sheets is not on for this group');
		expect(await asks()).toEqual([]);
	});

	test('a count that is not a whole number from 1 to 500 is refused', async () => {
		await group('moved');
		for (const n of [0, -1, 2.5, 501]) await expect(ask(DEVON, n, 'pickup'), String(n)).rejects.toThrow('more sheets needs a count from 1 to 500');
		// 1 and 500 are taken; nothing refused was saved.
		await ask(DEVON, 1, 'pickup');
		await ask(CASEY, 500, 'pickup');
		expect((await asks()).map((x) => x.count).sort((x, y) => x - y)).toEqual([1, 500]);
	});
});

describe('I need more sheets (4.5), synced', () => {
	test('opens no run, starts a new lot of paper with the count, and writes its request to the Sheet log at once (13.5, 2026-12-09)', async () => {
		vi.spyOn(console, 'log').mockImplementation(() => {});
		const wb = syncedWorkbook();
		await group('synced', shown(wb, syncedCompute));
		const g = sheetsHolding(wb, syncedCompute);
		const log = () => {
			const grid = g.wb['Sheet log'];
			const h = grid[0] as string[];
			return (id: string, header: string) => grid.find((r) => r[h.indexOf('ID')] === id)?.[h.indexOf(header)] ?? null;
		};
		const before = await scoped().select(schema.sheet_stack, eq(schema.sheet_stack.person_key, CASEY));
		await askMore(db, await theGroup(), CASEY, { count: 7, how: 'dropoff' }, NOW, g.writer);
		expect(await runsOf(CASEY)).toEqual([]);
		const [row] = await asks();
		expect(row.run_id).toBeNull();
		const stacks = await scoped().select(schema.sheet_stack, eq(schema.sheet_stack.person_key, CASEY));
		expect(stacks).toHaveLength(before.length + 1);
		const made = stacks.find((s) => s.id === row.stack_id)!;
		expect(made).toMatchObject({ sheets: 7, closed_at: null });
		// A new lot gets its own row: never Casey's older row, which is delivered already.
		expect(made.sheet_log_id).not.toBeNull();
		expect(made.sheet_log_id).not.toBe('S0003');
		const writes = (await scoped().select(schema.sheet_write)).filter((w) => w.tab === 'Sheet log');
		expect(writes).toHaveLength(1);
		// The count and the address on People; Who delivers and Drop-off/pickup scheduled are the organizer's to type (2026-12-09).
		expect(writes[0].cells).toEqual({ Circulator: 'Casey Placeholder', Sheets: '7', 'Handoff location': '300 Example St NE' });
		expect(writes[0].written_at).not.toBeNull();
		const id = made.sheet_log_id!;
		expect(String(log()(id, 'Sheets'))).toBe('7');
		expect(log()(id, 'Drop-off/pickup scheduled') ?? '').toBe('');

		// The same day again, as a pickup: the same stack, the new count, Volunteer picks up, and the app's address cleared.
		await askMore(db, await theGroup(), CASEY, { count: 9, how: 'pickup' }, new Date('2025-12-02T19:00:00Z'), g.writer);
		const again = await scoped().select(schema.sheet_stack, eq(schema.sheet_stack.person_key, CASEY));
		expect(again).toHaveLength(before.length + 1);
		expect(again.find((s) => s.id === row.stack_id)!.sheets).toBe(9);
		expect(String(log()(id, 'Sheets'))).toBe('9');
		expect(log()(id, 'Who delivers')).toBe('Volunteer picks up');
		expect(log()(id, 'Handoff location') ?? '').toBe('');
		expect(log()(id, 'Drop-off/pickup scheduled') ?? '').toBe('');

		// Back to a drop-off: the Volunteer picks up the app wrote is cleared, and the address comes back.
		await askMore(db, await theGroup(), CASEY, { count: 9, how: 'dropoff' }, new Date('2025-12-02T20:00:00Z'), g.writer);
		expect(log()(id, 'Who delivers') ?? '').toBe('');
		expect(log()(id, 'Handoff location')).toBe('300 Example St NE');
	});
});
