// B7 (2026-12-12): a booking reads "scheduled" when its Sheet log row, as last read, has
// Drop-off/pickup scheduled filled and Delivered on blank. Made-up rows from the fixture.
import { describe, expect, test } from 'vitest';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { makeWorkbook, withRenamedHeader } from '../fixtures/workbook';
import { scheduledOnSheetLog } from '../../src/lib/server/app/sheetPlan';

describe('scheduledOnSheetLog', () => {
	test('scheduled and not delivered counts; delivered, unscheduled, unknown or no row does not', async () => {
		const db = await testDb();
		const orgId = await seededGroup(db, makeWorkbook());
		const bookings = [
			{ source_key: 'b-scheduled', stack_sheet_id: 'S0004' },
			{ source_key: 'b-delivered', stack_sheet_id: 'S0003' },
			{ source_key: 'b-unknown', stack_sheet_id: 'S9999' },
			{ source_key: 'b-none', stack_sheet_id: null }
		];
		const out = await scheduledOnSheetLog(db, orgId, bookings, []);
		expect([...out]).toEqual(['b-scheduled']);
	});

	test('no bookings, or none with a row, reads nothing', async () => {
		const db = await testDb();
		const orgId = await seededGroup(db, makeWorkbook());
		expect((await scheduledOnSheetLog(db, orgId, [], [])).size).toBe(0);
		expect((await scheduledOnSheetLog(db, orgId, [{ source_key: 'b', stack_sheet_id: null }], [{ booking_key: 'b', stack_id: null }])).size).toBe(0);
	});

	test('new Sheet log headers read like the old ones', async () => {
		const bookings = [
			{ source_key: 'b-scheduled', stack_sheet_id: 'S0004' },
			{ source_key: 'b-delivered', stack_sheet_id: 'S0003' },
			{ source_key: 'b-unknown', stack_sheet_id: 'S9999' },
			{ source_key: 'b-none', stack_sheet_id: null }
		];
		const oldDb = await testDb();
		const oldOrg = await seededGroup(oldDb, makeWorkbook());
		const expected = [...(await scheduledOnSheetLog(oldDb, oldOrg, bookings, []))];

		let wb = withRenamedHeader(makeWorkbook(), 'Sheet log', 'Sheets', 'Blank sheets needed');
		wb = withRenamedHeader(wb, 'Sheet log', 'Drop-off/pickup scheduled', 'Blank sheets handoff date');
		const db = await testDb();
		const orgId = await seededGroup(db, wb);
		expect([...(await scheduledOnSheetLog(db, orgId, bookings, []))]).toEqual(expected);
	});

	test('mixed old and new Sheet log headers', async () => {
		const bookings = [
			{ source_key: 'b-scheduled', stack_sheet_id: 'S0004' },
			{ source_key: 'b-delivered', stack_sheet_id: 'S0003' },
			{ source_key: 'b-unknown', stack_sheet_id: 'S9999' },
			{ source_key: 'b-none', stack_sheet_id: null }
		];
		const oldDb = await testDb();
		const oldOrg = await seededGroup(oldDb, makeWorkbook());
		const expected = [...(await scheduledOnSheetLog(oldDb, oldOrg, bookings, []))];

		for (const [from, to] of [
			['Sheets', 'Blank sheets needed'],
			['Drop-off/pickup scheduled', 'Blank sheets handoff date']
		] as const) {
			const db = await testDb();
			const orgId = await seededGroup(db, withRenamedHeader(makeWorkbook(), 'Sheet log', from, to));
			expect([...(await scheduledOnSheetLog(db, orgId, bookings, []))]).toEqual(expected);
		}
	});
});
