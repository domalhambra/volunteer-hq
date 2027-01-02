import { error, redirect, type Actions } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import type { Saved } from '../../../../lib/next/saves';
import {
	DISPLAY_COOKIE,
	DISPLAY_MAX_AGE,
	DISPLAY_SAVED_WORDS,
	isColorChoice,
	isMovementChoice,
	parseDisplayCookie,
	serializeDisplayCookie
} from '../../../../lib/next/settings/display';
import { flash, member, organizer } from '../../../../lib/server/app/guard';
import { getDb } from '../../../../lib/server/db/client';
import { nextOpen } from '../../../../lib/server/next/gate';
import {
	loadTestEmailState,
	saveTestAddressList
} from '../../../../lib/server/next/testEmails';
import {
	saveCampaignName,
	saveContactEmail,
	saveContactName,
	saveContactPhone,
	saveDropSpots,
	savePrintOwn,
	saveSetupFormUrl,
	saveTimeZone,
	settingsPage
} from '../../../../lib/server/next/settings';

const backTo = (raw: FormDataEntryValue | null) => {
	const s = typeof raw === 'string' ? raw : '';
	return /^\/next(?:[/?#]|$)/.test(s) && !s.includes('\\') ? s : '/next/settings';
};

export const load: PageServerLoad = async (event) => {
	if (!nextOpen()) error(404, 'Not found');
	const { member: current, org } = member(event);
	const [settings, testAddresses] = await Promise.all([
		settingsPage(getDb(), org, current),
		current.role === 'organizer' ? loadTestEmailState(org) : Promise.resolve(null)
	]);
	return { settings, testAddresses };
};

async function finishSave(
	event: Parameters<Actions[string]>[0],
	run: (form: FormData, orgId: string, by: string) => Promise<Saved>
) {
	if (!nextOpen()) error(404, 'Not found');
	const { member: current, org } = organizer(event);
	const form = await event.request.formData();
	const back = backTo(form.get('back'));
	const done = await run(form, org.id, current.email);
	if (event.request.headers.get('x-sveltekit-action') === 'true') return done;
	flash(event.cookies, done.ok ? done.words : done.why, done.ok ? done.change : undefined);
	redirect(303, back);
}

export const actions: Actions = {
	campaignName: (event) =>
		finishSave(event, (form, orgId, by) =>
			saveCampaignName(getDb(), orgId, by, String(form.get('name') ?? ''))
		),
	timeZone: (event) =>
		finishSave(event, (form, orgId, by) =>
			saveTimeZone(getDb(), orgId, by, String(form.get('zone') ?? ''))
		),
	contactName: (event) =>
		finishSave(event, (form, orgId, by) =>
			saveContactName(getDb(), orgId, by, String(form.get('contact_name') ?? ''))
		),
	contactPhone: (event) =>
		finishSave(event, (form, orgId, by) =>
			saveContactPhone(getDb(), orgId, by, String(form.get('contact_phone') ?? ''))
		),
	contactEmail: (event) =>
		finishSave(event, (form, orgId, by) =>
			saveContactEmail(getDb(), orgId, by, String(form.get('contact_email') ?? ''))
		),
	setupForm: (event) =>
		finishSave(event, (form, orgId, by) =>
			saveSetupFormUrl(getDb(), orgId, by, String(form.get('url') ?? ''))
		),
	dropSpots: (event) =>
		finishSave(event, (form, orgId, by) => {
			const names = form.getAll('spot_name').map(String);
			const takers = form.getAll('spot_taker').map(String);
			const spots = names.map((name, i) => ({ name, taker: takers[i]?.trim() || null }));
			return saveDropSpots(getDb(), orgId, by, spots);
		}),
	printOwn: (event) =>
		finishSave(event, (form, orgId, by) =>
			savePrintOwn(getDb(), orgId, by, form.get('print_own') === '1')
		),
	testAddresses: async (event) => {
		if (!nextOpen()) error(404, 'Not found');
		const { org } = organizer(event);
		const form = await event.request.formData();
		const back = backTo(form.get('back'));
		const names = form.getAll('test_name').map(String);
		const addresses = form.getAll('test_address').map(String);
		const count = Math.max(names.length, addresses.length);
		const rows = Array.from({ length: count }, (_, i) => ({
			name: names[i] ?? '',
			address: addresses[i] ?? ''
		}));
		const done = await saveTestAddressList(org, rows);
		if (event.request.headers.get('x-sveltekit-action') === 'true') return done;
		flash(event.cookies, done.ok ? done.words : done.why);
		redirect(303, back);
	},
	display: async (event) => {
		if (!nextOpen()) error(404, 'Not found');
		member(event);
		const form = await event.request.formData();
		const prev = parseDisplayCookie(event.cookies.get(DISPLAY_COOKIE));
		const rawColors = String(form.get('colors') ?? '');
		const rawMovement = String(form.get('movement') ?? '');
		const next = {
			colors: isColorChoice(rawColors) ? rawColors : prev.colors,
			movement: isMovementChoice(rawMovement) ? rawMovement : prev.movement
		};
		event.cookies.set(DISPLAY_COOKIE, serializeDisplayCookie(next), {
			path: '/next',
			httpOnly: false,
			sameSite: 'lax',
			maxAge: DISPLAY_MAX_AGE
		});
		const changed = form.get('changed') === 'movement' ? 'movement' : 'colors';
		const words =
			changed === 'movement'
				? DISPLAY_SAVED_WORDS.movement[next.movement]
				: DISPLAY_SAVED_WORDS.colors[next.colors];
		if (event.request.headers.get('x-sveltekit-action') === 'true') {
			return { ok: true as const, words, display: next };
		}
		flash(event.cookies, words);
		redirect(303, backTo(form.get('back')));
	}
};
