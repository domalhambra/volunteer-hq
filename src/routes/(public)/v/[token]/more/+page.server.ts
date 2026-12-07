import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../../lib/server/db/client';
import { fromPersonLink, linkProblem } from '../../../../../lib/server/app/volunteer';
import { canChange } from '../../../../../lib/server/app/mode';
import { askMore, MAX_ASK } from '../../../../../lib/server/app/moreSheets';
import { moreThanks } from '../../../../../lib/schedule/moreWords';

type Found = NonNullable<Awaited<ReturnType<typeof fromPersonLink>>>;

/** I need more sheets shows with the petition on, in a group whose schedule changes in the app (spec 9). */
const isOn = (group: Found['group']) => canChange(group.mode) && group.petition_on;

/** Opening the page changes nothing; Send is the POST (4.5). */
export const load: PageServerLoad = async (event) => {
	const link = await fromPersonLink(getDb(), event.params.token);
	if (!link) return await linkProblem(getDb(), event.params.token);
	if (!isOn(link.group)) error(404, 'Not found');
	return { token: event.params.token, group: link.group.name };
};

export const actions: Actions = {
	send: async (event) => {
		const found = await fromPersonLink(getDb(), event.params.token);
		if (!found) error(404, 'We could not find this link. Check that it was copied whole, or ask the person who sent it.');
		if (!isOn(found.group)) error(404, 'Not found');
		const form = await event.request.formData();
		const typed = { n: String(form.get('n') ?? '').trim(), how: String(form.get('how') ?? '') };
		const n = Number(typed.n);
		if (!typed.n || !Number.isInteger(n) || n < 1 || n > MAX_ASK) return fail(400, { error: 'Type how many sheets you would like.', typed });
		if (typed.how !== 'pickup' && typed.how !== 'dropoff') return fail(400, { error: 'Pick how you want to get them.', typed });
		const done = await askMore(getDb(), found.group, found.person.source_key, { count: n, how: typed.how }, new Date());
		redirect(303, `/v/${event.params.token}?done=${encodeURIComponent(moreThanks(n, typed.how, done.comingShifts))}`);
	}
};
