import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../lib/server/db/client';
import { organizer } from '../../../../lib/server/app/guard';
import { rangeSentence, shiftsBetween } from '../../../../lib/server/app/schedule';
import { addRecipient, removeRecipient, weekRecipients } from '../../../../lib/server/app/recipients';
import { sentMarks } from '../../../../lib/server/app/outbox';
import { theWeek } from '../../../../lib/schedule/messages';
import { groupTemplates } from '../../../../lib/server/app/templates';
import { addDays, dateWords, mondayOf, timeWords, todayIn } from '../../../../lib/schedule/dates';

export const load: PageServerLoad = async (event) => {
	const { org } = organizer(event);
	const db = getDb();
	const today = todayIn(org.time_zone);
	const asked = event.url.searchParams.get('week') ?? '';
	const monday = mondayOf(/^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : today);
	const sunday = addDays(monday, 6);
	const withPrivate = event.url.searchParams.get('private') === '1';
	const extra = event.url.searchParams.get('line') ?? '';
	const all = await shiftsBetween(db, org.id, monday, sunday, { seesPrivate: true }, org.time_zone);
	const shifts = withPrivate ? all : all.filter((s) => !s.where.private);
	const privateCount = new Set(all.filter((s) => s.where.private).map((s) => s.where.key)).size;
	const [recipients, { week: template }] = await Promise.all([weekRecipients(db, org.id), groupTemplates(db, org.id)]);
	const days = [...new Set(shifts.map((s) => s.date))].map((date) => ({
		date,
		lines: shifts
			.filter((s) => s.date === date)
			.map((s) => {
				const names = s.people.map((p) => p.short);
				const open = s.open ? `${s.open} open ${s.open === 1 ? 'spot' : 'spots'}` : '';
				return `${s.where.name}, ${timeWords(s.start, s.end)}: ${[...names, open].filter(Boolean).join(', ') || 'nobody yet'}`;
			})
	}));
	const message = theWeek({
		monday,
		from: monday,
		to: sunday,
		emails: recipients.map((r) => r.email),
		sentence: rangeSentence(shifts),
		extra,
		days,
		group: org.name,
		template
	});
	const sent = await sentMarks(db, org.id, org.time_zone);
	return {
		monday,
		range: `${dateWords(monday)} to ${dateWords(sunday)}`,
		earlier: addDays(monday, -7),
		later: addDays(monday, 7),
		recipients,
		withPrivate,
		privateCount,
		extra,
		message,
		sent: sent.get(message.about) ?? null,
		self: `/week/email?week=${monday}${withPrivate ? '&private=1' : ''}${extra ? `&line=${encodeURIComponent(extra)}` : ''}`
	};
};

export const actions: Actions = {
	add: async (event) => {
		const { org } = organizer(event);
		const form = await event.request.formData();
		const ok = await addRecipient(getDb(), org.id, String(form.get('name') ?? ''), String(form.get('email') ?? ''));
		if (!ok) return fail(400, { error: 'Write a name and an email address.' });
		redirect(303, `/week/email${event.url.search}`);
	},
	remove: async (event) => {
		const { org } = organizer(event);
		await removeRecipient(getDb(), org.id, String((await event.request.formData()).get('id') ?? ''));
		redirect(303, `/week/email${event.url.search}`);
	}
};
