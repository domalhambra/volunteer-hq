import { shortWeekdayWords } from './dates';
import { USUAL_DAY_TOKENS, usualDaysCell } from './usualDays';
import { WARDS, wardOf } from './wards';
import { END_TIME_HEADER, START_TIME_HEADER, STATUS_HEADER } from '../workbook/shape';

/** Half-hour time dropdowns Places' Start time and End time use, from 7:00 AM onward. */
export const SUGGEST_TIMES: readonly string[] = Array.from({ length: (23 - 7 + 1) * 2 }, (_, i) => {
	const total = 7 * 60 + i * 30;
	const h24 = Math.floor(total / 60);
	const m = total % 60;
	const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
	return `${h12}:${String(m).padStart(2, '0')} ${h24 < 12 ? 'AM' : 'PM'}`;
});

export type SuggestKind = 'location' | 'event';

export type SuggestPlaceInput = {
	name: string;
	kind: SuggestKind;
	address?: string | null;
	ward?: string | null;
	days?: readonly string[];
	eventDate?: string | null;
	goDate: string;
	from?: string | null;
	to?: string | null;
	note?: string | null;
};

export const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(value: string | null | undefined): value is string {
	if (!value || !ISO_DATE_RE.test(value)) return false;
	const d = new Date(`${value}T00:00:00Z`);
	return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** Minutes since midnight for a dropdown time in `SUGGEST_TIMES`, or null when not one of them. */
export function timeMinutes(label: string | null | undefined): number | null {
	if (!label) return null;
	const idx = SUGGEST_TIMES.indexOf(label);
	return idx < 0 ? null : 7 * 60 + idx * 30;
}

/** Short date in the Notes format ("Mon, Dec 14"). */
export function formatSuggestDate(iso: string): string {
	const d = new Date(`${iso}T00:00:00Z`);
	const md = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }).format(d);
	return `${shortWeekdayWords(iso)}, ${md}`;
}

/** Places' Ward string (`Ward 1`..`Ward 8`), or blank for `Not sure` / unrecognized values. */
export function suggestArea(ward: string | null | undefined): string {
	if (!ward || ward === 'Not sure') return '';
	const match = WARDS.find((w) => w === ward) ?? wardOf(ward);
	return match ?? '';
}

/** Adds ` (suggested)` when `typed` matches an existing Places name (trimmed, case ignored). */
export function resolveSuggestedName(typed: string, existingNames: readonly string[]): string {
	const clean = typed.trim();
	const target = clean.toLowerCase();
	return existingNames.some((n) => n.trim().toLowerCase() === target) ? `${clean} (suggested)` : clean;
}

/**
 * The Places `Notes` line:
 * `Suggested by <first name> on <today, e.g. Mon, Dec 14> for <day you'd go, e.g. Sat, Dec 19>, <from>–<to>.`
 * plus ` Note: <their words>` when given. Uses an en dash between the times.
 */
export function formatSuggestNotes(args: {
	first: string;
	todayIso: string;
	goDate: string;
	from?: string | null;
	to?: string | null;
	note?: string | null;
}): string {
	const who = args.first.trim() || 'Volunteer';
	const todayWords = formatSuggestDate(args.todayIso);
	const goWords = formatSuggestDate(args.goDate);
	const from = args.from?.trim() ?? '';
	const to = args.to?.trim() ?? '';
	const timePart =
		from && to ? `, ${from}\u2013${to}` : from ? `, from ${from}` : to ? `, until ${to}` : '';
	const extra = (args.note ?? '').trim().replace(/[\r\n]+/g, ' ');
	return `Suggested by ${who} on ${todayWords} for ${goWords}${timePart}.${extra ? ` Note: ${extra}` : ''}`;
}

/** The Date (events) ISO string for an event suggestion: typed Date, falling back to The day you'd go. */
export function eventDateFor(input: Pick<SuggestPlaceInput, 'eventDate' | 'goDate'>): string {
	const typed = input.eventDate?.trim() ?? '';
	return isIsoDate(typed) ? typed : input.goDate;
}

/**
 * Builds the workbook `Places` row cells for a volunteer's suggestion.
 * Leaves `Send volunteers`, `Priority`, and automatic/computed columns untouched.
 */
export function buildPlacesSuggestCells(args: {
	input: SuggestPlaceInput;
	writtenName: string;
	firstName: string;
	todayIso: string;
}): Record<string, string> {
	const { input } = args;
	const cells: Record<string, string> = {
		Name: args.writtenName,
		Type: input.kind === 'location' ? 'Location' : 'Event',
		[STATUS_HEADER]: 'Suggested'
	};
	const area = suggestArea(input.ward);
	if (area) cells.Area = area;
	const address = input.address?.trim();
	if (address) cells.Address = address;
	if (input.kind === 'location') {
		const days = usualDaysCell(input.days ?? []);
		if (days) cells['Days (locations)'] = days;
	} else {
		cells['Date (events)'] = eventDateFor(input);
	}
	const from = input.from?.trim();
	if (from && timeMinutes(from) !== null) cells[START_TIME_HEADER] = from;
	const to = input.to?.trim();
	if (to && timeMinutes(to) !== null) cells[END_TIME_HEADER] = to;
	cells.Notes = formatSuggestNotes({
		first: args.firstName,
		todayIso: args.todayIso,
		goDate: input.goDate,
		from: cells[START_TIME_HEADER],
		to: cells[END_TIME_HEADER],
		note: input.note
	});
	return cells;
}

/** The All days box on the form: stands for every day, Mon to Sun, with or without JavaScript. */
export const ALL_DAYS = 'All days';

/** The days ticked on the form, with All days read as every day. */
export function readDays(picked: string[]): string[] {
	return picked.includes(ALL_DAYS) ? [...USUAL_DAY_TOKENS] : picked.filter((d) => d !== ALL_DAYS);
}
