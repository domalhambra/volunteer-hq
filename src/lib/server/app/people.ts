import { and, eq, inArray } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { HOLDS_SPOT } from '../db/schema';
import { forOrg } from '../db/scope';
import { addDays, mondayOf } from '../../schedule/dates';
import { describeShifts } from './schedule';

export type PersonRow = {
	key: string;
	name: string;
	phone: string | null;
	email: string | null;
	status: string | null;
	isNew: boolean;
	lastContact: string | null;
	nextStep: string | null;
	followUp: { due: string; text: string } | null;
	upcoming: number;
	freeThisWeek: boolean;
	placedThisWeek: boolean;
	everWorked: boolean;
	canRunSheets: boolean;
	area: string | null;
	usualDaysLine: string | null;
};

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;

/** Every person who is not archived, with what the People list needs. */
export async function peopleList(db: Db, orgId: string, today: string): Promise<PersonRow[]> {
	const scoped = forOrg(db, orgId);
	const monday = mondayOf(today);
	const [people, bookings, shifts, availability, contacts, followUps] = await Promise.all([
		scoped.select(schema.person, eq(schema.person.archived, false)),
		scoped.select(schema.booking),
		scoped.select(schema.shift),
		scoped.select(schema.availability, eq(schema.availability.week_of, monday)),
		scoped.select(schema.contact),
		scoped.select(schema.follow_up)
	]);
	const shiftDate = new Map(shifts.map((s) => [s.source_key, s.date]));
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
				.map((c) => c.at.toISOString().slice(0, 10));
			const lastContact = [p.last_contact, ...logged].filter((d): d is string => !!d).sort().pop() ?? null;
			const open = followUps
				.filter((f) => f.person_key === p.source_key && !f.done_at)
				.sort((a, b) => a.due.localeCompare(b.due))[0];
			return {
				key: p.source_key,
				name: p.name ?? p.email ?? p.phone ?? 'No name',
				phone: p.phone,
				email: p.email,
				status: p.status,
				isNew: p.is_new,
				lastContact,
				nextStep: p.next_step,
				followUp: open ? { due: open.due, text: open.text } : null,
				upcoming: dates.filter((d) => d >= today).length,
				freeThisWeek: free,
				placedThisWeek: dates.some((d) => d >= monday && d <= sunday),
				everWorked: mine.some((b) => b.attendance === 'showed' || b.attendance === 'late' || b.state === 'confirmed'),
				canRunSheets: p.can_run_sheets,
				area: p.home_quadrant,
				usualDaysLine: [p.usual_days, p.usual_times].filter(Boolean).join(', ') || null
			};
		})
		.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Who to contact first: a reminder due today or earlier, then a next step with
 * the oldest contact first, then new people never contacted.
 */
export function contactFirst(people: PersonRow[], today: string): PersonRow[] {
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
	if (p.followUp && p.followUp.due <= today) return `Your reminder: ${p.followUp.text}`;
	if (p.nextStep) return `Next step: ${p.nextStep}`;
	if (p.isNew && !p.lastContact) return 'New. Signed up, never contacted';
	if (p.upcoming > 0) return `${p.upcoming} ${p.upcoming === 1 ? 'shift' : 'shifts'} coming up`;
	return p.status ?? '';
}

/** One person's page: the record, their shifts, availability, answers, history, labels. */
export async function personDetail(db: Db, orgId: string, key: string) {
	const scoped = forOrg(db, orgId);
	const [p] = await scoped.select(schema.person, eq(schema.person.source_key, key));
	if (!p) return null;
	const [bookings, availability, answers, originals, notes, contacts, followUps, links, labels, tokens] =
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
			scoped.select(schema.token, eq(schema.token.person_key, key))
		]);
	const shiftKeys = [...new Set(bookings.map((b) => b.shift_key))];
	const shifts = shiftKeys.length
		? await scoped.select(schema.shift, inArray(schema.shift.source_key, shiftKeys))
		: [];
	const views = await describeShifts(db, orgId, shifts, { seesPrivate: true });
	const onShifts = views
		.flatMap((s) =>
			[...s.people, ...s.gone]
				.filter((x) => x.personKey === key)
				.map((x) => ({ shift: s, booking: x }))
		)
		.sort((a, b) => a.shift.date.localeCompare(b.shift.date) || a.shift.start.localeCompare(b.shift.start));
	const mine = new Set(links.map((l) => l.label_id));
	return {
		person: p,
		onShifts,
		availability: availability.sort((a, b) => b.week_of.localeCompare(a.week_of)),
		answers,
		originals: originals.map((o) => ({ tab: o.tab, row: o.row_number, cells: o.cells })),
		notes: notes.sort((a, b) => b.at.getTime() - a.at.getTime()),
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
