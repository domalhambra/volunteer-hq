import { TABS, type Grid } from '../shape';
import { readTab, type Columns, type RowBase } from './common';

export type LocationRow = RowBase & {
	name: string | null;
	area: string | null;
	quadrant: string | null;
	days: string | null;
	peopleWanted: number | null;
};

export function parseLocations(grid: Grid, columns: Columns) {
	const tab = TABS.locations;
	return readTab<LocationRow>(tab.name, grid, tab.headerRow, columns, (r) => ({
		...r.base(),
		name: r.text('Location'),
		area: r.text('Area'),
		quadrant: r.text('Quadrant'),
		days: r.text('Days'),
		peopleWanted: r.number('People wanted per shift')
	}));
}
