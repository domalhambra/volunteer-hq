import { and, eq } from 'drizzle-orm';
import { ID_HEADER, TABS } from '../../workbook/shape';

const SHEET_LOG_TAB = TABS.sheetLog.name;
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import type { ReportReturn } from '../db/schema';
import { forOrg } from '../db/scope';
import { latestGoodRun } from '../mirror/latestRun';
import { addDays, daysBetween, mondayOf, shortName, todayIn, weekdayWords } from '../../schedule/dates';
import { contactFlags, type ContactFlags } from '../../schedule/fit';
import { isLiveRun, isSignedPickup, LATE } from '../../schedule/custody';
import { handoffEffect, isDrop, sheetsOutFrom } from '../../schedule/handoffs';
import type { NeedAction } from '../../schedule/needs';
import { appEdits, canChange, writesWorkbook, keepsReading, type Mode } from './mode';
import { rowIdOf } from '../sync/shiftCells';
import { bestCount } from '../../schedule/signatureCount';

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
	const log = keepsReading(group.mode) ? await sheetLogCounts(db, group.id) : null;
	if (log) {
		// Each stack counts once, at its most validated count (L-18, `bestCount`): Validated is Signatures
		// verified; In field hands is Signatures counted not yet verified; With circulator is Shifts Signatures
		// reported on bookings whose stack has neither (Home row 191 after P3-12, 2026-12-08).
		const stackOf = await stackRows(db, group.id);
		for (const b of bookings) {
			const row = b.stack_sheet_id?.trim() || stackOf.get(b.source_key) || null;
			const stack = row ? log.get(row) : undefined;
			if (stack && bestCount({ ...stack, reported: null })) continue;
			fromShifts = add(fromShifts, { withCirculator: b.with_circulator ?? 0, inFieldHands: 0, validated: 0 });
		}
		for (const stack of log.values()) {
			const best = bestCount({ ...stack, reported: null });
			if (best?.from === 'verified') fromShifts = add(fromShifts, { validated: best.n });
			else if (best?.from === 'counted') fromShifts = add(fromShifts, { inFieldHands: best.n });
		}
	} else {
		for (const b of bookings) fromShifts = add(fromShifts, { withCirculator: b.with_circulator ?? 0, inFieldHands: b.in_field_hands ?? 0, validated: b.validated ?? 0 });
	}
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

/** What the campaign has collected, as the headline on the workbook's Home tab adds it up. Not verified. */
export type Collected = {
	total: number;
	/** Every Sheet log row's Signatures counted. */
	fromSheets: number;
	/** Every count typed on Home, which holds the organizer's own tally. */
	fromTyped: number;
	/** The largest count typed on Home, by its name there; null when none is typed. */
	tally: string | null;
	/** False when nothing has been counted or typed yet, so a page says so instead of 0. */
	any: boolean;
};

/**
 * The first day whose signatures go on the Sheet log. The tally typed on Home
 * holds the days before it (the signatures remap, 2026-12-14), so an earlier
 * shift's report is already in the headline and has no sheets to pick up.
 */
export const SHEET_LOG_FROM = '2026-12-15';

/**
 * Home's headline, "Signatures collected (unverified)", since 2026-12-14: the
 * counts typed on Home plus Signatures counted on the Sheet log. Reports are
 * left out, because the typed tally already holds the early ones, and so are
 * signature checker results, which are part of the same signatures and not more
 * of them. `homeNumbers` is the older total: it also adds reports nobody has
 * counted. A stack's handoff speaks first, so a count saved in the app shows
 * before the next read; a Sheet log row with no handoff still counts.
 */
export async function collectedOnHome(db: Db, group: Group): Promise<Collected> {
	const scoped = forOrg(db, group.id);
	const [log, sources, handoffs] = await Promise.all([
		keepsReading(group.mode) ? sheetLogCounts(db, group.id) : null,
		scoped.select(schema.count_source),
		scoped.select(schema.handoff)
	]);
	const left = new Map(log ?? []);
	const counts: (number | null)[] = [];
	for (const h of handoffs) {
		if (!h.source_key.endsWith(':back')) continue;
		const row = h.sheet_id ?? /^sheetlog:(.+):back$/.exec(h.source_key)?.[1] ?? '';
		counts.push(h.signatures ?? left.get(row)?.counted ?? null);
		left.delete(row);
	}
	for (const r of left.values()) counts.push(r.counted);
	const fromSheets = counts.reduce<number>((n, c) => n + (c ?? 0), 0);
	const fromTyped = sources.reduce((n, s) => n + s.with_circulator + s.in_field_hands + s.validated, 0);
	const typed = (s: (typeof sources)[number]) => s.with_circulator + s.in_field_hands + s.validated;
	const largest = [...sources].sort((a, b) => typed(b) - typed(a))[0];
	return {
		total: Math.round(fromSheets + fromTyped),
		fromSheets,
		fromTyped,
		tally: largest && typed(largest) > 0 ? largest.source : null,
		any: fromTyped > 0 || counts.some((c) => c !== null)
	};
}

/** One Sheet log row's counts as the latest good read found them. */
export type ReadCounts = { counted: number | null; verified: number | null; reported: number | null };

/**
 * Signatures counted, Signatures verified and Reported on shifts on each Sheet
 * log row, by its ID, from the latest good read; null when that read had no
 * Sheet log with Signatures counted (a group whose workbook is not read uses
 * the Shifts stages). The app never writes the first two.
 */
export async function sheetLogCounts(db: Db, orgId: string): Promise<Map<string, ReadCounts> | null> {
	const scoped = forOrg(db, orgId);
	const run = await latestGoodRun(db, orgId);
	const columns = run?.columns?.[SHEET_LOG_TAB];
	if (!run || !columns) return null;
	const id = columns[ID_HEADER];
	const counted = columns['Signatures counted'];
	const verified = columns['Signatures verified'];
	const reported = columns['Reported on shifts'];
	if (id === undefined || counted === undefined) return null;
	const num = (v: unknown) => {
		const n = typeof v === 'number' ? v : Number(String(v ?? '').trim());
		return String(v ?? '').trim() === '' || !Number.isFinite(n) ? null : n;
	};
	const out = new Map<string, ReadCounts>();
	const rows = await scoped.select(schema.import_row, and(eq(schema.import_row.run_id, run.id), eq(schema.import_row.tab, SHEET_LOG_TAB)));
	for (const r of rows) {
		const key = String(r.cells[id] ?? '').trim();
		if (!key) continue;
		out.set(key, {
			counted: num(r.cells[counted]),
			verified: verified === undefined ? null : num(r.cells[verified]),
			reported: reported === undefined ? null : num(r.cells[reported])
		});
	}
	return out;
}

/** The Sheet log row each booking's sheets plan names through its stack, by booking key. */
async function stackRows(db: Db, orgId: string): Promise<Map<string, string>> {
	const scoped = forOrg(db, orgId);
	const stacks = new Map((await scoped.select(schema.sheet_stack)).filter((s) => s.sheet_log_id).map((s) => [s.id, s.sheet_log_id!]));
	const out = new Map<string, string>();
	for (const p of await scoped.select(schema.sheet_plan)) {
		const row = p.stack_id ? stacks.get(p.stack_id) : undefined;
		if (row) out.set(p.booking_key, row);
	}
	return out;
}

/** The petition's headline count and its goal, as the Petition page shows them. */
export type Headline = { total: number; goal: { signatures: number; byDate: string | null } | null; fromHome: boolean };

/** Home's count is the truth whenever there is one: counts on Shifts or typed on Home (Dom, 2026-12-04, decision 5.1). */
export const fromHome = (home: { total: number; hasHomeData: boolean }) => home.total > 0 || home.hasHomeData;

/**
 * One rule for the Petition page and the Today panel: Home's total and goal
 * when Home has a count, else the handoff count (`petitionState`'s in hand).
 * A goal of no signatures is no goal: every ratio divides by it.
 */
export function headlineOf(
	home: { total: number; hasHomeData: boolean; settings: { goal: number | null; deadline: string | null } },
	goalRow: { signatures: number; by_date: string | null } | null,
	handoffsInHand: number | null
): Headline {
	const useHome = fromHome(home);
	const goal =
		useHome && home.settings.goal
			? { signatures: home.settings.goal, byDate: home.settings.deadline }
			: goalRow && goalRow.signatures > 0
				? { signatures: goalRow.signatures, byDate: goalRow.by_date }
				: null;
	return { total: useHome ? home.total : (handoffsInHand ?? 0), goal, fromHome: useHome };
}

const bookingTotal = (b: typeof schema.booking.$inferSelect) => (b.with_circulator ?? 0) + (b.in_field_hands ?? 0) + (b.validated ?? 0);

/** A report's way back as the collect list reads it (9): where, when and who, each when it applies. */
export type WayShown = { how: ReportReturn; where: string | null; when: string | null; who: string | null };

export type StillOut = {
	bookingKey: string;
	personKey: string;
	shiftKey: string;
	name: string;
	phone: string | null;
	email: string | null;
	flags: ContactFlags;
	date: string;
	where: string;
	signatures: number;
	days: number;
	late: boolean;
	/** The volunteer's way back from the report, or null with no report or none given. */
	way: WayShown | null;
	/** Handed to a member chosen from the list (R5, S7). */
	toMember: boolean;
	/** Rows that share it are one job: the shift and the place or person the way back names. */
	group: string;
	/** "with Alex": a runner's Done on a pickup, until the keeper or an organizer has them (C2). */
	withRunner: string | null;
	/** That runner's person key, for the keeper's receipt (`keeperReceived`); null when the run names no person. */
	runnerKey: string | null;
	/** The person's live pickup run not done yet, with its runner when one is named. */
	run: { id: string; runner: string | null; date: string } | null;
	/** Synced: the collector named for the stack (Who collects, W3). */
	collector: string | null;
	/** The day the collector was named for (Collection scheduled), else null. */
	collectOn: string | null;
	/** The stack the booking's plan is on, for what the app wrote on its Sheet log row (G24). */
	stackId: string | null;
	/** Synced: a count the app could not write, because the booking has no Shifts row ID (W2). */
	noRowId: boolean;
	/** A report is saved for this booking, finished or not. */
	hasReport: boolean;
	/** When the report was finished, else null. */
	reportedAt: Date | null;
};

export const firstWord = (name: string | null | undefined) => (name ?? '').trim().split(/\s+/)[0] || shortName(name);
const memberName = (m: { name: string | null; email: string }) => m.name?.trim() || m.email.split('@')[0];
const filled = (v: string | null | undefined) => (v ?? '').trim() !== '';

/** The member the runner brings signed sheets to (G17): the first drop spot's taker who is still a member. */
export function petitionKeeper(spots: schema.DropSpot[], members: { email: string; name: string | null }[]) {
	for (const s of spots) {
		const m = members.find((x) => x.email === (s.taker ?? '').trim().toLowerCase());
		if (m) return { email: m.email, name: memberName(m) };
	}
	return null;
}

/**
 * Signatures still with shift volunteers, as the Home tab's section 6b: a shift
 * on or before today with a count in With circulator and no Retriever. Longest
 * out first; late once out longer than the overdue setting. Each row carries the
 * way back from its report (9), the job it shares with others (`group`), and
 * "with Alex" once a runner's Done is in (C2): it stays on the list until the
 * keeper or an organizer has the sheets.
 */
export async function stillOut(db: Db, orgId: string, today: string, overdueDays: number) {
	const scoped = forOrg(db, orgId);
	const [bookings, shifts, people, places, events, reports, runs, members, plans, [group]] = await Promise.all([
		scoped.select(schema.booking),
		scoped.select(schema.shift),
		scoped.select(schema.person),
		scoped.select(schema.place),
		scoped.select(schema.event),
		scoped.select(schema.shift_report),
		scoped.select(schema.sheet_run, eq(schema.sheet_run.kind, 'pickup')),
		scoped.select(schema.member),
		scoped.select(schema.sheet_plan),
		// `org` has no org_id, so it is read by its id.
		db.select().from(schema.org).where(eq(schema.org.id, orgId))
	]);
	const shiftOf = new Map(shifts.map((s) => [s.source_key, s]));
	const personOf = new Map(people.map((p) => [p.source_key, p]));
	const reportOf = new Map(reports.map((r) => [r.booking_key, r]));
	const planOf = new Map(plans.map((p) => [p.booking_key, p]));
	const nameOf = new Map<string, string>([...places.map((p) => [p.source_key, p.name] as const), ...events.map((e) => [e.source_key, e.event ?? 'Event'] as const)]);
	const spots = group?.drop_spots ?? [];
	const synced = !!group && writesWorkbook(group.mode);
	const list: StillOut[] = [];
	const unwritten: StillOut[] = [];
	for (const b of bookings) {
		const s = shiftOf.get(b.shift_key);
		if (!s || s.date > today || (b.retriever ?? '').trim()) continue;
		const r = reportOf.get(b.source_key);
		// Synced, no row ID: the count stays on the report and someone types it (W2).
		const noRowId =
			synced && schema.HOLDS_SPOT.includes(b.state) && !rowIdOf(b) && !(b.with_circulator && b.with_circulator > 0) && (r?.signatures ?? 0) > 0 && b.in_field_hands === null && b.validated === null;
		if (!noRowId && !(b.with_circulator && b.with_circulator > 0)) continue;
		const p = personOf.get(b.person_key);
		const days = daysBetween(s.date, today);
		const way = r?.return_how ? wayShown(r, spots, members, bookings, shiftOf) : null;
		const toMember = way?.how === 'handover' && !!r?.return_who_key && members.some((m) => m.id === r.return_who_key);
		// Signed pickups only: blank sheets back from a dropped shift never hold or collect signed sheets (F1 fix I2).
		const mine = runs.filter((x) => x.person_key === b.person_key && isLiveRun(x) && isSignedPickup(x));
		const done = mine.filter((x) => x.done_at && x.date >= s.date && filled(x.runner)).sort((x, y) => y.date.localeCompare(x.date))[0];
		const open = mine.find((x) => !x.done_at) ?? null;
		const what = way && (way.how === 'pickup' || way.how === 'dropoff') ? way.where : way?.how === 'handover' ? (r?.return_who_key ?? way.who) : null;
		const plan = planOf.get(b.source_key);
		(noRowId ? unwritten : list).push({
			bookingKey: b.source_key,
			personKey: b.person_key,
			shiftKey: b.shift_key,
			name: p?.name ?? 'Someone',
			phone: p?.phone ?? null,
			email: p?.email ?? null,
			flags: contactFlags(p?.phone, p?.email),
			date: s.date,
			where: nameOf.get(s.place_key ?? s.event_key ?? '') ?? 'Somewhere',
			signatures: noRowId ? r!.signatures! : b.with_circulator!,
			days,
			late: days > overdueDays,
			way,
			toMember,
			group: what && filled(what) ? `${b.shift_key}|${way!.how}|${what.trim().toLowerCase()}` : b.source_key,
			withRunner: done ? `with ${firstWord(done.runner)}` : null,
			runnerKey: done?.runner_key ?? null,
			run: open ? { id: open.id, runner: open.runner, date: open.date } : null,
			collector: plan?.collector ?? null,
			collectOn: plan?.collect_on ?? null,
			stackId: plan?.stack_id ?? null,
			noRowId,
			hasReport: !!r,
			reportedAt: r?.finished_at ?? null
		});
	}
	const byDays = (a: StillOut, b: StillOut) => b.days - a.days || a.name.localeCompare(b.name);
	list.sort(byDays);
	return {
		shifts: list,
		signatures: list.reduce((n, x) => n + x.signatures, 0),
		late: list.filter((x) => x.late).length,
		keeper: petitionKeeper(spots, members),
		/** Synced counts with no Shifts row to write them to: on the collect list, never in the workbook's totals (W2). */
		unwritten: unwritten.sort(byDays)
	};
}

type ShiftRow = typeof schema.shift.$inferSelect;
type ReportRow = typeof schema.shift_report.$inferSelect;

/** A report's way back in words the lists use: the address or spot, the time, and who has them. */
function wayShown(
	r: Pick<ReportRow, 'return_how' | 'return_where' | 'return_when' | 'return_who_key'>,
	spots: schema.DropSpot[],
	members: (typeof schema.member.$inferSelect)[],
	bookings: (typeof schema.booking.$inferSelect)[],
	shiftOf: Map<string, ShiftRow>
): WayShown {
	const how = r.return_how!;
	const none = { how, where: null, when: null, who: null };
	if (how === 'pickup') return { ...none, where: r.return_where, when: r.return_when };
	if (how === 'dropoff') {
		const spot = spots.find((s) => s.name.trim().toLowerCase() === (r.return_where ?? '').trim().toLowerCase());
		const taker = spot?.taker ? members.find((m) => m.email === spot.taker!.trim().toLowerCase()) : undefined;
		return { ...none, where: r.return_where, when: r.return_when, who: taker ? memberName(taker) : null };
	}
	// The time an organizer adds to "I'll bring them to you" (D1 fix round 1).
	if (how === 'handover') return { ...none, who: r.return_where, when: r.return_when };
	if (how === 'keep') {
		// R4: `return_where` is the later booking; its shift's day names it.
		const later = bookings.find((b) => b.source_key === r.return_where);
		const s = later ? shiftOf.get(later.shift_key) : undefined;
		return { ...none, when: s ? weekdayWords(s.date) : null };
	}
	return none;
}

/** One row of the collect list (9), or several that share a job, folded. */
export type CollectEntry = {
	id: string;
	rows: StillOut[];
	words: string;
	/** Red words, such as "Nobody to pick up yet" a day after a pickup was asked with no runner. */
	late: string | null;
	keys: NeedAction[];
	/** Synced: what to type, for the cells the app never writes (G24). */
	type: string | null;
};

export const sigs = (n: number) => `${n} ${n === 1 ? 'signature' : 'signatures'}`;
const q = encodeURIComponent;

/** "Call or text Finley": the person page, where their phone and email are. */
export const callOrText = (first: string, personKey: string): { label: string; href: string } => ({ label: `Call or text ${first}`, href: `/people/${q(personKey)}` });

/** The plan screen for a pickup: fill the open run with nobody on it, else plan a new one. */
export const planPickupHref = (o: Pick<StillOut, 'run' | 'personKey'>) =>
	o.run && !o.run.runner ? `/petition/plan?fill=${q(o.run.id)}` : `/petition/plan?kind=pickup&person=${q(o.personKey)}`;

/** Where the receipts are pressed (C1, C2): the actions on Who has sheets. */
export const RECEIPT_ACTIONS = { received: '/petition/sheets?/received', keeper: '/petition/sheets?/keeper' } as const;

/** An organizer's Got them (C1): one receipt for every booking of the entry (`receiveSigned`). */
export const gotThem = (label: string, rows: Pick<StillOut, 'bookingKey'>[]): NeedAction => ({
	label,
	post: RECEIPT_ACTIONS.received,
	fields: { bookings: JSON.stringify(rows.map((r) => r.bookingKey)) }
});

/**
 * "Got them from Alex" (C2): the keeper's receipt from the runner who has
 * them (`keeperReceived`), for the rows that runner holds. A run that names
 * no person falls back to the organizer's Got them.
 */
export function gotFromRunner(o: Pick<StillOut, 'withRunner' | 'runnerKey'>, rows: Pick<StillOut, 'bookingKey' | 'withRunner' | 'runnerKey'>[]): NeedAction {
	const label = `Got them from ${(o.withRunner ?? '').replace(/^with /, '')}`;
	const held = rows.filter((r) => r.withRunner && r.runnerKey === o.runnerKey);
	if (!o.runnerKey) return gotThem(label, held);
	return { label, post: RECEIPT_ACTIONS.keeper, fields: { runner: o.runnerKey, bookings: JSON.stringify(held.map((r) => r.bookingKey)) } };
}

/**
 * Blank sheets back (C5): the handoff form, prefilled with the person and the
 * count. Only a drop-off names its kind (left at a drop spot); a pickup or a
 * handover leaves the kind for the organizer to pick.
 */
export const blankBackHref = (b: Pick<BlankRow, 'personKey' | 'sheets' | 'way'>) =>
	`/petition/handoff?person=${q(b.personKey)}${b.way?.how === 'dropoff' ? '&kind=left-at-drop-spot' : ''}${b.sheets !== null ? `&sheets=${b.sheets}` : ''}`;

/**
 * "I'll bring them to you" (spec 6): a handover with no member and nobody named,
 * so the volunteer brings the signed sheets to an organizer (D1 fix round 1).
 */
export const bringsThem = (o: Pick<StillOut, 'way' | 'toMember'>) => o.way?.how === 'handover' && !o.toMember && !filled(o.way.who);

/** A pickup has someone to go: a runner on its run (moved) or a collector named for the stack (synced). */
export const pickupPlanned = (o: StillOut) => !!o.run?.runner || filled(o.collector);

/** The words of one row of the collect list, by its way back (9). */
export function collectWords(o: StillOut, keeper: string | null = null): string {
	const first = firstWord(o.name);
	const n = sigs(o.signatures);
	const w = o.way;
	if (o.withRunner) return `${n} from ${first} ${o.withRunner}${keeper ? `, for ${keeper}` : ''}.`;
	const when = (v: string | null) => (filled(v) ? `, ${v!.trim()}` : '');
	if (w?.how === 'pickup') return `Pick up ${n} from ${first}${filled(w.where) ? ` at ${w.where!.trim()}` : ''}${when(w.when)}.`;
	if (w?.how === 'dropoff') return `${first} drops ${n} at the ${(w.where ?? 'drop spot').trim()}${when(w.when)}.`;
	if (w?.how === 'handover' && bringsThem(o)) return `${first} brings ${n} to an organizer${when(w.when)}.`;
	if (w?.how === 'handover') return o.toMember ? `${first} hands ${n} to ${w.who} at the shift.` : `${first} gave ${n} to ${w.who}.`;
	if (w?.how === 'keep') return `${first} keeps ${n} for ${w.when ? `${w.when}'s` : 'a later'} shift.`;
	return `${first} has ${n}. No way back yet.`;
}

/** Days since the way back was given: the finished report, else the shift's day. */
export const daysSinceAsked = (o: StillOut, today: string, zone: string) => daysBetween(o.reportedAt ? todayIn(zone, o.reportedAt) : o.date, today);

/**
 * The collect list (9) from the still-out rows: rows that share a shift and a
 * place or person are one entry ("Sample Fair, Saturday: 3 people, about 85
 * signatures, all with Casey."). Drop-offs are their own list. Keys by mode: a
 * moved group gets the keys that move the job on, a synced group the words to
 * type for the cells the app never writes (G24), mirror nothing.
 */
export function collectList(
	out: { shifts: StillOut[]; keeper: { name: string; email?: string } | null; unwritten?: StillOut[] },
	mode: Mode,
	today: string,
	zone: string,
	viewer: string | null = null
) {
	// C1, C2: only the keeper's own press is "Got them from Alex" (`keeperReceived`); any other organizer's is Got them (`receiveSigned`).
	const isKeeper = !!viewer && !!out.keeper?.email && out.keeper.email === viewer.trim().toLowerCase();
	const groups = new Map<string, StillOut[]>();
	// A count with no row ID keeps its own row: its words to type are its own.
	for (const o of [...out.shifts, ...(out.unwritten ?? [])]) {
		const k = o.noRowId ? `unwritten|${o.bookingKey}` : o.group;
		groups.set(k, [...(groups.get(k) ?? []), o]);
	}
	const collect: CollectEntry[] = [];
	const dropoffs: CollectEntry[] = [];
	for (const [id, rows] of groups) {
		const o = rows[0];
		const first = firstWord(o.name);
		const total = rows.reduce((n, x) => n + x.signatures, 0);
		const w = o.way;
		const words =
			rows.length === 1
				? collectWords(o, out.keeper?.name ?? null)
				: `${o.where}, ${weekdayWords(o.date)}: ${rows.length} people, about ${sigs(total)}, ${
						w?.how === 'pickup' ? `all to pick up at ${w.where}` : w?.how === 'dropoff' ? `all dropped at the ${w.where}` : rows.every(bringsThem) ? 'all brought to an organizer' : `all with ${w?.who}`
					}.`;
		const unplanned = w?.how === 'pickup' && !o.withRunner && !rows.some(pickupPlanned);
		// 9.1, S10: a drop-off waits at stop 5 until someone takes sheets there: the spot's keeper or a named collector.
		const nobodyTakes = w?.how === 'dropoff' && !o.withRunner && !filled(w.who) && !rows.some((x) => filled(x.collector));
		const waited = Math.max(...rows.map((r) => daysSinceAsked(r, today, zone))) >= LATE.noCollectorDays && canChange(mode);
		const late =
			unplanned && waited
				? 'Nobody to pick up yet'
				: nobodyTakes && waited
					? filled(w?.where)
						? `Nobody to take them at the ${w!.where!.trim()}`
						: 'Nobody to take them yet'
					: null;
		const keys: NeedAction[] = [];
		let type: string | null = null;
		// The job page that names who collects (9.1, G24), back to Who has sheets.
		const job = (label: string, extra = '') => ({ label, href: `/petition/collector?booking=${q(o.bookingKey)}${extra}&from=${q('/petition/sheets#still-out')}` });
		const receive = () => job('Choose who receives them', '&job=receive');
		if (appEdits(mode)) {
			if (o.withRunner) keys.push(isKeeper ? gotFromRunner(o, rows) : gotThem('Got them', rows));
			else if (w?.how === 'pickup' && unplanned) keys.push(job('Choose who picks up'));
			else if (w?.how === 'dropoff' || (w?.how === 'handover' && o.toMember)) {
				if (nobodyTakes) keys.push(receive());
				keys.push(gotThem('Got them', rows));
			} else if (w?.how === 'handover' && bringsThem(o)) {
				if (!filled(w.when)) keys.push(job('Add the time', '&job=time'));
				keys.push(gotThem('Got them', rows));
			} else if (w?.how === 'handover') keys.push(gotThem(`Got them from ${firstWord(w.who)}`, rows));
			else if (!w || w.how === 'unsure' || w.how === 'none') keys.push(callOrText(first, o.personKey));
		} else if (writesWorkbook(mode)) {
			// G24: the app's keys write the Sheet log; words to type only for the cells it never writes.
			const untimed = !filled(w?.when) && !rows.some((x) => filled(x.collectOn));
			if (!w || w.how === 'unsure' || w.how === 'none') keys.push(callOrText(first, o.personKey));
			else if (w.how === 'pickup' && unplanned) keys.push(job('Name who picks up'));
			else if (w.how === 'dropoff' && nobodyTakes) keys.push(receive());
			else if (w.how === 'handover' && bringsThem(o) && !rows.some((x) => filled(x.collector))) {
				if (untimed) keys.push(job('Add the time', '&job=time'));
				type = `When they come in, type Collected on on ${first}'s Sheet log row.`;
			} else if (w.how === 'handover' && !o.toMember && !rows.some((x) => filled(x.collector))) keys.push(job('Name who picks up'));
			else {
				if ((w.how === 'pickup' || w.how === 'dropoff') && untimed) keys.push(job('Add the time', '&job=time'));
				if (w.how === 'pickup') type = `When someone has them, type Collected on on ${first}'s Sheet log row.`;
				else if (w.how === 'dropoff') type = `When they arrive, type Collected on on ${first}'s Sheet log row.`;
				else if (w.how === 'handover') type = `When they come in, type Collected on on ${first}'s Sheet log row.`;
			}
			if (o.noRowId) type = [`Type ${o.signatures} in Signatures reported on ${first}'s Shifts row.`, type].filter(Boolean).join(' ');
		}
		(w?.how === 'dropoff' && !o.withRunner ? dropoffs : collect).push({ id, rows, words, late, keys, type });
	}
	return { collect, dropoffs };
}

/** A zero-count report whose sheets come back (C5), or one that says none against the record. */
export type BlankRow = {
	bookingKey: string;
	personKey: string;
	name: string;
	/** Sheets out on the person's own ledger, or null when the record shows none. */
	sheets: number | null;
	way: WayShown;
	toMember: boolean;
	/** The last time sheets went out to them, for the mismatch words. */
	since: string | null;
	shiftDate: string;
};

/**
 * Blank sheets coming back (C5): each person's latest report with no
 * signatures (got none, or didn't go) whose way back gives the sheets back
 * (a pickup, a drop-off or a handover), until sheets come back on their
 * ledger on or after that shift. `mismatch` is a latest report that says they
 * have none while the record shows sheets out. "Keep them" is neither.
 */
export async function blankSheets(db: Db, orgId: string): Promise<{ back: BlankRow[]; mismatch: BlankRow[] }> {
	const scoped = forOrg(db, orgId);
	const [reports, bookings, shifts, people, handoffs, members, [group]] = await Promise.all([
		scoped.select(schema.shift_report),
		scoped.select(schema.booking),
		scoped.select(schema.shift),
		scoped.select(schema.person),
		scoped.select(schema.handoff),
		scoped.select(schema.member),
		db.select().from(schema.org).where(eq(schema.org.id, orgId))
	]);
	const shiftOf = new Map(shifts.map((s) => [s.source_key, s]));
	const dateOf = (r: ReportRow) => shiftOf.get(r.shift_key)?.date ?? '';
	const latest = new Map<string, ReportRow>();
	for (const r of reports) {
		const cur = latest.get(r.person_key);
		if (!cur || dateOf(r) > dateOf(cur)) latest.set(r.person_key, r);
	}
	const back: BlankRow[] = [];
	const mismatch: BlankRow[] = [];
	for (const r of latest.values()) {
		const zero = r.went === 'no' || r.signatures === 0;
		if (!zero || !r.return_how) continue;
		const theirs = handoffs.filter((h) => h.person_key === r.person_key && h.runner_key !== r.person_key).sort((a, b) => a.date.localeCompare(b.date));
		const out = sheetsOutFrom(theirs);
		const since = theirs.filter((h) => isDrop(h.what_happened)).map((h) => h.date).at(-1) ?? null;
		const row: BlankRow = {
			bookingKey: r.booking_key,
			personKey: r.person_key,
			name: people.find((p) => p.source_key === r.person_key)?.name ?? 'Someone',
			sheets: out > 0 ? out : null,
			way: wayShown(r, group?.drop_spots ?? [], members, bookings, shiftOf),
			toMember: r.return_how === 'handover' && members.some((m) => m.id === r.return_who_key),
			since,
			shiftDate: dateOf(r)
		};
		if (r.return_how === 'none') {
			if (out > 0) mismatch.push(row);
			continue;
		}
		if (r.return_how !== 'pickup' && r.return_how !== 'dropoff' && r.return_how !== 'handover') continue;
		// Back once anything came back on their ledger on or after that shift's day.
		if (theirs.some((h) => h.date >= row.shiftDate && handoffEffect(h.what_happened) !== null && !isDrop(h.what_happened))) continue;
		back.push(row);
	}
	const byName = (a: BlankRow, b: BlankRow) => a.name.localeCompare(b.name);
	return { back: back.sort(byName), mismatch: mismatch.sort(byName) };
}

/** "Finley brings 40 blank sheets back to the office front desk." (9) */
export function blankWords(b: BlankRow): string {
	const first = firstWord(b.name);
	const n = b.sheets !== null ? `${b.sheets} blank ${b.sheets === 1 ? 'sheet' : 'sheets'}` : 'blank sheets';
	const w = b.way;
	if (w.how === 'pickup') return `Pick up ${n} from ${first}${filled(w.where) ? ` at ${w.where!.trim()}` : ''}${filled(w.when) ? `, ${w.when!.trim()}` : ''}.`;
	if (w.how === 'dropoff') return `${first} brings ${n} back to the ${(w.where ?? 'drop spot').trim()}${filled(w.when) ? `, ${w.when!.trim()}` : ''}.`;
	return b.toMember ? `${first} hands ${n} to ${w.who}.` : `${first} gave ${n} to ${w.who}.`;
}
