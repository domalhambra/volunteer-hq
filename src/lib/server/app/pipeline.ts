/**
 * The Pipeline's rows and keys (10.1): every person's stop from `stopOf`, the
 * paper at each stop (G2), what to fix before the next step (G7), the giver
 * (G9), the row's one key by mode (10.4), in priority-place-then-soonest order
 * (G3). Each table is read once.
 */
import { and, eq, inArray, like, type SQL } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { HOLDS_SPOT, type DropSpot } from '../db/schema';
import { forOrg } from '../db/scope';
import { LATE, outFor } from '../../schedule/custody';
import { addDays, daysBetween, dayWords, mondayOf, shortDateWords, timeWords, todayIn, weekdayWords, zonedInstant } from '../../schedule/dates';
import { droppedSince, isPick, ownRows, sheetsOutFrom } from '../../schedule/handoffs';
import { deliveryFor, lateReasons, pickupFor, stopOf, stopsFor, type LineBooking, type LineRun, type PersonLine, type StopResult, setupFormJob } from '../../schedule/pipeline';
import type { Tone } from '../../schedule/sheets';
import { handoffBadge, needBadge, ownBadge, type Handoff, type SheetBadge } from '../../schedule/sheetBadge';
import { workbookCollectors, workbookGivers } from '../sync/sheetLog';
import { groupSettings } from './homeNumbers';
import { canChange, appEdits, keepsReading, writesWorkbook, type Mode } from './mode';
import { arrangeKey, firstName, TURNED_IN, type ArrangeRow } from './petition';
import { memberName } from './settings';
import { priorityOfSpot, priorityRank, type PriorityKind } from '../../schedule/priorities';
import { bestCount } from '../../schedule/signatureCount';
import { prioritySourceFrom } from './priorities';
import { recommendedFor } from './runner';
import type { NeedItem } from '../../schedule/needs';

type Group = typeof schema.org.$inferSelect;
export type Scope = 'week' | 'everyone';

/** A stop by what it is, not its number: with the petition off there are five stops, numbered by position (S8). */
export type StopId = 'signup' | 'assigned' | 'sheets' | 'committed' | 'report' | 'return' | 'collected';
const IDS_ON: readonly StopId[] = ['signup', 'assigned', 'sheets', 'committed', 'report', 'return', 'collected'];
const IDS_OFF: readonly StopId[] = ['signup', 'assigned', 'committed', 'report', 'collected'];
export const stopId = (n: number, petitionOn: boolean): StopId | null => (petitionOn ? IDS_ON : IDS_OFF)[n - 1] ?? null;

/** One key on a row. `job` keys open over the page (G15, G23); the rest are plain links or one-press forms. */
export type RowKey = {
	label: string;
	href: string | null;
	post: string | null;
	fields: Record<string, string>;
	job: boolean;
	from: string;
};

/**
 * G9: who moves the paper. A person is round, a place square, the organizer
 * dashed, nobody a red "?". `hand`: the sheets are in hand already and no giver
 * is on record, so nobody needs to bring them (neutral, never red).
 */
export type GiverChip = { kind: 'person' | 'place' | 'me' | 'none' | 'own' | 'hand'; initials: string; name: string; what: string };

export type PipelineRow = {
	stop: number;
	personKey: string;
	bookingKey: string | null;
	name: string;
	href: string;
	/** "Sat Dec 12 · Fixture Park", or null at stop 1. The dropdown's line. */
	shift: string | null;
	/** M11: the stop list's line, with the time: "Sat Dec 12, 10 am · Fixture Park". */
	shiftAt: string | null;
	/** The full place name, for the title of a shift line cut short. */
	place: string | null;
	star: boolean;
	priority: PriorityKind;
	at: Date | null;
	tag: { words: string; tone: Tone };
	/** Where and when they told us (stop 2): "Rowan chose "Please drop some off" when signing up, Mon Dec 7". */
	told: string | null;
	since: Date | null;
	/** "3 days", "today". */
	waited: string;
	late: string | null;
	/** M7: stop 3's late reason, red under the bar: "Late: due Tue Dec 8, not marked delivered." */
	lateLine: string | null;
	/** G7: what the next step lacks, in limonite. */
	gaps: string[];
	giver: GiverChip | null;
	/** Stop 3: Assigned, On the way, In hand. */
	steps: { label: string; done: boolean }[] | null;
	setAside: string | null;
	/** G18: "Alex recommends Morgan". */
	recommends: string | null;
	/** The row's own run: the delivery at stop 3 or an open one at 2, the pickup at 5 or 6. */
	runId: string | null;
	/** G9, M8: own sheets at stop 3: nobody needs to bring them, so no giver and no bar. */
	own: boolean;
	/** M8: the check-in two days before the shift, for own sheets: "Check in Thu Dec 10." */
	checkIn: string | null;
	/**
	 * The sheet badge with the paper icon (G4): stop 2's count, "40 sheets needed, we drop them off" (P9);
	 * stop 3's, "30 sheets drop Tue Dec 8" (M7), or own sheets, "20 blank sheets on the record" (M8).
	 */
	need: SheetBadge | null;
	key: RowKey | null;
	/** G10: the key names who moves the paper, so the dropdown carries it too. */
	peekKey: boolean;
	/** P3, G10: the dropdown's name for the key when the list names it otherwise ("Choose who drops them off" for "Plan the drop-off"). */
	peekLabel: string | null;
	/** P3: stop 2, a drop-off: where and by when, "12 Sample St NE, by Thursday", under the badge. */
	dropTo: string | null;
	/** The row as the stop key's dropdown shows it (stops 1, 3, 5, 6); null keeps the plain row. */
	peek: PeekRow | null;
	/** Mirror: "Change it in the workbook."; synced: words to type (G24). */
	note: string | null;
};

/**
 * One row in a stop key's dropdown, to the mockup (parity.md M2 to M5): the
 * badge of who moves the paper, a quiet line of what and when, and the reason
 * in red when the row is late.
 */
export type PeekRow = {
	chip: GiverChip | null;
	/** The shift line, where the mockup shows it (stop 3). */
	where: string | null;
	/** "signed up Mon Nov 30", "Reported. Asked for a pickup Tue Dec 8, 12 sheets", "Alex picks up Wed Dec 9, 6 sheets". */
	what: string | null;
	/** "Not called, 5 days", "Late: due Tue Dec 8, not delivered, 30 sheets". */
	why: string | null;
	red: boolean;
	/** Stop 5: the report is still owed. */
	owes: boolean;
	/** The badge comes before the what line (stops 3 and 6), after it at stop 5, as the mockup has them. */
	chipFirst: boolean;
};

export type PipelineStop = {
	n: number;
	name: string;
	next: string;
	count: number;
	late: number;
	/** D2: the late rows by reason, "5 not called in 3 days". */
	lateWhy: { n: number; words: string }[];
	sheets: string | null;
	/** M1: the bold heading, the reasons under it, and Show the N. */
	fix: { head: string; why: string; n: number } | null;
	/** M5: what follows the count in the dropdown, "6 owe a report, 7 have reported, and…". */
	split: string | null;
	longest: PipelineRow[];
};

export type Pipeline = {
	total: number;
	late: number;
	stops: PipelineStop[];
	people: Map<number, PipelineRow[]>;
	alsoAt2: PipelineRow[];
	loop: number;
};

const DAY = 86_400_000;
const HOLDS = new Set<string>(HOLDS_SPOT);
const filled = (s: string | null | undefined): s is string => s != null && s.trim() !== '';
const q = encodeURIComponent;
const dayShort = (iso: string) => `${dayWords(iso).split(' ')[0]} ${shortDateWords(iso)}`;
const initials = (name: string) =>
	name
		.trim()
		.split(/\s+/)
		.slice(0, 2)
		.map((w) => w[0]?.toUpperCase() ?? '')
		.join('') || '?';

/** "today", "1 day", "5 days": calendar days in the group's time zone, so a wait reads the same all day. */
export function waitedWords(since: Date | null, now: Date, zone: string): string {
	if (!since) return '';
	const days = daysBetween(todayIn(zone, since), todayIn(zone, now));
	return days <= 0 ? 'today' : days === 1 ? '1 day' : `${days} days`;
}

/** Appends `from` to a job page's address. */
const withFrom = (href: string, from: string) => (/[?&]from=/.test(href) ? href : `${href}${href.includes('?') ? '&' : '?'}from=${q(from)}`);

const job = (label: string, href: string, from: string): RowKey => ({ label, href: withFrom(href, from), post: null, fields: {}, job: true, from });
const look = (label: string, href: string, from: string): RowKey => ({ label, href, post: null, fields: {}, job: false, from });
const press = (label: string, post: string, fields: Record<string, string>, from: string): RowKey => ({ label, href: null, post, fields: { ...fields, back: from, from }, job: false, from });

const SAID: Record<string, string> = {
	have: 'Yes, I have sheets',
	print: "I'll print my own",
	pickup: "I'll pick some up",
	dropoff: 'Please drop some off',
	unsure: 'Not sure yet'
};

/** The G7 gaps, with the words a count of them takes. */
const GAP_COUNT: Record<string, [string, string]> = {
	'No phone or email': ['has no phone or email', 'have no phone or email'],
	'No part of town': ['has no part of town', 'have no part of town'],
	'No address to deliver to': ['has no address to deliver to', 'have no address to deliver to'],
	'Onboarding form not on file': ['has no Onboarding form on file', 'have no Onboarding form on file'],
	'No pickup address': ['has no pickup address', 'have no pickup address']
};
/** The leads for stops 2 and 6 are pending Dom (docs/decisions.md, 2026-12-05). */
const FIX_LEAD: Partial<Record<StopId, string>> = { signup: 'To fix before you call', assigned: 'To fix before sheets go out', return: 'To fix before the pickup' };
const FIX_LEAD_NO_PETITION: Partial<Record<StopId, string>> = { signup: 'To fix before you call', assigned: 'To fix before the check-in' };

/** "To fix before you call: 3 records", then "2 have no phone or email. 1 has no part of town." */
export function fixWords(n: number, rows: PipelineRow[], petitionOn = true): { head: string; why: string; n: number } | null {
	const id = stopId(n, petitionOn);
	const lead = id ? (petitionOn ? FIX_LEAD : FIX_LEAD_NO_PETITION)[id] : undefined;
	const gapped = rows.filter((r) => r.gaps.length > 0);
	if (!lead || gapped.length === 0) return null;
	const parts = Object.keys(GAP_COUNT)
		.map((g) => [g, gapped.filter((r) => r.gaps.includes(g)).length] as const)
		.filter(([, c]) => c > 0)
		.map(([g, c]) => `${c} ${GAP_COUNT[g][c === 1 ? 0 : 1]}.`);
	const records = gapped.length === 1 ? '1 record' : `${gapped.length} records`;
	return { head: `${lead}: ${records}`, why: parts.join(' '), n: gapped.length };
}

/**
 * The dropdown's three rows: the longest waits. At stop 5, with both kinds
 * there, the longest report owed and then the longest waits for a collector,
 * so the "?" rows and their key show (M5).
 */
export function peekRows(rows: PipelineRow[]): PipelineRow[] {
	const byWait = [...rows].sort((x, y) => (x.since?.getTime() ?? Infinity) - (y.since?.getTime() ?? Infinity));
	const owe = byWait.filter((r) => r.peek?.owes);
	const done = byWait.filter((r) => r.peek && !r.peek.owes);
	if (!owe.length || !done.length) return byWait.slice(0, 3);
	return [owe[0], ...done.slice(0, 2), ...owe.slice(1)].slice(0, 3);
}

/** M5: stop 5 split into the reports owed and the reported with no way back. */
export function splitWords(rows: PipelineRow[]): string | null {
	const owe = rows.filter((r) => r.peek?.owes).length;
	const done = rows.length - owe;
	const parts: string[] = [];
	if (owe) parts.push(`${owe} ${owe === 1 ? 'owes' : 'owe'} a report`);
	if (done) parts.push(`${done} ${done === 1 ? 'has' : 'have'} reported, and their sheets still need someone to take them`);
	return parts.length ? parts.join(', ') : null;
}

/** Each table once (P4: nothing stored), then `stopOf` per person. */
/** The tables whose history lines the Pipeline reads (10.2). */
const LINE_TABLES = ['booking', 'sheet_run', 'sheet_plan', 'shift_report'];

async function readAll(db: Db, group: Group, now: Date, only?: string) {
	const scoped = forOrg(db, group.id);
	const today = todayIn(group.time_zone, now);
	const reads = keepsReading(group.mode);
	// One person's rows only (the stop before a save), else everyone's.
	const theirs = (col: Parameters<typeof eq>[0]): SQL | undefined => (only ? eq(col, only) : undefined);
	const [people, bookings, shifts, places, events, plans, reports, runs, handoffs, requests, stacks, contacts, signups, priorityStars, suggestions, team, allLines, weeks, asks, settings] =
		await Promise.all([
			scoped.select(schema.person, theirs(schema.person.source_key)),
			scoped.select(schema.booking, theirs(schema.booking.person_key)),
			scoped.select(schema.shift),
			scoped.select(schema.place),
			scoped.select(schema.event),
			scoped.select(schema.sheet_plan, theirs(schema.sheet_plan.person_key)),
			scoped.select(schema.shift_report, theirs(schema.shift_report.person_key)),
			scoped.select(schema.sheet_run, theirs(schema.sheet_run.person_key)),
			scoped.select(schema.handoff, theirs(schema.handoff.person_key)),
			scoped.select(schema.sheet_request, theirs(schema.sheet_request.person_key)),
			scoped.select(schema.sheet_stack, theirs(schema.sheet_stack.person_key)),
			scoped.select(schema.contact, theirs(schema.contact.person_key)),
			scoped.select(schema.signup_answer, theirs(schema.signup_answer.person_key)),
			scoped.select(schema.priority_star),
			only ? Promise.resolve([] as (typeof schema.run_suggestion.$inferSelect)[]) : scoped.select(schema.run_suggestion),
			scoped.select(schema.member),
			only ? Promise.resolve([] as (typeof schema.change.$inferSelect)[]) : scoped.select(schema.change, inArray(schema.change.table_name, LINE_TABLES)),
			scoped.select(schema.availability, theirs(schema.availability.person_key)),
			// The report asks marked sent (10.1 stop 5: "Ask sent Sunday").
			scoped.select(schema.message_sent, like(schema.message_sent.about, 'report:%')),
			groupSettings(db, group)
		]);
	// One person's history lines: only their own records' (the stop before a save).
	const keys = [...bookings.map((b) => b.source_key), ...runs.map((x) => x.id), ...plans.map((x) => x.id), ...reports.map((x) => x.id)];
	const lines = !only
		? allLines
		: keys.length
			? await scoped.select(schema.change, and(inArray(schema.change.table_name, LINE_TABLES), inArray(schema.change.record_key, keys)))
			: [];
	// The workbook's givers and collectors from the rows just read, not a second read (I4).
	const pre = { requests, handoffs, stacks, plans, bookings };
	const [givers, collectors] = reads
		? await Promise.all([workbookGivers(db, group.id, pre), workbookCollectors(db, group.id, pre)])
		: [new Map<string, string>(), new Map<string, string>()];
	return { people, bookings, shifts, places, events, plans, reports, runs, handoffs, requests, stacks, contacts, signups, priorityStars, today, suggestions, team, lines, weeks, asks, givers, collectors, settings };
}

type All = Awaited<ReturnType<typeof readAll>>;

/** Who and where, by key, from one read. */
function indexes(a: All, group: Group) {
	const shiftOf = new Map(a.shifts.map((s) => [s.source_key, s]));
	const placeName = new Map<string, string>();
	for (const p of a.places) placeName.set(p.source_key, p.name);
	for (const e of a.events) placeName.set(e.source_key, e.event ?? 'Event');
	const planOf = new Map(a.plans.map((p) => [p.booking_key, p]));
	const reportOf = new Map(a.reports.map((r) => [r.booking_key, r]));
	// The first history line of each booking and run (10.2), and the last save that set a way back.
	const firstLine = new Map<string, Date>();
	const wayBackLine = new Map<string, Date>();
	const WAY = ['return_how', 'return_where', 'return_when', 'return_who_key', 'collector', 'collect_on'];
	for (const l of a.lines) {
		if (l.undone_at || l.undoes) continue;
		if (l.table_name === 'booking' || l.table_name === 'sheet_run') {
			const cur = firstLine.get(l.record_key);
			if (!cur || l.at < cur) firstLine.set(l.record_key, l.at);
		} else if (l.after && WAY.some((k) => k in l.after!)) {
			const cur = wayBackLine.get(l.record_key);
			if (!cur || l.at > cur) wayBackLine.set(l.record_key, l.at);
		}
	}
	// Each table filtered once by person, not once per person (I4).
	const by = <T extends { person_key: string | null }>(rows: T[]) => {
		const m = new Map<string, T[]>();
		for (const x of rows) if (x.person_key) m.set(x.person_key, [...(m.get(x.person_key) ?? []), x]);
		return m;
	};
	const bookingsOf = by(a.bookings);
	const handoffsOf = by(a.handoffs);
	const runsOf = by(a.runs);
	const signupsOf = by(a.signups);
	const weeksOf = by(a.weeks);
	const contacted = new Set(a.contacts.map((c) => c.person_key));
	const memberById = new Map(a.team.map((m) => [m.id, m]));
	const memberByEmail = new Map(a.team.map((m) => [m.email.toLowerCase(), m]));
	const personOf = new Map(a.people.map((p) => [p.source_key, p]));
	const stackById = new Map(a.stacks.map((s) => [s.id, s]));
	const step = new Map(a.handoffs.map((h) => [h.source_key, h]));
	const spots: DropSpot[] = group.drop_spots ?? [];
	const prioritySource = prioritySourceFrom(a.today, a.priorityStars, a.places, a.events);
	const runById = new Map(a.runs.map((r) => [r.id, r]));
	const askedAt = new Map<string, Date>();
	for (const m of a.asks) {
		const key = m.about.slice('report:'.length);
		const cur = askedAt.get(key);
		if (!cur || m.at > cur) askedAt.set(key, m.at);
	}
	return { shiftOf, placeName, planOf, reportOf, askedAt, firstLine, wayBackLine, bookingsOf, handoffsOf, runsOf, signupsOf, weeksOf, contacted, runById, memberById, memberByEmail, personOf, stackById, step, spots, prioritySource };
}

type Ix = ReturnType<typeof indexes>;

/** The Sheet log dates of a booking's stack (S13): its own row when linked, else the person's request nearest the shift. */
function logDates(a: All, ix: Ix, b: typeof schema.booking.$inferSelect, date: string, zone: string) {
	const plan = ix.planOf.get(b.source_key);
	// B13: a plan that asks for new paper is delivered only on or after its answer, not by an earlier shift's Delivered on.
	const asked = plan && (plan.has === 'dropoff' || plan.has === 'pickup') ? todayIn(zone, plan.answered_at) : null;
	const stack = plan?.stack_id ? ix.stackById.get(plan.stack_id) : undefined;
	let req = stack?.sheet_log_id ? a.requests.find((r) => r.sheet_id === stack.sheet_log_id) : undefined;
	if (!req) {
		req = a.requests
			.filter((r) => r.person_key === b.person_key && (!r.date_asked || r.date_asked <= date))
			.sort((x, y) => y.source_row - x.source_row)[0];
	}
	if (!req) return { deliveredOn: null, pickedUpOn: null, keeperReceivedOn: null };
	const on = (suffix: string) => ix.step.get(`${req!.source_key}:${suffix}`)?.date ?? null;
	const back = on('back');
	const keeper = on('keeper');
	const out = on('out');
	return {
		deliveredOn: out && out <= date && (!asked || out >= asked) ? out : null,
		pickedUpOn: back && back >= date ? back : null,
		keeperReceivedOn: keeper && keeper >= date ? keeper : null
	};
}

/** The stack a booking's signatures go on, by its Stack ID, else its sheets plan's stack, with the stack's counts. */
function stackOf(a: All, ix: Ix, b: typeof schema.booking.$inferSelect): LineBooking['stack'] {
	const plan = ix.planOf.get(b.source_key);
	const id = b.stack_sheet_id?.trim() || (plan?.stack_id ? ix.stackById.get(plan.stack_id)?.sheet_log_id : null) || null;
	const req = id ? a.requests.find((r) => r.sheet_id === id) : undefined;
	if (!id) return null;
	const at = (suffix: string) => (req ? (ix.step.get(`${req.source_key}:${suffix}`)?.signatures ?? null) : null);
	return { key: id, counted: at('back'), verified: at('keeper') };
}

/**
 * The signatures of a set of bookings, each stack once at its most validated
 * count (L-18): verified, else counted, else what its bookings reported
 * (`bookingSignatures`). A booking on no stack counts its own.
 */
export function stackSignatures(bookings: readonly (Pick<LineBooking, 'withCirculator' | 'inFieldHands' | 'validated' | 'report' | 'stack'> | undefined)[]): number {
	const stacks = new Map<string, { counted: number | null; verified: number | null; reported: number }>();
	let alone = 0;
	for (const b of bookings) {
		if (!b) continue;
		if (!b.stack) {
			alone += bookingSignatures(b);
			continue;
		}
		const s = stacks.get(b.stack.key) ?? { counted: b.stack.counted, verified: b.stack.verified, reported: 0 };
		s.reported += bookingSignatures(b);
		stacks.set(b.stack.key, s);
	}
	return [...stacks.values()].reduce((n, s) => n + (bestCount(s)?.n ?? 0), alone);
}

/** The records of one person as `stopOf` reads them. */
function lineOf(a: All, ix: Ix, group: Group, p: typeof schema.person.$inferSelect): PersonLine {
	const zone = group.time_zone;
	const mine = ix.bookingsOf.get(p.source_key) ?? [];
	const theirHandoffs = ix.handoffsOf.get(p.source_key) ?? [];
	const turnedIn = theirHandoffs.filter((h) => h.what_happened === TURNED_IN || isPick(h.what_happened));
	const bookings: LineBooking[] = [];
	for (const b of mine) {
		const s = ix.shiftOf.get(b.shift_key);
		if (!s) continue;
		const plan = ix.planOf.get(b.source_key) ?? null;
		const r = ix.reportOf.get(b.source_key) ?? null;
		const ways = [plan ? ix.wayBackLine.get(plan.id) : undefined, r ? ix.wayBackLine.get(r.id) : undefined].filter((d): d is Date => !!d);
		const start = zonedInstant(s.date, s.start_time, zone);
		let end = zonedInstant(s.date, s.end_time, zone);
		if (end < start) end = new Date(start.getTime() + 2 * 3_600_000);
		const receipt = turnedIn.filter((h) => h.date >= s.date).sort((x, y) => x.date.localeCompare(y.date))[0];
		const handedMember = r?.return_how === 'handover' && r.return_who_key ? ix.memberById.get(r.return_who_key) : undefined;
		const spot = r?.return_how === 'dropoff' ? ix.spots.find((x) => x.name === r.return_where) : undefined;
		bookings.push({
			key: b.source_key,
			date: s.date,
			start,
			end,
			state: b.state,
			firstSeen: ix.firstLine.get(b.source_key) ?? b.asked_at ?? null,
			answeredAt: b.answered_at,
			attendance: b.attendance,
			afterDone: b.after_done,
			withCirculator: b.with_circulator,
			inFieldHands: b.in_field_hands,
			validated: b.validated,
			retriever: b.retriever,
			reportAskedOn: ix.askedAt.has(b.source_key) ? todayIn(zone, ix.askedAt.get(b.source_key)!) : null,
			...logDates(a, ix, b, s.date, zone),
			keeperReceipt: theirHandoffs.some((h) => h.what_happened === TURNED_IN && h.date >= s.date),
			receiptAt: receipt ? new Date(`${receipt.date}T12:00:00Z`) : null,
			workbookGiver: a.givers.get(b.source_key) ?? null,
			stack: stackOf(a, ix, b),
			plan: plan
				? {
						has: plan.has,
						answeredAt: plan.answered_at,
						giverKind: plan.giver_kind,
						assignedAt: plan.assigned_at,
						giverDay: plan.giver_day,
						deliverTo: plan.deliver_to,
						returnHow: plan.return_how,
						returnWhere: plan.return_where,
						collector: plan.collector,
						collectOn: plan.collect_on,
						droppedSince: droppedSince(theirHandoffs, todayIn(zone, plan.answered_at))
					}
				: null,
			report: r
				? {
						went: r.went,
						signatures: r.signatures,
						goBack: r.go_back,
						returnHow: r.return_how,
						returnWhere: r.return_where,
						returnWhen: r.return_when,
						handedTo: handedMember ? memberName(handedMember) : r.return_how === 'handover' ? r.return_where : null,
						toMember: !!handedMember,
						spotTaker: spot?.taker ?? null,
						finishedAt: r.finished_at,
						wayBackAt: ways.length ? new Date(Math.max(...ways.map((d) => d.getTime()))) : null
					}
				: null
		});
	}
	const runs: LineRun[] = (ix.runsOf.get(p.source_key) ?? []).map((r) => ({
		id: r.id,
		kind: r.kind,
		date: r.date,
		runner: r.runner,
		doneAt: r.done_at,
		flag: r.flag,
		plannedAt: ix.firstLine.get(r.id) ?? null,
		bookingKey: r.booking_key
	}));
	const signup = (ix.signupsOf.get(p.source_key) ?? []).filter((x) => x.submitted_on).map((x) => x.submitted_on!).sort()[0];
	// What they said they can do: the newest week's times, else their usual times.
	const week = [...(ix.weeksOf.get(p.source_key) ?? [])].sort((x, y) => y.week_of.localeCompare(x.week_of))[0];
	const canDo = (week?.times_they_can_do ?? p.usual_times ?? '').trim() || null;
	const firstAsk = mine.map((b) => b.asked_at).filter((d): d is Date => !!d).sort((x, y) => x.getTime() - y.getTime())[0];
	return {
		key: p.source_key,
		name: p.name ?? 'Someone',
		mode: group.mode,
		petitionOn: group.petition_on,
		isNew: p.is_new,
		contacted: !!p.last_contact || ix.contacted.has(p.source_key),
		setupOnFile: p.setup_on_file,
		signedUpAt: signup ? new Date(`${signup}T12:00:00Z`) : (firstAsk ?? null),
		canDo,
		sheetsOut: sheetsOutFrom(ownRows(theirHandoffs)),
		workbookCollector: a.collectors.get(p.source_key) ?? null,
		overdueDays: a.settings.overdueDays,
		bookings,
		runs
	};
}

/**
 * P3, stop 2, a drop-off: "12 Sample St NE, by Thursday". The day asked for shows only
 * when it is before the shift, as the plan form says it ("so by Thursday").
 */
export function dropToWords(plan: Pick<typeof schema.sheet_plan.$inferSelect, 'has' | 'deliver_to' | 'want_by'> | undefined, shiftDay: string | null): string | null {
	if (plan?.has !== 'dropoff') return null;
	const by = plan.want_by && shiftDay && plan.want_by < shiftDay ? (daysBetween(plan.want_by, shiftDay) < 7 ? weekdayWords(plan.want_by) : dayShort(plan.want_by)) : null;
	const parts = [filled(plan.deliver_to) ? plan.deliver_to.trim() : null, by ? `by ${by}` : null].filter(Boolean);
	return parts.length ? parts.join(', ') : null;
}

/** "Rowan chose "Please drop some off" when signing up, Mon Dec 7" (5.1). */
function toldWords(ix: Ix, name: string, personKey: string, plan: typeof schema.sheet_plan.$inferSelect | undefined, zone: string): string | null {
	if (!plan || !plan.has) return null;
	const first = firstName(name);
	const day = todayIn(zone, plan.answered_at);
	const when = dayShort(day);
	const said = SAID[plan.has] ?? plan.has;
	if (plan.answered_by === 'workbook') return `"${said}", typed on Shifts in the workbook, ${when}`;
	if (plan.answered_by.startsWith('volunteer:')) {
		// Where the answer was last given: a sign-up that day, else their own link.
		const atSignup = (ix.signupsOf.get(personKey) ?? []).some((x) => x.submitted_on === day);
		const where = atSignup ? 'when signing up' : 'on their own link';
		return `${first} chose “${said}” ${where}, ${when}`;
	}
	const m = ix.memberByEmail.get(plan.answered_by.toLowerCase());
	return `“${said}”, on the phone with ${m ? memberName(m) : plan.answered_by.split('@')[0]}, ${when}`;
}

/** G9: who gives the sheets at stop 3. */
function giverAt3(ix: Ix, line: PersonLine, b: LineBooking, plan: typeof schema.sheet_plan.$inferSelect | undefined): GiverChip {
	// The run `stopOf` reads: on or before this shift and after the one held before it (I2).
	const found = deliveryFor(b, line);
	const run = found?.id ? ix.runById.get(found.id) : undefined;
	if (plan?.giver_kind === 'own') return { kind: 'own', initials: initials(line.name), name: firstName(line.name), what: 'their own sheets' };
	if (plan?.giver_kind === 'spot' && filled(plan.giver)) return { kind: 'place', initials: initials(plan.giver), name: plan.giver, what: 'drop spot' };
	if (plan?.giver_kind === 'member') {
		const m = plan.giver ? (ix.memberByEmail.get(plan.giver.toLowerCase()) ?? ix.memberById.get(plan.giver)) : undefined;
		const who = m ? memberName(m) : (plan.giver ?? 'A member');
		return { kind: 'me', initials: initials(who), name: who, what: 'at the shift' };
	}
	if (run?.runner) {
		const runner = run.runner_key ? ix.personOf.get(run.runner_key) : undefined;
		return { kind: 'person', initials: initials(run.runner), name: run.runner, what: runner?.home_quadrant ? `runner, ${runner.home_quadrant}` : 'runner' };
	}
	if (filled(b.workbookGiver)) return { kind: 'person', initials: initials(b.workbookGiver), name: b.workbookGiver, what: 'on the workbook' };
	if (plan?.giver_kind === 'runner' && filled(plan.giver)) return { kind: 'person', initials: initials(plan.giver), name: plan.giver, what: 'runner' };
	// The sheets reached them with no giver on record: nobody needs to bring them, so no red "?".
	if (line.sheetsOut > 0) return { kind: 'hand', initials: initials(line.name), name: 'Sheets in hand', what: `${firstName(line.name)} has them` };
	return { kind: 'none', initials: '?', name: 'No runner yet', what: '' };
}

/** G9: who collects at stop 5 or 6. */
function collectorAt(ix: Ix, line: PersonLine, b: LineBooking): GiverChip {
	const r = b.report;
	const found = pickupFor(b, line);
	const run = found?.id && filled(found.runner) ? ix.runById.get(found.id) : undefined;
	if (run?.runner) {
		const runner = run.runner_key ? ix.personOf.get(run.runner_key) : undefined;
		return { kind: 'person', initials: initials(run.runner), name: run.runner, what: runner?.home_quadrant ? `runner, ${runner.home_quadrant}` : 'runner' };
	}
	if (r?.returnHow === 'dropoff' && filled(r.returnWhere)) {
		return { kind: 'place', initials: initials(r.returnWhere), name: r.returnWhere, what: filled(r.spotTaker) ? `drop spot, ${r.spotTaker}` : 'drop spot' };
	}
	if (r?.returnHow === 'handover' && filled(r.handedTo)) return { kind: r.toMember ? 'me' : 'person', initials: initials(r.handedTo), name: r.handedTo, what: r.toMember ? 'at the shift' : 'handed over' };
	const who = b.plan?.collector ?? line.workbookCollector;
	if (filled(who)) return { kind: 'person', initials: initials(who), name: who, what: 'collector' };
	return { kind: 'none', initials: '?', name: 'No runner yet', what: '' };
}

const lowerFirst = (w: string) => w.charAt(0).toLowerCase() + w.slice(1);
const isIsoDay = (s: string | null | undefined): s is string => s != null && /^\d{4}-\d{2}-\d{2}$/.test(s);
const sheetCount = (n: number | null | undefined) => (n ? `, ${n === 1 ? '1 sheet' : `${n} sheets`}` : '');

/** The dropdown's row for stops 1, 3, 5 and 6, to the mockup (M2 to M5). Other stops keep the plain row. */
function peekFor(
	id: StopId | null,
	o: {
		line: PersonLine;
		b: LineBooking | null;
		plan: typeof schema.sheet_plan.$inferSelect | undefined;
		run: typeof schema.sheet_run.$inferSelect | undefined;
		report: typeof schema.shift_report.$inferSelect | undefined;
		res: StopResult;
		giver: GiverChip | null;
		shift: string | null;
		place: string | null;
		waited: string;
		petitionOn: boolean;
		zone: string;
	}
): PeekRow | null {
	const { line, b, plan, run, report, res, waited } = o;
	const late = !!res.late;
	const base = { chip: null, where: null, red: late, owes: false, chipFirst: true };
	if (id === 'signup') {
		const what = line.signedUpAt ? `signed up ${dayShort(todayIn(o.zone, line.signedUpAt))}` : null;
		const wait = waited === 'today' ? null : waited;
		const why = line.isNew && !line.contacted ? (wait ? `Not called, ${wait}` : 'Not called yet') : wait ? `No spot yet, ${wait}` : 'No spot yet';
		return { ...base, what, why };
	}
	if (!b) return null;
	if (id === 'sheets') {
		const own = plan?.giver_kind === 'own';
		const sheets = sheetCount(plan?.sheets ?? run?.sheets);
		const due = plan?.giver_day ?? run?.date ?? null;
		let why: string;
		if (late) why = `Late: due ${dayShort(due ?? b.date)}, not delivered${sheets}`;
		else if (own) why = `Nobody needs to bring them${sheets}`;
		else if (line.sheetsOut > 0) why = `In hand${sheetCount(line.sheetsOut)}`;
		else if (plan?.giver_kind === 'spot' && plan.giver_day) why = `Pickup ${dayShort(plan.giver_day)}${sheets}`;
		else if (plan?.giver_kind === 'member') why = `At the shift${sheets}`;
		else if (run) why = `Drop ${dayShort(run.date)}${sheets}`;
		else why = sheets ? sheets.slice(2) : `Here ${waited}`;
		return { ...base, chip: o.giver, where: o.shift, what: null, why };
	}
	if (id === 'report') {
		// The same test as the row's key: no report, no With circulator, no After done.
		if (!b.report && b.withCirculator === null && !b.afterDone) {
			const out = plan?.sheets ?? (line.sheetsOut > 0 ? line.sheetsOut : null);
			const what = `Shift ${dayShort(b.date)}${o.place ? ` · ${o.place}` : ''}${o.petitionOn ? sheetCount(out) : ''}`;
			return { ...base, owes: true, what, why: waited === 'today' || !waited ? 'No report yet' : `No report, ${waited}` };
		}
		if (!o.petitionOn) return null;
		const how = b.report?.returnHow ?? null;
		const when = b.report?.returnWhen ?? null;
		const sheets = sheetCount(report?.sheets ?? plan?.sheets);
		let way: string;
		if (how === 'pickup') {
			const on = run?.date ?? (isIsoDay(when) ? when : null);
			const text = when && !isIsoDay(when) ? when : null;
			way = `Asked for a pickup${on ? ` ${dayShort(on)}` : ''}${text ? ` ${text}` : ''}`;
		} else way = res.tag.words;
		const gap = res.tag.words;
		const chip = o.giver?.kind === 'none' ? { ...o.giver, name: 'Nobody to pick up yet' } : o.giver;
		return { ...base, chipFirst: false, chip, what: `Reported. ${way}${sheets}`, why: late ? `Late: ${lowerFirst(gap).replace(/ yet$/, '')}${waited && waited !== 'today' ? ` after ${waited}` : ''}` : how === 'pickup' && gap !== chip?.name ? gap : null };
	}
	if (id === 'return') {
		const sheets = sheetCount(report?.sheets ?? run?.sheets ?? plan?.sheets);
		return { ...base, chip: o.giver, what: `${res.tag.words}${sheets}`, why: late && res.late ? `Late: ${lowerFirst(res.late)}` : null };
	}
	return null;
}

/** One key per row, by stop and mode (10.1, 10.4). Mirror has none. Keyed by what the stop is (I1). */
function keyFor(
	id: StopId,
	from: string,
	mode: Mode,
	line: PersonLine,
	b: LineBooking | null,
	plan: typeof schema.sheet_plan.$inferSelect | undefined,
	ix: Ix,
	res: StopResult,
	group: Group,
	today: string
): { key: RowKey | null; peek: boolean; note: string | null; peekLabel?: string } {
	if (!canChange(mode)) return { key: null, peek: false, note: 'Change it in the workbook.' };
	const first = firstName(line.name);
	const moved = appEdits(mode);
	const synced = writesWorkbook(mode);
	const findSpot = job(`Find ${first} a spot`, `/book?person=${q(line.key)}`, from);
	const checkIn = job(`Write ${first}'s check-in`, '/messages', from);
	if (id === 'signup') {
		if (synced && !line.setupOnFile) {
			// The stop's own gap line names a missing phone or email; the key is the same as the People row's.
			const s = setupFormJob({ first, personKey: line.key, formLink: !!group.setup_form_url, hasContact: true });
			return { key: job(s.words, s.href, from), peek: false, note: null };
		}
		return { key: findSpot, peek: false, note: null };
	}
	if (id === 'collected') return { key: findSpot, peek: false, note: null };
	if (!b) return { key: null, peek: false, note: null };
	if (id === 'assigned') {
		// With the petition off, stop 2's next step is the check-in.
		if (!group.petition_on) return { key: checkIn, peek: false, note: null };
		const openRun = (ix.runsOf.get(line.key) ?? []).find((r) => r.kind === 'delivery' && !r.done_at && r.flag !== 'cancelled' && r.flag !== 'replaced' && !r.runner);
		const action = arrangeKey(
			{ bookingKey: b.key, personKey: line.key, name: line.name, has: plan?.has ?? null, sheets: plan?.sheets ?? null, openRun: openRun?.id ?? null } as ArrangeRow,
			mode,
			from
		);
		if (!action) return { key: null, peek: false, note: null };
		const giverKey = plan?.has === 'dropoff' || plan?.has === 'pickup';
		// P3: the list row reads "Plan the drop-off", as the mockup does; G10: the dropdown names who moves the paper.
		const peekLabel = action.label === 'Plan the drop-off' ? 'Choose who drops them off' : undefined;
		if ('href' in action) return { key: job(action.label, action.href, from), peek: giverKey, note: null, peekLabel };
		return { key: { label: action.label, href: null, post: action.post, fields: { ...action.fields, back: from }, job: false, from }, peek: false, note: null };
	}
	if (id === 'sheets') {
		const found = deliveryFor(b, line);
		const run = found?.id ? ix.runById.get(found.id) : undefined;
		// 10.4: Ask and the check-in work in synced too; only the delivery itself is typed in the workbook.
		if (res.late && run?.runner_key) return { key: job(`Ask ${firstName(run.runner)} about it`, `/people/${q(run.runner_key)}/call`, from), peek: false, note: null };
		if (outFor(line.sheetsOut, b.plan?.has, b.plan?.droppedSince ?? false) > 0) return { key: checkIn, peek: false, note: null };
		if (synced) return { key: null, peek: false, note: `When the sheets reach ${first}, type Delivered on on ${first}'s Sheet log row.` };
		if (!moved) return { key: null, peek: false, note: null };
		// S16: a member hands the sheets over at the shift.
		if (plan?.giver_kind === 'member') {
			const m = plan.giver ? (ix.memberByEmail.get(plan.giver.toLowerCase()) ?? ix.memberById.get(plan.giver)) : undefined;
			const fields: Record<string, string> = { personKey: line.key, what: 'dropped-off', date: today, other: m ? memberName(m) : (plan.giver ?? '') };
			if (plan.sheets) fields.sheets = String(plan.sheets);
			return { key: press('Handed over', '/petition/handoff?/save', fields, from), peek: false, note: null };
		}
		if (run && !run.done_at) return { key: press('Delivered', '/petition/sheets?/done', { run: run.id }, from), peek: false, note: null };
		// G15: one press logs the drop-off.
		const fields: Record<string, string> = { personKey: line.key, what: 'dropped-off', date: today };
		if (plan?.sheets) fields.sheets = String(plan.sheets);
		return { key: press(`${first} has them`, '/petition/handoff?/save', fields, from), peek: false, note: null };
	}
	if (id === 'committed') {
		// c69b68e2 (Dom, 2026-12-06): stop 4's next line asks for a person to pick the sheets up, so a volunteer
		// who chose a pickup and has nobody named gets the same key stop 5 has; the pickup is settled before the shift.
		const named = filled(b.plan?.collector) || filled(line.workbookCollector) || filled(pickupFor(b, line)?.runner);
		if (group.petition_on && b.plan?.returnHow === 'pickup' && !named) {
			return { key: job(synced ? 'Name who picks up' : 'Choose who picks up', `/petition/collector?booking=${q(b.key)}`, from), peek: true, note: null };
		}
		return { key: look('See the day', `/schedule?day=${b.date}`, from), peek: false, note: null };
	}
	if (id === 'report') {
		if (!b.report && b.withCirculator === null && !b.afterDone) {
			// 10.1: first the ask, then the report once it was asked.
			if (!b.reportAskedOn) return { key: job('Write the report ask', `/messages?only=${q(`report:${b.key}`)}`, from), peek: false, note: null };
			return { key: job(`Enter ${first}'s report`, `/people/${q(line.key)}/report?booking=${q(b.key)}`, from), peek: false, note: null };
		}
		if (!group.petition_on) return { key: null, peek: false, note: null };
		const how = b.report?.returnHow;
		const collector = `/petition/collector?booking=${q(b.key)}`;
		// The time has its own form on the collector page (homeNumbers does the same).
		if (how !== 'dropoff' && /no time/i.test(res.tag.words)) return { key: job('Add the time', `${collector}&job=time`, from), peek: false, note: null };
		// 10.4: synced names the key as the page does.
		const label = how === 'dropoff' ? 'Choose who receives them' : synced ? 'Name who picks up' : 'Choose who picks up';
		return { key: job(label, collector, from), peek: how !== 'dropoff', note: null };
	}
	if (id === 'return') {
		if (moved) return { key: press('Got them', '/petition/sheets?/received', { bookings: JSON.stringify([b.key]) }, from), peek: false, note: null };
		return { key: null, peek: false, note: `When the signatures reach the campaign, type Collected on on ${first}'s Sheet log row.` };
	}
	return { key: null, peek: false, note: null };
}

/** G7: what a person lacks for their stop's next step. */
function gapsFor(id: StopId | null, p: typeof schema.person.$inferSelect, plan: typeof schema.sheet_plan.$inferSelect | undefined, b: LineBooking | null, synced: boolean, petitionOn: boolean): string[] {
	const reach = !filled(p.phone) && !filled(p.email);
	const home = filled(p.home_address);
	const out: string[] = [];
	if (id === 'signup') {
		if (reach) out.push('No phone or email');
		if (!filled(p.home_quadrant)) out.push('No part of town');
	} else if (id === 'assigned') {
		if (petitionOn && plan?.has === 'dropoff' && !filled(plan.deliver_to) && !home) out.push('No address to deliver to');
		if (reach) out.push('No phone or email');
		if (synced && !p.setup_on_file) out.push('Onboarding form not on file');
	} else if (id === 'return') {
		const pickup = b?.report?.returnHow === 'pickup' || (!b?.report && b?.plan?.returnHow === 'pickup');
		if (pickup && !filled(b?.report?.returnWhere ?? b?.plan?.returnWhere) && !home) out.push('No pickup address');
	}
	return out;
}

/**
 * A booking's signatures as Home's total counts them (decision 5.1): the three
 * stages added, With circulator, In field hands and Validated. A booking with no
 * stage typed yet counts its report's signatures.
 */
export function bookingSignatures(b: Pick<LineBooking, 'withCirculator' | 'inFieldHands' | 'validated' | 'report'> | undefined): number {
	if (!b) return 0;
	const staged = b.withCirculator !== null || b.inFieldHands !== null || b.validated !== null;
	if (staged) return (b.withCirculator ?? 0) + (b.inFieldHands ?? 0) + (b.validated ?? 0);
	return b.report?.signatures ?? 0;
}

/** G2: each stop's own paper. */
function sheetsWords(
	n: number,
	rows: PipelineRow[],
	ctx: { lines: Map<string, PersonLine>; plans: Map<string, typeof schema.sheet_plan.$inferSelect>; back: (r: PipelineRow) => number }
): string | null {
	const lineOfRow = (r: PipelineRow) => ctx.lines.get(r.personKey)!;
	const bookingOf = (r: PipelineRow) => lineOfRow(r).bookings.find((b) => b.key === r.bookingKey);
	const out = rows.reduce((s, r) => s + Math.max(0, lineOfRow(r).sheetsOut), 0);
	const sheets = (s: number) => (s === 1 ? '1 sheet' : `${s} sheets`);
	switch (n) {
		case 1:
			return 'Sheets: none out yet.';
		case 2: {
			const counts = rows.map((r) => (r.bookingKey ? ctx.plans.get(r.bookingKey)?.sheets : null) ?? null);
			const known = counts.filter((c): c is number => c !== null);
			const unknown = counts.length - known.length;
			const head = known.length ? `About ${sheets(known.reduce((s, c) => s + c, 0))} needed for their shifts.` : 'Sheets needed: no counts yet.';
			return unknown && known.length ? `${head} ${unknown} ${unknown === 1 ? 'has' : 'have'} not said how many.` : head;
		}
		case 3: {
			const assigned = rows.reduce((s, r) => s + ((r.bookingKey ? ctx.plans.get(r.bookingKey)?.sheets : null) ?? 0), 0);
			return `${sheets(assigned)} assigned, ${out} already in hand.`;
		}
		case 4:
			return `${sheets(out)} out with volunteers.`;
		case 5: {
			const sigs = rows.reduce((s, r) => s + (bookingOf(r)?.report?.signatures ?? bookingOf(r)?.withCirculator ?? 0), 0);
			return `${sheets(out)} still in the field, ${sigs} signatures reported so far.`;
		}
		case 6: {
			const ways = new Map<string, number>();
			for (const r of rows) {
				const b = bookingOf(r);
				const how = b?.report?.returnHow ?? b?.plan?.returnHow ?? 'pickup';
				const w = how === 'dropoff' ? `drop at the ${b?.report?.returnWhere ?? b?.plan?.returnWhere ?? 'drop spot'}` : how === 'handover' ? 'handover' : 'pickup';
				ways.set(w, (ways.get(w) ?? 0) + 1);
			}
			const parts = [...ways].map(([w, c]) => `${c} ${c === 1 ? w : w === 'pickup' ? 'pickups' : w === 'handover' ? 'handovers' : w.replace(/^drop/, 'drops')}`);
			return parts.length ? `Sheets to collect: ${parts.join(', ')}.` : 'Sheets to collect: none.';
		}
		case 7: {
			const sigs = stackSignatures(rows.map(bookingOf));
			// Sheets counted back in, never the blank sheets planned. Organizers seldom log a receipt,
			// so "0 sheets back" would mislead: the sheets part shows only when some were counted.
			const back = rows.reduce((s, r) => s + ctx.back(r), 0);
			const words = `${sigs} ${sigs === 1 ? 'signature' : 'signatures'} in.`;
			return back > 0 ? `${sheets(back)} back, ${words}` : words;
		}
		default:
			return null;
	}
}

/** Shifts at a priority place (★ then ◆) first, then the soonest shift; with no shift, the longest wait first. */
const byPriority = (x: PipelineRow, y: PipelineRow) =>
	priorityRank(x.priority) - priorityRank(y.priority) ||
	(x.at && y.at ? x.at.getTime() - y.at.getTime() : x.at ? -1 : y.at ? 1 : 0) ||
	(x.since?.getTime() ?? 0) - (y.since?.getTime() ?? 0) ||
	x.name.localeCompare(y.name);

/** M10: stop 1 has no shift, so the longest wait first. */
const byWait = (x: PipelineRow, y: PipelineRow) => (x.since?.getTime() ?? 0) - (y.since?.getTime() ?? 0) || x.name.localeCompare(y.name);

/** M9: stop 3, late handoffs first, then the soonest shift. */
const byLateHandoff = (x: PipelineRow, y: PipelineRow) =>
	Number(!!y.late) - Number(!!x.late) || (x.at && y.at ? x.at.getTime() - y.at.getTime() : x.at ? -1 : y.at ? 1 : 0) || byWait(x, y);

/** Each stop's order and the note above its list that says it, from one table so the two never disagree. */
const SORT: Partial<Record<StopId, { by: (x: PipelineRow, y: PipelineRow) => number; note: string }>> = {
	signup: { by: byWait, note: 'Longest wait first.' },
	sheets: { by: byLateHandoff, note: 'Late handoffs first, then the soonest shift.' }
};
const sortFor = (id: StopId | null) => (id && SORT[id]?.by) || byPriority;
/** The sentence above a stop's list that says how it is sorted. */
export const sortNote = (id: StopId | null) => (id && SORT[id]?.note) || 'Shifts at a priority place (★, then ◆) first, then the soonest shift.';

/**
 * A stop 3 row's badge, late line and check-in (M7, M8): the count with the
 * day the handoff is set for; own sheets on the record with the check-in two
 * days before the shift; and, when the handoff day passed, the reason in red.
 */
function sheetsRow(
	b: LineBooking,
	plan: typeof schema.sheet_plan.$inferSelect | undefined,
	run: typeof schema.sheet_run.$inferSelect | undefined,
	s: typeof schema.shift.$inferSelect | undefined,
	sheetsOut: number,
	late: string | null
): { need: SheetBadge | null; lateLine: string | null; checkIn: string | null } {
	if (plan?.giver_kind === 'own') {
		return { need: ownBadge(Math.max(sheetsOut, plan.sheets ?? 0)), lateLine: null, checkIn: `Check in ${dayShort(addDays(b.date, -2))}.` };
	}
	const day = run?.date ?? plan?.giver_day ?? null;
	const how: Handoff | null =
		plan?.giver_kind === 'member' && s
			? { way: 'handover', when: timeWords(s.start_time, '') }
			: run
				? { way: 'drop', when: dayShort(run.date) }
				: plan?.giver_day
					? { way: plan.giver_kind === 'spot' ? 'pickup' : 'drop', when: dayShort(plan.giver_day) }
					: null;
	return {
		need: handoffBadge(plan?.sheets ?? run?.sheets ?? null, how),
		// The stop's only late rule is a handoff day passed (LATE.deliveredLateDays), so a late row has its day.
		lateLine: late && day ? `Late: due ${dayShort(day)}, not marked delivered.` : null,
		checkIn: null
	};
}

/**
 * A row key with another way back (W7): the Pipeline's own view (scope, fix,
 * all) and the row, so the save returns to where the organizer was. A plain
 * link that carries no `from` stays as it is.
 */
export function keyFrom(key: RowKey | null, from: string): RowKey | null {
	if (!key) return key;
	const old = `from=${q(key.from)}`;
	const href = key.href?.includes(old) ? key.href.replace(old, `from=${q(from)}`) : key.href;
	const fields = { ...key.fields };
	if ('from' in fields) fields.from = from;
	if ('back' in fields) fields.back = from;
	return { ...key, href, fields, from };
}

/** The Pipeline (10.1): every stop with its people, paper, gaps and keys. */
export async function pipeline(db: Db, group: Group, now: Date, scope: Scope): Promise<Pipeline> {
	const a = await readAll(db, group, now);
	const pl = build(a, group, now, scope);
	// G18: the row's own run's recommendations, from the rows already read.
	const pre = { suggestions: a.suggestions, people: new Map(a.people.map((p) => [p.source_key, p])), runs: a.runs };
	const rows = [...[...pl.people.values()].flat(), ...pl.alsoAt2].filter((r) => r.runId);
	for (const r of rows) r.recommends = (await recommendedFor(db, group.id, r.runId!, pre))[0]?.words ?? null;
	return pl;
}

function build(a: All, group: Group, now: Date, scope: Scope): Pipeline {
	const today = todayIn(group.time_zone, now);
	const ix = indexes(a, group);
	const synced = writesWorkbook(group.mode);
	const stops = stopsFor(group.petition_on);
	const people = new Map<number, PipelineRow[]>(stops.map((s) => [s.n, []]));
	const alsoAt2: PipelineRow[] = [];
	const lines = new Map<string, PersonLine>();
	const bookingRow = new Map(a.bookings.map((b) => [b.source_key, b]));
	const windowStart = new Date(now.getTime() - LATE.signupWindowDays * DAY);

	const rowFor = (n: number, line: PersonLine, p: typeof schema.person.$inferSelect, res: StopResult, bookingKey: string | null): PipelineRow => {
		const from = `/pipeline?stop=${n}`;
		const b = bookingKey ? (line.bookings.find((x) => x.key === bookingKey) ?? null) : null;
		const raw = bookingKey ? bookingRow.get(bookingKey) : undefined;
		const plan = bookingKey ? ix.planOf.get(bookingKey) : undefined;
		const s = raw ? ix.shiftOf.get(raw.shift_key) : undefined;
		const place = s ? (ix.placeName.get(s.place_key ?? s.event_key ?? '') ?? null) : null;
		const priority = s ? priorityOfSpot(ix.prioritySource, place, s.date) : null;
		const star = priority !== null;
		const id = stopId(n, group.petition_on);
		const k = id ? keyFor(id, from, group.mode, line, b, plan, ix, res, group, today) : { key: null, peek: false, note: null };
		// G9: own sheets have no giver chip and no steps; the green tag and badge say it.
		const own = id === 'sheets' && plan?.giver_kind === 'own';
		const giver = !b || own ? null : id === 'sheets' ? giverAt3(ix, line, b, plan) : id === 'return' || (id === 'report' && group.petition_on && b.report) ? collectorAt(ix, line, b) : null;
		// The row's own run, by the bounds `stopOf` reads (I2).
		const ownRun = !b ? null : id === 'sheets' ? deliveryFor(b, line) : id === 'report' || id === 'return' ? pickupFor(b, line) : null;
		const run = ownRun?.id ? ix.runById.get(ownRun.id) : undefined;
		const waiting = id === 'assigned' ? (ix.runsOf.get(line.key) ?? []).find((r) => r.kind === 'delivery' && !r.done_at && !r.runner && r.flag !== 'cancelled' && r.flag !== 'replaced') : undefined;
		const onTheWay = id === 'sheets' && (!!run?.runner_knows || (plan?.giver_kind === 'spot' && !!plan.giver_day));
		const inHand = id === 'sheets' && !!b && outFor(line.sheetsOut, b.plan?.has, b.plan?.droppedSince ?? false) > 0;
		const line3 = id === 'sheets' && b ? sheetsRow(b, plan, run, s, line.sheetsOut, res.late) : null;
		return {
			stop: n,
			personKey: line.key,
			bookingKey,
			name: line.name,
			href: `/people/${q(line.key)}`,
			shift: s ? `${dayShort(s.date)} · ${place ?? 'Somewhere'}` : null,
			shiftAt: s ? `${dayShort(s.date)}, ${timeWords(s.start_time, '')} · ${place ?? 'Somewhere'}` : null,
			place,
			star,
			priority,
			at: b?.start ?? null,
			tag: own ? { words: 'Has their own sheets', tone: 'ready' } : res.tag,
			told: id === 'assigned' && group.petition_on ? toldWords(ix, line.name, line.key, plan, group.time_zone) : null,
			since: res.since,
			waited: waitedWords(res.since, now, group.time_zone),
			late: res.late,
			lateLine: line3?.lateLine ?? null,
			gaps: gapsFor(id, p, plan, b, synced, group.petition_on),
			giver,
			steps:
				id === 'sheets' && !own
					? [
							{ label: 'Assigned', done: true },
							{ label: 'On the way', done: onTheWay || inHand },
							{ label: 'In hand', done: inHand }
						]
					: null,
			setAside: id === 'sheets' && plan?.giver_kind === 'spot' && plan.giver_day ? `Set aside at the desk ${dayWords(plan.giver_day).split(' ')[0]}` : null,
			recommends: null,
			runId: run?.id ?? waiting?.id ?? null,
			own,
			checkIn: line3?.checkIn ?? null,
			need: id === 'assigned' && group.petition_on ? needBadge(plan?.has ?? null, plan?.sheets ?? null) : (line3?.need ?? null),
			key: k.key,
			peekKey: k.peek,
			peekLabel: k.peekLabel ?? null,
			dropTo: id === 'assigned' && group.petition_on ? dropToWords(plan, s?.date ?? null) : null,
			peek: peekFor(id, {
				line,
				b,
				plan,
				run,
				report: bookingKey ? ix.reportOf.get(bookingKey) : undefined,
				res,
				giver,
				shift: s ? `${dayShort(s.date)} · ${place ?? 'Somewhere'}` : null,
				place,
				waited: waitedWords(res.since, now, group.time_zone),
				petitionOn: group.petition_on,
				zone: group.time_zone
			}),
			note: k.note
		};
	};

	for (const p of a.people) {
		if (p.archived) continue;
		const line = lineOf(a, ix, group, p);
		const res = stopOf(line, today, now);
		if (res.stop === null) continue;
		lines.set(p.source_key, line);
		if (res.stop === 1 && scope === 'week' && !(line.signedUpAt && line.signedUpAt >= windowStart)) continue;
		people.get(res.stop)?.push(rowFor(res.stop, line, p, res, res.bookingKey));
		if (res.alsoNeedsSheets) {
			const late = res.alsoNeedsSheets.late ? 'Shift soon, no sheets' : null;
			const fold: StopResult = {
				...res,
				stop: 2,
				late,
				since: line.bookings.find((b) => b.key === res.alsoNeedsSheets!.bookingKey)?.plan?.answeredAt ?? null,
				tag: late ? { words: late, tone: 'act' } : { words: 'No sheets assigned', tone: 'ask' }
			};
			alsoAt2.push(rowFor(2, line, p, fold, res.alsoNeedsSheets.bookingKey));
		}
	}
	for (const [n, rows] of people) rows.sort(sortFor(stopId(n, group.petition_on)));
	alsoAt2.sort(byPriority);

	const plans = ix.planOf;
	/** Sheets counted back for a row: the pickup's count, else the report's. */
	const backOf = (r: PipelineRow) => {
		const line = lines.get(r.personKey);
		const b = line?.bookings.find((x) => x.key === r.bookingKey);
		const pick = b && line ? pickupFor(b, line) : null;
		const run = pick?.id ? ix.runById.get(pick.id) : undefined;
		return run?.taken ?? (r.bookingKey ? ix.reportOf.get(r.bookingKey)?.sheets : null) ?? 0;
	};
	const out: PipelineStop[] = stops.map((s) => {
		const rows = people.get(s.n) ?? [];
		const foldLate = s.n === 2 ? alsoAt2.filter((r) => r.late).length : 0;
		return {
			n: s.n,
			name: s.name,
			next: s.next,
			count: rows.length,
			late: rows.filter((r) => r.late).length + foldLate,
			lateWhy: lateReasons([...rows.map((r) => r.late), ...(s.n === 2 ? alsoAt2.map((r) => r.late) : [])]),
			sheets: group.petition_on ? sheetsWords(s.n, rows, { lines, plans, back: backOf }) : null,
			fix: fixWords(s.n, rows, group.petition_on),
			split: group.petition_on && stopId(s.n, true) === 'report' ? splitWords(rows) : null,
			longest: peekRows(rows)
		};
	});
	const last = stops[stops.length - 1].n;
	return {
		total: out.reduce((s, x) => s + x.count, 0),
		late: out.reduce((s, x) => s + x.late, 0),
		stops: out,
		people,
		alsoAt2,
		loop: people.get(last)?.length ?? 0
	};
}

/**
 * The people late anywhere on the line, each once (PF24): a red stop row or a
 * red fold row (S17). The Today panel's foot line. Every sign-up counts, so an
 * old one nobody called is never dropped from the count (I5).
 */
export async function pipelineLate(db: Db, group: Group, now: Date): Promise<number> {
	return lateOf(await pipeline(db, group, now, 'everyone'));
}

function lateOf(pl: Pipeline): number {
	const late = new Set<string>();
	for (const rows of pl.people.values()) for (const r of rows) if (r.late) late.add(r.personKey);
	for (const r of pl.alsoAt2) if (r.late) late.add(r.personKey);
	return late.size;
}

/** The default open stop: the one with the most waiting too long, else 2 (10.1). */
export function defaultStop(stops: PipelineStop[]): number {
	const worst = [...stops].sort((x, y) => y.late - x.late || x.n - y.n)[0];
	return worst && worst.late > 0 ? worst.n : 2;
}

/** Where one person stands, for the marker on People, the person page and the schedule (Task 15). */
export type PersonStop = {
	n: number;
	name: string;
	next: string;
	tag: { words: string; tone: Tone };
	/** P8: the key that fixes a missing drop-off or pickup from a list ("Plan it"), its job without a `from`. */
	fix: { label: string; href: string } | null;
};

/** P8: a row whose key plans the run that is missing gets "Plan it" on other lists. */
function fixOf(key: RowKey | null): PersonStop['fix'] {
	if (!key?.href || !key.job) return null;
	const url = new URL(key.href, 'http://x');
	if (!/^\/petition\/(plan|collector)$/.test(url.pathname)) return null;
	url.searchParams.delete('from');
	return { label: 'Plan it', href: url.pathname + url.search };
}

/** Each person's stop on the whole line (scope Everyone), keyed by person, with the stops. */
export async function personStops(db: Db, group: Group, now: Date): Promise<{ stops: PipelineStop[]; of: Map<string, PersonStop> }> {
	return stopsOf(await pipeline(db, group, now, 'everyone'));
}

/** The Schedule's two marks from one read (I6): each person's stop, and Today's late count. */
export async function scheduleMarks(db: Db, group: Group, now: Date): Promise<{ late: number; of: Map<string, PersonStop> }> {
	const pl = await pipeline(db, group, now, 'everyone');
	return { late: lateOf(pl), of: stopsOf(pl).of };
}

function stopsOf(pl: Pipeline): { stops: PipelineStop[]; of: Map<string, PersonStop> } {
	const of = new Map<string, PersonStop>();
	for (const s of pl.stops)
		for (const r of pl.people.get(s.n) ?? []) if (!of.has(r.personKey)) of.set(r.personKey, { n: s.n, name: s.name, next: s.next, tag: r.tag, fix: fixOf(r.key) });
	return { stops: pl.stops, of };
}

/** The stop one person is at now, or null (archived, or no stop). */
export async function stopNow(db: Db, group: Group, personKey: string, now = new Date()): Promise<number | null> {
	// Only this person's rows: the stop before a save costs one small read.
	const pl = build(await readAll(db, group, now, personKey), group, now, 'everyone');
	return [...pl.people].find(([, rows]) => rows.some((r) => r.personKey === personKey))?.[0] ?? null;
}

/** What the people at a stop wait for, for "Next stop: 14 waiting for a check-in." */
const WAITING: Record<number, string> = { 1: 'a spot', 2: 'someone to give them sheets', 3: 'a check-in', 4: 'their report', 5: 'a pickup plan', 6: 'the sheets to come back', 7: 'another booking' };
const WAITING_NO_PETITION: Record<number, string> = { 1: 'a spot', 2: 'a check-in', 3: 'their report', 4: 'their report', 5: 'another booking' };
/** Why a person did not move on: what their stop still lacks. */
const STILL: Record<number, string> = { 1: 'no spot yet', 2: 'no runner yet', 3: 'no check-in yet', 4: 'no report yet', 5: 'no pickup planned yet', 6: 'the sheets are not back yet', 7: 'not booked again yet' };
const STILL_NO_PETITION: Record<number, string> = { 1: 'no spot yet', 2: 'no check-in yet', 3: 'no report yet', 4: 'no report yet', 5: 'not booked again yet' };

export type StopMove = { n: number; name: string; words: string; href: string };

/**
 * After a save: where the person went on the line (Task 15). `before` is their
 * stop read before the save. A move names the new stop and how many wait
 * there; no move says where they still are and why. Null when they are on no
 * stop now. The toast shows it with "Go to <n>".
 */
export async function stopMove(db: Db, group: Group, personKey: string, before: number | null, now = new Date(), bookingKey: string | null = null): Promise<StopMove | null> {
	const pl = await pipeline(db, group, now, 'everyone');
	const at = pl.stops.find((s) => (pl.people.get(s.n) ?? []).some((r) => r.personKey === personKey));
	if (!at) return null;
	const row = (pl.people.get(at.n) ?? []).find((r) => r.personKey === personKey)!;
	const first = firstName(row.name);
	const waiting = (group.petition_on ? WAITING : WAITING_NO_PETITION)[at.n];
	// At stop 5 the reason is the row's own ("not asked yet", "nobody to pick up yet"): one shift's report can be
	// in while another shift keeps the person there (Dom, 2026-12-06). Elsewhere the stop's words (10.5).
	const own = group.petition_on && at.n === 5 && row.tag.words ? row.tag.words[0].toLowerCase() + row.tag.words.slice(1) : null;
	// B1: a job on one shift, while another shift holds the person at this stop, names that shift and why.
	const other = bookingKey && row.bookingKey && row.bookingKey !== bookingKey;
	const why = own ?? (row.late ?? row.tag.words).toLowerCase();
	const words =
		before !== at.n
			? `${first} moved to ${at.n} ${at.name}. Next stop: ${at.count} waiting for ${waiting}.`
			: other
				? `Saved for this shift. ${first} is still at ${at.n} ${at.name} for ${row.shift ?? 'another shift'}: ${why}.`
				: `${first} is still at ${at.n} ${at.name}: ${own ?? (group.petition_on ? STILL : STILL_NO_PETITION)[at.n]}.`;
	return { n: at.n, name: at.name, words, href: `/pipeline?stop=${at.n}` };
}

/** The job screens and the stop each one moves people to (Task 15), with the petition on and off. */
const JOB_STOP = {
	call: { on: 2, off: 2 },
	messages: { on: 4, off: 3 },
	sheets: { on: 3, off: null },
	after: { on: 6, off: 5 }
} as const;
export type JobScreen = keyof typeof JOB_STOP;

/**
 * The job behind one message on `/messages?only=<about>` (D8): a report ask
 * moves people as the report does, a sheets ask or the Onboarding form as the
 * sheets screen does. Any other message, or the whole page, is `messages`.
 */
export function messageJob(only: string | null): JobScreen {
	const kind = (only ?? '').split(':')[0];
	if (kind === 'report') return 'after';
	if (kind === 'sheets' || kind === 'setup') return 'sheets';
	return 'messages';
}

/** The "Next in the pipeline" line at the foot of a job screen: the stop, and how many are there. */
export async function nextStopFor(db: Db, group: Group, job: JobScreen, now = new Date()): Promise<{ n: number; name: string; count: number; href: string } | null> {
	const n = JOB_STOP[job][group.petition_on ? 'on' : 'off'];
	if (n === null) return null;
	const s = (await pipeline(db, group, now, 'week')).stops.find((x) => x.n === n);
	return s ? { n: s.n, name: s.name, count: s.count, href: `/pipeline?stop=${s.n}` } : null;
}

/** The person a booking belongs to, for a save that names one booking (Task 15, I10). */
export async function bookingPerson(db: Db, orgId: string, bookingKey: string): Promise<string | null> {
	if (!bookingKey) return null;
	const [b] = await forOrg(db, orgId).select(schema.booking, eq(schema.booking.source_key, bookingKey));
	return b?.person_key ?? null;
}


/** The person a need is about: its own `person`, else from its keys: a /people/<key> link, a person= address, or a person field (10.3). */
export function needPerson(item: NeedItem): string | null {
	// B6: an item that names its person wins; its first link may be the runner's.
	if (item.person) return item.person;
	const hrefs = [item.details?.href, ...item.actions.map((a) => ('href' in a ? a.href : undefined))].filter((h): h is string => !!h);
	for (const h of hrefs) {
		const u = new URL(h, 'http://x.invalid');
		const m = u.pathname.match(/^\/people\/([^/]+)/);
		if (m && !['new', 'call', 'ask-free'].includes(m[1])) return decodeURIComponent(m[1]);
		const p = u.searchParams.get('person');
		if (p) return p;
	}
	for (const a of item.actions) if ('fields' in a && a.fields.person) return a.fields.person;
	return null;
}
