import { appendRow, checkRow, writeRow } from '../../src/lib/server/sync/sheets';
import type { Cell, Workbook } from '../../src/lib/workbook/shape';
import { token } from '../mirror/google';

const colIndex = (l: string) => [...l].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
const SERIAL_ZERO = Date.UTC(1899, 11, 30);

/**
 * What Sheets stores for a value typed in (USER_ENTERED): a number as a number,
 * an ISO date as its date serial, a clock time such as `7:30pm` as a time (the
 * fraction of a day), anything else as text. A RAW write stores the text as is.
 */
export function asTyped(v: string): Cell {
	// A leading apostrophe means plain text, and Sheets drops it (checked on New Look, 2027-01-01).
	if (typeof v === 'string' && v.startsWith("'")) return v.slice(1);
	if (/^\d+(\.\d+)?$/.test(v)) return Number(v);
	if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return (Date.parse(`${v}T00:00:00Z`) - SERIAL_ZERO) / 86_400_000;
	const clock = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/i.exec(v.trim());
	if (clock) return (((Number(clock[1]) % 12) + (clock[3].toLowerCase() === 'pm' ? 12 : 0)) * 60 + Number(clock[2] ?? 0)) / 1440;
	return v;
}

/**
 * Works out a formula cell: given the tab, the formula text, the cell's row and
 * the whole tab, answers the value Sheets would show. Formulas are stored as
 * text starting with `=` and are answered as such only to a FORMULA read.
 */
export type Compute = (tab: string, formula: string, row: Cell[], grid: Cell[][]) => Cell;

const isFormula = (c: Cell | undefined) => typeof c === 'string' && c.startsWith('=');

/** A fake Google Sheets that holds a made-up workbook, answers the reader, and applies the writer's calls to it. */
export function sheetsHolding(wb: Workbook, compute: Compute = () => '') {
	const grid = (tab: string) => (wb[tab] ??= []);
	const shown = (tab: string, asFormulas: boolean) => (row: Cell[]) =>
		asFormulas ? row : row.map((c) => (isFormula(c) ? compute(tab, c as string, row, grid(tab)) : c));
	const read = (range: string, asFormulas: boolean) => {
		const m = /^'((?:[^']|'')*)'(?:!(.*))?$/.exec(range)!;
		const tab = m[1].replaceAll("''", "'");
		const g = grid(tab).map(shown(tab, asFormulas));
		const r = m[2];
		if (r === undefined) return { range, values: g };
		if (/^\d+:\d+$/.test(r)) return { range, values: [g[Number(r.split(':')[0]) - 1] ?? []] };
		if (/^([A-Z]+):\1$/.test(r)) {
			const c = colIndex(r.split(':')[0]);
			return { range, values: g.map((row) => (row[c] === undefined || row[c] === null || row[c] === '' ? [] : [row[c]])) };
		}
		const [, col, row] = /^([A-Z]+)(\d+)$/.exec(r)!;
		const v = (g[Number(row) - 1] ?? [])[colIndex(col)];
		return { range, values: v === undefined || v === null || v === '' ? [] : [[v]] };
	};
	/** Every cell the writer wrote over a formula: must stay empty. */
	const overwritten: string[] = [];
	const fetchFn = (async (input: string | URL | Request, init?: RequestInit) => {
		const url = String(input);
		const asFormulas = new URL(url).searchParams.get('valueRenderOption') === 'FORMULA';
		const body = init?.body ? JSON.parse(String(init.body)) : undefined;
		if (url.includes('values:batchGet')) return Response.json({ valueRanges: new URL(url).searchParams.getAll('ranges').map((r) => read(r, asFormulas)) });
		if (url.includes('values:batchUpdate')) {
			for (const d of body.data as { range: string; values: string[][] }[]) {
				const m = /^'((?:[^']|'')*)'!([A-Z]+)(\d+)$/.exec(d.range)!;
				const row = (grid(m[1].replaceAll("''", "'"))[Number(m[3]) - 1] ??= []);
				if (isFormula(row[colIndex(m[2])])) overwritten.push(d.range);
				row[colIndex(m[2])] = body.valueInputOption === 'RAW' ? d.values[0][0] : asTyped(d.values[0][0]);
			}
			return Response.json({});
		}
		if (url.includes(':append')) {
			const range = decodeURIComponent(url.split('/values/')[1].split(':append')[0]);
			const tab = /^'((?:[^']|'')*)'/.exec(range)![1].replaceAll("''", "'");
			grid(tab).push((body.values[0] as string[]).map(asTyped));
			return Response.json({});
		}
		if (url.includes('/values/')) return Response.json(read(decodeURIComponent(url.split('/values/')[1].split('?')[0]), asFormulas));
		return Response.json({ sheets: Object.keys(wb).map((title) => ({ properties: { title } })) });
	}) as typeof fetch;
	const writer = {
		writeRow: ((w, t, i, c, o = {}) => writeRow(w, t, i, c, { ...o, token, fetch: fetchFn })) as typeof writeRow,
		appendRow: ((w, t, i, c, o = {}) => appendRow(w, t, i, c, { ...o, token, fetch: fetchFn })) as typeof appendRow,
		checkRow: ((w, t, i, e, o = {}) => checkRow(w, t, i, e, { ...o, token, fetch: fetchFn })) as typeof checkRow
	};
	return { fetch: fetchFn, writer, wb, overwritten };
}

/** The workbook as the reader sees it: each formula cell replaced by its value. */
export function shown(wb: Workbook, compute: Compute): Workbook {
	return Object.fromEntries(
		Object.entries(wb).map(([tab, g]) => [tab, g.map((row) => row.map((c) => (isFormula(c) ? compute(tab, c as string, row, g) : c)))])
	) as Workbook;
}
