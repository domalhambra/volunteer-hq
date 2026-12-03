import type { PageServerLoad } from './$types';
import { getDb } from '../../../lib/server/db/client';
import { organizer } from '../../../lib/server/app/guard';
import { openUpdates, updatesFor } from '../../../lib/server/app/updates';
import { dateWords } from '../../../lib/schedule/dates';
import { readGroup } from '../../../lib/server/mirror/screens';

export const load: PageServerLoad = async (event) => {
	const { member, org } = organizer(event);
	const db = getDb();
	const group = (await readGroup(db, org.id)) ?? org;
	const now = new Date();
	const since = await openUpdates(db, member.id, now);
	const { needs, days } = await updatesFor(db, group, since, now);
	const time = new Intl.DateTimeFormat('en-US', {
		timeZone: group.time_zone,
		hour: 'numeric',
		minute: '2-digit'
	});
	return {
		needs,
		moved: group.mode === 'moved',
		days: days.map((d) => ({
			date: d.date,
			heading: dateWords(d.date),
			lines: d.lines.map((l) => ({
				key: l.changeId ?? `${l.kind}:${l.at.getTime()}:${l.words}`,
				changeId: l.changeId,
				kind: l.kind,
				words: l.words,
				undone: l.undone,
				href: l.href,
				canUndo: l.canUndo,
				// A sign-up has a date, not a time.
				meta: l.kind === 'signup' ? 'Sign-up' : `${time.format(l.at)} · ${l.by}`
			}))
		}))
	};
};
