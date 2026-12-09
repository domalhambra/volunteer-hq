import type { PersonOnShift } from '../server/app/schedule';
import { addDays, daysBetween, shortDateWords, todayIn, weekdayWords } from './dates';

/**
 * A person stays New until the first logged contact or the first booking that
 * holds a spot as booked, confirmed or showed, or whose shift has ended.
 */
export function stillNew(p: { isNew: boolean; contacts: number; heldOrPast: number }): boolean {
	return p.isNew && p.contacts === 0 && p.heldOrPast === 0;
}

/** True when this booking ends a person's New: it is booked or confirmed, was attended, or its shift ended without being cancelled, declined or lapsed. */
export function clearsNew(
	b: { state: string; attendance: string | null },
	shiftDate: string | undefined,
	today: string
): boolean {
	if (b.state === 'booked' || b.state === 'confirmed' || b.attendance === 'showed') return true;
	const gone = b.state === 'cancelled' || b.state === 'declined' || b.state === 'lapsed';
	return !gone && !!shiftDate && shiftDate < today;
}

/**
 * The words next to a name on the schedule (audit row 4). "Answered" means
 * confirmed, the same rule People uses for tomorrow's reminder.
 */
export function personWords(p: PersonOnShift, today: string, zone = 'UTC'): string {
	if (p.state === 'confirmed') return 'Confirmed';
	if (p.source === 'signup' && p.isNew) return 'New. Picked this spot online';
	if (p.state === 'booked') {
		return p.shiftDate === addDays(today, 1) ? 'Booked. Has not answered the reminder yet' : 'Booked';
	}
	if (p.state === 'pencilled') {
		if (!p.askedAt) return 'Tentative';
		const asked = todayIn(zone, p.askedAt);
		const ago = daysBetween(asked, today);
		if (ago === 0) return 'Asked today';
		if (ago > 0 && ago < 7) return `Asked ${weekdayWords(asked)}`;
		return `Asked ${shortDateWords(asked)}`;
	}
	return 'Booked';
}

export type StatusWord = 'Confirmed' | 'No reply' | 'Tentative' | 'Booked' | 'New';

/**
 * The one short word beside a name on the schedule day. No reply is a booking in
 * the next 2 days that has not been confirmed (the window of Home's Check in).
 * New follows `isNew`, which `describeShifts` sets from `stillNew`.
 */
export function statusWord(p: PersonOnShift, today: string, _zone = 'UTC'): StatusWord {
	if (p.state === 'confirmed') return 'Confirmed';
	if (p.state === 'booked') {
		const ahead = daysBetween(today, p.shiftDate);
		return ahead >= 0 && ahead <= 2 ? 'No reply' : 'Booked';
	}
	if (p.source === 'signup' && p.isNew) return 'New';
	if (p.state === 'pencilled') return 'Tentative';
	return 'Booked';
}

/** The word the volunteer's scheduling link shows for a booking in this state. One place, so the sign-up result page says the same. */
export const bookingStateWord: Record<string, string> = {
	confirmed: 'Coming',
	booked: 'Booked',
	pencilled: 'Waiting for your answer',
	moved: 'Rescheduled',
	cancelled: "Can't make it"
};
