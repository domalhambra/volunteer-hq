import { fail, redirect } from '@sveltejs/kit';
import { safeBack } from '../../../../lib/server/safeBack';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../lib/server/db/client';
import { changer, flash } from '../../../../lib/server/app/guard';
import { addPerson } from '../../../../lib/server/app/personEdit';

export const load: PageServerLoad = async (event) => {
	changer(event);
	// A buddy request that matched no one opens this with the name typed (Requested buddy).
	return { from: safeBack(event.url.searchParams.get('from'), ''), name: (event.url.searchParams.get('name') ?? '').slice(0, 80) };
};

export const actions: Actions = {
	default: async (event) => {
		const { member, org } = changer(event);
		const form = await event.request.formData();
		const name = String(form.get('name') ?? '').trim();
		const phone = String(form.get('phone') ?? '');
		const email = String(form.get('email') ?? '');
		if (!name) return fail(400, { error: 'Write the name first.', phone, email });
		const done = await addPerson(getDb(), org.id, member.email, { name, phone, email });
		flash(event.cookies, done.words, done.change);
		redirect(303, safeBack(form.get('from'), `/people/${encodeURIComponent(done.key)}`));
	}
};
