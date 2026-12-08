import { error, fail, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../../lib/server/db/client';
import * as schema from '../../../../../lib/server/db/schema';
import { HOLDS_SPOT, type ReturnHow, type SheetHas } from '../../../../../lib/server/db/schema';
import { forOrg } from '../../../../../lib/server/db/scope';
import { fromPersonLink, linkProblem, myShifts } from '../../../../../lib/server/app/volunteer';
import { plansFor, saveReturn, saveSheetPlan } from '../../../../../lib/server/app/sheetPlan';
import { dateWords, timeWords, todayIn } from '../../../../../lib/schedule/dates';
import { sheetsOutFrom } from '../../../../../lib/schedule/handoffs';
import { returnLine, sheetLine } from '../../../../../lib/schedule/sheets';
import { parseCount } from '../../../../../lib/schedule/counts';
import { followBookingKey } from '../../../../../lib/workbook/keys';

const NOT_YOURS = 'That shift is not yours.';
const HAS: readonly SheetHas[] = ['have', 'print', 'pickup', 'dropoff', 'unsure'];
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const text = (v: FormDataEntryValue | string | null | undefined) => (String(v ?? '').trim() === '' ? null : String(v).trim());

type Link = NonNullable<Awaited<ReturnType<typeof fromPersonLink>>>;

/** The address on People, with the unit, or null. */
const homeOf = (p: Link['person']) => [p.home_address, p.unit].map(text).filter(Boolean).join(', ') || null;

/** The bookings named in the address, each this person's and holding a spot, with how each reads. Null when any is not. */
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

/** Everything a step needs, or a refusal: the petition off is a missing page. */
async function ground(token: string, url: URL) {
	const link = await fromPersonLink(getDb(), token);
	if (!link || !link.group.petition_on) return null;
	const own = await ownBookings(link, url);
	return { link, own };
}

const back = (token: string, keys: string[], step: string, more = '') =>
	`/v/${token}/sheets?${keys.map((k) => `booking=${encodeURIComponent(k)}`).join('&')}&step=${step}${more}`;

/** "Thank you. Sheets: …" from the plan as saved (5.2, 5.6). */
async function thanks(group: Link['group'], personKey: string, keys: string[], now: Date) {
	const plan = (await plansFor(getDb(), group.id, personKey)).find((p) => p.booking_key === keys[0]) ?? null;
	const sheets = sheetLine(plan, todayIn(group.time_zone, now));
	const way = plan ? returnLine(plan.return_how, plan.return_where) : null;
	return `Thank you. Sheets: ${sheets}.${way ? ` ${way}.` : ''}`;
}

export const load: PageServerLoad = async (event) => {
	const link = await fromPersonLink(getDb(), event.params.token);
	if (!link) return await linkProblem(getDb(), event.params.token);
	if (!link.group.petition_on) error(404, 'We could not find this page.');
	const { group, person } = link;
	const own = await ownBookings(link, event.url);
	if (!own) error(404, NOT_YOURS);
	const asked = event.url.searchParams.get('step');
	const step = asked === 'details' || asked === 'back' ? asked : 'has';
	const hasParam = event.url.searchParams.get('has');
	const has = HAS.find((h) => h === hasParam && h !== 'unsure') ?? null;
	if (step === 'details' && !has) error(404, 'We could not find this page.');

	const scoped = forOrg(getDb(), group.id);
	const out = sheetsOutFrom(await scoped.select(schema.handoff, eq(schema.handoff.person_key, person.source_key)));
	const plans = (await plansFor(getDb(), group.id, person.source_key)).filter((p) => own.keys.includes(p.booking_key));
	const plan = plans.find((p) => p.booking_key === own.keys[0]) ?? null;
	const home = homeOf(person);
	const spots = group.drop_spots.map((s) => s.name);
	const first = own.shifts[0];
	const justTook = event.url.searchParams.get('took') === '1';
	const days = own.shifts.map((m) => m.shift.date).sort();

	// S3: the way back preselected from the answer (P3); the address a pickup would come to.
	const how: ReturnHow = plan?.return_how ?? 'later';
	const pickupAddress = (how === 'pickup' ? plan?.return_where : null) ?? plan?.deliver_to ?? home ?? '';
	const dropRow = !spots.length
		? 'dropoff'
		: `dropoff:${spots.find((s) => s.toLowerCase() === (plan?.return_where ?? '').trim().toLowerCase()) ?? spots[0]}`;
	const chosen = how === 'pickup' ? 'pickup' : how === 'dropoff' ? dropRow : how;

	return {
		token: event.params.token,
		group: group.name,
		step,
		has,
		bookingQs: own.keys.map((k) => `booking=${encodeURIComponent(k)}`).join('&'),
		several: own.keys.length > 1,
		// Only right after a take (5.1); through Change the screen opens on the question.
		took: !justTook ? null : own.keys.length > 1 ? `You took ${own.keys.length} spots. They are on your list.` : `You took the spot. ${first.shift.where}, ${dateWords(first.shift.date)}, ${timeWords(first.shift.start, first.shift.end)}.`,
		missed: justTook ? (event.url.searchParams.get('note') ?? '').slice(0, 600) || null : null,
		printOwn: group.print_own,
		spots,
		sheetsOnRecord: out > 0 ? out : null,
		home,
		count: plan?.sheets ?? (out > 0 && has === 'have' ? out : null),
		wantBy: plan?.want_by ?? days[0] ?? '',
		pickupAt: plan?.pickup_at ?? '',
		way: { chosen, pickupAddress, spots }
	};
};

/** The bookings for an action, or the refusal to return. */
async function actionGround(event: Parameters<Actions[string]>[0]) {
	const g = await ground(event.params.token, event.url);
	if (!g) error(404, 'We could not find this page.');
	if (!g.own) return { refusal: fail(404, { error: NOT_YOURS }) } as const;
	return { ...g, own: g.own } as const;
}

export const actions: Actions = {
	has: async (event) => {
		const g = await actionGround(event);
		if ('refusal' in g) return g.refusal;
		const posted = String((await event.request.formData()).get('has') ?? '');
		const has = HAS.find((h) => h === posted);
		if (!has) return fail(400, { error: 'Choose one of the answers.' });
		const { link, own } = g;
		if (has === 'unsure') {
			const done = await saveSheetPlan(getDb(), link.group.id, `volunteer:${link.person.source_key}`, own.keys, { has, sheets: null, deliverTo: null, wantBy: null, pickupAt: null });
			if (!done.ok) return fail(400, { error: done.why });
			redirect(303, back(event.params.token, own.keys, 'back'));
		}
		redirect(303, back(event.params.token, own.keys, 'details', `&has=${has}`));
	},
	details: async (event) => {
		const g = await actionGround(event);
		if ('refusal' in g) return g.refusal;
		const { link, own } = g;
		const form = await event.request.formData();
		const has = HAS.find((h) => h === String(form.get('has') ?? '') && h !== 'unsure');
		if (!has) return fail(400, { error: 'Choose one of the answers.' });
		// Skip this keeps the answer and leaves the details out, a drop-off with no address yet; only Next needs one.
		const skip = form.get('skip') !== null;
		const typed = text(form.get('sheets'));
		// The shared count rule; a bad count reaches saveSheetPlan as NaN, which refuses it.
		const parsed = skip ? null : parseCount(typed);
		const sheets = parsed === undefined ? NaN : parsed;
		const spots = link.group.drop_spots.map((s) => s.name);
		const spot = text(form.get('pickup_at'));
		const wantBy = text(form.get('want_by'));
		const deliverTo = has === 'dropoff' && !skip ? (form.get('where') === 'home' ? homeOf(link.person) : text(form.get('other'))) : null;
		const done = await saveSheetPlan(getDb(), link.group.id, `volunteer:${link.person.source_key}`, own.keys, {
			has,
			sheets: sheets as number | null,
			deliverTo,
			wantBy: wantBy && ISO_DAY.test(wantBy) ? wantBy : null,
			pickupAt: !skip && has === 'pickup' && spot && spots.includes(spot) ? spot : null,
			...(skip && has === 'dropoff' ? { addressLater: true as const } : {})
		});
		if (!done.ok) return fail(400, { error: done.why });
		redirect(303, back(event.params.token, own.keys, 'back'));
	},
	back: async (event) => {
		const g = await actionGround(event);
		if ('refusal' in g) return g.refusal;
		const { link, own } = g;
		const form = await event.request.formData();
		if (form.get('skip') === null) {
			const [kind, ...rest] = String(form.get('way') ?? '').split(':');
			const name = rest.join(':');
			const how = (['pickup', 'dropoff', 'handover', 'later'] as const).find((h) => h === kind);
			if (!how) return fail(400, { error: 'Choose how the signed sheets get back to us.' });
			const where = how === 'pickup' ? text(form.get('pickup_where')) : how === 'dropoff' ? text(name) : null;
			const done = await saveReturn(getDb(), link.group.id, `volunteer:${link.person.source_key}`, own.keys, { how, where });
			if (!done.ok) return fail(400, { error: done.why });
		}
		const words = await thanks(link.group, link.person.source_key, own.keys, new Date());
		redirect(303, `/v/${event.params.token}?done=${encodeURIComponent(words)}`);
	}
};
