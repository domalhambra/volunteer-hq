/** Heading over a day's priority shifts on the Volunteer Scheduling Page. */
export const PRIORITY_GROUP_HEAD = '★ Priority shifts: please consider these first';
/** Heading over the rest of the day's shifts when the day also has priority shifts. */
export const OTHER_GROUP_HEAD = 'Other shifts this day';
/** Heading over the day's shifts when none is a priority. */
export const ALL_GROUP_HEAD = 'Shifts this day';

export type DayGroup<R> = { kind: 'priority' | 'other'; head: string; count: string; rows: R[] };

const countWords = (n: number) => `${n} ${n === 1 ? 'shift' : 'shifts'}`;

/**
 * Splits a day's rows into two groups, priority shifts first, keeping each row's
 * order (Dennis, 2026-12-12; mockup panel 2, 2026-12-13). A group with no rows is
 * left out, so a day with no priority shift has one group, "Shifts this day".
 */
export function dayGroups<R extends { priority?: boolean }>(rows: readonly R[]): DayGroup<R>[] {
	const pri = rows.filter((r) => r.priority);
	const rest = rows.filter((r) => !r.priority);
	const groups: DayGroup<R>[] = [];
	if (pri.length) groups.push({ kind: 'priority', head: PRIORITY_GROUP_HEAD, count: countWords(pri.length), rows: pri });
	if (rest.length) groups.push({ kind: 'other', head: pri.length ? OTHER_GROUP_HEAD : ALL_GROUP_HEAD, count: countWords(rest.length), rows: rest });
	return groups;
}
