import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../lib/server/db/client';
import { flash, organizer } from '../../../lib/server/app/guard';
import { bookingMessages, dismissMessage, markSent, oneMessage, reminders, reportMessages, sentMarks, type ReminderGroup } from '../../../lib/server/app/outbox';
import { readGroup } from '../../../lib/server/mirror/screens';
import { dateWords, timeWords } from '../../../lib/schedule/dates';
import { safeBack } from '../../../lib/server/safeBack';
import { appEdits } from '../../../lib/server/app/mode';
import type { Message } from '../../../lib/schedule/messages';
import { messageJob, nextStopFor, stopMove } from '../../../lib/server/app/pipeline';
import { runForToken } from '../../../lib/server/app/petition';

export const load: PageServerLoad = async (event) => {
	const { org } = organizer(event);
	const db = getDb();
	const group = (await readGroup(db, org.id)) ?? org;
	const now = new Date();
	const sent = await sentMarks(db, org.id, org.time_zone);
	/** Next in the pipeline, at the foot (Task 15). */
	// One message, for the job pages that end in "I sent it" (spec 7).
	const only = event.url.searchParams.get('only');
	const nextStop = await nextStopFor(db, group, messageJob(only), now);
	if (only) {
		return {
			nextStop,
			one: await oneMessage(db, group, only, now, event.url.origin),
			back: safeBack(event.url.searchParams.get('from'), '/messages'),
			days: [] as { date: string; title: string; groups: ReminderGroup[] }[],
			others: [] as Message[],
			reports: [] as Message[],
			sent: Object.fromEntries(sent),
			waiting: 0,
			text: '',
			single: true,
			moved: appEdits(group.mode)
		};
	}
	const [days, others, reports] = await Promise.all([
		reminders(db, group, now, event.url.origin),
		bookingMessages(db, group, now, event.url.origin),
		reportMessages(db, group, now, event.url.origin)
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
		others.filter((m) => !sent.has(m.about)).length +
		reports.filter((m) => !sent.has(m.about)).length;
	return {
		nextStop,
		days: days.map((d) => ({ ...d, title: dateWords(d.date) })),
		others,
		reports,
		sent: Object.fromEntries(sent),
		waiting,
		text,
		one: null as Message | null,
		back: '',
		moved: appEdits(group.mode)
	};
};

/**
 * P4: I sent it on the runner's words after "No. Save and write the message"
 * names where the volunteer went on the line, as "Just save" does. The words
 * page carries the stop before the save (`before`, 0 for none); anything else
 * names no move.
 */
async function planMove(org: Parameters<typeof stopMove>[1], about: string, before: string) {
	if (!about.startsWith('runner:') || !/^[0-7]$/.test(before)) return null;
	const found = await runForToken(getDb(), org.id, about.slice('runner:'.length));
	if (!found) return null;
	return stopMove(getDb(), org, found.run.person_key, Number(before) || null);
}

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
			flash(event.cookies, 'Marked sent. It is written on the person’s contact history.', undefined, await planMove(org, about, String(form.get('before') ?? '')));
		}
		redirect(303, safeBack(form.get('back'), '/messages'));
	},
	dismiss: async (event) => {
		const { member, org } = organizer(event);
		const form = await event.request.formData();
		const about = String(form.get('about') ?? '');
		if (about) {
			const r = await dismissMessage(getDb(), org.id, member.email, about, String(form.get('kind') ?? 'message'), String(form.get('person') ?? '') || null);
			flash(event.cookies, r.words, r.change || undefined);
		}
		redirect(303, safeBack(form.get('back'), '/messages'));
	}
};
