import { norm } from '../keys';
import { PRIORITY_HEADER, SEND_HEADER, STATUS_HEADER, TABS, type Grid } from '../shape';
import { readTab, type Columns } from './common';
import type { EventRow } from './events';
import type { LocationRow } from './locations';

/** A Places row, as the Locations row or the Events row it stands for. */
export type PlaceRow = { type: 'location'; row: LocationRow } | { type: 'event'; row: EventRow };

/**
 * Each row becomes a location or an event by its Type, in the same shape the
 * Locations and Events tabs give, so keys and records match either way.
 * A Type other than Location or Event is `unknown-type` and the row is not placed.
 * A Location with no name is `no-name`; an Event needs a date, as on Events.
 * Send volunteers is the on/off switch: ticked, the place or event is offered
 * for booking. An event from Places is never private, and its Status, crowd,
 * lead and Shifts placed are not read (the columns are leaving the workbook).
 * People wanted per shift is not read either: spots come from Shifts.
 * A Status of Suggested or Done turns the switch off: the place is not offered.
 */
/** Statuses that take a place off booking. Active and blank leave it on. */
const STATUS_OFF = ['suggested', 'done'];

export function parsePlaces(grid: Grid, columns: Columns) {
	const tab = TABS.places;
	return readTab<PlaceRow>(tab.name, grid, tab.headerRow, columns, (r) => {
		const type = norm(r.text('Type') ?? '');
		// Send volunteers ticked, and not Suggested or Done.
		const status = () => (r.has(STATUS_HEADER) ? norm(r.text(STATUS_HEADER) ?? '') : '');
		const offered = () => r.yes(SEND_HEADER) === true && !STATUS_OFF.includes(status());
		if (type === 'location') {
			const name = r.text('Name');
			if (!name) {
				r.problem('no-name', 'Name');
				return null;
			}
			return {
				type: 'location',
				row: {
					...r.base(),
					name,
					area: r.text('Area'),
					quadrant: r.text('Quadrant'),
					days: r.text('Days (locations)'),
					peopleWanted: null,
					address: r.text('Address'),
					sendVolunteers: offered(),
					priority: r.has(PRIORITY_HEADER) && r.yes(PRIORITY_HEADER) === true
				}
			};
		}
		if (type === 'event') {
			const date = r.requiredDate('Date (events)');
			const hours = r.time('Hours');
			if (!date) return null;
			return {
				type: 'event',
				row: {
					...r.base(),
					date,
					event: r.text('Name'),
					address: r.text('Address'),
					start: hours?.start ?? null,
					end: hours?.end ?? null,
					estCrowd: null,
					estDcResidents: null,
					whosGoing: null,
					status: null,
					notes: r.text('Notes'),
					shiftsPlaced: null,
					confidential: null,
					sendVolunteers: offered(),
					priority: r.has(PRIORITY_HEADER) && r.yes(PRIORITY_HEADER) === true
				}
			};
		}
		r.problem('unknown-type', 'Type');
		return null;
	});
}
