import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../lib/server/db/client';
import { changer, flash } from '../../../../lib/server/app/guard';
import { addPlace, checkNewPlace } from '../../../../lib/server/app/places';
import { placeFrom } from '../../../../lib/server/app/forms';
import { todayIn } from '../../../../lib/schedule/dates';

export const load: PageServerLoad = async (event) => {
	changer(event);
	return {};
};

export const actions: Actions = {
	default: async (event) => {
		const { member, org } = changer(event);
		const p = placeFrom(await event.request.formData());
		const problem = checkNewPlace(p);
		if (problem) return fail(400, { error: problem });
		const done = await addPlace(getDb(), org.id, member.email, p, todayIn(org.time_zone));
		if ('error' in done) return fail(400, { error: done.error });
		flash(event.cookies, done.words, done.change);
		redirect(303, `/places/${encodeURIComponent(done.key)}`);
	}
};
