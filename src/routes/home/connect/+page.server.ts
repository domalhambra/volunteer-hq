import { error, fail } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import type { Actions, PageServerLoad } from './$types';
import { requireMember } from '../../../lib/server/auth/google';
import { getDb } from '../../../lib/server/db/client';
import * as schema from '../../../lib/server/db/schema';
import {
	ServiceAccountConfigError,
	serviceAccountEmail,
	sheetIdFromLink
} from '../../../lib/server/mirror/fetch';
import { runRead } from '../../../lib/server/mirror/run';
import { newestCounts, readGroup } from '../../../lib/server/mirror/screens';
import { GroupMovedError } from '../../../lib/server/mirror/store';
import { stopReading } from '../../../lib/server/mirror/stop';
import {
	lastMatchedWords,
	parseReadError,
	readErrorWords
} from '../../../lib/words';

function shareAddress(): string | null {
	try {
		return serviceAccountEmail();
	} catch (e) {
		if (e instanceof ServiceAccountConfigError) return null;
		throw e;
	}
}

export const load: PageServerLoad = async (event) => {
	const { org } = requireMember(event, 'organizer');
	const group = await readGroup(getDb(), org.id);
	const connected = Boolean(group.workbook_id);
	const stored = group.last_read_error ? parseReadError(group.last_read_error) : null;
	return {
		moved: group.mode === 'moved',
		connected,
		stopping: connected && event.url.searchParams.get('stop') === '1',
		serviceEmail: shareAddress(),
		lastMatched: lastMatchedWords(group.last_matched_at, group.time_zone),
		readError: stored ? readErrorWords(stored.kind, stored.detail) : null,
		counts: connected ? await newestCounts(getDb(), org.id) : []
	};
};

/** Organizers only, and never for a group that has moved over. */
async function guard(event: Parameters<typeof requireMember>[0]) {
	const { org } = requireMember(event, 'organizer');
	const group = await readGroup(getDb(), org.id);
	if (group.mode === 'moved') error(403, 'This group has moved over, so the workbook is no longer read.');
	return { org, group };
}

export const actions: Actions = {
	connect: async (event) => {
		const { org } = await guard(event);
		const form = await event.request.formData();
		const sheetId = sheetIdFromLink(String(form.get('link') ?? ''));
		if (!sheetId) return fail(400, { words: readErrorWords('not-found') });
		const db = getDb();
		await db
			.update(schema.org)
			.set({ workbook_id: sheetId })
			.where(and(eq(schema.org.id, org.id), eq(schema.org.mode, 'mirror')));
		await runRead(db, org.id, new Date());
		return { saved: true };
	},

	check: async (event) => {
		const { org } = await guard(event);
		await runRead(getDb(), org.id, new Date());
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
