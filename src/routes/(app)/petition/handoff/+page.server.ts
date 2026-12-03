import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../lib/server/db/client';
import { changer, flash } from '../../../../lib/server/app/guard';
import { logHandoff } from '../../../../lib/server/app/petition';
import { peopleList } from '../../../../lib/server/app/people';
import { dateField } from '../../../../lib/server/app/forms';
import { todayIn } from '../../../../lib/schedule/dates';

export const load: PageServerLoad = async (event) => {
	const { org } = changer(event);
	const today = todayIn(org.time_zone);
	return { today, people: (await peopleList(getDb(), org.id, today)).map((p) => ({ key: p.key, name: p.name })), person: event.url.searchParams.get('person') ?? '' };
};

export const actions: Actions = {
	default: async (event) => {
		const { member, org } = changer(event);
		const form = await event.request.formData();
		const date = dateField(form.get('date'));
		const what = form.get('what') === 'Picked up' ? 'Picked up' : 'Dropped off';
		const num = (k: string) => (String(form.get(k) ?? '').trim() === '' ? null : Number(form.get(k)));
		if (!date) return fail(400, { error: 'Pick the date.' });
		const done = await logHandoff(getDb(), org.id, member.email, {
			personKey: String(form.get('person') ?? ''),
			date,
			what,
			other: String(form.get('other') ?? ''),
			sheets: num('sheets'),
			signatures: num('signatures'),
			where: String(form.get('where') ?? '').trim() || null
		});
		if (!done) return fail(400, { error: 'Pick whose sheets these are.' });
		flash(event.cookies, done.words, done.change);
		redirect(303, '/petition/sheets');
	}
};
