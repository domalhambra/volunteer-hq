import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../lib/server/db/client';
import { countFull, findByPhoneOrEmail, groupForJoin, matchOrAdd, mayBook, openSpots, storeAnswers } from '../../../../lib/server/app/volunteer';
import { inGroup } from '../../../../lib/server/app/history';
import { placePerson, takeNotes, takeSpots } from '../../../../lib/server/app/book';
import { saveSheetPlan } from '../../../../lib/server/app/sheetPlan';
import type { SheetHas } from '../../../../lib/server/db/schema';
import { firstOf, rememberSignup, takeSignup } from '../../../../lib/server/app/signupNote';
import { writesWorkbook } from '../../../../lib/server/app/mode';
import type { Db } from '../../../../lib/server/db/client';
import type * as schema from '../../../../lib/server/db/schema';
import { dateWords, timeWords, todayIn } from '../../../../lib/schedule/dates';
import { bookingStateWord } from '../../../../lib/schedule/personWords';
import { parseSpotQuery, spotFilter } from '../../../../lib/schedule/spotFilter';
import { describeShifts } from '../../../../lib/server/app/schedule';
import { forOrg } from '../../../../lib/server/db/scope';
import { and, eq, inArray } from 'drizzle-orm';
import * as tables from '../../../../lib/server/db/schema';
import { parseCount } from '../../../../lib/schedule/counts';
import { isCount } from '../../../../lib/schedule/counts';

type Group = typeof schema.org.$inferSelect;
const FULL = 'This shift is full. Every spot is taken.';
const NOT_FOUND = 'We could not find you. Ask your organizer for the Setup form, or use the link they sent you.';

const HAS: readonly SheetHas[] = ['have', 'print', 'pickup', 'dropoff'];
const AREAS = ['Northwest', 'Northeast', 'Southeast', 'Southwest'];

// The fallback's picker: the next 14 days, the same as the personal link. Where, when and how many are open; never who.
const spotWords = async (db: Db, group: Group) =>
	(await openSpots(db, group, new Date(), 14)).map((s) => ({
		key: s.key,
		date: s.date,
		start: s.start,
		end: s.end,
		where: s.where,
		address: s.address,
		part: s.part,
		words: `${dateWords(s.date)}, ${timeWords(s.start, s.end)}`,
		open: s.open
	}));

/** A sign-up here is placed by `placePerson`, which makes the booking `booked`. The word is the own link's word for that state. */
const SIGNUP_WORD = bookingStateWord.booked;

/** How long after signing up the result page still lists the spots. */
const RECENT = 60 * 60_000;

/**
 * The spots a new volunteer just took, as the own link shows a spot: place, day and time, address, how full.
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
	const group = await groupForJoin(db, event.params.slug);
	if (!group) error(404, 'This sign-up page is not open.');
	// A synced group: find yourself by phone or email first (D13). No spots before that.
	if (writesWorkbook(group.mode)) return { group: group.name, fallback: true, setupUrl: group.setup_form_url, areas: [], spots: [], total: 0, query: parseSpotQuery(new URLSearchParams()), done: null, notes: [], first: '', took: [], petition: false, printOwn: false, has: null, confirmAddress: false };
	const now = new Date();
	const open = await openSpots(db, group, now, 14);
	const query = parseSpotQuery(event.url.searchParams);
	const { shown, total } = spotFilter(open, query, todayIn(group.time_zone, now));
	const done = event.url.searchParams.get('done');
	// The first name and what could not be booked ride in a one-shot cookie, never in the address.
	const said = done !== null ? takeSignup(event.cookies) : { first: '', notes: [], has: null, confirmAddress: false };
	return {
		fallback: false,
		group: group.name,
		setupUrl: null,
		areas: AREAS,
		spots: shown,
		total,
		query,
		done,
		notes: said.notes,
		first: said.first,
		petition: group.petition_on,
		printOwn: group.print_own,
		has: said.has,
		confirmAddress: said.confirmAddress,
		took: done !== null ? await tookSpots(db, group, event.url.searchParams.getAll('s').slice(0, 10)) : []
	};
};

export const actions: Actions = {
	default: async (event) => {
		const db = getDb();
		const group = await groupForJoin(db, event.params.slug);
		if (!group) return fail(404, { error: 'This sign-up page is not open.', name: '', email: '', phone: '' });
		const form = await event.request.formData();
		// A field people never see. A form that fills it is a robot.
		if (String(form.get('website') ?? '')) redirect(303, `/join/${event.params.slug}?done=0`);
		if (writesWorkbook(group.mode)) return fallback(db, group, form);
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
		const address = String(form.get('address') ?? '').trim().slice(0, 300) || null;
		const typedSheets = { has, sheetsText: countText, address: address ?? '' };
		if (form.has('filter')) return filtered(db, group, form, { name, email, phone, areas, note, ...typedSheets });
		const picked = form.getAll('shift').map(String).slice(0, 10);
		const typed = { name, email, phone, areas, note, picked, ...typedSheets };
		if (!name) return fail(400, { error: 'Write your name.', ...typed });
		if (!email && !phone) return fail(400, { error: 'Write an email address or a phone number, so the organizer can reach you.', ...typed });
		if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(400, { error: 'That email address does not look right.', ...typed });
		if (sheets !== null && !isCount(sheets)) return fail(400, { error: 'Type a number of sheets.', ...typed });
		const today = todayIn(group.time_zone);
		const { person, isNew } = await inGroup(db, group.id, async (t) => {
			const { person, isNew } = await matchOrAdd(t, group.id, { name, email, phone }, 'Sign-up page');
			const answers = [
				...(areas.length ? [{ question: 'Parts of town', answer: areas.join(', ') }] : []),
				...(note ? [{ question: 'Anything to know', answer: note }] : [])
			];
			await storeAnswers(t, group.id, person.source_key, 'Sign-up page', { name, email, phone }, answers, today);
			return { person, isNew };
		});
		// One transaction under the group's lock, the own link's way: overlaps skip, full spots lose, the rest are gone.
		const wanted = [...new Set(picked)];
		const open = new Set((await openSpots(db, group, new Date(), 14, person.source_key)).map((s) => s.key));
		const offered = wanted.filter((k) => open.has(k));
		const done = await takeSpots(db, group.id, group.time_zone, { personKey: person.source_key, shiftKeys: offered, by: `volunteer:${person.source_key}`, source: 'signup' });
		const full = (await countFull(db, group, wanted.filter((k) => !open.has(k)), person.source_key)) + done.full;
		const other = wanted.length - offered.length + done.gone - full;
		// Only the shifts they took go in the address, so the next page can list them. What they typed rides in a cookie.
		const back = new URLSearchParams({ done: String(done.booked.length) });
		for (const key of done.booked) back.append('s', key);
		const notes = takeNotes(done.skipped, full, other);
		// One answer for every spot just taken. An address is taken only from a new person (S18): anyone matched
		// by email or phone could otherwise have paper sent to a stranger's address, so theirs is dropped and an organizer confirms.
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
			const given = has === 'dropoff' && isNew ? address : null;
			const plan = await saveSheetPlan(db, group.id, `volunteer:${person.source_key}`, mine.map((b) => b.source_key), {
				has,
				sheets,
				deliverTo: given,
				wantBy: null,
				pickupAt: null,
				...(has === 'dropoff' && !given ? { addressLater: true as const } : {})
			});
			if (plan.ok) {
				saved = has;
				confirmAddress = has === 'dropoff' && !given && !isNew;
			} else notes.push('Your sheets answer was not saved. Your organizer will ask you about sheets.');
		}
		rememberSignup(event.cookies, { first: firstOf(name), notes, has: saved, confirmAddress });
		redirect(303, `/join/${event.params.slug}?${back}`);
	}
};

/**
 * A filter key on the sign-up page: the typed details come back as they were, with the chosen filter applied to the
 * open spots. Every spot already checked comes back checked, even one the filter now hides. Nothing is stored and nothing goes in the address.
 */
async function filtered(db: Db, group: Group, form: FormData, typed: { name: string; email: string | null; phone: string | null; areas: string[]; note: string; has: SheetHas | null; sheetsText: string; address: string }) {
	const current = new URLSearchParams({ when: String(form.get('when') ?? ''), tod: String(form.get('tod') ?? ''), part: String(form.get('part') ?? '') });
	const [key, ...rest] = String(form.get('filter') ?? '').split(':');
	if (key === 'when' || key === 'tod' || key === 'part') current.set(key, rest.join(':'));
	const query = parseSpotQuery(current);
	const now = new Date();
	const { shown, total } = spotFilter(await openSpots(db, group, now, 14), query, todayIn(group.time_zone, now));
	return {
		filtered: true as const,
		name: typed.name,
		email: typed.email ?? '',
		phone: typed.phone ?? '',
		areas: typed.areas,
		note: typed.note,
		has: typed.has,
		sheetsText: typed.sheetsText,
		address: typed.address,
		query,
		spots: shown,
		total,
		picked: form.getAll('shift').map(String).slice(0, 10)
	};
}

/**
 * A synced group's sign-up page (D13): what someone typed finds a person already
 * on People, by phone or email; then they pick one open spot, booked Tentative
 * and flagged for an organizer. It never adds a person, shows nothing about the
 * person (not even a name), and cannot cancel or change a booking. Someone not
 * found, or without the Setup form on file, is sent to the Setup form. Both look
 * the same from outside, so the page never says who is on People.
 */
async function fallback(db: Db, group: Group, form: FormData) {
	const who = String(form.get('who') ?? '').trim().slice(0, 200);
	if (!who) return fail(400, { error: 'Write your phone number or email address.', who });
	const found = await findByPhoneOrEmail(db, group.id, who);
	if (!found || !(await mayBook(db, group, found.personKey))) {
		// The address is checked as https:// when an organizer saves it.
		if (group.setup_form_url) redirect(303, group.setup_form_url, { external: true });
		return fail(400, { error: NOT_FOUND, who });
	}
	const spots = await spotWords(db, group);
	const shift = String(form.get('shift') ?? '');
	if (!shift) return { step: 'pick', who, spots };
	const picked = spots.find((s) => s.key === shift);
	if (!picked) return fail(400, { error: 'That spot is not open any more. Pick another.', step: 'pick', who, spots });
	const done = await placePerson(db, group.id, group.time_zone, { personKey: found.personKey, shiftKey: shift, source: 'fallback', by: `volunteer:${found.personKey}` });
	if (!done.ok) {
		// Another refusal could name a shift the person holds: say only that it did not work.
		const why = done.why === FULL ? `${FULL} Pick another.` : 'That spot could not be booked. Pick another, or use the link your organizer sent you.';
		return fail(400, { error: why, step: 'pick', who, spots: await spotWords(db, group) });
	}
	return { booked: { where: picked.where, words: picked.words }, petition: group.petition_on };
}
