/**
 * Which stop on the Pipeline a person is at (10.2), worked out from records
 * already kept and never stored (P4). Pure: no database, no clock. The caller
 * reads the records into a `PersonLine` and passes today and now.
 */
import type {
	BookingState,
	GiverKind,
	ReportReturn,
	ReturnHow,
	RunFlag,
	SheetHas
} from '../server/db/schema';
import type { Mode } from '../server/app/mode';
import { LATE, inHand, isLiveRun, outFor, nothingToBring as nothingBack, reportIn, returnPlanned, sheetsAssigned, signaturesBack } from './custody';
import { daysBetween, dayWords, shortDateWords, weekdayWords } from './dates';
import { sheetTag, type Tone } from './sheets';

export type Stop = { n: number; name: string; next: string };

/** The seven stops, as Dom settled them on 2026-12-05 (10.1). Each next line is lowercase, as Dom wrote the threads (D1): it follows "Next: ". */
export const STOPS: readonly Stop[] = [
	{ n: 1, name: 'Volunteer signed up', next: 'give them a spot' },
	{ n: 2, name: 'Volunteer assigned', next: 'assign someone to give them sheets' },
	{ n: 3, name: 'Sheets assigned to volunteer', next: 'volunteers have sheets, last check-in confirmation before they are fully committed' },
	{ n: 4, name: 'Volunteer committed and with sheets', next: "they're going to the shift; we need their after-shift report and a person assigned to pick their sheets up" },
	{ n: 5, name: 'After action: Volunteer signature collection report', next: 'we need to have a final confirmation of how the sheets are coming back to the campaign' },
	{ n: 6, name: 'Sheet return planned', next: 'confirm our sheet collectors received the sheets, and they are coming back to the campaign now' },
	{ n: 7, name: 'Signatures collected by campaign', next: 'book them again' }
];

/** S8: with the petition off, stops 3 and 6 drop and the rest are numbered by position. */
const STOPS_NO_PETITION: readonly Stop[] = [
	{ n: 1, name: 'Volunteer signed up', next: 'give them a spot' },
	{ n: 2, name: 'Volunteer assigned', next: 'check in' },
	{ n: 3, name: 'Volunteer committed', next: "they're going to the shift; we need their after-shift report" },
	{ n: 4, name: 'After action report', next: 'their report' },
	{ n: 5, name: 'Report in', next: 'book them again' }
];

/** The line for the group. The loop runs from the last stop back to 2. */
export function stopsFor(petitionOn: boolean): readonly Stop[] {
	return petitionOn ? STOPS : STOPS_NO_PETITION;
}

/** A sheet run for the person's paper: a delivery before a shift, a pickup after one. */
export type LineRun = {
	kind: 'delivery' | 'pickup';
	date: string;
	runner: string | null;
	doneAt: Date | null;
	flag: RunFlag | null;
	/** The run's planning history line. */
	plannedAt: Date | null;
	/** The run's id, so a caller can find its row again. */
	id?: string;
	/** A pickup's booking, the shift whose signatures it collects (Dom, 2026-12-06). Null or absent on rows made before the link. */
	bookingKey?: string | null;
};

/** The booking's `sheet_plan`. */
export type LinePlan = {
	has: SheetHas | null;
	answeredAt: Date;
	giverKind: GiverKind | null;
	assignedAt: Date | null;
	giverDay: string | null;
	deliverTo: string | null;
	/** The sign-up return plan. */
	returnHow: ReturnHow | null;
	returnWhere: string | null;
	collector: string | null;
	collectOn: string | null;
	/** A delivery is logged on or after the answer (`droppedSince`, B13). Absent reads as none. */
	droppedSince?: boolean;
};

/** The booking's `shift_report`, with what the caller resolved from it. */
export type LineReport = {
	went: 'yes' | 'no';
	signatures: number | null;
	goBack: 'yes' | 'maybe' | 'no' | null;
	returnHow: ReportReturn | null;
	returnWhere: string | null;
	returnWhen: string | null;
	/** The person the sheets went to on a handover: a member or a typed name. */
	handedTo: string | null;
	/** `handedTo` is a member (S7). */
	toMember: boolean;
	/** The taker of the drop spot named in `returnWhere`, from Settings. */
	spotTaker: string | null;
	finishedAt: Date | null;
	/** The report's save that gave the way back its time or its collector. */
	wayBackAt: Date | null;
};

export type LineBooking = {
	key: string;
	/** The shift's date, and its start and end as instants. */
	date: string;
	start: Date;
	end: Date;
	state: BookingState;
	/** The booking's first history line, else the read that first found it. */
	firstSeen: Date | null;
	/** When the person answered (confirmed). */
	answeredAt: Date | null;
	attendance: 'showed' | 'late' | 'no-show' | null;
	afterDone: boolean;
	withCirculator: number | null;
	inFieldHands: number | null;
	validated: number | null;
	retriever: string | null;
	/** The day (ISO, in the group's zone) the report ask for this booking was marked sent, if ever. */
	reportAskedOn?: string | null;
	/** The Sheet log row of this booking's stack. */
	pickedUpOn: string | null;
	keeperReceivedOn: string | null;
	deliveredOn: string | null;
	/** Moved: the keeper's or an organizer's receipt (C1, C2). */
	keeperReceipt: boolean;
	/** When the receipt that brought the signatures back was recorded, if known. */
	receiptAt: Date | null;
	/** Who delivers on the open stack, else the Shifts Deliverer, past W11 (`workbookGivers`). */
	workbookGiver: string | null;
	/**
	 * The Sheet log stack this booking's signatures go on (Shifts Stack ID, else
	 * its sheets plan's stack), with the stack's Signatures counted and verified,
	 * so a stack's signatures count once (`bestCount`, L-18). Absent: no stack.
	 */
	stack?: { key: string; counted: number | null; verified: number | null } | null;
	plan: LinePlan | null;
	report: LineReport | null;
};

export type PersonLine = {
	key: string;
	name: string;
	mode: Mode;
	petitionOn: boolean;
	/** People's Status is New. */
	isNew: boolean;
	/** A contact line is logged. */
	contacted: boolean;
	setupOnFile: boolean;
	signedUpAt: Date | null;
	/** What they said they can do, for stop 1's tag. */
	canDo: string | null;
	/** Sheets out on the volunteer ledger; runner stock never counts (C3). */
	sheetsOut: number;
	/** Who collects on the person's open Sheet log row (`workbookCollectors`). */
	workbookCollector: string | null;
	/** The group's overdue days setting (the built still-out rule). */
	overdueDays: number;
	bookings: LineBooking[];
	runs: LineRun[];
};

export type StopResult = {
	stop: number | null;
	since: Date | null;
	late: string | null;
	tag: { words: string; tone: Tone };
	alsoNeedsSheets: { bookingKey: string; late: boolean } | null;
	/** The booking the stop is about: the shift ahead (2 to 4), the shift out (5, 6), the last shift (7); null at 1. */
	bookingKey: string | null;
};

const DAY = 86_400_000;
const HOLDS: readonly BookingState[] = ['pencilled', 'booked', 'confirmed'];
const filled = (s: string | null | undefined): s is string => s != null && s.trim() !== '';
const isIso = (s: string | null | undefined): s is string => s != null && /^\d{4}-\d{2}-\d{2}$/.test(s);
const midnight = (iso: string) => new Date(`${iso}T00:00:00Z`);
const first = (name: string) => name.trim().split(/\s+/)[0];
/** "Fri Dec 11". */
const dayShort = (iso: string) => `${dayWords(iso).split(' ')[0]} ${shortDateWords(iso)}`;
const daysSince = (now: Date, at: Date) => (now.getTime() - at.getTime()) / DAY;
const later = (a: Date | null, b: Date | null) => (a && b ? (a > b ? a : b) : (a ?? b));

const heldDates = (p: PersonLine) => p.bookings.filter((o) => HOLDS.includes(o.state)).map((o) => o.date);

/**
 * The delivery run with a runner for a shift ahead: the latest on or before
 * its day and after the shift held before it, so an earlier shift's run never
 * names a giver for a later one.
 */
export function deliveryFor(b: LineBooking, p: PersonLine): LineRun | null {
	const prev = heldDates(p).filter((d) => d < b.date).sort().at(-1) ?? null;
	const rs = p.runs.filter(
		(r) => r.kind === 'delivery' && isLiveRun(r) && filled(r.runner) && r.date <= b.date && (prev === null || r.date > prev)
	);
	return rs.sort((x, y) => y.date.localeCompare(x.date))[0] ?? null;
}

/**
 * The pickup run for a started shift, one with a runner first. A pickup names
 * its booking when it is made (Dom, 2026-12-06), so a pickup dated after a
 * later shift still belongs to the shift it was made for. Rows made before the
 * link have none: for those only, the old date rule stands as a read fallback
 * (on or after the shift's day and before the next shift held), and it never
 * takes a run linked to another booking.
 */
export function pickupFor(b: LineBooking, p: PersonLine): LineRun | null {
	const order = (x: LineRun, y: LineRun) => Number(filled(y.runner)) - Number(filled(x.runner)) || x.date.localeCompare(y.date);
	const live = p.runs.filter((r) => r.kind === 'pickup' && isLiveRun(r));
	const linked = live.filter((r) => r.bookingKey === b.key).sort(order);
	if (linked.length > 0) return linked[0];
	const next = heldDates(p).filter((d) => d > b.date).sort()[0] ?? null;
	return live.filter((r) => !r.bookingKey && r.date >= b.date && (next === null || r.date < next)).sort(order)[0] ?? null;
}

/**
 * Time at a stop (10.2): the record that put the person there. 2: the plan's
 * answer, else the booking's first history line or first read. 3: the
 * assignment. 4: the later of that and the confirmation. 5: the shift's start.
 * 6: the save that gave the way back its time or collector, or the run's
 * planning. 7: the receipt, else the Sheet log date, else the report.
 */
export function timeAtStop(stop: number, b: LineBooking, run: LineRun | null): Date | null {
	switch (stop) {
		case 2:
			return b.plan?.answeredAt ?? b.firstSeen;
		case 3:
			return b.plan?.assignedAt ?? run?.plannedAt ?? timeAtStop(2, b, null);
		case 4:
			return later(b.answeredAt, timeAtStop(3, b, run));
		case 5:
			return b.start;
		case 6:
			return b.report?.wayBackAt ?? run?.plannedAt ?? b.report?.finishedAt ?? b.end;
		case 7: {
			const logged = [b.keeperReceivedOn, b.pickedUpOn].find(isIso);
			return b.receiptAt ?? (logged ? midnight(logged) : null) ?? b.report?.finishedAt ?? b.end;
		}
		default:
			return null;
	}
}

const receiptsOf = (b: LineBooking) => ({
	retriever: b.retriever,
	inFieldHands: b.inFieldHands,
	validated: b.validated,
	pickedUpOn: b.pickedUpOn,
	keeperReceivedOn: b.keeperReceivedOn,
	keeperReceipt: b.keeperReceipt
});

/** Got none, didn't go, or holds nothing (S13). */
const nothingToBring = (b: LineBooking) =>
	nothingBack({
		attendance: b.attendance,
		withCirculator: b.withCirculator,
		went: b.report?.went ?? null,
		signatures: b.report?.signatures ?? null,
		returnHow: b.report?.returnHow ?? null
	});

type Out = { stop: 5 | 6; b: LineBooking; since: Date | null; late: string | null; tag: { words: string; tone: Tone } };

type WayBack = { planned: boolean; gap: string | null; run: LineRun | null; since: Date | null; tag: string };

/** 9.1: whether a started shift's way back names a collector with a time. */
function wayBack(p: PersonLine, b: LineBooking, seen: Set<string> = new Set()): WayBack {
	const r = b.report;
	const plan = b.plan;
	const run = pickupFor(b, p);
	const how: ReportReturn | null = r?.returnHow ?? (plan?.returnHow === 'later' ? null : (plan?.returnHow ?? null));

	if (how === 'keep') {
		// R4: the later shift's report is the way back.
		const next = p.bookings
			.filter((o) => HOLDS.includes(o.state) && o.date > b.date && !seen.has(o.key))
			.sort((x, y) => x.date.localeCompare(y.date))[0];
		const gap = next ? `Kept for ${weekdayWords(next.date)}'s shift` : 'Kept for a later shift';
		if (next?.report) {
			const w = wayBack(p, next, new Set([...seen, b.key]));
			if (w.planned) return w;
		}
		return { planned: false, gap, run, since: null, tag: gap };
	}

	const plannedRun = run !== null && filled(run.runner) && filled(run.date);
	const res = returnPlanned({
		how,
		where: r?.returnWhere ?? plan?.returnWhere ?? null,
		when: r?.returnWhen ?? plan?.collectOn ?? null,
		keptForDay: null,
		run: run ? { runner: filled(run.runner), date: run.date } : null,
		spotTaker: r?.spotTaker ?? null,
		collector: how === 'handover' ? (r?.handedTo ?? null) : (plan?.collector ?? null),
		handoverToMember: how === 'handover' && r?.toMember === true,
		workbookCollector: p.workbookCollector
	});
	// With no way back from the volunteer, a collector the organizer or the workbook names plans it (9, synced; mirror).
	const named =
		(how === null || how === 'unsure' || how === 'handover') &&
		(plannedRun || filled(p.workbookCollector) || (filled(plan?.collector) && filled(plan?.collectOn)));
	const planned = res.planned || named;
	if (!planned) return { planned, gap: res.gap ?? 'No way back yet', run, since: null, tag: res.gap ?? 'No way back yet' };

	const where = r?.returnWhere ?? plan?.returnWhere ?? null;
	let tag: string;
	if (plannedRun && run!.doneAt) tag = `With ${first(run!.runner!)}`;
	else if (plannedRun) tag = `${first(run!.runner!)} picks up ${dayShort(run!.date)}`;
	else if (how === 'dropoff') tag = where ? `${first(p.name)} drops at the ${where}` : `${first(p.name)} drops them off`;
	else if (how === 'handover' && r?.toMember && filled(r.handedTo)) tag = `With ${first(r.handedTo)}`;
	else if (how === 'handover' && !filled(r?.handedTo) && !filled(plan?.collector) && !filled(p.workbookCollector)) tag = `${first(p.name)} brings them`;
	else {
		const who = plan?.collector ?? p.workbookCollector;
		const on = isIso(plan?.collectOn) ? ` ${dayShort(plan!.collectOn!)}` : '';
		tag = filled(who) ? `${first(who)} picks up${on}` : 'Return planned';
	}
	return { planned, gap: null, run, since: timeAtStop(6, b, run), tag };
}

/** 10.1 stop 5: "Ask sent Sunday" or "Not asked yet"; mirror asks nothing, so it reads "No report yet". */
function askTag(b: LineBooking, asks: boolean, late: string | null): { words: string; tone: Tone } {
	const tone: Tone = late ? 'act' : 'ask';
	if (!asks) return { words: 'No report yet', tone };
	return { words: b.reportAskedOn ? `Ask sent ${weekdayWords(b.reportAskedOn)}` : 'Not asked yet', tone };
}

/** Rule 1 for one started shift whose signatures are not back. */
function outstanding(p: PersonLine, b: LineBooking, today: string, now: Date): Out {
	const asks = p.mode !== 'mirror';
	const run = pickupFor(b, p);
	const isIn = reportIn({
		finishedAt: b.report?.finishedAt ?? null,
		afterDone: b.afterDone,
		attendance: b.attendance,
		withCirculator: b.withCirculator,
		receipt: run?.doneAt != null
	});
	if (!isIn) {
		const late = asks && daysSince(now, b.end) >= LATE.noReportDays ? 'No report yet' : null;
		return { stop: 5, b, since: timeAtStop(5, b, null), late, tag: askTag(b, asks, late) };
	}
	const w = wayBack(p, b);
	if (!w.planned) {
		const words = w.gap ?? 'No way back yet';
		// No time, or nobody to collect, a day after the report: every mode (10.1).
		// In mirror the report is With circulator, so the shift's end stands in for it.
		let late: string | null = null;
		if (b.report?.returnHow === 'keep') {
			const next = p.bookings
				.filter((o) => HOLDS.includes(o.state) && o.date > b.date)
				.sort((x, y) => x.date.localeCompare(y.date))[0];
			const due = next ? daysSince(now, next.end) >= LATE.noReportDays : daysSince(now, b.report.finishedAt ?? b.end) >= LATE.noTimeDays;
			if (due) late = words;
		} else {
			const days = /no time/.test(words) ? LATE.noTimeDays : LATE.noCollectorDays;
			if (daysSince(now, b.report?.finishedAt ?? b.end) >= days) late = words;
		}
		return { stop: 5, b, since: timeAtStop(5, b, null), late, tag: { words, tone: late ? 'act' : 'ask' } };
	}
	let late: string | null = null;
	const plannedDay = w.run && filled(w.run.runner) ? w.run.date : isIso(b.plan?.collectOn) ? b.plan!.collectOn : null;
	if (plannedDay && daysBetween(plannedDay, today) >= LATE.returnOverdueDays) late = 'The planned day passed';
	else if (daysBetween(b.date, today) > p.overdueDays) late = `Out ${daysBetween(b.date, today)} days`;
	return { stop: 6, b, since: w.since, late, tag: { words: w.tag, tone: late ? 'act' : 'set' } };
}

/** Rule 2's facts for a shift ahead. */
function ahead(p: PersonLine, n: LineBooking) {
	const plan = n.plan;
	const run = deliveryFor(n, p);
	// B13: sheets still out from an earlier shift do not meet a drop-off or pickup asked for this one.
	const out = outFor(p.sheetsOut, plan?.has, plan?.droppedSince ?? false);
	const assigned =
		sheetsAssigned({
			giverKind: plan?.giverKind ?? null,
			assignedAt: plan?.assignedAt ?? null,
			runPlanned: run !== null,
			workbookGiver: n.workbookGiver,
			sheetsOut: out
		}) || filled(n.deliveredOn);
	const held =
		inHand({
			sheetsOut: out,
			giverKind: plan?.giverKind ?? null,
			assignedAt: plan?.assignedAt ?? null,
			memberAtShift: plan?.giverKind === 'member',
			shiftStarted: false
		}) || filled(n.deliveredOn);
	return { assigned, held, run };
}

const result = (
	stop: number | null,
	since: Date | null,
	late: string | null,
	tag: { words: string; tone: Tone },
	alsoNeedsSheets: StopResult['alsoNeedsSheets'] = null,
	bookingKey: string | null = null
): StopResult => ({ stop, since, late, tag, alsoNeedsSheets, bookingKey });

/**
 * 10.2: rule 1, signatures not back first (5, then 6); rule 2, the next shift
 * ahead (2, 3, 4); rule 3, a past shift and none ahead (7 for `STOP7_DAYS`),
 * or never placed (1); rule 4, off the line. With the petition off the stops
 * are numbered by position (`stopsFor(false)`).
 */
export function stopOf(p: PersonLine, today: string, now: Date): StopResult {
	const held = p.bookings.filter((b) => HOLDS.includes(b.state)).sort((x, y) => x.start.getTime() - y.start.getTime());
	const started = held.filter((b) => b.start <= now);
	const next = held.find((b) => b.start > now) ?? null;
	const asks = p.mode !== 'mirror';

	// Rule 1.
	if (p.petitionOn) {
		const out = started
			.filter((b) => !signaturesBack({ ...receiptsOf(b), nothingToBring: nothingToBring(b) }))
			.map((b) => outstanding(p, b, today, now));
		const pick = out.find((o) => o.stop === 5) ?? out[0];
		if (pick) {
			let also: StopResult['alsoNeedsSheets'] = null;
			if (next && !ahead(p, next).assigned) {
				also = { bookingKey: next.key, late: daysBetween(today, next.date) <= LATE.sheetsSoonDays };
			}
			return result(pick.stop, pick.since, pick.late, pick.tag, also, pick.b.key);
		}
	} else {
		const open = started.find(
			(b) =>
				!reportIn({
					finishedAt: b.report?.finishedAt ?? null,
					afterDone: b.afterDone,
					attendance: b.attendance,
					withCirculator: b.withCirculator,
					receipt: false
				})
		);
		if (open) {
			const late = asks && daysSince(now, open.end) >= LATE.noReportDays ? 'No report yet' : null;
			return result(4, open.start, late, askTag(open, asks, late), null, open.key);
		}
	}

	// Rule 2.
	if (next) {
		if (!p.petitionOn) {
			return next.state === 'confirmed'
				? result(3, later(next.answeredAt, timeAtStop(2, next, null)), null, { words: 'Confirmed', tone: 'ready' }, null, next.key)
				: result(2, timeAtStop(2, next, null), null, { words: 'Not confirmed yet', tone: 'ask' }, null, next.key);
		}
		const { assigned, held: inHandNow, run } = ahead(p, next);
		if (!assigned) {
			const soon = daysBetween(today, next.date) <= LATE.sheetsSoonDays;
			const late = soon ? 'Shift soon, no sheets' : null;
			let tag: { words: string; tone: Tone };
			if (late) tag = { words: late, tone: 'act' };
			else if (p.mode === 'mirror' && !next.plan) tag = { words: 'No answer yet', tone: 'ask' };
			else
				tag = sheetTag({
					plan: next.plan
						? {
								has: next.plan.has,
								sheets: null,
								deliver_to: next.plan.deliverTo,
								want_by: null,
								pickup_at: null,
								giver_day: next.plan.giverDay,
								return_how: next.plan.returnHow,
								return_where: next.plan.returnWhere
							}
						: null,
					assigned: false,
					delivered: false,
					setupOnFile: p.mode === 'synced' ? p.setupOnFile : null,
					hasAddress: filled(next.plan?.deliverTo),
					shiftDate: next.date,
					today
				});
			return result(2, timeAtStop(2, next, null), late, tag, null, next.key);
		}
		if (inHandNow && next.state === 'confirmed') {
			const ready = filled(next.plan?.collector) || filled(p.workbookCollector);
			return result(4, timeAtStop(4, next, run), null, ready ? { words: 'Pickup ready', tone: 'ready' } : { words: 'Has sheets', tone: 'ready' }, null, next.key);
		}
		const day = run?.date ?? next.plan?.giverDay ?? null;
		const late = !inHandNow && day !== null && daysBetween(day, today) >= LATE.deliveredLateDays ? 'Handoff day passed, not delivered' : null;
		const tag: { words: string; tone: Tone } = late
			? { words: 'Not delivered yet', tone: 'act' }
			: inHandNow
				? { words: 'Has sheets, not confirmed', tone: 'ask' }
				: { words: 'Sheets assigned', tone: 'set' };
		return result(3, timeAtStop(3, next, run), late, tag, null, next.key);
	}

	// Rule 3.
	if (started.length > 0) {
		const reached = started.map((b) => timeAtStop(7, b, null)).reduce((a, b) => later(a, b), null);
		if (reached && daysSince(now, reached) < LATE.STOP7_DAYS) {
			const last = started[started.length - 1];
			let words = 'Signatures back';
			if (!p.petitionOn) words = 'Report in';
			else if (last.report?.went === 'no' || last.attendance === 'no-show') words = "Didn't go";
			else if (last.report?.goBack === 'yes') words = 'Worth going back: Yes';
			return result(p.petitionOn ? 7 : 5, reached, null, { words, tone: 'ready' }, null, last.key);
		}
	}
	if (held.length === 0 || (p.isNew && !p.contacted)) {
		const late =
			p.isNew && !p.contacted && p.signedUpAt && daysSince(now, p.signedUpAt) >= LATE.notCalledDays
				? `Not called in ${LATE.notCalledDays} days`
				: null;
		let tag: { words: string; tone: Tone };
		if (p.mode === 'synced' && !p.setupOnFile) tag = { words: 'Onboarding form not on file', tone: 'act' };
		else if (late) tag = { words: late, tone: 'act' };
		else tag = { words: filled(p.canDo) ? p.canDo : 'Signed up', tone: 'set' };
		return result(1, p.signedUpAt, late, tag);
	}

	// Rule 4.
	return result(null, null, null, { words: '', tone: 'set' });
}

/**
 * The job for a synced person whose Onboarding form is not on file (D12): nobody books
 * them until it is, so the next job is to send the form, or first to add its link.
 * One source for the People row and the Pipeline's stop 1.
 */
export function setupFormJob(o: { first: string; personKey: string; formLink: boolean; hasContact: boolean }): { words: string; href: string; note: string } {
	const why = `${o.first} needs the Onboarding form on file before a spot.`;
	if (!o.formLink) return { words: 'Add the Onboarding form link', href: '/settings#setup', note: `${why} Add the form's link in Settings, then send it.` };
	const href = `/messages?only=${encodeURIComponent(`setup:${o.personKey}`)}`;
	if (!o.hasContact) return { words: `Send ${o.first} the Onboarding form`, href, note: `${why} No phone or email yet: copy the message and get it to ${o.first} however you can.` };
	return { words: `Send ${o.first} the Onboarding form`, href, note: why };
}

/**
 * The short reason a late row counts under on its stop key (D2, Dom 2026-12-06):
 * "5 not called in 3 days", not "5 waited too long". Rows whose words differ
 * only by a day or a number share one reason. Pure.
 */
export function lateReason(late: string): string {
	if (/^Handoff day passed/.test(late)) return 'handoff overdue';
	if (late === 'No report yet') return `no report after ${LATE.noReportDays} days`;
	if (/^Kept for /.test(late)) return 'kept for a later shift';
	if (/^Out \d+ days$/.test(late)) return 'sheets out too long';
	if (late === 'The planned day passed') return 'planned day passed';
	return late.charAt(0).toLowerCase() + late.slice(1);
}

/** A stop's late rows as reasons with counts, the most first, then in the order met. */
export function lateReasons(lates: readonly (string | null)[]): { n: number; words: string }[] {
	const out = new Map<string, number>();
	for (const l of lates) if (l) out.set(lateReason(l), (out.get(lateReason(l)) ?? 0) + 1);
	return [...out].map(([words, n]) => ({ n, words })).sort((a, b) => b.n - a.n);
}
