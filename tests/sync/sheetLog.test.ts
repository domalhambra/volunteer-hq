import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Db } from '../../src/lib/server/db/client';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { runRead } from '../../src/lib/server/mirror/run';
import { drainWrites, HELD_NO_ROW_WORDS, lastAppValue, lastAppValues, parityProblems, writeProblems, type Writer } from '../../src/lib/server/sync/outbox';
import { inGroup, logChange, newBatch, updateTracked } from '../../src/lib/server/app/history';
import { needsFor } from '../../src/lib/server/app/needs';
import { answer } from '../../src/lib/server/app/book';
import { askMore } from '../../src/lib/server/app/moreSheets';
import { giveAsk, NOT_IN_WORKBOOK_WORDS, saveSheetPlan } from '../../src/lib/server/app/sheetPlan';
import { addDays, weekdayWords, zonedInstant } from '../../src/lib/schedule/dates';
import {
	checkStackLinks,
	clearStackCells,
	keepStack,
	KEPT_WORDS,
	linkAgain,
	undoWithSheetLog,
	queueSheetLog,
	sheetLogDiffers,
	stackCells,
	syncStack,
	workbookCollectors,
	workbookGivers,
	type SheetLogHeader,
	type StackFacts,
	type StackPlan,
	type StackReport
} from '../../src/lib/server/sync/sheetLog';
import { appendRow, writeRow, type WriteResult } from '../../src/lib/server/sync/sheets';
import type { Cell, Workbook } from '../../src/lib/workbook/shape';
import { readWorkbook } from '../../src/lib/workbook/read';
import { seededGroup } from '../helpers/seed';
import { testDb } from '../helpers/db';
import { sheetsHolding, shown, type Compute } from '../helpers/fakeSheets';
import { syncedCompute, syncedWorkbook } from '../helpers/syncedWorkbook';
import { withExtraColumn, withRenamedHeader } from '../fixtures/workbook';
import { token } from '../mirror/google';

afterEach(() => vi.restoreAllMocks());

const LOG = 'Sheet log';
const secs = (n: number) => new Date(Date.now() + n * 1000);

/**
 * The made-up synced workbook with Rowan Example and Morgan Fixture on People,
 * and a Sheet log of four rows: Avery's stack, back (row 2); Morgan's open
 * stack, with a Who delivers typed by hand (row 3); and two rows with an ID and
 * nothing else (rows 4 and 5).
 */
function sheetLogWorkbook(): Workbook {
	const wb = syncedWorkbook();
	const ph = wb['People'][0] as string[];
	const person = (name: string, email: string) => ph.map((h) => (h === 'Name' ? name : h === 'Email' ? email : null));
	wb['People'] = [...wb['People'], person('Rowan Example', 'rowan@example.org'), person('Morgan Fixture', 'morgan@example.org')];
	const sh = wb[LOG][0] as string[];
	const row = (r: Record<string, Cell>) => sh.map((h) => r[h] ?? null);
	wb[LOG] = [
		sh,
		row({ ID: 'S0001', Circulator: 'Avery Example', Sheets: 4, 'Delivered on': 45995, 'Collected on': 45996, 'Who collects': 'Blake Sample' }),
		row({ ID: 'S0002', Circulator: 'Morgan Fixture', Sheets: 30, 'Who delivers': 'Casey Mock' }),
		row({ ID: 'S0003' }),
		row({ ID: 'S0004' })
	];
	return wb;
}

/** A writer whose answers are scripted. */
function scripted(answers: WriteResult[]) {
	const next = () => (answers.length > 1 ? answers.shift()! : answers[0]);
	return {
		writeRow: (async () => next()) as typeof writeRow,
		appendRow: (async () => next()) as typeof appendRow
	};
}

async function logGroup(mode: 'synced' | 'moved' | 'mirror' = 'synced', wb = sheetLogWorkbook(), compute: Compute = syncedCompute) {
	vi.spyOn(console, 'log').mockImplementation(() => {});
	vi.spyOn(console, 'error').mockImplementation(() => {});
	const db = await testDb();
	const orgId = await seededGroup(db, shown(wb, compute));
	await db.update(schema.org).set({ mode }).where(eq(schema.org.id, orgId));
	const g = sheetsHolding(wb, compute);
	const scoped = forOrg(db, orgId);
	const keyOf = async (name: string) => (await scoped.select(schema.person, eq(schema.person.name, name)))[0].source_key;
	const stack = async (name: string, sheets = 40) => {
		const [s] = await scoped.insert(schema.sheet_stack, { person_key: await keyOf(name), sheets, opened_at: new Date() });
		return s.id;
	};
	const stackRow = async (id: string) => (await scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, id)))[0];
	const cell = (id: string, header: string) => {
		const grid = g.wb[LOG];
		const h = grid[0] as string[];
		return grid.find((r) => r[h.indexOf('ID')] === id)?.[h.indexOf(header)];
	};
	const setCell = (id: string, header: string, value: Cell) => {
		const grid = g.wb[LOG];
		const h = grid[0] as string[];
		grid.find((r) => r[h.indexOf('ID')] === id)![h.indexOf(header)] = value;
	};
	const readAt = (at: Date) => runRead(db, orgId, at, g.fetch, { token });
	const drain = (at: Date, writer: Writer = g.writer) => drainWrites(db, orgId, at, writer, () => at);
	const all = async () => (await scoped.select(schema.sheet_write)).sort((a, b) => a.created_at.getTime() - b.created_at.getTime());
	const pending = async () => (await all()).filter((w) => !w.written_at && !w.held_at && !w.given_up_at);
	const queue = (id: string, cells: Partial<Record<SheetLogHeader, string>>, opts?: { clear?: boolean }) => queueSheetLog(db, orgId, id, cells, opts);
	return { db, orgId, g, scoped, keyOf, stack, stackRow, cell, setCell, readAt, drain, all, pending, queue };
}

const CLAIM = { Circulator: 'Rowan Example', Sheets: '40' };
const ON_BLANK = { 'Delivered on': '', 'Collected on': '' };

/** A plan that names a giver for the stack, so the stack waits for a row. */
async function assigned(db: Db, orgId: string, stackId: string, personKey: string, giverKind: 'runner' | 'own' = 'runner') {
	await forOrg(db, orgId).insert(schema.sheet_plan, {
		booking_key: `row:made-up-${stackId}`,
		person_key: personKey,
		shift_key: 'shift:made-up',
		has: 'dropoff',
		sheets: 40,
		answered_at: new Date(),
		answered_by: 'dana@example.org',
		assigned_at: new Date(),
		giver_kind: giverKind,
		giver: 'Alex Sample',
		stack_id: stackId
	} as never);
}

describe('linking and claiming a Sheet log row', () => {
	test('a new stack links the person\'s open Sheet log row before claiming one', async () => {
		const { stack, stackRow, queue, all } = await logGroup();
		const morgan = await stack('Morgan Fixture', 30);
		const r = await queue(morgan, { 'Handoff location': '12 Sample St NE' });
		expect(r).toEqual({ sheetId: 'S0002', queued: ['Handoff location'], skipped: [] });
		expect((await stackRow(morgan)).sheet_log_id).toBe('S0002');
		const [w] = await all();
		expect(w).toMatchObject({ tab: LOG, sheet_id: 'S0002', kind: 'update', record_key: `stack:${morgan}`, cells: { 'Handoff location': '12 Sample St NE' } });
		expect(w.about).toBe("Morgan's stack, 30 sheets");
	});

	test('with no open stack row, the lowest open row is claimed with Circulator and Sheets together', async () => {
		const { stack, stackRow, queue, all } = await logGroup();
		const rowan = await stack('Rowan Example');
		const r = await queue(rowan, { ...CLAIM, 'Who delivers': 'Alex Sample' });
		expect(r).toEqual({ sheetId: 'S0003', queued: ['Circulator', 'Sheets', 'Who delivers'], skipped: [] });
		expect((await stackRow(rowan)).sheet_log_id).toBe('S0003');
		const ws = await all();
		expect(ws).toHaveLength(1);
		expect(ws[0].cells).toEqual({ ...CLAIM, 'Who delivers': 'Alex Sample' });
		expect(ws[0].expect).toEqual({ Circulator: '', Sheets: '', 'Who delivers': '', ...ON_BLANK });
		expect(ws[0].about).toBe("Rowan's stack, 40 sheets");
	});

	test('a claim without Circulator is refused', async () => {
		const { stack, stackRow, queue, all } = await logGroup();
		const rowan = await stack('Rowan Example');
		expect(await queue(rowan, { Sheets: '40', 'Who delivers': 'Alex Sample' })).toEqual({
			sheetId: null,
			queued: [],
			skipped: [{ header: null, why: 'no-circulator' }]
		});
		expect((await stackRow(rowan)).sheet_log_id).toBeNull();
		expect(await all()).toEqual([]);
	});

	test('a second stack never takes a row another stack holds', async () => {
		const { g, stack, queue, drain, readAt } = await logGroup();
		const first = await stack('Rowan Example');
		expect((await queue(first, CLAIM)).sheetId).toBe('S0003');
		const second = await stack('Rowan Example');
		expect((await queue(second, CLAIM)).sheetId).toBe('S0004');
		await drain(secs(1));
		expect(await readAt(secs(2))).toEqual({ ok: true });
		expect(g.wb[LOG].length).toBe(5);
		// Rowan's rows are open stacks now, both held: a third stack links neither, and adds a row of its own.
		const third = await stack('Rowan Example');
		const r = await queue(third, CLAIM);
		expect(r.sheetId).not.toMatch(/^S000/);
		expect(r.queued).toEqual(['Circulator', 'Sheets']);
	});

	test('no open row left: the app adds a row with a new ID and writes to it (W6 reversed)', async () => {
		const { db, orgId, stack, stackRow, queue, all, drain, readAt, cell, g } = await logGroup();
		await queue(await stack('Rowan Example'), CLAIM);
		await queue(await stack('Rowan Example'), CLAIM);
		const adding = await stack('Rowan Example');
		const r = await queue(adding, { ...CLAIM, 'Who delivers': 'Alex Sample' });
		const id = r.sheetId!;
		expect(id).toMatch(/^[A-Z][A-Z0-9]{11}$/);
		expect(id).not.toMatch(/^S\d+$/);
		expect(r).toEqual({ sheetId: id, queued: ['Circulator', 'Sheets', 'Who delivers'], skipped: [] });
		expect((await stackRow(adding)).sheet_log_id).toBe(id);
		const [w] = (await all()).filter((x) => x.sheet_id === id);
		expect(w).toMatchObject({ tab: LOG, kind: 'append', record_key: `stack:${adding}`, cells: { ...CLAIM, 'Who delivers': 'Alex Sample' }, about: "Rowan's stack, 40 sheets" });
		// A change before the row lands joins the add, so the row goes out once, whole.
		await queue(adding, { 'Handoff location': '12 Sample St NE' });
		expect((await all()).filter((x) => x.sheet_id === id)).toHaveLength(1);
		await drain(secs(1));
		expect(g.wb[LOG].length).toBe(6);
		expect(cell(id, 'Circulator')).toBe('Rowan Example');
		expect(String(cell(id, 'Sheets'))).toBe('40');
		expect(cell(id, 'Who delivers')).toBe('Alex Sample');
		expect(cell(id, 'Handoff location')).toBe('12 Sample St NE');
		// The next read finds the row as the stack's own: the link holds, and Problems asks for nothing.
		expect(await readAt(secs(2))).toEqual({ ok: true });
		expect((await stackRow(adding)).sheet_log_id).toBe(id);
		expect(await writeProblems(db, orgId)).toEqual([]);
	});

	test('Problems asks for a count when a waiting stack has none, and stays quiet while a row is free (deferred 4b)', async () => {
		const { db, orgId, scoped, stack, keyOf } = await logGroup();
		const rowan = await stack('Rowan Example');
		await scoped.update(schema.sheet_stack, { sheets: null }, eq(schema.sheet_stack.id, rowan));
		await assigned(db, orgId, rowan, await keyOf('Rowan Example'));
		await scoped.update(schema.sheet_plan, { sheets: null }, eq(schema.sheet_plan.stack_id, rowan));
		const waiting = async () => (await writeProblems(db, orgId)).filter((p) => p.kind === 'no-count');
		expect(await waiting()).toEqual([
			{ tab: LOG, recordKey: `stack:${rowan}`, kind: 'no-count', about: "Rowan's stack", words: 'Type a sheet count so the stack can take a Sheet log row' }
		]);
		// With a count the stack takes an open row, or adds one, on its next write: no item, however many wait.
		await scoped.update(schema.sheet_stack, { sheets: 25 }, eq(schema.sheet_stack.id, rowan));
		expect(await waiting()).toEqual([]);
		const free = (await scoped.select(schema.sheet_log_open)).length;
		for (let i = 0; i < free + 1; i++) await assigned(db, orgId, await stack('Rowan Example', 10), await keyOf('Rowan Example'));
		expect(await waiting()).toEqual([]);
	});

	test('an unlinked stack claims nothing until linked again', async () => {
		const { scoped, stack, stackRow, queue, all } = await logGroup();
		const rowan = await stack('Rowan Example');
		await scoped.update(schema.sheet_stack, { unlinked_at: new Date() }, eq(schema.sheet_stack.id, rowan));
		expect(await queue(rowan, CLAIM)).toEqual({ sheetId: null, queued: [], skipped: [{ header: null, why: 'unlinked' }] });
		expect((await stackRow(rowan)).sheet_log_id).toBeNull();
		expect(await all()).toEqual([]);
	});

	test('a sheets answer never joins an unlinked stack: it opens a new stack that writes its row (2026-12-09)', async () => {
		const { db, orgId, scoped, keyOf, stack, stackRow, all } = await logGroup();
		const rowan = await keyOf('Rowan Example');
		const gone = await stack('Rowan Example');
		await scoped.update(schema.sheet_stack, { unlinked_at: new Date() }, eq(schema.sheet_stack.id, gone));
		await scoped.insert(schema.shift, { source_key: 'shift:made-up-unlinked', source_row: 0, place_key: 'place:test plaza', date: '2025-12-12', start_time: '11:00', end_time: '14:00', spots: 3 });
		await scoped.insert(schema.booking, { source_key: 'row:made-up-unlinked', source_row: 0, person_key: rowan, shift_key: 'shift:made-up-unlinked', state: 'booked', source: 'organizer' });
		const saved = await saveSheetPlan(db, orgId, 'lea@example.org', ['row:made-up-unlinked'], { has: 'pickup', sheets: 5, deliverTo: null, wantBy: null, pickupAt: 'Campaign office' }, { now: secs(10) });
		expect(saved.ok).toBe(true);
		const [plan] = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, 'row:made-up-unlinked'));
		expect(plan.stack_id).not.toBeNull();
		expect(plan.stack_id).not.toBe(gone);
		expect((await stackRow(plan.stack_id!)).unlinked_at).toBeNull();
		expect((await all()).some((w) => w.tab === LOG && w.record_key === `stack:${plan.stack_id}`)).toBe(true);
		// The unlinked stack is left as it was, for an organizer to link again.
		expect((await stackRow(gone)).unlinked_at).not.toBeNull();
	});

	test('moved and mirror groups queue nothing', async () => {
		for (const mode of ['moved', 'mirror'] as const) {
			const { stack, stackRow, queue, all } = await logGroup(mode);
			const rowan = await stack('Rowan Example');
			expect(await queue(rowan, CLAIM)).toEqual({ sheetId: null, queued: [], skipped: [{ header: null, why: 'not-synced' }] });
			expect((await stackRow(rowan)).sheet_log_id).toBeNull();
			expect(await all()).toEqual([]);
		}
	});
});

describe('guarded Sheet log writes', () => {
	test('each write expects the person\'s Circulator and the three on columns as last read', async () => {
		const { stack, queue, all, drain, cell } = await logGroup();
		const morgan = await stack('Morgan Fixture', 30);
		await queue(morgan, { 'Collection scheduled': '2025-12-10', 'Handoff location': '12 Sample St NE' });
		const [w] = await all();
		expect(w.expect).toEqual({ Circulator: 'Morgan Fixture', ...ON_BLANK, 'Collection scheduled': '', 'Handoff location': '' });
		expect(await drain(secs(1))).toEqual({ written: 1, failed: 0 });
		expect(cell('S0002', 'Handoff location')).toBe('12 Sample St NE');
		expect(cell('S0002', 'Collection scheduled')).toBe(46001);
	});

	test('a cell Dennis typed is never written over', async () => {
		const { stack, queue, all } = await logGroup();
		const morgan = await stack('Morgan Fixture', 30);
		expect(await queue(morgan, { 'Who delivers': 'Alex Sample' })).toEqual({
			sheetId: 'S0002',
			queued: [],
			skipped: [{ header: 'Who delivers', why: 'typed-by-hand' }]
		});
		expect(await all()).toEqual([]);
	});

	test('a cell already holding the value is not written again', async () => {
		const { stack, queue, all } = await logGroup();
		const morgan = await stack('Morgan Fixture', 30);
		expect(await queue(morgan, { Sheets: '30' })).toEqual({ sheetId: 'S0002', queued: [], skipped: [] });
		expect(await all()).toEqual([]);
	});

	test('planned columns freeze at their on date', async () => {
		const { stack, queue, setCell, readAt, all } = await logGroup();
		const morgan = await stack('Morgan Fixture', 30);
		await queue(morgan, {});
		setCell('S0002', 'Delivered on', 46000);
		await readAt(secs(1));
		expect(await queue(morgan, { 'Who delivers': 'Alex Sample', 'Who collects': 'Alex Sample' })).toEqual({
			sheetId: 'S0002',
			queued: ['Who collects'],
			skipped: [{ header: 'Who delivers', why: 'frozen' }]
		});
		setCell('S0002', 'Collected on', 46002);
		await readAt(secs(2));
		const r = await queue(morgan, { 'Collect at': 'Example Library', 'Collection scheduled': '2025-12-20' });
		expect(r.queued).toEqual([]);
		expect(r.skipped).toEqual([
			{ header: 'Collect at', why: 'frozen' },
			{ header: 'Collection scheduled', why: 'frozen' }
		]);
		expect((await all()).map((w) => w.cells)).toEqual([{ 'Who collects': 'Alex Sample' }]);
	});

	test('a clear blanks only the app\'s values and never Circulator or Sheets once delivered', async () => {
		const { stack, stackRow, queue, drain, readAt, setCell, pending, cell } = await logGroup();
		const rowan = await stack('Rowan Example');
		await queue(rowan, { ...CLAIM, 'Collection scheduled': '2025-12-20', 'Who collects': 'Alex Sample' });
		await drain(secs(1));
		setCell('S0003', 'Delivered on', 46000);
		setCell('S0003', 'Who collects', 'Dana Organizer');
		await readAt(secs(2));
		const r = await queue(rowan, { Circulator: '', Sheets: '', 'Collection scheduled': '', 'Who collects': '' }, { clear: true });
		expect(r.queued).toEqual(['Collection scheduled']);
		expect(r.skipped).toEqual([
			{ header: 'Circulator', why: 'on-filled' },
			{ header: 'Sheets', why: 'on-filled' },
			{ header: 'Who collects', why: 'typed-by-hand' }
		]);
		const [w] = await pending();
		expect(w.cells).toEqual({ 'Collection scheduled': '' });
		// The row still holds Dennis's words: the link stays.
		expect((await stackRow(rowan)).sheet_log_id).toBe('S0003');
		await drain(secs(3));
		expect(cell('S0003', 'Collection scheduled')).toBe('');
		expect(cell('S0003', 'Circulator')).toBe('Rowan Example');
	});

	test('a plain call never blanks a cell', async () => {
		const { stack, queue, drain, readAt, all } = await logGroup();
		const rowan = await stack('Rowan Example');
		await queue(rowan, { ...CLAIM, 'Collection scheduled': '2025-12-20' });
		await drain(secs(1));
		await readAt(secs(2));
		expect(await queue(rowan, { 'Collection scheduled': '' })).toEqual({ sheetId: 'S0003', queued: [], skipped: [] });
		expect(await all()).toHaveLength(1);
	});

	test('a clear that leaves the row empty frees it', async () => {
		const { db, orgId, stack, stackRow, queue, drain, readAt } = await logGroup();
		const rowan = await stack('Rowan Example');
		await queue(rowan, { ...CLAIM, 'Who delivers': 'Alex Sample' });
		await drain(secs(1));
		await readAt(secs(2));
		const r = await queue(rowan, { Circulator: '', Sheets: '', 'Who delivers': '' }, { clear: true });
		expect(r.queued).toEqual(['Circulator', 'Sheets', 'Who delivers']);
		const s = await stackRow(rowan);
		expect(s.sheet_log_id).toBeNull();
		expect(s.unlinked_at).toBeNull();
		await drain(secs(3));
		await readAt(secs(4));
		const open = await forOrg(db, orgId).select(schema.sheet_log_open);
		expect(open.map((o) => o.sheet_id).sort()).toEqual(['S0003', 'S0004']);
	});

	test('a clear frees a row whose Status holds a formula', async () => {
		const wb = sheetLogWorkbook();
		const sh = wb[LOG][0] as string[];
		for (const r of wb[LOG].slice(3)) r[sh.indexOf('Status')] = '=STATUS';
		const { db, orgId, g, stack, stackRow, queue, drain, readAt } = await logGroup('synced', wb, (tab, f, row, grid) =>
			f === '=STATUS' ? 'Open' : syncedCompute(tab, f, row, grid)
		);
		const rowan = await stack('Rowan Example');
		await queue(rowan, { ...CLAIM, 'Who delivers': 'Alex Sample' });
		await drain(secs(1));
		await readAt(secs(2));
		await queue(rowan, { Circulator: '', Sheets: '', 'Who delivers': '' }, { clear: true });
		expect((await stackRow(rowan)).sheet_log_id).toBeNull();
		await drain(secs(3));
		await readAt(secs(4));
		const open = await forOrg(db, orgId).select(schema.sheet_log_open);
		expect(open.map((o) => o.sheet_id).sort()).toEqual(['S0003', 'S0004']);
		expect(g.overwritten).toEqual([]);
	});

	test('a pending untried write for the row is replaced, a taken one is not', async () => {
		const { scoped, stack, queue, pending } = await logGroup();
		const rowan = await stack('Rowan Example');
		await queue(rowan, { ...CLAIM, 'Who delivers': 'Alex Sample' });
		await queue(rowan, { 'Who delivers': 'Dana Organizer', 'Handoff location': '12 Sample St NE' });
		let ws = await pending();
		expect(ws).toHaveLength(1);
		expect(ws[0].cells).toEqual({ ...CLAIM, 'Who delivers': 'Dana Organizer', 'Handoff location': '12 Sample St NE' });
		// Still a claim: it expects Circulator blank.
		expect(ws[0].expect?.Circulator).toBe('');
		// A drain takes it: the next change is a new write, expecting the claim's values.
		await scoped.update(schema.sheet_write, { next_try_at: secs(60) }, eq(schema.sheet_write.id, ws[0].id));
		await queue(rowan, { 'Handoff location': '14 Sample St NE' });
		ws = await pending();
		expect(ws).toHaveLength(2);
		expect(ws[1].cells).toEqual({ 'Handoff location': '14 Sample St NE' });
		expect(ws[1].expect).toEqual({ Circulator: 'Rowan Example', ...ON_BLANK, 'Handoff location': '12 Sample St NE' });
	});

	test('ID, Status, Signatures counted, Signatures verified and the workbook-summed columns are refused', async () => {
		const { stack, queue, all } = await logGroup();
		const morgan = await stack('Morgan Fixture', 30);
		for (const header of ['ID', 'Status', 'Signatures counted', 'Signatures verified', 'Signatures reported', 'Reported on', 'Petition Keeper', 'Keeper received on']) {
			await expect(queue(morgan, { [header]: 'x' } as never)).rejects.toThrow();
		}
		// @ts-expect-error Signatures reported is summed by the workbook now (2026-12-08).
		await expect(queue(morgan, { 'Signatures reported': 'x' })).rejects.toThrow();
		expect(await all()).toEqual([]);
	});
});

describe('the drain and a Sheet log link', () => {
	test('a no-row or duplicate answer releases the link', async () => {
		for (const why of ['no-row', 'duplicate'] as const) {
			const { stack, stackRow, queue, drain, all } = await logGroup();
			const morgan = await stack('Morgan Fixture', 30);
			await queue(morgan, { 'Handoff location': '12 Sample St NE' });
			expect(await drain(secs(1), scripted([{ ok: false, why }]))).toEqual({ written: 0, failed: 1 });
			const [w] = await all();
			expect(w.held_at).not.toBeNull();
			expect(w.tries).toBe(0);
			const s = await stackRow(morgan);
			expect(s.sheet_log_id).toBeNull();
			expect(s.unlinked_at).not.toBeNull();
		}
	});

	test('a claim held or given up for any answer releases the link', async () => {
		{
			const { stack, stackRow, queue, drain, all, scoped } = await logGroup();
			const rowan = await stack('Rowan Example');
			await queue(rowan, CLAIM);
			await drain(secs(1), scripted([{ ok: false, why: 'changed' }]));
			expect((await all())[0].held_at).not.toBeNull();
			expect((await stackRow(rowan)).sheet_log_id).toBeNull();
			expect((await stackRow(rowan)).unlinked_at).not.toBeNull();
			// The failed row leaves the open rows, so the next claim does not take it too (M1).
			const open = (await scoped.select(schema.sheet_log_open)).map((o) => o.sheet_id);
			expect(open).not.toContain('S0003');
		}
		{
			const { stack, stackRow, queue, drain, all, scoped } = await logGroup();
			const rowan = await stack('Rowan Example');
			await queue(rowan, CLAIM);
			const failing = scripted([{ ok: false, why: 'google-error' }]);
			for (let i = 0; i < 4; i++) {
				await drain(secs(1000 * i), failing);
				expect((await stackRow(rowan)).sheet_log_id).toBe('S0003');
			}
			await drain(secs(10_000), failing);
			expect((await all())[0].given_up_at).not.toBeNull();
			expect((await stackRow(rowan)).sheet_log_id).toBeNull();
			expect((await stackRow(rowan)).unlinked_at).not.toBeNull();
			expect((await scoped.select(schema.sheet_log_open)).map((o) => o.sheet_id)).not.toContain('S0003');
		}
	});

	test('a changed answer on a linked row is held and keeps the link', async () => {
		const { stack, stackRow, queue, drain, setCell, all, cell } = await logGroup();
		const morgan = await stack('Morgan Fixture', 30);
		await queue(morgan, { 'Handoff location': '12 Sample St NE' });
		// Dennis types Delivered on, as the words to type ask, before the write goes.
		setCell('S0002', 'Delivered on', 46000);
		expect(await drain(secs(1))).toEqual({ written: 0, failed: 1 });
		const [w] = await all();
		expect(w.held_at).not.toBeNull();
		expect(cell('S0002', 'Handoff location')).toBeNull();
		const s = await stackRow(morgan);
		expect(s.sheet_log_id).toBe('S0002');
		expect(s.unlinked_at).toBeNull();
	});

	test('a no-row failure on Shifts is held at once instead of retrying', async () => {
		const { db, orgId, stack, drain, all } = await logGroup();
		await stack('Rowan Example');
		const { queueWrite } = await import('../../src/lib/server/sync/outbox');
		await queueWrite(db, orgId, { tab: 'Shifts', sheetId: 'id2', kind: 'update', cells: { Status: 'Tentative' }, recordKey: 'row:id2' });
		await drain(secs(1), scripted([{ ok: false, why: 'no-row' }]));
		const [w] = await all();
		expect(w.held_at).not.toBeNull();
		expect(w.tries).toBe(0);
	});
});

describe('parity on the Sheet log', () => {
	test('parity skips a cleared row and a cell Dennis retyped', async () => {
		const { db, orgId, g, stack, queue, drain, readAt, setCell } = await logGroup();
		const rowan = await stack('Rowan Example');
		const morgan = await stack('Morgan Fixture', 30);
		await readAt(secs(1));
		await queue(rowan, { ...CLAIM, 'Who delivers': 'Alex Sample' });
		await queue(morgan, { 'Handoff location': '12 Sample St NE', 'Collection scheduled': '2025-12-10' });
		await drain(secs(2));
		// The claim landed after the last read: the app knows its cells, and clears them.
		await queue(rowan, { Circulator: '', Sheets: '', 'Who delivers': '' }, { clear: true });
		await drain(secs(4));
		// Dennis deletes the freed row, retypes one of Morgan's cells and blanks the other.
		const h = g.wb[LOG][0] as string[];
		g.wb[LOG] = g.wb[LOG].filter((r) => r[h.indexOf('ID')] !== 'S0003');
		setCell('S0002', 'Handoff location', 'The office');
		setCell('S0002', 'Collection scheduled', null);
		await readAt(secs(5));
		expect(await parityProblems(db, orgId)).toEqual([{ recordKey: `stack:${morgan}`, column: 'Collection scheduled' }]);
	});
});

describe('logs', () => {
	test('no cell value is logged', async () => {
		const { stack, queue, drain } = await logGroup();
		const said: string[] = [];
		vi.mocked(console.error).mockImplementation((...a: unknown[]) => void said.push(a.join(' ')));
		vi.mocked(console.log).mockImplementation((...a: unknown[]) => void said.push(a.join(' ')));
		const rowan = await stack('Rowan Example');
		const morgan = await stack('Morgan Fixture', 30);
		await queue(rowan, { ...CLAIM, 'Who delivers': 'Alex Sample' });
		await queue(morgan, { 'Handoff location': '12 Sample St NE' });
		await drain(secs(1), scripted([{ ok: false, why: 'changed' }, { ok: false, why: 'no-row' }]));
		expect(said.length).toBeGreaterThan(0);
		for (const value of ['Rowan', 'Morgan', 'Alex Sample', '12 Sample St NE', "'s stack"]) {
			expect(said.join('\n')).not.toContain(value);
		}
	});
});

// ---- Task 4c: a stack's cells from the records, the link check, the workbook's giver ----

const AT = new Date('2025-12-01T12:00:00Z');
const plan = (p: Partial<StackPlan> = {}): StackPlan => ({
	has: 'dropoff',
	sheets: 40,
	giverKind: 'runner',
	giverName: 'Alex Sample',
	assignedAt: AT,
	deliverTo: '12 Sample St NE',
	deliveryNote: null,
	pickupAt: null,
	collectorName: null,
	collectorSetAt: null,
	collectOn: null,
	returnHow: null,
	returnWhere: null,
	keeperName: null,
	answeredAt: AT,
	...p
});
const report = (r: Partial<StackReport> = {}): StackReport => ({
	bookingKey: 'row:made-up-1',
	shiftDate: '2025-12-06',
	signatures: 34,
	reportDate: '2025-12-06',
	w2Skipped: false,
	returnHow: null,
	returnWhere: null,
	keeperName: null,
	handoverName: null,
	...r
});
const facts = (f: Partial<StackFacts> = {}): StackFacts => ({ name: 'Rowan Example', sheets: 40, plans: [plan()], reports: [], deliveredOn: null, instructionsColumn: false, ...f });

describe('a stack\'s cells (W3, W8)', () => {
	test('stack cells are written in the workbook\'s own words', () => {
		expect(stackCells(facts())).toEqual({
			Circulator: 'Rowan Example',
			Sheets: '40',
			'Who delivers': 'Alex Sample',
			'Handoff location': '12 Sample St NE'
		});
		const pickup = stackCells(facts({ plans: [plan({ has: 'pickup', giverKind: 'spot', giverName: 'Office front desk', deliverTo: null, pickupAt: 'Office front desk' })] }));
		expect(pickup).toMatchObject({ 'Who delivers': 'Volunteer picks up', 'Handoff location': 'Office front desk' });
		const dropoff = stackCells(facts({ plans: [plan({ returnHow: 'dropoff', returnWhere: 'Office front desk', keeperName: 'Dana Organizer' })] }));
		expect(dropoff).toMatchObject({ 'Who collects': 'Volunteer drops off', 'Collect at': 'Office front desk' });
	});

	test('a pickup given to a runner or a member names them in Handoff location (2026-12-07)', () => {
		const cells = stackCells(facts({ plans: [plan({ has: 'pickup', giverKind: 'runner', giverName: 'Lea Barcus', deliverTo: null, pickupAt: null })] }));
		expect(cells).toMatchObject({ 'Who delivers': 'Volunteer picks up', 'Handoff location': 'From Lea Barcus' });
	});

	test('"At the shift" (a member on a pickup) says so in Handoff location, with who hands them over (eight-volunteer run)', () => {
		const cells = stackCells(facts({ plans: [plan({ has: 'pickup', giverKind: 'member', giverName: 'Dana Organizer', deliverTo: null, pickupAt: null })] }));
		expect(cells).toMatchObject({ 'Who delivers': 'Volunteer picks up', 'Handoff location': 'At the shift, from Dana Organizer' });
	});

	test('a drop-off with no address given takes the address on People, with the drop-off note after it while the Sheet log has no Delivery instructions (2026-12-07)', async () => {
		const { db, orgId, scoped, stack, keyOf, all } = await logGroup();
		const rowan = await keyOf('Rowan Example');
		await teamMember(db, orgId, 'alex@example.org', 'Alex Sample');
		await scoped.update(schema.person, { home_address: '202 Sample St NW, Washington, DC', unit: '3', drop_off_instructions: 'Leave with the front desk.' }, eq(schema.person.source_key, rowan));
		const s = await stack('Rowan Example');
		await memberPlan(db, orgId, s, rowan, { deliver_to: null });
		await syncStack(db, orgId, s);
		const [w] = (await all()).filter((x) => x.record_key === `stack:${s}`);
		expect(w.cells['Handoff location']).toBe('202 Sample St NW, Washington, DC, 3. Leave with the front desk.');
	});

	test('with a Delivery instructions column on the Sheet log, the drop-off note goes there and the address alone to Handoff location (2026-12-09)', async () => {
		const base = sheetLogWorkbook();
		const at = (base[LOG][0] as string[]).indexOf('Handoff location') + 1;
		const { db, orgId, scoped, stack, keyOf, all, drain, cell } = await logGroup('synced', withExtraColumn(base, LOG, 'Delivery instructions', at));
		const rowan = await keyOf('Rowan Example');
		await teamMember(db, orgId, 'alex@example.org', 'Alex Sample');
		await scoped.update(schema.person, { home_address: '202 Sample St NW, Washington, DC', unit: '3', drop_off_instructions: 'Leave with the front desk.' }, eq(schema.person.source_key, rowan));
		const s = await stack('Rowan Example');
		await memberPlan(db, orgId, s, rowan, { deliver_to: null });
		await syncStack(db, orgId, s);
		const [w] = (await all()).filter((x) => x.record_key === `stack:${s}`);
		expect(w.cells['Handoff location']).toBe('202 Sample St NW, Washington, DC, 3');
		expect(w.cells['Delivery instructions']).toBe('Leave with the front desk.');
		await drain(secs(1));
		expect(cell(w.sheet_id, 'Delivery instructions')).toBe('Leave with the front desk.');
		expect(cell(w.sheet_id, 'Handoff location')).toBe('202 Sample St NW, Washington, DC, 3');
	});

	test('since the changeover cleanup (D9-36), a Sheet log still under its old header names does not read', () => {
		const OLD: Record<string, string> = {
			'Drop-off/pickup scheduled': 'Plan to deliver',
			'Handoff location': 'Deliver to',
			'Collection scheduled': 'Due back',
			'Collected on': 'Picked up on',
			'Who collects': 'Who picks up',
			'Collect at': 'Pick up at'
		};
		const wb = Object.entries(OLD).reduce((w, [now, old]) => withRenamedHeader(w, LOG, now, old), sheetLogWorkbook());
		expect(readWorkbook(wb)).toMatchObject({ ok: false, missingHeader: { tab: LOG, header: 'Drop-off/pickup scheduled' } });
	});

	test('since the changeover cleanup (D9-36), a write queued under an old header name is not the app\'s last value under the new one', async () => {
		const { db, orgId, scoped } = await logGroup();
		await scoped.insert(schema.sheet_write, { tab: LOG, sheet_id: 'S0002', kind: 'update', cells: { 'Deliver to': '12 Sample St NE' }, record_key: 'stack:made-up', created_at: new Date() } as never);
		expect(await lastAppValue(db, orgId, LOG, 'S0002', 'Handoff location')).toBeNull();
		expect((await lastAppValues(db, orgId, LOG, 'Handoff location')).has('S0002')).toBe(false);
	});

	test('a drop-off with no address on People says to ask for one (eight-volunteer run)', async () => {
		const { db, orgId, scoped, stack, keyOf, all } = await logGroup();
		const rowan = await keyOf('Rowan Example');
		await teamMember(db, orgId, 'alex@example.org', 'Alex Sample');
		await scoped.update(schema.person, { home_address: null, unit: null, drop_off_instructions: null }, eq(schema.person.source_key, rowan));
		const s = await stack('Rowan Example');
		await memberPlan(db, orgId, s, rowan, { deliver_to: null });
		await syncStack(db, orgId, s);
		const [w] = (await all()).filter((x) => x.record_key === `stack:${s}`);
		expect(w.cells['Handoff location']).toBe('No address yet. Ask the volunteer.');
	});

	test('Collection scheduled is written only from a collection day the organizer chose', () => {
		const named = { returnHow: 'pickup' as const, returnWhere: '12 Sample St NE', collectorName: 'Alex Sample', collectorSetAt: AT };
		const none = stackCells(facts({ plans: [plan(named)] }))!;
		expect('Collection scheduled' in none).toBe(false);
		expect(none).toMatchObject({ 'Who collects': 'Alex Sample', 'Collect at': '12 Sample St NE' });
		expect(stackCells(facts({ plans: [plan({ ...named, collectOn: '2025-12-20' })] }))).toMatchObject({ 'Collection scheduled': '2025-12-20' });
	});

	test('a stack of own sheets writes nothing until a report has a count above 0, then claims a row with Notes "Own sheets"', () => {
		const own = plan({ has: 'have', giverKind: 'own', giverName: null });
		expect(stackCells(facts({ plans: [own] }))).toBeNull();
		expect(stackCells(facts({ plans: [own], reports: [report({ signatures: 0 })] }))).toBeNull();
		const cells = stackCells(facts({ plans: [own], reports: [report({ signatures: 12, reportDate: '2025-12-06' })] }))!;
		expect(cells.Notes).toBe('Own sheets');
		expect(cells.Circulator).toBeTruthy();
		expect('Who delivers' in cells).toBe(false);
	});

	test('an undelivered linked stack switched to own sheets writes Sheets = 0 and Asked for <n>, not needed: has sheets (C)', () => {
		const own = plan({ has: 'have', sheets: null, giverKind: null, giverName: null, assignedAt: null });
		expect(stackCells(facts({ sheets: null, plans: [own], askedNotNeeded: 5 }))).toEqual({
			Circulator: 'Rowan Example',
			Sheets: '0',
			Notes: 'Asked for 5, not needed: has sheets'
		});
		// Once delivered, it returns null and never overwrites the row.
		expect(stackCells(facts({ sheets: null, plans: [own], deliveredOn: '2025-12-03', askedNotNeeded: 5 }))).toBeNull();
	});

	test('a request with a giver named keeps Who delivers when it switches to own sheets, so the giver can be told (2026-12-11)', () => {
		const given = plan({ has: 'have', sheets: null, giverKind: 'runner', giverName: 'Jordan Runner', assignedAt: new Date('2025-12-02T12:00:00Z') });
		const cells = stackCells(facts({ sheets: 6, plans: [given], askedNotNeeded: 6 }))!;
		expect(cells['Who delivers']).toBe('Jordan Runner');
		expect(cells.Sheets).toBe('0');
		expect(cells.Notes).toBe('Asked for 6, not needed: has sheets');
	});

	test('the count is never written to the Sheet log: the workbook sums Shifts by Stack ID (2026-12-08)', () => {
		const cells = stackCells(
			facts({
				reports: [report({ shiftDate: '2025-12-06', signatures: 34, reportDate: '2025-12-06' })]
			})
		)!;
		expect('Signatures reported' in cells).toBe(false);
		expect('Reported on' in cells).toBe(false);
		expect('Petition Keeper' in cells).toBe(false);
	});

	test('only a pickup or a drop-off writes before a giver is named; print, unsure and own sheets wait (2026-12-09)', () => {
		const none = { giverKind: null, giverName: null, assignedAt: null };
		for (const has of ['print', 'unsure', null] as const) expect(stackCells(facts({ plans: [plan({ ...none, has })] }))).toBeNull();
		expect(stackCells(facts({ plans: [plan({ ...none, has: 'have' })] }))).toBeNull();
		expect(stackCells(facts({ plans: [plan(none)] }))).not.toBeNull();
		expect(stackCells(facts())).not.toBeNull();
	});

	test('a report naming a keeper or a member sets the collector cells over the sign-up plan', () => {
		const signup = plan({ returnHow: 'pickup', returnWhere: '12 Sample St NE', collectorName: 'Alex Sample', collectorSetAt: AT });
		const handover = stackCells(facts({ plans: [signup], reports: [report({ returnHow: 'handover', handoverName: 'Dana Organizer' })] }))!;
		expect(handover['Who collects']).toBe('Dana Organizer');
		expect('Collect at' in handover).toBe(false);
		const spot = stackCells(
			facts({ plans: [signup], reports: [report({ returnHow: 'dropoff', returnWhere: 'Office front desk', keeperName: 'Dana Organizer' })] })
		)!;
		expect(spot).toMatchObject({ 'Who collects': 'Volunteer drops off', 'Collect at': 'Office front desk' });
		// A report that names nobody leaves the sign-up plan's collector.
		const nobody = stackCells(facts({ plans: [signup], reports: [report({ returnHow: 'pickup', returnWhere: '14 Sample St NE' })] }))!;
		expect(nobody).toMatchObject({ 'Who collects': 'Alex Sample', 'Collect at': '12 Sample St NE' });
	});

	test('the newest plan\'s collector is Who collects', () => {
		const cells = stackCells(
			facts({
				plans: [
					plan({ returnHow: 'pickup', returnWhere: '12 Sample St NE', collectorName: 'Casey Placeholder', collectorSetAt: new Date('2025-12-03T12:00:00Z') }),
					plan({ returnHow: 'pickup', returnWhere: '12 Sample St NE', collectorName: 'Alex Sample', collectorSetAt: new Date('2025-12-02T12:00:00Z') })
				]
			})
		)!;
		expect(cells['Who collects']).toBe('Casey Placeholder');
	});

	test('newest way-back answer wins on pickup-only and delivered stacks, with plain Notes (2026-12-12)', () => {
		const pickupEarly = report({
			bookingKey: 'row:made-up-1',
			shiftDate: '2025-12-05',
			reportDate: '2025-12-05',
			reportAt: new Date('2025-12-05T18:00:00Z'),
			returnHow: 'pickup',
			returnWhere: '300 Example St NE',
			returnWhen: 'Sunday morning'
		});
		const handoverLater = report({
			bookingKey: 'row:made-up-2',
			shiftDate: '2025-12-06',
			reportDate: '2025-12-06',
			reportAt: new Date('2025-12-06T18:00:00Z'),
			returnHow: 'handover',
			handoverName: 'Dana Organizer'
		});
		const dropoffLater = report({
			bookingKey: 'row:made-up-2',
			shiftDate: '2025-12-06',
			reportDate: '2025-12-06',
			reportAt: new Date('2025-12-06T18:00:00Z'),
			returnHow: 'dropoff',
			returnWhere: 'Office front desk',
			keeperName: 'Dana Organizer'
		});
		const pickupLatest = report({
			bookingKey: 'row:made-up-3',
			shiftDate: '2025-12-07',
			reportDate: '2025-12-07',
			reportAt: new Date('2025-12-07T18:00:00Z'),
			returnHow: 'pickup',
			returnWhere: '500 Oak Ave NE',
			returnWhen: 'Monday evening'
		});

		// Pickup-only stack (no delivery plan): pickup then handover -> handover wins, Collect at absent, Notes includes second sentence.
		const pThenH = stackCells(facts({ plans: [], sheets: null, pickupOnly: true, reports: [pickupEarly, handoverLater] }))!;
		expect(pThenH).toEqual({
			Circulator: 'Rowan Example',
			'Who collects': 'Dana Organizer',
			Notes: 'Volunteer will hand sheets to Dana Organizer (2025-12-06). Earlier pickup request no longer needed.'
		});

		// Pickup-only stack: handover then pickup -> pickup wins, Who collects absent, Notes is pickupNote.
		const hThenP = stackCells(facts({ plans: [], sheets: null, pickupOnly: true, reports: [handoverLater, pickupLatest] }))!;
		expect(hThenP).toEqual({
			Circulator: 'Rowan Example',
			'Collect at': '500 Oak Ave NE, Monday evening',
			Notes: 'Volunteer asked for pickup (2025-12-07)'
		});

		// Pickup-only stack: pickup then drop-off -> drop-off wins with second sentence.
		const pThenD = stackCells(facts({ plans: [], sheets: null, pickupOnly: true, reports: [pickupEarly, dropoffLater] }))!;
		expect(pThenD).toEqual({
			Circulator: 'Rowan Example',
			'Who collects': 'Volunteer drops off',
			'Collect at': 'Office front desk',
			Notes: 'Volunteer will drop off sheets at Office front desk (2025-12-06). Earlier pickup request no longer needed.'
		});

		// Single handover / single drop-off with no earlier pickup -> no second sentence.
		const singleH = stackCells(facts({ plans: [], sheets: null, pickupOnly: true, reports: [handoverLater] }))!;
		expect(singleH).toEqual({
			Circulator: 'Rowan Example',
			'Who collects': 'Dana Organizer',
			Notes: 'Volunteer will hand sheets to Dana Organizer (2025-12-06).'
		});
		const singleD = stackCells(facts({ plans: [], sheets: null, pickupOnly: true, reports: [dropoffLater] }))!;
		expect(singleD).toEqual({
			Circulator: 'Rowan Example',
			'Who collects': 'Volunteer drops off',
			'Collect at': 'Office front desk',
			Notes: 'Volunteer will drop off sheets at Office front desk (2025-12-06).'
		});

		// Delivered stack (withCollector): same Notes wording, and newer pickup beats older report's drop-off copied onto the plan.
		const delivPThenH = stackCells(facts({ plans: [plan()], reports: [pickupEarly, handoverLater] }))!;
		expect(delivPThenH['Who collects']).toBe('Dana Organizer');
		expect('Collect at' in delivPThenH).toBe(false);
		expect(delivPThenH.Notes).toBe('Volunteer will hand sheets to Dana Organizer (2025-12-06). Earlier pickup request no longer needed.');

		const delivSingleD = stackCells(facts({ plans: [plan()], reports: [dropoffLater] }))!;
		expect(delivSingleD['Who collects']).toBe('Volunteer drops off');
		expect(delivSingleD['Collect at']).toBe('Office front desk');
		expect(delivSingleD.Notes).toBe('Volunteer will drop off sheets at Office front desk (2025-12-06).');

		const delivDThenP = stackCells(
			facts({
				plans: [plan({ returnHow: 'dropoff', returnWhere: 'Office front desk', keeperName: 'Dana Organizer' })],
				reports: [dropoffLater, pickupLatest]
			})
		)!;
		expect('Who collects' in delivDThenP).toBe(false);
		expect(delivDThenP['Collect at']).toBe('500 Oak Ave NE, Monday evening');
		expect(delivDThenP.Notes).toBe('Volunteer asked for pickup (2025-12-07)');
	});
});

describe('an answer with no giver named reaches the Sheet log (2026-12-09)', () => {
	const unnamed = { giverKind: null, giverName: null, assignedAt: null };

	test('a pickup writes Circulator, Sheets, Volunteer picks up and the place, and never Drop-off/pickup scheduled', () => {
		const pickup = plan({ ...unnamed, has: 'pickup', deliverTo: null, pickupAt: 'Campaign office' });
		expect(stackCells(facts({ plans: [pickup] }))).toEqual({
			Circulator: 'Rowan Example',
			Sheets: '40',
			'Who delivers': 'Volunteer picks up',
			'Handoff location': 'Campaign office'
		});
		// No place typed: Handoff location stays blank.
		const bare = plan({ ...unnamed, has: 'pickup', deliverTo: null, pickupAt: null });
		expect(stackCells(facts({ plans: [bare] }))).toEqual({
			Circulator: 'Rowan Example',
			Sheets: '40',
			'Who delivers': 'Volunteer picks up'
		});
	});

	test('a drop-off writes Circulator, Sheets and Handoff location, and never Who delivers or Drop-off/pickup scheduled', () => {
		const drop = plan({ ...unnamed, has: 'dropoff', deliverTo: '12 Sample St NE' });
		expect(stackCells(facts({ plans: [drop] }))).toEqual({
			Circulator: 'Rowan Example',
			Sheets: '40',
			'Handoff location': '12 Sample St NE'
		});
	});

	test('Handoff location gets the place only; the drop-off note goes to Delivery instructions when the Sheet log has it (2026-12-09)', () => {
		const home = plan({ ...unnamed, has: 'dropoff', deliverTo: '202 Sample St NW, 3', deliveryNote: 'Leave with the front desk.' });
		expect(stackCells(facts({ plans: [home], instructionsColumn: true }))).toEqual({
			Circulator: 'Rowan Example',
			Sheets: '40',
			'Handoff location': '202 Sample St NW, 3',
			'Delivery instructions': 'Leave with the front desk.'
		});
		// Without the column, the note stays after the place, as before.
		expect(stackCells(facts({ plans: [home] }))).toMatchObject({ 'Handoff location': '202 Sample St NW, 3. Leave with the front desk.' });
		const noAddress = plan({ ...unnamed, has: 'dropoff', deliverTo: 'No address yet. Ask the volunteer.', deliveryNote: 'Ring twice.' });
		expect(stackCells(facts({ plans: [noAddress], instructionsColumn: true }))).toMatchObject({
			'Handoff location': 'No address yet. Ask the volunteer.',
			'Delivery instructions': 'Ring twice.'
		});
		expect(stackCells(facts({ plans: [noAddress] }))).toMatchObject({ 'Handoff location': 'No address yet. Ask the volunteer. Ring twice.' });
		// A named giver's drop-off works the same way.
		expect(stackCells(facts({ plans: [plan({ deliverTo: '202 Sample St NW, 3', deliveryNote: 'Leave with the front desk.' })], instructionsColumn: true }))).toMatchObject({
			'Who delivers': 'Alex Sample',
			'Handoff location': '202 Sample St NW, 3',
			'Delivery instructions': 'Leave with the front desk.'
		});
	});

	test('the count is the stack\'s, else the answer\'s, and the newest answer decides', () => {
		const older = plan({ ...unnamed, has: 'pickup', sheets: 10, pickupAt: 'Campaign office', answeredAt: new Date('2025-12-01T10:00:00Z') });
		const newer = plan({ ...unnamed, has: 'dropoff', sheets: 25, answeredAt: new Date('2025-12-02T10:00:00Z') });
		const cells = stackCells(facts({ sheets: null, plans: [older, newer] }))!;
		expect(cells).toMatchObject({ Sheets: '25', 'Handoff location': '12 Sample St NE' });
		expect('Who delivers' in cells).toBe(false);
		// A newer answer of own sheets waits for a report, as before.
		const have = plan({ ...unnamed, has: 'have', answeredAt: new Date('2025-12-03T10:00:00Z') });
		expect(stackCells(facts({ plans: [older, have] }))).toBeNull();
	});

	test('the collector cells and Collection scheduled still come with the request', () => {
		const p = plan({ ...unnamed, returnHow: 'pickup', returnWhere: '12 Sample St NE', collectorName: 'Alex Sample', collectorSetAt: AT, collectOn: '2025-12-20' });
		expect(stackCells(facts({ plans: [p] }))).toMatchObject({ 'Who collects': 'Alex Sample', 'Collect at': '12 Sample St NE', 'Collection scheduled': '2025-12-20' });
	});

	test('naming a giver gives the giver\'s name and the place, and never a day (2026-12-09)', () => {
		expect(stackCells(facts({ plans: [plan()] }))).toEqual({
			Circulator: 'Rowan Example',
			Sheets: '40',
			'Who delivers': 'Alex Sample',
			'Handoff location': '12 Sample St NE'
		});
		const pickup = plan({ has: 'pickup', giverKind: 'runner', giverName: 'Lea Barcus', deliverTo: null, pickupAt: null });
		expect(stackCells(facts({ plans: [pickup] }))).toEqual({ Circulator: 'Rowan Example', Sheets: '40', 'Who delivers': 'Volunteer picks up', 'Handoff location': 'From Lea Barcus' });
	});

	/** Blake's booking that holds a spot, its shift's day, and a save of the sheets answer as the volunteer gives it. */
	async function blakeAnswers(mode: 'synced' | 'moved' = 'synced') {
		const t = await logGroup(mode);
		await t.db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, t.orgId));
		const blake = await t.keyOf('Blake Sample');
		const [booking] = (await t.scoped.select(schema.booking, eq(schema.booking.person_key, blake))).filter((b) => schema.HOLDS_SPOT.includes(b.state));
		const [shift] = await t.scoped.select(schema.shift, eq(schema.shift.source_key, booking.shift_key));
		let n = 0;
		const save = async (a: { has: 'pickup' | 'dropoff' | 'have'; sheets: number | null; deliverTo?: string | null; wantBy?: string | null; pickupAt?: string | null }) => {
			const r = await saveSheetPlan(
				t.db,
				t.orgId,
				`volunteer:${blake}`,
				[booking.source_key],
				{ deliverTo: null, wantBy: null, pickupAt: null, ...a },
				{ now: secs(++n * 10), writer: t.g.writer }
			);
			expect(r.ok).toBe(true);
		};
		const logWrites = async () => (await t.all()).filter((w) => w.tab === LOG);
		return { ...t, blake, booking, shiftDate: shift.date, save, logWrites };
	}

	test('a pickup answer writes its row at once, with no Drop-off/pickup scheduled', async () => {
		const { save, logWrites, cell } = await blakeAnswers();
		await save({ has: 'pickup', sheets: 25, pickupAt: 'Campaign office' });
		const [w] = await logWrites();
		expect(w).toMatchObject({ sheet_id: 'S0003' });
		expect(w.cells).toEqual({ Circulator: 'Blake Sample', Sheets: '25', 'Who delivers': 'Volunteer picks up', 'Handoff location': 'Campaign office' });
		expect(w.written_at).not.toBeNull();
		expect(cell('S0003', 'Who delivers')).toBe('Volunteer picks up');
	});

	test('a row deleted from the Sheet log comes back on the next read while the booking holds its spot (2026-12-09)', async () => {
		const { save, g, readAt, drain, scoped, booking, stackRow } = await blakeAnswers();
		await save({ has: 'pickup', sheets: 25, pickupAt: 'Campaign office' });
		const h = g.wb[LOG][0] as string[];
		g.wb[LOG] = g.wb[LOG].filter((r) => r[h.indexOf('ID')] !== 'S0003');
		expect(await readAt(secs(100))).toEqual({ ok: true });
		await drain(secs(101));
		const [plan] = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, booking.source_key));
		const s = await stackRow(plan.stack_id!);
		expect(s.unlinked_at).toBeNull();
		expect(s.closed_at).toBeNull();
		expect(s.sheet_log_id).not.toBeNull();
		const row = g.wb[LOG].find((r) => r[h.indexOf('ID')] === s.sheet_log_id);
		expect(row?.[h.indexOf('Circulator')]).toBe('Blake Sample');
		expect(String(row?.[h.indexOf('Sheets')])).toBe('25');
	});

	test('a row deleted after its booking was cancelled does not come back: the stack is closed (2026-12-09)', async () => {
		const { save, g, readAt, drain, scoped, booking, stackRow } = await blakeAnswers();
		await save({ has: 'pickup', sheets: 25, pickupAt: 'Campaign office' });
		const [plan] = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, booking.source_key));
		// Cancelled in the workbook, as a read sees it.
		const sh = g.wb['Shifts'][0] as string[];
		g.wb['Shifts'].find((r) => r[sh.indexOf('ID')] === booking.source_key.replace(/^row:/, ''))![sh.indexOf('Status')] = 'Cancelled';
		const h = g.wb[LOG][0] as string[];
		g.wb[LOG] = g.wb[LOG].filter((r) => r[h.indexOf('ID')] !== 'S0003');
		const rows = g.wb[LOG].length;
		await readAt(secs(100));
		await drain(secs(101));
		expect((await stackRow(plan.stack_id!)).closed_at).not.toBeNull();
		expect(g.wb[LOG].filter((r) => r[h.indexOf('Circulator')] === 'Blake Sample')).toEqual([]);
		expect(g.wb[LOG].length).toBe(rows);
	});

	test('a drop-off answer writes the address, and no Who delivers and no day, even with a day wanted', async () => {
		const { save, logWrites, cell } = await blakeAnswers();
		await save({ has: 'dropoff', sheets: 30, deliverTo: '12 Sample St NE', wantBy: '2025-12-03' });
		const [w] = await logWrites();
		expect(w.cells).toEqual({ Circulator: 'Blake Sample', Sheets: '30', 'Handoff location': '12 Sample St NE' });
		expect(cell('S0003', 'Drop-off/pickup scheduled') ?? '').toBe('');
		expect(cell('S0003', 'Who delivers') ?? '').toBe('');
	});

	test('a Who delivers typed in the workbook survives every later save', async () => {
		const { save, setCell, readAt, cell, logWrites } = await blakeAnswers();
		await save({ has: 'dropoff', sheets: 30, deliverTo: '12 Sample St NE' });
		setCell('S0003', 'Who delivers', 'Casey Mock');
		expect(await readAt(secs(100))).toEqual({ ok: true });
		const before = (await logWrites()).length;
		// A new count: only Sheets is written.
		await save({ has: 'dropoff', sheets: 35, deliverTo: '12 Sample St NE' });
		const after = (await logWrites()).slice(before);
		expect(after.map((w) => w.cells)).toEqual([{ Sheets: '35' }]);
		expect(String(cell('S0003', 'Sheets'))).toBe('35');
		expect(cell('S0003', 'Who delivers')).toBe('Casey Mock');
		// Turned into a pickup: Volunteer picks up would write over Dennis's words, so it is not sent.
		await readAt(secs(200));
		await save({ has: 'pickup', sheets: 35, pickupAt: 'Campaign office' });
		expect(cell('S0003', 'Who delivers')).toBe('Casey Mock');
		expect(cell('S0003', 'Handoff location')).toBe('Campaign office');
		for (const w of await logWrites()) expect(w.cells['Who delivers'] ?? 'not sent').toBe('not sent');
	});

	test('a pickup turned into a drop-off clears the Volunteer picks up the app wrote', async () => {
		const { save, readAt, cell, logWrites } = await blakeAnswers();
		await save({ has: 'pickup', sheets: 25, pickupAt: 'Campaign office' });
		expect(cell('S0003', 'Who delivers')).toBe('Volunteer picks up');
		await readAt(secs(100));
		await save({ has: 'dropoff', sheets: 25, deliverTo: '12 Sample St NE', wantBy: '2025-12-03' });
		const last = (await logWrites()).at(-1)!;
		expect(last.cells).toEqual({ 'Who delivers': '', 'Handoff location': '12 Sample St NE' });
		expect(cell('S0003', 'Who delivers')).toBe('');
		expect(cell('S0003', 'Handoff location')).toBe('12 Sample St NE');
		expect(cell('S0003', 'Circulator')).toBe('Blake Sample');
	});

	test('own sheets write nothing until a report, and a moved group writes nothing', async () => {
		const synced = await blakeAnswers();
		await synced.save({ has: 'have', sheets: 20 });
		expect(await synced.logWrites()).toEqual([]);
		const moved = await blakeAnswers('moved');
		await moved.save({ has: 'pickup', sheets: 25, pickupAt: 'Campaign office' });
		expect(await moved.all()).toEqual([]);
	});
});

/** Adds a team member: the display name stands in for the email on the Sheet log. */
async function teamMember(db: Db, orgId: string, email: string, name: string) {
	await forOrg(db, orgId).insert(schema.member, { email, name, role: 'organizer' });
}

/** A plan for one of the stack's bookings, given by a member. */
async function memberPlan(db: Db, orgId: string, stackId: string, personKey: string, extra: Record<string, unknown> = {}) {
	const [p] = await forOrg(db, orgId).insert(schema.sheet_plan, {
		booking_key: `row:made-up-${stackId}`,
		person_key: personKey,
		shift_key: 'shift:made-up',
		has: 'dropoff',
		sheets: 40,
		deliver_to: '12 Sample St NE',
		answered_at: AT,
		answered_by: 'dana@example.org',
		assigned_at: AT,
		giver_kind: 'member',
		giver: 'alex@example.org',
		stack_id: stackId,
		...extra
	} as never);
	return (p as { id: string }).id;
}

describe('syncStack', () => {
	test('changing the plan rewrites the app\'s cells; dropping it blanks them', async () => {
		const { db, orgId, scoped, stack, stackRow, keyOf, drain, readAt, cell, pending } = await logGroup();
		await teamMember(db, orgId, 'alex@example.org', 'Alex Sample');
		const rowan = await stack('Rowan Example');
		const planId = await memberPlan(db, orgId, rowan, await keyOf('Rowan Example'));
		const first = await syncStack(db, orgId, rowan);
		expect(first).toMatchObject({ sheetId: 'S0003', queued: ['Circulator', 'Sheets', 'Who delivers', 'Handoff location'] });
		await drain(secs(1));
		await readAt(secs(2));
		expect(cell('S0003', 'Who delivers')).toBe('Alex Sample');

		await scoped.update(schema.sheet_plan, { deliver_to: '14 Sample St NE', giver_day: '2025-12-11' }, eq(schema.sheet_plan.id, planId));
		expect((await syncStack(db, orgId, rowan))?.queued).toEqual(['Handoff location']);
		await drain(secs(3));
		await readAt(secs(4));
		expect(cell('S0003', 'Handoff location')).toBe('14 Sample St NE');

		// The giver is dropped (an Undo): the row goes back to the request's own cells (2026-12-09), so the giver's name goes blank.
		await scoped.update(schema.sheet_plan, { assigned_at: null, giver_kind: null, giver: null }, eq(schema.sheet_plan.id, planId));
		expect((await syncStack(db, orgId, rowan))?.queued.sort()).toEqual(['Who delivers']);
		expect(Object.values((await pending())[0].cells).every((v) => v === '')).toBe(true);
		await drain(secs(5));
		await readAt(secs(6));
		expect(cell('S0003', 'Circulator')).toBe('Rowan Example');
		expect(cell('S0003', 'Who delivers')).toBe('');

		// The plan leaves the stack: every cell the app wrote goes back to blank, and the row is let go.
		await scoped.update(schema.sheet_plan, { stack_id: null }, eq(schema.sheet_plan.id, planId));
		const r = await syncStack(db, orgId, rowan);
		expect(r?.queued.sort()).toEqual(['Circulator', 'Handoff location', 'Sheets']);
		expect(Object.values((await pending())[0].cells).every((v) => v === '')).toBe(true);
		expect((await stackRow(rowan)).sheet_log_id).toBeNull();
		await drain(secs(7));
		expect(cell('S0003', 'Circulator')).toBe('');
		expect(cell('S0003', 'Handoff location')).toBe('');
	});

	test('a drop spot\'s keeper is written by display name, never an email', async () => {
		const { db, orgId, stack, keyOf, pending } = await logGroup();
		await teamMember(db, orgId, 'alex@example.org', 'Alex Sample');
		await teamMember(db, orgId, 'dana@example.org', 'Dana Organizer');
		await db.update(schema.org).set({ drop_spots: [{ name: 'Office front desk', taker: 'dana@example.org' }] }).where(eq(schema.org.id, orgId));
		const rowan = await stack('Rowan Example');
		await memberPlan(db, orgId, rowan, await keyOf('Rowan Example'), { return_how: 'dropoff', return_where: 'office front desk' });
		await syncStack(db, orgId, rowan);
		const [w] = await pending();
		expect(w.cells).toMatchObject({ 'Who delivers': 'Alex Sample', 'Who collects': 'Volunteer drops off', 'Collect at': 'office front desk' });
		expect(JSON.stringify(w.cells)).not.toContain('@');
	});

	test('a stack whose answer is not a pickup or a drop-off takes no row before a giver is named', async () => {
		const { db, orgId, stack, stackRow, keyOf, all } = await logGroup();
		const rowan = await stack('Rowan Example', 30);
		await memberPlan(db, orgId, rowan, await keyOf('Rowan Example'), { has: 'unsure', deliver_to: null, assigned_at: null, giver_kind: null, giver: null });
		expect(await syncStack(db, orgId, rowan)).toBeNull();
		expect((await stackRow(rowan)).sheet_log_id).toBeNull();
		expect(await all()).toEqual([]);
	});
});

describe('the link check on a synced read (W5)', () => {
	test('a read that finds another Circulator on the linked row drops the link', async () => {
		const { db, orgId, scoped, stack, stackRow, queue, drain, readAt, setCell, all } = await logGroup();
		const rowan = await stack('Rowan Example');
		await queue(rowan, CLAIM);
		await drain(secs(1));
		await readAt(secs(2));
		expect((await stackRow(rowan)).sheet_log_id).toBe('S0003');
		// Dennis types Morgan into Rowan's row.
		setCell('S0003', 'Circulator', 'Morgan Fixture');
		await readAt(secs(3));
		const s = await stackRow(rowan);
		expect(s.sheet_log_id).toBeNull();
		expect(s.unlinked_at).not.toBeNull();
		// No booking or ask wants this stack, so the read's repair closes it (2026-12-09).
		expect(s.closed_at).not.toBeNull();
		const before = (await all()).length;
		expect(await all()).toHaveLength(before);
		// The check answers the stacks it let go.
		await scoped.update(schema.sheet_stack, { sheet_log_id: 'S0003', unlinked_at: null, closed_at: null }, eq(schema.sheet_stack.id, rowan));
		expect(await checkStackLinks(db, orgId, secs(4))).toEqual([rowan]);
	});

	test('a read that no longer finds the linked row drops the link', async () => {
		const { g, stack, stackRow, queue, drain, readAt } = await logGroup();
		const rowan = await stack('Rowan Example');
		await queue(rowan, CLAIM);
		await drain(secs(1));
		const h = g.wb[LOG][0] as string[];
		g.wb[LOG] = g.wb[LOG].filter((r) => r[h.indexOf('ID')] !== 'S0003');
		await readAt(secs(2));
		const s = await stackRow(rowan);
		expect(s.sheet_log_id).toBeNull();
		expect(s.unlinked_at).not.toBeNull();
	});

	test('a claim racing a read keeps its link', async () => {
		const { db, orgId, stack, stackRow, queue, readAt } = await logGroup();
		const rowan = await stack('Rowan Example');
		await queue(rowan, CLAIM);
		// The read shows the row with only its ID: the claim has not gone out.
		await readAt(secs(1));
		const s = await stackRow(rowan);
		expect(s.sheet_log_id).toBe('S0003');
		expect(s.unlinked_at).toBeNull();
		const open = await forOrg(db, orgId).select(schema.sheet_log_open);
		expect(open.map((o) => o.sheet_id)).toEqual(['S0004']);
	});

	test('a read that shows Picked up on closes the stack', async () => {
		const { stack, stackRow, queue, drain, readAt, setCell } = await logGroup();
		const morgan = await stack('Morgan Fixture', 30);
		await queue(morgan, { 'Handoff location': '12 Sample St NE' });
		await drain(secs(1));
		setCell('S0002', 'Collected on', 46002);
		await readAt(secs(2));
		const s = await stackRow(morgan);
		expect(s.closed_at).not.toBeNull();
		expect(s.unlinked_at).toBeNull();
		// The next booking's stack starts on a new row: a row picked up is not linked again.
		const next = await stack('Morgan Fixture', 30);
		expect((await queue(next, { Circulator: 'Morgan Fixture', Sheets: '30' })).sheetId).toBe('S0003');
	});

	test('a stack given before any write takes its row on the next read, adding one when none is open', async () => {
		const { db, orgId, stack, stackRow, queue, keyOf, drain, readAt, pending } = await logGroup();
		await queue(await stack('Rowan Example'), CLAIM);
		await queue(await stack('Rowan Example'), CLAIM);
		await drain(secs(1));
		const waiting = await stack('Rowan Example');
		await assigned(db, orgId, waiting, await keyOf('Rowan Example'));
		await readAt(secs(2));
		const id = (await stackRow(waiting)).sheet_log_id!;
		expect(id).toMatch(/^[A-Za-z0-9_-]{12}$/);
		const [w] = await pending();
		expect(w).toMatchObject({ sheet_id: id, kind: 'append', cells: { Circulator: 'Rowan Example', Sheets: '40' } });
	});

	test('a row typed in other case for the person links, its writes land, and the check keeps it', async () => {
		const wb = sheetLogWorkbook();
		const sh = wb[LOG][0] as string[];
		wb[LOG].push(sh.map((x) => (x === 'ID' ? 'S0005' : x === 'Circulator' ? 'rowan example' : x === 'Sheets' ? 40 : null)));
		const { stack, stackRow, queue, drain, readAt, all, cell } = await logGroup('synced', wb);
		const rowan = await stack('Rowan Example');
		const r = await queue(rowan, { ...CLAIM, 'Handoff location': '12 Sample St NE' });
		expect(r).toEqual({ sheetId: 'S0005', queued: ['Handoff location'], skipped: [] });
		expect((await all())[0].expect?.Circulator).toBe('rowan example');
		expect(await drain(secs(1))).toEqual({ written: 1, failed: 0 });
		expect(cell('S0005', 'Handoff location')).toBe('12 Sample St NE');
		await readAt(secs(2));
		expect((await stackRow(rowan)).sheet_log_id).toBe('S0005');
		expect((await stackRow(rowan)).unlinked_at).toBeNull();
	});
});

describe('the link rules from the review of the writer', () => {
	test('a row picked up is not an open stack', async () => {
		const wb = sheetLogWorkbook();
		const sh = wb[LOG][0] as string[];
		wb[LOG].push(sh.map((x) => (x === 'ID' ? 'S0005' : x === 'Circulator' ? 'Rowan Example' : x === 'Collected on' ? 46003 : null)));
		const { stack, queue } = await logGroup('synced', wb);
		expect((await queue(await stack('Rowan Example'), CLAIM)).sheetId).toBe('S0003');
	});

	test('a claim for another name is refused', async () => {
		const { stack, stackRow, queue, all } = await logGroup();
		const rowan = await stack('Rowan Example');
		expect(await queue(rowan, { Circulator: 'Morgan Fixture', Sheets: '40' })).toEqual({
			sheetId: null,
			queued: [],
			skipped: [{ header: null, why: 'no-circulator' }]
		});
		expect((await stackRow(rowan)).sheet_log_id).toBeNull();
		expect(await all()).toEqual([]);
	});

	test('a clear on a stack with no row links nothing', async () => {
		const { stack, stackRow, queue, all } = await logGroup();
		const morgan = await stack('Morgan Fixture', 30);
		expect(await queue(morgan, { 'Who delivers': '' }, { clear: true })).toEqual({ sheetId: null, queued: [], skipped: [] });
		expect((await stackRow(morgan)).sheet_log_id).toBeNull();
		expect(await all()).toEqual([]);
	});

	test('a Sheet log write held for a gone row has its own words', async () => {
		const { db, orgId, stack, queue, drain } = await logGroup();
		const morgan = await stack('Morgan Fixture', 30);
		await queue(morgan, { 'Handoff location': '12 Sample St NE' });
		await drain(secs(1), scripted([{ ok: false, why: 'no-row' }]));
		const held = (await writeProblems(db, orgId)).filter((p) => p.kind === 'held');
		expect(held.map((p) => p.words)).toEqual([HELD_NO_ROW_WORDS]);
		expect(HELD_NO_ROW_WORDS).toBe('Held: the row is gone from the Sheet log');
	});
});

describe('the workbook\'s giver and other words (S14, W11)', () => {
	/** The made-up workbook with a Sheet log row for Blake, whose Who delivers Dennis typed. */
	function blakeWorkbook() {
		const wb = sheetLogWorkbook();
		const sh = wb[LOG][0] as string[];
		wb[LOG].push(sh.map((x) => (x === 'ID' ? 'S0005' : x === 'Circulator' ? 'Blake Sample' : x === 'Sheets' ? 20 : x === 'Who delivers' ? 'Casey Mock' : null)));
		return wb;
	}

	test('the workbook giver: Who delivers on the open stack, and only there (Shifts Deliverer went 2026-12-08; its column 2026-12-10)', async () => {
		const { db, orgId, scoped, keyOf } = await logGroup('synced', blakeWorkbook());
		const bookings = await scoped.select(schema.booking);
		const blake = await keyOf('Blake Sample');
		const avery = await keyOf('Avery Example');
		const averys = bookings.filter((b) => b.person_key === avery);
		expect(averys.length).toBeGreaterThan(0);
		const givers = await workbookGivers(db, orgId);
		const blakes = bookings.filter((b) => b.person_key === blake);
		expect(blakes.length).toBeGreaterThan(0);
		for (const b of blakes) expect(givers.get(b.source_key)).toBe('Casey Mock');
		expect(givers.has(averys[0].source_key)).toBe(false);
		for (const b of averys.slice(1)) expect(givers.has(b.source_key)).toBe(false);
		const collectors = await workbookCollectors(db, orgId);
		expect(collectors.has(blake)).toBe(false);
	});

	test('the batched last app value agrees with the per-row one on every row', async () => {
		const { db, orgId, stack, queue, drain, scoped } = await logGroup();
		const rowan = await stack('Rowan Example');
		await queue(rowan, { ...CLAIM, 'Who delivers': 'Alex Sample' });
		await queue(rowan, { 'Who delivers': 'Dana Organizer' });
		await drain(secs(1));
		const morgan = await stack('Morgan Fixture', 30);
		await queue(morgan, { 'Handoff location': '12 Sample St NE' });
		const all = await lastAppValues(db, orgId, LOG, 'Who delivers');
		const ids = new Set((await scoped.select(schema.sheet_write)).map((w) => w.sheet_id));
		expect(ids.size).toBeGreaterThan(1);
		for (const id of ids) expect(all.get(id) ?? null).toBe(await lastAppValue(db, orgId, LOG, id, 'Who delivers'));
		expect([...all.values()]).toContain('Dana Organizer');
	});

	test('a Who delivers still holding the app\'s value for an unassigned plan is not a giver', async () => {
		const { db, orgId, scoped, stack, keyOf, drain, readAt } = await logGroup();
		await teamMember(db, orgId, 'alex@example.org', 'Alex Sample');
		const blake = await keyOf('Blake Sample');
		const s = await stack('Blake Sample');
		const planId = await memberPlan(db, orgId, s, blake, { return_how: 'pickup', return_where: '12 Sample St NE', collector: 'alex@example.org' });
		await syncStack(db, orgId, s);
		await drain(secs(1));
		await readAt(secs(2));
		const bookings = (await scoped.select(schema.booking)).filter((b) => b.person_key === blake);
		expect(bookings.length).toBeGreaterThan(0);
		let givers = await workbookGivers(db, orgId);
		for (const b of bookings) expect(givers.get(b.source_key)).toBe('Alex Sample');
		expect((await workbookCollectors(db, orgId)).get(blake)).toBe('Alex Sample');
		// Undone in the app; the reverse has not gone out yet.
		await scoped.update(schema.sheet_plan, { assigned_at: null, giver_kind: null, giver: null }, eq(schema.sheet_plan.id, planId));
		givers = await workbookGivers(db, orgId);
		for (const b of bookings) expect(givers.has(b.source_key)).toBe(false);
	});

	test('other words: Dennis\'s value is listed with the app\'s', async () => {
		const { db, orgId, stack, keyOf, drain, readAt, setCell } = await logGroup();
		await teamMember(db, orgId, 'alex@example.org', 'Alex Sample');
		const blake = await keyOf('Blake Sample');
		const s = await stack('Blake Sample');
		await memberPlan(db, orgId, s, blake);
		await syncStack(db, orgId, s);
		await drain(secs(1));
		setCell('S0003', 'Who delivers', 'Morgan Fixture');
		await readAt(secs(2));
		expect(await sheetLogDiffers(db, orgId)).toEqual([{ stackId: s, personKey: blake, header: 'Who delivers', app: 'Alex Sample', workbook: 'Morgan Fixture' }]);
		// The person page asks about one person and two columns only.
		expect(await sheetLogDiffers(db, orgId, { personKey: blake, headers: ['Who delivers'] })).toHaveLength(1);
		expect(await sheetLogDiffers(db, orgId, { personKey: await keyOf('Avery Example') })).toEqual([]);
		expect(await sheetLogDiffers(db, orgId, { personKey: blake, headers: ['Who collects'] })).toEqual([]);
	});
});

// ---- Task 12h: keeping the Sheet log honest after edits, cancels and Undo (W5, W11, W12) ----

describe('keeping the Sheet log honest (W5, W11, W12)', () => {
	const BY = 'dana@example.org';
	const NOW = new Date('2025-12-04T15:00:00Z');
	const groupRow = async (db: Db, orgId: string) => (await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0];
	const items = async (db: Db, orgId: string) => (await needsFor(db, await groupRow(db, orgId), NOW)).items;
	const logWrites = async (db: Db, orgId: string) => (await forOrg(db, orgId).select(schema.sheet_write)).filter((w) => w.tab === LOG);

	/** Blake's stack on the Sheet log: a plan Alex gives on one of Blake's bookings, written, landed and read back. */
	async function blakeOnLog(mode: 'synced' | 'moved' = 'synced') {
		const t = await logGroup(mode);
		await teamMember(t.db, t.orgId, 'alex@example.org', 'Alex Sample');
		await teamMember(t.db, t.orgId, 'dana@example.org', 'Dana Organizer');
		const blake = await t.keyOf('Blake Sample');
		const [booking] = (await t.scoped.select(schema.booking, eq(schema.booking.person_key, blake))).filter((b) => schema.HOLDS_SPOT.includes(b.state));
		const s = await t.stack('Blake Sample');
		const planId = await memberPlan(t.db, t.orgId, s, blake, { booking_key: booking.source_key });
		await syncStack(t.db, t.orgId, s);
		await t.drain(secs(1));
		await t.readAt(secs(2));
		return { ...t, blake, booking, s, planId };
	}

	/** The organizer cancels the booking the day before its shift. */
	async function cancel(t: Awaited<ReturnType<typeof blakeOnLog>>) {
		const g = await groupRow(t.db, t.orgId);
		const [shift] = await t.scoped.select(schema.shift, eq(schema.shift.source_key, t.booking.shift_key));
		const dayBefore = zonedInstant(addDays(shift.date, -1), '12:00', g.time_zone);
		return answer(t.db, t.orgId, g.time_zone, t.booking.source_key, 'cancel', { by: BY, as: 'organizer' }, dayBefore, t.g.writer);
	}

	/** Names a giver on each plan in one batch, as `markAssigned` does, and writes the stack. */
	async function nameGiver(db: Db, orgId: string, planIds: string[], giver: string, stackId: string) {
		return inGroup(db, orgId, async (t) => {
			const batch = newBatch();
			let change = '';
			for (const id of planIds) {
				const r = await updateTracked(t, orgId, { by: BY, words: 'Sheets for Blake.', batch }, 'sheet_plan', id, {
					assigned_at: new Date(),
					giver_kind: 'member',
					giver
				});
				change = r!.change;
			}
			await syncStack(t, orgId, stackId);
			return change;
		});
	}

	test('a stack whose row changed is linked again by the read itself, with no item (2026-12-09)', async () => {
		const { db, orgId, s, setCell, readAt, drain, stackRow, cell } = await blakeOnLog();
		expect((await stackRow(s)).sheet_log_id).toBe('S0003');
		// Dennis types Morgan into Blake's row.
		setCell('S0003', 'Circulator', 'Morgan Fixture');
		await readAt(secs(3));
		await drain(secs(4));
		// Blake's booking still holds its spot: the stack claims the next open row and writes it.
		expect(await stackRow(s)).toMatchObject({ sheet_log_id: 'S0004', unlinked_at: null, closed_at: null });
		expect(cell('S0004', 'Circulator')).toBe('Blake Sample');
		expect(cell('S0003', 'Circulator')).toBe('Morgan Fixture');
		expect((await items(db, orgId)).some((i) => i.id.startsWith('stack-changed:'))).toBe(false);
	});

	test('a dropped stack is still an item with Link again until a read mends it', async () => {
		const { db, orgId, s, scoped } = await blakeOnLog();
		await scoped.update(schema.sheet_stack, { sheet_log_id: null, unlinked_at: secs(3) }, eq(schema.sheet_stack.id, s));
		const item = (await items(db, orgId)).find((i) => i.id === `stack-changed:${s}`);
		expect(item).toMatchObject({
			kind: 'sheetlog',
			words: "Blake's stack on the Sheet log changed. The app stopped writing to it.",
			actions: [{ label: 'Link again', post: '/updates?/linkagain', fields: { stack: s } }]
		});
		expect(await linkAgain(db, orgId, BY, s)).toMatchObject({ ok: true });
		expect((await items(db, orgId)).some((i) => i.id.startsWith('stack-changed:'))).toBe(false);
	});

	test('Link again links or claims and writes again', async () => {
		const { db, orgId, s, setCell, readAt, stackRow, pending, drain, cell, scoped } = await blakeOnLog();
		setCell('S0003', 'Circulator', 'Morgan Fixture');
		// The read sees Morgan's row with the stack held aside, then the stack is dropped
		// as the drain drops it, before any read mends it.
		await scoped.update(schema.sheet_stack, { closed_at: secs(2) }, eq(schema.sheet_stack.id, s));
		await readAt(secs(3));
		await scoped.update(schema.sheet_stack, { closed_at: null, sheet_log_id: null, unlinked_at: secs(3) }, eq(schema.sheet_stack.id, s));
		expect(await pending()).toEqual([]);
		// Claims: Blake has no open row of his own, so the lowest open row is taken, Circulator and Sheets together.
		const r = await linkAgain(db, orgId, BY, s);
		expect(r).toMatchObject({ ok: true, words: "Linked Blake's stack on the Sheet log again.", queued: true });
		expect(await stackRow(s)).toMatchObject({ sheet_log_id: 'S0004', unlinked_at: null });
		const [w] = await pending();
		expect(w).toMatchObject({ sheet_id: 'S0004', expect: { Circulator: '' }, cells: { Circulator: 'Blake Sample', Sheets: '40', 'Who delivers': 'Alex Sample' } });
		await drain(secs(4));
		expect(cell('S0004', 'Who delivers')).toBe('Alex Sample');
		// The press is a history line, with Undo.
		const lines = await scoped.select(schema.change, eq(schema.change.record_key, s));
		expect(lines.map((l) => l.words)).toEqual(["Linked Blake's stack on the Sheet log again."]);

		// Links: Dennis moves Blake to a row of his own, and the read itself links that row (2026-12-09).
		const t = await blakeOnLog();
		t.setCell('S0003', 'Circulator', 'Morgan Fixture');
		t.setCell('S0004', 'Circulator', 'Blake Sample');
		await t.readAt(secs(3));
		expect((await t.stackRow(t.s)).sheet_log_id).toBe('S0004');
		const [linked] = await t.pending();
		expect(linked.expect?.Circulator).toBe('Blake Sample');
		expect(linked.cells).not.toHaveProperty('Circulator');
	});

	test('a synced cancel never clears the Sheet log by itself', async () => {
		const t = await blakeOnLog();
		const { db, orgId, booking, scoped, s } = t;
		const before = (await logWrites(db, orgId)).length;
		expect(await cancel(t)).toMatchObject({ ok: true });
		expect(await logWrites(db, orgId)).toHaveLength(before);
		const [shift] = await scoped.select(schema.shift, eq(schema.shift.source_key, booking.shift_key));
		const item = (await items(db, orgId)).find((i) => i.id === `stack-cancelled:${booking.source_key}`);
		expect(item).toMatchObject({
			kind: 'sheetlog',
			words: `Blake cancelled ${weekdayWords(shift.date)}. Their stack on the Sheet log (40 sheets, Alex) is still planned.`,
			actions: [
				{ label: "Clear the app's cells", post: '/updates?/clearcells', fields: { booking: booking.source_key } },
				{ label: 'Keep it', post: '/updates?/keepstack', fields: { booking: booking.source_key } }
			]
		});
		// The plan stays on the stack until a key is pressed.
		expect((await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.stack_id, s))).length).toBe(1);
	});

	test('Clear the app\'s cells blanks only the app\'s values', async () => {
		const t = await blakeOnLog();
		const { db, orgId, booking, planId, setCell, readAt, pending, drain, cell, scoped } = t;
		expect(await cancel(t)).toMatchObject({ ok: true });
		await drain(secs(4));
		expect((await items(db, orgId)).some((i) => i.id === `stack-cancelled:${booking.source_key}`)).toBe(true);
		// Dennis typed a Due back of his own.
		setCell('S0003', 'Collection scheduled', '2025-12-20');
		await readAt(secs(5));
		const r = await clearStackCells(db, orgId, BY, booking.source_key);
		expect(r).toMatchObject({ ok: true, queued: true });
		const [w] = await pending();
		expect(w.sheet_id).toBe('S0003');
		expect(Object.keys(w.cells).sort()).toEqual(['Circulator', 'Handoff location', 'Sheets', 'Who delivers']);
		expect(Object.values(w.cells).every((v) => v === '')).toBe(true);
		await drain(secs(6));
		expect(cell('S0003', 'Who delivers')).toBe('');
		expect(cell('S0003', 'Collection scheduled')).toBe('2025-12-20');
		const [p] = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.id, planId));
		expect(p.stack_id).toBeNull();
		expect((await items(db, orgId)).some((i) => i.id.startsWith('stack-cancelled:'))).toBe(false);
		// Tracked, with Undo.
		const [line] = await scoped.select(schema.change, eq(schema.change.id, r.ok ? r.change : ''));
		expect(line).toMatchObject({ table_name: 'sheet_plan', record_key: planId });
	});

	test('Keep it leaves the row and drops the item', async () => {
		const t = await blakeOnLog();
		const { db, orgId, booking, planId, scoped, drain, cell } = t;
		expect(await cancel(t)).toMatchObject({ ok: true });
		await drain(secs(4));
		expect((await items(db, orgId)).some((i) => i.id === `stack-cancelled:${booking.source_key}`)).toBe(true);
		const before = (await logWrites(db, orgId)).length;
		const r = await keepStack(db, orgId, BY, booking.source_key);
		expect(r).toMatchObject({ ok: true, queued: false });
		expect(await logWrites(db, orgId)).toHaveLength(before);
		expect(cell('S0003', 'Who delivers')).toBe('Alex Sample');
		const [p] = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.id, planId));
		expect(p.stack_id).toBeNull();
		expect((await items(db, orgId)).some((i) => i.id.startsWith('stack-cancelled:'))).toBe(false);
		expect(await scoped.select(schema.change, eq(schema.change.id, r.ok ? r.change : ''))).toHaveLength(1);
	});

	test('Undo of naming the giver writes the earlier value or a blank', async () => {
		const { db, orgId, scoped, stack, keyOf, drain, readAt, cell, pending, stackRow } = await logGroup();
		await teamMember(db, orgId, 'alex@example.org', 'Alex Sample');
		await teamMember(db, orgId, 'dana@example.org', 'Dana Organizer');
		const blake = await keyOf('Blake Sample');
		const s = await stack('Blake Sample');
		// Two bookings on one stack, no giver named yet.
		const unnamed = { assigned_at: null, giver_kind: null, giver: null };
		const plans = [
			await memberPlan(db, orgId, s, blake, { ...unnamed, booking_key: 'row:made-up-a' }),
			await memberPlan(db, orgId, s, blake, { ...unnamed, booking_key: 'row:made-up-b' })
		];
		await nameGiver(db, orgId, plans, 'alex@example.org', s);
		await drain(secs(1));
		await readAt(secs(2));
		expect(cell('S0003', 'Who delivers')).toBe('Alex Sample');
		const second = await nameGiver(db, orgId, plans, 'dana@example.org', s);
		await drain(secs(3));
		await readAt(secs(4));
		expect(cell('S0003', 'Who delivers')).toBe('Dana Organizer');

		// Undo the second naming: every plan of the batch goes back, and the earlier value is written.
		expect(await undoWithSheetLog(db, orgId, second, BY)).toEqual({ ok: true, words: 'Undone. Sheets for Blake.' });
		for (const id of plans) expect((await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.id, id)))[0].giver).toBe('alex@example.org');
		expect((await pending())[0].cells).toEqual({ 'Who delivers': 'Alex Sample' });
		await drain(secs(5));
		await readAt(secs(6));
		expect(cell('S0003', 'Who delivers')).toBe('Alex Sample');

		// Undo the first: no giver is left, so the row goes back to the drop-off request (2026-12-09): the app's Who delivers goes blank.
		const first = (await scoped.select(schema.change)).find((l) => l.table_name === 'sheet_plan' && l.after?.giver === 'alex@example.org' && !l.undoes)!;
		expect(await undoWithSheetLog(db, orgId, first.id, BY)).toMatchObject({ ok: true });
		for (const id of plans) expect((await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.id, id)))[0].giver).toBeNull();
		const [w] = await pending();
		expect(w.cells).toEqual({ 'Who delivers': '' });
		await drain(secs(7));
		expect(cell('S0003', 'Who delivers')).toBe('');
		expect(cell('S0003', 'Circulator')).toBe('Blake Sample');
		expect(cell('S0003', 'Handoff location')).toBe('12 Sample St NE');
		expect((await stackRow(s)).sheet_log_id).toBe('S0003');
		expect((await scoped.select(schema.change)).some((l) => l.sheet_log_kept)).toBe(false);
	});

	test('Undo the guards refuse still reverts the app and says the Sheet log kept Dennis\'s words', async () => {
		const { db, orgId, scoped, stack, keyOf, drain, readAt, setCell, cell } = await logGroup();
		await teamMember(db, orgId, 'alex@example.org', 'Alex Sample');
		const blake = await keyOf('Blake Sample');
		const s = await stack('Blake Sample');
		const planId = await memberPlan(db, orgId, s, blake, { assigned_at: null, giver_kind: null, giver: null });
		const change = await nameGiver(db, orgId, [planId], 'alex@example.org', s);
		await drain(secs(1));
		// Dennis retypes Who delivers.
		setCell('S0003', 'Who delivers', 'Morgan Fixture');
		await readAt(secs(2));
		expect(await undoWithSheetLog(db, orgId, change, BY)).toEqual({ ok: true, words: KEPT_WORDS });
		expect(KEPT_WORDS).toBe("Undone. The Sheet log kept Dennis's words.");
		expect((await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.id, planId)))[0].giver).toBeNull();
		await drain(secs(3));
		expect(cell('S0003', 'Who delivers')).toBe('Morgan Fixture');
		// The drop-off answer is still the request, so its address stays (2026-12-09).
		expect(cell('S0003', 'Handoff location')).toBe('12 Sample St NE');
		const [undoLine] = await scoped.select(schema.change, eq(schema.change.undoes, change));
		expect(undoLine.sheet_log_kept).toBe(true);
		const item = (await items(db, orgId)).find((i) => i.id === `sheetlog-kept:${undoLine.id}`);
		expect(item).toMatchObject({
			kind: 'sheetlog',
			words: "Undone in the app. The Sheet log kept Dennis's words.",
			actions: [{ label: 'See it on the workbook' }]
		});

		// In a moved group it is a plain Undo.
		const moved = await logGroup('moved');
		await teamMember(moved.db, moved.orgId, 'alex@example.org', 'Alex Sample');
		const ms = await moved.stack('Blake Sample');
		const mp = await memberPlan(moved.db, moved.orgId, ms, await moved.keyOf('Blake Sample'), { assigned_at: null, giver_kind: null, giver: null });
		const mc = await nameGiver(moved.db, moved.orgId, [mp], 'alex@example.org', ms);
		expect(await undoWithSheetLog(moved.db, moved.orgId, mc, BY)).toEqual({ ok: true, words: 'Undone. Sheets for Blake.' });
		expect(await moved.all()).toEqual([]);
	});

	test('Undo of a finished report on a delivered stack is a plain Undo', async () => {
		const t = await blakeOnLog();
		const { db, orgId, scoped, booking, s, setCell, readAt, drain, pending, cell } = t;
		const [shift] = await scoped.select(schema.shift, eq(schema.shift.source_key, booking.shift_key));
		// Dennis types Delivered on: the planned columns freeze, holding the app's own values.
		setCell('S0003', 'Delivered on', shift.date);
		await readAt(secs(3));
		// A finished report, logged as Task 9 logs it, writes Signatures reported.
		const change = await inGroup(db, orgId, async (tx) => {
			const [r] = await forOrg(tx, orgId).insert(schema.shift_report, {
				booking_key: booking.source_key, person_key: t.blake, shift_key: booking.shift_key, went: 'yes', signatures: 34,
				answered_by: `volunteer:${t.blake}`, started_at: secs(4), finished_at: secs(4)
			});
			const id = await logChange(tx, orgId, { by: `volunteer:${t.blake}`, words: 'Blake reported 34 signatures.', table: 'shift_report', key: r.id, before: null, after: { id: r.id, finished_at: r.finished_at } });
			await syncStack(tx, orgId, s);
			return id;
		});
		// The count is never written to the Sheet log since 2026-12-08: the workbook sums Shifts by Stack ID.
		expect(await pending()).toEqual([]);
		await drain(secs(5));
		await readAt(secs(6));
		expect(await undoWithSheetLog(db, orgId, change, BY)).toEqual({ ok: true, words: 'Undone. Blake reported 34 signatures.' });
		expect((await scoped.select(schema.change)).some((l) => l.sheet_log_kept)).toBe(false);
		expect(await pending()).toEqual([]);
		expect(cell('S0003', 'Who delivers')).toBe('Alex Sample');
	});

	test('Clear on a delivered stack keeps the frozen cells and claims no words of Dennis\'s', async () => {
		const t = await blakeOnLog();
		const { db, orgId, booking, scoped, setCell, readAt, drain, cell } = t;
		const [shift] = await scoped.select(schema.shift, eq(schema.shift.source_key, booking.shift_key));
		expect(await cancel(t)).toMatchObject({ ok: true });
		await drain(secs(4));
		setCell('S0003', 'Delivered on', shift.date);
		await readAt(secs(5));
		const r = await clearStackCells(db, orgId, BY, booking.source_key);
		expect(r).toMatchObject({ ok: true, words: "Cleared the app's cells for Blake's stack on the Sheet log.", queued: false });
		await drain(secs(6));
		expect(cell('S0003', 'Who delivers')).toBe('Alex Sample');
		expect(cell('S0003', 'Circulator')).toBe('Blake Sample');
	});

	test('a delivery run on the shift day is flagged in its own words; a member at the shift is not (I1)', async () => {
		const t = await blakeOnLog();
		const { db, orgId, booking, scoped, planId } = t;
		// A shift still ahead: once it is past, a late item drops.
		const date = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
		await scoped.update(schema.shift, { date }, eq(schema.shift.source_key, booking.shift_key));
		const day = weekdayWords(date);
		const item = async () => (await items(db, orgId)).find((i) => i.id === `stack-cancelled:${booking.source_key}`);
		await scoped.update(schema.sheet_plan, { giver_day: date }, eq(schema.sheet_plan.id, planId));
		expect(await item()).toBeUndefined();
		await scoped.update(schema.sheet_plan, { giver_day: date, giver_kind: 'runner' }, eq(schema.sheet_plan.id, planId));
		expect((await item())?.words).toMatch(new RegExp(`^The sheets for Blake's ${day} shift are planned for ${day}\\. Their stack on the Sheet log \\(40 sheets`));
		await scoped.update(schema.sheet_plan, { giver_day: addDays(date, 1), giver_kind: 'member' }, eq(schema.sheet_plan.id, planId));
		expect((await item())?.words).toBe(`Blake's shift is now ${day}, and the sheets are planned for ${weekdayWords(addDays(date, 1))}. Their stack on the Sheet log (40 sheets, Alex) is still planned.`);
	});

	test('Link again logs only what it set, so a later link does not block its Undo', async () => {
		const { db, orgId, s, setCell, readAt, stackRow, scoped, drain } = await blakeOnLog();
		setCell('S0003', 'Circulator', 'Morgan Fixture');
		await scoped.update(schema.sheet_stack, { sheet_log_id: null, unlinked_at: secs(3) }, eq(schema.sheet_stack.id, s));
		const r = await linkAgain(db, orgId, BY, s);
		const [line] = await scoped.select(schema.change, eq(schema.change.id, r.ok ? r.change : ''));
		expect(line.after).toEqual({ unlinked_at: null });
		await drain(secs(4));
		await readAt(secs(5));
		expect((await stackRow(s)).sheet_log_id).toBe('S0004');
		expect(await undoWithSheetLog(db, orgId, line.id, BY)).toMatchObject({ ok: true });
		expect((await stackRow(s)).unlinked_at).not.toBeNull();
	});

	test('other words on the Sheet log are an item', async () => {
		const { db, orgId, s, blake, setCell, readAt } = await blakeOnLog();
		setCell('S0003', 'Who delivers', 'Morgan Fixture');
		await readAt(secs(3));
		const item = (await items(db, orgId)).find((i) => i.id === `sheetlog-words:${s}:Who delivers`);
		expect(item).toMatchObject({
			kind: 'sheetlog',
			words: "The Sheet log has other words for Blake's stack: Who delivers reads Morgan Fixture, the app planned Alex Sample.",
			actions: [{ label: "See Blake's details", href: `/people/${encodeURIComponent(blake)}` }]
		});
	});
});

describe('an "I need more sheets" ask in a synced group (final review C1, B1 M6)', () => {
	const NOW_ASK = new Date('2025-12-02T15:00:00Z');
	/**
	 * Rowan's older lot, given to Alex and written to S0003; Morgan marked a runner; an ask from Rowan for 7 to be
	 * dropped off, written to its own row at once (2026-12-09) and read back. With `full`, Dennis fills the last open
	 * row (S0004) by hand before the ask.
	 */
	async function asked(full = false) {
		const h = await logGroup();
		const { db, orgId, scoped, stack, keyOf, drain, readAt } = h;
		await teamMember(db, orgId, 'alex@example.org', 'Alex Sample');
		await teamMember(db, orgId, 'lea@example.org', 'Lea Organizer');
		await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
		const rowan = await keyOf('Rowan Example');
		const morgan = await keyOf('Morgan Fixture');
		await scoped.update(schema.person, { can_run_sheets: true }, eq(schema.person.source_key, morgan));
		const older = await stack('Rowan Example', 3);
		await memberPlan(db, orgId, older, rowan, { sheets: 3 });
		expect((await syncStack(db, orgId, older))?.sheetId).toBe('S0003');
		await drain(secs(1));
		await readAt(secs(2));
		await scoped.update(schema.person, { can_run_sheets: true }, eq(schema.person.source_key, morgan));
		expect(h.cell('S0003', 'Who delivers')).toBe('Alex Sample');
		if (full) {
			h.setCell('S0004', 'Circulator', 'Morgan Fixture');
			h.setCell('S0004', 'Sheets', 9);
			expect(await readAt(secs(3))).toEqual({ ok: true });
			await scoped.update(schema.person, { can_run_sheets: true }, eq(schema.person.source_key, morgan));
		}
		await scoped.insert(schema.shift, { source_key: 'shift:rowan-asked', source_row: 0, place_key: 'place:test plaza', date: '2025-12-13', start_time: '11:00', end_time: '14:00', spots: 3 });
		await scoped.insert(schema.booking, { source_key: 'row:rowan-asked', sheet_id: 'id-rowan-1', source_row: 0, person_key: rowan, shift_key: 'shift:rowan-asked', state: 'booked', source: 'organizer' });
		const [group] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
		const made = await askMore(db, group, rowan, { bookingKey: 'row:rowan-asked', count: 7, how: 'dropoff' }, NOW_ASK, h.g.writer);
		const [ask] = await scoped.select(schema.sheet_ask, eq(schema.sheet_ask.id, made.id));
		expect(await readAt(secs(4))).toEqual({ ok: true });
		if ((await scoped.select(schema.shift, eq(schema.shift.source_key, 'shift:rowan-asked'))).length === 0) {
			await scoped.insert(schema.shift, { source_key: 'shift:rowan-asked', source_row: 0, place_key: 'place:test plaza', date: '2025-12-13', start_time: '11:00', end_time: '14:00', spots: 3 });
		}
		if ((await scoped.select(schema.booking, eq(schema.booking.source_key, 'row:rowan-asked'))).length === 0) {
			await scoped.insert(schema.booking, { source_key: 'row:rowan-asked', sheet_id: 'id-rowan-1', source_row: 0, person_key: rowan, shift_key: 'shift:rowan-asked', state: 'booked', source: 'organizer' });
		}
		// The read takes the People tab again; Morgan stays a runner.
		await scoped.update(schema.person, { can_run_sheets: true }, eq(schema.person.source_key, morgan));
		return { ...h, rowan, morgan, older, ask };
	}

	test('Give it to writes the ask\'s own Sheet log row and leaves the older lot\'s row as it was', async () => {
		const { db, orgId, g, scoped, older, ask, morgan, cell, all } = await asked();
		expect(ask.stack_id).not.toBe(older);
		const before = (await all()).length;
		const given = await giveAsk(db, orgId, 'lea@example.org', ask.id, { kind: 'runner', who: morgan, day: '2025-12-04' }, { now: NOW_ASK, writer: g.writer });
		expect(given).toMatchObject({ ok: true, words: 'Saved. Morgan Fixture hands Rowan the sheets.' });
		// The ask took its own row when asked (2026-12-09); Give it to adds the giver there. None to the older lot's row.
		const writes = (await all()).slice(before);
		expect(writes).toHaveLength(1);
		expect(writes[0]).toMatchObject({ tab: LOG, sheet_id: 'S0004', record_key: `stack:${ask.stack_id}` });
		expect(writes[0].cells).toEqual({ 'Who delivers': 'Morgan Fixture' });
		expect(writes[0].written_at).not.toBeNull();
		expect(cell('S0004', 'Circulator')).toBe('Rowan Example');
		expect(String(cell('S0004', 'Sheets'))).toBe('7');
		expect(cell('S0004', 'Who delivers')).toBe('Morgan Fixture');
		// The older lot keeps its giver, in the app and in the workbook.
		expect(cell('S0003', 'Who delivers')).toBe('Alex Sample');
		expect(String(cell('S0003', 'Sheets'))).toBe('3');
		const [plan] = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.stack_id, older));
		expect(plan).toMatchObject({ giver_kind: 'member', giver: 'alex@example.org', sheets: 3 });
		expect((await scoped.select(schema.sheet_ask, eq(schema.sheet_ask.id, ask.id)))[0]).toMatchObject({ giver_kind: 'runner', giver: morgan, giver_day: '2025-12-04' });
		// A second Give it to on the same ask is refused: the card has gone.
		expect(await giveAsk(db, orgId, 'lea@example.org', ask.id, { kind: 'runner', who: morgan, day: null }, { now: NOW_ASK, writer: g.writer })).toMatchObject({ ok: false });
	});

	test('with no open Sheet log row left, the ask adds a row, and Give it to says Saved only once it is in the workbook', async () => {
		// Dennis filled the last open row by hand before the ask: the ask added a row of its own (2026-12-09).
		const { db, orgId, g, ask, morgan, cell, stackRow } = await asked(true);
		expect((await stackRow(ask.stack_id!)).sheet_log_id).toMatch(/^[A-Za-z0-9_-]{12}$/);
		const given = await giveAsk(db, orgId, 'lea@example.org', ask.id, { kind: 'runner', who: morgan, day: '2025-12-04' }, { now: NOW_ASK, writer: g.writer });
		expect(given).toMatchObject({ ok: true, words: 'Saved. Morgan Fixture hands Rowan the sheets.' });
		const id = (await stackRow(ask.stack_id!)).sheet_log_id!;
		expect(id).toMatch(/^[A-Za-z0-9_-]{12}$/);
		expect(g.wb[LOG].length).toBe(6);
		expect(cell(id, 'Circulator')).toBe('Rowan Example');
		expect(String(cell(id, 'Sheets'))).toBe('7');
		expect(cell(id, 'Who delivers')).toBe('Morgan Fixture');
		// The row Dennis filled is left as he typed it.
		expect(cell('S0004', 'Circulator')).toBe('Morgan Fixture');
	});

	test('a Give it to whose Sheet log write fails says it is not in the workbook, never just Saved', async () => {
		const { db, orgId, ask, morgan, all } = await asked();
		const failing = scripted([{ ok: false, why: 'google-error' }]);
		const given = await giveAsk(db, orgId, 'lea@example.org', ask.id, { kind: 'runner', who: morgan, day: null }, { now: NOW_ASK, writer: failing });
		expect(given).toMatchObject({ ok: true, words: `Saved in the app. Morgan Fixture hands Rowan the sheets. ${NOT_IN_WORKBOOK_WORDS}` });
		// The giver is kept, and the write waits for the next try.
		const w = (await all()).filter((x) => x.record_key === `stack:${ask.stack_id}`).at(-1)!;
		expect(w).toMatchObject({ written_at: null, tries: 1 });
		expect(w.cells).toMatchObject({ 'Who delivers': 'Morgan Fixture' });
	});

	test('Undo of Give it to blanks the giver on the ask\'s row, keeps the request, and touches nothing else', async () => {
		const { db, orgId, g, ask, morgan, cell, drain, readAt } = await asked();
		const given = await giveAsk(db, orgId, 'lea@example.org', ask.id, { kind: 'runner', who: morgan, day: null }, { now: NOW_ASK, writer: g.writer });
		if (!given.ok) throw new Error(given.why);
		expect(cell('S0004', 'Who delivers')).toBe('Morgan Fixture');
		await readAt(secs(5));
		expect(await undoWithSheetLog(db, orgId, given.change, 'lea@example.org')).toMatchObject({ ok: true });
		await drain(secs(6));
		expect(cell('S0004', 'Who delivers')).toBe('');
		// The ask is still asked, so its request stays on its row (2026-12-09).
		expect(cell('S0004', 'Circulator')).toBe('Rowan Example');
		expect(String(cell('S0004', 'Sheets'))).toBe('7');
		expect(cell('S0003', 'Who delivers')).toBe('Alex Sample');
	});

	test('a second ask the same day never rewrites one already given: it gets its own stack and row (fix round 2, N2)', async () => {
		const { db, orgId, g, scoped, rowan, morgan, ask, cell, all } = await asked();
		const given = await giveAsk(db, orgId, 'lea@example.org', ask.id, { kind: 'runner', who: morgan, day: '2025-12-04' }, { now: NOW_ASK, writer: g.writer });
		expect(given.ok).toBe(true);
		const [first] = await scoped.select(schema.sheet_ask, eq(schema.sheet_ask.id, ask.id));
		const [firstStack] = await scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, ask.stack_id!));
		const writes = (await all()).length;
		const [group] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
		const again = await askMore(db, group, rowan, { bookingKey: 'row:rowan-asked', count: 4, how: 'pickup' }, new Date('2025-12-02T19:00:00Z'), g.writer);
		expect(again.id).not.toBe(ask.id);
		// The given ask, its stack and its Sheet log row are as they were.
		expect((await scoped.select(schema.sheet_ask, eq(schema.sheet_ask.id, ask.id)))[0]).toEqual(first);
		expect((await scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, ask.stack_id!)))[0]).toEqual(firstStack);
		expect(String(cell('S0004', 'Sheets'))).toBe('7');
		expect(cell('S0004', 'Who delivers')).toBe('Morgan Fixture');
		// The new ask is its own lot, with its count, on a row of its own at once (2026-12-09); its giver comes later.
		const [second] = await scoped.select(schema.sheet_ask, eq(schema.sheet_ask.id, again.id));
		expect(second).toMatchObject({ count: 4, how: 'pickup', assigned_at: null });
		expect(second.stack_id).not.toBe(ask.stack_id);
		const secondStack = (await scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, second.stack_id!)))[0];
		expect(secondStack.sheets).toBe(4);
		expect(secondStack.sheet_log_id).not.toBeNull();
		expect(secondStack.sheet_log_id).not.toBe('S0004');
		const added = (await all()).slice(writes);
		expect(added).toHaveLength(1);
		expect(added[0]).toMatchObject({ sheet_id: secondStack.sheet_log_id, record_key: `stack:${second.stack_id}` });
		expect(added[0].cells).toEqual({ Circulator: 'Rowan Example', Sheets: '4', 'Who delivers': 'Volunteer picks up', Notes: 'Top-up for Sat Dec 13, Test Plaza' });
	});

	test('a later booking\'s plan never joins the ask\'s stack, so Undo of the ask leaves that plan its stack (B1 M6)', async () => {
		const { db, orgId, scoped, rowan, older, ask, drain, cell } = await asked();
		await scoped.insert(schema.shift, { source_key: 'shift:made-up-later', source_row: 0, place_key: 'place:test plaza', date: '2025-12-12', start_time: '11:00', end_time: '14:00', spots: 3 });
		await scoped.insert(schema.booking, { source_key: 'row:made-up-later', source_row: 0, person_key: rowan, shift_key: 'shift:made-up-later', state: 'booked', source: 'organizer' });
		const saved = await saveSheetPlan(db, orgId, 'lea@example.org', ['row:made-up-later'], { has: 'pickup', sheets: 5, deliverTo: null, wantBy: null, pickupAt: 'Campaign office' }, { now: secs(10) });
		expect(saved.ok).toBe(true);
		const [later] = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, 'row:made-up-later'));
		expect(later.stack_id).not.toBe(ask.stack_id);
		expect(later.stack_id).toBe(older);
		const [line] = await scoped.select(schema.change, eq(schema.change.record_key, ask.id));
		expect(await undoWithSheetLog(db, orgId, line.id, 'lea@example.org')).toMatchObject({ ok: true });
		expect(await scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, ask.stack_id!))).toEqual([]);
		expect(await scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, later.stack_id!))).toHaveLength(1);
		// The ask's stack is gone, and the cells it wrote on its row go back to blank (2026-12-09).
		await drain(secs(20));
		expect(cell('S0004', 'Circulator')).toBe('');
		expect(cell('S0004', 'Sheets')).toBe('');
	});
});

describe('Change on a booking while an "I need more sheets" ask is open: one request (2026-12-09)', () => {
	const SHIFT = 'shift:made-up-change';
	const BOOKING = 'row:made-up-change';
	/** Rowan books with "I already have sheets", then asks for 5 more to be dropped off; the ask's row is read back. */
	async function called() {
		const h = await logGroup();
		const { db, orgId, scoped, keyOf, readAt } = h;
		await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
		const rowan = await keyOf('Rowan Example');
		// The made-up shift and booking are not on the workbook's Shifts tab, so each read takes them away: put them back.
		const ensure = async () => {
			if ((await scoped.select(schema.shift, eq(schema.shift.source_key, SHIFT))).length === 0) {
				await scoped.insert(schema.shift, { source_key: SHIFT, source_row: 0, place_key: 'place:test plaza', date: '2099-01-15', start_time: '11:00', end_time: '14:00', spots: 3 });
			}
			if ((await scoped.select(schema.booking, eq(schema.booking.source_key, BOOKING))).length === 0) {
				await scoped.insert(schema.booking, { source_key: BOOKING, source_row: 0, person_key: rowan, shift_key: SHIFT, state: 'booked', source: 'organizer' });
			}
		};
		const read = async (at: Date) => {
			const r = await readAt(at);
			await ensure();
			return r;
		};
		await ensure();
		const have = await saveSheetPlan(db, orgId, `volunteer:${rowan}`, [BOOKING], { has: 'have', sheets: null, deliverTo: null, wantBy: null, pickupAt: null }, { now: secs(1), writer: h.g.writer });
		expect(have.ok).toBe(true);
		const [group] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
		const made = await askMore(db, group, rowan, { bookingKey: BOOKING, count: 5, how: 'dropoff' }, secs(2), h.g.writer);
		const [ask] = await scoped.select(schema.sheet_ask, eq(schema.sheet_ask.id, made.id));
		expect(await read(secs(3))).toEqual({ ok: true });
		const rows = () => {
			const grid = h.g.wb[LOG];
			const hd = grid[0] as string[];
			return grid.slice(1).filter((r) => r[hd.indexOf('Circulator')] === 'Rowan Example').map((r) => String(r[hd.indexOf('ID')]));
		};
		expect(rows()).toHaveLength(1);
		expect(String(h.cell(rows()[0], 'Sheets'))).toBe('5');
		return { ...h, rowan, ask, rows, read };
	}
	const pickup3 = { has: 'pickup' as const, sheets: 3, deliverTo: null, wantBy: null, pickupAt: null };

	test('book with have, ask for 5 dropped off, Change to pick up 3: one Sheet log row, reading pickup and 5 + 3 = 8 (B4)', async () => {
		const { db, orgId, g, scoped, rowan, ask, rows, cell, drain, read } = await called();
		const saved = await saveSheetPlan(db, orgId, `volunteer:${rowan}`, [BOOKING], pickup3, { now: secs(4), writer: g.writer });
		expect(saved.ok).toBe(true);
		await drain(secs(5));
		expect(await read(secs(6))).toEqual({ ok: true });
		expect(rows()).toHaveLength(1);
		const [id] = rows();
		expect(String(cell(id, 'Sheets'))).toBe('8');
		expect(cell(id, 'Who delivers')).toBe('Volunteer picks up');
		// The booking's plan is on the ask's stack with its own count; the ask adds it and takes the latest way.
		const [plan] = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, BOOKING));
		expect(plan).toMatchObject({ has: 'pickup', sheets: 3, stack_id: ask.stack_id });
		expect((await scoped.select(schema.sheet_ask, eq(schema.sheet_ask.id, ask.id)))[0]).toMatchObject({ count: 8, how: 'pickup', assigned_at: null });
		expect((await scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, ask.stack_id!)))[0]).toMatchObject({ sheets: 8, sheet_log_id: id });
	});

	test('a second answer from the same booking replaces its own part, never adds twice: 5 + 3, then 5 + 4 (B4)', async () => {
		const { db, orgId, g, scoped, rowan, ask, rows, cell, drain, read } = await called();
		expect((await saveSheetPlan(db, orgId, `volunteer:${rowan}`, [BOOKING], pickup3, { now: secs(4), writer: g.writer })).ok).toBe(true);
		await drain(secs(5));
		expect(await read(secs(6))).toEqual({ ok: true });
		const again = await saveSheetPlan(db, orgId, `volunteer:${rowan}`, [BOOKING], { ...pickup3, sheets: 4 }, { now: secs(7), writer: g.writer });
		expect(again.ok).toBe(true);
		await drain(secs(8));
		expect(await read(secs(9))).toEqual({ ok: true });
		expect(rows()).toHaveLength(1);
		expect(String(cell(rows()[0], 'Sheets'))).toBe('9');
		expect((await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, BOOKING)))[0]).toMatchObject({ sheets: 4, stack_id: ask.stack_id });
		expect((await scoped.select(schema.sheet_ask, eq(schema.sheet_ask.id, ask.id)))[0]).toMatchObject({ count: 9 });
		expect((await scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, ask.stack_id!)))[0]).toMatchObject({ sheets: 9 });
	});

	test('switching the joined booking back to I already have sheets takes its 3 back out: the ask and its row read 5 (B3)', async () => {
		const { db, orgId, g, scoped, rowan, ask, rows, cell, drain, read } = await called();
		expect((await saveSheetPlan(db, orgId, `volunteer:${rowan}`, [BOOKING], pickup3, { now: secs(4), writer: g.writer })).ok).toBe(true);
		await drain(secs(5));
		expect(await read(secs(6))).toEqual({ ok: true });
		expect(String(cell(rows()[0], 'Sheets'))).toBe('8');
		const have = await saveSheetPlan(db, orgId, `volunteer:${rowan}`, [BOOKING], { has: 'have', sheets: null, deliverTo: null, wantBy: null, pickupAt: null }, { now: secs(7), writer: g.writer });
		if (!have.ok) throw new Error(have.why);
		await drain(secs(8));
		expect(await read(secs(9))).toEqual({ ok: true });
		const [plan] = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, BOOKING));
		expect(plan.has).toBe('have');
		expect(plan.stack_id).not.toBe(ask.stack_id);
		// The ask is still open with its own count and the latest way; its one row asks for 5 again.
		expect((await scoped.select(schema.sheet_ask, eq(schema.sheet_ask.id, ask.id)))[0]).toMatchObject({ count: 5, closed_at: null });
		expect((await scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, ask.stack_id!)))[0]).toMatchObject({ sheets: 5, closed_at: null });
		expect(rows()).toHaveLength(1);
		expect(String(cell(rows()[0], 'Sheets'))).toBe('5');
		// One Undo of the switch puts the 3 back.
		expect(await undoWithSheetLog(db, orgId, have.change, 'lea@example.org')).toMatchObject({ ok: true });
		expect((await scoped.select(schema.sheet_ask, eq(schema.sheet_ask.id, ask.id)))[0]).toMatchObject({ count: 8 });
		expect((await scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, ask.stack_id!)))[0]).toMatchObject({ sheets: 8 });
	});

	test('an ask joined before counts added (it took the booking\'s 3) stays as it is when that booking switches to have (B3)', async () => {
		const { db, orgId, g, scoped, rowan, ask, rows, cell, drain, read } = await called();
		expect((await saveSheetPlan(db, orgId, `volunteer:${rowan}`, [BOOKING], pickup3, { now: secs(4), writer: g.writer })).ok).toBe(true);
		expect(await read(secs(4.5))).toEqual({ ok: true });
		// As the join wrote before counts added: the ask and its stack read the booking's 3.
		await scoped.update(schema.sheet_ask, { count: 3 }, eq(schema.sheet_ask.id, ask.id));
		await scoped.update(schema.sheet_stack, { sheets: 3 }, eq(schema.sheet_stack.id, ask.stack_id!));
		await syncStack(db, orgId, ask.stack_id!);
		await drain(secs(5));
		expect(await read(secs(6))).toEqual({ ok: true });
		expect(String(cell(rows()[0], 'Sheets'))).toBe('3');
		const have = await saveSheetPlan(db, orgId, `volunteer:${rowan}`, [BOOKING], { has: 'have', sheets: null, deliverTo: null, wantBy: null, pickupAt: null }, { now: secs(7), writer: g.writer });
		expect(have.ok).toBe(true);
		await drain(secs(8));
		expect(await read(secs(9))).toEqual({ ok: true });
		expect((await scoped.select(schema.sheet_ask, eq(schema.sheet_ask.id, ask.id)))[0]).toMatchObject({ count: 3, closed_at: null });
		expect((await scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, ask.stack_id!)))[0]).toMatchObject({ sheets: 3, closed_at: null });
		expect(rows()).toHaveLength(1);
		expect(String(cell(rows()[0], 'Sheets'))).toBe('3');
	});

	test('an Undo of the ask is refused once the answer joined it, so no plan loses its stack (B1 M6); Undo of the Change puts the ask back', async () => {
		const { db, orgId, g, scoped, rowan, ask, rows, cell, drain, read } = await called();
		const saved = await saveSheetPlan(db, orgId, `volunteer:${rowan}`, [BOOKING], { has: 'dropoff', sheets: 5, deliverTo: null, wantBy: null, pickupAt: null, addressLater: true }, { now: secs(4), writer: g.writer });
		if (!saved.ok) throw new Error(saved.why);
		// The answer adds its 5 to the ask's 5 (B4); the row is read back.
		expect(await read(secs(5))).toEqual({ ok: true });
		expect(String(cell(rows()[0], 'Sheets'))).toBe('10');
		// The same count and way as the ask: the ask still reads as asked again, so its own Undo is refused.
		const [line] = (await scoped.select(schema.change, eq(schema.change.record_key, ask.id))).sort((a, b) => a.at.getTime() - b.at.getTime());
		expect(await undoWithSheetLog(db, orgId, line.id, 'lea@example.org')).toMatchObject({ ok: false });
		expect(await scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, ask.stack_id!))).toHaveLength(1);
		// Undo of the Change: the plan goes back to have on its own stack, and the ask's row reads the ask alone.
		expect(await undoWithSheetLog(db, orgId, saved.change, 'lea@example.org')).toMatchObject({ ok: true });
		await drain(secs(7));
		const [plan] = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, BOOKING));
		expect(plan.has).toBe('have');
		expect(plan.stack_id).not.toBe(ask.stack_id);
		expect((await scoped.select(schema.sheet_ask, eq(schema.sheet_ask.id, ask.id)))[0]).toMatchObject({ count: 5, how: 'dropoff', asked_at: ask.asked_at });
		expect(rows()).toHaveLength(1);
		expect(String(cell(rows()[0], 'Sheets'))).toBe('5');
	});

	test('an ask already given is never rewritten: the answer keeps a lot of its own', async () => {
		const { db, orgId, g, scoped, rowan, ask } = await called();
		await scoped.update(schema.sheet_ask, { assigned_at: secs(4), assigned_by: 'lea@example.org', giver_kind: 'spot', giver: 'Office' }, eq(schema.sheet_ask.id, ask.id));
		const saved = await saveSheetPlan(db, orgId, `volunteer:${rowan}`, [BOOKING], pickup3, { now: secs(5), writer: g.writer });
		expect(saved.ok).toBe(true);
		const [plan] = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, BOOKING));
		expect(plan.stack_id).not.toBe(ask.stack_id);
		expect((await scoped.select(schema.sheet_ask, eq(schema.sheet_ask.id, ask.id)))[0]).toMatchObject({ count: 5, how: 'dropoff' });
	});

	test('a row already delivered is never rewritten: the answer keeps a lot of its own', async () => {
		const { db, orgId, g, scoped, rowan, ask, rows, setCell, read } = await called();
		setCell(rows()[0], 'Delivered on', 46000);
		expect(await read(secs(4))).toEqual({ ok: true });
		const saved = await saveSheetPlan(db, orgId, `volunteer:${rowan}`, [BOOKING], pickup3, { now: secs(5), writer: g.writer });
		expect(saved.ok).toBe(true);
		const [plan] = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, BOOKING));
		expect(plan.stack_id).not.toBe(ask.stack_id);
		expect((await scoped.select(schema.sheet_ask, eq(schema.sheet_ask.id, ask.id)))[0]).toMatchObject({ count: 5, how: 'dropoff' });
	});

	test('a booking whose person has no open ask saves on its own stack as before', async () => {
		const h = await logGroup();
		const { db, orgId, g, scoped, keyOf, drain, cell } = h;
		const rowan = await keyOf('Rowan Example');
		await scoped.insert(schema.shift, { source_key: SHIFT, source_row: 0, place_key: 'place:test plaza', date: '2099-01-15', start_time: '11:00', end_time: '14:00', spots: 3 });
		await scoped.insert(schema.booking, { source_key: BOOKING, source_row: 0, person_key: rowan, shift_key: SHIFT, state: 'booked', source: 'organizer' });
		await saveSheetPlan(db, orgId, `volunteer:${rowan}`, [BOOKING], { has: 'have', sheets: null, deliverTo: null, wantBy: null, pickupAt: null }, { now: secs(1), writer: g.writer });
		const [had] = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, BOOKING));
		const saved = await saveSheetPlan(db, orgId, `volunteer:${rowan}`, [BOOKING], pickup3, { now: secs(2), writer: g.writer });
		expect(saved.ok).toBe(true);
		await drain(secs(3));
		const [plan] = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, BOOKING));
		expect(plan.stack_id).toBe(had.stack_id);
		const [stack] = await scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, plan.stack_id!));
		expect(stack.sheets).toBe(3);
		expect(stack.sheet_log_id).toBe('S0003');
		expect(String(cell('S0003', 'Sheets'))).toBe('3');
		expect(cell('S0003', 'Who delivers')).toBe('Volunteer picks up');
		expect(await scoped.select(schema.sheet_ask)).toEqual([]);
	});
});
