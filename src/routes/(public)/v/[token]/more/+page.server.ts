import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../../lib/server/db/client';
import { fromPersonLink, linkProblem, publicShift, startedBooking, STARTED_NOTICE } from '../../../../../lib/server/app/volunteer';
import { canChange } from '../../../../../lib/server/app/mode';
import { addressOnFileOf, askMore, MAX_ASK, moreShiftTarget } from '../../../../../lib/server/app/moreSheets';
import { monthDayOrdinal, timeWords, weekdayWords } from '../../../../../lib/schedule/dates';
import { placeLine } from '../../../../../lib/schedule/calendarMonth';
import { COUNT_ERROR, topUpThanks } from '../../../../../lib/schedule/moreWords';

/**
 * B1 (Dennis, 2026-12-12): a booking of theirs whose shift has started (and so,
 * here, also ended, or no longer takes an ask) goes back to their page with the
 * notice. Returns otherwise, and the caller keeps its 404.
 */
async function startedGoesBack(found: Found, token: string, bookingKey: string) {
	if (await startedBooking(getDb(), found.group, found.person.source_key, [bookingKey], new Date()))
		redirect(303, `/v/${token}?done=${encodeURIComponent(STARTED_NOTICE)}`);
}

type Found = NonNullable<Awaited<ReturnType<typeof fromPersonLink>>>;

/** I need more sheets shows with the petition on, in a group whose schedule changes in the app (spec 9). */
const isOn = (group: Found['group']) => canChange(group.mode) && group.petition_on;

/** Opening the page changes nothing; Send is the POST (4.5, D2b). */
export const load: PageServerLoad = async (event) => {
	const link = await fromPersonLink(getDb(), event.params.token);
	if (!link) return await linkProblem(getDb(), event.params.token);
	if (!isOn(link.group)) error(404, 'Not found');
	const rawShift = event.url.searchParams.get('shift')?.trim() ?? '';
	if (!rawShift) redirect(303, `/v/${event.params.token}`);
	const target = await moreShiftTarget(getDb(), link.group, link.person.source_key, rawShift, new Date());
	if (!target) {
		await startedGoesBack(link, event.params.token, rawShift);
		error(404, 'Not found');
	}
	const place = placeLine(publicShift(target.view)).title;
	return {
		token: event.params.token,
		group: link.group.name,
		shiftKey: target.bookingKey,
		subline: `For ${place} on ${weekdayWords(target.view.date)}, ${monthDayOrdinal(target.view.date)}, ${timeWords(target.view.start, target.view.end)}.`,
		sameDay: target.sameDay,
		addressOnFile: addressOnFileOf(link.person)
	};
};

export const actions: Actions = {
	send: async (event) => {
		const found = await fromPersonLink(getDb(), event.params.token);
		if (!found) error(404, 'We could not find this link. Check that it was copied whole, or ask the person who sent it.');
		if (!isOn(found.group)) error(404, 'Not found');
		const form = await event.request.formData();
		const rawShift = (event.url.searchParams.get('shift') ?? String(form.get('shift') ?? '')).trim();
		const now = new Date();
		const target = await moreShiftTarget(getDb(), found.group, found.person.source_key, rawShift, now);
		if (!target) {
			await startedGoesBack(found, event.params.token, rawShift);
			error(404, 'Not found');
		}
		const typed = {
			n: String(form.get('n') ?? '').trim(),
			how: String(form.get('how') ?? ''),
			instructions: String(form.get('instructions') ?? '').trim().slice(0, 500)
		};
		const n = Number(typed.n);
		// B4: the message shows under the count box.
		if (!typed.n || !Number.isInteger(n) || n < 1 || n > MAX_ASK) return fail(400, { countError: COUNT_ERROR, typed });
		if (typed.how !== 'pickup' && typed.how !== 'dropoff') return fail(400, { error: 'Pick how you want to get them.', typed });
		const how = typed.how;
		await askMore(
			getDb(),
			found.group,
			found.person.source_key,
			{
				bookingKey: target.bookingKey,
				count: n,
				how,
				deliveryInstructions: how === 'dropoff' ? typed.instructions || null : null
			},
			now
		);
		const place = placeLine(publicShift(target.view)).title;
		redirect(303, `/v/${event.params.token}?done=${encodeURIComponent(topUpThanks(n, how, { place, date: target.view.date, sameDay: target.sameDay }))}`);
	}
};
