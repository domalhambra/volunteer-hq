import { afterEach, describe, expect, test, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { runRead } from '../../src/lib/server/mirror/run';
import { drainWrites } from '../../src/lib/server/sync/outbox';
import { appendRow, checkRow, writeRow } from '../../src/lib/server/sync/sheets';
import { RUNS, type SaveContext } from '../../src/lib/server/next/saves';
import { SNOOZE_PREFIX } from '../../src/lib/server/next/saves/shifts';
import type { SaveName, Saved } from '../../src/lib/next/saves';
import {
	ID_HEADER,
	SHIFT_PRIORITY_HEADER,
	SHIFT_SOURCE_HEADER,
	type Cell,
	type Workbook
} from '../../src/lib/workbook/shape';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { sheetsHolding, shown } from '../helpers/fakeSheets';
import { syncedCompute, syncedWorkbook } from '../helpers/syncedWorkbook';
import { withExtraColumn } from '../fixtures/workbook';
import { token } from '../mirror/google';

afterEach(() => vi.restoreAllMocks());

const BY = 'organizer@example.org';
const NOW = new Date('2025-12-04T08:00:00-05:00');
const BANNED = /\b(it|them|they|this|here)\b/i;

function fd(entries: Record<string, string | string[]>): FormData {
	const form = new FormData();
	for (const [k, v] of Object.entries(entries)) {
		if (Array.isArray(v)) for (const each of v) form.append(k, each);
		else form.set(k, v);
	}
	return form;
}

function assertCleanWords(words: string) {
	expect(words, `em dash in: ${words}`).not.toContain('—');
	expect(words, `banned word in: ${words}`).not.toMatch(BANNED);
}

function buildWorkbook(opts: { includePriority?: boolean; includeSource?: boolean } = {}): Workbook {
	let wb = syncedWorkbook();
	if (opts.includeSource !== false) {
		wb = withExtraColumn(wb, 'Shifts', SHIFT_SOURCE_HEADER, 99);
	}
	if (opts.includePriority !== false) {
		wb = withExtraColumn(wb, 'Shifts', SHIFT_PRIORITY_HEADER, 99);
	}
	// Add a two-spot shift on Dec 6 at Test Plaza: one booked (Avery Example), one open.
	// And a one-spot open shift on Dec 7 at Test Plaza (9am to 11am) plus another shift for Avery on Dec 6 (2pm to 4pm).
	const sh = wb['Shifts'][0] as string[];
	const row = (r: Record<string, Cell>) => sh.map((h) => r[h] ?? null);
	wb['Shifts'] = [
		...wb['Shifts'],
		row({
			Date: 45997, // 2025-12-06
			Start: '10am',
			End: '12pm',
			Location: 'Test Plaza',
			Spots: '=SPOTS(2)',
			Volunteer: 'Avery Example',
			Status: 'Tentative',
			ID: 'sh-plaza-booked',
			[SHIFT_SOURCE_HEADER]: 'Manual',
			[SHIFT_PRIORITY_HEADER]: false
		}),
		row({
			Date: 45997, // 2025-12-06
			Start: '10am',
			End: '12pm',
			Location: 'Test Plaza',
			Spots: '=SPOTS(2)',
			ID: 'sh-plaza-open',
			[SHIFT_SOURCE_HEADER]: 'Manual',
			[SHIFT_PRIORITY_HEADER]: false
		}),
		row({
			Date: 45997, // 2025-12-06
			Start: '2pm',
			End: '4pm',
			Location: 'Example Market',
			Spots: '=SPOTS(1)',
			Volunteer: 'Avery Example',
			Status: 'Tentative',
			ID: 'sh-avery-pm',
			[SHIFT_SOURCE_HEADER]: 'Manual',
			[SHIFT_PRIORITY_HEADER]: false
		}),
		row({
			Date: 45998, // 2025-12-07
			Start: '9am',
			End: '11am',
			Location: 'Test Plaza',
			Spots: '=SPOTS(2)',
			ID: 'sh-open-dec7-1',
			[SHIFT_SOURCE_HEADER]: 'Manual',
			[SHIFT_PRIORITY_HEADER]: false
		}),
		row({
			Date: 45998, // 2025-12-07
			Start: '9am',
			End: '11am',
			Location: 'Test Plaza',
			Spots: '=SPOTS(2)',
			ID: 'sh-open-dec7-2',
			[SHIFT_SOURCE_HEADER]: 'Manual',
			[SHIFT_PRIORITY_HEADER]: false
		}),
		...Array.from({ length: 10 }, () => row({ Time: '=TIME', Spots: '=SPOTS(1)' }))
	];
	return wb;
}

async function setup(opts: { includePriority?: boolean; includeSource?: boolean; mode?: 'synced' | 'mirror' | 'moved' } = {}) {
	vi.spyOn(console, 'log').mockImplementation(() => {});
	vi.spyOn(console, 'error').mockImplementation(() => {});
	const db = await testDb();
	const wb = buildWorkbook(opts);
	const dynamicCompute: typeof syncedCompute = (tab, formula, row, grid) => {
		if (formula.startsWith('=SPOTS(')) {
			const h = grid[0] as string[];
			const at = (r: Cell[], name: string) => String(r[h.indexOf(name)] ?? '');
			if (!at(row, 'Date')) return '';
			const same = (r: Cell[]) => ['Date', 'Start', 'End', 'Location'].every((k) => at(r, k) === at(row, k));
			const active = grid.slice(1).filter((r) => same(r) && !['Cancelled', 'Moved', 'Rescheduled'].includes(at(r, 'Status')));
			const people = active.filter((r) => at(r, 'Volunteer')).length;
			return `${people} of ${active.length}`;
		}
		return syncedCompute(tab, formula, row, grid);
	};
	const g = sheetsHolding(wb, dynamicCompute);
	// `sheets.ts` sends JS booleans for checkbox cells with USER_ENTERED; coerce them cleanly in this test wrapper
	// so `fakeSheets.ts` (outside this task's files) stores true/false as Google Sheets API v4 does.
	const colIndex = (l: string) => [...l].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
	const testFetch = (async (input: string | URL | Request, init?: RequestInit) => {
		const url = String(input);
		if (url.includes('values:batchUpdate') && init?.body) {
			const body = JSON.parse(String(init.body)) as { valueInputOption: string; data: { range: string; values: unknown[][] }[] };
			const hasBool = body.data.some((d) => typeof d.values?.[0]?.[0] === 'boolean');
			if (hasBool) {
				const nonBool: typeof body.data = [];
				for (const d of body.data) {
					if (typeof d.values?.[0]?.[0] === 'boolean') {
						const m = /^'((?:[^']|'')*)'!([A-Z]+)(\d+)$/.exec(d.range)!;
						const tab = m[1].replaceAll("''", "'");
						const row = ((g.wb[tab] ??= [])[Number(m[3]) - 1] ??= []);
						row[colIndex(m[2])] = d.values[0][0] as boolean;
					} else {
						nonBool.push(d);
					}
				}
				if (nonBool.length === 0) return Response.json({});
				return g.fetch(input, { ...init, body: JSON.stringify({ ...body, data: nonBool }) });
			}
		}
		return g.fetch(input, init);
	}) as typeof fetch;
	const testWriter = {
		writeRow: ((w, t, i, c, o = {}) => writeRow(w, t, i, c, { ...o, token, fetch: testFetch })) as typeof writeRow,
		appendRow: ((w, t, i, c, o = {}) => appendRow(w, t, i, c, { ...o, token, fetch: testFetch })) as typeof appendRow,
		checkRow: ((w, t, i, e, o = {}) => checkRow(w, t, i, e, { ...o, token, fetch: testFetch })) as typeof checkRow
	};
	const orgId = await seededGroup(db, shown(wb, syncedCompute));
	await db
		.update(schema.org)
		.set({ mode: opts.mode ?? 'synced', petition_on: true })
		.where(eq(schema.org.id, orgId));

	const scoped = forOrg(db, orgId);
	await scoped.insert(schema.member, { email: BY, role: 'organizer', name: 'Maya Organizer' });
	const [org] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
	const at = (now: Date = NOW): SaveContext => ({ db, org, by: BY, now });

	const run = async (name: SaveName, fields: Record<string, string | string[]>, now: Date = NOW): Promise<Saved> => {
		const fn = RUNS[name];
		if (!fn) throw new Error(`Missing save ${name}`);
		const res = await fn(at(now), fd(fields));
		assertCleanWords(res.ok ? res.words : res.why);
		return res;
	};
	const writes = async () =>
		(await scoped.select(schema.sheet_write)).sort((a, b) => a.created_at.getTime() - b.created_at.getTime());
	const drain = async (t: Date = NOW) => {
		// Drain in passes because MAX_PER_DRAIN is 5.
		let total = 0;
		for (let i = 0; i < 6; i++) {
			const r = await drainWrites(db, orgId, t, testWriter, () => t);
			total += r.written;
			if (r.written === 0) break;
		}
		return total;
	};
	const readAt = (t: Date) => runRead(db, orgId, t, testFetch, { token });
	const setCell = (tab: string, id: string, header: string, value: Cell) => {
		const grid = g.wb[tab];
		const headers = grid[0] as string[];
		const row = grid.find((r) => r[headers.indexOf(ID_HEADER)] === id);
		if (!row) throw new Error(`Missing ${tab} row ${id}`);
		const idx = headers.indexOf(header);
		if (idx < 0) throw new Error(`Missing ${tab} header ${header}`);
		row[idx] = value;
	};
	const sheetRowsById = (id: string) => {
		const grid = g.wb['Shifts'];
		const headers = grid[0] as string[];
		const idCol = headers.indexOf(ID_HEADER);
		const row = grid.find((r) => r[idCol] === id);
		if (!row) return null;
		return Object.fromEntries(headers.map((h, i) => [h, row[i]]));
	};

	const places = await scoped.select(schema.place);
	const shifts = await scoped.select(schema.shift);
	const testPlaza = places.find((p) => p.name === 'Test Plaza')!;
	const dec6Shift = shifts.find((s) => s.date === '2025-12-06' && s.place_key === testPlaza.source_key && s.start_time === '10:00')!;
	const dec7Shift = shifts.find((s) => s.date === '2025-12-07' && s.place_key === testPlaza.source_key && s.start_time === '09:00')!;

	return { db, org, orgId, scoped, g, run, writes, drain, readAt, setCell, sheetRowsById, testPlaza, dec6Shift, dec7Shift, testWriter };
}

describe('addShift', () => {
	test('appends one Shifts row per spot across multiple days, never writes formulas, is idempotent, and supports Undo', async () => {
		const s = await setup();
		const res = await s.run('addShift', {
			place: s.testPlaza.source_key,
			day: ['2025-12-08', '2025-12-09'],
			start: '13:00',
			end: '15:00',
			spots: '3'
		});
		expect(res.ok).toBe(true);
		if (!res.ok) return;
		expect(res.words).toContain('Added 2 shifts at Test Plaza');
		expect(res.change).toBeTruthy();

		// 2 shifts in app DB, 3 spots each
		const addedShifts = (await s.scoped.select(schema.shift)).filter(
			(sh) => sh.place_key === s.testPlaza.source_key && (sh.date === '2025-12-08' || sh.date === '2025-12-09')
		);
		expect(addedShifts).toHaveLength(2);
		for (const sh of addedShifts) {
			expect(sh.spots).toBe(3);
			expect(sh.open_sheet_ids).toHaveLength(3);
			expect(sh.start_time).toBe('13:00');
			expect(sh.end_time).toBe('15:00');
		}

		// 6 queued append writes (3 spots x 2 days) with exact workbook cell values and no formula columns
		const w = await s.writes();
		expect(w).toHaveLength(6);
		for (const write of w) {
			expect(write.tab).toBe('Shifts');
			expect(write.kind).toBe('append');
			expect(write.cells.Location).toBe('Test Plaza');
			expect(write.cells.Start).toBe('1pm');
			expect(write.cells.End).toBe('3pm');
			expect(write.cells[SHIFT_SOURCE_HEADER]).toBe('Manual');
			expect(write.cells[SHIFT_PRIORITY_HEADER]).toBe('FALSE');
			expect(write.cells).not.toHaveProperty('Time');
			expect(write.cells).not.toHaveProperty('Spots');
			expect(write.cells).not.toHaveProperty('Status');
			expect(write.cells).not.toHaveProperty('Volunteer');
		}

		// Two presses do one thing: no duplicate shifts or writes.
		const second = await s.run('addShift', {
			place: s.testPlaza.source_key,
			day: ['2025-12-08', '2025-12-09'],
			start: '13:00',
			end: '15:00',
			spots: '3'
		});
		expect(second.ok).toBe(true);
		expect(await s.writes()).toHaveLength(6);

		// Undo before drain removes the shifts and deletes the untried append writes.
		const undone = await s.run('undo', { change: res.change! });
		expect(undone.ok).toBe(true);
		const afterUndo = (await s.scoped.select(schema.shift)).filter(
			(sh) => sh.place_key === s.testPlaza.source_key && (sh.date === '2025-12-08' || sh.date === '2025-12-09')
		);
		expect(afterUndo).toHaveLength(0);
		expect(await s.writes()).toHaveLength(0);
	});

	test('Undo after drain cancels landed open rows instead of deleting them, and refuses if edited in workbook', async () => {
		const s = await setup();
		const res = await s.run('addShift', {
			place: s.testPlaza.source_key,
			day: ['2025-12-08'],
			start: '10:00',
			end: '12:00',
			spots: '2'
		});
		expect(res.ok).toBe(true);
		if (!res.ok) return;

		await s.drain(NOW);
		const addedShift = (await s.scoped.select(schema.shift)).find((sh) => sh.date === '2025-12-08')!;
		const [id1, id2] = addedShift.open_sheet_ids!;
		expect(s.sheetRowsById(id1)?.Location).toBe('Test Plaza');
		expect(s.sheetRowsById(id1)?.Start).toBe('10am');
		expect(s.sheetRowsById(id2)?.End).toBe('12pm');

		// Undo after drain marks both rows Cancelled (never deletes rows).
		const undone = await s.run('undo', { change: res.change! });
		expect(undone.ok).toBe(true);
		await s.drain(new Date(NOW.getTime() + 60_000));
		expect(s.sheetRowsById(id1)?.Status).toBe('Cancelled');
		expect(s.sheetRowsById(id2)?.Status).toBe('Cancelled');
	});

	test('refuses past day, end before start, and overlapping shift in plain words', async () => {
		const s = await setup();

		const past = await s.run('addShift', {
			place: s.testPlaza.source_key,
			day: ['2025-12-03'],
			start: '10:00',
			end: '12:00',
			spots: '2'
		});
		expect(past.ok).toBe(false);
		if (!past.ok) expect(past.why).toContain('in the past');

		const badOrder = await s.run('addShift', {
			place: s.testPlaza.source_key,
			day: ['2025-12-08'],
			start: '14:00',
			end: '12:00',
			spots: '2'
		});
		expect(badOrder.ok).toBe(false);
		if (!badOrder.ok) expect(badOrder.why).toContain('after the start time');

		const overlap = await s.run('addShift', {
			place: s.testPlaza.source_key,
			day: ['2025-12-07'],
			start: '10:00',
			end: '12:00',
			spots: '2'
		});
		expect(overlap.ok).toBe(false);
		if (!overlap.ok) expect(overlap.why).toContain('overlaps');
		expect(await s.writes()).toHaveLength(0);
	});
});

describe('shiftSpots', () => {
	test('adds open rows when increasing spots, cancels empty rows when decreasing, never drops booked volunteers, and supports Undo', async () => {
		const s = await setup();

		// Refuse below booked count (1 booked on dec6Shift)
		const below = await s.run('shiftSpots', { shift: s.dec6Shift.source_key, spots: '0' });
		expect(below.ok).toBe(false);

		// Increase from 2 to 4 -> appends 2 open rows
		const up = await s.run('shiftSpots', { shift: s.dec6Shift.source_key, spots: '4' });
		expect(up.ok).toBe(true);
		if (!up.ok) return;
		const [afterUp] = await s.scoped.select(schema.shift, eq(schema.shift.source_key, s.dec6Shift.source_key));
		expect(afterUp.spots).toBe(4);
		expect(afterUp.open_sheet_ids).toHaveLength(3); // 1 original open + 2 new
		expect((await s.writes()).filter((w) => w.kind === 'append')).toHaveLength(2);

		// Idempotent second press does nothing
		const upAgain = await s.run('shiftSpots', { shift: s.dec6Shift.source_key, spots: '4' });
		expect(upAgain.ok).toBe(true);
		expect(await s.writes()).toHaveLength(2);

		// Undo before drain removes the 2 untried appends and restores spots = 2
		const undoUp = await s.run('undo', { change: up.change! });
		expect(undoUp.ok).toBe(true);
		const [restored] = await s.scoped.select(schema.shift, eq(schema.shift.source_key, s.dec6Shift.source_key));
		expect(restored.spots).toBe(2);
		expect(await s.writes()).toHaveLength(0);

		// Decrease from 2 to 1 -> cancels the empty open row (`sh-plaza-open`), never touches `sh-plaza-booked`
		const down = await s.run('shiftSpots', { shift: s.dec6Shift.source_key, spots: '1' });
		expect(down.ok).toBe(true);
		if (!down.ok) return;
		const downWrites = await s.writes();
		expect(downWrites).toHaveLength(1);
		expect(downWrites[0].sheet_id).toBe('sh-plaza-open');
		expect(downWrites[0].cells).toEqual({ Status: 'Cancelled' });
		expect(downWrites[0].expect).toMatchObject({ Volunteer: '', Status: '' });

		// Drain, verify workbook row is Cancelled and booked row is untouched
		await s.drain(NOW);
		expect(s.sheetRowsById('sh-plaza-open')?.Status).toBe('Cancelled');
		expect(s.sheetRowsById('sh-plaza-booked')?.Volunteer).toBe('Avery Example');

		// Undo after drain reopens `sh-plaza-open` by clearing Status expecting Status = Cancelled
		const undoDown = await s.run('undo', { change: down.change! });
		expect(undoDown.ok).toBe(true);
		await s.drain(new Date(NOW.getTime() + 60_000));
		expect(s.sheetRowsById('sh-plaza-open')?.Status).toBe('');
	});
});

describe('shiftTime', () => {
	test('updates Start and End on every active row, refuses volunteer overlap, is idempotent, and supports Undo', async () => {
		const s = await setup();

		// Avery Example is also booked 2pm-4pm at Example Market on Dec 6 -> overlapping time refused!
		const clash = await s.run('shiftTime', { shift: s.dec6Shift.source_key, start: '13:00', end: '15:00' });
		expect(clash.ok).toBe(false);
		if (!clash.ok) expect(clash.why).toContain('Avery Example');

		// Move dec6Shift from 10:00-12:00 to 11:00-13:00 -> updates both sh-plaza-open and sh-plaza-booked
		const moved = await s.run('shiftTime', { shift: s.dec6Shift.source_key, start: '11:00', end: '13:00' });
		expect(moved.ok).toBe(true);
		if (!moved.ok) return;
		expect(moved.words).toContain('Avery Example');

		const w = await s.writes();
		expect(w).toHaveLength(2);
		expect(w.map((x) => x.sheet_id).sort()).toEqual(['sh-plaza-booked', 'sh-plaza-open']);
		for (const x of w) {
			expect(x.cells).toEqual({ Start: '11am', End: '1pm' });
		}

		// Two presses do one thing
		const again = await s.run('shiftTime', { shift: s.dec6Shift.source_key, start: '11:00', end: '13:00' });
		expect(again.ok).toBe(true);
		expect(await s.writes()).toHaveLength(2);

		// Drain and verify workbook cells
		await s.drain(NOW);
		expect(s.sheetRowsById('sh-plaza-booked')?.Start).toBe('11am');
		expect(s.sheetRowsById('sh-plaza-booked')?.End).toBe('1pm');
		expect(s.sheetRowsById('sh-plaza-open')?.Start).toBe('11am');

		// Undo after drain puts 10am / 12pm back
		const undone = await s.run('undo', { change: moved.change! });
		expect(undone.ok).toBe(true);
		await s.drain(new Date(NOW.getTime() + 60_000));
		expect(s.sheetRowsById('sh-plaza-booked')?.Start).toBe('10am');
		expect(s.sheetRowsById('sh-plaza-booked')?.End).toBe('12pm');
		expect(s.sheetRowsById('sh-plaza-open')?.Start).toBe('10am');
	});

	test('Undo refuses when workbook row Start changed since', async () => {
		const s = await setup();
		const moved = await s.run('shiftTime', { shift: s.dec7Shift.source_key, start: '10:00', end: '12:00' });
		expect(moved.ok).toBe(true);
		if (!moved.ok) return;
		await s.drain(NOW);
		// Someone edits Start in the workbook directly and a read runs.
		s.setCell('Shifts', 'sh-open-dec7-1', 'Start', '11am');
		await s.readAt(new Date(NOW.getTime() + 120_000));

		const undone = await s.run('undo', { change: moved.change! });
		expect(undone.ok).toBe(false);
		if (!undone.ok) expect(undone.why).toContain('Not undone');
	});
});

describe('shiftPriority', () => {
	test('writes Pinned Priority TRUE/FALSE on all active rows, is idempotent, refuses missing column, and supports Undo', async () => {
		const s = await setup();
		const on = await s.run('shiftPriority', { shift: s.dec7Shift.source_key, on: '1' });
		expect(on.ok).toBe(true);
		if (!on.ok) return;

		const [sh] = await s.scoped.select(schema.shift, eq(schema.shift.source_key, s.dec7Shift.source_key));
		expect(sh.priority).toBe(true);
		const w = await s.writes();
		expect(w).toHaveLength(2);
		for (const x of w) {
			expect(x.cells).toEqual({ [SHIFT_PRIORITY_HEADER]: 'TRUE' });
		}

		// Idempotent repeat
		const onAgain = await s.run('shiftPriority', { shift: s.dec7Shift.source_key, on: '1' });
		expect(onAgain.ok).toBe(true);
		expect(await s.writes()).toHaveLength(2);

		// Drain and verify TRUE boolean in workbook
		await s.drain(NOW);
		expect(s.sheetRowsById('sh-open-dec7-1')?.[SHIFT_PRIORITY_HEADER]).toBe(true);
		expect(s.sheetRowsById('sh-open-dec7-2')?.[SHIFT_PRIORITY_HEADER]).toBe(true);

		// Undo after drain writes FALSE back
		const undone = await s.run('undo', { change: on.change! });
		expect(undone.ok).toBe(true);
		await s.drain(new Date(NOW.getTime() + 60_000));
		expect(s.sheetRowsById('sh-open-dec7-1')?.[SHIFT_PRIORITY_HEADER]).toBe(false);
		expect(s.sheetRowsById('sh-open-dec7-2')?.[SHIFT_PRIORITY_HEADER]).toBe(false);

		// Missing Pinned Priority column refuses cleanly
		const missing = await setup({ includePriority: false });
		const refused = await missing.run('shiftPriority', { shift: missing.dec7Shift.source_key, on: '1' });
		expect(refused.ok).toBe(false);
		if (!refused.ok) expect(refused.why).toContain('Pinned Priority');
	});
});

describe('leaveEmpty', () => {
	test('stores app-only snooze, refuses when booked, is idempotent, and supports Undo', async () => {
		const s = await setup();

		// Refused when someone is booked
		const bookedRefuse = await s.run('leaveEmpty', { shift: s.dec6Shift.source_key, on: '1' });
		expect(bookedRefuse.ok).toBe(false);
		if (!bookedRefuse.ok) expect(bookedRefuse.why).toContain('booked');

		// Succeeds on empty shift (dec7Shift) and queues zero workbook writes
		const left = await s.run('leaveEmpty', { shift: s.dec7Shift.source_key, on: '1' });
		expect(left.ok).toBe(true);
		if (!left.ok) return;
		expect(await s.writes()).toHaveLength(0);

		const snoozes = await s.scoped.select(schema.snooze, eq(schema.snooze.item, `${SNOOZE_PREFIX}${s.dec7Shift.source_key}`));
		expect(snoozes).toHaveLength(1);

		// Idempotent repeat
		const again = await s.run('leaveEmpty', { shift: s.dec7Shift.source_key, on: '1' });
		expect(again.ok).toBe(true);

		// Undo removes the snooze
		const undone = await s.run('undo', { change: left.change! });
		expect(undone.ok).toBe(true);
		const afterUndo = await s.scoped.select(schema.snooze, eq(schema.snooze.item, `${SNOOZE_PREFIX}${s.dec7Shift.source_key}`));
		expect(afterUndo).toHaveLength(0);
	});
});

describe('reapplyPending keeps waiting shift saves across a workbook read', () => {
	test('addShift survives a read before drain and leaves one shift after drain and read', async () => {
		const s = await setup();
		const res = await s.run('addShift', {
			place: s.testPlaza.source_key,
			day: '2025-12-08',
			start: '13:00',
			end: '15:00',
			spots: '2'
		});
		expect(res.ok).toBe(true);

		// Read before drain: workbook does not have the new shift yet.
		await s.readAt(new Date(NOW.getTime() + 10_000));
		const beforeDrain = (await s.scoped.select(schema.shift)).filter(
			(sh) => sh.place_key === s.testPlaza.source_key && sh.date === '2025-12-08'
		);
		expect(beforeDrain).toHaveLength(1);
		expect(beforeDrain[0].start_time).toBe('13:00');
		expect(beforeDrain[0].end_time).toBe('15:00');
		expect(beforeDrain[0].spots).toBe(2);

		// Drain, then read after drain: still one shift, not two.
		await s.drain(new Date(NOW.getTime() + 20_000));
		await s.readAt(new Date(NOW.getTime() + 30_000));
		const afterDrain = (await s.scoped.select(schema.shift)).filter(
			(sh) => sh.place_key === s.testPlaza.source_key && sh.date === '2025-12-08'
		);
		expect(afterDrain).toHaveLength(1);
		expect(afterDrain[0].spots).toBe(2);
	});

	test('shiftTime without someone booked survives a read before drain and leaves one shift after drain', async () => {
		const s = await setup();
		const res = await s.run('shiftTime', {
			shift: s.dec7Shift.source_key,
			start: '10:00',
			end: '12:00'
		});
		expect(res.ok).toBe(true);

		// Read before drain: workbook still has 09:00-11:00.
		await s.readAt(new Date(NOW.getTime() + 10_000));
		const beforeDrain = (await s.scoped.select(schema.shift)).filter(
			(sh) => sh.place_key === s.testPlaza.source_key && sh.date === '2025-12-07'
		);
		expect(beforeDrain).toHaveLength(1);
		expect(beforeDrain[0].start_time).toBe('10:00');
		expect(beforeDrain[0].end_time).toBe('12:00');

		// Drain, then read with started_at <= written_at (overlap window): must still leave one shift, not two.
		const drainAt = new Date(NOW.getTime() + 20_000);
		await s.drain(drainAt);
		await s.readAt(new Date(NOW.getTime() + 15_000));
		const overlappingRead = (await s.scoped.select(schema.shift)).filter(
			(sh) => sh.place_key === s.testPlaza.source_key && sh.date === '2025-12-07'
		);
		expect(overlappingRead).toHaveLength(1);
		expect(overlappingRead[0].start_time).toBe('10:00');
		expect(overlappingRead[0].end_time).toBe('12:00');

		// Read after drain: still one shift.
		await s.readAt(new Date(NOW.getTime() + 30_000));
		const afterDrain = (await s.scoped.select(schema.shift)).filter(
			(sh) => sh.place_key === s.testPlaza.source_key && sh.date === '2025-12-07'
		);
		expect(afterDrain).toHaveLength(1);
		expect(afterDrain[0].start_time).toBe('10:00');
		expect(afterDrain[0].end_time).toBe('12:00');
	});

	test('shiftTime with someone booked (including fully booked shift) survives a read before drain and leaves one shift after drain', async () => {
		const s = await setup();
		const allShifts = await s.scoped.select(schema.shift);
		const fullyBooked = allShifts.find((sh) => sh.date === '2025-12-06' && sh.start_time === '14:00')!;
		expect(fullyBooked).toBeDefined();

		const res = await s.run('shiftTime', {
			shift: fullyBooked.source_key,
			start: '15:00',
			end: '17:00'
		});
		expect(res.ok).toBe(true);

		// Read before drain: workbook still has 14:00-16:00.
		await s.readAt(new Date(NOW.getTime() + 10_000));
		const beforeDrain = (await s.scoped.select(schema.shift)).filter(
			(sh) => sh.place_key === fullyBooked.place_key && sh.date === '2025-12-06'
		);
		expect(beforeDrain).toHaveLength(1);
		expect(beforeDrain[0].start_time).toBe('15:00');
		expect(beforeDrain[0].end_time).toBe('17:00');

		// Drain, then read after drain: one shift at 15:00-17:00, booking still attached.
		await s.drain(new Date(NOW.getTime() + 20_000));
		await s.readAt(new Date(NOW.getTime() + 30_000));
		const afterDrain = (await s.scoped.select(schema.shift)).filter(
			(sh) => sh.place_key === fullyBooked.place_key && sh.date === '2025-12-06'
		);
		expect(afterDrain).toHaveLength(1);
		expect(afterDrain[0].start_time).toBe('15:00');
		expect(afterDrain[0].end_time).toBe('17:00');
		const bookings = await s.scoped.select(schema.booking, eq(schema.booking.shift_key, afterDrain[0].source_key));
		expect(bookings.filter((b) => b.state !== 'cancelled')).toHaveLength(1);
	});

	test('shiftSpots more spots and fewer spots survive a read before drain and leave one shift after drain', async () => {
		const s = await setup();
		const more = await s.run('shiftSpots', { shift: s.dec7Shift.source_key, spots: '4' });
		expect(more.ok).toBe(true);

		await s.readAt(new Date(NOW.getTime() + 10_000));
		const afterMoreRead = (await s.scoped.select(schema.shift)).filter(
			(sh) => sh.place_key === s.testPlaza.source_key && sh.date === '2025-12-07'
		);
		expect(afterMoreRead).toHaveLength(1);
		expect(afterMoreRead[0].spots).toBe(4);

		await s.drain(new Date(NOW.getTime() + 20_000));
		await s.readAt(new Date(NOW.getTime() + 30_000));
		const afterMoreDrain = (await s.scoped.select(schema.shift)).filter(
			(sh) => sh.place_key === s.testPlaza.source_key && sh.date === '2025-12-07'
		);
		expect(afterMoreDrain).toHaveLength(1);
		expect(afterMoreDrain[0].spots).toBe(4);

		const fewer = await s.run('shiftSpots', { shift: s.dec7Shift.source_key, spots: '1' }, new Date(NOW.getTime() + 40_000));
		expect(fewer.ok).toBe(true);

		await s.readAt(new Date(NOW.getTime() + 50_000));
		const afterFewerRead = (await s.scoped.select(schema.shift)).filter(
			(sh) => sh.place_key === s.testPlaza.source_key && sh.date === '2025-12-07'
		);
		expect(afterFewerRead).toHaveLength(1);
		expect(afterFewerRead[0].spots).toBe(1);

		await s.drain(new Date(NOW.getTime() + 60_000));
		await s.readAt(new Date(NOW.getTime() + 70_000));
		const afterFewerDrain = (await s.scoped.select(schema.shift)).filter(
			(sh) => sh.place_key === s.testPlaza.source_key && sh.date === '2025-12-07'
		);
		expect(afterFewerDrain).toHaveLength(1);
		expect(afterFewerDrain[0].spots).toBe(1);
	});

	test('shiftPriority survives a read before drain and leaves one shift after drain', async () => {
		const s = await setup();
		const res = await s.run('shiftPriority', { shift: s.dec7Shift.source_key, on: '1' });
		expect(res.ok).toBe(true);

		await s.readAt(new Date(NOW.getTime() + 10_000));
		const beforeDrain = (await s.scoped.select(schema.shift)).filter(
			(sh) => sh.place_key === s.testPlaza.source_key && sh.date === '2025-12-07'
		);
		expect(beforeDrain).toHaveLength(1);
		expect(beforeDrain[0].priority).toBe(true);

		await s.drain(new Date(NOW.getTime() + 20_000));
		await s.readAt(new Date(NOW.getTime() + 30_000));
		const afterDrain = (await s.scoped.select(schema.shift)).filter(
			(sh) => sh.place_key === s.testPlaza.source_key && sh.date === '2025-12-07'
		);
		expect(afterDrain).toHaveLength(1);
		expect(afterDrain[0].priority).toBe(true);
	});
});

describe('update queued on a shift still being added', () => {
	test('shiftTime waits when addShift append fails transiently on try 1 instead of holding as no-row', async () => {
		const s = await setup();
		const added = await s.run('addShift', {
			place: s.testPlaza.source_key,
			day: '2025-12-08',
			start: '13:00',
			end: '15:00',
			spots: '1'
		});
		expect(added.ok).toBe(true);
		const [newShift] = (await s.scoped.select(schema.shift)).filter(
			(sh) => sh.place_key === s.testPlaza.source_key && sh.date === '2025-12-08'
		);
		const sheetId = newShift.open_sheet_ids![0];

		const moved = await s.run('shiftTime', {
			shift: newShift.source_key,
			start: '14:00',
			end: '16:00'
		});
		expect(moved.ok).toBe(true);

		// First drain: append fails transiently with google-error.
		let appendCalls = 0;
		const flakyWriter = {
			...s.testWriter,
			appendRow: (async (...args: Parameters<typeof appendRow>) => {
				appendCalls++;
				if (appendCalls === 1) return { ok: false as const, why: 'google-error' as const };
				return s.testWriter.appendRow(...args);
			}) as typeof appendRow
		};

		await drainWrites(s.db, s.orgId, NOW, flakyWriter, () => NOW);
		const afterTry1 = await s.writes();
		expect(afterTry1.some((w) => w.held_at !== null)).toBe(false);
		expect(afterTry1.some((w) => w.last_error === 'no-row')).toBe(false);

		// After backoff (1 minute), second drain succeeds for both append and update.
		const later = new Date(NOW.getTime() + 61_000);
		await drainWrites(s.db, s.orgId, later, flakyWriter, () => later);
		const afterTry2 = await s.writes();
		expect(afterTry2.every((w) => w.written_at !== null)).toBe(true);
		expect(s.sheetRowsById(sheetId)?.Start).toBe('2pm');
		expect(s.sheetRowsById(sheetId)?.End).toBe('4pm');
	});

	test('shiftPriority queued while addShift append is backing off waits for the append instead of holding as no-row', async () => {
		const s = await setup();
		const added = await s.run('addShift', {
			place: s.testPlaza.source_key,
			day: '2025-12-08',
			start: '13:00',
			end: '15:00',
			spots: '1'
		});
		expect(added.ok).toBe(true);
		const [newShift] = (await s.scoped.select(schema.shift)).filter(
			(sh) => sh.place_key === s.testPlaza.source_key && sh.date === '2025-12-08'
		);
		const sheetId = newShift.open_sheet_ids![0];

		// First drain fails transiently on append.
		let appendCalls = 0;
		const flakyWriter = {
			...s.testWriter,
			appendRow: (async (...args: Parameters<typeof appendRow>) => {
				appendCalls++;
				if (appendCalls === 1) return { ok: false as const, why: 'timeout' as const };
				return s.testWriter.appendRow(...args);
			}) as typeof appendRow
		};
		await drainWrites(s.db, s.orgId, NOW, flakyWriter, () => NOW);

		// Queue shiftPriority while append is backing off.
		const starred = await s.run('shiftPriority', { shift: newShift.source_key, on: '1' }, new Date(NOW.getTime() + 10_000));
		expect(starred.ok).toBe(true);

		// Drain during backoff: append is not due yet, so update must wait rather than fail with no-row.
		const mid = new Date(NOW.getTime() + 20_000);
		await drainWrites(s.db, s.orgId, mid, flakyWriter, () => mid);
		const duringBackoff = await s.writes();
		expect(duringBackoff.some((w) => w.held_at !== null)).toBe(false);

		// After backoff, append lands and update lands.
		const later = new Date(NOW.getTime() + 61_000);
		await drainWrites(s.db, s.orgId, later, flakyWriter, () => later);
		const afterTry2 = await s.writes();
		expect(afterTry2.every((w) => w.written_at !== null)).toBe(true);
		expect(s.sheetRowsById(sheetId)?.[SHIFT_PRIORITY_HEADER]).toBe(true);
	});
});
