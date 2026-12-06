import { eq, gte, inArray, lte, and } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { HOLDS_SPOT } from '../db/schema';
import { forOrg } from '../db/scope';
import { addDays, shortDateWords, todayIn, zonedInstant } from '../../schedule/dates';
import { askSheets, booked, changed, howDidItGo, placeReminder, reminder, reminderSheetsLine, setupFormAsk, type Message, type ShiftFacts } from '../../schedule/messages';
import { isLiveRun, LATE } from '../../schedule/custody';
import { shiftEnd } from '../../workbook/cells';
import { describeShifts, type ShiftView } from './schedule';
import { inGroup, insertTracked } from './history';
import { personToken } from './tokens';
import { canChange } from './mode';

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
	await scoped.insert(schema.message_sent, { about: m.about, kind: m.kind, person_key: m.personKey, at: new Date(), by });
	if (m.personKey) await scoped.insert(schema.contact, { person_key: m.personKey, at: new Date(), kind: 'emailed', by });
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
	kind: string
): Promise<{ words: string; change: string }> {
	return inGroup(db, orgId, async (t) => {
		const [already] = await forOrg(t, orgId).select(schema.message_sent, eq(schema.message_sent.about, about));
		if (already) return { words: 'Already handled.', change: '' };
		const words = "Dismissed. It won't come back.";
		const { change } = await insertTracked(t, orgId, { by, words }, 'message_sent', {
			about,
			kind: 'dismissed',
			person_key: null,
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
export async function reminders(db: Db, group: Group, now: Date, origin: string): Promise<{ date: string; groups: ReminderGroup[] }[]> {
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
				const link = moved ? `${origin}/v/${await personToken(db, group.id, p.personKey)}` : null;
				each.push(
					reminder({
						bookingKey: p.bookingKey,
						personKey: p.personKey,
						name: p.name,
						email: emailOf.get(p.personKey) ?? null,
						shift: facts(v),
						partners: v.people.filter((x) => x.personKey !== p.personKey).map((x) => x.short.split(' ')[0]),
						confirmed: p.state === 'confirmed',
						group: group.name,
						link,
						sheets: sheetsLine(p.personKey, p.bookingKey, link)
					})
				);
			}
			const emails = v.people.filter((x) => x.state !== 'pencilled').map((x) => emailOf.get(x.personKey)).filter((e): e is string => !!e);
			const together = emails.length > 1 ? placeReminder({ shiftKey: v.key, emails, shift: facts(v), group: group.name }) : null;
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
			out.push(booked({ ...base, shift: facts(v) }));
		}
		if ((b.state === 'moved' || b.state === 'cancelled') && b.changed_by === 'organizer') {
			const next = b.state === 'moved'
				? bookings.find((x) => x.person_key === b.person_key && x.source_key !== b.source_key && HOLDS_SPOT.includes(x.state) && x.source === 'move')
				: undefined;
			const to = next ? viewOf.get(next.shift_key) : undefined;
			out.push(changed({ ...base, from: facts(v), to: to ? facts(to) : null }));
		}
	}
	const dismissed = await dismissedAbouts(db, group.id);
	return out.filter((m) => !dismissed.has(m.about));
}

/**
 * "How did it go?" to ask for (spec 7): one per person per shift that ended in
 * the last `LATE.reportAskDays` days, whose report is not finished and whose
 * message was not dismissed. Never in Bcc. A link only where the volunteer's
 * pages exist (`canChange`); mirror asks for a reply.
 */
export async function reportMessages(db: Db, group: Group, now: Date, origin: string): Promise<Message[]> {
	const today = todayIn(group.time_zone, now);
	const scoped = forOrg(db, group.id);
	const shifts = await scoped.select(
		schema.shift,
		and(gte(schema.shift.date, addDays(today, -(LATE.reportAskDays + 1))), lte(schema.shift.date, today))
	);
	const views = await describeShifts(db, group.id, shifts, { seesPrivate: true }, group.time_zone, now);
	const askMs = LATE.reportAskDays * 86_400_000;
	const ended = views.filter((v) => {
		const end = zonedInstant(v.date, shiftEnd(v.start, v.end), group.time_zone);
		return end <= now && now.getTime() - end.getTime() <= askMs;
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
	const moved = canChange(group.mode);
	const out: Message[] = [];
	for (const v of ended) {
		for (const p of v.people.filter((x) => x.state !== 'pencilled' && !finished.has(x.bookingKey))) {
			const m = howDidItGo({
				bookingKey: p.bookingKey,
				personKey: p.personKey,
				name: p.name,
				email: emailOf.get(p.personKey) ?? null,
				shift: facts(v),
				group: group.name,
				link: moved ? `${origin}/v/${await personToken(db, group.id, p.personKey)}` : null,
				today
			});
			if (!dismissed.has(m.about)) out.push(m);
		}
	}
	return out;
}

/**
 * One message by its `about`, for `/messages?only=` (the job page behind "Write
 * the report ask", "Ask Robin about sheets" and "Send Sky the Setup form").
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
		return setupFormAsk({ personKey: p.source_key, name: p.name ?? 'there', email: p.email, link: group.setup_form_url, group: group.name });
	}
	if (kind !== 'report' && kind !== 'sheets') return null;
	const [b] = await scoped.select(schema.booking, eq(schema.booking.source_key, key));
	if (!b) return null;
	const [shift] = await scoped.select(schema.shift, eq(schema.shift.source_key, b.shift_key));
	const [p] = await scoped.select(schema.person, eq(schema.person.source_key, b.person_key));
	if (!shift || !p) return null;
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
	return kind === 'report' ? howDidItGo({ ...o, today: todayIn(group.time_zone, now) }) : askSheets(o);
}
