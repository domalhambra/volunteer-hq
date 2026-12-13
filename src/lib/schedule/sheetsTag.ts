/**
 * The status tag on a booking (spec 4.4): worked out each time it is shown,
 * never stored. A label only; it never changes the booking's state.
 */
export type SheetsTag = 'in-hand' | 'on-the-way' | 'scheduled';

/**
 * In hand: the person said "I already have sheets", or blank sheets reached
 * them (a delivery marked done, or their own "I got them"). Otherwise on the
 * way. The person's newest open ask for more sheets (4.5) turns every coming
 * booking back to on the way until blank sheets reach them after it:
 * `reachedAt` is the latest time they did (a delivery's done time, or a
 * handoff's day from its start), null when never. Petition off: no tag, the
 * booking reads "Booked".
 */
export function sheetsTag(i: { petitionOn: boolean; has: string | null; delivered: boolean; gotBlank: boolean; moreAskedAt: Date | null; reachedAt: Date | null }): SheetsTag | null {
	if (!i.petitionOn) return null;
	if (i.moreAskedAt) return i.reachedAt && i.reachedAt.getTime() > i.moreAskedAt.getTime() ? 'in-hand' : 'on-the-way';
	return i.has === 'have' || i.delivered || i.gotBlank ? 'in-hand' : 'on-the-way';
}

/**
 * B7 (2026-12-12): an on-the-way booking whose drop-off or pickup the Sheet log
 * shows as scheduled reads as plainly booked, unless an ask for more sheets is
 * still open. A label only, like the rest.
 */
export const withScheduled = (t: SheetsTag | null, scheduled: boolean, moreAsked: boolean): SheetsTag | null =>
	t === 'on-the-way' && scheduled && !moreAsked ? 'scheduled' : t;

/**
 * The tag's words. A volunteer never reads "Tentative" (B6, Dennis, 2026-12-12):
 * the workbook's Status stays Tentative, the page speaks to the volunteer.
 */
export const ON_THE_WAY_WORDS = 'We will contact you to make sure you have sheets.';
export const tagWords = (t: SheetsTag | null): string => (t === 'in-hand' ? 'Booked, sheets in hand' : t === 'on-the-way' ? ON_THE_WAY_WORDS : 'Booked');

/**
 * Whether a booking's sheets are in hand for the "won't be confirmed" line: the plan says have or print,
 * or the tag's own rule, read without any ask for more, says in hand.
 */
export const sheetsInHand = (i: { petitionOn: boolean; has: string | null; delivered: boolean; gotBlank: boolean }): boolean =>
	i.has === 'print' || sheetsTag({ ...i, moreAskedAt: null, reachedAt: null }) === 'in-hand';
