import { error, fail, redirect } from '@sveltejs/kit';
import { safeBack } from '../../../lib/server/safeBack';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../lib/server/db/client';
import { answerer, flash, organizer } from '../../../lib/server/app/guard';
import { whoFits } from '../../../lib/server/app/refill';
import { answer, placePerson } from '../../../lib/server/app/book';
import { snoozeItem } from '../../../lib/server/app/needs';
import { clockAt, dateWords, timeWords, todayIn, whenWords, zonedInstant } from '../../../lib/schedule/dates';
import { appEdits, canChange } from '../../../lib/server/app/mode';

export const load: PageServerLoad = async (event) => {
	const { org } = organizer(event);
	const key = event.url.searchParams.get('shift') ?? '';
	const today = todayIn(org.time_zone);
	const found = await whoFits(getDb(), org.id, key, org.time_zone, { today });
	if (!found) error(404, 'That shift is not on the schedule.');
	const s = found.shift;
	return {
		...found,
		key,
		/** A job opened from another page returns there (G23). */
		from: safeBack(event.url.searchParams.get('from'), ''),
		heading: `Fill ${s.open} ${s.open === 1 ? 'spot' : 'spots'} at ${s.where.name}`,
		when: `${whenWords(s.date, today)}, ${dateWords(s.date)}, ${timeWords(s.start, s.end)}.${found.area ? ` ${found.area}.` : ''}`,
		state: s.people.length ? `${s.people.map((p) => `${p.short} is ${p.state === 'pencilled' ? 'tentative' : p.state}`).join('. ')}.` : 'Nobody else is on this shift.',
		/** The same people, each with the sheet tag after the status word (8.1). */
		onShift: s.people.map((p) => ({ key: p.bookingKey, short: p.short, status: p.state === 'pencilled' ? 'tentative' : p.state, sheet: p.sheet })),
		moved: appEdits(org.mode),
		/** Book and the answers: a synced group's answers go into its workbook. */
		canAnswer: canChange(org.mode),
		// "Avery E. cancelled yesterday at 5:20 pm: sick."
		opened: found.opened
			? found.opened.who === null
				? `This spot opened ${whenWords(todayIn(org.time_zone, found.opened.when), today)} at ${clockAt(found.opened.when, org.time_zone)}.`
				: `${found.opened.who} cancelled ${whenWords(todayIn(org.time_zone, found.opened.when), today)} at ${clockAt(found.opened.when, org.time_zone)}${found.opened.why ? `: ${found.opened.why}` : ''}.`
			: null
	};
};

export const actions: Actions = {
	book: async (event) => {
		const { member, org } = answerer(event);
		const form = await event.request.formData();
		const done = await placePerson(getDb(), org.id, org.time_zone, {
			personKey: String(form.get('person')),
			shiftKey: String(form.get('shift')),
			source: 'organizer',
			by: member.email
		});
		if (!done.ok) return fail(400, { error: done.why });
		flash(event.cookies, done.words, done.change);
		redirect(303, safeBack(form.get('from'), `/refill?shift=${encodeURIComponent(done.shiftKey)}`));
	},
	answer: async (event) => {
		const { member, org } = answerer(event);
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
