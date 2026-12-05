import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Db } from '../../src/lib/server/db/client';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { runRead } from '../../src/lib/server/mirror/run';
import { drainWrites, parityProblems, writeProblems } from '../../src/lib/server/sync/outbox';
import { FREEZES, queueSheetLog, SHEET_LOG_ON, SHEET_LOG_WRITES, type SheetLogHeader } from '../../src/lib/server/sync/sheetLog';
import { appendRow, writeRow, type WriteResult } from '../../src/lib/server/sync/sheets';
import type { Cell, Workbook } from '../../src/lib/workbook/shape';
import { seededGroup } from '../helpers/seed';
import { testDb } from '../helpers/db';
import { sheetsHolding, shown } from '../helpers/fakeSheets';
import { syncedCompute, syncedWorkbook } from '../helpers/syncedWorkbook';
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
		row({ ID: 'S0001', Circulator: 'Avery Example', Sheets: 4, 'Delivered on': 45995, 'Picked up on': 45996, 'Who picks up': 'Blake Sample' }),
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

async function logGroup(mode: 'synced' | 'moved' | 'mirror' = 'synced', wb = sheetLogWorkbook()) {
	vi.spyOn(console, 'log').mockImplementation(() => {});
	vi.spyOn(console, 'error').mockImplementation(() => {});
	const db = await testDb();
	const orgId = await seededGroup(db, shown(wb, syncedCompute));
	await db.update(schema.org).set({ mode }).where(eq(schema.org.id, orgId));
	const g = sheetsHolding(wb, syncedCompute);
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
	const drain = (at: Date, writer = g.writer) => drainWrites(db, orgId, at, writer, () => at);
	const all = async () => (await scoped.select(schema.sheet_write)).sort((a, b) => a.created_at.getTime() - b.created_at.getTime());
	const pending = async () => (await all()).filter((w) => !w.written_at && !w.held_at && !w.given_up_at);
	const queue = (id: string, cells: Partial<Record<SheetLogHeader, string>>, opts?: { clear?: boolean }) => queueSheetLog(db, orgId, id, cells, opts);
	return { db, orgId, g, scoped, keyOf, stack, stackRow, cell, setCell, readAt, drain, all, pending, queue };
}

const CLAIM = { Circulator: 'Rowan Example', Sheets: '40' };
const ON_BLANK = { 'Delivered on': '', 'Picked up on': '', 'Keeper received on': '' };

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

describe('the Sheet log headers', () => {
	test('the app writes only its own columns, and each planned column freezes at its on column', () => {
		expect(SHEET_LOG_WRITES).not.toContain('ID');
		expect(SHEET_LOG_WRITES).not.toContain('Status');
		expect(SHEET_LOG_WRITES).not.toContain('Notes');
		expect([...SHEET_LOG_ON]).toEqual(['Delivered on', 'Picked up on', 'Keeper received on']);
		expect(FREEZES['Who delivers']).toBe('Delivered on');
		expect(FREEZES['Due back']).toBe('Picked up on');
		expect(FREEZES['Signatures reported']).toBe('Picked up on');
		expect(FREEZES['Petition Keeper']).toBe('Keeper received on');
		expect(FREEZES.Circulator).toBeNull();
		expect(FREEZES['Picked up on']).toBeNull();
	});
});

describe('linking and claiming a Sheet log row', () => {
	test('a new stack links the person\'s open Sheet log row before claiming one', async () => {
		const { stack, stackRow, queue, all } = await logGroup();
		const morgan = await stack('Morgan Fixture', 30);
		const r = await queue(morgan, { 'Deliver to': '12 Sample St NE' });
		expect(r).toEqual({ sheetId: 'S0002', queued: ['Deliver to'], skipped: [] });
		expect((await stackRow(morgan)).sheet_log_id).toBe('S0002');
		const [w] = await all();
		expect(w).toMatchObject({ tab: LOG, sheet_id: 'S0002', kind: 'update', record_key: `stack:${morgan}`, cells: { 'Deliver to': '12 Sample St NE' } });
		expect(w.about).toBe("Morgan's stack, 30 sheets");
	});

	test('a row picked up is not linked again', async () => {
		const { stack, queue } = await logGroup();
		const avery = await stack('Avery Example');
		const r = await queue(avery, { Circulator: 'Avery Example', Sheets: '40' });
		expect(r.sheetId).toBe('S0003');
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
		// Rowan's rows are open stacks now, both held: a third stack links neither, and no open row is left.
		const third = await stack('Rowan Example');
		expect(await queue(third, CLAIM)).toEqual({ sheetId: null, queued: [], skipped: [{ header: null, why: 'no-open-row' }] });
	});

	test('no open row left: nothing is appended and Problems says so', async () => {
		const { db, orgId, stack, queue, keyOf, all, drain, g } = await logGroup();
		await queue(await stack('Rowan Example'), CLAIM);
		await queue(await stack('Rowan Example'), CLAIM);
		const waiting = await stack('Rowan Example');
		await assigned(db, orgId, waiting, await keyOf('Rowan Example'));
		// A stack whose only giver is the person's own sheets waits for nothing.
		const own = await stack('Avery Example');
		await assigned(db, orgId, own, await keyOf('Avery Example'), 'own');
		expect(await queue(waiting, CLAIM)).toEqual({ sheetId: null, queued: [], skipped: [{ header: null, why: 'no-open-row' }] });
		await drain(secs(1));
		expect((await all()).filter((w) => w.kind === 'append')).toEqual([]);
		expect(g.wb[LOG].length).toBe(5);
		const problems = (await writeProblems(db, orgId)).filter((p) => p.kind === 'no-row-left');
		expect(problems).toEqual([
			{ tab: LOG, recordKey: `stack:${waiting}`, kind: 'no-row-left', about: "Rowan's stack, 40 sheets", words: 'Add Sheet log rows with IDs (no open row left)' }
		]);
	});

	test('an unlinked stack claims nothing until linked again', async () => {
		const { scoped, stack, stackRow, queue, all } = await logGroup();
		const rowan = await stack('Rowan Example');
		await scoped.update(schema.sheet_stack, { unlinked_at: new Date() }, eq(schema.sheet_stack.id, rowan));
		expect(await queue(rowan, CLAIM)).toEqual({ sheetId: null, queued: [], skipped: [{ header: null, why: 'unlinked' }] });
		expect((await stackRow(rowan)).sheet_log_id).toBeNull();
		expect(await all()).toEqual([]);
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
		await queue(morgan, { 'Plan to deliver': '2025-12-10', 'Deliver to': '12 Sample St NE' });
		const [w] = await all();
		expect(w.expect).toEqual({ Circulator: 'Morgan Fixture', ...ON_BLANK, 'Plan to deliver': '', 'Deliver to': '' });
		expect(await drain(secs(1))).toEqual({ written: 1, failed: 0 });
		expect(cell('S0002', 'Deliver to')).toBe('12 Sample St NE');
		expect(cell('S0002', 'Plan to deliver')).toBe(46001);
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
		expect(await queue(morgan, { 'Who delivers': 'Alex Sample', 'Signatures reported': '12' })).toEqual({
			sheetId: 'S0002',
			queued: ['Signatures reported'],
			skipped: [{ header: 'Who delivers', why: 'frozen' }]
		});
		setCell('S0002', 'Picked up on', 46002);
		await readAt(secs(2));
		const r = await queue(morgan, { 'Signatures reported': '14', 'Due back': '2025-12-20' });
		expect(r.queued).toEqual([]);
		expect(r.skipped).toEqual([
			{ header: 'Signatures reported', why: 'frozen' },
			{ header: 'Due back', why: 'frozen' }
		]);
		expect((await all()).map((w) => w.cells)).toEqual([{ 'Signatures reported': '12' }]);
	});

	test('a clear blanks only the app\'s values and never Circulator or Sheets once delivered', async () => {
		const { stack, stackRow, queue, drain, readAt, setCell, pending, cell } = await logGroup();
		const rowan = await stack('Rowan Example');
		await queue(rowan, { ...CLAIM, 'Due back': '2025-12-20', 'Who picks up': 'Alex Sample' });
		await drain(secs(1));
		setCell('S0003', 'Delivered on', 46000);
		setCell('S0003', 'Who picks up', 'Dana Organizer');
		await readAt(secs(2));
		const r = await queue(rowan, { Circulator: '', Sheets: '', 'Due back': '', 'Who picks up': '' }, { clear: true });
		expect(r.queued).toEqual(['Due back']);
		expect(r.skipped).toEqual([
			{ header: 'Circulator', why: 'on-filled' },
			{ header: 'Sheets', why: 'on-filled' },
			{ header: 'Who picks up', why: 'typed-by-hand' }
		]);
		const [w] = await pending();
		expect(w.cells).toEqual({ 'Due back': '' });
		// The row still holds Dennis's words: the link stays.
		expect((await stackRow(rowan)).sheet_log_id).toBe('S0003');
		await drain(secs(3));
		expect(cell('S0003', 'Due back')).toBe('');
		expect(cell('S0003', 'Circulator')).toBe('Rowan Example');
	});

	test('a plain call never blanks a cell', async () => {
		const { stack, queue, drain, readAt, all } = await logGroup();
		const rowan = await stack('Rowan Example');
		await queue(rowan, { ...CLAIM, 'Due back': '2025-12-20' });
		await drain(secs(1));
		await readAt(secs(2));
		expect(await queue(rowan, { 'Due back': '' })).toEqual({ sheetId: 'S0003', queued: [], skipped: [] });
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

	test('a pending untried write for the row is replaced, a taken one is not', async () => {
		const { scoped, stack, queue, pending } = await logGroup();
		const rowan = await stack('Rowan Example');
		await queue(rowan, { ...CLAIM, 'Who delivers': 'Alex Sample' });
		await queue(rowan, { 'Who delivers': 'Dana Organizer', 'Deliver to': '12 Sample St NE' });
		let ws = await pending();
		expect(ws).toHaveLength(1);
		expect(ws[0].cells).toEqual({ ...CLAIM, 'Who delivers': 'Dana Organizer', 'Deliver to': '12 Sample St NE' });
		// Still a claim: it expects Circulator blank.
		expect(ws[0].expect?.Circulator).toBe('');
		// A drain takes it: the next change is a new write, expecting the claim's values.
		await scoped.update(schema.sheet_write, { next_try_at: secs(60) }, eq(schema.sheet_write.id, ws[0].id));
		await queue(rowan, { 'Deliver to': '14 Sample St NE' });
		ws = await pending();
		expect(ws).toHaveLength(2);
		expect(ws[1].cells).toEqual({ 'Deliver to': '14 Sample St NE' });
		expect(ws[1].expect).toEqual({ Circulator: 'Rowan Example', ...ON_BLANK, 'Deliver to': '12 Sample St NE' });
	});

	test('ID, Status, Signatures counted, Signatures verified and Notes are refused', async () => {
		const { stack, queue, all } = await logGroup();
		const morgan = await stack('Morgan Fixture', 30);
		for (const header of ['ID', 'Status', 'Signatures counted', 'Signatures verified', 'Notes']) {
			await expect(queue(morgan, { [header]: 'x' } as never)).rejects.toThrow();
		}
		// @ts-expect-error Notes is not a column the app writes.
		await expect(queue(morgan, { Notes: 'x' })).rejects.toThrow();
		expect(await all()).toEqual([]);
	});
});

describe('the drain and a Sheet log link', () => {
	test('a no-row or duplicate answer releases the link', async () => {
		for (const why of ['no-row', 'duplicate'] as const) {
			const { stack, stackRow, queue, drain, all } = await logGroup();
			const morgan = await stack('Morgan Fixture', 30);
			await queue(morgan, { 'Deliver to': '12 Sample St NE' });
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
			const { stack, stackRow, queue, drain, all } = await logGroup();
			const rowan = await stack('Rowan Example');
			await queue(rowan, CLAIM);
			await drain(secs(1), scripted([{ ok: false, why: 'changed' }]));
			expect((await all())[0].held_at).not.toBeNull();
			expect((await stackRow(rowan)).sheet_log_id).toBeNull();
			expect((await stackRow(rowan)).unlinked_at).not.toBeNull();
		}
		{
			const { stack, stackRow, queue, drain, all } = await logGroup();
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
		}
	});

	test('a changed answer on a linked row is held and keeps the link', async () => {
		const { stack, stackRow, queue, drain, setCell, all, cell } = await logGroup();
		const morgan = await stack('Morgan Fixture', 30);
		await queue(morgan, { 'Deliver to': '12 Sample St NE' });
		// Dennis types Delivered on, as the words to type ask, before the write goes.
		setCell('S0002', 'Delivered on', 46000);
		expect(await drain(secs(1))).toEqual({ written: 0, failed: 1 });
		const [w] = await all();
		expect(w.held_at).not.toBeNull();
		expect(cell('S0002', 'Deliver to')).toBeNull();
		const s = await stackRow(morgan);
		expect(s.sheet_log_id).toBe('S0002');
		expect(s.unlinked_at).toBeNull();
	});

	test('a failure on another tab is tried again as before', async () => {
		const { db, orgId, stack, drain, all } = await logGroup();
		await stack('Rowan Example');
		const { queueWrite } = await import('../../src/lib/server/sync/outbox');
		await queueWrite(db, orgId, { tab: 'Shifts', sheetId: 'id2', kind: 'update', cells: { Status: 'Tentative' }, recordKey: 'row:id2' });
		await drain(secs(1), scripted([{ ok: false, why: 'no-row' }]));
		const [w] = await all();
		expect(w.held_at).toBeNull();
		expect(w.tries).toBe(1);
	});
});

describe('parity on the Sheet log', () => {
	test('parity skips a cleared row and a cell Dennis retyped', async () => {
		const { db, orgId, g, stack, queue, drain, readAt, setCell } = await logGroup();
		const rowan = await stack('Rowan Example');
		const morgan = await stack('Morgan Fixture', 30);
		await readAt(secs(1));
		await queue(rowan, { ...CLAIM, 'Who delivers': 'Alex Sample' });
		await queue(morgan, { 'Deliver to': '12 Sample St NE', 'Plan to deliver': '2025-12-10' });
		await drain(secs(2));
		// The claim landed after the last read: the app knows its cells, and clears them.
		await queue(rowan, { Circulator: '', Sheets: '', 'Who delivers': '' }, { clear: true });
		await drain(secs(4));
		// Dennis deletes the freed row, retypes one of Morgan's cells and blanks the other.
		const h = g.wb[LOG][0] as string[];
		g.wb[LOG] = g.wb[LOG].filter((r) => r[h.indexOf('ID')] !== 'S0003');
		setCell('S0002', 'Deliver to', 'The office');
		setCell('S0002', 'Plan to deliver', null);
		await readAt(secs(5));
		expect(await parityProblems(db, orgId)).toEqual([{ recordKey: `stack:${morgan}`, column: 'Plan to deliver' }]);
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
		await queue(morgan, { 'Deliver to': '12 Sample St NE' });
		await drain(secs(1), scripted([{ ok: false, why: 'changed' }, { ok: false, why: 'no-row' }]));
		expect(said.length).toBeGreaterThan(0);
		for (const value of ['Rowan', 'Morgan', 'Alex Sample', '12 Sample St NE', "'s stack"]) {
			expect(said.join('\n')).not.toContain(value);
		}
	});
});
