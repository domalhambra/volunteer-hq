import { TABS, type Grid } from '../shape';
import { readTab, type Columns, type RowBase } from './common';

export type EventRow = RowBase & {
	date: string;
	event: string | null;
	address: string | null;
	/** Places' Area: its ward. Null on the old Events tab, which has none. */
	area: string | null;
	/** From Hours; null when blank or unreadable. */
	start: string | null;
	end: string | null;
	estCrowd: number | null;
	estDcResidents: number | null;
	whosGoing: string | null;
	/** The Status cell as typed, trimmed: Going, Maybe, Confirmed or anything else. */
	status: string | null;
	notes: string | null;
	shiftsPlaced: number | null;
	confidential: boolean | null;
	/** Places' Send volunteers, ticked or not. Null on the old Events tab, which has none: its Status decides. */
	sendVolunteers: boolean | null;
	priority: boolean;
};

/** A text date is a problem and the event is not placed. An unreadable Hours cell is a problem and the event is placed. */
export function parseEvents(grid: Grid, columns: Columns) {
	const tab = TABS.events;
	return readTab<EventRow>(tab.name, grid, tab.headerRow, columns, (r) => {
		const date = r.requiredDate('Date');
		const hours = r.time('Hours');
		if (!date) return null;
		return {
			...r.base(),
			date,
			event: r.text('Event'),
			address: r.text('Address'),
			area: null,
			start: hours?.start ?? null,
			end: hours?.end ?? null,
			estCrowd: r.number('Est. crowd'),
			estDcResidents: r.number('Est. DC residents'),
			whosGoing: r.text("Who's going (lead)"),
			status: r.text('Status'),
			notes: r.text('Notes'),
			shiftsPlaced: r.number('Shifts placed'),
			confidential: r.yes('Confidential'),
			sendVolunteers: null,
			priority: false
		};
	});
}
