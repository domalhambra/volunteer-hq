import type { PageServerLoad } from './$types';
import { member } from '../../../../lib/server/app/guard';
import { getDb } from '../../../../lib/server/db/client';
import { choices } from '../../../../lib/server/next/choices';
import { scheduleLocationCounts } from '../../../../lib/server/next/locations';
import { schedulePage } from '../../../../lib/server/next/schedule';

export const load: PageServerLoad = async (event) => {
	const { org } = member(event);
	const db = getDb();
	const sp = event.url.searchParams;

	const [schedule, formChoices, locCounts] = await Promise.all([
		schedulePage(db, org, {
			view: sp.get('view'),
			week: sp.get('week'),
			day: sp.get('day'),
			ward: sp.get('ward'),
			priority: sp.get('priority'),
			filter: sp.get('filter'),
			q: sp.get('q'),
			sort: sp.get('sort')
		}),
		choices(db, org),
		scheduleLocationCounts(db, org)
	]);

	return {
		schedule,
		choices: formChoices,
		recurringCount: locCounts.recurringCount,
		oneOffCount: locCounts.oneOffCount,
		initialOpen: sp.get('open'),
		sub: `${schedule.upcomingCount} upcoming shifts`
	};
};
