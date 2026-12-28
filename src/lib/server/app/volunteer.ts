import { error } from '@sveltejs/kit';
import { and, eq, gte, inArray, lte } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { addDays, mondayOf, todayIn, zonedInstant } from '../../schedule/dates';
import { reportEndInstant } from './report';
import { isPriorityPlace, priorityOfSpot, type PriorityKind } from '../../schedule/priorities';
import { loadPrioritySource } from './priorities';
import { describeShifts, type ShiftView } from './schedule';
import { findToken, turnedOff } from './tokens';
import { appEdits, canChange, writesWorkbook } from './mode';
import { flush, freeRows } from './book';
import { inGroup, updateTracked } from './history';
import { knownCells, queueWrite, replaceUntried, type Writer } from '../sync/outbox';
import { usualDaysCell, usualTimesCell } from '../../schedule/usualDays';
import type { Ward } from '../../schedule/wards';
import { inLastHour } from '../../schedule/lastHour';
import { tidyAddress } from '../../schedule/address';
import { followBookingKey } from '../../workbook/keys';

type Group = typeof schema.org.$inferSelect;
type Person = typeof schema.person.$inferSelect;

/** The group and person a personal link belongs to, or null. Open to a moved or synced group. */
export async function fromPersonLink(db: Db, token: string) {
	const row = await findToken(db, token);
	if (!row || row.kind !== 'person' || !row.person_key) return null;
	const [group] = await db.select().from(schema.org).where(eq(schema.org.id, row.org_id));
	if (!group || !canChange(group.mode)) return null;
	const [person] = await forOrg(db, group.id).select(schema.person, eq(schema.person.source_key, row.person_key));
	if (!person || person.archived) return null;
	return { group, person, token: row };
}

/** The group behind a public page address, only once it moved over: a synced group's sign-ups go through the workbook. */
export async function groupBySlug(db: Db, slug: string): Promise<Group | null> {
	if (!/^[a-z0-9-]{3,60}$/.test(slug)) return null;
	const [group] = await db.select().from(schema.org).where(eq(schema.org.slug, slug));
	return group && appEdits(group.mode) ? group : null;
}

/**
 * The group behind the sign-up page address. A moved group's page signs people
 * up; a synced group's page only finds someone already on People, by phone or
 * email, and books one spot (D13). Null for a mirror group.
 */
export async function groupForJoin(db: Db, slug: string): Promise<Group | null> {
	if (!/^[a-z0-9-]{3,60}$/.test(slug)) return null;
	const [group] = await db.select().from(schema.org).where(eq(schema.org.slug, slug));
	return group && canChange(group.mode) ? group : null;
}

const phoneDigits = (text: string) => text.replace(/\D/g, '').replace(/^1(\d{10})$/, '$1');

/**
 * The fallback for a volunteer without their link (D13): what they typed, as a
 * phone (digits only, 10 or more) first, then as an email (ignoring case). One
 * person must match (see `findByPhoneOrEmail`). Answers
 * the key only: the page shows nothing about the person, not even a name.
 */
const TITLES = /^(?:dr|mr|mrs|ms|mx)\.?(?:\s+|$)/i;

/**
 * A name's first word, for telling apart people who share a phone or email: case-blind,
 * accents dropped, leading title removed, and "Last, First" read after the
 * comma. Returns "" when there is no usable word (blank, or only digits and
 * punctuation).
 */
const firstWord = (name: string | null | undefined) => {
	let s = (name ?? '').trim();
	const comma = s.indexOf(',');
	if (comma !== -1) s = s.slice(comma + 1).trim();
	while (TITLES.test(s)) s = s.replace(TITLES, '').trim();
	const word = s.split(/\s+/)[0].normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
	return /\p{L}/u.test(word) ? word : '';
};

/** A name's first and last words, read the way `firstWord` reads the first: middle names never matter. "" with no usable word. */
const firstAndLast = (name: string | null | undefined) => {
	const first = firstWord(name);
	if (!first) return '';
	const s = (name ?? '').trim();
	const comma = s.indexOf(',');
	const last = (comma !== -1 ? s.slice(0, comma) : s).trim().split(/\s+/).at(-1) ?? '';
	return `${first} ${last.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()}`;
};

/** Several people on one phone or email: which one they share, and what the finder asks next (`none`: nothing more, contact the organizer). */
export type SharedFind = { shared: 'phone' | 'email'; ask: 'first' | 'full' | 'none' };

/**
 * The person a typed phone number or email names. Several people on one phone or email (a
 * household, or a second row for one person): `shared`. The finder asks for a first name; when
 * that fits more than one of them, for first and last; when that settles nothing, it stops.
 * Null only when nobody has it. The answer never says who else uses the phone or email.
 */
export async function findByPhoneOrEmail(
	db: Db,
	orgId: string,
	typed: string,
	name: { first?: string; full?: string } = {}
): Promise<{ personKey: string } | SharedFind | null> {
	const text = typed.trim();
	if (!text) return null;
	const people = (await forOrg(db, orgId).select(schema.person)).filter((p) => !p.archived);
	const digits = phoneDigits(text);
	const byPhone = digits.length >= 10 ? people.filter((p) => p.phone && phoneDigits(p.phone) === digits) : [];
	const email = text.includes('@') ? text.toLowerCase() : null;
	const byEmail = email ? people.filter((p) => p.email?.trim().toLowerCase() === email) : [];
	const found = byPhone.length ? byPhone : byEmail;
	if (!found.length) return null;
	if (found.length === 1) return { personKey: found[0].source_key };
	const shared = byPhone.length ? 'phone' : 'email';
	// A whole name typed where only the first was asked for settles it too.
	const typedWhole = name.full || (/\S\s+\S/.test(name.first ?? '') ? name.first : '');
	const whole = firstAndLast(typedWhole);
	const exact = whole ? found.filter((p) => firstAndLast(p.name) === whole) : [];
	if (exact.length === 1) return { personKey: exact[0].source_key };
	if (name.full) return { shared, ask: 'none' };
	const want = firstWord(name.first);
	const named = want ? found.filter((p) => firstWord(p.name) === want) : [];
	if (named.length === 1) return { personKey: named[0].source_key };
	return { shared, ask: named.length ? 'full' : 'first' };
}

/**
 * Book-first (2026-12-08, supersedes the booking half of D12): in a synced group
 * anyone on People who is not archived may book, whatever Onboarding form on
 * file says; the form gates sheets only. Other groups always can.
 */
export async function mayBook(db: Db, group: Group, personKey: string): Promise<boolean> {
	if (!writesWorkbook(group.mode)) return true;
	const [p] = await forOrg(db, group.id).select(schema.person, eq(schema.person.source_key, personKey));
	return !!p && !p.archived;
}

/** What a volunteer may see of a shift: how full it is, never who is on it. */
export type PublicShift = {
	key: string;
	date: string;
	start: string;
	end: string;
	where: string;
	address: string | null;
	/** The part of town (Northwest, ...), from the place's Quadrant; null when not known. */
	part: string | null;
	/** The place's ward, from its Area ("Ward 6"); null for an event or an Area that names none. */
	ward: Ward | null;
	/** People holding a spot, and the spots it has. No names. */
	filled: number;
	spots: number;
	open: number;
	/** The place is not set yet: show "Place to be confirmed", no address. */
	toConfirm: boolean;
	/** Priority kind (`'both'`, `'star'` for Shifts.Priority ★, `'place'` for Places.Priority ◆, or null). */
	priority?: PriorityKind;
	/** Places.Priority is ticked for this place. */
	placePriority?: boolean;
	/** Shifts.Priority is ticked for this shift: tops its day across every ward when open. */
	shiftPriority?: boolean;
};

const PARTS: Record<string, string> = { nw: 'Northwest', ne: 'Northeast', se: 'Southeast', sw: 'Southwest' };

/** A Quadrant as typed, as the part-of-town word: "NW" and "northwest" are Northwest. */
export function partOfTown(quadrant: string | null | undefined): string | null {
	const q = (quadrant ?? '').trim().toLowerCase();
	if (!q) return null;
	const short = q.length === 2 ? q : q.replace(/^(north|south)(east|west)$/, (_, a: string, b: string) => a[0] + b[0]);
	return PARTS[short] ?? null;
}

export function publicShift(s: ShiftView, priority: PriorityKind = null, placePriority = false, shiftPriority = s.priority): PublicShift {
	return {
		key: s.key,
		date: s.date,
		start: s.start,
		end: s.end,
		where: s.where.name,
		// B5 and C9: a venue address with no ZIP (or any blank piece) shows with no stray comma.
		address: tidyAddress(s.where.address),
		part: partOfTown(s.where.quadrant),
		ward: s.where.ward ?? null,
		filled: s.people.length,
		spots: s.spots,
		open: s.open,
		toConfirm: !!s.where.toConfirm,
		priority,
		placePriority,
		shiftPriority
	};
}

/** An open spot as a volunteer sees it: where, when and how many are open. Never who is there. */
export type OpenSpot = PublicShift;

/**
 * Open spots a volunteer can take: offered (Send volunteers ticked), not
 * private, not started, in the next `days` days. In a synced group, none for a person without the Onboarding form on file.
 */
export async function openSpots(db: Db, group: Group, now: Date, days = 14, self?: string): Promise<OpenSpot[]> {
	return (await bookable(db, group, now, days, self)).filter((s) => s.open > 0);
}

/**
 * The shifts a volunteer could book but that are full now, in the same window
 * and by the same rules as `openSpots`: the calendar greys them with "Full" (4.2).
 */
export async function fullSpots(db: Db, group: Group, now: Date, days = 14, self?: string): Promise<PublicShift[]> {
	return (await bookable(db, group, now, days, self)).filter((s) => s.open <= 0);
}

/**
 * `openSpots` and `fullSpots` from one read (B20, 2026-12-12): the page needs both, and each
 * alone reads and describes every shift in the window.
 */
export async function openAndFullSpots(db: Db, group: Group, now: Date, days = 14, self?: string): Promise<{ open: OpenSpot[]; full: PublicShift[] }> {
	const all = await bookable(db, group, now, days, self);
	return { open: all.filter((s) => s.open > 0), full: all.filter((s) => s.open <= 0) };
}

/** Every shift a volunteer may see to book, full or not, that this person does not hold. */
async function bookable(db: Db, group: Group, now: Date, days: number, self?: string): Promise<PublicShift[]> {
	if (self && !(await mayBook(db, group, self))) return [];
	const today = todayIn(group.time_zone, now);
	const scoped = forOrg(db, group.id);
	const shifts = await scoped.select(schema.shift, and(gte(schema.shift.date, today), lte(schema.shift.date, addDays(today, days))));
	const [views, prioritySource] = await Promise.all([
		describeShifts(db, group.id, shifts, { seesPrivate: false }, group.time_zone, now),
		loadPrioritySource(db, group.id)
	]);
	// Synced: a spot is offered only while its shift has a free row on Shifts to
	// fill (one row per spot), and never more spots than free rows.
	const rowsFree = new Map<string, number>();
	if (writesWorkbook(group.mode) && shifts.length > 0) {
		const onShifts = await scoped.select(schema.booking, inArray(schema.booking.shift_key, shifts.map((s) => s.source_key)));
		for (const s of shifts) rowsFree.set(s.source_key, freeRows(s, onShifts.filter((b) => b.shift_key === s.source_key)).length);
	}
	return views
		.map((s) => (rowsFree.has(s.key) ? { ...s, open: Math.min(s.open, rowsFree.get(s.key)!) } : s))
		.filter((s) => zonedInstant(s.date, s.start, group.time_zone) > now)
		// Send volunteers unticked (a place) or not bookable (an event): offered nowhere.
		.filter((s) => s.where.offered)
		.filter((s) => !self || !s.people.some((p) => p.personKey === self))
		.map((s) => publicShift(s, priorityOfSpot(prioritySource, s.where.name, s.priority), isPriorityPlace(prioritySource, s.where.name), s.priority));
}

/** How many of these shifts have no open spot, for the words "taken by someone else first". Private shifts are not counted. */
export async function countFull(db: Db, group: Group, keys: string[], self: string): Promise<number> {
	if (!keys.length) return 0;
	const shifts = await forOrg(db, group.id).select(schema.shift, inArray(schema.shift.source_key, keys));
	const views = await describeShifts(db, group.id, shifts, { seesPrivate: false }, group.time_zone);
	return views.filter((s) => s.open <= 0 && !s.people.some((p) => p.personKey === self)).length;
}

/** A volunteer's own shifts from today on, with the booking key and state. */
export async function myShifts(db: Db, group: Group, personKey: string, now: Date, opts?: { untilEnd?: boolean }) {
	const today = todayIn(group.time_zone, now);
	const scoped = forOrg(db, group.id);
	const bookings = await scoped.select(schema.booking, eq(schema.booking.person_key, personKey));
	const keys = [...new Set(bookings.map((b) => b.shift_key))];
	if (!keys.length) return [];
	const shifts = (await scoped.select(schema.shift, gte(schema.shift.date, today))).filter((s) => keys.includes(s.source_key));
	// A volunteer booked onto a private event sees it on their Volunteer Scheduling Page (spec section 9).
	const views = await describeShifts(db, group.id, shifts, { seesPrivate: true }, group.time_zone, now);
	return views
		.flatMap((s) => {
			const theirs = [...s.people, ...s.gone].filter(
				(p) => p.personKey === personKey && p.cancelReason !== 'swapped' && ['pencilled', 'booked', 'confirmed', 'cancelled'].includes(p.state)
			);
			// Put me back books a new row and leaves the cancelled one as the record: the live booking stands for both (eight-volunteer run, 2026-12-07).
			const live = theirs.some((p) => p.state !== 'cancelled');
			return theirs
				.filter((p) => !(live && p.state === 'cancelled'))
				.map((p) => ({
					shift: publicShift(s),
					bookingKey: p.bookingKey,
					state: p.state,
					plusOne: p.plusOne,
					start: zonedInstant(s.date, s.start, group.time_zone)
				}));
		})
		.filter((x) => (opts?.untilEnd ? reportEndInstant(x.shift.date, x.shift.start, x.shift.end, group.time_zone) > now : x.start > now))
		.sort((a, b) => a.start.getTime() - b.start.getTime());
}

/** B1 (Dennis, 2026-12-12): the notice a volunteer reads when a per-shift page is opened or pressed after the shift started. */
export const STARTED_NOTICE = "Oops! This shift has already started, so it can't be changed here. Please book another shift.";

/**
 * Whether `asked` names a booking of this person's whose shift has started (B1).
 * The per-shift pages count only shifts still ahead (`myShifts`), so a booking
 * that started meanwhile reads as not theirs; this tells the two apart, so they
 * go to their page with `STARTED_NOTICE`, not a 404. The booking is left as it
 * is (C2): Lea or Dennis set Cancelled by hand if it ever matters.
 */
export async function startedBooking(db: Db, group: Group, personKey: string, asked: string[], now: Date): Promise<boolean> {
	const wanted = asked.filter(Boolean);
	if (!wanted.length) return false;
	const scoped = forOrg(db, group.id);
	const bookings = await scoped.select(schema.booking, eq(schema.booking.person_key, personKey));
	const known = bookings.map((b) => ({ key: b.source_key, shiftKey: b.shift_key, live: schema.HOLDS_SPOT.includes(b.state) }));
	const found = wanted.map((k) => bookings.find((b) => b.source_key === followBookingKey(k, personKey, known))).filter((b) => !!b);
	if (!found.length) return false;
	const shifts = await scoped.select(schema.shift, inArray(schema.shift.source_key, [...new Set(found.map((b) => b.shift_key))]));
	return shifts.some((s) => zonedInstant(s.date, s.start_time, group.time_zone).getTime() <= now.getTime());
}

/** B2: the first of these shifts that starts within the hour, with the minutes left, or null (`inLastHour`). */
export async function inLastHourOf(db: Db, group: Group, shiftKeys: string[], now: Date): Promise<number | null> {
	const keys = [...new Set(shiftKeys.filter(Boolean))];
	if (!keys.length) return null;
	const shifts = await forOrg(db, group.id).select(schema.shift, inArray(schema.shift.source_key, keys));
	for (const s of shifts) {
		const m = inLastHour(s.date, s.start_time, group.time_zone, now);
		if (m !== null) return m;
	}
	return null;
}

/**
 * Which of several people on one email or phone this name is: the one with that first and last
 * name, else the only one with that first name. When two rows carry the same whole name, only the
 * one this same page already made (still New) counts, so a second press makes no second person.
 * Null when the name settles nothing: never a guess.
 */
function sharedBy(people: Person[], name: string, source: string): Person | null {
	const whole = firstAndLast(name);
	const exact = whole ? people.filter((p) => firstAndLast(p.name) === whole) : [];
	if (exact.length === 1) return exact[0];
	if (exact.length) {
		const made = exact.filter((p) => p.is_new && p.source_tab === source);
		return made.length === 1 ? made[0] : null;
	}
	const want = firstWord(name);
	const named = want ? people.filter((p) => firstWord(p.name) === want) : [];
	return named.length === 1 ? named[0] : null;
}

/**
 * Finds a person by email (ignoring case; when several people have it, by name
 * too, see `sharedBy`), or by phone digits plus a unique
 * first-name match among non-archived people (Dom, 2026-12-11), or by phone
 * alone when the incoming name has no usable first word and exactly one active
 * person has that phone. Phone-only matching never unarchives an archived
 * person. No match makes a new person marked New (held for review when from
 * the sign-up page). A match overwrites nothing (spec section 7).
 * `firstSeenAt` stamps a new person's `first_seen_at`: the time for a volunteer's
 * own sign-up, null for a list import, which would flood the Onboarding form step.
 */
export async function matchOrAdd(
	t: Db,
	orgId: string,
	who: { name: string; email: string | null; phone: string | null },
	source: string,
	firstSeenAt: Date | null
): Promise<{ person: Person; isNew: boolean }> {
	const scoped = forOrg(t, orgId);
	const people = await scoped.select(schema.person);
	const active = people.filter((p) => !p.archived);
	const email = who.email?.trim().toLowerCase() || null;
	const digits = phoneDigits(who.phone ?? '') || null;
	const onEmail = email ? people.filter((p) => p.email?.trim().toLowerCase() === email) : [];
	const activeOnEmail = onEmail.filter((p) => !p.archived);
	const sameEmail = activeOnEmail.length ? activeOnEmail : onEmail;
	const byEmail = sameEmail.length > 1 ? sharedBy(sameEmail, who.name, source) : (sameEmail[0] ?? null);
	let byPhone: Person | null = null;
	if (!byEmail && digits && digits.length >= 10) {
		const samePhone = active.filter((p) => p.phone && phoneDigits(p.phone) === digits);
		const want = firstWord(who.name);
		if (!want) {
			if (samePhone.length === 1) byPhone = samePhone[0];
		} else {
			byPhone = sharedBy(samePhone, who.name, source);
		}
	}
	const found = byEmail ?? byPhone;
	if (found) {
		if (found.archived) {
			await scoped.update(schema.person, { archived: false }, eq(schema.person.id, found.id));
			return { person: { ...found, archived: false }, isNew: false };
		}
		return { person: found, isNew: false };
	}
	const [made] = await scoped.insert(schema.person, {
		source_key: `app:${randomUUID()}`,
		source_row: 0,
		name: who.name.trim() || null,
		email,
		phone: digits,
		source_tab: source,
		is_new: true,
		first_seen_at: firstSeenAt
	});
	return { person: made, isNew: true };
}

/** Stores what someone typed on a public page as sign-up answers on their person. */
export async function storeAnswers(t: Db, orgId: string, personKey: string, tab: string, who: { name: string; email: string | null; phone: string | null }, answers: { question: string; answer: string }[], today: string) {
	if (!answers.length) return;
	await forOrg(t, orgId).insert(schema.signup_answer, {
		source_key: `app:${randomUUID()}`,
		source_row: 0,
		tab,
		person_key: personKey,
		name: who.name || null,
		email: who.email,
		phone: who.phone,
		submitted_on: today,
		came_in_by: tab,
		answers
	});
}

/** Usual days and times, as the workbook names the columns (People H and I, 2026-12-08). */
export const USUAL_DAYS_HEADER = 'Usual days';
export const USUAL_TIMES_HEADER = 'Usual times';

/**
 * My usual days on the Volunteer Scheduling Page (2026-12-08): sets the
 * person's usual days and times as the workbook's chips hold them ("Mon, Sat",
 * "Morning, Evening"), with one history line. A synced group queues
 * People "Usual days" and "Usual times" on the row's hidden ID, each expecting
 * the value the app last knew, so a value someone typed after the read is held,
 * never written over. Answers whether anything changed; null for no such person.
 */
export async function saveUsualDays(
	db: Db,
	group: { id: string; mode: Group['mode'] },
	personKey: string,
	picked: { days: readonly string[]; times: readonly string[] },
	by: string,
	now: Date = new Date(),
	writer?: Writer
): Promise<{ changed: boolean } | null> {
	const days = usualDaysCell(picked.days);
	const times = usualTimesCell(picked.times);
	let queued = false;
	const result = await inGroup(db, group.id, async (t) => {
		const [p] = await forOrg(t, group.id).select(schema.person, eq(schema.person.source_key, personKey));
		if (!p || p.archived) return null;
		if ((p.usual_days ?? '') === days && (p.usual_times ?? '') === times) return { changed: false };
		const first = (p.name ?? '').split(' ')[0] || 'Someone';
		await updateTracked(t, group.id, { by, words: `${first} changed their usual days.` }, 'person', personKey, {
			usual_days: days || null,
			usual_times: times || null
		});
		if (writesWorkbook(group.mode) && p.sheet_id) {
			const cells = { [USUAL_DAYS_HEADER]: days, [USUAL_TIMES_HEADER]: times };
			const known = await knownCells(t, group.id, 'People', p.sheet_id, [USUAL_DAYS_HEADER, USUAL_TIMES_HEADER]);
			const expect = { [USUAL_DAYS_HEADER]: known[USUAL_DAYS_HEADER] ?? '', [USUAL_TIMES_HEADER]: known[USUAL_TIMES_HEADER] ?? '' };
			if (!(await replaceUntried(t, group.id, { tab: 'People', sheetId: p.sheet_id, cells, expect }))) {
				await queueWrite(t, group.id, { tab: 'People', sheetId: p.sheet_id, kind: 'update', cells, expect, recordKey: personKey, about: `${first}'s usual days` });
			}
			queued = true;
		}
		return { changed: true };
	});
	// Sent at once, as a booking is, not left for the minute check.
	if (queued) await flush(db, group.id, now, writer);
	return result;
}

export const nextMonday = (zone: string, now: Date) => addDays(mondayOf(todayIn(zone, now)), 7);

/** The group and run behind a runner link, or null. */
export async function fromRunnerLink(db: Db, token: string) {
	const row = await findToken(db, token);
	if (!row || row.kind !== 'runner' || !row.run_id) return null;
	const [group] = await db.select().from(schema.org).where(eq(schema.org.id, row.org_id));
	if (!group || !appEdits(group.mode)) return null;
	return { group, runId: row.run_id, issuedTo: row.person_key };
}

/** What the page for a link that was turned off shows. */
export type LinkOff = {
	off: true;
	group: string;
	/** The organizer's first name, or the word that stands in for it. */
	who: string;
	/** Keys with a ready message; empty when the organizer saved no contact. */
	phone: { words: string; tel: string; sms: string } | null;
	email: { address: string; mailto: string } | null;
	/** The sign-up link (the finder, spec 5), in a moved or synced group. */
	signup: string | null;
};

const NOT_FOUND = 'We could not find this link. Check that it was copied whole, or ask the person who sent it.';

/**
 * A link that did not open: the turned-off page with a way back when the app
 * made the link and its group turned it off, else a plain 404 that says nothing
 * about any group (an address it never made cannot be traced to one).
 */
export async function linkProblem(db: Db, token: string): Promise<LinkOff> {
	const found = await turnedOff(db, token);
	if (!found) error(404, NOT_FOUND);
	const { group } = found;
	const name = (group.contact_name ?? '').trim();
	const first = name.split(/\s+/)[0] || '';
	const who = first || 'your organizer';
	const words = `Hi ${first || 'there'}, my Volunteer HQ link for ${group.name} says it is turned off. Could you send me a new one? Thanks.`;
	const phone = (group.contact_phone ?? '').trim();
	const digits = phone.replace(/\D/g, '');
	// A country code only for a number that is plainly a US one; any other length is dialled as typed.
	const tel = `tel:${digits.length === 10 ? '+1' : digits.length === 11 && digits.startsWith('1') ? '+' : ''}${digits}`;
	const email = (group.contact_email ?? '').trim();
	return {
		off: true,
		group: group.name,
		who,
		phone: digits ? { words: phone, tel, sms: `sms:${tel.slice(4)}?&body=${encodeURIComponent(words)}` } : null,
		email: email
			? { address: email, mailto: `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent('A new Volunteer HQ link')}&body=${encodeURIComponent(words)}` }
			: null,
		signup: group.slug && canChange(group.mode) ? `/join/${group.slug}` : null
	};
}
