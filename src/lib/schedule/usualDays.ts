/**
 * People's Usual days (I) and Usual times (J) as the workbook's multi-select
 * dropdowns hold them since the pipeline restructure (2026-12-08): the chosen
 * tokens, comma and space separated, in the dropdown's own order. Pure.
 */

/** People I's dropdown tokens, in order. */
export const USUAL_DAY_TOKENS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

/** People J's old dropdown tokens, in order: the slot words the page's chips still use in phase 1. */
export const USUAL_TIME_TOKENS = ['7am–10am', '10am–2pm', '2pm–6pm', '6pm or later'] as const;

/** People J's new dropdown tokens, in order: read alongside the old tokens in phase 1. */
export const NEW_USUAL_TIME_TOKENS = ['Morning', 'Afternoon', 'Evening'] as const;

/** Every Usual times token read in phase 1, in fixed order. */
export const ALL_USUAL_TIME_TOKENS = [...USUAL_TIME_TOKENS, ...NEW_USUAL_TIME_TOKENS] as const;

export type UsualDay = (typeof USUAL_DAY_TOKENS)[number];
export type UsualTime = (typeof USUAL_TIME_TOKENS)[number];
export type NewUsualTime = (typeof NEW_USUAL_TIME_TOKENS)[number];
export type AnyUsualTime = (typeof ALL_USUAL_TIME_TOKENS)[number];

/** Each time token's hours, start inclusive and end exclusive, in 24-hour clock hours. */
export const TIME_SLOTS: Record<AnyUsualTime, [number, number]> = {
	'7am–10am': [7, 10],
	'10am–2pm': [10, 14],
	'2pm–6pm': [14, 18],
	'6pm or later': [18, 24],
	Morning: [0, 12],
	Afternoon: [12, 17],
	Evening: [17, 24]
};

/** Same token whatever dash or spacing was typed. */
const flat = (s: string) => s.toLowerCase().replace(/[‐-―−-]/g, '-').replace(/\s+/g, ' ').trim();

/**
 * The day tokens a cell names, in order. Reads the chip words and the old typed
 * text ("Thursdays and Saturdays", "Every day") by each day's first three letters.
 */
export function readUsualDays(cell: string | null | undefined): UsualDay[] {
	const t = (cell ?? '').toLowerCase();
	if (/every\s*day|daily|any\s*day/.test(t)) return [...USUAL_DAY_TOKENS];
	return USUAL_DAY_TOKENS.filter((d) => new RegExp(`\\b${d.toLowerCase()}`).test(t));
}

/** The time tokens a cell names (old or new), in fixed order. Only the exact slot words count; other typed text names none. */
export function readUsualTimes(cell: string | null | undefined): AnyUsualTime[] {
	const parts = (cell ?? '').split(',').map(flat);
	return ALL_USUAL_TIME_TOKENS.filter((token) => parts.includes(flat(token)));
}

/** What the cell holds for these choices: the known tokens in dropdown order, ", " between. Unknown words are dropped. */
export function usualDaysCell(days: readonly string[]): string {
	return USUAL_DAY_TOKENS.filter((d) => days.includes(d)).join(', ');
}

export function usualTimesCell(times: readonly string[]): string {
	return USUAL_TIME_TOKENS.filter((t) => times.includes(t)).join(', ');
}

/**
 * Whether a start time ("HH:MM") falls in one of the slots a Usual times cell
 * names. Null when the cell names no slot, so the caller falls back to its own rule.
 */
export function slotsFit(cell: string | null | undefined, start: string): boolean | null {
	const times = readUsualTimes(cell);
	if (times.length === 0) return null;
	const hour = Number(start.slice(0, 2)) + Number(start.slice(3, 5)) / 60;
	return times.some((t) => hour >= TIME_SLOTS[t][0] && hour < TIME_SLOTS[t][1]);
}
