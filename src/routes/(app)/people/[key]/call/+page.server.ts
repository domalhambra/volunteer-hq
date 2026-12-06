import { error, fail, redirect } from '@sveltejs/kit';
import { safeBack } from '../../../../../lib/server/safeBack';
import { stopMove, stopNow } from '../../../../../lib/server/app/pipeline';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../../lib/server/db/client';
import { answerer, flash, organizer } from '../../../../../lib/server/app/guard';
import { personDetail } from '../../../../../lib/server/app/people';
import { CONTACT_KINDS, logContact, type ContactKind } from '../../../../../lib/server/app/personEdit';
import { canChange } from '../../../../../lib/server/app/mode';
import { shortDateWords, shortName } from '../../../../../lib/schedule/dates';
import { timeOfDay, timesFit } from '../../../../../lib/schedule/fit';

const SHORT = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
const LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const QUAD: Record<string, string> = { nw: 'Northwest', ne: 'Northeast', se: 'Southeast', sw: 'Southwest' };
const part = (s: string) => QUAD[s.trim().toLowerCase()] ?? s.trim();

/** The kinds the call page offers, "Said yes" logging as a talk. */
const OUTCOMES: [string, string][] = [
	['talked', 'We talked'],
	['said-yes', 'Said yes'],
	['left-message', 'Left a message'],
	['no-answer', 'No answer'],
	['cant-help', "Can't help now"]
];

export const load: PageServerLoad = async (event) => {
	const { org, member } = organizer(event);
	const key = event.params.key;
	const db = getDb();
	const found = await personDetail(db, org.id, key, org.time_zone, member.email);
	if (!found) error(404, 'That person is not on your list.');
	// Only a new person gets this page; anyone else keeps the plain call and text.
	if (!found.isNew) redirect(303, `/people/${encodeURIComponent(key)}`);
	const p = found.person;
	const first = shortName(p.name ?? p.email ?? 'This person').split(' ')[0];
	const organizerName = member.name?.trim() || 'the organizer';
	const signedUp = found.answers.map((a) => a.submitted_on).filter((d): d is string => !!d).sort()[0] ?? null;
	const week = found.availability[0];
	const freeDays = week ? SHORT.map((d, i) => (week[d] ? LONG[i] : null)).filter((d): d is string => !!d) : [];
	const goodToKnow = found.labels.filter((l) => l.on && l.kind === 'good-to-know').map((l) => l.name);
	const areas = [
		...(p.home_quadrant ? [part(p.home_quadrant)] : []),
		...found.labels.filter((l) => l.on && l.kind === 'area').map((l) => l.name)
	].filter((a, i, all) => all.indexOf(a) === i);
	const times = week?.times_they_can_do ?? p.usual_times ?? '';
	// The part of the day their times fit, by the one rule Refill uses; none named, or all, says nothing.
	const fitting = ['08:00', '12:00', '17:00'].filter((start) => timesFit(times, start)).map(timeOfDay);
	const dayPart = fitting.length < 3 ? fitting[0].toLowerCase().slice(0, -1) : '';
	const day = freeDays[0] ?? (p.usual_days ? LONG.find((d) => p.usual_days!.toLowerCase().includes(d.slice(0, 3).toLowerCase())) : undefined);
	const when = [day, dayPart].filter(Boolean).join(' ') || 'day';
	return {
		key,
		name: p.name ?? p.email ?? 'This person',
		first,
		phone: p.phone,
		moved: canChange(org.mode),
		script: `Hi ${first}, this is ${organizerName} with ${org.name}. ${signedUp ? `You signed up to help on ${shortDateWords(signedUp)}. Thanks for that. ` : 'Thanks for signing up to help. '}Do you have a minute to find a time that suits you?`,
		told: [
			freeDays.length ? `Free ${freeDays.map((d) => d.slice(0, 3)).join(', ')}${week?.times_they_can_do ? ` ${week.times_they_can_do.toLowerCase()}` : ''}` : null,
			areas.length ? areas.join(', ') : null,
			goodToKnow.length ? goodToKnow.join(', ') : null
		].filter((x): x is string => !!x),
		text: `Hi ${first}, it's ${organizerName} with ${org.name}. Thanks for signing up. Could you help on a ${when}${areas.length ? ` in ${areas[0]}` : ''}? Reply with a day that works.`,
		outcomes: OUTCOMES,
		from: safeBack(event.url.searchParams.get('from'), `/people/${encodeURIComponent(key)}`)
	};
};

export const actions: Actions = {
	outcome: async (event) => {
		const { member, org } = answerer(event);
		const key = event.params.key!;
		const posted = await event.request.formData();
		const kind = String(posted.get('kind') ?? '');
		const from = safeBack(posted.get('from'), `/people/${encodeURIComponent(key)}`);
		const logged = kind === 'said-yes' ? 'talked' : kind;
		if (!(logged in CONTACT_KINDS)) return fail(400, { error: 'Pick what happened.' });
		const before = await stopNow(getDb(), org, key);
		const done = await logContact(getDb(), org.id, member.email, key, logged as ContactKind);
		if (!done) return fail(404, { error: 'That person is not on your list.' });
		flash(event.cookies, done.words, done.change, await stopMove(getDb(), org, key, before));
		redirect(303, kind === 'said-yes' ? `/book?person=${encodeURIComponent(key)}&from=${encodeURIComponent(from)}` : from);
	}
};
