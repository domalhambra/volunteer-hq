import { readUsualDays } from '../../schedule/usualDays';
import { parseFullYearTextDate, parseStartOnly, parseTimeRange } from '../cells';
import { norm } from '../keys';
import type { PlaceWindow } from '../placeWindows';
import { END_TIME_HEADER, PRIORITY_HEADER, SEND_HEADER, START_TIME_HEADER, STATUS_HEADER, TABS, type Cell, type Grid } from '../shape';
import { readTab, type Columns, type RowReader } from './common';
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
 * `windows` holds every named row's days, times and two ticks, repeated names too:
 * each shift follows the row it belongs to (`tickByRow`).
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

/** A row's days and times for `tickByRow`. Lists no problem: the row's own read does that. */
function windowOf(r: RowReader, type: 'location' | 'event', offered: boolean, priority: boolean): PlaceWindow | null {
	const name = r.text('Name');
	if (!name) return null;
	const start = r.has(START_TIME_HEADER) ? clockOf(r.cell(START_TIME_HEADER)) : null;
	const end = r.has(END_TIME_HEADER) ? clockOf(r.cell(END_TIME_HEADER)) : null;
	const hours = parseTimeRange(r.cell('Hours'));
	const times = start && end && end > start ? { start, end } : hours.ok ? { start: hours.start, end: hours.end } : null;
	const days = type === 'location' ? readUsualDays(r.text('Days (locations)')) : [];
	// A Location with no days goes by its date, as Display Shifts has it.
	const date = days.length ? null : r.quietDate('Date (events)') ?? parseFullYearTextDate(r.cell('Date (events)'));
	return { name, days, date, start: times?.start ?? null, end: times?.end ?? null, offered, priority };
}

export function parsePlaces(grid: Grid, columns: Columns) {
	const tab = TABS.places;
	const seenNames = new Set<string>();
	const windows: PlaceWindow[] = [];
	const read = readTab<PlaceRow>(tab.name, grid, tab.headerRow, columns, (r) => {
		const type = norm(r.text('Type') ?? '');
		// Send volunteers ticked, and not Suggested or Done.
		const status = () => (r.has(STATUS_HEADER) ? norm(r.text(STATUS_HEADER) ?? '') : '');
		const offered = () => r.yes(SEND_HEADER) === true && !STATUS_OFF.includes(status());
		const priority = () => r.has(PRIORITY_HEADER) && r.yes(PRIORITY_HEADER) === true;
		if (type === 'location' || type === 'event') {
			const window = windowOf(r, type, offered(), priority());
			if (window) windows.push(window);
		}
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
					priority: priority()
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
					area: r.text('Area'),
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
					priority: priority()
				}
			};
		}
		r.problem('unknown-type', 'Type');
		return null;
	});
	return { ...read, windows };
}
