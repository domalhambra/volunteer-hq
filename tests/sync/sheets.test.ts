import { afterEach, describe, expect, test, vi } from 'vitest';

let mintTokenImpl: () => Promise<{ token?: string | null }> = async () => ({ token: 'minted-token' });
vi.mock('google-auth-library', () => ({
	JWT: class {
		async getAccessToken() {
			return mintTokenImpl();
		}
	}
}));

import { tokenFor } from '../../src/lib/server/mirror/fetch';
import {
	appendRow,
	checkRow,
	newSheetId,
	newSheetLogId,
	same,
	stampIds,
	workbookChangedAt,
	writePlaceRow,
	writeRow
} from '../../src/lib/server/sync/sheets';
import { SHEET_ID, token } from '../mirror/google';

const KEY = JSON.stringify({ client_email: 'writer@made-up.iam.example.com', private_key: 'not-a-key' });

afterEach(() => {
	vi.unstubAllEnvs();
	mintTokenImpl = async () => ({ token: 'minted-token' });
});

type Call = { url: string; method: string; body: any };

/** A fake Sheets API over a few tabs of plain string rows. Writes are recorded, not applied. */
function fake(tabs: Record<string, string[][]>, status = 200, formulas?: Record<string, string[][]>) {
	const calls: Call[] = [];
	const fetchFn = (async (input: string | URL | Request, init?: RequestInit) => {
		const url = String(input);
		const method = init?.method ?? 'GET';
		const body = init?.body ? JSON.parse(String(init.body)) : undefined;
		calls.push({ url, method, body });
		if (status !== 200) return new Response('{"error":{"message":"SECRET-CELL-TEXT"}}', { status });
		if (url.includes('drive/v3/files')) return Response.json({ modifiedTime: '2026-12-04T10:00:00.000Z' });
		const read = (range: string, render?: string | null) => {
			const m = /^'((?:[^']|'')*)'(?:!(.*))?$/.exec(range)!;
			const tabName = m[1].replaceAll("''", "'");
			const grid = render === 'FORMULA' && formulas?.[tabName] ? formulas[tabName] : (tabs[tabName] ?? []);
			const r = m[2];
			let rows: string[][];
			if (r === undefined) {
				rows = grid;
			} else if (/^\d+:\d+$/.test(r)) {
				const n = Number(r.split(':')[0]);
				rows = [grid[n - 1] ?? []];
			} else if (/^([A-Z]+):\1$/.test(r)) {
				const c = colIndex(r.split(':')[0]);
				rows = grid.map((row) => (row[c] === undefined ? [] : [row[c]]));
			} else {
				const [, col, row] = /^([A-Z]+)(\d+)$/.exec(r)!;
				rows = [[(grid[Number(row) - 1] ?? [])[colIndex(col)] ?? '']];
				if (rows[0][0] === '') rows = [[]];
			}
			return { range, values: rows };
		};
		const parsed = new URL(url);
		const render = parsed.searchParams.get('valueRenderOption');
		if (url.includes('values:batchGet')) {
			const ranges = parsed.searchParams.getAll('ranges');
			return Response.json({ valueRanges: ranges.map((r) => read(r, render)) });
		}
		if (url.includes('values:batchUpdate') || url.includes(':append')) return Response.json({});
		const range = decodeURIComponent(url.split('/values/')[1].split('?')[0]);
		return Response.json(read(range, render));
	}) as typeof fetch;
	return { fetch: fetchFn, calls, writes: () => calls.filter((c) => c.method === 'POST') };
}
const colIndex = (l: string) => [...l].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;

const header = ['A', 'B', 'C', 'D', 'E', 'F', 'ID', 'Volunteer', 'Status'];
const row = (id: string, vol = '', status = '') => ['', '', '', '', '', '', id, vol, status];
const shifts = () => [header, row('a'), row('b'), row('c')];

describe('writeRow', () => {
	test('writeRow writes only the named cells on the row with that ID', async () => {
		const g = fake({ Shifts: shifts() });
		const r = await writeRow(SHEET_ID, 'Shifts', 'b', { Volunteer: 'Pat', Status: 'Tentative' }, { token, fetch: g.fetch });
		expect(r).toEqual({ ok: true });
		expect(g.writes()).toHaveLength(1);
		const w = g.writes()[0];
		expect(w.url).toContain('values:batchUpdate');
		expect(w.body.valueInputOption).toBe('RAW');
		expect(w.body.data).toEqual([
			{ range: "'Shifts'!H3", values: [['Pat']] },
			{ range: "'Shifts'!I3", values: [['Tentative']] }
		]);
	});

	test('a write lands under the new header only: the old names are gone (pipeline restructure, phase 4)', async () => {
		const after = ['A', 'ID', 'Volunteer', 'Signatures reported'];
		const g = fake({ Shifts: [after, ['', 'a', 'Pat', '']] });
		expect(await writeRow(SHEET_ID, 'Shifts', 'a', { 'Signatures reported': '12' }, { token, fetch: g.fetch })).toEqual({ ok: true });
		expect(g.writes()[0].body.data).toEqual([{ range: "'Shifts'!D2", values: [['12']] }]);
		// A column still headed With circulator is not found for Signatures reported, and the old name is not found for the new one.
		const before = fake({ Shifts: [['A', 'ID', 'Volunteer', 'With circulator'], ['', 'a', 'Pat', '']] });
		expect(await writeRow(SHEET_ID, 'Shifts', 'a', { 'Signatures reported': '12' }, { token, fetch: before.fetch })).toEqual({ ok: false, why: 'no-column' });
		const h = fake({ Shifts: [after, ['', 'a', 'Pat', '']] });
		expect(await writeRow(SHEET_ID, 'Shifts', 'a', { 'With circulator': '7' }, { token, fetch: h.fetch })).toEqual({ ok: false, why: 'no-column' });
		expect(before.writes()).toHaveLength(0);
		expect(h.writes()).toHaveLength(0);
	});

	test('writeRow finds the row after rows were inserted above it', async () => {
		const g = fake({ Shifts: [header, row('new'), row('a'), row('b')] });
		await writeRow(SHEET_ID, 'Shifts', 'b', { Status: 'Tentative' }, { token, fetch: g.fetch });
		expect(g.writes()[0].body.data[0].range).toBe("'Shifts'!I4");
	});

	test('writeRow answers no-row when the ID is gone, and writes nothing', async () => {
		const g = fake({ Shifts: shifts() });
		const r = await writeRow(SHEET_ID, 'Shifts', 'zzz', { Status: 'x' }, { token, fetch: g.fetch });
		expect(r).toEqual({ ok: false, why: 'no-row' });
		expect(g.writes()).toHaveLength(0);
	});

	test('writeRow answers no-column for a header that does not exist', async () => {
		const g = fake({ Shifts: shifts() });
		const r = await writeRow(SHEET_ID, 'Shifts', 'b', { Nope: 'x' }, { token, fetch: g.fetch });
		expect(r).toEqual({ ok: false, why: 'no-column' });
		expect(g.writes()).toHaveLength(0);
	});

	test('writeRow with expect writes nothing and answers changed with row number when the sheet moved on', async () => {
		const g = fake({ Shifts: [header, row('a'), row('b', 'Sam', 'Confirmed')] });
		const r = await writeRow(SHEET_ID, 'Shifts', 'b', { Status: 'Tentative' }, { token, fetch: g.fetch, expect: { Status: 'Tentative' } });
		expect(r).toEqual({ ok: false, why: 'changed', row: 3, inPlace: true });
		expect(g.writes()).toHaveLength(0);
	});

	test('writeRow with expect writes when text matches across case/whitespace, blank vs blank, and dates in either direction', async () => {
		const g = fake({ Shifts: [header, row('a'), row('b', '   ', ' tentative ')] });
		const ok = await writeRow(SHEET_ID, 'Shifts', 'b', { Status: 'Confirmed' }, { token, fetch: g.fetch, expect: { Status: 'Tentative', Volunteer: '' } });
		expect(ok).toEqual({ ok: true });
		const gCase = fake({ Shifts: [header, row('a'), row('b', '  sam   sample ', 'Confirmed')] });
		expect(
			await writeRow(SHEET_ID, 'Shifts', 'b', { Status: 'Tentative' }, { token, fetch: gCase.fetch, expect: { Volunteer: 'SAM SAMPLE' } })
		).toEqual({ ok: true });
		const g2 = fake({ Shifts: [header, row('b', 'Sam')] });
		const bad = await writeRow(SHEET_ID, 'Shifts', 'b', { Status: 'x' }, { token, fetch: g2.fetch, expect: { Volunteer: '' } });
		expect(bad).toEqual({ ok: false, why: 'changed', row: 2 });
	});

	test('an expected date written as 2025-12-05 matches the serial Sheets stores, and vice versa', async () => {
		const dated = ['Date', 'ID', 'Status'];
		const g = fake({ Shifts: [dated, [45996 as unknown as string, 'a', '']] });
		expect(await writeRow(SHEET_ID, 'Shifts', 'a', { Status: 'x' }, { token, fetch: g.fetch, expect: { Date: '2025-12-05' } })).toEqual({ ok: true });
		expect(await writeRow(SHEET_ID, 'Shifts', 'a', { Status: 'x' }, { token, fetch: g.fetch, expect: { Date: '2025-12-06' } })).toEqual({ ok: false, why: 'changed', row: 2 });
		const gIso = fake({ Shifts: [dated, ['2025-12-05', 'a', '']] });
		expect(await writeRow(SHEET_ID, 'Shifts', 'a', { Status: 'x' }, { token, fetch: gIso.fetch, expect: { Date: '45996' } })).toEqual({ ok: true });
	});

	test('same: the one rule for a cell and the value the app wrote', () => {
		expect(same('Avery Example', ' Avery Example ')).toBe(true);
		expect(same(34, '34')).toBe(true);
		expect(same('34.0', '34')).toBe(true);
		expect(same('', '0')).toBe(false);
		expect(same(null, '')).toBe(true);
		// A date the app wrote reads back as its serial, as a number or as the text of one.
		expect(same(46366, '2026-12-10')).toBe(true);
		expect(same('46366', '2026-12-10')).toBe(true);
		expect(same(46367, '2026-12-10')).toBe(false);
		expect(same('Friday', '2026-12-10')).toBe(false);
		expect(same(true, 'TRUE')).toBe(true);
		expect(same(false, 'FALSE')).toBe(true);
		expect(same(true, 'FALSE')).toBe(false);
		expect(same(false, 'TRUE')).toBe(false);
	});

	test('a Google error answers google-error and a hung call answers timeout', async () => {
		const g = fake({ Shifts: shifts() }, 500);
		expect(await writeRow(SHEET_ID, 'Shifts', 'b', { Status: 'x' }, { token, fetch: g.fetch })).toEqual({ ok: false, why: 'google-error' });
		const hang = (() => new Promise(() => {})) as typeof fetch;
		expect(await writeRow(SHEET_ID, 'Shifts', 'b', { Status: 'x' }, { token, fetch: hang, timeoutMs: 20 })).toEqual({ ok: false, why: 'timeout' });
	});

	test('writeRow answers ok and writes nothing when every cell already holds its value (an earlier try landed)', async () => {
		// The fill landed, but its run was cut off before it was recorded: the expect no longer matches.
		const g = fake({ Shifts: [header, row('a'), row('b', 'Pat', 'Tentative')] });
		const r = await writeRow(SHEET_ID, 'Shifts', 'b', { Volunteer: 'Pat', Status: 'Tentative' }, { token, fetch: g.fetch, expect: { Volunteer: '' }, retried: true });
		expect(r).toEqual({ ok: true });
		expect(g.writes()).toHaveLength(0);
	});

	test('on a first try, cells that already hold the new values still go through the expect check (an ID sorted onto an open row)', async () => {
		// A sort of part of the columns left Pat's ID on an open row: a clear would "already hold" there.
		const g = fake({ Shifts: [header, row('a'), row('b')] });
		const r = await writeRow(SHEET_ID, 'Shifts', 'b', { Volunteer: '', Status: '' }, { token, fetch: g.fetch, expect: { Volunteer: 'Pat' } });
		expect(r).toEqual({ ok: false, why: 'changed', row: 3, inPlace: true });
		expect(g.writes()).toHaveLength(0);
	});

	test('on a retry, cells that hold the new values count as landed only when the other expected cells hold too', async () => {
		const dated = ['Date', 'Location', 'Volunteer', 'Status', 'ID'];
		// The ID now sits on an open row at another place: the clear is not this row's.
		const g = fake({ Shifts: [dated, [45996 as unknown as string, 'Other Place', '', '', 'b']] });
		const expectRow = { Date: '2025-12-05', Location: 'Test Plaza', Volunteer: 'Pat' };
		const moved = await writeRow(SHEET_ID, 'Shifts', 'b', { Volunteer: '', Status: '' }, { token, fetch: g.fetch, expect: expectRow, retried: true });
		expect(moved).toEqual({ ok: false, why: 'changed', row: 2 });
		// Same place and date: the earlier try landed, so nothing is written and it is not held.
		const g2 = fake({ Shifts: [dated, [45996 as unknown as string, 'Test Plaza', '', '', 'b']] });
		const landed = await writeRow(SHEET_ID, 'Shifts', 'b', { Volunteer: '', Status: '' }, { token, fetch: g2.fetch, expect: expectRow, retried: true });
		expect(landed).toEqual({ ok: true });
		expect(g2.writes()).toHaveLength(0);
	});

	test('writeRow answers duplicate and writes nothing when two rows hold the ID (a copied row)', async () => {
		const g = fake({ Shifts: [header, row('a'), row('b', 'Pat', 'Tentative'), row('b', 'Pat', 'Tentative')] });
		expect(await writeRow(SHEET_ID, 'Shifts', 'b', { Status: 'Cancelled' }, { token, fetch: g.fetch })).toEqual({ ok: false, why: 'duplicate' });
		expect(g.writes()).toHaveLength(0);
	});

	test('column letters past Z use two letters', async () => {
		const wide = Array.from({ length: 28 }, (_, i) => `H${i}`);
		wide[26] = 'ID';
		wide[27] = 'Far';
		const idRow = Array.from({ length: 28 }, () => '');
		idRow[26] = 'q';
		const g = fake({ Shifts: [wide, idRow] });
		await writeRow(SHEET_ID, 'Shifts', 'q', { Far: 'v' }, { token, fetch: g.fetch });
		expect(g.writes()[0].body.data[0].range).toBe("'Shifts'!AB2");
	});

	test('cold writeRow reads header row then ID column (never the whole tab), and warm writeRow combines them in one values:batchGet', async () => {
		const gCold = fake({ Shifts: shifts() });
		expect(await writeRow('sheet-write-batch', 'Shifts', 'b', { Status: 'Tentative' }, { token, fetch: gCold.fetch })).toEqual({ ok: true });
		const coldGets = gCold.calls.filter((c) => c.method === 'GET');
		expect(coldGets).toHaveLength(3);
		expect(decodeURIComponent(coldGets[0].url)).toContain("/values/'Shifts'!1:1");
		expect(decodeURIComponent(coldGets[1].url)).toContain("/values/'Shifts'!G:G");
		expect(coldGets.every((c) => !new URL(c.url).searchParams.getAll('ranges').includes("'Shifts'"))).toBe(true);
		expect(coldGets[2].url).toContain('values:batchGet');
		expect(gCold.writes()).toHaveLength(1);

		const gWarm = fake({ Shifts: shifts() });
		expect(await writeRow('sheet-write-batch', 'Shifts', 'b', { Status: 'Confirmed' }, { token, fetch: gWarm.fetch })).toEqual({ ok: true });
		const warmGets = gWarm.calls.filter((c) => c.method === 'GET');
		expect(warmGets).toHaveLength(2);
		expect(warmGets[0].url).toContain('values:batchGet');
		expect(new URL(warmGets[0].url).searchParams.getAll('ranges')).toEqual(["'Shifts'!1:1", "'Shifts'!G:G"]);
		expect(warmGets[1].url).toContain('values:batchGet');
		expect(gWarm.writes()).toHaveLength(1);
	});

	test('a moved ID column still writes the right cell', async () => {
		const id = 'sheet-moved-id-cache';
		const before = fake({ Shifts: [['ID', 'Volunteer', 'Status'], ['a', '', ''], ['b', 'Pat', '']] });
		expect(await checkRow(id, 'Shifts', 'b', { Volunteer: 'Pat' }, { token, fetch: before.fetch })).toEqual({ ok: true });

		const after = fake({ Shifts: [['Inserted', 'ID', 'Volunteer', 'Status'], ['', 'a', '', ''], ['', 'b', 'Pat', '']] });
		expect(await writeRow(id, 'Shifts', 'b', { Status: 'Tentative' }, { token, fetch: after.fetch })).toEqual({ ok: true });
		expect(after.writes()).toHaveLength(1);
		expect(after.writes()[0].body.data).toEqual([{ range: "'Shifts'!D3", values: [['Tentative']] }]);
	});

	test('two workbooks with a tab of the same name keep separate remembered columns', async () => {
		const wbA = 'sheet-cache-a';
		const wbB = 'sheet-cache-b';
		const gA1 = fake({ Shifts: [['ID', 'Status'], ['a1', '']] });
		expect(await checkRow(wbA, 'Shifts', 'a1', { Status: '' }, { token, fetch: gA1.fetch })).toEqual({ ok: true });

		const gB = fake({ Shifts: [['Date', 'Location', 'ID', 'Status'], ['2025-12-05', 'Test Plaza', 'b1', '']] });
		expect(await writeRow(wbB, 'Shifts', 'b1', { Status: 'Tentative' }, { token, fetch: gB.fetch })).toEqual({ ok: true });
		expect(gB.writes()).toHaveLength(1);
		expect(gB.writes()[0].body.data).toEqual([{ range: "'Shifts'!D2", values: [['Tentative']] }]);

		const gA2 = fake({ Shifts: [['ID', 'Status'], ['a1', '']] });
		expect(await writeRow(wbA, 'Shifts', 'a1', { Status: 'Confirmed' }, { token, fetch: gA2.fetch })).toEqual({ ok: true });
		expect(new URL(gA2.calls[0].url).searchParams.getAll('ranges')).toEqual(["'Shifts'!1:1", "'Shifts'!A:A"]);
		expect(gA2.writes()).toHaveLength(1);
		expect(gA2.writes()[0].body.data).toEqual([{ range: "'Shifts'!B2", values: [['Confirmed']] }]);
	});
});

describe('checkRow', () => {
	const cols = ['Date', 'Location', 'Start', 'ID', 'Volunteer', 'Status'];
	const openRow = (id = 'o1', over: Partial<Record<string, string>> = {}) => [
		over.Date ?? '45996',
		over.Location ?? 'Test Plaza',
		over.Start ?? '4pm',
		id,
		over.Volunteer ?? '',
		over.Status ?? ''
	];

	test('returns ok when Volunteer and Status are blank and Date, Location, Start hold', async () => {
		const g = fake({ Shifts: [cols, openRow('o1')] });
		const r = await checkRow(
			SHEET_ID,
			'Shifts',
			'o1',
			{ Volunteer: '', Status: '', Date: '2025-12-05', Location: 'Test Plaza', Start: '4pm' },
			{ token, fetch: g.fetch }
		);
		expect(r).toEqual({ ok: true });
		expect(g.writes()).toHaveLength(0);
	});

	test('returns changed with row number when Volunteer, Status, Date, Location, or Start changed', async () => {
		for (const over of [
			{ Volunteer: 'Avery Example' },
			{ Status: 'Cancelled' },
			{ Date: '45997' },
			{ Location: 'Other Place' },
			{ Start: '5pm' }
		]) {
			const g = fake({ Shifts: [cols, openRow('a'), openRow('o1', over)] });
			const r = await checkRow(
				SHEET_ID,
				'Shifts',
				'o1',
				{ Volunteer: '', Status: '', Date: '45996', Location: 'Test Plaza', Start: '4pm' },
				{ token, fetch: g.fetch }
			);
			expect(r).toEqual({ ok: false, why: 'changed', row: 3 });
		}
	});

	test('returns no-row, duplicate, google-error, and timeout as expected', async () => {
		expect(await checkRow(SHEET_ID, 'Shifts', 'missing', { Volunteer: '' }, { token, fetch: fake({ Shifts: [cols] }).fetch })).toEqual({ ok: false, why: 'no-row' });
		expect(await checkRow(SHEET_ID, 'Shifts', 'o1', { Volunteer: '' }, { token, fetch: fake({ Shifts: [cols, openRow('o1'), openRow('o1')] }).fetch })).toEqual({ ok: false, why: 'duplicate' });
		expect(await checkRow(SHEET_ID, 'Shifts', 'o1', { Volunteer: '' }, { token, fetch: fake({ Shifts: [cols] }, 500).fetch })).toEqual({ ok: false, why: 'google-error' });
		const hang = (() => new Promise(() => {})) as typeof fetch;
		expect(await checkRow(SHEET_ID, 'Shifts', 'o1', { Volunteer: '' }, { token, fetch: hang, timeoutMs: 20 })).toEqual({ ok: false, why: 'timeout' });
	});

	test('cold checkRow reads header row then ID column (never whole tab); warm checkRow combines them in one values:batchGet', async () => {
		const id = 'sheet-batchget-test';
		// Cold open row: header row read, ID column read (never whole tab), then batchGet for row cells.
		const gOpen = fake({ Shifts: [cols, openRow('o1')] });
		expect(await checkRow(id, 'Shifts', 'o1', { Volunteer: '', Status: '' }, { token, fetch: gOpen.fetch })).toEqual({ ok: true });
		const openGets = gOpen.calls.filter((c) => c.method === 'GET');
		expect(openGets).toHaveLength(3);
		expect(decodeURIComponent(openGets[0].url)).toContain("/values/'Shifts'!1:1");
		expect(decodeURIComponent(openGets[1].url)).toContain("/values/'Shifts'!D:D");
		expect(decodeURIComponent(openGets[1].url)).not.toMatch(/\/values\/'Shifts'(?:\?|$)/);
		expect(openGets[2].url).toContain('values:batchGet');

		// Warm taken row (uses remembered ID column): 2 GETs, batchGet header+ID then row cells.
		const gTaken = fake({ Shifts: [cols, openRow('o1', { Volunteer: 'Avery Example' })] });
		expect(await checkRow(id, 'Shifts', 'o1', { Volunteer: '', Status: '' }, { token, fetch: gTaken.fetch })).toEqual({ ok: false, why: 'changed', row: 2 });
		expect(gTaken.calls.filter((c) => c.method === 'GET')).toHaveLength(2);
		expect(new URL(gTaken.calls[0].url).searchParams.getAll('ranges')).toEqual(["'Shifts'!1:1", "'Shifts'!D:D"]);

		// Missing ID (warm): stops after the single batchGet.
		const gMissing = fake({ Shifts: [cols, openRow('o1')] });
		expect(await checkRow(id, 'Shifts', 'missing', { Volunteer: '' }, { token, fetch: gMissing.fetch })).toEqual({ ok: false, why: 'no-row' });
		expect(gMissing.calls.filter((c) => c.method === 'GET')).toHaveLength(1);
		expect(gMissing.calls[0].url).toContain('values:batchGet');

		// Missing tab (Google HTTP 400): cold header read fails with google-error.
		const missingTabFetch = (async (input: string | URL | Request) => {
			gMissingTabCalls.push(String(input));
			return new Response('{"error":{"status":"INVALID_ARGUMENT"}}', { status: 400 });
		}) as typeof fetch;
		const gMissingTabCalls: string[] = [];
		expect(await checkRow(id, 'NoSuchTab', 'o1', { Volunteer: '' }, { token, fetch: missingTabFetch })).toEqual({ ok: false, why: 'google-error' });
		expect(gMissingTabCalls).toHaveLength(1);
		expect(decodeURIComponent(gMissingTabCalls[0])).toContain("/values/'NoSuchTab'!1:1");

		// Timeout: returns timeout.
		const hang = (() => new Promise(() => {})) as typeof fetch;
		expect(await checkRow(id, 'Shifts', 'o1', { Volunteer: '' }, { token, fetch: hang, timeoutMs: 20 })).toEqual({ ok: false, why: 'timeout' });

		// Moved ID column fallback: wrong idCol hint falls back to the real ID column cleanly.
		const gMoved = fake({ Shifts: [cols, openRow('o1')] });
		expect(await checkRow('sheet-moved-idcol', 'Shifts', 'o1', { Volunteer: '' }, { token, fetch: gMoved.fetch, idCol: 0 })).toEqual({ ok: true });
		expect(gMoved.calls.filter((c) => c.method === 'GET')).toHaveLength(3);
	});

	test('on a 401 with a cached token, checkRow cancels the 401 body, drops the token, fetches a fresh token once, and retries once; a second 401 returns google-error', async () => {
		vi.stubEnv('GOOGLE_SERVICE_ACCOUNT_JSON', KEY);
		let n = 0;
		mintTokenImpl = async () => ({ token: `sheets-tok-${++n}` });
		const cached = tokenFor(['https://www.googleapis.com/auth/spreadsheets', 'https://example.com/retry-sheets']);
		expect(await cached()).toBe('sheets-tok-1');

		const base = fake({ Shifts: [cols, openRow('o1')] });
		const seenAuth: string[] = [];
		let cancelled = 0;
		const retryFetch = (async (input: string | URL | Request, init?: RequestInit) => {
			const auth = (init?.headers as Record<string, string>)?.authorization ?? '';
			seenAuth.push(auth);
			if (auth === 'Bearer sheets-tok-1') {
				return {
					status: 401,
					body: {
						cancel: async () => {
							cancelled++;
						}
					}
				} as unknown as Response;
			}
			return base.fetch(input, init);
		}) as typeof fetch;
		expect(await checkRow('sheet-401-test', 'Shifts', 'o1', { Volunteer: '' }, { token: cached, fetch: retryFetch })).toEqual({ ok: true });
		expect(n).toBe(2);
		expect(cancelled).toBe(1);
		expect(seenAuth[0]).toBe('Bearer sheets-tok-1');
		expect(seenAuth.slice(1)).toEqual(['Bearer sheets-tok-2', 'Bearer sheets-tok-2', 'Bearer sheets-tok-2']);

		// A fake 401 Response without a body does not throw, and a second 401 returns google-error.
		let callsOnSecond401 = 0;
		const always401 = (async () => {
			callsOnSecond401++;
			return { status: 401 } as unknown as Response;
		}) as typeof fetch;
		expect(await checkRow('sheet-401-test', 'Shifts', 'o1', { Volunteer: '' }, { token: cached, fetch: always401 })).toEqual({ ok: false, why: 'google-error' });
		expect(callsOnSecond401).toBe(2);
		expect(n).toBe(3);
	});
});

describe('appendRow', () => {
	test('appendRow writes the ID and the cells into the first free row, by update, never by values.append', async () => {
		const g = fake({ Shifts: shifts() });
		const r = await appendRow(SHEET_ID, 'Shifts', 'newid', { Volunteer: 'Pat', Status: 'Tentative' }, { token, fetch: g.fetch });
		expect(r).toEqual({ ok: true });
		expect(g.calls.some((c) => c.url.includes(':append'))).toBe(false);
		const [w] = g.writes();
		expect(w.url).toContain('values:batchUpdate');
		expect(w.body.valueInputOption).toBe('RAW');
		expect(w.body.data).toEqual([
			{ range: "'Shifts'!G5", values: [['newid']] },
			{ range: "'Shifts'!H5", values: [['Pat']] },
			{ range: "'Shifts'!I5", values: [['Tentative']] }
		]);
	});

	test('appendRow skips rows of filled-down formulas, and writes nothing over one', async () => {
		// Columns A and B hold a formula on every row, as Time and Spots do; the typed columns end at row 3.
		const withFormulas = [header, ...['a', 'b', '', '', ''].map((id) => ['=F(1)', '=G(1)', '', '', '', '', id, id ? 'Sam' : '', ''])];
		const g = fake({ Shifts: withFormulas });
		expect(await appendRow(SHEET_ID, 'Shifts', 'newid', { Volunteer: 'Pat' }, { token, fetch: g.fetch })).toEqual({ ok: true });
		expect(g.writes()[0].body.data.map((d: { range: string }) => d.range)).toEqual(["'Shifts'!G4", "'Shifts'!H4"]);
		// Asked to write a formula column, it writes nothing.
		const g2 = fake({ Shifts: withFormulas });
		expect(await appendRow(SHEET_ID, 'Shifts', 'newid', { A: 'x', Volunteer: 'Pat' }, { token, fetch: g2.fetch })).toEqual({ ok: false, why: 'formula' });
		expect(g2.writes()).toHaveLength(0);
	});

	test('appendRow answers ok and writes nothing when the ID is already there', async () => {
		const g = fake({ Shifts: shifts() });
		expect(await appendRow(SHEET_ID, 'Shifts', 'b', { Volunteer: 'Pat' }, { token, fetch: g.fetch })).toEqual({ ok: true });
		expect(g.writes()).toHaveLength(0);
	});

	test('appendRow answers duplicate when its ID is on two rows', async () => {
		const g = fake({ Shifts: [header, row('a'), row('dup'), row('dup')] });
		expect(await appendRow(SHEET_ID, 'Shifts', 'dup', { Volunteer: 'Pat' }, { token, fetch: g.fetch })).toEqual({ ok: false, why: 'duplicate' });
		expect(g.writes()).toHaveLength(0);
	});

	test('writeRow never writes over a formula', async () => {
		const g = fake({ Shifts: [header, ['=F(1)', '', '', '', '', '', 'a', '', '']] });
		expect(await writeRow(SHEET_ID, 'Shifts', 'a', { A: 'x' }, { token, fetch: g.fetch })).toEqual({ ok: false, why: 'formula' });
		expect(g.writes()).toHaveLength(0);
	});

	test('appendRow answers no-column for an unknown header', async () => {
		const g = fake({ Shifts: shifts() });
		expect(await appendRow(SHEET_ID, 'Shifts', 'x', { Nope: 'v' }, { token, fetch: g.fetch })).toEqual({ ok: false, why: 'no-column' });
		expect(g.writes()).toHaveLength(0);
	});

	test('appendRow reads formatted header row first, then tab with valueRenderOption=FORMULA', async () => {
		const g = fake({ Shifts: shifts() });
		expect(await appendRow('sheet-append-batch', 'Shifts', 'newid', { Volunteer: 'Pat' }, { token, fetch: g.fetch })).toEqual({ ok: true });
		const gets = g.calls.filter((c) => c.method === 'GET');
		expect(gets).toHaveLength(2);
		expect(decodeURIComponent(gets[0].url)).toContain("/values/'Shifts'!1:1");
		expect(new URL(gets[0].url).searchParams.get('valueRenderOption')).toBeNull();
		expect(decodeURIComponent(gets[1].url)).toContain("/values/'Shifts'");
		expect(new URL(gets[1].url).searchParams.get('valueRenderOption')).toBe('FORMULA');
	});

	test('appendRow on a tab whose header row has a formula-made header still finds that column', async () => {
		const g = fake(
			{ 'Sheet log': [['ID', 'Volunteer'], ['a', 'Sam']] },
			200,
			{ 'Sheet log': [['ID', '=ARRAYFORMULA("Volunteer")'], ['a', 'Sam']] }
		);
		expect(await appendRow('sheet-formula-header', 'Sheet log', 'newid', { Volunteer: 'Pat' }, { token, fetch: g.fetch })).toEqual({ ok: true });
		expect(g.writes()).toHaveLength(1);
		expect(g.writes()[0].body.data).toEqual([
			{ range: "'Sheet log'!A3", values: [['newid']] },
			{ range: "'Sheet log'!B3", values: [['Pat']] }
		]);
	});

	test('appendRow on Places works without an ID column, deduplicates retries, and completes half-landed Date (events)', async () => {
		const placesHeaders = ['Name', 'Type', 'Area', 'Address', 'Days (locations)', 'Date (events)', 'Start time', 'End time', 'Status', 'Hours', 'Notes'];
		const existing = ['Corner Market', 'Location', 'Ward 1', '100 Main St', 'Mon, Wed', '', '9:00 AM', '1:00 PM', 'Active', '=H2&"-"&I2', 'Good spot'];
		const g = fake({ Places: [placesHeaders, existing] });
		const cells = {
			Name: 'Civic Rally (suggested)',
			Type: 'Event',
			Address: '200 Civic Way',
			'Date (events)': '2026-12-19',
			'Start time': '10:00 AM',
			'End time': '2:00 PM',
			Status: 'Suggested',
			Notes: 'Suggested by Avery on Mon, Dec 14 for Sat, Dec 19, 10:00 AM–2:00 PM.'
		};
		expect(await appendRow(SHEET_ID, 'Places', 'ignored-id', cells, { token, fetch: g.fetch })).toEqual({ ok: true });
		expect(g.writes()).toHaveLength(2);
		expect(g.writes()[0].body.valueInputOption).toBe('USER_ENTERED');
		expect(g.writes()[0].body.data.every((d: { values: string[][] }) => d.values[0][0].startsWith("'"))).toBe(true);
		expect(g.writes()[0].body.data.every((d: { range: string }) => d.range.startsWith("'Places'!") && d.range.endsWith('3'))).toBe(true);
		expect(g.writes()[1].body).toEqual({
			valueInputOption: 'USER_ENTERED',
			data: [{ range: "'Places'!F3", values: [['2026-12-19']] }]
		});

		// Retry when half-landed (RAW landed, Date (events) left blank) completes only Date (events).
		const halfRow = ['Civic Rally (suggested)', 'Event', '', '200 Civic Way', '', '', '10:00 AM', '2:00 PM', 'Suggested', '', cells.Notes];
		const gRetry = fake({ Places: [placesHeaders, existing, halfRow] });
		expect(await appendRow(SHEET_ID, 'Places', 'ignored-id', cells, { token, fetch: gRetry.fetch })).toEqual({ ok: true });
		expect(gRetry.writes()).toHaveLength(1);
		expect(gRetry.writes()[0].body).toEqual({
			valueInputOption: 'USER_ENTERED',
			data: [{ range: "'Places'!F3", values: [['2026-12-19']] }]
		});

		// Full retry when all cells landed writes nothing.
		const fullRow = [...halfRow];
		fullRow[5] = '2026-12-19';
		const gDone = fake({ Places: [placesHeaders, existing, fullRow] });
		expect(await appendRow(SHEET_ID, 'Places', 'ignored-id', cells, { token, fetch: gDone.fetch })).toEqual({ ok: true });
		expect(gDone.writes()).toHaveLength(0);

		// Two matching rows answer duplicate and write nothing.
		const gDup = fake({ Places: [placesHeaders, fullRow, fullRow] });
		expect(await appendRow(SHEET_ID, 'Places', 'ignored-id', cells, { token, fetch: gDup.fetch })).toEqual({ ok: false, why: 'duplicate' });
		expect(gDup.writes()).toHaveLength(0);
	});
});

describe('text stays text', () => {
	// Sheets parses a value written USER_ENTERED as if typed: `7:30pm` becomes a
	// time and `=x` a formula. Only an ISO date or a plain number is sent that way.
	const wide = ['Date', 'Start', 'End', 'Location', 'ID', 'Volunteer', 'Status', 'Signatures'];
	const tab = () => [wide, ['', '', '', '', 'a', '', '', '']];

	// A RAW write drops the cell's plain-text format, so the next time picked by hand is refused (Sandbox, 2027-01-01).
	test('a batch with a clock time goes in as typed text, which keeps the plain-text format; other text stays RAW', async () => {
		const g = fake({ Shifts: tab() });
		await writeRow(SHEET_ID, 'Shifts', 'a', { Start: '7:30pm', Volunteer: '=Pat', Signatures: '12' }, { token, fetch: g.fetch });
		const sent = g.writes().map((w) => [w.body.valueInputOption, w.body.data.map((d: { values: string[][] }) => d.values[0][0])]);
		expect(sent).toEqual([
			['USER_ENTERED', ["'7:30pm", "'=Pat"]],
			['USER_ENTERED', ['12']]
		]);
		const noClock = fake({ Shifts: tab() });
		await writeRow(SHEET_ID, 'Shifts', 'a', { Volunteer: '=Pat', Start: '' }, { token, fetch: noClock.fetch });
		expect(noClock.writes()[0].body.valueInputOption).toBe('RAW');
	});

	test('appendRow writes the ID, Start, End and the text cells first, then the date as typed', async () => {
		const g = fake({ Shifts: tab() });
		const cells = { Date: '2025-12-05', Start: '7:30pm', End: '8:30pm', Location: 'Test Plaza', Volunteer: 'Pat', Status: 'Tentative' };
		expect(await appendRow(SHEET_ID, 'Shifts', 'newid', cells, { token, fetch: g.fetch })).toEqual({ ok: true });
		const [raw, typed] = g.writes();
		expect(raw.body.valueInputOption).toBe('USER_ENTERED');
		expect(raw.body.data.every((d: { values: string[][] }) => d.values[0][0].startsWith("'"))).toBe(true);
		expect(raw.body.data).toEqual([
			{ range: "'Shifts'!E3", values: [["'newid"]] },
			{ range: "'Shifts'!B3", values: [["'7:30pm"]] },
			{ range: "'Shifts'!C3", values: [["'8:30pm"]] },
			{ range: "'Shifts'!D3", values: [["'Test Plaza"]] },
			{ range: "'Shifts'!F3", values: [["'Pat"]] },
			{ range: "'Shifts'!G3", values: [["'Tentative"]] }
		]);
		expect(typed.body).toEqual({ valueInputOption: 'USER_ENTERED', data: [{ range: "'Shifts'!A3", values: [['2025-12-05']] }] });
	});

	test('appendRow finishes a row an earlier try left half written, and writes nothing over what is there', async () => {
		// The RAW half landed (ID, Start, Volunteer); the date did not.
		const g = fake({ Shifts: [wide, ['', '7:30pm', '', '', 'newid', 'Pat', '', '']] });
		const cells = { Date: '2025-12-05', Start: '7:30pm', Volunteer: 'Pat' };
		expect(await appendRow(SHEET_ID, 'Shifts', 'newid', cells, { token, fetch: g.fetch })).toEqual({ ok: true });
		expect(g.writes().map((w) => w.body)).toEqual([{ valueInputOption: 'USER_ENTERED', data: [{ range: "'Shifts'!A2", values: [['2025-12-05']] }] }]);
	});

	test('checkbox booleans TRUE and FALSE go USER_ENTERED as real booleans, never RAW text, and leftover checkboxes on empty rows do not push appends down', async () => {
		const cols = ['Date', 'Start', 'End', 'Location', 'Priority', 'ID'];
		// Row 2 is filled; rows 3 and 4 are empty except for leftover checkboxes (one still ticked).
		const grid = [
			cols,
			['45996', '9am', '12pm', 'Example Market', false, 'id1'],
			['', '', '', '', true, ''],
			['', '', '', '', false, '']
		] as unknown as string[][];
		const g = fake({ Shifts: grid });
		const cells = { Date: '2025-12-05', Start: '7:30pm', End: '8:30pm', Location: 'Sample Library', Priority: 'FALSE' };
		expect(await appendRow(SHEET_ID, 'Shifts', 'newid', cells, { token, fetch: g.fetch })).toEqual({ ok: true });
		const [raw, typed] = g.writes();
		expect(raw.body.valueInputOption).toBe('USER_ENTERED');
		expect(raw.body.data.every((d: { values: string[][] }) => d.values[0][0].startsWith("'"))).toBe(true);
		// Lands on row 3 (right under row 2), not row 5 below the empty checkbox rows.
		expect(raw.body.data.every((d: { range: string }) => d.range.endsWith('3'))).toBe(true);
		expect(raw.body.data.some((d: { range: string }) => d.range.startsWith("'Shifts'!E"))).toBe(false);
		expect(typed.body).toEqual({
			valueInputOption: 'USER_ENTERED',
			data: [
				{ range: "'Shifts'!A3", values: [['2025-12-05']] },
				{ range: "'Shifts'!E3", values: [[false]] }
			]
		});

		const gTrue = fake({ Shifts: grid });
		expect(await appendRow(SHEET_ID, 'Shifts', 'newid2', { ...cells, Priority: 'TRUE' }, { token, fetch: gTrue.fetch })).toEqual({ ok: true });
		expect(gTrue.writes()[1].body).toEqual({
			valueInputOption: 'USER_ENTERED',
			data: [
				{ range: "'Shifts'!A3", values: [['2025-12-05']] },
				{ range: "'Shifts'!E3", values: [[true]] }
			]
		});
	});
});

describe('stampIds', () => {
	// The one write by row number: it fills a blank ID cell, and only on a row that still holds what was read.
	const asRead = (vol: string, id = ''): string[] => ['', '', '', '', '', '', id, vol, 'Tentative'];

	test('stampIds fills the blank ID cells of rows that still hold what was read, in one write', async () => {
		const g = fake({ Shifts: [header, row('a'), asRead('Pat'), asRead('Sam')] });
		const r = await stampIds(SHEET_ID, 'Shifts', [
			{ row: 3, id: 'new3', read: ['', '', '', '', '', '', null, 'Pat', 'Tentative'] },
			{ row: 4, id: 'new4', read: asRead('Sam') }
		], { token, fetch: g.fetch });
		expect(r).toEqual([{ ok: true }, { ok: true }]);
		expect(g.writes()).toHaveLength(1);
		expect(g.writes()[0].body).toEqual({
			valueInputOption: 'RAW',
			data: [
				{ range: "'Shifts'!G3", values: [['new3']] },
				{ range: "'Shifts'!G4", values: [['new4']] }
			]
		});
	});

	test('a row that moved on or already has an ID answers changed and is not stamped', async () => {
		const g = fake({ Shifts: [header, row('a'), asRead('Someone else'), asRead('Sam', 'zz'), asRead('Kim')] });
		const r = await stampIds(SHEET_ID, 'Shifts', [
			{ row: 3, id: 'n3', read: asRead('Pat') },
			{ row: 4, id: 'n4', read: asRead('Sam') },
			{ row: 5, id: 'n5', read: asRead('Kim') }
		], { token, fetch: g.fetch });
		expect(r).toEqual([{ ok: false, why: 'changed' }, { ok: false, why: 'changed' }, { ok: true }]);
		expect(g.writes()[0].body.data).toEqual([{ range: "'Shifts'!G5", values: [['n5']] }]);
	});

	test('an open copy gets a new ID in place of the copied one, only while the cell still holds that ID', async () => {
		const open = (id: string): string[] => ['', '', '', '', '', '', id, '', ''];
		const g = fake({ Shifts: [header, open('o1'), open('o1'), open('o2')] });
		const r = await stampIds(SHEET_ID, 'Shifts', [
			{ row: 3, id: 'fresh', read: open('o1'), replace: 'o1' },
			// Read as a copy of o9, but the cell holds o2 now: left for the next read.
			{ row: 4, id: 'other', read: open('o9'), replace: 'o9' }
		], { token, fetch: g.fetch });
		expect(r).toEqual([{ ok: true }, { ok: false, why: 'changed' }]);
		expect(g.writes()[0].body.data).toEqual([{ range: "'Shifts'!G3", values: [['fresh']] }]);
	});

	test('nothing to stamp, or a tab with no ID column, writes nothing', async () => {
		const g = fake({ Shifts: [['A', 'Volunteer'], ['', 'Pat']] });
		expect(await stampIds(SHEET_ID, 'Shifts', [], { token, fetch: g.fetch })).toEqual([]);
		expect(await stampIds(SHEET_ID, 'Shifts', [{ row: 2, id: 'n', read: ['', 'Pat'] }], { token, fetch: g.fetch })).toEqual([{ ok: false, why: 'no-column' }]);
		expect(g.writes()).toHaveLength(0);
	});

	test('stampIds reads formatted header row first, then tab with UNFORMATTED_VALUE and SERIAL_NUMBER', async () => {
		const g = fake({ Shifts: [header, row('a'), asRead('Pat')] });
		expect(await stampIds('sheet-stamp-batch', 'Shifts', [{ row: 3, id: 'n3', read: asRead('Pat') }], { token, fetch: g.fetch })).toEqual([{ ok: true }]);
		const gets = g.calls.filter((c) => c.method === 'GET');
		expect(gets).toHaveLength(2);
		expect(decodeURIComponent(gets[0].url)).toContain("/values/'Shifts'!1:1");
		expect(new URL(gets[0].url).searchParams.get('valueRenderOption')).toBeNull();
		expect(decodeURIComponent(gets[1].url)).toContain("/values/'Shifts'");
		expect(new URL(gets[1].url).searchParams.get('valueRenderOption')).toBe('UNFORMATTED_VALUE');
		expect(new URL(gets[1].url).searchParams.get('dateTimeRenderOption')).toBe('SERIAL_NUMBER');
	});
});

describe('workbookChangedAt and newSheetId', () => {
	test('workbookChangedAt returns Drive modifiedTime, or null on failure', async () => {
		expect(await workbookChangedAt(SHEET_ID, { token, fetch: fake({}).fetch })).toBe('2026-12-04T10:00:00.000Z');
		expect(await workbookChangedAt(SHEET_ID, { token, fetch: fake({}, 404).fetch })).toBeNull();
	});

	test('newSheetId is 12 base64url characters and differs each time', () => {
		const a = newSheetId();
		expect(a).toMatch(/^[A-Za-z0-9_-]{12}$/);
		expect(newSheetId()).not.toBe(a);
	});

	test('newSheetLogId is 12 uppercase alphanumeric characters starting with a letter and never S####', () => {
		const samples = Array.from({ length: 500 }, () => newSheetLogId());
		for (const id of samples) {
			expect(id).toMatch(/^[A-Z][A-Z0-9]{11}$/);
			expect(id).not.toMatch(/^S\d+$/);
		}
		expect(new Set(samples).size).toBe(samples.length);
	});
});

describe('logging', () => {
	test('a cell value is never logged', async () => {
		const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
		const g = fake({ Shifts: shifts() });
		await writeRow(SHEET_ID, 'Shifts', 'b', { Volunteer: 'Zelda-Private-Name' }, { token, fetch: g.fetch, expect: { Volunteer: 'other' } });
		await writeRow(SHEET_ID, 'Shifts', 'b', { Volunteer: 'Zelda-Private-Name' }, { token, fetch: fake({}, 500).fetch });
		await appendRow(SHEET_ID, 'Shifts', 'n', { Volunteer: 'Zelda-Private-Name' }, { token, fetch: g.fetch });
		const logged = spies.flatMap((s) => s.mock.calls).flat().map(String).join(' ');
		spies.forEach((s) => s.mockRestore());
		expect(logged).not.toContain('Zelda-Private-Name');
		expect(logged).not.toContain('SECRET-CELL-TEXT');
	});
});

describe('writePlaceRow (content-matched Places updates)', () => {
	const placesHeaders = [
		'Name',
		'Type',
		'Days (locations)',
		'Date (events)',
		'Start time',
		'End time',
		'Spots per shift',
		'Ready for Shifts',
		'Create Shifts',
		'Priority',
		'Address'
	];

	test('finds the one matching row by content (case, spaces, serial times/dates, old Sandbox column aliases) and writes RAW before USER_ENTERED', async () => {
		const g = fake({
			Places: [
				placesHeaders,
				// Row 2: serial time fraction 10:00am (10/24) and 12:00pm (12/24), extra spaces in Name
				['  Central  Plaza ', 'location', 'Mon, Wed', '', 10 / 24, 12 / 24, 2, true, false, false, '100 Main St'],
				['Central Plaza', 'Location', 'Sat', '', '1:00pm', '3:00pm', 3, true, false, false, '100 Main St'],
				['Winter Fair', 'Event', '', 45998, '10:00am', '2:00pm', 3, true, false, false, '400 Union Ave']
			] as unknown as string[][]
		});

		const res = await writePlaceRow(
			SHEET_ID,
			'Places',
			{
				'Days (locations)': 'Tue, Thu',
				'Spots per shift': '4',
				'Info is in Order': 'TRUE',
				'Display Shifts (in Shifts tab)': 'TRUE'
			},
			{
				token,
				fetch: g.fetch,
				expect: {
					Name: 'Central Plaza',
					Type: 'Location',
					'Days (locations)': 'Mon, Wed',
					'Date (events)': '',
					'Start time': '10:00am',
					'End time': '12:00pm',
					'Spots per shift': '2'
				}
			}
		);
		expect(res).toEqual({ ok: true });
		expect(g.writes()).toHaveLength(2);
		expect(g.writes()[0].body).toEqual({
			valueInputOption: 'RAW',
			data: [{ range: "'Places'!C2", values: [['Tue, Thu']] }]
		});
		expect(g.writes()[1].body).toEqual({
			valueInputOption: 'USER_ENTERED',
			data: [
				{ range: "'Places'!G2", values: [['4']] },
				{ range: "'Places'!H2", values: [[true]] },
				{ range: "'Places'!I2", values: [[true]] }
			]
		});

		// Event row matched by ISO date against serial number 45998 (2025-12-07)
		const evRes = await writePlaceRow(
			SHEET_ID,
			'Places',
			{ Priority: 'TRUE' },
			{
				token,
				fetch: g.fetch,
				expect: {
					Name: 'Winter Fair',
					Type: 'Event',
					'Days (locations)': '',
					'Date (events)': '2025-12-07',
					'Start time': '10:00am',
					'End time': '2:00pm',
					Priority: 'FALSE'
				}
			}
		);
		expect(evRes).toEqual({ ok: true });
	});

	test('returns changed when zero rows match, duplicate when two rows match, formula on formula cell, and inPlace changed on edited target', async () => {
		const g = fake({
			Places: [
				placesHeaders,
				['Dup Plaza', 'Location', 'Fri', '', '4:00pm', '6:00pm', 2, true, false, false, '10 Main'],
				['Dup Plaza', 'Location', 'Fri', '', '4:00pm', '6:00pm', 2, true, false, false, '10 Main'],
				['Formula Plaza', 'Location', 'Mon', '', '9:00am', '11:00am', 2, true, false, '=TRUE()', '20 Main']
			] as unknown as string[][]
		});

		// Zero match -> changed
		expect(
			await writePlaceRow(
				SHEET_ID,
				'Places',
				{ Address: '99 New' },
				{
					token,
					fetch: g.fetch,
					expect: {
						Name: 'Missing Plaza',
						Type: 'Location',
						'Days (locations)': 'Fri',
						'Date (events)': '',
						'Start time': '4:00pm',
						'End time': '6:00pm'
					}
				}
			)
		).toEqual({ ok: false, why: 'changed' });

		// Two identical rows -> duplicate
		expect(
			await writePlaceRow(
				SHEET_ID,
				'Places',
				{ Address: '99 New' },
				{
					token,
					fetch: g.fetch,
					expect: {
						Name: 'Dup Plaza',
						Type: 'Location',
						'Days (locations)': 'Fri',
						'Date (events)': '',
						'Start time': '4:00pm',
						'End time': '6:00pm'
					}
				}
			)
		).toEqual({ ok: false, why: 'duplicate' });

		// Formula target cell -> formula
		expect(
			await writePlaceRow(
				SHEET_ID,
				'Places',
				{ Priority: 'FALSE' },
				{
					token,
					fetch: g.fetch,
					expect: {
						Name: 'Formula Plaza',
						Type: 'Location',
						'Days (locations)': 'Mon',
						'Date (events)': '',
						'Start time': '9:00am',
						'End time': '11:00am'
					}
				}
			)
		).toEqual({ ok: false, why: 'formula', row: 4 });

		// Edited non-match target cell -> changed inPlace
		expect(
			await writePlaceRow(
				SHEET_ID,
				'Places',
				{ Address: '30 Main' },
				{
					token,
					fetch: g.fetch,
					expect: {
						Name: 'Formula Plaza',
						Type: 'Location',
						'Days (locations)': 'Mon',
						'Date (events)': '',
						'Start time': '9:00am',
						'End time': '11:00am',
						Address: '10 Main'
					}
				}
			)
		).toEqual({ ok: false, why: 'changed', row: 4, inPlace: true });

		expect(g.writes()).toHaveLength(0);
	});

	test('retry after lost answer succeeds when the row already holds new values (including changed match cells)', async () => {
		const g = fake({
			Places: [
				placesHeaders,
				// Already updated from Mon, Wed 10:00am-12:00pm -> Tue, Thu 1:00pm-3:00pm with Display Shifts ticked
				['Central Plaza', 'Location', 'Tue, Thu', '', '1:00pm', '3:00pm', 4, true, true, false, '100 Main St']
			] as unknown as string[][]
		});

		const res = await writePlaceRow(
			SHEET_ID,
			'Places',
			{
				'Days (locations)': 'Tue, Thu',
				'Start time': '1:00pm',
				'End time': '3:00pm',
				'Spots per shift': '4',
				'Display Shifts (in Shifts tab)': 'TRUE'
			},
			{
				token,
				fetch: g.fetch,
				retried: true,
				expect: {
					Name: 'Central Plaza',
					Type: 'Location',
					'Days (locations)': 'Mon, Wed',
					'Date (events)': '',
					'Start time': '10:00am',
					'End time': '12:00pm',
					'Spots per shift': '2'
				}
			}
		);
		expect(res).toEqual({ ok: true });
		expect(g.writes()).toHaveLength(0);
	});
});
