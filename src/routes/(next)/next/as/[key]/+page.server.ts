import { error, redirect, type Actions } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { member } from '../../../../../lib/server/app/guard';
import { getDb } from '../../../../../lib/server/db/client';
import { nextOpen } from '../../../../../lib/server/next/gate';
import { asNewcomerPreview, asVolunteerPreview } from '../../../../../lib/server/next/as';
import { openSpots } from '../../../../../lib/server/app/volunteer';
import { now as clockNow } from '../../../../../lib/server/next/clock';
import { todayIn } from '../../../../../lib/schedule/dates';
import { parseSpotQuery, spotFilter, wardChoices } from '../../../../../lib/schedule/spotFilter';

export const load: PageServerLoad = async (event) => {
	if (!nextOpen()) error(404, 'Not found');
	const { org } = member(event);
	const key = event.params.key;
	const from = event.url.searchParams.get('from');

	if (key === 'new') {
		const preview = await asNewcomerPreview(getDb(), org, event.url, from);
		return { preview };
	}

	const preview = await asVolunteerPreview(getDb(), org, key, event.url, from);
	if (!preview) error(404, 'Nobody with that address is on record.');
	return { preview };
};

const blockedReply = async (event: Parameters<Actions[string]>[0]) => {
	if (!nextOpen()) error(404, 'Not found');
	const { org } = member(event);
	const key = event.params.key;
	if (key === 'new') {
		const form = await event.request.formData();
		// Allow read-only spot filtering on the Sign-Up Form preview without saving anything.
		if (form.has('filter')) {
			const current = new URLSearchParams({
				when: String(form.get('when') ?? ''),
				tod: String(form.get('tod') ?? ''),
				ward: String(form.get('ward') ?? '')
			});
			const [k, ...rest] = String(form.get('filter') ?? '').split(':');
			if (k === 'when' || k === 'tod' || k === 'ward') current.set(k, rest.join(':'));
			const query = parseSpotQuery(current);
			const now = clockNow();
			const open = await openSpots(getDb(), org, now, 14);
			const today = todayIn(org.time_zone, now);
			const { shown, total } = spotFilter(open, query, today);
			return {
				filtered: true as const,
				name: String(form.get('name') ?? ''),
				email: String(form.get('email') ?? ''),
				phone: String(form.get('phone') ?? ''),
				areas: form.getAll('area').map(String),
				note: String(form.get('note') ?? ''),
				has: String(form.get('has') ?? '') || null,
				sheetsText: String(form.get('sheets') ?? ''),
				buddy: String(form.get('buddy') ?? '') || null,
				query,
				spots: shown,
				total,
				wards: wardChoices(spotFilter(open, { ...query, ward: null }, today).shown, query.ward),
				picked: form.getAll('shift').map(String).slice(0, 10)
			};
		}
		return {
			previewNotice: 'Nothing was saved. You are seeing what someone new sees.',
			error: 'Nothing was saved. You are seeing what someone new sees.'
		};
	}
	return {
		previewNotice: 'Nothing was saved. You are in the look-only volunteer preview.',
		error: 'Nothing was saved. You are in the look-only volunteer preview.'
	};
};

/**
 * Every form action a volunteer page or sign-up page can submit is captured
 * here as a strict no-op: no database write, no sheet write, and no cookie
 * mutation can ever run from `/next/as/[key]`, with or without JavaScript.
 */
const SHEETS_GET_FIELDS = new Set(['step', 'pick', 'swap', 'want', 'buddy', 'n', 'how']);

export const actions: Actions = {
	preview: blockedReply,
	book: blockedReply,
	confirm: blockedReply,
	usualdays: blockedReply,
	gotblank: blockedReply,
	notcome: blockedReply,
	came: blockedReply,
	cancelrequest: blockedReply,
	dismissnotice: blockedReply,
	carry: blockedReply,
	fromstock: blockedReply,
	whenwhere: blockedReply,
	cantdo: blockedReply,
	takerun: blockedReply,
	rundone: blockedReply,
	/** Read-only step transition for Sheets -> Check and book (never writes DB or cookie). */
	sheets: async (event) => {
		if (!nextOpen()) error(404, 'Not found');
		member(event);
		const form = await event.request.formData();
		const q = new URLSearchParams();
		for (const [k, v] of form.entries()) {
			if (SHEETS_GET_FIELDS.has(k) && typeof v === 'string') q.append(k, v);
		}
		redirect(303, `/next/as/${encodeURIComponent(event.params.key ?? '')}${q.size ? `?${q}` : ''}`);
	}
};
