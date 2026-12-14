import { error, fail, redirect } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../../lib/server/db/client';
import * as schema from '../../../../../lib/server/db/schema';
import { HOLDS_SPOT } from '../../../../../lib/server/db/schema';
import { forOrg } from '../../../../../lib/server/db/scope';
import { fromPersonLink, linkProblem, myShifts } from '../../../../../lib/server/app/volunteer';
import { canChange } from '../../../../../lib/server/app/mode';
import { lockedWords, saveReport, sendReport } from '../../../../../lib/server/app/report';
import { sheetsInHandSet } from '../../../../../lib/server/app/moreSheets';
import { describeShiftByKey } from '../../../../../lib/server/app/schedule';
import { firstOf } from '../../../../../lib/server/app/signupNote';
import { followBookingKey } from '../../../../../lib/workbook/keys';
import { groupContact } from '../../../../../lib/schedule/contact';
import { dayMonthWords, monthDayOrdinal, shortDayWords, timeWords, weekdayWords } from '../../../../../lib/schedule/dates';
import {
	applySet,
	draftQuery,
	gapOf,
	hasFlaggedSheets,
	nextStep,
	prevStep,
	problemAt,
	readDraft,
	stepOf,
	stepsOf,
	toFollowUp,
	wentElsewhere,
	type Draft,
	type FuStep,
	type Shape
} from '../../../../../lib/schedule/followUp';

const NOT_YOURS = 'That shift is not yours.';
const text = (v: FormDataEntryValue | string | null | undefined) => (String(v ?? '').trim() === '' ? null : String(v).trim());
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

type Link = NonNullable<Awaited<ReturnType<typeof fromPersonLink>>>;

/** This person's own booking that holds a spot, and its shift, or null. A mirror group has no report. */
async function ownBooking(link: Link, key: string | null) {
	if (!key || !canChange(link.group.mode)) return null;
	const scoped = forOrg(getDb(), link.group.id);
	const theirs = await scoped.select(schema.booking, eq(schema.booking.person_key, link.person.source_key));
	// A page opened before the app stamped the Shifts row's ID still works (followBookingKey).
	const current = followBookingKey(
		key,
		link.person.source_key,
		theirs.map((b) => ({ key: b.source_key, shiftKey: b.shift_key, live: HOLDS_SPOT.includes(b.state) }))
	);
	const booking = theirs.find((b) => b.source_key === current);
	if (!booking || booking.person_key !== link.person.source_key || !HOLDS_SPOT.includes(booking.state)) return null;
	const [shift] = await forOrg(getDb(), link.group.id).select(schema.shift, eq(schema.shift.source_key, booking.shift_key));
	return shift ? { booking, shift } : null;
}

/**
 * The link, the booking and the questions this person gets (spec 6): with the
 * petition on, Your shift also asks the signature count and how the signed
 * sheets come back. Since the pipeline restructure (2026-12-08) it asks no
 * blank-sheets question: I need more sheets on the Volunteer Scheduling Page is the way to ask.
 */
async function ground(token: string, key: string | null, now: Date) {
	const link = await fromPersonLink(getDb(), token);
	if (!link) return null;
	const own = await ownBooking(link, key);
	if (!own) error(404, canChange(link.group.mode) ? NOT_YOURS : 'We could not find this page.');
	const ahead = (await myShifts(getDb(), link.group, link.person.source_key, now)).filter((m) => m.state !== 'cancelled' && m.bookingKey !== own.booking.source_key);
	const places = (await forOrg(getDb(), link.group.id).select(schema.place, eq(schema.place.archived, false)))
		.filter((p) => !p.to_confirm && p.name.trim() !== '')
		.map((p) => p.name.trim())
		.filter((name, i, all) => all.indexOf(name) === i)
		.sort((a, b) => a.localeCompare(b));
	const shape: Shape = { petitionOn: link.group.petition_on, nextShift: false };
	return { link, ...own, ahead, places, shape };
}

/** A step's address: the booking, every answer so far, and the step. */
const addressOf = (token: string, key: string, d: Draft, step: FuStep) =>
	`/v/${token}/report?${[`booking=${encodeURIComponent(key)}`, draftQuery(d), `step=${step}`].filter(Boolean).join('&')}`;

/** The answers each step asks with its own fields; the rest ride along as hidden fields. */
const OWN: Record<FuStep, (keyof Draft)[]> = {
	shift: ['went', 'instead', 'insteadOther', 'sig', 'back', 'n', 'how'],
	sheets: ['checked', 'flag'],
	place: ['time', 'note'],
	check: []
};

/** Did you go to your shift? (B17, mockup 6B): one question, three answers. */
const WENT_WORDS = {
	yes: 'Yes, I went',
	place: 'I petitioned somewhere else',
	no: "No, I couldn't make it"
} as const;
const PLACE_WORDS = { good: 'Busy. Worth going back.', time: 'Worth going back, at a different time', no: 'Not worth going back' } as const;
const BACK_WORDS = { pickup: 'Please pick them up from me', bring: "I'll bring them to you" } as const;
const STEP_WORDS = { shift: 'Your shift', sheets: 'Your sheets', place: 'The place', check: 'Check and send' } as const;

/** Words, then the note as its own sentence: one full stop between, never two ("Busy. Worth going back.. note"). */
const withNote = (words: string, note: string | null | undefined) =>
	note ? `${words}${/[.!?]$/.test(words) ? '' : '.'} ${note}` : words;

/** The Check and send rows, in the mockup's words, each with its Change address. */
function answerRows(d: Draft, shape: Shape, nextDay: string | null, at: (s: FuStep) => string) {
	const rows: { label: string; words: string; href: string }[] = [];
	if (!d.went) return rows;
	// Somewhere else: the place picked from the list, the typed one in brackets after it, or the typed one alone.
	const wentDetail =
		d.went === 'place' ? (d.instead && d.insteadOther ? `${d.instead} (${d.insteadOther})` : (d.instead ?? d.insteadOther)) : null;
	rows.push({ label: 'Did you go', words: WENT_WORDS[d.went] + (wentDetail ? `: ${wentDetail}` : ''), href: at('shift') });
	if (d.went === 'no') return rows;
	if (shape.petitionOn && d.sig !== null) {
		rows.push({ label: 'Signatures', words: plural(d.sig, 'signature', 'signatures') + (d.sig > 0 && d.back ? `. ${BACK_WORDS[d.back]}.` : ''), href: at('shift') });
		if (d.blank === 'enough' && nextDay) rows.push({ label: 'Blank sheets', words: `Enough for ${nextDay}`, href: at('shift') });
		if (d.blank === 'more' && d.n !== null) rows.push({ label: 'Blank sheets', words: `${plural(d.n, 'sheet', 'sheets')}, ${d.how === 'pickup' ? 'you can pick them up' : 'you will need them dropped off'}`, href: at('shift') });
		if (d.sig > 0 && d.checked) {
			rows.push({
				label: 'Your sheets',
				words: d.checked === 'flag' && d.flag ? `Checked. Flagged: ${d.flag}` : 'Checked. All good.',
				href: at('sheets')
			});
		}
	}
	if (d.place) rows.push({ label: 'The place', words: withNote(PLACE_WORDS[d.place] + (d.time ? ` (${d.time})` : ''), d.note), href: at('place') });
	return rows;
}

/**
 * The follow-up (spec 6). Opening any step changes nothing: the answers ride
 * in the address, a choice (`set`) or Next (`go`) comes back as a GET and is
 * redirected to its own step's address, and only Send writes. A finished
 * report always shows Thanks, so Back after Send never asks again.
 */
export const load: PageServerLoad = async (event) => {
	const now = new Date();
	const q = event.url.searchParams;
	const token = event.params.token;
	const found = await ground(token, q.get('booking'), now);
	if (!found) return await linkProblem(getDb(), token);
	const { link, booking, shift, ahead, places, shape } = found;
	const { group, person } = link;
	const db = getDb();
	const view = await describeShiftByKey(db, group.id, shift.source_key, group.time_zone);
	if (!view) error(404, NOT_YOURS);
	const where = view.where.name;
	const base = {
		token,
		group: group.name,
		contact: groupContact(group),
		petitionOn: group.petition_on,
		bookingKey: booking.source_key,
		where,
		when: `${weekdayWords(shift.date)}, ${monthDayOrdinal(shift.date)}, ${timeWords(view.start, view.end)}, ${where}`,
		first: firstOf(person.name) || 'there'
	};

	const locked = await lockedWords(db, group, booking, shift);
	if (locked) return { ...base, step: 'locked' as const, locked };

	const scoped = forOrg(db, group.id);
	const [report] = await scoped.select(schema.shift_report, eq(schema.shift_report.booking_key, booking.source_key));
	if (report?.finished_at) {
		const sa = schema.sheet_ask;
		// The blank sheets this Send asked for: the ask stamped with the report's finish.
		const ask = (await scoped.select(sa, and(eq(sa.person_key, person.source_key), eq(sa.asked_at, report.finished_at))))[0] ?? null;
		const askedFor = ask?.booking_key ? ahead.find((m) => m.bookingKey === ask.booking_key) : undefined;
		const sig = report.went === 'yes' && group.petition_on ? report.signatures : null;
		const flagged = sig !== null && sig > 0 && hasFlaggedSheets(report);
		const shows = ahead.length > 1 ? "Your shifts won't" : "Your shift won't";
		const way = ask ? (ask.how === 'pickup' ? 'pickup' : 'drop-off') : 'pickup or drop-off';
		const lines =
			report.went === 'no'
				? ['Thanks for telling us.', group.petition_on ? 'Keep any blank sheets for your next shift.' : null]
				: [
						// The mockup's count line; a count of 0 leaves it out (D1 fix round 1).
						sig !== null && sig > 0 ? `We have you down for ${plural(sig, 'signature', 'signatures')} from ${where}.` : null,
						sig !== null && sig > 0 ? "You'll hear from the team soon to schedule getting your signed sheets back." : null,
						ask
							? `We'll get ${ask.count} blank ${ask.count === 1 ? 'sheet' : 'sheets'} to you${askedFor ? ` before ${dayMonthWords(askedFor.shift.date, true)}` : ''}${sig !== null && sig > 0 ? ' too.' : '.'}${ahead.length ? ` ${shows} be confirmed until someone contacts you to schedule the sheet ${way}.` : sig !== null && sig > 0 ? '' : ` You'll hear from us soon to schedule ${way}.`}`
							: null,
						!wentElsewhere(report) && report.go_back ? `Your answer about ${where} helps us time the next shift there.` : null
					];
		let moreHref: string | null = null;
		let moreLabel: string | null = null;
		const nextShift = ahead[0];
		if (group.petition_on && !ask && nextShift) {
			const bookings = await scoped.select(schema.booking, eq(schema.booking.person_key, person.source_key));
			const { inHand } = await sheetsInHandSet(db, group, person.source_key, bookings, now);
			const nextKey = nextShift.bookingKey;
			moreHref = inHand.has(nextKey) ? `/v/${token}/more?shift=${encodeURIComponent(nextKey)}` : `/v/${token}#shift-${encodeURIComponent(nextKey)}`;
			moreLabel = `More sheets for ${shortDayWords(nextShift.shift.date)}`;
		}
		return {
			...base,
			step: 'thanks' as const,
			lines: lines.filter((l): l is string => !!l),
			hasSignedSheets: sig !== null && sig > 0,
			flagged,
			// 1.6 & P-9: names and opens the volunteer's next booked shift (top-up page if delivered, else their page at that shift).
			moreHref,
			moreLabel,
			places: report.places ?? '',
			saved: q.get('saved') === '1'
		};
	}

	let draft = readDraft(q, shape, places);
	const set = q.get('set');
	if (set !== null) {
		draft = applySet(draft, set);
		redirect(303, addressOf(token, booking.source_key, draft, stepOf(q.get('step'), draft, shape)));
	}
	const step = stepOf(q.get('step'), draft, shape);
	let problem: string | null = null;
	if (q.get('go') === 'next') {
		problem = problemAt(step, draft, shape);
		if (!problem) redirect(303, addressOf(token, booking.source_key, draft, nextStep(step, draft, shape)));
	}

	const at = (s: FuStep) => addressOf(token, booking.source_key, draft, s);
	const back = prevStep(step, draft, shape);
	const nextDay = ahead[0] ? dayMonthWords(ahead[0].shift.date, true) : null;
	const hidden = Object.entries(draft)
		.filter(([k, v]) => v !== null && !OWN[step].includes(k as keyof Draft))
		.map(([name, value]) => ({ name, value: String(value) }));
	return {
		...base,
		step,
		steps: stepsOf(draft, shape).map((s) => ({ key: s, words: STEP_WORDS[s] })),
		draft,
		placeChoices: places,
		hidden,
		problem,
		backHref: back ? at(back) : `/v/${token}`,
		nextDay: shape.nextShift ? nextDay : null,
		rows: step === 'check' ? answerRows(draft, shape, nextDay, at) : [],
		/** Send posts to this address: the answers ride in it, so a refusal shows Check and send again. */
		sendAction: `?/send&${at('check').split('?')[1]}`
	};
};

export const actions: Actions = {
	/** Send (spec 6): every answer at once. Incomplete answers go back to the first step missing one, with nothing written. */
	send: async (event) => {
		const q = event.url.searchParams;
		const token = event.params.token;
		const now = new Date();
		const found = await ground(token, q.get('booking'), now);
		if (!found) error(404, 'We could not find this page.');
		const { link, booking, places, shape } = found;
		const draft = readDraft(q, shape, places);
		const answers = toFollowUp(draft, shape);
		if (!answers) redirect(303, `${addressOf(token, booking.source_key, draft, gapOf(draft, shape))}&go=next`);
		const done = await sendReport(getDb(), link.group, link.person.source_key, booking.source_key, answers, now);
		if (!done.ok) return fail(400, { error: done.why });
		redirect(303, `/v/${token}/report?booking=${encodeURIComponent(booking.source_key)}`);
	},
	/** "Know a good place to petition?" under Thanks (spec 13.3, ruled): only once the report is sent. */
	places: async (event) => {
		const q = event.url.searchParams;
		const token = event.params.token;
		const found = await ground(token, q.get('booking'), new Date());
		if (!found) error(404, 'We could not find this page.');
		const { link, booking } = found;
		const [report] = await forOrg(getDb(), link.group.id).select(schema.shift_report, eq(schema.shift_report.booking_key, booking.source_key));
		if (!report?.finished_at) return fail(400, { error: 'Send your answers first.' });
		const form = await event.request.formData();
		const done = await saveReport(getDb(), link.group.id, `volunteer:${link.person.source_key}`, booking.source_key, 'places', { places: text(form.get('places')) });
		if (!done.ok) return fail(400, { error: done.why });
		redirect(303, `/v/${token}/report?booking=${encodeURIComponent(booking.source_key)}&saved=1`);
	}
};
