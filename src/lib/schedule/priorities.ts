import { norm } from '../workbook/keys';

export type PriorityKind = 'star' | 'place' | null;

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
 * - `'star'` (`★`): `Priority data` names `(placeName, date)` and `date >= today`
 * - `'place'` (`◆`): `Places.Priority` is TRUE for `placeName`
 * - `null`: not a priority
 */
export function priorityOfSpot(source: PrioritySource, placeName: string | null | undefined, date: string): PriorityKind {
	if (!placeName) return null;
	if (date >= source.today && source.stars.has(starKey(placeName, date))) return 'star';
	if (source.places.has(norm(placeName))) return 'place';
	return null;
}

/** Sort rank: ★ (0) before ◆ (1) before none (2). */
export function priorityRank(kind: PriorityKind | undefined): number {
	return kind === 'star' ? 0 : kind === 'place' ? 1 : 2;
}

/** Marker matching the workbook: `★` for dated star, `◆` for Places priority, else empty. */
export function prioritySymbol(kind: PriorityKind | undefined): '★' | '◆' | '' {
	return kind === 'star' ? '★' : kind === 'place' ? '◆' : '';
}

/** Prefix helper (`"★ "`, `"◆ "`, or `""`). */
export function priorityPrefix(kind: PriorityKind | undefined): string {
	const symbol = prioritySymbol(kind);
	return symbol ? `${symbol} ` : '';
}

/** Orders priority spots: ★ first, then ◆, then earliest date, then earliest start. */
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
/** Accessible name of the star on a priority spot. */
export const PRIORITY_LABEL = 'Priority';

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
