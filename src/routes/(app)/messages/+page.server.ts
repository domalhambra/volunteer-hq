import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../lib/server/db/client';
import { flash, organizer } from '../../../lib/server/app/guard';
import { bringBack, dismissMessage, markSent, messageFolds, oneMessage, sentMarks, undoSent, type Done } from '../../../lib/server/app/outbox';
import { readGroup } from '../../../lib/server/mirror/screens';
import { offersFor } from '../../../lib/server/app/waiting';
import { STEPS, stepOfAbout, type StepSlug } from '../../../lib/schedule/steps';
import { safeBack } from '../../../lib/server/safeBack';
import { appEdits } from '../../../lib/server/app/mode';
import type { Message } from '../../../lib/schedule/messages';
import { messageJob, nextStopFor, stopMove } from '../../../lib/server/app/pipeline';
import { runForToken } from '../../../lib/server/app/petition';

export const load: PageServerLoad = async (event) => {
	const { member, org } = organizer(event);
	const db = getDb();
	const group = (await readGroup(db, org.id)) ?? org;
	const now = new Date();
	/** Next in the pipeline, at the foot (Task 15). */
	// One message, for the job pages that end in "I sent it" (spec 7).
	const only = event.url.searchParams.get('only');
	const nextStop = await nextStopFor(db, group, messageJob(only), now);
	if (only) {
		const sent = await sentMarks(db, org.id, org.time_zone);
		return {
			single: true as const,
			nextStop,
			one: await oneMessage(db, group, only, now, event.url.origin),
			back: safeBack(event.url.searchParams.get('from'), '/messages'),
			sent: Object.fromEntries(sent),
			moved: appEdits(group.mode),
			steps: [] as StepTile[],
			...EMPTY_FOLDS
		};
	}
	// The step home (spec 5.1): four steps in pipeline order, each with its count and who is next.
	const [waiting, folds] = await Promise.all([offersFor(event, group, now), messageFolds(db, group, now, member.email)]);
	const steps: StepTile[] = STEPS.map((s) => {
		const mine = waiting.filter((o) => o.step === s.slug);
		const first = mine[0];
		return {
			slug: s.slug,
			name: s.name,
			count: mine.length,
			next: first ? { name: first.message.toName ?? 'one person', words: first.due.words, soon: first.due.soon } : null
		};
	});
	return {
		single: false as const,
		nextStop,
		one: null as Message | null,
		back: '',
		sent: {} as Record<string, string>,
		moved: appEdits(group.mode),
		steps,
		...folds
	};
};

type StepTile = { slug: StepSlug; name: string; count: number; next: { name: string; words: string; soon: boolean } | null };
const EMPTY_FOLDS: { sentToday: Done[]; notSending: Done[] } = { sentToday: [], notSending: [] };

/** The note after Sent names where Undo is only on a page that has Sent today (spec 5.3, checklist S13). */
function sentWords(back: string): string {
	const path = new URL(back, 'http://x.invalid').pathname;
	return path === '/messages' || /^\/messages\/(before|confirm|remind|after)$/.test(path)
		? "Marked sent. It is on the person's history. Undo is under Sent today."
		: 'Marked sent. It is written on the person’s contact history.';
}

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
			const back = safeBack(form.get('back'), '/messages');
			flash(event.cookies, sentWords(back), undefined, await planMove(org, about, String(form.get('before') ?? '')));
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
	},
	/** Undo under Sent today: takes back the organizer's own mark and its line on the person's history. */
	undosent: async (event) => {
		const { member, org } = organizer(event);
		const form = await event.request.formData();
		const about = String(form.get('about') ?? '');
		if (about) {
			const done = await undoSent(getDb(), org.id, member.email, about);
			flash(event.cookies, done ? 'Back on the list.' : 'Only the organizer who marked it sent can undo it.');
		}
		redirect(303, safeBack(form.get('back'), '/messages'));
	},
	/** Bring it back under Not sending: the email returns to its step if it is still offered. */
	bringback: async (event) => {
		const { member, org } = organizer(event);
		const form = await event.request.formData();
		const about = String(form.get('about') ?? '');
		if (about) {
			const done = await bringBack(getDb(), org.id, member.email, about);
			const step = STEPS.find((x) => x.slug === stepOfAbout(about));
			flash(event.cookies, !done ? 'Already back on the list.' : step ? `Back in ${step.name}${/[.?!]$/.test(step.name) ? '' : '.'}` : 'Back on the list.');
		}
		redirect(303, safeBack(form.get('back'), '/messages'));
	}
};
