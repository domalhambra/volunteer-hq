import { error, fail, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import * as schema from '../../../../lib/server/db/schema';
import { HOLDS_SPOT } from '../../../../lib/server/db/schema';
import { forOrg } from '../../../../lib/server/db/scope';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../lib/server/db/client';
import { countFull, fromPersonLink, linkProblem, mayBook, myShifts, openSpots } from '../../../../lib/server/app/volunteer';
import { appEdits, canChange, writesWorkbook } from '../../../../lib/server/app/mode';
import { answer, takeNotes, takeSpots } from '../../../../lib/server/app/book';
import { dateWords, timeWords, todayIn, weekdayWords } from '../../../../lib/schedule/dates';
import { plansFor } from '../../../../lib/server/app/sheetPlan';
import { reportDue } from '../../../../lib/server/app/report';
import { sheetLine } from '../../../../lib/schedule/sheets';
import { floating, parseSpotQuery, spotFilter } from '../../../../lib/schedule/spotFilter';

const HOURS_48 = 48 * 3_600_000;

async function who(token: string) {
	const found = await fromPersonLink(getDb(), token);
	if (!found) error(404, 'We could not find this link. Check that it was copied whole, or ask the person who sent it.');
	return found;
}

export const load: PageServerLoad = async (event) => {
	// A link the organizer turned off shows the way back; one the app never made is a plain 404.
	const link = await fromPersonLink(getDb(), event.params.token);
	if (!link) return await linkProblem(getDb(), event.params.token);
	const { group, person } = link;
	const now = new Date();
	const mine = await myShifts(getDb(), group, person.source_key, now);
	const open = await openSpots(getDb(), group, now, 14, person.source_key);
	const query = parseSpotQuery(event.url.searchParams);
	const { shown, total } = spotFilter(open, query, todayIn(group.time_zone, now));
	// A synced group: Confirmed waits for the check-in (D4), and booking waits for the Setup form (D12).
	const synced = writesWorkbook(group.mode);
	const moved = appEdits(group.mode);
	const setupNeeded = !(await mayBook(getDb(), group, person.source_key));
	// The spot being swapped out: one of this person's own, moved groups only.
	const swapKey = moved ? (event.url.searchParams.get('swap') ?? '') : '';
	const swap = swapKey && mine.some((m) => m.bookingKey === swapKey && m.state !== 'cancelled') ? swapKey : null;
	// What the person already holds, so a spot at the same time can be greyed. A spot being swapped out does not count.
	const held = mine
		.filter((m) => m.state !== 'cancelled' && m.bookingKey !== swap)
		.map((m) => floating(m.shift.date, m.shift.start, m.shift.end));
	const today = todayIn(group.time_zone, now);
	const plans = group.petition_on ? await plansFor(getDb(), group.id, person.source_key) : [];
	// G21: a report due leads the page; the first one, oldest first.
	const due = canChange(group.mode) ? (await reportDue(getDb(), group, person.source_key, now))[0] : undefined;
	return {
		group: group.name,
		report: due ? { bookingKey: due.bookingKey, started: due.started, question: `How did it go at ${due.shift.where} on ${weekdayWords(due.shift.date)}?` } : null,
		petitionOn: group.petition_on,
		// "When are you free" is open only in a moved group.
		slug: moved ? group.slug : null,
		moved,
		setupNeeded,
		setupUrl: setupNeeded ? group.setup_form_url : null,
		token: event.params.token,
		first: (person.name ?? '').split(' ')[0] || 'there',
		mine: mine.map((m) => ({
			...m,
			canConfirm: !synced && m.state === 'booked' && m.start.getTime() - now.getTime() < HOURS_48,
			words: `${dateWords(m.shift.date)}, ${timeWords(m.shift.start, m.shift.end)}`,
			sheets: sheetLine(plans.find((p) => p.booking_key === m.bookingKey) ?? null, today),
			sheetsAnswered: plans.some((p) => p.booking_key === m.bookingKey && p.has && p.has !== 'unsure')
		})),
		spots: shown,
		total,
		held,
		query,
		swap,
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
		const form = await event.request.formData();
		const posted = [...new Set(form.getAll('shift').map(String).filter(Boolean))];
		if (!posted.length) return fail(400, { error: 'Check at least one spot first.' });
		// Each posted spot must still be one this person could take.
		const open = new Set((await openSpots(getDb(), group, new Date(), 14, person.source_key)).map((s) => s.key));
		// The report's Go again row posts has=have when the sheets were kept: the sheets question opens on Has sheets (PF29).
		const kept = form.get('has') === 'have' ? '&has=have' : '';
		const asked = posted.filter((k) => open.has(k));
		const swap = String(form.get('swap') ?? '') || null;
		const done = await takeSpots(getDb(), group.id, group.time_zone, {
			personKey: person.source_key,
			shiftKeys: asked,
			swap,
			by: `volunteer:${person.source_key}`
		});
		if (!done.booked.length) return fail(400, { error: 'Those spots are not open any more.' });
		// Full when booked: the ones left out for being full, and the ones that filled during the post.
		const full = (await countFull(getDb(), group, posted.filter((k) => !open.has(k)), person.source_key)) + done.full;
		const other = posted.length - asked.length + done.gone - full;
		const n = done.booked.length;
		// The petition is on: ask about sheets for the spots just taken (5.1).
		if (group.petition_on) {
			const taken = await forOrg(getDb(), group.id).select(schema.booking, eq(schema.booking.person_key, person.source_key));
			const keys = taken.filter((b) => done.booked.includes(b.shift_key) && HOLDS_SPOT.includes(b.state)).map((b) => b.source_key);
			if (keys.length) {
				const missed = takeNotes(done.skipped, full, other).filter(Boolean).join(' ');
				redirect(303, `/v/${event.params.token}/sheets?${keys.map((k) => `booking=${encodeURIComponent(k)}`).join('&')}&step=has&took=1${kept}${missed ? `&note=${encodeURIComponent(missed)}` : ''}`);
			}
		}
		const words = [
			`You took ${n} ${n === 1 ? 'spot' : 'spots'}. They are on your list below.`,
			...takeNotes(done.skipped, full, other)
		];
		redirect(303, back(event.params.token, words.filter(Boolean).join(' ')));
	}
};
