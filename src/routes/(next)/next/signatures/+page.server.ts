import type { PageServerLoad } from './$types';
import { member } from '../../../../lib/server/app/guard';
import { getDb } from '../../../../lib/server/db/client';
import { signaturesPage } from '../../../../lib/server/next/signatures';

export const load: PageServerLoad = async (event) => {
	const { org } = member(event);
	const sp = event.url.searchParams;
	const signatures = await signaturesPage(getDb(), org, {
		piece: sp.get('piece'),
		list: sp.get('list'),
		filter: sp.get('filter'),
		ward: sp.get('ward'),
		q: sp.get('q')
	});
	return { signatures };
};
