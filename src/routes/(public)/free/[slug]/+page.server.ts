import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../lib/server/db/client';
import { groupBySlug, matchOrAdd, nextMonday, saveFree } from '../../../../lib/server/app/volunteer';
import { inGroup } from '../../../../lib/server/app/history';
import { addDays, dateWords } from '../../../../lib/schedule/dates';

const AREAS = ['Northwest', 'Northeast', 'Southeast', 'Southwest'];
const TIMES = ['Mornings', 'Afternoons', 'Evenings', 'Any time'];

/** The shared page shows nothing about any person and fills nothing in (spec section 9). */
export const load: PageServerLoad = async (event) => {
	const group = await groupBySlug(getDb(), event.params.slug);
	if (!group) error(404, 'This page is not open.');
	const monday = nextMonday(group.time_zone, new Date());
	return {
		group: group.name,
		range: `${dateWords(monday)} to ${dateWords(addDays(monday, 6))}`,
		areas: AREAS,
		times: TIMES,
		done: event.url.searchParams.get('done') === '1'
	};
};

export const actions: Actions = {
	default: async (event) => {
		const db = getDb();
		const group = await groupBySlug(db, event.params.slug);
		if (!group) return fail(404, { error: 'This page is not open.' });
		const form = await event.request.formData();
		if (String(form.get('website') ?? '')) redirect(303, `/free/${event.params.slug}?done=1`);
		const email = String(form.get('email') ?? '').trim().toLowerCase().slice(0, 200);
		const name = String(form.get('name') ?? '').trim().slice(0, 120);
		if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(400, { error: 'Write your email address, so the answer reaches your organizer.' });
		const days = form.getAll('day').map(Number).filter((d) => d >= 1 && d <= 7);
		if (!days.length) return fail(400, { error: 'Pick at least one day, or close this page if no day works.' });
		const times = form.getAll('time').map(String).filter((t) => TIMES.includes(t)).join(', ');
		const areas = form.getAll('area').map(String).filter((a) => AREAS.includes(a)).join(', ');
		const monday = nextMonday(group.time_zone, new Date());
		await inGroup(db, group.id, async (t) => {
			const { person } = await matchOrAdd(t, group.id, { name: name || email, email, phone: null }, 'When are you free');
			await saveFree(t, group.id, person.source_key, person.name, monday, { days, times, areas });
		});
		redirect(303, `/free/${event.params.slug}?done=1`);
	}
};
