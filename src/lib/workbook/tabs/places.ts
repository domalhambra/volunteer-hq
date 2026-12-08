import { isErrorValue } from '../cells';
import { norm } from '../keys';
import { PRIORITY_HEADER, TABS, type Grid } from '../shape';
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
 * An event's status is "Status now (automatic)", which already applies a
 * typed override; the typed "Status (type to override)" column is never read.
 */
export function parsePlaces(grid: Grid, columns: Columns) {
	const tab = TABS.places;
	return readTab<PlaceRow>(tab.name, grid, tab.headerRow, columns, (r) => {
		const type = norm(r.text('Type') ?? '');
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
					peopleWanted: r.number('People wanted per shift'),
					address: r.text('Address'),
					priority: r.has(PRIORITY_HEADER) && r.yes(PRIORITY_HEADER) === true
				}
			};
		}
		if (type === 'event') {
			const date = r.requiredDate('Date (events)');
			const hours = r.time('Hours');
			if (!date) return null;
			const status = r.cell('Status now (automatic)');
			return {
				type: 'event',
				row: {
					...r.base(),
					date,
					event: r.text('Name'),
					address: r.text('Address'),
					start: hours?.start ?? null,
					end: hours?.end ?? null,
					estCrowd: r.number('Est. crowd'),
					estDcResidents: r.number('Est. DC residents'),
					whosGoing: r.text("Who's going (lead)"),
					// A formula's error value is no status.
					status: isErrorValue(status) ? null : r.text('Status now (automatic)'),
					notes: r.text('Notes'),
					shiftsPlaced: r.number('Shifts placed'),
					confidential: r.yes('Confidential'),
					priority: r.has(PRIORITY_HEADER) && r.yes(PRIORITY_HEADER) === true
				}
			};
		}
		r.problem('unknown-type', 'Type');
		return null;
	});
}
