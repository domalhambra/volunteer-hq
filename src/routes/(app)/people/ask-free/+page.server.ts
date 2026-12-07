import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../lib/server/db/client';
import { flash, organizer } from '../../../../lib/server/app/guard';
import { freeAskList, recordAsked, type FreeWho } from '../../../../lib/server/app/askFree';
import { markSent, sentMarks } from '../../../../lib/server/app/outbox';
import { readGroup } from '../../../../lib/server/mirror/screens';
import { whoIsFree } from '../../../../lib/schedule/messages';
import { groupTemplates } from '../../../../lib/server/app/templates';
import { addDays, dateWords, mondayOf, todayIn } from '../../../../lib/schedule/dates';
import { appEdits } from '../../../../lib/server/app/mode';
import { safeBack } from '../../../../lib/server/safeBack';

const whoFrom = (url: URL): FreeWho => {
	const w = url.searchParams.get('who');
	return w === 'recent' || w === 'all' ? w : 'noshift';
};

async function build(event: Parameters<PageServerLoad>[0]) {
	const { org } = organizer(event);
	const db = getDb();
	const group = (await readGroup(db, org.id)) ?? org;
	const today = todayIn(group.time_zone);
	const monday = addDays(mondayOf(today), 7);
	const who = whoFrom(event.url);
	const [list, { free: template }] = await Promise.all([freeAskList(db, org.id, today, monday, who), groupTemplates(db, org.id)]);
	const message = whoIsFree({
		monday,
		sunday: addDays(monday, 6),
		emails: list.withEmail.map((p) => p.email),
		group: group.name,
		link: appEdits(group.mode) && group.slug ? `${event.url.origin}/free/${group.slug}` : null,
		template
	});
	return { org: group, today, monday, who, list, message, db };
}

export const load: PageServerLoad = async (event) => {
	const { monday, who, list, message, db, org } = await build(event);
	const counts = Object.fromEntries(
		await Promise.all(
			(['noshift', 'recent', 'all'] as const).map(async (w) => [w, (await freeAskList(db, org.id, todayIn(org.time_zone), monday, w)).withEmail.length])
		)
	) as Record<FreeWho, number>;
	const sent = await sentMarks(db, org.id, org.time_zone);
	return {
		range: `${dateWords(monday)} to ${dateWords(addDays(monday, 6))}`,
		who,
		counts,
		noEmail: list.noEmail,
		message,
		sent: sent.get(`${message.about}:${who}`) ?? sent.get(message.about) ?? null,
		moved: appEdits(org.mode),
		/** A job opened from another page returns there (G23). */
		from: safeBack(event.url.searchParams.get('from'), '')
	};
};

export const actions: Actions = {
	asked: async (event) => {
		const { member } = organizer(event);
		const { org, today, monday, list, message, db } = await build(event as never);
		await markSent(db, org.id, member.email, { about: message.about, kind: 'free', personKey: null });
		if (appEdits(org.mode)) await recordAsked(db, org.id, monday, today, list.withEmail.map((p) => p.key));
		flash(event.cookies, `Marked ${list.withEmail.length} people as asked today.`);
		redirect(303, safeBack((await event.request.formData()).get('from'), '/week'));
	}
};
