import { fail, redirect, type RequestEvent } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../lib/server/db/client';
import { changer, flash, organizer } from '../../../../lib/server/app/guard';
import { appWroteAll, arrangeKey, firstName, cancelRun, finishRun, keeperReceived, petitionNeedsFrom, petitionState, receiveSigned } from '../../../../lib/server/app/petition';
import { ARRANGE_HEADING } from '../../../../lib/schedule/needs';
import { count } from '../../../../lib/server/app/forms';
import { readGroup } from '../../../../lib/server/mirror/screens';
import { addDays, daysBetween, todayIn } from '../../../../lib/schedule/dates';
import { appEdits, writesWorkbook } from '../../../../lib/server/app/mode';
import { blankBackHref, blankSheets, blankWords, callOrText, collectList, firstWord, petitionKeeper, stillOut } from '../../../../lib/server/app/homeNumbers';
import { forOrg } from '../../../../lib/server/db/scope';
import * as schema from '../../../../lib/server/db/schema';
import { safeBack } from '../../../../lib/server/safeBack';
import { bookingPerson, nextStopFor, stopMove, stopNow } from '../../../../lib/server/app/pipeline';

const SHOWS = ['all', 'held', 'asked', 'week'] as const;
type Show = (typeof SHOWS)[number];

export const load: PageServerLoad = async (event) => {
	const { org, member } = organizer(event);
	const group = (await readGroup(getDb(), org.id)) ?? org;
	const s = await petitionState(getDb(), group, new Date());
	// Signatures still with shift volunteers: a past shift's With circulator, no Retriever (Home section 6b), by way back (9).
	const out = await stillOut(getDb(), group.id, s.today, s.overdueDays);
	const { collect, dropoffs } = collectList(out, group.mode, s.today, group.time_zone, member.email);
	// G24: a synced row says what the app wrote on the stack's Sheet log row, the Circulator and the day.
	const wrote = writesWorkbook(group.mode)
		? await appWroteAll(getDb(), group, [...collect, ...dropoffs].flatMap((e) => (e.rows[0].stackId ? [e.rows[0].stackId] : [])))
		: new Map<string, string | null>();
	const entry = (e: (typeof collect)[number]) => ({ ...entryOf(e), wrote: (e.rows[0].stackId && wrote.get(e.rows[0].stackId)) || null });
	const blanks = group.petition_on ? (await blankSheets(getDb(), group.id)).back : [];
	const q = event.url.searchParams;
	const raw = q.get('show') ?? 'all';
	const show: Show = (SHOWS as readonly string[]).includes(raw) ? (raw as Show) : 'all';
	const find = (q.get('q') ?? '').trim();
	const weekEnd = addDays(s.today, 6);
	const pickupThisWeek = (h: (typeof s.holders)[number]) => {
		const d = h.pickup?.date ?? h.nextPickup;
		return !!d && d >= s.today && d <= weekEnd;
	};
	const named = (name: string) => !find || name.toLowerCase().includes(find.toLowerCase());
	const holders = s.holders.filter(
		(h) => named(h.name) && (show === 'all' || (show === 'held' && (h.daysHeld ?? 0) > s.overdueDays) || (show === 'week' && pickupThisWeek(h)))
	);
	return {
		/** Next in the pipeline, at the foot (Task 15). */
		nextStop: await nextStopFor(getDb(), org, 'sheets'),
		today: s.today,
		byDate: s.goal?.by_date ?? null,
		daysLeft: s.goal?.by_date ? daysBetween(s.today, s.goal.by_date) : null,
		show,
		find,
		more: q.get('more') === '1',
		counts: {
			all: s.holders.length,
			held: s.heldOver10,
			asked: s.waiting.length,
			week: s.holders.filter(pickupThisWeek).length
		},
		sheetsOut: s.holders.reduce((n, h) => n + h.sheetsOut, 0),
		// Sheets to distribute is its own section here, so its items stay off the card.
		needs: group.petition_on ? petitionNeedsFrom(s, group).filter((i) => i.kind === 'petition') : [],
		arrangeHeading: ARRANGE_HEADING,
		arrange: group.petition_on
			? s.toArrange.map((r) => {
					const { at: _at, ...row } = r;
					return { ...row, first: firstName(r.name), key: arrangeKey(r, group.mode, '/petition/sheets') };
				})
			: [],
		synced: writesWorkbook(group.mode),
		holders: show === 'asked' ? [] : holders,
		waiting: show === 'asked' ? s.waiting.filter((w) => named(w.name)) : [],
		runs: s.runs.map((r) => ({
			id: r.id,
			kind: r.kind,
			date: r.date,
			runner: r.runner,
			personKey: r.person_key,
			sheets: r.sheets,
			due: r.date < s.today,
			// S2: a delivery goes ahead without a way back, shown in amber.
			noReturn: s.noReturnRuns.includes(r.id)
		})),
		names: Object.fromEntries([...s.toArrange.map((r) => [r.personKey, r.name]), ...s.holders.map((h) => [h.key, h.name]), ...s.waiting.map((w) => [w.personKey, w.name])]),
		moved: appEdits(group.mode),
		overdueDays: s.overdueDays,
		stillOut: { signatures: out.signatures, late: out.late, shifts: out.shifts.length },
		// After shifts: the collect list, drop-offs to expect, and blank sheets to collect (8.3, 9, C5).
		collect: collect.map(entry),
		dropoffs: dropoffs.map(entry),
		blanks: blanks.map((b) => ({
			key: b.bookingKey,
			personKey: b.personKey,
			name: b.name,
			words: blankWords(b),
			keys: [
				...(appEdits(group.mode) ? [{ label: 'Got them', href: blankBackHref(b) }] : []),
				...(group.mode !== 'mirror' ? [callOrText(firstWord(b.name), b.personKey)] : [])
			]
		}))
	};
};

/** One entry as the page shows it: the people, the words, the red line and the key. */
function entryOf(e: ReturnType<typeof collectList>['collect'][number]) {
	const o = e.rows[0];
	return {
		id: e.id,
		people: e.rows.map((r) => ({ key: r.personKey, name: r.name })),
		date: o.date,
		where: o.where,
		signatures: e.rows.reduce((n, r) => n + r.signatures, 0),
		days: Math.max(...e.rows.map((r) => r.days)),
		overdue: e.rows.some((r) => r.late),
		reach: e.rows.length === 1 ? { phone: o.phone, email: o.email } : null,
		words: e.words,
		late: e.late,
		keys: e.keys,
		type: e.type
	};
}

/** The bookings a receipt key posts, as a JSON list of keys; null when the field is not one. */
function bookingsOf(form: FormData): string[] | null {
	try {
		const list: unknown = JSON.parse(String(form.get('bookings') ?? ''));
		return Array.isArray(list) && list.length > 0 && list.every((k) => typeof k === 'string' && k !== '') ? list : null;
	} catch {
		return null;
	}
}

/**
 * One receipt key (C1, C2) from the collect list or Updates: moved only (403
 * otherwise), then the words and their Undo, back where it was pressed.
 */
async function receipt(
	event: RequestEvent,
	take: (orgId: string, by: string, bookings: string[], form: FormData) => Promise<{ ok: true; words: string; change: string } | { ok: false; why: string } | null>
) {
	const { member, org } = changer(event);
	const form = await event.request.formData();
	const bookings = bookingsOf(form);
	// One person's receipt names their move (10.3); a batch of several people does not.
	const people = bookings ? [...new Set(await Promise.all(bookings.map((k) => bookingPerson(getDb(), org.id, k))))] : [];
	const personKey = people.length === 1 ? people[0] : null;
	const before = personKey ? await stopNow(getDb(), org, personKey) : null;
	const done = bookings ? await take(org.id, member.email, bookings, form) : null;
	if (!done) return fail(400, { error: 'Those sheets are already in, or the list changed. Refresh the page.' });
	if (!done.ok) return fail(400, { error: done.why });
	flash(event.cookies, done.words, done.change, personKey ? await stopMove(getDb(), org, personKey, before) : null);
	redirect(303, safeBack(form.get('back'), '/petition/sheets'));
}

export const actions: Actions = {
	/** An organizer's Got them (C1): the campaign has these bookings' signed sheets. */
	received: (event) => receipt(event, (orgId, by, bookings) => receiveSigned(getDb(), orgId, by, bookings, null)),
	/** "Got them from Alex" (C2): the keeper has what the runner brought, "Filled sheets turned in" with the runner's key. */
	keeper: (event) =>
		receipt(event, async (orgId, by, bookings, form) => {
			// C1, C2: only the keeper's own press is the keeper's receipt; another organizer's is Got them.
			const group = await readGroup(getDb(), orgId);
			const keeper = petitionKeeper(group?.drop_spots ?? [], await forOrg(getDb(), orgId).select(schema.member));
			if (keeper?.email !== by.trim().toLowerCase()) return { ok: false as const, why: 'Only the Petition Keeper presses Got them from the runner. Use Got them.' };
			return keeperReceived(getDb(), orgId, by, String(form.get('runner') ?? ''), bookings.map((bookingKey) => ({ bookingKey, sheets: null })));
		}),
	done: async (event) => {
		const { member, org } = changer(event);
		const form = await event.request.formData();
		const done = await finishRun(getDb(), org.id, member.email, String(form.get('run') ?? ''), { sheets: count(form.get('sheets')), signatures: count(form.get('signatures')), where: null }, todayIn(org.time_zone));
		if (!done) return fail(404, { error: 'That plan is not open any more.' });
		flash(event.cookies, done.words, done.change);
		redirect(303, safeBack(form.get('back'), '/petition/sheets'));
	},
	drop: async (event) => {
		const { member, org } = changer(event);
		const done = await cancelRun(getDb(), org.id, member.email, String((await event.request.formData()).get('run') ?? ''));
		if (!done) return fail(404, { error: 'That plan is not open any more.' });
		flash(event.cookies, done.words, done.change);
		redirect(303, '/petition/sheets');
	}
};
