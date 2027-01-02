/**
 * Server loader for `/next/signatures`: builds the proportional signature bar,
 * behind-piece volunteer/checker lists, Do Next sheet & signature task groups,
 * Sheets to Pick Up, Volunteers Collecting Next, signature checker results by
 * day (no volunteer names), shift records with recorder attribution, and
 * Runners.
 *
 * Every signature total comes from `loadNextState` so it equals Today's
 * Checklist to the last signature, and a single Sheet log stack covering
 * multiple shifts is never counted twice.
 */
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { canChange } from '../app/mode';
import { wardsIn } from '../../schedule/wards';
import type { Task } from '../../next/types';
import type {
	BarPieceKey,
	BehindPieceData,
	BehindVolunteerRow,
	CheckerResultRow,
	CollectingNextRow,
	PickUpRow,
	RecordFilterId,
	RunnerDeliveryItem,
	RunnerHoldingItem,
	RunnerPickupItem,
	RunnerSummary,
	ShiftRecordRow,
	SignatureBarPiece,
	SignaturesDoNextGroup,
	SignaturesListKind,
	SignaturesPageData
} from '../../next/signatures/types';
import { loadNextState, type BookingStateView, type Group, type PersonView } from './state';
import {
	beforeSheetLogWords,
	dropoffPlanPhrase,
	joinNames,
	possessive,
	shiftStartWords,
	shiftWhenWords,
	shortDayWords,
	signaturesCountWords
} from './words';

const CHECKER_WHY =
	'The signature checker looks at all the sheets together, so a verified number belongs to the campaign, not to one volunteer.';

const VALID_PIECES = new Set<BarPieceKey>(['verified', 'notValid', 'toCheck', 'missing', 'toCount', 'toPickUp']);
const VALID_LISTS = new Set<SignaturesListKind>(['reported', 'counted', 'verified']);
const VALID_FILTERS = new Set<RecordFilterId>(['reported', 'counted', 'uncounted', 'lower']);

const isVolunteerPickup = (who: string | null | undefined) => (who ?? '').trim().toLowerCase() === 'volunteer picks up';
const isVolunteerDropoff = (who: string | null | undefined) => (who ?? '').trim().toLowerCase() === 'volunteer drops off';
const normName = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();
const numText = (n: number) => Math.round(n).toLocaleString('en-US');

export type SignaturesQuery = {
	piece?: string | null;
	list?: string | null;
	filter?: string | null;
	ward?: string | null;
	q?: string | null;
};

export function parseBarPiece(raw: string | null | undefined): BarPieceKey | null {
	if (!raw) return null;
	return VALID_PIECES.has(raw as BarPieceKey) ? (raw as BarPieceKey) : null;
}

export function parseListKind(raw: string | null | undefined): SignaturesListKind | null {
	if (!raw) return null;
	return VALID_LISTS.has(raw as SignaturesListKind) ? (raw as SignaturesListKind) : null;
}

export function parseRecordFilter(raw: string | null | undefined, list: SignaturesListKind | null): RecordFilterId {
	if (raw && VALID_FILTERS.has(raw as RecordFilterId)) return raw as RecordFilterId;
	if (list === 'counted') return 'counted';
	return 'reported';
}

function completedWaySentence(pv: PersonView, b: BookingStateView, today: string): string {
	if (b.collected) {
		if (isVolunteerDropoff(b.whoCollects) || !b.whoCollects) {
			return `${pv.who.name} handed completed sheets to you.`;
		}
		return `${b.whoCollects} brought completed sheets to you.`;
	}
	if (b.completedHandOff.held) {
		return `${b.completedHandOff.held.by} has completed sheets.`;
	}
	if (isVolunteerDropoff(b.whoCollects)) {
		const plan = dropoffPlanPhrase(b.collectWhere, b.collectDay, today);
		return `${pv.who.name} is going to hand completed sheets to you.${plan ? ` ${plan}.` : ''}`;
	}
	if (b.whoCollects) {
		return `${b.whoCollects} is going to pick up completed sheets${b.collectDay ? ` by ${shortDayWords(b.collectDay)}` : ''}.`;
	}
	return 'Nobody is picking up completed sheets yet.';
}

function pickUpWhereSentence(pv: PersonView, b: BookingStateView, today: string): string {
	if (b.completedHandOff.held) {
		const holder = b.completedHandOff.held.by;
		return `With ${holder}. ${holder} is going to hand completed sheets to you.`;
	}
	if (isVolunteerDropoff(b.whoCollects)) {
		const plan = dropoffPlanPhrase(b.collectWhere, b.collectDay, today);
		return `With ${pv.who.name}. ${pv.who.name} is going to hand completed sheets to you.${plan ? ` ${plan}.` : ''}`;
	}
	if (b.whoCollects) {
		const when = b.collectDay ? ` by ${shortDayWords(b.collectDay)}` : '';
		const where = b.collectWhere ? ` at ${b.collectWhere}` : '';
		return `With ${pv.who.name}. ${b.whoCollects} is going to pick up completed sheets${when}${where}.`;
	}
	return `With ${pv.who.name}. Nobody is picking up completed sheets yet.`;
}

function buildReportedToCountedWhy(input: {
	reported: number;
	counted: number;
	toPickUp: number;
	toCount: number;
	missing: number;
	extra: number;
	/** Counted with no Signature Report: typed on Home, or on a Sheet log row no shift uses. */
	other: number;
}): string {
	const { reported, counted, toPickUp, toCount, missing, extra, other } = input;
	if (reported === 0 && counted === 0) {
		return 'No Signature Reports or hand counts yet.';
	}
	if (reported === counted && extra === 0 && other === 0 && missing === 0 && toPickUp === 0 && toCount === 0) {
		return 'Reported and Counted match.';
	}
	const parts: string[] = [];
	if (toPickUp > 0) parts.push(`${numText(toPickUp)} to pick up`);
	if (toCount > 0) parts.push(`${numText(toCount)} to count`);
	if (missing > 0) parts.push(`${numText(missing)} missing from counted sheets`);
	if (extra > 0) parts.push(`${numText(extra)} more counted than reported`);
	if (other > 0) parts.push(`${numText(other)} from other campaign counts`);

	if (reported > counted) {
		const diff = reported - counted;
		return `Counted is ${numText(diff)} less than Reported: ${parts.join(', ')}.`;
	}
	if (counted > reported) {
		const diff = counted - reported;
		return parts.length > 0
			? `Counted is ${numText(diff)} higher than Reported: ${parts.join(', ')}.`
			: `Counted is ${numText(diff)} higher than Reported.`;
	}
	return parts.length > 0
		? `Reported and Counted are equal overall (${parts.join(', ')}).`
		: 'Reported and Counted match.';
}

function buildCountedToVerifiedWhy(input: {
	counted: number;
	verified: number | null;
	notValid: number;
	toCheck: number;
}): string {
	const { counted, verified, notValid, toCheck } = input;
	if (counted === 0 && (verified === null || verified === 0)) {
		return 'No counted signatures for the signature checker yet.';
	}
	if (verified === null) {
		return `No signature checker results have been entered yet, so all ${numText(counted)} counted ${counted === 1 ? 'signature is' : 'signatures are'} waiting for a check.`;
	}
	if (counted === verified && notValid === 0 && toCheck === 0) {
		return 'Every counted signature is verified.';
	}
	const parts: string[] = [];
	if (notValid > 0) parts.push(`${numText(notValid)} checked, but not valid`);
	if (toCheck > 0) parts.push(`${numText(toCheck)} counted, not checked yet`);
	if (counted > verified && parts.length > 0) {
		return `Verified is ${numText(counted - verified)} less than Counted: ${parts.join(', ')}.`;
	}
	if (verified > counted) {
		return `Verified is ${numText(verified - counted)} higher than Counted from earlier sheets.`;
	}
	return 'Every counted signature has a signature checker result.';
}

export async function signaturesPage(db: Db, group: Group, query: SignaturesQuery = {}): Promise<SignaturesPageData> {
	const scoped = forOrg(db, group.id);
	const [state, batches, countSources, members, changes, places, events] = await Promise.all([
		loadNextState(db, group),
		scoped.select(schema.signature_batch),
		scoped.select(schema.count_source),
		scoped.select(schema.member),
		scoped.select(schema.change),
		scoped.select(schema.place),
		scoped.select(schema.event)
	]);

	const memberNameByEmail = new Map(
		members.map((m) => [m.email.trim().toLowerCase(), m.name?.trim() || m.email.split('@')[0]])
	);
	const placeWardsByKey = new Map<string, string[]>();
	for (const pl of places) {
		placeWardsByKey.set(
			pl.source_key,
			wardsIn(pl.area).map((w) => w.replace(/^Ward\s*/i, ''))
		);
	}
	for (const ev of events) {
		placeWardsByKey.set(
			ev.source_key,
			wardsIn(ev.area).map((w) => w.replace(/^Ward\s*/i, ''))
		);
	}

	// Latest non-undone recorder per table/record_key from the change log.
	const recorderByKey = new Map<string, string>();
	const sortedChanges = [...changes]
		.filter((c) => c.undone_at === null)
		.sort((a, b) => b.at.getTime() - a.at.getTime());
	for (const c of sortedChanges) {
		const k = `${c.table_name}:${c.record_key}`;
		if (recorderByKey.has(k)) continue;
		const email = c.by.trim().toLowerCase();
		recorderByKey.set(k, memberNameByEmail.get(email) ?? c.by.trim());
	}

	const resolveAnsweredBy = (answeredBy: string | null | undefined, volunteerName: string): string => {
		if (!answeredBy) return 'From the spreadsheet';
		const raw = answeredBy.trim();
		if (!raw) return 'From the spreadsheet';
		if (raw.startsWith('volunteer:')) return volunteerName;
		return memberNameByEmail.get(raw.toLowerCase()) ?? raw;
	};

	// Map active checklist tasks by bookingKey so rows in tables and Runners reuse exact tasks.
	const taskById = new Map<string, Task>();
	const taskByBooking = new Map<string, Task>();
	for (const entry of state.tasks) {
		taskById.set(entry.task.id, entry.task);
		const f = entry.task.form;
		if (f && 'booking' in f && !taskByBooking.has(f.booking)) {
			taskByBooking.set(f.booking, entry.task);
		}
	}

	// ---- Totals directly from loadNextState (guarantees exact equality with Today's Checklist) ----
	const reportedTotal = state.totals.find((t) => t.label === 'Reported')?.n ?? 0;
	const countedTotal = state.totals.find((t) => t.label === 'Counted')?.n ?? 0;
	const verifiedTotal = state.totals.find((t) => t.label === 'Verified')?.n ?? null;
	const verifiedNum = verifiedTotal ?? 0;

	// ---- Group bookings by counted stack so a multi-shift stack is never counted twice ----
	type BookingWithPerson = { pv: PersonView; b: BookingStateView };
	const allBookings: BookingWithPerson[] = [];
	for (const pv of state.people) {
		for (const b of [...pv.upcoming, ...pv.past]) {
			allBookings.push({ pv, b });
		}
	}

	const countedByStack = new Map<
		string,
		{
			stackKey: string;
			counted: number;
			items: BookingWithPerson[];
			handoff: NonNullable<BookingStateView['backHandoff']>;
		}
	>();
	const keeperVerifiedStacks = new Set<string>();
	let verifiedFromKeepers = 0;

	let toCountTotal = 0;
	let toPickUpTotal = 0;
	// Reported before the Sheet log took over: already in a count typed on Home.
	let earlierTotal = 0;
	let earlierShifts = 0;
	const toCountRows: BehindVolunteerRow[] = [];
	const toPickUpRows: BehindVolunteerRow[] = [];

	for (const item of allBookings) {
		const { pv, b } = item;
		if (b.backHandoff && b.countedCount !== null) {
			const stackKey = b.backHandoff.source_key;
			const existing = countedByStack.get(stackKey);
			if (existing) {
				existing.items.push(item);
			} else {
				countedByStack.set(stackKey, {
					stackKey,
					counted: b.countedCount,
					items: [item],
					handoff: b.backHandoff
				});
			}
		} else if (b.beforeSheetLog) {
			earlierTotal += b.reportedCount ?? 0;
			earlierShifts += 1;
		} else if (b.reportedCount !== null) {
			const rep = b.reportedCount;
			const row: BehindVolunteerRow = {
				id: b.booking.source_key,
				bookingKey: b.booking.source_key,
				who: pv.who,
				shift: `${shiftWhenWords(b.shift.date, b.shift.start_time, b.shift.end_time)}, ${b.placeName}`,
				way: completedWaySentence(pv, b, state.today),
				reported: rep,
				counted: null,
				n: rep,
				carrier: !b.collected && b.whoCollects && !isVolunteerDropoff(b.whoCollects) ? b.whoCollects : null,
				task: taskByBooking.get(b.booking.source_key) ?? null
			};
			if (b.collected) {
				toCountTotal += rep;
				if (rep > 0) toCountRows.push(row);
			} else {
				toPickUpTotal += rep;
				if (rep > 0) toPickUpRows.push(row);
			}
		}

		if (
			b.keeperHandoff &&
			b.keeperHandoff.signatures !== null &&
			b.keeperHandoff.signatures !== undefined &&
			!keeperVerifiedStacks.has(b.keeperHandoff.source_key)
		) {
			keeperVerifiedStacks.add(b.keeperHandoff.source_key);
			verifiedFromKeepers += b.keeperHandoff.signatures;
		}
	}

	let missingFromBookings = 0;
	let extraFromBookings = 0;
	const missingRows: BehindVolunteerRow[] = [];

	for (const stack of countedByStack.values()) {
		const stackReported = stack.items.reduce((sum, x) => sum + (x.b.reportedCount ?? 0), 0);
		if (stackReported > stack.counted) {
			const diff = stackReported - stack.counted;
			missingFromBookings += diff;
			// Sort shifts in stack chronologically for clear display.
			const ordered = [...stack.items].sort(
				(a, b) => a.b.shift.date.localeCompare(b.b.shift.date) || a.b.shift.start_time.localeCompare(b.b.shift.start_time)
			);
			const primary = ordered[0];
			const shiftLabel =
				ordered.length === 1
					? `${shiftWhenWords(primary.b.shift.date, primary.b.shift.start_time, primary.b.shift.end_time)}, ${primary.b.placeName}`
					: `${ordered.length} shifts on one stack (${ordered.map((x) => `${shortDayWords(x.b.shift.date)}, ${x.b.placeName}`).join('; ')})`;
			const carrier =
				primary.b.whoCollects && !isVolunteerDropoff(primary.b.whoCollects) ? primary.b.whoCollects : null;
			missingRows.push({
				id: stack.stackKey,
				bookingKey: primary.b.booking.source_key,
				who: primary.pv.who,
				shift: shiftLabel,
				way: completedWaySentence(primary.pv, primary.b, state.today),
				reported: stackReported,
				counted: stack.counted,
				n: diff,
				carrier,
				task: null
			});
		} else if (stack.counted > stackReported) {
			extraFromBookings += stack.counted - stackReported;
		}
	}

	// Counts with no booking on these pages: typed on Home, or counted on a Sheet log row no shown shift uses.
	let sourceReported = 0;
	for (const cs of countSources) {
		sourceReported += cs.with_circulator;
	}
	const sourceCounted = Math.max(0, countedTotal - state.countedOnStacks);
	const inSources = sourceReported + earlierTotal;
	const missingFromSources = Math.max(0, inSources - sourceCounted);
	const extraFromSources = Math.max(0, sourceCounted - inSources);

	const missingTotal = missingFromBookings + missingFromSources;
	const extraTotal = extraFromBookings + extraFromSources;

	// ---- Checker results by day (no volunteer names) ----
	let batchChecked = 0;
	let batchVerified = 0;
	const checkerRows: CheckerResultRow[] = [...batches]
		.sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
		.map((batch) => {
			batchChecked += batch.checked;
			batchVerified += batch.good;
			return {
				id: batch.id,
				date: batch.date,
				dayWords: shortDayWords(batch.date),
				checked: batch.checked,
				verified: batch.good,
				notValid: Math.max(0, batch.checked - batch.good),
				recordedBy: recorderByKey.get(`signature_batch:${batch.id}`) ?? 'Campaign team'
			};
		});

	const otherVerified = verifiedFromKeepers;
	const effectiveChecked = batchChecked + otherVerified;
	const notValidTotal = Math.max(0, batchChecked - batchVerified);
	const toCheckTotal = Math.max(0, countedTotal - effectiveChecked);

	const checkerOther =
		otherVerified > 0
			? {
					label: 'Other campaign counts',
					checked: otherVerified,
					verified: otherVerified,
					notValid: 0
				}
			: null;

	const checker: SignaturesPageData['checker'] = {
		why: CHECKER_WHY,
		unchecked: toCheckTotal,
		uncheckedWords:
			toCheckTotal > 0
				? `${numText(toCheckTotal)} counted ${toCheckTotal === 1 ? 'signature has' : 'signatures have'} no result yet.`
				: 'Every counted signature has a result.',
		rows: checkerRows,
		other: checkerOther,
		totals: {
			checked: batchChecked + (checkerOther?.checked ?? 0),
			verified: verifiedNum,
			notValid: notValidTotal
		}
	};

	// Sort behind lists largest first, then alphabetically.
	const byCountDesc = (a: BehindVolunteerRow, b: BehindVolunteerRow) =>
		b.n - a.n || a.who.name.localeCompare(b.who.name);
	missingRows.sort(byCountDesc);
	toCountRows.sort(byCountDesc);
	toPickUpRows.sort(byCountDesc);

	// Missing carrier breakdown sentence (like mockup `sigs-by`).
	let missingByCarrierNote: string | null = null;
	if (missingRows.length > 0) {
		const byCarrier = new Map<string, number>();
		for (const r of missingRows) {
			const key = r.carrier ?? '';
			byCarrier.set(key, (byCarrier.get(key) ?? 0) + r.n);
		}
		const carrierParts = [...byCarrier.entries()]
			.sort((a, b) => b[1] - a[1])
			.map(([carrier, n]) =>
				carrier
					? `${numText(n)} from completed sheets ${carrier} brought to you`
					: `${numText(n)} from completed sheets volunteers handed to you`
			);
		if (missingFromSources > 0) {
			carrierParts.push(`${numText(missingFromSources)} from other campaign counts`);
		}
		missingByCarrierNote = `${joinNames(carrierParts)}.`;
	}

	const pieces: SignatureBarPiece[] = [
		{
			key: 'verified',
			tone: 's4',
			name: 'verified',
			heading: 'Verified',
			n: verifiedNum,
			why: 'Counted, and verified by the signature checker.',
			kind: 'checker'
		},
		{
			key: 'notValid',
			tone: 'gone',
			name: 'checked, but not valid',
			heading: 'Checked, but Not Valid',
			n: notValidTotal,
			why: 'Counted, but not verified by the signature checker.',
			kind: 'checker'
		},
		{
			key: 'toCheck',
			tone: 's3',
			name: 'counted, not checked yet',
			heading: 'Counted, Not Checked Yet',
			n: toCheckTotal,
			why: 'Counted, with no result from the signature checker yet.',
			kind: 'unchecked'
		},
		{
			key: 'missing',
			tone: 'muted',
			name: 'missing',
			heading: 'Missing',
			n: missingTotal,
			why: 'Reported, but not on the completed sheets counted by hand.',
			kind: 'volunteers'
		},
		{
			key: 'toCount',
			tone: 's2',
			name: 'to count',
			heading: 'to Count',
			n: toCountTotal,
			why: 'Reported. Completed sheets are with the campaign, still to count.',
			kind: 'volunteers'
		},
		{
			key: 'toPickUp',
			tone: 's1',
			name: 'to pick up',
			heading: 'to Pick Up',
			n: toPickUpTotal,
			why: 'Reported. Completed sheets have not reached the campaign yet.',
			kind: 'volunteers'
		}
	];

	const behind: SignaturesPageData['behind'] = {
		missing: {
			key: 'missing',
			rows: missingRows,
			before: missingFromSources,
			byCarrierNote: missingByCarrierNote
		},
		toCount: {
			key: 'toCount',
			rows: toCountRows,
			before: 0,
			byCarrierNote: null
		},
		toPickUp: {
			key: 'toPickUp',
			rows: toPickUpRows,
			before: 0,
			byCarrierNote: null
		}
	};

	const extraParts: string[] = [];
	if (extraFromBookings > 0) {
		extraParts.push(
			extraFromBookings === 1
				? '1 more signature was counted than reported.'
				: `${numText(extraFromBookings)} more signatures were counted than reported.`
		);
	}
	if (extraFromSources > 0) {
		extraParts.push(
			extraFromSources === 1
				? '1 counted signature came from other campaign counts, with no Signature Report.'
				: `${numText(extraFromSources)} counted signatures came from other campaign counts, with no Signature Report.`
		);
	}
	const extraWords = extraParts.length > 0 ? extraParts.join(' ') : null;

	const earlierWords =
		earlierShifts > 0
			? ` ${earlierShifts === 1 ? '1 shift' : `${numText(earlierShifts)} shifts`} with ${numText(earlierTotal)} ${earlierTotal === 1 ? 'signature' : 'signatures'} reported ${earlierShifts === 1 ? 'has' : 'have'} nothing to pick up. ${beforeSheetLogWords(state.collected.tally)}.`
			: '';
	const reportedToCountedWhy = buildReportedToCountedWhy({
		reported: reportedTotal,
		counted: countedTotal,
		toPickUp: toPickUpTotal,
		toCount: toCountTotal,
		missing: missingTotal,
		extra: extraFromBookings,
		other: extraFromSources
	}) + earlierWords;
	const countedToVerifiedWhy = buildCountedToVerifiedWhy({
		counted: countedTotal,
		verified: verifiedTotal,
		notValid: notValidTotal,
		toCheck: toCheckTotal
	});

	// ---- Do Next task groups (same tasks as Today's Checklist for sheets & signatures) ----
	const bookingByKey = new Map(allBookings.map((x) => [x.b.booking.source_key, x]));
	const taskReportedCount = (task: Task): number => {
		const f = task.form;
		if (!f || !('booking' in f)) return 0;
		return bookingByKey.get(f.booking)?.b.reportedCount ?? 0;
	};
	const taskShiftSort = (task: Task): string => {
		const f = task.form;
		if (!f || !('booking' in f)) return '9999-99-99';
		const sh = bookingByKey.get(f.booking)?.b.shift;
		return sh ? `${sh.date}T${sh.start_time}` : '9999-99-99';
	};

	const inSheetTasks = state.tasks
		.filter((e) => e.jobKey === 'way_back' || e.jobKey === 'receive_sheets')
		.map((e) => e.task)
		.sort((a, b) => taskReportedCount(b) - taskReportedCount(a));
	const countTasks = state.tasks
		.filter((e) => e.jobKey === 'count_sheets')
		.map((e) => e.task)
		.sort((a, b) => taskReportedCount(b) - taskReportedCount(a));
	const reportTasks = state.tasks
		.filter((e) => e.jobKey === 'ask_report')
		.map((e) => e.task);
	const outBlankTasks = state.tasks
		.filter((e) => e.jobKey === 'blank_sheets' || e.jobKey === 'blank_pickup' || e.jobKey === 'blank_unconfirmed')
		.map((e) => e.task)
		.sort((a, b) => taskShiftSort(a).localeCompare(taskShiftSort(b)));

	const doNext: SignaturesDoNextGroup[] = [
		{ id: 'in', lane: 'in', title: 'Get the Sheets', tasks: inSheetTasks },
		{ id: 'count', lane: 'in', title: 'Count the Signatures', tasks: countTasks },
		{ id: 'report', lane: 'in', title: 'After-Shift Reports', tasks: reportTasks },
		{ id: 'out', lane: 'out', title: 'Volunteers Without Blank Sheets', tasks: outBlankTasks }
	];

	// ---- Sheets to Pick Up (reported first, then past shifts with no report yet left out of total) ----
	const pickUpReported: PickUpRow[] = [];
	const pickUpNoReport: PickUpRow[] = [];

	for (const { pv, b } of allBookings) {
		if (b.countedCount !== null || b.collected || b.beforeSheetLog) continue;
		if (b.hasReport) {
			const wayBack: PickUpRow['wayBack'] = isVolunteerDropoff(b.whoCollects)
				? 'dropoff'
				: b.whoCollects
					? 'runner'
					: null;
			const canChange = !b.completedHandOff.held && wayBack !== null;
			pickUpReported.push({
				bookingKey: b.booking.source_key,
				who: pv.who,
				where: pickUpWhereSentence(pv, b, state.today),
				reported: b.reportedCount ?? 0,
				wayBack,
				canChange,
				planForm: canChange ? { kind: 'planCompleted', booking: b.booking.source_key } : null,
				task: taskByBooking.get(b.booking.source_key) ?? null
			});
		} else if (b.isPast && b.hasSheets) {
			pickUpNoReport.push({
				bookingKey: b.booking.source_key,
				who: pv.who,
				where: `With ${pv.who.name}. ${possessive(pv.who.name)} shift ended ${shortDayWords(b.shift.date)}. No Signature Report yet, left out of the reported total.`,
				reported: null,
				wayBack: null,
				canChange: false,
				planForm: null,
				task: taskByBooking.get(b.booking.source_key) ?? null
			});
		}
	}

	pickUpReported.sort((a, b) => (b.reported ?? 0) - (a.reported ?? 0) || a.who.name.localeCompare(b.who.name));
	pickUpNoReport.sort((a, b) => a.who.name.localeCompare(b.who.name));
	const pickUp = [...pickUpReported, ...pickUpNoReport];

	// ---- Volunteers Collecting Next (all upcoming shifts, chronological) ----
	const collectingEntries: { sortKey: string; row: CollectingNextRow }[] = [];
	for (const { pv, b } of allBookings) {
		if (!b.isUpcoming) continue;
		let sheets: string;
		let needs = false;
		if (b.hasSheets) {
			sheets = 'Has blank sheets';
		} else if (b.blankHandOff.state === 'nobody') {
			sheets = 'No blank sheets';
			needs = true;
		} else if (isVolunteerPickup(b.whoDelivers)) {
			sheets = 'Is going to pick up blank sheets from you';
		} else if (b.blankHandOff.state === 'unconfirmed') {
			sheets = `Waiting to confirm blank sheets from ${b.whoDelivers ?? 'the runner'}`;
		} else {
			sheets = `${b.whoDelivers} is going to deliver blank sheets`;
		}
		collectingEntries.push({
			sortKey: `${b.shift.date}T${b.shift.start_time}`,
			row: {
				bookingKey: b.booking.source_key,
				who: pv.who,
				when: shiftStartWords(b.shift.date, b.shift.start_time),
				placeName: b.placeName,
				sheets,
				needs,
				planForm: needs
					? { kind: 'planBlank', booking: b.booking.source_key, dueDay: b.shift.date, sheets: b.blankCount }
					: null,
				task: taskByBooking.get(b.booking.source_key) ?? null
			}
		});
	}
	collectingEntries.sort(
		(a, b) => a.sortKey.localeCompare(b.sortKey) || a.row.who.name.localeCompare(b.row.who.name)
	);
	const collectingNext = collectingEntries.map((x) => x.row);

	// ---- Shift Records (every shift with a report or count, newest first, no double-count on shared stacks) ----
	const recordCandidates = allBookings
		.filter(({ b }) => b.hasReport || b.countedCount !== null)
		.sort(
			(a, b) =>
				b.b.shift.date.localeCompare(a.b.shift.date) ||
				b.b.shift.start_time.localeCompare(a.b.shift.start_time) ||
				a.pv.who.name.localeCompare(b.pv.who.name)
		);

	const seenRecordStacks = new Set<string>();
	const recordWards = new Set<string>();
	const recordRows: ShiftRecordRow[] = [];

	for (const { pv, b } of recordCandidates) {
		const wards = placeWardsByKey.get(b.placeKey) ?? [];
		for (const w of wards) recordWards.add(w);
		const stackKey = b.backHandoff && b.countedCount !== null ? b.backHandoff.source_key : null;
		const stackInfo = stackKey ? countedByStack.get(stackKey) : null;
		const isShared = Boolean(stackInfo && stackInfo.items.length > 1);
		const firstOfStack = Boolean(stackKey && !seenRecordStacks.has(stackKey));
		if (stackKey) seenRecordStacks.add(stackKey);

		const shownCounted = stackKey && firstOfStack ? b.countedCount : null;
		const reportedVal = b.reportedCount;
		const reportedBy =
			reportedVal !== null
				? b.report
					? resolveAnsweredBy(b.report.answered_by, pv.who.name)
					: 'From the spreadsheet'
				: null;
		const countedBy =
			stackKey && b.backHandoff
				? (recorderByKey.get(`handoff:${b.backHandoff.source_key}`) ?? 'From the spreadsheet')
				: null;

		let sharedStackNote: string | null = null;
		if (isShared && stackInfo) {
			if (firstOfStack) {
				sharedStackNote = `One stack covering ${stackInfo.items.length} shifts`;
			} else {
				sharedStackNote = `Counted on shared stack (${numText(stackInfo.counted)} total)`;
			}
		}

		const fewer =
			!isShared && reportedVal !== null && shownCounted !== null && shownCounted < reportedVal
				? reportedVal - shownCounted
				: 0;

		recordRows.push({
			bookingKey: b.booking.source_key,
			who: pv.who,
			shiftDate: b.shift.date,
			shiftWhen: shiftWhenWords(b.shift.date, b.shift.start_time, b.shift.end_time),
			placeName: b.placeName,
			wards,
			reported: reportedVal,
			reportedBy,
			counted: shownCounted,
			isCounted: stackKey !== null,
			sharedStackNote,
			earlierNote: b.beforeSheetLog ? beforeSheetLogWords(state.collected.tally) : null,
			countedStackKey: stackKey,
			countedStackTotal: stackInfo?.counted ?? null,
			countedBy,
			fewer
		});
	}

	const recordsOther =
		sourceReported > 0 || sourceCounted > 0
			? {
					label: 'Other campaign counts',
					reported: sourceReported,
					counted: sourceCounted
				}
			: null;

	const records: SignaturesPageData['records'] = {
		rows: recordRows,
		wards: [...recordWards].sort((a, b) => Number(a) - Number(b)),
		other: recordsOther,
		totalReported: reportedTotal,
		totalCounted: countedTotal
	};

	// ---- Runners (volunteers marked as runners, team organizers, and anyone currently carrying sheets) ----
	type MutableRunner = {
		id: string;
		name: string;
		role: RunnerSummary['role'];
		who: RunnerSummary['who'];
		email: string | null;
		aliases: Set<string>;
		holding: RunnerHoldingItem[];
		deliveries: RunnerDeliveryItem[];
		pickups: RunnerPickupItem[];
		tasks: Task[];
		taskIds: Set<string>;
	};

	const runnersList: MutableRunner[] = [];
	const runnerByAlias = new Map<string, MutableRunner>();

	const registerRunner = (r: MutableRunner) => {
		runnersList.push(r);
		for (const alias of r.aliases) {
			if (alias) runnerByAlias.set(alias, r);
		}
	};

	// 1. Volunteers marked as runners.
	for (const pv of state.people) {
		if (!pv.person.can_run_sheets) continue;
		const aliases = new Set<string>([normName(pv.who.name), normName(pv.who.key)]);
		if (pv.who.email) aliases.add(normName(pv.who.email));
		registerRunner({
			id: `person:${pv.who.key}`,
			name: pv.who.name,
			role: 'runner',
			who: pv.who,
			email: pv.who.email,
			aliases,
			holding: [],
			deliveries: [],
			pickups: [],
			tasks: [],
			taskIds: new Set()
		});
	}

	// 2. Team organizers.
	for (const m of members) {
		if (m.role !== 'organizer') continue;
		const displayName = m.name?.trim() || m.email.split('@')[0];
		const emailNorm = normName(m.email);
		const nameNorm = normName(displayName);
		if (runnerByAlias.has(emailNorm) || runnerByAlias.has(nameNorm)) continue;
		registerRunner({
			id: `team:${m.email}`,
			name: displayName,
			role: 'team',
			who: null,
			email: m.email,
			aliases: new Set([nameNorm, emailNorm]),
			holding: [],
			deliveries: [],
			pickups: [],
			tasks: [],
			taskIds: new Set()
		});
	}

	const personByNormName = new Map(state.people.map((pv) => [normName(pv.who.name), pv]));

	const ensureRunnerForName = (rawName: string): MutableRunner => {
		const clean = rawName.trim();
		const key = normName(clean);
		const existing = runnerByAlias.get(key);
		if (existing) return existing;
		const matchingPerson = personByNormName.get(key) ?? null;
		const created: MutableRunner = {
			id: matchingPerson ? `person:${matchingPerson.who.key}` : `other:${key}`,
			name: matchingPerson?.who.name ?? clean,
			role: 'unmarked',
			who: matchingPerson?.who ?? null,
			email: matchingPerson?.who.email ?? null,
			aliases: new Set([key, ...(matchingPerson ? [normName(matchingPerson.who.key)] : [])]),
			holding: [],
			deliveries: [],
			pickups: [],
			tasks: [],
			taskIds: new Set()
		};
		registerRunner(created);
		return created;
	};

	const pushTask = (runner: MutableRunner, task: Task) => {
		if (runner.taskIds.has(task.id)) return;
		runner.taskIds.add(task.id);
		runner.tasks.push(task);
	};

	for (const { pv, b } of allBookings) {
		const shiftWhen = shiftWhenWords(b.shift.date, b.shift.start_time, b.shift.end_time);

		// Active blank sheet deliveries assigned to a runner/team member.
		if (b.isUpcoming && !b.hasSheets && b.whoDelivers && !isVolunteerPickup(b.whoDelivers)) {
			const runner = ensureRunnerForName(b.whoDelivers);
			const dueDay = b.plan?.giver_day ?? b.shift.date;
			runner.deliveries.push({
				bookingKey: b.booking.source_key,
				who: pv.who,
				shiftWhen,
				placeName: b.placeName,
				blankCount: b.blankCount,
				dueWords: shortDayWords(dueDay),
				state: b.blankHandOff.state,
				address: pv.address
			});
			const existingTask = taskById.get(`confirm_blank_${b.booking.source_key}`);
			if (existingTask) {
				pushTask(runner, existingTask);
			}
		}

		// Completed sheets held by a runner or assigned for runner pickup.
		if (b.hasReport && !b.collected && b.countedCount === null && !b.beforeSheetLog) {
			if (b.completedHandOff.held) {
				const holder = ensureRunnerForName(b.completedHandOff.held.by);
				holder.holding.push({
					bookingKey: b.booking.source_key,
					who: pv.who,
					shiftWhen,
					placeName: b.placeName,
					reported: b.reportedCount,
					sinceWords: b.completedHandOff.held.since ? shortDayWords(b.completedHandOff.held.since) : null
				});
				const existingTask = taskById.get(`receive_${b.booking.source_key}`);
				if (existingTask) {
					pushTask(holder, existingTask);
				}
			} else if (b.whoCollects && !isVolunteerDropoff(b.whoCollects)) {
				const collector = ensureRunnerForName(b.whoCollects);
				collector.pickups.push({
					bookingKey: b.booking.source_key,
					who: pv.who,
					shiftWhen,
					placeName: b.placeName,
					reported: b.reportedCount,
					dueWords: b.collectDay ? shortDayWords(b.collectDay) : null,
					where: b.collectWhere,
					state: b.completedHandOff.state,
					address: pv.address
				});
				const existingTask = taskById.get(`receive_${b.booking.source_key}`);
				if (existingTask) {
					pushTask(collector, existingTask);
				} else {
					const rep = b.reportedCount ?? 0;
					pushTask(collector, {
						id: `runner_pickup_${b.booking.source_key}`,
						who: pv.who,
						title: `${collector.name} is going to pick up ${possessive(pv.who.name)} completed sheets`,
						sub: `${pv.who.name} reported ${signaturesCountWords(rep)}${b.collectDay ? `. Planned by ${shortDayWords(b.collectDay)}` : ''}`,
						step: 'sheets_coming',
						action: 'I Have the Sheets',
						finishes: true,
						facts: pv.facts,
						note: null,
						handOff: b.completedHandOff,
						form: { kind: 'completedReceived', booking: b.booking.source_key }
					});
				}
			}
		}
	}

	// Sort runners: active load first (holding, then total due), then name.
	const runners: RunnerSummary[] = runnersList
		.map((r) => ({
			id: r.id,
			name: r.name,
			role: r.role,
			who: r.who,
			email: r.email,
			holding: r.holding.sort((a, b) => (b.reported ?? 0) - (a.reported ?? 0)),
			deliveries: r.deliveries,
			pickups: r.pickups.sort((a, b) => (b.reported ?? 0) - (a.reported ?? 0)),
			tasks: r.tasks
		}))
		.sort((a, b) => {
			const aLoad = a.holding.length * 10 + a.deliveries.length + a.pickups.length;
			const bLoad = b.holding.length * 10 + b.deliveries.length + b.pickups.length;
			return bLoad - aLoad || a.name.localeCompare(b.name);
		});

	// ---- Initial query state ----
	const list = parseListKind(query.list);
	const piece = parseBarPiece(query.piece);
	const filter = parseRecordFilter(query.filter, list);
	const ward = (query.ward ?? '').trim();
	const q = (query.q ?? '').trim();

	return {
		today: state.today,
		canChange: canChange(group.mode),
		totals: {
			reported: reportedTotal,
			counted: countedTotal,
			verified: verifiedTotal
		},
		extra: extraTotal,
		extraWords,
		reportedToCountedWhy,
		countedToVerifiedWhy,
		pieces,
		behind,
		doNext,
		pickUp,
		pickUpNoReportCount: pickUpNoReport.length,
		collectingNext,
		checker,
		records,
		runners,
		initial: {
			piece,
			list,
			filter,
			ward,
			q
		}
	};
}
