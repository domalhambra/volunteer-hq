import { and, eq, gte, inArray, isNotNull, lte } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { HOLDS_SPOT } from '../db/schema';
import { forOrg } from '../db/scope';
import { addDays, clockAt, daysBetween, dayWords, shortDateWords, timeWords, todayIn, zonedInstant } from '../../schedule/dates';
import { askSheets, booked, changed, howDidItGo, placeReminder, reminder, reminderSheetsLine, setupFormAsk, type Message, type ShiftFacts } from '../../schedule/messages';
import { isLiveRun, LATE } from '../../schedule/custody';
import { beforeReportsFrom } from '../../schedule/followUp';
import { shiftEnd } from '../../workbook/cells';
import { dennisWords, type Line } from '../../schedule/dennisWords';
import { byDue, dueFor, type Due } from '../../schedule/due';
import { KIND_WORDS, stepOf, type StepSlug } from '../../schedule/steps';
import { describeShifts, type ShiftView } from './schedule';
import { inGroup, insertTracked, logChange } from './history';
import { personToken, personTokens } from './tokens';
import { canChange } from './mode';
import { groupTemplates, type GroupTemplates } from './templates';

type Group = typeof schema.org.$inferSelect;

export const facts = (s: ShiftView): ShiftFacts => ({
	where: s.where.name,
	address: s.where.address,
	date: s.date,
	start: s.start,
	end: s.end
});

/** Messages already marked sent, by `about`, with the date. A dismissed message was not sent. */
export async function sentMarks(db: Db, orgId: string, zone: string) {
	const rows = (await forOrg(db, orgId).select(schema.message_sent)).filter((r) => r.kind !== 'dismissed');
	return new Map(rows.map((r) => [r.about, shortDateWords(todayIn(zone, r.at))]));
}

/** "I sent it": records the mark and a line on the person's contact history. Twice is once. */
export async function markSent(
	db: Db,
	orgId: string,
	by: string,
	m: { about: string; kind: string; personKey: string | null }
) {
	const scoped = forOrg(db, orgId);
	const [already] = await scoped.select(schema.message_sent, eq(schema.message_sent.about, m.about));
	if (already) return;
	const at = new Date();
	await scoped.insert(schema.message_sent, { about: m.about, kind: m.kind, person_key: m.personKey, at, by });
	if (m.personKey) await scoped.insert(schema.contact, { person_key: m.personKey, at, kind: 'emailed', by });
}

/**
 * "Dismiss": the message will not be offered again, and nothing is written on
 * the person's contact history. Undo removes the row. Dismissing what is
 * already handled changes nothing and offers no Undo.
 */
export async function dismissMessage(
	db: Db,
	orgId: string,
	by: string,
	about: string,
	kind: string,
	personKey: string | null
): Promise<{ words: string; change: string }> {
	return inGroup(db, orgId, async (t) => {
		const [already] = await forOrg(t, orgId).select(schema.message_sent, eq(schema.message_sent.about, about));
		if (already) return { words: 'Already handled.', change: '' };
		const words = 'Not sending this one. Changed your mind? Not sending, at the foot of the page, has Bring it back.';
		const { change } = await insertTracked(t, orgId, { by, words }, 'message_sent', {
			about,
			kind: 'dismissed',
			person_key: personKey,
			at: new Date(),
			by
		});
		return { words, change };
	});
}

/** The `about` of every message the organizer dismissed. */
async function dismissedAbouts(db: Db, orgId: string): Promise<Set<string>> {
	const rows = await forOrg(db, orgId).select(schema.message_sent, eq(schema.message_sent.kind, 'dismissed'));
	return new Set(rows.map((r) => r.about));
}

export type ReminderGroup = { shift: ShiftView; each: Message[]; together: Message | null };

/**
 * Reminders offered now: tomorrow's shifts, and the day after tomorrow's once it
 * is 5 pm today (spec section 8: from 5 pm two days before). Only future shifts.
 */
export async function reminders(
	db: Db,
	group: Group,
	now: Date,
	origin: string,
	opts: { contact?: Line | null; templates?: GroupTemplates } = {}
): Promise<{ date: string; groups: ReminderGroup[] }[]> {
	const templates = opts.templates ?? (await groupTemplates(db, group.id));
	const today = todayIn(group.time_zone, now);
	const dates = [addDays(today, 1)];
	if (now >= zonedInstant(today, '17:00', group.time_zone)) dates.push(addDays(today, 2));
	const scoped = forOrg(db, group.id);
	const shifts = await scoped.select(schema.shift, and(gte(schema.shift.date, dates[0]), lte(schema.shift.date, dates.at(-1)!)));
	const views = await describeShifts(db, group.id, shifts, { seesPrivate: true }, group.time_zone, now);
	const keys = [...new Set(views.flatMap((v) => v.people.map((p) => p.personKey)))];
	const people = keys.length ? await scoped.select(schema.person, inArray(schema.person.source_key, keys)) : [];
	const emailOf = new Map(people.map((p) => [p.source_key, p.email]));
	const moved = canChange(group.mode);
	const dismissed = await dismissedAbouts(db, group.id);
	// Each person's scheduling link, in one read, only where the volunteer's pages exist.
	const tokens = moved
		? await personTokens(db, group.id, views.flatMap((v) => v.people.filter((x) => x.state !== 'pencilled').map((x) => x.personKey)))
		: null;
	// With the petition on, each reminder to one person carries a line about their sheets (spec 7).
	const bookingKeys = views.flatMap((v) => v.people.map((p) => p.bookingKey));
	const [plans, runs] =
		group.petition_on && keys.length
			? await Promise.all([
					scoped.select(schema.sheet_plan, inArray(schema.sheet_plan.booking_key, bookingKeys)),
					scoped.select(schema.sheet_run, inArray(schema.sheet_run.person_key, keys))
				])
			: [[], []];
	const sheetsLine = (personKey: string, bookingKey: string, link: string | null) => {
		if (!group.petition_on) return null;
		const run = runs
			.filter((r) => r.person_key === personKey && r.kind === 'delivery' && !r.done_at && isLiveRun(r))
			.sort((a, b) => a.date.localeCompare(b.date))[0];
		return reminderSheetsLine(
			plans.find((x) => x.booking_key === bookingKey) ?? null,
			run ? { runner: run.runner, date: run.date, sheets: run.sheets } : null,
			link ? `${link}/sheets?booking=${encodeURIComponent(bookingKey)}` : null
		);
	};
	const out = [];
	for (const date of dates) {
		const groups: ReminderGroup[] = [];
		for (const v of views.filter((x) => x.date === date && x.people.length)) {
			const each: Message[] = [];
			for (const p of v.people.filter((x) => x.state !== 'pencilled')) {
				const link = tokens ? `${origin}/v/${tokens.get(p.personKey)}` : null;
				each.push(
					reminder({
						bookingKey: p.bookingKey,
						personKey: p.personKey,
						name: p.name,
						email: emailOf.get(p.personKey) ?? null,
						shift: facts(v),
						partners: v.people.filter((x) => x.personKey !== p.personKey).map((x) => x.short.split(' ')[0]),
						group: group.name,
						link,
						sheets: sheetsLine(p.personKey, p.bookingKey, link),
						contact: opts.contact,
						template: templates.reminder
					})
				);
			}
			const emails = v.people.filter((x) => x.state !== 'pencilled').map((x) => emailOf.get(x.personKey)).filter((e): e is string => !!e);
			const together = emails.length > 1 ? placeReminder({ shiftKey: v.key, emails, shift: facts(v), group: group.name, contact: opts.contact }) : null;
			const left = each.filter((m) => !dismissed.has(m.about));
			const togetherLeft = together && !dismissed.has(together.about) ? together : null;
			if ((each.length || together) && !left.length && !togetherLeft) continue;
			groups.push({ shift: v, each: left, together: togetherLeft });
		}
		out.push({ date, groups });
	}
	return out;
}

/** After the move, or in sync: "You're booked" for bookings the organizer made, and "Shift changed" for people moved or taken off. */
export async function bookingMessages(db: Db, group: Group, now: Date, origin: string): Promise<Message[]> {
	if (!canChange(group.mode)) return [];
	const today = todayIn(group.time_zone, now);
	const scoped = forOrg(db, group.id);
	const bookings = (await scoped.select(schema.booking)).filter((b) => b.source !== 'workbook' || b.changed_by === 'organizer');
	if (!bookings.length) return [];
	const templates = await groupTemplates(db, group.id);
	const shifts = await scoped.select(schema.shift, gte(schema.shift.date, today));
	const views = await describeShifts(db, group.id, shifts, { seesPrivate: true }, group.time_zone, now);
	const viewOf = new Map(views.map((v) => [v.key, v]));
	const people = await scoped.select(schema.person, inArray(schema.person.source_key, [...new Set(bookings.map((b) => b.person_key))]));
	const personOf = new Map(people.map((p) => [p.source_key, p]));
	const out: Message[] = [];
	for (const b of bookings) {
		const v = viewOf.get(b.shift_key);
		const p = personOf.get(b.person_key);
		if (!v || !p) continue;
		const link = `${origin}/v/${await personToken(db, group.id, p.source_key)}`;
		const base = { bookingKey: b.source_key, personKey: p.source_key, name: p.name ?? 'there', email: p.email, group: group.name, link };
		if ((b.state === 'booked' || b.state === 'confirmed') && (b.source === 'organizer' || b.source === 'signup')) {
			out.push(booked({ ...base, shift: facts(v), template: templates.booked }));
		}
		if ((b.state === 'moved' || b.state === 'cancelled') && b.changed_by === 'organizer') {
			const next = b.state === 'moved'
				? bookings.find((x) => x.person_key === b.person_key && x.source_key !== b.source_key && HOLDS_SPOT.includes(x.state) && x.source === 'move')
				: undefined;
			const to = next ? viewOf.get(next.shift_key) : undefined;
			out.push(changed({ ...base, from: facts(v), to: to ? facts(to) : null, template: templates.changed }));
		}
	}
	const dismissed = await dismissedAbouts(db, group.id);
	return out.filter((m) => !dismissed.has(m.about));
}

/**
 * "How did it go?" to ask for (spec 7): one per person per shift that ended on
 * one of the last `LATE.reportAskDays` days (calendar days in the group's zone,
 * so "Last day to ask" holds all of that day), whose report is not finished and
 * whose message was not dismissed. Never in Bcc. A link only where the
 * volunteer's pages exist (`canChange`); mirror asks for a reply. A shift
 * dated before the fresh start (`REPORTS_FROM`, B16) is never asked about.
 */
export async function reportMessages(db: Db, group: Group, now: Date, origin: string): Promise<Message[]> {
	return (await reportItems(db, group, now, origin)).map((x) => x.message);
}

async function reportItems(
	db: Db,
	group: Group,
	now: Date,
	origin: string,
	known?: GroupTemplates
): Promise<{ message: Message; shift: ShiftView }[]> {
	const today = todayIn(group.time_zone, now);
	const scoped = forOrg(db, group.id);
	const shifts = await scoped.select(
		schema.shift,
		and(gte(schema.shift.date, addDays(today, -LATE.reportAskDays)), lte(schema.shift.date, today))
	);
	const views = await describeShifts(db, group.id, shifts, { seesPrivate: true }, group.time_zone, now);
	const ended = views.filter((v) => {
		const end = zonedInstant(v.date, shiftEnd(v.start, v.end), group.time_zone);
		return end <= now && daysBetween(v.date, today) <= LATE.reportAskDays && !beforeReportsFrom(v.date, today);
	});
	const bookingKeys = ended.flatMap((v) => v.people.map((p) => p.bookingKey));
	if (!bookingKeys.length) return [];
	const personKeys = [...new Set(ended.flatMap((v) => v.people.map((p) => p.personKey)))];
	const [reports, people, dismissed] = await Promise.all([
		scoped.select(schema.shift_report, inArray(schema.shift_report.booking_key, bookingKeys)),
		scoped.select(schema.person, inArray(schema.person.source_key, personKeys)),
		dismissedAbouts(db, group.id)
	]);
	const finished = new Set(reports.filter((r) => r.finished_at).map((r) => r.booking_key));
	const emailOf = new Map(people.map((p) => [p.source_key, p.email]));
	const asked = ended.flatMap((v) =>
		v.people.filter((x) => x.state !== 'pencilled' && !finished.has(x.bookingKey) && !dismissed.has(`report:${x.bookingKey}`)).map((p) => ({ v, p }))
	);
	// Each person's scheduling link, in one read, only where the volunteer's pages exist.
	const tokens = canChange(group.mode) ? await personTokens(db, group.id, asked.map((a) => a.p.personKey)) : null;
	const templates = known ?? (await groupTemplates(db, group.id));
	return asked.map(({ v, p }) => ({
		shift: v,
		message: howDidItGo({
			bookingKey: p.bookingKey,
			personKey: p.personKey,
			name: p.name,
			email: emailOf.get(p.personKey) ?? null,
			shift: facts(v),
			group: group.name,
			link: tokens ? `${origin}/v/${tokens.get(p.personKey)}` : null,
			today,
			template: templates.report
		})
	}));
}

/**
 * One message by its `about`, for `/messages?only=` (the job page behind "Write
 * the report ask", "Ask Robin about sheets" and "Send Sky the Onboarding form").
 * Null when the thing it is about is gone or has nothing to send.
 */
export async function oneMessage(db: Db, group: Group, about: string, now: Date, origin: string): Promise<Message | null> {
	const scoped = forOrg(db, group.id);
	const [kind, ...rest] = about.split(':');
	const key = rest.join(':');
	const moved = canChange(group.mode);
	if (kind === 'setup') {
		const [p] = await scoped.select(schema.person, eq(schema.person.source_key, key));
		if (!p || !group.setup_form_url) return null;
		const { setup } = await groupTemplates(db, group.id);
		return setupFormAsk({ personKey: p.source_key, name: p.name ?? 'there', email: p.email, link: group.setup_form_url, group: group.name, template: setup });
	}
	if (kind !== 'report' && kind !== 'sheets') return null;
	const [b] = await scoped.select(schema.booking, eq(schema.booking.source_key, key));
	if (!b) return null;
	const [shift] = await scoped.select(schema.shift, eq(schema.shift.source_key, b.shift_key));
	const [p] = await scoped.select(schema.person, eq(schema.person.source_key, b.person_key));
	if (!shift || !p) return null;
	// No "How did it go?" for shifts before the fresh start (B16), even from an organizer's Write the ask.
	if (kind === 'report' && beforeReportsFrom(shift.date, todayIn(group.time_zone, now))) return null;
	const [v] = await describeShifts(db, group.id, [shift], { seesPrivate: true }, group.time_zone, now);
	if (!v) return null;
	const o = {
		bookingKey: b.source_key,
		personKey: p.source_key,
		name: p.name ?? 'there',
		email: p.email,
		shift: facts(v),
		group: group.name,
		link: moved ? `${origin}/v/${await personToken(db, group.id, p.source_key)}` : null
	};
	const templates = await groupTemplates(db, group.id);
	return kind === 'report'
		? howDidItGo({ ...o, today: todayIn(group.time_zone, now), template: templates.report })
		: askSheets({ ...o, template: templates.sheets });
}

/**
 * One email waiting in a step of Messages by step: the email, when it is due,
 * what it is about in a line ("Fri Dec 5, Test Plaza, 11 am to 2 pm"), a short
 * note on why it is offered, and for a reminder the one email to the whole
 * place in Bcc. `shiftDate` and `shiftStart` order emails due at the same time.
 */
export type Offer = {
	step: StepSlug;
	message: Message;
	due: Due;
	what: string;
	note: string | null;
	together: Message | null;
	shiftDate: string | null;
	shiftStart: string | null;
};

/** "Fri Dec 5, Test Plaza, 11 am to 2 pm". */
const shiftWhat = (s: ShiftView) => `${dayWords(s.date).split(' ')[0]} ${shortDateWords(s.date)}, ${s.where.name}, ${timeWords(s.start, s.end)}`;

const started = (s: ShiftView, zone: string, now: Date) => zonedInstant(s.date, s.start, zone) <= now;

/**
 * Every `about` sent or dismissed (`handled`: neither is offered again), and
 * the ones marked sent alone (`sent`): a dismissed place email went to no one.
 */
async function handledAbouts(db: Db, orgId: string): Promise<{ handled: Set<string>; sent: Set<string> }> {
	const rows = await forOrg(db, orgId).select(schema.message_sent);
	return { handled: new Set(rows.map((r) => r.about)), sent: new Set(rows.filter((r) => r.kind !== 'dismissed').map((r) => r.about)) };
}

/** An offer for a message, or null for a kind that is in no step. */
function offer(group: Group, now: Date, o: { message: Message; offeredAt: Date; shift: ShiftView | null; what: string; note: string | null; together?: Message | null }): Offer | null {
	const step = stepOf(o.message.kind);
	if (!step) return null;
	return {
		step,
		message: o.message,
		due: dueFor({ kind: o.message.kind, shiftDate: o.shift?.date ?? null, offeredAt: o.offeredAt, now, zone: group.time_zone }),
		what: o.what,
		note: o.note,
		together: o.together ?? null,
		shiftDate: o.shift?.date ?? null,
		shiftStart: o.shift?.start ?? null
	};
}

const present = <T>(x: T | null): x is T => x !== null;

const BOOKED_NOTE: Record<string, string> = {
	workbook: 'Typed on Shifts',
	volunteer: 'Booked on their scheduling link',
	signup: 'Booked on their scheduling link',
	organizer: 'Booked in the app'
};

/**
 * You're booked (spec 4): every booking first seen as booked or confirmed
 * (`booked_seen_at` set), still booked or confirmed, whose shift has not
 * started, in every mode. Never the moved-to booking of a move: Shift changed
 * already tells that person. Never an archived person. The volunteer's link
 * only where their pages exist. Sent and dismissed ones are left out before
 * any per-person read, so the work grows with what is offered, not with the
 * group's history.
 */
async function bookedOffers(db: Db, group: Group, now: Date, origin: string, handled: Set<string>, templates: GroupTemplates): Promise<Offer[]> {
	const scoped = forOrg(db, group.id);
	const bookings = (await scoped.select(schema.booking, isNotNull(schema.booking.booked_seen_at))).filter(
		(b) => (b.state === 'booked' || b.state === 'confirmed') && b.source !== 'move' && !handled.has(`booked:${b.source_key}`)
	);
	if (!bookings.length) return [];
	const today = todayIn(group.time_zone, now);
	const shifts = await scoped.select(
		schema.shift,
		and(inArray(schema.shift.source_key, [...new Set(bookings.map((b) => b.shift_key))]), gte(schema.shift.date, today))
	);
	const views = (await describeShifts(db, group.id, shifts, { seesPrivate: true }, group.time_zone, now)).filter((v) => !started(v, group.time_zone, now));
	const viewOf = new Map(views.map((v) => [v.key, v]));
	const live = bookings.filter((b) => viewOf.has(b.shift_key));
	if (!live.length) return [];
	const people = await scoped.select(schema.person, inArray(schema.person.source_key, [...new Set(live.map((b) => b.person_key))]));
	const personOf = new Map(people.filter((p) => !p.archived).map((p) => [p.source_key, p]));
	const offered = live.filter((b) => personOf.has(b.person_key));
	const tokens = canChange(group.mode) ? await personTokens(db, group.id, offered.map((b) => b.person_key)) : null;
	const words = dennisWords();
	return offered
		.map((b) => {
			const v = viewOf.get(b.shift_key)!;
			const p = personOf.get(b.person_key)!;
			const link = tokens ? `${origin}/v/${tokens.get(p.source_key)}` : null;
			const message = booked({ bookingKey: b.source_key, personKey: p.source_key, name: p.name ?? 'there', email: p.email, group: group.name, link, shift: facts(v), words, template: templates.booked });
			return offer(group, now, { message, offeredAt: b.booked_seen_at!, shift: v, what: shiftWhat(v), note: BOOKED_NOTE[b.source] ?? null });
		})
		.filter(present);
}

/** Shift changed (spec 4): an organizer moved or took off a person in the app, before the old shift starts. */
async function changedOffers(db: Db, group: Group, now: Date, origin: string, handled: Set<string>, templates: GroupTemplates): Promise<Offer[]> {
	if (!canChange(group.mode)) return [];
	const today = todayIn(group.time_zone, now);
	const scoped = forOrg(db, group.id);
	const bookings = await scoped.select(schema.booking);
	const gone = bookings.filter(
		(b) => (b.state === 'moved' || b.state === 'cancelled') && b.changed_by === 'organizer' && !handled.has(`changed:${b.source_key}`)
	);
	if (!gone.length) return [];
	const shifts = await scoped.select(schema.shift, gte(schema.shift.date, today));
	const views = await describeShifts(db, group.id, shifts, { seesPrivate: true }, group.time_zone, now);
	const viewOf = new Map(views.map((v) => [v.key, v]));
	const live = gone.filter((b) => {
		const v = viewOf.get(b.shift_key);
		return v && !started(v, group.time_zone, now);
	});
	if (!live.length) return [];
	const people = await scoped.select(schema.person, inArray(schema.person.source_key, [...new Set(live.map((b) => b.person_key))]));
	const personOf = new Map(people.filter((p) => !p.archived).map((p) => [p.source_key, p]));
	const offered = live.filter((b) => personOf.has(b.person_key));
	const tokens = await personTokens(db, group.id, offered.map((b) => b.person_key));
	return offered
		.map((b) => {
			const v = viewOf.get(b.shift_key)!;
			const p = personOf.get(b.person_key)!;
			const next =
				b.state === 'moved'
					? bookings.find((x) => x.person_key === b.person_key && x.source_key !== b.source_key && HOLDS_SPOT.includes(x.state) && x.source === 'move')
					: undefined;
			const to = next ? viewOf.get(next.shift_key) : undefined;
			const link = `${origin}/v/${tokens.get(p.source_key)}`;
			const message = changed({
				bookingKey: b.source_key,
				personKey: p.source_key,
				name: p.name ?? 'there',
				email: p.email,
				group: group.name,
				link,
				from: facts(v),
				to: to ? facts(to) : null,
				template: templates.changed
			});
			const what = `Was ${shiftWhat(v)}. ${to ? `Now ${shiftWhat(to)}` : 'Off the schedule now'}`;
			return offer(group, now, { message, offeredAt: now, shift: v, what, note: 'Changed in the app' });
		})
		.filter(present);
}

/**
 * Reminders (spec 4), with Dennis's contact line. A person whose booking was
 * first seen at or after 5 pm two days before the shift gets You're booked
 * instead, whether it waits, was sent or was dismissed. The place email in Bcc
 * goes to everyone on the shift whose own reminder is still offered.
 */
async function reminderOffers(
	db: Db,
	group: Group,
	now: Date,
	origin: string,
	handled: Set<string>,
	sent: Set<string>,
	templates: GroupTemplates
): Promise<Offer[]> {
	const contact = dennisWords().contact;
	const days = await reminders(db, group, now, origin, { contact, templates });
	const keys = days.flatMap((d) => d.groups.flatMap((g) => g.shift.people.map((p) => p.bookingKey)));
	if (!keys.length) return [];
	const seenAt = new Map(
		(await forOrg(db, group.id).select(schema.booking, inArray(schema.booking.source_key, keys))).map((b) => [b.source_key, b.booked_seen_at])
	);
	const out: Offer[] = [];
	for (const { groups } of days) {
		for (const g of groups) {
			// The place email in Bcc, once sent, went to everyone on the shift, so each own reminder is handled too.
			// A dismissed place email went to no one: each own reminder is still offered.
			if (sent.has(`reminder-place:${g.shift.key}`)) continue;
			const window = zonedInstant(addDays(g.shift.date, -2), '17:00', group.time_zone);
			const kept = g.shift.people.filter((p) => {
				const seen = seenAt.get(p.bookingKey);
				return p.state !== 'pencilled' && !(seen && seen >= window) && !handled.has(`reminder:${p.bookingKey}`);
			});
			const each = g.each.filter((m) => kept.some((p) => m.about === `reminder:${p.bookingKey}`));
			if (!each.length) continue;
			const emails = each.flatMap((m) => m.to);
			const together =
				emails.length > 1 && g.together && !handled.has(g.together.about)
					? placeReminder({ shiftKey: g.shift.key, emails, shift: facts(g.shift), group: group.name, contact })
					: null;
			for (const m of each) {
				const p = kept.find((x) => m.about === `reminder:${x.bookingKey}`)!;
				const note = p.state === 'confirmed' ? 'Confirmed' : 'Not confirmed yet';
				const o = offer(group, now, { message: m, offeredAt: now, shift: g.shift, what: shiftWhat(g.shift), note, together });
				if (o) out.push(o);
			}
		}
	}
	return out;
}

/**
 * The Onboarding form (spec 4): a person first seen in the last 7 days, not
 * archived, with no Onboarding form on file, when the group has a Onboarding form link.
 */
async function setupOffers(db: Db, group: Group, now: Date, templates: GroupTemplates): Promise<Offer[]> {
	if (!group.setup_form_url) return [];
	const since = new Date(now.getTime() - SETUP_OFFER_DAYS * 86_400_000);
	const people = await forOrg(db, group.id).select(
		schema.person,
		and(eq(schema.person.setup_on_file, false), eq(schema.person.archived, false), gte(schema.person.first_seen_at, since), lte(schema.person.first_seen_at, now))
	);
	const today = todayIn(group.time_zone, now);
	return people
		.map((p) => {
			const day = todayIn(group.time_zone, p.first_seen_at!);
			const message = setupFormAsk({
				personKey: p.source_key,
				name: p.name ?? 'there',
				email: p.email,
				link: group.setup_form_url!,
				group: group.name,
				template: templates.setup
			});
			const what = day === today ? 'Added to People today' : `Added to People on ${shortDateWords(day)}`;
			return offer(group, now, { message, offeredAt: p.first_seen_at!, shift: null, what, note: 'No Onboarding form on file' });
		})
		.filter(present);
}

/** The Onboarding form email is offered for this many days after a person is first seen (spec 4). */
const SETUP_OFFER_DAYS = 7;

/**
 * Ask about sheets (spec 4): with the petition on, a booked or confirmed
 * booking with no sheets plan whose shift is today or in the next
 * `LATE.sheetsSoonDays` days and has not started. Never an archived person,
 * nor one already asked or dismissed.
 */
async function sheetsOffers(db: Db, group: Group, now: Date, origin: string, handled: Set<string>, templates: GroupTemplates): Promise<Offer[]> {
	if (!group.petition_on) return [];
	const today = todayIn(group.time_zone, now);
	const scoped = forOrg(db, group.id);
	const shifts = await scoped.select(schema.shift, and(gte(schema.shift.date, today), lte(schema.shift.date, addDays(today, LATE.sheetsSoonDays))));
	const views = (await describeShifts(db, group.id, shifts, { seesPrivate: true }, group.time_zone, now)).filter((v) => !started(v, group.time_zone, now));
	const keys = views.flatMap((v) => v.people.map((p) => p.bookingKey)).filter((k) => !handled.has(`sheets:${k}`));
	if (!keys.length) return [];
	const personKeys = [...new Set(views.flatMap((v) => v.people.map((p) => p.personKey)))];
	const [bookings, plans, people] = await Promise.all([
		scoped.select(schema.booking, inArray(schema.booking.source_key, keys)),
		scoped.select(schema.sheet_plan, inArray(schema.sheet_plan.booking_key, keys)),
		scoped.select(schema.person, inArray(schema.person.source_key, personKeys))
	]);
	const holding = new Set(bookings.filter((b) => b.state === 'booked' || b.state === 'confirmed').map((b) => b.source_key));
	const planned = new Set(plans.map((x) => x.booking_key));
	const personOf = new Map(people.filter((p) => !p.archived).map((p) => [p.source_key, p]));
	const asks = views.flatMap((v) =>
		v.people.filter((x) => holding.has(x.bookingKey) && !planned.has(x.bookingKey) && personOf.has(x.personKey)).map((p) => ({ v, p }))
	);
	const tokens = canChange(group.mode) ? await personTokens(db, group.id, asks.map((a) => a.p.personKey)) : null;
	return asks
		.map(({ v, p }) => {
			const link = tokens ? `${origin}/v/${tokens.get(p.personKey)}` : null;
			const message = askSheets({
				bookingKey: p.bookingKey,
				personKey: p.personKey,
				name: p.name,
				email: personOf.get(p.personKey)!.email,
				shift: facts(v),
				group: group.name,
				link,
				template: templates.sheets
			});
			return offer(group, now, { message, offeredAt: now, shift: v, what: shiftWhat(v), note: 'No sheets plan yet' });
		})
		.filter(present);
}

/**
 * Every email waiting in Messages by step, earliest due first, without anything
 * sent or dismissed (spec 4).
 */
export async function offers(db: Db, group: Group, now: Date, origin: string): Promise<Offer[]> {
	const [{ handled, sent }, templates] = await Promise.all([handledAbouts(db, group.id), groupTemplates(db, group.id)]);
	const [setup, sheets, bookedOnes, changedOnes, reminderOnes, reports] = await Promise.all([
		setupOffers(db, group, now, templates),
		sheetsOffers(db, group, now, origin, handled, templates),
		bookedOffers(db, group, now, origin, handled, templates),
		changedOffers(db, group, now, origin, handled, templates),
		reminderOffers(db, group, now, origin, handled, sent, templates),
		reportItems(db, group, now, origin, templates).then((xs) =>
			xs.map((x) => offer(group, now, { message: x.message, offeredAt: now, shift: x.shift, what: shiftWhat(x.shift), note: 'No report yet' })).filter(present)
		)
	]);
	return [...setup, ...sheets, ...bookedOnes, ...changedOnes, ...reminderOnes, ...reports]
		.filter((o) => !handled.has(o.message.about))
		.sort(byDue);
}



/** One line in Sent today or Not sending: "Reminder, to Devon", when, and whether it is the organizer's own. */
export type Done = { about: string; label: string; at: string; mine: boolean };

/** "Reminder, to Devon", from the `about` prefix and the first name on file. */
async function labelsFor(db: Db, orgId: string, rows: (typeof schema.message_sent.$inferSelect)[]): Promise<Map<string, string>> {
	const keys = [...new Set(rows.map((r) => r.person_key).filter((k): k is string => !!k))];
	const people = keys.length ? await forOrg(db, orgId).select(schema.person, inArray(schema.person.source_key, keys)) : [];
	const first = new Map(people.map((p) => [p.source_key, (p.name ?? '').trim().split(/\s+/)[0] || null]));
	return new Map(
		rows.map((r) => {
			const prefix = r.about.split(':')[0];
			if (prefix === 'reminder-place') return [r.about, 'Reminder, to everyone on a shift'];
			const words = KIND_WORDS[prefix] ?? 'Message';
			const who = r.person_key ? first.get(r.person_key) : null;
			return [r.about, who ? `${words}, to ${who}` : words];
		})
	);
}

/** Emails marked sent since midnight in the group's zone, newest first. `mine` when `by` marked it. */
export async function sentToday(db: Db, orgId: string, zone: string, now: Date, by: string): Promise<Done[]> {
	const midnight = zonedInstant(todayIn(zone, now), '00:00', zone);
	const rows = (await forOrg(db, orgId).select(schema.message_sent))
		.filter((r) => r.kind !== 'dismissed' && r.at >= midnight && r.at <= now)
		.sort((a, b) => b.at.getTime() - a.at.getTime());
	const labels = await labelsFor(db, orgId, rows);
	return rows.map((r) => ({ about: r.about, label: labels.get(r.about)!, at: clockAt(r.at, zone), mine: r.by === by }));
}

/** Emails the organizer chose not to send, in the last 7 days, newest first. `at` is a date in `zone`. */
export async function notSending(db: Db, orgId: string, now: Date, zone = 'UTC'): Promise<Done[]> {
	const since = new Date(now.getTime() - 7 * 86_400_000);
	const rows = (await forOrg(db, orgId).select(schema.message_sent, eq(schema.message_sent.kind, 'dismissed')))
		.filter((r) => r.at >= since)
		.sort((a, b) => b.at.getTime() - a.at.getTime());
	const labels = await labelsFor(db, orgId, rows);
	return rows.map((r) => ({ about: r.about, label: labels.get(r.about)!, at: shortDateWords(todayIn(zone, r.at)), mine: true }));
}

/** Takes back an I sent it mark, and the contact line it wrote. Only the organizer's own mark. */
export async function undoSent(db: Db, orgId: string, by: string, about: string): Promise<boolean> {
	return inGroup(db, orgId, async (t) => {
		const scoped = forOrg(t, orgId);
		const [row] = await scoped.select(schema.message_sent, eq(schema.message_sent.about, about));
		if (!row || row.kind === 'dismissed' || row.by !== by) return false;
		await scoped.delete(schema.message_sent, eq(schema.message_sent.id, row.id));
		if (row.person_key) {
			await scoped.delete(
				schema.contact,
				and(eq(schema.contact.person_key, row.person_key), eq(schema.contact.kind, 'emailed'), eq(schema.contact.at, row.at))
			);
		}
		return true;
	});
}

/** Puts a not-sending email back among the waiting ones, and says so in the history. */
export async function bringBack(db: Db, orgId: string, by: string, about: string): Promise<boolean> {
	return inGroup(db, orgId, async (t) => {
		const scoped = forOrg(t, orgId);
		const [row] = await scoped.select(schema.message_sent, and(eq(schema.message_sent.about, about), eq(schema.message_sent.kind, 'dismissed')));
		if (!row) return false;
		const label = (await labelsFor(t, orgId, [row])).get(about)!;
		await scoped.delete(schema.message_sent, eq(schema.message_sent.id, row.id));
		await logChange(t, orgId, { by, words: `Brought back an email: ${label}.`, table: 'person', key: 'messages', before: null, after: null });
		return true;
	});
}

/** Sent today and Not sending, at the foot of every Messages view, in the group's zone. */
export async function messageFolds(db: Db, group: Group, now: Date, by: string): Promise<{ sentToday: Done[]; notSending: Done[] }> {
	const [sent, notSent] = await Promise.all([sentToday(db, group.id, group.time_zone, now, by), notSending(db, group.id, now, group.time_zone)]);
	return { sentToday: sent, notSending: notSent };
}
