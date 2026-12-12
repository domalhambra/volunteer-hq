import { monthDayOrdinal } from './dates';

/** The most sheets one ask takes, as the count question on booking (A1 carry). */
export const MAX_ASK = 500;

/** Button label on each booked shift card once sheets are in hand, also quoted on the Sheets step. */
export const MORE_SHEETS_BUTTON = 'I need more sheets for this shift';

/**
 * The thanks after initial sheet selection on a booking (W10):
 * the count, how they come, and that the shift stays tentative until pickup or drop-off is scheduled.
 */
export function moreThanks(n: number, how: 'pickup' | 'dropoff', coming: number): string {
	const unit = n === 1 ? 'sheet' : 'sheets';
	const what = how === 'pickup' ? 'pickup' : 'drop-off';
	const head =
		how === 'pickup'
			? `Sheet pickup requested (${n} ${unit}). We'll reach out soon to set a pickup time and place.`
			: `Sheet drop-off requested (${n} ${unit}). We'll reach out soon to set a drop-off time.`;
	return `${head} Your ${coming === 1 ? 'shift' : 'shifts'} will stay tentative until ${what} is scheduled.`;
}

/**
 * The thanks after a top-up request for a specific shift (D2c):
 * never tells the volunteer their shift is unconfirmed, because sheets are already delivered.
 */
export function topUpThanks(n: number, how: 'pickup' | 'dropoff', shift: { place: string; date: string; sameDay: boolean }): string {
	const unit = n === 1 ? 'sheet' : 'sheets';
	const way = how === 'pickup' ? 'pickup' : 'drop-off';
	if (shift.sameDay) {
		return `Request received for ${n} more ${unit} for your shift today at ${shift.place}. Because your shift is today, we'll do our best and reach out as soon as we can about ${way}.`;
	}
	if (how === 'pickup') {
		return `Request received for ${n} more ${unit} for ${shift.place} on ${monthDayOrdinal(shift.date)}. You chose pickup. We'll reach out soon to set a pickup time and place.`;
	}
	return `Request received for ${n} more ${unit} for ${shift.place} on ${monthDayOrdinal(shift.date)}. You chose drop-off. We'll reach out soon to set a drop-off time.`;
}
