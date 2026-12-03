import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../lib/server/db/client';
import { flash, organizer } from '../../../lib/server/app/guard';
import { bookingMessages, dismissMessage, markSent, reminders, sentMarks } from '../../../lib/server/app/outbox';
import { readGroup } from '../../../lib/server/mirror/screens';
import { dateWords, timeWords } from '../../../lib/schedule/dates';

export const load: PageServerLoad = async (event) => {
	const { org } = organizer(event);
	const db = getDb();
	const group = (await readGroup(db, org.id)) ?? org;
	const now = new Date();
	const [days, others, sent] = await Promise.all([
		reminders(db, group, now, event.url.origin),
		bookingMessages(db, group, now, event.url.origin),
		sentMarks(db, org.id)
	]);
	const tomorrow = days[0];
	const text = tomorrow
		? [
				`${dateWords(tomorrow.date)}:`,
				...tomorrow.groups.map(
					(g) =>
						`${g.shift.where.name}, ${timeWords(g.shift.start, g.shift.end)}: ${g.shift.people.map((p) => p.short).join(', ') || 'nobody yet'}${g.shift.open ? `, ${g.shift.open} open` : ''}`
				)
			].join('\n')
		: '';
	const waiting =
		days.reduce((n, d) => n + d.groups.reduce((m, g) => m + g.each.filter((x) => !sent.has(x.about)).length, 0), 0) +
		others.filter((m) => !sent.has(m.about)).length;
	return {
		days: days.map((d) => ({ ...d, title: dateWords(d.date) })),
		others,
		sent: Object.fromEntries(sent),
		waiting,
		text,
		moved: group.mode === 'moved'
	};
};

export const actions: Actions = {
	sent: async (event) => {
		const { member, org } = organizer(event);
		const form = await event.request.formData();
		const about = String(form.get('about') ?? '');
		if (about) {
			await markSent(getDb(), org.id, member.email, {
				about,
				kind: String(form.get('kind') ?? 'message'),
				personKey: String(form.get('person') ?? '') || null
			});
			flash(event.cookies, 'Marked sent. It is written on the person’s contact history.');
		}
		const back = String(form.get('back') ?? '');
		redirect(303, back.startsWith('/') && !back.startsWith('//') ? back : '/messages');
	},
	dismiss: async (event) => {
		const { member, org } = organizer(event);
		const form = await event.request.formData();
		const about = String(form.get('about') ?? '');
		if (about) {
			const r = await dismissMessage(getDb(), org.id, member.email, about, String(form.get('kind') ?? 'message'));
			flash(event.cookies, r.words, r.change || undefined);
		}
		const back = String(form.get('back') ?? '');
		redirect(303, back.startsWith('/') && !back.startsWith('//') ? back : '/messages');
	}
};
