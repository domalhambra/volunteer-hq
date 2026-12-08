import { isBlank, parseDate, parseText } from '../cells';
import { norm } from '../keys';
import { PRIORITY_DATA, type Cell, type Grid } from '../shape';
import type { Problem } from './common';

export type PriorityStarRow = {
	row: number;
	place: string;
	date: string;
};

/**
 * Reads the Priority data tab (`Place`, `Date`). Every row is one starred spot
 * (★) for that place on that date only. A missing tab or missing Place/Date
 * header is not an error: it yields an empty list.
 */
export function readPriorityData(grid: Grid | undefined): { rows: PriorityStarRow[]; problems: Problem[] } {
	if (!grid) return { rows: [], problems: [] };
	const headerRow = (grid[PRIORITY_DATA.headerRow - 1] ?? []).map((cell: Cell | undefined) => norm(String(cell ?? '')));
	const placeCol = headerRow.indexOf(norm('Place'));
	const dateCol = headerRow.indexOf(norm('Date'));
	if (placeCol < 0 || dateCol < 0) return { rows: [], problems: [] };

	const rows: PriorityStarRow[] = [];
	const problems: Problem[] = [];
	for (let i = PRIORITY_DATA.headerRow; i < grid.length; i++) {
		const row = grid[i] ?? [];
		const placeCell = row[placeCol] ?? null;
		const dateCell = row[dateCol] ?? null;
		if (isBlank(placeCell) && isBlank(dateCell)) continue;
		const place = parseText(placeCell);
		if (!place) continue;
		const parsed = parseDate(dateCell);
		if (!parsed.ok) {
			if (parsed.kind !== 'blank') {
				problems.push({ tab: PRIORITY_DATA.name, row: i + 1, kind: parsed.kind, column: 'Date' });
			}
			continue;
		}
		rows.push({ row: i + 1, place, date: parsed.iso });
	}
	return { rows, problems };
}
