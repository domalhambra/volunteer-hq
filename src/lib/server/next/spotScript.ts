/**
 * When the spreadsheet's own script adds open shifts, so a save promises only what will happen.
 *
 * The three values are the script's (`apps-script/spots/Core.js`): the last day it adds
 * shifts for, the days it skips, and how far ahead it looks. The script lives in the
 * workbook and the app cannot ask it, so they are repeated and `tests/next/spotScript.test.ts`
 * fails when the two differ.
 */
import { addDays, weekday } from '../../schedule/dates';
import { joinNames, shortDayWords } from './words';

export const SPOTS_LAST_DAY = '2027-01-03';
export const SPOTS_SKIPPED_DAYS: readonly string[] = ['2026-12-25', '2027-01-01'];
export const SPOTS_DAYS_AHEAD = 14;

/** One set of times: weekly days (1 Monday to 7 Sunday), or one date. */
export type ShiftLine = { weekdays: readonly number[]; date: string | null };

/** The sentence after a save that asked the script for shifts. `deadline`: the campaign's last day on Home. */
export function addsWords(name: string, today: string, lines: readonly ShiftLine[], deadline: string | null): string {
	const last = deadline && deadline < SPOTS_LAST_DAY ? deadline : SPOTS_LAST_DAY;
	const timed = lines.filter((l) => l.date || l.weekdays.length > 0);
	if (timed.length === 0) return ` ${name} has no days set, so the spreadsheet adds no shifts.`;

	const days: string[] = [];
	for (let n = 1, d = addDays(today, 1); n <= SPOTS_DAYS_AHEAD && d <= last; n++, d = addDays(d, 1)) days.push(d);
	const on = (d: string) => timed.some((l) => (l.date ? l.date === d : l.weekdays.includes(weekday(d))));
	const wanted = days.filter(on);
	if (wanted.some((d) => !SPOTS_SKIPPED_DAYS.includes(d))) return ' The spreadsheet adds the open shifts within about five minutes.';
	if (wanted.length > 0) {
		return ` The spreadsheet skips ${joinNames(wanted.map(shortDayWords))}, so the spreadsheet adds no shifts for ${name}. Use Add Shifts to add one.`;
	}

	const oneOff = timed.map((l) => l.date).filter((d): d is string => d !== null && d > today && d <= last);
	if (oneOff.length > 0) {
		return ` The spreadsheet adds shifts only for the next two weeks, and ${shortDayWords(oneOff[0])} is later. Use Add Shifts to add shifts at ${name} now.`;
	}
	return ` The last day for new shifts in the spreadsheet is ${shortDayWords(last)}, so the spreadsheet adds no shifts for ${name}.`;
}
