/**
 * Reads a group's tables once through `forOrg` and derives each person's step,
 * facts, hand-offs, checklist tasks, and campaign totals for `/next`.
 * Uses `now()` from `./clock` everywhere; never calls `new Date()`.
 */
import { getRequestEvent } from '$app/server';
import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { HOLDS_SPOT } from '../db/schema';
import { forOrg } from '../db/scope';
import { inHand, isLiveRun, isSignedPickup, outFor, reportIn } from '../../schedule/custody';
import { addDays, todayIn, zonedInstant } from '../../schedule/dates';
import { droppedSince, ownRows, sheetsOutFrom } from '../../schedule/handoffs';
import { wardsIn } from '../../schedule/wards';
import { norm } from '../../workbook/keys';
import { keepsReading } from '../app/mode';
import { collectedOnHome, SHEET_LOG_FROM, type Collected } from '../app/homeNumbers';
import { workbookCollectors, workbookGivers } from '../sync/sheetLog';
import type { Fact, HandOff, SectionId, StepId, Task, Who } from '../../next/types';
import { now as clockNow } from './clock';
import { isHighPriority } from './saves/personSync';
import {
	addressWords,
	canWorkWords,
	dropoffPlanPhrase,
	followUpNoteLabel,
	followUpVerb,
	formatPhone,
	handOffWords,
	plural,
	shiftStartWords,
	shiftWhenWords,
	shortDayWords,
	signaturesCountWords,
	taskWords,
	totalsItems,
	wardsWords
} from './words';

export type Group = typeof schema.org.$inferSelect;

const DEFAULT_BLANK_COUNT = 10;
const HOLDS = new Set<string>(HOLDS_SPOT);
const filled = (s: string | null | undefined): s is string => s != null && s.trim() !== '';
const isVolunteerPickup = (who: string | null | undefined) => (who ?? '').trim().toLowerCase() === 'volunteer picks up';
const isVolunteerDropoff = (who: string | null | undefined) => (who ?? '').trim().toLowerCase() === 'volunteer drops off';

export type BookingStateView = {
	booking: typeof schema.booking.$inferSelect;
	shift: typeof schema.shift.$inferSelect;
	placeName: string;
	placeKey: string;
	start: Date;
	isUpcoming: boolean;
	isPast: boolean;
	plan: typeof schema.sheet_plan.$inferSelect | null;
	report: typeof schema.shift_report.$inferSelect | null;
	request: typeof schema.sheet_request.$inferSelect | null;
	outHandoff: typeof schema.handoff.$inferSelect | null;
	backHandoff: typeof schema.handoff.$inferSelect | null;
	keeperHandoff: typeof schema.handoff.$inferSelect | null;
	hasSheets: boolean;
	blankCount: number;
	whoDelivers: string | null;
	blankHandOff: HandOff;
	reportedCount: number | null;
	hasReport: boolean;
	/**
	 * Reported before the Sheet log took over, with no row there: its signatures
	 * are in the tally typed on Home, so nothing is left to pick up or count.
	 */
	beforeSheetLog: boolean;
	collected: boolean;
	countedCount: number | null;
	whoCollects: string | null;
	collectDay: string | null;
	collectWhere: string | null;
	completedHandOff: HandOff;
};

export type FollowUpView = {
	due: string;
	text: string;
	how: 'call' | 'email' | 'text' | null;
	set_on: string | null;
};

/** Lowercased chip names from Shifts' Emails sent cell (e.g. confirmation, day-before, after-shift). */
export function emailChips(raw: string | null | undefined): Set<string> {
	const set = new Set<string>();
	for (const part of (raw ?? '').split(',')) {
		const clean = part.trim().toLowerCase();
		if (clean) set.add(clean);
	}
	return set;
}

export type PersonView = {
	person: typeof schema.person.$inferSelect;
	who: Who;
	star: boolean;
	step: StepId;
	facts: Fact[];
	wards: string[];
	wardsLine: string | null;
	canWork: string | null;
	address: string | null;
	signedUpOn: string | null;
	signupNote: { text: string; from: string } | null;
	organizerNotes: { text: string; from: string }[];
	followUp: FollowUpView | null;
	awayUntil: string | null;
	uninterested: boolean;
	awayBackDue: boolean;
	upcoming: BookingStateView[];
	past: BookingStateView[];
	unfinishedPast: BookingStateView[];
	finishedPast: BookingStateView[];
};

export type TaskEntry = {
	section: SectionId;
	jobKey: string;
	placeId?: string;
	placeName?: string;
	shiftDate?: string;
	shiftStart?: string;
	shiftPriority?: boolean;
	/** People covered by a grouped task (such as send_booked), for step filtering and `others`. */
	people?: { key: string; step: StepId }[];
	task: Task;
};

export type NextState = {
	today: string;
	now: Date;
	people: PersonView[];
	personByKey: Map<string, PersonView>;
	tasks: TaskEntry[];
	totals: { label: string; n: number | null; note: string }[];
	/** Home's own headline: the one total every page under `/next` shows as collected or Counted. */
	collected: Collected;
	/** Counted on the sheets of the bookings shown, each stack once. */
	countedOnStacks: number;
	/** Good signatures in the signature checker's results, or null with none entered. */
	verified: number | null;
	wards: string[];
};

/** Pure helper: computes blank sheets HandOff from Sheet log cells and shift/delivery day. */
export function computeBlankHandOff(input: {
	personName: string;
	count: number;
	hasSheets: boolean;
	whoDelivers: string | null;
	deliveredOn: string | null;
	dueDay: string;
	today: string;
}): HandOff {
	const pickup = isVolunteerPickup(input.whoDelivers);
	if (input.hasSheets) {
		const from = pickup ? 'You' : (input.whoDelivers ?? input.personName);
		return {
			sheets: 'blank',
			state: 'done',
			from,
			to: input.personName,
			words: handOffWords({
				sheets: 'blank',
				state: 'done',
				from,
				to: input.personName,
				count: input.count,
				day: input.deliveredOn
			})
		};
	}
	if (!filled(input.whoDelivers)) {
		return {
			sheets: 'blank',
			state: 'nobody',
			from: 'You',
			to: input.personName,
			words: handOffWords({
				sheets: 'blank',
				state: 'nobody',
				from: 'You',
				to: input.personName,
				count: input.count,
				day: null
			})
		};
	}
	const state: 'planned' | 'unconfirmed' = input.dueDay <= input.today ? 'unconfirmed' : 'planned';
	const from = pickup ? 'You' : input.whoDelivers.trim();
	return {
		sheets: 'blank',
		state,
		from,
		to: input.personName,
		words: handOffWords({
			sheets: 'blank',
			state,
			from,
			to: input.personName,
			count: input.count,
			day: input.dueDay,
			isVolunteerPickup: pickup
		})
	};
}

/** Pure helper: computes completed sheets HandOff from Sheet log cells and any finished pickup run. */
export function computeCompletedHandOff(input: {
	personName: string;
	count: number;
	collectedOn: string | null;
	whoCollects: string | null;
	collectDay: string | null;
	collectWhere: string | null;
	today: string;
	runnerHeld?: { by: string; since: string } | null;
}): HandOff {
	const dropoff = isVolunteerDropoff(input.whoCollects);
	if (filled(input.collectedOn)) {
		const to = dropoff || !filled(input.whoCollects) ? 'You' : input.whoCollects.trim();
		return {
			sheets: 'completed',
			state: 'done',
			from: input.personName,
			to,
			words: handOffWords({
				sheets: 'completed',
				state: 'done',
				from: input.personName,
				to,
				count: input.count,
				day: input.collectedOn
			})
		};
	}
	if (input.runnerHeld && filled(input.runnerHeld.by) && filled(input.runnerHeld.since)) {
		const by = input.runnerHeld.by.trim();
		const since = input.runnerHeld.since.trim();
		const held = { by, since };
		return {
			sheets: 'completed',
			state: 'unconfirmed',
			from: by,
			to: 'You',
			held,
			words: handOffWords({
				sheets: 'completed',
				state: 'unconfirmed',
				from: by,
				to: 'You',
				personName: input.personName,
				count: input.count,
				day: since,
				held
			})
		};
	}
	if (!filled(input.whoCollects)) {
		return {
			sheets: 'completed',
			state: 'nobody',
			from: input.personName,
			to: 'You',
			words: handOffWords({
				sheets: 'completed',
				state: 'nobody',
				from: input.personName,
				to: 'You',
				count: input.count,
				day: null
			})
		};
	}
	const state: 'planned' | 'unconfirmed' =
		filled(input.collectDay) && input.collectDay <= input.today ? 'unconfirmed' : 'planned';
	const to = dropoff ? 'You' : input.whoCollects.trim();
	return {
		sheets: 'completed',
		state,
		from: input.personName,
		to,
		words: handOffWords({
			sheets: 'completed',
			state,
			from: input.personName,
			to,
			count: input.count,
			day: input.collectDay,
			where: input.collectWhere,
			isVolunteerDropoff: dropoff
		})
	};
}

function isUninterestedStatus(status: string | null): boolean {
	const s = (status ?? '').trim().toLowerCase();
	return s === 'currently uninterested' || s === 'no';
}

function isContactedStatus(status: string | null): boolean {
	const s = (status ?? '').trim().toLowerCase();
	if (!s || s === 'filled out onboard form' || s === 'new' || s === 'not called' || s === 'new signup') return false;
	if (s.startsWith('not called,')) return false;
	return true;
}

/** The state one page visit has already read: the page and the layout around it both ask. */
const readFor = new WeakMap<object, Map<string, Promise<NextState>>>();

/**
 * The full `/next` state, read once per page visit. Only a GET shares it: a save
 * changes the records, so what it reads is always fresh. Outside a request
 * (tests, seeding) nothing is shared.
 */
export function loadNextState(db: Db, group: Group): Promise<NextState> {
	let event: { request: Request } | null = null;
	try {
		event = getRequestEvent();
	} catch {
		// Not in a request.
	}
	if (!event || event.request.method !== 'GET') return readNextState(db, group);
	const mine = readFor.get(event.request) ?? new Map<string, Promise<NextState>>();
	readFor.set(event.request, mine);
	const had = mine.get(group.id);
	if (had) return had;
	const reading = readNextState(db, group);
	mine.set(group.id, reading);
	return reading;
}

/** Reads every needed table once through `forOrg` and builds the full `/next` state. */
async function readNextState(db: Db, group: Group): Promise<NextState> {
	const currentNow = clockNow();
	const zone = group.time_zone;
	const today = todayIn(zone, currentNow);
	const tomorrow = addDays(today, 1);
	const scoped = forOrg(db, group.id);

	const [
		peopleRows,
		bookings,
		shifts,
		places,
		events,
		requests,
		handoffs,
		stacks,
		plans,
		reports,
		followUps,
		signups,
		notes,
		contacts,
		batches,
		countSources,
		collected,
		members,
		pickupRuns
	] = await Promise.all([
		scoped.select(schema.person, eq(schema.person.archived, false)),
		scoped.select(schema.booking),
		scoped.select(schema.shift),
		scoped.select(schema.place),
		scoped.select(schema.event),
		scoped.select(schema.sheet_request),
		scoped.select(schema.handoff),
		scoped.select(schema.sheet_stack),
		scoped.select(schema.sheet_plan),
		scoped.select(schema.shift_report),
		scoped.select(schema.follow_up),
		scoped.select(schema.signup_answer),
		scoped.select(schema.note),
		scoped.select(schema.contact),
		scoped.select(schema.signature_batch),
		scoped.select(schema.count_source),
		collectedOnHome(db, group),
		scoped.select(schema.member),
		scoped.select(schema.sheet_run, eq(schema.sheet_run.kind, 'pickup'))
	]);

	const pre = { requests, handoffs, stacks, plans, bookings };
	const [wbGivers, wbCollectors] = keepsReading(group.mode)
		? await Promise.all([workbookGivers(db, group.id, pre), workbookCollectors(db, group.id, pre)])
		: [new Map<string, string>(), new Map<string, string>()];

	const shiftByKey = new Map(shifts.map((s) => [s.source_key, s]));
	const placeByKey = new Map(places.map((p) => [p.source_key, p]));
	const eventByKey = new Map(events.map((e) => [e.source_key, e]));
	const planByBooking = new Map(plans.map((p) => [p.booking_key, p]));
	const reportByBooking = new Map(reports.map((r) => [r.booking_key, r]));
	const stackById = new Map(stacks.map((s) => [s.id, s]));
	const requestBySheetId = new Map(requests.filter((r) => filled(r.sheet_id)).map((r) => [r.sheet_id!, r]));
	const handoffByKey = new Map(handoffs.map((h) => [h.source_key, h]));

	const groupBy = <T extends { person_key: string }>(rows: readonly T[]) => {
		const m = new Map<string, T[]>();
		for (const row of rows) {
			const list = m.get(row.person_key) ?? [];
			list.push(row);
			m.set(row.person_key, list);
		}
		return m;
	};

	const bookingsByPerson = groupBy(bookings);
	const requestsByPerson = groupBy(requests);
	const handoffsByPerson = groupBy(handoffs);
	const donePickupsByPerson = groupBy(
		pickupRuns.filter((r) => isLiveRun(r) && isSignedPickup(r) && r.done_at !== null && filled(r.runner))
	);
	const followUpsByPerson = groupBy(followUps);
	const signupsByPerson = groupBy(signups);
	const notesByPerson = groupBy(notes);
	const contactedSet = new Set(contacts.map((c) => c.person_key));
	const personNameByKey = new Map(peopleRows.map((p) => [p.source_key, p.name ?? 'Someone']));
	const memberNameByEmail = new Map(members.map((m) => [m.email.toLowerCase(), m.name?.trim() || m.email.split('@')[0]]));

	const resolvePlace = (sh: typeof schema.shift.$inferSelect) => {
		if (sh.place_key) {
			const pl = placeByKey.get(sh.place_key);
			return { key: sh.place_key, id: sh.place_key.replace(/^place:/, ''), name: pl?.name ?? 'Location', bookable: sh.offered ?? pl?.send_volunteers ?? true };
		}
		if (sh.event_key) {
			const ev = eventByKey.get(sh.event_key);
			return { key: sh.event_key, id: sh.event_key.replace(/^event:/, ''), name: ev?.event ?? 'Event', bookable: sh.offered ?? ev?.bookable ?? true };
		}
		return { key: '', id: '', name: 'Location', bookable: true };
	};

	const resolveGiverName = (plan: typeof schema.sheet_plan.$inferSelect | null, req: typeof schema.sheet_request.$inferSelect | null, bookingKey: string): string | null => {
		if (filled(req?.who_delivers)) return req.who_delivers.trim();
		const fromWb = wbGivers.get(bookingKey);
		if (filled(fromWb)) return fromWb.trim();
		if (plan?.has === 'pickup') return 'Volunteer picks up';
		if (plan?.giver_kind === 'runner' && filled(plan.giver)) {
			return personNameByKey.get(plan.giver) ?? plan.giver.trim();
		}
		if (plan?.giver_kind === 'spot' && filled(plan.giver)) return plan.giver.trim();
		if (plan?.giver_kind === 'member' && filled(plan.giver)) {
			return memberNameByEmail.get(plan.giver.trim().toLowerCase()) ?? plan.giver.trim();
		}
		return null;
	};

	const resolveCollectorName = (
		plan: typeof schema.sheet_plan.$inferSelect | null,
		report: typeof schema.shift_report.$inferSelect | null,
		req: typeof schema.sheet_request.$inferSelect | null,
		personKey: string
	): string | null => {
		if (filled(req?.who_picks_up)) return req.who_picks_up.trim();
		if (report?.return_how === 'dropoff' || plan?.return_how === 'dropoff') return 'Volunteer drops off';
		if (filled(plan?.collector)) {
			const c = plan.collector.trim();
			return personNameByKey.get(c) ?? memberNameByEmail.get(c.toLowerCase()) ?? c;
		}
		const fromWb = wbCollectors.get(personKey);
		if (filled(fromWb)) return fromWb.trim();
		return null;
	};

	const orderedPeople = [...peopleRows].sort(
		(a, b) => (a.source_row || Number.MAX_SAFE_INTEGER) - (b.source_row || Number.MAX_SAFE_INTEGER) || (a.name ?? '').localeCompare(b.name ?? '')
	);

	const words = taskWords();
	const people: PersonView[] = [];
	const personByKey = new Map<string, PersonView>();
	const allBookingsView: BookingStateView[] = [];
	const wardSet = new Set<string>();

	for (const pl of places) for (const w of wardsIn(pl.area)) wardSet.add(w.replace(/^Ward\s*/i, ''));
	for (const ev of events) for (const w of wardsIn(ev.area)) wardSet.add(w.replace(/^Ward\s*/i, ''));

	for (const p of orderedPeople) {
		const name = p.name ?? 'Someone';
		const who: Who = {
			key: p.source_key,
			name,
			href: `/next/people/${encodeURIComponent(p.source_key)}`,
			phone: formatPhone(p.phone),
			email: p.email ?? null
		};
		const wards = wardsIn(p.wants_to_petition_near);
		for (const w of wards) wardSet.add(w.replace(/^Ward\s*/i, ''));

		const theirHandoffs = handoffsByPerson.get(p.source_key) ?? [];
		const sheetsOut = sheetsOutFrom(ownRows(theirHandoffs));
		const theirRequests = requestsByPerson.get(p.source_key) ?? [];
		const theirBookings = bookingsByPerson.get(p.source_key) ?? [];

		const activeBookings: BookingStateView[] = [];
		for (const b of theirBookings) {
			if (!HOLDS.has(b.state) || b.attendance === 'no-show') continue;
			const sh = shiftByKey.get(b.shift_key);
			if (!sh) continue;
			const place = resolvePlace(sh);
			const start = zonedInstant(sh.date, sh.start_time, zone);
			const isUpcoming = start > currentNow;
			const isPast = !isUpcoming;
			const plan = planByBooking.get(b.source_key) ?? null;
			const report = reportByBooking.get(b.source_key) ?? null;

			const stackSheetId =
				b.stack_sheet_id?.trim() || (plan?.stack_id ? stackById.get(plan.stack_id)?.sheet_log_id : null) || null;
			// Anything entered about its sheets in the app keeps the shift in the usual steps.
			const beforeSheetLog =
				keepsReading(group.mode) &&
				collected.fromTyped > 0 &&
				sh.date < SHEET_LOG_FROM &&
				!stackSheetId &&
				b.with_circulator !== null &&
				!filled(report?.return_how) &&
				!filled(plan?.collector) &&
				!filled(plan?.collect_on);
			const req = stackSheetId
				? (requestBySheetId.get(stackSheetId) ?? null)
				: beforeSheetLog
					? null // Another shift's Sheet log row says nothing about this one.
				: plan?.has === 'have' && isUpcoming
					? null
					: (theirRequests
							.filter((r) => !r.date_asked || r.date_asked <= sh.date)
							.sort((x, y) => y.source_row - x.source_row)[0] ?? null);

			const rawOut = req ? (handoffByKey.get(`${req.source_key}:out`) ?? null) : null;
			const rawBack = req ? (handoffByKey.get(`${req.source_key}:back`) ?? null) : null;
			const rawKeeper = req ? (handoffByKey.get(`${req.source_key}:keeper`) ?? null) : null;
			const outHandoff = rawOut && (stackSheetId || rawOut.date <= sh.date) ? rawOut : null;
			const backHandoff = rawBack && (stackSheetId || rawBack.date >= sh.date) ? rawBack : null;
			const keeperHandoff = rawKeeper && (stackSheetId || rawKeeper.date >= sh.date) ? rawKeeper : null;

			const dropped = plan ? droppedSince(theirHandoffs, todayIn(zone, plan.answered_at)) : false;
			const out = outFor(sheetsOut, plan?.has, dropped);
			const hasSheets =
				inHand({
					sheetsOut: out,
					giverKind: plan?.giver_kind ?? null,
					assignedAt: plan?.assigned_at ?? null,
					memberAtShift: plan?.giver_kind === 'member',
					shiftStarted: isPast
				}) ||
				outHandoff !== null ||
				Boolean(req?.delivered);

			const blankCount = req?.sheets_needed ?? plan?.sheets ?? DEFAULT_BLANK_COUNT;
			const whoDelivers = resolveGiverName(plan, req, b.source_key);
			const blankDueDay = plan?.giver_day ?? sh.date;
			const blankHandOff = computeBlankHandOff({
				personName: name,
				count: blankCount,
				hasSheets,
				whoDelivers,
				deliveredOn: outHandoff?.date ?? null,
				dueDay: blankDueDay,
				today
			});

			const reportedCount = report?.signatures ?? b.with_circulator ?? null;
			const hasReport =
				reportIn({
					finishedAt: report?.finished_at ?? null,
					afterDone: b.after_done,
					attendance: b.attendance,
					withCirculator: b.with_circulator,
					receipt: backHandoff !== null
				}) || reportedCount !== null;

			const isCollected = backHandoff !== null;
			const countedCount = backHandoff?.signatures ?? null;
			const whoCollects = beforeSheetLog ? null : resolveCollectorName(plan, report, req, p.source_key);
			const collectDay = req?.next_pickup ?? plan?.collect_on ?? (report?.return_when && /^\d{4}-\d{2}-\d{2}$/.test(report.return_when) ? report.return_when : null);
			const collectWhere = report?.return_where ?? backHandoff?.where_text ?? null;
			const donePickup =
				(donePickupsByPerson.get(p.source_key) ?? [])
					.filter((r) => (r.booking_key ? r.booking_key === b.source_key : r.date >= sh.date))
					.sort((x, y) => y.date.localeCompare(x.date) || (y.done_at?.getTime() ?? 0) - (x.done_at?.getTime() ?? 0))[0] ??
				null;
			const completedHandOff = computeCompletedHandOff({
				personName: name,
				count: report?.sheets ?? blankCount,
				collectedOn: backHandoff?.date ?? null,
				whoCollects,
				collectDay,
				collectWhere,
				today,
				runnerHeld: donePickup ? { by: donePickup.runner!.trim(), since: donePickup.date } : null
			});

			const view: BookingStateView = {
				booking: b,
				shift: sh,
				placeName: place.name,
				placeKey: place.key,
				start,
				isUpcoming,
				isPast,
				plan,
				report,
				request: req,
				outHandoff,
				backHandoff,
				keeperHandoff,
				hasSheets,
				blankCount,
				whoDelivers,
				blankHandOff,
				reportedCount,
				hasReport,
				beforeSheetLog,
				collected: isCollected,
				countedCount,
				whoCollects,
				collectDay,
				collectWhere,
				completedHandOff
			};
			activeBookings.push(view);
			allBookingsView.push(view);
		}

		const byShiftAsc = (a: BookingStateView, b: BookingStateView) =>
			a.shift.date.localeCompare(b.shift.date) || a.shift.start_time.localeCompare(b.shift.start_time);

		const upcoming = activeBookings.filter((b) => b.isUpcoming).sort(byShiftAsc);
		const past = activeBookings.filter((b) => b.isPast).sort(byShiftAsc);
		const unfinishedPast = past.filter((b) => b.countedCount === null && !b.beforeSheetLog);
		// Shifts counted on the Sheet log come first, so a person's facts name a count where there is one.
		const finishedPast = [
			...past.filter((b) => b.countedCount !== null),
			...past.filter((b) => b.countedCount === null && b.beforeSheetLog)
		];

		const uninterested = isUninterestedStatus(p.status);
		const awayUntil = filled(p.away_until) ? p.away_until : null;
		const restingAway = awayUntil !== null && today < awayUntil;
		const awayBackDue = awayUntil !== null && today >= awayUntil && !uninterested;
		const resting = uninterested || restingAway;

		const contacted =
			filled(p.last_contact) ||
			filled(p.welcome_sent) ||
			contactedSet.has(p.source_key) ||
			isContactedStatus(p.status);

		// Step order (mockup order):
		// 1. upcoming shift -> 3 (needs_sheets) or 4 (ready)
		// 2. oldest unfinished past shift -> 5 (waiting_report), 6 (sheets_coming), or 7 (being_counted)
		// 3. away or uninterested -> resting
		// 4. finished past shift -> 8 (done_ask_again)
		// 5. contacted -> 2 (talked)
		// 6. new -> 1 (new)
		let step: StepId;
		if (upcoming.length > 0) {
			step = upcoming[0].hasSheets ? 'ready' : 'needs_sheets';
		} else if (unfinishedPast.length > 0) {
			const b = unfinishedPast[0];
			if (!b.hasReport) step = 'waiting_report';
			else if (!b.collected) step = 'sheets_coming';
			else step = 'being_counted';
		} else if (resting) {
			step = 'resting';
		} else if (finishedPast.length > 0) {
			step = 'done_ask_again';
		} else if (contacted) {
			step = 'talked';
		} else {
			step = 'new';
		}

		const openFollowUpRow =
			(followUpsByPerson.get(p.source_key) ?? [])
				.filter((f) => f.done_at === null)
				.sort((a, b) => a.due.localeCompare(b.due))[0] ?? null;
		const openFollowUp: FollowUpView | null = openFollowUpRow
			? {
					due: openFollowUpRow.due,
					text: openFollowUpRow.text,
					how: openFollowUpRow.how ?? null,
					set_on: openFollowUpRow.set_on ?? null
				}
			: filled(p.follow_up_on)
				? {
						due: p.follow_up_on,
						text: p.next_step ?? '',
						how: null,
						set_on: null
					}
				: null;

		const theirSignups = (signupsByPerson.get(p.source_key) ?? []).sort((a, b) =>
			(a.submitted_on ?? '').localeCompare(b.submitted_on ?? '')
		);
		const firstSignup = theirSignups[0] ?? null;
		const signedUpOn = firstSignup?.submitted_on ?? null;
		const signupNoteText = firstSignup?.answers?.find((a) => filled(a.answer))?.answer?.trim() ?? null;
		const signupNote = signupNoteText ? { text: signupNoteText, from: words.signupNoteFrom(firstSignup?.came_in_by ?? null) } : null;

		const datedNotes = (notesByPerson.get(p.source_key) ?? [])
			.sort((a, b) => b.at.getTime() - a.at.getTime())
			.map((n) => ({ text: n.text, from: `Your note, ${shortDayWords(todayIn(zone, n.at))}` }));
		const organizerNotes = [...datedNotes];
		if (filled(p.notes) && !organizerNotes.some((n) => n.text.trim() === p.notes!.trim())) {
			organizerNotes.push({ text: p.notes.trim(), from: 'People notes' });
		}
		if (
			filled(p.interaction_notes) &&
			!organizerNotes.some((n) => p.interaction_notes!.includes(n.text.trim()))
		) {
			organizerNotes.push({ text: p.interaction_notes.trim(), from: 'Interaction notes' });
		}

		const star = isHighPriority(p.priority);

		const facts = buildPersonFacts({
			name,
			step,
			today,
			signedUpOn,
			followUp: openFollowUp,
			awayUntil,
			awayBackDue,
			uninterested,
			upcoming,
			unfinishedPast,
			finishedPast
		});

		const pv: PersonView = {
			person: p,
			who,
			star,
			step,
			facts,
			wards,
			wardsLine: wardsWords(wards),
			canWork: canWorkWords(p.usual_days, p.usual_times),
			address: addressWords(p.home_address, p.home_quadrant, p.zip),
			signedUpOn,
			signupNote,
			organizerNotes,
			followUp: openFollowUp,
			awayUntil,
			uninterested,
			awayBackDue,
			upcoming,
			past,
			unfinishedPast,
			finishedPast
		};
		people.push(pv);
		personByKey.set(p.source_key, pv);
	}

	// ---- Totals ----
	let reportedTotal = 0;
	let countedOnStacks = 0;
	let verifiedFromRecords = 0;
	let hasVerifiedRecord = false;
	const countedStacks = new Set<string>();
	const verifiedStacks = new Set<string>();

	for (const b of allBookingsView) {
		if (b.reportedCount !== null) reportedTotal += b.reportedCount;
		if (b.backHandoff && b.countedCount !== null && !countedStacks.has(b.backHandoff.source_key)) {
			countedStacks.add(b.backHandoff.source_key);
			countedOnStacks += b.countedCount;
		}
		if (
			b.keeperHandoff &&
			b.keeperHandoff.signatures !== null &&
			b.keeperHandoff.signatures !== undefined &&
			!verifiedStacks.has(b.keeperHandoff.source_key)
		) {
			verifiedStacks.add(b.keeperHandoff.source_key);
			verifiedFromRecords += b.keeperHandoff.signatures;
			hasVerifiedRecord = true;
		}
	}
	for (const cs of countSources) {
		reportedTotal += cs.with_circulator;
	}
	let checkedTotal = 0;
	if (batches.length > 0) {
		hasVerifiedRecord = true;
		for (const batch of batches) {
			checkedTotal += batch.checked;
			verifiedFromRecords += batch.good;
		}
	}
	const unchecked = Math.max(0, countedOnStacks - checkedTotal);
	const verified = hasVerifiedRecord ? Math.round(verifiedFromRecords) : null;
	// Counted is Home's headline, so no page can disagree with the workbook. A count typed on Home is never Verified.
	const totals = totalsItems(reportedTotal, collected.total, verified);

	// ---- Today tasks ----
	const tasks: TaskEntry[] = [];

	// 1. Calls and Rebook (one call task per person, in priority order).
	const CALL_PRIORITY: Record<string, number> = {
		ask_report: 2,
		followup: 5,
		away_back: 6,
		new: 7,
		ask_again: 10
	};
	const callEntries: (TaskEntry & { priority: number; signedUpOn: string; orderIdx: number })[] = [];

	people.forEach((pv, orderIdx) => {
		const { who, step, facts, signupNote, followUp, upcoming, unfinishedPast, finishedPast, awayBackDue } = pv;
		const shortId = pv.person.source_key.replace(/^trial:/, '');

		// Waiting for report (oldest unfinished past booking with no report).
		const noReport = unfinishedPast.find((b) => !b.hasReport);
		if (noReport) {
			callEntries.push({
				section: 'calls',
				jobKey: 'ask_report',
				priority: CALL_PRIORITY.ask_report,
				signedUpOn: '',
				orderIdx,
				task: {
					id: `call_report_${noReport.booking.source_key}`,
					who,
					title: words.askReportTitle(who.name, noReport.hasSheets, noReport.shift.date),
					sub: words.askReportSub(
						who.name,
						noReport.hasSheets,
						noReport.shift.date,
						noReport.shift.start_time,
						noReport.shift.end_time,
						noReport.placeName
					),
					step: 'waiting_report',
					action: words.askReportAction,
					finishes: false,
					facts,
					note: null,
					handOff: null,
					form: { kind: 'report', booking: noReport.booking.source_key }
				}
			});
			return;
		}

		// Follow-up due today or earlier (no upcoming shift, not resting).
		if (followUp && followUp.due <= today && upcoming.length === 0 && step !== 'resting') {
			callEntries.push({
				section: 'calls',
				jobKey: 'followup',
				priority: CALL_PRIORITY.followup,
				signedUpOn: '',
				orderIdx,
				task: {
					id: `call_followup_${shortId}`,
					who,
					title: words.followUpTitle(who.name, followUp.how),
					sub: words.followUpSub(followUp.due, followUp.text, followUp.set_on),
					step,
					action: words.followUpAction,
					finishes: false,
					facts,
					note: signupNote,
					handOff: null,
					form: { kind: 'contact', person: who.key, first: false }
				}
			});
			return;
		}

		// Away date has come.
		if (awayBackDue && upcoming.length === 0) {
			callEntries.push({
				section: 'calls',
				jobKey: 'away_back',
				priority: CALL_PRIORITY.away_back,
				signedUpOn: '',
				orderIdx,
				task: {
					id: `call_away_${shortId}`,
					who,
					title: words.awayBackTitle(who.name, who.phone, who.email),
					sub: words.awayBackSub,
					step,
					action: words.followUpAction,
					finishes: false,
					facts,
					note: signupNote,
					handOff: null,
					form: { kind: 'contact', person: who.key, first: false }
				}
			});
			return;
		}

		// Step 1: New signup.
		if (step === 'new') {
			callEntries.push({
				section: 'calls',
				jobKey: 'new',
				priority: CALL_PRIORITY.new,
				signedUpOn: pv.signedUpOn ?? '',
				orderIdx,
				task: {
					id: `call_new_${shortId}`,
					who,
					title: words.newSignupTitle(who.name),
					sub: pv.signedUpOn ? shortDayWords(pv.signedUpOn) : '',
					step: 'new',
					action: words.newSignupAction,
					finishes: false,
					facts,
					note: signupNote,
					handOff: null,
					form: { kind: 'contact', person: who.key, first: true }
				}
			});
			return;
		}

		// Step 8: Shift completed, rebook.
		if (step === 'done_ask_again' && finishedPast.length > 0) {
			const done = finishedPast[0];
			callEntries.push({
				section: 'rebook',
				jobKey: 'ask_again',
				priority: CALL_PRIORITY.ask_again,
				signedUpOn: '',
				orderIdx,
				task: {
					id: `call_again_${done.booking.source_key}`,
					who,
					title: words.rebookTitle(who.name),
					sub: done.beforeSheetLog
						? words.rebookSubEarlier(who.name, done.reportedCount ?? 0, done.shift.date)
						: words.rebookSub(who.name, done.countedCount ?? 0),
					step: 'done_ask_again',
					action: words.rebookAction,
					finishes: false,
					facts,
					note: signupNote,
					handOff: null,
					form: { kind: 'contact', person: who.key, first: false }
				}
			});
		}
	});

	callEntries.sort(
		(a, b) =>
			a.priority - b.priority ||
			(a.priority === CALL_PRIORITY.new ? b.signedUpOn.localeCompare(a.signedUpOn) : 0) ||
			a.orderIdx - b.orderIdx
	);
	for (const entry of callEntries) {
		tasks.push({ section: entry.section, jobKey: entry.jobKey, task: entry.task });
	}

	// 1b. External Messaging: upcoming bookings whose person has an email and no Confirmation chip in Shifts Emails sent.
	const pendingBooked: { pv: PersonView; b: BookingStateView }[] = [];
	for (const pv of people) {
		if (!pv.who.email) continue;
		for (const b of pv.upcoming) {
			if (!emailChips(b.booking.emails_sent).has('confirmation')) {
				pendingBooked.push({ pv, b });
			}
		}
	}
	if (pendingBooked.length > 0) {
		const count = pendingBooked.length;
		const openNeedsSheets = pendingBooked.filter(({ b }) => !b.hasSheets && b.blankHandOff.state === 'nobody').length;
		const sub =
			count === 1
				? pendingBooked[0].b.hasSheets
					? 'Has sheets.'
					: openNeedsSheets
						? 'Needs blank sheets.'
						: 'Blank sheets arranged.'
				: openNeedsSheets > 0
					? `${plural(openNeedsSheets, 'volunteer still needs', 'volunteers still need')} blank sheets.`
					: '';
		tasks.push({
			section: 'messages',
			jobKey: 'send_booked',
			people: pendingBooked.map(({ pv }) => ({ key: pv.who.key, step: pv.step })),
			task: {
				id: 'send_booked',
				who: null,
				title: `Send “You’re booked” to ${plural(count, 'person', 'people')}`,
				sub,
				step: null,
				action: 'See Who',
				finishes: false,
				facts: pendingBooked.map(({ pv, b }) => ({
					label: `${shiftWhenWords(b.shift.date, b.shift.start_time, b.shift.end_time)}, ${b.placeName}`,
					value: pv.who.name,
					href: pv.who.href
				})),
				note: null,
				handOff: null
			}
		});
	}

	// 2. Blank sheets (upcoming bookings needing sheets: nobody assigned, volunteer picking up, or unconfirmed delivery).
	const blankEntries: (TaskEntry & { sortKey: string })[] = [];
	for (const pv of people) {
		for (const b of pv.upcoming) {
			if (b.hasSheets) continue;
			const h = b.blankHandOff;
			const sortKey = `${b.shift.date}T${b.shift.start_time}`;
			if (h.state === 'nobody') {
				blankEntries.push({
					section: 'blank_sheets',
					jobKey: 'blank_sheets',
					sortKey,
					task: {
						id: `blank_${b.booking.source_key}`,
						who: pv.who,
						title: words.blankNobodyTitle(b.blankCount, pv.who.name),
						sub: words.blankNobodySub(b.shift.date, b.shift.start_time),
						step: 'needs_sheets',
						action: words.blankNobodyAction,
						finishes: false,
						facts: pv.facts,
						note: null,
						handOff: h,
						form: { kind: 'planBlank', booking: b.booking.source_key, dueDay: b.shift.date, sheets: b.blankCount }
					}
				});
			} else if (isVolunteerPickup(b.whoDelivers)) {
				blankEntries.push({
					section: 'blank_sheets',
					jobKey: 'blank_pickup',
					sortKey,
					task: {
						id: `pickup_${b.booking.source_key}`,
						who: pv.who,
						title: words.blankPickupTitle(pv.who.name, b.blankCount),
						sub: words.blankNobodySub(b.shift.date, b.shift.start_time),
						step: 'needs_sheets',
						action: words.blankPickupAction,
						finishes: true,
						facts: pv.facts,
						note: null,
						handOff: h,
						form: { kind: 'blankReceived', booking: b.booking.source_key }
					}
				});
			} else if (h.state === 'unconfirmed') {
				blankEntries.push({
					section: 'blank_sheets',
					jobKey: 'blank_unconfirmed',
					sortKey,
					task: {
						id: `confirm_blank_${b.booking.source_key}`,
						who: pv.who,
						title: words.blankUnconfirmedTitle(pv.who.name),
						sub: words.blankUnconfirmedSub(b.whoDelivers ?? 'The runner', b.blankCount, b.shift.date, b.shift.start_time),
						step: 'needs_sheets',
						action: words.blankUnconfirmedAction,
						finishes: true,
						facts: pv.facts,
						note: null,
						handOff: h,
						form: { kind: 'blankReceived', booking: b.booking.source_key }
					}
				});
			}
		}
	}
	blankEntries.sort((a, b) => a.sortKey.localeCompare(b.sortKey));
	for (const entry of blankEntries) tasks.push({ section: entry.section, jobKey: entry.jobKey, task: entry.task });

	// 3. Completed sheets to retrieve & sheets to count (ordered by booking source_row within each kind).
	const completedEntries: (TaskEntry & { kindOrder: number; rowOrder: number })[] = [];
	const bookingRowOrder = new Map(bookings.map((b, i) => [b.source_key, b.source_row || i]));

	for (const pv of people) {
		for (const b of pv.unfinishedPast) {
			if (!b.hasReport) continue;
			const rowOrder = bookingRowOrder.get(b.booking.source_key) ?? 0;
			const reported = b.reportedCount ?? 0;

			if (!b.collected) {
				const h = b.completedHandOff;
				if (h.state === 'nobody') {
					completedEntries.push({
						section: 'completed_sheets',
						jobKey: 'way_back',
						kindOrder: 2,
						rowOrder,
						task: {
							id: `wayback_${b.booking.source_key}`,
							who: pv.who,
							title: words.wayBackTitle(pv.who.name),
							sub: words.wayBackSub(pv.who.name),
							step: 'sheets_coming',
							action: words.wayBackAction,
							finishes: false,
							facts: pv.facts,
							note: null,
							handOff: h,
							form: { kind: 'planCompleted', booking: b.booking.source_key }
						}
					});
				} else if (h.held) {
					completedEntries.push({
						section: 'completed_sheets',
						jobKey: 'receive_sheets',
						kindOrder: 1,
						rowOrder,
						task: {
							id: `receive_${b.booking.source_key}`,
							who: pv.who,
							title: words.receiveHeldTitle(h.held.by, pv.who.name),
							sub: words.receiveHeldSub(pv.who.name, reported),
							step: 'sheets_coming',
							action: words.receiveAction,
							finishes: true,
							facts: pv.facts,
							note: null,
							handOff: h,
							form: { kind: 'completedReceived', booking: b.booking.source_key }
						}
					});
				} else if (isVolunteerDropoff(b.whoCollects)) {
					const plan = dropoffPlanPhrase(b.collectWhere, b.collectDay, today);
					completedEntries.push({
						section: 'completed_sheets',
						jobKey: 'receive_sheets',
						kindOrder: 1,
						rowOrder,
						task: {
							id: `receive_${b.booking.source_key}`,
							who: pv.who,
							title: words.receiveDropoffTitle(pv.who.name),
							sub: words.receiveDropoffSub(plan, pv.who.name, reported),
							step: 'sheets_coming',
							action: words.receiveAction,
							finishes: true,
							facts: pv.facts,
							note: null,
							handOff: h,
							form: { kind: 'completedReceived', booking: b.booking.source_key }
						}
					});
				} else if (h.state === 'unconfirmed') {
					completedEntries.push({
						section: 'completed_sheets',
						jobKey: 'receive_sheets',
						kindOrder: 1,
						rowOrder,
						task: {
							id: `receive_${b.booking.source_key}`,
							who: pv.who,
							title: words.receiveUnconfirmedTitle(pv.who.name, b.whoCollects ?? 'the runner'),
							sub: words.receiveUnconfirmedSub(b.whoCollects ?? 'The runner', b.collectDay ?? today, pv.who.name, reported),
							step: 'sheets_coming',
							action: words.receiveAction,
							finishes: true,
							facts: pv.facts,
							note: null,
							handOff: h,
							form: { kind: 'completedReceived', booking: b.booking.source_key }
						}
					});
				}
			} else if (b.countedCount === null) {
				completedEntries.push({
					section: 'sheets_to_count',
					jobKey: 'count_sheets',
					kindOrder: 3,
					rowOrder,
					task: {
						id: `count_${b.booking.source_key}`,
						who: pv.who,
						title: words.countTitle(pv.who.name),
						sub: words.countSub(pv.who.name, reported),
						step: 'being_counted',
						action: words.countAction,
						finishes: false,
						facts: pv.facts,
						note: null,
						handOff: null,
						form: { kind: 'count', booking: b.booking.source_key, reported: b.reportedCount }
					}
				});
			}
		}
	}
	completedEntries.sort((a, b) => a.kindOrder - b.kindOrder || a.rowOrder - b.rowOrder);
	for (const entry of completedEntries) tasks.push({ section: entry.section, jobKey: entry.jobKey, task: entry.task });

	// Campaign-wide check result task when counted signatures have not yet been checked.
	if (unchecked > 0 && countedStacks.size > 0) {
		tasks.push({
			section: 'sheets_to_count',
			jobKey: 'check_result',
			task: {
				id: 'check_result',
				who: null,
				title: words.checkResultTitle,
				sub: words.checkResultSub(unchecked),
				step: null,
				action: words.checkResultAction,
				finishes: false,
				facts: [],
				note: null,
				handOff: null,
				form: { kind: 'checkResult', waiting: unchecked }
			}
		});
	}

	// 4. Open shifts (starts today or tomorrow, after now, bookable, nobody booked).
	const bookedShiftKeys = new Set(
		bookings.filter((b) => HOLDS.has(b.state) && b.attendance !== 'no-show').map((b) => b.shift_key)
	);
	const openShiftEntries: TaskEntry[] = [];
	const sortedShifts = [...shifts].sort((a, b) => {
		const pa = resolvePlace(a).name;
		const pb = resolvePlace(b).name;
		return a.date.localeCompare(b.date) || a.start_time.localeCompare(b.start_time) || pa.localeCompare(pb);
	});
	for (const sh of sortedShifts) {
		if (sh.date < today || sh.date > tomorrow) continue;
		if (bookedShiftKeys.has(sh.source_key)) continue;
		const start = zonedInstant(sh.date, sh.start_time, zone);
		if (start <= currentNow) continue;
		const place = resolvePlace(sh);
		if (!place.bookable) continue;
		const placePriority = sh.place_priority ?? (sh.place_key ? placeByKey.get(sh.place_key)?.priority : eventByKey.get(sh.event_key ?? '')?.priority) ?? false;
		const isPriority = Boolean(sh.priority || placePriority);
		openShiftEntries.push({
			section: 'open_shifts',
			jobKey: `open_at_${place.id}`,
			placeId: place.id,
			placeName: place.name,
			shiftDate: sh.date,
			shiftStart: sh.start_time,
			shiftPriority: isPriority,
			task: {
				id: `open_shift_${sh.source_key}`,
				who: null,
				title: words.openShiftTitle(sh.date, sh.start_time, sh.end_time),
				sub: words.openShiftSub(place.name, isPriority),
				step: null,
				action: words.openShiftAction,
				finishes: false,
				facts: [],
				note: null,
				handOff: null,
				form: { kind: 'fillShift', shift: sh.source_key }
			}
		});
	}
	// Priority shifts first, preserving chronological + place order within each bucket.
	openShiftEntries.sort((a, b) => Number(Boolean(b.shiftPriority)) - Number(Boolean(a.shiftPriority)));
	tasks.push(...openShiftEntries);

	const wards = [...wardSet].sort((a, b) => Number(a) - Number(b));
	return { today, now: currentNow, people, personByKey, tasks, totals, collected, countedOnStacks, verified, wards };
}

/** Fact lines for a booking's blank sheets state. */
export function blankSheetsFact(name: string, b: BookingStateView): Fact {
	if (b.hasSheets) return { label: 'Blank sheets', value: 'Received' };
	if (b.blankHandOff.state === 'nobody') {
		return { label: 'Blank sheets', value: 'Pickup or delivery not chosen', open: true };
	}
	if (isVolunteerPickup(b.whoDelivers)) {
		return { label: 'Blank sheets', value: `Pickup: ${name} is going to pick up the sheets from you` };
	}
	return {
		label: 'Blank sheets',
		value: `Delivery: ${b.whoDelivers} is going to deliver the blank sheets to ${name}`,
		...(b.blankHandOff.state === 'unconfirmed' ? { open: true } : {})
	};
}

/** Fact line for a booking's completed sheets state. */
export function completedSheetsFact(name: string, b: BookingStateView, today: string): Fact {
	if (b.completedHandOff.held) {
		return { label: 'Completed sheets', value: `${b.completedHandOff.held.by} has the sheets for you`, open: true };
	}
	if (b.completedHandOff.state === 'nobody') {
		return { label: 'Completed sheets', value: 'Pickup or hand-off not chosen', open: true };
	}
	if (isVolunteerDropoff(b.whoCollects)) {
		const plan = dropoffPlanPhrase(b.collectWhere, b.collectDay, today);
		return {
			label: 'Completed sheets',
			value: `Hand-off: ${name} is going to hand the sheets to you${plan ? `. ${plan}` : ''}`
		};
	}
	return {
		label: 'Completed sheets',
		value: `Pickup: ${b.whoCollects} is going to pick up the sheets from ${name}`,
		...(b.completedHandOff.state === 'unconfirmed' ? { open: true } : {})
	};
}

function buildPersonFacts(input: {
	name: string;
	step: StepId;
	today: string;
	signedUpOn: string | null;
	followUp: FollowUpView | null;
	awayUntil: string | null;
	awayBackDue: boolean;
	uninterested: boolean;
	upcoming: BookingStateView[];
	unfinishedPast: BookingStateView[];
	finishedPast: BookingStateView[];
}): Fact[] {
	const { name, step, today, signedUpOn, followUp, awayUntil, awayBackDue, upcoming, unfinishedPast, finishedPast } = input;
	const followUpFact = (f: FollowUpView): Fact => {
		const due = f.due <= today;
		return {
			label: `${followUpVerb(f.how)} ${due ? 'due' : 'on'}`,
			value: shortDayWords(f.due),
			...(due ? { open: true } : {})
		};
	};
	switch (step) {
		case 'new':
			return [
				...(signedUpOn ? [{ label: 'Signed up', value: shortDayWords(signedUpOn) }] : []),
				{ label: 'First contact', value: 'Not made yet', open: true }
			];
		case 'talked': {
			if (awayBackDue && !followUp) {
				return [{ label: 'Follow-up', value: 'No longer away. Ready for a call', open: true }];
			}
			if (!followUp) return [{ label: 'Shift', value: 'None yet' }];
			const noteText = followUp.text.trim().replace(/\.$/, '');
			return [
				followUpFact(followUp),
				...(noteText ? [{ label: followUpNoteLabel(followUp.set_on), value: noteText }] : [])
			];
		}
		case 'needs_sheets': {
			const b = upcoming[0];
			return [
				{ label: 'Shift', value: `${shiftStartWords(b.shift.date, b.shift.start_time)}, ${b.placeName}` },
				blankSheetsFact(name, b)
			];
		}
		case 'ready': {
			const b = upcoming[0];
			return [
				{ label: 'Shift', value: `${shiftStartWords(b.shift.date, b.shift.start_time)}, ${b.placeName}` },
				{ label: 'Blank sheets', value: 'Received' }
			];
		}
		case 'waiting_report': {
			const b = unfinishedPast[0];
			return [
				{ label: 'Shift', value: `${shortDayWords(b.shift.date)}, ${b.placeName}` },
				b.hasSheets
					? { label: 'After-shift report', value: 'Not received yet', open: true }
					: { label: 'Blank sheets', value: 'Never arrived', open: true }
			];
		}
		case 'sheets_coming': {
			const b = unfinishedPast[0];
			return [
				{ label: 'Reported', value: signaturesCountWords(b.reportedCount ?? 0) },
				completedSheetsFact(name, b, today)
			];
		}
		case 'being_counted': {
			const b = unfinishedPast[0];
			return [
				{ label: 'Reported', value: signaturesCountWords(b.reportedCount ?? 0) },
				{ label: 'Counted', value: 'Not yet', open: true }
			];
		}
		case 'done_ask_again': {
			const b = finishedPast[0];
			const nextFact: Fact = followUp ? followUpFact(followUp) : { label: 'Next shift', value: 'None yet' };
			return [
				b.beforeSheetLog
					? { label: 'Reported', value: signaturesCountWords(b.reportedCount ?? 0) }
					: { label: 'Counted', value: signaturesCountWords(b.countedCount ?? 0) },
				nextFact
			];
		}
		case 'resting':
			return awayUntil && today < awayUntil
				? [{ label: 'Away until', value: shortDayWords(awayUntil) }]
				: [{ label: 'Status', value: 'Currently uninterested' }];
	}
}

export function profileWaitingLine(pv: PersonView, today: string): string {
	const { who, step, upcoming, unfinishedPast, awayUntil, followUp } = pv;
	if (upcoming.length > 0) {
		const b = upcoming[0];
		if (!b.hasSheets && b.blankHandOff.state === 'planned' && b.whoDelivers) {
			return `Nothing for you to do. ${b.whoDelivers} is going to deliver ${plural(b.blankCount, 'blank sheet', 'blank sheets')} to ${who.name} by ${shiftStartWords(b.shift.date, b.shift.start_time)}.`;
		}
		return `Nothing for you to do. ${who.name}’s shift is ${shiftWhenWords(b.shift.date, b.shift.start_time, b.shift.end_time)} at ${b.placeName}.`.replace(/s’s/, 's’');
	}
	if (unfinishedPast.length > 0) {
		const b = unfinishedPast[0];
		if (b.hasReport && !b.collected && !b.completedHandOff.held && b.whoCollects && !isVolunteerDropoff(b.whoCollects)) {
			const poss = /s$/i.test(who.name) ? `${who.name}’` : `${who.name}’s`;
			return `Nothing for you to do. ${b.whoCollects} is going to pick up ${poss} completed sheets next.`;
		}
	}
	if (step === 'resting') {
		if (awayUntil && today < awayUntil) {
			return `Nothing for you to do. ${who.name} is away until ${shortDayWords(awayUntil)}.`;
		}
		return `Nothing for you to do. ${who.name} is currently uninterested.`;
	}
	if (followUp && followUp.due > today) {
		return `Nothing for you to do. ${followUpVerb(followUp.how)} on ${shortDayWords(followUp.due)}.`;
	}
	if (step === 'talked') {
		return `${who.name} has no shift and no follow-up date yet, so Today’s Checklist has no task for ${who.name}.`;
	}
	return 'Nothing waiting on you right now.';
}
