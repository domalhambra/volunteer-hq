import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../lib/server/db/client';
import { changer, flash, organizer } from '../../../lib/server/app/guard';
import { contactFirst, groupLabels, peopleList, personLine } from '../../../lib/server/app/people';
import { answer } from '../../../lib/server/app/book';
import { CONTACT_KINDS, logContact, type ContactKind } from '../../../lib/server/app/personEdit';
import { todayIn } from '../../../lib/schedule/dates';
import { appEdits } from '../../../lib/server/app/mode';
import { callList } from '../../../lib/server/app/callList';

const SHOWS = ['contact', 'new', 'free', 'all'] as const;
type Show = (typeof SHOWS)[number];

export const load: PageServerLoad = async (event) => {
	const { org } = organizer(event);
	const now = new Date();
	const today = todayIn(org.time_zone, now);
	const all = await peopleList(getDb(), org.id, today, now);
	const groups = await groupLabels(getDb(), org.id, all);
	const askedGroup = event.url.searchParams.get('group') ?? '';
	const group = groups.some((g) => g.id === askedGroup) ? askedGroup : '';
	const everyone = group ? all.filter((p) => p.groups.includes(group)) : all;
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
		group,
		groups,
		groupTotal: all.length,
		people: shown.map((p) => ({ ...p, line: personLine(p, today) })),
		moved: appEdits(org.mode),
		// Who to call: people who fit an open spot, not booked, not said no.
		fitting: (await callList(getDb(), org.id, today, now)).filter((r) => r.best && r.tier !== 'booked' && r.tier !== 'said-no').length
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
		redirect(303, viewUrl(form));
	},
	coming: (event) => answerAction(event, 'confirm'),
	cant: (event) => answerAction(event, 'cancel')
};

/** Coming is a confirm and Can't make it is a cancel, the same as on the schedule. */
async function answerAction(event: Parameters<Actions[string]>[0], action: 'confirm' | 'cancel') {
	const { member, org } = changer(event);
	const form = await event.request.formData();
	const done = await answer(getDb(), org.id, org.time_zone, String(form.get('booking') ?? ''), action, {
		by: member.email,
		as: 'organizer'
	});
	if (done.ok) flash(event.cookies, done.words, done.change);
	else flash(event.cookies, done.why);
	redirect(303, viewUrl(form));
}

/** The People view a form was posted from: show, group and search carried back, never the action's own query. */
function viewUrl(form: FormData) {
	const back = new URLSearchParams();
	for (const k of ['group', 'show', 'q']) {
		const v = String(form.get(k) ?? '');
		if (v) back.set(k, v);
	}
	const qs = back.toString();
	return qs ? `/people?${qs}` : '/people';
}
