import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../../lib/server/db/client';
import { fromPersonLink, linkProblem, myShifts } from '../../../../../lib/server/app/volunteer';
import { answer } from '../../../../../lib/server/app/book';
import { addNote } from '../../../../../lib/server/app/personEdit';
import { appEdits } from '../../../../../lib/server/app/mode';
import { dateWords, timeWords } from '../../../../../lib/schedule/dates';

async function who(token: string) {
	const found = await fromPersonLink(getDb(), token);
	if (!found) error(404, 'We could not find this link. Check that it was copied whole, or ask the person who sent it.');
	return found;
}

/**
 * Opening this page changes nothing: a mail scanner that follows the link only
 * reads it (Review Focus 4). The change is the button's POST.
 */
export const load: PageServerLoad = async (event) => {
	const link = await fromPersonLink(getDb(), event.params.token);
	if (!link) return await linkProblem(getDb(), event.params.token);
	const { group, person } = link;
	const key = event.url.searchParams.get('booking') ?? '';
	const mine = await myShifts(getDb(), group, person.source_key, new Date());
	const m = mine.find((x) => x.bookingKey === key);
	if (!m) error(404, 'That shift is not on your list.');
	return {
		token: event.params.token,
		booking: key,
		where: m.shift.where,
		words: `${dateWords(m.shift.date)}, ${timeWords(m.shift.start, m.shift.end)}`,
		state: m.state,
		done: !!event.url.searchParams.get('done'),
		// I want another spot instead releases this spot when a new one is picked: moved groups only.
		moved: appEdits(group.mode),
		group: group.name
	};
};

const self = (token: string, booking: string, done = false) =>
	`/v/${token}/cant?booking=${encodeURIComponent(booking)}${done ? '&done=1' : ''}`;

async function mineOrFail(token: string, key: string) {
	const found = await who(token);
	const mine = await myShifts(getDb(), found.group, found.person.source_key, new Date());
	return mine.some((x) => x.bookingKey === key) ? found : null;
}

export const actions: Actions = {
	cancel: async (event) => {
		const key = event.url.searchParams.get('booking') ?? '';
		const found = await mineOrFail(event.params.token, key);
		if (!found) return fail(404, { error: 'That shift is not on your list.' });
		const done = await answer(getDb(), found.group.id, found.group.time_zone, key, 'cancel', { by: `volunteer:${found.person.source_key}`, as: 'volunteer' });
		if (!done.ok) return fail(400, { error: done.why });
		redirect(303, self(event.params.token, key, true));
	},
	putback: async (event) => {
		const key = event.url.searchParams.get('booking') ?? '';
		const found = await mineOrFail(event.params.token, key);
		if (!found) return fail(404, { error: 'That shift is not on your list.' });
		const done = await answer(getDb(), found.group.id, found.group.time_zone, key, 'putback', { by: `volunteer:${found.person.source_key}`, as: 'volunteer' });
		if (!done.ok) return fail(400, { error: `${done.why} Pick another spot below.` });
		redirect(303, `/v/${event.params.token}?done=${encodeURIComponent('You are back on the shift.')}`);
	},
	why: async (event) => {
		const key = event.url.searchParams.get('booking') ?? '';
		const found = await mineOrFail(event.params.token, key);
		if (!found) return fail(404, { error: 'That shift is not on your list.' });
		const text = String((await event.request.formData()).get('why') ?? '').trim().slice(0, 500);
		if (text) await addNote(getDb(), found.group.id, `volunteer:${found.person.source_key}`, found.person.source_key, `Could not make a shift: ${text}`);
		redirect(303, `/v/${event.params.token}?done=${encodeURIComponent('Thank you for telling us.')}`);
	}
};
