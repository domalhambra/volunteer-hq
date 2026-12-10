import { and, eq, gte, inArray, isNull } from 'drizzle-orm';
import { SCHEDULED_HEADER } from '../../workbook/shape';
import { randomUUID } from 'node:crypto';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { HOLDS_SPOT, type SheetHas } from '../db/schema';
import { addDays, dateWords, daysBetween, shortDateWords, shortName, todayIn, weekday, weekdayWords, zonedInstant } from '../../schedule/dates';
import type { NeedAction, NeedItem } from '../../schedule/needs';
import { isBlankPickup, isLiveRun, isSignedPickup, signaturesOf } from '../../schedule/custody';
import { shiftsBetween } from './schedule';
import { droppedSince, isDrop, isPick, ownRows, sheetsOutFrom } from '../../schedule/handoffs';
import { LATE } from '../../schedule/custody';
import { bookingSheets } from '../../schedule/bookingSheets';
import { returnLine, sheetsGaps, type Tone } from '../../schedule/sheets';
import { workbookGivers } from '../sync/sheetLog';
import { knownCell, SHEET_LOG_TAB } from '../sync/outbox';
import { inGroup, insertTracked, newBatch, updateTracked } from './history';
import { revokeRunnerTokens } from './tokens';
import { appEdits, canChange, keepsReading, writesWorkbook, type Mode } from './mode';
import { groupSettings, sheetLogCounts } from './homeNumbers';
import { bestHandoffs, reportedByStack } from '../../schedule/signatureCount';
import { bookingsWithDays, notComeDue, replaceFlagged } from './runFlags';
import { sheetsBack } from './sheetCounts';
import { pickupLink } from './pickupLink';

type Group = typeof schema.org.$inferSelect;

/** What a run with no runner reads as, while it waits for one (C4). */
export const NO_RUNNER = 'No runner yet';

/** A planned run as the petition screens show it: `open` while it waits for a runner. */
/** A run still to do: not done, and not called off or replaced (S11). */
export const openRun = (run: { done_at: Date | null; flag: string | null }) => !run.done_at && isLiveRun(run);
const runShown = (run: typeof schema.sheet_run.$inferSelect) => ({ id: run.id, date: run.date, runner: run.runner ?? NO_RUNNER, open: !run.runner });

/** The six handoff kinds and the words each writes in What happened: the workbook's own dropdown words. */
export const HANDOFF_KINDS = {
	'dropped-off': 'Blank sheets delivered',
	'picked-up': 'Filled sheets picked up',
	'dropped-at-office': 'Filled sheets dropped off',
	'left-at-drop-spot': 'Sheets left at a drop spot',
	'turned-in': 'Turned in to campaign',
	/** App only: the Sheet log's dropdown has no such word, so the sync writer never offers it. */
	'passed-on': 'Sheets passed to someone else',
	/** App only: a runner's Done on a pickup. A record only: the signatures are not turned in until the keeper has them (C1, PF12). */
	'with-runner': 'Signed sheets with runner',
	/** App only: sheets from a runner's stock for the runner's own shift (C3). */
	'own-from-stock': 'Own shift, from stock'
} as const;
export type HandoffKind = keyof typeof HANDOFF_KINDS;

/** The Petition Keeper's receipt (C2): the sheets come back and their signatures count as turned in (PF12). */
export const TURNED_IN = 'Filled sheets turned in';

/**
 * Signatures in hand on a date: validated in checks dated on or before it, plus
 * turned in by handoffs on or before it less checked on or before it, never below zero.
 */
export function inHandOn(
	batches: { date: string; checked: number; good: number }[],
	handoffs: { date: string; what_happened: string | null; signatures: number | null }[],
	date: string
): number {
	const b = batches.filter((x) => x.date <= date);
	const checked = b.reduce((n, x) => n + x.checked, 0);
	const validated = b.reduce((n, x) => n + x.good, 0);
	const turnedIn = handoffs.filter((h) => h.date <= date && isPick(h.what_happened)).reduce((n, h) => n + (h.signatures ?? 0), 0);
	return validated + Math.max(0, turnedIn - checked);
}

export type Holder = {
	key: string;
	name: string;
	short: string;
	address: string | null;
	area: string | null;
	zip: string | null;
	sheetsOut: number;
	/** The last drop-off: who handed the sheets over, and when. */
	delivered: { by: string | null; date: string } | null;
	/** What has come back from this volunteer so far. */
	back: { sheets: number; signatures: number };
	since: string | null;
	daysHeld: number | null;
	estimate: number | null;
	estimateAsOf: string | null;
	pickup: { id: string; date: string; runner: string; open: boolean } | null;
	nextPickup: string | null;
};

/**
 * A booking in the next `LATE.arrangeDays` days whose sheets nobody is getting
 * the volunteer yet (stop 2, 8.3): pencilled included (S17), soonest first.
 */
export type ArrangeRow = {
	bookingKey: string;
	personKey: string;
	name: string;
	/** "Monday at Example Market". */
	shift: string;
	/** The shift's start, for nearest first. */
	at: Date;
	/** The sheets answer, null with none. */
	has: SheetHas | null;
	/** The count the volunteer gave. */
	sheets: number | null;
	/** The person's delivery run still waiting for a runner (C4), for "Plan the drop-off". */
	openRun: string | null;
	tag: { words: string; tone: Tone };
	/** The way back, or null: "No return plan yet" in amber, never a block (S2). */
	returnLine: string | null;
	/** What the record lacks before a delivery is planned (S2); only for a drop-off. */
	gaps: string[];
	/** The shift is within `LATE.sheetsSoonDays`: the row is red. */
	late: boolean;
	/** Synced: "Rowan Example, Dec 7", the Circulator and day of the app's write on the Sheet log (G24). */
	wrote: string | null;
};

const filledText = (v: string | null | undefined) => (v ?? '').trim() !== '';
/** The first word of a name, else the short name. */
export const firstName = (name: string | null | undefined) => (name ?? '').trim().split(/\s+/)[0] || shortName(name);
const homeOf = (p: { home_address: string | null; unit: string | null } | undefined) =>
	[p?.home_address, p?.unit].filter(filledText).join(', ') || null;

/** S2: one gap from `sheetsGaps`, as the words that name it for a person. */
function gapWords(gap: string, first: string): string {
	if (gap === 'No sheet count.') return `${first} has no sheet count`;
	if (gap === 'No address to deliver to.') return `${first} has no address on file`;
	if (gap === 'No phone or email.') return `${first} has no phone or email on file`;
	return `${first}'s Onboarding form is not on file`;
}

/** "Not yet: Rowan has no address on file. Add it, or ask Rowan." */
export const notYet = (gap: string, first: string) => `Not yet: ${gapWords(gap, first)}. Add it, or ask ${first}.`;

/**
 * The key that moves a row to stop 3 (5.4), for `from` to come back to. None
 * in mirror. "Yes, Avery has 20" posts to the giver page's `own` action.
 */
export function arrangeKey(r: ArrangeRow, mode: Mode, from: string): NeedAction | null {
	if (!canChange(mode)) return null;
	const first = firstName(r.name);
	const q = encodeURIComponent;
	const back = `from=${q(from)}`;
	const giver = (label: string) => ({ label, href: `/petition/giver?booking=${q(r.bookingKey)}&${back}` });
	if (r.has === 'print') {
		// Printing their own needs no count (5.4).
		return { label: `Yes, ${first} prints their own`, post: '/petition/giver?/own', fields: { person: r.personKey, count: r.sheets !== null && r.sheets > 0 ? String(r.sheets) : '', from } };
	}
	if (r.has === 'have') {
		// Sheets they have need a count: with none, the organizer answers for them first.
		if (r.sheets === null || r.sheets < 1) return answerFor(r, from);
		return { label: `Yes, ${first} has ${r.sheets}`, post: '/petition/giver?/own', fields: { person: r.personKey, count: String(r.sheets), from } };
	}
	if (r.has === 'pickup') return giver(appEdits(mode) ? `Choose who hands ${first} the sheets` : `Sheets are ready for ${first}`);
	if (r.has === 'dropoff') {
		if (!appEdits(mode)) return giver('Sheets are assigned');
		// `fill=` is the open run (PF13); `run=` stays the words for the runner.
		return {
			label: 'Plan the drop-off',
			href: r.openRun ? `/petition/plan?fill=${q(r.openRun)}` : `/petition/plan?kind=delivery&person=${q(r.personKey)}`
		};
	}
	return { label: `Ask ${first} about sheets`, href: `/messages?only=${q(`sheets:${r.bookingKey}`)}&${back}` };
}

/** "Answer for Robin": the sheets question as a job page (8.2). */
export const answerFor = (r: Pick<ArrangeRow, 'bookingKey' | 'personKey' | 'name'>, from: string): NeedAction => ({
	label: `Answer for ${firstName(r.name)}`,
	href: `/people/${encodeURIComponent(r.personKey)}/sheets?booking=${encodeURIComponent(r.bookingKey)}&from=${encodeURIComponent(from)}`
});

/**
 * S2: a person who holds sheets while the record lacks a way to reach them:
 * "Gave sheets with no address on file", or null. The handoff was saved; the
 * record shows the gap in red on the person page.
 */
export async function gaveWithGap(db: Db, orgId: string, personKey: string): Promise<string | null> {
	const scoped = forOrg(db, orgId);
	const [p] = await scoped.select(schema.person, eq(schema.person.source_key, personKey));
	if (!p) return null;
	const out = sheetsOutFrom(await scoped.select(schema.handoff, eq(schema.handoff.person_key, personKey)));
	if (out <= 0) return null;
	if (!homeOf(p)) return 'Gave sheets with no address on file';
	if (!filledText(p.phone) && !filledText(p.email)) return 'Gave sheets with no phone or email on file';
	return null;
}

/**
 * Stop 2 for the window ahead (8.3): each booking holding a spot on a shift
 * that has not started, in the next `LATE.arrangeDays` days, whose sheets are
 * not assigned (`bookingSheets`, the rule the tags use). Soonest first.
 */
async function arrangeRows(
	db: Db,
	group: Group,
	now: Date,
	today: string,
	r: {
		ahead: Awaited<ReturnType<typeof shiftsBetween>>;
		plans: (typeof schema.sheet_plan.$inferSelect)[];
		handoffs: (typeof schema.handoff.$inferSelect)[];
		runs: (typeof schema.sheet_run.$inferSelect)[];
		personOf: Map<string, typeof schema.person.$inferSelect>;
	}
): Promise<ArrangeRow[]> {
	const last = addDays(today, LATE.arrangeDays);
	const shifts = r.ahead.filter((s) => s.date <= last && zonedInstant(s.date, s.start, group.time_zone) > now);
	if (!shifts.some((s) => s.people.length > 0)) return [];
	// The workbook names a giver only in a group that still reads it (S14).
	const reads = keepsReading(group.mode);
	const givers = reads ? await workbookGivers(db, group.id) : new Map<string, string>();
	const synced = writesWorkbook(group.mode);
	const rows: ArrangeRow[] = [];
	for (const s of shifts) {
		for (const p of s.people) {
			const plan = r.plans.find((x) => x.booking_key === p.bookingKey) ?? null;
			const person = r.personOf.get(p.personKey);
			const theirRuns = r.runs.filter((x) => x.person_key === p.personKey);
			// The rule the schedule's tags use, so the two never disagree.
			const { assigned, tag, deliverTo } = bookingSheets({
				plan,
				runs: theirRuns,
				sheetsOut: sheetsOutFrom(r.handoffs.filter((h) => h.person_key === p.personKey)),
				droppedSince: !!plan && droppedSince(r.handoffs.filter((h) => h.person_key === p.personKey), todayIn(group.time_zone, plan.answered_at)),
				workbookGiver: givers.get(p.bookingKey) ?? null,
				readsWorkbook: reads,
				setupOnFile: synced ? !!person?.setup_on_file : null,
				home: homeOf(person),
				shiftDate: s.date,
				today
			});
			if (assigned) continue;
			rows.push({
				bookingKey: p.bookingKey,
				personKey: p.personKey,
				name: person?.name ?? p.name,
				shift: `${weekdayWords(s.date)} at ${s.where.name}`,
				at: zonedInstant(s.date, s.start, group.time_zone),
				has: plan?.has ?? null,
				sheets: plan?.sheets ?? null,
				openRun: theirRuns.find((x) => x.kind === 'delivery' && openRun(x) && !x.runner)?.id ?? null,
				tag,
				returnLine: plan ? returnLine(plan.return_how, plan.return_where) : null,
				gaps:
					plan?.has === 'dropoff'
						? sheetsGaps({ sheets: plan.sheets, deliverTo, phone: person?.phone ?? null, email: person?.email ?? null, setupOnFile: person?.setup_on_file ?? null, synced })
						: [],
				late: daysBetween(today, s.date) <= LATE.sheetsSoonDays,
				wrote: synced && plan?.stack_id ? await appWrote(db, group, plan.stack_id) : null
			});
		}
	}
	return rows.sort((a, b) => a.at.getTime() - b.at.getTime() || a.name.localeCompare(b.name));
}

/** G24: the Circulator and day of the app's newest write on a stack's Sheet log row, "Rowan Example, Dec 7", or null. */
export async function appWrote(db: Db, group: Group, stackId: string): Promise<string | null> {
	return (await appWroteAll(db, group, [stackId])).get(stackId) ?? null;
}

/** `appWrote` for several stacks in one read of the outbox: stack id to its words or null. */
export async function appWroteAll(db: Db, group: Group, stackIds: string[]): Promise<Map<string, string | null>> {
	const out = new Map<string, string | null>();
	const ids = [...new Set(stackIds)];
	if (ids.length === 0) return out;
	const sw = schema.sheet_write;
	const all = await forOrg(db, group.id).select(
		sw,
		and(eq(sw.tab, SHEET_LOG_TAB), inArray(sw.record_key, ids.map((id) => `stack:${id}`)), isNull(sw.held_at), isNull(sw.given_up_at))
	);
	for (const id of ids) {
		const mine = all.filter((x) => x.record_key === `stack:${id}`).sort((a, b) => b.created_at.getTime() - a.created_at.getTime());
		const w = mine[0];
		if (!w) {
			out.set(id, null);
			continue;
		}
		const circulator = mine.map((x) => x.cells.Circulator).find(filledText) ?? (await knownCell(db, group.id, SHEET_LOG_TAB, w.sheet_id, 'Circulator'));
		out.set(id, filledText(circulator) ? `${circulator.trim()}, ${shortDateWords(todayIn(group.time_zone, w.written_at ?? w.created_at))}` : null);
	}
	return out;
}

/** Everything the petition screens read, in one pass. */
export async function petitionState(db: Db, group: Group, now: Date) {
	const today = todayIn(group.time_zone, now);
	const scoped = forOrg(db, group.id);
	const [goalRows, batches, loggedHandoffs, requests, runs, bookingRows, people, reports, plans] = await Promise.all([
		scoped.select(schema.goal),
		scoped.select(schema.signature_batch),
		scoped.select(schema.handoff),
		scoped.select(schema.sheet_request),
		scoped.select(schema.sheet_run),
		scoped.select(schema.booking),
		scoped.select(schema.person),
		scoped.select(schema.shift_report),
		scoped.select(schema.sheet_plan)
	]);
	// Each stack's pickup carries its most validated count (L-18): verified, else counted, else reported,
	// so what came back counts each stack once. Reported is the read's Reported on shifts, else the stack's shifts.
	const reported = reportedByStack(bookingRows);
	for (const [id, c] of (keepsReading(group.mode) ? await sheetLogCounts(db, group.id) : null) ?? []) if (c.reported !== null) reported.set(id, c.reported);
	const handoffs = bestHandoffs(loggedHandoffs, requests, reported);
	// R7: a booking's count is its own cell, else its report's (a synced read blanks the booking's).
	const reportOf = new Map(reports.map((r) => [r.booking_key, r]));
	const bookings = bookingRows.map((b) => ({ ...b, signatures: signaturesOf(b, reportOf.get(b.source_key) ?? null) }));
	const personOf = new Map(people.map((p) => [p.source_key, p]));
	const goal = goalRows[0] ?? null;
	// Days a stack can be out before it needs you: Home's setting while the workbook is read, else the app's (10 by default).
	const { overdueDays } = await groupSettings(db, group);
	const checked = batches.reduce((n, b) => n + b.checked, 0);
	const validated = batches.reduce((n, b) => n + b.good, 0);
	const turnedIn = handoffs.filter((h) => isPick(h.what_happened)).reduce((n, h) => n + (h.signatures ?? 0), 0);
	// Rows dated after today are not in hand yet, the same rule the chart uses.
	const inHand = inHandOn(batches, handoffs, today);
	const estimate = requests.reduce((n, r) => n + (r.signatures_on_hand ?? 0), 0);
	const collected = bookings.reduce((n, b) => n + (b.signatures ?? 0), 0);

	// Pace: what came in over the last 14 days, against what the goal still needs.
	const recent =
		handoffs.filter((h) => isPick(h.what_happened) && h.date >= addDays(today, -14)).reduce((n, h) => n + (h.signatures ?? 0), 0) / 14;
	// The true days left: zero on the due date, negative after it. The division never uses less than one.
	const daysLeft = goal?.by_date ? daysBetween(today, goal.by_date) : null;
	const needed = goal && daysLeft !== null ? Math.max(0, goal.signatures - inHand) / Math.max(1, daysLeft) : null;

	// Signatures per volunteer per shift, by place: from shifts with a count.
	const counted = bookings.filter((b) => b.signatures !== null);
	const shifts = counted.length
		? await scoped.select(schema.shift, inArray(schema.shift.source_key, [...new Set(counted.map((b) => b.shift_key))]))
		: [];
	// One read covers the week ahead and the window for sheets to distribute.
	const ahead = await shiftsBetween(db, group.id, today, addDays(today, Math.max(6, LATE.arrangeDays)), { seesPrivate: true }, group.time_zone, now);
	const week = ahead.filter((s) => s.date <= addDays(today, 6));
	const nameOfPlace = new Map(week.map((s) => [s.where.key, s.where.name]));
	const placeRows = await scoped.select(schema.place);
	const events = await scoped.select(schema.event);
	for (const p of placeRows) nameOfPlace.set(p.source_key, p.name);
	for (const e of events) nameOfPlace.set(e.source_key, e.event ?? 'Event');
	const byPlace = new Map<string, { total: number; n: number }>();
	for (const b of counted) {
		const s = shifts.find((x) => x.source_key === b.shift_key);
		const k = s?.place_key ?? s?.event_key ?? '';
		const cur = byPlace.get(k) ?? { total: 0, n: 0 };
		byPlace.set(k, { total: cur.total + (b.signatures ?? 0), n: cur.n + 1 });
	}
	const perShift = counted.length ? counted.reduce((n, b) => n + (b.signatures ?? 0), 0) / counted.length : 0;
	const next7 = Array.from({ length: 7 }, (_, i) => {
		const date = addDays(today, i);
		const day = week.filter((s) => s.date === date);
		const people = day.reduce((n, s) => n + s.people.filter((p) => p.state !== 'pencilled').length, 0);
		const open = day.reduce((n, s) => n + s.open, 0);
		return { date, people, booked: Math.round(people * perShift), ifFill: Math.round(open * perShift), open };
	});

	// Pace detail: the held pace carried forward, what the date needs per week, and the in-hand history.
	const remaining = goal ? Math.max(0, goal.signatures - inHand) : null;
	const reachDate = remaining === null ? null : remaining === 0 ? today : recent > 0 ? addDays(today, Math.ceil(remaining / recent)) : null;
	const perWeek = needed === null ? null : Math.round((needed * 7) / 10) * 10;
	const dated = [...batches.map((b) => b.date), ...handoffs.map((h) => h.date)].sort();
	const start = dated[0] ?? null;
	const onPaceToday =
		goal && goal.by_date && start && daysBetween(start, goal.by_date) > 0
			? Math.round((goal.signatures * Math.max(0, daysBetween(start, today))) / daysBetween(start, goal.by_date))
			: null;
	const history: { date: string; inHand: number }[] = [];
	if (start) {
		let d = addDays(start, (7 - weekday(start)) % 7);
		for (; d <= today; d = addDays(d, 7)) history.push({ date: d, inHand: inHandOn(batches, handoffs, d) });
		if (history[history.length - 1]?.date !== today) history.push({ date: today, inHand: inHandOn(batches, handoffs, today) });
	}
	const validRate = checked > 0 ? validated / checked : null;
	const estimateValid = validRate === null ? null : Math.round((estimate * validRate) / 100) * 100;

	// Who holds sheets: drop-offs less pick-ups, per volunteer, on the volunteer ledger: a runner's stock is never a holder (C3, PF11).
	const holders: Holder[] = [];
	for (const key of new Set(handoffs.map((h) => h.person_key))) {
		const mine = ownRows(handoffs.filter((h) => h.person_key === key)).sort((a, b) => a.date.localeCompare(b.date));
		const out = sheetsOutFrom(mine);
		if (out <= 0) continue;
		const lastDrop = [...mine].reverse().find((h) => isDrop(h.what_happened)) ?? null;
		const since = lastDrop?.date ?? null;
		const picked = mine.filter((h) => isPick(h.what_happened));
		const p = personOf.get(key);
		// One request per stack (Sheet log row): the stacks still out carry the estimate and the due date.
		const mineReq = requests.filter((r) => r.person_key === key);
		const reported = mineReq.filter((r) => r.signatures_on_hand !== null);
		const estimate = reported.length ? reported.reduce((n, r) => n + (r.signatures_on_hand ?? 0), 0) : null;
		const estimateAsOf = reported.map((r) => r.estimate_as_of).filter((d): d is string => !!d).sort().at(-1) ?? null;
		const nextPickup = mineReq.map((r) => r.next_pickup).filter((d): d is string => !!d).sort()[0] ?? null;
		// Only a signed pickup is a way back for signed sheets: a blank pick-up never quiets the held-sheets nudge.
		const run = runs.find((r) => r.person_key === key && isSignedPickup(r) && openRun(r));
		holders.push({
			key,
			name: p?.name ?? 'Someone',
			short: shortName(p?.name),
			address: [p?.home_address, p?.unit].filter(Boolean).join(', ') || null,
			area: p?.home_quadrant ?? null,
			zip: p?.zip ?? null,
			sheetsOut: out,
			delivered: lastDrop ? { by: lastDrop.handed_by_or_to, date: lastDrop.date } : null,
			back: { sheets: picked.reduce((n, h) => n + (h.sheets ?? 0), 0), signatures: picked.reduce((n, h) => n + (h.signatures ?? 0), 0) },
			since,
			daysHeld: since ? daysBetween(since, today) : null,
			estimate,
			estimateAsOf,
			pickup: run ? runShown(run) : null,
			nextPickup
		});
	}
	holders.sort((a, b) => (b.daysHeld ?? 0) - (a.daysHeld ?? 0));

	const toArrange = await arrangeRows(db, group, now, today, { ahead, plans, handoffs, runs, personOf });

	// G20: a person with a shift ahead gets sheets-none in place of petition-deliver.
	const dateOf = new Map((await scoped.select(schema.shift, gte(schema.shift.date, today))).map((s) => [s.source_key, s.date]));
	const ahead2 = bookings.filter((b) => HOLDS_SPOT.includes(b.state) && dateOf.has(b.shift_key));
	const booked = new Set(ahead2.map((b) => b.person_key));
	// S2: a delivery with no way back shows amber. It is for the person's first shift on or after its day (else their next).
	const noReturnRuns = runs
		.filter((run) => run.kind === 'delivery' && openRun(run))
		.filter((run) => {
			const mine = ahead2.filter((b) => b.person_key === run.person_key).sort((a, b) => dateOf.get(a.shift_key)!.localeCompare(dateOf.get(b.shift_key)!));
			const served = mine.find((b) => dateOf.get(b.shift_key)! >= run.date) ?? mine[0];
			const plan = served ? plans.find((p) => p.booking_key === served.source_key) : undefined;
			return !!plan && plan.has !== null && plan.has !== 'unsure' && plan.return_how === null;
		})
		.map((run) => run.id);
	// Synced: a waiting Sheet log request whose Who delivers or Drop-off/pickup scheduled is filled is planned (G20).
	const synced = writesWorkbook(group.mode);
	const plannedOnSheet = async (r: (typeof requests)[number]) =>
		synced && (filledText(r.who_delivers) || (!!r.sheet_id && filledText(await knownCell(db, group.id, SHEET_LOG_TAB, r.sheet_id, SCHEDULED_HEADER))));
	const waitingPlanned = new Map<string, boolean>();
	for (const r of requests.filter((r) => !r.delivered)) waitingPlanned.set(r.source_key, await plannedOnSheet(r));

	const waiting = requests
		.filter((r) => !r.delivered)
		.map((r) => {
			const p = personOf.get(r.person_key);
			const run = runs.find((x) => x.person_key === r.person_key && x.kind === 'delivery' && openRun(x));
			return {
				key: r.source_key,
				personKey: r.person_key,
				name: p?.name ?? r.volunteer ?? 'Someone',
				short: shortName(p?.name ?? r.volunteer),
				asked: r.date_asked,
				sheets: r.sheets_needed,
				whoDelivers: r.who_delivers,
				delivery: run ? runShown(run) : null,
				/** A shift ahead: sheets-none names the job instead (G20). */
				booked: booked.has(r.person_key),
				/** Synced: the Sheet log already plans it (G20). */
				plannedOnSheet: waitingPlanned.get(r.source_key) ?? false
			};
		});

	return {
		today,
		goal,
		numbers: { inHand, validated, turnedIn, checked, estimate, collected },
		pace: {
			held: Math.round(recent),
			needed: needed === null ? null : Math.ceil(needed),
			daysLeft,
			reachDate,
			perWeek,
			onPaceToday
		},
		history,
		next7,
		validRate,
		estimateValid,
		heldOver10: holders.filter((h) => (h.daysHeld ?? 0) > overdueDays).length,
		overdueDays,
		perShift: Math.round(perShift * 10) / 10,
		byPlace: [...byPlace.entries()]
			.map(([k, v]) => ({ name: nameOfPlace.get(k) ?? 'Somewhere', average: Math.round((v.total / v.n) * 10) / 10, shifts: v.n }))
			.sort((a, b) => b.average - a.average),
		holders,
		waiting,
		toArrange,
		/** Open deliveries whose booking's plan has no way back yet (S2: amber, never a block). */
		noReturnRuns,
		runs: runs.filter(openRun).sort((a, b) => a.date.localeCompare(b.date)),
		late: runs.filter((r) => openRun(r) && r.date < today)
	};
}

/** The petition's needs-you items (spec section 7). */
export async function petitionNeeds(db: Db, group: Group, now: Date): Promise<NeedItem[]> {
	return petitionNeedsFrom(await petitionState(db, group, now), group);
}

/** The needs-you items from a state already read, so a page reads the records once. */
export function petitionNeedsFrom(s: Awaited<ReturnType<typeof petitionState>>, group: Group): NeedItem[] {
	const at = zonedInstant(s.today, '12:00', group.time_zone);
	const items: NeedItem[] = [];
	const moved = appEdits(group.mode);
	items.push(...arrangeNeeds(s.toArrange, group.mode));
	for (const w of s.waiting.filter((w) => !w.delivery && !w.booked && !w.plannedOnSheet)) {
		items.push({
			id: `petition-deliver:${w.key}`,
			kind: 'petition',
			who: w.short,
			words: `${w.short} asked for petition sheets${w.asked ? ` on ${shortDateWords(w.asked)}` : ''}. No delivery is planned.`,
			actions: [moved ? { label: 'Plan a delivery', href: `/petition/plan?kind=delivery&person=${encodeURIComponent(w.personKey)}` } : { label: 'See who has sheets', href: '/petition/sheets' }],
			at
		});
	}
	// An open delivery run (C4) waits for a runner: the organizer still has to choose one.
	// G20: a person with a row in Sheets to distribute gets that item, not this one.
	const arranging = new Set(s.toArrange.map((r) => r.personKey));
	for (const w of s.waiting.filter((w) => w.delivery?.open && !arranging.has(w.personKey))) {
		const run = w.delivery!;
		items.push({
			id: `petition-runner:${run.id}`,
			kind: 'petition',
			who: w.short,
			words: `${w.short} needs petition sheets by ${shortDateWords(run.date)}. The delivery has no runner yet.`,
			actions: [moved ? { label: 'Choose a runner', href: `/petition/plan?kind=delivery&person=${encodeURIComponent(w.personKey)}&fill=${run.id}` } : { label: 'See who has sheets', href: '/petition/sheets' }],
			at
		});
	}
	for (const r of s.late) {
		// G20: a moved group's run-not-come item (runner.ts, G14) names this job instead.
		if (moved && notComeDue(r, s.today)) continue;
		items.push({
			id: `petition-late:${r.id}`,
			kind: 'petition',
			words: `The ${r.kind} planned for ${shortDateWords(r.date)}${r.runner ? ` with ${r.runner}` : ' (no runner yet)'} is not marked done.`,
			actions: [{ label: 'See the plan', href: '/petition/sheets' }],
			at
		});
	}
	for (const h of s.holders.filter((h) => (h.daysHeld ?? 0) > s.overdueDays && !h.pickup)) {
		items.push({
			id: `petition-held:${h.key}:${h.since}`,
			kind: 'petition',
			who: h.short,
			words: `${h.short} has held ${h.sheetsOut} sheets for ${h.daysHeld} days. No pickup is planned.`,
			actions: [moved ? { label: 'Plan a pickup', href: `/petition/plan?kind=pickup&person=${encodeURIComponent(h.key)}` } : { label: 'See who has sheets', href: '/petition/sheets' }],
			at
		});
	}
	return items;
}

/** Each label once: Updates keys an item's actions by label. */
const distinct = (actions: NeedAction[]) => actions.filter((a, i) => actions.findIndex((b) => b.label === a.label) === i);

/**
 * Updates' "Sheets to distribute (next 7 days)" items (8.4), one per job (G20):
 * `sheets-unlogged:<person>` for a person who says they have sheets the
 * record does not show, `sheets-none:<booking>` for every other row. Red
 * within `LATE.sheetsSoonDays`. Never a handoff (P1): the key asks first.
 */
export function arrangeNeeds(rows: ArrangeRow[], mode: Mode, from = '/updates'): NeedItem[] {
	const items: NeedItem[] = [];
	const unlogged = new Set<string>();
	const workbook = canChange(mode) ? '' : ' Change it in the workbook.';
	for (const r of rows) {
		const first = firstName(r.name);
		const details = { label: `See ${first}'s details`, href: `/people/${encodeURIComponent(r.personKey)}` };
		if (r.has === 'have') {
			if (unlogged.has(r.personKey)) continue;
			unlogged.add(r.personKey);
			const about = r.sheets === null ? 'sheets' : `about ${r.sheets} ${r.sheets === 1 ? 'sheet' : 'sheets'}`;
			const key = arrangeKey(r, mode, from);
			items.push({
				id: `sheets-unlogged:${r.personKey}`,
				kind: 'sheets',
				who: first,
				words: `${first} says they have ${about}. None are on the record.${workbook}`,
				actions: distinct([...(key ? [key] : []), details]),
				at: r.at,
				late: r.late
			});
			continue;
		}
		const key = arrangeKey(r, mode, from);
		items.push({
			id: `sheets-none:${r.bookingKey}`,
			kind: 'sheets',
			who: first,
			words: `${first} has no sheets assigned for ${r.shift}.${workbook}`,
			// An answered row leads with the key that moves it on; an unanswered one asks first.
			actions: key ? distinct([key, answerFor(r, from)]) : [details],
			at: r.at,
			late: r.late
		});
	}
	return items;
}

/** People who can deliver and pick up, those covering the volunteer's part of town first. */
export async function runners(db: Db, orgId: string, forPerson: string) {
	const scoped = forOrg(db, orgId);
	const [people, labels, links] = await Promise.all([
		scoped.select(schema.person, eq(schema.person.archived, false)),
		scoped.select(schema.label),
		scoped.select(schema.person_label)
	]);
	const target = people.find((p) => p.source_key === forPerson);
	const area = (target?.home_quadrant ?? '').toLowerCase();
	const covers = (key: string) =>
		links
			.filter((l) => l.person_key === key)
			.map((l) => labels.find((x) => x.id === l.label_id))
			.some((l) => l?.kind === 'area' && !!area && l.name.toLowerCase().startsWith(area.length === 2 ? { nw: 'northw', ne: 'northe', se: 'southe', sw: 'southw' }[area] ?? area : area));
	return people
		.filter((p) => p.can_run_sheets && p.source_key !== forPerson)
		.map((p) => ({ key: p.source_key, name: p.name ?? 'Someone', covers: covers(p.source_key) }))
		.sort((a, b) => Number(b.covers) - Number(a.covers) || a.name.localeCompare(b.name));
}

/** A run id as the database stores it; anything else names no run. */
export const isRunId = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

/**
 * Plans a delivery or pickup. The sheets and counts change only when it is
 * marked done. With `runId`, the person's open run (no runner yet, not done)
 * takes the runner, runner key and date instead of a new run being added, and
 * for a delivery, the plans on the person's open stack name the runner as their giver (G8),
 * all in one batch so one Undo reverses both (PF9). Null when the person or
 * that open run is not there. A delivery is refused while the record lacks a
 * count, an address, a phone or email, or (synced) the Onboarding form (S2),
 * naming the first gap; a missing way back never blocks it.
 */
type PlannedRun = {
	kind: 'delivery' | 'pickup';
	personKey: string;
	runner: string;
	runnerKey: string | null;
	date: string;
	where: string | null;
	sheets: number | null;
	runnerKnows: boolean;
	runId?: string;
};

export async function planRun(db: Db, orgId: string, by: string, run: PlannedRun) {
	return inGroup(db, orgId, (t) => planRunIn(t, orgId, by, run));
}

/** Spec 7: who gave a run, as `assigned_by` holds it: an organizer's identity (`who.by`, their email); never a volunteer's. */
const givenBy = (by: string) => (by.startsWith('volunteer:') ? null : by.trim().toLowerCase() || null);

/** `planRun` inside the caller's transaction (under its lock), with the caller's `batch` when given, so one Undo reverses both. */
export async function planRunIn(t: Db, orgId: string, by: string, run: PlannedRun, batch: string = newBatch()) {
	{
		const scoped = forOrg(t, orgId);
		const [p] = await scoped.select(schema.person, eq(schema.person.source_key, run.personKey));
		if (!p) return null;
		let open: typeof schema.sheet_run.$inferSelect | undefined;
		if (run.runId !== undefined) {
			if (!isRunId(run.runId)) return null;
			[open] = await scoped.select(schema.sheet_run, eq(schema.sheet_run.id, run.runId));
			if (!open || open.person_key !== run.personKey || open.kind !== run.kind || open.runner || !openRun(open)) return null;
		}
		if (run.kind === 'delivery') {
			const gap = await deliveryGap(t, orgId, p, run.sheets ?? open?.sheets ?? null, run.where ?? open?.where_text ?? null);
			if (gap) return { ok: false as const, why: notYet(gap, firstName(p.name)) };
		}
		const words = `${run.kind === 'delivery' ? 'Delivery' : 'Pickup'} planned: ${run.runner} to ${shortName(p.name)} on ${shortDateWords(run.date)}.`;
		if (!open) {
			const { row, change } = await insertTracked(t, orgId, { by, batch, words }, 'sheet_run', {
				kind: run.kind,
				person_key: run.personKey,
				runner: run.runner,
				runner_key: run.runnerKey,
				date: run.date,
				where_text: run.where,
				sheets: run.sheets,
				runner_knows: run.runnerKnows,
				// Spec 7: the organizer who gave the run, for "Assigned to you by" and I can't do it.
				assigned_by: givenBy(by),
				// A new pickup names its shift and drop-off (Dom, 2026-12-06): the person's shift by the pickup's day.
				...(run.kind === 'pickup' ? await pickupLink(t, orgId, run.personKey, null, run.date) : {})
			});
			// G14: a new giver closes the delivery that did not come (or was moved) as replaced.
			if (run.kind === 'delivery') await replaceFlagged(t, orgId, { by, batch }, run.personKey, String(row.id));
			return { ok: true as const, id: String(row.id), words: `Saved. ${words}`, change };
		}

		const who = { by, batch };
		await revokeRunnerTokens(t, orgId, open.id);
		const filled = await updateTracked(t, orgId, { ...who, words }, 'sheet_run', open.id, {
			runner: run.runner,
			runner_key: run.runnerKey,
			date: run.date,
			where_text: run.where ?? open.where_text,
			sheets: run.sheets ?? open.sheets,
			runner_knows: run.runnerKnows,
			// Spec 7: the organizer who gave it; a run given to one runner is no longer asked of them all.
			assigned_by: givenBy(by) ?? open.assigned_by,
			asked: false,
			// S11: a run a runner gave back has its runner again.
			// A new runner is a new delivery: `not_come` clears too (G14); `moved:` stays.
			...(open.flag === 'dropped' || open.flag === 'not_come' ? { flag: null } : {})
		});
		if (run.kind === 'delivery') await nameRunnerGiver(t, orgId, who, p, { runner: run.runner, runnerKey: run.runnerKey, date: run.date });
		return { ok: true as const, id: open.id, words: `Saved. ${words}`, change: filled!.change };
	}
}

/**
 * G8: the plans on the person's open stack name the runner as their giver, in
 * the caller's batch. For a run that gets its runner: `planRun` filling an
 * open run, or a runner's "I'll take it".
 */
export async function nameRunnerGiver(
	t: Db,
	orgId: string,
	who: { by: string; batch: string },
	p: typeof schema.person.$inferSelect,
	run: { runner: string; runnerKey: string | null; date: string }
) {
	const scoped = forOrg(t, orgId);
	const stacks = await scoped.select(schema.sheet_stack, and(eq(schema.sheet_stack.person_key, p.source_key), isNull(schema.sheet_stack.closed_at)));
	const plans = stacks.length
		? await scoped.select(schema.sheet_plan, inArray(schema.sheet_plan.stack_id, stacks.map((s) => s.id)))
		: [];
	const now = new Date();
	const first = (p.name ?? '').trim().split(/\s+/)[0] || shortName(p.name);
	for (const plan of plans) {
		await updateTracked(t, orgId, { ...who, words: `${run.runner} hands ${first} the sheets.` }, 'sheet_plan', plan.id, {
			assigned_at: now,
			assigned_by: who.by,
			giver_kind: 'runner',
			giver: run.runnerKey ?? run.runner,
			giver_day: run.date
		});
	}
}

/**
 * S2: the first thing the record lacks before a delivery to `p` is planned,
 * or null. The count is the run's, else the waiting request's, else the plan's;
 * the address the run's, else the request's, the plan's or People's.
 */
async function deliveryGap(t: Db, orgId: string, p: typeof schema.person.$inferSelect, sheets: number | null, where: string | null): Promise<string | null> {
	const scoped = forOrg(t, orgId);
	const [group] = await t.select({ mode: schema.org.mode }).from(schema.org).where(eq(schema.org.id, orgId));
	const request = (await scoped.select(schema.sheet_request, eq(schema.sheet_request.person_key, p.source_key)))
		.filter((r) => !r.delivered)
		.sort((a, b) => (b.date_asked ?? '').localeCompare(a.date_asked ?? ''))[0];
	const plan = (await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.person_key, p.source_key)))
		.filter((x) => x.has === 'dropoff')
		.sort((a, b) => b.answered_at.getTime() - a.answered_at.getTime())[0];
	const [gap] = sheetsGaps({
		sheets: sheets ?? request?.sheets_needed ?? plan?.sheets ?? null,
		deliverTo: [where, request?.home_address, plan?.deliver_to, homeOf(p)].find(filledText) ?? null,
		phone: p.phone,
		email: p.email,
		setupOnFile: p.setup_on_file,
		synced: !!group && writesWorkbook(group.mode)
	});
	return gap ?? null;
}

/**
 * Marks a planned run done, in one batch (PF9). A delivery logs Blank sheets
 * delivered through `logDelivered`. A pickup logs "Signed sheets with runner"
 * with the runner's key: custody to the runner, not a receipt by the campaign,
 * so it sets no Retriever, moves no count and turns nothing in; the person
 * stays at stop 6 "with Alex" until the keeper's `keeperReceived` (C1, C2).
 * With `runnerKey`, null unless the run is that runner's. Null for a run done or off the plan.
 */
export async function finishRun(
	db: Db,
	orgId: string,
	by: string,
	runId: string,
	/** `taken`, on a pickup: the signed sheets the runner counted on Done (G13), else the `sheets` given. */
	done: { sheets: number | null; signatures: number | null; where: string | null; taken?: number | null },
	today: string,
	opts: { runnerKey?: string } = {}
) {
	return inGroup(db, orgId, async (t) => {
		// Moved groups only, checked under the lock (red team 7): elsewhere the workbook holds the runs.
		if (!(await movedGroup(t, orgId))) return null;
		const scoped = forOrg(t, orgId);
		const [run] = await scoped.select(schema.sheet_run, eq(schema.sheet_run.id, runId));
		// A cancelled or replaced run is off the plan: a runner link to it cannot mark it done.
		if (!run || !openRun(run)) return null;
		// From a runner's scheduling link, under the lock: a run given to someone else is not theirs to finish.
		if (opts.runnerKey !== undefined && run.runner_key !== opts.runnerKey) return null;
		const [p] = await scoped.select(schema.person, eq(schema.person.source_key, run.person_key));
		const name = shortName(p?.name);
		const who = run.runner ?? NO_RUNNER;
		const batch = newBatch();
		const sheets = done.sheets ?? run.sheets;
		const where = done.where ?? run.where_text;
		if (run.kind === 'delivery') {
			// The count and place the runner gave, before the one delivery handoff is written.
			if (sheets !== run.sheets || where !== run.where_text) {
				const brought = sheets === null ? `${who} brought sheets for ${name}, no count.` : `${who} brought ${sheets} ${sheets === 1 ? 'sheet' : 'sheets'} for ${name}.`;
				await updateTracked(t, orgId, { by, batch, words: brought }, 'sheet_run', runId, { sheets, where_text: where });
			}
			const change = await logDelivered(t, orgId, by, runId, batch);
			return { words: `Saved. ${who} delivered sheets to ${name}.`, change };
		}
		// Blank sheets back (spec 8.2): they leave the volunteer and join the runner's stock (C3), never signed custody.
		if (isBlankPickup(run)) {
			const words = `${who} picked up ${name}'s blank sheets.`;
			const upd = await updateTracked(t, orgId, { by, batch, words }, 'sheet_run', runId, { done_at: new Date(), sheets, taken: done.taken !== undefined ? done.taken : sheets });
			const row = (person: string, what: string, volunteer: string | null) => ({
				source_key: `app:${randomUUID()}`,
				source_row: 0,
				person_key: person,
				date: today,
				what_happened: what,
				volunteer,
				handed_by_or_to: run.runner,
				sheets,
				signatures: null,
				where_text: where,
				runner_key: run.runner_key
			});
			await insertTracked(t, orgId, { by, batch, words: `Handoff logged for ${name}: ${HANDOFF_KINDS['passed-on']}.` }, 'handoff', row(run.person_key, HANDOFF_KINDS['passed-on'], p?.name ?? null));
			if (run.runner_key) {
				const [r] = await scoped.select(schema.person, eq(schema.person.source_key, run.runner_key));
				await insertTracked(t, orgId, { by, batch, words: `${who} has ${name}'s blank sheets in stock.` }, 'handoff', row(run.runner_key, HANDOFF_KINDS['dropped-off'], r?.name ?? null));
			}
			return { words: `Saved. ${words}`, change: upd?.change };
		}
		// The campaign has them already (red team 4): no second receipt, nothing carried; the run is off.
		if (await signedAllIn(t, orgId, run.person_key)) {
			const off = await updateTracked(t, orgId, { by, batch, words: `The pickup from ${name} is off: ${RECEIVED_OFF}` }, 'sheet_run', runId, { flag: 'cancelled' });
			return { words: 'Saved. The campaign has these sheets already. Nothing to bring.', change: off?.change };
		}
		const words = `${who} picked up sheets from ${name}.`;
		const upd = await updateTracked(t, orgId, { by, batch, words }, 'sheet_run', runId, {
			done_at: new Date(),
			sheets,
			signatures: done.signatures,
			taken: done.taken !== undefined ? done.taken : done.sheets
		});
		await insertTracked(t, orgId, { by, batch, words: `Handoff logged: ${words} They are with ${who}.` }, 'handoff', {
			source_key: `app:${randomUUID()}`,
			source_row: 0,
			person_key: run.person_key,
			date: today,
			what_happened: HANDOFF_KINDS['with-runner'],
			volunteer: p?.name ?? null,
			handed_by_or_to: run.runner,
			sheets,
			signatures: done.signatures,
			where_text: where,
			runner_key: run.runner_key
		});
		return { words: `Saved. ${words}`, change: upd?.change };
	});
}

/**
 * Logs Blank sheets delivered for a delivery run, with its runner's key (C3),
 * dated today in the group's zone, and closes the run: `done_at` set and the
 * person's waiting sheet requests delivered, all in the caller's `batch` (PF9).
 * The one place this handoff is written (PF28): `finishRun` on a delivery and
 * the volunteer's "I got them" both call it. The caller has checked the run
 * is open. Answers the run's history line.
 */
export async function logDelivered(t: Db, orgId: string, by: string, runId: string, batch: string): Promise<string> {
	const scoped = forOrg(t, orgId);
	const [run] = await scoped.select(schema.sheet_run, eq(schema.sheet_run.id, runId));
	if (!run || run.kind !== 'delivery') throw new Error('Not a delivery run.');
	const [group] = await t.select({ zone: schema.org.time_zone }).from(schema.org).where(eq(schema.org.id, orgId));
	const [p] = await scoped.select(schema.person, eq(schema.person.source_key, run.person_key));
	const name = shortName(p?.name);
	const words = `${run.runner ?? NO_RUNNER} delivered sheets to ${name}.`;
	const now = new Date();
	const upd = await updateTracked(t, orgId, { by, batch, words }, 'sheet_run', runId, { done_at: now });
	await insertTracked(t, orgId, { by, batch, words: `Handoff logged: ${words}` }, 'handoff', {
		source_key: `app:${randomUUID()}`,
		source_row: 0,
		person_key: run.person_key,
		date: todayIn(group?.zone ?? 'UTC', now),
		what_happened: HANDOFF_KINDS['dropped-off'],
		volunteer: p?.name ?? null,
		handed_by_or_to: run.runner,
		sheets: run.sheets,
		signatures: null,
		where_text: run.where_text,
		runner_key: run.runner_key
	});
	const reqs = (await scoped.select(schema.sheet_request, eq(schema.sheet_request.person_key, run.person_key))).filter((r) => !r.delivered);
	for (const r of reqs) await updateTracked(t, orgId, { by, batch, words: `${name}'s sheet request is delivered.` }, 'sheet_request', r.source_key, { delivered: true });
	return upd!.change;
}

type Booking = typeof schema.booking.$inferSelect;
/** What the team calls a member: the name, else the part of the email before the @ (as Settings' `memberName`). */
const memberWords = (m: { name: string | null; email: string }) => m.name?.trim() || m.email.split('@')[0];

/** The Retriever a member's receipt writes: their display name, never an email (G17). */
export async function retrieverOf(t: Db, orgId: string, by: string): Promise<string> {
	const [m] = await forOrg(t, orgId).select(schema.member, eq(schema.member.email, by.trim().toLowerCase()));
	return memberWords(m ?? { name: null, email: by });
}

/** A receipt is the campaign's (P1): never pressed on a volunteer's or a runner's link. */
const pressedByCampaign = (by: string) => !by.startsWith('volunteer:') && !by.startsWith('runner:');

/**
 * The campaign has one booking's signatures (C1), in the caller's batch: sets
 * the Retriever, clears With circulator and adds `moved`, the count the
 * campaign received (the caller's choice: the organizer's count, else With
 * circulator), to In field hands, and closes the booking's stack (PF8). A
 * receipt for `/after` too (8.5).
 */
export async function takeReceipt(t: Db, orgId: string, who: { by: string; batch: string }, b: Booking, retriever: string, moved: number | null, now: Date): Promise<string> {
	const scoped = forOrg(t, orgId);
	const [p] = await scoped.select(schema.person, eq(schema.person.source_key, b.person_key));
	const upd = await updateTracked(t, orgId, { ...who, words: `${retriever} has ${shortName(p?.name)}'s signatures.` }, 'booking', b.source_key, {
		retriever,
		with_circulator: null,
		in_field_hands: moved === null ? b.in_field_hands : (b.in_field_hands ?? 0) + moved
	});
	const [plan] = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, b.source_key));
	if (plan?.stack_id) {
		const [stack] = await scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, plan.stack_id));
		if (stack && !stack.closed_at) await updateTracked(t, orgId, { ...who, words: `${shortName(p?.name)}'s stack of sheets is back.` }, 'sheet_stack', stack.id, { closed_at: now });
	}
	return upd!.change;
}

/** A receipt's bookings: each holds a spot, has no Retriever yet, and is named once. Null when any is not so. */
async function receivable(t: Db, orgId: string, keys: string[]): Promise<Booking[] | null> {
	const unique = [...new Set(keys)];
	if (unique.length === 0 || unique.length !== keys.length) return null;
	const rows = await forOrg(t, orgId).select(schema.booking, inArray(schema.booking.source_key, unique));
	if (rows.length !== unique.length || rows.some((b) => !HOLDS_SPOT.includes(b.state) || filledText(b.retriever))) return null;
	return unique.map((k) => rows.find((b) => b.source_key === k)!);
}

/** Bookings by person, in the order first named. */
const byPerson = (bookings: Booking[]) => {
	const out = new Map<string, Booking[]>();
	for (const b of bookings) out.set(b.person_key, [...(out.get(b.person_key) ?? []), b]);
	return out;
};

/** The person's own sheets out, a runner's stock left out (C3, PF11): what comes back with a receipt. */
async function ownSheetsOut(t: Db, orgId: string, personKey: string): Promise<number> {
	return sheetsOutFrom(await forOrg(t, orgId).select(schema.handoff, eq(schema.handoff.person_key, personKey)));
}

const sumOrNull = (ns: (number | null)[]) => (ns.some((n) => n !== null) ? ns.reduce<number>((a, n) => a + (n ?? 0), 0) : null);
const signaturesWord = (n: number) => `${n} ${n === 1 ? 'signature' : 'signatures'}`;

/** The moved group the receipt is for, or null in synced and mirror: there the Retriever is Dennis's to type (C1). */
async function movedGroup(t: Db, orgId: string) {
	const [g] = await t.select().from(schema.org).where(eq(schema.org.id, orgId));
	return g && appEdits(g.mode) ? g : null;
}

/**
 * An organizer's Got them (C1, C2): the campaign has these bookings' signed
 * sheets. For each booking, `takeReceipt` (the Retriever is the member's name,
 * the count moves to In field hands, the stack closes, PF8); for each person,
 * one handoff, "Filled sheets dropped off", or "Filled sheets picked up" when
 * the report's way back was a handover, with their own sheets out and the
 * signatures. `counted`, the organizer's count, is the receipt: it goes into
 * In field hands and onto the handoff in place of With circulator, and is
 * refused for bookings of more than one person. A person with nothing left
 * out has their unassigned open pickup called off (`callOffPickup`). One batch (PF9), so one Undo reverses it all. Moved
 * only; null for a volunteer or runner, a booking already received, or none.
 */
export async function receiveSigned(db: Db, orgId: string, by: string, bookingKeys: string[], counted: number | null) {
	if (!pressedByCampaign(by)) return null;
	if (counted !== null && (!Number.isInteger(counted) || counted < 0)) return null;
	return inGroup(db, orgId, async (t) => {
		const group = await movedGroup(t, orgId);
		if (!group) return null;
		const bookings = await receivable(t, orgId, bookingKeys);
		if (!bookings) return null;
		// The organizer's count is one person's receipt: several people are counted one by one.
		if (counted !== null && new Set(bookings.map((b) => b.person_key)).size > 1) return { ok: false as const, why: 'Count each person on their own.' };
		const scoped = forOrg(t, orgId);
		const who = { by, batch: newBatch() };
		const now = new Date();
		const retriever = await retrieverOf(t, orgId, by);
		const reports = await scoped.select(schema.shift_report, inArray(schema.shift_report.booking_key, bookings.map((b) => b.source_key)));
		const people = byPerson(bookings);
		let first: string | undefined;
		let total = 0;
		const names: string[] = [];
		for (const [personKey, mine] of people) {
			const [p] = await scoped.select(schema.person, eq(schema.person.source_key, personKey));
			// The organizer's count is the receipt (C1): it goes into In field hands, on the first booking, and on the handoff.
			for (const [i, b] of mine.entries()) {
				const change = await takeReceipt(t, orgId, who, b, retriever, counted === null ? b.with_circulator : i === 0 ? counted : null, now);
				first ??= change;
			}
			const theirReports = mine.map((b) => reports.find((r) => r.booking_key === b.source_key));
			const handover = theirReports.some((r) => r?.return_how === 'handover');
			const signatures = counted ?? sumOrNull(mine.map((b) => b.with_circulator));
			const out = await ownSheetsOut(t, orgId, personKey);
			// G13: two sheet counts for a booking: the chosen, else the lower, is what comes back.
			const back = await sheetsBack(t, orgId, personKey, mine.map((b) => ({ bookingKey: b.source_key, given: null })), out);
			const what = handover ? HANDOFF_KINDS['picked-up'] : HANDOFF_KINDS['dropped-at-office'];
			await insertTracked(t, orgId, { ...who, words: `Handoff logged for ${shortName(p?.name)}: ${what}.` }, 'handoff', {
				source_key: `app:${randomUUID()}`,
				source_row: 0,
				person_key: personKey,
				date: todayIn(group.time_zone, now),
				what_happened: what,
				volunteer: p?.name ?? null,
				handed_by_or_to: retriever,
				sheets: back,
				signatures,
				where_text: theirReports.find((r) => r?.return_how === 'dropoff')?.return_where ?? null
			});
			await callOffPickup(t, orgId, who, personKey);
			total += signatures ?? 0;
			names.push(shortName(p?.name));
		}
		const words = people.size === 1 ? `Got ${names[0]}'s ${signaturesWord(total)}.` : `Got ${signaturesWord(total)} from ${people.size} people.`;
		return { ok: true as const, words: `Saved. ${words}`, change: first! };
	});
}

/**
 * The campaign has all the person's signed sheets: none of their counts is
 * still out with them, no shift of theirs already worked (holding a spot, on
 * or before today) is still without a Retriever, and at least one came in.
 */
export async function signedAllIn(t: Db, orgId: string, personKey: string): Promise<boolean> {
	const [group] = await t.select({ zone: schema.org.time_zone }).from(schema.org).where(eq(schema.org.id, orgId));
	const today = todayIn(group?.zone ?? 'UTC');
	const theirs = await bookingsWithDays(t, orgId, personKey);
	if (theirs.some(({ b }) => (b.with_circulator ?? 0) > 0 && !filledText(b.retriever))) return false;
	if (theirs.some(({ b, date }) => HOLDS_SPOT.includes(b.state) && date <= today && !filledText(b.retriever))) return false;
	return theirs.some(({ b }) => filledText(b.retriever));
}

/**
 * With nothing of the person's still out (a count with no Retriever), an open
 * pickup that no runner has taken has nothing to get: flagged, never deleted
 * (S11). A pickup a runner has taken stays, for the organizer and the runner
 * to settle. Every receipt calls it: Got them, Got them from Alex, `/after`.
 */
/** The end of the history line when a receipt calls a pickup off; the runner's line reads it back (C). */
export const RECEIVED_OFF = 'the campaign has the sheets.';

export async function callOffPickup(t: Db, orgId: string, who: { by: string; batch: string }, personKey: string) {
	if (!(await signedAllIn(t, orgId, personKey))) return;
	// A taken pickup is called off too (red team 4): the runner's link says the sheets are in.
	const runs = (await forOrg(t, orgId).select(schema.sheet_run, eq(schema.sheet_run.person_key, personKey))).filter((r) => isSignedPickup(r) && openRun(r));
	for (const r of runs) await updateTracked(t, orgId, { ...who, words: `The pickup is off: ${RECEIVED_OFF}` }, 'sheet_run', r.id, { flag: 'cancelled' });
}

/**
 * The Petition Keeper's "Got them from Alex" (C2): the keeper has what the
 * runner `runnerKey` picked up. Each item's person must have a "Signed sheets
 * with runner" handoff to that runner. For each booking, `takeReceipt`; for
 * each person, one handoff "Filled sheets turned in" (PF12: the sheets come
 * back and the signatures count as turned in, as with `receiveSigned`), with
 * the runner's key, the items' sheet counts (else the person's own sheets
 * out) and the counts moved: With circulator, else the count on the runner's
 * Done when the person has one booking here. The person reaches stop 7. One batch (PF9).
 * Moved only; null for a volunteer or runner, a booking already received, or
 * a person the runner holds nothing of.
 */
export async function keeperReceived(db: Db, orgId: string, by: string, runnerKey: string, items: { bookingKey: string; sheets: number | null }[]) {
	if (!pressedByCampaign(by)) return null;
	if (items.some((i) => i.sheets !== null && (!Number.isInteger(i.sheets) || i.sheets < 0))) return null;
	return inGroup(db, orgId, async (t) => {
		const group = await movedGroup(t, orgId);
		if (!group) return null;
		const bookings = await receivable(t, orgId, items.map((i) => i.bookingKey));
		if (!bookings) return null;
		const scoped = forOrg(t, orgId);
		const people = byPerson(bookings);
		const carried = new Map<string, (typeof schema.handoff.$inferSelect)[]>();
		for (const personKey of people.keys()) {
			const withRunner = (await scoped.select(schema.handoff, eq(schema.handoff.person_key, personKey))).filter(
				(h) => h.runner_key === runnerKey && h.what_happened === HANDOFF_KINDS['with-runner']
			);
			if (withRunner.length === 0) return null;
			carried.set(personKey, withRunner);
		}
		const [runner] = await scoped.select(schema.person, eq(schema.person.source_key, runnerKey));
		const runnerName = runner?.name ?? [...carried.values()][0][0].handed_by_or_to ?? NO_RUNNER;
		const who = { by, batch: newBatch() };
		const now = new Date();
		const retriever = await retrieverOf(t, orgId, by);
		let first: string | undefined;
		let total = 0;
		for (const [personKey, mine] of people) {
			const [p] = await scoped.select(schema.person, eq(schema.person.source_key, personKey));
			// A blank With circulator takes the count the runner logged on Done, when the person has one booking here.
			const logged = carried.get(personKey)!.sort((a, b) => b.date.localeCompare(a.date))[0].signatures;
			const amounts = mine.map((b) => b.with_circulator ?? (mine.length === 1 ? logged : null));
			for (const [i, b] of mine.entries()) {
				const change = await takeReceipt(t, orgId, who, b, retriever, amounts[i], now);
				first ??= change;
			}
			const signatures = sumOrNull(amounts);
			// G13: a count not given takes the chosen sheet count, else the lower of two.
			const out = await ownSheetsOut(t, orgId, personKey);
			const sheets = await sheetsBack(t, orgId, personKey, mine.map((b) => ({ bookingKey: b.source_key, given: items.find((i) => i.bookingKey === b.source_key)!.sheets })), out);
			await insertTracked(t, orgId, { ...who, words: `Handoff logged for ${shortName(p?.name)}: ${TURNED_IN}, from ${shortName(runnerName)}.` }, 'handoff', {
				source_key: `app:${randomUUID()}`,
				source_row: 0,
				person_key: personKey,
				date: todayIn(group.time_zone, now),
				what_happened: TURNED_IN,
				volunteer: p?.name ?? null,
				handed_by_or_to: runnerName,
				sheets,
				signatures,
				where_text: null,
				runner_key: runnerKey
			});
			await callOffPickup(t, orgId, who, personKey);
			total += signatures ?? 0;
		}
		const from = shortName(runnerName);
		// "Alex S." already ends the sentence.
		return { ok: true as const, words: `Saved. Got ${signaturesWord(total)} from ${from}${from.endsWith('.') ? '' : '.'}`, change: first! };
	});
}

/** A run the runner could not do goes back to the organizer as not done: flagged `cancelled`, nothing deleted (S11). */
export async function cancelRun(db: Db, orgId: string, by: string, runId: string) {
	return inGroup(db, orgId, async (t) => {
		const [run] = await forOrg(t, orgId).select(schema.sheet_run, eq(schema.sheet_run.id, runId));
		if (!run || !openRun(run)) return null;
		// S11: flagged, never deleted; Undo puts it back on the plan.
		const upd = await updateTracked(t, orgId, { by, words: `${run.runner ?? NO_RUNNER} could not do the ${run.kind}. Plan it again.` }, 'sheet_run', runId, { flag: 'cancelled' });
		return { words: `Saved. The ${run.kind} is off the plan.`, change: upd!.change };
	});
}

/** "Avery E.: Left at a drop spot, 4 sheets and 31 signatures, on Friday, December 5, at the front desk." */
export function handoffSentence(h: { name: string | null; kind: HandoffKind; date: string; other: string; sheets: number | null; signatures: number | null; where: string | null }) {
	const counts = [h.sheets !== null ? `${h.sheets} ${h.sheets === 1 ? 'sheet' : 'sheets'}` : null, h.signatures !== null ? `${h.signatures} ${h.signatures === 1 ? 'signature' : 'signatures'}` : null]
		.filter(Boolean)
		.join(' and ');
	return [
		`${shortName(h.name)}: ${HANDOFF_KINDS[h.kind]}`,
		counts || null,
		`on ${dateWords(h.date)}`,
		h.other ? `with ${h.other}` : null,
		h.where ? `at ${h.where}` : null
	]
		.filter(Boolean)
		.join(', ')
		.concat('.');
}

/** Logs a handoff by hand (screen 23): one of the five kinds. */
export async function logHandoff(
	db: Db,
	orgId: string,
	by: string,
	h: { personKey: string; date: string; kind: HandoffKind; other: string; sheets: number | null; signatures: number | null; where: string | null; toKey?: string }
) {
	return inGroup(db, orgId, async (t) => {
		const [p] = await forOrg(t, orgId).select(schema.person, eq(schema.person.source_key, h.personKey));
		if (!p) return null;
		const what = HANDOFF_KINDS[h.kind];
		if (h.kind === 'passed-on') {
			// Two rows: the sheets leave the giver, and arrive with the receiver as a delivery. Signatures never count.
			if (!h.toKey || h.toKey === h.personKey || !h.sheets) return null;
			const [to] = await forOrg(t, orgId).select(schema.person, eq(schema.person.source_key, h.toKey));
			if (!to) return null;
			const n = `${h.sheets} ${h.sheets === 1 ? 'sheet' : 'sheets'}`;
			const words = `Handoff logged for ${shortName(p.name)}: ${what}, ${n}, to ${shortName(to.name)}.`;
			const base = { source_row: 0, date: h.date, where_text: h.where || null, signatures: null as number | null, sheets: h.sheets };
			await insertTracked(t, orgId, { by, words: `Handoff logged for ${shortName(to.name)}: ${HANDOFF_KINDS['dropped-off']}, ${n}, from ${shortName(p.name)}.` }, 'handoff', {
				...base,
				source_key: `app:${randomUUID()}`,
				person_key: to.source_key,
				what_happened: HANDOFF_KINDS['dropped-off'],
				volunteer: to.name,
				handed_by_or_to: p.name,
				notes: `Passed from ${p.name}`
			});
			await insertTracked(t, orgId, { by, words }, 'handoff', {
				...base,
				source_key: `app:${randomUUID()}`,
				person_key: h.personKey,
				what_happened: what,
				volunteer: p.name,
				handed_by_or_to: to.name,
				signatures: h.signatures
			});
			// No single Undo: it would put back one side and leave the other. History lists both lines.
			return { words: `Saved. ${words}`, change: undefined as string | undefined };
		}
		const sheets = h.sheets !== null ? `, ${h.sheets} ${h.sheets === 1 ? 'sheet' : 'sheets'}` : '';
		const words = `Handoff logged for ${shortName(p.name)}: ${what}${sheets}.`;
		const change = await insertHandoff(t, orgId, { by, words }, p, h);
		return { words: `Saved. ${words}`, change };
	});
}

/**
 * Logs one handoff row for a person, in the caller's transaction, with its
 * history line: a handoff logged by hand, or "Yes, Avery has 20", which logs
 * the blank sheets the person already had, in that save's batch (PF9).
 */
export async function insertHandoff(
	t: Db,
	orgId: string,
	who: { by: string; words: string; batch?: string },
	p: typeof schema.person.$inferSelect,
	h: { date: string; kind: HandoffKind; other: string; sheets: number | null; signatures: number | null; where: string | null }
): Promise<string> {
	const { change } = await insertTracked(t, orgId, who, 'handoff', {
		source_key: `app:${randomUUID()}`,
		source_row: 0,
		person_key: p.source_key,
		date: h.date,
		what_happened: HANDOFF_KINDS[h.kind],
		volunteer: p.name,
		handed_by_or_to: h.other || null,
		sheets: h.sheets,
		signatures: h.signatures,
		where_text: h.where
	});
	return change;
}

/** "Record a check": how many were checked, how many were good. */
export async function recordCheck(db: Db, orgId: string, by: string, c: { date: string; checked: number; good: number }) {
	return inGroup(db, orgId, async (t) => {
		const words = `Check recorded: ${c.good} good of ${c.checked}.`;
		const { change } = await insertTracked(t, orgId, { by, words }, 'signature_batch', c);
		return { words: `Saved. ${words}`, change };
	});
}

/** The runner's errand behind a runner link. */
export async function runForToken(db: Db, orgId: string, runId: string) {
	const scoped = forOrg(db, orgId);
	const [run] = await scoped.select(schema.sheet_run, eq(schema.sheet_run.id, runId));
	if (!run) return null;
	const [p] = await scoped.select(schema.person, eq(schema.person.source_key, run.person_key));
	return { run, person: p ?? null };
}
