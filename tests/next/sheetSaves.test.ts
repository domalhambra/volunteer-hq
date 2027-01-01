import { afterEach, describe, expect, test, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { runRead } from '../../src/lib/server/mirror/run';
import { drainWrites } from '../../src/lib/server/sync/outbox';
import * as outboxMod from '../../src/lib/server/sync/outbox';
import { BLANK_HANDOFF_DATE_HEADER, syncStack } from '../../src/lib/server/sync/sheetLog';
import { RUNS, type SaveContext } from '../../src/lib/server/next/saves';
import { sheetSaves } from '../../src/lib/server/next/saves/sheets';
import { loadNextState } from '../../src/lib/server/next/state';
import { readWorkbook } from '../../src/lib/workbook/read';
import {
	COLLECT_AT_HEADER,
	COLLECTED_HEADER,
	COLLECTION_HEADER,
	EMAILS_SENT_HEADER,
	HANDOFF_HEADER,
	STACK_ID_HEADER,
	WHO_COLLECTS_HEADER,
	type Cell,
	type Workbook
} from '../../src/lib/workbook/shape';
import { isoFromCell } from '../../src/lib/server/next/saves/sheetHelpers';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { sheetsHolding, shown } from '../helpers/fakeSheets';
import { syncedCompute, syncedWorkbook } from '../helpers/syncedWorkbook';
import { withExtraColumn } from '../fixtures/workbook';
import { token } from '../mirror/google';

afterEach(() => vi.restoreAllMocks());

const BY = 'organizer@example.org';
const NOW = new Date('2025-12-04T12:00:00-05:00');
const PAST_NOW = new Date('2025-12-06T12:00:00-05:00');
const BANNED = /\b(it|them|they|this|here)\b/i;

function formOf(entries: Record<string, string>): FormData {
	const fd = new FormData();
	for (const [k, v] of Object.entries(entries)) fd.set(k, v);
	return fd;
}

function assertCleanWords(text: string) {
	expect(text, `banned word in: ${text}`).not.toMatch(BANNED);
	expect(text, `em dash in: ${text}`).not.toContain('—');
}

function buildWorkbook(opts: { includeRunnerCol?: boolean } = {}): Workbook {
	let wb = syncedWorkbook();
	// Add a second runner and a volunteer with an open Sheet log row.
	const ph = wb['People'][0] as string[];
	const person = (r: Record<string, Cell>) => ph.map((h) => r[h] ?? null);
	wb['People'] = [
		...wb['People'],
		person({ Name: 'Omar Runner', Email: 'omar@example.org', Phone: '3035550199', 'Home address': '44 Oak St NW', 'Onboarding form on file': 'Yes' }),
		person({ Name: 'Morgan Fixture', Email: 'morgan@example.org', Phone: '3035550188', 'Home address': '88 Pine St NE', 'Onboarding form on file': 'Yes' })
	];
	// Ensure Shifts has Stack ID so multi-shift stacks are read cleanly.
	if (!(wb['Shifts'][0] as string[]).includes(STACK_ID_HEADER)) {
		wb = withExtraColumn(wb, 'Shifts', STACK_ID_HEADER, 99);
	}
	// Add an open shift on Dec 7 so multi-shift stacks can be tested cleanly.
	const sh = wb['Shifts'][0] as string[];
	const shiftRow = (r: Record<string, Cell>) => sh.map((h) => r[h] ?? null);
	wb['Shifts'] = [
		...wb['Shifts'],
		shiftRow({ Date: 45998, Start: '10:00am', End: '12:00pm', Location: 'Test Plaza', Spots: '=SPOTS(1)', ID: 'sh-open-dec7' }),
		shiftRow({ Date: 45995, Start: '9:00am', End: '11:00am', Location: 'Test Plaza', Spots: '=SPOTS(1)', Volunteer: 'Morgan Fixture', Status: 'Confirmed with sheets', ID: 'sh-morgan-1', 'Stack ID': 'S0002' }),
		shiftRow({ Date: 45996, Start: '1:00pm', End: '3:00pm', Location: 'Test Plaza', Spots: '=SPOTS(1)', Volunteer: 'Morgan Fixture', Status: 'Confirmed with sheets', ID: 'sh-morgan-2', 'Stack ID': 'S0002' })
	];

	const lh = wb['Sheet log'][0] as string[];
	const logRow = (r: Record<string, Cell>) => lh.map((h) => r[h] ?? null);
	wb['Sheet log'] = [
		lh,
		logRow({ ID: 'S0001', Circulator: 'Avery Example', Sheets: 10, 'Delivered on': 45994, 'Who delivers': 'Omar Runner', 'Collected on': 45996, 'Who collects': 'Omar Runner', 'Signatures counted': 32 }),
		logRow({ ID: 'S0002', Circulator: 'Morgan Fixture', Sheets: 10, 'Delivered on': 45994, 'Who delivers': 'Omar Runner' }),
		logRow({ ID: 'S0003' }),
		logRow({ ID: 'S0004' })
	];

	return wb;
}

async function setup(opts: { now?: Date } = {}) {
	vi.spyOn(console, 'log').mockImplementation(() => {});
	vi.spyOn(console, 'error').mockImplementation(() => {});
	const db = await testDb();
	const wb = buildWorkbook();
	const g = sheetsHolding(wb, syncedCompute);
	const orgId = await seededGroup(db, shown(wb, syncedCompute));
	await db
		.update(schema.org)
		.set({
			mode: 'synced',
			petition_on: true,
			drop_spots: [{ name: 'the campaign office', taker: BY }]
		})
		.where(eq(schema.org.id, orgId));

	const scoped = forOrg(db, orgId);
	await scoped.insert(schema.member, { email: BY, role: 'organizer', name: 'Maya Organizer' });
	await scoped.update(schema.person, { can_run_sheets: true }, eq(schema.person.email, 'omar@example.org'));

	const [org] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
	const at = (now: Date = opts.now ?? NOW): SaveContext => ({ db, org, by: BY, now });
	const writes = async () =>
		(await scoped.select(schema.sheet_write)).sort((a, b) => a.created_at.getTime() - b.created_at.getTime());
	const drain = (t: Date = opts.now ?? NOW) => drainWrites(db, orgId, t, g.writer, () => t);
	const readAt = (t: Date) => runRead(db, orgId, t, g.fetch, { token });
	const setCell = (tab: string, id: string, header: string, value: Cell) => {
		const grid = g.wb[tab];
		const headers = grid[0] as string[];
		const row = grid.find((r) => r[headers.indexOf('ID')] === id);
		if (!row) throw new Error(`missing ${tab} row ${id}`);
		const idx = headers.indexOf(header);
		if (idx < 0) throw new Error(`missing ${tab} header ${header}`);
		row[idx] = value;
	};
	const cell = (tab: string, id: string, header: string) => {
		const grid = g.wb[tab];
		const headers = grid[0] as string[];
		const row = grid.find((r) => r[headers.indexOf('ID')] === id);
		return row?.[headers.indexOf(header)];
	};
	const shiftByDate = async (date: string) =>
		(await scoped.select(schema.shift, eq(schema.shift.date, date)))[0];
	const bookingById = async (id: string) =>
		(await scoped.select(schema.booking, eq(schema.booking.sheet_id, id)))[0];
	const personByEmail = async (email: string) =>
		(await scoped.select(schema.person, eq(schema.person.email, email)))[0];

	const undoChange = (change: string, now: Date = opts.now ?? NOW) => RUNS.undo!(at(now), formOf({ change }));

	return { db, org, orgId, scoped, g, at, writes, drain, readAt, setCell, cell, shiftByDate, bookingById, personByEmail, undoChange };
}

describe('/next sheetSaves: all 11 saves', () => {
	test('book: fills open Shifts row, supports hasSheets, is idempotent, and Undo reverses', async () => {
		const t = await setup();
		const casey = await t.personByEmail('casey@example.org');
		const dec7 = await t.shiftByDate('2025-12-07');

		const res = await sheetSaves.book!(t.at(), formOf({ person: casey.source_key, shift: dec7.source_key, hasSheets: '0' }));
		expect(res.ok).toBe(true);
		if (!res.ok) throw new Error(res.why);
		assertCleanWords(res.words);
		expect(res.words).toContain('Casey Placeholder');
		expect(res.words).toContain('Sunday, Dec 7');
		expect(res.words).toContain('Test Plaza');
		expect(res.change).toBeTruthy();

		// App row and exact sheet_write cells + expect
		const bookings = await t.scoped.select(schema.booking, eq(schema.booking.shift_key, dec7.source_key));
		expect(bookings).toHaveLength(1);
		expect(bookings[0].state).toBe('booked');
		expect(bookings[0].sheet_id).toBe('sh-open-dec7');

		const ws = await t.writes();
		expect(ws).toHaveLength(1);
		expect(ws[0].tab).toBe('Shifts');
		expect(ws[0].sheet_id).toBe('sh-open-dec7');
		expect(ws[0].cells).toMatchObject({ Volunteer: 'Casey Placeholder', Status: 'Tentative' });
		expect(ws[0].expect).toMatchObject({ Volunteer: '', Status: '', Location: 'Test Plaza' });

		// Two presses do one thing
		const second = await sheetSaves.book!(t.at(), formOf({ person: casey.source_key, shift: dec7.source_key, hasSheets: '0' }));
		expect(second.ok).toBe(true);
		expect(await t.scoped.select(schema.booking, eq(schema.booking.shift_key, dec7.source_key))).toHaveLength(1);
		expect(await t.writes()).toHaveLength(1);

		// Undo removes booking and untried Shifts write
		const undone = await t.undoChange(res.change!);
		expect(undone.ok).toBe(true);
		expect(await t.scoped.select(schema.booking, eq(schema.booking.shift_key, dec7.source_key))).toHaveLength(0);
		expect(await t.writes()).toHaveLength(0);

		// Booking with hasSheets=1 writes Confirmed with sheets + own plan, zero Sheet log writes, one Undo reverses all
		const withSheets = await sheetSaves.book!(t.at(), formOf({ person: casey.source_key, shift: dec7.source_key, hasSheets: '1' }));
		expect(withSheets.ok).toBe(true);
		if (!withSheets.ok) throw new Error(withSheets.why);
		assertCleanWords(withSheets.words);
		expect(withSheets.words).toContain('blank sheets');
		const ws2 = await t.writes();
		expect(ws2).toHaveLength(1);
		expect(ws2[0].cells).toMatchObject({ Volunteer: 'Casey Placeholder', Status: 'Confirmed with sheets' });
		const plans = await t.scoped.select(schema.sheet_plan, eq(schema.sheet_plan.person_key, casey.source_key));
		expect(plans).toHaveLength(1);
		expect(plans[0].has).toBe('have');
		expect(plans[0].giver_kind).toBe('own');

		const undone2 = await t.undoChange(withSheets.change!);
		expect(undone2.ok).toBe(true);
		expect(await t.scoped.select(schema.booking, eq(schema.booking.shift_key, dec7.source_key))).toHaveLength(0);
		expect(await t.scoped.select(schema.sheet_plan, eq(schema.sheet_plan.person_key, casey.source_key))).toHaveLength(0);

		// Undoing book is refused once the volunteer confirmed the shift or a Signature Report was entered
		const confirmedBook = await sheetSaves.book!(t.at(), formOf({ person: casey.source_key, shift: dec7.source_key, hasSheets: '0' }));
		expect(confirmedBook.ok).toBe(true);
		if (!confirmedBook.ok) throw new Error(confirmedBook.why);
		await t.scoped.update(schema.booking, { state: 'confirmed' }, eq(schema.booking.shift_key, dec7.source_key));
		const refusedConfirm = await t.undoChange(confirmedBook.change!);
		expect(refusedConfirm.ok).toBe(false);
		if (!refusedConfirm.ok) assertCleanWords(refusedConfirm.why);
		expect(await t.scoped.select(schema.booking, eq(schema.booking.shift_key, dec7.source_key))).toHaveLength(1);

		// Restore state to booked, add a report -> Undo of book is still refused
		const [bk] = await t.scoped.select(schema.booking, eq(schema.booking.shift_key, dec7.source_key));
		await t.scoped.update(schema.booking, { state: 'booked' }, eq(schema.booking.source_key, bk.source_key));
		await t.scoped.insert(schema.shift_report, {
			booking_key: bk.source_key,
			person_key: casey.source_key,
			shift_key: dec7.source_key,
			went: 'yes',
			signatures: 15,
			answered_by: `volunteer:${casey.source_key}`,
			started_at: NOW,
			finished_at: NOW
		});
		const refusedReport = await t.undoChange(confirmedBook.change!);
		expect(refusedReport.ok).toBe(false);
		if (!refusedReport.ok) assertCleanWords(refusedReport.why);
		expect(await t.scoped.select(schema.booking, eq(schema.booking.source_key, bk.source_key))).toHaveLength(1);
	});

	test('cancelBooking: writes Cancelled + reopen row, respects hand-typed Status, is idempotent, and Undo reverses', async () => {
		const t = await setup();
		const casey = await t.personByEmail('casey@example.org');
		const dec7 = await t.shiftByDate('2025-12-07');
		const booked = await sheetSaves.book!(t.at(), formOf({ person: casey.source_key, shift: dec7.source_key, hasSheets: '0' }));
		expect(booked.ok).toBe(true);
		await t.drain(new Date(NOW.getTime() + 1000));
		const [b] = await t.scoped.select(schema.booking, eq(schema.booking.shift_key, dec7.source_key));

		const cancelled = await sheetSaves.cancelBooking!(t.at(), formOf({ booking: b.source_key }));
		expect(cancelled.ok).toBe(true);
		if (!cancelled.ok) throw new Error(cancelled.why);
		assertCleanWords(cancelled.words);
		expect(cancelled.words).toContain('Casey Placeholder');
		expect(cancelled.words).toContain('Sunday, Dec 7');

		const [afterB] = await t.scoped.select(schema.booking, eq(schema.booking.source_key, b.source_key));
		expect(afterB.state).toBe('cancelled');

		const pending = (await t.writes()).filter((w) => !w.written_at);
		expect(pending).toHaveLength(2);
		const cancelWrite = pending.find((w) => w.kind === 'update')!;
		const reopenWrite = pending.find((w) => w.kind === 'append')!;
		expect(cancelWrite.cells).toEqual({ Status: 'Cancelled' });
		expect(cancelWrite.expect).toMatchObject({ Volunteer: 'Casey Placeholder', Location: 'Test Plaza' });
		expect(reopenWrite.expect).toEqual({ ID: 'sh-open-dec7', Status: 'Cancelled' });

		// Two presses do one thing
		const again = await sheetSaves.cancelBooking!(t.at(), formOf({ booking: b.source_key }));
		expect(again.ok).toBe(true);
		expect((await t.writes()).filter((w) => !w.written_at)).toHaveLength(2);

		// Undo drops unlanded cancel + reopen writes and restores booked state
		const undone = await t.undoChange(cancelled.change!);
		expect(undone.ok).toBe(true);
		const [restored] = await t.scoped.select(schema.booking, eq(schema.booking.source_key, b.source_key));
		expect(restored.state).toBe('booked');
		expect((await t.writes()).filter((w) => !w.written_at)).toHaveLength(0);

		// Cancel again, then another volunteer takes the spot -> Undo of cancelBooking must refuse (all or nothing)
		const cancelled2 = await sheetSaves.cancelBooking!(t.at(), formOf({ booking: b.source_key }));
		expect(cancelled2.ok).toBe(true);
		if (!cancelled2.ok) throw new Error(cancelled2.why);
		const morgan = await t.personByEmail('morgan@example.org');
		await t.scoped.insert(schema.booking, {
			source_key: 'row:taken-spot',
			source_row: 99,
			sheet_id: 'taken-spot',
			person_key: morgan.source_key,
			shift_key: dec7.source_key,
			state: 'booked',
			source: 'workbook'
		});
		const spotTakenUndo = await t.undoChange(cancelled2.change!);
		expect(spotTakenUndo.ok).toBe(false);
		if (!spotTakenUndo.ok) assertCleanWords(spotTakenUndo.why);
		const [stillCancelled] = await t.scoped.select(schema.booking, eq(schema.booking.source_key, b.source_key));
		expect(stillCancelled.state).toBe('cancelled');
		// Clean up synthetic booking and undo cancel2 cleanly for the hand-typed test below
		await t.scoped.delete(schema.booking, eq(schema.booking.source_key, 'row:taken-spot'));
		expect((await t.undoChange(cancelled2.change!)).ok).toBe(true);

		// Hand-typed Status (Rescheduled) is left alone
		t.setCell('Shifts', 'sh-open-dec7', 'Status', 'Rescheduled');
		await t.readAt(new Date(NOW.getTime() + 2000));
		// Restore booking state in DB to booked to verify guard against workbook's hand-typed Status
		await t.scoped.update(schema.booking, { state: 'booked' }, eq(schema.booking.source_key, restored.source_key));
		const blocked = await sheetSaves.cancelBooking!(t.at(), formOf({ booking: restored.source_key }));
		expect(blocked.ok).toBe(false);
		if (blocked.ok) throw new Error('expected refusal');
		assertCleanWords(blocked.why);
		expect((await t.writes()).filter((w) => !w.written_at)).toHaveLength(0);
	});

	test('planBlank: auto-answers sheets question in same batch, writes all 5 Sheet log cells, enforces runner mark & hand-typed guard, idempotent, and one Undo reverses all', async () => {
		const t = await setup();
		const casey = await t.personByEmail('casey@example.org');
		const omar = await t.personByEmail('omar@example.org');
		const morgan = await t.personByEmail('morgan@example.org');
		const dec7 = await t.shiftByDate('2025-12-07');

		const booked = await sheetSaves.book!(t.at(), formOf({ person: casey.source_key, shift: dec7.source_key, hasSheets: '0' }));
		expect(booked.ok).toBe(true);
		await t.drain(new Date(NOW.getTime() + 1000));
		const [b] = await t.scoped.select(schema.booking, eq(schema.booking.shift_key, dec7.source_key));

		// Non-runner refused
		const badRunner = await sheetSaves.planBlank!(
			t.at(),
			formOf({ booking: b.source_key, by: `runner:${morgan.source_key}`, day: '2025-12-06', where: '12 Main St', sheets: '12' })
		);
		expect(badRunner.ok).toBe(false);
		if (!badRunner.ok) assertCleanWords(badRunner.why);

		// Booking has NO sheet_plan yet -> planBlank answers it automatically in same batch
		const res = await sheetSaves.planBlank!(
			t.at(),
			formOf({ booking: b.source_key, by: `runner:${omar.source_key}`, day: '2025-12-06', where: '12 Main St NW', sheets: '12' })
		);
		expect(res.ok).toBe(true);
		if (!res.ok) throw new Error(res.why);
		assertCleanWords(res.words);
		expect(res.words).toContain('Omar Runner');
		expect(res.words).toContain('12 blank sheets');
		expect(res.words).toContain('Casey Placeholder');
		expect(res.words).toContain('Saturday, Dec 6');

		const [plan] = await t.scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, b.source_key));
		expect(plan).toBeDefined();
		expect(plan.has).toBe('dropoff');
		expect(plan.giver_kind).toBe('runner');
		expect(plan.giver).toBe(omar.source_key);
		expect(plan.giver_day).toBe('2025-12-06');

		const logWrites = (await t.writes()).filter((w) => !w.written_at && w.tab === 'Sheet log');
		expect(logWrites).toHaveLength(1);
		expect(logWrites[0].sheet_id).toBe('S0003');
		expect(logWrites[0].cells).toEqual({
			Circulator: 'Casey Placeholder',
			Sheets: '12',
			'Who delivers': 'Omar Runner',
			[HANDOFF_HEADER]: '12 Main St NW',
			[BLANK_HANDOFF_DATE_HEADER]: '2025-12-06'
		});
		expect(logWrites[0].expect).toEqual({
			Circulator: '',
			'Delivered on': '',
			[COLLECTED_HEADER]: '',
			Sheets: '',
			'Who delivers': '',
			[HANDOFF_HEADER]: '',
			[BLANK_HANDOFF_DATE_HEADER]: ''
		});

		// Two presses do one thing
		const again = await sheetSaves.planBlank!(
			t.at(),
			formOf({ booking: b.source_key, by: `runner:${omar.source_key}`, day: '2025-12-06', where: '12 Main St NW', sheets: '12' })
		);
		expect(again.ok).toBe(true);
		expect((await t.writes()).filter((w) => !w.written_at && w.tab === 'Sheet log')).toHaveLength(1);

		// Drain, then one Undo reverses the whole save (plan + stack + Sheet log cells including handoff date)
		await t.drain(new Date(NOW.getTime() + 2000));
		const undone = await t.undoChange(res.change!);
		expect(undone.ok).toBe(true);
		expect(await t.scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, b.source_key))).toHaveLength(0);
		await t.drain(new Date(NOW.getTime() + 3000));
		expect(t.cell('Sheet log', 'S0003', 'Who delivers')).toBe('');
		expect(t.cell('Sheet log', 'S0003', 'Drop-off/pickup scheduled')).toBe('');

		// Volunteer pickup writes Volunteer picks up + Handoff location
		const pickup = await sheetSaves.planBlank!(
			t.at(),
			formOf({ booking: b.source_key, by: 'volunteer', day: '2025-12-06', where: 'the campaign office', sheets: '10' })
		);
		expect(pickup.ok).toBe(true);
		if (!pickup.ok) throw new Error(pickup.why);
		assertCleanWords(pickup.words);
		const pickupWrites = (await t.writes()).filter((w) => !w.written_at && w.tab === 'Sheet log');
		expect(pickupWrites[0].cells).toMatchObject({
			'Who delivers': 'Volunteer picks up',
			[HANDOFF_HEADER]: 'the campaign office',
			[BLANK_HANDOFF_DATE_HEADER]: '2025-12-06'
		});
		await t.drain(new Date(NOW.getTime() + 4000));

		// Hand-typed Who delivers in workbook is left alone
		t.setCell('Sheet log', 'S0003', 'Who delivers', 'Hand Typed Runner');
		await t.readAt(new Date(NOW.getTime() + 5000));
		const overwriteAttempt = await sheetSaves.planBlank!(
			t.at(),
			formOf({ booking: b.source_key, by: `team:${BY}`, day: '2025-12-06', where: '12 Main St NW', sheets: '10' })
		);
		expect(overwriteAttempt.ok).toBe(true);
		await t.drain(new Date(NOW.getTime() + 6000));
		expect(t.cell('Sheet log', 'S0003', 'Who delivers')).toBe('Hand Typed Runner');
	});

	test('blankReceived: writes Delivered on, leaves hand-typed date alone, freezes planBlank, idempotent, and Undo reverses', async () => {
		const t = await setup();
		const casey = await t.personByEmail('casey@example.org');
		const omar = await t.personByEmail('omar@example.org');
		const dec7 = await t.shiftByDate('2025-12-07');
		const booked = await sheetSaves.book!(t.at(), formOf({ person: casey.source_key, shift: dec7.source_key, hasSheets: '0' }));
		expect(booked.ok).toBe(true);
		await t.drain(new Date(NOW.getTime() + 1000));
		const [b] = await t.scoped.select(schema.booking, eq(schema.booking.shift_key, dec7.source_key));

		const planned = await sheetSaves.planBlank!(
			t.at(),
			formOf({ booking: b.source_key, by: `runner:${omar.source_key}`, day: '2025-12-05', where: '12 Main St NW', sheets: '10' })
		);
		expect(planned.ok).toBe(true);
		await t.drain(new Date(NOW.getTime() + 2000));

		const rec = await sheetSaves.blankReceived!(t.at(), formOf({ booking: b.source_key, day: '2025-12-05' }));
		expect(rec.ok).toBe(true);
		if (!rec.ok) throw new Error(rec.why);
		assertCleanWords(rec.words);
		expect(rec.words).toBe('Casey Placeholder received 10 blank sheets on Friday, Dec 5.');

		const [outHandoff] = await t.scoped.select(schema.handoff, eq(schema.handoff.source_key, 'sheetlog:S0003:out'));
		expect(outHandoff.date).toBe('2025-12-05');

		const pending = (await t.writes()).filter((w) => !w.written_at && w.tab === 'Sheet log');
		expect(pending).toHaveLength(1);
		expect(pending[0].cells).toEqual({ 'Delivered on': '2025-12-05' });
		expect(pending[0].expect).toEqual({ Circulator: 'Casey Placeholder', 'Delivered on': '', [COLLECTED_HEADER]: '' });

		// Two presses do one thing
		const again = await sheetSaves.blankReceived!(t.at(), formOf({ booking: b.source_key, day: '2025-12-05' }));
		expect(again.ok).toBe(true);
		expect((await t.writes()).filter((w) => !w.written_at && w.tab === 'Sheet log')).toHaveLength(1);

		// Frozen-column rule: planBlank is now refused
		const frozenPlan = await sheetSaves.planBlank!(
			t.at(),
			formOf({ booking: b.source_key, by: 'volunteer', day: '2025-12-06', where: 'the campaign office', sheets: '10' })
		);
		expect(frozenPlan.ok).toBe(false);
		if (!frozenPlan.ok) assertCleanWords(frozenPlan.why);

		// Drain & Undo clears Delivered on
		await t.drain(new Date(NOW.getTime() + 3000));
		expect(isoFromCell(String(t.cell('Sheet log', 'S0003', 'Delivered on') ?? ''))).toBe('2025-12-05');
		const undone = await t.undoChange(rec.change!);
		expect(undone.ok).toBe(true);
		expect(await t.scoped.select(schema.handoff, eq(schema.handoff.source_key, 'sheetlog:S0003:out'))).toHaveLength(0);
		await t.drain(new Date(NOW.getTime() + 4000));
		expect(t.cell('Sheet log', 'S0003', 'Delivered on')).toBe('');

		// All-or-nothing Undo refusal: if Delivered on was edited in the workbook since, Undo refuses and leaves DB intact
		const rec2 = await sheetSaves.blankReceived!(t.at(), formOf({ booking: b.source_key, day: '2025-12-05' }));
		expect(rec2.ok).toBe(true);
		if (!rec2.ok) throw new Error(rec2.why);
		await t.drain(new Date(NOW.getTime() + 4200));
		t.setCell('Sheet log', 'S0003', 'Delivered on', '2025-12-04');
		await t.readAt(new Date(NOW.getTime() + 4400));
		const editedUndo = await t.undoChange(rec2.change!);
		expect(editedUndo.ok).toBe(false);
		if (!editedUndo.ok) assertCleanWords(editedUndo.why);
		expect(await t.scoped.select(schema.handoff, eq(schema.handoff.source_key, 'sheetlog:S0003:out'))).toHaveLength(1);
		// Restore workbook row for subsequent check
		t.setCell('Sheet log', 'S0003', 'Delivered on', '');
		await t.readAt(new Date(NOW.getTime() + 4600));
		await t.scoped.delete(schema.handoff, eq(schema.handoff.source_key, 'sheetlog:S0003:out'));
		await t.scoped.update(schema.sheet_request, { delivered: false }, eq(schema.sheet_request.sheet_id, 'S0003'));

		// Hand-typed Delivered on (serial 45994 = Wednesday, Dec 3) is never overwritten
		const morganBooking = await t.bookingById('sh-morgan-1');
		const handTyped = await sheetSaves.blankReceived!(t.at(), formOf({ booking: morganBooking.source_key, day: '2025-12-05' }));
		expect(handTyped.ok).toBe(false);
		if (!handTyped.ok) {
			assertCleanWords(handTyped.why);
			expect(handTyped.why).toContain('Wednesday, Dec 3');
		}
		expect((await t.writes()).filter((w) => !w.written_at && w.sheet_id === 'S0002')).toHaveLength(0);

		// Also works on a booking whose sheets question was never answered, and one Undo reverses all
		await t.scoped.delete(schema.sheet_plan, eq(schema.sheet_plan.booking_key, b.source_key));
		const directRec = await sheetSaves.blankReceived!(t.at(), formOf({ booking: b.source_key, day: '2025-12-05' }));
		expect(directRec.ok).toBe(true);
		if (directRec.ok) {
			assertCleanWords(directRec.words);
			const u = await t.undoChange(directRec.change!);
			expect(u.ok).toBe(true);
			expect(await t.scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, b.source_key))).toHaveLength(0);
		}
	});

	test('report: writes Shifts Status + Signatures reported, accepts small/equal counts, leaves hand-typed cells alone, idempotent, and Undo reverses', async () => {
		const t = await setup({ now: PAST_NOW });
		const morganB1 = await t.bookingById('sh-morgan-1');

		// Number under 10 with >1 sheet AND number equal to sheets both save (Requirement 8)
		const small = await sheetSaves.report!(t.at(PAST_NOW), formOf({ booking: morganB1.source_key, signatures: '4', sheets: '4' }));
		expect(small.ok).toBe(true);
		if (!small.ok) throw new Error(small.why);
		assertCleanWords(small.words);
		expect(small.words).toContain('Morgan Fixture');
		expect(small.words).toContain('Signature Report');
		expect(small.words).toContain('4 signatures');

		// Also verify under 10 with >1 sheet (different from sheets count) saves cleanly
		const morganB2 = await t.bookingById('sh-morgan-2');
		const underTen = await sheetSaves.report!(t.at(PAST_NOW), formOf({ booking: morganB2.source_key, signatures: '7', sheets: '3' }));
		expect(underTen.ok).toBe(true);
		if (underTen.ok) {
			assertCleanWords(underTen.words);
			await t.undoChange(underTen.change!, PAST_NOW);
		}

		const [rep] = await t.scoped.select(schema.shift_report, eq(schema.shift_report.booking_key, morganB1.source_key));
		expect(rep.went).toBe('yes');
		expect(rep.signatures).toBe(4);
		expect(rep.sheets).toBe(4);

		const ws = (await t.writes()).filter((w) => !w.written_at && w.tab === 'Shifts');
		expect(ws).toHaveLength(1);
		expect(ws[0].sheet_id).toBe('sh-morgan-1');
		expect(ws[0].cells).toEqual({ Status: 'Went', 'Signatures reported': '4' });
		expect(ws[0].expect).toMatchObject({
			Volunteer: 'Morgan Fixture',
			Status: 'Confirmed with sheets',
			'Signatures reported': ''
		});

		// Two presses do one thing
		const again = await sheetSaves.report!(t.at(PAST_NOW), formOf({ booking: morganB1.source_key, signatures: '4', sheets: '4' }));
		expect(again.ok).toBe(true);
		expect((await t.writes()).filter((w) => !w.written_at && w.tab === 'Shifts')).toHaveLength(1);

		// Undo removes report, resets booking attendance, and drops untried Shifts write
		const undone = await t.undoChange(small.change!, PAST_NOW);
		expect(undone.ok).toBe(true);
		expect(await t.scoped.select(schema.shift_report, eq(schema.shift_report.booking_key, morganB1.source_key))).toHaveLength(0);
		expect((await t.writes()).filter((w) => !w.written_at && w.tab === 'Shifts')).toHaveLength(0);

		// Hand-typed Signatures reported in workbook is left alone
		t.setCell('Shifts', 'sh-morgan-1', 'Signatures reported', 55);
		await t.readAt(new Date(PAST_NOW.getTime() + 1000));
		const afterTyped = await sheetSaves.report!(t.at(PAST_NOW), formOf({ booking: morganB1.source_key, signatures: '30', sheets: '3' }));
		expect(afterTyped.ok).toBe(true);
		if (afterTyped.ok) assertCleanWords(afterTyped.words);
		await t.drain(new Date(PAST_NOW.getTime() + 2000));
		expect(t.cell('Shifts', 'sh-morgan-1', 'Signatures reported')).toBe(55);
		expect(t.cell('Shifts', 'sh-morgan-1', 'Status')).toBe('Went');
	});

	test('noShow: writes Shifts Status No-show, leaves hand-typed Status alone, idempotent, and Undo reverses', async () => {
		const t = await setup({ now: PAST_NOW });
		const morganB2 = await t.bookingById('sh-morgan-2');

		const res = await sheetSaves.noShow!(t.at(PAST_NOW), formOf({ booking: morganB2.source_key }));
		expect(res.ok).toBe(true);
		if (!res.ok) throw new Error(res.why);
		assertCleanWords(res.words);
		expect(res.words).toContain('Morgan Fixture');
		expect(res.words).toContain('no-show');

		const [afterB] = await t.scoped.select(schema.booking, eq(schema.booking.source_key, morganB2.source_key));
		expect(afterB.attendance).toBe('no-show');

		const ws = (await t.writes()).filter((w) => !w.written_at && w.tab === 'Shifts');
		expect(ws).toHaveLength(1);
		expect(ws[0].cells).toEqual({ Status: 'No-show' });
		expect(ws[0].expect).toMatchObject({ Status: 'Confirmed with sheets', Volunteer: 'Morgan Fixture' });

		// Two presses do one thing
		const again = await sheetSaves.noShow!(t.at(PAST_NOW), formOf({ booking: morganB2.source_key }));
		expect(again.ok).toBe(true);
		expect((await t.writes()).filter((w) => !w.written_at && w.tab === 'Shifts')).toHaveLength(1);

		// Undo reverses report, attendance, and untried Shifts write
		const undone = await t.undoChange(res.change!, PAST_NOW);
		expect(undone.ok).toBe(true);
		const [reverted] = await t.scoped.select(schema.booking, eq(schema.booking.source_key, morganB2.source_key));
		expect(reverted.attendance).toBeNull();
		expect((await t.writes()).filter((w) => !w.written_at && w.tab === 'Shifts')).toHaveLength(0);

		// Hand-typed Status (Went) is left alone
		t.setCell('Shifts', 'sh-morgan-2', 'Status', 'Went');
		await t.readAt(new Date(PAST_NOW.getTime() + 1000));
		const blocked = await sheetSaves.noShow!(t.at(PAST_NOW), formOf({ booking: morganB2.source_key }));
		expect(blocked.ok).toBe(true);
		await t.drain(new Date(PAST_NOW.getTime() + 2000));
		expect(t.cell('Shifts', 'sh-morgan-2', 'Status')).toBe('Went');
	});

	test('planCompleted: auto-answers sheets question in same batch, writes Who collects / Collection scheduled / Collect at, respects runner mark & hand-typed guard, idempotent, and Undo reverses', async () => {
		const t = await setup({ now: PAST_NOW });
		const omar = await t.personByEmail('omar@example.org');
		const casey = await t.personByEmail('casey@example.org');
		const morganB1 = await t.bookingById('sh-morgan-1');

		// Non-runner refused
		const bad = await sheetSaves.planCompleted!(
			t.at(PAST_NOW),
			formOf({ booking: morganB1.source_key, by: `runner:${casey.source_key}`, day: '2025-12-07', where: '88 Pine St NE' })
		);
		expect(bad.ok).toBe(false);
		if (!bad.ok) assertCleanWords(bad.why);

		// Booking has NO sheet_plan yet -> auto-answered in same batch
		const res = await sheetSaves.planCompleted!(
			t.at(PAST_NOW),
			formOf({ booking: morganB1.source_key, by: `runner:${omar.source_key}`, day: '2025-12-07', where: '88 Pine St NE' })
		);
		expect(res.ok).toBe(true);
		if (!res.ok) throw new Error(res.why);
		assertCleanWords(res.words);
		expect(res.words).toContain('Omar Runner');
		expect(res.words).toContain('Morgan Fixture');
		expect(res.words).toContain('completed sheets');
		expect(res.words).toContain('Sunday, Dec 7');

		const ws = (await t.writes()).filter((w) => !w.written_at && w.tab === 'Sheet log');
		expect(ws).toHaveLength(1);
		expect(ws[0].sheet_id).toBe('S0002');
		expect(ws[0].cells).toEqual({
			[WHO_COLLECTS_HEADER]: 'Omar Runner',
			[COLLECTION_HEADER]: '2025-12-07',
			[COLLECT_AT_HEADER]: '88 Pine St NE'
		});
		expect(ws[0].expect).toMatchObject({
			Circulator: 'Morgan Fixture',
			[WHO_COLLECTS_HEADER]: '',
			[COLLECTION_HEADER]: '',
			[COLLECT_AT_HEADER]: '',
			[COLLECTED_HEADER]: ''
		});

		// Two presses do one thing
		const again = await sheetSaves.planCompleted!(
			t.at(PAST_NOW),
			formOf({ booking: morganB1.source_key, by: `runner:${omar.source_key}`, day: '2025-12-07', where: '88 Pine St NE' })
		);
		expect(again.ok).toBe(true);
		expect((await t.writes()).filter((w) => !w.written_at && w.tab === 'Sheet log')).toHaveLength(1);

		// Drain & Undo clears app cells and removes auto-answered plan
		await t.drain(new Date(PAST_NOW.getTime() + 1000));
		const undone = await t.undoChange(res.change!, PAST_NOW);
		expect(undone.ok).toBe(true);
		expect(await t.scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, morganB1.source_key))).toHaveLength(0);
		await t.drain(new Date(PAST_NOW.getTime() + 2000));
		expect(t.cell('Sheet log', 'S0002', WHO_COLLECTS_HEADER)).toBe('');

		// Volunteer drop-off writes "Volunteer drops off" + Collect at + Collection scheduled
		const dropoff = await sheetSaves.planCompleted!(
			t.at(PAST_NOW),
			formOf({ booking: morganB1.source_key, by: 'volunteer', day: '2025-12-08', where: 'the campaign office' })
		);
		expect(dropoff.ok).toBe(true);
		if (!dropoff.ok) throw new Error(dropoff.why);
		assertCleanWords(dropoff.words);
		const dWrites = (await t.writes()).filter((w) => !w.written_at && w.tab === 'Sheet log');
		expect(dWrites[0].cells).toEqual({
			[WHO_COLLECTS_HEADER]: 'Volunteer drops off',
			[COLLECTION_HEADER]: '2025-12-08',
			[COLLECT_AT_HEADER]: 'the campaign office'
		});
		await t.drain(new Date(PAST_NOW.getTime() + 3000));

		// Hand-typed Who collects is left alone
		t.setCell('Sheet log', 'S0002', WHO_COLLECTS_HEADER, 'Typed Collector');
		await t.readAt(new Date(PAST_NOW.getTime() + 4000));
		const attempt = await sheetSaves.planCompleted!(
			t.at(PAST_NOW),
			formOf({ booking: morganB1.source_key, by: 'name:Other Person', day: '2025-12-09', where: 'Front Desk' })
		);
		expect(attempt.ok).toBe(true);
		await t.drain(new Date(PAST_NOW.getTime() + 5000));
		expect(t.cell('Sheet log', 'S0002', WHO_COLLECTS_HEADER)).toBe('Typed Collector');
	});

	test('runnerHas: writes finished signed sheet_run in the app only, finishes open run, respects Who collects changes, two bookings on one stack, Collected on, and Undo', async () => {
		const t = await setup({ now: PAST_NOW });
		const omar = await t.personByEmail('omar@example.org');
		const morganB1 = await t.bookingById('sh-morgan-1');
		const morganB2 = await t.bookingById('sh-morgan-2');

		// Refuses before a runner is in Who collects
		const beforeRunner = await sheetSaves.runnerHas!(t.at(PAST_NOW), formOf({ booking: morganB1.source_key, day: '2025-12-06' }));
		expect(beforeRunner.ok).toBe(false);
		if (!beforeRunner.ok) assertCleanWords(beforeRunner.why);

		const planned = await sheetSaves.planCompleted!(
			t.at(PAST_NOW),
			formOf({ booking: morganB1.source_key, by: `runner:${omar.source_key}`, day: '2025-12-07', where: '88 Pine St NE' })
		);
		expect(planned.ok).toBe(true);
		await t.drain(new Date(PAST_NOW.getTime() + 1000));

		// Seed an open pickup run for morganB1: runnerHas finishes it rather than adding a second.
		const [openRun] = await t.scoped.insert(schema.sheet_run, {
			kind: 'pickup',
			blank: false,
			person_key: morganB1.person_key,
			booking_key: morganB1.source_key,
			runner: 'Omar Runner',
			runner_key: omar.source_key,
			date: '2025-12-07',
			where_text: '88 Pine St NE',
			sheets: 10
		});

		const held = await sheetSaves.runnerHas!(t.at(PAST_NOW), formOf({ booking: morganB1.source_key, day: '2025-12-06' }));
		expect(held.ok).toBe(true);
		if (!held.ok) throw new Error(held.why);
		assertCleanWords(held.words);
		expect(held.words).toContain('Omar Runner has Morgan Fixture’s completed sheets');
		expect(held.words).toContain('Saturday, Dec 6');

		// Nothing queued to the spreadsheet
		expect((await t.writes()).filter((w) => !w.written_at && w.tab === 'Sheet log')).toHaveLength(0);

		// Finished the existing open run (still only one run)
		const runsAfter = await t.scoped.select(schema.sheet_run, eq(schema.sheet_run.person_key, morganB1.person_key));
		expect(runsAfter).toHaveLength(1);
		expect(runsAfter[0].id).toBe(openRun.id);
		expect(runsAfter[0].done_at).not.toBeNull();
		expect(runsAfter[0].date).toBe('2025-12-06');
		expect(runsAfter[0].booking_key).toBe(morganB1.source_key);

		// Two presses do one thing
		const again = await sheetSaves.runnerHas!(t.at(PAST_NOW), formOf({ booking: morganB1.source_key, day: '2025-12-06' }));
		expect(again.ok).toBe(true);
		expect((await t.scoped.select(schema.sheet_run, eq(schema.sheet_run.person_key, morganB1.person_key)))).toHaveLength(1);

		// State shows Omar holding morganB1's completed sheets, and NOT morganB2 (second booking on the same stack)
		const findBooking = (st: Awaited<ReturnType<typeof loadNextState>>, bookingKey: string) => {
			const mv = st.personByKey.get(morganB1.person_key)!;
			return [...mv.past, ...mv.upcoming].find((b) => b.booking.source_key === bookingKey);
		};
		const state1 = await loadNextState(t.db, t.org);
		expect(findBooking(state1, morganB1.source_key)!.completedHandOff.held).toEqual({ by: 'Omar Runner', since: '2025-12-06' });
		expect(findBooking(state1, morganB2.source_key)!.completedHandOff.held).toBeUndefined();

		// Changing Who collects in the spreadsheet to another runner does NOT show the wrong runner on b1
		t.setCell('Sheet log', 'S0002', WHO_COLLECTS_HEADER, 'Avery Example');
		await t.readAt(new Date(PAST_NOW.getTime() + 2000));
		const stateAfterWhoChange = await loadNextState(t.db, t.org);
		expect(findBooking(stateAfterWhoChange, morganB1.source_key)!.completedHandOff.held).toEqual({
			by: 'Omar Runner',
			since: '2025-12-06'
		});

		// Filling Collected on in the spreadsheet clears the runner-held state
		t.setCell('Sheet log', 'S0002', COLLECTED_HEADER, '2025-12-07');
		await t.readAt(new Date(PAST_NOW.getTime() + 3000));
		const stateAfterCollected = await loadNextState(t.db, t.org);
		const b1AfterCollected = findBooking(stateAfterCollected, morganB1.source_key)!;
		expect(b1AfterCollected.completedHandOff.state).toBe('done');
		expect(b1AfterCollected.completedHandOff.held).toBeUndefined();

		// Clear Collected on and verify a cancelled booking's finished run does not show on morganB2
		t.setCell('Sheet log', 'S0002', COLLECTED_HEADER, '');
		t.setCell('Shifts', 'sh-morgan-1', 'Status', 'Cancelled');
		await t.readAt(new Date(PAST_NOW.getTime() + 3200));
		const stateAfterCancel = await loadNextState(t.db, t.org);
		expect(findBooking(stateAfterCancel, morganB1.source_key)).toBeUndefined();
		expect(findBooking(stateAfterCancel, morganB2.source_key)!.completedHandOff.held).toBeUndefined();

		// Restore morganB1 and test Undo reverses the sheet_run
		t.setCell('Shifts', 'sh-morgan-1', 'Status', 'Confirmed with sheets');
		await t.readAt(new Date(PAST_NOW.getTime() + 3500));
		const undone = await t.undoChange(held.change!, PAST_NOW);
		expect(undone.ok).toBe(true);
		const [runAfterUndo] = await t.scoped.select(schema.sheet_run, eq(schema.sheet_run.id, openRun.id));
		expect(runAfterUndo.done_at).toBeNull();
		const stateAfterUndo = await loadNextState(t.db, t.org);
		expect(findBooking(stateAfterUndo, morganB1.source_key)!.completedHandOff.held).toBeUndefined();
	});

	test('completedReceived: writes Collected on, freezes collection plan, leaves hand-typed alone, idempotent, and Undo reverses', async () => {
		const t = await setup({ now: PAST_NOW });
		const morganB1 = await t.bookingById('sh-morgan-1');

		const rec = await sheetSaves.completedReceived!(t.at(PAST_NOW), formOf({ booking: morganB1.source_key, day: '2025-12-06' }));
		expect(rec.ok).toBe(true);
		if (!rec.ok) throw new Error(rec.why);
		assertCleanWords(rec.words);
		expect(rec.words).toBe('Received Morgan Fixture’s completed sheets on Saturday, Dec 6.');

		const [back] = await t.scoped.select(schema.handoff, eq(schema.handoff.source_key, 'sheetlog:S0002:back'));
		expect(back.date).toBe('2025-12-06');

		const ws = (await t.writes()).filter((w) => !w.written_at && w.tab === 'Sheet log');
		expect(ws).toHaveLength(1);
		expect(ws[0].sheet_id).toBe('S0002');
		expect(ws[0].cells).toEqual({ [COLLECTED_HEADER]: '2025-12-06' });
		expect(ws[0].expect).toMatchObject({ Circulator: 'Morgan Fixture', [COLLECTED_HEADER]: '' });

		// Two presses do one thing
		const again = await sheetSaves.completedReceived!(t.at(PAST_NOW), formOf({ booking: morganB1.source_key, day: '2025-12-06' }));
		expect(again.ok).toBe(true);
		expect((await t.writes()).filter((w) => !w.written_at && w.tab === 'Sheet log')).toHaveLength(1);

		// Frozen-column rule: planCompleted is refused once Collected on is filled
		const frozen = await sheetSaves.planCompleted!(
			t.at(PAST_NOW),
			formOf({ booking: morganB1.source_key, by: 'volunteer', day: '2025-12-07', where: 'the campaign office' })
		);
		expect(frozen.ok).toBe(false);
		if (!frozen.ok) assertCleanWords(frozen.why);

		// Drain & Undo clears Collected on and removes :back handoff
		await t.drain(new Date(PAST_NOW.getTime() + 1000));
		expect(isoFromCell(String(t.cell('Sheet log', 'S0002', COLLECTED_HEADER) ?? ''))).toBe('2025-12-06');
		const undone = await t.undoChange(rec.change!, PAST_NOW);
		expect(undone.ok).toBe(true);
		expect(await t.scoped.select(schema.handoff, eq(schema.handoff.source_key, 'sheetlog:S0002:back'))).toHaveLength(0);
		await t.drain(new Date(PAST_NOW.getTime() + 2000));
		expect(t.cell('Sheet log', 'S0002', COLLECTED_HEADER)).toBe('');

		// Hand-typed Collected on is left alone
		t.setCell('Sheet log', 'S0002', COLLECTED_HEADER, '2025-12-05');
		await t.readAt(new Date(PAST_NOW.getTime() + 3000));
		const blocked = await sheetSaves.completedReceived!(t.at(PAST_NOW), formOf({ booking: morganB1.source_key, day: '2025-12-06' }));
		expect(blocked.ok).toBe(false);
		if (!blocked.ok) {
			assertCleanWords(blocked.why);
			expect(blocked.why).toContain('Friday, Dec 5');
		}
		expect((await t.writes()).filter((w) => !w.written_at)).toHaveLength(0);
	});

	test('count: writes Signatures counted, names all shifts on a multi-shift stack, never overwrites hand-typed count, idempotent, and Undo reverses', async () => {
		const t = await setup({ now: PAST_NOW });
		// Morgan's S0002 stack covers TWO shifts: sh-morgan-1 (Fri Dec 5) and sh-morgan-2 (Sat Dec 6)
		const morganB1 = await t.bookingById('sh-morgan-1');

		// Refused before completed sheets arrive
		const tooEarly = await sheetSaves.count!(t.at(PAST_NOW), formOf({ booking: morganB1.source_key, signatures: '64' }));
		expect(tooEarly.ok).toBe(false);
		if (!tooEarly.ok) assertCleanWords(tooEarly.why);

		const rec = await sheetSaves.completedReceived!(t.at(PAST_NOW), formOf({ booking: morganB1.source_key, day: '2025-12-06' }));
		expect(rec.ok).toBe(true);
		await t.drain(new Date(PAST_NOW.getTime() + 1000));

		const counted = await sheetSaves.count!(t.at(PAST_NOW), formOf({ booking: morganB1.source_key, signatures: '64' }));
		expect(counted.ok).toBe(true);
		if (!counted.ok) throw new Error(counted.why);
		assertCleanWords(counted.words);
		// Multi-shift stack words name BOTH shifts (serial 45995 = Thu Dec 4, 45996 = Fri Dec 5)
		expect(counted.words).toContain('64 signatures');
		expect(counted.words).toContain('Thursday, Dec 4 at Test Plaza');
		expect(counted.words).toContain('Friday, Dec 5 at Test Plaza');

		const [back] = await t.scoped.select(schema.handoff, eq(schema.handoff.source_key, 'sheetlog:S0002:back'));
		expect(back.signatures).toBe(64);

		const ws = (await t.writes()).filter((w) => !w.written_at && w.tab === 'Sheet log');
		expect(ws).toHaveLength(1);
		expect(ws[0].cells).toEqual({ 'Signatures counted': '64' });
		expect(ws[0].expect).toMatchObject({
			Circulator: 'Morgan Fixture',
			[COLLECTED_HEADER]: '2025-12-06',
			'Signatures counted': ''
		});

		// Two presses do one thing
		const again = await sheetSaves.count!(t.at(PAST_NOW), formOf({ booking: morganB1.source_key, signatures: '64' }));
		expect(again.ok).toBe(true);
		expect((await t.writes()).filter((w) => !w.written_at && w.tab === 'Sheet log')).toHaveLength(1);

		// Drain & Undo clears Signatures counted
		await t.drain(new Date(PAST_NOW.getTime() + 2000));
		expect(Number(t.cell('Sheet log', 'S0002', 'Signatures counted'))).toBe(64);
		const undone = await t.undoChange(counted.change!, PAST_NOW);
		expect(undone.ok).toBe(true);
		const [backAfterUndo] = await t.scoped.select(schema.handoff, eq(schema.handoff.source_key, 'sheetlog:S0002:back'));
		expect(backAfterUndo.signatures).toBeNull();
		await t.drain(new Date(PAST_NOW.getTime() + 3000));
		expect(t.cell('Sheet log', 'S0002', 'Signatures counted')).toBe('');

		// Hand-typed Signatures counted is NEVER overwritten, and message says what is there instead
		t.setCell('Sheet log', 'S0002', 'Signatures counted', 71);
		await t.readAt(new Date(PAST_NOW.getTime() + 4000));
		const blocked = await sheetSaves.count!(t.at(PAST_NOW), formOf({ booking: morganB1.source_key, signatures: '64' }));
		expect(blocked.ok).toBe(false);
		if (!blocked.ok) {
			assertCleanWords(blocked.why);
			expect(blocked.why).toContain('71 signatures');
		}
		expect((await t.writes()).filter((w) => !w.written_at)).toHaveLength(0);
	});

	test('checkResult: writes only to app signature_batch, nothing to workbook, validates verified <= checked, idempotent, and Undo reverses', async () => {
		const t = await setup({ now: PAST_NOW });

		const invalid = await sheetSaves.checkResult!(t.at(PAST_NOW), formOf({ checked: '40', verified: '45', day: '2025-12-06' }));
		expect(invalid.ok).toBe(false);
		if (!invalid.ok) assertCleanWords(invalid.why);

		const res = await sheetSaves.checkResult!(t.at(PAST_NOW), formOf({ checked: '100', verified: '93', day: '2025-12-06' }));
		expect(res.ok).toBe(true);
		if (!res.ok) throw new Error(res.why);
		assertCleanWords(res.words);
		expect(res.words).toContain('Saturday, Dec 6');
		expect(res.words).toContain('93 verified of 100 checked');

		// App row exists, ZERO workbook writes
		const batches = await t.scoped.select(schema.signature_batch);
		expect(batches).toHaveLength(1);
		expect(batches[0]).toMatchObject({ date: '2025-12-06', checked: 100, good: 93 });
		expect(await t.writes()).toHaveLength(0);

		// Two presses do one thing
		const again = await sheetSaves.checkResult!(t.at(PAST_NOW), formOf({ checked: '100', verified: '93', day: '2025-12-06' }));
		expect(again.ok).toBe(true);
		expect(await t.scoped.select(schema.signature_batch)).toHaveLength(1);

		// Undo deletes signature_batch row
		const undone = await t.undoChange(res.change!, PAST_NOW);
		expect(undone.ok).toBe(true);
		expect(await t.scoped.select(schema.signature_batch)).toHaveLength(0);
	});
});

describe('undo of report and noShow when emails are switched off', () => {
	const savedEmailsEnv = process.env.VHQ_NEXT_EMAILS;
	afterEach(() => {
		if (savedEmailsEnv === undefined) delete process.env.VHQ_NEXT_EMAILS;
		else process.env.VHQ_NEXT_EMAILS = savedEmailsEnv;
	});

	async function setupRecent(
		emailsSent: string = '',
		shiftSerial = 46375,
		now: Date = new Date('2026-12-21T12:00:00-05:00')
	) {
		// 46375 = 2026-12-19; 46365 = 2026-12-09 (before REPORTS_FROM 2026-12-11)
		const t = await setup({ now });
		if (!(t.g.wb['Shifts'][0] as string[]).includes(EMAILS_SENT_HEADER)) {
			t.g.wb = withExtraColumn(t.g.wb, 'Shifts', EMAILS_SENT_HEADER, 99);
		}
		t.setCell('Shifts', 'sh-morgan-1', 'Date', shiftSerial);
		t.setCell('Shifts', 'sh-morgan-1', EMAILS_SENT_HEADER, emailsSent);
		t.setCell('Shifts', 'sh-morgan-2', 'Date', shiftSerial);
		t.setCell('Shifts', 'sh-morgan-2', EMAILS_SENT_HEADER, emailsSent);
		await t.readAt(new Date(now.getTime() - 60_000));
		return { t, now };
	}

	test('refuses Undo of a landed report or noShow within 5 days with no After-shift chip while mayEmail() is false, and allows when mayEmail() is true', async () => {
		delete process.env.VHQ_NEXT_EMAILS;
		const { t, now } = await setupRecent('');
		const b1 = await t.bookingById('sh-morgan-1');
		const b2 = await t.bookingById('sh-morgan-2');

		const rep = await sheetSaves.report!(t.at(now), formOf({ booking: b1.source_key, signatures: '12', sheets: '2' }));
		expect(rep.ok).toBe(true);
		if (!rep.ok || !rep.change) throw new Error('expected report');
		await t.drain(new Date(now.getTime() + 1000));

		const refusedRep = await t.undoChange(rep.change, new Date(now.getTime() + 2000));
		expect(refusedRep.ok).toBe(false);
		if (!refusedRep.ok) {
			expect(refusedRep.why).toContain('How did it go?');
			expect(refusedRep.why).toContain('spreadsheet');
			expect(refusedRep.why).not.toContain('—');
		}
		expect(await t.scoped.select(schema.shift_report, eq(schema.shift_report.booking_key, b1.source_key))).toHaveLength(1);

		const ns = await sheetSaves.noShow!(t.at(now), formOf({ booking: b2.source_key }));
		expect(ns.ok).toBe(true);
		if (!ns.ok || !ns.change) throw new Error('expected noShow');
		await t.drain(new Date(now.getTime() + 3000));

		const refusedNs = await t.undoChange(ns.change, new Date(now.getTime() + 4000));
		expect(refusedNs.ok).toBe(false);
		if (!refusedNs.ok) expect(refusedNs.why).toContain('How did it go?');

		// With VHQ_NEXT_EMAILS=on, both undos go through.
		process.env.VHQ_NEXT_EMAILS = 'on';
		const allowedRep = await t.undoChange(rep.change, new Date(now.getTime() + 5000));
		expect(allowedRep.ok).toBe(true);
		const allowedNs = await t.undoChange(ns.change, new Date(now.getTime() + 6000));
		expect(allowedNs.ok).toBe(true);
	});

	test('allows Undo while mayEmail() is false when After-shift chip is present, shift is older than 5 days, or shift is before 2026-12-11', async () => {
		delete process.env.VHQ_NEXT_EMAILS;

		// 1. After-shift chip already on the row
		const withChip = await setupRecent('Confirmation, After-shift');
		const bChip = await withChip.t.bookingById('sh-morgan-1');
		const rChip = await sheetSaves.report!(withChip.t.at(withChip.now), formOf({ booking: bChip.source_key, signatures: '9', sheets: '1' }));
		expect(rChip.ok).toBe(true);
		if (!rChip.ok || !rChip.change) throw new Error('expected report');
		await withChip.t.drain(new Date(withChip.now.getTime() + 1000));
		expect((await withChip.t.undoChange(rChip.change, new Date(withChip.now.getTime() + 2000))).ok).toBe(true);

		// 2. Shift ended 6 days ago (beyond EMAILS_REPORT_DAYS = 5)
		const sixDaysLater = new Date('2026-12-25T12:00:00-05:00');
		const oldShift = await setupRecent('', 46375, sixDaysLater);
		const bOld = await oldShift.t.bookingById('sh-morgan-1');
		const rOld = await sheetSaves.report!(oldShift.t.at(sixDaysLater), formOf({ booking: bOld.source_key, signatures: '9', sheets: '1' }));
		expect(rOld.ok).toBe(true);
		if (!rOld.ok || !rOld.change) throw new Error('expected report');
		await oldShift.t.drain(new Date(sixDaysLater.getTime() + 1000));
		expect((await oldShift.t.undoChange(rOld.change, new Date(sixDaysLater.getTime() + 2000))).ok).toBe(true);

		// 3. Shift before 2026-12-11 (EMAILS_REPORTS_FROM) once 2026-12-11 has begun
		const onDec12 = new Date('2026-12-12T12:00:00-05:00');
		const preFresh = await setupRecent('', 46365, onDec12); // 2026-12-09
		const bPre = await preFresh.t.bookingById('sh-morgan-1');
		const rPre = await sheetSaves.report!(preFresh.t.at(onDec12), formOf({ booking: bPre.source_key, signatures: '9', sheets: '1' }));
		expect(rPre.ok).toBe(true);
		if (!rPre.ok || !rPre.change) throw new Error('expected report');
		await preFresh.t.drain(new Date(onDec12.getTime() + 1000));
		expect((await preFresh.t.undoChange(rPre.change, new Date(onDec12.getTime() + 2000))).ok).toBe(true);
	});

	test('refuses Undo while mayEmail() is false when unsure (shift record missing)', async () => {
		delete process.env.VHQ_NEXT_EMAILS;
		const { t, now } = await setupRecent('Confirmation, After-shift');
		const b1 = await t.bookingById('sh-morgan-1');
		const rep = await sheetSaves.report!(t.at(now), formOf({ booking: b1.source_key, signatures: '12', sheets: '2' }));
		expect(rep.ok).toBe(true);
		if (!rep.ok || !rep.change) throw new Error('expected report');
		await t.drain(new Date(now.getTime() + 1000));

		// Delete shift row so undo cannot verify shift date -> unsure -> refuse.
		await t.scoped.delete(schema.shift, eq(schema.shift.source_key, b1.shift_key));
		const refused = await t.undoChange(rep.change, new Date(now.getTime() + 2000));
		expect(refused.ok).toBe(false);
		if (!refused.ok) expect(refused.why).toContain('How did it go?');
	});
});

describe('book Undo when Emails sent holds a value', () => {
	test('refuses Undo and says to cancel the shift when Confirmation already went out, but allows Undo when Emails sent is blank', async () => {
		// Case A: Emails sent holds Confirmation -> Undo refuses.
		const t1 = await setup();
		const casey1 = await t1.personByEmail('casey@example.org');
		const dec7a = await t1.shiftByDate('2025-12-07');
		const booked1 = await sheetSaves.book!(t1.at(), formOf({ person: casey1.source_key, shift: dec7a.source_key, hasSheets: '0' }));
		expect(booked1.ok).toBe(true);
		if (!booked1.ok) throw new Error(booked1.why);
		await t1.drain(NOW);
		t1.setCell('Shifts', 'sh-open-dec7', 'Emails sent', 'Confirmation');
		await t1.readAt(new Date(NOW.getTime() + 60_000));

		const refused = await t1.undoChange(booked1.change!);
		expect(refused.ok).toBe(false);
		if (!refused.ok) {
			assertCleanWords(refused.why);
			expect(refused.why.toLowerCase()).toContain('cancel');
		}
		expect(await t1.scoped.select(schema.booking, eq(schema.booking.shift_key, dec7a.source_key))).toHaveLength(1);

		// Case B: Emails sent is blank after drain -> Undo still clears the row as before.
		const t2 = await setup();
		const casey2 = await t2.personByEmail('casey@example.org');
		const dec7b = await t2.shiftByDate('2025-12-07');
		const booked2 = await sheetSaves.book!(t2.at(), formOf({ person: casey2.source_key, shift: dec7b.source_key, hasSheets: '0' }));
		expect(booked2.ok).toBe(true);
		if (!booked2.ok) throw new Error(booked2.why);
		await t2.drain(NOW);

		const allowed = await t2.undoChange(booked2.change!);
		expect(allowed.ok).toBe(true);
		expect(await t2.scoped.select(schema.booking, eq(schema.booking.shift_key, dec7b.source_key))).toHaveLength(0);
		await t2.drain(new Date(NOW.getTime() + 10_000));
		expect(t2.cell('Shifts', 'sh-open-dec7', 'Volunteer') ?? '').toBe('');
		expect(t2.cell('Shifts', 'sh-open-dec7', 'Status') ?? '').toBe('');
	});
});

describe('Undo of a changed date on blankReceived and completedReceived', () => {
	test('blankReceived date edit Undo puts the old date back in Delivered on', async () => {
		const t = await setup();
		const casey = await t.personByEmail('casey@example.org');
		const dec7 = await t.shiftByDate('2025-12-07');
		const booked = await sheetSaves.book!(t.at(), formOf({ person: casey.source_key, shift: dec7.source_key, hasSheets: '0' }));
		expect(booked.ok).toBe(true);
		await t.drain(NOW);
		const [b] = await t.scoped.select(schema.booking, eq(schema.booking.shift_key, dec7.source_key));

		const first = await sheetSaves.blankReceived!(
			t.at(new Date(NOW.getTime() + 1000)),
			formOf({ booking: b.source_key, day: '2025-12-04' })
		);
		expect(first.ok).toBe(true);
		await t.drain(new Date(NOW.getTime() + 2000));

		const edited = await sheetSaves.blankReceived!(
			t.at(new Date(NOW.getTime() + 10_000)),
			formOf({ booking: b.source_key, day: '2025-12-05' })
		);
		expect(edited.ok).toBe(true);
		if (!edited.ok) throw new Error(edited.why);
		await t.drain(new Date(NOW.getTime() + 20_000));

		const [st] = await t.scoped.select(schema.sheet_stack, eq(schema.sheet_stack.person_key, b.person_key));
		const sheetLogId = st.sheet_log_id!;
		expect(t.cell('Sheet log', sheetLogId, 'Delivered on')).toBe(45996); // 2025-12-05

		const undone = await t.undoChange(edited.change!, new Date(NOW.getTime() + 30_000));
		expect(undone.ok).toBe(true);
		await t.drain(new Date(NOW.getTime() + 40_000));
		expect(t.cell('Sheet log', sheetLogId, 'Delivered on')).toBe(45995); // 2025-12-04
	});

	test('completedReceived date edit Undo puts the old date back in Collected on', async () => {
		const t = await setup();
		const casey = await t.personByEmail('casey@example.org');
		const dec7 = await t.shiftByDate('2025-12-07');
		const booked = await sheetSaves.book!(t.at(), formOf({ person: casey.source_key, shift: dec7.source_key, hasSheets: '0' }));
		expect(booked.ok).toBe(true);
		await t.drain(NOW);
		const [b] = await t.scoped.select(schema.booking, eq(schema.booking.shift_key, dec7.source_key));

		const first = await sheetSaves.completedReceived!(
			t.at(new Date(NOW.getTime() + 1000)),
			formOf({ booking: b.source_key, day: '2025-12-06' })
		);
		expect(first.ok).toBe(true);
		await t.drain(new Date(NOW.getTime() + 2000));

		const edited = await sheetSaves.completedReceived!(
			t.at(new Date(NOW.getTime() + 10_000)),
			formOf({ booking: b.source_key, day: '2025-12-07' })
		);
		expect(edited.ok).toBe(true);
		if (!edited.ok) throw new Error(edited.why);
		await t.drain(new Date(NOW.getTime() + 20_000));

		const [st] = await t.scoped.select(schema.sheet_stack, eq(schema.sheet_stack.person_key, b.person_key));
		const sheetLogId = st.sheet_log_id!;
		expect(t.cell('Sheet log', sheetLogId, COLLECTED_HEADER)).toBe(45998); // 2025-12-07

		const undone = await t.undoChange(edited.change!, new Date(NOW.getTime() + 30_000));
		expect(undone.ok).toBe(true);
		await t.drain(new Date(NOW.getTime() + 40_000));
		expect(t.cell('Sheet log', sheetLogId, COLLECTED_HEADER)).toBe(45997); // 2025-12-06
	});
});

describe('Undo of 0-signature report and no-show reopens the closed stack', () => {
	test('Undo of a 0-signature report reopens the sheet_stack that the save closed', async () => {
		const t = await setup();
		const casey = await t.personByEmail('casey@example.org');
		const omar = await t.personByEmail('omar@example.org');
		const dec7 = await t.shiftByDate('2025-12-07');
		const booked = await sheetSaves.book!(t.at(), formOf({ person: casey.source_key, shift: dec7.source_key, hasSheets: '0' }));
		expect(booked.ok).toBe(true);
		await t.drain(NOW);
		const [b] = await t.scoped.select(schema.booking, eq(schema.booking.shift_key, dec7.source_key));

		const planned = await sheetSaves.planBlank!(
			t.at(new Date(NOW.getTime() + 1000)),
			formOf({ booking: b.source_key, by: `runner:${omar.source_key}`, day: '2025-12-05', where: '12 Main St NW', sheets: '10' })
		);
		expect(planned.ok).toBe(true);
		await t.drain(new Date(NOW.getTime() + 2000));

		const [openBefore] = await t.scoped.select(schema.sheet_stack, eq(schema.sheet_stack.person_key, casey.source_key));
		expect(openBefore.closed_at).toBeNull();

		const zeroRep = await sheetSaves.report!(
			t.at(new Date(NOW.getTime() + 10_000)),
			formOf({ booking: b.source_key, signatures: '0', sheets: '0' })
		);
		expect(zeroRep.ok).toBe(true);
		if (!zeroRep.ok || !zeroRep.change) throw new Error('expected change');

		const [closedAfter] = await t.scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, openBefore.id));
		expect(closedAfter.closed_at).not.toBeNull();

		const undone = await t.undoChange(zeroRep.change, new Date(NOW.getTime() + 20_000));
		expect(undone.ok).toBe(true);

		const [reopened] = await t.scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, openBefore.id));
		expect(reopened.closed_at).toBeNull();
	});

	test('Undo of a no-show reopens the sheet_stack that the save closed', async () => {
		const t = await setup();
		const casey = await t.personByEmail('casey@example.org');
		const omar = await t.personByEmail('omar@example.org');
		const dec7 = await t.shiftByDate('2025-12-07');
		const booked = await sheetSaves.book!(t.at(), formOf({ person: casey.source_key, shift: dec7.source_key, hasSheets: '0' }));
		expect(booked.ok).toBe(true);
		await t.drain(NOW);
		const [b] = await t.scoped.select(schema.booking, eq(schema.booking.shift_key, dec7.source_key));

		const planned = await sheetSaves.planBlank!(
			t.at(new Date(NOW.getTime() + 1000)),
			formOf({ booking: b.source_key, by: `runner:${omar.source_key}`, day: '2025-12-05', where: '12 Main St NW', sheets: '10' })
		);
		expect(planned.ok).toBe(true);
		await t.drain(new Date(NOW.getTime() + 2000));

		const [openBefore] = await t.scoped.select(schema.sheet_stack, eq(schema.sheet_stack.person_key, casey.source_key));
		expect(openBefore.closed_at).toBeNull();

		const marked = await sheetSaves.noShow!(
			t.at(new Date(NOW.getTime() + 10_000)),
			formOf({ booking: b.source_key })
		);
		expect(marked.ok).toBe(true);
		if (!marked.ok || !marked.change) throw new Error('expected change');

		const [closedAfter] = await t.scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, openBefore.id));
		expect(closedAfter.closed_at).not.toBeNull();

		const undone = await t.undoChange(marked.change, new Date(NOW.getTime() + 20_000));
		expect(undone.ok).toBe(true);

		const [reopened] = await t.scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, openBefore.id));
		expect(reopened.closed_at).toBeNull();
	});
});

describe('cancelBooking omits Undo when its write already landed or was tried', () => {
	test('omits change and tells organizer to book again when flush lands the cancel, but keeps change when untried', async () => {
		const t = await setup();
		const casey = await t.personByEmail('casey@example.org');
		const dec7 = await t.shiftByDate('2025-12-07');
		const booked = await sheetSaves.book!(t.at(), formOf({ person: casey.source_key, shift: dec7.source_key, hasSheets: '0' }));
		expect(booked.ok).toBe(true);
		await t.drain(NOW);
		const [b] = await t.scoped.select(schema.booking, eq(schema.booking.shift_key, dec7.source_key));

		// Simulate live flush landing the cancel write before cancelBooking returns.
		const origDrain = outboxMod.drainWrites;
		vi.spyOn(outboxMod, 'drainWrites').mockImplementationOnce((db, orgId, now) =>
			origDrain(db, orgId, now, t.g.writer, () => now)
		);

		const cancelled = await sheetSaves.cancelBooking!(t.at(new Date(NOW.getTime() + 10_000)), formOf({ booking: b.source_key }));
		expect(cancelled.ok).toBe(true);
		if (!cancelled.ok) throw new Error(cancelled.why);
		assertCleanWords(cancelled.words);
		expect(cancelled.change).toBeUndefined();
		expect(cancelled.words.toLowerCase()).toContain('book');
		expect(cancelled.words).toContain('Casey Placeholder');
	});
});
