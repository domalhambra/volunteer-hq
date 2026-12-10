import { and, eq, gt } from 'drizzle-orm';
import { afterEach, describe, expect, test, vi } from 'vitest';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { answer, takeSpots } from '../../src/lib/server/app/book';
import { runRead } from '../../src/lib/server/mirror/run';
import { drainWrites } from '../../src/lib/server/sync/outbox';
import { clearStackCells, keepStack } from '../../src/lib/server/sync/sheetLog';
import type { Workbook } from '../../src/lib/workbook/shape';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { sheetsHolding, shown } from '../helpers/fakeSheets';
import { syncedCompute, syncedWorkbook } from '../helpers/syncedWorkbook';
import { token } from '../mirror/google';

// A volunteer's stacks stay one-to-one with Sheet log rows through cancel,
// rebook and "I already have sheets" (2026-12-10). Made-up rows only.

type Db = Awaited<ReturnType<typeof testDb>>;
const ZONE = 'America/New_York';
const NOW = new Date('2025-12-02T12:00:00Z');
const CASEY = 'email:casey@example.org';
const BY = `volunteer:${CASEY}`;
const ORGANIZER = 'organizer@example.org';
/** Friday 4 to 6 pm at Test Plaza: two open rows. */
const PLAZA_LATE = 'shift:place:test plaza:2025-12-05:16:00-18:00';
/** Friday 7 to 8 am at Test Plaza: one open row. */
const PLAZA_EARLY = 'shift:place:test plaza:2025-12-05:07:00-08:00';
const LOG = 'Sheet log';
const at = (n: number) => new Date(NOW.getTime() + n * 1000);

let db: Db;
let orgId: string;

afterEach(() => vi.restoreAllMocks());

/** The synced workbook with Stack ID on Shifts, no Sheet log row for Casey, and two open Sheet log rows (ID only). */
function workbook(): Workbook {
	const wb = syncedWorkbook();
	wb['Shifts'] = wb['Shifts'].map((r, i) => (i === 0 ? [...r, 'Stack ID'] : [...r, null]));
	const sh = wb[LOG][0] as string[];
	wb[LOG] = wb[LOG].filter((r, i) => i === 0 || r[sh.indexOf('Circulator')] !== 'Casey Placeholder');
	for (const id of ['S0041', 'S0042']) wb[LOG].push(sh.map((h) => (h === 'ID' ? id : null)));
	return wb;
}

type G = ReturnType<typeof sheetsHolding>;

function cellOf(g: G, tab: string, id: string, header: string) {
	const grid = g.wb[tab];
	const h = grid[0] as string[];
	return grid.find((r) => r[h.indexOf('ID')] === id)?.[h.indexOf(header)] ?? null;
}
function setCell(g: G, tab: string, id: string, header: string, value: string | number | null) {
	const grid = g.wb[tab];
	const h = grid[0] as string[];
	grid.find((r) => r[h.indexOf('ID')] === id)![h.indexOf(header)] = value;
}
/** The IDs of Sheet log rows whose Circulator is Casey. */
function caseyRows(g: G) {
	const grid = g.wb[LOG];
	const h = grid[0] as string[];
	return grid.slice(1).filter((r) => r[h.indexOf('Circulator')] === 'Casey Placeholder').map((r) => String(r[h.indexOf('ID')]));
}
const bookingOn = async (shiftKey: string, live = true) =>
	(await forOrg(db, orgId).select(schema.booking, and(eq(schema.booking.person_key, CASEY), eq(schema.booking.shift_key, shiftKey)))).find(
		(b) => schema.HOLDS_SPOT.includes(b.state) === live
	)!;
const stackOfBooking = async (bookingKey: string) => {
	const [plan] = await forOrg(db, orgId).select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, bookingKey));
	const [stack] = await forOrg(db, orgId).select(schema.sheet_stack, eq(schema.sheet_stack.id, plan.stack_id!));
	return stack;
};
const openStacks = async () => (await forOrg(db, orgId).select(schema.sheet_stack, eq(schema.sheet_stack.person_key, CASEY))).filter((s) => !s.closed_at);

/**
 * Casey books Friday late needing 3 to pick up; the row is written and an
 * organizer types a date in Drop-off/pickup scheduled, which the workbook's
 * script turns into "Confirmed, sheets scheduled" on the shift. Then Casey says
 * "I can't make it".
 */
async function scheduledThenCancelled() {
	vi.spyOn(console, 'log').mockImplementation(() => {});
	vi.spyOn(console, 'error').mockImplementation(() => {});
	const wb = workbook();
	db = await testDb();
	orgId = await seededGroup(db, shown(wb, syncedCompute));
	await db.update(schema.org).set({ mode: 'synced', petition_on: true }).where(eq(schema.org.id, orgId));
	const g = sheetsHolding(wb, syncedCompute);
	const read = async (n: number) => {
		// The drains inside a booking date their writes by the wall clock, after these made-up times: date them before the read.
		await forOrg(db, orgId).update(schema.sheet_write, { written_at: at(n - 1) }, gt(schema.sheet_write.written_at, at(n)));
		expect((await runRead(db, orgId, at(n), g.fetch, { token })).ok).toBe(true);
	};
	const drain = (n: number) => drainWrites(db, orgId, at(n), g.writer, () => at(n));

	const took = await takeSpots(db, orgId, ZONE, { personKey: CASEY, shiftKeys: [PLAZA_LATE], sheets: { have: false, how: 'pickup', count: 3 }, wantsBuddy: null, by: BY, now: NOW, writer: g.writer });
	expect(took.booked).toHaveLength(1);
	await drain(1);
	await read(2);
	expect(caseyRows(g)).toHaveLength(1);
	const [rowA] = caseyRows(g);
	expect(String(cellOf(g, LOG, rowA, 'Sheets'))).toBe('3');
	const first = await bookingOn(PLAZA_LATE);
	expect(cellOf(g, 'Shifts', first.sheet_id!, 'Stack ID')).toBe(rowA);

	setCell(g, LOG, rowA, 'Drop-off/pickup scheduled', 45995);
	setCell(g, 'Shifts', first.sheet_id!, 'Status', 'Confirmed, sheets scheduled');
	await read(3);

	expect((await answer(db, orgId, ZONE, first.source_key, 'cancel', { by: BY, as: 'volunteer' }, at(4), g.writer)).ok).toBe(true);
	await drain(5);
	await read(6);
	expect(cellOf(g, 'Shifts', first.sheet_id!, 'Status')).toBe('Cancelled');
	return { g, read, drain, rowA, cancelled: first };
}

/** Casey books the same shift again, needing 4 to pick up. */
async function rebook(g: G, read: (n: number) => Promise<void>, drain: (n: number) => Promise<unknown>, n: number) {
	const again = await takeSpots(db, orgId, ZONE, { personKey: CASEY, shiftKeys: [PLAZA_LATE], sheets: { have: false, how: 'pickup', count: 4 }, wantsBuddy: null, by: BY, now: at(n), writer: g.writer });
	expect(again.booked).toHaveLength(1);
	expect(again.planError).toBeNull();
	await drain(n + 1);
	await read(n + 2);
	return bookingOn(PLAZA_LATE);
}

/** The live booking's stack has a Sheet log row showing `count`, its Shifts row names that row, and Casey has exactly one open stack. */
async function oneRowShowing(g: G, count: number) {
	const now = await bookingOn(PLAZA_LATE);
	const stack = await stackOfBooking(now.source_key);
	expect(stack.sheet_log_id).not.toBeNull();
	expect(caseyRows(g)).toContain(stack.sheet_log_id);
	expect(String(cellOf(g, LOG, stack.sheet_log_id!, 'Sheets'))).toBe(String(count));
	expect(cellOf(g, 'Shifts', now.sheet_id!, 'Stack ID')).toBe(stack.sheet_log_id);
	expect((await openStacks()).map((s) => s.id)).toEqual([stack.id]);
	return stack;
}

describe('a cancelled Shifts row keeps its Stack ID (2026-12-10)', () => {
	test('the stack moves to a new Sheet log row after a rebook: only the live booking follows it', async () => {
		const { g, read, drain, rowA, cancelled } = await scheduledThenCancelled();
		await rebook(g, read, drain, 7);
		// Row A goes from the Sheet log (deleted by hand); the next read drops the link and links the stack again.
		const h = g.wb[LOG][0] as string[];
		g.wb[LOG] = g.wb[LOG].filter((r) => r[h.indexOf('ID')] !== rowA);
		await read(10);
		await drain(11);
		await read(12);
		const stack = await oneRowShowing(g, 4);
		expect(stack.sheet_log_id).not.toBe(rowA);
		expect(cellOf(g, 'Shifts', cancelled.sheet_id!, 'Stack ID')).toBe(rowA);
	});
});

describe('cancel, then the same shift again needing sheets: the request reaches the Sheet log (2026-12-10)', () => {
	test('with no step between: one row, showing the new count; the cancelled row keeps its ID', async () => {
		const { g, read, drain, rowA, cancelled } = await scheduledThenCancelled();
		await rebook(g, read, drain, 7);
		await oneRowShowing(g, 4);
		expect(cellOf(g, 'Shifts', cancelled.sheet_id!, 'Stack ID')).toBe(rowA);
	});

	test('after the organizer kept the stack as it is: the stack takes the new count and its row shows it', async () => {
		const { g, read, drain } = await scheduledThenCancelled();
		const cancelled = await bookingOn(PLAZA_LATE, false);
		expect((await keepStack(db, orgId, ORGANIZER, cancelled.source_key)).ok).toBe(true);
		await rebook(g, read, drain, 7);
		await oneRowShowing(g, 4);
	});

	test('after the organizer cleared the app\'s cells: one open stack, with a row showing the new count', async () => {
		const { g, read, drain } = await scheduledThenCancelled();
		const cancelled = await bookingOn(PLAZA_LATE, false);
		expect((await clearStackCells(db, orgId, ORGANIZER, cancelled.source_key)).ok).toBe(true);
		await drain(7);
		await read(8);
		await rebook(g, read, drain, 9);
		await read(12);
		await oneRowShowing(g, 4);
	});
});

describe('"I already have sheets" never takes over a planned stack (2026-12-10)', () => {
	/** Every Circulator, Sheets and Who delivers cell the Sheet log held before is still there. */
	function noneBlanked(g: G, before: Workbook[string]) {
		const h = before[0] as string[];
		for (const row of before.slice(1)) {
			const id = row[h.indexOf('ID')];
			if (!id) continue;
			for (const header of ['Circulator', 'Sheets', 'Who delivers', 'Drop-off/pickup scheduled']) {
				const was = row[h.indexOf(header)];
				if (was === null || was === '') continue;
				expect(cellOf(g, LOG, String(id), header), `${header} on ${id}`).toBe(was);
			}
		}
	}

	test('after a cancel and rebook, an own-sheets booking gets no Stack ID and blanks no cell', async () => {
		const { g, read, drain } = await scheduledThenCancelled();
		const live = await rebook(g, read, drain, 7);
		const planned = await stackOfBooking(live.source_key);
		const before = structuredClone(g.wb[LOG]);
		const own = await takeSpots(db, orgId, ZONE, { personKey: CASEY, shiftKeys: [PLAZA_EARLY], sheets: { have: true }, wantsBuddy: null, by: BY, now: at(10), writer: g.writer });
		expect(own.booked).toHaveLength(1);
		expect(own.planError).toBeNull();
		await drain(11);
		await read(12);
		noneBlanked(g, before);
		const early = await bookingOn(PLAZA_EARLY);
		expect(cellOf(g, 'Shifts', early.sheet_id!, 'Stack ID') ?? '').toBe('');
		expect((await stackOfBooking(early.source_key)).id).not.toBe(planned.id);
		// The planned stack still shows the request.
		expect(String(cellOf(g, LOG, planned.sheet_log_id!, 'Sheets'))).toBe('4');
	});

	test('a stack whose booking was cancelled, with a date scheduled on its row, is not claimed by an own-sheets booking', async () => {
		const { g, read, drain, rowA } = await scheduledThenCancelled();
		const before = structuredClone(g.wb[LOG]);
		const own = await takeSpots(db, orgId, ZONE, { personKey: CASEY, shiftKeys: [PLAZA_EARLY], sheets: { have: true }, wantsBuddy: null, by: BY, now: at(7), writer: g.writer });
		expect(own.booked).toHaveLength(1);
		await drain(8);
		await read(9);
		noneBlanked(g, before);
		const early = await bookingOn(PLAZA_EARLY);
		expect(cellOf(g, 'Shifts', early.sheet_id!, 'Stack ID') ?? '').not.toBe(rowA);
	});
});
