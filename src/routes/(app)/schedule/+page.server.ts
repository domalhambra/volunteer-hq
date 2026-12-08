import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../lib/server/db/client';
import { member, organizer } from '../../../lib/server/app/guard';
import { bringBack, needsFor, setAsideItem, snoozeItem } from '../../../lib/server/app/needs';
import { daySentence, rangeSentence, shiftsBetween } from '../../../lib/server/app/schedule';
import { readGroup } from '../../../lib/server/mirror/screens';
import { addDays, dateWords, mondayOf, todayIn, zonedInstant } from '../../../lib/schedule/dates';
import { monthWeeks } from '../../../lib/schedule/month';
import { notNowUntil } from '../../../lib/schedule/needs';
import { safeBack } from '../../../lib/server/safeBack';
import { appEdits, canChange } from '../../../lib/server/app/mode';
import { signatureLine, todayBoard } from '../../../lib/server/app/today';
import { hiddenPages, shown as pageShown } from '../../../lib/pages';
import { scheduleMarks } from '../../../lib/server/app/pipeline';

const ISO = /^\d{4}-\d{2}-\d{2}$/;

export const load: PageServerLoad = async (event) => {
	const { member: m, org } = member(event);
	const db = getDb();
	const group = (await readGroup(db, org.id)) ?? org;
	const now = new Date();
	const today = todayIn(group.time_zone, now);
	const zoomText = event.url.searchParams.get('zoom');
	const zoom = zoomText === '7' ? 7 : zoomText === '28' ? 28 : 1;
	const asked = event.url.searchParams.get('day') ?? '';
	// One day opens on tomorrow (design rule 1); 7 days count from today; the
	// 28-day calendar is four whole weeks from the Monday of the asked day's week.
	const start = ISO.test(asked) ? asked : zoom === 1 ? addDays(today, 1) : today;
	const from = zoom === 28 ? mondayOf(start) : start;
	const to = addDays(from, zoom - 1);
	const organizerView = m.role === 'organizer';
	const shifts = await shiftsBetween(db, group.id, from, to, {
		seesPrivate: organizerView || m.sees_private
	}, group.time_zone);
	// A viewer sees short names only (spec section 9).
	const shown = organizerView
		? shifts
		: shifts.map((s) => ({
				...s,
				people: s.people.map((p) => ({ ...p, name: p.short, personKey: '', sheet: null })),
				gone: []
			}));
	const days = Array.from({ length: zoom }, (_, i) => addDays(from, i));
	// The organizer's three reads at once (I6): Needs you, the Today board, and the pipeline's marks.
	const [needs, tiles, marks, signatures] = organizerView
		? await Promise.all([needsFor(db, group, now), todayBoard(db, group, now), scheduleMarks(db, group, now), signatureLine(db, group, now)])
		: [null, [], null, null];
	return {
		zoom,
		from,
		to,
		today,
		zone: group.time_zone,
		days,
		title:
			zoom === 1
				? from === today
					? 'Today'
					: from === addDays(today, 1)
						? 'Tomorrow'
						: dateWords(from)
				: zoom === 7
					? 'The next 7 days'
					: 'The next 28 days',
		subtitle: zoom === 1 ? dateWords(from) : `${dateWords(from)} to ${dateWords(to)}`,
		// The 28 days start on a Monday; days already gone do not count as open.
		sentence: zoom === 1 ? daySentence(shown) : rangeSentence(zoom === 28 ? shown.filter((s) => s.date >= today) : shown),
		shifts: shown,
		weeks: zoom === 28 ? monthWeeks(from, today, shown) : [],
		needs: needs?.items ?? [],
		// The Today board leads the page the app opens on (Dom, 2026-12-04).
		tiles,
		pipelineLate: pageShown('pipeline', hiddenPages(group)) ? (marks?.late ?? null) : null,
		/** The signature total against the goal, on the Today panel (Dom, 2026-12-06). */
		signatures,
		// The stop marker on each row (Task 15), organizers only.
		stops: marks ? Object.fromEntries([...marks.of].map(([k, v]) => [k, { n: v.n, name: v.name }])) : {},
		organizer: organizerView,
		moved: appEdits(group.mode),
		/** The answers (Can't make it, Said yes, Said no, Put someone here) show in synced and moved. */
		canAnswer: canChange(group.mode)
	};
};

/** Where a form asked to land: a path on this site, else the schedule. */
const backTo = (form: FormData) => {
	return safeBack(form.get('back'), '/schedule');
};

export const actions: Actions = {
	/** "Set aside for today": hides one item until tomorrow. */
	notnow: async (event) => {
		const { org } = organizer(event);
		const form = await event.request.formData();
		const item = String(form.get('item') ?? '');
		if (!item) return fail(400, { error: 'Nothing to hide.' });
		await setAsideItem(getDb(), org.id, item, notNowUntil(new Date(), org.time_zone));
		redirect(303, backTo(form));
	},
	/** "Bring back": puts a set-aside item on the list again. It only deletes the app's own snooze row, so every mode may do it, like "Set aside for today". */
	bringback: async (event) => {
		const { org } = organizer(event);
		const form = await event.request.formData();
		const item = String(form.get('item') ?? '');
		if (!item) return fail(400, { error: 'Nothing to bring back.' });
		await bringBack(getDb(), org.id, item);
		redirect(303, backTo(form));
	},
	/** "Leave it open": hides an opened spot until its shift starts. */
	leave: async (event) => {
		const { org } = organizer(event);
		const form = await event.request.formData();
		const item = String(form.get('item') ?? '');
		if (!item.startsWith('opened:')) return fail(400, { error: 'Nothing to leave open.' });
		// The item names the shift key, whose date and start are its last two parts.
		const m = /:(\d{4}-\d{2}-\d{2}):(\d{2}:\d{2})-/.exec(item);
		const until = m
			? zonedInstant(m[1], m[2], org.time_zone)
			: new Date(Date.now() + 7 * 86_400_000);
		await snoozeItem(getDb(), org.id, item, until);
		redirect(303, backTo(form));
	}
};
