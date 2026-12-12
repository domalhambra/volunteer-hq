import { and, eq } from 'drizzle-orm';
import { afterEach, describe, expect, test, vi } from 'vitest';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { takeSpots } from '../../src/lib/server/app/book';
import { askMore } from '../../src/lib/server/app/moreSheets';
import { saveSheetPlan } from '../../src/lib/server/app/sheetPlan';
import { saveReport, sendReport } from '../../src/lib/server/app/report';
import { drainWrites } from '../../src/lib/server/sync/outbox';
import { FOR_SHIFT_HEADER, type Cell, type Workbook } from '../../src/lib/workbook/shape';
import type { FollowUp } from '../../src/lib/schedule/followUp';
import { withExtraColumn } from '../fixtures/workbook';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { sheetsHolding, shown } from '../helpers/fakeSheets';
import { syncedCompute, syncedWorkbook } from '../helpers/syncedWorkbook';

// D3 guard test: any new code that writes a Sheet log row in a synced group must name its shift,
// either by linking a Shifts row's Stack ID to it or by filling For shift on the new row.

afterEach(() => vi.restoreAllMocks());

const ZONE = 'America/New_York';
const NOW = new Date('2025-12-02T12:00:00Z');
const AFTER_SHIFT = new Date('2025-12-06T23:00:00Z');

const AVERY = 'email:avery@example.org';
const BLAKE = 'email:blake@example.org';
const CASEY = 'email:casey@example.org';
const DEVON = 'email:devon@example.org';

const PLAZA_LATE = 'shift:place:test plaza:2025-12-05:16:00-18:00';
const PLAZA_EARLY = 'shift:place:test plaza:2025-12-05:07:00-08:00';
const MARKET_THU = 'shift:place:example market:2025-12-04:09:00-12:00';

const REPORT_DONE: FollowUp = {
	went: 'yes',
	what: null,
	signatures: 12,
	back: 'bring',
	blank: null,
	place: 'good',
	time: null,
	note: null
};

function setupWorkbook(): Workbook {
	let wb = syncedWorkbook();
	if (!(wb['Shifts'][0] as string[]).includes('Stack ID')) {
		wb = withExtraColumn(wb, 'Shifts', 'Stack ID', 99);
	}
	if (!(wb['Sheet log'][0] as string[]).includes('Delivery instructions')) {
		wb = withExtraColumn(wb, 'Sheet log', 'Delivery instructions', 99);
	}
	if (!(wb['Sheet log'][0] as string[]).includes(FOR_SHIFT_HEADER)) {
		wb = withExtraColumn(wb, 'Sheet log', FOR_SHIFT_HEADER, 99);
	}
	const sh = wb['Sheet log'][0] as string[];
	const emptyRow = (id: string): Cell[] => sh.map((h) => (h === 'ID' ? id : null));
	wb['Sheet log'] = [
		...wb['Sheet log'],
		...['S0011', 'S0012', 'S0013', 'S0014', 'S0015', 'S0016'].map(emptyRow)
	];
	return wb;
}

describe('guard: every Sheet log row the app creates names its shift (D3)', () => {
	test('booking pickup/drop-off, Change, top-up pickup/drop-off, and own-sheets report every Sheet log row to a shift', async () => {
		vi.spyOn(console, 'log').mockImplementation(() => {});
		vi.spyOn(console, 'error').mockImplementation(() => {});

		const db = await testDb();
		const wb = setupWorkbook();
		const orgId = await seededGroup(db, shown(wb, syncedCompute));
		await db.update(schema.org).set({ mode: 'synced', petition_on: true }).where(eq(schema.org.id, orgId));
		const [group] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
		const scoped = forOrg(db, orgId);
		const g = sheetsHolding(wb, syncedCompute);

		// 1. Booking with drop-off (with N7 delivery instructions).
		const bDrop = await takeSpots(db, orgId, ZONE, {
			personKey: DEVON,
			shiftKeys: [PLAZA_EARLY],
			sheets: { have: false, count: 5, how: 'dropoff', instructions: 'Side porch box' },
			by: `volunteer:${DEVON}`,
			now: NOW,
			writer: g.writer
		});
		expect(bDrop.booked).toEqual([PLAZA_EARLY]);

		// 2. Booking with pickup.
		const bPick = await takeSpots(db, orgId, ZONE, {
			personKey: AVERY,
			shiftKeys: [PLAZA_LATE],
			sheets: { have: false, count: 6, how: 'pickup' },
			by: `volunteer:${AVERY}`,
			now: NOW,
			writer: g.writer
		});
		expect(bPick.booked).toEqual([PLAZA_LATE]);

		// 3. Changing a booking's sheets answer before delivery updates its linked stack row.
		const [devonBooking] = await scoped.select(
			schema.booking,
			and(eq(schema.booking.person_key, DEVON), eq(schema.booking.shift_key, PLAZA_EARLY))
		);
		await saveSheetPlan(
			db,
			orgId,
			`volunteer:${DEVON}`,
			[devonBooking.source_key],
			{
				has: 'dropoff',
				sheets: 9,
				deliverTo: '200 Example Ave',
				deliveryInstructions: 'Ring bell',
				wantBy: null,
				pickupAt: null
			},
			{ now: NOW, writer: g.writer }
		);

		// 4. Top-up requests (both drop-off and pickup) for booked shifts keep Stack ID on the original stack and fill For shift.
		const [averyBooking] = await scoped.select(
			schema.booking,
			and(eq(schema.booking.person_key, AVERY), eq(schema.booking.shift_key, PLAZA_LATE))
		);
		const averyShiftId = averyBooking.source_key.replace(/^row:/, '');
		const shiftsBefore = g.wb['Shifts'];
		const shHBefore = shiftsBefore[0] as string[];
		const averyOriginalStack = String(
			shiftsBefore.find((r, i) => i > 0 && String(r[shHBefore.indexOf('ID')] ?? '').trim() === averyShiftId)?.[
				shHBefore.indexOf('Stack ID')
			] ?? ''
		).trim();
		expect(averyOriginalStack).not.toBe('');

		const [caseyBooking] = await scoped.select(
			schema.booking,
			and(eq(schema.booking.person_key, CASEY), eq(schema.booking.state, 'booked'))
		);

		await askMore(
			db,
			group,
			AVERY,
			{ bookingKey: averyBooking.source_key, count: 8, how: 'dropoff', deliveryInstructions: 'Leave on bench' },
			NOW,
			g.writer
		);
		await askMore(
			db,
			group,
			CASEY,
			{ bookingKey: caseyBooking.source_key, count: 4, how: 'pickup' },
			NOW,
			g.writer
		);

		// 5. Booking with "I already have sheets" then reporting signatures opens a stack linked via Stack ID.
		const bHave = await takeSpots(db, orgId, ZONE, {
			personKey: BLAKE,
			shiftKeys: [PLAZA_LATE],
			sheets: { have: true },
			by: `volunteer:${BLAKE}`,
			now: NOW,
			writer: g.writer
		});
		expect(bHave.booked).toEqual([PLAZA_LATE]);
		const [blakeBooking] = await scoped.select(
			schema.booking,
			and(eq(schema.booking.person_key, BLAKE), eq(schema.booking.shift_key, PLAZA_LATE))
		);
		await saveReport(db, orgId, `volunteer:${BLAKE}`, blakeBooking.source_key, 'went', { went: 'yes' }, { now: AFTER_SHIFT, writer: g.writer });
		await saveReport(db, orgId, `volunteer:${BLAKE}`, blakeBooking.source_key, 'count', { signatures: 12 }, { now: AFTER_SHIFT, writer: g.writer });
		await sendReport(db, group, BLAKE, blakeBooking.source_key, REPORT_DONE, AFTER_SHIFT, { writer: g.writer });

		await drainWrites(db, orgId, AFTER_SHIFT, g.writer, () => AFTER_SHIFT);

		// Collect every Sheet log row ID written by the app.
		const sheetLogWrites = (await scoped.select(schema.sheet_write)).filter((w) => w.tab === 'Sheet log');
		expect(sheetLogWrites.length).toBeGreaterThanOrEqual(5);

		const shiftsGrid = g.wb['Shifts'];
		const shH = shiftsGrid[0] as string[];
		const shiftIdIdx = shH.indexOf('ID');
		const stackIdIdx = shH.indexOf('Stack ID');
		const pointedStackIds = new Set(
			shiftsGrid
				.slice(1)
				.map((r) => String(r[stackIdIdx] ?? '').trim())
				.filter((v) => v !== '')
		);

		const logGrid = g.wb['Sheet log'];
		const logH = logGrid[0] as string[];
		const logIdIdx = logH.indexOf('ID');
		const forShiftIdx = logH.indexOf(FOR_SHIFT_HEADER);
		const notesIdx = logH.indexOf('Notes');

		for (const w of sheetLogWrites) {
			const row = logGrid.find((r, i) => i > 0 && String(r[logIdIdx] ?? '').trim() === w.sheet_id);
			expect(row, `Sheet log row ${w.sheet_id} should exist in workbook`).toBeDefined();
			const hasShiftPointer = pointedStackIds.has(w.sheet_id);
			const forShift = String(row![forShiftIdx] ?? '').trim();
			expect(
				hasShiftPointer || forShift !== '',
				`Sheet log row ${w.sheet_id} must either be pointed at by a Shifts Stack ID or have "${FOR_SHIFT_HEADER}" filled`
			).toBe(true);
		}

		// Verify top-up rows specifically did NOT hijack Avery's Shifts Stack ID and have Notes = Top-up for ...
		const averyShiftRow = shiftsGrid.find((r, i) => i > 0 && String(r[shiftIdIdx] ?? '').trim() === averyBooking.source_key.replace(/^row:/, ''));
		expect(averyShiftRow?.[stackIdIdx]).toBe(averyOriginalStack);
		const averyTopUpRow = logGrid.find(
			(r, i) => i > 0 && String(r[forShiftIdx] ?? '').trim() === averyBooking.source_key.replace(/^row:/, '')
		);
		expect(averyTopUpRow).toBeDefined();
		expect(String(averyTopUpRow?.[notesIdx] ?? '')).toBe('Top-up for Fri Dec 5, Test Plaza');
	});
});
