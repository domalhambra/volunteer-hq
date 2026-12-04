import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../lib/server/db/client';
import { changer, flash, member } from '../../../lib/server/app/guard';
import { petitionNeedsFrom, petitionState, recordCheck } from '../../../lib/server/app/petition';
import { readGroup } from '../../../lib/server/mirror/screens';
import { dateField } from '../../../lib/server/app/forms';
import { canChange } from '../../../lib/server/app/mode';

export const load: PageServerLoad = async (event) => {
	const { member: m, org } = member(event);
	const group = (await readGroup(getDb(), org.id)) ?? org;
	const s = await petitionState(getDb(), group, new Date());
	const organizerView = m.role === 'organizer';
	return {
		today: s.today,
		// A goal of no signatures is no goal: every ratio on the page divides by it.
		goal: s.goal && s.goal.signatures > 0 ? { signatures: s.goal.signatures, byDate: s.goal.by_date } : null,
		numbers: s.numbers,
		pace: s.pace,
		history: s.history,
		next7: s.next7,
		perShift: s.perShift,
		byPlace: s.byPlace,
		validRate: s.validRate,
		estimateValid: s.estimateValid,
		heldOver10: s.heldOver10,
		sheetsOut: s.holders.reduce((n, h) => n + h.sheetsOut, 0),
		holders: s.holders.length,
		needCount: organizerView && group.petition_on ? petitionNeedsFrom(s, group).length : null,
		organizer: organizerView,
		moved: canChange(group.mode),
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
