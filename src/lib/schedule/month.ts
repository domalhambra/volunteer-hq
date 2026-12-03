import type { ShiftView } from '../server/app/schedule';
import { addDays, timeWords } from './dates';

/** The same counts the marks draw: people booked, pencilled in, and open spots. */
export type Marks = { booked: number; pencilled: number; open: number };

/** One shift on a calendar day. `when` goes in the row's title with the name. */
export type MonthRow = { name: string; when?: string; marks: Marks; filled: number; spots: number };

export type MonthDay = { date: string; today: boolean; past: boolean; rows: MonthRow[] };

export type MonthWeek = { days: MonthDay[] };

/** The marks for one shift. */
export function marksOf(s: ShiftView): Marks {
	const pencilled = s.people.filter((p) => p.state === 'pencilled').length;
	return { booked: s.people.length - pencilled, pencilled, open: s.open };
}

/**
 * Four weeks of seven days from `monday`, each day with a row per shift in the
 * order the shifts come (by time, then place).
 */
export function monthWeeks(monday: string, today: string, shifts: ShiftView[]): MonthWeek[] {
	return Array.from({ length: 4 }, (_, w) => ({
		days: Array.from({ length: 7 }, (_, d) => {
			const date = addDays(monday, w * 7 + d);
			return {
				date,
				today: date === today,
				past: date < today,
				rows: shifts
					.filter((s) => s.date === date)
					.map((s) => ({
						name: s.where.name,
						when: `${timeWords(s.start, s.end)}${s.where.kind === 'event' ? ' · One-time event' : ''}${s.where.private ? ' · Private' : ''}`,
						marks: marksOf(s),
						filled: s.spots - s.open,
						spots: s.spots
					}))
			};
		})
	}));
}
