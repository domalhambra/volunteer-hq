import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../lib/server/db/client';
import { fromPersonLink, mayBook, myShifts, openSpots } from '../../../../lib/server/app/volunteer';
import { appEdits, writesWorkbook } from '../../../../lib/server/app/mode';
import { answer, placePerson } from '../../../../lib/server/app/book';
import { dateWords, timeWords } from '../../../../lib/schedule/dates';

const HOURS_48 = 48 * 3_600_000;

async function who(token: string) {
	const found = await fromPersonLink(getDb(), token);
	if (!found) error(404, 'This link is not working. Ask your organizer for a new one.');
	return found;
}

export const load: PageServerLoad = async (event) => {
	const { group, person } = await who(event.params.token);
	const now = new Date();
	const mine = await myShifts(getDb(), group, person.source_key, now);
	const spots = await openSpots(getDb(), group, now, 14, person.source_key);
	// A synced group: Confirmed waits for the check-in (D4), and booking waits for the Setup form (D12).
	const synced = writesWorkbook(group.mode);
	const setupNeeded = !(await mayBook(getDb(), group, person.source_key));
	return {
		group: group.name,
		// "When are you free" is open only in a moved group.
		slug: appEdits(group.mode) ? group.slug : null,
		setupNeeded,
		setupUrl: setupNeeded ? group.setup_form_url : null,
		token: event.params.token,
		first: (person.name ?? '').split(' ')[0] || 'there',
		mine: mine.map((m) => ({
			...m,
			canConfirm: !synced && m.state === 'booked' && m.start.getTime() - now.getTime() < HOURS_48,
			words: `${dateWords(m.shift.date)}, ${timeWords(m.shift.start, m.shift.end)}`
		})),
		spots: spots.map((s) => ({ ...s, words: `${dateWords(s.date)}, ${timeWords(s.start, s.end)}` })),
		done: event.url.searchParams.get('done')
	};
};

const back = (token: string, done: string) => `/v/${token}?done=${encodeURIComponent(done)}`;

export const actions: Actions = {
	confirm: async (event) => {
		const { group, person } = await who(event.params.token);
		const key = String((await event.request.formData()).get('booking') ?? '');
		const mine = await myShifts(getDb(), group, person.source_key, new Date());
		if (!mine.some((m) => m.bookingKey === key)) return fail(404, { error: 'That shift is not yours.' });
		const done = await answer(getDb(), group.id, group.time_zone, key, 'confirm', { by: `volunteer:${person.source_key}`, as: 'volunteer' });
		if (!done.ok) return fail(400, { error: done.why });
		redirect(303, back(event.params.token, 'Thank you. You are down as coming.'));
	},
	take: async (event) => {
		const { group, person } = await who(event.params.token);
		const shift = String((await event.request.formData()).get('shift') ?? '');
		const open = await openSpots(getDb(), group, new Date(), 14, person.source_key);
		if (!open.some((s) => s.key === shift)) return fail(400, { error: 'That spot is not open any more.' });
		const done = await placePerson(getDb(), group.id, group.time_zone, {
			personKey: person.source_key,
			shiftKey: shift,
			source: 'volunteer',
			by: `volunteer:${person.source_key}`
		});
		if (!done.ok) return fail(400, { error: done.why });
		redirect(303, back(event.params.token, 'You took the spot. It is on your list below.'));
	}
};
