import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../lib/server/db/client';
import { findByPhoneOrEmail, groupForJoin, matchOrAdd, mayBook, openSpots, storeAnswers } from '../../../../lib/server/app/volunteer';
import { inGroup } from '../../../../lib/server/app/history';
import { placePerson } from '../../../../lib/server/app/book';
import { writesWorkbook } from '../../../../lib/server/app/mode';
import type { Db } from '../../../../lib/server/db/client';
import type * as schema from '../../../../lib/server/db/schema';
import { dateWords, timeWords, todayIn } from '../../../../lib/schedule/dates';

type Group = typeof schema.org.$inferSelect;
const FULL = 'This shift is full. Every spot is taken.';
const NOT_FOUND = 'We could not find you. Ask your organizer for the Setup form, or use the link they sent you.';

const AREAS = ['Northwest', 'Northeast', 'Southeast', 'Southwest'];

// The fallback's picker: the next 14 days, the same as the personal link. Where, when and how many are open; never who.
const spotWords = async (db: Db, group: Group) =>
	(await openSpots(db, group, new Date(), 14)).map((s) => ({
		key: s.key,
		date: s.date,
		start: s.start,
		end: s.end,
		where: s.where,
		address: s.address,
		part: s.part,
		words: `${dateWords(s.date)}, ${timeWords(s.start, s.end)}`,
		open: s.open
	}));

export const load: PageServerLoad = async (event) => {
	const group = await groupForJoin(getDb(), event.params.slug);
	if (!group) error(404, 'This sign-up page is not open.');
	// A synced group: find yourself by phone or email first (D13). No spots before that.
	if (writesWorkbook(group.mode)) return { group: group.name, fallback: true, areas: [], spots: [], done: null, missed: 0 };
	const spots = await openSpots(getDb(), group, new Date(), 21);
	return {
		fallback: false,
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
		const group = await groupForJoin(db, event.params.slug);
		if (!group) return fail(404, { error: 'This sign-up page is not open.', name: '', email: '', phone: '' });
		const form = await event.request.formData();
		// A field people never see. A form that fills it is a robot.
		if (String(form.get('website') ?? '')) redirect(303, `/join/${event.params.slug}?done=0`);
		if (writesWorkbook(group.mode)) return fallback(db, group, form);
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

/**
 * A synced group's sign-up page (D13): what someone typed finds a person already
 * on People, by phone or email; then they pick one open spot, booked Tentative
 * and flagged for an organizer. It never adds a person, shows nothing about the
 * person (not even a name), and cannot cancel or change a booking. Someone not
 * found, or without the Setup form on file, is sent to the Setup form. Both look
 * the same from outside, so the page never says who is on People.
 */
async function fallback(db: Db, group: Group, form: FormData) {
	const who = String(form.get('who') ?? '').trim().slice(0, 200);
	if (!who) return fail(400, { error: 'Write your phone number or email address.', who });
	const found = await findByPhoneOrEmail(db, group.id, who);
	if (!found || !(await mayBook(db, group, found.personKey))) {
		// The address is checked as https:// when an organizer saves it.
		if (group.setup_form_url) redirect(303, group.setup_form_url, { external: true });
		return fail(400, { error: NOT_FOUND, who });
	}
	const spots = await spotWords(db, group);
	const shift = String(form.get('shift') ?? '');
	if (!shift) return { step: 'pick', who, spots };
	const picked = spots.find((s) => s.key === shift);
	if (!picked) return fail(400, { error: 'That spot is not open any more. Pick another.', step: 'pick', who, spots });
	const done = await placePerson(db, group.id, group.time_zone, { personKey: found.personKey, shiftKey: shift, source: 'fallback', by: `volunteer:${found.personKey}` });
	if (!done.ok) {
		// Another refusal could name a shift the person holds: say only that it did not work.
		const why = done.why === FULL ? `${FULL} Pick another.` : 'That spot could not be booked. Pick another, or use the link your organizer sent you.';
		return fail(400, { error: why, step: 'pick', who, spots: await spotWords(db, group) });
	}
	return { booked: { where: picked.where, words: picked.words } };
}
