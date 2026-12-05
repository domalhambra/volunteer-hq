import type { ShiftView } from '../server/app/schedule';

export type PlaceDay = {
	placeKey: string;
	name: string;
	/** The place's Quadrant as typed; null for an event or a place without one. */
	area: string | null;
	filled: number;
	spots: number;
	slots: ShiftView[];
};

/** One day's shifts grouped by place, places in the order of their first start, slots by start. */
export function byPlace(shifts: ShiftView[]): PlaceDay[] {
	const places = new Map<string, PlaceDay>();
	const ordered = [...shifts].sort((a, b) => a.start.localeCompare(b.start) || a.where.name.localeCompare(b.where.name));
	for (const s of ordered) {
		let place = places.get(s.where.key);
		if (!place) {
			place = { placeKey: s.where.key, name: s.where.name, area: s.where.quadrant?.trim() || null, filled: 0, spots: 0, slots: [] };
			places.set(s.where.key, place);
		}
		place.filled += s.spots - s.open;
		place.spots += s.spots;
		place.slots.push(s);
	}
	return [...places.values()];
}
