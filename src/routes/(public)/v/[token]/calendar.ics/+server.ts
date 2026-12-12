import { error } from '@sveltejs/kit';
import { getDb } from '../../../../../lib/server/db/client';
import { fromPersonLink, myShifts } from '../../../../../lib/server/app/volunteer';
import { icsFor, shiftCalendarEvent } from '../../../../../lib/schedule/ics';
import type { RequestHandler } from './$types';

/** The uid stays the same for a booking, so a calendar that takes the file twice updates the event. */
const uidOf = (bookingKey: string) => `${bookingKey}@volunteer-hq.shifts`;

/**
 * The person's own coming bookings as a calendar file (spec 4.7): every one, or just the
 * `?b=<bookingKey>` ones. Found by the token alone, like the page; a booking that is not
 * theirs, or not coming, is a 404.
 */
export const GET: RequestHandler = async (event) => {
	const db = getDb();
	const link = await fromPersonLink(db, event.params.token);
	if (!link) error(404, 'We could not find this link.');
	const { group, person } = link;
	const now = new Date();
	// myShifts reads every group query through forOrg and returns only this person's bookings.
	const coming = (await myShifts(db, group, person.source_key, now)).filter((m) => m.state !== 'cancelled');
	const asked = event.url.searchParams.getAll('b');
	const picked = asked.length ? coming.filter((m) => asked.includes(m.bookingKey)) : coming;
	if (!picked.length || (asked.length && asked.some((b) => !coming.some((m) => m.bookingKey === b)))) error(404, 'We could not find that shift.');
	const events = picked.map((m) => shiftCalendarEvent(m.shift, group.time_zone, uidOf(m.bookingKey)));
	return new Response(icsFor(events, now), {
		headers: { 'content-type': 'text/calendar; charset=utf-8', 'content-disposition': 'attachment; filename="my-shifts.ics"', 'cache-control': 'private, no-store' }
	});
};
