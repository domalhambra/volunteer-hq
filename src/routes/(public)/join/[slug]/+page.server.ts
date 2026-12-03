import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../lib/server/db/client';
import { groupBySlug, matchOrAdd, openSpots, storeAnswers } from '../../../../lib/server/app/volunteer';
import { inGroup } from '../../../../lib/server/app/history';
import { placePerson } from '../../../../lib/server/app/book';
import { dateWords, timeWords, todayIn } from '../../../../lib/schedule/dates';

const AREAS = ['Northwest', 'Northeast', 'Southeast', 'Southwest'];

export const load: PageServerLoad = async (event) => {
	const group = await groupBySlug(getDb(), event.params.slug);
	if (!group) error(404, 'This sign-up page is not open.');
	const spots = await openSpots(getDb(), group, new Date(), 21);
	return {
		group: group.name,
		areas: AREAS,
		spots: spots.map((s) => ({ key: s.key, where: s.where, address: s.address, words: `${dateWords(s.date)}, ${timeWords(s.start, s.end)}`, open: s.open })),
		done: event.url.searchParams.get('done'),
		missed: Number(event.url.searchParams.get('missed') ?? 0)
	};
};

export const actions: Actions = {
	default: async (event) => {
		const db = getDb();
		const group = await groupBySlug(db, event.params.slug);
		if (!group) return fail(404, { error: 'This sign-up page is not open.', name: '', email: '', phone: '' });
		const form = await event.request.formData();
		// A field people never see. A form that fills it is a robot.
		if (String(form.get('website') ?? '')) redirect(303, `/join/${event.params.slug}?done=0`);
		const name = String(form.get('name') ?? '').trim().slice(0, 120);
		const email = String(form.get('email') ?? '').trim().slice(0, 200) || null;
		const phone = String(form.get('phone') ?? '').trim().slice(0, 40) || null;
		const areas = form.getAll('area').map(String).filter((a) => AREAS.includes(a));
		const note = String(form.get('note') ?? '').trim().slice(0, 1000);
		const picked = form.getAll('shift').map(String).slice(0, 10);
		if (!name) return fail(400, { error: 'Write your name.', name, email, phone });
		if (!email && !phone) return fail(400, { error: 'Write an email address or a phone number, so the organizer can reach you.', name, email, phone });
		if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(400, { error: 'That email address does not look right.', name, email, phone });
		const today = todayIn(group.time_zone);
		const person = await inGroup(db, group.id, async (t) => {
			const { person } = await matchOrAdd(t, group.id, { name, email, phone }, 'Sign-up page');
			const answers = [
				...(areas.length ? [{ question: 'Parts of town', answer: areas.join(', ') }] : []),
				...(note ? [{ question: 'Anything to know', answer: note }] : [])
			];
			await storeAnswers(t, group.id, person.source_key, 'Sign-up page', { name, email, phone }, answers, today);
			return person;
		});
		const open = new Set((await openSpots(db, group, new Date(), 21)).map((s) => s.key));
		let booked = 0;
		let missed = 0;
		for (const key of picked) {
			if (!open.has(key)) {
				missed++;
				continue;
			}
			const done = await placePerson(db, group.id, group.time_zone, { personKey: person.source_key, shiftKey: key, source: 'signup', by: `volunteer:${person.source_key}` });
			if (done.ok) booked++;
			else missed++;
		}
		redirect(303, `/join/${event.params.slug}?done=${booked}&missed=${missed}`);
	}
};
