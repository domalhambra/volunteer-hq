import type { PersonOnShift } from '../server/app/schedule';
import { addDays, daysBetween, shortDateWords, todayIn, weekdayWords } from './dates';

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
		if (!p.askedAt) return 'Pencilled in';
		const asked = todayIn(zone, p.askedAt);
		const ago = daysBetween(asked, today);
		if (ago === 0) return 'Asked today';
		if (ago > 0 && ago < 7) return `Asked ${weekdayWords(asked)}`;
		return `Asked ${shortDateWords(asked)}`;
	}
	return 'Booked';
}
