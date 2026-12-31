/**
 * Shared server loader for the Volunteer Scheduling Page (`/v/[token]` and
 * `/next/as/[key]`). Both the live volunteer link and the organizer's read-only
 * "See As a Volunteer" preview call this exact function so both render the same
 * data through the same Svelte component.
 *
 * When `preview` is true (`basePath` is `/next/as/<key>`, `token` is `''`), no
 * volunteer link or token is ever placed in any URL or field, and calendar
 * download auto-refresh is disabled.
 */
import type { Cookies } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import {
	myShifts,
	openAndFullSpots,
	type PublicShift
} from './volunteer';
import {
	readUsualDays,
	readUsualTimes,
	USUAL_DAY_TOKENS,
	USUAL_TIME_TOKENS
} from '../../schedule/usualDays';
import { appEdits, canChange, writesWorkbook } from './mode';
import { volunteerNotices } from '../sync/outbox';
import {
	addDays,
	dateWords,
	dayMonthWords,
	daysBetween,
	monthDayOrdinal,
	phoneWords,
	shortDayWords,
	timeWords,
	todayIn,
	weekdayWords
} from '../../schedule/dates';
import { googleCalendarUrl } from '../../schedule/ics';
import {
	calledOff,
	carrying,
	keeperLine,
	myRuns,
	openRunsNear,
	petitionKeeper,
	primaryKey,
	stockAfter,
	yourSheets,
	type MyRun
} from './runner';
import { heldSheetsLine, reportDue } from './report';
import { volunteerSheetLine } from '../../schedule/sheets';
import { sheetsTag, tagWords, withScheduled } from '../../schedule/sheetsTag';
import { scheduledOnSheetLog, sheetsInHandSet } from './sheetPlan';
import { ownTimeRequestsFor } from './sheetRequest';
import { inLastHour, startsInWords } from '../../schedule/lastHour';
import { groupContact } from '../../schedule/contact';
import { droppedSince } from '../../schedule/handoffs';
import { addressOnFileOf } from '../../schedule/address';
import {
	emptyWardLine,
	narrowsNothing,
	spotMatches,
	TIME_WORDS,
	wardChoices,
	type SpotNarrow
} from '../../schedule/spotFilter';
import { isVolunteerPriority } from '../../schedule/priorities';
import { addPick, picksQuery, readPicks, removePick, type Picks } from '../../schedule/picks';
import { comingDays, placeLine, runDays } from '../../schedule/calendarMonth';
import { dayRows, shiftRow, trayItem } from '../../schedule/ownLink';
import { keptDropOff } from './dropOffNote';

const HOURS_48 = 48 * 3_600_000;
/** A sheets count over this is no answer: the count question shows again (A1 carry). */
const MAX_SHEETS = 500;
/** B4 (Dennis, 2026-12-12): under the count box when Next is pressed with it empty or unusable. */
const COUNT_ERROR = 'How many sheets? Type a number.';
/** B13: the Booked screen's words when nothing new was booked, only shifts already this person's. */
const ALREADY = ['This shift is already booked.', 'These shifts are already booked.'];
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

type Group = typeof schema.org.$inferSelect;
type Person = typeof schema.person.$inferSelect;

/** The scheduling link with these picks: `/v/<token>?pick=...`, or the bare page with none. */
const linkAt = (basePath: string, p: Picks, extra = '') => {
	const query = [picksQuery(p), extra].filter(Boolean).join('&');
	return `${basePath}${query ? `?${query}` : ''}`;
};

/** Days from today to the end of next month: the calendar's reach (4.2). */
function calendarSpan(today: string): number {
	const next = addDays(`${today.slice(0, 7)}-01`, 32).slice(0, 7);
	return daysBetween(today, addDays(`${addDays(`${next}-01`, 32).slice(0, 7)}-01`, -1));
}

type FilterKey = { label: string; href: string; current: boolean };

/**
 * The booking area's filter keys: Time of day and Ward. Each key keeps the picks, the day and the other filters (including priority).
 * Ward offers All and each ward with an open spot among those the other filters leave (Ward 1 to 8 order).
 */
function filterKeys(basePath: string, base: Picks, now: SpotNarrow, open: PublicShift[]): { tod: FilterKey[]; ward: FilterKey[] } {
	const href = (n: SpotNarrow) => linkAt(basePath, { ...base, filter: narrowsNothing(n) ? undefined : n });
	const wards = wardChoices(open.filter((s) => spotMatches(s, { ...now, ward: null })), now.ward);
	return {
		tod: TIME_WORDS.map(([v, label]) => ({ label, href: href({ ...now, tod: v }), current: now.tod === v })),
		ward: [{ label: 'Any', href: href({ ...now, ward: null }), current: !now.ward }, ...wards.map((w) => ({ label: w, href: href({ ...now, ward: w }), current: now.ward === w }))]
	};
}

/** A booking's sheets answer as its button reads it: sheets in hand (have or print), sheets needed, or none yet. */
function sheetsAnswerOf(has: string | null): 'have' | 'need' | null {
	if (has === 'have' || has === 'print') return 'have';
	if (has === 'pickup' || has === 'dropoff') return 'need';
	return null;
}

type BuddyAnswer = { answer: 'yes' | 'no' | null };

/** The buddy answer from the address only: neither option is chosen in advance (P-6). No name is asked (Dom, 2026-12-09). */
function buddyFrom(q: URLSearchParams): BuddyAnswer {
	const a = q.get('buddy');
	return { answer: a === 'yes' ? 'yes' : a === 'no' ? 'no' : null };
}

/** The answer as a query, without a leading "?"; empty with no answer. */
function buddyQuery(b: BuddyAnswer): string {
	if (!b.answer) return '';
	return new URLSearchParams({ buddy: b.answer }).toString();
}

/** The answer in words, on Check and book. Never the name typed (spec section 9). */
function buddyWords(b: BuddyAnswer): string | null {
	if (b.answer === 'no') return 'No.';
	if (b.answer === 'yes') return 'Yes, if another volunteer is free.';
	return null;
}

/** The sheets answer in words, on Check and book (4.3). */
function sheetWords(a: NonNullable<Picks['sheets']>, shifts: number): string {
	if (a.have) return 'You already have sheets.';
	return `${a.count} ${a.count === 1 ? 'sheet' : 'sheets'}, ${a.how === 'pickup' ? 'you can pick them up' : 'you will need them dropped off'}. ${shifts > 1 ? "Your shifts won't" : "Your shift won't"} be confirmed until someone contacts you to schedule the sheet ${a.how === 'pickup' ? 'pickup' : 'drop-off'}.`;
}

/** The runner sections show for a person marked Can deliver and pick up, in a moved group with the petition on (G6, G16). */
const runsSheets = (group: Group, person: Person) => appEdits(group.mode) && group.petition_on && person.can_run_sheets;

const sheetsWord = (n: number, kind = '') => `${n} ${kind}${n === 1 ? 'sheet' : 'sheets'}`;

/** "Drop off 5 blank sheets for Sam" or "Pick up about 3 signed sheets from Sam": the mockup's run words. */
function runWhat(kind: 'delivery' | 'pickup', first: string, sheets: number | null, blank = false): string {
	// Blank sheets back from a dropped shift (spec 8.2): never signed sheets.
	if (blank) return `Pick up ${sheets === null ? 'blank sheets' : sheetsWord(sheets, 'blank ')} from ${first}`;
	if (kind === 'delivery') return `Drop off ${sheets === null ? 'blank sheets' : sheetsWord(sheets, 'blank ')} for ${first}`;
	return `Pick up ${sheets === null ? 'signed sheets' : `about ${sheetsWord(sheets, 'signed ')}`} from ${first}`;
}

/** "Before Sam's shift, Saturday 12 Dec, 10 am to 1 pm at Union Market": when the run happens against the volunteer's shift. */
function runWhen(r: MyRun): string | null {
	if (!r.shift) return null;
	const at = `${dayMonthWords(r.shift.date)}, ${timeWords(r.shift.start, r.shift.end)}${r.shift.place ? ` at ${r.shift.place}` : ''}`;
	// Blank sheets back: the shift was dropped, so the run is not before or after it.
	if (r.blank) return `${r.first} dropped the shift on ${at}`;
	return `${r.kind === 'delivery' ? 'Before' : 'After'} ${r.first}'s shift, ${at}`;
}

/** "Saturday, December 12th": weekday, comma, month, ordinal day for the volunteer day heading (D6). */
const selectedDayWords = (iso: string) => `${weekdayWords(iso)}, ${monthDayOrdinal(iso)}`;

/** My usual days as the page shows them: the chips ticked, every chip, and one line in words. */
function usualView(usualDays: string | null, usualTimes: string | null) {
	const days = readUsualDays(usualDays);
	// The chips are Morning, Afternoon and Evening (D15).
	const times = readUsualTimes(usualTimes);
	const saved = [...days, ...times];
	const words = saved.length
		? `Usually ${saved.join(', ')}. Change them any time.`
		: 'Pick the days and times you can usually go out. Change them any time.';
	return { days, times, dayTokens: [...USUAL_DAY_TOKENS], timeTokens: [...USUAL_TIME_TOKENS], words };
}

/**
 * Sheet runs (spec 7): the switch's count, How many sheets do you have with
 * you right now, and the run calendar with the chosen day's runs. The address
 * carries the view (`cal=runs`), the month, the day, the run whose When and
 * where is open to change (`edit`) and the run being finished (`finish`).
 */
async function runnerView(
	db: Db,
	group: Group,
	personKey: string,
	basePath: string,
	today: string,
	q: URLSearchParams,
	shown: boolean
) {
	const [carried, runs, asked, keeper, off] = await Promise.all([
		carrying(db, group.id, personKey),
		myRuns(db, group.id, personKey, today),
		openRunsNear(db, group.id, personKey, today),
		petitionKeeper(db, group.id),
		calledOff(db, group.id, personKey, today)
	]);
	const askedAhead = asked.filter((a) => a.date >= today);
	const count = { mine: runs.length, asked: group.runner_pool ? asked.length : null };
	if (!shown) return { count, shown: false as const };
	const link = (extra: Record<string, string | null>) => {
		const p = new URLSearchParams({ cal: 'runs' });
		for (const [k, v] of Object.entries(extra)) if (v) p.set(k, v);
		return `${basePath}?${p}`;
	};
	// The month: asked for, the chosen day's, the soonest run's, else this month (spec 4.2: this month and the next).
	const thisMonth = today.slice(0, 7);
	const months = [thisMonth, addDays(`${thisMonth}-01`, 32).slice(0, 7)];
	const day = q.get('day') && ISO_DAY.test(q.get('day')!) ? q.get('day')! : null;
	const soonest =
		[...runs.map((r) => r.date).filter((d) => d >= today), ...askedAhead.map((a) => a.date)].sort()[0] ??
		runs[0]?.date ??
		null;
	const askedMonth = q.get('month');
	const month =
		askedMonth && months.includes(askedMonth)
			? askedMonth
			: day && months.includes(day.slice(0, 7))
				? day.slice(0, 7)
				: soonest && months.includes(soonest.slice(0, 7))
					? soonest.slice(0, 7)
					: thisMonth;
	const days = runDays(
		month,
		today,
		runs.map((r) => r.date),
		askedAhead.map((a) => a.date)
	);
	const firstDay =
		days.find((d) => d.state === 'open' && d.date >= today)?.date ??
		days.find((d) => d.state === 'open')?.date ??
		null;
	const selected = day ?? firstDay;
	// G12: each delivery's stock line, in the order the runner does them.
	const lines = stockAfter(runs, carried.blank, keeper?.first ?? null);
	const edit = q.get('edit');
	const here = { month, day: selected };
	const mineItem = (r: MyRun, i: number) => ({
		id: r.id,
		kind: r.kind,
		tag: r.kind === 'delivery' ? 'Drop off' : 'Pick up',
		due: `Due ${dayMonthWords(r.date)}`,
		what: runWhat(r.kind, r.first, r.kind === 'delivery' || r.blank ? r.sheets : (r.reported ?? r.sheets), r.blank),
		when: runWhen(r),
		address: r.address,
		note: r.note,
		giver: r.giver ? `Assigned to you by ${r.giver}` : null,
		first: r.first,
		phone: r.phone ? { tel: r.phone.replace(/[^\d+]/g, ''), words: phoneWords(r.phone) } : null,
		whenWhere: r.whenWhere,
		editing: !r.whenWhere || edit === r.id,
		changeHref: link({ ...here, edit: r.id }),
		stock: lines[i].words ? lines[i] : null,
		line: r.line,
		doneHref: link({ ...here, finish: r.id })
	});
	const askedItem = (a: (typeof asked)[number]) => ({
		id: a.runId,
		tag: a.kind === 'delivery' ? 'Drop off' : 'Pick up',
		due: `Due ${dayMonthWords(a.date)}`,
		askedBy: `${a.askedBy ?? 'Your organizer'} asked the runners`,
		// The mockup's asked run: what, when, then "part · near street"; no name, no house number until it is yours.
		what:
			a.kind === 'delivery'
				? `Drop off ${a.sheets === null ? 'blank sheets' : sheetsWord(a.sheets, 'blank ')}`
				: 'Pick up signed sheets',
		when:
			a.kind === 'delivery'
				? a.forShift
					? `Before a shift on ${dayMonthWords(a.forShift)}`
					: null
				: `After a shift, from ${dayMonthWords(a.date)}`,
		where: [a.area, a.street ? `near ${a.street}` : null].filter(Boolean).join(' · ') || null
	});
	const items = runs.map((r, i) => ({ r, item: mineItem(r, i) }));
	const dayRuns = items.filter(({ r }) => r.date === selected).map(({ item }) => item);
	const dayAsked = askedAhead.filter((a) => a.date === selected).map(askedItem);
	// Review I1, M1: a run of the runner's from before the shown month, and an asked run past its day, have no day on the calendar.
	const stillMine = items.filter(({ r }) => r.date < `${month}-01`).map(({ item }) => item);
	const stillAsked = asked.filter((a) => a.date < today).map(askedItem);
	const finishing = runs.find((r) => r.id === q.get('finish')) ?? null;
	return {
		count,
		shown: true as const,
		/** How many sheets do you have with you right now: filled in from the ledger; a blank stock never counted is left empty. */
		carry: { blank: carried.blank, signed: carried.signedTotal },
		/** Where the signed sheets go, and by when (G11, B3). */
		keeper:
			carried.signedTotal > 0 && carried.signed.length
				? keeperLine(
						{ sheets: carried.signedTotal, due: carried.signed[0].due, keeper: keeper?.first ?? null },
						keeper?.spot ?? null
					)
				: null,
		/** Deliveries and pickups called off (S11): a line, no keys. */
		off,
		pool: group.runner_pool,
		month,
		days,
		selected,
		selectedWords: selected ? selectedDayWords(selected) : null,
		none: runs.length === 0 && asked.length === 0,
		monthLinks: Object.fromEntries(months.map((m) => [m, link({ month: m })])),
		dayLinks: Object.fromEntries(days.filter((d) => d.state === 'open').map((d) => [d.date, link({ month, day: d.date })])),
		/** Phone: the chosen day opens over the calendar; Close goes back to it. */
		sheetOpen: !!day,
		closeHref: link({ month }),
		/** The address a form posts from, so a refusal shows on this view and day. */
		query: new URLSearchParams(
			Object.entries({ cal: 'runs', month, day: selected ?? '' }).filter(([, v]) => v)
		).toString(),
		runs: dayRuns,
		asked: dayAsked,
		/** Still to do: runs with no day on the calendar shown (review I1, M1), with the same keys. */
		still: { runs: stillMine, asked: stillAsked },
		finish: finishing
			? {
					id: finishing.id,
					kind: finishing.kind,
					title: finishing.kind === 'delivery' ? `Dropped off for ${finishing.first}` : `Picked up from ${finishing.first}`,
					question:
						finishing.kind === 'delivery'
							? 'How many blank sheets did you drop off?'
							: finishing.blank
								? 'How many blank sheets did you get?'
								: 'How many signed sheets did you get?',
					value: finishing.kind === 'delivery' || finishing.blank ? (finishing.sheets ?? '') : (finishing.reported ?? ''),
					hint: finishing.kind === 'delivery' ? 'The planned number is filled in. Change it if it was different.' : 'A guess is fine.',
					backHref: link(here)
				}
			: null
	};
}

export async function loadVolunteerSchedulingPage(opts: {
	db: Db;
	group: Group;
	person: Person;
	q: URLSearchParams;
	cookies: Cookies | null;
	now: Date;
	token: string;
	basePath?: string;
	preview?: boolean;
}) {
	const { db, group, person, q, cookies, now, token, preview = false } = opts;
	const basePath = opts.basePath ?? `/v/${token}`;
	const today = todayIn(group.time_zone, now);
	// B20 (2026-12-12): the reads that do not depend on each other go together; the wait was mostly one round trip after another.
	const span = calendarSpan(today);
	const [mine, { open, full }] = await Promise.all([
		myShifts(db, group, person.source_key, now, { untilEnd: true }),
		openAndFullSpots(db, group, now, span, person.source_key)
	]);
	const live = mine.filter((m) => m.state !== 'cancelled');
	// A synced group: Confirmed waits for the check-in (D4). Since book-first
	// (2026-12-08) anyone on People books; the Onboarding form gates sheets only.
	const synced = writesWorkbook(group.mode);
	const moved = appEdits(group.mode);
	const openByKey = new Map(open.map((s) => [s.key, s]));

	// The picks, from the address (4.3). Bad values are dropped without a word.
	const asked = readPicks(q, new Set(openByKey.keys()));
	// The spot being swapped out: one of this person's own coming ones, moved groups only (13.4).
	const swap = moved && asked.swap && live.some((m) => m.bookingKey === asked.swap) ? asked.swap : null;
	// The drop-off details typed on the Sheets step, kept for this shift off the address (dropOffNote.ts).
	const kept = cookies ? keptDropOff(cookies, asked.shifts[0] ?? null) : null;
	const note = kept?.note ?? null;
	const day = asked.day && ISO_DAY.test(asked.day) ? asked.day : null;
	// B2 (2026-12-12): a picked shift that starts within the hour takes no sheets request online, so a need answer is no answer.
	// One shift is picked at a time (`readPicks`); with several, the first inside the hour rules for all.
	const lastHour = group.petition_on
		? (asked.shifts
				.map((k) => openByKey.get(k)!)
				.find((s) => inLastHour(s.date, s.start, group.time_zone, now) !== null) ?? null)
		: null;
	const lastHourMinutes = lastHour ? inLastHour(lastHour.date, lastHour.start, group.time_zone, now)! : null;
	const sized = asked.sheets && !asked.sheets.have && asked.sheets.count > MAX_SHEETS ? null : asked.sheets;
	const counted = lastHour && sized && !sized.have ? null : sized;
	// With the petition on, the Sheets step always shows (including for a person with sheets on record); with the petition off it is skipped. A change of shift asks it too (ruling, A4 fix round 1).
	const needsSheets = group.petition_on;
	const sheets = needsSheets ? counted : null;
	let step = asked.step;
	if (step === 'sheets' && !needsSheets) step = 'check';
	if (step === 'check' && needsSheets && !sheets) step = 'sheets';
	const picks: Picks = { shifts: asked.shifts, step, sheets, swap, day, ...(asked.filter ? { filter: asked.filter } : {}) };
	// The time, ward and priority filters narrow the calendar and the day's shifts; your own stay.
	const filter: SpotNarrow = asked.filter ?? { tod: 'any', ward: null, pri: false };
	const shown = open.filter((s) => spotMatches(s, filter));
	const shownFull = full.filter((s) => spotMatches(s, filter));
	const picked = picks.shifts
		.map((k) => openByKey.get(k)!)
		.sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
	// A count or a way sent with no usable answer: say what is missing.
	// Only an answer that cannot be used (the fallback from Check and book) is an error; a valid one carried back by Back or Change is not.
	const sent = step === 'sheets' && !counted && !lastHour && (q.has('n') || q.has('how'));
	const n = Number(q.get('n'));
	// B4: an empty or unusable count says so under the box; a missing way says so under the choices.
	const countError = sent && !(Number.isInteger(n) && n > 0 && n <= MAX_SHEETS) ? COUNT_ERROR : null;
	const sheetsError = !sent || countError ? null : 'Pick how you want to get them.';
	const want: 'need' | 'have' | null = lastHour
		? sheets?.have
			? 'have'
			: null
		: countError || sheetsError || q.get('want') === 'need' || (sheets && !sheets.have)
			? 'need'
			: sheets?.have
				? 'have'
				: null;
	// "I already have sheets" books from the Sheets step (S2-9), so that path has no Check and book step.
	// Check and book shows once "I need sheets" is chosen, or when the address asks for it.
	const steps: ('pick' | 'sheets' | 'check')[] = !needsSheets
		? ['pick', 'check']
		: want === 'need' || step === 'check'
			? ['pick', 'sheets', 'check']
			: ['pick', 'sheets'];
	// Want a buddy?, asked on the Sheets step when there is one, carried in the address to Check and book (S2-9).
	// Neither radio is checked by default when the volunteer has not answered in this booking flow (P-6).
	const buddy = buddyFrom(q);
	const buddyExtra = buddyQuery(buddy);
	const withBuddy = (...parts: string[]) => [...parts, buddyExtra].filter(Boolean).join('&');

	// The Booked screen: `done` names the shifts just booked. Any other `done` is a sentence from another action.
	const doneKeys = preview ? [] : q.getAll('done').filter((k) => live.some((m) => m.shift.key === k));
	const screen = doneKeys.length ? 'done' : step === 'pick' ? 'cal' : step;

	// The calendar runs from this week to the last day with a shift, whatever the filters, so it keeps its shape as they change.
	const bookedDates = live.filter((m) => m.bookingKey !== swap).map((m) => m.shift.date);
	const pickedDates = picked.map((s) => s.date);
	const lastDate = [...open.map((s) => s.date), ...bookedDates].sort().at(-1) ?? null;
	const days = comingDays(today, lastDate, shown, bookedDates, pickedDates);
	// Desktop shows a day from the start: the chosen one, else the first bookable day.
	const selected = day ?? days.find((d) => d.state === 'open' && d.open > 0)?.date ?? null;
	const held = live.filter((m) => m.bookingKey !== swap).map((m) => m.shift);
	const rows = selected ? dayRows(selected, shown, shownFull, live.map((m) => m.shift), held, picked) : [];
	const base = { ...picks, step: 'pick' as const };
	// B2: with the petition off nobody needs sheets, so no row needs the second way.
	const lastHourOf = (key: string) => {
		if (!group.petition_on) return null;
		const s = openByKey.get(key);
		const m = s ? inLastHour(s.date, s.start, group.time_zone, now) : null;
		return m === null ? null : startsInWords(m);
	};
	const at = { ...base, day: selected };
	const swapping = swap ? live.find((m) => m.bookingKey === swap)! : null;

	// Spec 7: a runner's second calendar, Sheet runs, behind the switch. A plain volunteer never gets it, whatever the address says.
	const isRunner = runsSheets(group, person);
	const runsView = isRunner && q.get('cal') === 'runs';
	// G14: who brings the volunteer's sheets, once a runner is named (moved, petition on). B20: these reads go together.
	const [dueList, runner, sheetsComing, bookings, droppedNotices, ownTimeRequests] = await Promise.all([
		canChange(group.mode) ? reportDue(db, group, person.source_key, now) : Promise.resolve([]),
		isRunner ? runnerView(db, group, person.source_key, basePath, today, q, runsView) : Promise.resolve(null),
		moved && group.petition_on ? yourSheets(db, group.id, person.source_key, today) : Promise.resolve([]),
		group.petition_on
			? forOrg(db, group.id).select(schema.booking, eq(schema.booking.person_key, person.source_key))
			: Promise.resolve([]),
		synced ? volunteerNotices(db, group.id, person.source_key) : Promise.resolve([]),
		synced && group.petition_on ? ownTimeRequestsFor(db, group, person.source_key) : Promise.resolve([])
	]);
	const due = dueList[0];
	// G21 & P-5: one filled key: a picked shift in the tray leads while picking, else a report due, then "I got them" due today or past, then the open spots.
	// On Sheet runs, Done on the next run due (M2) is the filled key there; the volunteer's keys are on the other view.
	const gotDue = sheetsComing.find((x) => x.due && !x.notCome)?.id ?? null;
	const key = primaryKey({ reportDue: !!due, deliveryDue: !!gotDue, runDue: false, picked: picked.length > 0 });
	// A5 & B7: the status tag and per-shift sheets-in-hand signal, worked out from the plan, done deliveries and handoffs.
	const { inHand, plans, handoffs, out, delivered, haveAt } = await sheetsInHandSet(
		db,
		group,
		person.source_key,
		bookings,
		now
	);
	// B7: a drop-off or pickup is scheduled once the Sheet log shows a Drop-off/pickup scheduled day (synced), or a runner is named for it (moved).
	const onSheetLog =
		synced && group.petition_on ? await scheduledOnSheetLog(db, group.id, bookings, plans) : new Set<string>();
	const isScheduled = (bookingKey: string) =>
		onSheetLog.has(bookingKey) || sheetsComing.some((x) => x.bookingKey === bookingKey && !x.notCome);
	const tagOf = (bookingKey: string) => {
		const plan = plans.find((p) => p.booking_key === bookingKey) ?? null;
		const gotIt = plan
			? out > 0 && droppedSince(handoffs.filter((h) => h.date <= today), todayIn(group.time_zone, plan.answered_at))
			: inHand.has(bookingKey) && !haveAt && !delivered;
		const has = plan ? plan.has : haveAt ? 'have' : null;
		const tag = withScheduled(sheetsTag({ petitionOn: group.petition_on, has, delivered, gotBlank: gotIt }), isScheduled(bookingKey));
		return { tag, tagWords: tagWords(tag) };
	};
	/** B7 (2026-12-12): the shift card's sheets line in the volunteer's words. Never "in hand" under an "on the way" tag (final review M2). */
	const cardLine = (bookingKey: string, shiftDate: string) => {
		const plan = plans.find((p) => p.booking_key === bookingKey) ?? null;
		const tag = tagOf(bookingKey).tag;
		return volunteerSheetLine(plan, shiftDate, { inHand: tag === 'in-hand', scheduled: tag === 'scheduled' });
	};
	const heldSheets =
		screen === 'sheets' && group.petition_on ? await heldSheetsLine(db, group.id, person.source_key, sheetsComing) : null;
	const nextStep = needsSheets && !sheets ? 'sheets' : 'check';

	return {
		off: false as const,
		basePath: opts.basePath,
		droppedNotices,
		ownTimeHref: synced && group.petition_on ? `${basePath}/request` : null,
		ownTimeRequests,
		// My usual days (2026-12-08): the chips People H and I hold, read from what is on file.
		usual: usualView(person.usual_days, person.usual_times),
		runner,
		runsView,
		sheetsComing: sheetsComing.map((x) => ({ ...x, primary: key === 'got-them' && x.id === gotDue })),
		/** The tray's Next is the filled key when nothing above it is due. */
		spotsPrimary: key === 'spots',
		reportPrimary: key === 'report',
		group: group.name,
		contact: groupContact(group),
		// The after-shift band (W6a, W6b; C3, mockup 5B, 2026-12-12): with the petition on it leads with the job, getting the signed
		// sheets back, then the shift's place and day and why; the button is Return sheets. With it off, the question and Send shift report.
		report: due
			? {
					bookingKey: due.bookingKey,
					started: due.started,
					question: group.petition_on
						? 'Next: get your signed sheets back to us'
						: `How did your shift at ${due.shift.where} go?`,
					where: due.shift.where,
					when: `${weekdayWords(due.shift.date)}, ${monthDayOrdinal(due.shift.date)}, ${timeWords(due.shift.start, due.shift.end)}`,
					line: group.petition_on
						? 'Signed sheets only count once they reach us, so someone has to be scheduled to collect them.'
						: `It was ${weekdayWords(due.shift.date)}, ${monthDayOrdinal(due.shift.date)}, ${due.shift.end ? 'from' : 'at'} ${timeWords(due.shift.start, due.shift.end)}. Send a short report.`
				}
			: null,
		petitionOn: group.petition_on,
		moved,
		token: preview ? '' : token,
		first: (person.name ?? '').split(' ')[0] || 'there',
		addressOnFile: addressOnFileOf(person),
		/** Arrived from the sign-up link (`?first=1`, spec 5): the first-visit line under the greeting. */
		welcome: !preview && q.get('first') === '1' && screen === 'cal',
		mine: mine.map((m) => {
			const started = m.start.getTime() <= now.getTime();
			return {
				...m,
				canConfirm: !synced && !started && m.state === 'booked' && m.start.getTime() - now.getTime() < HOURS_48,
				canCancel: !started,
				words: `${dateWords(m.shift.date)}, ${timeWords(m.shift.start, m.shift.end)}`,
				day: dayMonthWords(m.shift.date),
				from: timeWords(m.shift.start, ''),
				to: m.shift.end ? timeWords(m.shift.end, '') : '',
				place: placeLine(m.shift),
				sheets: cardLine(m.bookingKey, m.shift.date),
				...tagOf(m.bookingKey),
				// The booking's sheets answer, so its button names the switch (Dom, 2026-12-09): have (or print) or need.
				sheetsAnswer: sheetsAnswerOf(plans.find((p) => p.booking_key === m.bookingKey)?.has ?? null),
				// Change to a different shift: moved groups only (13.4).
				changeHref: moved && !started ? `${basePath}?${new URLSearchParams({ swap: m.bookingKey })}` : null
			};
		}),
		// The booking area (4.1 to 4.3).
		screen,
		picks,
		steps,
		want,
		sheetsError,
		countError,
		heldSheets,
		/** B2: the picked shift starts within the hour: the Sheets step offers a call or a text in place of "I need sheets". */
		lastHour:
			lastHour && lastHourMinutes !== null
				? {
						minutes: lastHourMinutes,
						start: timeWords(lastHour.start, ''),
						where: placeLine(lastHour).title,
						refused: q.get('late') === '1'
					}
				: null,
		/** Sheets typed so far, to fill the form again: never a number nobody typed. */
		typed: {
			n: sheets && !sheets.have ? String(sheets.count) : sent ? (q.get('n') ?? '') : '',
			how: sheets && !sheets.have ? sheets.how : (q.get('how') ?? ''),
			...(kept?.hasDeliverTo ? { deliverTo: kept.deliverTo ?? '' } : {}),
			instructions: note ?? ''
		},
		/** The drop-off address and note for Check and book's POST form, never for a link. */
		dropOffTo: sheets && !sheets.have && sheets.how === 'dropoff' ? (kept?.deliverTo ?? null) : null,
		dropOffNote: sheets && !sheets.have && sheets.how === 'dropoff' ? note : null,
		title: swap ? 'Pick your new shift' : live.length ? 'Book an additional shift' : 'Book a shift',
		swapping: swapping ? { day: dayMonthWords(swapping.shift.date), where: placeLine(swapping.shift).title } : null,
		today,
		days,
		/** No open shift in the calendar's reach (4.2, 13.8). */
		none: open.length === 0,
		selected,
		selectedWords: selected ? selectedDayWords(selected) : null,
		/** The filters at the top of the booking area, in the order time, ward: links read here, so they work without script. */
		filters: filterKeys(basePath, base, filter, open),
		/** Priority checkbox beside the calendar legend (P-2): hidden fields keep every other filter, pick and day. */
		hasPriority: open.some(isVolunteerPriority),
		priOnly: filter.pri,
		priFields: [
			...new URLSearchParams(
				linkAt(basePath, {
					...base,
					filter: narrowsNothing({ ...filter, pri: false }) ? undefined : { ...filter, pri: false }
				}).split('?')[1] ?? ''
			).entries()
		],
		/** A filter is on and leaves no open shift. */
		filteredOut: open.length > 0 && shown.length === 0,
		/** A ward is picked, some shifts show (ticked Shifts priorities from other wards), and none is in that ward. */
		emptyWardNote: emptyWardLine(filter.ward, shown),
		filtering: !narrowsNothing(filter),
		/** The query of the calendar's links: the picks, with no day. */
		calQuery: picksQuery({ ...base, day: null }),
		/** Phone: the chosen day opens over the calendar; Close goes back to it. */
		sheetOpen: !!day,
		closeHref: linkAt(basePath, { ...base, day: null }),
		rows: rows.map((r) => ({
			...r,
			/** B2: an open shift that starts within the hour shows the two ways to book: here with sheets, or by phone. */
			lastHour: r.kind === 'open' ? lastHourOf(r.key) : null,
			pickHref: swap
				? linkAt(basePath, { shifts: [r.key], step: 'check', sheets: null, swap, day: null })
				: `${linkAt(basePath, addPick(at, r.key))}#pick-tray`,
			removeHref: linkAt(basePath, removePick(at, r.key))
		})),
		tray: picked.map((s) => trayItem(s, linkAt(basePath, removePick(base, s.key)))),
		nextHref: linkAt(basePath, { ...picks, step: nextStep, day: null }),
		// Sheets (4.3). "I need sheets" and "I already have sheets" are keys of one form: need goes on, have books (S2-9).
		buddy: { ...buddy, words: buddyWords(buddy), askedOnSheets: needsSheets },
		pickBackHref: linkAt(basePath, { ...picks, step: 'pick', day: null }),
		// Check and book.
		check: picked.map((s) => ({
			...shiftRow(s, 'picked'),
			day: dayMonthWords(s.date),
			removeHref: linkAt(basePath, removePick({ ...picks, day: null }, s.key))
		})),
		changeSheetsHref: linkAt(
			basePath,
			{ ...picks, step: 'sheets', day: null },
			withBuddy(sheets && !sheets.have ? 'want=need' : '')
		),
		checkBackHref: linkAt(
			basePath,
			{ ...picks, step: needsSheets ? 'sheets' : 'pick', day: null },
			needsSheets ? withBuddy(sheets && !sheets.have ? 'want=need' : '') : ''
		),
		sheetsWords: sheets ? sheetWords(sheets, picked.length) : null,
		// Booked, in date order so per-shift calendar links stay chronological.
		booked: (() => {
			const items = doneKeys
				.map((k) => live.find((m) => m.shift.key === k)!)
				.sort((a, b) => a.shift.date.localeCompare(b.shift.date) || a.shift.start.localeCompare(b.shift.start));
			return items.map((m) => ({
				...shiftRow(m.shift, 'mine'),
				day: dayMonthWords(m.shift.date),
				shortDay: shortDayWords(m.shift.date),
				googleHref: googleCalendarUrl(m.shift, group.time_zone),
				...tagOf(m.bookingKey)
			}));
		})(),
		// B2: the calendar file for the shifts just booked. The Apple/Outlook link comes back to this screen with `got=1`, which
		// then starts the download itself (a page refresh to the file), so it works without script and the page knows the file was taken.
		got: !preview && doneKeys.length > 0 && q.get('got') === '1',
		icsHref: preview
			? ''
			: `/v/${token}/calendar.ics?${doneKeys.map((k) => `b=${encodeURIComponent(live.find((m) => m.shift.key === k)!.bookingKey)}`).join('&')}`,
		gotHref: preview
			? ''
			: `${basePath}?${[
					...doneKeys.map((k) => `done=${encodeURIComponent(k)}`),
					...(['moved', 'note'] as const)
						.filter((n) => q.get(n))
						.map((n) => `${n}=${encodeURIComponent(q.get(n)!)}`),
					'got=1'
				].join('&')}`,
		// 4.3 Booked: the sheets answer just saved, from the plan of a booking just made (a "have" answer shows nothing, as in the mockup).
		// Only while that booking still waits on the call it promises: never beside "Booked, sheets in hand".
		savedSheets: (() => {
			const keys = new Set(doneKeys.map((k) => live.find((m) => m.shift.key === k)!.bookingKey));
			const plan = plans.find(
				(p) =>
					keys.has(p.booking_key) &&
					(p.has === 'pickup' || p.has === 'dropoff') &&
					p.sheets !== null &&
					tagOf(p.booking_key).tag === 'on-the-way'
			);
			return plan
				? sheetWords({ have: false, count: plan.sheets!, how: plan.has as 'pickup' | 'dropoff' }, doneKeys.length)
				: null;
		})(),
		movedFrom: doneKeys.length ? q.get('moved') : null,
		/** B13: nothing new was booked, only shifts already theirs (a second tab, a second press): the page says only that, never "You're booked". */
		alreadyBooked: doneKeys.length && ALREADY.includes(q.get('note') ?? '') ? q.get('note') : null,
		note: doneKeys.length && !ALREADY.includes(q.get('note') ?? '') ? q.get('note') : null,
		done: preview || doneKeys.length ? null : q.get('done'),
		usualSaved:
			!preview &&
			!doneKeys.length &&
			(q.get('done') === 'Saved your usual days.' ||
				q.get('done') === 'Your usual days are as they were.' ||
				q.get('usual') === '1')
	};
}
