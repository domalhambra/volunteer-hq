/**
 * Client-safe date helpers for `/next` forms. Every displayed date carries its
 * weekday ("Friday, Jan 15") and never uses "today" or "tomorrow".
 */
import { addDays, shortDateWords, weekday, weekdayWords } from '../../schedule/dates';

export type DayChip = { iso: string; label: string };

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** "Friday, Jan 15". Falls back to the raw string if not an ISO day. */
export function dayWithWeekday(iso: string): string {
	if (!ISO_DAY.test(iso)) return iso;
	return `${weekdayWords(iso)}, ${shortDateWords(iso)}`;
}

/** Next `count` weekdays (Monday through Friday) strictly after `today`. */
export function nextWorkingDays(today: string, count = 4): DayChip[] {
	if (!ISO_DAY.test(today)) return [];
	const out: DayChip[] = [];
	let cur = today;
	for (let i = 0; i < 21 && out.length < count; i++) {
		cur = addDays(cur, 1);
		if (weekday(cur) <= 5) {
			out.push({ iso: cur, label: dayWithWeekday(cur) });
		}
	}
	return out;
}

/** Calendar days from `min(today, maxDay)` up to `maxDay` inclusive, capped at `limit`. */
export function daysUpTo(today: string, maxDay: string, limit = 4): DayChip[] {
	if (!ISO_DAY.test(maxDay)) return [];
	const start = ISO_DAY.test(today) && today <= maxDay ? today : maxDay;
	const out: DayChip[] = [];
	let cur = start;
	for (let i = 0; i < limit && cur <= maxDay; i++) {
		out.push({ iso: cur, label: dayWithWeekday(cur) });
		cur = addDays(cur, 1);
	}
	return out;
}

/** `count` calendar days starting from `startDay`. */
export function nextDays(startDay: string, count = 4): DayChip[] {
	if (!ISO_DAY.test(startDay)) return [];
	const out: DayChip[] = [];
	for (let i = 0; i < count; i++) {
		const iso = addDays(startDay, i);
		out.push({ iso, label: dayWithWeekday(iso) });
	}
	return out;
}
