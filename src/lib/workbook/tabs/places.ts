import { readUsualDays, type UsualDay } from '../../schedule/usualDays';
import { isBlank, parseFullYearTextDate, parseStartOnly, parseTimeRange } from '../cells';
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
 *
 * The warnings match the workbook's Needs Attention tab, so the two lists agree
 * (2027-01-01). A place can have a row for each set of times: later rows with its
 * name are `repeats`, not a problem. Only rows with the same name, days, date and
 * times are `same-name-twice`. An event with no date is an idea, listed once its
 * send box is ticked. `eventDays` holds the Days beside each name: an event takes
 * a shift on one of them as well as on its date. Change a rule here and there together.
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

/** What makes two rows the same row twice: name, days, date and times. */
function copyKey(r: RowReader, name: string): string {
	const typed = (header: string) => norm(r.text(header) ?? '');
	const time = (header: string) => clockOf(r.cell(header)) ?? typed(header);
	const times = r.has(START_TIME_HEADER) && r.has(END_TIME_HEADER) ? [time(START_TIME_HEADER), time(END_TIME_HEADER)] : [typed('Hours')];
	const date = r.quietDate('Date (events)') ?? typed('Date (events)');
	return [norm(name), readUsualDays(r.text('Days (locations)')).join(), date, ...times].join('\n');
}

export function parsePlaces(grid: Grid, columns: Columns) {
	const tab = TABS.places;
	const windows: PlaceWindow[] = [];
	const copies = new Map<string, RowReader[]>();
	const eventDays = new Map<string, Set<UsualDay>>();
	const read = readTab<PlaceRow>(tab.name, grid, tab.headerRow, columns, (r) => {
		const type = norm(r.text('Type') ?? '');
		const named = r.text('Name');
		if (named) {
			copies.set(copyKey(r, named), [...(copies.get(copyKey(r, named)) ?? []), r]);
			const days = eventDays.get(norm(named)) ?? new Set<UsualDay>();
			for (const day of readUsualDays(r.text('Days (locations)'))) days.add(day);
			eventDays.set(norm(named), days);
		}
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
			const idea = isBlank(r.cell('Date (events)')) && r.yes(SEND_HEADER) !== true;
			const date = idea ? null : r.requiredDate('Date (events)');
			// Start time and End time when the tab has both and both read (2026-12-09, L-46); else Hours, as typed before.
			const start = r.has(START_TIME_HEADER) ? clockOf(r.cell(START_TIME_HEADER)) : null;
			const end = r.has(END_TIME_HEADER) ? clockOf(r.cell(END_TIME_HEADER)) : null;
			const hours = start && end && end > start ? { start, end } : r.has('Hours') ? r.time('Hours') : null;
			if (!date) return null;
			return {
				type: 'event',
				row: {
					...r.base(),
					date,
					event: named,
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
	for (const same of copies.values()) {
		if (same.length > 1) for (const r of same) r.problem('same-name-twice', 'Name');
	}

	// One record for each place, and for each event on each date. A dated row with a place's name is that place's.
	const placeNames = new Set(read.rows.flatMap((p) => (p.type === 'location' ? [norm(p.row.name)] : [])));
	const seen = new Set<string>();
	const rows: PlaceRow[] = [];
	const repeats: PlaceRow[] = [];
	for (const p of read.rows) {
		const name = norm((p.type === 'location' ? p.row.name : p.row.event) ?? '');
		if (p.type === 'event' && placeNames.has(name)) {
			repeats.push(p);
			continue;
		}
		const key = p.type === 'location' ? name : `${name}\n${p.row.date}`;
		(name && seen.has(key) ? repeats : rows).push(p);
		seen.add(key);
	}
	return { ...read, rows, repeats, windows, eventDays };
}
