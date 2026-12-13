import { parseStartOnly } from '../cells';
import { norm } from '../keys';
import { END_TIME_HEADER, PRIORITY_HEADER, SEND_HEADER, START_TIME_HEADER, STATUS_HEADER, TABS, type Cell, type Grid } from '../shape';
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
/**
 * One Start time or End time cell as HH:MM: a dropdown word ("10:00 AM") or a
 * time of day as Sheets sends it (a fraction of a day). Null otherwise.
 */
export function clockOf(cell: Cell | undefined): string | null {
	if (typeof cell === 'number' && cell >= 0 && cell < 1) {
		const total = Math.round(cell * 24 * 60);
		return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
	}
	return parseStartOnly(cell);
}

/** Statuses that take a place off booking. Active and blank leave it on. */
const STATUS_OFF = ['suggested', 'done'];

export function parsePlaces(grid: Grid, columns: Columns) {
	const tab = TABS.places;
	const seenNames = new Set<string>();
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
			const key = norm(name);
			if (seenNames.has(key)) {
				r.problem('same-name-twice', 'Name');
				return null;
			}
			seenNames.add(key);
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
			// Start time and End time when the tab has both and both read (2026-12-09, L-46); else Hours, as typed before.
			const start = r.has(START_TIME_HEADER) ? clockOf(r.cell(START_TIME_HEADER)) : null;
			const end = r.has(END_TIME_HEADER) ? clockOf(r.cell(END_TIME_HEADER)) : null;
			const hours = start && end && end > start ? { start, end } : r.has('Hours') ? r.time('Hours') : null;
			if (!date) return null;
			const eventName = r.text('Name');
			if (eventName) {
				const key = norm(eventName);
				if (seenNames.has(key)) {
					r.problem('same-name-twice', 'Name');
					return null;
				}
				seenNames.add(key);
			}
			return {
				type: 'event',
				row: {
					...r.base(),
					date,
					event: eventName,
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
