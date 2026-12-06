/**
 * The two Shifts columns that carry a booking's sheets plan (W14): Sheets plan
 * and Return plan. Each cell holds one word from a fixed list, a dropdown in
 * the workbook, so the app and a person typing in the workbook say the same
 * thing. Pure: no database.
 */
import type { ReturnHow, SheetHas } from '../server/db/schema';

export const SHEETS_PLAN = 'Sheets plan';
export const RETURN_PLAN = 'Return plan';
export const PLAN_HEADERS = [SHEETS_PLAN, RETURN_PLAN] as const;

/** How the volunteer gets sheets, as the Sheets plan dropdown says it. */
export const SHEETS_PLAN_WORDS: Record<SheetHas, string> = {
	have: 'Has sheets',
	print: 'Prints their own',
	pickup: 'Will pick up',
	dropoff: 'Needs a drop-off',
	unsure: 'Not sure yet'
};

/** How the sheets come back after the shift, as the Return plan dropdown says it. */
export const RETURN_PLAN_WORDS: Record<ReturnHow, string> = {
	pickup: 'We pick them up',
	dropoff: 'They drop them off',
	handover: 'Hand to organizer at shift',
	later: 'Decide after the shift'
};

const key = (v: string) => v.trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * The answer a cell names, or null for a blank cell or words not on the list.
 * Case and spacing do not matter, and text after the word is allowed
 * ("Has sheets, about 20"), so a note typed after it still reads.
 */
function parse<T extends string>(words: Record<T, string>, cell: string | null | undefined): T | null {
	const v = key(cell ?? '');
	if (!v) return null;
	for (const [k, w] of Object.entries(words) as [T, string][]) {
		const word = key(w);
		if (v === word || v.startsWith(`${word},`) || v.startsWith(`${word} `)) return k;
	}
	return null;
}

export const parseSheetsPlan = (cell: string | null | undefined): SheetHas | null => parse(SHEETS_PLAN_WORDS, cell);
export const parseReturnPlan = (cell: string | null | undefined): ReturnHow | null => parse(RETURN_PLAN_WORDS, cell);

/** The two cells for a plan: blank when there is no answer. */
export function planCells(plan: { has: SheetHas | null; return_how: ReturnHow | null } | null): Record<(typeof PLAN_HEADERS)[number], string> {
	return {
		[SHEETS_PLAN]: plan?.has ? SHEETS_PLAN_WORDS[plan.has] : '',
		[RETURN_PLAN]: plan?.return_how ? RETURN_PLAN_WORDS[plan.return_how] : ''
	} as Record<(typeof PLAN_HEADERS)[number], string>;
}
