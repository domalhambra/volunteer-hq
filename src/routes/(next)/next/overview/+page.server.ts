import type { PageServerLoad } from './$types';
import { member } from '../../../../lib/server/app/guard';
import { getDb } from '../../../../lib/server/db/client';
import { overviewPage } from '../../../../lib/server/next/overview';

export const load: PageServerLoad = async (event) => {
	const { org } = member(event);
	const overview = await overviewPage(getDb(), org);
	return { overview };
};
