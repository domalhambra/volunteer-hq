import { error, redirect } from '@sveltejs/kit';
import type { LayoutServerLoad } from './$types';
import { member, takeFlash } from '../../lib/server/app/guard';
import { getDb } from '../../lib/server/db/client';
import { choices } from '../../lib/server/next/choices';
import { neverTaken } from '../../lib/server/next/notTaken';
import { mayEmail, nextOpen } from '../../lib/server/next/gate';
import { loadNextState } from '../../lib/server/next/state';
import { SIGNUPS_COOKIE, newSignupsFrom } from '../../lib/next/motion/signups';
import { DISPLAY_COOKIE, parseDisplayCookie } from '../../lib/next/settings/display';
import { lastMatchedWords, parseReadError, readErrorWords } from '../../lib/words';

/** The new look is a trial: a site shows it only once its switch is on (`gate.ts`). Otherwise it answers 404. */
export const load: LayoutServerLoad = async (event) => {
	if (!nextOpen()) error(404, 'Not found');
	const { org } = member(event);
	const db = getDb();
	const [choiceList, state, missed] = await Promise.all([choices(db, org), loadNextState(db, org), neverTaken(db, org.id)]);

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

	// Saves still reach the spreadsheet while reading fails, so nothing else on the pages would show it.
	// One slow answer from Google is retried within a minute: said only once ten minutes have gone by.
	const failed = org.last_read_error ? parseReadError(org.last_read_error) : null;
	const brief = failed?.kind === 'google-error' || failed?.kind === 'timeout';
	const recent = org.last_matched_at !== null && Date.now() - org.last_matched_at.getTime() < 10 * 60_000;
	const notReading =
		failed && !(brief && recent)
			? {
					why: readErrorWords(failed.kind, failed.detail),
					since: `${lastMatchedWords(org.last_matched_at, org.time_zone).replace(/\.$/, '')}. Later changes in the spreadsheet are not shown yet.`
				}
			: null;

	return {
		notReading,
		missed,
		path: event.url.pathname,
		choices: choiceList,
		flash: takeFlash(event.cookies),
		local: import.meta.env.DEV,
		mayEmail: mayEmail(),
		today: state.today,
		signups,
		display
	};
};
