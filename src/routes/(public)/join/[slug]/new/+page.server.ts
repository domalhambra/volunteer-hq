import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../../lib/server/db/client';
import { countFull, groupBySlug, inLastHourOf, matchOrAdd, openSpots, storeAnswers } from '../../../../../lib/server/app/volunteer';
import { lateSheets } from '../../../../../lib/schedule/lastHour';
import { groupContact } from '../../../../../lib/schedule/contact';
import { inGroup } from '../../../../../lib/server/app/history';
import { takeNotes, takeSpots } from '../../../../../lib/server/app/book';
import { saveSheetPlan } from '../../../../../lib/server/app/sheetPlan';
import type { SheetHas } from '../../../../../lib/server/db/schema';
import { firstOf, rememberSignup, takeSignup } from '../../../../../lib/server/app/signupNote';
import type { Db } from '../../../../../lib/server/db/client';
import type * as schema from '../../../../../lib/server/db/schema';
import { dateWords, timeWords, todayIn } from '../../../../../lib/schedule/dates';
import { bookingStateWord } from '../../../../../lib/schedule/personWords';
import { parseSpotQuery, spotFilter, wardChoices } from '../../../../../lib/schedule/spotFilter';
import { describeShifts } from '../../../../../lib/server/app/schedule';
import { forOrg } from '../../../../../lib/server/db/scope';
import { and, eq, inArray } from 'drizzle-orm';
import * as tables from '../../../../../lib/server/db/schema';
import { parseCount } from '../../../../../lib/schedule/counts';
import { isCount } from '../../../../../lib/schedule/counts';
import { BUDDY_PAIR } from '../../../../../lib/server/app/buddy';

type Group = typeof schema.org.$inferSelect;

const HAS: readonly SheetHas[] = ['have', 'print', 'pickup', 'dropoff'];
const AREAS = ['Northwest', 'Northeast', 'Southeast', 'Southwest'];

/** A sign-up here is placed by `placePerson`, which makes the booking `booked`. The word is the scheduling link's word for that state. */
const SIGNUP_WORD = bookingStateWord.booked;

/** How long after signing up the result page still lists the spots. */
const RECENT = 60 * 60_000;

/**
 * The spots a new volunteer just took, as the scheduling link shows a spot: place, day and time, address, how full.
 * Only a shift with a sign-up booking made in the last hour is listed; any other key in the address is dropped.
 * The address carries only shift keys, so no one's booking state is read: the word is the one for a fresh sign-up.
 * The hour counts from the booking's first change-log line (its insert).
 */
async function tookSpots(db: Db, group: Group, keys: string[], now = new Date()) {
	if (!keys.length) return [];
	const scoped = forOrg(db, group.id);
	const bookings = await scoped.select(tables.booking, and(inArray(tables.booking.shift_key, keys), eq(tables.booking.source, 'signup')));
	if (!bookings.length) return [];
	const lines = await scoped.select(
		tables.change,
		and(eq(tables.change.table_name, 'booking'), inArray(tables.change.record_key, bookings.map((b) => b.source_key)))
	);
	const since = now.getTime() - RECENT;
	const recent = new Set<string>();
	for (const b of bookings) {
		const mine = lines.filter((l) => l.record_key === b.source_key && !l.undone_at).map((l) => l.at.getTime());
		// No history line means no known time: not listed.
		if (mine.length && Math.min(...mine) >= since && b.state !== 'cancelled') recent.add(b.shift_key);
	}
	const rows = await scoped.select(tables.shift, inArray(tables.shift.source_key, [...recent]));
	const views = await describeShifts(db, group.id, rows, { seesPrivate: false }, group.time_zone);
	return views
		.sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start))
		.map((s) => ({
			key: s.key,
			where: s.where.name,
			address: s.where.address,
			words: `${dateWords(s.date)}, ${timeWords(s.start, s.end)}`,
			filled: s.people.length,
			spots: s.spots,
			status: SIGNUP_WORD
		}));
}

export const load: PageServerLoad = async (event) => {
	const db = getDb();
	// A moved group's own intake (spec 13.6): the only public page that adds a person. A synced or mirror group has none.
	const group = await groupBySlug(db, event.params.slug);
	if (!group) error(404, 'This sign-up page is not open.');
	const now = new Date();
	const open = await openSpots(db, group, now, 14);
	const query = parseSpotQuery(event.url.searchParams);
	const { shown, total } = spotFilter(open, query, todayIn(group.time_zone, now));
	const wards = wardChoices(spotFilter(open, { ...query, ward: null }, todayIn(group.time_zone, now)).shown, query.ward);
	const done = event.url.searchParams.get('done');
	// The first name and what could not be booked ride in a one-shot cookie, never in the address.
	const said = done !== null ? takeSignup(event.cookies) : { first: '', notes: [], has: null, confirmAddress: false, buddy: null };
	return {
		group: group.name,
		contact: groupContact(group),
		areas: AREAS,
		spots: shown,
		total,
		query,
		wards,
		done,
		notes: said.notes,
		first: said.first,
		petition: group.petition_on,
		printOwn: group.print_own,
		has: said.has,
		confirmAddress: said.confirmAddress,
		// The thanks after Want a buddy? Yes: the same words matched or not, never a name.
		buddy: said.buddy === 'pair' ? BUDDY_PAIR : null,
		took: done !== null ? await tookSpots(db, group, event.url.searchParams.getAll('s').slice(0, 10)) : []
	};
};

export const actions: Actions = {
	default: async (event) => {
		const db = getDb();
		const group = await groupBySlug(db, event.params.slug);
		if (!group) return fail(404, { error: 'This sign-up page is not open.', name: '', email: '', phone: '' });
		const form = await event.request.formData();
		// A field people never see. A form that fills it is a robot.
		if (String(form.get('website') ?? '')) redirect(303, `/join/${event.params.slug}/new?done=0`);
		const name = String(form.get('name') ?? '').trim().slice(0, 120);
		const email = String(form.get('email') ?? '').trim().slice(0, 200) || null;
		const phone = String(form.get('phone') ?? '').trim().slice(0, 40) || null;
		const areas = form.getAll('area').map(String).filter((a) => AREAS.includes(a));
		const note = String(form.get('note') ?? '').trim().slice(0, 1000);
		// A filter key is a submit key in this form: it sends back what was typed with the new filter, and books nothing.
		// (SvelteKit does not mix a default action with named ones, so the key is a field of the default action.)
		// The optional sheets answer (5.1); asked only with the petition on, and printing only where the group allows it.
		const asked = group.petition_on ? String(form.get('has') ?? '') : '';
		const has = HAS.find((h) => h === asked && (h !== 'print' || group.print_own)) ?? null;
		const countText = String(form.get('sheets') ?? '').trim();
		const parsed = has ? parseCount(countText) : null;
		const sheets = parsed === undefined ? NaN : parsed;
		// No address is asked here (Dec 8): drop-offs are set by phone, so a posted `address` is never read.
		// The buddy answer: Yes, No, or not answered, as on the scheduling link (Dec 8). No name is asked (Dom, 2026-12-09).
		const buddyAsked = String(form.get('buddy') ?? '');
		const buddy: 'yes' | 'no' | null = buddyAsked === 'yes' ? 'yes' : buddyAsked === 'no' ? 'no' : null;
		const typedSheets = { has, sheetsText: countText, buddy };
		if (form.has('filter')) return filtered(db, group, form, { name, email, phone, areas, note, ...typedSheets });
		const picked = form.getAll('shift').map(String).slice(0, 10);
		const typed = { name, email, phone, areas, note, picked, ...typedSheets };
		const wantsBuddy = buddy === 'yes' ? true : buddy === 'no' ? false : null;
		if (!name) return fail(400, { error: 'Write your name.', ...typed });
		if (!email && !phone) return fail(400, { error: 'Write an email address or a phone number, so the organizer can reach you.', ...typed });
		if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(400, { error: 'That email address does not look right.', ...typed });
		if (sheets !== null && !isCount(sheets)) return fail(400, { error: 'Type a number of sheets.', ...typed });
		// B2: no sheets asked for online in the last hour before a shift; the same refusal as the scheduling link.
		if ((has === 'pickup' || has === 'dropoff') && (await inLastHourOf(db, group, picked, new Date())) !== null) {
			return fail(400, { error: lateSheets(groupContact(group)), ...typed });
		}
		const today = todayIn(group.time_zone);
		const { person, isNew } = await inGroup(db, group.id, async (t) => {
			const { person, isNew } = await matchOrAdd(t, group.id, { name, email, phone }, 'Sign-up page', new Date());
			const answers = [
				...(areas.length ? [{ question: 'Parts of town', answer: areas.join(', ') }] : []),
				...(note ? [{ question: 'Anything to know', answer: note }] : [])
			];
			await storeAnswers(t, group.id, person.source_key, 'Sign-up page', { name, email, phone }, answers, today);
			return { person, isNew };
		});
		// One transaction under the group's lock, the scheduling link's way: overlaps skip, full spots lose, the rest are gone.
		// A second press (A7): a spot this person already holds is not asked for again; it is listed as booked, as the first press did.
		const holds = (
			await forOrg(db, group.id).select(tables.booking, and(eq(tables.booking.person_key, person.source_key), eq(tables.booking.source, 'signup'), inArray(tables.booking.shift_key, [...new Set(picked)].length ? [...new Set(picked)] : [''])))
		).filter((b) => tables.HOLDS_SPOT.includes(b.state)).map((b) => b.shift_key);
		const wanted = [...new Set(picked)].filter((k) => !holds.includes(k));
		const open = new Set((await openSpots(db, group, new Date(), 14, person.source_key)).map((s) => s.key));
		const offered = wanted.filter((k) => open.has(k));
		const done = await takeSpots(db, group.id, group.time_zone, { personKey: person.source_key, shiftKeys: offered, wantsBuddy, by: `volunteer:${person.source_key}`, source: 'signup' });
		const buddySaid = done.booked.length > 0 && wantsBuddy ? ('pair' as const) : null;
		const full = (await countFull(db, group, wanted.filter((k) => !open.has(k)), person.source_key)) + done.full;
		const other = wanted.length - offered.length + done.gone - full;
		// Only the shifts they took go in the address, so the next page can list them. What they typed rides in a cookie.
		const shown = [...new Set(picked)].filter((k) => holds.includes(k) || done.booked.includes(k));
		const back = new URLSearchParams({ done: String(shown.length) });
		for (const key of shown) back.append('s', key);
		const notes = takeNotes(done.skipped, full, other);
		// One answer for every spot just taken. A drop-off is saved with no address (Dec 8): the organizer sets it by phone.
		// A matched person reads that the organizer will confirm where (S18); a new one reads the drop-off words.
		let saved: SheetHas | null = null;
		let confirmAddress = false;
		if (has && done.booked.length) {
			// Only the bookings that hold a spot: an older cancelled one on the same shift is not on the list.
			const mine = (
				await forOrg(db, group.id).select(
					tables.booking,
					and(eq(tables.booking.person_key, person.source_key), eq(tables.booking.source, 'signup'), inArray(tables.booking.shift_key, done.booked))
				)
			).filter((b) => tables.HOLDS_SPOT.includes(b.state));
			const plan = await saveSheetPlan(db, group.id, `volunteer:${person.source_key}`, mine.map((b) => b.source_key), {
				has,
				sheets,
				deliverTo: null,
				wantBy: null,
				pickupAt: null,
				...(has === 'dropoff' ? { addressLater: true as const } : {})
			});
			if (plan.ok) {
				saved = has;
				confirmAddress = has === 'dropoff' && !isNew;
			} else notes.push('Your sheets answer was not saved. Your organizer will ask you about sheets.');
		}
		rememberSignup(event.cookies, { first: firstOf(name), notes, has: saved, confirmAddress, buddy: buddySaid });
		redirect(303, `/join/${event.params.slug}/new?${back}`);
	}
};

/**
 * A filter key on the sign-up page: the typed details come back as they were, with the chosen filter applied to the
 * open spots. Every spot already checked comes back checked, even one the filter now hides. Nothing is stored and nothing goes in the address.
 */
async function filtered(db: Db, group: Group, form: FormData, typed: { name: string; email: string | null; phone: string | null; areas: string[]; note: string; has: SheetHas | null; sheetsText: string; buddy: 'yes' | 'no' | null }) {
	const current = new URLSearchParams({ when: String(form.get('when') ?? ''), tod: String(form.get('tod') ?? ''), ward: String(form.get('ward') ?? '') });
	const [key, ...rest] = String(form.get('filter') ?? '').split(':');
	if (key === 'when' || key === 'tod' || key === 'ward') current.set(key, rest.join(':'));
	const query = parseSpotQuery(current);
	const now = new Date();
	const open = await openSpots(db, group, now, 14);
	const today = todayIn(group.time_zone, now);
	const { shown, total } = spotFilter(open, query, today);
	return {
		filtered: true as const,
		name: typed.name,
		email: typed.email ?? '',
		phone: typed.phone ?? '',
		areas: typed.areas,
		note: typed.note,
		has: typed.has,
		sheetsText: typed.sheetsText,
		buddy: typed.buddy,
		query,
		spots: shown,
		total,
		wards: wardChoices(spotFilter(open, { ...query, ward: null }, today).shown, query.ward),
		picked: form.getAll('shift').map(String).slice(0, 10)
	};
}
