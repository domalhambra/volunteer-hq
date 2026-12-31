import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { member } from '../../../../../../lib/server/app/guard';
import { getDb } from '../../../../../../lib/server/db/client';
import { choices } from '../../../../../../lib/server/next/choices';
import { locationDetailPage } from '../../../../../../lib/server/next/locations';

export const load: PageServerLoad = async (event) => {
	const { org } = member(event);
	const db = getDb();

	const [location, formChoices] = await Promise.all([
		locationDetailPage(db, org, event.params.key),
		choices(db, org)
	]);

	if (!location) {
		error(404, 'That location is not on the schedule.');
	}

	return {
		location,
		choices: formChoices,
		initialOpen: event.url.searchParams.get('open'),
		sub: location.name
	};
};
