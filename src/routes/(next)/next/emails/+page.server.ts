import type { PageServerLoad } from './$types';
import { member } from '../../../../lib/server/app/guard';
import { getDb } from '../../../../lib/server/db/client';
import { emailsPage } from '../../../../lib/server/next/emails';

export const load: PageServerLoad = async (event) => {
	const { org } = member(event);
	const emails = await emailsPage(getDb(), org);
	return { emails };
};
