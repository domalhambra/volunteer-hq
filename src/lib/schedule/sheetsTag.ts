/**
 * The status tag on a booking (spec 4.4): worked out each time it is shown,
 * never stored. A label only; it never changes the booking's state.
 */
export type SheetsTag = 'in-hand' | 'on-the-way' | 'scheduled';

/**
 * In hand: the person said "I already have sheets", or blank sheets reached
 * them (a delivery marked done, or their own "I got them"). Otherwise on the
 * way. Petition off: no tag, the booking reads "Booked".
 */
export function sheetsTag(i: { petitionOn: boolean; has: string | null; delivered: boolean; gotBlank: boolean }): SheetsTag | null {
	if (!i.petitionOn) return null;
	return i.has === 'have' || i.delivered || i.gotBlank ? 'in-hand' : 'on-the-way';
}

/**
 * B7 (2026-12-12): an on-the-way booking whose drop-off or pickup the Sheet log
 * shows as scheduled reads as plainly booked. A label only, like the rest.
 */
export const withScheduled = (t: SheetsTag | null, scheduled: boolean): SheetsTag | null =>
	t === 'on-the-way' && scheduled ? 'scheduled' : t;

/**
 * The tag's words. A volunteer never reads "Tentative" (B6, Dennis, 2026-12-12):
 * the workbook's Status stays Tentative, the page speaks to the volunteer.
 */
export const ON_THE_WAY_WORDS = 'We will contact you to make sure you have sheets.';
export const tagWords = (t: SheetsTag | null): string => (t === 'in-hand' ? 'Booked, sheets in hand' : t === 'on-the-way' ? ON_THE_WAY_WORDS : 'Booked');

/**
 * Whether a booking's sheets are in hand for the "won't be confirmed" line: the plan says have or print,
 * or the tag's own rule says in hand.
 */
export const sheetsInHand = (i: { petitionOn: boolean; has: string | null; delivered: boolean; gotBlank: boolean }): boolean =>
	i.has === 'print' || sheetsTag(i) === 'in-hand';
