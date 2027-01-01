import type { PageServerLoad } from './$types';
import { member } from '../../../lib/server/app/guard';
import { getDb } from '../../../lib/server/db/client';
import { isStep } from '../../../lib/next/steps';
import { todayPage } from '../../../lib/server/next/today';

export const load: PageServerLoad = async (event) => {
	const { org } = member(event);
	const asked = event.url.searchParams.get('step');
	const today = await todayPage(getDb(), org, isStep(asked) ? asked : null);
	return { today, sub: today.day };
};
