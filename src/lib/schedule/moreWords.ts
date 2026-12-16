import { monthDayOrdinal, shortWeekdayDateWords } from './dates';

/** The most sheets one ask takes, as the count question on booking (A1 carry). */
export const MAX_ASK = 500;

/** B3 (Dennis, 2026-12-12): the first line of every Sheets screen. */
export const SHEETS_INTRO = 'Use only the official sheets we give you, or use a printer that can print 8½ × 14.';

/** B4 (Dennis, 2026-12-12): under the count box when it is empty or not a usable number. */
export const COUNT_ERROR = 'How many sheets? Type a number.';

/** Button label for getting sheets without picking a shift. */
export const OWN_TIME_BUTTON = 'Get sheets without picking a shift';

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
 * The thanks after submitting an own-time sheets request.
 */
export function ownTimeThanks(n: number, how: 'pickup' | 'dropoff'): string {
	const unit = n === 1 ? 'sheet' : 'sheets';
	return how === 'pickup'
		? `Request received for ${n} ${unit}. We'll be in contact to schedule your pickup.`
		: `Request received for ${n} ${unit}. We'll be in contact to schedule a drop-off.`;
}

/** Status line on a Your own-time sheets card on the Volunteer Scheduling Page. */
export function ownTimeCardLine(n: number, how: 'pickup' | 'dropoff', delivered: boolean): string {
	const unit = n === 1 ? 'sheet' : 'sheets';
	if (delivered) return `You have ${n} ${unit}.`;
	return how === 'pickup'
		? `We'll be in contact to schedule your pickup of ${n} ${unit}.`
		: `We'll be in contact to schedule a drop-off of ${n} ${unit}.`;
}

/** Return instruction line on a Your own-time sheets card. */
export function ownTimeReturnLine(returnHow: 'pickup' | 'bring', returnWhere: string | null, backBy: string): string {
	const by = shortWeekdayDateWords(backBy);
	if (returnHow === 'pickup' && returnWhere) {
		return `When you're done: we'll pick them up at ${returnWhere}, by ${by}.`;
	}
	return `When you're done: bring them to us by ${by}.`;
}

export function ownTimeCancelDone(n: number): string {
	return `Got it. We cancelled your request for ${n} ${n === 1 ? 'sheet' : 'sheets'}.`;
}

export const OWN_TIME_CANCEL_HELD = "Someone has already updated that request. Contact us if you don't need those sheets anymore.";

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
