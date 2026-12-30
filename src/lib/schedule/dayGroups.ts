import { norm } from '../workbook/keys';
import { placeIdentity } from './priorities';

/** Heading over a day's priority shifts on the volunteer pages. */
export const PRIORITY_GROUP_HEAD = '★ Priority shifts: please consider these first';
/** Heading over the rest of the day's shifts when the day also has priority shifts. */
export const OTHER_GROUP_HEAD = 'Other shifts this day';
/** Heading over the day's shifts when none is a priority. */
export const ALL_GROUP_HEAD = 'Shifts this day';

export type PlaceBlock<R> = {
	id: string;
	priority: boolean;
	pinned: boolean;
	rows: R[];
};

export type DayGroup<R> = {
	kind: 'priority' | 'other';
	head: string;
	count: string;
	places: PlaceBlock<R>[];
};

export type DayGroupRow = {
	place: string;
	note?: string | null;
	address?: string | null;
	priority?: boolean;
	pinned?: boolean;
	start?: string;
};

type DefaultRow = {
	place?: string | { title: string; note?: string | null };
	note?: string | null;
	address?: string | null;
	priority?: boolean;
	pinned?: boolean;
	start?: string;
};

const defaultBy = <R>(r: R): DayGroupRow => {
	const d = r as DefaultRow;
	if (d.place && typeof d.place === 'object') {
		return {
			place: d.place.title,
			note: d.place.note ?? null,
			address: d.address ?? null,
			priority: !!d.priority,
			pinned: !!d.pinned,
			start: d.start
		};
	}
	return {
		place: typeof d.place === 'string' ? d.place : '',
		note: d.note ?? null,
		address: d.address ?? null,
		priority: !!d.priority,
		pinned: !!d.pinned,
		start: d.start
	};
};

const countWords = (n: number) => `${n} ${n === 1 ? 'place' : 'places'}`;

/**
 * Groups a day's rows into one block per place and splits the places into at
 * most two headed groups (Dom, 2026-12-30): every place with at least one
 * priority row first (places with a pinned row ahead of other priority places),
 * then the rest. Two rows share a block when their normalized place title, note
 * and address match; each block's times stay earliest first, and each heading
 * counts places.
 */
export function dayGroups<R>(rows: readonly R[], by: (r: R) => DayGroupRow = defaultBy): DayGroup<R>[] {
	type Entry = {
		id: string;
		name: string;
		at: number;
		priority: boolean;
		pinned: boolean;
		firstStart: string | undefined;
		items: { row: R; start: string | undefined; at: number }[];
	};
	const map = new Map<string, Entry>();
	rows.forEach((row, at) => {
		const info = by(row);
		const id = placeIdentity(info.place, info.note, info.address);
		const pri = !!info.priority;
		const pin = pri && !!info.pinned;
		let entry = map.get(id);
		if (!entry) {
			entry = { id, name: norm(info.place), at, priority: pri, pinned: pin, firstStart: info.start, items: [] };
			map.set(id, entry);
		} else {
			if (pri) entry.priority = true;
			if (pin) entry.pinned = true;
			if (info.start !== undefined && (entry.firstStart === undefined || info.start < entry.firstStart)) {
				entry.firstStart = info.start;
			}
		}
		entry.items.push({ row, start: info.start, at });
	});

	const hasStarts = [...map.values()].every((e) => e.firstStart !== undefined);
	const compareEntries = (a: Entry, b: Entry) =>
		(a.pinned === b.pinned ? 0 : a.pinned ? -1 : 1) ||
		(hasStarts ? a.firstStart!.localeCompare(b.firstStart!) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id) : 0) ||
		a.at - b.at;

	const toBlock = (e: Entry): PlaceBlock<R> => {
		const items = hasStarts ? [...e.items].sort((a, b) => a.start!.localeCompare(b.start!) || a.at - b.at) : e.items;
		return { id: e.id, priority: e.priority, pinned: e.pinned, rows: items.map((i) => i.row) };
	};

	const entries = [...map.values()];
	const pri = entries.filter((e) => e.priority).sort(compareEntries).map(toBlock);
	const rest = entries.filter((e) => !e.priority).sort(compareEntries).map(toBlock);

	const groups: DayGroup<R>[] = [];
	if (pri.length) groups.push({ kind: 'priority', head: PRIORITY_GROUP_HEAD, count: countWords(pri.length), places: pri });
	if (rest.length) {
		groups.push({
			kind: 'other',
			head: groups.length ? OTHER_GROUP_HEAD : ALL_GROUP_HEAD,
			count: countWords(rest.length),
			places: rest
		});
	}
	return groups;
}
