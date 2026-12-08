import { TABS, type Grid } from '../shape';
import { readTab, type Columns, type RowBase } from './common';

export type LocationRow = RowBase & {
	name: string;
	area: string | null;
	quadrant: string | null;
	days: string | null;
	peopleWanted: number | null;
	address: string | null;
	/** Places' Send volunteers is ticked: the place is offered for booking. The old Locations tab offers every place. */
	sendVolunteers: boolean;
	priority: boolean;
};

/** A row with no name is a no-name problem and is not placed: a place is found by its name. */
export function parseLocations(grid: Grid, columns: Columns) {
	const tab = TABS.locations;
	return readTab<LocationRow>(tab.name, grid, tab.headerRow, columns, (r) => {
		const name = r.text('Location');
		if (!name) {
			r.problem('no-name', 'Location');
			return null;
		}
		return {
			...r.base(),
			name,
			area: r.text('Area'),
			quadrant: r.text('Quadrant'),
			days: r.text('Days'),
			peopleWanted: r.number('People wanted per shift'),
			address: r.text('Address'),
			sendVolunteers: true,
			priority: false
		};
	});
}
