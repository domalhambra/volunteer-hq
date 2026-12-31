import type { PageServerLoad } from './$types';
import { member } from '../../../../../lib/server/app/guard';
import { getDb } from '../../../../../lib/server/db/client';
import { locationsListPage } from '../../../../../lib/server/next/locations';

export const load: PageServerLoad = async (event) => {
	const { org } = member(event);
	const db = getDb();
	const sp = event.url.searchParams;

	const locations = await locationsListPage(db, org, {
		tab: sp.get('tab'),
		sort: sp.get('sort'),
		dir: sp.get('dir')
	});

	return {
		locations,
		sub: `${locations.recurringCount + locations.oneOffCount} locations`
	};
};
