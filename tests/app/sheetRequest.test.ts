import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, test, vi } from 'vitest';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { takeSpots } from '../../src/lib/server/app/book';
import { saveReport, sendReport } from '../../src/lib/server/app/report';
import { cancelSheetRequest, ownTimeRequestsFor, requestSheets } from '../../src/lib/server/app/sheetRequest';
import { runRead } from '../../src/lib/server/mirror/run';
import { drainWrites } from '../../src/lib/server/sync/outbox';
import { openSheetLogRows } from '../../src/lib/server/sync/planCells';
import { NO_ADDRESS } from '../../src/lib/server/sync/sheetLog';
import { COLLECTED_HEADER, FOR_SHIFT_HEADER, HANDOFF_HEADER, type Cell, type Workbook } from '../../src/lib/workbook/shape';
import { withExtraColumn } from '../fixtures/workbook';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { sheetsHolding, shown } from '../helpers/fakeSheets';
import { syncedCompute, syncedWorkbook } from '../helpers/syncedWorkbook';
import { token } from '../mirror/google';

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

const NOW = new Date('2025-12-02T15:00:00Z');
const AFTER_SHIFT = new Date('2025-12-06T23:00:00Z');
const DEVON = 'email:devon@example.org';
const AVERY = 'email:avery@example.org';
const PLAZA_LATE = 'shift:place:test plaza:2025-12-05:16:00-18:00';

function wbWithCols(): Workbook {
	let wb = syncedWorkbook();
	if (!(wb['Shifts'][0] as string[]).includes('Stack ID')) wb = withExtraColumn(wb, 'Shifts', 'Stack ID', 99);
	if (!(wb['Sheet log'][0] as string[]).includes('Delivery instructions')) wb = withExtraColumn(wb, 'Sheet log', 'Delivery instructions', 99);
	if (!(wb['Sheet log'][0] as string[]).includes(FOR_SHIFT_HEADER)) wb = withExtraColumn(wb, 'Sheet log', FOR_SHIFT_HEADER, 99);
	const sh = wb['Sheet log'][0] as string[];
	const emptyRow = (id: string): Cell[] => sh.map((h) => (h === 'ID' ? id : null));
	wb['Sheet log'] = [...wb['Sheet log'], ...['S0011', 'S0012', 'S0013'].map(emptyRow)];
	return wb;
}

async function setup() {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(NOW);
	vi.spyOn(console, 'log').mockImplementation(() => {});
	vi.spyOn(console, 'error').mockImplementation(() => {});
	const db = await testDb();
	const wb = wbWithCols();
	const orgId = await seededGroup(db, shown(wb, syncedCompute));
	await db.update(schema.org).set({ mode: 'synced', petition_on: true }).where(eq(schema.org.id, orgId));
	const [group] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
	const g = sheetsHolding(wb, syncedCompute);
	const scoped = forOrg(db, orgId);
	const cell = (sheetId: string, header: string) => {
		const grid = g.wb['Sheet log'];
		const hd = grid[0] as string[];
		const row = grid.find((r, i) => i > 0 && String(r[hd.indexOf('ID')] ?? '').trim() === sheetId);
		return String(row?.[hd.indexOf(header)] ?? '');
	};
	return { db, group, orgId, g, scoped, cell, wb };
}

describe('own-time sheet requests (Get sheets without picking a shift)', () => {
	test('refuses non-synced or petition-off groups and validates fields', async () => {
		const { db, group, orgId, g } = await setup();
		await db.update(schema.org).set({ petition_on: false }).where(eq(schema.org.id, orgId));
		const [offGroup] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
		expect(
			await requestSheets(
				db,
				offGroup,
				DEVON,
				{ count: 5, how: 'pickup', returnHow: 'bring', backBy: '2025-12-19' },
				NOW,
				g.writer
			)
		).toMatchObject({ ok: false });

		await db.update(schema.org).set({ mode: 'moved', petition_on: true }).where(eq(schema.org.id, orgId));
		const [movedGroup] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
		expect(
			await requestSheets(
				db,
				movedGroup,
				DEVON,
				{ count: 5, how: 'pickup', returnHow: 'bring', backBy: '2025-12-19' },
				NOW,
				g.writer
			)
		).toMatchObject({ ok: false });

		const bad = await requestSheets(
			db,
			group,
			DEVON,
			{ count: 0, how: '', returnHow: 'pickup', returnWhere: '', backBy: '2025-12-01' },
			NOW,
			g.writer
		);
		expect(bad.ok).toBe(false);
		if (!bad.ok) {
			expect(bad.errors.count).toBeTruthy();
			expect(bad.errors.how).toBeTruthy();
			expect(bad.errors.pickupWhere).toBeTruthy();
			expect(bad.errors.backBy).toBeTruthy();
		}
	});

	test('the return date is optional: no date lands on the row and the card without one, and a bad date is still refused (2026-12-21)', async () => {
		const { db, group, scoped, g, cell } = await setup();
		const ask = { count: 5, how: 'pickup', returnHow: 'pickup', returnWhere: 'Corner store', backBy: '' } as const;
		const made = await requestSheets(db, group, DEVON, ask, NOW, g.writer);
		if (!made.ok) throw new Error('expected ok');
		const [stack] = await scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, made.stackId!));
		expect(cell(stack.sheet_log_id!, 'Notes')).toBe('Own time. No return date given (pick up).');
		expect(cell(stack.sheet_log_id!, 'Collect at')).toBe('Corner store');
		expect(cell(stack.sheet_log_id!, FOR_SHIFT_HEADER)).toBe('No shift');
		expect(await ownTimeRequestsFor(db, group, DEVON)).toMatchObject([{ id: made.id, backBy: null, returnWhere: 'Corner store' }]);
		// The same request again is a repeat, not a second row.
		expect(await requestSheets(db, group, DEVON, ask, NOW, g.writer)).toMatchObject({ ok: true, id: made.id, duplicate: true });
		for (const backBy of ['2025-12-01', 'soon']) {
			expect(await requestSheets(db, group, DEVON, { ...ask, backBy }, NOW, g.writer)).toMatchObject({ ok: false, errors: { backBy: 'Choose a date today or later.' } });
		}
	});

	test('writes standalone Sheet log row with exact columns and zero change history rows', async () => {
		const { db, group, scoped, g, cell } = await setup();
		const changesBefore = (await scoped.select(schema.change)).length;

		const dropRes = await requestSheets(
			db,
			group,
			DEVON,
			{
				count: 6,
				how: 'dropoff',
				deliverTo: '400 Example St SW, 20024',
				deliveryInstructions: 'Side gate code 4417',
				planText: 'Farmers market',
				returnHow: 'pickup',
				returnWhere: 'Corner of 14th and U',
				backBy: '2025-12-19',
				anythingElse: 'After 4pm works best'
			},
			NOW,
			g.writer
		);
		expect(dropRes).toMatchObject({ ok: true, count: 6, how: 'dropoff', duplicate: false });
		if (!dropRes.ok) throw new Error('expected ok');
		const [dropStack] = await scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, dropRes.stackId!));
		const id1 = dropStack.sheet_log_id!;
		expect(cell(id1, 'Circulator')).toBe('Devon Testwell');
		expect(cell(id1, 'Sheets')).toBe('6');
		expect(cell(id1, 'Who delivers')).toBe('');
		expect(cell(id1, HANDOFF_HEADER)).toBe('400 Example St SW, 20024');
		expect(cell(id1, 'Delivery instructions')).toBe('Side gate code 4417');
		expect(cell(id1, 'Collect at')).toBe('Corner of 14th and U, by Fri, Dec 19');
		expect(cell(id1, 'Notes')).toBe('Own time. Plans to collect: Farmers market. Back by Fri, Dec 19 (pick up). After 4pm works best');
		expect(cell(id1, FOR_SHIFT_HEADER)).toBe('No shift');

		// Blank Drop-off address falls back to NO_ADDRESS (pink until a person acts), not People home_address.
		const blankAddrRes = await requestSheets(
			db,
			group,
			DEVON,
			{
				count: 3,
				how: 'dropoff',
				deliverTo: '',
				returnHow: 'bring',
				backBy: '2025-12-20'
			},
			NOW,
			g.writer
		);
		expect(blankAddrRes).toMatchObject({ ok: true, duplicate: false });
		if (!blankAddrRes.ok) throw new Error('expected ok');
		expect(blankAddrRes.stackId).not.toBe(dropRes.stackId);
		const [blankStack] = await scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, blankAddrRes.stackId!));
		const id2 = blankStack.sheet_log_id!;
		expect(id2).not.toBe(id1);
		expect(cell(id2, HANDOFF_HEADER)).toBe(NO_ADDRESS);
		expect(cell(id2, 'Collect at')).toBe('');
		expect(cell(id2, 'Notes')).toBe('Own time. Back by Sat, Dec 20 (bringing them).');
		expect(cell(id2, FOR_SHIFT_HEADER)).toBe('No shift');

		// Pickup + bring creates a third separate row, never linked to the earlier ones.
		const pickRes = await requestSheets(
			db,
			group,
			AVERY,
			{
				count: 4,
				how: 'pickup',
				returnHow: 'bring',
				backBy: '2025-12-20'
			},
			NOW,
			g.writer
		);
		expect(pickRes.ok).toBe(true);
		if (!pickRes.ok) throw new Error('expected ok');
		const [pickStack] = await scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, pickRes.stackId!));
		expect(cell(pickStack.sheet_log_id!, 'Who delivers')).toBe('Volunteer picks up');
		expect(cell(pickStack.sheet_log_id!, HANDOFF_HEADER)).toBe('');
		expect(cell(pickStack.sheet_log_id!, FOR_SHIFT_HEADER)).toBe('No shift');

		// Requests create zero change history rows.
		expect((await scoped.select(schema.change)).length).toBe(changesBefore);
	});

	test('is double-submit idempotent for identical open requests', async () => {
		const { db, group, scoped, g } = await setup();
		const payload = { count: 5, how: 'pickup', returnHow: 'bring', backBy: '2025-12-19' } as const;
		const r1 = await requestSheets(db, group, DEVON, payload, NOW, g.writer);
		const r2 = await requestSheets(db, group, DEVON, payload, NOW, g.writer);
		expect(r1).toMatchObject({ ok: true, duplicate: false });
		expect(r2).toMatchObject({ ok: true, duplicate: true });
		expect((await scoped.select(schema.sheet_ask, eq(schema.sheet_ask.person_key, DEVON)))).toHaveLength(1);
	});

	test('request stands alone: never joins booking plans or after-shift report linkToOpenStack', async () => {
		const { db, group, orgId, scoped, g, wb } = await setup();
		const req = await requestSheets(db, group, DEVON, { count: 5, how: 'dropoff', returnHow: 'bring', backBy: '2025-12-19' }, NOW, g.writer);
		expect(req.ok).toBe(true);
		if (!req.ok) throw new Error('expected ok');
		await runRead(db, orgId, NOW, g.fetch, { token });

		// Booking on the same volunteer opens its own separate stack.
		const booked = await takeSpots(db, orgId, 'America/New_York', {
			personKey: DEVON,
			shiftKeys: [PLAZA_LATE],
			sheets: { have: true },
			by: `volunteer:${DEVON}`,
			now: NOW,
			writer: g.writer
		});
		expect(booked.booked).toEqual([PLAZA_LATE]);

		const [booking] = await scoped.select(schema.booking, eq(schema.booking.person_key, DEVON));
		await saveReport(db, orgId, `volunteer:${DEVON}`, booking.source_key, 'went', { went: 'yes' }, { now: AFTER_SHIFT, writer: g.writer });
		await saveReport(db, orgId, `volunteer:${DEVON}`, booking.source_key, 'count', { signatures: 10 }, { now: AFTER_SHIFT, writer: g.writer });
		await sendReport(
			db,
			group,
			DEVON,
			booking.source_key,
			{ went: 'yes', signatures: 10, back: 'bring', blank: null, place: 'good', time: null, note: null },
			AFTER_SHIFT,
			{ writer: g.writer }
		);
		await drainWrites(db, orgId, AFTER_SHIFT, g.writer);

		const [updatedBooking] = await scoped.select(schema.booking, eq(schema.booking.source_key, booking.source_key));
		const [reqStack] = await scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, req.stackId!));
		expect(updatedBooking.stack_sheet_id).not.toBe(reqStack.sheet_log_id);
		expect(await db.transaction((t) => openSheetLogRows(t, orgId, DEVON))).not.toEqual(
			expect.arrayContaining([expect.objectContaining({ sheetId: reqStack.sheet_log_id })])
		);
		void wb;
	});

	test('cancel puts 0 in Sheets before delivery, never overwrites a typed count, refuses after delivery, and closes on Collected on', async () => {
		const { db, group, orgId, scoped, g, cell } = await setup();
		const made = await requestSheets(db, group, DEVON, { count: 5, how: 'dropoff', returnHow: 'bring', backBy: '2025-12-19' }, NOW, g.writer);
		if (!made.ok) throw new Error('expected ok');
		const [stack] = await scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, made.stackId!));
		const sheetId = stack.sheet_log_id!;

		// Open request appears in ownTimeRequestsFor with canCancel = true.
		expect(await ownTimeRequestsFor(db, group, DEVON)).toEqual([
			{ id: made.id, count: 5, how: 'dropoff', returnHow: 'bring', returnWhere: null, backBy: '2025-12-19', delivered: false, canCancel: true }
		]);

		// Simulate organizer editing Sheets count to 8 in Sheet log.
		const grid = g.wb['Sheet log'];
		const hd = grid[0] as string[];
		const row = grid.find((r, i) => i > 0 && String(r[hd.indexOf('ID')] ?? '').trim() === sheetId)!;
		row[hd.indexOf('Sheets')] = 8;
		vi.setSystemTime(new Date('2025-12-03T10:00:00Z'));
		await runRead(db, orgId, new Date('2025-12-03T10:00:00Z'), g.fetch, { token });

		vi.setSystemTime(new Date('2025-12-03T11:00:00Z'));
		const refusedTyped = await cancelSheetRequest(db, group, DEVON, made.id, new Date('2025-12-03T11:00:00Z'), g.writer);
		expect(refusedTyped.ok).toBe(false);
		expect(cell(sheetId, 'Sheets')).toBe('8');
		expect(await ownTimeRequestsFor(db, group, DEVON)).toHaveLength(1);

		// A fresh second request NOT edited by a person cancels cleanly to 0.
		const req2At = new Date('2025-12-03T11:30:00Z');
		vi.setSystemTime(req2At);
		const second = await requestSheets(db, group, DEVON, { count: 4, how: 'pickup', returnHow: 'pickup', returnWhere: 'Office', backBy: '2025-12-21' }, req2At, g.writer);
		if (!second.ok) throw new Error('expected ok');
		const [secondStack] = await scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, second.stackId!));
		const secondSheetId = secondStack.sheet_log_id!;
		vi.setSystemTime(new Date('2025-12-03T12:00:00Z'));
		const cancelled = await cancelSheetRequest(db, group, DEVON, second.id, new Date('2025-12-03T12:00:00Z'), g.writer);
		expect(cancelled).toEqual({ ok: true, count: 4 });
		expect(cell(secondSheetId, 'Sheets')).toBe('0');
		expect((await ownTimeRequestsFor(db, group, DEVON)).map((r) => r.id)).toEqual([made.id]);

		// Delivering the first request sets canCancel = false and refuses cancel.
		row[hd.indexOf('Delivered on')] = 46000;
		vi.setSystemTime(new Date('2025-12-04T10:00:00Z'));
		await runRead(db, orgId, new Date('2025-12-04T10:00:00Z'), g.fetch, { token });
		expect(await ownTimeRequestsFor(db, group, DEVON)).toEqual([
			{ id: made.id, count: 8, how: 'dropoff', returnHow: 'bring', returnWhere: null, backBy: '2025-12-19', delivered: true, canCancel: false }
		]);
		vi.setSystemTime(new Date('2025-12-04T11:00:00Z'));
		expect(await cancelSheetRequest(db, group, DEVON, made.id, new Date('2025-12-04T11:00:00Z'), g.writer)).toMatchObject({ ok: false });

		// Filling Collected on closes sheet_ask and removes the card.
		row[hd.indexOf(COLLECTED_HEADER)] = 46005;
		vi.setSystemTime(new Date('2025-12-05T10:00:00Z'));
		await runRead(db, orgId, new Date('2025-12-05T10:00:00Z'), g.fetch, { token });
		expect(await ownTimeRequestsFor(db, group, DEVON)).toEqual([]);
		const [closedAsk] = await scoped.select(schema.sheet_ask, eq(schema.sheet_ask.id, made.id));
		expect(closedAsk.closed_at).not.toBeNull();
	});
});
