import type { PageServerLoad } from './$types';
import { getDb } from '../../../../lib/server/db/client';
import { organizer } from '../../../../lib/server/app/guard';
import { readGroup } from '../../../../lib/server/mirror/screens';
import { runnerRows } from '../../../../lib/server/app/runners';
import { todayIn } from '../../../../lib/schedule/dates';

/** The Runners tab (S20): one row per runner, late work first, each with its most useful next job. */
export const load: PageServerLoad = async (event) => {
	const { org } = organizer(event);
	const group = (await readGroup(getDb(), org.id)) ?? org;
	return {
		today: todayIn(group.time_zone),
		on: group.petition_on,
		runners: group.petition_on ? await runnerRows(getDb(), group) : []
	};
};
