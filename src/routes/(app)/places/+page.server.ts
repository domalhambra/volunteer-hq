import type { PageServerLoad } from './$types';
import { getDb } from '../../../lib/server/db/client';
import { organizer } from '../../../lib/server/app/guard';
import { AREAS } from '../../../lib/server/app/people';
import { placesList } from '../../../lib/server/app/places';
import { todayIn } from '../../../lib/schedule/dates';

export const load: PageServerLoad = async (event) => {
	const { org } = organizer(event);
	const today = todayIn(org.time_zone);
	const all = await placesList(getDb(), org.id, today);
	const q = (event.url.searchParams.get('q') ?? '').trim().toLowerCase();
	const found = all.filter(
		(p) =>
			!q ||
			p.name.toLowerCase().includes(q) ||
			(p.area ?? '').toLowerCase().includes(q) ||
			(p.address ?? '').toLowerCase().includes(q)
	);
	// The parts of town in the data (counted over every place, whatever the search), the four in their usual order, then any other; "none" is "Not set".
	const present = [...new Set(all.map((p) => p.area?.trim()).filter((a): a is string => !!a))];
	const inPart = (p: { area: string | null }, part: string) => (part === 'none' ? !p.area?.trim() : p.area?.trim() === part);
	const parts = [
		...AREAS.filter((a) => present.includes(a)),
		...present.filter((a) => !AREAS.includes(a)).sort((a, b) => a.localeCompare(b)),
		...(all.some((p) => !p.area?.trim()) ? ['none'] : [])
	].map((part) => ({
		part,
		count: all.filter((p) => inPart(p, part)).length
	}));
	const asked = event.url.searchParams.get('part') ?? '';
	const part = parts.some((x) => x.part === asked) ? asked : '';
	return {
		today,
		q,
		part,
		parts,
		total: all.length,
		places: part ? found.filter((p) => inPart(p, part)) : found,
		regular: all.filter((p) => p.kind === 'place').length,
		events: all.filter((p) => p.kind === 'event').length,
		moved: org.mode === 'moved'
	};
};
