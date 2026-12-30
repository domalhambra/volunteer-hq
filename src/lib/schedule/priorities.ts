import { norm } from '../workbook/keys';

/**
 * A spot's priority on the staff pages. `'both'`: ticked on Shifts (★) and on
 * Places (◆), a priority twice (Dom, C4, 2026-12-10).
 */
export type PriorityKind = 'both' | 'star' | 'place' | null;

export type PrioritySource = {
	/** Normalized place/event names (`norm(name)`) with the Places Priority tick box checked. */
	places: ReadonlySet<string>;
};

export function buildPrioritySource(places: readonly string[]): PrioritySource {
	return {
		places: new Set(places.map((p) => norm(p)).filter(Boolean))
	};
}

/**
 * Whether a shift at `placeName` is a priority:
 * - `'both'` (`★◆`): ticked on Shifts and `Places.Priority` is TRUE
 * - `'star'` (`★`): ticked on Shifts
 * - `'place'` (`◆`): `Places.Priority` is TRUE for `placeName`
 * - `null`: not a priority
 */
export function priorityOfSpot(source: PrioritySource, placeName: string | null | undefined, ticked: boolean): PriorityKind {
	const tick = !!placeName && source.places.has(norm(placeName));
	return ticked && tick ? 'both' : ticked ? 'star' : tick ? 'place' : null;
}

/** Sort rank: a priority twice (0) before ★ (1) before ◆ (2) before none (3). */
export function priorityRank(kind: PriorityKind | undefined): number {
	return kind === 'both' ? 0 : kind === 'star' ? 1 : kind === 'place' ? 2 : 3;
}

/** Marker matching the workbook: `★` for ticked on Shifts, `◆` for Places priority, both for a priority twice, else empty. */
export function prioritySymbol(kind: PriorityKind | undefined): '★◆' | '★' | '◆' | '' {
	return kind === 'both' ? '★◆' : kind === 'star' ? '★' : kind === 'place' ? '◆' : '';
}

/** Prefix helper (`"★ "`, `"◆ "`, or `""`). */
export function priorityPrefix(kind: PriorityKind | undefined): string {
	const symbol = prioritySymbol(kind);
	return symbol ? `${symbol} ` : '';
}

/** Orders priority spots: a priority twice first, then ★, then ◆, then earliest date, then earliest start. */
export function comparePrioritySpots(
	a: { priority?: PriorityKind; date: string; start?: string },
	b: { priority?: PriorityKind; date: string; start?: string }
): number {
	return (
		priorityRank(a.priority) - priorityRank(b.priority) ||
		a.date.localeCompare(b.date) ||
		(a.start ?? '').localeCompare(b.start ?? '')
	);
}

/** Line shown in the day panel when the priority-only filter is active. */
export const PRIORITY_ONLY_LEGEND = 'Only priority shifts are displayed below.';
/** Pill badge label shown on a priority shift row. */
export const PRIORITY_BADGE = 'Priority shift';

/** Places.Priority is ticked for this place, by normalized name. */
export function isPriorityPlace(source: PrioritySource, placeName: string | null | undefined): boolean {
	return !!placeName && source.places.has(norm(placeName));
}

/** Volunteer pages: true when the shift is ticked on Shifts or its place is ticked on Places. */
export function isVolunteerPriority(s: { shiftPriority?: boolean; placePriority?: boolean }): boolean {
	return !!(s.shiftPriority || s.placePriority);
}

/** Volunteer order rank: 0 ticked on Shifts, 1 Priority on Places, 2 neither. */
export type VolunteerRank = 0 | 1 | 2;

export const volunteerPriorityRank = (s: { shiftPriority?: boolean; placePriority?: boolean }): VolunteerRank =>
	s.shiftPriority ? 0 : s.placePriority ? 1 : 2;

export type VolunteerOrder = { rank: VolunteerRank; start: string; place: string };

/**
 * One day's rows in the order volunteers see them (the organizer and Dom, 2026-12-30):
 * pinned on Shifts, then Priority on Places, then the rest. Inside each of the
 * three, a place's shifts stay together, earliest first, and the places go by
 * their first shift, then by name. Pass the rows of one day only.
 */
export function volunteerDayOrder<R>(rows: readonly R[], by: (r: R) => VolunteerOrder): R[] {
	const all = rows.map((row, at) => ({ row, at, ...by(row) }));
	const group = (r: VolunteerOrder) => `${r.rank}|${norm(r.place)}`;
	const first = new Map<string, string>();
	for (const r of all) {
		const seen = first.get(group(r));
		if (seen === undefined || r.start < seen) first.set(group(r), r.start);
	}
	return all
		.sort(
			(a, b) =>
				a.rank - b.rank ||
				first.get(group(a))!.localeCompare(first.get(group(b))!) ||
				norm(a.place).localeCompare(norm(b.place)) ||
				a.start.localeCompare(b.start) ||
				a.at - b.at
		)
		.map((r) => r.row);
}
