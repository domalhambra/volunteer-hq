import { addDays, daysBetween, todayIn, zonedInstant } from './dates';
import { LATE } from './custody';
import type { Message } from './messages';

export type Due = { at: Date; words: string; soon: boolean };

/** What `byDue` needs from a row: its due time and the shift it is about. */
export type DueSortable = { due: Due; shiftDate: string | null; shiftStart: string | null };

/** When a message is due, in words, and whether it is due soon. */
export function dueFor(o: {
	kind: Message['kind'];
	shiftDate: string | null;
	offeredAt: Date;
	now: Date;
	zone: string;
}): Due {
	const { kind, shiftDate, offeredAt, now, zone } = o;
	if (kind === 'reminder' && shiftDate) {
		const eve = addDays(shiftDate, -1);
		const at = zonedInstant(eve, '20:00', zone);
		if (now.getTime() >= at.getTime()) return { at, words: 'Send now', soon: true };
		if (todayIn(zone, now) === eve) return { at, words: 'Send before 8 pm today', soon: true };
		return { at, words: 'Send tomorrow, before 8 pm', soon: false };
	}
	if (kind === 'report' && shiftDate) {
		const at = zonedInstant(addDays(shiftDate, 1), '09:00', zone);
		const left = LATE.reportAskDays - daysBetween(shiftDate, todayIn(zone, now));
		return { at, words: left <= 0 ? 'Last day to ask' : left === 1 ? '1 day left to ask' : `${left} days left to ask`, soon: false };
	}
	return { at: offeredAt, words: 'Send now', soon: false };
}

/** Earliest due first; ties go to the earlier shift. */
export function byDue(a: DueSortable, b: DueSortable): number {
	const t = a.due.at.getTime() - b.due.at.getTime();
	if (t !== 0) return t;
	const d = (a.shiftDate ?? '').localeCompare(b.shiftDate ?? '');
	if (d !== 0) return d;
	return (a.shiftStart ?? '').localeCompare(b.shiftStart ?? '');
}
