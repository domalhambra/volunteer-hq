import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../lib/server/db/client';
import { fromAskLink, linkProblem, markTokenUsed } from '../../../../lib/server/app/volunteer';
import { describeShiftByKey } from '../../../../lib/server/app/schedule';
import { answer } from '../../../../lib/server/app/book';
import { dateWords, timeWords } from '../../../../lib/schedule/dates';

async function ask(token: string) {
	const db = getDb();
	const found = await fromAskLink(db, token);
	return found ? { db, ...found } : null;
}

/** Opening the link changes nothing (Review Focus 4). Only a button does. */
export const load: PageServerLoad = async (event) => {
	const found = await ask(event.params.token);
	if (!found) return await linkProblem(getDb(), event.params.token);
	const shift = await describeShiftByKey(found.db, found.group.id, found.booking.shift_key, found.group.time_zone);
	if (!shift) error(404, 'That shift is not on the schedule any more.');
	return {
		group: found.group.name,
		where: shift.where.name,
		address: shift.where.address,
		words: `${dateWords(shift.date)}, ${timeWords(shift.start, shift.end)}`,
		state: found.booking.state,
		answered: event.url.searchParams.get('answered')
	};
};

async function reply(event: Parameters<Actions[string]>[0], a: 'yes' | 'no') {
	const found = await ask(event.params.token!);
	if (!found) return fail(404, { error: 'This link is not working.' });
	const done = await answer(found.db, found.group.id, found.group.time_zone, found.booking.source_key, a, {
		by: `volunteer:${found.booking.person_key}`,
		as: 'volunteer'
	});
	if (!done.ok) return fail(400, { error: done.why });
	await markTokenUsed(found.db, found.group.id, found.tokenId);
	redirect(303, `/a/${event.params.token}?answered=${a}`);
}

export const actions: Actions = {
	yes: (event) => reply(event, 'yes'),
	no: (event) => reply(event, 'no')
};
