import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../lib/server/db/client';
import { flash, organizer } from '../../../../lib/server/app/guard';
import { newestCounts, readGroup, rowsToFix } from '../../../../lib/server/mirror/screens';
import { runRead } from '../../../../lib/server/mirror/run';
import { INTERACTIVE_TIMEOUT_MS } from '../../../../lib/server/mirror/fetch';
import { moveOver } from '../../../../lib/server/app/settings';
import { lastMatchedWords, readErrorWords } from '../../../../lib/words';

export const load: PageServerLoad = async (event) => {
	const { org } = organizer(event);
	const db = getDb();
	const group = (await readGroup(db, org.id)) ?? org;
	if (group.mode !== 'mirror') redirect(303, '/settings');
	return {
		// A group with no workbook starts in the app: there is nothing to read.
		noWorkbook: !group.workbook_id,
		lastMatched: lastMatchedWords(group.last_matched_at, group.time_zone),
		readFresh: event.url.searchParams.get('read') === '1' || !group.workbook_id,
		counts: await newestCounts(db, org.id),
		toFix: await rowsToFix(db, org.id)
	};
};

export const actions: Actions = {
	read: async (event) => {
		const { org } = organizer(event);
		const result = await runRead(getDb(), org.id, new Date(), fetch, { timeoutMs: INTERACTIVE_TIMEOUT_MS });
		if (!result.ok) return fail(400, { error: readErrorWords(result.kind ?? 'google-error', result.detail) });
		redirect(303, '/settings/move?read=1');
	},
	move: async (event) => {
		const { org } = organizer(event);
		const typed = String((await event.request.formData()).get('yes') ?? '').trim().toLowerCase();
		if (typed !== 'yes') return fail(400, { error: 'Type yes in the box to move over.' });
		const moved = await moveOver(getDb(), org.id);
		if (!moved) return fail(400, { error: 'The group has already moved over.' });
		flash(event.cookies, 'You moved over. Make changes here now. Stop editing the workbook, and close its sign-up form.');
		redirect(303, '/schedule');
	}
};
