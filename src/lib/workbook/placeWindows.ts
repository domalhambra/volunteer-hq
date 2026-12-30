import { weekday } from '../schedule/dates';
import { USUAL_DAY_TOKENS, type UsualDay } from '../schedule/usualDays';
import { shiftEnd } from './cells';
import { norm } from './keys';

/**
 * One Places row's days and times, and its two ticks. A place can have several
 * rows, one per set of days and times, each with its own Info is in Order and
 * Priority boxes. Kept for every row, also the ones `parsePlaces` lists as
 * `same-name-twice`.
 */
export type PlaceWindow = {
	name: string;
	/** Days (locations). Empty on an event's row. */
	days: UsualDay[];
	/** Date (events), on a row that goes by its date. */
	date: string | null;
	start: string | null;
	end: string | null;
	/** Info is in Order is ticked, and Status is not Suggested or Done. */
	offered: boolean;
	/** Priority is ticked. */
	priority: boolean;
};

type When = { date: string; start: string; end: string };

/**
 * Whether a tick (`offered` or `priority`) is on for a shift, by the Places row
 * it belongs to. Null when the place has one row, or its rows agree: the
 * place's own tick then decides.
 *
 * The row is the one whose day and times the shift fits, as Display Shifts has
 * it. Failing that, one it overlaps, so a shift made before the times changed
 * still follows its row. Failing that, the place is on while any row is, the
 * rule the workbook's Home and Needs Attention use. Where several rows match,
 * one ticked row is enough.
 */
export function tickByRow(windows: readonly PlaceWindow[], tick: 'offered' | 'priority', name: string, shift: When): boolean | null {
	const rows = windows.filter((w) => norm(w.name) === norm(name));
	if (rows.every((w) => w[tick] === rows[0][tick])) return null;
	const day = USUAL_DAY_TOKENS[weekday(shift.date) - 1];
	const end = shiftEnd(shift.start, shift.end);
	const thatDay = rows.filter((w) => w.start && w.end && (w.date === shift.date || w.days.includes(day)));
	const fits = thatDay.filter((w) => shift.start >= w.start! && end <= w.end!);
	const overlaps = thatDay.filter((w) => shift.start < w.end! && end > w.start!);
	const theirs = [fits, overlaps, rows].find((found) => found.length > 0)!;
	return theirs.some((w) => w[tick]);
}
