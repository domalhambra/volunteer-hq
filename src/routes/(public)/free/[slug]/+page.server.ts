import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../lib/server/db/client';
import { fromPersonLink, groupBySlug, matchOrAdd, myShifts, nextMonday, openSpots, saveFree } from '../../../../lib/server/app/volunteer';
import { inGroup } from '../../../../lib/server/app/history';
import { addDays, dateWords, timeWords, todayIn, weekday } from '../../../../lib/schedule/dates';
import { firstOf, rememberSignup, takeSignup } from '../../../../lib/server/app/signupNote';
import { timesFit } from '../../../../lib/schedule/fit';
import { comparePrioritySpots, type PriorityKind } from '../../../../lib/schedule/priorities';
import { floating, overlapsHeld } from '../../../../lib/schedule/spotFilter';
import type { Db } from '../../../../lib/server/db/client';
import type * as schema from '../../../../lib/server/db/schema';

const AREAS = ['Northwest', 'Northeast', 'Southeast', 'Southwest'];
const TIMES = ['Mornings', 'Afternoons', 'Evenings', 'Any time'];
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const FITTING = 3;

type Group = typeof schema.org.$inferSelect;

/**
 * Who the page is talking to, when the volunteer came from their own link
 * (`?from=<token>`). A link from another group, or one that is off, says nothing.
 * The shared page itself shows nothing about any person and fills nothing in (spec section 9).
 */
async function knownFrom(db: Db, group: Group, from: string | null) {
	if (!from) return null;
	const found = await fromPersonLink(db, from);
	return found && found.group.id === group.id ? { token: from, person: found.person } : null;
}

/** What was sent, read back from the address it redirected to. Only what the volunteer typed. */
function told(params: URLSearchParams) {
	const days = (params.get('days') ?? '').split(',').map(Number).filter((d) => Number.isInteger(d) && d >= 1 && d <= 7);
	const times = (params.get('time') ?? '').split(',').filter((t) => TIMES.includes(t));
	const areas = (params.get('area') ?? '').split(',').filter((a) => AREAS.includes(a));
	return { days, times, areas };
}

export const load: PageServerLoad = async (event) => {
	const db = getDb();
	const group = await groupBySlug(db, event.params.slug);
	if (!group) error(404, 'This page is not open.');
	const now = new Date();
	const monday = nextMonday(group.time_zone, now);
	const known = await knownFrom(db, group, event.url.searchParams.get('from'));
	const base = {
		group: group.name,
		range: `${dateWords(monday)} to ${dateWords(addDays(monday, 6))}`,
		areas: AREAS,
		times: TIMES,
		from: known?.token ?? null,
		first: known ? firstOf(known.person.name) : null
	};
	if (event.url.searchParams.get('done') !== '1') return { ...base, done: null };

	const said = told(event.url.searchParams);
	const saturday = addDays(monday, -2);
	// Spots that fit show only when the page knows who this is, and never one that clashes with a shift they hold.
	let fits: { key: string; where: string; words: string; open: number; part: string | null; priority: PriorityKind }[] = [];
	if (known) {
		const held = (await myShifts(db, group, known.person.source_key, now)).filter((m) => m.state !== 'cancelled').map((m) => floating(m.shift.date, m.shift.start, m.shift.end));
		const times = said.times.join(', ');
		const matching = (await openSpots(db, group, now, 14, known.person.source_key))
			.filter((s) => s.date >= monday && s.date <= addDays(monday, 6))
			.filter((s) => said.days.includes(weekday(s.date)))
			.filter((s) => timesFit(times, s.start))
			.filter((s) => !said.areas.length || (s.part !== null && said.areas.includes(s.part)))
			.filter((s) => !overlapsHeld(s, held))
			.sort(comparePrioritySpots);
		const fitLimit = Math.max(FITTING, matching.filter((s) => s.priority != null).length);
		fits = matching
			.slice(0, fitLimit)
			.map((s) => ({ key: s.key, where: s.where, words: `${dateWords(s.date)}, ${timeWords(s.start, s.end)}`, open: s.open, part: s.part, priority: s.priority ?? null }));
	}
	return {
		...base,
		done: {
			first: base.first ?? takeSignup(event.cookies).first,
			days: said.days.map((d) => DAY_NAMES[d - 1]),
			times: said.times,
			areas: said.areas,
			// The Saturday before the week they gave; past already when the week starts tomorrow.
			by: saturday >= todayIn(group.time_zone, now) ? dateWords(saturday) : null,
			fits
		}
	};
};

export const actions: Actions = {
	default: async (event) => {
		const db = getDb();
		const group = await groupBySlug(db, event.params.slug);
		if (!group) return fail(404, { error: 'This page is not open.' });
		const form = await event.request.formData();
		if (String(form.get('website') ?? '')) redirect(303, `/free/${event.params.slug}?done=1`);
		const known = await knownFrom(db, group, String(form.get('from') ?? '') || null);
		const email = String(form.get('email') ?? '').trim().toLowerCase().slice(0, 200);
		const name = String(form.get('name') ?? '').trim().slice(0, 120);
		if (!known && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(400, { error: 'Write your email address, so the answer reaches your organizer.' });
		const days = [...new Set(form.getAll('day').map(Number).filter((d) => d >= 1 && d <= 7))];
		if (!days.length) return fail(400, { error: 'Pick at least one day, or close this page if no day works.' });
		const times = form.getAll('time').map(String).filter((t) => TIMES.includes(t));
		const areas = form.getAll('area').map(String).filter((a) => AREAS.includes(a));
		const monday = nextMonday(group.time_zone, new Date());
		await inGroup(db, group.id, async (t) => {
			if (known) return saveFree(t, group.id, known.person.source_key, known.person.name, monday, { days, times: times.join(', '), areas: areas.join(', ') });
			const { person } = await matchOrAdd(t, group.id, { name: name || email, email, phone: null }, 'When are you free', new Date());
			await saveFree(t, group.id, person.source_key, person.name, monday, { days, times: times.join(', '), areas: areas.join(', ') });
		});
		const back = new URLSearchParams({ done: '1', days: days.join(',') });
		if (times.length) back.set('time', times.join(','));
		if (areas.length) back.set('area', areas.join(','));
		if (known) back.set('from', known.token);
		else if (name) rememberSignup(event.cookies, { first: firstOf(name), notes: [] });
		redirect(303, `/free/${event.params.slug}?${back}`);
	}
};
