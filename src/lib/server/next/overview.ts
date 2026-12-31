/**
 * Server loader for `/next/overview`: campaign-level progress, pace, daily
 * verified history, volunteer engagement, unverified signatures, and next
 * seven days of shift coverage.
 *
 * Designed for the campaign manager and the candidate: no volunteer name,
 * phone number, email address, or person key ever enters the returned object.
 * Uses `clockNow()` everywhere; never calls `new Date()`.
 */
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { HOLDS_SPOT } from '../db/schema';
import { forOrg } from '../db/scope';
import { addDays, daysBetween, shortDateWords, todayIn, zonedInstant } from '../../schedule/dates';
import { canChange, keepsReading } from '../app/mode';
import type {
	BarPiece,
	GoalInfo,
	HistoryPoint,
	HistorySeries,
	NotVerifiedBreakdown,
	Overview,
	PaceInfo,
	SignatureTotals,
	VolunteersBreakdown,
	WeekCoverage,
	WeekDay
} from '../../next/overview/types';
import { now as clockNow } from './clock';
import { loadNextState, type Group } from './state';
import { fullDayHeading, shortDayWords } from './words';

const HOLDS = new Set<string>(HOLDS_SPOT);

function numText(n: number): string {
	return Math.round(n).toLocaleString('en-US');
}

function paceAt(goalSignatures: number, paceStart: string, deadline: string, day: string): number {
	const totalDays = daysBetween(paceStart, deadline);
	if (totalDays <= 0) return goalSignatures;
	const passed = Math.max(0, Math.min(totalDays, daysBetween(paceStart, day)));
	return Math.round((goalSignatures * passed) / totalDays);
}

/** Local hour (0-23) in the group's time zone, for deciding whether today's shifts are over. */
function localHourIn(zone: string, at: Date): number {
	const raw = new Intl.DateTimeFormat('en-US', {
		timeZone: zone,
		hour: '2-digit',
		hourCycle: 'h23'
	}).format(at);
	const h = Number(raw);
	return Number.isFinite(h) ? h : 12;
}

/** Loads all campaign-level overview data for one group through `forOrg`. */
export async function overviewPage(db: Db, group: Group): Promise<Overview> {
	const currentNow = clockNow();
	const zone = group.time_zone;
	const today = todayIn(zone, currentNow);
	const scoped = forOrg(db, group.id);

	const [
		state,
		homeRows,
		goalRows,
		batches,
		countSources,
		countChanges,
		shifts,
		bookings,
		places,
		events
	] = await Promise.all([
		loadNextState(db, group),
		scoped.select(schema.home_setting),
		scoped.select(schema.goal),
		scoped.select(schema.signature_batch),
		scoped.select(schema.count_source),
		scoped.select(schema.count_change),
		scoped.select(schema.shift),
		scoped.select(schema.booking),
		scoped.select(schema.place),
		scoped.select(schema.event)
	]);

	const home = homeRows[0] ?? null;
	const appGoal = goalRows[0] ?? null;
	const readsWorkbook = keepsReading(group.mode);

	// ---- Goal & deadline ----
	// When the organizer saves a goal in the app, the app row shows right away so
	// Edit the Goal works in place; if the connected workbook's Home tab holds a
	// different value, a quiet note says so.
	let goalSignatures: number | null = null;
	let goalDeadline: string | null = null;
	let goalSource: GoalInfo['source'] = 'none';
	let workbookNote: string | null = null;

	if (appGoal && appGoal.signatures > 0) {
		goalSignatures = appGoal.signatures;
		goalDeadline = appGoal.by_date ?? (readsWorkbook ? (home?.deadline ?? null) : null);
		goalSource = 'app';
		if (readsWorkbook && home && (home.goal != null || home.deadline != null)) {
			const wbGoal = home.goal != null ? Math.round(home.goal) : null;
			const wbDeadline = home.deadline ?? null;
			const differs = (wbGoal !== null && wbGoal !== goalSignatures) || (wbDeadline !== null && wbDeadline !== goalDeadline);
			if (differs) {
				const parts = [
					wbGoal !== null ? `${numText(wbGoal)} signatures` : null,
					wbDeadline ? `by ${fullDayHeading(wbDeadline)}` : null
				].filter(Boolean);
				workbookNote = `Saved in the app only. The spreadsheet’s Home page still shows ${parts.join(' ')}.`;
			} else {
				workbookNote = 'Saved in the app only. The spreadsheet’s Home page is not edited by the app.';
			}
		}
	} else if (readsWorkbook && home && (home.goal != null || home.deadline != null)) {
		goalSignatures = home.goal != null && home.goal > 0 ? Math.round(home.goal) : null;
		goalDeadline = home.deadline ?? null;
		goalSource = goalSignatures !== null || goalDeadline !== null ? 'workbook' : 'none';
	}

	const daysLeft = goalDeadline ? Math.max(0, daysBetween(today, goalDeadline)) : null;
	const goal: GoalInfo = {
		signatures: goalSignatures,
		deadline: goalDeadline,
		deadlineWords: goalDeadline ? fullDayHeading(goalDeadline) : null,
		daysLeft,
		source: goalSource,
		workbookNote
	};

	// ---- Totals & unverified signatures ----
	let reportedFromBookings = 0;
	let hasReported = false;
	let countedFromBookings = 0;
	let hasCounted = false;
	let verifiedFromKeepers = 0;
	let hasVerified = false;
	let countedShifts = 0;
	let toCount = 0;
	let toPickUp = 0;

	const countedStacks = new Set<string>();
	const verifiedStacks = new Set<string>();
	const datedVerifiedByDay = new Map<string, number>();

	const addDatedVerified = (day: string, amount: number) => {
		if (!day || amount === 0 || day > today) return;
		datedVerifiedByDay.set(day, (datedVerifiedByDay.get(day) ?? 0) + amount);
	};

	for (const pv of state.people) {
		for (const b of [...pv.upcoming, ...pv.past]) {
			if (b.reportedCount !== null) {
				reportedFromBookings += b.reportedCount;
				hasReported = true;
			}
			if (b.backHandoff && b.countedCount !== null) {
				countedShifts += 1;
				if (!countedStacks.has(b.backHandoff.source_key)) {
					countedStacks.add(b.backHandoff.source_key);
					countedFromBookings += b.countedCount;
					hasCounted = true;
				}
			} else if (b.isPast && b.hasReport && b.countedCount === null) {
				const rep = b.reportedCount ?? 0;
				if (b.collected) toCount += rep;
				else toPickUp += rep;
			}
			if (
				b.keeperHandoff &&
				b.keeperHandoff.signatures !== null &&
				b.keeperHandoff.signatures !== undefined &&
				!verifiedStacks.has(b.keeperHandoff.source_key)
			) {
				verifiedStacks.add(b.keeperHandoff.source_key);
				verifiedFromKeepers += b.keeperHandoff.signatures;
				hasVerified = true;
				addDatedVerified(b.keeperHandoff.date, b.keeperHandoff.signatures);
			}
		}
	}

	let csReported = 0;
	let csCounted = 0;
	let csVerified = 0;
	let undatedVerified = 0;

	const changesBySource = new Map<string, (typeof countChanges)[number][]>();
	for (const ch of countChanges) {
		const list = changesBySource.get(ch.source) ?? [];
		list.push(ch);
		changesBySource.set(ch.source, list);
	}
	for (const list of changesBySource.values()) {
		list.sort((a, b) => a.on.localeCompare(b.on) || a.source_row - b.source_row);
		let prev = 0;
		for (const ch of list) {
			const delta = ch.validated - prev;
			if (delta !== 0) addDatedVerified(ch.on, delta);
			prev = ch.validated;
		}
	}

	for (const cs of countSources) {
		if (cs.with_circulator > 0) {
			csReported += cs.with_circulator;
			hasReported = true;
		}
		if (cs.in_field_hands > 0) {
			csCounted += cs.in_field_hands;
			hasCounted = true;
		}
		if (cs.validated > 0) {
			csVerified += cs.validated;
			hasVerified = true;
			if (!changesBySource.has(cs.source)) {
				if (cs.as_of && cs.as_of <= today) addDatedVerified(cs.as_of, cs.validated);
				else undatedVerified += cs.validated;
			}
		}
	}

	let batchChecked = 0;
	let batchVerified = 0;
	const hasBatches = batches.length > 0;
	if (hasBatches) {
		hasVerified = true;
		for (const batch of batches) {
			batchChecked += batch.checked;
			batchVerified += batch.good;
			addDatedVerified(batch.date, batch.good);
		}
	}

	const reported = hasReported ? Math.round(reportedFromBookings + csReported) : null;
	const counted = hasCounted ? Math.round(countedFromBookings + csCounted) : null;
	const verified = hasVerified ? Math.round(verifiedFromKeepers + csVerified + batchVerified) : null;
	const checked = hasBatches ? Math.round(batchChecked) : null;

	const totals: SignatureTotals = {
		verified,
		counted,
		reported,
		checked,
		verifiedMissing: verified === null ? 'Nobody has entered a signature checker’s result yet.' : null,
		countedMissing: counted === null ? 'No completed sheets have been counted yet.' : null,
		reportedMissing: reported === null ? 'No Signature Report has been entered yet.' : null
	};

	const toCheck =
		counted !== null ? Math.max(0, Math.round(counted - (batchChecked + verifiedFromKeepers + csVerified))) : 0;

	const notVerifiedPieces: BarPiece[] = [
		{
			id: 'toCheck',
			n: toCheck,
			label: 'counted',
			tone: 's3',
			note: 'Counted, with no result from the signature checker yet.'
		},
		{
			id: 'toCount',
			n: Math.round(toCount),
			label: 'to count',
			tone: 's2',
			note: 'On completed sheets the campaign has, still to count.'
		},
		{
			id: 'toPickUp',
			n: Math.round(toPickUp),
			label: 'to pick up',
			tone: 's1',
			note: 'On completed sheets still to pick up.'
		}
	];
	const notVerified: NotVerifiedBreakdown = {
		total: toCheck + Math.round(toCount) + Math.round(toPickUp),
		toCheck,
		toCount: Math.round(toCount),
		toPickUp: Math.round(toPickUp),
		pieces: notVerifiedPieces
	};

	// ---- Daily verified history & pace ----
	const datedDays = [...datedVerifiedByDay.keys()].sort();
	const historyStartDate = datedDays[0] ?? null;
	const campaignStart = readsWorkbook && home?.campaign_start && home.campaign_start <= today ? home.campaign_start : null;
	const paceStartDate =
		campaignStart && (!historyStartDate || campaignStart <= historyStartDate)
			? campaignStart
			: historyStartDate;
	const chartEndDate = goalDeadline && goalDeadline > today ? goalDeadline : today;
	const recentCutoff = addDays(today, -6);

	const points: HistoryPoint[] = [];
	if (historyStartDate) {
		let running = 0;
		for (let d = historyStartDate; d <= today; d = addDays(d, 1)) {
			running += datedVerifiedByDay.get(d) ?? 0;
			const ep =
				goalSignatures !== null && goalDeadline !== null && paceStartDate !== null
					? paceAt(goalSignatures, paceStartDate, goalDeadline, d)
					: null;
			points.push({
				date: d,
				label: shortDayWords(d),
				shortLabel: shortDateWords(d),
				verified: Math.round(running),
				evenPace: ep,
				recent: d >= recentCutoff
			});
		}
	}

	const recentStartDate =
		points.length > 0 ? (points.find((p) => p.recent)?.date ?? points[points.length - 1].date) : null;

	const history: HistorySeries = {
		startDate: historyStartDate,
		startWords: historyStartDate ? fullDayHeading(historyStartDate) : null,
		paceStartDate,
		paceStartShort: paceStartDate ? shortDateWords(paceStartDate) : null,
		endDate: paceStartDate ? chartEndDate : null,
		endShort: paceStartDate ? shortDateWords(chartEndDate) : null,
		endFull: goalDeadline ? fullDayHeading(goalDeadline) : paceStartDate ? fullDayHeading(chartEndDate) : null,
		recentStartDate,
		points,
		undatedNote:
			undatedVerified > 0
				? `${numText(undatedVerified)} verified ${undatedVerified === 1 ? 'signature has' : 'signatures have'} no date yet, so only dated results appear on the daily graph.`
				: null
	};

	// Pace metrics
	const toGo = goalSignatures !== null && verified !== null ? Math.max(0, goalSignatures - verified) : null;
	const neededPerDay =
		toGo !== null && daysLeft !== null ? (daysLeft > 0 ? Math.ceil(toGo / daysLeft) : toGo) : null;

	const evenPaceToday =
		goalSignatures !== null && goalDeadline !== null && paceStartDate !== null
			? paceAt(goalSignatures, paceStartDate, goalDeadline, today)
			: null;
	const behindBy = verified !== null && evenPaceToday !== null ? Math.max(0, evenPaceToday - verified) : 0;
	const aheadBy = verified !== null && evenPaceToday !== null ? Math.max(0, verified - evenPaceToday) : 0;

	let statusWords: string | null = null;
	let statusShort: string | null = null;
	if (verified !== null && goalSignatures !== null) {
		if (toGo === 0) {
			statusWords = 'Goal reached';
			statusShort = 'Goal reached';
		} else if (evenPaceToday !== null) {
			if (behindBy > 0) {
				statusWords = `${numText(behindBy)} behind an even pace`;
				statusShort = `${numText(behindBy)} behind`;
			} else if (aheadBy > 0) {
				statusWords = `${numText(aheadBy)} ahead of an even pace`;
				statusShort = `${numText(aheadBy)} ahead`;
			} else {
				statusWords = 'On an even pace';
				statusShort = 'On an even pace';
			}
		}
	}

	let perDayLately: number | null = null;
	if (points.length > 0 && verified !== null) {
		const latestDated = points[points.length - 1].verified;
		const sevenDaysBefore = addDays(today, -7);
		const priorPoint = points.find((p) => p.date === sevenDaysBefore);
		const verifiedBeforeWindow = priorPoint
			? priorPoint.verified
			: points[0].date > sevenDaysBefore
				? 0
				: latestDated;
		perDayLately = Math.max(0, Math.round((latestDated - verifiedBeforeWindow) / 7));
	}

	let perShift = 0;
	if (countedShifts > 0 && counted !== null && verified !== null && checked !== null && checked > 0) {
		perShift = Math.round((counted / countedShifts) * (verified / checked));
	} else if (countedShifts > 0 && counted !== null && verified !== null) {
		perShift = Math.round(counted / countedShifts);
	}
	const shiftsNeeded = perShift > 0 && toGo !== null && toGo > 0 ? Math.ceil(toGo / perShift) : 0;

	const pace: PaceInfo = {
		statusWords,
		statusShort,
		evenPace: evenPaceToday,
		behindBy,
		aheadBy,
		toGo,
		neededPerDay,
		perDayLately,
		perShift,
		shiftsNeeded
	};

	// ---- Volunteers breakdown ----
	let engaged = 0;
	let aboutTo = 0;
	let askAgain = 0;
	let resting = 0;
	for (const pv of state.people) {
		if (pv.step === 'new' || pv.step === 'talked') aboutTo += 1;
		else if (pv.step === 'done_ask_again') askAgain += 1;
		else if (pv.step === 'resting') resting += 1;
		else engaged += 1;
	}
	const volunteerPieces: BarPiece[] = [
		{
			id: 'engaged',
			n: engaged,
			label: 'engaged',
			tone: 's4',
			note: 'Booked, collecting signatures, or returning completed sheets to the campaign.'
		},
		{
			id: 'aboutTo',
			n: aboutTo,
			label: 'about to be engaged',
			tone: 's2',
			note: 'Signed up or contacted, with no shift booked yet.'
		},
		{
			id: 'askAgain',
			n: askAgain,
			label: 'ready to rebook',
			tone: 's1',
			note: 'Finished a shift and ready to book another shift.'
		},
		{
			id: 'resting',
			n: resting,
			label: 'temporarily unavailable',
			tone: 'muted',
			note: 'Away until a set date or currently uninterested.'
		}
	];
	const volunteers: VolunteersBreakdown = {
		total: state.people.length,
		engaged,
		aboutTo,
		askAgain,
		resting,
		pieces: volunteerPieces
	};

	// ---- Next seven days shift coverage ----
	const placeByKey = new Map(places.map((p) => [p.source_key, p]));
	const eventByKey = new Map(events.map((e) => [e.source_key, e]));

	const bookedByShift = new Map<string, number>();
	for (const b of bookings) {
		if (!HOLDS.has(b.state) || b.attendance === 'no-show') continue;
		bookedByShift.set(b.shift_key, (bookedByShift.get(b.shift_key) ?? 0) + 1);
	}

	const isBookableAndPriority = (sh: (typeof shifts)[number]) => {
		if (sh.place_key) {
			const pl = placeByKey.get(sh.place_key);
			return {
				bookable: sh.offered ?? pl?.send_volunteers ?? true,
				priority: Boolean(sh.priority || sh.place_priority || pl?.priority)
			};
		}
		if (sh.event_key) {
			const ev = eventByKey.get(sh.event_key);
			return {
				bookable: sh.offered ?? ev?.bookable ?? true,
				priority: Boolean(sh.priority || sh.place_priority || ev?.priority)
			};
		}
		return {
			bookable: sh.offered ?? true,
			priority: Boolean(sh.priority || sh.place_priority)
		};
	};

	const hasRemainingTodayShift = shifts.some((sh) => {
		if (sh.date !== today) return false;
		if (!isBookableAndPriority(sh).bookable) return false;
		return zonedInstant(sh.date, sh.start_time, zone) > currentNow;
	});
	const firstDay = hasRemainingTodayShift || localHourIn(zone, currentNow) < 19 ? today : addDays(today, 1);

	const days: WeekDay[] = [];
	let weekShifts = 0;
	let weekWithSomeone = 0;
	let weekOpen = 0;
	let weekPriorityEmpty = 0;

	for (let offset = 0; offset < 7; offset++) {
		const date = addDays(firstDay, offset);
		let dayShifts = 0;
		let dayWithSomeone = 0;
		let dayOpen = 0;
		let dayPriorityEmpty = 0;

		for (const sh of shifts) {
			if (sh.date !== date) continue;
			const meta = isBookableAndPriority(sh);
			if (!meta.bookable) continue;
			const start = zonedInstant(sh.date, sh.start_time, zone);
			if (date === today && start <= currentNow) continue;
			const booked = bookedByShift.get(sh.source_key) ?? 0;
			dayShifts += 1;
			if (booked > 0) {
				dayWithSomeone += 1;
			} else {
				dayOpen += 1;
				if (meta.priority) dayPriorityEmpty += 1;
			}
		}

		days.push({
			date,
			label: shortDayWords(date),
			shifts: dayShifts,
			withSomeone: dayWithSomeone,
			open: dayOpen,
			priorityEmpty: dayPriorityEmpty
		});
		weekShifts += dayShifts;
		weekWithSomeone += dayWithSomeone;
		weekOpen += dayOpen;
		weekPriorityEmpty += dayPriorityEmpty;
	}

	const week: WeekCoverage = {
		shifts: weekShifts,
		withSomeone: weekWithSomeone,
		open: weekOpen,
		priorityEmpty: weekPriorityEmpty,
		days
	};

	return {
		campaignName: group.name?.trim() || 'Campaign',
		today,
		todayWords: fullDayHeading(today),
		canEditGoal: canChange(group.mode),
		readsWorkbook,
		goal,
		totals,
		pace,
		history,
		volunteers,
		notVerified,
		week
	};
}
