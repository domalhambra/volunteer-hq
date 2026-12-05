import type { PageServerLoad } from './$types';
import { getDb } from '../../../../lib/server/db/client';
import { organizer } from '../../../../lib/server/app/guard';
import { fitContext, openBoard } from '../../../../lib/server/app/callList';
import { todayIn } from '../../../../lib/schedule/dates';

export const load: PageServerLoad = async (event) => {
	const { org } = organizer(event);
	const now = new Date();
	const today = todayIn(org.time_zone, now);
	return { today, ...openBoard(await fitContext(getDb(), org.id, today, org.time_zone, now)) };
};
