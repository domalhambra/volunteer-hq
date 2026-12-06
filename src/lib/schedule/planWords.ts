/**
 * The plan form's words (threads f82a5a6b, 6be99818, G5, G12): a runner's part
 * of town and load, and how a day sits against the shift. Pure, so the page
 * can redo the short count as the sheets field changes.
 */
import { dayWords, daysBetween, shortDateWords, weekdayWords } from './dates';

export type Part = 'NW' | 'NE' | 'SW' | 'SE';

export type RunnerChoice = {
	key: string;
	name: string;
	/** One letter for the runner's dot on the map. */
	letter: string;
	part: Part | null;
	near: 'same' | 'next' | 'across';
	/** An area label on People names the volunteer's part (the older rule, kept as a tie-break). */
	covers: boolean;
	/** Blank sheets on the runner's record (C3); null when the record reads below zero, so not known. */
	blank: number | null;
	/** Live runs dated this week, Monday to Sunday. */
	runs: number;
	/** "Alex": who recommended this runner for the run (G18), or null. */
	recommendedBy: string | null;
};

export type TownMap = {
	/** The volunteer's part, shaded, with their first name. */
	home: Part | null;
	first: string;
	parts: { part: Part; here: boolean; letters: { letter: string; name: string }[] }[];
	/** The map in words, for a screen reader. */
	label: string;
};

const PARTS: Record<string, Part> = { nw: 'NW', ne: 'NE', sw: 'SW', se: 'SE', northwest: 'NW', northeast: 'NE', southwest: 'SW', southeast: 'SE' };

/** "NE" for any way People writes a part of town ("NE", "ne", "Northeast"), or null. */
export const partLetters = (quadrant: string | null | undefined): Part | null => PARTS[(quadrant ?? '').trim().toLowerCase()] ?? null;

/** "Fri Dec 11". */
const formatDay = (iso: string) => `${dayWords(iso).split(' ')[0]} ${shortDateWords(iso)}`;

/** "NE · same part of town", "SE · next part over", "SW · across town", "No part of town on file". */
export function areaWords(r: { part: Part | null; near: 'same' | 'next' | 'across' }): string {
	if (!r.part) return 'No part of town on file';
	return `${r.part} · ${r.near === 'same' ? 'same part of town' : r.near === 'next' ? 'next part over' : 'across town'}`;
}

/** "Has 60 blank sheets · 1 run this week"; with a run's need, "Has 25 blank sheets, would need 15 more" (G12). */
export function loadWords(r: { blank: number | null; runs: number }, need: number | null = null): string {
	const short = r.blank !== null && need !== null && need > r.blank ? need - r.blank : 0;
	const stock =
		r.blank === null ? 'Blank sheets not known' : r.blank === 0 ? 'No sheets in hand' : `Has ${r.blank} blank ${r.blank === 1 ? 'sheet' : 'sheets'}`;
	const runs = r.runs === 0 ? 'no runs this week' : `${r.runs} ${r.runs === 1 ? 'run' : 'runs'} this week`;
	return `${stock}${short ? `, would need ${short} more` : ''} · ${runs}`;
}

/** The shift a run serves, as the When? note reads it. */
export type PlanShift = {
	/** "Sat Dec 12". */
	day: string;
	date: string;
	/** "10 am". */
	time: string;
	place: string;
	/** The day the volunteer asked for the sheets by (`want_by`), or null. */
	askedBy: string | null;
};

/**
 * How a day sits against the shift (6be99818): "3 days before the shift",
 * "the day before the shift", "the day of the shift", "the day after the
 * shift"; with the day asked for, "the day Rowan asked for" or "later than
 * Rowan asked". Null with no shift.
 */
export function dateAgainstShift(date: string, shift: PlanShift | null, first: string): string | null {
	if (!shift) return null;
	const d = daysBetween(date, shift.date);
	const at =
		d > 1 ? `${d} days before the shift` : d === 1 ? 'the day before the shift' : d === 0 ? 'the day of the shift' : d === -1 ? 'the day after the shift' : `${-d} days after the shift`;
	if (!shift.askedBy) return at;
	if (date === shift.askedBy) return `${at} · the day ${first} asked for`;
	if (date > shift.askedBy) return `${at} · later than ${first} asked`;
	return at;
}

/** "Today, Wed Dec 9", "Tomorrow, Thu Dec 10", "Fri Dec 11". */
export function dayChoiceWords(date: string, today: string): string {
	const d = daysBetween(today, date);
	return d === 0 ? `Today, ${formatDay(date)}` : d === 1 ? `Tomorrow, ${formatDay(date)}` : formatDay(date);
}

/** The day asked for, in the note: "Thursday" within the week ahead, else "Fri Dec 18". */
export const askedDayWords = (iso: string, today: string) => {
	const d = daysBetween(today, iso);
	return d >= 0 && d < 7 ? weekdayWords(iso) : formatDay(iso);
};
