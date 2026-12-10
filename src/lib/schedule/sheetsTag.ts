/**
 * The status tag on a booking (spec 4.4): worked out each time it is shown,
 * never stored. A label only; it never changes the booking's state.
 */
export type SheetsTag = 'in-hand' | 'on-the-way';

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

/** The tag's words. */
export const tagWords = (t: SheetsTag | null): string => (t === 'in-hand' ? 'Booked, sheets in hand' : t === 'on-the-way' ? "Tentative: we'll call about sheets" : 'Booked');

/**
 * Whether a booking's sheets are in hand for the "won't be confirmed" line: the plan says have or print,
 * or the tag's own rule, read without any ask for more, says in hand.
 */
export const sheetsInHand = (i: { petitionOn: boolean; has: string | null; delivered: boolean; gotBlank: boolean }): boolean =>
	i.has === 'print' || sheetsTag({ ...i, moreAskedAt: null, reachedAt: null }) === 'in-hand';
