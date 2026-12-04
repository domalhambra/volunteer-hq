import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { addDays, daysBetween, mondayOf, todayIn } from '../../schedule/dates';
import { contactFlags, type ContactFlags } from '../../schedule/fit';
import { keepsReading } from './mode';

type Group = typeof schema.org.$inferSelect;

/** When nothing sets it: the app's rule before the workbook had a setting. */
export const DEFAULT_OVERDUE_DAYS = 10;

export type Settings = {
	goal: number | null;
	deadline: string | null;
	weeklyGoal: number | null;
	overdueDays: number;
	/** Where they came from: Home's Settings in the workbook, or the app's own. */
	from: 'workbook' | 'app';
};

/**
 * The goal, deadline, weekly goal and overdue days. While the workbook is read,
 * Home's Settings win (Dom, 2026-12-04: Home is the truth); after the move, or
 * when the workbook has no Home data tab, the app's own Settings.
 */
export async function groupSettings(db: Db, group: Group): Promise<Settings> {
	const scoped = forOrg(db, group.id);
	const [[home], [goal]] = await Promise.all([scoped.select(schema.home_setting), scoped.select(schema.goal)]);
	if (home && keepsReading(group.mode))
		return {
			goal: home.goal ?? goal?.signatures ?? null,
			deadline: home.deadline ?? goal?.by_date ?? null,
			weeklyGoal: home.weekly_goal ?? goal?.weekly_signatures ?? null,
			overdueDays: home.overdue_days ?? goal?.overdue_days ?? DEFAULT_OVERDUE_DAYS,
			from: 'workbook'
		};
	return {
		goal: goal?.signatures ?? null,
		deadline: goal?.by_date ?? null,
		weeklyGoal: goal?.weekly_signatures ?? null,
		overdueDays: goal?.overdue_days ?? DEFAULT_OVERDUE_DAYS,
		from: 'app'
	};
}

export type Stages = { withCirculator: number; inFieldHands: number; validated: number };
const total = (s: Stages) => s.withCirculator + s.inFieldHands + s.validated;
const add = (a: Stages, b: Partial<Stages>): Stages => ({
	withCirculator: a.withCirculator + (b.withCirculator ?? 0),
	inFieldHands: a.inFieldHands + (b.inFieldHands ?? 0),
	validated: a.validated + (b.validated ?? 0)
});
const ZERO: Stages = { withCirculator: 0, inFieldHands: 0, validated: 0 };

/**
 * The signature numbers as the Home tab works them out. The total is the three
 * stages on every Shifts row plus every count typed on Home. This week is the
 * Shifts counts of shifts dated this week (Monday to Sunday) plus the changes to
 * typed counts logged this week; a starting point counts in no week.
 */
export async function homeNumbers(db: Db, group: Group, now: Date = new Date()) {
	const today = todayIn(group.time_zone, now);
	const scoped = forOrg(db, group.id);
	const [bookings, shifts, sources, changes, settings] = await Promise.all([
		scoped.select(schema.booking),
		scoped.select(schema.shift),
		scoped.select(schema.count_source),
		scoped.select(schema.count_change),
		groupSettings(db, group)
	]);
	const dateOf = new Map(shifts.map((s) => [s.source_key, s.date]));
	let fromShifts = ZERO;
	for (const b of bookings) fromShifts = add(fromShifts, { withCirculator: b.with_circulator ?? 0, inFieldHands: b.in_field_hands ?? 0, validated: b.validated ?? 0 });
	const typed = sources.map((s) => ({ source: s.source, asOf: s.as_of, stages: { withCirculator: s.with_circulator, inFieldHands: s.in_field_hands, validated: s.validated } }));
	const fromTyped = typed.reduce((n, s) => add(n, s.stages), ZERO);
	const stages = add(fromShifts, fromTyped);
	const all = total(stages);

	// By source, as Home's line: Shifts, Online, Estimates (a source with "estimate" in it), Others.
	const online = typed.filter((s) => s.source.trim().toLowerCase() === 'online').reduce((n, s) => n + total(s.stages), 0);
	const estimates = typed.filter((s) => /estimate/i.test(s.source)).reduce((n, s) => n + total(s.stages), 0);
	const bySource = [
		{ name: 'Shifts', n: total(fromShifts) },
		{ name: 'Online', n: online },
		{ name: 'Estimates', n: estimates },
		{ name: 'Others', n: total(fromTyped) - online - estimates }
	];

	// Weeks from the first dated shift or change to this week.
	const shiftWeek = (b: (typeof bookings)[number]) => {
		const d = dateOf.get(b.shift_key);
		return d ? mondayOf(d) : null;
	};
	const firstDates = [
		...bookings.filter((b) => bookingTotal(b) > 0).map((b) => dateOf.get(b.shift_key)).filter((d): d is string => !!d),
		...changes.map((c) => c.on)
	].sort();
	const thisMonday = mondayOf(today);
	const firstMonday = firstDates.length ? mondayOf(firstDates[0]) : thisMonday;
	const weeks: { monday: string; fromShifts: number; fromTyped: number; total: number }[] = [];
	for (let m = firstMonday < thisMonday ? firstMonday : thisMonday; m <= thisMonday; m = addDays(m, 7)) {
		const s = bookings.filter((b) => shiftWeek(b) === m).reduce((n, b) => n + bookingTotal(b), 0);
		const t = changes.filter((c) => c.change !== null && mondayOf(c.on) === m).reduce((n, c) => n + (c.change ?? 0), 0);
		weeks.push({ monday: m, fromShifts: s, fromTyped: t, total: s + t });
	}
	const thisWeek = weeks.at(-1)?.total ?? 0;
	const goal = settings.goal;
	const daysLeft = settings.deadline ? daysBetween(today, settings.deadline) : null;
	const stillNeeded = goal !== null ? Math.max(0, goal - all) : null;
	return {
		today,
		settings,
		stages,
		fromShifts,
		fromTyped,
		typed,
		total: all,
		bySource,
		weeks: weeks.slice(-8),
		thisWeek,
		stillNeeded,
		daysLeft,
		perDay: stillNeeded !== null && daysLeft !== null ? Math.ceil(stillNeeded / Math.max(1, daysLeft)) : null,
		/** What each week from here needs: still needed over the weeks left, as Home's "Needed this week". */
		neededThisWeek: stillNeeded !== null && daysLeft !== null ? Math.ceil(stillNeeded / Math.max(1, daysLeft / 7)) : null,
		/** True when the workbook has Home data; false means the outside counts are not arriving. */
		hasHomeData: settings.from === 'workbook' || sources.length > 0
	};
}

const bookingTotal = (b: typeof schema.booking.$inferSelect) => (b.with_circulator ?? 0) + (b.in_field_hands ?? 0) + (b.validated ?? 0);

export type StillOut = {
	bookingKey: string;
	personKey: string;
	name: string;
	phone: string | null;
	email: string | null;
	flags: ContactFlags;
	date: string;
	where: string;
	signatures: number;
	days: number;
	late: boolean;
};

/**
 * Signatures still with shift volunteers, as the Home tab's section 6b: a shift
 * on or before today with a count in With circulator and no Retriever. Longest
 * out first; late once out longer than the overdue setting.
 */
export async function stillOut(db: Db, orgId: string, today: string, overdueDays: number) {
	const scoped = forOrg(db, orgId);
	const [bookings, shifts, people, places, events] = await Promise.all([
		scoped.select(schema.booking),
		scoped.select(schema.shift),
		scoped.select(schema.person),
		scoped.select(schema.place),
		scoped.select(schema.event)
	]);
	const shiftOf = new Map(shifts.map((s) => [s.source_key, s]));
	const personOf = new Map(people.map((p) => [p.source_key, p]));
	const nameOf = new Map<string, string>([...places.map((p) => [p.source_key, p.name] as const), ...events.map((e) => [e.source_key, e.event ?? 'Event'] as const)]);
	const list: StillOut[] = [];
	for (const b of bookings) {
		const s = shiftOf.get(b.shift_key);
		if (!s || s.date > today || !(b.with_circulator && b.with_circulator > 0) || (b.retriever ?? '').trim()) continue;
		const p = personOf.get(b.person_key);
		const days = daysBetween(s.date, today);
		list.push({
			bookingKey: b.source_key,
			personKey: b.person_key,
			name: p?.name ?? 'Someone',
			phone: p?.phone ?? null,
			email: p?.email ?? null,
			flags: contactFlags(p?.phone, p?.email),
			date: s.date,
			where: nameOf.get(s.place_key ?? s.event_key ?? '') ?? 'Somewhere',
			signatures: b.with_circulator,
			days,
			late: days > overdueDays
		});
	}
	list.sort((a, b) => b.days - a.days || a.name.localeCompare(b.name));
	return { shifts: list, signatures: list.reduce((n, x) => n + x.signatures, 0), late: list.filter((x) => x.late).length };
}
