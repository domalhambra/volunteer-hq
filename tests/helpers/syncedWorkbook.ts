import { parseTimeRange } from '../../src/lib/workbook/cells';
import { clockCell } from '../../src/lib/server/sync/shiftCells';
import { type Cell, type Workbook } from '../../src/lib/workbook/shape';
import { makeWorkbook, SHIFTS_HEADERS, withSetupForms } from '../fixtures/workbook';
import type { Compute } from './fakeSheets';


/**
 * The made-up workbook in the live Shifts layout: Date, Start, End, then Time
 * and Spots as formulas on every row (filled down past the typed rows), an ID on
 * every typed row, and three open rows on Friday. People has the Setup form column,
 * on file for Avery, Blake and Casey.
 */
export function syncedWorkbook(): Workbook {
	const base = withSetupForms(makeWorkbook(), ['Avery Example', 'Blake Sample', 'Casey Placeholder']);
	const old = base['Shifts'];
	const oldHeaders = old[0] as string[];
	const rest = SHIFTS_HEADERS.filter((h) => !['Date', 'Time', 'Location', 'Spots'].includes(h));
	const headers = ['Date', 'Start', 'End', 'Time', 'Location', 'Spots', ...rest, 'ID'];
	const row = (r: Record<string, Cell>) => headers.map((h) => r[h] ?? null);
	const typed = old.slice(1).map((r, i) => {
		const was = Object.fromEntries(oldHeaders.map((h, c) => [h, r[c]]));
		const time = parseTimeRange(was.Time);
		if (!time.ok) throw new Error('fixture time');
		const of = /of\s*(\d+)/.exec(String(was.Spots ?? ''))?.[1];
		return row({ ...was, Start: clockCell(time.start), End: clockCell(time.end), Time: '=TIME', Spots: of ? `=SPOTS(${of})` : null, ID: `id${i + 2}` });
	});
	const blank = Array.from({ length: 20 }, () => row({ Time: '=TIME', Spots: '=SPOTS(1)' }));
	return {
		...base,
		Shifts: [
			headers,
			...typed,
			row({ Date: 45996, Start: '4pm', End: '6pm', Time: '=TIME', Location: 'Test Plaza', Spots: '=SPOTS(2)', ID: 'open1' }),
			row({ Date: 45996, Start: '4pm', End: '6pm', Time: '=TIME', Location: 'Test Plaza', Spots: '=SPOTS(2)', ID: 'open3' }),
			row({ Date: 45996, Start: '7am', End: '8am', Time: '=TIME', Location: 'Test Plaza', Spots: '=SPOTS(1)', ID: 'open2' }),
			...blank
		]
	};
}

/** The live formulas, as the fake works them out: Time joins Start and End; Spots counts the shift's people. */
export const syncedCompute: Compute = (_tab, formula, row, grid) => {
	const h = grid[0] as string[];
	const at = (r: Cell[], name: string) => String(r[h.indexOf(name)] ?? '');
	if (formula === '=TIME') return at(row, 'Start') && at(row, 'End') ? `${at(row, 'Start')}–${at(row, 'End')}` : '';
	const of = /=SPOTS\((\d+)\)/.exec(formula)![1];
	if (!at(row, 'Date')) return '';
	const same = (r: Cell[]) => ['Date', 'Start', 'End', 'Location'].every((k) => at(r, k) === at(row, k));
	const people = grid.slice(1).filter((r) => same(r) && at(r, 'Volunteer') && !['Cancelled', 'Moved'].includes(at(r, 'Status'))).length;
	return `${people} of ${of}`;
};
