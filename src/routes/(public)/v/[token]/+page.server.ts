import { error, fail, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import * as schema from '../../../../lib/server/db/schema';
import { forOrg } from '../../../../lib/server/db/scope';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../lib/server/db/client';
import { fromPersonLink, fullSpots, inLastHourOf, linkProblem, myShifts, openSpots, saveUsualDays, startedBooking, STARTED_NOTICE } from '../../../../lib/server/app/volunteer';
import { appEdits, canChange, writesWorkbook } from '../../../../lib/server/app/mode';
import { answer, JUST_TAKEN, takeNotes, takeSpots } from '../../../../lib/server/app/book';
import { dismissVolunteerNotice } from '../../../../lib/server/sync/outbox';
import { addDays, dayMonthWords, daysBetween, todayIn } from '../../../../lib/schedule/dates';
import { followBookingKey } from '../../../../lib/workbook/keys';
import { finishRun } from '../../../../lib/server/app/petition';
import { cameAfterAll, cantDo, carrying, fromStock, gotBlank, myRuns, notCome, setCarrying, setWhenWhere, takeRun } from '../../../../lib/server/app/runner';
import { cancelSheetRequest } from '../../../../lib/server/app/sheetRequest';
import { ownTimeCancelDone } from '../../../../lib/schedule/moreWords';
import { inLastHour } from '../../../../lib/schedule/lastHour';
import { picksQuery, readPicks, type Picks } from '../../../../lib/schedule/picks';
import { placeLine } from '../../../../lib/schedule/calendarMonth';
import { shiftAt } from '../../../../lib/schedule/ownLink';
import { BUDDY_PAIR } from '../../../../lib/server/app/buddy';
import { parseCount } from '../../../../lib/schedule/counts';
import { loadVolunteerSchedulingPage } from '../../../../lib/server/app/volunteerPage';
import { cleanNote, forgetDropOffNote, keepDropOffNote } from '../../../../lib/server/app/dropOffNote';

async function who(token: string) {
	const found = await fromPersonLink(getDb(), token);
	if (!found) error(404, 'We could not find this link. Check that it was copied whole, or ask the person who sent it.');
	return found;
}

/** What the Sheets step's form sends on, by GET, after its POST: every field but the drop-off note. */
const SHEETS_STEP_FIELDS = new Set(['step', 'pick', 'swap', 'want', 'buddy', 'n', 'how']);

/** A sheets count over this is no answer: the count question shows again (A1 carry). */
const MAX_SHEETS = 500;
/** B13: the Booked screen's words when nothing new was booked, only shifts already this person's. */
const ALREADY = ['This shift is already booked.', 'These shifts are already booked.'];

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
	return loadVolunteerSchedulingPage({
		db: getDb(),
		group: link.group,
		person: link.person,
		q: event.url.searchParams,
		cookies: event.cookies,
		now: new Date(),
		token: event.params.token
	});
};

const sheetsWord = (n: number, kind = '') => `${n} ${kind}${n === 1 ? 'sheet' : 'sheets'}`;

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

const back = (token: string, done: string) => `/v/${token}?done=${encodeURIComponent(done)}`;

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
	cancelrequest: async (event) => {
		const { group, person } = await who(event.params.token);
		if (!writesWorkbook(group.mode)) error(404, 'Not found');
		const form = await event.request.formData();
		const askId = String(form.get('ask') ?? '').trim();
		const done = await cancelSheetRequest(getDb(), group, person.source_key, askId, new Date());
		if (!done.ok) return fail(400, { error: done.why });
		redirect(303, back(event.params.token, ownTimeCancelDone(done.count)));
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
		const [open, mineAll] = await Promise.all([
			openSpots(getDb(), group, now, span, person.source_key),
			myShifts(getDb(), group, person.source_key, now)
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
			sheets: !needsSheets ? null : counted,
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
