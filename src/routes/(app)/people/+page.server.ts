import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../lib/server/db/client';
import { changer, flash, organizer } from '../../../lib/server/app/guard';
import { contactFirst, peopleList, personLine } from '../../../lib/server/app/people';
import { CONTACT_KINDS, logContact, type ContactKind } from '../../../lib/server/app/personEdit';
import { todayIn } from '../../../lib/schedule/dates';

const SHOWS = ['contact', 'new', 'free', 'all'] as const;
type Show = (typeof SHOWS)[number];

export const load: PageServerLoad = async (event) => {
	const { org } = organizer(event);
	const today = todayIn(org.time_zone);
	const everyone = await peopleList(getDb(), org.id, today);
	const lists: Record<Show, typeof everyone> = {
		contact: contactFirst(everyone, today),
		new: everyone.filter((p) => p.isNew),
		free: everyone.filter((p) => p.freeThisWeek && !p.placedThisWeek),
		all: everyone
	};
	const asked = event.url.searchParams.get('show') as Show | null;
	const show: Show = asked && SHOWS.includes(asked) ? asked : lists.contact.length ? 'contact' : 'all';
	const q = (event.url.searchParams.get('q') ?? '').trim().toLowerCase();
	const shown = lists[show].filter(
		(p) =>
			!q ||
			p.name.toLowerCase().includes(q) ||
			(p.email ?? '').includes(q) ||
			(p.phone ?? '').replace(/\D/g, '').includes(q.replace(/\D/g, '') || '\u0000')
	);
	return {
		total: everyone.length,
		counts: Object.fromEntries(SHOWS.map((s) => [s, lists[s].length])) as Record<Show, number>,
		show,
		q,
		people: shown.map((p) => ({ ...p, line: personLine(p, today) })),
		moved: org.mode === 'moved'
	};
};

export const actions: Actions = {
	contact: async (event) => {
		const { member, org } = changer(event);
		const form = await event.request.formData();
		const key = String(form.get('person') ?? '');
		const kind = String(form.get('kind') ?? '') as ContactKind;
		if (!(kind in CONTACT_KINDS)) return fail(400, { error: 'Pick what happened.' });
		const done = await logContact(getDb(), org.id, member.email, key, kind);
		if (!done) return fail(404, { error: 'That person is not on your list.' });
		flash(event.cookies, done.words, done.change);
		redirect(303, `/people${event.url.search}`);
	}
};
