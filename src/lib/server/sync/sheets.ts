import { randomBytes, randomInt } from 'node:crypto';
import {
	dropCachedToken,
	ServiceAccountConfigError,
	tokenFor,
	type FetchOptions,
	type TokenProvider
} from '../mirror/fetch';
import { columnLetter, END_TIME_HEADER, headerNames, ID_HEADER, START_TIME_HEADER, TABS, type Cell } from '../../workbook/shape';
export { columnLetter };
import { norm } from '../../workbook/keys';
import { isBlank, parseDate, parseFullYearTextDate, statusKey } from '../../workbook/cells';
import { EMAILS } from '../../schedule/templates';
import { EMAIL_TEMPLATES } from '../../workbook/tabs/emailTemplates';
import { clockOf } from '../../workbook/tabs/places';

/** The scopes a synced group's token asks for. Mirror-mode reads keep the read-only scope. */
export const WRITE_SCOPES = [
	'https://www.googleapis.com/auth/spreadsheets',
	'https://www.googleapis.com/auth/drive.metadata.readonly'
];

/** Header text to cell value. */
export type Cells = Record<string, string>;
export type WriteResult =
	| { ok: true }
	| {
			ok: false;
			why: 'no-row' | 'no-column' | 'formula' | 'changed' | 'duplicate' | 'refused' | 'google-error' | 'timeout' | 'waiting';
			row?: number;
			/** True when the row's identity cells still matched and a target or guard cell changed in place. */
			inPlace?: boolean;
	  };

/**
 * The cells that say which row a write is for, per tab. An update checks they
 * still read as the app last saw them, so an ID that moved to another row (a
 * sort of part of the columns) is distinguished from an in-place cell edit.
 */
export const IDENTITY: Record<string, readonly string[]> = {
	Shifts: ['Date', 'Location', 'Start', 'Volunteer'],
	People: ['Name'],
	'Sheet log': ['Circulator']
};

function isIdentityHeader(tab: string, name: string): boolean {
	const idHeaders = IDENTITY[tab];
	if (!idHeaders) return false;
	const target = norm(name);
	return idHeaders.some((h) => headerNames(tab, h).some((alias) => norm(alias) === target));
}
type Why = Extract<WriteResult, { ok: false }>['why'];

export type SheetOptions = FetchOptions & { fetch?: typeof fetch; idCol?: number };

const idColumnCache = new Map<string, number>();

const API = 'https://sheets.googleapis.com/v4/spreadsheets';
const DRIVE = 'https://www.googleapis.com/drive/v3/files';
const TIMEOUT_MS = 20_000;

const writeToken: TokenProvider = tokenFor(WRITE_SCOPES);

/** The minute check only asks Drive when the file changed: metadata, read only. */
export const CHANGE_CHECK_SCOPES = ['https://www.googleapis.com/auth/drive.metadata.readonly'];
const changeCheckToken: TokenProvider = tokenFor(CHANGE_CHECK_SCOPES);

/** A new row ID: 12 characters, base64url. */
export const newSheetId = (): string => randomBytes(9).toString('base64url');

const LOG_ID_FIRST = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const LOG_ID_REST = `${LOG_ID_FIRST}0123456789`;

/**
 * A new Sheet log row ID: 12 characters, uppercase letters and digits only,
 * starting with a letter so Sheets never reads a leading `-` or `=` as a
 * formula when organizers type it into Shifts Stack ID.
 */
export const newSheetLogId = (): string =>
	LOG_ID_FIRST[randomInt(LOG_ID_FIRST.length)] +
	Array.from({ length: 11 }, () => LOG_ID_REST[randomInt(LOG_ID_REST.length)]).join('');
export const quoteTab = (tab: string) => `'${tab.replaceAll("'", "''")}'`;
const headerRowOf = (tab: string) =>
	Object.values(TABS).find((t) => t.name === tab)?.headerRow ?? 1;

export const SHEETS_API = API;

export class SheetFailure extends Error {
	constructor(readonly why: Why | 'no-tab') {
		super(why);
	}
}

class Failure extends SheetFailure {
	constructor(readonly why: Why) {
		super(why);
	}
}

/**
 * One session of calls to Google under one timeout. Every call goes through
 * `get` or `post`, which throw a `SheetFailure`. No cell value or response body is
 * ever logged or put in an error.
 */
export function sheetSession(opts: SheetOptions & { detectMissingTab?: boolean } = {}) {
	const { token = writeToken, timeoutMs = TIMEOUT_MS, fetch: fetchFn = fetch, detectMissingTab = false } = opts;
	const signal = AbortSignal.timeout(timeoutMs);
	const within = <T>(promise: Promise<T>) =>
		new Promise<T>((resolve, reject) => {
			const stop = () => reject(signal.reason);
			if (signal.aborted) return stop();
			signal.addEventListener('abort', stop, { once: true });
			promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop));
		});
	let bearer: string | undefined;
	const call = async (url: string, init: RequestInit = {}): Promise<any> => {
		try {
			bearer ??= await within(token());
			const send = (b: string) =>
				within(
					fetchFn(url, {
						...init,
						signal,
						headers: { authorization: `Bearer ${b}`, 'content-type': 'application/json' }
					})
				);
			let res = await send(bearer);
			if (res.status === 401 && dropCachedToken(token, bearer)) {
				await res.body?.cancel().catch(() => {});
				bearer = await within(token());
				res = await send(bearer);
			}
			if (res.status === 400 && detectMissingTab) {
				const errBody = await within(res.json()).catch(() => null);
				const msg = typeof errBody?.error?.message === 'string' ? errBody.error.message : '';
				if (/unable to parse range/i.test(msg)) throw new SheetFailure('no-tab');
				throw new Failure('google-error');
			}
			if (res.status < 200 || res.status >= 300) throw new Failure('google-error');
			return await within(res.json());
		} catch (error) {
			if (error instanceof ServiceAccountConfigError) throw error;
			if (error instanceof SheetFailure) throw error;
			throw new Failure(signal.aborted ? 'timeout' : 'google-error');
		}
	};
	return {
		get: (url: string) => call(url),
		post: (url: string, body: unknown) => call(url, { method: 'POST', body: JSON.stringify(body) })
	};
}

function session(opts: SheetOptions) {
	return sheetSession(opts);
}

const finish = async (run: () => Promise<WriteResult>): Promise<WriteResult> => {
	try {
		return await run();
	} catch (error) {
		if (error instanceof Failure) return { ok: false, why: error.why };
		throw error;
	}
};

/** The header row, as text. */
async function readHeaders(
	g: ReturnType<typeof session>,
	id: string,
	tab: string
): Promise<string[]> {
	const range = `${quoteTab(tab)}!${headerRowOf(tab)}:${headerRowOf(tab)}`;
	const body = await g.get(`${API}/${id}/values/${encodeURIComponent(range)}`);
	return ((body.values?.[0] ?? []) as unknown[]).map((c) => String(c ?? ''));
}

/**
 * The 0-based column of a header, or -1. An exact trimmed match first, then
 * equal under `norm`; then the same for each other name the header goes by on
 * the tab (`headerNames`), so a write lands before and after a rename.
 */
function columnOf(headers: string[], name: string, tab: string): number {
	for (const each of headerNames(tab, name)) {
		const exact = headers.findIndex((h) => h.trim() === each.trim());
		if (exact >= 0) return exact;
		const loose = headers.findIndex((h) => norm(h) === norm(each));
		if (loose >= 0) return loose;
	}
	return -1;
}

const text = (v: unknown) => String(v ?? '').trim();

const asDateIso = (v: unknown): string | null => {
	if (typeof v === 'number') {
		const d = parseDate(v);
		return d.ok ? d.iso : null;
	}
	const s = text(v);
	if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
	if (/^\d+(\.\d+)?$/.test(s)) {
		const d = parseDate(Number(s));
		return d.ok ? d.iso : null;
	}
	return null;
};

const isIso = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

/**
 * The one rule for whether a cell holds what the app wrote, used by the writer
 * and the outbox: the same text, or both read as the same number, or a date the
 * app wrote as `2026-12-10` reads as that day's serial (or the reverse).
 */
export function same(cell: unknown, written: string): boolean {
	const a = text(cell);
	const b = written.trim();
	if (a === b) return true;
	if (typeof cell === 'boolean' && (b === 'TRUE' || b === 'FALSE')) return cell === (b === 'TRUE');
	if (isIso(b) || isIso(a)) {
		const left = asDateIso(cell);
		const right = asDateIso(b);
		if (left && right && left === right) return true;
	}
	return a !== '' && b !== '' && Number.isFinite(Number(a)) && Number(a) === Number(b);
}

/**
 * Identity comparison for expected cells: blank matches blank (including outer
 * spaces), case and repeated inner spaces match (`norm`), and dates compare as
 * dates regardless of serial vs ISO form.
 */
export function sameIdentity(cell: unknown, expected: string): boolean {
	if (same(cell, expected)) return true;
	const a = text(cell);
	const b = expected.trim();
	if (a === '' || b === '') return a === b;
	return norm(a) === norm(b);
}

/** A cell read as formulas holds what `value` says (`same`). */
const holds = (cell: unknown, value: string): boolean => same(cell, value);

/** An expected identity cell matches (`sameIdentity`, expecting blank when empty). */
const holdsIdentity = (cell: unknown, expected: string): boolean =>
	expected.trim() === '' ? isBlank(cell as Cell | undefined) : sameIdentity(cell, expected);

/**
 * Whether a value goes in as typed (USER_ENTERED): an ISO date (so Sheets
 * stores a true date), a plain number, or a checkbox boolean (`TRUE` or `FALSE`,
 * sent as a real boolean so checkbox cells never get text). Every other value
 * is written RAW, as text: typed, `7:30pm` would become a time (the Start and
 * End columns are text, and Time is a formula over them), and a name starting
 * with `=` a formula.
 */
const asTyped = (value: string) =>
	/^\d{4}-\d{2}-\d{2}$/.test(value) || /^-?\d+(\.\d+)?$/.test(value) || value === 'TRUE' || value === 'FALSE';
const typedValue = (value: string): string | boolean => (value === 'TRUE' ? true : value === 'FALSE' ? false : value);

/** A clock time as the workbook spells one: `10am`, `7:30pm`. */
const isClockTime = (value: string) => /^\d{1,2}(:\d{2})?\s?[ap]m$/i.test(value.trim());
/** Typed with a leading apostrophe, the way a person enters plain text: Sheets keeps the words and drops the apostrophe. */
const asText = (value: string) => (value === '' ? '' : `'${value}`);

/**
 * Writes cells of one row: the text cells RAW first, then the typed ones. `raw`
 * cells (the ID) are always RAW. The RAW batch, which holds the ID, goes first, so
 * a half-landed add is found by its ID and finished on the next try.
 *
 * A RAW write drops a cell's plain-text format (seen on the Sandbox, 2027-01-01). On a start or end time
 * that breaks the next pick by hand: Sheets turns `10am` into a clock value, and the dropdown refuses it.
 * So a batch with a clock time in it goes in as typed text instead, which keeps the format.
 */
async function put(
	g: ReturnType<typeof session>,
	sheet: string,
	tab: string,
	rowNumber: number,
	cells: { col: number; value: string; raw?: boolean }[]
) {
	const range = (col: number) => `${quoteTab(tab)}!${columnLetter(col)}${rowNumber}`;
	const raw = cells.filter((c) => c.raw || !asTyped(c.value));
	const typed = cells.filter((c) => !raw.includes(c));
	for (const [option, batch] of [['RAW', raw], ['USER_ENTERED', typed]] as const) {
		if (batch.length === 0) continue;
		const text = option === 'RAW' && batch.some((c) => isClockTime(c.value));
		await g.post(`${API}/${sheet}/values:batchUpdate`, {
			valueInputOption: text ? 'USER_ENTERED' : option,
			data: batch.map(({ col, value }) => ({
				range: range(col),
				values: [[text ? asText(value) : option === 'USER_ENTERED' ? typedValue(value) : value]]
			}))
		});
	}
}
/** A cell read with valueRenderOption=FORMULA that holds a formula. */
const isFormula = (v: unknown) => typeof v === 'string' && v.trim().startsWith('=');

/** Fetches the header row and one other range in a single `values:batchGet` call. */
async function batchGetTwo(
	g: ReturnType<typeof session>,
	sheet: string,
	tab: string,
	secondRange: string
): Promise<{ headers: string[]; idCol: number; secondRows: unknown[][] }> {
	const headerRow = headerRowOf(tab);
	const headerRange = `${quoteTab(tab)}!${headerRow}:${headerRow}`;
	const body = await g.get(
		`${API}/${sheet}/values:batchGet?ranges=${encodeURIComponent(headerRange)}&ranges=${encodeURIComponent(secondRange)}`
	);
	const ranges = (body.valueRanges ?? []) as { values?: unknown[][] }[];
	if (ranges.length < 2) throw new Failure('google-error');
	const headers = ((ranges[0].values?.[0] ?? []) as unknown[]).map((c) => String(c ?? ''));
	const idCol = columnOf(headers, ID_HEADER, tab);
	return { headers, idCol, secondRows: (ranges[1].values ?? []) as unknown[][] };
}

/**
 * Reads headers and locates one row by hidden ID (combining header and ID-column
 * reads into one `values:batchGet` when the ID column is already known, else
 * reading headers then the ID column), then batch-reads the named cells as formulas.
 */
async function readRowCells(
	g: ReturnType<typeof session>,
	sheet: string,
	tab: string,
	id: string,
	names: string[],
	hintedIdCol?: number
): Promise<
	| { ok: true; rowNumber: number; cols: number[]; values: unknown[] }
	| { ok: false; why: 'no-row' | 'no-column' | 'duplicate' }
> {
	const headerRow = headerRowOf(tab);
	const cacheKey = `${sheet}\0${tab}`;
	const knownIdCol = hintedIdCol ?? idColumnCache.get(cacheKey);
	let headers: string[];
	let idCol: number;
	let idRows: unknown[][];

	if (knownIdCol !== undefined && knownIdCol >= 0) {
		const secondRange = `${quoteTab(tab)}!${columnLetter(knownIdCol)}:${columnLetter(knownIdCol)}`;
		const batch = await batchGetTwo(g, sheet, tab, secondRange);
		headers = batch.headers;
		idCol = batch.idCol;
		idRows = batch.secondRows;
	} else {
		headers = await readHeaders(g, sheet, tab);
		idCol = columnOf(headers, ID_HEADER, tab);
		idRows = [];
	}

	const cols = names.map((name) => columnOf(headers, name, tab));
	if (idCol < 0) {
		idColumnCache.delete(cacheKey);
		return { ok: false, why: 'no-column' };
	}
	idColumnCache.set(cacheKey, idCol);
	if (cols.some((c) => c < 0)) return { ok: false, why: 'no-column' };

	if (knownIdCol === undefined || knownIdCol < 0 || idCol !== knownIdCol) {
		// Cold path (no hint or cache) or the ID column moved since the hint/cache: read the real ID column.
		const realRange = `${quoteTab(tab)}!${columnLetter(idCol)}:${columnLetter(idCol)}`;
		const ids = await g.get(`${API}/${sheet}/values/${encodeURIComponent(realRange)}`);
		idRows = (ids.values ?? []) as unknown[][];
	}
	const matches = idRows.flatMap((r, i) => (i >= headerRow && text(r?.[0]) === id ? [i] : []));

	if (matches.length === 0) return { ok: false, why: 'no-row' };
	// A copied row carries the hidden ID too: which row is meant is not known, so nothing is written.
	if (matches.length > 1) return { ok: false, why: 'duplicate' };
	const rowNumber = matches[0] + 1;
	if (cols.length === 0) return { ok: true, rowNumber, cols: [], values: [] };

	// One read of the requested cells, as formulas: a cell the sheet computes is never written over.
	const query = cols
		.map((col) => `ranges=${encodeURIComponent(`${quoteTab(tab)}!${columnLetter(col)}${rowNumber}`)}`)
		.join('&');
	const current = await g.get(`${API}/${sheet}/values:batchGet?valueRenderOption=FORMULA&${query}`);
	const ranges = (current.valueRanges ?? []) as { values?: unknown[][] }[];
	if (ranges.length !== cols.length) throw new Failure('google-error');
	return { ok: true, rowNumber, cols, values: ranges.map((r) => r.values?.[0]?.[0]) };
}

/**
 * Re-reads one row by hidden ID and checks whether every expected cell still
 * holds (`holdsIdentity`, blank when empty). Used at booking time to catch a
 * spot taken or changed in the sheet before confirming.
 */
export async function checkRow(
	workbookId: string,
	tab: string,
	id: string,
	expect: Cells,
	opts: SheetOptions = {}
): Promise<WriteResult> {
	const g = session(opts);
	const sheet = encodeURIComponent(workbookId);
	return finish(async () => {
		const entries = Object.entries(expect);
		const found = await readRowCells(g, sheet, tab, id, entries.map(([name]) => name), opts.idCol);
		if (!found.ok) return found;
		const mismatch = entries.some(([, value], i) => !holdsIdentity(found.values[i], value));
		return mismatch ? { ok: false, why: 'changed', row: found.rowNumber } : { ok: true };
	});
}

/** Shifts Status values that a cancel write must never overwrite (compared with `statusKey`). */
const CANCEL_BLOCKED_STATUSES = new Set(['cancelled', 'canceled', 'rescheduled', 'went', 'no-show', 'no show']);

export async function writeRow(
	workbookId: string,
	tab: string,
	id: string,
	cells: Cells,
	opts: SheetOptions & { expect?: Cells; retried?: boolean } = {}
): Promise<WriteResult> {
	const g = session(opts);
	const sheet = encodeURIComponent(workbookId);
	return finish(async () => {
		const wantEntries = Object.entries(cells);
		const expectEntries = Object.entries(opts.expect ?? {});
		const found = await readRowCells(g, sheet, tab, id, [...wantEntries, ...expectEntries].map(([name]) => name), opts.idCol);
		if (!found.ok) return found;
		const { rowNumber, cols, values } = found;
		if (cols.length === 0) return { ok: true };

		const want = wantEntries.map(([, value], i) => ({ col: cols[i], value }));
		const expected = expectEntries.map(([, value], i) => ({ col: cols[wantEntries.length + i], value }));
		const cellAt = (i: number) => values[i];
		// On a retry, every cell already holds what this write says: an earlier try
		// landed, and its run stopped before it was recorded. Nothing to write, and
		// not held. Only on a retry, and only when the expected cells this write
		// does not touch (Date, Location, Start) still hold: on a first try, or when
		// a sort left the ID on another row, "already holds" proves nothing.
		if (opts.retried && want.length > 0 && want.every(({ value }, i) => holds(cellAt(i), value))) {
			const written = new Set(want.map(({ col }) => col));
			const rowHolds = expected.every(({ col, value }, i) => written.has(col) || holdsIdentity(cellAt(want.length + i), value));
			if (rowHolds) return { ok: true };
		}
		if (want.some((_, i) => isFormula(cellAt(i)))) return { ok: false, why: 'formula' };
		const written = new Set(want.map(({ col }) => col));
		const mismatched = expectEntries.some(([, value], i) => !holdsIdentity(cellAt(want.length + i), value));
		if (mismatched) {
			const rowMoved = expectEntries.some(
				([name, value], i) => !holdsIdentity(cellAt(want.length + i), value) && !written.has(expected[i].col) && isIdentityHeader(tab, name)
			);
			return rowMoved ? { ok: false, why: 'changed', row: rowNumber } : { ok: false, why: 'changed', row: rowNumber, inPlace: true };
		}
		// Shifts cancel guard: hold only when live Status is already Cancelled, Rescheduled, Went or No-show.
		if (tab === 'Shifts') {
			const statusIdx = wantEntries.findIndex(([name, value]) => norm(name) === 'status' && statusKey(value) === 'cancelled');
			const expectsStatus = expectEntries.some(([name]) => norm(name) === 'status');
			if (statusIdx >= 0 && !expectsStatus && CANCEL_BLOCKED_STATUSES.has(statusKey(text(cellAt(statusIdx))))) {
				return { ok: false, why: 'changed', row: rowNumber, inPlace: true };
			}
		}

		if (want.length === 0) return { ok: true };
		await put(g, sheet, tab, rowNumber, want);
		return { ok: true };
	});
}

/**
 * Adds a row by writing into the first free row, never with values.append: a tab
 * whose formulas are filled down hundreds of rows looks full to append, which
 * would land below them. The tab is read once as formulas. The free row is the
 * one after the last row with anything in the columns written (the ID and each
 * named cell); only those cells are written, so every other column keeps its
 * formula. A column written that holds a formula in any row answers `formula`
 * and writes nothing. An ID already on the tab answers ok: an earlier try
 * landed, and the row is never added twice; a typed cell that try left blank (its
 * second half failed) is filled. Callers run under the group's drain
 * lease (`drainWrites`), so two adds never pick the same row.
 */
/** The six content columns that identify one Places row without a hidden ID. */
export const PLACES_ROW_MATCH_HEADERS = [
	'Name',
	'Type',
	'Days (locations)',
	'Date (events)',
	START_TIME_HEADER,
	END_TIME_HEADER
] as const;

/** Columns used to recognize a retried Places append (content match plus Notes). */
export const PLACES_MATCH_HEADERS = [...PLACES_ROW_MATCH_HEADERS, 'Notes'] as const;

const asPlaceDateIso = (v: unknown): string | null => {
	const d = asDateIso(v);
	if (d) return d;
	const s = text(v);
	return s ? parseFullYearTextDate(s) : null;
};

/**
 * Compares one Places cell against an expected value: blank with blank, case
 * and spaces (`sameIdentity`), dates as serial or text, and times as serial
 * fraction or text (`clockOf`).
 */
export function samePlaceCell(cell: unknown, expected: string): boolean {
	if (expected.trim() === '') return isBlank(cell as Cell | undefined);
	if (sameIdentity(cell, expected)) return true;
	const d1 = asPlaceDateIso(cell);
	const d2 = asPlaceDateIso(expected);
	if (d1 && d2) return d1 === d2;
	const t1 = clockOf(cell as Cell | undefined);
	const t2 = clockOf(expected);
	if (t1 && t2) return t1 === t2;
	return false;
}

export async function appendRow(
	workbookId: string,
	tab: string,
	id: string,
	cells: Cells,
	opts: SheetOptions & { when?: Cells } = {}
): Promise<WriteResult> {
	const g = session(opts);
	const sheet = encodeURIComponent(workbookId);
	return finish(async () => {
		const headers = await readHeaders(g, sheet, tab);
		const idCol = columnOf(headers, ID_HEADER, tab);
		// Places has no hidden ID column: even if someone adds an ID column later, nothing is stamped.
		const usesId = tab !== TABS.places.name;
		const placed = Object.entries(cells).map(([name, value]) => ({ col: columnOf(headers, name, tab), value }));
		if ((usesId && idCol < 0) || placed.some((c) => c.col < 0)) return { ok: false, why: 'no-column' };
		if (usesId) idColumnCache.set(`${sheet}\0${tab}`, idCol);
		const columns = usesId ? [idCol, ...placed.map((c) => c.col)] : placed.map((c) => c.col);
		const placeMatchers = usesId
			? []
			: [
					...PLACES_ROW_MATCH_HEADERS.flatMap((name) => {
						const col = columnOf(headers, name, tab);
						if (col < 0) return [];
						const value = cells[name] ?? '';
						// Typed cells (such as Date (events)) land in the second batch of `put`:
						// on a retry after a half-landed add, that cell can still be blank.
						return [{ col, value, allowBlank: value !== '' && asTyped(value) }];
					}),
					...('Notes' in cells && columnOf(headers, 'Notes', tab) >= 0
						? [{ col: columnOf(headers, 'Notes', tab), value: cells.Notes, allowBlank: false }]
						: [])
				];
		const isMine = (row: unknown[] | undefined) =>
			usesId
				? text(row?.[idCol]) === id
				: placeMatchers.length > 0 &&
					placeMatchers.every(
						({ col, value, allowBlank }) =>
							samePlaceCell(row?.[col], value) || (allowBlank && isBlank(row?.[col] as Cell | undefined))
					);
		const body = await g.get(`${API}/${sheet}/values/${encodeURIComponent(quoteTab(tab))}?valueRenderOption=FORMULA`);
		const grid = (body.values ?? []) as unknown[][];
		const firstData = headerRowOf(tab); // 0-based index of the first row under the headers
		const mine = grid.slice(firstData).filter((row) => isMine(row)).length;
		if (mine > 1) return { ok: false, why: 'duplicate' };
		// `when`: add the row only once another row (named by its ID) holds these cells,
		// such as the cancelled row reading Cancelled. Until then: 'waiting', tried again.
		if (mine === 0 && opts.when) {
			if (idCol < 0) return { ok: false, why: 'no-column' };
			const { [ID_HEADER]: whenId, ...want } = opts.when;
			const rows = grid.slice(firstData).filter((row) => text(row?.[idCol]) === whenId);
			const ready = rows.length === 1 && Object.entries(want).every(([name, value]) => columnOf(headers, name, tab) >= 0 && text(rows[0][columnOf(headers, name, tab)]) === value);
			if (!ready) return { ok: false, why: 'waiting' };
		}
		let last = firstData - 1;
		for (let r = firstData; r < grid.length; r++) {
			const row = grid[r] ?? [];
			if (isMine(row)) {
				// An earlier try landed. The RAW half holds the ID (or Name/Days/Start/End on Places), so only a typed cell
				// (the date, spots, or a checkbox) can be missing: fill one that is still blank or holds a leftover boolean.
				const rest = placed.filter(({ col, value }) => asTyped(value) && !samePlaceCell(row[col], value) && (text(row[col]) === '' || typeof row[col] === 'boolean') && !isFormula(row[col]));
				if (rest.length > 0) await put(g, sheet, tab, r + 1, rest);
				return { ok: true };
			}
			if (columns.some((c) => isFormula(row[c]))) return { ok: false, why: 'formula' };
			if (columns.some((c) => typeof row[c] !== 'boolean' && text(row[c]) !== '')) last = r;
		}
		const rowNumber = last + 2;
		await put(g, sheet, tab, rowNumber, usesId ? [{ col: idCol, value: id, raw: true }, ...placed] : placed);
		return { ok: true };
	});
}

/**
 * Updates one row on the `Places` tab without a hidden ID column, finding the
 * row by its six content cells: Name, Type, Days (locations), Date (events),
 * Start time and End time.
 *
 * Refuses and writes nothing if:
 * - `tab` is not `Places`, `cells` is empty, or `opts.expect` lacks a non-blank `Name`,
 * - any target or required match column is missing (`no-column`),
 * - zero rows match (`changed`) or two or more rows match (`duplicate`),
 * - any target cell holds a formula (`formula`),
 * - any non-match cell in `opts.expect` no longer matches (`changed`, `inPlace: true`).
 *
 * On a retry (`opts.retried: true`), if exactly one data row already holds every
 * target value (none as a formula) and every match cell not touched by this write
 * still holds, the earlier try landed and this returns `{ ok: true }`.
 */
export async function writePlaceRow(
	workbookId: string,
	tab: string,
	cells: Cells,
	opts: SheetOptions & { expect?: Cells; retried?: boolean } = {}
): Promise<WriteResult> {
	if (norm(tab) !== norm(TABS.places.name)) return { ok: false, why: 'refused' };
	const wantEntries = Object.entries(cells);
	if (wantEntries.length === 0) return { ok: false, why: 'refused' };
	const expect = opts.expect;
	if (!expect || !text(expect.Name)) return { ok: false, why: 'refused' };

	const g = session(opts);
	const sheet = encodeURIComponent(workbookId);
	return finish(async () => {
		const body = await g.get(`${API}/${sheet}/values/${encodeURIComponent(quoteTab(tab))}?valueRenderOption=FORMULA`);
		const grid = (body.values ?? []) as unknown[][];
		const headerRow = headerRowOf(tab);
		const headers = ((grid[headerRow - 1] ?? []) as unknown[]).map((c) => String(c ?? ''));

		const want = wantEntries.map(([name, value]) => ({ name, col: columnOf(headers, name, tab), value }));
		if (want.some((w) => w.col < 0)) return { ok: false, why: 'no-column' };

		const matchCols: { name: string; col: number; expected: string }[] = [];
		const matchColSet = new Set<number>();
		for (const h of PLACES_ROW_MATCH_HEADERS) {
			const col = columnOf(headers, h, tab);
			const expected = expect[h] ?? '';
			if (col < 0) {
				if (h === 'Name' || h === 'Type' || expected.trim() !== '') return { ok: false, why: 'no-column' };
				continue;
			}
			matchCols.push({ name: h, col, expected });
			matchColSet.add(col);
		}

		const matchHeaderNorms = new Set(PLACES_ROW_MATCH_HEADERS.map((h) => norm(h)));
		const extraExpect: { name: string; col: number; expected: string }[] = [];
		for (const [name, expected] of Object.entries(expect)) {
			if (matchHeaderNorms.has(norm(name))) continue;
			const col = columnOf(headers, name, tab);
			if (col < 0) return { ok: false, why: 'no-column' };
			if (matchColSet.has(col)) continue;
			extraExpect.push({ name, col, expected });
		}

		const wantColSet = new Set(want.map((w) => w.col));
		const dataRows = grid.slice(headerRow);

		if (opts.retried) {
			const landed = dataRows.flatMap((row, i) => {
				const r = row ?? [];
				const allTargetsHold = want.every((w) => !isFormula(r[w.col]) && samePlaceCell(r[w.col], w.value));
				if (!allTargetsHold) return [];
				const untouchedMatchHolds = matchCols.every(
					(m) => wantColSet.has(m.col) || samePlaceCell(r[m.col], m.expected)
				);
				return untouchedMatchHolds ? [headerRow + i] : [];
			});
			if (landed.length === 1) return { ok: true };
			if (landed.length > 1) return { ok: false, why: 'duplicate' };
		}

		const matches = dataRows.flatMap((row, i) => {
			const r = row ?? [];
			return matchCols.every((m) => samePlaceCell(r[m.col], m.expected)) ? [headerRow + i] : [];
		});
		if (matches.length === 0) return { ok: false, why: 'changed' };
		if (matches.length > 1) return { ok: false, why: 'duplicate' };

		const rowIdx = matches[0];
		const rowNumber = rowIdx + 1;
		const row = grid[rowIdx] ?? [];

		if (want.some((w) => isFormula(row[w.col]))) return { ok: false, why: 'formula', row: rowNumber };
		if (extraExpect.some((e) => !samePlaceCell(row[e.col], e.expected))) {
			return { ok: false, why: 'changed', row: rowNumber, inPlace: true };
		}

		await put(g, sheet, tab, rowNumber, want);
		return { ok: true };
	});
}

/**
 * One row a read saw with a blank ID: its 1-based row number, the new ID, and its
 * cells as read. `replace`: the row is an open copy whose ID cell holds this ID
 * (a copied row), and the new ID goes in its place.
 */
export type Stamp = { row: number; id: string; read: Cell[]; replace?: string };

/**
 * Fills the blank ID cells of rows a read just saw, found by row number. The one
 * write by row number, and limited to a blank ID cell (or, for an open copy, the
 * copied ID named in `replace`): it reads the tab once and
 * stamps a row only when every cell still holds what the read saw (unformatted,
 * as the reader got it) and its ID cell is still blank; any other row answers
 * `changed` and is left for the next read. All stamps on the tab go in one
 * write, so a first sync of many rows costs three calls. The ID is written as
 * typed (RAW), so Sheets never turns it into a number. Answers one result per stamp.
 */
export async function stampIds(
	workbookId: string,
	tab: string,
	stamps: Stamp[],
	opts: SheetOptions = {}
): Promise<WriteResult[]> {
	if (stamps.length === 0) return [];
	const g = session(opts);
	const sheet = encodeURIComponent(workbookId);
	try {
		const headers = await readHeaders(g, sheet, tab);
		const idCol = columnOf(headers, ID_HEADER, tab);
		if (idCol < 0) return stamps.map(() => ({ ok: false, why: 'no-column' }));
		idColumnCache.set(`${sheet}\0${tab}`, idCol);
		const body = await g.get(
			`${API}/${sheet}/values/${encodeURIComponent(quoteTab(tab))}?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER`
		);
		const grid = (body.values ?? []) as unknown[][];
		const results: WriteResult[] = stamps.map(({ row, read, replace }) => {
			const now = grid[row - 1] ?? [];
			const width = Math.max(now.length, read.length);
			for (let c = 0; c < width; c++) {
				if (text(now[c]) !== text(read[c])) return { ok: false, why: 'changed' };
			}
			return text(now[idCol]) === '' || (replace !== undefined && text(now[idCol]) === replace) ? { ok: true } : { ok: false, why: 'changed' };
		});
		const data = stamps
			.filter((_, i) => results[i].ok)
			.map(({ row, id }) => ({ range: `${quoteTab(tab)}!${columnLetter(idCol)}${row}`, values: [[id]] }));
		if (data.length > 0) await g.post(`${API}/${sheet}/values:batchUpdate`, { valueInputOption: 'RAW', data });
		return results;
	} catch (error) {
		if (error instanceof Failure) return stamps.map(() => ({ ok: false, why: error.why }));
		throw error;
	}
}

/**
 * Row keys on the `Email templates` tab that the app is allowed to write:
 * strictly `<key> subject` and `<key> email` for keys known to `EMAILS`.
 * Mode rows, `from address`, `Test draft`, `Send Email Blast`, and every other
 * row or column are refused unconditionally.
 */
export const ALLOWED_EMAIL_TEMPLATE_KEYS: ReadonlySet<string> = new Set(
	Object.keys(EMAILS).flatMap((k) => [`${k} subject`, `${k} email`])
);

export function isAllowedEmailTemplateKey(rowKey: string): boolean {
	return ALLOWED_EMAIL_TEMPLATE_KEYS.has(norm(rowKey));
}

const EMAIL_WORDS_COL = 2; // Column C on `Email templates` (`readEmailTemplates` reads column C only).

const templateCellText = (v: unknown): string =>
	String(v ?? '')
		.replace(/\r/g, '')
		.split('\n')
		.map((l) => l.trimEnd())
		.join('\n');

/**
 * Writes subject/body cells on the `Email templates` tab, finding each row by
 * its exact key in column A and writing only column C (never preview, check,
 * mode, `from address`, `Test draft`, or `Send Email Blast`).
 *
 * Refuses and writes nothing if:
 * - `tab` is not `Email templates`,
 * - any target key is not an allowed `<known key> subject` or `<known key> email`,
 * - any target key lacks an expected previous value in `opts.expect`,
 * - any target key appears zero times (`no-row`) or more than once (`duplicate`),
 * - any target column C cell holds a formula (`formula`),
 * - any target column C cell no longer matches `opts.expect` (`changed`).
 */
export async function writeKeyedCells(
	workbookId: string,
	tab: string,
	cells: Cells,
	opts: SheetOptions & { expect?: Cells; retried?: boolean } = {}
): Promise<WriteResult> {
	if (norm(tab) !== norm(EMAIL_TEMPLATES.name)) return { ok: false, why: 'refused' };
	const entries = Object.entries(cells);
	if (entries.length === 0) return { ok: false, why: 'refused' };
	const expect = opts.expect;
	if (!expect) return { ok: false, why: 'refused' };

	for (const [key] of entries) {
		if (!isAllowedEmailTemplateKey(key)) return { ok: false, why: 'refused' };
		if (!(key in expect)) return { ok: false, why: 'refused' };
	}

	const g = session(opts);
	const sheet = encodeURIComponent(workbookId);
	return finish(async () => {
		const range = `${quoteTab(EMAIL_TEMPLATES.name)}!A:C`;
		const body = await g.get(`${API}/${sheet}/values/${encodeURIComponent(range)}?valueRenderOption=FORMULA`);
		const grid = (body.values ?? []) as unknown[][];

		const targets: { key: string; rowNumber: number; current: unknown; desired: string; expected: string }[] = [];
		for (const [key, desired] of entries) {
			const wantKey = norm(key);
			const matches = grid.flatMap((row, i) => (norm(String(row?.[0] ?? '')) === wantKey ? [i] : []));
			if (matches.length === 0) return { ok: false, why: 'no-row' };
			if (matches.length > 1) return { ok: false, why: 'duplicate' };
			const rowIdx = matches[0];
			const current = grid[rowIdx]?.[EMAIL_WORDS_COL];
			if (isFormula(current)) return { ok: false, why: 'formula', row: rowIdx + 1 };
			targets.push({ key, rowNumber: rowIdx + 1, current, desired, expected: expect[key] });
		}

		if (opts.retried && targets.every((t) => templateCellText(t.current) === templateCellText(t.desired))) {
			return { ok: true };
		}

		const changed = targets.find((t) => templateCellText(t.current) !== templateCellText(t.expected));
		if (changed) {
			return { ok: false, why: 'changed', row: changed.rowNumber, inPlace: true };
		}

		await g.post(`${API}/${sheet}/values:batchUpdate`, {
			valueInputOption: 'RAW',
			data: targets.map((t) => ({
				range: `${quoteTab(EMAIL_TEMPLATES.name)}!${columnLetter(EMAIL_WORDS_COL)}${t.rowNumber}`,
				values: [[t.desired]]
			}))
		});
		return { ok: true };
	});
}

/** Drive's `modifiedTime` for the workbook, or null when it cannot be read. Asks for the Drive metadata scope only. */
export async function workbookChangedAt(
	workbookId: string,
	opts: SheetOptions = {}
): Promise<string | null> {
	const g = session({ ...opts, token: opts.token ?? changeCheckToken });
	try {
		const body = await g.get(
			`${DRIVE}/${encodeURIComponent(workbookId)}?fields=modifiedTime&supportsAllDrives=true`
		);
		return typeof body.modifiedTime === 'string' ? body.modifiedTime : null;
	} catch (error) {
		if (error instanceof Failure) return null;
		throw error;
	}
}
