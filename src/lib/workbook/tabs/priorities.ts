import { TABS, type Grid } from '../shape';
import { readTab, type Columns, type RowBase } from './common';

export type PriorityRow = RowBase & {
	weekOf: string;
	place: string | null;
	why: string | null;
};

/** One row per place per week, read below header row 4. */
export function parsePriorities(grid: Grid, columns: Columns) {
	const tab = TABS.priorities;
	return readTab<PriorityRow>(tab.name, grid, tab.headerRow, columns, (r) => {
		const weekOf = r.weekOf('Week of (Monday)');
		if (!weekOf) return null;
		return {
			...r.base(),
			weekOf,
			place: r.text('Place'),
			why: r.text('Why (note for Dennis)')
		};
	});
}
