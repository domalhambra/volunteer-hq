import type { Cell } from './shape';

export const isBlank = (cell: Cell | undefined) =>
	cell === null || cell === undefined || (typeof cell === 'string' && cell.trim() === '');

/** The error codes Sheets returns for a formula that fails, such as `#N/A`. */
export const ERROR_CODES = ['#N/A', '#REF!', '#VALUE!', '#DIV/0!', '#NAME?', '#NUM!', '#NULL!', '#ERROR!', '#SPILL!'];

/**
 * A cell that holds a formula's error value, not something a person typed: an
 * error code alone, or the code, whitespace and Google's explanation, as the
 * Sheets API returns it (`#N/A No matches are found in FILTER evaluation.`).
 */
export const isErrorValue = (cell: Cell | undefined) => {
	if (typeof cell !== 'string') return false;
	const text = cell.trim();
	return ERROR_CODES.some((code) => text === code || (text.startsWith(code) && /\s/.test(text[code.length])));
};

/**
 * True when the row holds nothing a person typed in the columns that count: each
 * of those cells is null, empty, only spaces, a checkbox (ticked or not), or a
 * formula's error value. A checkbox alone is not a row: the workbook fills them
 * down the whole tab. An error value alone is not a row either: an ARRAYFORMULA
 * with nothing to show leaves `#N/A` in its first cell.
 */
export const isBlankRow = (row: Cell[], counted: readonly number[]) =>
	counted.every((i) => isBlank(row[i]) || typeof row[i] === 'boolean' || isErrorValue(row[i]));

/** Trimmed text, or null when the cell is blank. Numbers and booleans become their text. */
export function parseText(cell: Cell | undefined): string | null {
	if (isBlank(cell)) return null;
	return String(cell).trim();
}

/** A number as is, a numeric string as a number, anything else null. */
export function parseNumber(cell: Cell | undefined): number | null {
	if (typeof cell === 'number') return Number.isFinite(cell) ? cell : null;
	if (typeof cell === 'string' && /^\s*-?\d+(\.\d+)?\s*$/.test(cell)) return Number(cell);
	return null;
}

const SERIAL_ZERO = Date.UTC(1899, 11, 30);
const DAY = 86_400_000;

/** The serial for 9999-12-31, the last date Sheets can show. */
export const LAST_SERIAL = 2_958_465;

export type DateResult =
	| { ok: true; iso: string }
	| { ok: false; kind: 'date-as-text' | 'date-unreadable' | 'blank' };

/**
 * A true date arrives as a serial number (days since 1899-12-30), read with UTC
 * arithmetic so no local time zone shifts it. A fraction is a time of day and is
 * dropped. A typed-in date arrives as text and is never guessed at. A number
 * outside 1 to 9999-12-31 is `date-unreadable`: no date can be made from it.
 */
export function parseDate(cell: Cell | undefined): DateResult {
	if (isBlank(cell)) return { ok: false, kind: 'blank' };
	if (typeof cell !== 'number') return { ok: false, kind: 'date-as-text' };
	if (!Number.isFinite(cell) || cell < 1 || Math.floor(cell) > LAST_SERIAL)
		return { ok: false, kind: 'date-unreadable' };
	const iso = new Date(SERIAL_ZERO + Math.floor(cell) * DAY).toISOString().slice(0, 10);
	return { ok: true, iso };
}

function validIsoDate(year: number, month: number, day: number): string | null {
	if (year < 1000 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31) return null;
	const probe = new Date(Date.UTC(year, month - 1, day));
	if (probe.getUTCFullYear() !== year || probe.getUTCMonth() !== month - 1 || probe.getUTCDate() !== day)
		return null;
	return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Unambiguous full-year text dates (`YYYY-MM-DD` or US `M/D/YYYY`) as ISO, or
 * null for ambiguous or invalid strings such as `'12/4'`.
 */
export function parseFullYearTextDate(cell: Cell | undefined): string | null {
	if (typeof cell !== 'string') return null;
	const text = cell.trim();
	const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
	if (iso) return validIsoDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
	const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
	if (us) return validIsoDate(Number(us[3]), Number(us[1]), Number(us[2]));
	return null;
}

export type TimeResult =
	| { ok: true; start: string; end: string }
	| { ok: false; kind: 'time-unreadable' | 'blank' };

const RANGE =
	/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*[-–—]\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i;

const minutes = (hour: number, minute: number, pm: boolean) =>
	((hour % 12) + (pm ? 12 : 0)) * 60 + minute;
const clock = (total: number) =>
	`${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;

const ONE_CLOCK = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/i;

/**
 * A Time cell that holds one clock time with am or pm, as the Shifts Time formula
 * shows when End is blank ("2pm", "9:45am"): the start, as HH:MM. Null for
 * anything else, a range included.
 */
export function parseStartOnly(cell: Cell | undefined): string | null {
	if (typeof cell !== 'string') return null;
	const m = ONE_CLOCK.exec(cell.trim());
	if (!m) return null;
	const [hour, minute] = [Number(m[1]), Number(m[2] ?? '0')];
	if (hour < 1 || hour > 12 || minute > 59) return null;
	return clock(minutes(hour, minute, m[3].toLowerCase() === 'pm'));
}

/**
 * A shift's end for overlaps and "has it ended": its End, or for a shift with a
 * Start and no End, one hour after the start (never past 23:59).
 */
export function shiftEnd(start: string, end: string | null | undefined): string {
	if (end) return end;
	const [h, m] = start.split(':').map(Number);
	return clock(Math.min(h * 60 + m + 60, 24 * 60 - 1));
}

/**
 * Reads "8–10am", "10am–12pm", "4:30-6pm", "10 am - 12 pm", and "9-5" with no am
 * or pm at all, read as daytime hours. When only the start has am or pm, the
 * range is unreadable. A start without one takes the end's half of the day,
 * unless that would put it after the end.
 *
 * Sheets turns a typed "9-5" into a date, September 5, so the cell arrives as a
 * whole date serial. That date is read back as the month and day typed: "9-5".
 * A date with a time of day is not typed hours.
 */
export function parseTimeRange(cell: Cell | undefined): TimeResult {
	if (isBlank(cell)) return { ok: false, kind: 'blank' };
	const bad: TimeResult = { ok: false, kind: 'time-unreadable' };
	if (typeof cell === 'number' && Number.isInteger(cell)) {
		const date = parseDate(cell);
		if (!date.ok) return bad;
		const [, month, day] = date.iso.split('-').map(Number);
		return parseTimeRange(`${month}-${day}`);
	}
	if (typeof cell !== 'string') return bad;
	const m = RANGE.exec(cell.trim());
	if (!m) return bad;
	const [startHour, startMin, endHour, endMin] = [m[1], m[2] ?? '0', m[4], m[5] ?? '0'].map(Number);
	if ([startHour, endHour].some((h) => h < 1 || h > 12) || [startMin, endMin].some((n) => n > 59))
		return bad;
	if (!m[3] && !m[6]) {
		// No am or pm at all, as in "9-5": daytime hours. 7 to 11 are morning,
		// 12 and 1 to 6 afternoon; an end before the start moves to the evening.
		const pm = (h: number) => h === 12 || h < 7;
		const start = minutes(startHour, startMin, pm(startHour));
		let end = minutes(endHour, endMin, pm(endHour));
		if (end <= start && endHour < 12) end += 12 * 60;
		if (end <= start || end > 24 * 60) return bad;
		return { ok: true, start: clock(start), end: clock(end) };
	}
	if (!m[6]) return bad;
	const endPm = m[6].toLowerCase() === 'pm';
	const end = minutes(endHour, endMin, endPm);
	let start: number;
	if (m[3]) {
		start = minutes(startHour, startMin, m[3].toLowerCase() === 'pm');
	} else {
		start = minutes(startHour, startMin, endPm);
		if (start > end) start = minutes(startHour, startMin, !endPm);
	}
	if (end <= start) return bad;
	return { ok: true, start: clock(start), end: clock(end) };
}

/**
 * Digits only. A leading 1 on an 11-digit number is dropped. `short` when fewer
 * than 10 digits remain. A phone that arrives as a number is read as its digits.
 */
export function parsePhone(cell: Cell | undefined): { digits: string; short: boolean } {
	let digits = isBlank(cell) ? '' : String(cell).replace(/\D/g, '');
	if (digits.length === 11 && digits.startsWith('1')) digits = digits.slice(1);
	return { digits, short: digits.length < 10 };
}

/** Y, Yes, TRUE, a tick or x are true; N, No, FALSE are false; anything else is null. */
export function parseYes(cell: Cell | undefined): boolean | null {
	if (typeof cell === 'boolean') return cell;
	if (typeof cell !== 'string') return null;
	const text = cell.trim().toLowerCase();
	if (['y', 'yes', 'true', '✓', '✔', 'x'].includes(text)) return true;
	if (['n', 'no', 'false'].includes(text)) return false;
	return null;
}

export type Status = 'pencilled' | 'booked' | 'confirmed' | 'moved' | 'cancelled';

const STATUSES: Record<string, Status> = {
	tentative: 'booked',
	'confirmed, sheets scheduled': 'confirmed',
	'confirmed with sheets': 'confirmed',
	// After the shift (2026-12-08): the spot was held, so both read as confirmed;
	// `parseAttendance` tells them apart.
	went: 'confirmed',
	'no-show': 'confirmed',
	'no show': 'confirmed',
	rescheduled: 'moved',
	moved: 'moved',
	cancelled: 'cancelled',
	canceled: 'cancelled'
};

/** A Status word as matched: lower case, spaces trimmed and squeezed, one space after a comma. */
export const statusKey = (text: string) => text.trim().toLowerCase().replace(/\s+/g, ' ').replace(/\s*,\s*/g, ', ');

/** A Status word, ignoring case and extra spaces: "Confirmed,  sheets scheduled" reads as "Confirmed, sheets scheduled". */
export function parseStatus(cell: Cell | undefined): Status | null {
	if (typeof cell !== 'string') return null;
	return STATUSES[statusKey(cell)] ?? null;
}

/** After-shift Status words: Went is "came", No-show (or "No show") is "no-show"; anything else null. */
export function parseAttendance(cell: Cell | undefined): 'came' | 'no-show' | null {
	if (typeof cell !== 'string') return null;
	const word = cell.trim().toLowerCase();
	if (word === 'went') return 'came';
	if (word === 'no-show' || word === 'no show') return 'no-show';
	return null;
}

/** The Shifts Spots cell: a number as is, or the n in text like "1 of 2". Otherwise null. */
export function parseSpots(cell: Cell | undefined): number | null {
	if (typeof cell === 'number') return Number.isFinite(cell) ? cell : null;
	if (typeof cell !== 'string') return null;
	const m = /of\s*(\d+)/i.exec(cell);
	return m ? Number(m[1]) : null;
}
