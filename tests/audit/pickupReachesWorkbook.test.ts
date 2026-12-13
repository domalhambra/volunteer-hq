import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, test, vi } from 'vitest';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { newBatch, undo } from '../../src/lib/server/app/history';
import { nameCollector, saveReport, saveWayBack, sendReport } from '../../src/lib/server/app/report';
import { saveAfter } from '../../src/lib/server/app/after';
import { markAssigned, saveSheetPlan } from '../../src/lib/server/app/sheetPlan';
import { needsFor, sheetLogNeeds } from '../../src/lib/server/app/needs';
import { updatesFor } from '../../src/lib/server/app/updates';
import { drainWrites } from '../../src/lib/server/sync/outbox';
import { KEPT_WORDS, undoWithSheetLog } from '../../src/lib/server/sync/sheetLog';
import { runRead } from '../../src/lib/server/mirror/run';
import type { FollowUp } from '../../src/lib/schedule/followUp';
import {
	COLLECT_AT_HEADER,
	COLLECTED_HEADER,
	FOR_SHIFT_HEADER,
	SCHEDULED_HEADER,
	STACK_ID_HEADER,
	WHO_COLLECTS_HEADER,
	type Cell,
	type Workbook
} from '../../src/lib/workbook/shape';
import { withExtraColumn } from '../fixtures/workbook';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { sheetsHolding, shown } from '../helpers/fakeSheets';
import { syncedCompute, syncedWorkbook } from '../helpers/syncedWorkbook';
import { token } from '../mirror/google';

// Made-up rows only. Audit case V-3: a volunteer's pickup request in a synced group must reach the workbook.

type Db = Awaited<ReturnType<typeof testDb>>;

afterEach(() => vi.restoreAllMocks());

const LOG = 'Sheet log';
const CASEY = 'email:casey@example.org';
const BY_CASEY = `volunteer:${CASEY}`;
const CASEY_THU = 'row:id4';
const CASEY_FRI = 'row:id9';
const CASEY_SAT = 'row:id8';
const DANA = 'dana@example.org';
const SPOT = 'Sample Tenants Union';
/** Friday morning in New York (2025-12-05), after Casey's Thursday evening shift. */
const FRI = new Date('2025-12-05T15:00:00Z');
const secs = (n: number) => new Date(FRI.getTime() + n * 1000);

const PICKUP_SEND: FollowUp = {
	went: 'yes',
	signatures: 14,
	back: 'pickup',
	blank: null,
	place: 'good',
	time: null,
	note: null
};

const NEVER_WRITTEN = ['ID', 'Status', 'Signatures counted', 'Signatures verified', SCHEDULED_HEADER];

/** A synced workbook with Stack ID on Shifts, For shift on Sheet log, and configurable Sheet log rows for Casey. */
function makeSyncedWb(caseyRows: Record<string, Cell>[] = [], extraShifts: Record<string, Cell>[] = []): Workbook {
	let wb = syncedWorkbook();
	if (!(wb['Shifts'][0] as string[]).includes(STACK_ID_HEADER)) {
		wb = withExtraColumn(wb, 'Shifts', STACK_ID_HEADER, 99);
	}
	if (!(wb[LOG][0] as string[]).includes(FOR_SHIFT_HEADER)) {
		wb = withExtraColumn(wb, LOG, FOR_SHIFT_HEADER, 99);
	}
	if (extraShifts.length > 0) {
		const shiftsH = wb['Shifts'][0] as string[];
		const makeShift = (r: Record<string, Cell>): Cell[] => shiftsH.map((h) => r[h] ?? null);
		wb['Shifts'] = [...wb['Shifts'], ...extraShifts.map(makeShift)];
	}
	const sh = wb[LOG][0] as string[];
	const makeRow = (r: Record<string, Cell>): Cell[] => sh.map((h) => r[h] ?? null);
	wb[LOG] = [
		...wb[LOG].filter((r, i) => i === 0 || r[sh.indexOf('Circulator')] !== 'Casey Placeholder'),
		...caseyRows.map(makeRow)
	];
	return wb;
}

async function setupGroup(opts: { mode?: 'synced' | 'moved' | 'mirror'; caseyRows?: Record<string, Cell>[]; extraShifts?: Record<string, Cell>[] } = {}) {
	vi.spyOn(console, 'log').mockImplementation(() => {});
	vi.spyOn(console, 'error').mockImplementation(() => {});
	const mode = opts.mode ?? 'synced';
	const db: Db = await testDb();
	const wb = makeSyncedWb(opts.caseyRows ?? [], opts.extraShifts ?? []);
	const orgId = await seededGroup(db, shown(wb, syncedCompute));
	await db.update(schema.org).set({ mode, petition_on: true, drop_spots: [{ name: SPOT, taker: null }] }).where(eq(schema.org.id, orgId));
	const g = sheetsHolding(wb, syncedCompute);
	const scoped = forOrg(db, orgId);
	const group = async () => (await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0];
	const logWrites = async () => (await scoped.select(schema.sheet_write)).filter((w) => w.tab === LOG);
	const logRow = (id: string) => {
		const grid = g.wb[LOG];
		const h = grid[0] as string[];
		return grid.find((r, i) => i > 0 && String(r[h.indexOf('ID')] ?? '').trim() === id);
	};
	const logCell = (id: string, header: string) => {
		const grid = g.wb[LOG];
		const h = grid[0] as string[];
		return logRow(id)?.[h.indexOf(header)] ?? null;
	};
	const setLogCell = (id: string, header: string, value: Cell) => {
		const grid = g.wb[LOG];
		const h = grid[0] as string[];
		const row = logRow(id);
		if (!row) throw new Error(`no Sheet log row ${id}`);
		row[h.indexOf(header)] = value;
	};
	const shiftCell = (id: string, header: string) => {
		const grid = g.wb['Shifts'];
		const h = grid[0] as string[];
		return grid.find((r, i) => i > 0 && String(r[h.indexOf('ID')] ?? '').trim() === id)?.[h.indexOf(header)] ?? null;
	};
	const setShiftCell = (id: string, header: string, value: Cell) => {
		const grid = g.wb['Shifts'];
		const h = grid[0] as string[];
		const row = grid.find((r, i) => i > 0 && String(r[h.indexOf('ID')] ?? '').trim() === id);
		if (!row) throw new Error(`no Shifts row ${id}`);
		row[h.indexOf(header)] = value;
	};
	const readAt = (at: Date) => runRead(db, orgId, at, g.fetch, { token });
	const drain = (at: Date) => drainWrites(db, orgId, at, g.writer, () => at);
	return { db, orgId, g, scoped, group, logWrites, logRow, logCell, setLogCell, shiftCell, setShiftCell, readAt, drain };
}

describe('a pickup request reaches the workbook (audit case V-3)', () => {
	test('synced, no plan, no stack, no open row: pickup queues an append to Sheet log with Circulator, For shift, where/when, and Notes; Updates is unchanged', async () => {
		const t = await setupGroup({ caseyRows: [] });
		const needsBefore = (await needsFor(t.db, await t.group(), FRI)).items.map((i) => i.id);
		const rowsBefore = t.g.wb[LOG].length;

		await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'went', { went: 'yes' }, { now: FRI, writer: t.g.writer });
		await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'count', { signatures: 14 }, { now: FRI, writer: t.g.writer });
		const res = await saveWayBack(
			t.db,
			t.orgId,
			BY_CASEY,
			CASEY_THU,
			{ how: 'pickup', where: '300 Example St NE', when: 'Sunday morning', whoKey: null, laterBooking: null },
			{ now: FRI, writer: t.g.writer }
		);
		expect(res).toMatchObject({ ok: true });

		const writes = await t.logWrites();
		expect(writes).toHaveLength(1);
		expect(writes[0].kind).toBe('append');
		expect(writes[0].cells).toMatchObject({
			Circulator: 'Casey Placeholder',
			[FOR_SHIFT_HEADER]: 'id4',
			[COLLECT_AT_HEADER]: '300 Example St NE, Sunday morning',
			Notes: 'Volunteer asked for pickup (2025-12-05)'
		});
		for (const forbidden of NEVER_WRITTEN) {
			expect(forbidden in writes[0].cells, `must never write ${forbidden}`).toBe(false);
		}

		// Landed in the workbook as a new row, and Shifts Stack ID points to it.
		expect(t.g.wb[LOG].length).toBe(rowsBefore + 1);
		const id = writes[0].sheet_id;
		expect(t.logCell(id, 'Circulator')).toBe('Casey Placeholder');
		expect(t.logCell(id, FOR_SHIFT_HEADER)).toBe('id4');
		expect(t.logCell(id, COLLECT_AT_HEADER)).toBe('300 Example St NE, Sunday morning');
		expect(t.logCell(id, 'Notes')).toBe('Volunteer asked for pickup (2025-12-05)');
		expect(t.shiftCell('id4', STACK_ID_HEADER)).toBe(id);

		// Updates Needs you is unchanged (no ambiguous-pickup item).
		const needsAfter = (await needsFor(t.db, await t.group(), FRI)).items.map((i) => i.id);
		expect(needsAfter).toEqual(needsBefore);
	});

	test('synced, no plan, no stack, no open row via sendReport: pickup also appends a Sheet log row', async () => {
		const t = await setupGroup({ caseyRows: [] });
		const rowsBefore = t.g.wb[LOG].length;

		const res = await sendReport(t.db, await t.group(), CASEY, CASEY_THU, PICKUP_SEND, FRI, { writer: t.g.writer });
		expect(res).toEqual({ ok: true, next: 'thanks' });

		// The address taken from People is written in the shared format, ZIP included (2026-12-12).
		const writes = await t.logWrites();
		expect(writes).toHaveLength(1);
		expect(writes[0].kind).toBe('append');
		expect(writes[0].cells).toMatchObject({
			Circulator: 'Casey Placeholder',
			[FOR_SHIFT_HEADER]: 'id4',
			[COLLECT_AT_HEADER]: '300 Example St NE, 20002',
			Notes: 'Volunteer asked for pickup (2025-12-05)'
		});
		expect(t.g.wb[LOG].length).toBe(rowsBefore + 1);
	});

	test('synced, one open row for the person (typed by hand): it is linked and pickup cells are written there with no new row, preserving typed Notes', async () => {
		const t = await setupGroup({
			caseyRows: [
				{
					ID: 'S0050',
					Status: 'Out',
					Circulator: 'Casey Placeholder',
					Sheets: 5,
					'Delivered on': 45994,
					'Who delivers': 'Avery Example',
					Notes: 'Handed out at briefing'
				}
			]
		});
		const rowsBefore = t.g.wb[LOG].length;

		await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'went', { went: 'yes' }, { now: FRI, writer: t.g.writer });
		await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'count', { signatures: 14 }, { now: FRI, writer: t.g.writer });
		const res = await saveWayBack(
			t.db,
			t.orgId,
			BY_CASEY,
			CASEY_THU,
			{ how: 'pickup', where: '300 Example St NE', when: 'after 5 pm', whoKey: null, laterBooking: null },
			{ now: FRI, writer: t.g.writer }
		);
		expect(res).toMatchObject({ ok: true });

		// Linked to S0050, no new row added.
		expect(t.g.wb[LOG].length).toBe(rowsBefore);
		expect(t.shiftCell('id4', STACK_ID_HEADER)).toBe('S0050');

		const writes = await t.logWrites();
		expect(writes).toHaveLength(1);
		expect(writes[0].kind).toBe('update');
		expect(writes[0].sheet_id).toBe('S0050');
		expect(writes[0].cells).toEqual({ [COLLECT_AT_HEADER]: '300 Example St NE, after 5 pm' });
		expect(t.logCell('S0050', COLLECT_AT_HEADER)).toBe('300 Example St NE, after 5 pm');
		// Organizer's typed Notes is never overwritten.
		expect(t.logCell('S0050', 'Notes')).toBe('Handed out at briefing');
	});

	test('synced, one open row for the person with blank Notes: pickup writes Collect at and Notes there with no new row', async () => {
		const t = await setupGroup({
			caseyRows: [
				{
					ID: 'S0051',
					Status: 'Out',
					Circulator: 'Casey Placeholder',
					Sheets: 5,
					'Delivered on': 45994,
					'Who delivers': 'Avery Example'
				}
			]
		});
		const rowsBefore = t.g.wb[LOG].length;

		const res = await sendReport(t.db, await t.group(), CASEY, CASEY_THU, PICKUP_SEND, FRI, { writer: t.g.writer });
		expect(res).toEqual({ ok: true, next: 'thanks' });

		expect(t.g.wb[LOG].length).toBe(rowsBefore);
		expect(t.shiftCell('id4', STACK_ID_HEADER)).toBe('S0051');
		expect(t.logCell('S0051', COLLECT_AT_HEADER)).toBe('300 Example St NE, 20002');
		expect(t.logCell('S0051', 'Notes')).toBe('Volunteer asked for pickup (2025-12-05)');
	});

	test('synced, two open rows for the person: no Sheet log write, and the case appears in Updates Needs you', async () => {
		const t = await setupGroup({
			caseyRows: [
				{ ID: 'S0060', Status: 'Out', Circulator: 'Casey Placeholder', Sheets: 5, 'Delivered on': 45993, 'Who delivers': 'Avery Example' },
				{ ID: 'S0061', Status: 'Out', Circulator: 'Casey Placeholder', Sheets: 4, 'Delivered on': 45994, 'Who delivers': 'Blake Sample' }
			]
		});
		const rowsBefore = t.g.wb[LOG].length;

		await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'went', { went: 'yes' }, { now: FRI, writer: t.g.writer });
		await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'count', { signatures: 14 }, { now: FRI, writer: t.g.writer });
		const res = await saveWayBack(
			t.db,
			t.orgId,
			BY_CASEY,
			CASEY_THU,
			{ how: 'pickup', where: '300 Example St NE', when: 'Sunday morning', whoKey: null, laterBooking: null },
			{ now: FRI, writer: t.g.writer }
		);
		expect(res).toMatchObject({ ok: true });

		// Never guess: no Sheet log write, no new row, no Stack ID set.
		expect(await t.logWrites()).toEqual([]);
		expect(t.g.wb[LOG].length).toBe(rowsBefore);
		expect(t.shiftCell('id4', STACK_ID_HEADER)).toBeNull();

		// Report is still saved as today.
		const [rep] = await t.scoped.select(schema.shift_report, eq(schema.shift_report.booking_key, CASEY_THU));
		expect(rep).toMatchObject({ return_how: 'pickup', return_where: '300 Example St NE', return_when: 'Sunday morning' });

		// Appears in organizer Updates Needs you (sheetlog kind), with no cell values leaked.
		const slNeeds = await sheetLogNeeds(t.db, await t.group(), FRI);
		const item = slNeeds.find((i) => i.id === `sheetlog-pickup:${CASEY_THU}`);
		expect(item).toBeDefined();
		expect(item!.kind).toBe('sheetlog');
		expect(item!.words).toContain('Casey');
		expect(item!.words).toContain('2 open rows');
		expect(item!.words).not.toContain('300 Example St NE');
		expect(item!.words).not.toContain('Sunday morning');

		const upd = await updatesFor(t.db, await t.group(), new Date(FRI.getTime() - 86_400_000), FRI);
		expect(upd.needs.some((i) => i.id === `sheetlog-pickup:${CASEY_THU}`)).toBe(true);
	});

	test("synced, with a plan stack (today's path): stays on the plan stack with no new stack or row", async () => {
		const t = await setupGroup({ caseyRows: [{ ID: 'S0070' }] });
		await saveSheetPlan(
			t.db,
			t.orgId,
			DANA,
			[CASEY_THU],
			{ has: 'dropoff', sheets: 40, deliverTo: '300 Example St NE', wantBy: null, pickupAt: null },
			{ now: FRI, writer: t.g.writer }
		);
		await markAssigned(t.db, t.orgId, DANA, CASEY_THU, { kind: 'spot', who: SPOT, day: '2025-12-03' }, { now: FRI, writer: t.g.writer });
		const stacksBefore = (await t.scoped.select(schema.sheet_stack, eq(schema.sheet_stack.person_key, CASEY))).length;
		const rowsBefore = t.g.wb[LOG].length;

		await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'went', { went: 'yes' }, { now: FRI, writer: t.g.writer });
		await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'count', { signatures: 14 }, { now: FRI, writer: t.g.writer });
		const res = await saveWayBack(
			t.db,
			t.orgId,
			BY_CASEY,
			CASEY_THU,
			{ how: 'pickup', where: '300 Example St NE', when: 'Sunday morning', whoKey: null, laterBooking: null },
			{ now: FRI, writer: t.g.writer }
		);
		expect(res).toMatchObject({ ok: true });

		// No second stack, no new Sheet log row, plan updated as today.
		expect(await t.scoped.select(schema.sheet_stack, eq(schema.sheet_stack.person_key, CASEY))).toHaveLength(stacksBefore);
		expect(t.g.wb[LOG].length).toBe(rowsBefore);
		const [plan] = await t.scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, CASEY_THU));
		expect(plan).toMatchObject({ return_how: 'pickup', return_where: '300 Example St NE' });
		expect(t.logCell('S0070', FOR_SHIFT_HEADER)).toBeNull();
	});

	test('moved mode: unchanged (creates an open pickup run, writes nothing to Sheet log)', async () => {
		const t = await setupGroup({ mode: 'moved', caseyRows: [] });

		await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'went', { went: 'yes' }, { now: FRI, writer: t.g.writer });
		await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'count', { signatures: 14 }, { now: FRI, writer: t.g.writer });
		const res = await saveWayBack(
			t.db,
			t.orgId,
			BY_CASEY,
			CASEY_THU,
			{ how: 'pickup', where: '300 Example St NE', when: 'Sunday morning', whoKey: null, laterBooking: null },
			{ now: FRI, writer: t.g.writer }
		);
		expect(res).toMatchObject({ ok: true });

		const runs = await t.scoped.select(schema.sheet_run, eq(schema.sheet_run.person_key, CASEY));
		expect(runs).toHaveLength(1);
		expect(runs[0]).toMatchObject({
			kind: 'pickup',
			person_key: CASEY,
			runner: null,
			where_text: '300 Example St NE, Sunday morning',
			booking_key: CASEY_THU
		});
		expect(await t.scoped.select(schema.sheet_write)).toEqual([]);
		expect(await t.scoped.select(schema.sheet_stack)).toEqual([]);
	});

	test('way back changed from pickup to keep: untouched app-created row is cleared, and a row someone typed into is never cleared', async () => {
		// Part 1: untouched app-created row is cleared when changed from pickup to keep.
		{
			const t = await setupGroup({ caseyRows: [] });
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'went', { went: 'yes' }, { now: FRI, writer: t.g.writer });
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'count', { signatures: 14 }, { now: FRI, writer: t.g.writer });
			await saveWayBack(
				t.db,
				t.orgId,
				BY_CASEY,
				CASEY_THU,
				{ how: 'pickup', where: '300 Example St NE', when: 'Sunday morning', whoKey: null, laterBooking: null },
				{ now: FRI, writer: t.g.writer }
			);
			const [created] = await t.logWrites();
			const id = created.sheet_id;
			expect(t.logCell(id, 'Circulator')).toBe('Casey Placeholder');
			expect(t.logCell(id, COLLECT_AT_HEADER)).toBe('300 Example St NE, Sunday morning');
			expect(t.logCell(id, 'Notes')).toBe('Volunteer asked for pickup (2025-12-05)');
			expect(t.logCell(id, FOR_SHIFT_HEADER)).toBe('id4');

			const kept = await saveWayBack(
				t.db,
				t.orgId,
				BY_CASEY,
				CASEY_THU,
				{ how: 'keep', where: null, when: null, whoKey: null, laterBooking: CASEY_SAT },
				{ now: secs(10), writer: t.g.writer }
			);
			expect(kept).toMatchObject({ ok: true });
			expect(t.logCell(id, 'Circulator')).toBe('');
			expect(t.logCell(id, COLLECT_AT_HEADER)).toBe('');
			expect(t.logCell(id, 'Notes')).toBe('');
			expect(t.logCell(id, FOR_SHIFT_HEADER)).toBe('');
		}

		// Part 2: a row someone typed into is never cleared.
		{
			const t = await setupGroup({ caseyRows: [] });
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'went', { went: 'yes' }, { now: FRI, writer: t.g.writer });
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'count', { signatures: 14 }, { now: FRI, writer: t.g.writer });
			await saveWayBack(
				t.db,
				t.orgId,
				BY_CASEY,
				CASEY_THU,
				{ how: 'pickup', where: '300 Example St NE', when: 'Sunday morning', whoKey: null, laterBooking: null },
				{ now: FRI, writer: t.g.writer }
			);
			const [created] = await t.logWrites();
			const id = created.sheet_id;
			// Organizer types Who collects in the workbook and a read sees it.
			t.setLogCell(id, WHO_COLLECTS_HEADER, 'Alex Sample');
			expect(await t.readAt(secs(5))).toEqual({ ok: true });

			const writesBefore = (await t.logWrites()).length;
			const kept = await saveWayBack(
				t.db,
				t.orgId,
				BY_CASEY,
				CASEY_THU,
				{ how: 'keep', where: null, when: null, whoKey: null, laterBooking: CASEY_SAT },
				{ now: secs(10), writer: t.g.writer }
			);
			expect(kept).toMatchObject({ ok: true });
			// Nothing cleared; organizer's entry and row stay intact.
			expect((await t.logWrites()).length).toBe(writesBefore);
			expect(t.logCell(id, 'Circulator')).toBe('Casey Placeholder');
			expect(t.logCell(id, WHO_COLLECTS_HEADER)).toBe('Alex Sample');
			expect(t.logCell(id, COLLECT_AT_HEADER)).toBe('300 Example St NE, Sunday morning');
			expect(t.logCell(id, 'Notes')).toBe('Volunteer asked for pickup (2025-12-05)');
		}
	});

	test('pickup-only stack is not reused by a later sheets request: drop-off for another shift adds a second row and leaves the pickup row unchanged', async () => {
		const t = await setupGroup({ caseyRows: [] });

		await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'went', { went: 'yes' }, { now: FRI, writer: t.g.writer });
		await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'count', { signatures: 14 }, { now: FRI, writer: t.g.writer });
		await saveWayBack(
			t.db,
			t.orgId,
			BY_CASEY,
			CASEY_THU,
			{ how: 'pickup', where: '300 Example St NE', when: 'Sunday morning', whoKey: null, laterBooking: null },
			{ now: FRI, writer: t.g.writer }
		);
		const [pickupWrite] = await t.logWrites();
		const pickupRowId = pickupWrite.sheet_id;
		const rowsAfterPickup = t.g.wb[LOG].length;

		const planned = await saveSheetPlan(
			t.db,
			t.orgId,
			BY_CASEY,
			[CASEY_SAT],
			{ has: 'dropoff', sheets: 10, deliverTo: '400 Example St NE', wantBy: null, pickupAt: null },
			{ now: secs(30), writer: t.g.writer }
		);
		expect(planned).toMatchObject({ ok: true });

		// A second Sheet log row is added on its own stack; the pickup row is untouched.
		expect(t.g.wb[LOG].length).toBe(rowsAfterPickup + 1);
		const stacks = await t.scoped.select(schema.sheet_stack, eq(schema.sheet_stack.person_key, CASEY));
		expect(stacks).toHaveLength(2);
		const satStackId = t.shiftCell('id8', STACK_ID_HEADER);
		expect(satStackId).toBeTruthy();
		expect(satStackId).not.toBe(pickupRowId);
		expect(t.logCell(String(satStackId), 'Circulator')).toBe('Casey Placeholder');
		expect(String(t.logCell(String(satStackId), 'Sheets'))).toBe('10');
		expect(t.logCell(String(satStackId), 'Handoff location')).toBe('400 Example St NE');

		// Original pickup row R keeps its cells unchanged.
		expect(t.shiftCell('id4', STACK_ID_HEADER)).toBe(pickupRowId);
		expect(t.logCell(pickupRowId, 'Circulator')).toBe('Casey Placeholder');
		expect(t.logCell(pickupRowId, 'Sheets')).toBeNull();
		expect(t.logCell(pickupRowId, 'Handoff location')).toBeNull();
		expect(t.logCell(pickupRowId, COLLECT_AT_HEADER)).toBe('300 Example St NE, Sunday morning');
		expect(t.logCell(pickupRowId, 'Notes')).toBe('Volunteer asked for pickup (2025-12-05)');
		expect(t.logCell(pickupRowId, FOR_SHIFT_HEADER)).toBe('id4');
	});

	test('count-only report with one hand-typed open row: writes no Stack ID and creates no stack', async () => {
		const t = await setupGroup({
			caseyRows: [
				{
					ID: 'S0052',
					Status: 'Out',
					Circulator: 'Casey Placeholder',
					Sheets: 5,
					'Delivered on': 45994,
					'Who delivers': 'Avery Example'
				}
			]
		});

		await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'went', { went: 'yes' }, { now: FRI, writer: t.g.writer });
		await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'count', { signatures: 14 }, { now: FRI, writer: t.g.writer });

		expect(await t.scoped.select(schema.sheet_stack)).toEqual([]);
		expect(t.shiftCell('id4', STACK_ID_HEADER)).toBeNull();
		const [booking] = await t.scoped.select(schema.booking, eq(schema.booking.source_key, CASEY_THU));
		expect(booking.stack_sheet_id).toBeNull();
		expect(await t.logWrites()).toEqual([]);
	});

	test('releasing a pickup-created row clears the app-written Shifts Stack ID and removes the empty stack on keep (never clearing a typed Stack ID)', async () => {
		// Part 1: pickup then keep clears Shifts Stack ID and closes/removes the empty stack.
		{
			const t = await setupGroup({ caseyRows: [] });
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'went', { went: 'yes' }, { now: FRI, writer: t.g.writer });
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'count', { signatures: 14 }, { now: FRI, writer: t.g.writer });
			await saveWayBack(
				t.db,
				t.orgId,
				BY_CASEY,
				CASEY_THU,
				{ how: 'pickup', where: '300 Example St NE', when: 'Sunday morning', whoKey: null, laterBooking: null },
				{ now: FRI, writer: t.g.writer }
			);
			const [created] = await t.logWrites();
			const id = created.sheet_id;
			expect(t.shiftCell('id4', STACK_ID_HEADER)).toBe(id);

			const kept = await saveWayBack(
				t.db,
				t.orgId,
				BY_CASEY,
				CASEY_THU,
				{ how: 'keep', where: null, when: null, whoKey: null, laterBooking: CASEY_SAT },
				{ now: secs(10), writer: t.g.writer }
			);
			expect(kept).toMatchObject({ ok: true });
			expect(t.logCell(id, 'Circulator')).toBe('');
			expect(t.shiftCell('id4', STACK_ID_HEADER)).toBe('');
			const [booking] = await t.scoped.select(schema.booking, eq(schema.booking.source_key, CASEY_THU));
			expect(booking.stack_sheet_id).toBeNull();
			const openStacks = (await t.scoped.select(schema.sheet_stack, eq(schema.sheet_stack.person_key, CASEY))).filter((s) => !s.closed_at);
			expect(openStacks).toEqual([]);
		}

		// Part 2: a typed Shifts Stack ID is never cleared when the pickup row is released.
		{
			const t = await setupGroup({ caseyRows: [] });
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'went', { went: 'yes' }, { now: FRI, writer: t.g.writer });
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'count', { signatures: 14 }, { now: FRI, writer: t.g.writer });
			await saveWayBack(
				t.db,
				t.orgId,
				BY_CASEY,
				CASEY_THU,
				{ how: 'pickup', where: '300 Example St NE', when: null, whoKey: null, laterBooking: null },
				{ now: FRI, writer: t.g.writer }
			);
			const [created] = await t.logWrites();
			const id = created.sheet_id;
			// Organizer types a different Stack ID on Shifts and a read sees it.
			t.setShiftCell('id4', STACK_ID_HEADER, 'S0099');
			expect(await t.readAt(secs(5))).toEqual({ ok: true });

			const kept = await saveWayBack(
				t.db,
				t.orgId,
				BY_CASEY,
				CASEY_THU,
				{ how: 'keep', where: null, when: null, whoKey: null, laterBooking: CASEY_SAT },
				{ now: secs(10), writer: t.g.writer }
			);
			expect(kept).toMatchObject({ ok: true });
			expect(t.logCell(id, 'Circulator')).toBe('');
			expect(t.shiftCell('id4', STACK_ID_HEADER)).toBe('S0099');
		}
	});

	test('Undo of a pickup report clears the app-created Sheet log row, clears Shifts Stack ID, and leaves no open stack (never clearing a typed row)', async () => {
		// Part 1: sendReport pickup -> Undo clears row and Shifts Stack ID.
		{
			const t = await setupGroup({ caseyRows: [] });
			const sent = await sendReport(t.db, await t.group(), CASEY, CASEY_THU, PICKUP_SEND, FRI, { writer: t.g.writer });
			expect(sent).toEqual({ ok: true, next: 'thanks' });
			const [created] = await t.logWrites();
			const id = created.sheet_id;
			expect(t.shiftCell('id4', STACK_ID_HEADER)).toBe(id);

			const [repLine] = await t.scoped.select(schema.change, eq(schema.change.table_name, 'shift_report'));
			const undone = await undoWithSheetLog(t.db, t.orgId, repLine.id, DANA);
			expect(undone).toMatchObject({ ok: true });
			await t.drain(secs(10));

			expect(t.logCell(id, 'Circulator')).toBe('');
			expect(t.logCell(id, COLLECT_AT_HEADER)).toBe('');
			expect(t.logCell(id, 'Notes')).toBe('');
			expect(t.logCell(id, FOR_SHIFT_HEADER)).toBe('');
			expect(t.shiftCell('id4', STACK_ID_HEADER)).toBe('');
			const [booking] = await t.scoped.select(schema.booking, eq(schema.booking.source_key, CASEY_THU));
			expect(booking.stack_sheet_id).toBeNull();
			expect(await t.scoped.select(schema.sheet_stack, eq(schema.sheet_stack.person_key, CASEY))).toEqual([]);
		}

		// Part 2: step-by-step report pickup -> Undo clears row, Shifts Stack ID, and removes the empty stack.
		{
			const t = await setupGroup({ caseyRows: [] });
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'went', { went: 'yes' }, { now: FRI, writer: t.g.writer });
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'count', { signatures: 14 }, { now: FRI, writer: t.g.writer });
			await saveWayBack(
				t.db,
				t.orgId,
				BY_CASEY,
				CASEY_THU,
				{ how: 'pickup', where: '300 Example St NE', when: 'Sunday morning', whoKey: null, laterBooking: null },
				{ now: FRI, writer: t.g.writer }
			);
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'place', {}, { now: secs(2), writer: t.g.writer });
			const [created] = await t.logWrites();
			const id = created.sheet_id;
			expect(t.shiftCell('id4', STACK_ID_HEADER)).toBe(id);

			const [repLine] = await t.scoped.select(schema.change, eq(schema.change.table_name, 'shift_report'));
			const undone = await undoWithSheetLog(t.db, t.orgId, repLine.id, DANA);
			expect(undone).toMatchObject({ ok: true });
			await t.drain(secs(10));

			expect(t.logCell(id, 'Circulator')).toBe('');
			expect(t.shiftCell('id4', STACK_ID_HEADER)).toBe('');
			const openStacks = (await t.scoped.select(schema.sheet_stack, eq(schema.sheet_stack.person_key, CASEY))).filter((s) => !s.closed_at);
			expect(openStacks).toEqual([]);
		}

		// Part 3: sendReport pickup -> organizer types into row -> Undo keeps row and Shifts Stack ID intact.
		{
			const t = await setupGroup({ caseyRows: [] });
			await sendReport(t.db, await t.group(), CASEY, CASEY_THU, PICKUP_SEND, FRI, { writer: t.g.writer });
			const [created] = await t.logWrites();
			const id = created.sheet_id;
			t.setLogCell(id, WHO_COLLECTS_HEADER, 'Alex Sample');
			expect(await t.readAt(secs(5))).toEqual({ ok: true });

			const [repLine] = await t.scoped.select(schema.change, eq(schema.change.table_name, 'shift_report'));
			const undone = await undoWithSheetLog(t.db, t.orgId, repLine.id, DANA);
			expect(undone).toEqual({ ok: true, words: KEPT_WORDS });
			await t.drain(secs(10));

			expect(t.logCell(id, 'Circulator')).toBe('Casey Placeholder');
			expect(t.logCell(id, WHO_COLLECTS_HEADER)).toBe('Alex Sample');
			expect(t.shiftCell('id4', STACK_ID_HEADER)).toBe(id);
		}
	});

	test('closed stack whose Sheet log row is still open: pickup links to that row with no duplicate row; two open rows keep the Updates item', async () => {
		// Part 1: closed stack still holding an open Sheet log row -> pickup links to it, no new row.
		{
			const t = await setupGroup({ caseyRows: [{ ID: 'S0070' }] });
			await saveSheetPlan(
				t.db,
				t.orgId,
				DANA,
				[CASEY_SAT],
				{ has: 'dropoff', sheets: 40, deliverTo: '300 Example St NE', wantBy: null, pickupAt: null },
				{ now: FRI, writer: t.g.writer }
			);
			await markAssigned(t.db, t.orgId, DANA, CASEY_SAT, { kind: 'spot', who: SPOT, day: '2025-12-03' }, { now: FRI, writer: t.g.writer });
			// Close the stack (e.g. a zero-signature report or retriever press) while S0070 stays open on Sheet log.
			await t.scoped.update(schema.sheet_stack, { closed_at: secs(2) }, eq(schema.sheet_stack.person_key, CASEY));
			expect(await t.readAt(secs(5))).toEqual({ ok: true });
			const rowsBefore = t.g.wb[LOG].length;

			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'went', { went: 'yes' }, { now: secs(10), writer: t.g.writer });
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'count', { signatures: 14 }, { now: secs(10), writer: t.g.writer });
			const res = await saveWayBack(
				t.db,
				t.orgId,
				BY_CASEY,
				CASEY_THU,
				{ how: 'pickup', where: '300 Example St NE', when: 'Sunday morning', whoKey: null, laterBooking: null },
				{ now: secs(10), writer: t.g.writer }
			);
			expect(res).toMatchObject({ ok: true });

			expect(t.g.wb[LOG].length).toBe(rowsBefore);
			expect(t.shiftCell('id4', STACK_ID_HEADER)).toBe('S0070');
			expect(t.logCell('S0070', COLLECT_AT_HEADER)).toBe('300 Example St NE, Sunday morning');
			expect(t.logCell('S0070', 'Notes')).toBe('Volunteer asked for pickup (2025-12-05)');
			// Linking a new pickup to the person's own closed stack reopens it while Collected on is blank.
			const [reopened] = await t.scoped.select(schema.sheet_stack, eq(schema.sheet_stack.sheet_log_id, 'S0070'));
			expect(reopened.closed_at).toBeNull();
		}

		// Part 2: closed stack's open row plus a second open row -> write nothing new, keep Updates item.
		{
			const t = await setupGroup({
				caseyRows: [
					{ ID: 'S0070', Status: 'Out', Circulator: 'Casey Placeholder', Sheets: 5, 'Delivered on': 45993, 'Who delivers': 'Avery Example' },
					{ ID: 'S0071', Status: 'Out', Circulator: 'Casey Placeholder', Sheets: 4, 'Delivered on': 45994, 'Who delivers': 'Blake Sample' }
				]
			});
			await t.scoped.insert(schema.sheet_stack, {
				person_key: CASEY,
				sheet_log_id: 'S0070',
				sheets: 5,
				opened_at: FRI,
				closed_at: secs(2)
			});
			const rowsBefore = t.g.wb[LOG].length;

			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'went', { went: 'yes' }, { now: secs(10), writer: t.g.writer });
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'count', { signatures: 14 }, { now: secs(10), writer: t.g.writer });
			const res = await saveWayBack(
				t.db,
				t.orgId,
				BY_CASEY,
				CASEY_THU,
				{ how: 'pickup', where: '300 Example St NE', when: 'Sunday morning', whoKey: null, laterBooking: null },
				{ now: secs(10), writer: t.g.writer }
			);
			expect(res).toMatchObject({ ok: true });

			expect(await t.logWrites()).toEqual([]);
			expect(t.g.wb[LOG].length).toBe(rowsBefore);
			expect(t.shiftCell('id4', STACK_ID_HEADER)).toBeNull();
			const slNeeds = await sheetLogNeeds(t.db, await t.group(), secs(10));
			const item = slNeeds.find((i) => i.id === `sheetlog-pickup:${CASEY_THU}`);
			expect(item).toBeDefined();
			expect(item!.words).toContain('2 open rows');
		}
	});

	test("second shift changing way back or being undone never wipes another shift's pickup request", async () => {
		/** Saturday afternoon in New York (2025-12-06), after both Casey's Thu and Sat shifts. */
		const SAT_AFTER = new Date('2025-12-06T20:00:00Z');
		const satSecs = (n: number) => new Date(SAT_AFTER.getTime() + n * 1000);

		// Part 1: Saturday creates row R, Thursday links to R, then Thursday changes to handover with a typed name -> the newest answer wins for the row (2026-12-12).
		{
			const t = await setupGroup({ caseyRows: [] });
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_SAT, 'went', { went: 'yes' }, { now: SAT_AFTER, writer: t.g.writer });
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_SAT, 'count', { signatures: 12 }, { now: SAT_AFTER, writer: t.g.writer });
			await saveWayBack(
				t.db,
				t.orgId,
				BY_CASEY,
				CASEY_SAT,
				{ how: 'pickup', where: '300 Example St NE', when: 'Sunday morning', whoKey: null, laterBooking: null },
				{ now: SAT_AFTER, writer: t.g.writer }
			);
			const [created] = await t.logWrites();
			const id = created.sheet_id;
			expect(t.shiftCell('id8', STACK_ID_HEADER)).toBe(id);

			// Thursday reported late, also asks for pickup -> links to R.
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'went', { went: 'yes' }, { now: satSecs(10), writer: t.g.writer });
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'count', { signatures: 14 }, { now: satSecs(10), writer: t.g.writer });
			await saveWayBack(
				t.db,
				t.orgId,
				BY_CASEY,
				CASEY_THU,
				{ how: 'pickup', where: '400 Other St NE', when: 'Monday evening', whoKey: null, laterBooking: null },
				{ now: satSecs(10), writer: t.g.writer }
			);
			expect(t.shiftCell('id4', STACK_ID_HEADER)).toBe(id);
			expect(t.logCell(id, COLLECT_AT_HEADER)).toBe('400 Other St NE, Monday evening');

			// Thursday changes its way back to a handover with a typed name.
			const changed = await saveWayBack(
				t.db,
				t.orgId,
				BY_CASEY,
				CASEY_THU,
				{ how: 'handover', where: 'Pat Friend', when: null, whoKey: null, laterBooking: null },
				{ now: satSecs(20), writer: t.g.writer }
			);
			expect(changed).toMatchObject({ ok: true });

			// The handover to Pat Friend is the newest answer, so it wins for row R: Collect at clears, Notes names Pat,
			// and both shifts stay on the row (one stack, one way back).
			expect(t.logCell(id, 'Circulator')).toBe('Casey Placeholder');
			expect(t.logCell(id, COLLECT_AT_HEADER)).toBe('');
			expect(t.logCell(id, 'Notes')).toBe('Volunteer will hand sheets to Pat Friend (2025-12-06). Earlier pickup request no longer needed.');
			expect(t.logCell(id, FOR_SHIFT_HEADER)).toBe('id8');
			expect(t.shiftCell('id8', STACK_ID_HEADER)).toBe(id);
			expect(t.shiftCell('id4', STACK_ID_HEADER)).toBe(id);
			const [thuBooking] = await t.scoped.select(schema.booking, eq(schema.booking.source_key, CASEY_THU));
			expect(thuBooking.stack_sheet_id).toBe(id);
			const satPlans = await t.scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, CASEY_SAT));
			expect(satPlans).toHaveLength(1);
			const openStacks = (await t.scoped.select(schema.sheet_stack, eq(schema.sheet_stack.person_key, CASEY))).filter((s) => !s.closed_at);
			expect(openStacks).toHaveLength(1);
			expect(openStacks[0].sheet_log_id).toBe(id);
		}

		// Part 2a: Saturday creates row R, Thursday links via sendReport, then Undo Thursday -> Saturday's pickup survives.
		{
			const t = await setupGroup({ caseyRows: [] });
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_SAT, 'went', { went: 'yes' }, { now: SAT_AFTER, writer: t.g.writer });
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_SAT, 'count', { signatures: 12 }, { now: SAT_AFTER, writer: t.g.writer });
			await saveWayBack(
				t.db,
				t.orgId,
				BY_CASEY,
				CASEY_SAT,
				{ how: 'pickup', where: '300 Example St NE', when: 'Sunday morning', whoKey: null, laterBooking: null },
				{ now: SAT_AFTER, writer: t.g.writer }
			);
			const [created] = await t.logWrites();
			const id = created.sheet_id;

			const sent = await sendReport(t.db, await t.group(), CASEY, CASEY_THU, PICKUP_SEND, satSecs(10), { writer: t.g.writer });
			expect(sent).toEqual({ ok: true, next: 'thanks' });
			expect(t.shiftCell('id4', STACK_ID_HEADER)).toBe(id);
			expect(t.logCell(id, COLLECT_AT_HEADER)).toBe('300 Example St NE, 20002');

			const [thuReport] = await t.scoped.select(schema.shift_report, eq(schema.shift_report.booking_key, CASEY_THU));
			const [thuRepLine] = await t.scoped.select(schema.change, eq(schema.change.record_key, thuReport.id));
			const undone = await undoWithSheetLog(t.db, t.orgId, thuRepLine.id, DANA);
			expect(undone).toMatchObject({ ok: true });
			await t.drain(satSecs(20));

			expect(t.logCell(id, 'Circulator')).toBe('Casey Placeholder');
			expect(t.logCell(id, COLLECT_AT_HEADER)).toBe('300 Example St NE, Sunday morning');
			expect(t.logCell(id, 'Notes')).toBe('Volunteer asked for pickup (2025-12-06)');
			expect(t.logCell(id, FOR_SHIFT_HEADER)).toBe('id8');
			expect(t.shiftCell('id8', STACK_ID_HEADER)).toBe(id);
			expect(t.shiftCell('id4', STACK_ID_HEADER)).toBe('');
			const [thuBooking] = await t.scoped.select(schema.booking, eq(schema.booking.source_key, CASEY_THU));
			expect(thuBooking.stack_sheet_id).toBeNull();
			const openStacks = (await t.scoped.select(schema.sheet_stack, eq(schema.sheet_stack.person_key, CASEY))).filter((s) => !s.closed_at);
			expect(openStacks).toHaveLength(1);
			expect(openStacks[0].sheet_log_id).toBe(id);
		}

		// Part 2b: Thursday creates row R via sendReport, Saturday links to R, then Undo Thursday -> Saturday's pickup survives.
		{
			const t = await setupGroup({ caseyRows: [] });
			const sent = await sendReport(t.db, await t.group(), CASEY, CASEY_THU, PICKUP_SEND, SAT_AFTER, { writer: t.g.writer });
			expect(sent).toEqual({ ok: true, next: 'thanks' });
			const [created] = await t.logWrites();
			const id = created.sheet_id;
			expect(t.shiftCell('id4', STACK_ID_HEADER)).toBe(id);

			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_SAT, 'went', { went: 'yes' }, { now: satSecs(10), writer: t.g.writer });
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_SAT, 'count', { signatures: 12 }, { now: satSecs(10), writer: t.g.writer });
			await saveWayBack(
				t.db,
				t.orgId,
				BY_CASEY,
				CASEY_SAT,
				{ how: 'pickup', where: '500 Oak Ave NE', when: 'Tuesday noon', whoKey: null, laterBooking: null },
				{ now: satSecs(10), writer: t.g.writer }
			);
			expect(t.shiftCell('id8', STACK_ID_HEADER)).toBe(id);

			const [thuReport] = await t.scoped.select(schema.shift_report, eq(schema.shift_report.booking_key, CASEY_THU));
			const [thuRepLine] = await t.scoped.select(schema.change, eq(schema.change.record_key, thuReport.id));
			const undone = await undoWithSheetLog(t.db, t.orgId, thuRepLine.id, DANA);
			expect(undone).toMatchObject({ ok: true });
			await t.drain(satSecs(20));

			expect(t.logCell(id, 'Circulator')).toBe('Casey Placeholder');
			expect(t.logCell(id, COLLECT_AT_HEADER)).toBe('500 Oak Ave NE, Tuesday noon');
			expect(t.logCell(id, 'Notes')).toBe('Volunteer asked for pickup (2025-12-06)');
			expect(t.logCell(id, FOR_SHIFT_HEADER)).toBe('id8');
			expect(t.shiftCell('id8', STACK_ID_HEADER)).toBe(id);
			expect(t.shiftCell('id4', STACK_ID_HEADER)).toBe('');
			const [thuBooking] = await t.scoped.select(schema.booking, eq(schema.booking.source_key, CASEY_THU));
			expect(thuBooking.stack_sheet_id).toBeNull();
			const openStacks = (await t.scoped.select(schema.sheet_stack, eq(schema.sheet_stack.person_key, CASEY))).filter((s) => !s.closed_at);
			expect(openStacks).toHaveLength(1);
			expect(openStacks[0].sheet_log_id).toBe(id);
		}
	});

	test("open Sheet log row held by another person's stack is skipped instead of crashing on unique constraint", async () => {
		const t = await setupGroup({
			caseyRows: [
				{
					ID: 'S0080',
					Status: 'Out',
					Circulator: 'Casey Placeholder',
					Sheets: 5,
					'Delivered on': 45994,
					'Who delivers': 'Avery Example'
				}
			]
		});
		// Another person's stack still holds S0080 (e.g. organizer retyped Circulator in the workbook).
		await t.scoped.insert(schema.sheet_stack, {
			person_key: 'email:avery@example.org',
			sheet_log_id: 'S0080',
			sheets: 5,
			opened_at: FRI,
			closed_at: secs(2)
		});
		const rowsBefore = t.g.wb[LOG].length;

		await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'went', { went: 'yes' }, { now: secs(10), writer: t.g.writer });
		await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'count', { signatures: 14 }, { now: secs(10), writer: t.g.writer });
		const res = await saveWayBack(
			t.db,
			t.orgId,
			BY_CASEY,
			CASEY_THU,
			{ how: 'pickup', where: '300 Example St NE', when: 'Sunday morning', whoKey: null, laterBooking: null },
			{ now: secs(10), writer: t.g.writer }
		);
		expect(res).toMatchObject({ ok: true });

		// S0080 stays with Avery's stack and untouched; Casey gets a new pickup row with no duplicate stack.
		const holders = await t.scoped.select(schema.sheet_stack, eq(schema.sheet_stack.sheet_log_id, 'S0080'));
		expect(holders).toHaveLength(1);
		expect(holders[0].person_key).toBe('email:avery@example.org');
		expect(t.logCell('S0080', COLLECT_AT_HEADER)).toBeNull();

		expect(t.g.wb[LOG].length).toBe(rowsBefore + 1);
		const newId = String(t.shiftCell('id4', STACK_ID_HEADER));
		expect(newId).toBeTruthy();
		expect(newId).not.toBe('S0080');
		expect(t.logCell(newId, 'Circulator')).toBe('Casey Placeholder');
		expect(t.logCell(newId, COLLECT_AT_HEADER)).toBe('300 Example St NE, Sunday morning');
	});

	test('sendReport pickup changed to keep still allows Undo of the original pickup report', async () => {
		const t = await setupGroup({ caseyRows: [] });
		const sent = await sendReport(t.db, await t.group(), CASEY, CASEY_THU, PICKUP_SEND, FRI, { writer: t.g.writer });
		expect(sent).toEqual({ ok: true, next: 'thanks' });
		const [created] = await t.logWrites();
		const id = created.sheet_id;
		expect(t.shiftCell('id4', STACK_ID_HEADER)).toBe(id);

		const kept = await saveWayBack(
			t.db,
			t.orgId,
			BY_CASEY,
			CASEY_THU,
			{ how: 'keep', where: null, when: null, whoKey: null, laterBooking: CASEY_SAT },
			{ now: secs(10), writer: t.g.writer }
		);
		expect(kept).toMatchObject({ ok: true });
		expect(t.logCell(id, 'Circulator')).toBe('');
		expect(t.shiftCell('id4', STACK_ID_HEADER)).toBe('');

		const [repLine] = await t.scoped.select(schema.change, eq(schema.change.table_name, 'shift_report'));
		const undone = await undoWithSheetLog(t.db, t.orgId, repLine.id, DANA);
		expect(undone).toMatchObject({ ok: true });
		await t.drain(secs(20));

		expect(await t.scoped.select(schema.shift_report, eq(schema.shift_report.booking_key, CASEY_THU))).toEqual([]);
		expect(await t.scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, CASEY_THU))).toEqual([]);
		expect(await t.scoped.select(schema.sheet_stack, eq(schema.sheet_stack.person_key, CASEY))).toEqual([]);
	});

	test('closed pickup stack stays closed after re-saving way back, nameCollector, and Undo (Collected on filled, and retriever press), and a later count does not join it', async () => {
		const SAT_AFTER = new Date('2025-12-06T20:00:00Z');
		const satSecs = (n: number) => new Date(SAT_AFTER.getTime() + n * 1000);
		const FRI_SHIFT: Record<string, Cell> = {
			Date: 45996,
			Start: '7am',
			End: '8am',
			Time: '=TIME',
			Location: 'Test Plaza',
			Spots: '=SPOTS(1)',
			Volunteer: 'Casey Placeholder',
			Status: 'Confirmed with sheets',
			ID: 'id9'
		};

		// Part 1: Closed by Collected on filled in the workbook (checkStackLinks).
		{
			const t = await setupGroup({ caseyRows: [], extraShifts: [FRI_SHIFT] });
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'went', { went: 'yes' }, { now: SAT_AFTER, writer: t.g.writer });
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'count', { signatures: 14 }, { now: SAT_AFTER, writer: t.g.writer });
			await saveWayBack(
				t.db,
				t.orgId,
				BY_CASEY,
				CASEY_THU,
				{ how: 'pickup', where: '300 Example St NE', when: 'Sunday morning', whoKey: null, laterBooking: null },
				{ now: SAT_AFTER, writer: t.g.writer }
			);
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'place', {}, { now: satSecs(1), writer: t.g.writer });
			const [created] = await t.logWrites();
			const id = created.sheet_id;

			// Second shift links to the same pickup row via stack_sheet_id (no sheet_plan).
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_FRI, 'went', { went: 'yes' }, { now: satSecs(2), writer: t.g.writer });
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_FRI, 'count', { signatures: 11 }, { now: satSecs(2), writer: t.g.writer });
			await saveWayBack(
				t.db,
				t.orgId,
				BY_CASEY,
				CASEY_FRI,
				{ how: 'pickup', where: '300 Example St NE', when: 'Sunday afternoon', whoKey: null, laterBooking: null },
				{ now: satSecs(2), writer: t.g.writer }
			);
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_FRI, 'place', {}, { now: satSecs(3), writer: t.g.writer });
			expect(t.shiftCell('id9', STACK_ID_HEADER)).toBe(id);

			// Workbook fills Collected on; read (after flush's wall-clock written_at) closes the stack via checkStackLinks.
			t.setLogCell(id, COLLECTED_HEADER, 45997);
			expect(await t.readAt(new Date(Date.now() + 1000))).toEqual({ ok: true });
			const stackOf = async () => (await t.scoped.select(schema.sheet_stack, eq(schema.sheet_stack.sheet_log_id, id)))[0];
			expect((await stackOf()).closed_at).not.toBeNull();

			// Re-save the way back on the linked booking -> stack must stay closed.
			await saveWayBack(
				t.db,
				t.orgId,
				BY_CASEY,
				CASEY_FRI,
				{ how: 'pickup', where: '300 Example St NE', when: 'Monday morning', whoKey: null, laterBooking: null },
				{ now: satSecs(15), writer: t.g.writer }
			);
			expect((await stackOf()).closed_at).not.toBeNull();

			// Call nameCollector -> stack must stay closed.
			await nameCollector(
				t.db,
				t.orgId,
				DANA,
				CASEY_THU,
				{ who: 'Alex Sample', whoKind: 'name', where: null, day: null, when: null },
				{ now: satSecs(16), writer: t.g.writer }
			);
			expect((await stackOf()).closed_at).not.toBeNull();

			// Undo the stack_sheet_id-linked booking -> stack must stay closed.
			const [friRep] = await t.scoped.select(schema.shift_report, eq(schema.shift_report.booking_key, CASEY_FRI));
			const [friLine] = await t.scoped.select(schema.change, eq(schema.change.record_key, friRep.id));
			expect(await undoWithSheetLog(t.db, t.orgId, friLine.id, DANA)).toMatchObject({ ok: true });
			await t.drain(satSecs(20));
			expect((await stackOf()).closed_at).not.toBeNull();
			expect(t.shiftCell('id9', STACK_ID_HEADER)).toBe(id);

			// Undo the plan booking -> stack must still stay closed.
			const [thuRep] = await t.scoped.select(schema.shift_report, eq(schema.shift_report.booking_key, CASEY_THU));
			const [thuLine] = await t.scoped.select(schema.change, eq(schema.change.record_key, thuRep.id));
			expect(await undoWithSheetLog(t.db, t.orgId, thuLine.id, DANA)).toMatchObject({ ok: true });
			await t.drain(satSecs(25));
			expect((await stackOf()).closed_at).not.toBeNull();

			// Later count on Saturday must NOT join the collected row.
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_SAT, 'went', { went: 'yes' }, { now: satSecs(30), writer: t.g.writer });
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_SAT, 'count', { signatures: 9 }, { now: satSecs(30), writer: t.g.writer });
			expect(t.shiftCell('id8', STACK_ID_HEADER)).toBeNull();
			const [satBooking] = await t.scoped.select(schema.booking, eq(schema.booking.source_key, CASEY_SAT));
			expect(satBooking.stack_sheet_id).toBeNull();
		}

		// Part 2: Closed by a retriever press (saveAfter -> takeReceipt), while Collected on is still blank.
		{
			const t = await setupGroup({ caseyRows: [], extraShifts: [FRI_SHIFT] });
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'went', { went: 'yes' }, { now: SAT_AFTER, writer: t.g.writer });
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'count', { signatures: 14 }, { now: SAT_AFTER, writer: t.g.writer });
			await saveWayBack(
				t.db,
				t.orgId,
				BY_CASEY,
				CASEY_THU,
				{ how: 'pickup', where: '300 Example St NE', when: 'Sunday morning', whoKey: null, laterBooking: null },
				{ now: SAT_AFTER, writer: t.g.writer }
			);
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'place', {}, { now: satSecs(1), writer: t.g.writer });
			const [created] = await t.logWrites();
			const id = created.sheet_id;
			const [thuPlan] = await t.scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, CASEY_THU));
			const stackId = thuPlan.stack_id!;

			// Second shift links to the same pickup row via stack_sheet_id (no sheet_plan).
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_FRI, 'went', { went: 'yes' }, { now: satSecs(2), writer: t.g.writer });
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_FRI, 'count', { signatures: 11 }, { now: satSecs(2), writer: t.g.writer });
			await saveWayBack(
				t.db,
				t.orgId,
				BY_CASEY,
				CASEY_FRI,
				{ how: 'pickup', where: '300 Example St NE', when: 'Sunday afternoon', whoKey: null, laterBooking: null },
				{ now: satSecs(2), writer: t.g.writer }
			);
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_FRI, 'place', {}, { now: satSecs(3), writer: t.g.writer });

			// Retriever press on CASEY_THU closes the stack while Collected on remains blank.
			const [thuBooking] = await t.scoped.select(schema.booking, eq(schema.booking.source_key, CASEY_THU));
			await saveAfter(
				t.db,
				t.orgId,
				DANA,
				thuBooking.shift_key,
				[{ bookingKey: CASEY_THU, attendance: 'showed', plusOne: false, signatures: 14, sheets: 'handed', dropWhere: null }],
				null
			);
			const stackOf = async () => (await t.scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, stackId)))[0];
			expect((await stackOf()).closed_at).not.toBeNull();

			// Re-save the way back on CASEY_FRI (not locked -> calls syncStack) -> stack must stay closed.
			expect(
				await saveWayBack(
					t.db,
					t.orgId,
					BY_CASEY,
					CASEY_FRI,
					{ how: 'pickup', where: '300 Example St NE', when: 'Monday morning', whoKey: null, laterBooking: null },
					{ now: satSecs(15), writer: t.g.writer }
				)
			).toMatchObject({ ok: true });
			expect((await stackOf()).closed_at).not.toBeNull();

			// Attach a pickup-only plan for CASEY_FRI on the closed stack so nameCollector runs syncStack on it -> stack must stay closed.
			const [friBooking] = await t.scoped.select(schema.booking, eq(schema.booking.source_key, CASEY_FRI));
			await t.scoped.insert(schema.sheet_plan, {
				booking_key: CASEY_FRI,
				person_key: CASEY,
				shift_key: friBooking.shift_key,
				has: null,
				sheets: null,
				stack_id: stackId,
				return_how: 'pickup',
				return_where: '300 Example St NE',
				return_answered_at: satSecs(2),
				answered_at: satSecs(2),
				answered_by: BY_CASEY
			});
			expect(
				await nameCollector(
					t.db,
					t.orgId,
					DANA,
					CASEY_FRI,
					{ who: 'Alex Sample', whoKind: 'name', where: null, day: null, when: null },
					{ now: satSecs(16), writer: t.g.writer }
				)
			).toMatchObject({ ok: true });
			expect((await stackOf()).closed_at).not.toBeNull();

			// Undo CASEY_FRI's report -> stack must stay closed.
			const [friRep] = await t.scoped.select(schema.shift_report, eq(schema.shift_report.booking_key, CASEY_FRI));
			const [friLine] = await t.scoped.select(schema.change, eq(schema.change.record_key, friRep.id));
			expect(await undoWithSheetLog(t.db, t.orgId, friLine.id, DANA)).toMatchObject({ ok: true });
			await t.drain(satSecs(20));
			expect((await stackOf()).closed_at).not.toBeNull();

			// Later count on Saturday must NOT join the closed stack's row.
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_SAT, 'went', { went: 'yes' }, { now: satSecs(30), writer: t.g.writer });
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_SAT, 'count', { signatures: 9 }, { now: satSecs(30), writer: t.g.writer });
			expect(t.shiftCell('id8', STACK_ID_HEADER)).toBeNull();
			const [satBooking] = await t.scoped.select(schema.booking, eq(schema.booking.source_key, CASEY_SAT));
			expect(satBooking.stack_sheet_id).toBeNull();
		}
	});

	test('count-only report with no way back stays linked to an open pickup-only stack instead of being cleared in the same save', async () => {
		const SAT_AFTER = new Date('2025-12-06T20:00:00Z');
		const satSecs = (n: number) => new Date(SAT_AFTER.getTime() + n * 1000);
		const t = await setupGroup({ caseyRows: [] });

		// Saturday asks for pickup, opening one pickup-only stack on row id.
		await saveReport(t.db, t.orgId, BY_CASEY, CASEY_SAT, 'went', { went: 'yes' }, { now: SAT_AFTER, writer: t.g.writer });
		await saveReport(t.db, t.orgId, BY_CASEY, CASEY_SAT, 'count', { signatures: 12 }, { now: SAT_AFTER, writer: t.g.writer });
		await saveWayBack(
			t.db,
			t.orgId,
			BY_CASEY,
			CASEY_SAT,
			{ how: 'pickup', where: '300 Example St NE', when: 'Sunday morning', whoKey: null, laterBooking: null },
			{ now: SAT_AFTER, writer: t.g.writer }
		);
		const [created] = await t.logWrites();
		const id = created.sheet_id;
		expect(t.shiftCell('id8', STACK_ID_HEADER)).toBe(id);

		// Thursday reports a count with no way back answered yet -> links to Saturday's row and stays linked.
		await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'went', { went: 'yes' }, { now: satSecs(10), writer: t.g.writer });
		await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'count', { signatures: 14 }, { now: satSecs(10), writer: t.g.writer });

		expect(t.shiftCell('id4', STACK_ID_HEADER)).toBe(id);
		const [thuAfterCount] = await t.scoped.select(schema.booking, eq(schema.booking.source_key, CASEY_THU));
		expect(thuAfterCount.stack_sheet_id).toBe(id);
		const id4StackWrites = (await t.scoped.select(schema.sheet_write)).filter(
			(w) => w.tab === 'Shifts' && w.sheet_id === 'id4' && STACK_ID_HEADER in w.cells
		);
		expect(id4StackWrites.map((w) => w.cells[STACK_ID_HEADER])).toEqual([id]);

		// Once Thursday answers a handover to a typed name, that newest answer wins for the row and Thursday stays linked (2026-12-12).
		expect(
			await saveWayBack(
				t.db,
				t.orgId,
				BY_CASEY,
				CASEY_THU,
				{ how: 'handover', where: 'Pat Friend', when: null, whoKey: null, laterBooking: null },
				{ now: satSecs(20), writer: t.g.writer }
			)
		).toMatchObject({ ok: true });
		expect(t.shiftCell('id4', STACK_ID_HEADER)).toBe(id);
		const [thuAfterHandover] = await t.scoped.select(schema.booking, eq(schema.booking.source_key, CASEY_THU));
		expect(thuAfterHandover.stack_sheet_id).toBe(id);
		expect(t.shiftCell('id8', STACK_ID_HEADER)).toBe(id);
		expect(t.logCell(id, COLLECT_AT_HEADER)).toBe('');
	});

	test('Undo of pickup stack creator keeps surviving pickup tracked with no synthetic plan, so later Undo reverses cleanly and later plans do not reuse it', async () => {
		const SAT_AFTER = new Date('2025-12-06T20:00:00Z');
		const satSecs = (n: number) => new Date(SAT_AFTER.getTime() + n * 1000);
		const FRI_SHIFT: Record<string, Cell> = {
			Date: 45996,
			Start: '7am',
			End: '8am',
			Time: '=TIME',
			Location: 'Test Plaza',
			Spots: '=SPOTS(1)',
			Volunteer: 'Casey Placeholder',
			Status: 'Confirmed with sheets',
			ID: 'id9'
		};

		// Part 1: Thursday creates row via sendReport, Saturday links via sendReport -> Undo Thu -> no plan created, stack tracked -> Undo Sat reverses all.
		{
			const t = await setupGroup({ caseyRows: [] });
			expect(await sendReport(t.db, await t.group(), CASEY, CASEY_THU, PICKUP_SEND, SAT_AFTER, { writer: t.g.writer })).toEqual({ ok: true, next: 'thanks' });
			const [created] = await t.logWrites();
			const id = created.sheet_id;

			expect(await sendReport(t.db, await t.group(), CASEY, CASEY_SAT, PICKUP_SEND, satSecs(10), { writer: t.g.writer })).toEqual({ ok: true, next: 'thanks' });
			expect(t.shiftCell('id8', STACK_ID_HEADER)).toBe(id);

			const [thuRep] = await t.scoped.select(schema.shift_report, eq(schema.shift_report.booking_key, CASEY_THU));
			const [thuLine] = await t.scoped.select(schema.change, eq(schema.change.record_key, thuRep.id));
			expect(await undoWithSheetLog(t.db, t.orgId, thuLine.id, DANA)).toMatchObject({ ok: true });
			await t.drain(satSecs(20));

			// Surviving pickup has no synthetic sheet_plan, and its replacement stack is tracked in change history.
			expect(await t.scoped.select(schema.sheet_plan, eq(schema.sheet_plan.person_key, CASEY))).toEqual([]);
			const stacksAfterThuUndo = await t.scoped.select(schema.sheet_stack, eq(schema.sheet_stack.person_key, CASEY));
			expect(stacksAfterThuUndo).toHaveLength(1);
			const keptStack = stacksAfterThuUndo[0];
			expect(keptStack.sheet_log_id).toBe(id);
			expect(keptStack.closed_at).toBeNull();
			const stackChanges = (await t.scoped.select(schema.change, eq(schema.change.record_key, keptStack.id))).filter((c) => !c.undoes);
			expect(stackChanges).toHaveLength(1);
			expect(stackChanges[0].table_name).toBe('sheet_stack');
			expect(t.logCell(id, FOR_SHIFT_HEADER)).toBe('id8');
			expect(t.shiftCell('id4', STACK_ID_HEADER)).toBe('');
			expect(t.shiftCell('id8', STACK_ID_HEADER)).toBe(id);

			// Now Undo Saturday's surviving report -> clears row, clears Stack ID, leaves no plan and no stack.
			const [satRep] = await t.scoped.select(schema.shift_report, eq(schema.shift_report.booking_key, CASEY_SAT));
			const [satLine] = await t.scoped.select(schema.change, eq(schema.change.record_key, satRep.id));
			expect(await undoWithSheetLog(t.db, t.orgId, satLine.id, DANA)).toMatchObject({ ok: true });
			await t.drain(satSecs(30));

			expect(t.logCell(id, 'Circulator')).toBe('');
			expect(t.logCell(id, COLLECT_AT_HEADER)).toBe('');
			expect(t.logCell(id, 'Notes')).toBe('');
			expect(t.logCell(id, FOR_SHIFT_HEADER)).toBe('');
			expect(t.shiftCell('id8', STACK_ID_HEADER)).toBe('');
			const [satBooking] = await t.scoped.select(schema.booking, eq(schema.booking.source_key, CASEY_SAT));
			expect(satBooking.stack_sheet_id).toBeNull();
			expect(await t.scoped.select(schema.sheet_plan, eq(schema.sheet_plan.person_key, CASEY))).toEqual([]);
			expect(await t.scoped.select(schema.sheet_stack, eq(schema.sheet_stack.person_key, CASEY))).toEqual([]);
		}

		// Part 2: Thursday via sendReport, Saturday via step-by-step report -> Undo Thu -> later saveSheetPlan does not reuse keptStack -> Undo Sat clears row/Stack ID and keptStack's change is undoable.
		{
			const t = await setupGroup({ caseyRows: [], extraShifts: [FRI_SHIFT] });
			expect(await sendReport(t.db, await t.group(), CASEY, CASEY_THU, PICKUP_SEND, SAT_AFTER, { writer: t.g.writer })).toEqual({ ok: true, next: 'thanks' });
			const [created] = await t.logWrites();
			const id = created.sheet_id;

			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_SAT, 'went', { went: 'yes' }, { now: satSecs(10), writer: t.g.writer });
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_SAT, 'count', { signatures: 12 }, { now: satSecs(10), writer: t.g.writer });
			await saveWayBack(
				t.db,
				t.orgId,
				BY_CASEY,
				CASEY_SAT,
				{ how: 'pickup', where: '500 Oak Ave NE', when: 'Tuesday noon', whoKey: null, laterBooking: null },
				{ now: satSecs(10), writer: t.g.writer }
			);
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_SAT, 'place', {}, { now: satSecs(11), writer: t.g.writer });

			const [thuRep] = await t.scoped.select(schema.shift_report, eq(schema.shift_report.booking_key, CASEY_THU));
			const [thuLine] = await t.scoped.select(schema.change, eq(schema.change.record_key, thuRep.id));
			expect(await undoWithSheetLog(t.db, t.orgId, thuLine.id, DANA)).toMatchObject({ ok: true });
			await t.drain(satSecs(20));

			expect(await t.scoped.select(schema.sheet_plan, eq(schema.sheet_plan.person_key, CASEY))).toEqual([]);
			const [keptStack] = await t.scoped.select(schema.sheet_stack, eq(schema.sheet_stack.person_key, CASEY));
			const [stackChange] = (await t.scoped.select(schema.change, eq(schema.change.record_key, keptStack.id))).filter((c) => !c.undoes);
			expect(stackChange).toBeDefined();

			// A later delivery plan for Friday must NOT reuse the 0-plan surviving pickup stack.
			expect(
				await saveSheetPlan(
					t.db,
					t.orgId,
					BY_CASEY,
					[CASEY_FRI],
					{ has: 'dropoff', sheets: 10, deliverTo: '400 Example St NE', wantBy: null, pickupAt: null },
					{ now: satSecs(25), writer: t.g.writer }
				)
			).toMatchObject({ ok: true });
			const [friPlan] = await t.scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, CASEY_FRI));
			expect(friPlan.stack_id).not.toBe(keptStack.id);
			expect(t.shiftCell('id9', STACK_ID_HEADER)).not.toBe(id);

			// Undo Saturday's step-by-step report -> clears row id, clears id8 Stack ID, closes keptStack, no plan for Saturday.
			const [satRep] = await t.scoped.select(schema.shift_report, eq(schema.shift_report.booking_key, CASEY_SAT));
			const [satLine] = await t.scoped.select(schema.change, eq(schema.change.record_key, satRep.id));
			expect(await undoWithSheetLog(t.db, t.orgId, satLine.id, DANA)).toMatchObject({ ok: true });
			await t.drain(satSecs(30));

			expect(t.logCell(id, 'Circulator')).toBe('');
			expect(t.logCell(id, COLLECT_AT_HEADER)).toBe('');
			expect(t.logCell(id, 'Notes')).toBe('');
			expect(t.logCell(id, FOR_SHIFT_HEADER)).toBe('');
			expect(t.shiftCell('id8', STACK_ID_HEADER)).toBe('');
			const [satBooking] = await t.scoped.select(schema.booking, eq(schema.booking.source_key, CASEY_SAT));
			expect(satBooking.stack_sheet_id).toBeNull();
			expect(await t.scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, CASEY_SAT))).toEqual([]);
			const [closedKept] = await t.scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, keptStack.id));
			expect(closedKept.closed_at).not.toBeNull();

			// And the tracked sheet_stack insert can itself be undone cleanly.
			expect(await undoWithSheetLog(t.db, t.orgId, stackChange.id, DANA)).toMatchObject({ ok: true });
			expect(await t.scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, keptStack.id))).toEqual([]);
		}
	});

	test('closed stack with a retriever press is not reopened by a new pickup: new pickup gets its own row and receipt Undo still succeeds', async () => {
		const SAT_AFTER = new Date('2025-12-06T20:00:00Z');
		const satSecs = (n: number) => new Date(SAT_AFTER.getTime() + n * 1000);
		const t = await setupGroup({ caseyRows: [{ ID: 'S0070' }] });
		await saveSheetPlan(
			t.db,
			t.orgId,
			DANA,
			[CASEY_THU],
			{ has: 'dropoff', sheets: 40, deliverTo: '300 Example St NE', wantBy: null, pickupAt: null },
			{ now: FRI, writer: t.g.writer }
		);
		await markAssigned(t.db, t.orgId, DANA, CASEY_THU, { kind: 'spot', who: SPOT, day: '2025-12-03' }, { now: FRI, writer: t.g.writer });
		expect(await t.readAt(secs(5))).toEqual({ ok: true });

		// Retriever press on CASEY_THU closes S0070's stack via tracked change while Collected on stays blank.
		const [thuBooking] = await t.scoped.select(schema.booking, eq(schema.booking.source_key, CASEY_THU));
		const afterRes = await saveAfter(
			t.db,
			t.orgId,
			DANA,
			thuBooking.shift_key,
			[{ bookingKey: CASEY_THU, attendance: 'showed', plusOne: false, signatures: 14, sheets: 'handed', dropWhere: null }],
			null
		);
		expect(afterRes.change).toBeTruthy();
		const [closedBefore] = await t.scoped.select(schema.sheet_stack, eq(schema.sheet_stack.sheet_log_id, 'S0070'));
		expect(closedBefore.closed_at).not.toBeNull();
		const rowsBefore = t.g.wb[LOG].length;

		// New pickup report on CASEY_SAT must NOT reopen S0070's stack; it gets its own row as if no open row existed.
		await saveReport(t.db, t.orgId, BY_CASEY, CASEY_SAT, 'went', { went: 'yes' }, { now: SAT_AFTER, writer: t.g.writer });
		await saveReport(t.db, t.orgId, BY_CASEY, CASEY_SAT, 'count', { signatures: 12 }, { now: SAT_AFTER, writer: t.g.writer });
		const res = await saveWayBack(
			t.db,
			t.orgId,
			BY_CASEY,
			CASEY_SAT,
			{ how: 'pickup', where: '300 Example St NE', when: 'Sunday morning', whoKey: null, laterBooking: null },
			{ now: satSecs(10), writer: t.g.writer }
		);
		expect(res).toMatchObject({ ok: true });

		// S0070's stack stayed closed with its original closed_at and untouched Collect at; CASEY_SAT got a new row.
		const [stillClosed] = await t.scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, closedBefore.id));
		expect(stillClosed.closed_at).toEqual(closedBefore.closed_at);
		expect(t.logCell('S0070', COLLECT_AT_HEADER)).toBeNull();
		expect(t.g.wb[LOG].length).toBe(rowsBefore + 1);
		const newId = String(t.shiftCell('id8', STACK_ID_HEADER));
		expect(newId).toBeTruthy();
		expect(newId).not.toBe('S0070');
		expect(t.logCell(newId, COLLECT_AT_HEADER)).toBe('300 Example St NE, Sunday morning');

		// Undoing the receipt batch still succeeds (does not fail with "It has changed again since.").
		const undone = await undo(t.db, t.orgId, afterRes.change!, DANA);
		expect(undone).toMatchObject({ ok: true });
	});

	test('releasePickupStack preserves closed_at when the pickup-only stack is already closed', async () => {
		const t = await setupGroup({ caseyRows: [] });
		await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'went', { went: 'yes' }, { now: FRI, writer: t.g.writer });
		await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'count', { signatures: 14 }, { now: FRI, writer: t.g.writer });
		await saveWayBack(
			t.db,
			t.orgId,
			BY_CASEY,
			CASEY_THU,
			{ how: 'pickup', where: '300 Example St NE', when: 'Sunday morning', whoKey: null, laterBooking: null },
			{ now: FRI, writer: t.g.writer }
		);
		const [stack] = await t.scoped.select(schema.sheet_stack, eq(schema.sheet_stack.person_key, CASEY));
		const earlierClosed = secs(2);
		await t.scoped.update(schema.sheet_stack, { closed_at: earlierClosed }, eq(schema.sheet_stack.id, stack.id));

		// Switching way back to keep releases the untouched row and calls releasePickupStack.
		const kept = await saveWayBack(
			t.db,
			t.orgId,
			BY_CASEY,
			CASEY_THU,
			{ how: 'keep', where: null, when: null, whoKey: null, laterBooking: CASEY_SAT },
			{ now: secs(10), writer: t.g.writer }
		);
		expect(kept).toMatchObject({ ok: true });

		const [after] = await t.scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, stack.id));
		expect(after.sheet_log_id).toBeNull();
		expect(after.closed_at).toEqual(earlierClosed);
	});

	test('Undo of pickup creator picks the surviving report newest finishing line batch deterministically', async () => {
		const SAT_AFTER = new Date('2025-12-06T20:00:00Z');
		const satSecs = (n: number) => new Date(SAT_AFTER.getTime() + n * 1000);
		const t = await setupGroup({ caseyRows: [] });
		expect(await sendReport(t.db, await t.group(), CASEY, CASEY_THU, PICKUP_SEND, SAT_AFTER, { writer: t.g.writer })).toEqual({ ok: true, next: 'thanks' });
		expect(await sendReport(t.db, await t.group(), CASEY, CASEY_SAT, PICKUP_SEND, satSecs(10), { writer: t.g.writer })).toEqual({ ok: true, next: 'thanks' });

		const [satRep] = await t.scoped.select(schema.shift_report, eq(schema.shift_report.booking_key, CASEY_SAT));
		const newestBatch = newBatch();
		const nonFinishingBatch = newBatch();
		const newerAt = new Date(Date.now() + 60_000);
		const latestAt = new Date(Date.now() + 120_000);
		// Add a newer finishing line and an even newer non-finishing line on the same report record.
		await t.scoped.insert(schema.change, {
			by: BY_CASEY,
			at: newerAt,
			batch: newestBatch,
			words: 'Casey reported 14 signatures.',
			table_name: 'shift_report',
			record_key: satRep.id,
			before: null,
			after: { id: satRep.id, finished_at: newerAt.toISOString() }
		});
		await t.scoped.insert(schema.change, {
			by: BY_CASEY,
			at: latestAt,
			batch: nonFinishingBatch,
			words: 'Note updated.',
			table_name: 'shift_report',
			record_key: satRep.id,
			before: { id: satRep.id },
			after: { id: satRep.id, note: 'Extra note' }
		});

		const [thuRep] = await t.scoped.select(schema.shift_report, eq(schema.shift_report.booking_key, CASEY_THU));
		const [thuLine] = await t.scoped.select(schema.change, eq(schema.change.record_key, thuRep.id));
		expect(await undoWithSheetLog(t.db, t.orgId, thuLine.id, DANA)).toMatchObject({ ok: true });

		const [keptStack] = await t.scoped.select(schema.sheet_stack, eq(schema.sheet_stack.person_key, CASEY));
		const [stackChange] = (await t.scoped.select(schema.change, eq(schema.change.record_key, keptStack.id))).filter((c) => !c.undoes);
		expect(stackChange.batch).toBe(newestBatch);
	});

	test('a handover to a typed name (not a team member) also wins: Who collects stays blank (team dropdown), Collect at clears, Notes names the person, both shifts stay linked', async () => {
		const SAT_AFTER = new Date('2025-12-06T20:00:00Z');
		const satSecs = (n: number) => new Date(SAT_AFTER.getTime() + n * 1000);
		const t = await setupGroup({ caseyRows: [] });
		await saveReport(t.db, t.orgId, BY_CASEY, CASEY_SAT, 'went', { went: 'yes' }, { now: SAT_AFTER, writer: t.g.writer });
		await saveReport(t.db, t.orgId, BY_CASEY, CASEY_SAT, 'count', { signatures: 12 }, { now: SAT_AFTER, writer: t.g.writer });
		await saveWayBack(
			t.db,
			t.orgId,
			BY_CASEY,
			CASEY_SAT,
			{ how: 'pickup', where: '300 Example St NE', when: 'Sunday morning', whoKey: null, laterBooking: null },
			{ now: SAT_AFTER, writer: t.g.writer }
		);
		const [created] = await t.logWrites();
		const id = created.sheet_id;
		await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'went', { went: 'yes' }, { now: satSecs(10), writer: t.g.writer });
		await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'count', { signatures: 14 }, { now: satSecs(10), writer: t.g.writer });
		await saveWayBack(
			t.db,
			t.orgId,
			BY_CASEY,
			CASEY_THU,
			{ how: 'handover', where: 'Pat Friend', when: null, whoKey: null, laterBooking: null },
			{ now: satSecs(20), writer: t.g.writer }
		);
		expect(t.logCell(id, WHO_COLLECTS_HEADER) ?? '').toBe('');
		expect(t.logCell(id, COLLECT_AT_HEADER)).toBe('');
		expect(t.logCell(id, 'Notes')).toBe('Volunteer will hand sheets to Pat Friend (2025-12-06). Earlier pickup request no longer needed.');
		expect(t.shiftCell('id8', STACK_ID_HEADER)).toBe(id);
		expect(t.shiftCell('id4', STACK_ID_HEADER)).toBe(id);
	});
	test('newest way-back answer wins on a pickup Sheet log row: pickup then handover, handover then pickup, pickup then drop-off, typed Who collects kept, and single report has no second sentence', async () => {
		const SAT_AFTER = new Date('2025-12-06T20:00:00Z');
		const satSecs = (n: number) => new Date(SAT_AFTER.getTime() + n * 1000);

		// Part 1: pickup then handover (member) on the same pickup-only row, then handover then pickup back to pickup cells.
		{
			const t = await setupGroup({ caseyRows: [] });
			const [dana] = await t.scoped.insert(schema.member, { email: DANA, name: 'Dana Organizer', role: 'organizer' });

			// Saturday asks for pickup -> creates pickup-only row id.
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_SAT, 'went', { went: 'yes' }, { now: SAT_AFTER, writer: t.g.writer });
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_SAT, 'count', { signatures: 12 }, { now: SAT_AFTER, writer: t.g.writer });
			await saveWayBack(
				t.db,
				t.orgId,
				BY_CASEY,
				CASEY_SAT,
				{ how: 'pickup', where: '300 Example St NE', when: 'Sunday morning', whoKey: null, laterBooking: null },
				{ now: SAT_AFTER, writer: t.g.writer }
			);
			const [created] = await t.logWrites();
			const id = created.sheet_id;
			expect(t.logCell(id, WHO_COLLECTS_HEADER)).toBeNull();
			expect(t.logCell(id, COLLECT_AT_HEADER)).toBe('300 Example St NE, Sunday morning');
			expect(t.logCell(id, 'Notes')).toBe('Volunteer asked for pickup (2025-12-06)');

			// Thursday links to the same row via count, then answers handover to Dana Organizer (newer).
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'went', { went: 'yes' }, { now: satSecs(10), writer: t.g.writer });
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'count', { signatures: 14 }, { now: satSecs(10), writer: t.g.writer });
			expect(t.shiftCell('id4', STACK_ID_HEADER)).toBe(id);

			await saveWayBack(
				t.db,
				t.orgId,
				BY_CASEY,
				CASEY_THU,
				{ how: 'handover', where: null, when: null, whoKey: dana.id, laterBooking: null },
				{ now: satSecs(20), writer: t.g.writer }
			);

			// Handover wins: Who collects = Dana Organizer, Collect at cleared, Notes exact with second sentence, both shifts stay linked.
			expect(t.logCell(id, WHO_COLLECTS_HEADER)).toBe('Dana Organizer');
			expect(t.logCell(id, COLLECT_AT_HEADER)).toBe('');
			expect(t.logCell(id, 'Notes')).toBe('Volunteer will hand sheets to Dana Organizer (2025-12-06). Earlier pickup request no longer needed.');
			expect(t.shiftCell('id8', STACK_ID_HEADER)).toBe(id);
			expect(t.shiftCell('id4', STACK_ID_HEADER)).toBe(id);

			// Handover then pickup: Thursday switches back to pickup (newer) -> back to pickup cells, Who collects cleared.
			await saveWayBack(
				t.db,
				t.orgId,
				BY_CASEY,
				CASEY_THU,
				{ how: 'pickup', where: '500 Oak Ave NE', when: 'Monday evening', whoKey: null, laterBooking: null },
				{ now: satSecs(30), writer: t.g.writer }
			);
			expect(t.logCell(id, WHO_COLLECTS_HEADER)).toBe('');
			expect(t.logCell(id, COLLECT_AT_HEADER)).toBe('500 Oak Ave NE, Monday evening');
			expect(t.logCell(id, 'Notes')).toBe('Volunteer asked for pickup (2025-12-06)');
		}

		// Part 2: pickup then drop-off (drop spot with keeper) on the same row.
		{
			const t = await setupGroup({ caseyRows: [] });
			await t.scoped.insert(schema.member, { email: DANA, name: 'Dana Organizer', role: 'organizer' });
			await t.db.update(schema.org).set({ drop_spots: [{ name: SPOT, taker: DANA }] }).where(eq(schema.org.id, t.orgId));

			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_SAT, 'went', { went: 'yes' }, { now: SAT_AFTER, writer: t.g.writer });
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_SAT, 'count', { signatures: 12 }, { now: SAT_AFTER, writer: t.g.writer });
			await saveWayBack(
				t.db,
				t.orgId,
				BY_CASEY,
				CASEY_SAT,
				{ how: 'pickup', where: '300 Example St NE', when: 'Sunday morning', whoKey: null, laterBooking: null },
				{ now: SAT_AFTER, writer: t.g.writer }
			);
			const [created] = await t.logWrites();
			const id = created.sheet_id;

			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'went', { went: 'yes' }, { now: satSecs(10), writer: t.g.writer });
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'count', { signatures: 14 }, { now: satSecs(10), writer: t.g.writer });
			await saveWayBack(
				t.db,
				t.orgId,
				BY_CASEY,
				CASEY_THU,
				{ how: 'dropoff', where: SPOT, when: 'Tuesday', whoKey: null, laterBooking: null },
				{ now: satSecs(20), writer: t.g.writer }
			);

			expect(t.logCell(id, WHO_COLLECTS_HEADER)).toBe('Volunteer drops off');
			expect(t.logCell(id, COLLECT_AT_HEADER)).toBe(SPOT);
			expect(t.logCell(id, 'Notes')).toBe(`Volunteer will drop off sheets at ${SPOT} (2025-12-06). Earlier pickup request no longer needed.`);
		}

		// Part 3: typed-by-hand Who collects is never overwritten or cleared when the volunteer changes answer.
		{
			const t = await setupGroup({ caseyRows: [] });
			const [dana] = await t.scoped.insert(schema.member, { email: DANA, name: 'Dana Organizer', role: 'organizer' });

			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_SAT, 'went', { went: 'yes' }, { now: SAT_AFTER, writer: t.g.writer });
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_SAT, 'count', { signatures: 12 }, { now: SAT_AFTER, writer: t.g.writer });
			await saveWayBack(
				t.db,
				t.orgId,
				BY_CASEY,
				CASEY_SAT,
				{ how: 'pickup', where: '300 Example St NE', when: 'Sunday morning', whoKey: null, laterBooking: null },
				{ now: SAT_AFTER, writer: t.g.writer }
			);
			const [created] = await t.logWrites();
			const id = created.sheet_id;

			// Organizer types Who collects by hand (e.g. from a phone call) and a read sees it.
			t.setLogCell(id, WHO_COLLECTS_HEADER, 'Alex Sample');
			expect(await t.readAt(new Date(Date.now() + 1000))).toEqual({ ok: true });

			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'went', { went: 'yes' }, { now: satSecs(10), writer: t.g.writer });
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'count', { signatures: 14 }, { now: satSecs(10), writer: t.g.writer });
			await saveWayBack(
				t.db,
				t.orgId,
				BY_CASEY,
				CASEY_THU,
				{ how: 'handover', where: null, when: null, whoKey: dana.id, laterBooking: null },
				{ now: satSecs(20), writer: t.g.writer }
			);

			// Hand-typed Who collects is kept; app-written Collect at is cleared and app-written Notes updates.
			expect(t.logCell(id, WHO_COLLECTS_HEADER)).toBe('Alex Sample');
			expect(t.logCell(id, COLLECT_AT_HEADER)).toBe('');
			expect(t.logCell(id, 'Notes')).toBe('Volunteer will hand sheets to Dana Organizer (2025-12-06). Earlier pickup request no longer needed.');
		}

		// Part 4: single handover or drop-off report with no earlier pickup gets no second sentence.
		{
			const t = await setupGroup({ caseyRows: [{ ID: 'S0070' }] });
			const [dana] = await t.scoped.insert(schema.member, { email: DANA, name: 'Dana Organizer', role: 'organizer' });
			await t.db.update(schema.org).set({ drop_spots: [{ name: SPOT, taker: DANA }] }).where(eq(schema.org.id, t.orgId));
			await saveSheetPlan(
				t.db,
				t.orgId,
				DANA,
				[CASEY_THU],
				{ has: 'dropoff', sheets: 40, deliverTo: '300 Example St NE', wantBy: null, pickupAt: null },
				{ now: FRI, writer: t.g.writer }
			);
			await markAssigned(t.db, t.orgId, DANA, CASEY_THU, { kind: 'spot', who: SPOT, day: '2025-12-03' }, { now: FRI, writer: t.g.writer });

			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'went', { went: 'yes' }, { now: FRI, writer: t.g.writer });
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'count', { signatures: 14 }, { now: FRI, writer: t.g.writer });
			await saveWayBack(
				t.db,
				t.orgId,
				BY_CASEY,
				CASEY_THU,
				{ how: 'handover', where: null, when: null, whoKey: dana.id, laterBooking: null },
				{ now: FRI, writer: t.g.writer }
			);

			expect(t.logCell('S0070', WHO_COLLECTS_HEADER)).toBe('Dana Organizer');
			expect(t.logCell('S0070', COLLECT_AT_HEADER)).toBeNull();
			expect(t.logCell('S0070', 'Notes')).toBe('Volunteer will hand sheets to Dana Organizer (2025-12-05).');

			// Switching that single report to drop-off also gets no second sentence.
			await saveWayBack(
				t.db,
				t.orgId,
				BY_CASEY,
				CASEY_THU,
				{ how: 'dropoff', where: SPOT, when: null, whoKey: null, laterBooking: null },
				{ now: secs(10), writer: t.g.writer }
			);
			expect(t.logCell('S0070', WHO_COLLECTS_HEADER)).toBe('Volunteer drops off');
			expect(t.logCell('S0070', COLLECT_AT_HEADER)).toBe(SPOT);
			expect(t.logCell('S0070', 'Notes')).toBe(`Volunteer will drop off sheets at ${SPOT} (2025-12-05).`);
		}

		// Part 5: two separate shifts on the same row: earlier handover, then newer pickup clears Who collects and restores pickup cells.
		{
			const t = await setupGroup({ caseyRows: [{ ID: 'S0070' }] });
			const [dana] = await t.scoped.insert(schema.member, { email: DANA, name: 'Dana Organizer', role: 'organizer' });
			await saveSheetPlan(
				t.db,
				t.orgId,
				DANA,
				[CASEY_THU, CASEY_SAT],
				{ has: 'dropoff', sheets: 40, deliverTo: '300 Example St NE', wantBy: null, pickupAt: null },
				{ now: FRI, writer: t.g.writer }
			);
			await markAssigned(t.db, t.orgId, DANA, CASEY_THU, { kind: 'spot', who: SPOT, day: '2025-12-03' }, { now: FRI, writer: t.g.writer });

			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'went', { went: 'yes' }, { now: FRI, writer: t.g.writer });
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_THU, 'count', { signatures: 14 }, { now: FRI, writer: t.g.writer });
			await saveWayBack(
				t.db,
				t.orgId,
				BY_CASEY,
				CASEY_THU,
				{ how: 'handover', where: null, when: null, whoKey: dana.id, laterBooking: null },
				{ now: FRI, writer: t.g.writer }
			);
			expect(t.logCell('S0070', WHO_COLLECTS_HEADER)).toBe('Dana Organizer');
			expect(t.logCell('S0070', 'Notes')).toBe('Volunteer will hand sheets to Dana Organizer (2025-12-05).');

			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_SAT, 'went', { went: 'yes' }, { now: SAT_AFTER, writer: t.g.writer });
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_SAT, 'count', { signatures: 12 }, { now: SAT_AFTER, writer: t.g.writer });
			await saveWayBack(
				t.db,
				t.orgId,
				BY_CASEY,
				CASEY_SAT,
				{ how: 'pickup', where: '500 Oak Ave NE', when: 'Sunday evening', whoKey: null, laterBooking: null },
				{ now: SAT_AFTER, writer: t.g.writer }
			);
			expect(t.logCell('S0070', WHO_COLLECTS_HEADER)).toBe('');
			expect(t.logCell('S0070', COLLECT_AT_HEADER)).toBe('500 Oak Ave NE, Sunday evening');
			expect(t.logCell('S0070', 'Notes')).toBe('Volunteer asked for pickup (2025-12-06)');
		}

		// Part 6: pickup creator undone while newer handover survives -> row keeps handover with no second sentence.
		{
			const t = await setupGroup({ caseyRows: [] });
			const [dana] = await t.scoped.insert(schema.member, { email: DANA, name: 'Dana Organizer', role: 'organizer' });
			expect(await sendReport(t.db, await t.group(), CASEY, CASEY_THU, PICKUP_SEND, SAT_AFTER, { writer: t.g.writer })).toEqual({ ok: true, next: 'thanks' });
			const [created] = await t.logWrites();
			const id = created.sheet_id;

			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_SAT, 'went', { went: 'yes' }, { now: satSecs(10), writer: t.g.writer });
			await saveReport(t.db, t.orgId, BY_CASEY, CASEY_SAT, 'count', { signatures: 12 }, { now: satSecs(10), writer: t.g.writer });
			await saveWayBack(
				t.db,
				t.orgId,
				BY_CASEY,
				CASEY_SAT,
				{ how: 'handover', where: null, when: null, whoKey: dana.id, laterBooking: null },
				{ now: satSecs(20), writer: t.g.writer }
			);
			expect(t.logCell(id, 'Notes')).toBe('Volunteer will hand sheets to Dana Organizer (2025-12-06). Earlier pickup request no longer needed.');

			const [thuRep] = await t.scoped.select(schema.shift_report, eq(schema.shift_report.booking_key, CASEY_THU));
			const [thuLine] = await t.scoped.select(schema.change, eq(schema.change.record_key, thuRep.id));
			expect(await undoWithSheetLog(t.db, t.orgId, thuLine.id, DANA)).toMatchObject({ ok: true });
			await t.drain(satSecs(30));

			expect(t.logCell(id, WHO_COLLECTS_HEADER)).toBe('Dana Organizer');
			expect(t.logCell(id, COLLECT_AT_HEADER)).toBe('');
			expect(t.logCell(id, 'Notes')).toBe('Volunteer will hand sheets to Dana Organizer (2025-12-06).');
			expect(t.shiftCell('id4', STACK_ID_HEADER)).toBe('');
			expect(t.shiftCell('id8', STACK_ID_HEADER)).toBe(id);
		}
	});
});
