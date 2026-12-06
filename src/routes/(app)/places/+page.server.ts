import type { PageServerLoad } from './$types';
import { getDb } from '../../../lib/server/db/client';
import { organizer } from '../../../lib/server/app/guard';
import { placesList } from '../../../lib/server/app/places';
import { todayIn } from '../../../lib/schedule/dates';
import { appEdits } from '../../../lib/server/app/mode';

const KINDS = ['all', 'places', 'events'] as const;
type Kind = (typeof KINDS)[number];

export const load: PageServerLoad = async (event) => {
	const { org } = organizer(event);
	const today = todayIn(org.time_zone);
	const all = await placesList(getDb(), org.id, today, org.time_zone);
	const q = (event.url.searchParams.get('q') ?? '').trim().toLowerCase();
	const asked = event.url.searchParams.get('kind') as Kind | null;
	const kind: Kind = asked && KINDS.includes(asked) ? asked : 'all';
	const regular = all.filter((p) => p.kind === 'place').length;
	const events = all.filter((p) => p.kind === 'event').length;
	const ofKind = (p: (typeof all)[number]) => kind === 'all' || (kind === 'events') === (p.kind === 'event');
	return {
		today,
		q,
		kind,
		counts: { all: all.length, places: regular, events },
		places: all.filter((p) => ofKind(p) && (!q || p.name.toLowerCase().includes(q) || (p.area ?? '').toLowerCase().includes(q))),
		regular,
		events,
		moved: appEdits(org.mode)
	};
};
