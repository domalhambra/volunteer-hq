import type * as schema from '../db/schema';
import type { Db } from '../db/client';
import { RESTING, STEPS, type Fact, type Part, type People, type PeopleFilters, type PersonRow, type Profile, type StepId } from '../../next/types';
import { stepOf, stepWords } from '../../next/steps';
import { blankSheetsFact, completedSheetsFact, loadNextState, profileWaitingLine, type PersonView } from './state';
import { plural, possessive, shiftWhenWords, shortDayWords, signaturesCountWords } from './words';

type Group = typeof schema.org.$inferSelect;

function matchesFilters(pv: PersonView, filters: PeopleFilters): boolean {
	if (filters.stars) return false;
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

	const byStep = new Map<StepId, PersonRow[]>();
	const views = new Map<StepId, PersonView[]>();
	for (const pv of matched) views.set(pv.step, [...(views.get(pv.step) ?? []), pv]);
	for (const pv of [...views].flatMap(([step, list]) => inOrder(step, list))) {
		const row: PersonRow = {
			who: pv.who,
			quadrant: pv.person.home_quadrant ?? null,
			star: false,
			step: pv.step,
			facts: pv.facts
		};
		const list = byStep.get(pv.step) ?? [];
		list.push(row);
		byStep.set(pv.step, list);
	}

	const groupOrder: { id: StepId; heading: string }[] = [
		...STEPS.map((s) => ({ id: s.id, heading: s.heading })),
		{ id: 'resting', heading: RESTING }
	];

	const groups: People['groups'] = [];
	for (const g of groupOrder) {
		const rows = byStep.get(g.id);
		if (!rows || rows.length === 0) continue;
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

function buildParts(pv: PersonView, next: Profile['next'], today: string): Part[] {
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
				: 'No shift booked';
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
	parts.push({
		id: 'blank',
		title: 'Blank Sheets',
		summary: blankSummary,
		lines: needsBlank.map((b) => {
			const f = blankSheetsFact(who.name, b);
			return { label: `For ${when(b)} at ${b.placeName}`, value: f.value, ...(f.open ? { open: true } : {}) };
		})
	});

	// 4. After-Shift Report
	const asking = findTask('call_report_');
	const lastPast = past[0] ?? null;
	const toReport = past.find((b) => !b.hasReport) ?? unfinishedPast[0] ?? null;
	const earlier = asking ? past.find((b) => b.hasReport && b.countedCount === null && `call_report_${b.booking.source_key}` !== asking.id) : null;
	let reportSummary: string;
	let reportLines: Fact[] = [];
	if (earlier) {
		reportSummary = `Received for ${when(earlier)}: ${signaturesCountWords(earlier.reportedCount ?? 0)}`;
		reportLines = [
			{ label: 'Shift', value: `${when(earlier)}, ${earlier.placeName}` },
			{ label: 'Reported', value: signaturesCountWords(earlier.reportedCount ?? 0) }
		];
	} else if (asking) {
		reportSummary = asking.title;
		reportLines = asking.facts;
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
	} else if (upcoming.length > 0) {
		reportSummary = `Opens when the shift on ${when(upcoming[0])} ends`;
	} else if (lastPast) {
		reportSummary = `The after-shift report for ${when(lastPast)} is in, and the signatures are counted`;
	} else {
		reportSummary = `Opens after ${possessive(who.name)} first shift`;
	}
	parts.push({
		id: 'report',
		title: 'After-Shift Report',
		summary: reportSummary,
		lines: reportLines
	});

	// 5. Completed Sheets
	const sheetTask = findTask('receive_', 'wayback_', 'count_');
	const onWay = past.find((b) => b.hasReport && b.countedCount === null && !b.collected);
	const allCounted = past.length > 0 && past.every((b) => b.countedCount !== null);
	let completedSummary: string;
	let completedLines: Fact[] = [];
	if (onWay) {
		const f = completedSheetsFact(who.name, onWay, today);
		completedSummary = f.value;
		completedLines = [
			{ label: 'Shift', value: `${when(onWay)}, ${onWay.placeName}` },
			f
		];
	} else if (sheetTask) {
		completedSummary = sheetTask.title;
		completedLines = sheetTask.facts;
	} else if (allCounted) {
		completedSummary = 'Every sheet is counted';
	} else {
		completedSummary = 'Opens when an after-shift report is in';
	}
	parts.push({
		id: 'completed',
		title: 'Completed Sheets',
		summary: completedSummary,
		lines: completedLines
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
			value: `Reported: ${signaturesCountWords(b.reportedCount ?? 0)}. Counted: ${b.countedCount !== null ? signaturesCountWords(b.countedCount) : 'not yet'}.`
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
	let emailSummary: string;
	let emailLines: Fact[] = [];
	if (!who.email && !welcome) {
		emailSummary = `${who.name} has no email address`;
	} else if (welcome) {
		emailSummary = welcome === 'Welcome Sent' ? '1 sent' : welcome;
		emailLines = [{ label: 'Welcome email', value: welcome }];
	} else {
		// Which shift emails went out is on Shifts, in Emails sent. The app does not read that column yet.
		emailSummary = 'The trial can’t see shift emails yet';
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
		followUpSummary = `Call on ${shortDayWords(followUp.due)}`;
		const noteText = followUp.text.trim().replace(/\.$/, '');
		followUpLines = [
			{ label: `Call ${due ? 'due' : 'on'}`, value: shortDayWords(followUp.due), ...(due ? { open: true } : {}) },
			...(noteText ? [{ label: 'Note', value: noteText }] : [])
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
		star: false,
		runner: pv.person.can_run_sheets,
		step: pv.step,
		wards: pv.wardsLine,
		canWork: pv.canWork,
		next,
		waiting,
		parts: buildParts(pv, next, state.today),
		notes
	};
}
