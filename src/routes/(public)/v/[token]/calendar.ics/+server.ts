import { error } from '@sveltejs/kit';
import { getDb } from '../../../../../lib/server/db/client';
import { fromPersonLink, myShifts } from '../../../../../lib/server/app/volunteer';
import { zonedInstant } from '../../../../../lib/schedule/dates';
import { placeLine } from '../../../../../lib/schedule/calendarMonth';
import { icsFor } from '../../../../../lib/schedule/ics';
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
	const events = picked.map((m) => {
		const s = m.shift;
		const place = placeLine(s);
		return {
			uid: uidOf(m.bookingKey),
			start: zonedInstant(s.date, s.start, group.time_zone),
			// With no end time the event has no end (the file leaves DTEND out).
			end: s.end ? zonedInstant(s.date, s.end, group.time_zone) : zonedInstant(s.date, s.start, group.time_zone),
			title: `Petition shift: ${place.title}`,
			where: place.confirm ? place.title : [place.title, s.address].filter(Boolean).join(', '),
			notes: place.confirm ? [place.note] : []
		};
	});
	return new Response(icsFor(events, now), {
		headers: { 'content-type': 'text/calendar; charset=utf-8', 'content-disposition': 'attachment; filename="my-shifts.ics"', 'cache-control': 'private, no-store' }
	});
};
