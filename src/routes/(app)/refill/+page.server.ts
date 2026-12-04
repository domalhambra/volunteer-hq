import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../lib/server/db/client';
import { changer, flash, organizer } from '../../../lib/server/app/guard';
import { whoFits } from '../../../lib/server/app/refill';
import { answer, placePerson } from '../../../lib/server/app/book';
import { snoozeItem } from '../../../lib/server/app/needs';
import { clockAt, dateWords, timeWords, todayIn, whenWords, zonedInstant } from '../../../lib/schedule/dates';
import { canChange } from '../../../lib/server/app/mode';

export const load: PageServerLoad = async (event) => {
	const { org } = organizer(event);
	const key = event.url.searchParams.get('shift') ?? '';
	const found = await whoFits(getDb(), org.id, key);
	if (!found) error(404, 'That shift is not on the schedule.');
	const today = todayIn(org.time_zone);
	const s = found.shift;
	const lost = s.gone.find((p) => p.state === 'cancelled' || p.state === 'moved');
	return {
		...found,
		key,
		title: lost ? `Who can take ${lost.short.split(' ')[0]}'s spot?` : 'Who can fill this spot?',
		when: `${s.where.name}, ${whenWords(s.date, today)}, ${dateWords(s.date)}, ${timeWords(s.start, s.end)}.`,
		state: `${s.people.map((p) => `${p.short} is ${p.state === 'pencilled' ? 'pencilled in' : p.state}`).join('. ')}${s.people.length ? '. ' : ''}${s.open} ${s.open === 1 ? 'spot' : 'spots'} open.`,
		moved: canChange(org.mode),
		// "Avery E. cancelled yesterday at 5:20 pm: sick."
		opened: found.opened
			? `${found.opened.who} cancelled ${whenWords(todayIn(org.time_zone, found.opened.when), today)} at ${clockAt(found.opened.when, org.time_zone)}${found.opened.why ? `: ${found.opened.why}` : ''}.`
			: null
	};
};

export const actions: Actions = {
	book: async (event) => {
		const { member, org } = changer(event);
		const form = await event.request.formData();
		const done = await placePerson(getDb(), org.id, org.time_zone, {
			personKey: String(form.get('person')),
			shiftKey: String(form.get('shift')),
			source: 'organizer',
			by: member.email
		});
		if (!done.ok) return fail(400, { error: done.why });
		flash(event.cookies, done.words, done.change);
		redirect(303, `/refill?shift=${encodeURIComponent(done.shiftKey)}`);
	},
	answer: async (event) => {
		const { member, org } = changer(event);
		const form = await event.request.formData();
		const a = String(form.get('answer')) === 'yes' ? 'yes' : 'no';
		const done = await answer(getDb(), org.id, org.time_zone, String(form.get('booking')), a, { by: member.email, as: 'organizer' });
		if (!done.ok) return fail(400, { error: done.why });
		flash(event.cookies, done.words, done.change);
		redirect(303, `/refill?shift=${encodeURIComponent(done.shiftKey)}`);
	},
	leave: async (event) => {
		const { org } = organizer(event);
		const key = String((await event.request.formData()).get('shift') ?? '');
		const m = /:(\d{4}-\d{2}-\d{2}):(\d{2}:\d{2})-/.exec(key);
		await snoozeItem(getDb(), org.id, `opened:${key}`, m ? zonedInstant(m[1], m[2], org.time_zone) : new Date(Date.now() + 7 * 86_400_000));
		flash(event.cookies, 'Left open. It stays on the schedule as an open spot.');
		redirect(303, '/schedule');
	}
};
