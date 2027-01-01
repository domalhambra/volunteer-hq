import type { PageServerLoad } from './$types';
import { member } from '../../../../../lib/server/app/guard';
import { getDb } from '../../../../../lib/server/db/client';
import { emailHistoryPage } from '../../../../../lib/server/next/emails';

export const load: PageServerLoad = async (event) => {
	const { org } = member(event);
	const history = await emailHistoryPage(getDb(), org, {
		email: event.url.searchParams.get('email'),
		q: event.url.searchParams.get('q'),
		sort: event.url.searchParams.get('sort'),
		dir: event.url.searchParams.get('dir'),
		all: event.url.searchParams.get('all')
	});
	return { history };
};
