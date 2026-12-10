import { and, eq } from 'drizzle-orm';
import { afterEach, describe, expect, test, vi } from 'vitest';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { answer, takeSpots } from '../../src/lib/server/app/book';
import { saveSheetPlan, type SheetAnswer } from '../../src/lib/server/app/sheetPlan';
import { runRead } from '../../src/lib/server/mirror/run';
import { drainWrites } from '../../src/lib/server/sync/outbox';
import type { Workbook } from '../../src/lib/workbook/shape';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { sheetsHolding, shown } from '../helpers/fakeSheets';
import { syncedCompute, syncedWorkbook } from '../helpers/syncedWorkbook';
import { token } from '../mirror/google';

// Cancel, then Put me back, then a new sheet count: the Sheet log row follows (B6, ledger L-69). Made-up rows only.

type Db = Awaited<ReturnType<typeof testDb>>;
const ZONE = 'America/New_York';
const NOW = new Date('2025-12-02T12:00:00Z');
const CASEY = 'email:casey@example.org';
const BY = `volunteer:${CASEY}`;
/** Friday 4 to 6 pm at Test Plaza: two open rows. */
const PLAZA_LATE = 'shift:place:test plaza:2025-12-05:16:00-18:00';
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
	// Casey starts with no Sheet log row, so the only row is the one this booking writes.
	wb[LOG] = wb[LOG].filter((r, i) => i === 0 || r[sh.indexOf('Circulator')] !== 'Casey Placeholder');
	for (const id of ['S0041', 'S0042']) wb[LOG].push(sh.map((h) => (h === 'ID' ? id : null)));
	return wb;
}

async function group() {
	vi.spyOn(console, 'log').mockImplementation(() => {});
	vi.spyOn(console, 'error').mockImplementation(() => {});
	const wb = workbook();
	db = await testDb();
	orgId = await seededGroup(db, shown(wb, syncedCompute));
	await db.update(schema.org).set({ mode: 'synced', petition_on: true }).where(eq(schema.org.id, orgId));
	return sheetsHolding(wb, syncedCompute);
}

const need = (sheets: number): SheetAnswer => ({ has: 'pickup', sheets, deliverTo: null, wantBy: null, pickupAt: null });
const have: SheetAnswer = { has: 'have', sheets: null, deliverTo: null, wantBy: null, pickupAt: null };

function cellOf(g: ReturnType<typeof sheetsHolding>, tab: string, id: string, header: string) {
	const grid = g.wb[tab];
	const h = grid[0] as string[];
	return grid.find((r) => r[h.indexOf('ID')] === id)?.[h.indexOf(header)] ?? null;
}
/** The IDs of Sheet log rows whose Circulator is Casey. */
function caseyRows(g: ReturnType<typeof sheetsHolding>) {
	const grid = g.wb[LOG];
	const h = grid[0] as string[];
	return grid.slice(1).filter((r) => r[h.indexOf('Circulator')] === 'Casey Placeholder').map((r) => String(r[h.indexOf('ID')]));
}
const liveBooking = async () =>
	(await forOrg(db, orgId).select(schema.booking, and(eq(schema.booking.person_key, CASEY), eq(schema.booking.shift_key, PLAZA_LATE)))).find((b) => schema.HOLDS_SPOT.includes(b.state))!;

describe('cancel, then the same shift again with a new count (B6, ledger L-69)', () => {
	/**
	 * Casey books needing 5 to pick up, the row is written and read back, and Casey cancels. `back` puts Casey
	 * back on the shift: Put me back (`putback`), or booking the same shift again from the schedule with a count
	 * (`book`, which saves that count with the booking).
	 */
	async function rebooked(back: 'putback' | 'book') {
		const g = await group();
		const read = (n: number) => runRead(db, orgId, at(n), g.fetch, { token });
		const drain = (n: number) => drainWrites(db, orgId, at(n), g.writer, () => at(n));
		const took = await takeSpots(db, orgId, ZONE, { personKey: CASEY, shiftKeys: [PLAZA_LATE], wantsBuddy: null, by: BY, now: NOW, writer: g.writer });
		expect(took.booked).toHaveLength(1);
		expect((await read(1)).ok).toBe(true);
		const first = await liveBooking();
		expect((await saveSheetPlan(db, orgId, BY, [first.source_key], need(5), { now: at(2), writer: g.writer })).ok).toBe(true);
		await drain(3);
		expect((await read(4)).ok).toBe(true);
		expect(caseyRows(g)).toHaveLength(1);
		const [logId] = caseyRows(g);
		expect(String(cellOf(g, LOG, logId, 'Sheets'))).toBe('5');
		const booked = await liveBooking();
		expect(cellOf(g, 'Shifts', booked.sheet_id!, 'Stack ID')).toBe(logId);

		expect((await answer(db, orgId, ZONE, booked.source_key, 'cancel', { by: BY, as: 'volunteer' }, at(5), g.writer)).ok).toBe(true);
		expect((await read(6)).ok).toBe(true);
		if (back === 'putback') {
			const cancelled = (await forOrg(db, orgId).select(schema.booking, eq(schema.booking.person_key, CASEY))).find((b) => b.state === 'cancelled')!;
			expect((await answer(db, orgId, ZONE, cancelled.source_key, 'putback', { by: BY, as: 'volunteer' }, at(7), g.writer)).ok).toBe(true);
		} else {
			const again = await takeSpots(db, orgId, ZONE, { personKey: CASEY, shiftKeys: [PLAZA_LATE], sheets: { have: false, how: 'pickup', count: 8 }, wantsBuddy: null, by: BY, now: at(7), writer: g.writer });
			expect(again.booked).toHaveLength(1);
			expect(again.planError).toBeNull();
		}
		expect((await read(8)).ok).toBe(true);
		return { g, read, drain, logId };
	}

	/** The live booking's stack has `count` and a Sheet log row; Shifts carries its ID; Casey has that one row, showing the count. */
	async function follows(g: ReturnType<typeof sheetsHolding>, count: number) {
		const now = await liveBooking();
		const [plan] = await forOrg(db, orgId).select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, now.source_key));
		expect(plan).toMatchObject({ sheets: count });
		const [stack] = await forOrg(db, orgId).select(schema.sheet_stack, eq(schema.sheet_stack.id, plan.stack_id!));
		expect(stack.sheets).toBe(count);
		expect(stack.sheet_log_id).not.toBeNull();
		expect(cellOf(g, 'Shifts', now.sheet_id!, 'Stack ID')).toBe(stack.sheet_log_id);
		expect(caseyRows(g)).toEqual([stack.sheet_log_id]);
		expect(String(cellOf(g, LOG, stack.sheet_log_id!, 'Sheets'))).toBe(String(count));
		return stack.sheet_log_id;
	}

	test('Put me back, then a new count: the new Shifts row carries Stack ID, and the one row shows the count', async () => {
		const { g, read, drain, logId } = await rebooked('putback');
		const now = await liveBooking();
		expect((await saveSheetPlan(db, orgId, BY, [now.source_key], need(8), { now: at(9), writer: g.writer })).ok).toBe(true);
		await drain(10);
		expect((await read(11)).ok).toBe(true);
		expect(await follows(g, 8)).toBe(logId);
	});

	test('Put me back, then I already have sheets, then I need sheets with a new count: still one row, with the count', async () => {
		const { g, read, drain } = await rebooked('putback');
		const now = await liveBooking();
		expect((await saveSheetPlan(db, orgId, BY, [now.source_key], have, { now: at(9), writer: g.writer })).ok).toBe(true);
		await drain(10);
		expect((await read(11)).ok).toBe(true);
		const again = await liveBooking();
		expect((await saveSheetPlan(db, orgId, BY, [again.source_key], need(8), { now: at(12), writer: g.writer })).ok).toBe(true);
		await drain(13);
		expect((await read(14)).ok).toBe(true);
		await follows(g, 8);
	});

	test('booking the same shift again with a new count: the cancelled booking\'s plan does not hold the old count', async () => {
		const { g, logId } = await rebooked('book');
		expect(await follows(g, 8)).toBe(logId);
		// A later change of count on the new booking follows too.
		const now = await liveBooking();
		expect((await saveSheetPlan(db, orgId, BY, [now.source_key], need(6), { now: at(9), writer: g.writer })).ok).toBe(true);
		await drainWrites(db, orgId, at(10), g.writer, () => at(10));
		expect((await runRead(db, orgId, at(11), g.fetch, { token })).ok).toBe(true);
		expect(await follows(g, 6)).toBe(logId);
	});
});
