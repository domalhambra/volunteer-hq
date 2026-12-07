import type { PageServerLoad } from './$types';
import { getDb } from '../../../../lib/server/db/client';
import { organizer } from '../../../../lib/server/app/guard';
import { reminders } from '../../../../lib/server/app/outbox';
import { readGroup } from '../../../../lib/server/mirror/screens';
import { dateWords, timeWords } from '../../../../lib/schedule/dates';

/** Tomorrow as a text message: who is where, to paste into a group text (spec 5.1, moved from the Messages page). */
export const load: PageServerLoad = async (event) => {
	const { org } = organizer(event);
	const db = getDb();
	const group = (await readGroup(db, org.id)) ?? org;
	const [tomorrow] = await reminders(db, group, new Date(), event.url.origin);
	const text = tomorrow
		? [
				`${dateWords(tomorrow.date)}:`,
				...tomorrow.groups.map(
					(g) =>
						`${g.shift.where.name}, ${timeWords(g.shift.start, g.shift.end)}: ${g.shift.people.map((p) => p.short).join(', ') || 'nobody yet'}${g.shift.open ? `, ${g.shift.open} open` : ''}`
				)
			].join('\n')
		: '';
	return { text };
};
