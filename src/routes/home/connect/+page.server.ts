import { error, fail } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import type { Actions, PageServerLoad } from './$types';
import { requireMember } from '../../../lib/server/auth/google';
import { getDb } from '../../../lib/server/db/client';
import * as schema from '../../../lib/server/db/schema';
import {
	INTERACTIVE_TIMEOUT_MS,
	serviceAccountEmailOrNull,
	sheetIdFromLink
} from '../../../lib/server/mirror/fetch';
import { runRead } from '../../../lib/server/mirror/run';
import { newestCounts, readGroup } from '../../../lib/server/mirror/screens';
import { GroupMovedError } from '../../../lib/server/mirror/store';
import { keepsReading } from '../../../lib/server/app/mode';
import { stopReading } from '../../../lib/server/mirror/stop';
import {
	lastMatchedWords,
	NOT_CONFIGURED,
	parseReadError,
	readErrorWords
} from '../../../lib/words';

export const load: PageServerLoad = async (event) => {
	const { org } = requireMember(event, 'organizer');
	const group = await readGroup(getDb(), org.id);
	const connected = Boolean(group.workbook_id);
	const stored = group.last_read_error ? parseReadError(group.last_read_error) : null;
	return {
		moved: !keepsReading(group.mode),
		connected,
		stopping: connected && event.url.searchParams.get('stop') === '1',
		// Null when the app has no service account key: the page then hides the Connect form.
		serviceEmail: serviceAccountEmailOrNull(),
		lastMatched: lastMatchedWords(group.last_matched_at, group.time_zone),
		readError: stored ? readErrorWords(stored.kind, stored.detail) : null,
		counts: connected ? await newestCounts(getDb(), org.id) : []
	};
};

/**
 * Organizers only, and never for a group that has moved over. A synced group may
 * check its workbook now, since it is still read on schedule, but may not connect
 * another workbook or stop reading this one.
 */
async function guard(event: Parameters<typeof requireMember>[0], allowSynced = false) {
	const { org } = requireMember(event, 'organizer');
	const group = await readGroup(getDb(), org.id);
	if (group.mode === 'synced' && !allowSynced) error(403, 'Stop writing to the workbook first.');
	if (!keepsReading(group.mode)) error(403, 'This group has moved over, so the workbook is no longer read.');
	return { org, group };
}

export const actions: Actions = {
	connect: async (event) => {
		const { org } = await guard(event);
		// Without a key no read can work, so nothing is saved.
		if (!serviceAccountEmailOrNull()) return fail(400, { words: NOT_CONFIGURED });
		const form = await event.request.formData();
		const sheetId = sheetIdFromLink(String(form.get('link') ?? ''));
		if (!sheetId) return fail(400, { words: readErrorWords('not-found') });
		const db = getDb();
		await db
			.update(schema.org)
			.set({ workbook_id: sheetId })
			.where(and(eq(schema.org.id, org.id), eq(schema.org.mode, 'mirror')));
		await runRead(db, org.id, new Date(), fetch, { timeoutMs: INTERACTIVE_TIMEOUT_MS });
		return { saved: true };
	},

	check: async (event) => {
		const { org } = await guard(event, true);
		await runRead(getDb(), org.id, new Date(), fetch, { timeoutMs: INTERACTIVE_TIMEOUT_MS });
		return { checked: true };
	},

	stop: async (event) => {
		const { org } = await guard(event);
		const form = await event.request.formData();
		// Only the confirm button sends this. The link to the question sends nothing.
		if (form.get('confirm') !== 'yes') return fail(400, { words: 'Nothing was stopped.' });
		try {
			await stopReading(getDb(), org.id);
		} catch (e) {
			if (e instanceof GroupMovedError) error(403, 'This group has moved over, so the workbook is no longer read.');
			throw e;
		}
		return { stopped: true };
	}
};
