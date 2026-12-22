import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../lib/server/db/client';
import { answerer, changer, flash } from '../../../lib/server/app/guard';
import { buddyOffer } from '../../../lib/server/app/buddy';
import { peopleList, personDetail } from '../../../lib/server/app/people';
import { placesList } from '../../../lib/server/app/places';
import { describeShiftByKey, shiftsBetween } from '../../../lib/server/app/schedule';
import { spotsFor } from '../../../lib/server/app/refill';
import { answer, movePerson, placePerson, type Answer } from '../../../lib/server/app/book';
import { appEdits, writesWorkbook } from '../../../lib/server/app/mode';
import { addDays, todayIn, zonedInstant } from '../../../lib/schedule/dates';
import { priorityOfSpot, priorityRank, type PriorityKind } from '../../../lib/schedule/priorities';
import { loadPrioritySource } from '../../../lib/server/app/priorities';
import { safeBack } from '../../../lib/server/safeBack';
import { stopMove, stopNow } from '../../../lib/server/app/pipeline';

export const load: PageServerLoad = async (event) => {
	// Placing works in synced and moved groups; moving someone is moved only.
	const { org } = event.url.searchParams.get('move') ? changer(event) : answerer(event);
	const db = getDb();
	const q = event.url.searchParams;
	const today = todayIn(org.time_zone);
	const personKey = q.get('person') ?? '';
	const placeKey = q.get('place') ?? '';
	const shiftKey = q.get('shift') ?? '';
	const moving = q.get('move') ?? '';
	const person = personKey ? await personDetail(db, org.id, personKey, org.time_zone) : null;
	const fixedShift = shiftKey ? await describeShiftByKey(db, org.id, shiftKey, org.time_zone) : null;

	let people: { key: string; name: string; line: string }[] = [];
	if (!person) {
		const find = (q.get('q') ?? '').trim().toLowerCase();
		const all = await peopleList(db, org.id, org.time_zone, today);
		people = all
			.filter((p) => !find || p.name.toLowerCase().includes(find))
			.slice(0, find ? 50 : 30)
			.map((p) => ({ key: p.key, name: p.name, line: [p.usualDaysLine, p.area].filter(Boolean).join(' · ') }));
	}
	let places: { key: string; name: string; line: string }[] = [];
	if (person && !fixedShift && !placeKey) {
		const find = (q.get('wq') ?? '').trim().toLowerCase();
		places = (await placesList(db, org.id, today, org.time_zone))
			.filter((p) => !find || p.name.toLowerCase().includes(find))
			.map((p) => ({
				key: p.key,
				name: p.name,
				line: `${p.pattern}${p.next ? ` · next: ${p.next.open ? `${p.next.open} open` : 'full'}` : ''}`
			}));
	}
	// Open spots in the next 4 weeks that suit the person, best fit first.
	const fits = person && !fixedShift ? await spotsFor(db, org.id, personKey, today, org.time_zone, { days: 28, limit: 1000 }) : [];
	const fitOf = new Map(fits.map((f) => [f.shiftKey, f]));
	const prioritySource = person && placeKey && !fixedShift ? await loadPrioritySource(db, org.id) : null;
	let shifts: (Omit<Awaited<ReturnType<typeof shiftsBetween>>[number], 'priority'> & { priority: PriorityKind })[] = [];
	if (person && placeKey && !fixedShift) {
		const now = new Date();
		shifts = (await shiftsBetween(db, org.id, today, addDays(today, 28), { seesPrivate: true }, org.time_zone, now))
			.filter((s) => s.where.key === placeKey && zonedInstant(s.date, s.start, org.time_zone) > now)
			.map((s) => ({ ...s, priority: prioritySource ? priorityOfSpot(prioritySource, s.where.name, s.priority) : null }));
		// By fit: a spot that suits the person first, then ★ before ◆, then the soonest.
		shifts.sort(
			(a, b) =>
				(fitOf.get(b.key)?.score ?? 0) - (fitOf.get(a.key)?.score ?? 0) ||
				priorityRank(a.priority) - priorityRank(b.priority) ||
				a.date.localeCompare(b.date) ||
				a.start.localeCompare(b.start)
		);
	}
	const labels = person ? person.labels.filter((l) => l.on && l.kind === 'good-to-know').map((l) => l.name) : [];
	const fitLimit = Math.max(20, fits.filter((f) => f.priority !== null).length);
	return {
		/** A job opened from another page returns there (G23). */
		from: safeBack(q.get('from'), ''),
		person: person
			? { key: personKey, name: person.person.name ?? 'This person', usual: [person.person.usual_days, person.person.usual_times].filter(Boolean).join(', '), labels }
			: null,
		people,
		places,
		placeKey,
		placeName: shifts[0]?.where.name ?? (placeKey ? (await placesList(db, org.id, today, org.time_zone)).find((p) => p.key === placeKey)?.name ?? '' : ''),
		shifts: shifts.map((s) => ({ ...s, reasons: fitOf.get(s.key)?.reasons ?? [] })),
		fits: person && !placeKey ? fits.slice(0, fitLimit) : [],
		fixedShift,
		moving,
		moved: appEdits(org.mode),
		today,
		q: q.get('q') ?? '',
		wq: q.get('wq') ?? ''
	};
};

/** Answers a synced group may give; the rest (remove, put back, +1) are moved only. */
const ANSWERS: Answer[] = ['yes', 'no', 'confirm', 'cancel'];

async function answerAction(event: Parameters<Actions[string]>[0], action: Answer) {
	const { member, org } = ANSWERS.includes(action) ? answerer(event) : changer(event);
	const form = await event.request.formData();
	const done = await answer(getDb(), org.id, org.time_zone, String(form.get('booking') ?? ''), action, {
		by: member.email,
		as: 'organizer'
	});
	if (!done.ok) {
		flash(event.cookies, done.why);
	} else {
		flash(event.cookies, done.words, done.change);
	}
	redirect(303, safeBack(form.get('back'), '/schedule'));
}

export const actions: Actions = {
	book: async (event) => {
		const form = await event.request.formData();
		const moving = String(form.get('move') ?? '');
		// Moving someone and bringing +1 are moved only; placing works in synced too.
		const { member, org } = moving || form.get('plusone') === '1' ? changer(event) : answerer(event);
		const personKey = String(form.get('person') ?? '');
		const shiftKey = String(form.get('shift') ?? '');
		if (!shiftKey) return fail(400, { error: 'Pick when.' });
		// Where the person stood before, so the toast can name the move (Task 15).
		const before = personKey ? await stopNow(getDb(), org, personKey) : null;
		const done = moving
			? await movePerson(getDb(), org.id, org.time_zone, moving, shiftKey, member.email)
			: await placePerson(getDb(), org.id, org.time_zone, {
					personKey,
					shiftKey,
					pencil: form.get('how') === 'pencil',
					plusOne: form.get('plusone') === '1',
					source: 'organizer',
					by: member.email
				});
		if (!done.ok) return fail(400, { error: done.why });
		const shift = await describeShiftByKey(getDb(), org.id, done.shiftKey, org.time_zone);
		const next = personKey ? await stopMove(getDb(), org, personKey, before) : null;
		const to = safeBack(form.get('from'), `/schedule?day=${shift?.date ?? ''}`);
		// Requested buddy: offer the buddy the same shift (Dennis, Dec 6, item 4).
		const buddy = personKey && !moving ? await buddyOffer(getDb(), org, personKey, done.shiftKey, to) : null;
		const messageNote = form.get('how') === 'pencil' || writesWorkbook(org.mode) ? '' : ' Write the "You\'re booked" message from Messages.';
		flash(event.cookies, `${done.words}${messageNote}`, done.change, next, buddy);
		redirect(303, to);
	},
	yes: (event) => answerAction(event, 'yes'),
	no: (event) => answerAction(event, 'no'),
	confirm: (event) => answerAction(event, 'confirm'),
	cancel: (event) => answerAction(event, 'cancel'),
	remove: (event) => answerAction(event, 'remove'),
	putback: (event) => answerAction(event, 'putback'),
	plusone: (event) => answerAction(event, 'plusone'),
	noplusone: (event) => answerAction(event, 'noplusone')
};
