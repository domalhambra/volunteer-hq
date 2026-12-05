import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../lib/server/db/client';
import { changer, flash } from '../../../../lib/server/app/guard';
import { priorityChoices, setPriorities, weekPlan } from '../../../../lib/server/app/week';
import { dateWords, mondayOf, todayIn } from '../../../../lib/schedule/dates';

const mondayFrom = (url: URL, zone: string) => {
	const asked = url.searchParams.get('week') ?? '';
	return mondayOf(/^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : todayIn(zone));
};

export const load: PageServerLoad = async (event) => {
	const { org } = changer(event);
	const monday = mondayFrom(event.url, org.time_zone);
	const plan = await weekPlan(getDb(), org.id, monday, org.time_zone);
	const row = plan.row;
	return {
		monday,
		range: dateWords(monday),
		choices: await priorityChoices(getDb(), org.id, monday),
		current: [1, 2, 3, 4].map((r) => (row ? (row as Record<string, unknown>)[`place_or_event_${r}_key`] as string | null : null)),
		note: row?.notes ?? ''
	};
};

export const actions: Actions = {
	default: async (event) => {
		const { member, org } = changer(event);
		const monday = mondayFrom(event.url, org.time_zone);
		const form = await event.request.formData();
		const keys = [1, 2, 3, 4].map((r) => String(form.get(`p${r}`) ?? '') || null);
		const done = await setPriorities(getDb(), org.id, member.email, monday, keys, String(form.get('note') ?? ''));
		flash(event.cookies, done.words, done.change);
		redirect(303, `/week?week=${monday}`);
	}
};
