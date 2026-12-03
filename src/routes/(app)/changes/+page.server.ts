import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../lib/server/db/client';
import { flash, organizer } from '../../../lib/server/app/guard';
import { recentChanges, undo } from '../../../lib/server/app/history';
import { needsFor } from '../../../lib/server/app/needs';
import { readGroup } from '../../../lib/server/mirror/screens';

export const load: PageServerLoad = async (event) => {
	const { org } = organizer(event);
	const db = getDb();
	const group = (await readGroup(db, org.id)) ?? org;
	const all = event.url.searchParams.get('all') === '1';
	const since = all ? undefined : new Date(Date.now() - 2 * 86_400_000);
	const lines = await recentChanges(db, org.id, since, all ? 1000 : 200);
	const fmt = new Intl.DateTimeFormat('en-US', {
		timeZone: group.time_zone,
		weekday: 'short',
		month: 'short',
		day: 'numeric',
		hour: 'numeric',
		minute: '2-digit'
	});
	return {
		all,
		needs: await needsFor(db, group, new Date()),
		lines: lines.map((l) => ({
			id: l.id,
			when: fmt.format(l.at),
			by: l.by.startsWith('volunteer:') ? 'The volunteer' : l.by,
			words: l.words,
			undone: !!l.undone_at,
			canUndo: !l.undone_at && !l.undoes && group.mode === 'moved' && !!(l.before || l.after)
		})),
		moved: group.mode === 'moved'
	};
};

export const actions: Actions = {
	undo: async (event) => {
		const { member, org } = organizer(event);
		const form = await event.request.formData();
		const result = await undo(getDb(), org.id, String(form.get('change') ?? ''), member.email);
		flash(event.cookies, result.ok ? result.words : `That cannot be undone. ${result.why}`);
		const referer = event.request.headers.get('referer');
		let back = '/changes';
		if (referer) {
			try {
				const u = new URL(referer);
				if (u.origin === event.url.origin) back = u.pathname + u.search;
			} catch {
				back = '/changes';
			}
		}
		redirect(303, back);
	}
};
