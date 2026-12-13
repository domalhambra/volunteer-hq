import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../../lib/server/db/client';
import { fromPersonLink, linkProblem, myShifts, startedBooking, STARTED_NOTICE } from '../../../../../lib/server/app/volunteer';
import { and, eq, gte } from 'drizzle-orm';
import * as schema from '../../../../../lib/server/db/schema';
import { forOrg } from '../../../../../lib/server/db/scope';
import { answer } from '../../../../../lib/server/app/book';
import { addNote } from '../../../../../lib/server/app/personEdit';
import { appEdits } from '../../../../../lib/server/app/mode';
import { dateWords, timeWords } from '../../../../../lib/schedule/dates';
import { followBookingKey } from '../../../../../lib/workbook/keys';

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
	const mine = await myShifts(getDb(), group, person.source_key, new Date());
	const key = followBookingKey(event.url.searchParams.get('booking') ?? '', person.source_key, known(mine));
	const m = mine.find((x) => x.bookingKey === key);
	if (!m) {
		await startedGoesBack(link, event.params.token, event.url);
		error(404, 'That shift is not on your list.');
	}
	return {
		token: event.params.token,
		booking: key,
		where: m.shift.where,
		words: `${dateWords(m.shift.date)}, ${timeWords(m.shift.start, m.shift.end)}`,
		state: m.state,
		done: !!event.url.searchParams.get('done'),
		// I want a different shift instead releases this spot when a new one is picked: moved groups only.
		moved: appEdits(group.mode),
		group: group.name
	};
};

/**
 * B1 (Dennis, 2026-12-12): their own shift that has started goes back to their
 * page with the notice, and nothing changes (C2: never cancelled by the app).
 * Returns when the booking is not theirs, so the caller keeps its 404.
 */
async function startedGoesBack(link: { group: Parameters<typeof startedBooking>[1]; person: { source_key: string } }, token: string, url: URL) {
	if (await startedBooking(getDb(), link.group, link.person.source_key, [url.searchParams.get('booking') ?? ''], new Date()))
		redirect(303, `/v/${token}?done=${encodeURIComponent(STARTED_NOTICE)}`);
}

const self = (token: string, booking: string, done = false) =>
	`/v/${token}/cant?booking=${encodeURIComponent(booking)}${done ? '&done=1' : ''}`;

/** A page opened before the app stamped the Shifts row's ID still works (followBookingKey). A cancelled booking counts: Put me back needs it. */
const known = (mine: Awaited<ReturnType<typeof myShifts>>) =>
	mine.map((m) => ({ key: m.bookingKey, shiftKey: m.shift.key, live: true }));

/** The person and the booking's current key, or null when it is not on their list. */
async function mineOrFail(token: string, asked: string) {
	const found = await who(token);
	const mine = await myShifts(getDb(), found.group, found.person.source_key, new Date());
	const key = followBookingKey(asked, found.person.source_key, known(mine));
	if (mine.some((x) => x.bookingKey === key)) return { ...found, key };
	// B1: a page left open past the shift's start: back to their page with the notice.
	if (await startedBooking(getDb(), found.group, found.person.source_key, [asked], new Date())) redirect(303, `/v/${token}?done=${encodeURIComponent(STARTED_NOTICE)}`);
	return null;
}

export const actions: Actions = {
	cancel: async (event) => {
		const found = await mineOrFail(event.params.token, event.url.searchParams.get('booking') ?? '');
		if (!found) return fail(404, { error: 'That shift is not on your list.' });
		const { key } = found;
		// A double tap: already off this shift is the same done page, with no error box.
		const mine = await myShifts(getDb(), found.group, found.person.source_key, new Date());
		if (mine.find((x) => x.bookingKey === key)?.state === 'cancelled') redirect(303, self(event.params.token, key, true));
		const done = await answer(getDb(), found.group.id, found.group.time_zone, key, 'cancel', { by: `volunteer:${found.person.source_key}`, as: 'volunteer' });
		if (!done.ok) return fail(400, { error: done.why });
		redirect(303, self(event.params.token, key, true));
	},
	putback: async (event) => {
		const found = await mineOrFail(event.params.token, event.url.searchParams.get('booking') ?? '');
		if (!found) return fail(404, { error: 'That shift is not on your list.' });
		const { key } = found;
		// A double tap: already back on the shift is the same done page, with no error box.
		const now = (await myShifts(getDb(), found.group, found.person.source_key, new Date())).find((x) => x.bookingKey === key);
		if (now && (now.state === 'booked' || now.state === 'confirmed')) redirect(303, `/v/${event.params.token}?done=${encodeURIComponent('You are back on the shift.')}`);
		const done = await answer(getDb(), found.group.id, found.group.time_zone, key, 'putback', { by: `volunteer:${found.person.source_key}`, as: 'volunteer' });
		if (!done.ok) return fail(400, { error: `${done.why} Pick a different shift below.` });
		redirect(303, `/v/${event.params.token}?done=${encodeURIComponent('You are back on the shift.')}`);
	},
	why: async (event) => {
		const found = await mineOrFail(event.params.token, event.url.searchParams.get('booking') ?? '');
		if (!found) return fail(404, { error: 'That shift is not on your list.' });
		const text = String((await event.request.formData()).get('why') ?? '').trim().slice(0, 500);
		// A double tap: the same note from the same person a moment ago is not added again.
		const nt = schema.note;
		const twin = text && (await forOrg(getDb(), found.group.id).select(nt, and(eq(nt.person_key, found.person.source_key), eq(nt.by, `volunteer:${found.person.source_key}`), eq(nt.text, `Could not make a shift: ${text}`), gte(nt.at, new Date(Date.now() - 10 * 60_000))))).length > 0;
		if (text && !twin) await addNote(getDb(), found.group.id, `volunteer:${found.person.source_key}`, found.person.source_key, `Could not make a shift: ${text}`);
		redirect(303, `/v/${event.params.token}?done=${encodeURIComponent('Thank you for telling us.')}`);
	}
};
