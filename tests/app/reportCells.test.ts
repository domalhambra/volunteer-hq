import ExcelJS from 'exceljs';
import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, test, vi } from 'vitest';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { placeCells, sendReport } from '../../src/lib/server/app/report';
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
/** Friday morning in New York, after Casey's Thursday evening shift. */
const FRI = new Date('2025-12-05T15:00:00Z');
const ANSWERED: FollowUp = { went: 'yes', what: null, signatures: 34, back: 'bring', blank: null, place: 'good', time: null, note: null };

/** The synced made-up workbook, with Worth going back and Report note on Shifts when `withPlace`. */
function workbook(withPlace: boolean): Workbook {
	const wb = syncedWorkbook();
	if (withPlace) wb['Shifts'] = wb['Shifts'].map((row, i) => (i === 0 ? [...row, WGB, NOTE] : [...row, null, null]));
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

	test('a different time puts the Better time words first in the note', async () => {
		const { g, cell } = await synced();
		await send(g, { place: 'time', time: 'Weekday mornings', note: 'Shady corner' });
		const [w] = await writesTo('id4');
		expect(w.cells[NOTE]).toBe('Better time: Weekday mornings · Shady corner');
		expect(cell('id4', NOTE)).toBe('Better time: Weekday mornings · Shady corner');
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

describe('the Excel export uses the workbook headers of today', () => {
	test('Shifts and Sheet log have exactly the pipeline restructure headers', async () => {
		db = await testDb();
		orgId = await seededGroup(db, shown(workbook(true), syncedCompute));
		const file = await exportWorkbook(db, orgId, 'America/New_York');
		const book = new ExcelJS.Workbook();
		await book.xlsx.load(file as unknown as ArrayBuffer);
		const headers = (name: string) => (book.getWorksheet(name)!.getRow(1).values as unknown[]).slice(1);
		expect(headers('Shifts')).toEqual([
			'Date', 'Start', 'End', 'Time', 'Location', 'Spots', 'Volunteer', 'Status', 'Day-before call', 'Notes', 'Caller',
			'Signatures reported', 'ID', 'Worth going back', 'Report note', 'Buddy', 'Stack ID'
		]);
		expect(headers('Sheet log')).toEqual([
			'ID', 'Status', 'Circulator', 'Sheets', 'Plan to deliver', 'Who delivers', 'Deliver to', 'Delivered on', 'Due back',
			'Due for pickup', 'Who picks up', 'Pick up at', 'Picked up on', 'Reported on shifts', 'Signatures counted',
			'Signatures verified', 'Notes'
		]);
	});
});
