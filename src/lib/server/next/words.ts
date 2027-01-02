/**
 * Every word shown on the `/next` screens (Today's Checklist, People, and a
 * volunteer's profile), kept in one file. Plain language, no em dashes, no
 * gendered pronouns, dates always with weekday, buttons and headings in Title
 * Case.
 */
import type { HandOff, SectionId, StepId } from '../../next/types';
import { dateWords, shortDateWords, weekdayWords } from '../../schedule/dates';
import { readUsualDays, readUsualTimes, type UsualDay, type UsualTime } from '../../schedule/usualDays';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
const WEEKDAYS_PLURAL = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'] as const;

const DAY_INDEX_BY_TOKEN: Record<UsualDay, number> = {
	Sun: 0,
	Mon: 1,
	Tue: 2,
	Wed: 3,
	Thu: 4,
	Fri: 5,
	Sat: 6
};
const DISPLAY_ORDER: readonly UsualDay[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const TIME_PLURAL: Record<UsualTime, string> = {
	Morning: 'mornings',
	Afternoon: 'afternoons',
	Evening: 'evenings'
};

const SMALL_WORDS = new Set(['a', 'an', 'the', 'and', 'or', 'of', 'to', 'in', 'on', 'at', 'by', 'am', 'pm']);

/** Title Case for headings and buttons: small words and am/pm stay lowercase unless first or last. */
export function titleCase(text: string): string {
	let first = true;
	const end = text.trimEnd().length;
	return text.replace(/[^\s]+/g, (word, at: number) => {
		const start = first || /^\d+\.$/.test(word) || at + word.length === end;
		const bare = word.toLowerCase().replace(/[^a-z]/g, '');
		const keep =
			/[@/]|[a-z][A-Z]|\d/.test(word) ||
			(!start && SMALL_WORDS.has(bare)) ||
			(/^[ap]m$/.test(bare) && /\d\s$/.test(text.slice(0, at)));
		first = start && /^\d+\.$/.test(word) ? true : /[:.?]$/.test(word);
		if (keep) return word;
		return word.replace(/(^|[-“‘(])([a-z])/g, (_all, before: string, c: string) => before + c.toUpperCase());
	});
}

/** "Thursday, January 14". */
export function fullDayHeading(iso: string): string {
	return dateWords(iso);
}

/** "Thursday, Jan 14". Every date shown carries its weekday. */
export function shortDayWords(iso: string): string {
	return `${weekdayWords(iso)}, ${shortDateWords(iso)}`;
}

function clockParts(hhmm: string): { text: string; period: 'am' | 'pm' } {
	const [hRaw, mRaw] = hhmm.split(':').map(Number);
	const h = Number.isFinite(hRaw) ? hRaw : 0;
	const m = Number.isFinite(mRaw) ? mRaw : 0;
	const period: 'am' | 'pm' = h >= 12 ? 'pm' : 'am';
	const h12 = h % 12 === 0 ? 12 : h % 12;
	return { text: m ? `${h12}:${String(m).padStart(2, '0')}` : `${h12}`, period };
}

/** "10 am", "12 pm", "4 pm". */
export function shortHourWords(hhmm: string): string {
	const { text, period } = clockParts(hhmm);
	return `${text} ${period}`;
}

/** "4 to 6 pm", "10 am to 12 pm", "12 to 2 pm". */
export function shiftRangeWords(start: string, end: string): string {
	if (!end) return shortHourWords(start);
	const a = clockParts(start);
	const b = clockParts(end);
	if (a.period === b.period) return `${a.text} to ${b.text} ${b.period}`;
	return `${a.text} ${a.period} to ${b.text} ${b.period}`;
}

/** "Thursday, Jan 14, 10 am". */
export function shiftStartWords(date: string, start: string): string {
	return `${shortDayWords(date)}, ${shortHourWords(start)}`;
}

/** "Wednesday, Jan 13, 4 to 6 pm". */
export function shiftWhenWords(date: string, start: string, end: string): string {
	return `${shortDayWords(date)}, ${shiftRangeWords(start, end)}`;
}

/** "(303) 555-0142" for 10 digits; otherwise as stored; null when blank. */
export function formatPhone(phone: string | null | undefined): string | null {
	const raw = (phone ?? '').trim();
	if (!raw) return null;
	const d = raw.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
	return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : raw;
}

/** Where the signatures of a shift from before the Sheet log are: `tally` is the count's name on Home. */
export function beforeSheetLogWords(tally: string | null): string {
	return tally ? `Before the Sheet log: check “${tally}” on Home` : 'Before the Sheet log: check the counts on Home';
}

/** "Bram Sato’s", "Tariq Rhodes’". */
export function possessive(name: string): string {
	return /s$/i.test(name) ? `${name}’` : `${name}’s`;
}

export function plural(n: number, one: string, many: string): string {
	return `${n} ${n === 1 ? one : many}`;
}

export function joinNames(items: readonly string[]): string {
	if (items.length === 0) return '';
	if (items.length === 1) return items[0];
	if (items.length === 2) return `${items[0]} and ${items[1]}`;
	return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}

/** "Ward 3", "Wards 3 and 6", or null when empty. */
export function wardsWords(wards: readonly string[]): string | null {
	if (wards.length === 0) return null;
	const nums = wards.map((w) => w.replace(/^Ward\s*/i, '').trim());
	if (nums.length === 1) return `Ward ${nums[0]}`;
	return `Wards ${joinNames(nums)}`;
}

/** Formats People's Usual days and Usual times into natural prose, or null when both are empty. */
export function canWorkWords(usualDays: string | null | undefined, usualTimes: string | null | undefined): string | null {
	const days = readUsualDays(usualDays);
	const times = readUsualTimes(usualTimes);
	if (days.length === 0 && times.length === 0) return null;
	const allDays = days.length === 0 || days.length === 7;
	const allTimes = times.length === 0 || times.length === 3;
	const timePart = joinNames(times.map((t) => TIME_PLURAL[t]));
	if (allDays && allTimes) return 'At any time';
	if (allDays) return `In the ${timePart}`;
	const ordered = DISPLAY_ORDER.filter((d) => days.includes(d));
	const names = ordered.map((d) => (allTimes ? WEEKDAYS_PLURAL : WEEKDAYS)[DAY_INDEX_BY_TOKEN[d]]);
	const indices = ordered.map((d) => DISPLAY_ORDER.indexOf(d));
	const isRun = indices.length > 2 && indices.every((x, i) => i === 0 || x === indices[i - 1] + 1);
	const dayPart = isRun ? `${names[0]} to ${names[names.length - 1]}` : joinNames(names);
	return allTimes ? `On ${dayPart}` : `On ${dayPart} ${timePart}`;
}

/** "214 Example Street NW, 00012", or null when neither street nor ZIP is present. */
export function addressWords(street: string | null, quadrant: string | null, zip: string | null): string | null {
	const s = (street ?? '').trim();
	const q = (quadrant ?? '').trim();
	const z = (zip ?? '').trim();
	if (!s && !z) return null;
	const line = [[s, q].filter(Boolean).join(' '), z].filter(Boolean).join(', ');
	return line || null;
}

export function blankSheetsCountWords(n: number): string {
	return plural(n, 'blank sheet', 'blank sheets');
}

export function signaturesCountWords(n: number): string {
	return plural(n, 'signature', 'signatures');
}

/** Section headings and sheet-flow bars in checklist order. */
export const SECTION_SPECS: readonly {
	id: SectionId;
	title: string;
	sheets: 'blank' | 'completed' | null;
	flow: string[];
}[] = [
	{ id: 'calls', title: 'Calls and Follow-Ups', sheets: null, flow: [] },
	{ id: 'messages', title: 'External Messaging', sheets: null, flow: [] },
	{ id: 'blank_sheets', title: 'Blank Sheets to Deliver', sheets: 'blank', flow: ['You', 'Volunteers'] },
	{ id: 'completed_sheets', title: 'Completed Sheets to Retrieve', sheets: 'completed', flow: ['Volunteers', 'You'] },
	{ id: 'sheets_to_count', title: 'Completed Sheets to Count and Check', sheets: 'completed', flow: ['You have the sheets'] },
	{ id: 'rebook', title: 'Rebook Volunteers', sheets: null, flow: [] },
	{ id: 'open_shifts', title: 'Open Shifts to Book', sheets: null, flow: [] }
];

/** Headings for everyone else at a picked step who has no task today. */
export const OTHERS_TITLES: Record<StepId, string> = {
	new: 'New VHQ Signups to Call on Another Day',
	talked: 'Volunteers With a Follow-Up on Another Day',
	needs_sheets: 'Blank Sheets on the Way to Volunteers',
	ready: 'Volunteers Ready For Their Upcoming Shift',
	waiting_report: 'After-Shift Reports to Ask For on Another Day',
	sheets_coming: 'Completed Sheets on the Way to You',
	being_counted: 'Volunteers With Sheets Being Counted',
	done_ask_again: 'Volunteers to Rebook on Another Day',
	resting: 'Volunteers Who Are Temporarily Unavailable'
};

/** Folded job titles when 2 or more tasks share one job. */
export const JOB_TITLES: Partial<Record<string, (n: number) => string>> = {
	ask_report: (n) => `Get signature counts from ${n} volunteers`,
	followup: (n) => `Follow up with ${n} volunteers`,
	away_back: (n) => `Contact ${n} volunteers who are back`,
	new: (n) => `Welcome ${n} new VHQ signups`,
	blank_sheets: (n) => `Get blank sheets to ${n} volunteers`,
	blank_unconfirmed: (n) => `Confirm blank sheets for ${n} volunteers`,
	blank_pickup: (n) => `${n} volunteers pick up blank sheets from you`,
	receive_sheets: (n) => `Receive completed sheets from ${n} volunteers`,
	way_back: (n) => `Ask ${n} volunteers how the sheets will get to you`,
	count_sheets: (n) => `Count sheets from ${n} volunteers`,
	ask_again: (n) => `Rebook ${n} volunteers`
};

export function placeJobTitle(placeName: string, n: number): string {
	return `${placeName}: ${plural(n, 'shift needs', 'shifts need')} someone`;
}

export function placeJobButton(n: number): string {
	return n === 1 ? 'Show the Shift' : `Show ${n} Shifts`;
}

export function showAllButton(n: number): string {
	return `Show All ${n}`;
}

export function openShiftSubByDay(shifts: readonly { date: string; startTime: string }[]): string {
	const byDay = new Map<string, string[]>();
	for (const sh of shifts) {
		const list = byDay.get(sh.date) ?? [];
		list.push(sh.startTime);
		byDay.set(sh.date, list);
	}
	return [...byDay.entries()]
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([date, times]) => `${shortDayWords(date)}: ${times.sort().map(shortHourWords).join(', ')}`)
		.join('. ');
}

export function firstDueSub(sub: string): string {
	return `First due ${sub.replace(/^.*By /, 'by ')}.`;
}

export function followUpVerb(how: 'call' | 'email' | 'text' | null | undefined): 'Call' | 'Email' | 'Text' {
	if (how === 'email') return 'Email';
	if (how === 'text') return 'Text';
	return 'Call';
}

export function followUpNoteLabel(setOn: string | null | undefined): string {
	return setOn ? `Your note, ${shortDayWords(setOn)}` : 'Note';
}

export function taskWords() {
	return {
		askReportTitle: (name: string, hasSheets: boolean, date: string) =>
			hasSheets ? `Get ${possessive(name)} signature count` : `Ask ${name} about the shift on ${shortDayWords(date)}`,
		askReportSub: (name: string, hasSheets: boolean, date: string, start: string, end: string, place: string) =>
			hasSheets ? `${shiftWhenWords(date, start, end)}, ${place}. No report yet.` : `The blank sheets never reached ${name}.`,
		askReportAction: 'Enter Signature Report',

		followUpTitle: (name: string, how?: 'call' | 'email' | 'text' | null) => `${followUpVerb(how)} ${name}`,
		followUpSub: (due: string, text: string | null, setOn?: string | null) => {
			const clean = (text ?? '').trim().replace(/\.$/, '');
			if (!clean) return setOn ? `${shortDayWords(due)}. You set the date on ${shortDayWords(setOn)}.` : `${shortDayWords(due)}.`;
			return `${followUpNoteLabel(setOn)}: ${clean}${/[?!]$/.test(clean) ? '' : '.'}`;
		},
		followUpAction: 'Book or Follow Up Later',

		awayBackTitle: (name: string, phone: string | null, email: string | null) =>
			`${!phone && email ? 'Email' : 'Call'} ${name}`,
		awayBackSub: 'No longer away. Ask about a shift.',

		newSignupTitle: (name: string) => `New VHQ signup: ${name}`,
		newSignupAction: 'Email or Book',

		blankNobodyTitle: (count: number, name: string) => `Get ${blankSheetsCountWords(count)} to ${name}`,
		blankNobodySub: (date: string, start: string) => `By ${shiftStartWords(date, start)}`,
		blankNobodyAction: 'Choose Pickup or Delivery',

		blankPickupTitle: (name: string, count: number) => `${name} is going to pick up ${blankSheetsCountWords(count)} from you`,
		blankPickupAction: 'Sheets Picked Up',

		blankUnconfirmedTitle: (name: string) => `Confirm ${possessive(name)} blank sheets arrived`,
		blankUnconfirmedSub: (giver: string, count: number, date: string, start: string) =>
			`${giver} was due to deliver ${blankSheetsCountWords(count)} by ${shiftStartWords(date, start)}`,
		blankUnconfirmedAction: 'Confirm Blank Sheets Arrived',

		wayBackTitle: (name: string) => `Ask ${name} how the sheets will get to you`,
		wayBackSub: (name: string) => `${name} has completed sheets`,
		wayBackAction: 'Choose Pickup or Hand-Off',

		receiveDropoffTitle: (name: string) => `${name} is going to hand completed sheets to you`,
		receiveDropoffSub: (plan: string | null, name: string, reported: number) =>
			[plan, `${name} reported ${signaturesCountWords(reported)}`].filter(Boolean).join('. '),
		receiveHeldTitle: (runner: string, name: string) =>
			`${runner} has ${possessive(name)} completed sheets for you`,
		receiveHeldSub: (name: string, reported: number) =>
			`${name} reported ${signaturesCountWords(reported)}`,
		receiveUnconfirmedTitle: (name: string, collector: string) =>
			`Confirm ${possessive(name)} completed sheets from ${collector}`,
		receiveUnconfirmedSub: (collector: string, dueDay: string, name: string, reported: number) =>
			`${collector} was due to collect by ${shortDayWords(dueDay)}. ${name} reported ${signaturesCountWords(reported)}`,
		receiveAction: 'I Have the Sheets',

		countTitle: (name: string) => `Count ${possessive(name)} sheets`,
		countSub: (name: string, reported: number) => `${name} reported ${signaturesCountWords(reported)}`,
		countAction: 'Count Signatures',

		checkResultTitle: 'Enter the signature checker’s result',
		checkResultSub: (unchecked: number) =>
			`${unchecked.toLocaleString('en-US')} counted ${unchecked === 1 ? 'signature has' : 'signatures have'} no result yet`,
		checkResultAction: 'Enter Result',

		rebookTitle: (name: string) => `Rebook ${name}`,
		rebookSub: (name: string, counted: number) =>
			counted === 1
				? `${possessive(name)} 1 signature is counted.`
				: `${possessive(name)} ${counted} signatures are counted.`,
		rebookSubEarlier: (name: string, reported: number, day: string) =>
			`${name} reported ${signaturesCountWords(reported)} on ${shortDayWords(day)}.`,
		rebookAction: 'Email or Book',

		openShiftTitle: (date: string, start: string, end: string) =>
			`Find someone for ${shiftWhenWords(date, start, end)}`,
		openShiftSub: (placeName: string, priority: boolean) =>
			`${priority ? 'Priority shift. ' : ''}Nobody is booked at ${placeName}`,
		openShiftAction: 'Find Someone',

		signupNoteFrom: (cameInBy: string | null) =>
			cameInBy === 'by phone'
				? 'Told you by phone'
				: cameInBy === 'in person'
					? 'Told you in person'
					: 'Written on the signup form'
	};
}

export function handOffWords(h: {
	sheets: 'blank' | 'completed';
	state: HandOff['state'];
	from: string;
	to: string;
	count: number;
	day: string | null;
	where?: string | null;
	isVolunteerPickup?: boolean;
	isVolunteerDropoff?: boolean;
	held?: { by: string; since: string } | null;
	personName?: string;
}): string {
	if (h.sheets === 'blank') {
		if (h.state === 'done') {
			return h.day ? `${h.to} received ${blankSheetsCountWords(h.count)} on ${shortDayWords(h.day)}.` : `${h.to} has blank sheets.`;
		}
		if (h.state === 'nobody') return 'Pickup or delivery not chosen.';
		if (h.isVolunteerPickup) {
			return h.state === 'unconfirmed' && h.day
				? `${h.to} was due to pick up ${blankSheetsCountWords(h.count)} by ${shortDayWords(h.day)}, not confirmed yet.`
				: `${h.to} is going to pick up ${blankSheetsCountWords(h.count)}${h.day ? ` by ${shortDayWords(h.day)}` : ''}.`;
		}
		if (h.state === 'unconfirmed') {
			return `${h.from} was due to deliver ${blankSheetsCountWords(h.count)}${h.day ? ` by ${shortDayWords(h.day)}` : ''}, not confirmed yet.`;
		}
		return `${h.from} is going to deliver ${blankSheetsCountWords(h.count)}${h.day ? ` by ${shortDayWords(h.day)}` : ''}.`;
	}

	if (h.state === 'done') {
		return h.day ? `Completed sheets arrived on ${shortDayWords(h.day)}.` : 'Completed sheets arrived.';
	}
	if (h.held) {
		return `${h.held.by} has ${possessive(h.personName ?? h.from)} completed sheets.`;
	}
	if (h.state === 'nobody') return 'Pickup or hand-off not chosen.';
	if (h.isVolunteerDropoff) {
		const plan = [h.where ? `at ${h.where}` : null, h.day ? shortDayWords(h.day) : null].filter(Boolean).join(', ');
		if (h.state === 'unconfirmed') {
			return `${h.from} was due to hand completed sheets to you${plan ? ` (${plan})` : ''}, not confirmed yet.`;
		}
		return `${h.from} is going to hand completed sheets to you${plan ? `, ${plan}` : ''}.`;
	}
	if (h.state === 'unconfirmed') {
		return `${h.to} was due to pick up completed sheets from ${h.from}${h.day ? ` by ${shortDayWords(h.day)}` : ''}, not confirmed yet.`;
	}
	return `${h.to} is going to pick up completed sheets from ${h.from}${h.day ? ` by ${shortDayWords(h.day)}` : ''}.`;
}

export function dropoffPlanPhrase(where: string | null, day: string | null, today: string): string | null {
	const at = where ? `at ${where}` : null;
	const when = day ? shortDayWords(day) : null;
	if (!at && !when) return null;
	const parts = [at, when].filter(Boolean).join(', ');
	if (day && day < today) return `Was due ${parts}`;
	return parts.charAt(0).toUpperCase() + parts.slice(1);
}

export function totalsItems(reported: number, counted: number, verified: number | null) {
	return [
		{ label: 'Reported', n: reported, note: 'What Volunteers Reported' },
		{ label: 'Counted', n: counted, note: 'What the Campaign Counted by Hand' },
		{ label: 'Verified', n: verified, note: 'What the Signature Checker Verified' }
	];
}
