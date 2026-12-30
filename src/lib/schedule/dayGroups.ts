/** Heading over a day's priority shifts on the Volunteer Scheduling Page. */
export const PRIORITY_GROUP_HEAD = '★ Priority shifts: please consider these first';
/** Heading over a day's shifts ticked Pinned Priority on Shifts. */
export const PINNED_GROUP_HEAD = '★ Top priority shifts: please consider these first';
/** Heading over the other priority shifts when the day also has pinned ones. */
export const MORE_PRIORITY_GROUP_HEAD = '★ More priority shifts';
/** Heading over the rest of the day's shifts when the day also has priority shifts. */
export const OTHER_GROUP_HEAD = 'Other shifts this day';
/** Heading over the day's shifts when none is a priority. */
export const ALL_GROUP_HEAD = 'Shifts this day';

export type DayGroup<R> = { kind: 'pinned' | 'priority' | 'other'; head: string; count: string; rows: R[] };

const countWords = (n: number) => `${n} ${n === 1 ? 'shift' : 'shifts'}`;

/**
 * Splits a day's rows into up to three groups, keeping each row's order: pinned
 * shifts, the other priority shifts, then the rest (the organizer, 2026-12-12; the pinned
 * group is Dom's, 2026-12-30: under one heading the times seemed to start over). A
 * group with no rows is left out, so a day with no priority shift has one group,
 * "Shifts this day". `isPriority` and `isPinned` pick the rows: the day panel's own
 * marks by default; the sign-up page's list passes its own.
 */
export function dayGroups<R>(
	rows: readonly R[],
	isPriority: (r: R) => boolean = (r) => !!(r as { priority?: unknown }).priority,
	isPinned: (r: R) => boolean = (r) => !!(r as { pinned?: unknown }).pinned
): DayGroup<R>[] {
	const pinned = rows.filter((r) => isPriority(r) && isPinned(r));
	const pri = rows.filter((r) => isPriority(r) && !isPinned(r));
	const rest = rows.filter((r) => !isPriority(r));
	const groups: DayGroup<R>[] = [];
	const add = (kind: DayGroup<R>['kind'], head: string, list: R[]) => {
		if (list.length) groups.push({ kind, head, count: countWords(list.length), rows: list });
	};
	add('pinned', PINNED_GROUP_HEAD, pinned);
	add('priority', pinned.length ? MORE_PRIORITY_GROUP_HEAD : PRIORITY_GROUP_HEAD, pri);
	add('other', groups.length ? OTHER_GROUP_HEAD : ALL_GROUP_HEAD, rest);
	return groups;
}
