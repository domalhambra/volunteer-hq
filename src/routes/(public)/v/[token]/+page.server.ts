import { error, fail, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import * as schema from '../../../../lib/server/db/schema';
import { HOLDS_SPOT } from '../../../../lib/server/db/schema';
import { forOrg } from '../../../../lib/server/db/scope';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../lib/server/db/client';
import { countFull, fromPersonLink, linkProblem, mayBook, myShifts, openSpots } from '../../../../lib/server/app/volunteer';
import { appEdits, canChange, writesWorkbook } from '../../../../lib/server/app/mode';
import { answer, takeNotes, takeSpots } from '../../../../lib/server/app/book';
import { dateWords, dayWords, timeWords, todayIn, weekdayWords } from '../../../../lib/schedule/dates';
import { finishRun } from '../../../../lib/server/app/petition';
import { calledOff, cameAfterAll, cantDo, carrying, formatDay, fromStock, gotBlank, gotItIllGo, keeperLine, keeperWho, myRuns, notCome, petitionKeeper, openRunsNear, primaryKey, recommend, stockAfter, takeRun, yourSheets } from '../../../../lib/server/app/runner';
import { partOfTown } from '../../../../lib/server/app/volunteer';
import { plansFor } from '../../../../lib/server/app/sheetPlan';
import { reportDue } from '../../../../lib/server/app/report';
import { cardSheetLine } from '../../../../lib/schedule/sheets';
import { droppedSince, sheetsOutFrom } from '../../../../lib/schedule/handoffs';
import { dayChoiceWords } from '../../../../lib/schedule/planWords';
import { floating, overlapsHeld, parseSpotQuery, spotFilter } from '../../../../lib/schedule/spotFilter';
import { askersOf, buddyPeople, saveBuddyRequest } from '../../../../lib/server/app/buddy';
import { cleanBuddy } from '../../../../lib/schedule/buddy';
import { parseCount } from '../../../../lib/schedule/counts';
import { carriedBadges } from '../../../../lib/schedule/sheetBadge';
import { nearTag } from '../../../../lib/schedule/nearWords';

const HOURS_48 = 48 * 3_600_000;

async function who(token: string) {
	const found = await fromPersonLink(getDb(), token);
	if (!found) error(404, 'We could not find this link. Check that it was copied whole, or ask the person who sent it.');
	return found;
}

export const load: PageServerLoad = async (event) => {
	// A link the organizer turned off shows the way back; one the app never made is a plain 404.
	const link = await fromPersonLink(getDb(), event.params.token);
	if (!link) return await linkProblem(getDb(), event.params.token);
	const { group, person } = link;
	const now = new Date();
	const mine = await myShifts(getDb(), group, person.source_key, now);
	const open = await openSpots(getDb(), group, now, 14, person.source_key);
	const query = parseSpotQuery(event.url.searchParams);
	const { shown, total } = spotFilter(open, query, todayIn(group.time_zone, now));
	// A synced group: Confirmed waits for the check-in (D4), and booking waits for the Onboarding form (D12).
	const synced = writesWorkbook(group.mode);
	const moved = appEdits(group.mode);
	const setupNeeded = !(await mayBook(getDb(), group, person.source_key));
	// The spot being swapped out: one of this person's own, moved groups only.
	const swapKey = moved ? (event.url.searchParams.get('swap') ?? '') : '';
	const swap = swapKey && mine.some((m) => m.bookingKey === swapKey && m.state !== 'cancelled') ? swapKey : null;
	// What the person already holds, so a spot at the same time can be greyed. A spot being swapped out does not count.
	const held = mine
		.filter((m) => m.state !== 'cancelled' && m.bookingKey !== swap)
		.map((m) => floating(m.shift.date, m.shift.start, m.shift.end));
	const today = todayIn(group.time_zone, now);
	const plans = group.petition_on ? await plansFor(getDb(), group.id, person.source_key) : [];
	// G21: a report due leads the page; the first one, oldest first.
	const due = canChange(group.mode) ? (await reportDue(getDb(), group, person.source_key, now))[0] : undefined;
	const runner = runsSheets(group, person) ? await runnerView(group, person.source_key, person.home_quadrant, today) : null;
	// G14: who brings the volunteer's sheets, once a runner is named (moved, petition on).
	const sheetsComing = moved && group.petition_on ? await yourSheets(getDb(), group.id, person.source_key, today) : [];
	// B15: what the volunteer holds, so a card whose sheets came reads as in hand.
	const handoffs = group.petition_on ? await forOrg(getDb(), group.id).select(schema.handoff, eq(schema.handoff.person_key, person.source_key)) : [];
	const out = sheetsOutFrom(handoffs);
	// G18: Recommend someone else open over the page (by its address): its Send is the screen's one filled key (M15).
	const recommendOpen = runner?.near.some((n) => n.id === event.url.searchParams.get('recommend')) ?? false;
	// G21: one filled key: a report due, then "I got them" due today or past, then Done on the next run due, then the open spots.
	const gotDue = sheetsComing.find((x) => x.due && !x.notCome)?.id ?? null;
	// The next open run, whatever its date (M2): runs come soonest first.
	const runDue = runner?.runs[0]?.id ?? null;
	const key = recommendOpen ? null : primaryKey({ reportDue: !!due, deliveryDue: !!gotDue, runDue: !!runDue });
	// Requested buddy: whoever asked for this person, on a shift with a spot this person can take.
	// The asker is named by first name only (spec section 9); nothing else about anyone.
	const people = await buddyPeople(getDb(), group.id);
	const openByKey = new Map(open.map((s) => [s.key, s]));
	const buddyAsks: { first: string; shiftKey: string; words: string; open: number }[] = [];
	for (const asker of askersOf(person.source_key, people)) {
		const first = (people.find((p) => p.key === asker)?.name ?? '').split(' ')[0];
		if (!first) continue;
		for (const m of await myShifts(getDb(), group, asker, now)) {
			const spot = openByKey.get(m.shift.key);
			if (m.state === 'cancelled' || !spot || overlapsHeld(spot, held)) continue;
			buddyAsks.push({ first, shiftKey: spot.key, words: `${spot.where}, ${dateWords(spot.date)}, ${timeWords(spot.start, spot.end)}`, open: spot.open });
		}
	}
	/** B15: the shift card's sheets words, by the B2 rule: a named runner, then in hand. */
	const cardLine = (bookingKey: string) => {
		const plan = plans.find((p) => p.booking_key === bookingKey) ?? null;
		const coming = sheetsComing.find((x) => x.bookingKey === bookingKey && !x.notCome);
		const inHand = !!plan && out > 0 && droppedSince(handoffs.filter((h) => h.date <= today), todayIn(group.time_zone, plan.answered_at));
		return cardSheetLine(plan, today, { giver: coming?.giver ?? null, on: coming ? coming.what.split(' to ')[0] : null, inHand });
	};
	return {
		buddyAsks: setupNeeded ? [] : buddyAsks,
		hasBuddyRequest: !!cleanBuddy(person.requested_buddy),
		runner: runner ? { ...runner, runs: runner.runs.map((r) => ({ ...r, primary: key === 'done' && r.id === runDue })) } : null,
		sheetsComing: sheetsComing.map((x) => ({ ...x, primary: key === 'got-them' && x.id === gotDue })),
		spotsPrimary: key === 'spots',
		reportPrimary: key === 'report',
		group: group.name,
		report: due ? { bookingKey: due.bookingKey, started: due.started, question: `How did it go at ${due.shift.where} on ${weekdayWords(due.shift.date)}?` } : null,
		petitionOn: group.petition_on,
		// "When are you free" is open only in a moved group.
		slug: moved ? group.slug : null,
		moved,
		setupNeeded,
		setupUrl: setupNeeded ? group.setup_form_url : null,
		token: event.params.token,
		first: (person.name ?? '').split(' ')[0] || 'there',
		mine: mine.map((m) => ({
			...m,
			canConfirm: !synced && m.state === 'booked' && m.start.getTime() - now.getTime() < HOURS_48,
			words: `${dateWords(m.shift.date)}, ${timeWords(m.shift.start, m.shift.end)}`,
			sheets: cardLine(m.bookingKey),
			sheetsAnswered: plans.some((p) => p.booking_key === m.bookingKey && p.has && p.has !== 'unsure')
		})),
		spots: shown,
		total,
		held,
		query,
		swap,
		done: event.url.searchParams.get('done'),
		/** G18: the run whose Recommend someone else pop-up is open, from its key's plain link. */
		recommend: event.url.searchParams.get('recommend')
	};
};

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
	take: async (event) => {
		const { group, person } = await who(event.params.token);
		const form = await event.request.formData();
		const posted = [...new Set(form.getAll('shift').map(String).filter(Boolean))];
		if (!posted.length) return fail(400, { error: 'Check at least one spot first.' });
		// Each posted spot must still be one this person could take.
		const open = new Set((await openSpots(getDb(), group, new Date(), 14, person.source_key)).map((s) => s.key));
		// The report's Go again row posts has=have when the sheets were kept: the sheets question opens on Has sheets (PF29).
		const kept = form.get('has') === 'have' ? '&has=have' : '';
		const asked = posted.filter((k) => open.has(k));
		const swap = String(form.get('swap') ?? '') || null;
		const done = await takeSpots(getDb(), group.id, group.time_zone, {
			personKey: person.source_key,
			shiftKeys: asked,
			swap,
			by: `volunteer:${person.source_key}`
		});
		if (!done.booked.length) return fail(400, { error: 'Those spots are not open any more.' });
		// Full when booked: the ones left out for being full, and the ones that filled during the post.
		const full = (await countFull(getDb(), group, posted.filter((k) => !open.has(k)), person.source_key)) + done.full;
		const other = posted.length - asked.length + done.gone - full;
		const n = done.booked.length;
		// The petition is on: ask about sheets for the spots just taken (5.1).
		if (group.petition_on) {
			const taken = await forOrg(getDb(), group.id).select(schema.booking, eq(schema.booking.person_key, person.source_key));
			const keys = taken.filter((b) => done.booked.includes(b.shift_key) && HOLDS_SPOT.includes(b.state)).map((b) => b.source_key);
			if (keys.length) {
				const missed = takeNotes(done.skipped, full, other).filter(Boolean).join(' ');
				redirect(303, `/v/${event.params.token}/sheets?${keys.map((k) => `booking=${encodeURIComponent(k)}`).join('&')}&step=has&took=1${kept}${missed ? `&note=${encodeURIComponent(missed)}` : ''}`);
			}
		}
		const words = [
			`You took ${n} ${n === 1 ? 'spot' : 'spots'}. They are on your list below.`,
			...takeNotes(done.skipped, full, other)
		];
		redirect(303, back(event.params.token, words.filter(Boolean).join(' ')));
	}
};

