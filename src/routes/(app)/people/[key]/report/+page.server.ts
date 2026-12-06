import { error, fail, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../../lib/server/db/client';
import * as schema from '../../../../../lib/server/db/schema';
import { forOrg } from '../../../../../lib/server/db/scope';
import { answerer, flash } from '../../../../../lib/server/app/guard';
import { firstName } from '../../../../../lib/server/app/petition';
import { enterReport, reportFormFor } from '../../../../../lib/server/app/reportEntry';
import { stopMove, stopNow } from '../../../../../lib/server/app/pipeline';
import { safeBack } from '../../../../../lib/server/safeBack';
import { readGroup } from '../../../../../lib/server/mirror/screens';

/**
 * "Enter <first>'s report" as a job page (8.2): the signature collection report
 * for one of the person's bookings, for the key on Updates. Synced and moved;
 * mirror answers 403. Its save returns to where it came from.
 */
export const load: PageServerLoad = async (event) => {
	const { org } = answerer(event);
	const db = getDb();
	const key = event.params.key;
	const [person] = await forOrg(db, org.id).select(schema.person, eq(schema.person.source_key, key));
	if (!person) error(404, 'That person is not on your list.');
	const group = (await readGroup(db, org.id)) ?? org;
	const report = await reportFormFor(db, group, key, event.url.searchParams.get('booking') ?? '');
	if (!report) error(404, "That shift is not one of this person's.");
	return {
		first: firstName(person.name),
		name: person.name ?? 'Someone',
		from: safeBack(event.url.searchParams.get('from'), `/people/${encodeURIComponent(key)}`),
		report
	};
};

export const actions: Actions = {
	default: async (event) => {
		const { member, org } = answerer(event);
		const key = event.params.key!;
		const form = await event.request.formData();
		const group = (await readGroup(getDb(), org.id)) ?? org;
		const before = await stopNow(getDb(), group, key);
		const done = await enterReport(getDb(), group, member.email, key, form);
		if (!done.ok) return fail(400, { error: done.why });
		// 10.3: the note names the move.
		flash(event.cookies, done.words, undefined, await stopMove(getDb(), group, key, before, new Date(), String(form.get('booking') ?? '') || null));
		redirect(303, safeBack(form.get('from'), `/people/${encodeURIComponent(key)}`));
	}
};
