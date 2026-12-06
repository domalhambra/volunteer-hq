import { error, fail, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import type { Actions, PageServerLoad, RequestEvent } from './$types';
import { getDb } from '../../../../lib/server/db/client';
import * as schema from '../../../../lib/server/db/schema';
import { forOrg } from '../../../../lib/server/db/scope';
import { changer, flash } from '../../../../lib/server/app/guard';
import { chooseCount, sheetCounts, type CountFrom } from '../../../../lib/server/app/sheetCounts';
import { safeBack } from '../../../../lib/server/safeBack';

/** The two counts for a booking (G13), or null. */
async function pairOf(orgId: string, bookingKey: string) {
	const [report] = await forOrg(getDb(), orgId).select(schema.shift_report, eq(schema.shift_report.booking_key, bookingKey));
	if (!report) return null;
	return (await sheetCounts(getDb(), orgId, report.person_key)).find((c) => c.bookingKey === bookingKey) ?? null;
}

/** "A different number" (G13): "How many sheets came back?" for one booking whose two counts differ. */
export const load: PageServerLoad = async (event) => {
	const { org } = changer(event);
	const booking = event.url.searchParams.get('booking') ?? '';
	const pair = await pairOf(org.id, booking);
	if (!pair) error(404, 'There are not two sheet counts for that shift.');
	return { pair, back: safeBack(event.url.searchParams.get('from'), '/updates') };
};

async function save(event: RequestEvent, from: CountFrom | null, n?: number) {
	const { member, org } = changer(event);
	const form = await event.request.formData();
	const booking = String(form.get('booking') ?? '');
	const chosen = from ?? (['report', 'run'].includes(String(form.get('from'))) ? (String(form.get('from')) as CountFrom) : null);
	if (!chosen) return fail(400, { error: 'Choose which count is right.', sheets: '' });
	let count = n;
	if (chosen === 'other') {
		const raw = String(form.get('sheets') ?? '').trim();
		count = /^\d+$/.test(raw) ? Number(raw) : undefined;
		if (count === undefined) return fail(400, { error: 'Write the count as a whole number.', sheets: raw });
	}
	const done = await chooseCount(getDb(), org.id, member.email, booking, chosen, count);
	if (!done || !done.ok) {
		const why = done ? done.why : 'There are not two sheet counts for that shift any more.';
		// A press from Updates posts here with no booking in the address, so this page cannot show the words:
		// they go back with the screen it came from.
		if (!event.url.searchParams.get('booking')) {
			flash(event.cookies, why);
			redirect(303, safeBack(form.get('back'), '/updates'));
		}
		return fail(done ? 400 : 404, { error: why, sheets: '' });
	}
	flash(event.cookies, done.words, done.change);
	redirect(303, safeBack(form.get('back'), '/updates'));
}

export const actions: Actions = {
	/** "Alex's 5 is right" or "Shay's 6 is right": `from` is `run` or `report`. */
	choose: (event) => save(event, null),
	/** "A different number": the count typed here, saved from `other`. */
	other: (event) => save(event, 'other')
};
