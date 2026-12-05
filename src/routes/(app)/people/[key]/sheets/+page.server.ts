import { error, fail, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../../lib/server/db/client';
import * as schema from '../../../../../lib/server/db/schema';
import { HOLDS_SPOT } from '../../../../../lib/server/db/schema';
import { forOrg } from '../../../../../lib/server/db/scope';
import { answerer, flash } from '../../../../../lib/server/app/guard';
import { firstName } from '../../../../../lib/server/app/petition';
import { answerForPerson } from '../../../../../lib/server/app/sheetsAnswer';
import { planFor } from '../../../../../lib/server/app/sheetPlan';
import { safeBack } from '../../../../../lib/server/safeBack';
import { readGroup } from '../../../../../lib/server/mirror/screens';
import { dateWords, timeWords } from '../../../../../lib/schedule/dates';

/**
 * "Answer for <first>" as a job page (8.2): the sheets questions for one of
 * the person's bookings, for the dialog and for the Answer for key on Updates
 * and Who has sheets. Its save returns to where it came from.
 */
export const load: PageServerLoad = async (event) => {
	const { org } = answerer(event);
	const db = getDb();
	const key = event.params.key;
	const bookingKey = event.url.searchParams.get('booking') ?? '';
	const scoped = forOrg(db, org.id);
	const [booking] = bookingKey ? await scoped.select(schema.booking, eq(schema.booking.source_key, bookingKey)) : [];
	if (!booking || booking.person_key !== key || !HOLDS_SPOT.includes(booking.state)) error(404, 'That shift is not one of this person\'s.');
	const [[person], [shift]] = await Promise.all([
		scoped.select(schema.person, eq(schema.person.source_key, key)),
		scoped.select(schema.shift, eq(schema.shift.source_key, booking.shift_key))
	]);
	if (!person) error(404, 'That person is not on your list.');
	const group = (await readGroup(db, org.id)) ?? org;
	const plan = await planFor(db, org.id, bookingKey);
	const home = [person.home_address, person.unit].map((v) => (v ?? '').trim()).filter(Boolean).join(', ');
	const back = `/people/${encodeURIComponent(key)}`;
	return {
		first: firstName(person.name),
		name: person.name ?? 'Someone',
		booking: bookingKey,
		from: safeBack(event.url.searchParams.get('from'), back),
		when: shift ? `${dateWords(shift.date)}, ${timeWords(shift.start_time, shift.end_time)}` : null,
		values: {
			has: plan?.has && plan.has !== 'unsure' ? plan.has : null,
			sheets: plan?.sheets ?? null,
			deliverTo: plan?.deliver_to ?? home,
			wantBy: plan?.want_by ?? shift?.date ?? '',
			pickupAt: plan?.pickup_at ?? ''
		},
		spots: group.drop_spots.map((s) => s.name),
		printOwn: group.print_own
	};
};

export const actions: Actions = {
	default: async (event) => {
		const { member, org } = answerer(event);
		const key = event.params.key!;
		const form = await event.request.formData();
		const done = await answerForPerson(getDb(), org.id, member.email, key, form);
		if (!done.ok) return fail(400, { error: done.why });
		flash(event.cookies, done.words, done.change);
		redirect(303, safeBack(form.get('from'), `/people/${encodeURIComponent(key)}`));
	}
};
