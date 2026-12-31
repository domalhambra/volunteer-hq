import { error, redirect } from '@sveltejs/kit';
import type { LayoutServerLoad } from './$types';
import { member, takeFlash } from '../../lib/server/app/guard';
import { getDb } from '../../lib/server/db/client';
import { choices } from '../../lib/server/next/choices';
import { nextOpen } from '../../lib/server/next/gate';
import { loadNextState } from '../../lib/server/next/state';
import { SIGNUPS_COOKIE, newSignupsFrom } from '../../lib/next/motion/signups';
import { DISPLAY_COOKIE, parseDisplayCookie } from '../../lib/next/settings/display';

/** The new look is a trial: a site shows it only once its switch is on (`gate.ts`). Otherwise it answers 404. */
export const load: LayoutServerLoad = async (event) => {
	if (!nextOpen()) error(404, 'Not found');
	const { org } = member(event);
	const db = getDb();
	const [choiceList, state] = await Promise.all([choices(db, org), loadNextState(db, org)]);

	if (event.url.searchParams.get('closeSignups') === '1') {
		event.cookies.set(SIGNUPS_COOKIE, state.today, {
			path: '/next',
			httpOnly: false,
			sameSite: 'lax',
			maxAge: 60 * 60 * 24
		});
		const clean = new URL(event.url);
		clean.searchParams.delete('closeSignups');
		redirect(303, clean.pathname + clean.search);
	}

	const closedDay = event.cookies.get(SIGNUPS_COOKIE) ?? null;
	const signups = newSignupsFrom(state.people, state.today, closedDay);
	const display = parseDisplayCookie(event.cookies.get(DISPLAY_COOKIE));

	return {
		path: event.url.pathname,
		choices: choiceList,
		flash: takeFlash(event.cookies),
		local: import.meta.env.DEV,
		today: state.today,
		signups,
		display
	};
};
