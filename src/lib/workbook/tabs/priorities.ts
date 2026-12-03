import { TABS, type Grid } from '../shape';
import { readTab, type Columns, type RowBase } from './common';

export type PriorityRow = RowBase & {
	weekOf: string;
	placeOrEvent1: string | null;
	placeOrEvent2: string | null;
	placeOrEvent3: string | null;
	placeOrEvent4: string | null;
	notes: string | null;
};

/** Rows are read below header row 4. */
export function parsePriorities(grid: Grid, columns: Columns) {
	const tab = TABS.priorities;
	return readTab<PriorityRow>(tab.name, grid, tab.headerRow, columns, (r) => {
		const weekOf = r.requiredDate('Week of (Monday)');
		if (!weekOf) return null;
		return {
			...r.base(),
			weekOf,
			placeOrEvent1: r.text('Place or event 1'),
			placeOrEvent2: r.text('Place or event 2'),
			placeOrEvent3: r.text('Place or event 3'),
			placeOrEvent4: r.text('Place or event 4'),
			notes: r.text('Notes')
		};
	});
}
