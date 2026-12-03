import { TABS, type Cell, type Workbook } from '../../src/lib/workbook/shape';

export const SHEET_ID = 'sheet-id-made-up-0123456789abcdef';

export type Call = { url: string; init?: RequestInit };

/** A fake Google: answers the titles call and the batchGet call from a workbook. */
export function fakeGoogle(workbook: Workbook, calls: Call[] = []): typeof fetch {
	return (async (input: string | URL | Request, init?: RequestInit) => {
		const url = String(input);
		calls.push({ url, init });
		if (url.includes('values:batchGet')) {
			const ranges = new URL(url).searchParams.getAll('ranges');
			const valueRanges = ranges.map((range) => {
				const name = range.slice(1, -1).replaceAll("''", "'");
				return { range, values: workbook[name] };
			});
			return Response.json({ valueRanges });
		}
		return Response.json({
			sheets: Object.keys(workbook).map((title) => ({ properties: { title } }))
		});
	}) as typeof fetch;
}

/** A fake Google that answers every call with one status and a body that holds a cell value. */
export const failingGoogle = (status: number, leak: string): typeof fetch =>
	(async () => new Response(JSON.stringify({ error: { message: leak } }), { status })) as typeof fetch;

/** Every string data cell of at least 5 characters: made-up values that must never be logged. Header rows are not values. */
export function cellValues(workbook: Workbook): string[] {
	const found = new Set<string>();
	const headerRows = new Map<string, number>(Object.values(TABS).map((t) => [t.name, t.headerRow]));
	for (const [tab, grid] of Object.entries(workbook)) {
		for (const row of grid.slice(headerRows.get(tab) ?? 0)) {
			for (const cell of row as Cell[]) {
				if (typeof cell === 'string' && cell.trim().length >= 5) found.add(cell.trim());
			}
		}
	}
	return [...found];
}

export const token = async () => 'test-token';
