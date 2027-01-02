import type * as schema from '../db/schema';
import type { Db } from '../db/client';
import { RESTING, STEPS, type Fact, type Part, type People, type PeopleFilters, type PersonRow, type Profile, type StepId } from '../../next/types';
import type { TaskForm } from '../../next/saves';
import { stepOf, stepWords } from '../../next/steps';
import { blankSheetsFact, completedSheetsFact, emailChips, loadNextState, profileWaitingLine, type PersonView } from './state';
import { beforeSheetLogWords, followUpNoteLabel, followUpVerb, plural, possessive, shiftWhenWords, shortDayWords, signaturesCountWords } from './words';

type Group = typeof schema.org.$inferSelect;

function matchesFilters(pv: PersonView, filters: PeopleFilters): boolean {
	if (filters.stars && !pv.star) return false;
	if (filters.step && pv.step !== filters.step) return false;
	if (filters.ward) {
		const want = filters.ward.replace(/^Ward\s*/i, '').trim();
		const personWards = pv.wards.map((w) => w.replace(/^Ward\s*/i, '').trim());
		if (personWards.length > 0 && !personWards.includes(want)) return false;
	}
	if (filters.missing === 'phone' && pv.who.phone) return false;
	if (filters.missing === 'email' && pv.who.email) return false;
	if (filters.missing === 'either' && pv.who.phone && pv.who.email) return false;

	const q = filters.q.trim().toLowerCase();
	if (q) {
		const qDigits = q.replace(/\D/g, '');
		const nameMatch = pv.who.name.toLowerCase().includes(q);
		const emailMatch = (pv.who.email ?? '').toLowerCase().includes(q);
		const phoneDigits = (pv.person.phone ?? '').replace(/\D/g, '');
		const phoneMatch = qDigits.length > 0 && phoneDigits.includes(qDigits);
		if (!nameMatch && !emailMatch && !phoneMatch) return false;
	}
	return true;
}

/** Steps whose people are listed by their next shift, the soonest first. */
const BY_SHIFT: readonly StepId[] = ['needs_sheets', 'ready'];

/**
 * The order inside a step, as in the mockup: new signups newest first, booked
 * volunteers by their next shift, and whoever still needs something above
 * everyone who doesn't.
 */
function inOrder(step: StepId, list: readonly PersonView[]): PersonView[] {
	const sorted = [...list];
	if (step === 'new') sorted.sort((a, b) => (b.signedUpOn ?? '').localeCompare(a.signedUpOn ?? ''));
	if (BY_SHIFT.includes(step)) sorted.sort((a, b) => (a.upcoming[0]?.start.getTime() ?? Infinity) - (b.upcoming[0]?.start.getTime() ?? Infinity));
	const open = (pv: PersonView) => pv.facts.some((f) => f.open);
	return [...sorted.filter(open), ...sorted.filter((pv) => !open(pv))];
}

export async function peoplePage(db: Db, org: Group, filters: PeopleFilters): Promise<People> {
	const state = await loadNextState(db, org);
	const matched = state.people.filter((pv) => matchesFilters(pv, filters));

	const toRow = (pv: PersonView): PersonRow => ({
		who: pv.who,
		quadrant: pv.person.home_quadrant ?? null,
		star: pv.star,
		step: pv.step,
		facts: pv.facts,
		followUp: pv.followUp
			? {
					due: pv.followUp.due,
					how: pv.followUp.how ?? 'call',
					text: pv.followUp.text
				}
			: null
	});

	const groupOrder: { id: StepId; heading: string }[] = [
		...STEPS.map((s) => ({ id: s.id, heading: s.heading })),
		{ id: 'resting', heading: RESTING }
	];

	const starredByStep = new Map<StepId, PersonView[]>();
	const restByStep = new Map<StepId, PersonView[]>();
	for (const pv of matched) {
		const bucket = pv.star ? starredByStep : restByStep;
		bucket.set(pv.step, [...(bucket.get(pv.step) ?? []), pv]);
	}

	const groups: People['groups'] = [];
	const starredRows: PersonRow[] = [];
	for (const g of groupOrder) {
		const list = starredByStep.get(g.id);
		if (!list || list.length === 0) continue;
		for (const pv of inOrder(g.id, list)) starredRows.push(toRow(pv));
	}
	if (starredRows.length > 0) {
		groups.push({ id: 'stars', heading: '★ Priority Volunteers', count: starredRows.length, people: starredRows });
	}

	for (const g of groupOrder) {
		const list = restByStep.get(g.id);
		if (!list || list.length === 0) continue;
		const rows = inOrder(g.id, list).map(toRow);
		groups.push({ id: g.id, heading: g.heading, count: rows.length, people: rows });
	}

	return {
		total: state.people.length,
		filters,
		wards: state.wards,
		groups
	};
}

function buildStepsLines(pv: PersonView, today: string): Fact[] {
	const lines: Fact[] = [];
	if (pv.step === 'resting') {
		lines.push({
			label: 'Status',
			value:
				pv.awayUntil && today < pv.awayUntil
					? `Away until ${shortDayWords(pv.awayUntil)}`
					: 'Currently uninterested'
		});
	}
	const cur = stepOf(pv.step);
	const curNum = cur ? cur.n : 0;
	for (const s of STEPS) {
		const stateWord =
			pv.step === 'resting'
				? 'Paused'
				: s.n < curNum
					? 'Done'
					: s.n === curNum
						? 'Now'
						: s.n === curNum + 1
							? 'Next'
							: 'Later';
		lines.push({
			label: `${s.n}. ${s.name}`,
			value: stateWord,
			...(stateWord === 'Now' ? { open: true } : {})
		});
	}
	return lines;
}

function buildParts(pv: PersonView, next: Profile['next'], today: string, tally: string | null): Part[] {
	const { who, step, upcoming, past, unfinishedPast, followUp, awayUntil } = pv;
	const when = (b: PersonView['upcoming'][number]) =>
		shiftWhenWords(b.shift.date, b.shift.start_time, b.shift.end_time);
	const findTask = (...prefixes: string[]) => next.find((t) => prefixes.some((p) => t.id.startsWith(p)));

	const parts: Part[] = [];

	// 1. Steps and Contacts
	parts.push({
		id: 'steps',
		title: 'Steps and Contacts',
		summary: stepWords(step),
		lines: buildStepsLines(pv, today)
	});

	// 2. Shift
	const shiftSummary =
		upcoming.length > 0
			? `Booked for ${upcoming.map((b) => `${when(b)} at ${b.placeName}`).join(', and ')}`
			: pv.person.welcome_sent && past.length === 0
				? `No shift booked. Welcome email sent. Waiting for ${who.name} to pick a shift`
				: 'No shift booked. Open to book one';
	parts.push({
		id: 'shift',
		title: 'Shift',
		summary: shiftSummary,
		lines: upcoming.map((b) => ({ label: when(b), value: b.placeName }))
	});

	// 3. Blank Sheets
	const needsBlank = upcoming.filter((b) => !b.hasSheets);
	const blankTask = findTask('blank_');
	let blankSummary: string;
	if (blankTask) blankSummary = blankTask.title;
	else if (needsBlank.length === 1) blankSummary = blankSheetsFact(who.name, needsBlank[0]).value;
	else if (needsBlank.length > 1) blankSummary = `${needsBlank.length} shifts still need blank sheets`;
	else if (upcoming.length > 0) blankSummary = `${who.name} already has blank sheets`;
	else blankSummary = `Opens when ${who.name} has ${past.length > 0 ? 'another' : 'a'} shift`;
	const blankFirst = needsBlank[0] ?? null;
	const blankForm: TaskForm | null = blankFirst
		? blankFirst.blankHandOff.state === 'nobody'
			? { kind: 'planBlank', booking: blankFirst.booking.source_key, dueDay: blankFirst.shift.date, sheets: blankFirst.blankCount }
			: { kind: 'blankReceived', booking: blankFirst.booking.source_key }
		: null;
	parts.push({
		id: 'blank',
		title: 'Blank Sheets',
		summary: blankSummary,
		lines: needsBlank.map((b) => {
			const f = blankSheetsFact(who.name, b);
			return { label: `For ${when(b)} at ${b.placeName}`, value: f.value, ...(f.open ? { open: true } : {}) };
		}),
		...(blankForm ? { form: blankForm } : {})
	});

	// 4. After-Shift Report
	const asking = findTask('call_report_');
	const lastPast = past[0] ?? null;
	const toReport = past.find((b) => !b.hasReport) ?? unfinishedPast[0] ?? null;
	const earlier = asking ? past.find((b) => b.hasReport && b.countedCount === null && `call_report_${b.booking.source_key}` !== asking.id) : null;
	let reportSummary: string;
	let reportLines: Fact[] = [];
	let reportForm: TaskForm | null = null;
	if (earlier) {
		reportSummary = `Received for ${when(earlier)}: ${signaturesCountWords(earlier.reportedCount ?? 0)}`;
		reportLines = [
			{ label: 'Shift', value: `${when(earlier)}, ${earlier.placeName}` },
			{ label: 'Reported', value: signaturesCountWords(earlier.reportedCount ?? 0) }
		];
		reportForm = { kind: 'report', booking: earlier.booking.source_key };
	} else if (asking) {
		reportSummary = asking.title;
		reportLines = asking.facts;
		const askedBooking = past.find((b) => `call_report_${b.booking.source_key}` === asking.id) ?? toReport;
		if (askedBooking) reportForm = { kind: 'report', booking: askedBooking.booking.source_key };
	} else if (toReport) {
		reportSummary = toReport.hasReport
			? `Received: ${signaturesCountWords(toReport.reportedCount ?? 0)}`
			: `The shift on ${when(toReport)} is over`;
		reportLines = toReport.hasReport
			? [
					{ label: 'Shift', value: `${when(toReport)}, ${toReport.placeName}` },
					{ label: 'Reported', value: signaturesCountWords(toReport.reportedCount ?? 0) }
				]
			: [
					{ label: 'Shift', value: `${when(toReport)}, ${toReport.placeName}` },
					{ label: 'After-shift report', value: 'Not received yet', open: true }
				];
		reportForm = { kind: 'report', booking: toReport.booking.source_key };
	} else if (upcoming.length > 0) {
		reportSummary = `Opens when the shift on ${when(upcoming[0])} ends`;
	} else if (lastPast) {
		reportSummary = `The after-shift report for ${when(lastPast)} is in${lastPast.beforeSheetLog ? '' : ', and the signatures are counted'}`;
	} else {
		reportSummary = `Opens after ${possessive(who.name)} first shift`;
	}
	parts.push({
		id: 'report',
		title: 'After-Shift Report',
		summary: reportSummary,
		lines: reportLines,
		...(reportForm ? { form: reportForm } : {})
	});

	// 5. Completed Sheets
	const sheetTask = findTask('receive_', 'wayback_', 'count_');
	const onWay = past.find((b) => b.hasReport && b.countedCount === null && !b.collected && !b.beforeSheetLog);
	const toCount = past.find((b) => b.hasReport && b.countedCount === null && b.collected);
	const allCounted = past.length > 0 && past.every((b) => b.countedCount !== null || b.beforeSheetLog);
	let completedSummary: string;
	let completedLines: Fact[] = [];
	let completedForm: TaskForm | null = null;
	if (onWay) {
		const f = completedSheetsFact(who.name, onWay, today);
		completedSummary = f.value;
		completedLines = [
			{ label: 'Shift', value: `${when(onWay)}, ${onWay.placeName}` },
			f
		];
		completedForm =
			onWay.completedHandOff.state === 'nobody'
				? { kind: 'planCompleted', booking: onWay.booking.source_key }
				: { kind: 'completedReceived', booking: onWay.booking.source_key };
	} else if (sheetTask) {
		completedSummary = sheetTask.title;
		completedLines = sheetTask.facts;
		if (toCount) {
			completedForm = { kind: 'count', booking: toCount.booking.source_key, reported: toCount.reportedCount };
		}
	} else if (toCount) {
		completedSummary = 'Waiting to be counted';
		completedLines = [
			{ label: 'Shift', value: `${when(toCount)}, ${toCount.placeName}` },
			{ label: 'Counted', value: 'Not yet', open: true }
		];
		completedForm = { kind: 'count', booking: toCount.booking.source_key, reported: toCount.reportedCount };
	} else if (allCounted) {
		completedSummary = past.some((b) => b.beforeSheetLog) ? beforeSheetLogWords(tally) : 'Every sheet is counted';
	} else {
		completedSummary = 'Opens when an after-shift report is in';
	}
	parts.push({
		id: 'completed',
		title: 'Completed Sheets',
		summary: completedSummary,
		lines: completedLines,
		...(completedForm ? { form: completedForm } : {})
	});

	// 6. Signatures
	const reported = past.filter((b) => b.hasReport);
	let sigSummary: string;
	let sigLines: Fact[] = [];
	if (reported.length > 0) {
		const sumRep = reported.reduce((n, b) => n + (b.reportedCount ?? 0), 0);
		sigSummary = `${signaturesCountWords(sumRep)} reported from ${plural(reported.length, 'shift', 'shifts')}`;
		sigLines = reported.map((b) => ({
			label: `${when(b)}, ${b.placeName}`,
			value: b.beforeSheetLog
				? `Reported: ${signaturesCountWords(b.reportedCount ?? 0)}. ${beforeSheetLogWords(tally)}.`
				: `Reported: ${signaturesCountWords(b.reportedCount ?? 0)}. Counted: ${b.countedCount !== null ? signaturesCountWords(b.countedCount) : 'not yet'}.`
		}));
		if (reported.length > 1) {
			const sumCnt = reported.reduce((n, b) => n + (b.countedCount ?? 0), 0);
			const anyCnt = reported.some((b) => b.countedCount !== null);
			sigLines.push({
				label: 'Total',
				value: anyCnt
					? `Reported: ${signaturesCountWords(sumRep)}. Counted: ${signaturesCountWords(sumCnt)}.`
					: `Reported: ${signaturesCountWords(sumRep)}.`
			});
		}
	} else {
		sigSummary = 'No signatures reported yet';
	}
	parts.push({
		id: 'signatures',
		title: 'Signatures',
		summary: sigSummary,
		lines: sigLines
	});

	// 7. Emails
	const welcome = pv.person.welcome_sent?.trim() || null;
	const emailLines: Fact[] = [];
	let sentCount = 0;
	let waitingCount = 0;

	if (welcome) {
		const welcomeSent = /sent/i.test(welcome);
		if (welcomeSent) sentCount++;
		emailLines.push({ label: 'Welcome email', value: welcome, ...(welcomeSent ? {} : { open: true }) });
	}

	const allBookingsDesc = [...upcoming, ...past].sort(
		(a, b) => b.shift.date.localeCompare(a.shift.date) || b.shift.start_time.localeCompare(a.shift.start_time)
	);
	for (const b of allBookingsDesc) {
		const chips = emailChips(b.booking.emails_sent);
		const shiftLabel = `${when(b)}, ${b.placeName}`;
		if (chips.has('confirmation')) {
			sentCount++;
			emailLines.push({ label: `${shiftLabel}: You’re booked`, value: 'Sent' });
		} else if (b.isUpcoming && who.email) {
			waitingCount++;
			emailLines.push({ label: `${shiftLabel}: You’re booked`, value: 'Waiting to be sent', open: true });
		}
		if (chips.has('day-before')) {
			sentCount++;
			emailLines.push({ label: `${shiftLabel}: Day-before reminder`, value: 'Sent' });
		}
		if (chips.has('after-shift')) {
			sentCount++;
			emailLines.push({ label: `${shiftLabel}: After-shift report email`, value: 'Sent' });
		}
	}

	let emailSummary: string;
	if (!who.email && emailLines.length === 0) {
		emailSummary = `${who.name} has no email address`;
	} else if (sentCount === 0 && waitingCount === 0) {
		emailSummary = welcome ?? 'Nothing sent yet';
	} else {
		emailSummary = [
			sentCount > 0 ? `${sentCount} sent` : '',
			waitingCount > 0 ? `${waitingCount} waiting to be sent` : ''
		]
			.filter(Boolean)
			.join(', ');
	}
	parts.push({
		id: 'emails',
		title: 'Emails',
		summary: emailSummary,
		lines: emailLines
	});

	// 8. Follow-Up Date
	const awayNow = awayUntil !== null && today < awayUntil;
	let followUpSummary: string;
	let followUpLines: Fact[] = [];
	if (step === 'resting') {
		followUpSummary = awayNow ? `Away until ${shortDayWords(awayUntil)}` : 'Currently uninterested';
		followUpLines = [
			awayNow
				? { label: 'Away until', value: shortDayWords(awayUntil) }
				: { label: 'Status', value: 'Currently uninterested' }
		];
	} else if (followUp) {
		const due = followUp.due <= today;
		const verb = followUpVerb(followUp.how);
		followUpSummary = `${verb} on ${shortDayWords(followUp.due)}`;
		const noteText = followUp.text.trim().replace(/\.$/, '');
		followUpLines = [
			{ label: `${verb} ${due ? 'due' : 'on'}`, value: shortDayWords(followUp.due), ...(due ? { open: true } : {}) },
			...(noteText ? [{ label: followUpNoteLabel(followUp.set_on), value: noteText }] : [])
		];
	} else {
		followUpSummary = 'No date set';
	}
	parts.push({
		id: 'follow_up',
		title: 'Follow-Up Date',
		summary: followUpSummary,
		lines: followUpLines
	});

	return parts;
}

export async function profilePage(db: Db, org: Group, key: string): Promise<Profile | null> {
	const state = await loadNextState(db, org);
	const pv = state.personByKey.get(key);
	if (!pv) return null;

	const next = state.tasks.filter((e) => e.task.who?.key === key).map((e) => e.task);
	const waiting = next.length === 0 ? profileWaitingLine(pv, state.today) : null;
	const notes = [
		...(pv.signupNote ? [pv.signupNote] : []),
		...pv.organizerNotes
	];

	return {
		who: pv.who,
		quadrant: pv.person.home_quadrant ?? null,
		address: pv.address,
		star: pv.star,
		runner: pv.person.can_run_sheets,
		step: pv.step,
		wards: pv.wardsLine,
		canWork: pv.canWork,
		next,
		waiting,
		parts: buildParts(pv, next, state.today, state.collected.tally),
		notes
	};
}
