import type { PageServerLoad } from './$types';
import { getDb } from '../../../lib/server/db/client';
import { organizer } from '../../../lib/server/app/guard';
import { placesList } from '../../../lib/server/app/places';
import { todayIn } from '../../../lib/schedule/dates';
import { appEdits } from '../../../lib/server/app/mode';

export const load: PageServerLoad = async (event) => {
	const { org } = organizer(event);
	const today = todayIn(org.time_zone);
	const all = await placesList(getDb(), org.id, today, org.time_zone);
	const q = (event.url.searchParams.get('q') ?? '').trim().toLowerCase();
	return {
		today,
		q,
		places: all.filter((p) => !q || p.name.toLowerCase().includes(q) || (p.area ?? '').toLowerCase().includes(q)),
		regular: all.filter((p) => p.kind === 'place').length,
		events: all.filter((p) => p.kind === 'event').length,
		moved: appEdits(org.mode)
	};
};
