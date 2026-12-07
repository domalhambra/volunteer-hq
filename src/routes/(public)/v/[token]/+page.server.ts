import { error, fail, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import * as schema from '../../../../lib/server/db/schema';
import { HOLDS_SPOT } from '../../../../lib/server/db/schema';
import { forOrg } from '../../../../lib/server/db/scope';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../lib/server/db/client';
import { countFull, fromPersonLink, fullSpots, linkProblem, mayBook, myShifts, openSpots, type PublicShift } from '../../../../lib/server/app/volunteer';
import { appEdits, canChange, writesWorkbook } from '../../../../lib/server/app/mode';
import { answer, takeNotes, takeSpots } from '../../../../lib/server/app/book';
import { addDays, dateWords, dayMonthWords, dayWords, daysBetween, timeWords, todayIn, zonedInstant } from '../../../../lib/schedule/dates';
import { finishRun } from '../../../../lib/server/app/petition';
import { calledOff, cameAfterAll, cantDo, carrying, formatDay, fromStock, gotBlank, gotItIllGo, keeperLine, keeperWho, myRuns, notCome, petitionKeeper, openRunsNear, primaryKey, recommend, stockAfter, takeRun, yourSheets } from '../../../../lib/server/app/runner';
import { partOfTown } from '../../../../lib/server/app/volunteer';
import { plansFor } from '../../../../lib/server/app/sheetPlan';
import { holdsSheets, reportDue } from '../../../../lib/server/app/report';
import { cardSheetLine } from '../../../../lib/schedule/sheets';
import { sheetsTag, tagWords } from '../../../../lib/schedule/sheetsTag';
import { droppedSince, isDrop, ownRows, sheetsOutFrom } from '../../../../lib/schedule/handoffs';
import { newestOpenAsk } from '../../../../lib/server/app/moreSheets';
import { dayChoiceWords } from '../../../../lib/schedule/planWords';
import { floating, overlapsHeld } from '../../../../lib/schedule/spotFilter';
import { addPick, picksQuery, readPicks, removePick, type Picks } from '../../../../lib/schedule/picks';
import { monthDays, placeLine } from '../../../../lib/schedule/calendarMonth';
import { dayRows, shiftAt, shiftRow, trayWords } from '../../../../lib/schedule/ownLink';
import { askersOf, buddyPeople, saveBuddyRequest } from '../../../../lib/server/app/buddy';
import { cleanBuddy } from '../../../../lib/schedule/buddy';
import { parseCount } from '../../../../lib/schedule/counts';
import { carriedBadges } from '../../../../lib/schedule/sheetBadge';
import { nearTag } from '../../../../lib/schedule/nearWords';
import { shownBefore } from '../../../../lib/schedule/beforeShift';

const HOURS_48 = 48 * 3_600_000;

/** The latest of some times, or null for none. */
const latest = (times: Date[]): Date | null => times.reduce<Date | null>((a, b) => (!a || b > a ? b : a), null);

async function who(token: string) {
	const found = await fromPersonLink(getDb(), token);
	if (!found) error(404, 'We could not find this link. Check that it was copied whole, or ask the person who sent it.');
	return found;
}

/** A sheets count over this is no answer: the count question shows again (A1 carry). */
const MAX_SHEETS = 500;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The own link with these picks: `/v/<token>?pick=...`, or the bare page with none. */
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
	const mine = await myShifts(getDb(), group, person.source_key, now);
	const live = mine.filter((m) => m.state !== 'cancelled');
	// A synced group: Confirmed waits for the check-in (D4), and booking waits for the Setup form (D12).
	const synced = writesWorkbook(group.mode);
	const moved = appEdits(group.mode);
	const setupNeeded = !(await mayBook(getDb(), group, person.source_key));
	// The calendar covers this month and the next (4.2).
	const thisMonth = today.slice(0, 7);
	const nextMonth = addDays(`${thisMonth}-01`, 32).slice(0, 7);
	const span = calendarSpan(today);
	const open = setupNeeded ? [] : await openSpots(getDb(), group, now, span, person.source_key);
	const full = setupNeeded ? [] : await fullSpots(getDb(), group, now, span, person.source_key);
	const openByKey = new Map(open.map((s) => [s.key, s]));

	// The picks, from the address (4.3). Bad values are dropped without a word.
	const asked = readPicks(q, new Set(openByKey.keys()));
	// The spot being swapped out: one of this person's own coming ones, moved groups only (13.4).
	const swap = moved && asked.swap && live.some((m) => m.bookingKey === asked.swap) ? asked.swap : null;
	const day = asked.day && ISO_DAY.test(asked.day) ? asked.day : null;
	const counted = asked.sheets && !asked.sheets.have && asked.sheets.count > MAX_SHEETS ? null : asked.sheets;
	// Sheets is skipped for a person with sheets on record and with the petition off. A change of shift asks it too (ruling, A4 fix round 1).
	const needsSheets = group.petition_on && !(await holdsSheets(getDb(), group.id, person.source_key));
	const sheets = needsSheets ? counted : null;
	let step = asked.step;
	if (step === 'sheets' && !needsSheets) step = 'check';
	if (step === 'check' && needsSheets && !sheets) step = 'sheets';
	const picks: Picks = { shifts: asked.shifts, step, sheets, swap, day };
	const picked = picks.shifts.map((k) => openByKey.get(k)!).sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
	const steps: ('pick' | 'sheets' | 'check')[] = needsSheets ? ['pick', 'sheets', 'check'] : ['pick', 'check'];
	// A count or a way sent with no usable answer: say what is missing.
	// Only an answer that cannot be used (the fallback from Check and book) is an error; a valid one carried back by Back or Change is not.
	const sent = step === 'sheets' && !counted && (q.has('n') || q.has('how'));
	const n = Number(q.get('n'));
	const sheetsError = !sent ? null : !(Number.isInteger(n) && n > 0 && n <= MAX_SHEETS) ? 'Type how many sheets you would like.' : 'Pick how you want to get them.';
	const want: 'need' | 'have' | null = sheetsError || q.get('want') === 'need' || (sheets && !sheets.have) ? 'need' : sheets?.have ? 'have' : null;

	// The Booked screen: `done` names the shifts just booked. Any other `done` is a sentence from another action.
	const doneKeys = q.getAll('done').filter((k) => live.some((m) => m.shift.key === k));
	const screen = doneKeys.length ? 'done' : step === 'pick' ? 'cal' : step;

	// The month shown: asked for, the chosen day's, or the first with an open shift.
	const months = [thisMonth, nextMonth];
	const bookedDates = live.filter((m) => m.bookingKey !== swap).map((m) => m.shift.date);
	const pickedDates = picked.map((s) => s.date);
	const daysOf = (m: string) => monthDays(m, today, open, bookedDates, pickedDates);
	const firstOpen = (m: string) => daysOf(m).find((d) => d.state === 'open' && d.open > 0)?.date ?? null;
	const askedMonth = q.get('month');
	const month = askedMonth && months.includes(askedMonth) ? askedMonth : day && months.includes(day.slice(0, 7)) ? day.slice(0, 7) : (firstOpen(thisMonth) ?? firstOpen(nextMonth) ?? thisMonth).slice(0, 7);
	const days = daysOf(month);
	// Desktop shows a day from the start: the chosen one, else the first bookable day of the month.
	const selected = day ?? firstOpen(month);
	const held = live.filter((m) => m.bookingKey !== swap).map((m) => m.shift);
	const rows = selected ? dayRows(selected, open, full, live.map((m) => m.shift), held, picked) : [];
	const base = { ...picks, step: 'pick' as const };
	const at = { ...base, day: selected };
	const swapping = swap ? live.find((m) => m.bookingKey === swap)! : null;

	const plans = group.petition_on ? await plansFor(getDb(), group.id, person.source_key) : [];
	// G21: a report due leads the page; the first one, oldest first. The band shows from the day after the shift (spec 6).
	const due = canChange(group.mode) ? (await reportDue(getDb(), group, person.source_key, now)).find((d) => d.shift.date < today) : undefined;
	const runner = runsSheets(group, person) ? await runnerView(group, person.source_key, person.home_quadrant, today) : null;
	// G14: who brings the volunteer's sheets, once a runner is named (moved, petition on).
	const sheetsComing = moved && group.petition_on ? await yourSheets(getDb(), group.id, person.source_key, today) : [];
	// B15: what the volunteer holds, so a card whose sheets came reads as in hand.
	const handoffs = group.petition_on ? await forOrg(getDb(), group.id).select(schema.handoff, eq(schema.handoff.person_key, person.source_key)) : [];
	const out = sheetsOutFrom(handoffs);
	// G18: Recommend someone else open over the page (by its address): its Send is the screen's one filled key (M15).
	const recommendOpen = runner?.near.some((n) => n.id === q.get('recommend')) ?? false;
	// G21: one filled key: a report due, then "I got them" due today or past, then Done on the next run due, then Next on the picked tray.
	const gotDue = sheetsComing.find((x) => x.due && !x.notCome)?.id ?? null;
	// The next open run, whatever its date (M2): runs come soonest first.
	const runDue = runner?.runs[0]?.id ?? null;
	const key = recommendOpen ? null : primaryKey({ reportDue: !!due, deliveryDue: !!gotDue, runDue: !!runDue });
	// Requested buddy: whoever asked for this person, on a shift with a spot this person can take.
	// The asker is named by first name only (spec section 9); nothing else about anyone.
	const people = await buddyPeople(getDb(), group.id);
	const holding = held.map((s) => floating(s.date, s.start, s.end));
	const buddyAsks: { first: string; shiftKey: string; words: string; open: number; href: string }[] = [];
	for (const asker of askersOf(person.source_key, people)) {
		const first = (people.find((p) => p.key === asker)?.name ?? '').split(' ')[0];
		if (!first) continue;
		for (const m of await myShifts(getDb(), group, asker, now)) {
			const spot = openByKey.get(m.shift.key);
			if (m.state === 'cancelled' || !spot || overlapsHeld(spot, holding)) continue;
			// "Take that spot" puts it in the tray: nothing is booked until Book (4.1).
			buddyAsks.push({ first, shiftKey: spot.key, words: `${spot.where}, ${dateWords(spot.date)}, ${timeWords(spot.start, spot.end)}`, open: spot.open, href: linkTo(token, { ...addPick(base, spot.key), day: spot.date }) });
		}
	}
	/** B15: the shift card's sheets words, by the B2 rule: a named runner, then in hand. */
	const cardLine = (bookingKey: string) => {
		const plan = plans.find((p) => p.booking_key === bookingKey) ?? null;
		const coming = sheetsComing.find((x) => x.bookingKey === bookingKey && !x.notCome);
		const inHand = !!plan && out > 0 && droppedSince(handoffs.filter((h) => h.date <= today), todayIn(group.time_zone, plan.answered_at));
		return cardSheetLine(plan, today, { giver: coming?.giver ?? null, on: coming ? coming.what.split(' to ')[0] : null, inHand });
	};
	// A5: the status tag, worked out from the plan, the done deliveries, the ledger and the newest open ask (4.4).
	const doneRuns = group.petition_on ? (await forOrg(getDb(), group.id).select(schema.sheet_run, eq(schema.sheet_run.person_key, person.source_key))).filter((r) => r.kind === 'delivery' && !!r.done_at) : [];
	// Blank sheets that reached the person are theirs for every coming booking (4.4).
	const delivered = doneRuns.length > 0;
	const moreAsk = group.petition_on ? await newestOpenAsk(getDb(), group.id, person.source_key) : null;
	// B1: when blank sheets last reached them. A handoff has only a day, so it counts from that day's start: one logged the day of an ask does not answer it.
	const reachedAt = latest([...doneRuns.map((r) => r.done_at!), ...ownRows(handoffs).filter((h) => isDrop(h.what_happened) && h.date <= today).map((h) => zonedInstant(h.date, '00:00', group.time_zone))]);
	// "I already have sheets" is the person's answer, not one booking's (4.4): any plan that says have counts for every coming booking.
	// An ask made at or after that answer, with nothing delivered since, turns them to on the way; an older ask was answered by it.
	const haveAt = latest(plans.filter((p) => p.has === 'have').map((p) => p.answered_at));
	const askedAt = moreAsk && (!haveAt || moreAsk.asked_at.getTime() >= haveAt.getTime()) ? moreAsk.asked_at : null;
	const tagOf = (bookingKey: string) => {
		const plan = plans.find((p) => p.booking_key === bookingKey) ?? null;
		const gotIt = !!plan && out > 0 && droppedSince(handoffs.filter((h) => h.date <= today), todayIn(group.time_zone, plan.answered_at));
		const tag = sheetsTag({ petitionOn: group.petition_on, has: haveAt ? 'have' : (plan?.has ?? null), delivered, gotBlank: gotIt, moreAskedAt: askedAt, reachedAt });
		return { tag, tagWords: tagWords(tag) };
	};
	const nextStep = needsSheets && !sheets ? 'sheets' : 'check';
	return {
		buddyAsks: setupNeeded ? [] : buddyAsks,
		hasBuddyRequest: !!cleanBuddy(person.requested_buddy),
		runner: runner ? { ...runner, runs: runner.runs.map((r) => ({ ...r, primary: key === 'done' && r.id === runDue })) } : null,
		sheetsComing: sheetsComing.map((x) => ({ ...x, primary: key === 'got-them' && x.id === gotDue })),
		/** The tray's Next is the filled key when nothing above it is due. */
		spotsPrimary: key === 'spots',
		reportPrimary: key === 'report',
		group: group.name,
		// The after-shift band (spec 6): "How did <day> go?", "<time> at <place>. Three quick questions."
		report: due
			? {
					bookingKey: due.bookingKey,
					started: due.started,
					question: `How did ${dayMonthWords(due.shift.date)} go?`,
					line: `${timeWords(due.shift.start, due.shift.end)} at ${due.shift.where}. ${group.petition_on ? 'Three' : 'Two'} quick questions.`
				}
			: null,
		petitionOn: group.petition_on,
		// 4.5: I need more sheets, under Your shifts, with the petition on and a coming booking.
		moreHref: group.petition_on && canChange(group.mode) && live.length > 0 ? `/v/${token}/more` : null,
		moved,
		setupNeeded,
		setupUrl: setupNeeded ? group.setup_form_url : null,
		token,
		first: (person.name ?? '').split(' ')[0] || 'there',
		/** Arrived from the sign-up link (`?first=1`, spec 5): the first-visit line under the greeting. */
		welcome: q.get('first') === '1' && screen === 'cal',
		mine: mine.map((m) => ({
			...m,
			canConfirm: !synced && m.state === 'booked' && m.start.getTime() - now.getTime() < HOURS_48,
			words: `${dateWords(m.shift.date)}, ${timeWords(m.shift.start, m.shift.end)}`,
			day: dayMonthWords(m.shift.date),
			from: timeWords(m.shift.start, ''),
			to: m.shift.end ? timeWords(m.shift.end, '') : '',
			place: placeLine(m.shift),
			sheets: cardLine(m.bookingKey),
			...tagOf(m.bookingKey),
			sheetsAnswered: plans.some((p) => p.booking_key === m.bookingKey && p.has && p.has !== 'unsure'),
			// Change to another shift: moved groups only (13.4).
			changeHref: moved ? `/v/${token}?${new URLSearchParams({ swap: m.bookingKey })}` : null
		})),
		// The booking area (4.1 to 4.3).
		screen,
		picks,
		steps,
		want,
		sheetsError,
		/** Sheets typed so far, to fill the form again: never a number nobody typed. */
		typed: { n: sheets && !sheets.have ? String(sheets.count) : sent ? (q.get('n') ?? '') : '', how: sheets && !sheets.have ? sheets.how : (q.get('how') ?? '') },
		title: swap ? 'Pick your new shift' : live.length ? 'Book more shifts' : 'Book a shift',
		swapping: swapping ? { day: dayMonthWords(swapping.shift.date), where: placeLine(swapping.shift).title } : null,
		today,
		month,
		days,
		/** No open shift in either month (4.2, 13.8). */
		none: open.length === 0,
		selected,
		selectedWords: selected ? dayMonthWords(selected, true) : null,
		/** The query of the calendar's links: the picks, with no day. */
		calQuery: picksQuery({ ...base, day: null }),
		/** Phone: the chosen day opens over the calendar; Close goes back to it. */
		sheetOpen: !!day,
		closeHref: linkTo(token, { ...base, day: null }, day ? `month=${day.slice(0, 7)}` : ''),
		rows: rows.map((r) => ({
			...r,
			pickHref: swap ? linkTo(token, { shifts: [r.key], step: 'check', sheets: null, swap, day: null }) : linkTo(token, addPick(at, r.key)),
			removeHref: linkTo(token, removePick(at, r.key))
		})),
		tray: picked.map((s) => ({ key: s.key, words: trayWords(s), removeHref: linkTo(token, removePick(base, s.key)) })),
		nextHref: linkTo(token, { ...picks, step: nextStep, day: null }),
		// Sheets (4.3).
		needHref: linkTo(token, { ...picks, step: 'sheets', day: null }, 'want=need'),
		haveHref: linkTo(token, { ...picks, step: 'check', sheets: { have: true }, day: null }),
		pickBackHref: linkTo(token, { ...picks, step: 'pick', day: null }),
		// Check and book.
		check: picked.map((s) => ({ ...shiftRow(s, 'picked'), day: dayMonthWords(s.date), removeHref: linkTo(token, removePick({ ...picks, day: null }, s.key)) })),
		addHref: linkTo(token, { ...picks, step: 'pick', day: null }),
		changeSheetsHref: linkTo(token, { ...picks, step: 'sheets', day: null }, sheets && !sheets.have ? 'want=need' : ''),
		checkBackHref: linkTo(token, { ...picks, step: needsSheets ? 'sheets' : 'pick', day: null }, sheets && !sheets.have ? 'want=need' : ''),
		sheetsWords: sheets ? sheetWords(sheets) : null,
		// Booked.
		booked: doneKeys.map((k) => live.find((m) => m.shift.key === k)!).map((m) => ({ ...shiftRow(m.shift, 'mine'), day: dayMonthWords(m.shift.date), ...tagOf(m.bookingKey) })),
		// B2: the calendar file for the shifts just booked. The key's link comes back to this screen with `got=1`, which
		// then starts the download itself (a page refresh to the file), so it works without script and the page knows the file was taken.
		got: doneKeys.length > 0 && q.get('got') === '1',
		icsHref: `/v/${token}/calendar.ics?${doneKeys.map((k) => `b=${encodeURIComponent(live.find((m) => m.shift.key === k)!.bookingKey)}`).join('&')}`,
		gotHref: `/v/${token}?${[...doneKeys.map((k) => `done=${encodeURIComponent(k)}`), ...(['moved', 'note'] as const).filter((n) => q.get(n)).map((n) => `${n}=${encodeURIComponent(q.get(n)!)}`), 'got=1'].join('&')}`,
		/** Before your shift (4.6): a draft, only the lines Dennis does not still have to write. */
		before: shownBefore(),
		// 4.3 Booked: the sheets answer just saved, from the plan of a booking just made (a "have" answer shows nothing, as in the mockup).
		savedSheets: (() => {
			const keys = new Set(doneKeys.map((k) => live.find((m) => m.shift.key === k)!.bookingKey));
			const plan = plans.find((p) => keys.has(p.booking_key) && (p.has === 'pickup' || p.has === 'dropoff') && p.sheets !== null);
			return plan ? sheetWords({ have: false, count: plan.sheets!, how: plan.has as 'pickup' | 'dropoff' }) : null;
		})(),
		movedFrom: doneKeys.length ? q.get('moved') : null,
		note: doneKeys.length ? q.get('note') : null,
		done: doneKeys.length ? null : q.get('done'),
		/** G18: the run whose Recommend someone else pop-up is open, from its key's plain link. */
		recommend: q.get('recommend')
	};
};

/** The sheets answer in words, on Check and book (4.3). */
function sheetWords(a: NonNullable<Picks['sheets']>): string {
	if (a.have) return 'You already have sheets.';
	return `${a.count} ${a.count === 1 ? 'sheet' : 'sheets'}, ${a.how === 'pickup' ? 'you pick them up from someone' : 'we drop them off'}. We message you to set when and where.`;
}

type Group = Awaited<ReturnType<typeof who>>['group'];
type Person = Awaited<ReturnType<typeof who>>['person'];

/** The runner sections show for a person marked Can deliver and pick up, in a moved group with the petition on (G6, G16). */
const runsSheets = (group: Group, person: Person) => appEdits(group.mode) && group.petition_on && person.can_run_sheets;

const sheetsWord = (n: number, kind = '') => `${n} ${kind}${n === 1 ? 'sheet' : 'sheets'}`;

/** What you're carrying, Your runs and Sheets to move near you (9.2). */
async function runnerView(group: Group, personKey: string, quadrant: string | null, today: string) {
	const db = getDb();
	const [carried, runs, near, keeper, off] = await Promise.all([
		carrying(db, group.id, personKey),
		myRuns(db, group.id, personKey),
		openRunsNear(db, group.id, personKey, today),
		petitionKeeper(db, group.id),
		calledOff(db, group.id, personKey, today)
	]);
	const spot = keeper?.spot ?? null;
	// G12: the shortfall names the Petition Keeper, whatever the runner carries.
	const lines = stockAfter(runs, carried.blank, keeper?.first ?? null);
	const home = partOfTown(quadrant);
	return {
		blank: carried.blank,
		// P10: each stack as a badge, the number large. A stock the record cannot count yet shows no number (never a negative one).
		carry: carriedBadges(
			carried.blank,
			carried.signed.map((s) => ({ sheets: s.sheets, from: s.from, since: dayWords(s.since).split(' ')[0] }))
		),
		blankWords: carried.blank === null ? 'Blank sheets: not counted yet' : null,
		/** Where each signed stack goes, and by when. */
		signedLines: carried.signed.map((s) => keeperLine(s, spot)),
		runs: runs.map((r, i) => ({
			id: r.id,
			kind: r.kind,
			date: r.date,
			// W15, 87510607: "Tomorrow, Thu Dec 10 · Drop 40 sheets with Rowan", then the place, the volunteer's words
			// and, on a pickup, what they reported: "40 Example Rd NE · after 5 · Shay reported 6 sheets".
			title:
				r.kind === 'delivery'
					? `Drop ${r.sheets === null ? 'sheets' : sheetsWord(r.sheets)} with ${r.first}`
					: `Pick up signed sheets from ${r.first}`,
			when: dayChoiceWords(r.date, today),
			address: r.address,
			detail: [r.address, r.note, r.kind === 'pickup' && r.reported !== null ? `${r.first} reported ${sheetsWord(r.reported)}` : null].filter(Boolean).join(' · ') || null,
			sheets: r.sheets,
			reported: r.reported,
			knows: r.knows,
			line: r.line,
			stock: lines[i]
		})),
		/** Deliveries called off (S11): a line, no keys. */
		off,
		home,
		/** The four parts of town, with how many open runs are in each (the map). */
		parts: ['Northwest', 'Northeast', 'Southwest', 'Southeast'].map((part) => ({ part, mine: part === home, open: near.filter((n) => n.area === part).length })),
		near: near.map((n) => ({
			id: n.runId,
			words: n.words,
			when: dayChoiceWords(n.date, today),
			sheets: n.sheets,
			near: n.near,
			/** "NE · near you", "NW · next part over", "SW · across town" (M14). */
			// The run's words often end in the part already ("14 Example St NW"), so the tag does not say it twice.
			tag: n.part ? nearTag(n.words, n.part, n.near) : null,
			forShift: n.forShift ? `For a shift ${formatDay(n.forShift)}` : null,
			// M14: warn when the runner's sheets not yet promised to their own runs are fewer than this run asks.
			stock: n.kind === 'delivery' ? nearStock(runs, carried.blank, n.sheets, keeper?.first ?? null) : null,
			runners: n.runners
		}))
	};
}

/**
 * M14: the stock warning on an open delivery, when the runner's sheets not
 * yet promised to their own runs are fewer than it asks: "Needs 25. After
 * Rowan's drop you have 5. Get 20 more from Dana first." Null when they have
 * enough, or the stock is not counted.
 */
function nearStock(runs: { id: string; kind: 'delivery' | 'pickup'; first: string; sheets: number | null }[], blank: number | null, sheets: number | null, keeper: string | null): string | null {
	if (blank === null || sheets === null) return null;
	const line = stockAfter([...runs, { id: '', kind: 'delivery', first: '', sheets }], blank, keeper).at(-1);
	return line?.short ? line.words : null;
}

/** A runner's own link action: the person, and the run posted. 404 outside a moved group with the petition on; 403 for anyone not a runner. */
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

/** A count field, by the shared rule: blank is null, a whole number 0 to 10,000 its number, else undefined. */
const countOf = (v: FormDataEntryValue | null): number | null | undefined => parseCount(v);

/** Done on a run that is no longer this runner's, already done, or off the plan. */
const RUN_GONE = 'That run is not yours any more, or it is already done. Nothing was saved.';

const back = (token: string, done: string) => `/v/${token}?done=${encodeURIComponent(done)}`;

export const actions: Actions = {
	takerun: async (event) => {
		const { group, person, run } = await runnerPost(event);
		const done = await takeRun(getDb(), group.id, person.source_key, run);
		if (!done) return fail(404, { error: 'That run is not on the list any more.' });
		if (!done.ok) return fail(400, { error: done.why });
		redirect(303, back(event.params.token, `${done.words} It is under Your runs.`));
	},
	/** "Recommend someone else" (G18): to the organizer only; it asks and books nobody. */
	recommend: async (event) => {
		const { group, person, form, run } = await runnerPost(event);
		const pick = String(form.get('who') ?? '');
		const note = String(form.get('note') ?? '');
		const who = pick && pick !== 'other' ? { personKey: pick } : { name: String(form.get('name') ?? ''), phone: String(form.get('phone') ?? '') || null };
		if (!pick) return fail(400, { error: 'Choose a runner, or write someone in.' });
		const done = await recommend(getDb(), group.id, person.source_key, run, who, note);
		if (!done) return fail(404, { error: 'That run is not on the list any more.' });
		if (!done.ok) return fail(400, { error: done.why });
		redirect(303, back(event.params.token, done.words));
	},
	going: async (event) => {
		const { group, person, run } = await runnerPost(event);
		const done = await gotItIllGo(getDb(), group.id, person.source_key, run);
		if (!done?.ok) return fail(400, { error: done?.why ?? 'That run is not yours.' });
		redirect(303, back(event.params.token, done.words));
	},
	cantdo: async (event) => {
		const { group, person, run } = await runnerPost(event);
		const done = await cantDo(getDb(), group.id, person.source_key, run);
		if (!done?.ok) return fail(400, { error: done?.why ?? 'That run is not yours.' });
		redirect(303, back(event.params.token, done.words));
	},
	rundone: async (event) => {
		const { group, person, form, run } = await runnerPost(event);
		const mine = (await myRuns(getDb(), group.id, person.source_key)).find((r) => r.id === run);
		if (!mine) return fail(400, { error: RUN_GONE });
		// The runner gives a sheet count only (Dom, 2026-12-06): signatures come from the volunteer's report and the keeper's count.
		const sheets = countOf(form.get('sheets'));
		if (sheets === undefined) return fail(400, { error: 'Write the count as a number, or leave it blank.' });
		// The runner is checked again under the lock: a run given to someone else meanwhile is refused.
		const done = await finishRun(getDb(), group.id, `volunteer:${person.source_key}`, run, { sheets, signatures: null, where: null, taken: mine.kind === 'pickup' ? sheets : undefined }, todayIn(group.time_zone), { runnerKey: person.source_key });
		if (!done) return fail(400, { error: RUN_GONE });
		// B3: the same keeper the carrying note names.
		const keeper = mine.kind === 'pickup' ? await petitionKeeper(getDb(), group.id) : null;
		redirect(303, back(event.params.token, mine.kind === 'delivery' ? 'Thank you. The delivery is marked done.' : `Thank you. Bring the signed sheets to ${keeperWho(keeper?.first ?? null)}.`));
	},
	fromstock: async (event) => {
		const { group, person, form } = await runnerPost(event);
		const sheets = countOf(form.get('sheets'));
		const done = await fromStock(getDb(), group.id, person.source_key, String(form.get('booking') ?? ''), sheets ?? 0);
		if (!done?.ok) return fail(400, { error: done?.why ?? 'That shift is not yours.' });
		redirect(303, back(event.params.token, done.words));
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
		const key = String((await event.request.formData()).get('booking') ?? '');
		const mine = await myShifts(getDb(), group, person.source_key, new Date());
		if (!mine.some((m) => m.bookingKey === key)) return fail(404, { error: 'That shift is not yours.' });
		const done = await answer(getDb(), group.id, group.time_zone, key, 'confirm', { by: `volunteer:${person.source_key}`, as: 'volunteer' });
		if (!done.ok) return fail(400, { error: done.why });
		redirect(303, back(event.params.token, 'Thank you. You are down as coming.'));
	},
	/** Requested buddy: the name as typed. The same thanks whether it matches or not (Dom, 2026-12-06). */
	buddy: async (event) => {
		const { group, person } = await who(event.params.token);
		if (!canChange(group.mode)) error(404, 'Not found');
		const form = await event.request.formData();
		const typed = form.get('clear') === '1' ? null : String(form.get('buddy') ?? '');
		if (form.get('clear') !== '1' && !cleanBuddy(typed)) return fail(400, { error: 'Type a name first.' });
		const done = await saveBuddyRequest(getDb(), group, person.source_key, typed, `volunteer:${person.source_key}`);
		if (!done) error(404, 'Not found');
		redirect(303, back(event.params.token, done.words));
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
		const posted = [...new Set(q.getAll('pick').filter(Boolean))];
		const now = new Date();
		const today = todayIn(group.time_zone, now);
		const span = calendarSpan(today);
		const open = await openSpots(getDb(), group, now, span, person.source_key);
		const openByKey = new Map(open.map((s) => [s.key, s]));
		const mine = (await myShifts(getDb(), group, person.source_key, now)).filter((m) => m.state !== 'cancelled');
		const picks = readPicks(q, new Set(posted));
		const swap = appEdits(group.mode) && picks.swap && mine.some((m) => m.bookingKey === picks.swap) ? picks.swap : null;
		const counted = picks.sheets && !picks.sheets.have && picks.sheets.count > MAX_SHEETS ? null : picks.sheets;
		const needsSheets = group.petition_on && !(await holdsSheets(getDb(), group.id, person.source_key));
		if (!posted.length) redirect(303, `/v/${token}`);
		// Each posted shift must still be one this person could take; one they hold already is said so.
		const heldBefore = posted.filter((k) => mine.some((m) => m.shift.key === k));
		// The sheets question is unanswered: back to it, nothing booked. A double press (every pick held already) goes on to say so.
		if (needsSheets && !counted && heldBefore.length < posted.length) redirect(303, linkTo(token, { shifts: posted, step: 'sheets', sheets: null, swap, day: null }));
		const asked = posted.filter((k) => openByKey.has(k));
		const done = await takeSpots(getDb(), group.id, group.time_zone, {
			personKey: person.source_key,
			shiftKeys: asked,
			swap,
			sheets: needsSheets ? counted : null,
			by: `volunteer:${person.source_key}`
		});
		const already = [...new Set([...heldBefore, ...done.already])];
		// What did not book: by name when it filled up (4.3), else in the shared sentences.
		const left = posted.filter((k) => !done.booked.includes(k) && !already.includes(k));
		const fullNow = new Map((await fullSpots(getDb(), group, now, span, person.source_key)).map((s) => [s.key, s]));
		const named: string[] = [];
		let other = 0;
		for (const k of left) {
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
			already.length && !done.booked.length ? `${already.length === 1 ? 'That shift is' : 'Those shifts are'} already booked.` : '',
			done.planError ? `${done.planError} Your shifts are booked; the sheets answer was not saved.` : ''
		].filter(Boolean);
		const shown = [...done.booked, ...already];
		if (!shown.length) redirect(303, back(token, notes.join(' ') || 'Those shifts are not open any more.'));
		const out = new URLSearchParams();
		for (const k of shown) out.append('done', k);
		if (done.swapped && swap) {
			const old = mine.find((m) => m.bookingKey === swap)!;
			out.set('moved', `We moved you from ${dayMonthWords(old.shift.date)}, ${placeLine(old.shift).title}. That spot is open for someone else now.`);
		}
		if (notes.length) out.set('note', notes.join(' '));
		redirect(303, `/v/${token}?${out}`);
	}
};

