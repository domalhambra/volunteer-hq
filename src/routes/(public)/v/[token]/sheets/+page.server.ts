import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../../lib/server/db/client';
import { HOLDS_SPOT } from '../../../../../lib/server/db/schema';
import { fromPersonLink, linkProblem, myShifts, startedBooking, STARTED_NOTICE } from '../../../../../lib/server/app/volunteer';
import { plansFor, saveSheetPlan } from '../../../../../lib/server/app/sheetPlan';
import { addressOnFileOf } from '../../../../../lib/server/app/moreSheets';
import { COUNT_ERROR, MAX_ASK, moreThanks } from '../../../../../lib/schedule/moreWords';
import { inLastHour, lateSheetsBooked } from '../../../../../lib/schedule/lastHour';
import { groupContact } from '../../../../../lib/schedule/contact';
import { followBookingKey } from '../../../../../lib/workbook/keys';

// Change on a booked shift (2026-12-09): the booking's sheets screen, the two choices and, after I need
// sheets, the count and the way to get them. No way-back question: the after-shift report asks it.
// An old link's `step=`, `has=` or `took=` is ignored.

const NOT_YOURS = 'That shift is not yours.';

type Link = NonNullable<Awaited<ReturnType<typeof fromPersonLink>>>;

/** The bookings named in the address, each this person's and holding a spot. Null when any is not. */
async function ownBookings(link: Link, url: URL) {
	const asked = url.searchParams.getAll('booking').filter(Boolean);
	if (!asked.length) return null;
	const mine = await myShifts(getDb(), link.group, link.person.source_key, new Date());
	// A page opened before the app stamped the Shifts row's ID still works (followBookingKey).
	const known = mine.map((m) => ({ key: m.bookingKey, shiftKey: m.shift.key, live: HOLDS_SPOT.includes(m.state) }));
	const keys = [...new Set(asked.map((k) => followBookingKey(k, link.person.source_key, known)))];
	const picked = keys.map((k) => mine.find((m) => m.bookingKey === k && HOLDS_SPOT.includes(m.state)));
	return picked.every(Boolean) ? { keys, shifts: picked as typeof mine } : null;
}

/**
 * B1 (Dennis, 2026-12-12): a booking of theirs whose shift has started goes back
 * to their page with the notice; anything else keeps the 404. Nothing is cancelled.
 */
async function startedOr404(link: Link, token: string, url: URL): Promise<never> {
	if (await startedBooking(getDb(), link.group, link.person.source_key, url.searchParams.getAll('booking'), new Date()))
		redirect(303, `/v/${token}?done=${encodeURIComponent(STARTED_NOTICE)}`);
	error(404, NOT_YOURS);
}

/** B2: the minutes until the first of these shifts that starts within the hour, else null. */
const lastHourOf = (link: Link, shifts: { shift: { date: string; start: string } }[], now: Date) =>
	shifts.map((m) => inLastHour(m.shift.date, m.shift.start, link.group.time_zone, now)).find((m) => m !== null) ?? null;

const bookingQs = (keys: string[]) => keys.map((k) => `booking=${encodeURIComponent(k)}`).join('&');

export const load: PageServerLoad = async (event) => {
	const link = await fromPersonLink(getDb(), event.params.token);
	if (!link) return await linkProblem(getDb(), event.params.token);
	if (!link.group.petition_on) error(404, 'We could not find this page.');
	const own = await ownBookings(link, event.url);
	if (!own) return await startedOr404(link, event.params.token, event.url);
	const plan = (await plansFor(getDb(), link.group.id, link.person.source_key)).find((p) => p.booking_key === own.keys[0]) ?? null;
	const saved = plan?.has === 'pickup' || plan?.has === 'dropoff' ? 'need' : plan?.has === 'have' ? 'have' : null;
	// I need sheets opens the questions by GET (`want=need`), as on the booking's Sheets step; a need answer opens on them.
	const want: 'need' | 'have' | null = event.url.searchParams.get('want') === 'need' ? 'need' : saved;
	return {
		token: event.params.token,
		group: link.group.name,
		contact: groupContact(link.group),
		keys: own.keys,
		bookingQs: bookingQs(own.keys),
		count: own.keys.length,
		want,
		/** B2: a booked shift within the hour: "I need sheets" gives way to a call or a text. */
		lastHour: lastHourOf(link, own.shifts, new Date()),
		addressOnFile: addressOnFileOf(link.person),
		typed: {
			n: saved === 'need' && plan?.sheets ? String(plan.sheets) : '',
			how: saved === 'need' ? String(plan?.has ?? '') : '',
			deliverTo: saved === 'need' && plan?.deliver_to ? plan.deliver_to : undefined,
			instructions: saved === 'need' ? (plan?.delivery_instructions ?? '') : ''
		}
	};
};

/** The bookings for an action, or the refusal to return. */
async function actionGround(event: Parameters<Actions[string]>[0]) {
	const link = await fromPersonLink(getDb(), event.params.token);
	if (!link || !link.group.petition_on) error(404, 'We could not find this page.');
	const own = await ownBookings(link, event.url);
	if (!own) {
		// B1: a page left open past the shift's start goes back with the notice, nothing saved.
		if (await startedBooking(getDb(), link.group, link.person.source_key, event.url.searchParams.getAll('booking'), new Date()))
			redirect(303, `/v/${event.params.token}?done=${encodeURIComponent(STARTED_NOTICE)}`);
		return { refusal: fail(404, { error: NOT_YOURS }) } as const;
	}
	return { link, own } as const;
}

/** Whether every one of these bookings already holds exactly this sheets answer: a repeated press changes nothing. */
async function saidAlready(link: Link, keys: string[], has: 'have' | 'pickup' | 'dropoff', count: number | null, deliverTo: string | null = null, instructions: string | null = null): Promise<boolean> {
	const plans = await plansFor(getDb(), link.group.id, link.person.source_key);
	return keys.every((k) =>
		plans.some(
			(p) =>
				p.booking_key === k &&
				p.has === has &&
				p.sheets === count &&
				(p.deliver_to ?? null) === deliverTo &&
				(p.delivery_instructions ?? null) === instructions
		)
	);
}

export const actions: Actions = {
	/** I already have sheets: saved at once, as it books at once on the Sheets step. */
	have: async (event) => {
		const g = await actionGround(event);
		if ('refusal' in g) return g.refusal;
		const { link, own } = g;
		const words = `Thanks. Your ${own.keys.length > 1 ? 'shifts show' : 'shift shows'} sheets in hand.`;
		// A second press (A7): every booking already says so, so it lands on the same page and saves nothing.
		if (await saidAlready(link, own.keys, 'have', null)) redirect(303, `/v/${event.params.token}?done=${encodeURIComponent(words)}`);
		const done = await saveSheetPlan(getDb(), link.group.id, `volunteer:${link.person.source_key}`, own.keys, { has: 'have', sheets: null, deliverTo: null, wantBy: null, pickupAt: null });
		if (!done.ok) return fail(400, { error: done.why });
		redirect(303, `/v/${event.params.token}?done=${encodeURIComponent(words)}`);
	},
	/** Save after I need sheets: the count and pickup or drop-off, as the booking saves them. */
	need: async (event) => {
		const g = await actionGround(event);
		if ('refusal' in g) return g.refusal;
		const { link, own } = g;
		const form = await event.request.formData();
		const typed = {
			n: String(form.get('n') ?? '').trim(),
			how: String(form.get('how') ?? ''),
			...(form.has('deliverTo') ? { deliverTo: String(form.get('deliverTo') ?? '').trim().slice(0, 300) } : {}),
			instructions: String(form.get('instructions') ?? '').trim().slice(0, 500)
		};
		// B2: no sheets request online for a shift that starts within the hour (a page left open past the cutoff). Nothing is saved.
		if (lastHourOf(link, own.shifts, new Date()) !== null) return fail(400, { error: lateSheetsBooked(groupContact(link.group)), late: true });
		const n = Number(typed.n);
		// B4: the message shows under the count box.
		if (!typed.n || !Number.isInteger(n) || n < 1 || n > MAX_ASK) return fail(400, { countError: COUNT_ERROR, typed });
		if (typed.how !== 'pickup' && typed.how !== 'dropoff') return fail(400, { error: 'Pick how you want to get them.', typed });
		const how = typed.how;
		const deliverTo = how === 'dropoff' ? typed.deliverTo || null : null;
		const deliveryInstructions = how === 'dropoff' ? typed.instructions || null : null;
		// A second press (A7): the same count, way, address and delivery instructions are already saved, so it lands on the same page and saves nothing.
		if (await saidAlready(link, own.keys, how, n, deliverTo, deliveryInstructions)) redirect(303, `/v/${event.params.token}?done=${encodeURIComponent(moreThanks(n, how, own.keys.length))}`);
		const done = await saveSheetPlan(getDb(), link.group.id, `volunteer:${link.person.source_key}`, own.keys, {
			has: how,
			sheets: n,
			deliverTo,
			deliveryInstructions,
			wantBy: null,
			pickupAt: null,
			...(how === 'dropoff' && !deliverTo ? { addressLater: true as const } : {})
		});
		if (!done.ok) return fail(400, { error: done.why, typed });
		// The thanks speaks only for the bookings this answer covers, never the person's other shifts (audit A2, 2026-12-09).
		redirect(303, `/v/${event.params.token}?done=${encodeURIComponent(moreThanks(n, how, own.keys.length))}`);
	}
};
