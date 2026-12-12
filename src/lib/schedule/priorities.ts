import { norm } from '../workbook/keys';

/**
 * A spot's priority on the staff pages. `'both'`: the Priority data star and the
 * Places tick both name it, a priority twice (Dom, C4, 2026-12-10).
 */
export type PriorityKind = 'both' | 'star' | 'place' | null;

export type PrioritySource = {
	today: string;
	/** Starred (Place, Date) pairs keyed by `starKey(placeName, date)`. */
	stars: ReadonlySet<string>;
	/** Normalized place/event names (`norm(name)`) with the Places Priority tick box checked. */
	places: ReadonlySet<string>;
};

export const starKey = (placeName: string, date: string) => `${norm(placeName)}|${date}`;

export function buildPrioritySource(
	today: string,
	stars: readonly { place: string; date: string }[],
	places: readonly string[]
): PrioritySource {
	return {
		today,
		stars: new Set(stars.map((s) => starKey(s.place, s.date))),
		places: new Set(places.map((p) => norm(p)).filter(Boolean))
	};
}

/**
 * Whether an open spot `(placeName, date)` is a priority on `source.today`:
 * - `'both'` (`★◆`): the star and the tick below both apply
 * - `'star'` (`★`): `Priority data` names `(placeName, date)` and `date >= today`
 * - `'place'` (`◆`): `Places.Priority` is TRUE for `placeName`
 * - `null`: not a priority
 */
export function priorityOfSpot(source: PrioritySource, placeName: string | null | undefined, date: string): PriorityKind {
	if (!placeName) return null;
	const star = date >= source.today && source.stars.has(starKey(placeName, date));
	const tick = source.places.has(norm(placeName));
	return star && tick ? 'both' : star ? 'star' : tick ? 'place' : null;
}

/** Sort rank: a priority twice (0) before ★ (1) before ◆ (2) before none (3). */
export function priorityRank(kind: PriorityKind | undefined): number {
	return kind === 'both' ? 0 : kind === 'star' ? 1 : kind === 'place' ? 2 : 3;
}

/** Marker matching the workbook: `★` for dated star, `◆` for Places priority, both for a priority twice, else empty. */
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

/** Legend line shown on the volunteer pages when a priority spot is open. */
export const PRIORITY_LEGEND = '★ Priority shift: please consider these first.';
/** Line shown in the day panel when the priority-only filter is active. */
export const PRIORITY_ONLY_LEGEND = 'Only priority shifts are displayed below.';
/** Pill badge label shown on a priority shift row. */
export const PRIORITY_BADGE = 'Priority shift';

/** Volunteer pages: a place is a priority only when Places.Priority is ticked. */
export function isPriorityPlace(source: PrioritySource, placeName: string | null | undefined): boolean {
	return !!placeName && source.places.has(norm(placeName));
}

export type VolunteerOrder = { priority: boolean; start: string; place: string };

/** Volunteer order: priority places first, then earliest start, then place name. */
export function compareVolunteerSpots(a: VolunteerOrder, b: VolunteerOrder): number {
	return (
		Number(b.priority) - Number(a.priority) ||
		a.start.localeCompare(b.start) ||
		a.place.localeCompare(b.place)
	);
}
