import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../lib/server/db/client';
import { changer, flash, member } from '../../../lib/server/app/guard';
import { petitionState, recordCheck } from '../../../lib/server/app/petition';
import { readGroup } from '../../../lib/server/mirror/screens';
import { dateWords } from '../../../lib/schedule/dates';
import { dateField } from '../../../lib/server/app/forms';

export const load: PageServerLoad = async (event) => {
	const { member: m, org } = member(event);
	const group = (await readGroup(getDb(), org.id)) ?? org;
	const s = await petitionState(getDb(), group, new Date());
	const organizerView = m.role === 'organizer';
	return {
		goal: s.goal ? { signatures: s.goal.signatures, by: s.goal.by_date ? dateWords(s.goal.by_date) : null } : null,
		numbers: s.numbers,
		pace: s.pace,
		forecast: s.forecast,
		perShift: s.perShift,
		byPlace: s.byPlace,
		holders: organizerView ? s.holders.length : null,
		organizer: organizerView,
		moved: group.mode === 'moved',
		on: group.petition_on
	};
};

export const actions: Actions = {
	check: async (event) => {
		const { member: m, org } = changer(event);
		const form = await event.request.formData();
		const date = dateField(form.get('date'));
		const checked = Number(form.get('checked'));
		const good = Number(form.get('good'));
		if (!date || !Number.isInteger(checked) || !Number.isInteger(good) || checked < 1 || good < 0 || good > checked)
			return fail(400, { error: 'Write the date, how many were checked, and how many were good (no more than were checked).' });
		const done = await recordCheck(getDb(), org.id, m.email, { date, checked, good });
		flash(event.cookies, done.words, done.change);
		redirect(303, '/petition');
	}
};
