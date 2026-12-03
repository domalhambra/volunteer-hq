import { TABS, type Grid } from '../shape';
import { readTab, type Columns, type RowBase } from './common';

export type AvailabilityRow = RowBase & {
	name: string | null;
	weekOf: string;
	mon: boolean | null;
	tue: boolean | null;
	wed: boolean | null;
	thu: boolean | null;
	fri: boolean | null;
	sat: boolean | null;
	sun: boolean | null;
	timesTheyCanDo: string | null;
	areasTheydGoTo: string | null;
	/** A text date is a problem and this is null; the row is still placed. */
	askedOn: string | null;
	placedThatWeek: number | null;
	notes: string | null;
};

export function parseAvailability(grid: Grid, columns: Columns) {
	const tab = TABS.availability;
	return readTab<AvailabilityRow>(tab.name, grid, tab.headerRow, columns, (r) => {
		const weekOf = r.requiredDate('Week of (Monday)');
		const askedOn = r.softDate('Asked on');
		if (!weekOf) return null;
		return {
			...r.base(),
			name: r.text('Name'),
			weekOf,
			mon: r.yes('Mon'),
			tue: r.yes('Tue'),
			wed: r.yes('Wed'),
			thu: r.yes('Thu'),
			fri: r.yes('Fri'),
			sat: r.yes('Sat'),
			sun: r.yes('Sun'),
			timesTheyCanDo: r.text('Times they can do'),
			areasTheydGoTo: r.text("Areas they'd go to"),
			askedOn,
			placedThatWeek: r.number('Placed that week'),
			notes: r.text('Notes')
		};
	});
}
