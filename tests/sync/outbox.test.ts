import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Db } from '../../src/lib/server/db/client';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { dismissMessage } from '../../src/lib/server/app/outbox';
import { snoozeItem } from '../../src/lib/server/app/needs';
import { runRead } from '../../src/lib/server/mirror/run';
import {
	dismissWrite,
	drainWrites,
	hasPendingWrites,
	knownCell,
	lastAppValue,
	parityProblems,
	queueOwnRow,
	STATUS_OVER,
	queueWrite,
	reapplyPending,
	replaceUntried,
	same,
	writeProblems
} from '../../src/lib/server/sync/outbox';
import { appendRow, writeRow, type WriteResult } from '../../src/lib/server/sync/sheets';
import { LINK_HEADER, type Cell, type Workbook } from '../../src/lib/workbook/shape';
import { makeWorkbook, PLACES_HEADERS, SHIFTS_HEADERS, withExtraColumn, withPlaces } from '../fixtures/workbook';
import { makeOrg, testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { sheetsHolding as fakeSheets, shown } from '../helpers/fakeSheets';
import { syncedCompute, syncedWorkbook } from '../helpers/syncedWorkbook';
import { SHEET_ID, token } from '../mirror/google';

const NOW = new Date('2025-12-07T12:00:00Z');
const min = (n: number) => new Date(NOW.getTime() + n * 60_000);

afterEach(() => vi.restoreAllMocks());
const quiet = () => {
	vi.spyOn(console, 'log').mockImplementation(() => {});
	vi.spyOn(console, 'error').mockImplementation(() => {});
};

async function group(mode: 'mirror' | 'synced' = 'synced') {
	const db = await testDb();
	const orgId = await makeOrg(db, 'Made-up Group');
	await db.update(schema.org).set({ workbook_id: SHEET_ID, mode }).where(eq(schema.org.id, orgId));
	return { db, orgId };
}

const writes = (db: Db, orgId: string) => forOrg(db, orgId).select(schema.sheet_write);

/** A writer whose answers are scripted; every call is recorded. */
function scripted(answers: { write?: WriteResult[]; append?: WriteResult[] } = {}) {
	const calls: { fn: 'writeRow' | 'appendRow'; args: unknown[] }[] = [];
	const next = (list: WriteResult[] | undefined) => (list && list.length > 1 ? list.shift()! : (list?.[0] ?? { ok: true as const }));
	return {
		calls,
		writer: {
			writeRow: (async (...args: unknown[]) => {
				calls.push({ fn: 'writeRow', args });
				return next(answers.write);
			}) as typeof writeRow,
			appendRow: (async (...args: unknown[]) => {
				calls.push({ fn: 'appendRow', args });
				return next(answers.append);
			}) as typeof appendRow
		}
	};
}

const statusUpdate = { tab: 'Shifts', sheetId: 'abc', kind: 'update' as const, cells: { Status: 'Tentative' }, recordKey: 'row:abc' };

// ---- A fake Google Sheets that holds a workbook and applies writes to it ----

const colIndex = (l: string) => [...l].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;

function sheetsHolding(wb: Workbook) {
	const grid = (tab: string) => (wb[tab] ??= []);
	const read = (range: string) => {
		const m = /^'((?:[^']|'')*)'(?:!(.*))?$/.exec(range)!;
		const tab = m[1].replaceAll("''", "'");
		const g = grid(tab);
		const r = m[2];
		if (r === undefined) return { range, values: g };
		if (/^\d+:\d+$/.test(r)) return { range, values: [g[Number(r.split(':')[0]) - 1] ?? []] };
		if (/^([A-Z]+):\1$/.test(r)) {
			const c = colIndex(r.split(':')[0]);
			return { range, values: g.map((row) => (row[c] === undefined || row[c] === null ? [] : [row[c]])) };
		}
		const [, col, row] = /^([A-Z]+)(\d+)$/.exec(r)!;
		const v = (g[Number(row) - 1] ?? [])[colIndex(col)];
		return { range, values: v === undefined || v === null || v === '' ? [] : [[v]] };
	};
	const typed = (v: string): Cell => (/^\d+(\.\d+)?$/.test(v) ? Number(v) : v);
	const fetchFn = (async (input: string | URL | Request, init?: RequestInit) => {
		const url = String(input);
		const body = init?.body ? JSON.parse(String(init.body)) : undefined;
		if (url.includes('values:batchGet')) {
			return Response.json({ valueRanges: new URL(url).searchParams.getAll('ranges').map(read) });
		}
		if (url.includes('values:batchUpdate')) {
			for (const d of body.data as { range: string; values: string[][] }[]) {
				const m = /^'((?:[^']|'')*)'!([A-Z]+)(\d+)$/.exec(d.range)!;
				const g = grid(m[1].replaceAll("''", "'"));
				const row = (g[Number(m[3]) - 1] ??= []);
				row[colIndex(m[2])] = body.valueInputOption === 'RAW' ? d.values[0][0] : typed(d.values[0][0]);
			}
			return Response.json({});
		}
		if (url.includes(':append')) {
			const range = decodeURIComponent(url.split('/values/')[1].split(':append')[0]);
			const tab = /^'((?:[^']|'')*)'/.exec(range)![1].replaceAll("''", "'");
			grid(tab).push((body.values[0] as string[]).map(typed));
			return Response.json({});
		}
		if (url.includes('/values/')) {
			return Response.json(read(decodeURIComponent(url.split('/values/')[1].split('?')[0])));
		}
		return Response.json({ sheets: Object.keys(wb).map((title) => ({ properties: { title } })) });
	}) as typeof fetch;
	const writer = {
		writeRow: ((w, t, i, c, o = {}) => writeRow(w, t, i, c, { ...o, token, fetch: fetchFn })) as typeof writeRow,
		appendRow: ((w, t, i, c, o = {}) => appendRow(w, t, i, c, { ...o, token, fetch: fetchFn })) as typeof appendRow
	};
	return { fetch: fetchFn, writer, wb };
}

/** Where the ID column goes: the end of Shifts. */
const ID_AT = SHIFTS_HEADERS.length;

/** The made-up workbook with an ID column at the end of Shifts. Sheet rows listed in `blank` get no ID. */
function withShiftIds(blank: number[] = []): Workbook {
	const wb = withExtraColumn(makeWorkbook(), 'Shifts', 'ID', ID_AT);
	wb['Shifts'] = wb['Shifts'].map((row, i) => {
		const copy = row.slice();
		if (i > 0 && !blank.includes(i + 1)) copy[ID_AT] = `id${i + 1}`;
		return copy;
	});
	return wb;
}

const read = (db: Db, orgId: string, at: Date, g: ReturnType<typeof sheetsHolding>) =>
	runRead(db, orgId, at, g.fetch, { token });

describe('the outbox', () => {
	test('a queued write is written and marked written', async () => {
		const { db, orgId } = await group();
		quiet();
		await queueWrite(db, orgId, statusUpdate);
		const s = scripted();
		expect(await drainWrites(db, orgId, NOW, s.writer, () => NOW)).toEqual({ written: 1, failed: 0 });
		expect(s.calls).toHaveLength(1);
		expect(s.calls[0].fn).toBe('writeRow');
		expect(s.calls[0].args.slice(0, 4)).toEqual([SHEET_ID, 'Shifts', 'abc', { Status: 'Tentative' }]);
		const [w] = await writes(db, orgId);
		expect(w.written_at).toEqual(NOW);
		expect(w.tries).toBe(0);
		// Written once: a second drain calls nothing.
		expect(await drainWrites(db, orgId, min(10), s.writer)).toEqual({ written: 0, failed: 0 });
		expect(s.calls).toHaveLength(1);
	});

	test('a failed write is retried and given up after 5 tries, then listed as a problem', async () => {
		const { db, orgId } = await group();
		quiet();
		await queueWrite(db, orgId, statusUpdate);
		const s = scripted({ write: [{ ok: false, why: 'google-error' }] });
		// Tries back off 1, 2, 4, 8 minutes.
		await drainWrites(db, orgId, NOW, s.writer);
		expect(s.calls).toHaveLength(1);
		await drainWrites(db, orgId, min(0.5), s.writer);
		expect(s.calls).toHaveLength(1);
		const at = [1, 3, 7, 15];
		for (const [i, m] of at.entries()) {
			await drainWrites(db, orgId, min(m - 0.1), s.writer);
			expect(s.calls).toHaveLength(i + 1);
			expect(await drainWrites(db, orgId, min(m), s.writer)).toEqual({ written: 0, failed: 1 });
			expect(s.calls).toHaveLength(i + 2);
		}
		const [w] = await writes(db, orgId);
		expect(w.tries).toBe(5);
		expect(w.last_error).toBe('google-error');
		expect(w.given_up_at).toEqual(min(15));
		expect(w.written_at).toBeNull();
		await drainWrites(db, orgId, min(600), s.writer);
		expect(s.calls).toHaveLength(5);
		expect(await writeProblems(db, orgId)).toEqual([
			{ id: w.id, tab: 'Shifts', recordKey: 'row:abc', kind: 'not-written', about: null, words: 'Not written to the workbook: Google Sheets returned an error' }
		]);
	});

	test('an append retried after a timeout is not written twice when its row is already there', async () => {
		const { db, orgId } = await group();
		quiet();
		await queueWrite(db, orgId, { tab: 'Shifts', sheetId: 'new1', kind: 'append', cells: { Status: 'Tentative' }, recordKey: 'row:new1' });
		const g = sheetsHolding(withShiftIds());
		let first = true;
		// The first try lands, but its answer is lost to a timeout.
		const writer = {
			...g.writer,
			appendRow: (async (...args: Parameters<typeof appendRow>) => {
				const landed = await g.writer.appendRow(...args);
				if (first) return ((first = false), { ok: false, why: 'timeout' });
				return landed;
			}) as typeof appendRow
		};
		await drainWrites(db, orgId, NOW, writer);
		expect(await drainWrites(db, orgId, min(1), writer, () => min(1))).toEqual({ written: 1, failed: 0 });
		// The retry found its ID on the tab and added nothing.
		const ids = g.wb['Shifts'].map((r) => r[ID_AT]);
		expect(ids.filter((id) => id === 'new1')).toHaveLength(1);
		expect((await writes(db, orgId))[0].written_at).toEqual(min(1));
	});

	test('an append retried when its row is not there appends again', async () => {
		const { db, orgId } = await group();
		quiet();
		await queueWrite(db, orgId, { tab: 'Shifts', sheetId: 'new1', kind: 'append', cells: { Status: 'Tentative' }, recordKey: 'row:new1' });
		const s = scripted({ append: [{ ok: false, why: 'timeout' }, { ok: true }] });
		await drainWrites(db, orgId, NOW, s.writer);
		expect(await drainWrites(db, orgId, min(1), s.writer)).toEqual({ written: 1, failed: 0 });
		// appendRow looks the ID up itself, on the same read that finds the free row.
		expect(s.calls.map((c) => c.fn)).toEqual(['appendRow', 'appendRow']);
	});

	test('a booking write answered changed is held, not retried, and flagged for an organizer', async () => {
		const { db, orgId } = await group();
		quiet();
		await queueWrite(db, orgId, { ...statusUpdate, cells: { Volunteer: 'Made Up', Status: 'Tentative' }, expect: { Volunteer: '' } });
		const s = scripted({ write: [{ ok: false, why: 'changed', row: 4 }] });
		expect(await drainWrites(db, orgId, NOW, s.writer)).toEqual({ written: 0, failed: 1 });
		expect((s.calls[0].args[4] as { expect?: unknown }).expect).toEqual({ Volunteer: '' });
		await drainWrites(db, orgId, min(60), s.writer);
		expect(s.calls).toHaveLength(1);
		const [w] = await writes(db, orgId);
		expect(w.held_at).toEqual(NOW);
		expect(w.tries).toBe(0);
		expect(w.given_up_at).toBeNull();
		expect(await writeProblems(db, orgId)).toEqual([
			{ id: w.id, tab: 'Shifts', recordKey: 'row:abc', kind: 'held', row: 4, about: null, words: 'Row moved: ID beside a different shift' }
		]);
	});

	test('a write answered duplicate (two rows share the ID) is held, not retried, and listed', async () => {
		const { db, orgId } = await group();
		quiet();
		await queueWrite(db, orgId, statusUpdate);
		const s = scripted({ write: [{ ok: false, why: 'duplicate' }] });
		expect(await drainWrites(db, orgId, NOW, s.writer)).toEqual({ written: 0, failed: 1 });
		await drainWrites(db, orgId, min(60), s.writer);
		expect(s.calls).toHaveLength(1);
		const [w] = await writes(db, orgId);
		expect(w).toMatchObject({ held_at: NOW, last_error: 'duplicate', given_up_at: null });
		expect((await writeProblems(db, orgId)).map((p) => [p.kind, p.words])).toEqual([
			['held', 'Held: two rows in the workbook have the same ID']
		]);
	});

	test('a drain cut off after its write landed: the next try finds it there and marks it written, not held', async () => {
		const { db, orgId } = await group();
		quiet();
		const g = sheetsHolding(withShiftIds());
		const vol = (g.wb['Shifts'][0] as string[]).indexOf('Volunteer');
		// A fill of row 5's Volunteer, expecting it blank, as a booking sends it.
		g.wb['Shifts'][4][vol] = '';
		await queueWrite(db, orgId, { tab: 'Shifts', sheetId: 'id5', kind: 'update', recordKey: 'row:id5', cells: { Volunteer: 'Made Up' }, expect: { Volunteer: '' } });
		// The function is stopped right after Google took the write, before it was recorded.
		const killed = {
			...g.writer,
			writeRow: (async (...args: Parameters<typeof writeRow>) => {
				await g.writer.writeRow(...args);
				throw new Error('function stopped');
			}) as typeof writeRow
		};
		await expect(drainWrites(db, orgId, NOW, killed)).rejects.toThrow('function stopped');
		expect(g.wb['Shifts'][4][vol]).toBe('Made Up');
		// The drain lease was let go, and the write's own lease runs out: the next drain tries again.
		expect(await drainWrites(db, orgId, min(3), g.writer, () => min(3))).toEqual({ written: 1, failed: 0 });
		const [w] = await writes(db, orgId);
		expect(w).toMatchObject({ written_at: min(3), held_at: null, given_up_at: null });
		expect(await hasPendingWrites(db, orgId)).toBe(false);
	});

	test('a second drain for the group returns at once while one runs, and a lease left by a stopped run runs out', async () => {
		const { db, orgId } = await group();
		quiet();
		await queueWrite(db, orgId, statusUpdate);
		// A run that was stopped left its lease, which ends two minutes on.
		await db.update(schema.org).set({ drain_until: min(2) }).where(eq(schema.org.id, orgId));
		const s = scripted();
		expect(await drainWrites(db, orgId, min(1), s.writer)).toEqual({ written: 0, failed: 0 });
		expect(s.calls).toEqual([]);
		expect(await drainWrites(db, orgId, min(2), s.writer)).toEqual({ written: 1, failed: 0 });
		// A drain that finished lets go of its lease.
		const [org] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
		expect(org.drain_until).toBeNull();
	});

	test('a drain sends at most 5 writes; the rest go on the next', async () => {
		const { db, orgId } = await group();
		quiet();
		for (let i = 0; i < 7; i++) await queueWrite(db, orgId, { ...statusUpdate, sheetId: `r${i}`, recordKey: `row:r${i}` });
		const s = scripted();
		expect(await drainWrites(db, orgId, NOW, s.writer)).toEqual({ written: 5, failed: 0 });
		expect(await drainWrites(db, orgId, NOW, s.writer)).toEqual({ written: 2, failed: 0 });
		expect(s.calls.map((c) => c.args[2])).toEqual(['r0', 'r1', 'r2', 'r3', 'r4', 'r5', 'r6']);
	});

	test('an organizer dismisses a held or given-up write; a write still waiting cannot be dismissed', async () => {
		const { db, orgId } = await group();
		quiet();
		await queueWrite(db, orgId, statusUpdate);
		const [waiting] = await writes(db, orgId);
		expect(await dismissWrite(db, orgId, waiting.id)).toBe(false);
		await drainWrites(db, orgId, NOW, scripted({ write: [{ ok: false, why: 'changed' }] }).writer);
		expect(await writeProblems(db, orgId)).toHaveLength(1);
		expect(await dismissWrite(db, orgId, waiting.id)).toBe(true);
		expect(await writeProblems(db, orgId)).toEqual([]);
		const [w] = await writes(db, orgId);
		expect(w.dismissed_at).not.toBeNull();
		// Another group's write is not reached.
		const other = await makeOrg(db, 'Other Made-up Group');
		expect(await dismissWrite(db, other, waiting.id)).toBe(false);
	});

	test('a mirror-mode group never queues or drains a write', async () => {
		const { db, orgId } = await group('mirror');
		quiet();
		await queueWrite(db, orgId, statusUpdate);
		expect(await writes(db, orgId)).toEqual([]);
		// Even a write left from an earlier time is not drained.
		await forOrg(db, orgId).insert(schema.sheet_write, {
			tab: 'Shifts',
			sheet_id: 'abc',
			kind: 'update',
			cells: { Status: 'Tentative' },
			record_key: 'row:abc',
			created_at: NOW,
			next_try_at: NOW
		});
		const s = scripted();
		expect(await drainWrites(db, orgId, NOW, s.writer)).toEqual({ written: 0, failed: 0 });
		expect(s.calls).toEqual([]);
	});
});

describe('reads in a synced group', () => {
	test('a read that does not yet show a pending booking keeps it and writes it again', async () => {
		const { db, orgId } = await group();
		quiet();
		const g = sheetsHolding(withShiftIds());
		expect(await read(db, orgId, NOW, g)).toEqual({ ok: true });
		const scoped = forOrg(db, orgId);
		const [devon] = await scoped.select(schema.person, eq(schema.person.name, 'Devon Testwell'));
		const [avery] = await scoped.select(schema.booking, eq(schema.booking.source_key, 'row:id2'));

		// The app books Devon onto Thursday's market shift: a new row, queued but not yet written.
		await scoped.insert(schema.booking, {
			source_key: 'row:new1',
			source_row: 0,
			sheet_id: 'new1',
			person_key: devon.source_key,
			shift_key: avery.shift_key,
			state: 'booked',
			source: 'volunteer'
		});
		await queueWrite(db, orgId, {
			tab: 'Shifts',
			sheetId: 'new1',
			kind: 'append',
			cells: { Date: '45995', Time: '9am–12pm', Location: 'Example Market', Volunteer: 'Devon Testwell', Status: 'Tentative' },
			recordKey: 'row:new1'
		});

		// A read lands before the write: the booking stays.
		expect(await read(db, orgId, min(1), g)).toEqual({ ok: true });
		const kept = await scoped.select(schema.booking, eq(schema.booking.source_key, 'row:new1'));
		expect(kept).toHaveLength(1);
		expect(kept[0].source).toBe('volunteer');

		// The write goes out, and the next read finds the row in the sheet: still one booking.
		expect(await drainWrites(db, orgId, min(2), g.writer, () => min(2))).toEqual({ written: 1, failed: 0 });
		expect(g.wb['Shifts'].filter((r) => r[ID_AT] === 'new1')).toHaveLength(1);
		expect(await read(db, orgId, min(3), g)).toEqual({ ok: true });
		const after = await scoped.select(schema.booking, eq(schema.booking.person_key, devon.source_key));
		expect(after.filter((b) => b.shift_key === avery.shift_key).map((b) => b.source_key)).toEqual(['row:new1']);
	});

	test('reapplyPending puts back a pending record a read removed and counts it', async () => {
		const { db, orgId } = await group();
		quiet();
		const g = sheetsHolding(withShiftIds());
		await read(db, orgId, NOW, g);
		const scoped = forOrg(db, orgId);
		await scoped.update(schema.booking, { state: 'booked' }, eq(schema.booking.source_key, 'row:id3'));
		await queueWrite(db, orgId, { tab: 'Shifts', sheetId: 'id3', kind: 'update', cells: { Status: 'Tentative' }, recordKey: 'row:id3' });
		await scoped.update(schema.booking, { state: 'pencilled' }, eq(schema.booking.source_key, 'row:id3'));
		expect(await reapplyPending(db, orgId)).toBe(1);
		const [b] = await scoped.select(schema.booking, eq(schema.booking.source_key, 'row:id3'));
		expect(b.state).toBe('booked');
	});

	test('a read that begins after a drain began but before its write landed keeps the booking', async () => {
		const { db, orgId } = await group();
		quiet();
		const g = sheetsHolding(withShiftIds());
		await read(db, orgId, NOW, g);
		const scoped = forOrg(db, orgId);
		const [avery] = await scoped.select(schema.booking, eq(schema.booking.source_key, 'row:id2'));
		const [made] = await scoped.insert(schema.booking, {
			source_key: 'row:new1',
			source_row: 0,
			sheet_id: 'new1',
			person_key: avery.person_key,
			shift_key: 'shift:made-up',
			state: 'booked',
			source: 'volunteer',
			plus_one: true
		});
		await queueWrite(db, orgId, { tab: 'Shifts', sheetId: 'new1', kind: 'append', cells: { Status: 'Tentative' }, recordKey: 'row:new1' });
		// The drain begins at 1 min and its append lands at 2 min; the writer does not touch the fake sheet.
		await drainWrites(db, orgId, min(1), scripted().writer, () => min(2));
		expect((await writes(db, orgId))[0].written_at).toEqual(min(2));
		// A read that began at 1.5 min fetched before the append landed.
		await read(db, orgId, min(1.5), g);
		const kept = await scoped.select(schema.booking, eq(schema.booking.source_key, 'row:new1'));
		expect(kept).toHaveLength(1);
		expect(kept[0]).toMatchObject({ id: made.id, source: 'volunteer', plus_one: true });
	});

	test('reapplyPending uses the write\'s current key, and updates a record still there under its id', async () => {
		const { db, orgId } = await group();
		quiet();
		const g = sheetsHolding(withShiftIds());
		await read(db, orgId, NOW, g);
		const scoped = forOrg(db, orgId);
		const [b] = await scoped.select(schema.booking, eq(schema.booking.source_key, 'row:id3'));
		await queueWrite(db, orgId, { tab: 'Shifts', sheetId: 'id3', kind: 'update', cells: { Status: 'Tentative' }, recordKey: 'row:id3' });
		// The write's key moved on (as a re-key moves it); the copy it holds still says row:id3.
		await scoped.update(schema.sheet_write, { record_key: 'row:fresh' });
		// The record is still there under its old key and id: it is updated, not inserted twice.
		expect(await reapplyPending(db, orgId)).toBe(1);
		let rows = await scoped.select(schema.booking, eq(schema.booking.id, b.id));
		expect(rows.map((r) => r.source_key)).toEqual(['row:fresh']);
		expect(await scoped.select(schema.booking, eq(schema.booking.source_key, 'row:id3'))).toEqual([]);
		// Gone altogether: it comes back under the write's key, with its id.
		await scoped.delete(schema.booking, eq(schema.booking.id, b.id));
		await scoped.update(schema.sheet_write, { record_key: 'row:later' });
		expect(await reapplyPending(db, orgId)).toBe(1);
		rows = await scoped.select(schema.booking, eq(schema.booking.id, b.id));
		expect(rows.map((r) => r.source_key)).toEqual(['row:later']);
	});

	test('a row read without an ID is stamped with a new ID and the booking keeps one key', async () => {
		const { db, orgId } = await group();
		quiet();
		const g = sheetsHolding(withShiftIds([3]));
		expect(await read(db, orgId, NOW, g)).toEqual({ ok: true });
		const scoped = forOrg(db, orgId);
		const [before] = await scoped.select(schema.booking, eq(schema.booking.source_row, 3));
		expect(before.source_key.startsWith('booking:')).toBe(true);

		// The read stamped row 3 with a new ID, and only that cell.
		const stamped = g.wb['Shifts'][2][ID_AT];
		expect(typeof stamped).toBe('string');
		expect(String(stamped)).toMatch(/^[A-Za-z0-9_-]{12}$/);
		expect(g.wb['Shifts'][3][ID_AT]).toBe('id4');

		// App state tied to the old key, made before the next read.
		const old = before.source_key;
		await dismissMessage(db, orgId, 'organizer@example.com', `booked:${old}`, 'booked', null);
		await snoozeItem(db, orgId, `pencil:${old}`, min(600));
		await scoped.update(schema.booking, { after_done: true, answered_at: NOW }, eq(schema.booking.source_key, old));

		expect(await read(db, orgId, min(1), g)).toEqual({ ok: true });
		const rows = await scoped.select(schema.booking, eq(schema.booking.source_row, 3));
		expect(rows.map((b) => b.source_key)).toEqual([`row:${stamped}`]);
		expect(rows[0].id).toBe(before.id);
		expect(rows[0].after_done).toBe(true);
		expect(rows[0].answered_at).toEqual(NOW);
		const dismissed = await scoped.select(schema.message_sent, eq(schema.message_sent.kind, 'dismissed'));
		expect(dismissed.map((m) => m.about)).toEqual([`booked:row:${stamped}`]);
		expect((await scoped.select(schema.snooze)).map((s) => s.item)).toEqual([`pencil:row:${stamped}`]);
		// No second stamp: the row has its ID now.
		expect(g.wb['Shifts'][2][ID_AT]).toBe(stamped);
	});

	test('a copied open row gets its own ID on a synced read, and both rows are offered in the same run', async () => {
		const { db, orgId } = await group();
		quiet();
		const wb = withShiftIds();
		const h = wb['Shifts'][0] as string[];
		// Two open copies of row 5 (Test Plaza, Friday), both carrying o9, as copying a row does.
		const open = wb['Shifts'][4].slice();
		[open[h.indexOf('Volunteer')], open[h.indexOf('Status')], open[h.indexOf('Notes')], open[ID_AT]] = ['', '', '', 'o9'];
		wb['Shifts'].push(open, open.slice());
		const g = sheetsHolding(wb);
		expect(await read(db, orgId, NOW, g)).toEqual({ ok: true });
		const [first, copy] = [g.wb['Shifts'][8][ID_AT], g.wb['Shifts'][9][ID_AT]];
		expect(first).toBe('o9');
		expect(String(copy)).toMatch(/^[A-Za-z0-9_-]{12}$/);
		// Both rows count as open in this same run, and remain so on the next read.
		const plaza = async () => (await forOrg(db, orgId).select(schema.shift, eq(schema.shift.sheet_id, 'id5')))[0];
		expect((await plaza()).open_sheet_ids).toEqual(['o9', copy]);
		expect(await read(db, orgId, min(1), g)).toEqual({ ok: true });
		expect((await plaza()).open_sheet_ids).toEqual(['o9', copy]);
	});

	test('a row that changed after the read is not stamped until the next read', async () => {
		const { db, orgId } = await group();
		quiet();
		const g = sheetsHolding(withShiftIds([3]));
		// Dennis edits row 3 between the read's fetch and its stamp.
		const original = g.fetch;
		let edited = false;
		const editing = (async (input: string | URL | Request, init?: RequestInit) => {
			const res = await original(input, init);
			if (!edited && String(input).includes('values:batchGet') && !String(input).includes('!')) {
				edited = true;
				g.wb['Shifts'][2][SHIFTS_HEADERS.indexOf('Notes')] = 'Changed by hand';
			}
			return res;
		}) as typeof fetch;
		expect(await runRead(db, orgId, NOW, editing, { token })).toEqual({ ok: true });
		expect(g.wb['Shifts'][2][ID_AT] ?? null).toBeNull();
		expect(await read(db, orgId, min(1), g)).toEqual({ ok: true });
		expect(String(g.wb['Shifts'][2][ID_AT])).toMatch(/^[A-Za-z0-9_-]{12}$/);
	});

	test('parityProblems lists a written cell the next read shows differently', async () => {
		const { db, orgId } = await group();
		quiet();
		const g = sheetsHolding(withShiftIds());
		await read(db, orgId, NOW, g);
		// Row 3 (id3) reads Status and Notes blank.
		await queueWrite(db, orgId, { tab: 'Shifts', sheetId: 'id3', kind: 'update', cells: { Status: '' }, recordKey: 'row:id3' });
		await queueWrite(db, orgId, { tab: 'Shifts', sheetId: 'id5', kind: 'update', cells: { Status: 'Tentative' }, recordKey: 'row:id5' });
		// The writer says both landed, but neither changed the sheet.
		await drainWrites(db, orgId, min(1), scripted().writer, () => min(1));
		expect(await parityProblems(db, orgId)).toEqual([]);
		await read(db, orgId, min(2), g);
		expect(await parityProblems(db, orgId)).toEqual([{ recordKey: 'row:id5', column: 'Status' }]);
		expect(await writeProblems(db, orgId)).toEqual([
			{ tab: 'Shifts', recordKey: 'row:id5', kind: 'differs', column: 'Status', words: 'The workbook shows something else here' }
		]);
	});

	test('no cell value is logged by a synced read, a stamp or a drain', async () => {
		const { db, orgId } = await group();
		const log = vi.spyOn(console, 'log').mockImplementation(() => {});
		const err = vi.spyOn(console, 'error').mockImplementation(() => {});
		const g = sheetsHolding(withShiftIds([3]));
		await read(db, orgId, NOW, g);
		await queueWrite(db, orgId, { tab: 'Shifts', sheetId: 'id4', kind: 'update', cells: { Notes: 'Secret note text' }, recordKey: 'row:id4' });
		await drainWrites(db, orgId, min(1), scripted({ write: [{ ok: false, why: 'google-error' }] }).writer);
		const said = [...log.mock.calls, ...err.mock.calls].flat().join('\n');
		for (const value of ['Secret note text', 'Casey Placeholder', 'Blake Sample', 'Example Market']) {
			expect(said).not.toContain(value);
		}
	});
});

// ---- Signatures reported (With circulator before 2026-12-08) on a booking's own Shifts row (W2), compared, expected and replaced (W7) ----

const AVERY_ROW = 'row:id2';
const BLAKE_ROW = 'row:id3';
/** The header the app writes since the pipeline restructure. */
const SR = 'Signatures reported';
const CIRC = SR;
const secs = (n: number) => new Date(Date.now() + n * 1000);

/** A synced group read from the made-up workbook in the live Shifts layout, and a fake Sheets holding it. */
async function syncedGroup(mode: 'synced' | 'moved' | 'mirror' = 'synced') {
	quiet();
	const db = await testDb();
	const wb = syncedWorkbook();
	const orgId = await seededGroup(db, shown(wb, syncedCompute));
	await db.update(schema.org).set({ mode }).where(eq(schema.org.id, orgId));
	const g = fakeSheets(wb, syncedCompute);
	const cell = (id: string, header: string) => {
		const grid = g.wb['Shifts'];
		const h = grid[0] as string[];
		return grid.find((r) => r[h.indexOf('ID')] === id)?.[h.indexOf(header)];
	};
	const setCell = (id: string, header: string, value: Cell) => {
		const grid = g.wb['Shifts'];
		const h = grid[0] as string[];
		grid.find((r) => r[h.indexOf('ID')] === id)![h.indexOf(header)] = value;
	};
	const readAt = (at: Date) => runRead(db, orgId, at, g.fetch, { token });
	const own = (value: string, key = AVERY_ROW) => queueOwnRow(db, orgId, key, { [SR]: value });
	const pendingWrites = async () => (await writes(db, orgId)).filter((w) => !w.written_at && !w.held_at && !w.given_up_at);
	return { db, orgId, g, cell, setCell, readAt, own, pendingWrites };
}

describe('With circulator on the booking\'s own row', () => {
	test('a count is queued on the booking\'s own row only', async () => {
		const { db, orgId, own } = await syncedGroup();
		expect(await own('34')).toEqual({ queued: [SR], skipped: [] });
		const all = await writes(db, orgId);
		expect(all).toHaveLength(1);
		expect(all[0]).toMatchObject({ tab: 'Shifts', sheet_id: 'id2', kind: 'update', record_key: AVERY_ROW, cells: { [SR]: '34' } });
		// Expects the cell blank, as last read, and the row's identity as the outbox always does.
		expect(all[0].expect).toEqual({ [SR]: '', Date: '45995', Location: 'Example Market', Start: '9am', Volunteer: 'Avery Example' });
	});

	test('a number Dennis typed is never written over', async () => {
		const { db, orgId, setCell, readAt, own } = await syncedGroup();
		setCell('id2', CIRC, 30);
		expect(await readAt(secs(1))).toEqual({ ok: true });
		expect(await own('34')).toEqual({ queued: [], skipped: [{ header: SR, why: 'typed-by-hand' }] });
		expect(await writes(db, orgId)).toEqual([]);
	});

	test('the app\'s own value read back is not typed by hand', async () => {
		const { db, orgId, g, cell, readAt, own } = await syncedGroup();
		await own('34');
		expect(await drainWrites(db, orgId, secs(1), g.writer, () => secs(1))).toEqual({ written: 1, failed: 0 });
		expect(cell('id2', CIRC)).toBe(34);
		await readAt(secs(2));
		expect(await own('36')).toEqual({ queued: [SR], skipped: [] });
		const second = (await writes(db, orgId)).find((w) => !w.written_at)!;
		expect(second.cells).toEqual({ [SR]: '36' });
		expect(second.expect?.[SR]).toBe('34');
		expect(await drainWrites(db, orgId, secs(3), g.writer, () => secs(3))).toEqual({ written: 1, failed: 0 });
		expect(cell('id2', CIRC)).toBe(36);
	});

	test('a date the app wrote reads back as a serial and is still the app\'s', async () => {
		const { db, orgId, g, cell, readAt, own } = await syncedGroup();
		await own('2026-12-10');
		await drainWrites(db, orgId, secs(1), g.writer, () => secs(1));
		expect(cell('id2', CIRC)).toBe(46366);
		await readAt(secs(2));
		const known = await knownCell(db, orgId, 'Shifts', 'id2', SR);
		const last = await lastAppValue(db, orgId, 'Shifts', 'id2', SR);
		expect([known, last]).toEqual(['46366', '2026-12-10']);
		expect(same(known, last!)).toBe(true);
		// A plan change queues a write, expecting the serial, and it lands.
		expect(await own('2026-12-11')).toEqual({ queued: [SR], skipped: [] });
		expect(await drainWrites(db, orgId, secs(3), g.writer, () => secs(3))).toEqual({ written: 1, failed: 0 });
		expect(cell('id2', CIRC)).toBe(46367);
	});

	test('nothing is queued for a booking the app cleared (a no)', async () => {
		const { db, orgId, own } = await syncedGroup();
		await forOrg(db, orgId).update(schema.booking, { state: 'declined' }, eq(schema.booking.source_key, AVERY_ROW));
		expect(await own('34')).toEqual({ queued: [], skipped: [{ header: SR, why: 'cleared' }] });
		expect(await writes(db, orgId)).toEqual([]);
	});

	test('nothing is queued once the booking\'s stack row has Signatures counted (2026-12-08)', async () => {
		const { db, orgId, own } = await syncedGroup();
		expect(await own('34')).toEqual({ queued: [SR], skipped: [] });
		await forOrg(db, orgId).delete(schema.sheet_write);
		// S0001 has Signatures counted on the made-up Sheet log; S0002 does not.
		await forOrg(db, orgId).update(schema.booking, { stack_sheet_id: 'S0001' }, eq(schema.booking.source_key, AVERY_ROW));
		expect(await own('34')).toEqual({ queued: [], skipped: [{ header: SR, why: 'retrieved' }] });
		expect(await writes(db, orgId)).toEqual([]);
		await forOrg(db, orgId).update(schema.booking, { stack_sheet_id: 'S0002' }, eq(schema.booking.source_key, AVERY_ROW));
		expect(await own('34')).toEqual({ queued: [SR], skipped: [] });
	});

	test('the after-shift report writes Status Went or No-show over a held word only', async () => {
		const { db, orgId, g, cell, setCell, readAt } = await syncedGroup();
		// Avery's row reads Confirmed with sheets.
		expect(await queueOwnRow(db, orgId, AVERY_ROW, { Status: 'Went' })).toEqual({ queued: ['Status'], skipped: [] });
		const [w] = await writes(db, orgId);
		expect(w.cells).toEqual({ Status: 'Went' });
		expect(w.expect?.Status).toBe('Confirmed with sheets');
		expect(await drainWrites(db, orgId, secs(1), g.writer, () => secs(1))).toEqual({ written: 1, failed: 0 });
		expect(cell('id2', 'Status')).toBe('Went');
		// A word typed by hand is left.
		setCell('id3', 'Status', 'Rescheduled');
		await readAt(secs(2));
		expect(await queueOwnRow(db, orgId, BLAKE_ROW, { Status: 'No-show' })).toEqual({ queued: [], skipped: [{ header: 'Status', why: 'typed-by-hand' }] });
	});

	test.each(['Tentative', 'Confirmed, sheets scheduled', 'Confirmed with sheets', 'confirmed,  sheets scheduled'])(
		'Went may be written over %s (2026-12-09)',
		async (word) => {
			const { db, orgId, setCell, readAt } = await syncedGroup();
			setCell('id3', 'Status', word);
			await readAt(secs(2));
			expect(await queueOwnRow(db, orgId, BLAKE_ROW, { Status: 'Went' })).toEqual({ queued: ['Status'], skipped: [] });
		}
	);

	test('since the changeover cleanup (D9-36), Went is never written over a plain Confirmed: it is no longer a held word', async () => {
		expect(STATUS_OVER).not.toContain('confirmed');
		const { db, orgId, setCell, readAt } = await syncedGroup();
		setCell('id3', 'Status', 'Confirmed');
		await readAt(secs(2));
		// The row is an unknown status, so the read places no booking on it and nothing is queued.
		expect(await queueOwnRow(db, orgId, BLAKE_ROW, { Status: 'Went' })).toEqual({ queued: [], skipped: [{ header: 'Status', why: 'no-row-id' }] });
	});

	test.each(['Cancelled', 'Rescheduled', 'Went'])('No-show is never written over %s', async (word) => {
		const { db, orgId, setCell, readAt } = await syncedGroup();
		setCell('id3', 'Status', word);
		await readAt(secs(2));
		expect(await queueOwnRow(db, orgId, BLAKE_ROW, { Status: 'No-show' })).toEqual({ queued: [], skipped: [{ header: 'Status', why: 'typed-by-hand' }] });
	});

	test('three quick changes send one write', async () => {
		const { own, pendingWrites } = await syncedGroup();
		for (const n of ['30', '32', '34']) expect(await own(n)).toEqual({ queued: [SR], skipped: [] });
		const pending = await pendingWrites();
		expect(pending).toHaveLength(1);
		expect(pending[0].cells).toEqual({ [SR]: '34' });
		expect(pending[0].expect?.[SR]).toBe('');
	});

	test('a replace keeps the app\'s copy of the booking as it is now', async () => {
		const { db, orgId, own, pendingWrites } = await syncedGroup();
		await own('30');
		await forOrg(db, orgId).update(schema.booking, { with_circulator: 34 }, eq(schema.booking.source_key, AVERY_ROW));
		await own('34');
		const [w] = await pendingWrites();
		expect(w.record?.with_circulator).toBe(34);
	});

	test('a write a drain has taken is never replaced', async () => {
		const { db, orgId, g, cell, own } = await syncedGroup();
		await own('34');
		let release!: () => void;
		const gate = new Promise<void>((r) => (release = r));
		let entered!: () => void;
		const inCall = new Promise<void>((r) => (entered = r));
		const paused = {
			...g.writer,
			writeRow: (async (...args: Parameters<typeof writeRow>) => {
				entered();
				await gate;
				return g.writer.writeRow(...args);
			}) as typeof writeRow
		};
		const draining = drainWrites(db, orgId, secs(1), paused, () => secs(1));
		await inCall;
		// The taken write counts as the app's: the new one expects 34, and is not typed by hand.
		expect(await own('36')).toEqual({ queued: [SR], skipped: [] });
		release();
		expect(await draining).toEqual({ written: 1, failed: 0 });
		expect(cell('id2', CIRC)).toBe(34);
		const all = (await writes(db, orgId)).sort((a, b) => a.created_at.getTime() - b.created_at.getTime());
		expect(all.map((w) => [w.cells[SR], w.expect?.[SR]])).toEqual([['34', ''], ['36', '34']]);
		expect(await drainWrites(db, orgId, secs(2), g.writer, () => secs(2))).toEqual({ written: 1, failed: 0 });
		expect(cell('id2', CIRC)).toBe(36);
		expect((await writes(db, orgId)).filter((w) => w.held_at || w.given_up_at)).toEqual([]);
	});

	test('a write replaced after a drain listed it goes out with its new cells', async () => {
		const { db, orgId, g, cell, own } = await syncedGroup();
		await own('5', BLAKE_ROW);
		await own('34');
		let release!: () => void;
		const gate = new Promise<void>((r) => (release = r));
		let entered!: () => void;
		const inCall = new Promise<void>((r) => (entered = r));
		let first = true;
		const paused = {
			...g.writer,
			writeRow: (async (...args: Parameters<typeof writeRow>) => {
				if (first) {
					first = false;
					entered();
					await gate;
				}
				return g.writer.writeRow(...args);
			}) as typeof writeRow
		};
		const draining = drainWrites(db, orgId, secs(1), paused, () => secs(1));
		await inCall;
		// Blake's write is in the call; Avery's is listed but not yet taken, so it is replaced.
		await own('36');
		release();
		expect(await draining).toEqual({ written: 2, failed: 0 });
		expect(cell('id2', CIRC)).toBe(36);
		const avery = (await writes(db, orgId)).find((w) => w.sheet_id === 'id2')!;
		expect(avery.cells).toEqual({ [SR]: '36' });
	});

	test('a write held or given up is not the app\'s last value', async () => {
		const { db, orgId, own } = await syncedGroup();
		await own('34');
		expect(await lastAppValue(db, orgId, 'Shifts', 'id2', SR)).toBe('34');
		await drainWrites(db, orgId, secs(1), scripted({ write: [{ ok: false, why: 'changed' }] }).writer);
		expect(await lastAppValue(db, orgId, 'Shifts', 'id2', SR)).toBeNull();
		await own('35', BLAKE_ROW);
		expect(await lastAppValue(db, orgId, 'Shifts', 'id3', SR)).toBe('35');
		await forOrg(db, orgId).update(schema.sheet_write, { given_up_at: secs(2) }, eq(schema.sheet_write.sheet_id, 'id3'));
		expect(await lastAppValue(db, orgId, 'Shifts', 'id3', SR)).toBeNull();
	});

	test('a held or given-up write is not what the app knows of the cell', async () => {
		const { db, orgId, own } = await syncedGroup();
		await own('34');
		await drainWrites(db, orgId, secs(1), scripted({ write: [{ ok: false, why: 'changed' }] }).writer);
		expect(await knownCell(db, orgId, 'Shifts', 'id2', SR)).toBe('');
		expect(await own('36')).toEqual({ queued: [SR], skipped: [] });
		const next = (await writes(db, orgId)).find((w) => !w.held_at)!;
		expect(next.cells).toEqual({ [SR]: '36' });
		expect(next.expect?.[SR]).toBe('');
	});

	test('a pending write is the app\'s last value', async () => {
		const { readAt, own, pendingWrites } = await syncedGroup();
		await own('34');
		// A read that does not show it yet: the cell reads blank, the write still waits.
		await readAt(secs(1));
		expect(await own('36')).toEqual({ queued: [SR], skipped: [] });
		const pending = await pendingWrites();
		expect(pending).toHaveLength(1);
		expect(pending[0].cells).toEqual({ [SR]: '36' });
	});

	test('a replace keeps cells the new change leaves out, and the old expect', async () => {
		const { db, orgId } = await syncedGroup();
		const tab = 'Sheet log';
		await queueWrite(db, orgId, { tab, sheetId: 's1', kind: 'update', cells: { Circulator: 'Rowan Example', Sheets: '40' }, expect: { Circulator: '' }, recordKey: 'stack:1' });
		expect(await replaceUntried(db, orgId, { tab, sheetId: 's1', cells: { Sheets: '45' }, expect: { Sheets: '40', 'Delivered on': '' } })).toBe(true);
		const all = await writes(db, orgId);
		expect(all).toHaveLength(1);
		expect(all[0].cells).toEqual({ Circulator: 'Rowan Example', Sheets: '45' });
		// Sheets was the old write's, so its expect stays the old write's (none); Delivered on is new.
		expect(all[0].expect).toEqual({ Circulator: '', 'Delivered on': '' });
		// No pending write for another row: nothing to replace.
		expect(await replaceUntried(db, orgId, { tab, sheetId: 's2', cells: { Sheets: '5' }, expect: {} })).toBe(false);
	});

	test('queueWrite keeps the about it is given', async () => {
		const { db, orgId } = await syncedGroup();
		await queueWrite(db, orgId, { tab: 'Sheet log', sheetId: 's1', kind: 'update', cells: { Sheets: '40' }, recordKey: 'stack:1', about: "Rowan's stack, 40 sheets" });
		await drainWrites(db, orgId, secs(1), scripted({ write: [{ ok: false, why: 'changed' }] }).writer);
		expect((await writeProblems(db, orgId)).map((p) => p.about)).toEqual(["Rowan's stack, 40 sheets"]);
	});

	test('turning sync on again forgets earlier written values', async () => {
		const { db, orgId, g, own } = await syncedGroup();
		await own('34');
		await drainWrites(db, orgId, secs(1), g.writer, () => secs(1));
		expect(await lastAppValue(db, orgId, 'Shifts', 'id2', SR)).toBe('34');
		await db.update(schema.org).set({ sync_since: secs(2) }).where(eq(schema.org.id, orgId));
		expect(await lastAppValue(db, orgId, 'Shifts', 'id2', SR)).toBeNull();
	});

	test('a formula in With circulator is held at once instead of retrying 5 times', async () => {
		const { db, orgId, own } = await syncedGroup();
		await own('34');
		const s = scripted({ write: [{ ok: false, why: 'formula' }] });
		const start = Date.now();
		for (const m of [0, 1, 3, 7, 15]) await drainWrites(db, orgId, new Date(start + m * 60_000), s.writer);
		expect(s.calls).toHaveLength(1);
		const [w] = await writes(db, orgId);
		expect(w).toMatchObject({ tries: 0, last_error: 'formula', given_up_at: null });
		expect(w.held_at).not.toBeNull();
		const problems = await writeProblems(db, orgId);
		expect(problems.map((p) => [p.kind, p.recordKey, p.words])).toEqual([['held', AVERY_ROW, 'Held: the cell holds a formula']]);
		expect(problems[0].about).toContain('Avery Example at Example Market');
	});

	test('moved and mirror groups queue nothing', async () => {
		for (const mode of ['moved', 'mirror'] as const) {
			const { db, orgId, own } = await syncedGroup(mode);
			expect(await own('34')).toEqual({ queued: [], skipped: [{ header: SR, why: 'not-synced' }] });
			expect(await writes(db, orgId)).toEqual([]);
		}
	});

	test('a booking with no row ID queues nothing', async () => {
		const { db, orgId, own } = await syncedGroup();
		await forOrg(db, orgId).update(schema.booking, { sheet_id: null, source_key: 'booking:made-up' }, eq(schema.booking.source_key, AVERY_ROW));
		expect(await own('34', 'booking:made-up')).toEqual({ queued: [], skipped: [{ header: SR, why: 'no-row-id' }] });
		expect(await writes(db, orgId)).toEqual([]);
	});

	test('no cell value or about is logged when With circulator is queued and drained', async () => {
		const { db, orgId, own } = await syncedGroup();
		const err = vi.spyOn(console, 'error').mockImplementation(() => {});
		const log = vi.spyOn(console, 'log').mockImplementation(() => {});
		await own('34567');
		await drainWrites(db, orgId, secs(1), scripted({ write: [{ ok: false, why: 'formula' }] }).writer);
		const said = [...log.mock.calls, ...err.mock.calls].flat().join('\n');
		for (const value of ['34567', 'Avery Example', 'Example Market']) expect(said).not.toContain(value);
	});

	test('People updates expect Name and hold with row number on partial sort, without cell values in Problems or logs', async () => {
		const { db, orgId, g } = await syncedGroup();
		const wb = makeWorkbook();
		const pHeaders = [...wb['People'][0], 'ID'];
		const people = wb['People'].slice(1).map((r, i) => [...r, `pid${i + 1}`]);
		g.wb['People'] = [pHeaders, ...people];
		await runRead(db, orgId, secs(1), g.fetch, { token });
		await queueWrite(db, orgId, {
			tab: 'People',
			sheetId: 'pid1',
			kind: 'update',
			cells: { 'Usual days': 'Zelda Secret' },
			recordKey: 'email:avery@example.org',
			about: "Avery's buddy request"
		});
		const [queued] = await writes(db, orgId);
		expect(queued.expect).toEqual({ Name: 'Avery Example' });

		// Matching Name writes normally.
		expect(await drainWrites(db, orgId, secs(2), g.writer, () => secs(2))).toEqual({ written: 1, failed: 0 });

		// Partial sort swaps Name beside pid1 onto another person: skipped, kept owed (not given up), reported with tab + row + kind only.
		const nameCol = pHeaders.indexOf('Name');
		g.wb['People'][1][nameCol] = 'Someone Else Entirely';
		await queueWrite(db, orgId, {
			tab: 'People',
			sheetId: 'pid1',
			kind: 'update',
			cells: { 'Usual days': 'Private Buddy Value' },
			recordKey: 'email:avery@example.org',
			about: "Avery's buddy request"
		});
		const err = vi.spyOn(console, 'error').mockImplementation(() => {});
		expect(await drainWrites(db, orgId, secs(3), g.writer, () => secs(3))).toEqual({ written: 0, failed: 1 });
		const logText = err.mock.calls.flat().join(' ');
		expect(logText).not.toContain('Someone Else Entirely');
		expect(logText).not.toContain('Avery Example');
		expect(logText).not.toContain('Private Buddy Value');
		const blocked = (await writes(db, orgId)).find((w) => w.held_at)!;
		expect(blocked.written_at).toBeNull();
		expect(blocked.given_up_at).toBeNull();
		expect(blocked.tries).toBe(0);
		expect(blocked.row_number).toBe(2);
		const problems = await writeProblems(db, orgId);
		expect(problems).toContainEqual({
			id: blocked.id,
			tab: 'People',
			recordKey: 'email:avery@example.org',
			kind: 'held',
			row: 2,
			about: "Avery's buddy request",
			words: 'Row moved: ID beside a different person'
		});
		expect(JSON.stringify(problems)).not.toContain('Private Buddy Value');
		expect(JSON.stringify(problems)).not.toContain('Someone Else Entirely');
	});

	test('in-flight change compares against pre-change identity values, not the queued new value', async () => {
		const { db, orgId, g } = await syncedGroup();
		const sHeaders = g.wb['Shifts'][0];
		const idCol = sHeaders.indexOf('ID');
		const volCol = sHeaders.indexOf('Volunteer');
		const openId = 'id-open-1';
		// Make row 2 open on the workbook.
		g.wb['Shifts'][1][idCol] = openId;
		g.wb['Shifts'][1][volCol] = '';
		g.wb['Shifts'][1][sHeaders.indexOf('Status')] = '';
		await runRead(db, orgId, secs(1), g.fetch, { token });

		// Booking fills the open row (`Volunteer: ''` -> `'Avery Example'`), expecting pre-change `Volunteer: ''`.
		await queueWrite(db, orgId, {
			tab: 'Shifts',
			sheetId: openId,
			kind: 'update',
			cells: { Volunteer: 'Avery Example', Status: 'Booked' },
			expect: { Volunteer: '' },
			recordKey: `row:${openId}`
		});
		// Second update before drain (`With circulator`) via replaceUntried keeps pre-change `Volunteer: ''`.
		expect(
			await replaceUntried(db, orgId, { tab: 'Shifts', sheetId: openId, cells: { [SR]: '25' }, expect: {} })
		).toBe(true);
		const [pending] = await writes(db, orgId);
		expect(pending.expect?.Volunteer).toBe('');
		// Because the sheet still holds `''` before writing, the combined write lands cleanly.
		expect(await drainWrites(db, orgId, secs(2), g.writer, () => secs(2))).toEqual({ written: 1, failed: 0 });
		expect(g.wb['Shifts'][1][volCol]).toBe('Avery Example');
	});

	test('Places appends confirm and parity-check without an ID column', async () => {
		const { db, orgId, g } = await syncedGroup();
		Object.assign(g.wb, withPlaces(g.wb, [...PLACES_HEADERS, 'Start time', 'End time']));
		delete g.wb['Locations'];
		delete g.wb['Events'];
		await runRead(db, orgId, secs(1), g.fetch, { token });

		const cells = {
			Name: 'Oak Park Market',
			Type: 'Location',
			Area: 'Ward 2',
			Address: '10 Oak Ave',
			'Days (locations)': 'Sat, Sun',
			'Start time': '9:00 AM',
			'End time': '12:00 PM',
			Status: 'Suggested',
			Notes: 'Suggested by Avery on Mon, Dec 14 for Sat, Dec 19, 9:00 AM–12:00 PM.'
		};
		await queueWrite(db, orgId, {
			tab: 'Places',
			sheetId: 'place-sug-1',
			kind: 'append',
			cells,
			recordKey: 'place:oak park market',
			record: { person_key: 'email:avery@example.org' }
		});
		expect(await drainWrites(db, orgId, secs(2), g.writer, () => secs(2))).toEqual({ written: 1, failed: 0 });

		// Mirror read sees the appended row as written: parityProblems is empty.
		await runRead(db, orgId, secs(3), g.fetch, { token });
		expect(await parityProblems(db, orgId)).toEqual([]);

		// If the Status cell was changed after the write landed, parity reports the mismatch.
		const headers = g.wb['Places'][0];
		const statusCol = headers.indexOf('Status');
		const lastIdx = g.wb['Places'].length - 1;
		g.wb['Places'][lastIdx][statusCol] = 'Done';
		await queueWrite(db, orgId, {
			tab: 'Places',
			sheetId: 'place-sug-2',
			kind: 'append',
			cells: { ...cells, Name: 'Elm Plaza', Notes: 'Suggested by Avery on Mon, Dec 14 for Sun, Dec 20, 9:00 AM–12:00 PM.' },
			recordKey: 'place:elm plaza',
			record: { person_key: 'email:avery@example.org' }
		});
		expect(await drainWrites(db, orgId, secs(4), g.writer, () => secs(4))).toEqual({ written: 1, failed: 0 });
		g.wb['Places'][g.wb['Places'].length - 1][statusCol] = 'Done';
		await runRead(db, orgId, secs(5), g.fetch, { token });
		expect(await parityProblems(db, orgId)).toContainEqual({ recordKey: 'place:elm plaza', column: 'Status' });

		// If a written row disappeared before the next read, parity reports Name missing.
		await queueWrite(db, orgId, {
			tab: 'Places',
			sheetId: 'place-sug-3',
			kind: 'append',
			cells: { ...cells, Name: 'Birch Square', Notes: 'Suggested by Avery on Mon, Dec 14 for Mon, Dec 21, 9:00 AM–12:00 PM.' },
			recordKey: 'place:birch square',
			record: { person_key: 'email:avery@example.org' }
		});
		expect(await drainWrites(db, orgId, secs(6), g.writer, () => secs(6))).toEqual({ written: 1, failed: 0 });
		g.wb['Places'].pop();
		await runRead(db, orgId, secs(7), g.fetch, { token });
		expect(await parityProblems(db, orgId)).toContainEqual({ recordKey: 'place:birch square', column: 'Name' });
	});
});

describe('outbox write priority', () => {
	test('with 41 queued link back-fills and a booking queued after them, the next batch writes the booking first and all back-fills still complete', async () => {
		const { db, orgId } = await group();
		quiet();
		for (let i = 1; i <= 41; i++) {
			const n = String(i).padStart(2, '0');
			await queueWrite(db, orgId, {
				tab: 'People',
				sheetId: `pid${n}`,
				kind: 'update',
				cells: { [LINK_HEADER]: `https://vhq.example.org/v/tok-${n}` },
				recordKey: `email:p${n}@example.com`,
				about: `Person ${n}'s web app link`
			});
		}
		await queueWrite(db, orgId, {
			tab: 'Shifts',
			sheetId: 'shift-open-1',
			kind: 'update',
			cells: { Volunteer: 'Avery Example', Status: 'Tentative' },
			expect: { Volunteer: '', Status: '' },
			recordKey: 'row:shift-open-1'
		});

		const s = scripted();
		// First batch of 5 writes the booking first, plus 4 back-fills (no starvation).
		expect(await drainWrites(db, orgId, NOW, s.writer, () => NOW)).toEqual({ written: 5, failed: 0 });
		expect(s.calls.slice(0, 5).map((c) => [c.args[1], c.args[2]])).toEqual([
			['Shifts', 'shift-open-1'],
			['People', 'pid01'],
			['People', 'pid02'],
			['People', 'pid03'],
			['People', 'pid04']
		]);

		// Subsequent drains finish every remaining link back-fill.
		let step = 1;
		while (await hasPendingWrites(db, orgId)) {
			const at = min(step++);
			await drainWrites(db, orgId, at, s.writer, () => at);
		}
		expect(s.calls).toHaveLength(42);
		const peopleWritten = s.calls.filter((c) => c.args[1] === 'People').map((c) => c.args[2]);
		expect(peopleWritten).toHaveLength(41);
		expect(peopleWritten[0]).toBe('pid01');
		expect(peopleWritten[40]).toBe('pid41');
	});

	test('other Shifts spot writes go ahead of link back-fills without changing retry or hold behavior', async () => {
		const { db, orgId } = await group();
		quiet();
		for (let i = 1; i <= 6; i++) {
			await queueWrite(db, orgId, {
				tab: 'People',
				sheetId: `pid${i}`,
				kind: 'update',
				cells: { [LINK_HEADER]: `https://vhq.example.org/v/tok-${i}` },
				recordKey: `email:p${i}@example.com`
			});
		}
		// Queue a Shifts cancel then reopen append after the link writes.
		await queueWrite(db, orgId, {
			tab: 'Shifts',
			sheetId: 'shift-c1',
			kind: 'update',
			cells: { Status: 'Cancelled' },
			recordKey: 'row:shift-c1'
		});
		await queueWrite(db, orgId, {
			tab: 'Shifts',
			sheetId: 'shift-reopen-1',
			kind: 'append',
			cells: { Date: '45996', Start: '9am', Location: 'Test Plaza' },
			expect: { ID: 'shift-c1', Status: 'Cancelled' },
			recordKey: 'row:shift-reopen-1'
		});

		// First Shifts write hits a transient error and enters backoff; reopen hits changed and is held.
		// Remaining 3 slots in the batch still drain link back-fills.
		const s = scripted({
			write: [{ ok: false, why: 'google-error' }, { ok: true }, { ok: true }, { ok: true }],
			append: [{ ok: false, why: 'changed', row: 5 }]
		});
		expect(await drainWrites(db, orgId, NOW, s.writer, () => NOW)).toEqual({ written: 3, failed: 2 });
		expect(s.calls.map((c) => [c.fn, c.args[1], c.args[2]])).toEqual([
			['writeRow', 'Shifts', 'shift-c1'],
			['appendRow', 'Shifts', 'shift-reopen-1'],
			['writeRow', 'People', 'pid1'],
			['writeRow', 'People', 'pid2'],
			['writeRow', 'People', 'pid3']
		]);

		// Before the 1-minute backoff expires, remaining link back-fills continue.
		const s2 = scripted();
		expect(await drainWrites(db, orgId, min(0.5), s2.writer, () => min(0.5))).toEqual({ written: 3, failed: 0 });
		expect(s2.calls.map((c) => c.args[2])).toEqual(['pid4', 'pid5', 'pid6']);

		// At 1 minute, the retrying Shifts write runs and lands.
		expect(await drainWrites(db, orgId, min(1), s2.writer, () => min(1))).toEqual({ written: 1, failed: 0 });
		expect(s2.calls[3].args.slice(1, 3)).toEqual(['Shifts', 'shift-c1']);

		// The held reopen append stayed held and was not retried.
		const all = await writes(db, orgId);
		const reopen = all.find((w) => w.sheet_id === 'shift-reopen-1')!;
		expect(reopen.held_at).toEqual(NOW);
		expect(reopen.tries).toBe(0);
	});
});
