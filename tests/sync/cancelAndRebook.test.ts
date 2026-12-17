import { and, eq } from 'drizzle-orm';
import { afterEach, describe, expect, test, vi } from 'vitest';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { answer, takeSpots } from '../../src/lib/server/app/book';
import { saveSheetPlan } from '../../src/lib/server/app/sheetPlan';
import { runRead } from '../../src/lib/server/mirror/run';
import { drainWrites } from '../../src/lib/server/sync/outbox';
import { FOR_SHIFT_HEADER, type Cell, type Workbook } from '../../src/lib/workbook/shape';
import { withExtraColumn } from '../fixtures/workbook';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { sheetsHolding, shown } from '../helpers/fakeSheets';
import { syncedCompute, syncedWorkbook } from '../helpers/syncedWorkbook';
import { token } from '../mirror/google';

afterEach(() => vi.restoreAllMocks());

const ZONE = 'America/New_York';
const NOW = new Date('2025-12-02T12:00:00Z');
const at = (n: number) => new Date(NOW.getTime() + n * 1000);

const CASEY = 'email:casey@example.org';
const DEVON = 'email:devon@example.org';

/** Friday 4 to 6 pm at Test Plaza: two open rows (open1, open3). */
const PLAZA_LATE = 'shift:place:test plaza:2025-12-05:16:00-18:00';
/** Friday 7 to 8 am at Test Plaza: one open row (open2). */
const PLAZA_EARLY = 'shift:place:test plaza:2025-12-05:07:00-08:00';
/** Thursday 7:30 to 8:30 pm at Sample Library: Casey is booked on id4. */
const LIBRARY = 'shift:place:sample library:2025-12-04:19:30-20:30';
const LOG = 'Sheet log';

function setupWorkbook(): Workbook {
	let wb = syncedWorkbook();
	if (!(wb['Shifts'][0] as string[]).includes('Stack ID')) {
		wb = withExtraColumn(wb, 'Shifts', 'Stack ID', 99);
	}
	if (!(wb[LOG][0] as string[]).includes('Delivery instructions')) {
		wb = withExtraColumn(wb, LOG, 'Delivery instructions', 99);
	}
	if (!(wb[LOG][0] as string[]).includes(FOR_SHIFT_HEADER)) {
		wb = withExtraColumn(wb, LOG, FOR_SHIFT_HEADER, 99);
	}
	const sh = wb[LOG][0] as string[];
	const emptyRow = (id: string): Cell[] => sh.map((h) => (h === 'ID' ? id : null));
	wb[LOG] = [...wb[LOG], ...['S0011', 'S0012', 'S0013'].map(emptyRow)];
	return wb;
}

async function setupSynced() {
	vi.spyOn(console, 'log').mockImplementation(() => {});
	vi.spyOn(console, 'error').mockImplementation(() => {});
	const wb = setupWorkbook();
	const db = await testDb();
	const orgId = await seededGroup(db, shown(wb, syncedCompute));
	await db.update(schema.org).set({ mode: 'synced', petition_on: true }).where(eq(schema.org.id, orgId));
	const [group] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
	const scoped = forOrg(db, orgId);
	const g = sheetsHolding(wb, syncedCompute);
	const read = (n: number) => runRead(db, orgId, at(n), g.fetch, { token });
	const drain = (n: number) => drainWrites(db, orgId, at(n), g.writer, () => at(n));
	const cellOf = (tab: string, id: string, header: string) => {
		const grid = g.wb[tab];
		const h = grid[0] as string[];
		return grid.find((r) => r[h.indexOf('ID')] === id)?.[h.indexOf(header)] ?? null;
	};
	const setCell = (tab: string, id: string, header: string, value: Cell) => {
		const grid = g.wb[tab];
		const h = grid[0] as string[];
		grid.find((r) => r[h.indexOf('ID')] === id)![h.indexOf(header)] = value;
	};
	return { db, orgId, group, scoped, g, read, drain, cellOf, setCell };
}

describe('A: Undo takes its own reopened Shifts row', () => {
	test('putback fills the row that cancel reopened before another open row of the shift', async () => {
		const { db, orgId, scoped, g, cellOf } = await setupSynced();
		// PLAZA_LATE starts with two open rows: open1 and open3.
		const first = await takeSpots(db, orgId, ZONE, {
			personKey: CASEY,
			shiftKeys: [PLAZA_LATE],
			by: `volunteer:${CASEY}`,
			now: NOW,
			writer: g.writer
		});
		expect(first.booked).toEqual([PLAZA_LATE]);
		const [booked] = await scoped.select(
			schema.booking,
			and(eq(schema.booking.person_key, CASEY), eq(schema.booking.shift_key, PLAZA_LATE))
		);
		expect(booked.sheet_id).toBe('open1');

		// Cancel open1: open1 becomes Cancelled and reopenRow appends a new open row.
		const cancelled = await answer(db, orgId, ZONE, booked.source_key, 'cancel', { by: `volunteer:${CASEY}`, as: 'volunteer' }, at(1), g.writer);
		expect(cancelled.ok).toBe(true);
		const [shift] = await scoped.select(schema.shift, eq(schema.shift.source_key, PLAZA_LATE));
		const reopenedId = (shift.open_sheet_ids ?? []).find((id) => id !== 'open1' && id !== 'open3')!;
		expect(reopenedId).toBeTruthy();

		// Putback ("I changed my mind") must fill reopenedId, leaving open3 free.
		const back = await answer(db, orgId, ZONE, booked.source_key, 'putback', { by: `volunteer:${CASEY}`, as: 'volunteer' }, at(2), g.writer);
		expect(back).toMatchObject({ ok: true, bookingKey: `row:${reopenedId}` });
		expect(cellOf('Shifts', reopenedId, 'Volunteer')).toBe('Casey Placeholder');
		expect(cellOf('Shifts', 'open3', 'Volunteer') ?? '').toBe('');
	});

	test('putback falls back to another open row when the reopened row was taken', async () => {
		const { db, orgId, scoped, g, read, cellOf, setCell } = await setupSynced();
		const first = await takeSpots(db, orgId, ZONE, {
			personKey: CASEY,
			shiftKeys: [PLAZA_LATE],
			by: `volunteer:${CASEY}`,
			now: NOW,
			writer: g.writer
		});
		expect(first.booked).toEqual([PLAZA_LATE]);
		const [booked] = await scoped.select(
			schema.booking,
			and(eq(schema.booking.person_key, CASEY), eq(schema.booking.shift_key, PLAZA_LATE))
		);
		expect((await answer(db, orgId, ZONE, booked.source_key, 'cancel', { by: `volunteer:${CASEY}`, as: 'volunteer' }, at(1), g.writer)).ok).toBe(true);
		const [shift] = await scoped.select(schema.shift, eq(schema.shift.source_key, PLAZA_LATE));
		const reopenedId = (shift.open_sheet_ids ?? []).find((id) => id !== 'open1' && id !== 'open3')!;
		// Avery takes the reopened row directly in the workbook, leaving open3 free.
		setCell('Shifts', reopenedId, 'Volunteer', 'Avery Example');
		setCell('Shifts', reopenedId, 'Status', 'Tentative');
		expect((await read(2)).ok).toBe(true);

		const back = await answer(db, orgId, ZONE, booked.source_key, 'putback', { by: `volunteer:${CASEY}`, as: 'volunteer' }, at(3), g.writer);
		expect(back).toMatchObject({ ok: true, bookingKey: 'row:open3' });
		expect(cellOf('Shifts', 'open3', 'Volunteer')).toBe('Casey Placeholder');
		expect(cellOf('Shifts', reopenedId, 'Volunteer')).toBe('Avery Example');
	});
});

describe('C: "I actually don\'t need sheets" leaves a record', () => {
	test('switching an undelivered request to have sets Sheets = 0 and Notes = "Asked for <n>, not needed: has sheets"', async () => {
		const { db, orgId, scoped, g, read, drain, cellOf } = await setupSynced();
		const took = await takeSpots(db, orgId, ZONE, {
			personKey: DEVON,
			shiftKeys: [PLAZA_EARLY],
			sheets: { have: false, count: 5, how: 'pickup' },
			by: `volunteer:${DEVON}`,
			now: NOW,
			writer: g.writer
		});
		expect(took.booked).toEqual([PLAZA_EARLY]);
		await drain(1);
		expect((await read(2)).ok).toBe(true);
		const [booking] = await scoped.select(
			schema.booking,
			and(eq(schema.booking.person_key, DEVON), eq(schema.booking.shift_key, PLAZA_EARLY))
		);
		const [plan] = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, booking.source_key));
		const [stack] = await scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, plan.stack_id!));
		const logId = stack.sheet_log_id!;
		expect(String(cellOf(LOG, logId, 'Sheets'))).toBe('5');
		expect(cellOf(LOG, logId, 'Who delivers')).toBe('Volunteer picks up');

		// Switch to "have" ("I actually don't need sheets").
		const switched = await saveSheetPlan(
			db,
			orgId,
			`volunteer:${DEVON}`,
			[booking.source_key],
			{ has: 'have', sheets: null, deliverTo: null, wantBy: null, pickupAt: null },
			{ now: at(3), writer: g.writer }
		);
		expect(switched.ok).toBe(true);
		await drain(4);
		expect((await read(5)).ok).toBe(true);

		expect(cellOf(LOG, logId, 'Circulator')).toBe('Devon Testwell');
		expect(String(cellOf(LOG, logId, 'Sheets'))).toBe('0');
		expect(cellOf(LOG, logId, 'Notes')).toBe('Asked for 5, not needed: has sheets');
		expect(cellOf(LOG, logId, 'Who delivers') ?? '').toBe('');
	});

	test('keeps a hand-typed cell untouched when switching to have', async () => {
		const { db, orgId, scoped, g, read, drain, cellOf, setCell } = await setupSynced();
		await takeSpots(db, orgId, ZONE, {
			personKey: DEVON,
			shiftKeys: [PLAZA_EARLY],
			sheets: { have: false, count: 5, how: 'dropoff' },
			by: `volunteer:${DEVON}`,
			now: NOW,
			writer: g.writer
		});
		await drain(1);
		const [booking] = await scoped.select(
			schema.booking,
			and(eq(schema.booking.person_key, DEVON), eq(schema.booking.shift_key, PLAZA_EARLY))
		);
		const [plan] = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, booking.source_key));
		const [stack] = await scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, plan.stack_id!));
		const logId = stack.sheet_log_id!;
		// Organizer typed a note by hand on the row before the volunteer switched.
		setCell(LOG, logId, 'Notes', 'Organizer hand note');
		expect((await read(2)).ok).toBe(true);

		await saveSheetPlan(
			db,
			orgId,
			`volunteer:${DEVON}`,
			[booking.source_key],
			{ has: 'have', sheets: null, deliverTo: null, wantBy: null, pickupAt: null },
			{ now: at(3), writer: g.writer }
		);
		await drain(4);
		expect(cellOf(LOG, logId, 'Circulator')).toBe('Devon Testwell');
		expect(String(cellOf(LOG, logId, 'Sheets'))).toBe('0');
		expect(cellOf(LOG, logId, 'Notes')).toBe('Organizer hand note');
	});

	test('does not change a row that was already delivered', async () => {
		const { db, orgId, scoped, g, read, drain, cellOf, setCell } = await setupSynced();
		await takeSpots(db, orgId, ZONE, {
			personKey: DEVON,
			shiftKeys: [PLAZA_EARLY],
			sheets: { have: false, count: 5, how: 'pickup' },
			by: `volunteer:${DEVON}`,
			now: NOW,
			writer: g.writer
		});
		await drain(1);
		const [booking] = await scoped.select(
			schema.booking,
			and(eq(schema.booking.person_key, DEVON), eq(schema.booking.shift_key, PLAZA_EARLY))
		);
		const [plan] = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, booking.source_key));
		const [stack] = await scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, plan.stack_id!));
		const logId = stack.sheet_log_id!;
		setCell(LOG, logId, 'Delivered on', 45994);
		expect((await read(2)).ok).toBe(true);

		await saveSheetPlan(
			db,
			orgId,
			`volunteer:${DEVON}`,
			[booking.source_key],
			{ has: 'have', sheets: null, deliverTo: null, wantBy: null, pickupAt: null },
			{ now: at(3), writer: g.writer }
		);
		await drain(4);
		expect(String(cellOf(LOG, logId, 'Sheets'))).toBe('5');
		expect(cellOf(LOG, logId, 'Notes') ?? '').toBe('');
		expect(cellOf(LOG, logId, 'Who delivers')).toBe('Volunteer picks up');
	});

	test('does not change a row where another booking\'s request still lives', async () => {
		const { db, orgId, scoped, g, read, drain, cellOf } = await setupSynced();
		await takeSpots(db, orgId, ZONE, {
			personKey: DEVON,
			shiftKeys: [PLAZA_EARLY, PLAZA_LATE],
			sheets: { have: false, count: 7, how: 'pickup' },
			by: `volunteer:${DEVON}`,
			now: NOW,
			writer: g.writer
		});
		await drain(1);
		expect((await read(2)).ok).toBe(true);
		const [bEarly] = await scoped.select(
			schema.booking,
			and(eq(schema.booking.person_key, DEVON), eq(schema.booking.shift_key, PLAZA_EARLY))
		);
		const [pEarly] = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, bEarly.source_key));
		const [stack] = await scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, pEarly.stack_id!));
		const logId = stack.sheet_log_id!;

		// Only the early shift switches to have; PLAZA_LATE still lives on the stack.
		await saveSheetPlan(
			db,
			orgId,
			`volunteer:${DEVON}`,
			[bEarly.source_key],
			{ has: 'have', sheets: null, deliverTo: null, wantBy: null, pickupAt: null },
			{ now: at(3), writer: g.writer }
		);
		await drain(4);
		expect(String(cellOf(LOG, logId, 'Sheets'))).toBe('7');
		expect(cellOf(LOG, logId, 'Who delivers')).toBe('Volunteer picks up');
		expect(cellOf(LOG, logId, 'Notes') ?? '').toBe('');
	});
});
