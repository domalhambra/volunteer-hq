import type { LocationListItem } from './types';

const plain = (s: string | null | undefined) =>
	(s ?? '').toLowerCase().replace(/,/g, ' ').replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();

/** Whether a location answers a search: by name, address, ward or quadrant ("ward 3 nw", with or without the comma). */
export function matchesLocation(
	item: Pick<LocationListItem, 'name' | 'address' | 'areaLabel'>,
	rawQuery: string
): boolean {
	const q = plain(rawQuery);
	if (!q) return true;
	return [item.name, item.address, item.areaLabel].some((s) => plain(s).includes(q));
}

/** A sort link that keeps what is typed in the search field. */
export function withFind(href: string, rawQuery: string): string {
	const q = rawQuery.trim();
	if (!q) return href;
	return `${href}${href.includes('?') ? '&' : '?'}${new URLSearchParams({ q })}`;
}
