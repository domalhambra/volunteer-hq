/**
 * The status tag on a booking (spec 4.4): worked out each time it is shown,
 * never stored. A label only; it never changes the booking's state.
 */
export type SheetsTag = 'in-hand' | 'on-the-way';

/**
 * In hand: the person said "I already have sheets", or blank sheets reached
 * them (a delivery marked done, or their own "I got them"). Otherwise on the
 * way. Asking for more sheets after the booking turns it back to on the way;
 * the caller passes `moreAskedAt` only while no later delivery has landed
 * (Task B1 supplies it). Petition off: no tag, the booking reads "Booked".
 */
export function sheetsTag(i: { petitionOn: boolean; has: string | null; delivered: boolean; gotBlank: boolean; moreAskedAt: Date | null; bookedAt: Date }): SheetsTag | null {
	if (!i.petitionOn) return null;
	if (i.moreAskedAt && i.moreAskedAt.getTime() > i.bookedAt.getTime()) return 'on-the-way';
	return i.has === 'have' || i.delivered || i.gotBlank ? 'in-hand' : 'on-the-way';
}

/** The tag's words. */
export const tagWords = (t: SheetsTag | null): string => (t === 'in-hand' ? 'Booked, sheets in hand' : t === 'on-the-way' ? 'Booked, sheets on the way' : 'Booked');
