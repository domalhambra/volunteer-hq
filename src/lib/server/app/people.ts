import { and, eq, inArray } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { HOLDS_SPOT } from '../db/schema';
import { forOrg } from '../db/scope';
import { addDays, mondayOf, shortName, timeWords, todayIn } from '../../schedule/dates';
import { describeShifts } from './schedule';
import { clearsNew, stillNew } from '../../schedule/personWords';
import { memberName } from './settings';
import { CONTACT_KINDS } from './personEdit';

export type Tomorrow = { shiftKey: string; bookingKey: string; where: string; start: string; end: string; answered: boolean };

export type PersonRow = {
	key: string;
	name: string;
	phone: string | null;
	email: string | null;
	status: string | null;
	isNew: boolean;
	/** Logged contact lines. */
	contacts: number;
	lastContact: string | null;
	nextStep: string | null;
	followUp: { due: string; text: string } | null;
	upcoming: number;
	freeThisWeek: boolean;
	placedThisWeek: boolean;
	everWorked: boolean;
	canRunSheets: boolean;
	/** The Onboarding form is on file (synced groups gate booking on it, D12). */
	setupOnFile: boolean;
	area: string | null;
	usualDaysLine: string | null;
	/** Every booking tomorrow, in start order. `answered` is true once the person is Coming. */
	tomorrows: Tomorrow[];
	/** Cancelled in the last 48 hours on a shift in the next 7 days. */
	justCancelled: boolean;
	/** Ids of the Group labels this person wears. */
	groups: string[];
};

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;

/** Every person who is not archived, with what the People list needs. */
export async function peopleList(db: Db, orgId: string, zone: string, today: string, now: Date = new Date()): Promise<PersonRow[]> {
	const scoped = forOrg(db, orgId);
	const monday = mondayOf(today);
	const tomorrowDate = addDays(today, 1);
	const weekAhead = addDays(today, 7);
	const since = now.getTime() - 48 * 3_600_000;
	const [people, bookings, shifts, availability, contacts, followUps, places, events, labels, links] = await Promise.all([
		scoped.select(schema.person, eq(schema.person.archived, false)),
		scoped.select(schema.booking),
		scoped.select(schema.shift),
		scoped.select(schema.availability, eq(schema.availability.week_of, monday)),
		scoped.select(schema.contact),
		scoped.select(schema.follow_up),
		scoped.select(schema.place),
		scoped.select(schema.event),
		scoped.select(schema.label, eq(schema.label.kind, 'group')),
		scoped.select(schema.person_label)
	]);
	const shiftDate = new Map(shifts.map((s) => [s.source_key, s.date]));
	const shiftByKey = new Map(shifts.map((s) => [s.source_key, s]));
	const placeName = new Map(places.map((x) => [x.source_key, x.name]));
	const eventName = new Map(events.map((x) => [x.source_key, x.event]));
	const groupIds = new Set(labels.map((l) => l.id));
	const sunday = addDays(monday, 6);
	return people
		.map((p): PersonRow => {
			const mine = bookings.filter((b) => b.person_key === p.source_key);
			const holding = mine.filter((b) => HOLDS_SPOT.includes(b.state));
			const dates = holding.map((b) => shiftDate.get(b.shift_key) ?? '');
			const free = availability.some(
				(a) => a.person_key === p.source_key && DAYS.some((d) => a[d] === true)
			);
			const logged = contacts
				.filter((c) => c.person_key === p.source_key)
				.map((c) => todayIn(zone, c.at));
			const contactCount = logged.length;
			const heldOrPast = mine.filter((b) => clearsNew(b, shiftDate.get(b.shift_key), today)).length;
			const lastContact = [p.last_contact, ...logged].filter((d): d is string => !!d).sort().pop() ?? null;
			const open = followUps
				.filter((f) => f.person_key === p.source_key && !f.done_at)
				.sort((a, b) => a.due.localeCompare(b.due))[0];
			const tomorrowBookings = mine
				.filter((b) => (b.state === 'booked' || b.state === 'confirmed') && shiftDate.get(b.shift_key) === tomorrowDate)
				.sort((a, b) => (shiftByKey.get(a.shift_key)?.start_time ?? '').localeCompare(shiftByKey.get(b.shift_key)?.start_time ?? ''));
			const justCancelled = mine.some((b) => {
				const d = shiftDate.get(b.shift_key);
				return (
					b.state === 'cancelled' &&
					b.cancel_reason !== 'swapped' &&
					!!b.answered_at &&
					b.answered_at.getTime() >= since &&
					!!d &&
					d >= today &&
					d <= weekAhead
				);
			});
			return {
				key: p.source_key,
				name: p.name ?? p.email ?? p.phone ?? 'No name',
				setupOnFile: p.setup_on_file,
				phone: p.phone,
				email: p.email,
				status: p.status,
				isNew: stillNew({ isNew: p.is_new, contacts: contactCount, heldOrPast }),
				contacts: contactCount,
				lastContact,
				nextStep: p.next_step,
				followUp: open ? { due: open.due, text: open.text } : null,
				upcoming: dates.filter((d) => d >= today).length,
				freeThisWeek: free,
				placedThisWeek: dates.some((d) => d >= monday && d <= sunday),
				everWorked: mine.some((b) => b.attendance === 'showed' || b.attendance === 'late' || b.state === 'confirmed'),
				canRunSheets: p.can_run_sheets,
				area: p.home_quadrant,
				usualDaysLine: [p.usual_days, p.usual_times].filter(Boolean).join(', ') || null,
				tomorrows: tomorrowBookings.flatMap((b): Tomorrow[] => {
					const sh = shiftByKey.get(b.shift_key);
					return sh
						? [
								{
									shiftKey: sh.source_key,
									bookingKey: b.source_key,
									where: (sh.place_key ? placeName.get(sh.place_key) : eventName.get(sh.event_key ?? '')) ?? 'the shift',
									start: sh.start_time,
									end: sh.end_time,
									answered: b.state === 'confirmed'
								}
							]
						: [];
				}),
				justCancelled,
				groups: links.filter((l) => l.person_key === p.source_key && groupIds.has(l.label_id)).map((l) => l.label_id)
			};
		})
		.sort((a, b) => a.name.localeCompare(b.name));
}

/** The Group labels that have at least one person in `people`, by name. */
export async function groupLabels(db: Db, orgId: string, people: PersonRow[]) {
	const labels = await forOrg(db, orgId).select(schema.label, eq(schema.label.kind, 'group'));
	return labels
		.map((l) => ({ id: l.id, name: l.name, count: people.filter((p) => p.groups.includes(l.id)).length }))
		.filter((l) => l.count > 0)
		.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Who to contact first: people booked tomorrow who have not answered, then
 * people who just cancelled, then a reminder due today or earlier, then a next
 * step with the oldest contact first, then new people never contacted.
 */
export function contactFirst(people: PersonRow[], today: string): PersonRow[] {
	const unanswered = people
		.filter(firstUnanswered)
		.sort((a, b) => firstUnanswered(a)!.start.localeCompare(firstUnanswered(b)!.start) || a.name.localeCompare(b.name));
	const cancelled = people.filter((p) => p.justCancelled && !unanswered.includes(p));
	const urgent = new Set([...unanswered, ...cancelled]);
	const rest = people.filter((p) => !urgent.has(p));
	return [...unanswered, ...cancelled, ...restOf(rest, today)];
}

/** The earliest booking tomorrow the person has not answered, when there is one. */
const firstUnanswered = (p: PersonRow) => p.tomorrows.find((t) => !t.answered);

/**
 * People booked tomorrow who have not answered, one group per shift in start
 * order. A person with two shifts is in two groups, once for each.
 */
export function tomorrowGroups<T extends PersonRow>(people: T[]) {
	const groups = new Map<string, { shiftKey: string; where: string; start: string; end: string; people: T[] }>();
	for (const p of people)
		for (const t of p.tomorrows) {
			if (t.answered) continue;
			const g = groups.get(t.shiftKey) ?? { shiftKey: t.shiftKey, where: t.where, start: t.start, end: t.end, people: [] };
			g.people.push(p);
			groups.set(t.shiftKey, g);
		}
	return [...groups.values()].sort((a, b) => a.start.localeCompare(b.start) || a.where.localeCompare(b.where));
}

function restOf(people: PersonRow[], today: string): PersonRow[] {
	const due = people
		.filter((p) => p.followUp && p.followUp.due <= today)
		.sort((a, b) => a.followUp!.due.localeCompare(b.followUp!.due));
	const steps = people
		.filter((p) => !due.includes(p) && p.nextStep)
		.sort((a, b) => (a.lastContact ?? '').localeCompare(b.lastContact ?? ''));
	const fresh = people.filter((p) => !due.includes(p) && !steps.includes(p) && p.isNew && !p.lastContact);
	return [...due, ...steps, ...fresh];
}

/** A short line under a name on the People list. */
export function personLine(p: PersonRow, today: string): string {
	const open = firstUnanswered(p);
	if (open) return `Booked tomorrow: ${open.where}, ${timeWords(open.start, open.end)}. Has not answered.`;
	if (p.justCancelled) return `Cancelled in the last 2 days. ${shortName(p.name)}'s spot is open.`;
	if (p.followUp && p.followUp.due <= today) return `Your reminder: ${p.followUp.text}`;
	if (p.nextStep) return `Next step: ${p.nextStep}`;
	if (p.isNew && !p.lastContact) return 'New. Signed up, never contacted';
	if (p.tomorrows.length) return `Coming tomorrow: ${p.tomorrows[0].where}, ${timeWords(p.tomorrows[0].start, p.tomorrows[0].end)}.`;
	if (p.upcoming > 0) return `${p.upcoming} ${p.upcoming === 1 ? 'shift' : 'shifts'} coming up`;
	return p.status ?? '';
}

/** One person's page: the record, their shifts, availability, answers, history, labels. */
export async function personDetail(db: Db, orgId: string, key: string, zone: string, viewerEmail = '', now: Date = new Date()) {
	const scoped = forOrg(db, orgId);
	const [p] = await scoped.select(schema.person, eq(schema.person.source_key, key));
	if (!p) return null;
	const [bookings, availability, answers, originals, notes, contacts, followUps, links, labels, tokens, members] =
		await Promise.all([
			scoped.select(schema.booking, eq(schema.booking.person_key, key)),
			scoped.select(schema.availability, eq(schema.availability.person_key, key)),
			scoped.select(schema.signup_answer, eq(schema.signup_answer.person_key, key)),
			scoped.select(
				schema.import_row,
				and(eq(schema.import_row.target_table, 'person'), eq(schema.import_row.target_key, key))
			),
			scoped.select(schema.note, eq(schema.note.person_key, key)),
			scoped.select(schema.contact, eq(schema.contact.person_key, key)),
			scoped.select(schema.follow_up, eq(schema.follow_up.person_key, key)),
			scoped.select(schema.person_label, eq(schema.person_label.person_key, key)),
			scoped.select(schema.label),
			scoped.select(schema.token, eq(schema.token.person_key, key)),
			scoped.select(schema.member)
		]);
	const shiftKeys = [...new Set(bookings.map((b) => b.shift_key))];
	const shifts = shiftKeys.length
		? await scoped.select(schema.shift, inArray(schema.shift.source_key, shiftKeys))
		: [];
	const views = await describeShifts(db, orgId, shifts, { seesPrivate: true }, zone, now);
	const onShifts = views
		.flatMap((s) =>
			[...s.people, ...s.gone]
				.filter((x) => x.personKey === key)
				.map((x) => ({ shift: s, booking: x }))
		)
		.sort((a, b) => a.shift.date.localeCompare(b.shift.date) || a.shift.start.localeCompare(b.shift.start));
	const mine = new Set(links.map((l) => l.label_id));
	const today = todayIn(zone, now);
	const shiftDate = new Map(shifts.map((x) => [x.source_key, x.date]));
	const heldOrPast = bookings.filter((b) => clearsNew(b, shiftDate.get(b.shift_key), today)).length;
	const who = (email: string) => {
		if (email === viewerEmail) return 'you';
		const m = members.find((x) => x.email === email);
		return m ? memberName(m) : memberName({ name: null, email });
	};
	const logged = contacts
		.map((c, i) => ({ c, i }))
		.sort((a, b) => b.c.at.getTime() - a.c.at.getTime() || b.i - a.i)
		.map(({ c }) => ({ date: todayIn(zone, c.at), words: CONTACT_KINDS[c.kind as keyof typeof CONTACT_KINDS] ?? c.kind, by: who(c.by) }));
	const history: { date: string; words: string; by: 'you' | string | 'workbook' }[] = [...logged];
	if (p.last_contact && !logged.some((l) => l.date === p.last_contact)) history.push({ date: p.last_contact, words: 'Last contact', by: 'workbook' });
	return {
		person: p,
		isNew: stillNew({ isNew: p.is_new, contacts: contacts.length, heldOrPast }),
		history,
		onShifts,
		availability: availability.sort((a, b) => b.week_of.localeCompare(a.week_of)),
		answers,
		originals: originals.map((o) => ({ tab: o.tab, row: o.row_number, cells: o.cells })),
		notes: notes.sort((a, b) => b.at.getTime() - a.at.getTime()).map((n) => ({ ...n, day: todayIn(zone, n.at) })),
		contacts: contacts.sort((a, b) => b.at.getTime() - a.at.getTime()),
		followUp: followUps.filter((f) => !f.done_at).sort((a, b) => a.due.localeCompare(b.due))[0] ?? null,
		labels: labels.map((l) => ({ id: l.id, kind: l.kind, name: l.name, on: mine.has(l.id) })),
		link: tokens.find((t) => t.kind === 'person' && !t.revoked_at)?.token ?? null
	};
}

/** Good to know labels offered on every person's page. The organizer can add more. */
export const GOOD_TO_KNOW = [
	'Weekends only',
	'Wants a partner',
	'Needs a ride',
	'Needs a place to sit',
	'Speaks Spanish',
	'New, pair with someone'
];

/** Parts of town offered on every person's page. */
export const AREAS = ['Northwest', 'Northeast', 'Southeast', 'Southwest'];
