import type { ScheduleFilter, ScheduleParams, ScheduleSort, ScheduleView } from './types';

export type ScheduleUrlPatch = {
	view?: ScheduleView;
	week?: string | null;
	day?: string | null;
	ward?: string | null;
	priorityOnly?: boolean;
	filter?: ScheduleFilter;
	q?: string;
	sort?: ScheduleSort;
	open?: string | null;
};

/** Builds a clean `/next/schedule` URL keeping active filters and omitting defaults. */
export function scheduleUrl(base: ScheduleParams, patch: ScheduleUrlPatch = {}): string {
	const view = patch.view ?? base.view;
	const week = patch.week !== undefined ? patch.week : base.week;
	const day = patch.day !== undefined ? patch.day : base.day;
	const ward = patch.ward !== undefined ? patch.ward : base.ward;
	const priorityOnly = patch.priorityOnly !== undefined ? patch.priorityOnly : base.priorityOnly;
	const filter = patch.filter !== undefined ? patch.filter : base.filter;
	const q = (patch.q !== undefined ? patch.q : base.q).trim();
	const sort = patch.sort !== undefined ? patch.sort : base.sort;
	const open = patch.open ?? null;

	const sp = new URLSearchParams();
	if (view !== 'calendar') sp.set('view', view);
	if (week) sp.set('week', week);
	if (day) sp.set('day', day);
	if (ward) sp.set('ward', ward);
	if (priorityOnly) sp.set('priority', '1');
	if (filter !== 'all') sp.set('filter', filter);
	if (q) sp.set('q', q);
	if (view === 'list' && sort !== 'time') sp.set('sort', sort);
	if (open) sp.set('open', open);

	const qs = sp.toString();
	return qs ? `/next/schedule?${qs}` : '/next/schedule';
}
