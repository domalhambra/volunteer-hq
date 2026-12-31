import type { LocationSortField, LocationTab, SortDir } from './types';

export const DEFAULT_SORT_DIR: Record<LocationSortField, SortDir> = {
	name: 'asc',
	ward: 'asc',
	open: 'desc',
	signatures: 'desc'
};

export function locationsListUrl(params: {
	tab?: LocationTab;
	sort?: LocationSortField;
	dir?: SortDir;
}): string {
	const sp = new URLSearchParams();
	const tab = params.tab ?? 'recurring';
	if (tab !== 'recurring') sp.set('tab', tab);
	const sort = params.sort ?? 'name';
	const dir = params.dir ?? DEFAULT_SORT_DIR[sort];
	if (sort !== 'name' || dir !== 'asc') {
		sp.set('sort', sort);
		if (dir !== DEFAULT_SORT_DIR[sort]) sp.set('dir', dir);
	}
	const qs = sp.toString();
	return qs ? `/next/schedule/locations?${qs}` : '/next/schedule/locations';
}

export function locationDetailUrl(key: string, openShiftKey?: string | null): string {
	const base = `/next/schedule/locations/${encodeURIComponent(key)}`;
	if (!openShiftKey) return base;
	return `${base}?open=${encodeURIComponent(openShiftKey)}`;
}
