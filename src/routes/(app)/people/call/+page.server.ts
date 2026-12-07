import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../lib/server/db/client';
import { answerer, flash, organizer } from '../../../../lib/server/app/guard';
import { callList } from '../../../../lib/server/app/callList';
import { CONTACT_KINDS, logContact, type ContactKind } from '../../../../lib/server/app/personEdit';
import { todayIn } from '../../../../lib/schedule/dates';
import { TIERS } from '../../../../lib/schedule/fit';
import { appEdits, canChange } from '../../../../lib/server/app/mode';
import { nextStopFor } from '../../../../lib/server/app/pipeline';

export const load: PageServerLoad = async (event) => {
	const { org } = organizer(event);
	const now = new Date();
	const today = todayIn(org.time_zone, now);
	const rows = await callList(getDb(), org.id, today, org.time_zone, now);
	const counts = Object.fromEntries(TIERS.map((t) => [t, rows.filter((r) => r.tier === t).length]));
	return {
		/** Next in the pipeline, at the foot (Task 15). */
		nextStop: await nextStopFor(getDb(), org, 'call'),
		today,
		rows,
		counts,
		fitting: rows.filter((r) => r.best && r.tier !== 'booked' && r.tier !== 'said-no').length,
		missing: rows.filter((r) => r.flags.phoneMissing || r.flags.phoneCheck).length,
		moved: appEdits(org.mode),
		// A call is logged in synced and moved groups: the log is the app's own (`answerer`).
		canAnswer: canChange(org.mode)
	};
};

export const actions: Actions = {
	/** "Left a message" or "We talked", from the list: the same history line as a person's page. */
	contact: async (event) => {
		const { member, org } = answerer(event);
		const form = await event.request.formData();
		const kind = String(form.get('kind') ?? '') as ContactKind;
		if (!(kind in CONTACT_KINDS)) return fail(400, { error: 'Pick what happened.' });
		const done = await logContact(getDb(), org.id, member.email, String(form.get('person') ?? ''), kind);
		if (!done) return fail(404, { error: 'That person is not on your list.' });
		flash(event.cookies, done.words, done.change);
		redirect(303, '/people/call');
	}
};
