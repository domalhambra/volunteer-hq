import { timeWords, weekday } from './dates';

const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/**
 * "Mon, Wed, 5 to 7 pm": days that share a time are named together, and a day
 * with more than one time lists them: "Sat, 10 am to 1 pm and 7 to 8 pm".
 */
export function daysWords(shifts: { date: string; start: string; end: string }[]): string {
	const daysOf = new Map<string, Set<number>>();
	for (const s of [...shifts].sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end))) {
		const k = `${s.start}-${s.end}`;
		daysOf.set(k, (daysOf.get(k) ?? new Set()).add(weekday(s.date)));
	}
	const timesOf = new Map<string, string[]>();
	for (const [k, days] of daysOf) {
		const names = [...days].sort((a, b) => a - b).map((d) => DAY_NAMES[d - 1]).join(', ');
		const [start, end] = k.split('-');
		timesOf.set(names, [...(timesOf.get(names) ?? []), timeWords(start, end)]);
	}
	return [...timesOf].map(([names, times]) => `${names}, ${times.join(' and ')}`).join('; ');
}
