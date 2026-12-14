import ExcelJS from 'exceljs';
import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, test, vi } from 'vitest';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { placeCells, sendReport } from '../../src/lib/server/app/report';
import { drainWrites } from '../../src/lib/server/sync/outbox';
import { exportWorkbook } from '../../src/lib/server/app/exportBook';
import { runRead } from '../../src/lib/server/mirror/run';
import type { FollowUp } from '../../src/lib/schedule/followUp';
import type { Cell, Workbook } from '../../src/lib/workbook/shape';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { sheetsHolding, shown } from '../helpers/fakeSheets';
import { syncedCompute, syncedWorkbook } from '../helpers/syncedWorkbook';
import { token } from '../mirror/google';

// Made-up rows only: Casey's Thursday shift at Sample Library (row id4), 7:30 to 8:30 pm.

let db: Awaited<ReturnType<typeof testDb>>;
let orgId: string;

afterEach(() => vi.restoreAllMocks());

const CASEY = 'email:casey@example.org';
const CASEY_THU = 'row:id4';
const SR = 'Signatures reported';
const WGB = 'Worth going back';
const NOTE = 'Report note';
const INSTEAD = 'Went instead to';
/** Friday morning in New York, after Casey's Thursday evening shift. */
const FRI = new Date('2025-12-05T15:00:00Z');
const ANSWERED: FollowUp = { went: 'yes', signatures: 34, back: 'bring', blank: null, place: 'good', time: null, note: null };

/** The synced made-up workbook, with Worth going back, Report note, and Went instead to on Shifts when `withPlace`. */
function workbook(withPlace: boolean): Workbook {
	const wb = syncedWorkbook();
	if (withPlace) wb['Shifts'] = wb['Shifts'].map((row, i) => (i === 0 ? [...row, WGB, NOTE, INSTEAD] : [...row, null, null, null]));
	return wb;
}

async function synced(withPlace = true) {
	vi.spyOn(console, 'log').mockImplementation(() => {});
	db = await testDb();
	const wb = workbook(withPlace);
	orgId = await seededGroup(db, shown(wb, syncedCompute));
	await db.update(schema.org).set({ mode: 'synced', petition_on: true }).where(eq(schema.org.id, orgId));
	const g = sheetsHolding(wb, syncedCompute);
	const at = (id: string, header: string) => {
		const grid = g.wb['Shifts'];
		const h = grid[0] as string[];
		return { row: grid.find((r) => r[h.indexOf('ID')] === id)!, col: h.indexOf(header) };
	};
	const setCell = (id: string, header: string, value: Cell) => {
		const { row, col } = at(id, header);
		row[col] = value;
	};
	const cell = (id: string, header: string) => {
		const { row, col } = at(id, header);
		return col < 0 ? undefined : row[col];
	};
	const readAt = (when: Date) => runRead(db, orgId, when, g.fetch, { token });
	return { g, setCell, cell, readAt };
}

const group = async () => (await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0];
const writesTo = async (sheetId: string) => (await forOrg(db, orgId).select(schema.sheet_write)).filter((w) => w.sheet_id === sheetId);
const send = async (g: ReturnType<typeof sheetsHolding>, r: Partial<FollowUp>) =>
	sendReport(db, await group(), CASEY, CASEY_THU, { ...ANSWERED, ...r }, FRI, { writer: g.writer });

describe('the place answer on Shifts (Dom, 2026-12-09)', () => {
	test('the mapping: Yes for busy and a different time, No for not worth it; never Maybe', () => {
		expect(placeCells({ ...ANSWERED, place: 'good' })).toEqual({ [WGB]: 'Yes' });
		expect(placeCells({ ...ANSWERED, place: 'time', time: 'Mornings' })).toEqual({ [WGB]: 'Yes', [NOTE]: 'Better time: Mornings' });
		expect(placeCells({ ...ANSWERED, place: 'no', note: 'Too quiet' })).toEqual({ [WGB]: 'No', [NOTE]: 'Too quiet' });
		expect(placeCells({ ...ANSWERED, place: 'time', time: '  ', note: '' })).toEqual({ [WGB]: 'Yes' });
		expect(placeCells({ ...ANSWERED, went: 'no', place: 'no', note: 'x' })).toEqual({});
		expect(placeCells({ ...ANSWERED, went: 'place', instead: 'Specimen Square', place: 'good', note: 'Busy corner' })).toEqual({
			[INSTEAD]: 'Specimen Square',
			[NOTE]: 'Busy corner'
		});
		expect(placeCells({ ...ANSWERED, went: 'place', instead: 'Metro Center', place: 'no' })).toEqual({
			[INSTEAD]: 'Metro Center'
		});
		// A place typed because it is not on the list goes to Report note, never Went instead to (B17).
		expect(placeCells({ ...ANSWERED, went: 'place', elsewhere: 'Corner of 14th and U', place: 'time', time: 'Mornings', note: 'Shady' })).toEqual({
			[NOTE]: 'Went instead to: Corner of 14th and U · Better time: Mornings · Shady'
		});
		expect(placeCells({ ...ANSWERED, went: 'place', instead: 'Metro Center', elsewhere: 'North exit', place: 'good' })).toEqual({
			[INSTEAD]: 'Metro Center',
			[NOTE]: 'Went instead to: North exit'
		});
		expect(placeCells({ ...ANSWERED, went: 'place', elsewhere: 'North exit', place: 'time', time: 'Mornings', note: 'Shady', flag: 'Missing date' })).toEqual({
			[NOTE]: 'Went instead to: North exit · Better time: Mornings · Shady · Sheets flagged: Missing date'
		});
		// A typed place with a plain Yes is not an answer of its own.
		expect(placeCells({ ...ANSWERED, went: 'yes', instead: 'Metro Center', elsewhere: 'North exit', place: 'good' })).toEqual({ [WGB]: 'Yes' });
	});

	test('a place not on the list: Status Went, Report note names it, Went instead to and Worth going back stay blank (B17)', async () => {
		const { g, cell } = await synced();
		expect(await send(g, { went: 'place', elsewhere: 'Corner of 14th and U', place: 'good', note: 'Busy corner' })).toEqual({ ok: true, next: 'thanks' });
		const own = await writesTo('id4');
		expect(own).toHaveLength(1);
		expect(own[0].cells).toEqual({ [SR]: '34', Status: 'Went', [NOTE]: 'Went instead to: Corner of 14th and U · Busy corner' });
		expect(cell('id4', 'Status')).toBe('Went');
		expect(cell('id4', INSTEAD)).toBeNull();
		expect(cell('id4', WGB)).toBeNull();
		expect(cell('id4', NOTE)).toBe('Went instead to: Corner of 14th and U · Busy corner');
	});

	test('different-place report queues Went instead to, keeps Status Went, and skips Worth going back', async () => {
		const { g, cell } = await synced();
		expect(await send(g, { went: 'place', instead: 'Specimen Square', place: 'good', note: 'Busy corner' })).toEqual({
			ok: true,
			next: 'thanks'
		});
		const own = await writesTo('id4');
		expect(own).toHaveLength(1);
		expect(own[0].cells).toEqual({ [SR]: '34', Status: 'Went', [INSTEAD]: 'Specimen Square', [NOTE]: 'Busy corner' });
		expect(WGB in own[0].cells).toBe(false);
		expect(cell('id4', 'Status')).toBe('Went');
		expect(cell('id4', INSTEAD)).toBe('Specimen Square');
		expect(cell('id4', WGB)).toBeNull();
		expect(cell('id4', NOTE)).toBe('Busy corner');
	});

	test.each([
		['good', 'Yes'],
		['time', 'Yes'],
		['no', 'No']
	] as const)('synced Send with %s queues Worth going back %s on the booking row, in one write with the count and Status', async (place, word) => {
		const { g, cell } = await synced();
		expect(await send(g, { place, note: 'Shady corner by the door' })).toEqual({ ok: true, next: 'thanks' });
		const own = await writesTo('id4');
		expect(own).toHaveLength(1);
		expect(own[0].cells).toMatchObject({ [SR]: '34', Status: 'Went', [WGB]: word, [NOTE]: 'Shady corner by the door' });
		expect(own[0].expect).toMatchObject({ [WGB]: '', [NOTE]: '' });
		expect(cell('id4', WGB)).toBe(word);
		expect(cell('id4', NOTE)).toBe('Shady corner by the door');
		expect(cell('id4', 'Status')).toBe('Went');
	});

	test('a different time puts the Better time words first in the note, and any sheet flag last', async () => {
		const { g, cell } = await synced();
		await send(g, { place: 'time', time: 'Weekday mornings', note: 'Shady corner', flag: 'Missing date' });
		const [w] = await writesTo('id4');
		expect(w.cells[NOTE]).toBe('Better time: Weekday mornings · Shady corner · Sheets flagged: Missing date');
		expect(cell('id4', NOTE)).toBe('Better time: Weekday mornings · Shady corner · Sheets flagged: Missing date');
	});

	test('blank text and no better time writes no Report note', async () => {
		const { g, cell } = await synced();
		await send(g, { place: 'good' });
		const [w] = await writesTo('id4');
		expect(NOTE in w.cells).toBe(false);
		expect(cell('id4', NOTE)).toBeNull();
	});

	test('a Worth going back or Report note typed by hand, and read, is not written over', async () => {
		const { g, setCell, cell, readAt } = await synced();
		setCell('id4', WGB, 'Maybe');
		setCell('id4', NOTE, 'Typed by an organizer');
		await readAt(FRI);
		await send(g, { place: 'no', note: 'Too quiet' });
		const [w] = await writesTo('id4');
		expect(w.cells).toEqual({ [SR]: '34', Status: 'Went' });
		expect(cell('id4', WGB)).toBe('Maybe');
		expect(cell('id4', NOTE)).toBe('Typed by an organizer');
	});

	test('typed by hand after the read: the write is held, not written over', async () => {
		const { g, setCell, cell } = await synced();
		setCell('id4', WGB, 'Maybe');
		await send(g, { place: 'no', note: 'Too quiet' });
		const [w] = await writesTo('id4');
		expect(w.cells).toMatchObject({ [WGB]: 'No', [NOTE]: 'Too quiet' });
		expect(w.held_at).not.toBeNull();
		expect(w.written_at).toBeNull();
		expect(cell('id4', WGB)).toBe('Maybe');
		expect(cell('id4', NOTE)).toBeNull();
	});

	test("a No report writes neither: only Status No-show", async () => {
		const { g, cell } = await synced();
		await send(g, { went: 'no', place: 'no', note: 'Too quiet' });
		const own = await writesTo('id4');
		expect(own.map((w) => w.cells)).toEqual([{ Status: 'No-show' }]);
		expect(cell('id4', WGB)).toBeNull();
		expect(cell('id4', NOTE)).toBeNull();
	});

	test('a moved group writes neither, nor anything else to the workbook', async () => {
		const { g, cell } = await synced();
		await db.update(schema.org).set({ mode: 'moved' }).where(eq(schema.org.id, orgId));
		expect(await send(g, { place: 'time', time: 'Mornings', note: 'Shady' })).toEqual({ ok: true, next: 'thanks' });
		expect(await forOrg(db, orgId).select(schema.sheet_write)).toEqual([]);
		expect(cell('id4', WGB)).toBeNull();
	});

	test('a workbook without the two headers reads, and Send still writes the count and Status', async () => {
		const { g, cell, readAt } = await synced(false);
		const run = await readAt(FRI);
		expect(run).toMatchObject({ ok: true });
		await send(g, { place: 'time', time: 'Mornings', note: 'Shady' });
		const own = await writesTo('id4');
		expect(own).toHaveLength(1);
		expect(own[0].cells).toEqual({ [SR]: '34', Status: 'Went' });
		expect(own[0].written_at).not.toBeNull();
		expect(cell('id4', 'Status')).toBe('Went');
		expect(cell('id4', WGB)).toBeUndefined();
	});
});

describe('a finished report sent before the booking has a row ID (2026-12-09)', () => {
	const CASEY_NO_ID = 'booking:email:casey@example.org|shift:place:sample library:2025-12-04:19:30-20:30';
	const secs = (n: number) => new Date(FRI.getTime() + n * 1000);

	/** Synced group where Casey's Thursday row starts with Status Confirmed with sheets and a blank ID. */
	async function withoutRowId() {
		vi.spyOn(console, 'log').mockImplementation(() => {});
		db = await testDb();
		const wb = workbook(true);
		const h = wb['Shifts'][0] as string[];
		const row = wb['Shifts'].find((r) => r[h.indexOf('ID')] === 'id4')!;
		row[h.indexOf('ID')] = '';
		row[h.indexOf('Status')] = 'Confirmed with sheets';
		orgId = await seededGroup(db, shown(wb, syncedCompute));
		await db.update(schema.org).set({ mode: 'synced', petition_on: true }).where(eq(schema.org.id, orgId));
		const g = sheetsHolding(wb, syncedCompute);
		const cell = (header: string) => row[h.indexOf(header)];
		const setCell = (header: string, value: Cell) => {
			row[h.indexOf(header)] = value;
		};
		const readAt = (when: Date) => runRead(db, orgId, when, g.fetch, { token });
		return { g, row, h, cell, setCell, readAt };
	}

	test('report sent while the booking has no row ID queues nothing, then the next import gives the ID and queues No-show once', async () => {
		const { g, row, h, cell, readAt } = await withoutRowId();
		expect(await readAt(FRI)).toMatchObject({ ok: true });
		const stampedId = String(row[h.indexOf('ID')] ?? '');
		expect(stampedId).not.toBe('');

		// Between the first read (which stamped the sheet) and the next import, the DB booking has no row ID yet.
		expect(await sendReport(db, await group(), CASEY, CASEY_NO_ID, { ...ANSWERED, went: 'no' }, secs(1), { writer: g.writer })).toEqual({ ok: true, next: 'thanks' });
		expect(await forOrg(db, orgId).select(schema.sheet_write)).toEqual([]);
		expect(cell('Status')).toBe('Confirmed with sheets');

		// Next import gives the booking its row:<ID> key and queues Status No-show.
		expect(await readAt(secs(2))).toMatchObject({ ok: true });
		const queued = await writesTo(stampedId);
		expect(queued).toHaveLength(1);
		expect(queued[0].cells).toEqual({ Status: 'No-show' });
		expect(queued[0].expect?.Status).toBe('Confirmed with sheets');
		expect(await drainWrites(db, orgId, secs(3), g.writer, () => secs(3))).toEqual({ written: 1, failed: 0 });
		expect(cell('Status')).toBe('No-show');

		// A second import queues nothing more.
		expect(await readAt(secs(4))).toMatchObject({ ok: true });
		expect(await writesTo(stampedId)).toHaveLength(1);
	});

	test('a hand-typed Status before the import that learns the ID is held and never overwritten', async () => {
		const { g, row, h, cell, setCell, readAt } = await withoutRowId();
		expect(await sendReport(db, await group(), CASEY, CASEY_NO_ID, { ...ANSWERED, went: 'no' }, secs(1), { writer: g.writer })).toEqual({ ok: true, next: 'thanks' });
		expect(await forOrg(db, orgId).select(schema.sheet_write)).toEqual([]);

		// Someone gives the row an ID and types Cancelled on Status before the next import.
		setCell('ID', 'id4');
		setCell('Status', 'Cancelled');
		expect(await readAt(secs(2))).toMatchObject({ ok: true });
		expect(await forOrg(db, orgId).select(schema.sheet_write)).toEqual([]);
		expect(cell('Status')).toBe('Cancelled');
		expect(row[h.indexOf('ID')]).toBe('id4');

		// A second import still queues nothing.
		expect(await readAt(secs(3))).toMatchObject({ ok: true });
		expect(await forOrg(db, orgId).select(schema.sheet_write)).toEqual([]);
	});

	test('a hand-typed Status after the import queues the write is held when draining', async () => {
		const { g, cell, setCell, readAt } = await withoutRowId();
		expect(await sendReport(db, await group(), CASEY, CASEY_NO_ID, { ...ANSWERED, went: 'no' }, secs(1), { writer: g.writer })).toEqual({ ok: true, next: 'thanks' });
		setCell('ID', 'id4');
		expect(await readAt(secs(2))).toMatchObject({ ok: true });
		expect(await writesTo('id4')).toHaveLength(1);

		setCell('Status', 'Went');
		expect(await drainWrites(db, orgId, secs(3), g.writer, () => secs(3))).toEqual({ written: 0, failed: 1 });
		const [w] = await writesTo('id4');
		expect(w.held_at).not.toBeNull();
		expect(w.written_at).toBeNull();
		expect(cell('Status')).toBe('Went');
	});

	test('Went with place cells and count queues all cells in one write once the row ID arrives, respecting hand-typed place cells', async () => {
		const { g, cell, setCell, readAt } = await withoutRowId();
		expect(await sendReport(db, await group(), CASEY, CASEY_NO_ID, { ...ANSWERED, place: 'time', time: 'Mornings', note: 'Shady corner' }, secs(1), { writer: g.writer })).toEqual({
			ok: true,
			next: 'thanks'
		});
		expect(await forOrg(db, orgId).select(schema.sheet_write)).toEqual([]);
		const [before] = await forOrg(db, orgId).select(schema.shift_report, eq(schema.shift_report.booking_key, CASEY_NO_ID));
		expect(before.w2_skipped).toBe(true);

		setCell('ID', 'id4');
		setCell(WGB, 'Maybe');
		expect(await readAt(secs(2))).toMatchObject({ ok: true });
		const queued = await writesTo('id4');
		expect(queued).toHaveLength(1);
		expect(queued[0].cells).toEqual({
			Status: 'Went',
			[NOTE]: 'Better time: Mornings · Shady corner',
			[SR]: '34'
		});
		expect(await drainWrites(db, orgId, secs(3), g.writer, () => secs(3))).toEqual({ written: 1, failed: 0 });
		expect(cell('Status')).toBe('Went');
		expect(cell(WGB)).toBe('Maybe');
		expect(cell(NOTE)).toBe('Better time: Mornings · Shady corner');
		expect(cell(SR)).toBe(34);
		const [after] = await forOrg(db, orgId).select(schema.shift_report, eq(schema.shift_report.booking_key, 'row:id4'));
		expect(after.w2_skipped).toBe(false);
		const [booking] = await forOrg(db, orgId).select(schema.booking, eq(schema.booking.source_key, 'row:id4'));
		expect(booking.with_circulator).toBe(34);

		// A second import queues nothing more (not even Signatures reported).
		expect(await readAt(secs(4))).toMatchObject({ ok: true });
		expect(await writesTo('id4')).toHaveLength(1);
	});

	test('the report still finds its booking if shift_report.booking_key holds the old key after rekey', async () => {
		const { g, cell, setCell, readAt } = await withoutRowId();
		expect(await sendReport(db, await group(), CASEY, CASEY_NO_ID, { ...ANSWERED, went: 'no' }, secs(1), { writer: g.writer })).toEqual({ ok: true, next: 'thanks' });
		// Leave a dummy report at row:id4 temporarily or simulate shift_report.booking_key staying on CASEY_NO_ID while booking is already row:id4.
		await forOrg(db, orgId).update(schema.booking, { source_key: 'row:id4', sheet_id: 'id4' }, eq(schema.booking.source_key, CASEY_NO_ID));
		setCell('ID', 'id4');

		expect(await readAt(secs(2))).toMatchObject({ ok: true });
		const queued = await writesTo('id4');
		expect(queued).toHaveLength(1);
		expect(queued[0].cells).toEqual({ Status: 'No-show' });
		expect(await drainWrites(db, orgId, secs(3), g.writer, () => secs(3))).toEqual({ written: 1, failed: 0 });
		expect(cell('Status')).toBe('No-show');

		// A second import queues nothing more.
		expect(await readAt(secs(4))).toMatchObject({ ok: true });
		expect(await writesTo('id4')).toHaveLength(1);
	});
});

describe('the Excel export uses the workbook headers of today', () => {
	test('Shifts and Sheet log have exactly the pipeline restructure headers', async () => {
		db = await testDb();
		orgId = await seededGroup(db, shown(workbook(true), syncedCompute));
		const file = await exportWorkbook(db, orgId, 'America/New_York');
		const book = new ExcelJS.Workbook();
		await book.xlsx.load(file as unknown as ArrayBuffer);
		const headers = (name: string) => (book.getWorksheet(name)!.getRow(1).values as unknown[]).slice(1);
		expect(headers('People')).toContain('Buddy');
		expect(headers('Shifts')).toEqual([
			'Date', 'Start', 'End', 'Time', 'Location', 'Spots', 'Volunteer', 'Status', 'Emails sent', 'Notes',
			'Signatures reported', 'ID', 'Worth going back', 'Report note', 'Went instead to', 'Stack ID', 'Caller'
		]);
		expect(headers('Sheet log')).toEqual([
			'ID', 'Status', 'Circulator', 'Sheets', 'Drop-off/pickup scheduled', 'Who delivers', 'Handoff location', 'Delivery instructions', 'Delivered on', 'Collection scheduled',
			'Due for pickup', 'Who collects', 'Collect at', 'Collected on', 'Reported on shifts', 'Signatures counted',
			'Signatures verified', 'Notes'
		]);
	});

	test('exported Shifts carries Went instead to and leaves Worth going back blank for a different-place report', async () => {
		const { g } = await synced();
		await send(g, { went: 'place', instead: 'Metro Center', place: 'good', note: 'Busy corner' });
		const file = await exportWorkbook(db, orgId, 'America/New_York');
		const book = new ExcelJS.Workbook();
		await book.xlsx.load(file as unknown as ArrayBuffer);
		const ws = book.getWorksheet('Shifts')!;
		const h = (ws.getRow(1).values as unknown[]).slice(1) as string[];
		const rows: unknown[][] = [];
		ws.eachRow((r, n) => {
			if (n > 1) rows.push((r.values as unknown[]).slice(1));
		});
		const row = rows.find((r) => r[h.indexOf('ID')] === 'id4')!;
		expect(row[h.indexOf(INSTEAD)]).toBe('Metro Center');
		expect(row[h.indexOf(WGB)]).toBe('');
		expect(row[h.indexOf(NOTE)]).toBe('Busy corner');
	});

	test('exported Shifts leaves Worth going back blank for a place typed under somewhere else, too (B17)', async () => {
		const { g } = await synced();
		await send(g, { went: 'place', elsewhere: 'Corner of 14th and U', place: 'good' });
		const file = await exportWorkbook(db, orgId, 'America/New_York');
		const book = new ExcelJS.Workbook();
		await book.xlsx.load(file as unknown as ArrayBuffer);
		const ws = book.getWorksheet('Shifts')!;
		const h = (ws.getRow(1).values as unknown[]).slice(1) as string[];
		const rows: unknown[][] = [];
		ws.eachRow((r, n) => {
			if (n > 1) rows.push((r.values as unknown[]).slice(1));
		});
		const row = rows.find((r) => r[h.indexOf('ID')] === 'id4')!;
		expect(row[h.indexOf(INSTEAD)]).toBe('');
		expect(row[h.indexOf(WGB)]).toBe('');
		expect(row[h.indexOf(NOTE)]).toBe('Went instead to: Corner of 14th and U');
	});
});
