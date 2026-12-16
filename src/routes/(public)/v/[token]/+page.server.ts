import { error, fail, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import * as schema from '../../../../lib/server/db/schema';
import { HOLDS_SPOT } from '../../../../lib/server/db/schema';
import { forOrg } from '../../../../lib/server/db/scope';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../lib/server/db/client';
import { fromPersonLink, fullSpots, inLastHourOf, linkProblem, myShifts, openAndFullSpots, openSpots, saveUsualDays, startedBooking, STARTED_NOTICE, type PublicShift } from '../../../../lib/server/app/volunteer';
import { readUsualDays, readUsualTimes, USUAL_DAY_TOKENS, USUAL_TIME_TOKENS } from '../../../../lib/schedule/usualDays';
import { appEdits, canChange, writesWorkbook } from '../../../../lib/server/app/mode';
import { answer, JUST_TAKEN, takeNotes, takeSpots } from '../../../../lib/server/app/book';
import { dismissVolunteerNotice, volunteerNotices } from '../../../../lib/server/sync/outbox';
import { addDays, dateWords, dayMonthWords, daysBetween, monthDayOrdinal, phoneWords, shortDayWords, timeWords, todayIn, weekdayWords } from '../../../../lib/schedule/dates';
import { googleCalendarUrl } from '../../../../lib/schedule/ics';
import { followBookingKey } from '../../../../lib/workbook/keys';
import { finishRun } from '../../../../lib/server/app/petition';
import { calledOff, cameAfterAll, cantDo, carrying, fromStock, gotBlank, keeperLine, myRuns, notCome, petitionKeeper, openRunsNear, primaryKey, setCarrying, setWhenWhere, stockAfter, takeRun, yourSheets, type MyRun } from '../../../../lib/server/app/runner';
import { heldSheetsLine, holdsSheets, reportDue, reportEndInstant } from '../../../../lib/server/app/report';
import { volunteerSheetLine } from '../../../../lib/schedule/sheets';
import { sheetsTag, tagWords, withScheduled } from '../../../../lib/schedule/sheetsTag';
import { scheduledOnSheetLog } from '../../../../lib/server/app/sheetPlan';
import { inLastHour, startsInWords } from '../../../../lib/schedule/lastHour';
import { groupContact } from '../../../../lib/schedule/contact';
import { droppedSince } from '../../../../lib/schedule/handoffs';
import { addressOnFileOf } from '../../../../lib/schedule/address';
import { newestOpenAsk, sheetsInHandSet } from '../../../../lib/server/app/moreSheets';
import { dayChoiceWords } from '../../../../lib/schedule/planWords';
import { narrowsNothing, spotMatches, TIME_WORDS, wardChoices, type SpotNarrow } from '../../../../lib/schedule/spotFilter';
import { addPick, picksQuery, readPicks, removePick, type Picks } from '../../../../lib/schedule/picks';
import { monthDays, placeLine, runDays } from '../../../../lib/schedule/calendarMonth';
import { dayRows, shiftAt, shiftRow, trayItem } from '../../../../lib/schedule/ownLink';
import { BUDDY_PAIR } from '../../../../lib/server/app/buddy';
import { cleanBuddy } from '../../../../lib/schedule/buddy';
import { parseCount } from '../../../../lib/schedule/counts';
import { cleanNote, forgetDropOffNote, keepDropOffNote, keptDropOff } from '../../../../lib/server/app/dropOffNote';

const HOURS_48 = 48 * 3_600_000;

async function who(token: string) {
	const found = await fromPersonLink(getDb(), token);
	if (!found) error(404, 'We could not find this link. Check that it was copied whole, or ask the person who sent it.');
	return found;
}

/** What the Sheets step's form sends on, by GET, after its POST: every field but the drop-off note. */
const SHEETS_STEP_FIELDS = new Set(['step', 'pick', 'swap', 'want', 'buddy', 'n', 'how']);

/** A sheets count over this is no answer: the count question shows again (A1 carry). */
const MAX_SHEETS = 500;
/** B4 (Dennis, 2026-12-12): under the count box when Next is pressed with it empty or unusable. */
const COUNT_ERROR = 'How many sheets? Type a number.';
/** B13: the Booked screen's words when nothing new was booked, only shifts already this person's. */
const ALREADY = ['This shift is already booked.', 'These shifts are already booked.'];
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The scheduling link with these picks: `/v/<token>?pick=...`, or the bare page with none. */
const linkTo = (token: string, p: Picks, extra = '') => {
	const query = [picksQuery(p), extra].filter(Boolean).join('&');
	return `/v/${token}${query ? `?${query}` : ''}`;
};

/** Days from today to the end of next month: the calendar's reach (4.2). */
function calendarSpan(today: string): number {
	const next = addDays(`${today.slice(0, 7)}-01`, 32).slice(0, 7);
	return daysBetween(today, addDays(`${addDays(`${next}-01`, 32).slice(0, 7)}-01`, -1));
}

export const load: PageServerLoad = async (event) => {
	// A link the organizer turned off shows the way back; one the app never made is a plain 404.
	const link = await fromPersonLink(getDb(), event.params.token);
	if (!link) return await linkProblem(getDb(), event.params.token);
	const { group, person } = link;
	const token = event.params.token;
	const q = event.url.searchParams;
	const now = new Date();
	const today = todayIn(group.time_zone, now);
	// B20 (2026-12-12): the reads that do not depend on each other go together; the wait was mostly one round trip after another.
	const span = calendarSpan(today);
	const [mine, { open, full }] = await Promise.all([
		myShifts(getDb(), group, person.source_key, now, { untilEnd: true }),
		openAndFullSpots(getDb(), group, now, span, person.source_key)
	]);
	const live = mine.filter((m) => m.state !== 'cancelled');
	// A synced group: Confirmed waits for the check-in (D4). Since book-first
	// (2026-12-08) anyone on People books; the Onboarding form gates sheets only.
	const synced = writesWorkbook(group.mode);
	const moved = appEdits(group.mode);
	// The calendar covers this month and the next (4.2).
	const thisMonth = today.slice(0, 7);
	const nextMonth = addDays(`${thisMonth}-01`, 32).slice(0, 7);
	const openByKey = new Map(open.map((s) => [s.key, s]));

	// The picks, from the address (4.3). Bad values are dropped without a word.
	const asked = readPicks(q, new Set(openByKey.keys()));
	// The spot being swapped out: one of this person's own coming ones, moved groups only (13.4).
	const swap = moved && asked.swap && live.some((m) => m.bookingKey === asked.swap) ? asked.swap : null;
	// The drop-off details typed on the Sheets step, kept for this shift off the address (dropOffNote.ts).
	const kept = keptDropOff(event.cookies, asked.shifts[0] ?? null);
	const note = kept?.note ?? null;
	const day = asked.day && ISO_DAY.test(asked.day) ? asked.day : null;
	// B2 (2026-12-12): a picked shift that starts within the hour takes no sheets request online, so a need answer is no answer.
	// One shift is picked at a time (`readPicks`); with several, the first inside the hour rules for all.
	const lastHour = group.petition_on ? (asked.shifts.map((k) => openByKey.get(k)!).find((s) => inLastHour(s.date, s.start, group.time_zone, now) !== null) ?? null) : null;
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
	const picked = picks.shifts.map((k) => openByKey.get(k)!).sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
	// A count or a way sent with no usable answer: say what is missing.
	// Only an answer that cannot be used (the fallback from Check and book) is an error; a valid one carried back by Back or Change is not.
	const sent = step === 'sheets' && !counted && !lastHour && (q.has('n') || q.has('how'));
	const n = Number(q.get('n'));
	// B4: an empty or unusable count says so under the box; a missing way says so under the choices.
	const countError = sent && !(Number.isInteger(n) && n > 0 && n <= MAX_SHEETS) ? COUNT_ERROR : null;
	const sheetsError = !sent || countError ? null : 'Pick how you want to get them.';
	const want: 'need' | 'have' | null = lastHour ? (sheets?.have ? 'have' : null) : countError || sheetsError || q.get('want') === 'need' || (sheets && !sheets.have) ? 'need' : sheets?.have ? 'have' : null;
	// "I already have sheets" books from the Sheets step (S2-9), so that path has no Check and book step.
	// Check and book shows once "I need sheets" is chosen, or when the address asks for it.
	const steps: ('pick' | 'sheets' | 'check')[] = !needsSheets ? ['pick', 'check'] : want === 'need' || step === 'check' ? ['pick', 'sheets', 'check'] : ['pick', 'sheets'];
	// Want a buddy?, asked on the Sheets step when there is one, carried in the address to Check and book (S2-9).
	// Neither radio is checked by default when the volunteer has not answered in this booking flow (P-6).
	const buddy = buddyFrom(q);
	const buddyExtra = buddyQuery(buddy);
	const withBuddy = (...parts: string[]) => [...parts, buddyExtra].filter(Boolean).join('&');

	// The Booked screen: `done` names the shifts just booked. Any other `done` is a sentence from another action.
	const doneKeys = q.getAll('done').filter((k) => live.some((m) => m.shift.key === k));
	const screen = doneKeys.length ? 'done' : step === 'pick' ? 'cal' : step;

	// The month shown: asked for, the chosen day's, or the first with an open shift.
	const months = [thisMonth, nextMonth];
	const bookedDates = live.filter((m) => m.bookingKey !== swap).map((m) => m.shift.date);
	const pickedDates = picked.map((s) => s.date);
	const daysOf = (m: string) => monthDays(m, today, shown, bookedDates, pickedDates);
	const firstOpen = (m: string) => daysOf(m).find((d) => d.state === 'open' && d.open > 0)?.date ?? null;
	const askedMonth = q.get('month');
	const month = askedMonth && months.includes(askedMonth) ? askedMonth : day && months.includes(day.slice(0, 7)) ? day.slice(0, 7) : (firstOpen(thisMonth) ?? firstOpen(nextMonth) ?? thisMonth).slice(0, 7);
	const days = daysOf(month);
	// Desktop shows a day from the start: the chosen one, else the first bookable day of the month.
	const selected = day ?? firstOpen(month);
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
	const [dueList, runner, sheetsComing, bookings, droppedNotices] = await Promise.all([
		canChange(group.mode) ? reportDue(getDb(), group, person.source_key, now) : Promise.resolve([]),
		isRunner ? runnerView(group, person.source_key, token, today, q, runsView) : Promise.resolve(null),
		moved && group.petition_on ? yourSheets(getDb(), group.id, person.source_key, today) : Promise.resolve([]),
		group.petition_on ? forOrg(getDb(), group.id).select(schema.booking, eq(schema.booking.person_key, person.source_key)) : Promise.resolve([]),
		synced ? volunteerNotices(getDb(), group.id, person.source_key) : Promise.resolve([])
	]);
	const due = dueList[0];
	// G21 & P-5: one filled key: a picked shift in the tray leads while picking, else a report due, then "I got them" due today or past, then the open spots.
	// On Sheet runs, Done on the next run due (M2) is the filled key there; the volunteer's keys are on the other view.
	const gotDue = sheetsComing.find((x) => x.due && !x.notCome)?.id ?? null;
	const key = primaryKey({ reportDue: !!due, deliveryDue: !!gotDue, runDue: false, picked: picked.length > 0 });
	// A5 & D2a: the status tag and per-shift sheets-in-hand signal, worked out from the plan, done deliveries, handoffs and newest open ask.
	const { inHand, plans, handoffs, out, delivered, haveAt, askedAt } = await sheetsInHandSet(getDb(), group, person.source_key, bookings, now);
	// B7: a drop-off or pickup is scheduled once the Sheet log shows a Drop-off/pickup scheduled day (synced), or a runner is named for it (moved).
	const onSheetLog = synced && group.petition_on ? await scheduledOnSheetLog(getDb(), group.id, bookings, plans) : new Set<string>();
	const isScheduled = (bookingKey: string) => onSheetLog.has(bookingKey) || sheetsComing.some((x) => x.bookingKey === bookingKey && !x.notCome);
	const tagOf = (bookingKey: string) => {
		const plan = plans.find((p) => p.booking_key === bookingKey) ?? null;
		const gotIt = plan ? out > 0 && droppedSince(handoffs.filter((h) => h.date <= today), todayIn(group.time_zone, plan.answered_at)) : inHand.has(bookingKey) && !haveAt && !delivered;
		const has = plan ? plan.has : haveAt ? 'have' : null;
		const tag = withScheduled(sheetsTag({ petitionOn: group.petition_on, has, delivered, gotBlank: gotIt, moreAskedAt: askedAt, reachedAt: null }), isScheduled(bookingKey), !!askedAt);
		return { tag, tagWords: tagWords(tag) };
	};
	/** B7 (2026-12-12): the shift card's sheets line in the volunteer's words. Never "in hand" under an "on the way" tag (final review M2). */
	const cardLine = (bookingKey: string, shiftDate: string) => {
		const plan = plans.find((p) => p.booking_key === bookingKey) ?? null;
		const tag = tagOf(bookingKey).tag;
		return volunteerSheetLine(plan, shiftDate, { inHand: tag === 'in-hand', scheduled: tag === 'scheduled' });
	};
	const heldSheets = screen === 'sheets' && group.petition_on ? await heldSheetsLine(getDb(), group.id, person.source_key, sheetsComing) : null;
	const nextStep = needsSheets && !sheets ? 'sheets' : 'check';

	return {
		droppedNotices,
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
					question: group.petition_on ? 'Next: get your signed sheets back to us' : `How did your shift at ${due.shift.where} go?`,
					where: due.shift.where,
					when: `${weekdayWords(due.shift.date)}, ${monthDayOrdinal(due.shift.date)}, ${timeWords(due.shift.start, due.shift.end)}`,
					line: group.petition_on
						? 'Signed sheets only count once they reach us, so someone has to be scheduled to collect them.'
						: `It was ${weekdayWords(due.shift.date)}, ${monthDayOrdinal(due.shift.date)}, ${due.shift.end ? 'from' : 'at'} ${timeWords(due.shift.start, due.shift.end)}. Send a short report.`
				}
			: null,
		petitionOn: group.petition_on,
		moved,
		token,
		first: (person.name ?? '').split(' ')[0] || 'there',
		addressOnFile: addressOnFileOf(person),
		/** Arrived from the sign-up link (`?first=1`, spec 5): the first-visit line under the greeting. */
		welcome: q.get('first') === '1' && screen === 'cal',
		mine: mine.map((m) => {
			const started = m.start.getTime() <= now.getTime();
			const ended = now.getTime() >= reportEndInstant(m.shift.date, m.shift.start, m.shift.end, group.time_zone).getTime();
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
				changeHref: moved && !started ? `/v/${token}?${new URLSearchParams({ swap: m.bookingKey })}` : null,
				// D2a: per-shift top-up button after sheets are in hand and until the shift ends (`reportEndInstant`).
				moreHref:
					group.petition_on && canChange(group.mode) && m.state !== 'cancelled' && !ended && inHand.has(m.bookingKey)
						? `/v/${token}/more?shift=${encodeURIComponent(m.bookingKey)}`
						: null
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
		lastHour: lastHour && lastHourMinutes !== null
			? { minutes: lastHourMinutes, start: timeWords(lastHour.start, ''), where: placeLine(lastHour).title, refused: q.get('late') === '1' }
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
		month,
		days,
		/** No open shift in either month (4.2, 13.8). */
		none: open.length === 0,
		selected,
		selectedWords: selected ? selectedDayWords(selected) : null,
		/** The filters at the top of the booking area, in the order time, ward: links read here, so they work without script. */
		filters: filterKeys(token, base, filter, day ? '' : `month=${month}`, open),
		/** Priority checkbox beside the calendar legend (P-2): hidden fields keep every other filter, pick and day. */
		hasPriority: open.some((s) => s.placePriority),
		priOnly: filter.pri,
		priFields: [...new URLSearchParams(linkTo(token, { ...base, filter: narrowsNothing({ ...filter, pri: false }) ? undefined : { ...filter, pri: false } }, day ? '' : `month=${month}`).split('?')[1] ?? '').entries()],
		/** A filter is on and leaves no open shift in either month. */
		filteredOut: open.length > 0 && shown.length === 0,
		filtering: !narrowsNothing(filter),
		/** The query of the calendar's links: the picks, with no day. */
		calQuery: picksQuery({ ...base, day: null }),
		/** Phone: the chosen day opens over the calendar; Close goes back to it. */
		sheetOpen: !!day,
		closeHref: linkTo(token, { ...base, day: null }, day ? `month=${day.slice(0, 7)}` : ''),
		rows: rows.map((r) => ({
			...r,
			/** B2: an open shift that starts within the hour shows the two ways to book: here with sheets, or by phone. */
			lastHour: r.kind === 'open' ? lastHourOf(r.key) : null,
			pickHref: swap ? linkTo(token, { shifts: [r.key], step: 'check', sheets: null, swap, day: null }) : `${linkTo(token, addPick(at, r.key))}#pick-tray`,
			removeHref: linkTo(token, removePick(at, r.key))
		})),
		tray: picked.map((s) => trayItem(s, linkTo(token, removePick(base, s.key)))),
		nextHref: linkTo(token, { ...picks, step: nextStep, day: null }),
		// Sheets (4.3). "I need sheets" and "I already have sheets" are keys of one form: need goes on, have books (S2-9).
		buddy: { ...buddy, words: buddyWords(buddy), askedOnSheets: needsSheets },
		pickBackHref: linkTo(token, { ...picks, step: 'pick', day: null }),
		// Check and book.
		check: picked.map((s) => ({ ...shiftRow(s, 'picked'), day: dayMonthWords(s.date), removeHref: linkTo(token, removePick({ ...picks, day: null }, s.key)) })),
		changeSheetsHref: linkTo(token, { ...picks, step: 'sheets', day: null }, withBuddy(sheets && !sheets.have ? 'want=need' : '')),
		checkBackHref: linkTo(token, { ...picks, step: needsSheets ? 'sheets' : 'pick', day: null }, needsSheets ? withBuddy(sheets && !sheets.have ? 'want=need' : '') : ''),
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
		got: doneKeys.length > 0 && q.get('got') === '1',
		icsHref: `/v/${token}/calendar.ics?${doneKeys.map((k) => `b=${encodeURIComponent(live.find((m) => m.shift.key === k)!.bookingKey)}`).join('&')}`,
		gotHref: `/v/${token}?${[...doneKeys.map((k) => `done=${encodeURIComponent(k)}`), ...(['moved', 'note'] as const).filter((n) => q.get(n)).map((n) => `${n}=${encodeURIComponent(q.get(n)!)}`), 'got=1'].join('&')}`,
		// 4.3 Booked: the sheets answer just saved, from the plan of a booking just made (a "have" answer shows nothing, as in the mockup).
		// Only while that booking still waits on the call it promises: never beside "Booked, sheets in hand", and not under a newer
		// ask for more sheets, whose count and way it no longer tells (live test, 2026-12-11).
		savedSheets: (() => {
			const keys = new Set(doneKeys.map((k) => live.find((m) => m.shift.key === k)!.bookingKey));
			const plan = askedAt ? undefined : plans.find((p) => keys.has(p.booking_key) && (p.has === 'pickup' || p.has === 'dropoff') && p.sheets !== null && tagOf(p.booking_key).tag === 'on-the-way');
			return plan ? sheetWords({ have: false, count: plan.sheets!, how: plan.has as 'pickup' | 'dropoff' }, doneKeys.length) : null;
		})(),
		movedFrom: doneKeys.length ? q.get('moved') : null,
		/** B13: nothing new was booked, only shifts already theirs (a second tab, a second press): the page says only that, never "You're booked". */
		alreadyBooked: doneKeys.length && ALREADY.includes(q.get('note') ?? '') ? q.get('note') : null,
		note: doneKeys.length && !ALREADY.includes(q.get('note') ?? '') ? q.get('note') : null,
		done: doneKeys.length ? null : q.get('done'),
		usualSaved:
			!doneKeys.length &&
			(q.get('done') === 'Saved your usual days.' || q.get('done') === 'Your usual days are as they were.' || q.get('usual') === '1')
	};
};

type FilterKey = { label: string; href: string; current: boolean };

/**
 * The booking area's filter keys: Time of day and Ward. Each key keeps the picks, the day and the other filters (including priority).
 * Ward offers All and each ward with an open spot among those the other filters leave (Ward 1 to 8 order).
 */
function filterKeys(token: string, base: Picks, now: SpotNarrow, extra: string, open: PublicShift[]): { tod: FilterKey[]; ward: FilterKey[] } {
	const href = (n: SpotNarrow) => linkTo(token, { ...base, filter: narrowsNothing(n) ? undefined : n }, extra);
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

type Group = Awaited<ReturnType<typeof who>>['group'];
type Person = Awaited<ReturnType<typeof who>>['person'];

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

/**
 * Sheet runs (spec 7): the switch's count, How many sheets do you have with
 * you right now, and the run calendar with the chosen day's runs. The address
 * carries the view (`cal=runs`), the month, the day, the run whose When and
 * where is open to change (`edit`) and the run being finished (`finish`).
 */
async function runnerView(group: Group, personKey: string, token: string, today: string, q: URLSearchParams, shown: boolean) {
	const db = getDb();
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
		return `/v/${token}?${p}`;
	};
	// The month: asked for, the chosen day's, the soonest run's, else this month (spec 4.2: this month and the next).
	const thisMonth = today.slice(0, 7);
	const months = [thisMonth, addDays(`${thisMonth}-01`, 32).slice(0, 7)];
	const day = q.get('day') && ISO_DAY.test(q.get('day')!) ? q.get('day')! : null;
	const soonest = [...runs.map((r) => r.date).filter((d) => d >= today), ...askedAhead.map((a) => a.date)].sort()[0] ?? runs[0]?.date ?? null;
	const askedMonth = q.get('month');
	const month = askedMonth && months.includes(askedMonth) ? askedMonth : day && months.includes(day.slice(0, 7)) ? day.slice(0, 7) : soonest && months.includes(soonest.slice(0, 7)) ? soonest.slice(0, 7) : thisMonth;
	const days = runDays(month, today, runs.map((r) => r.date), askedAhead.map((a) => a.date));
	const firstDay = days.find((d) => d.state === 'open' && d.date >= today)?.date ?? days.find((d) => d.state === 'open')?.date ?? null;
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
		what: a.kind === 'delivery' ? `Drop off ${a.sheets === null ? 'blank sheets' : sheetsWord(a.sheets, 'blank ')}` : 'Pick up signed sheets',
		when: a.kind === 'delivery' ? (a.forShift ? `Before a shift on ${dayMonthWords(a.forShift)}` : null) : `After a shift, from ${dayMonthWords(a.date)}`,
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
		keeper: carried.signedTotal > 0 && carried.signed.length ? keeperLine({ sheets: carried.signedTotal, due: carried.signed[0].due, keeper: keeper?.first ?? null }, keeper?.spot ?? null) : null,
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
		query: new URLSearchParams(Object.entries({ cal: 'runs', month, day: selected ?? '' }).filter(([, v]) => v)).toString(),
		runs: dayRuns,
		asked: dayAsked,
		/** Still to do: runs with no day on the calendar shown (review I1, M1), with the same keys. */
		still: { runs: stillMine, asked: stillAsked },
		finish: finishing
			? {
					id: finishing.id,
					kind: finishing.kind,
					title: finishing.kind === 'delivery' ? `Dropped off for ${finishing.first}` : `Picked up from ${finishing.first}`,
					question: finishing.kind === 'delivery' ? 'How many blank sheets did you drop off?' : finishing.blank ? 'How many blank sheets did you get?' : 'How many signed sheets did you get?',
					value: finishing.kind === 'delivery' || finishing.blank ? (finishing.sheets ?? '') : (finishing.reported ?? ''),
					hint: finishing.kind === 'delivery' ? 'The planned number is filled in. Change it if it was different.' : 'A guess is fine.',
					backHref: link(here)
				}
			: null
	};
}

/** A runner's scheduling link action: the person, and the run posted. 404 outside a moved group with the petition on; 403 for anyone not a runner. */
async function runnerPost(event: Parameters<Actions[string]>[0]) {
	const { group, person } = await who(event.params.token);
	if (!appEdits(group.mode) || !group.petition_on) error(404, 'Not found');
	if (!person.can_run_sheets) error(403, 'Only people who deliver and pick up sheets can do this.');
	const form = await event.request.formData();
	return { group, person, form, run: String(form.get('run') ?? '') };
}

/** A volunteer's Your sheets action (G14): the person and the run posted. 404 outside a moved group with the petition on. */
async function volunteerPost(event: Parameters<Actions[string]>[0]) {
	const { group, person } = await who(event.params.token);
	if (!appEdits(group.mode) || !group.petition_on) error(404, 'Not found');
	const form = await event.request.formData();
	return { group, person, run: String(form.get('run') ?? '') };
}

/** A run of this runner's that is already done (a second press of Done), as the Done words need it, or null. */
async function finishedRun(orgId: string, runnerKey: string, runId: string): Promise<{ kind: 'delivery' | 'pickup'; first: string; blank: boolean } | null> {
	if (!/^[0-9a-f-]{36}$/.test(runId)) return null;
	const scoped = forOrg(getDb(), orgId);
	const [r] = await scoped.select(schema.sheet_run, eq(schema.sheet_run.id, runId));
	if (!r || r.runner_key !== runnerKey || !r.done_at) return null;
	const [p] = await scoped.select(schema.person, eq(schema.person.source_key, r.person_key));
	return { kind: r.kind, first: (p?.name ?? '').split(' ')[0] || 'Someone', blank: r.blank };
}

/** A count field, by the shared rule: blank is null, a whole number 0 to 10,000 its number, else undefined. */
const countOf = (v: FormDataEntryValue | null): number | null | undefined => parseCount(v);

/** Done on a run that is no longer this runner's, already done, or off the plan. */
const RUN_GONE = 'That run is not yours any more, or it is already done. Nothing was saved.';

/** "Saturday, December 12th": weekday, comma, month, ordinal day for the volunteer day heading (D6). */
const selectedDayWords = (iso: string) => `${weekdayWords(iso)}, ${monthDayOrdinal(iso)}`;

const back = (token: string, done: string) => `/v/${token}?done=${encodeURIComponent(done)}`;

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
 * Back to Sheet runs with a sentence, on the day the form was posted from; with
 * `leave`, on the month only, as the mockup goes back to the calendar once a
 * run is off the runner's list (Done, I can't do it).
 */
const backToRuns = (event: Parameters<Actions[string]>[0], done: string, leave = false) => {
	const from = event.url.searchParams;
	const p = new URLSearchParams({ cal: 'runs' });
	for (const k of leave ? ['month'] : ['month', 'day']) {
		const v = from.get(k);
		if (v && /^\d{4}-\d{2}(-\d{2})?$/.test(v)) p.set(k, v);
	}
	return `/v/${event.params.token}?${p}&done=${encodeURIComponent(done)}`;
};

export const actions: Actions = {
	/** "I'll call them" on a run asked of the runners (spec 7), with the pool on. */
	takerun: async (event) => {
		const { group, person, run } = await runnerPost(event);
		const done = await takeRun(getDb(), group.id, person.source_key, run);
		if (!done) return fail(404, { error: 'That run is not on the list any more.' });
		if (!done.ok) return fail(400, { error: done.why });
		redirect(303, backToRuns(event, done.words));
	},
	/** I can't do it (spec 7): the run goes back to the organizer who gave it. */
	cantdo: async (event) => {
		const { group, person, run } = await runnerPost(event);
		const done = await cantDo(getDb(), group.id, person.source_key, run);
		if (!done?.ok) return fail(400, { error: done?.why ?? 'That run is not yours.' });
		redirect(303, backToRuns(event, done.words, true));
	},
	/** When and where (spec 7): one free-text line on the runner's own run. */
	whenwhere: async (event) => {
		const { group, person, form, run } = await runnerPost(event);
		const done = await setWhenWhere(getDb(), group.id, `volunteer:${person.source_key}`, run, String(form.get('when') ?? ''));
		if (!done) return fail(404, { error: 'That run is not on the list any more.' });
		if (!done.ok) return fail(400, { error: done.why, run });
		redirect(303, backToRuns(event, done.words));
	},
	/** How many sheets do you have with you right now (spec 7): the typed counts become the ledger's. */
	carry: async (event) => {
		const { group, person, form } = await runnerPost(event);
		const blank = countOf(form.get('blank'));
		const signed = countOf(form.get('signed'));
		if (blank === null || blank === undefined || signed === null || signed === undefined) return fail(400, { error: 'Type both numbers.' });
		const now = await carrying(getDb(), group.id, person.source_key);
		// The same counts again is no error and writes nothing: say what the runner has.
		if (now.blank === blank && now.signedTotal === signed) redirect(303, backToRuns(event, `Saved. You have ${blank} blank and ${signed} signed sheets.`));
		const done = await setCarrying(getDb(), group.id, person.source_key, blank, signed);
		if (!done) error(404, 'Not found');
		if (!done.ok) return fail(400, { error: done.why });
		redirect(303, backToRuns(event, done.words));
	},
	rundone: async (event) => {
		const { group, person, form, run } = await runnerPost(event);
		const mine = (await myRuns(getDb(), group.id, person.source_key)).find((r) => r.id === run);
		// A second press (A7): this runner's own run is already done, so it lands where the first press did.
		const doneBefore = mine ? null : await finishedRun(group.id, person.source_key, run);
		if (!mine && !doneBefore) return fail(400, { error: RUN_GONE });
		const done = mine ?? doneBefore!;
		// The runner gives a sheet count only (Dom, 2026-12-06): signatures come from the volunteer's report and the keeper's count.
		const sheets = countOf(form.get('sheets'));
		// The mockup refuses an empty count too.
		if (sheets === undefined || sheets === null) return fail(400, { error: 'Type a number. A guess is fine.' });
		if (mine) {
			// The runner is checked again under the lock: a run given to someone else meanwhile is refused.
			const finished = await finishRun(getDb(), group.id, `volunteer:${person.source_key}`, run, { sheets, signatures: null, where: null, taken: mine.kind === 'pickup' ? sheets : undefined }, todayIn(group.time_zone), { runnerKey: person.source_key });
			if (!finished) return fail(400, { error: RUN_GONE });
		}
		// The mockup's words: what the volunteer has now, or what the runner carries now.
		if (done.kind === 'delivery') redirect(303, backToRuns(event, `Saved. ${done.first} has ${sheetsWord(sheets)}.`, true));
		const now = await carrying(getDb(), group.id, person.source_key);
		// Blank sheets back join the runner's stock (spec 8.2, C3).
		if (done.blank) redirect(303, backToRuns(event, `Saved. You have ${sheetsWord(now.blank ?? sheets, 'blank ')}.`, true));
		redirect(303, backToRuns(event, `Saved. You're carrying ${sheetsWord(now.signedTotal, 'signed ')}.`, true));
	},
	/** Use sheets from my stock (C3), on Sheet runs (spec 4.1, 7). */
	fromstock: async (event) => {
		const { group, person, form } = await runnerPost(event);
		const sheets = countOf(form.get('sheets'));
		const done = await fromStock(getDb(), group.id, person.source_key, String(form.get('booking') ?? ''), sheets ?? 0);
		if (!done?.ok) return fail(400, { error: done?.why ?? 'That shift is not yours.' });
		redirect(303, backToRuns(event, done.words));
	},
	gotblank: async (event) => {
		const { group, person, run } = await volunteerPost(event);
		const done = await gotBlank(getDb(), group.id, person.source_key, run);
		if (!done) error(404, 'Not found');
		if (!done.ok) return fail(400, { error: done.why });
		redirect(303, back(event.params.token, done.words));
	},
	notcome: async (event) => {
		const { group, person, run } = await volunteerPost(event);
		const done = await notCome(getDb(), group.id, person.source_key, run, todayIn(group.time_zone));
		if (!done) error(404, 'Not found');
		if (!done.ok) return fail(400, { error: done.why });
		// M17: the thank-you is in the run's own row (with the giver and the day); no banner at the top, no jump to the top.
		redirect(303, `/v/${event.params.token}#sheets-${encodeURIComponent(run)}`);
	},
	came: async (event) => {
		const { group, person, run } = await volunteerPost(event);
		const done = await cameAfterAll(getDb(), group.id, person.source_key, run);
		if (!done) error(404, 'Not found');
		if (!done.ok) return fail(400, { error: done.why });
		redirect(303, back(event.params.token, done.words));
	},
	confirm: async (event) => {
		const { group, person } = await who(event.params.token);
		const now = new Date();
		const mine = await myShifts(getDb(), group, person.source_key, now);
		// A page opened before the app stamped the Shifts row's ID still works (followBookingKey).
		const known = mine.map((m) => ({ key: m.bookingKey, shiftKey: m.shift.key, live: m.state !== 'cancelled' }));
		const asked = String((await event.request.formData()).get('booking') ?? '');
		const key = followBookingKey(asked, person.source_key, known);
		const own = mine.find((m) => m.bookingKey === key);
		if (!own) {
			// B1: their own shift that has started since the page loaded: back to the page with the notice, nothing changed.
			if (await startedBooking(getDb(), group, person.source_key, [asked], now)) redirect(303, back(event.params.token, STARTED_NOTICE));
			return fail(404, { error: 'That shift is not yours.' });
		}
		// A second press (A7): already down as coming.
		if (own.state === 'confirmed') redirect(303, back(event.params.token, 'Thank you. You are down as coming.'));
		const done = await answer(getDb(), group.id, group.time_zone, key, 'confirm', { by: `volunteer:${person.source_key}`, as: 'volunteer' });
		if (!done.ok) return fail(400, { error: done.why });
		redirect(303, back(event.params.token, 'Thank you. You are down as coming.'));
	},
	/**
	 * My usual days (2026-12-08): the day and time chips, saved whole with one
	 * Save. A synced group writes People "Usual days" and "Usual times" through
	 * the outbox. Works without script: a plain form of checkboxes.
	 */
	usualdays: async (event) => {
		const { group, person } = await who(event.params.token);
		if (!canChange(group.mode)) error(404, 'Not found');
		const form = await event.request.formData();
		const days = form.getAll('day').map(String);
		const times = form.getAll('time').map(String);
		const done = await saveUsualDays(getDb(), group, person.source_key, { days, times }, `volunteer:${person.source_key}`);
		if (!done) error(404, 'Not found');
		redirect(303, `${back(event.params.token, done.changed ? 'Saved your usual days.' : 'Your usual days are as they were.')}#usual-days`);
	},
	/**
	 * Marks a dropped-booking notice as seen by the volunteer.
	 */
	dismissnotice: async (event) => {
		const { group, person } = await who(event.params.token);
		const form = await event.request.formData();
		const writeId = String(form.get('write') ?? '') || undefined;
		await dismissVolunteerNotice(getDb(), group.id, person.source_key, writeId);
		redirect(303, `/v/${event.params.token}`);
	},
	/**
	 * A shift posted from elsewhere (the free page's Take this spot, the report's Go again):
	 * it goes in the picked tray. Nothing is booked until Book (4.3).
	 */
	take: async (event) => {
		await who(event.params.token);
		const form = await event.request.formData();
		const posted = [...new Set(form.getAll('shift').map(String).filter(Boolean))];
		const picks: Picks = { shifts: posted, step: 'pick', sheets: form.get('has') === 'have' ? { have: true } : null, swap: String(form.get('swap') ?? '') || null, day: null };
		redirect(303, linkTo(event.params.token, picks));
	},
	/**
	 * Next (or I need sheets) on the Sheets step once its questions are open (4.3). The form posts, so a drop-off note
	 * never rides in the address: this keeps the note off it (dropOffNote.ts) and sends everything else on, by GET,
	 * as the form sent it. Writes nothing to the group, so a second press lands on the same page.
	 */
	sheets: async (event) => {
		const { group } = await who(event.params.token);
		const token = event.params.token;
		const form = await event.request.formData();
		const out = new URLSearchParams();
		// B2: a page left open past the cutoff: the shift now starts within the hour, so the sheets request is not kept; the step says to call or text.
		if ((await inLastHourOf(getDb(), group, form.getAll('pick').map(String), new Date())) !== null) {
			for (const [k, v] of form) if ((k === 'pick' || k === 'swap' || k === 'buddy') && typeof v === 'string') out.append(k, v);
			out.set('step', 'sheets');
			out.set('late', '1');
			redirect(303, `/v/${token}?${out}`);
		}
		for (const [k, v] of form) if (SHEETS_STEP_FIELDS.has(k) && typeof v === 'string') out.append(k, v);
		if (form.get('how') === 'dropoff') {
			const deliverTo = form.has('deliverTo') ? cleanNote(form.get('deliverTo')) : undefined;
			const note = cleanNote(form.get('instructions'));
			keepDropOffNote(event.cookies, token, out.get('pick') || null, {
				...(deliverTo !== undefined ? { deliverTo } : {}),
				note
			});
		} else {
			keepDropOffNote(event.cookies, token, out.get('pick') || null, null);
		}
		redirect(303, `/v/${token}?${out}`);
	},
	/**
	 * Book (4.3): every pick, the sheets answer and any swap, in one transaction.
	 * The form carries the picks query. A pick that filled up or overlaps is named
	 * on the Booked screen; the rest still book. A pick already held is said so.
	 */
	book: async (event) => {
		const { group, person } = await who(event.params.token);
		const token = event.params.token;
		const form = await event.request.formData();
		const q = new URLSearchParams();
		for (const [k, v] of form) q.append(k, String(v));
		const posted = [...new Set(q.getAll('pick').filter(Boolean))].slice(0, 1);
		const now = new Date();
		const today = todayIn(group.time_zone, now);
		const span = calendarSpan(today);
		// B20 (2026-12-12): the reads before the booking do not depend on each other, so they go together.
		const [open, mineAll, holds] = await Promise.all([
			openSpots(getDb(), group, now, span, person.source_key),
			myShifts(getDb(), group, person.source_key, now),
			group.petition_on ? holdsSheets(getDb(), group.id, person.source_key) : Promise.resolve(false)
		]);
		const openByKey = new Map(open.map((s) => [s.key, s]));
		const mine = mineAll.filter((m) => m.state !== 'cancelled');
		const picks = readPicks(q, new Set(posted));
		const swap = appEdits(group.mode) && picks.swap && mine.some((m) => m.bookingKey === picks.swap) ? picks.swap : null;
		const sized = picks.sheets && !picks.sheets.have && picks.sheets.count > MAX_SHEETS ? null : picks.sheets;
		// The drop-off address and note come in this form's body only (dropOffNote.ts); once Book is pressed they are no longer kept.
		const deliverTo = sized && !sized.have && sized.how === 'dropoff' ? cleanNote(form.get('deliverTo')) : null;
		const note = sized && !sized.have && sized.how === 'dropoff' ? cleanNote(form.get('instructions')) : null;
		const counted =
			sized && !sized.have
				? { ...sized, ...(deliverTo ? { deliverTo } : {}), ...(note ? { instructions: note } : {}) }
				: sized;
		forgetDropOffNote(event.cookies, token);
		if (!posted.length) redirect(303, `/v/${token}`);
		const needsSheets = group.petition_on;
		const openAsk = group.petition_on && holds && counted?.have ? await newestOpenAsk(getDb(), group, person.source_key, now) : null;
		// Each posted shift must still be one this person could take; one they hold already is said so.
		const heldBefore = posted.filter((k) => mine.some((m) => m.shift.key === k));
		// B2: no sheets request online for a shift that starts within the hour: back to the Sheets step, which says to call or text. Nothing is booked.
		const late = needsSheets && counted && !counted.have && heldBefore.length < posted.length && posted.some((k) => { const s = openByKey.get(k); return !!s && inLastHour(s.date, s.start, group.time_zone, now) !== null; });
		if (late) redirect(303, linkTo(token, { shifts: posted, step: 'sheets', sheets: null, swap, day: null }, 'late=1'));
		// The sheets question is unanswered: back to it, nothing booked. A double press (every pick held already) goes on to say so.
		if (needsSheets && !counted && heldBefore.length < posted.length) redirect(303, linkTo(token, { shifts: posted, step: 'sheets', sheets: null, swap, day: null }));
		const asked = posted.filter((k) => openByKey.has(k));
		// The buddy answer: Yes, No, or not answered (2026-12-07 call). No name is asked (Dom, 2026-12-09).
		const buddy = form.get('buddy');
		const wantsBuddy = buddy === 'yes' ? true : buddy === 'no' ? false : null;
		const done = await takeSpots(getDb(), group.id, group.time_zone, {
			personKey: person.source_key,
			shiftKeys: asked,
			swap,
			// Pressing "I already have sheets" as a holder books as the skipped path did: Has sheets unless their own ask for more is open (2026-12-09).
			sheets: !needsSheets ? null : counted?.have && openAsk ? null : counted,
			wantsBuddy,
			by: `volunteer:${person.source_key}`
		});
		const already = [...new Set([...heldBefore, ...done.already])];
		if (done.booked.length > 0 && writesWorkbook(group.mode)) {
			await dismissVolunteerNotice(getDb(), group.id, person.source_key, undefined, now);
		}
		// What did not book: by name when it filled up (4.3), else in the shared sentences.
		const left = posted.filter((k) => !done.booked.includes(k) && !already.includes(k));
		// Read the full shifts again only when a pick did not book for a reason not yet known (B20): most presses book.
		const unexplained = left.some((k) => !done.justTaken.includes(k));
		const fullNow = new Map(unexplained ? (await fullSpots(getDb(), group, now, span, person.source_key)).map((s) => [s.key, s]) : []);
		const named: string[] = [];
		let other = 0;
		for (const k of left) {
			if (done.justTaken.includes(k)) {
				const s = openByKey.get(k);
				named.push(left.length === 1 && !already.length ? JUST_TAKEN : s ? `${shiftAt(s)}: ${JUST_TAKEN}` : JUST_TAKEN);
				continue;
			}
			const s = fullNow.get(k);
			if (s) named.push(`${shiftAt(s)} filled up before you booked.`);
			else other += 1;
		}
		// An overlap is named by its own sentence, not counted again.
		other = Math.max(0, other - done.skipped.length);
		const notes = [
			...named,
			...takeNotes(done.skipped, 0, other),
			already.length && done.booked.length ? `${already.length} of them ${already.length === 1 ? 'was' : 'were'} already booked.` : '',
			already.length && !done.booked.length ? ALREADY[already.length === 1 ? 0 : 1] : '',
			done.planError ? `${done.planError} Your shifts are booked; the sheets answer was not saved.` : '',
			done.booked.length && wantsBuddy ? BUDDY_PAIR : ''
		].filter(Boolean);
		const shown = [...done.booked, ...already];
		if (!shown.length) redirect(303, back(token, notes.join(' ') || 'Those shifts are not open any more.'));
		const out = new URLSearchParams();
		for (const k of shown) out.append('done', k);
		if (done.swapped && swap) {
			const old = mine.find((m) => m.bookingKey === swap)!;
			out.set('moved', `We moved you from ${dayMonthWords(old.shift.date)}, ${placeLine(old.shift).title}. That shift is open for someone else now.`);
		}
		if (notes.length) out.set('note', notes.join(' '));
		redirect(303, `/v/${token}?${out}`);
	}
};
