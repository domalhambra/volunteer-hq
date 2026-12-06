import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../lib/server/db/client';
import { changer, flash } from '../../../../lib/server/app/guard';
import { stopMove, stopNow } from '../../../../lib/server/app/pipeline';
import { personDetail } from '../../../../lib/server/app/people';
import { firstName, isRunId, openRun, planRun, runForToken, runners } from '../../../../lib/server/app/petition';
import { formatDay, partLetters, recommendedFor, runnerChoices } from '../../../../lib/server/app/runner';
import { bookingsWithDays } from '../../../../lib/server/app/runFlags';
import { describeShiftByKey } from '../../../../lib/server/app/schedule';
import { stopsFor } from '../../../../lib/schedule/pipeline';
import { personToken } from '../../../../lib/server/app/tokens';
import { sentMarks } from '../../../../lib/server/app/outbox';
import { runnerRequest } from '../../../../lib/schedule/messages';
import { count, dateField } from '../../../../lib/server/app/forms';
import { addDays, daysBetween, shortDateWords, timeWords, todayIn, weekdayWords } from '../../../../lib/schedule/dates';
import { forOrg } from '../../../../lib/server/db/scope';
import * as schema from '../../../../lib/server/db/schema';
import { HOLDS_SPOT } from '../../../../lib/server/db/schema';
import { eq } from 'drizzle-orm';
import { safeBack } from '../../../../lib/server/safeBack';

const BACK = '/petition/sheets';

export const load: PageServerLoad = async (event) => {
	const { org } = changer(event);
	const db = getDb();
	const q = event.url.searchParams;
	const runId = q.get('run');
	if (runId) {
		// After saving: the words for the runner (screen 29).
		const found = await runForToken(db, org.id, runId);
		if (!found) error(404, 'That plan is not on the list.');
		// A run still waiting for a runner has no words to give a runner yet (PF20).
		if (!found.run.runner) redirect(303, '/petition/sheets');
		// G22: the runner message carries the runner's own link, which holds this run.
		const own = found.run.runner_key ? `${event.url.origin}/v/${await personToken(db, org.id, found.run.runner_key)}` : null;
		const runnerPerson = found.run.runner_key ? await personDetail(db, org.id, found.run.runner_key, org.time_zone) : null;
		const message = runnerRequest({
			runId,
			kind: found.run.kind,
			runner: found.run.runner,
			email: runnerPerson?.person.email ?? null,
			volunteer: found.person?.name ?? 'the volunteer',
			address: [found.person?.home_address, found.person?.unit].filter(Boolean).join(', ') || null,
			where: found.run.where_text,
			date: found.run.date,
			sheets: found.run.sheets,
			group: org.name,
			link: own
		});
		const sent = await sentMarks(db, org.id, org.time_zone);
		return { stage: 'words' as const, message, knows: found.run.runner_knows, sent: sent.get(message.about) ?? null, from: safeBack(q.get('from'), BACK) };
	}
	// `fill=` is an open run waiting for a runner (PF13): the form comes prefilled from it, and the save fills it.
	const fillId = q.get('fill');
	const open = fillId && isRunId(fillId) ? await runForToken(db, org.id, fillId) : null;
	if (fillId && (!open || open.run.runner || !openRun(open.run))) error(404, 'That plan is not on the list.');
	const kind = open ? open.run.kind : q.get('kind') === 'pickup' ? 'pickup' : 'delivery';
	const personKey = open ? open.run.person_key : (q.get('person') ?? '');
	const found = await personDetail(db, org.id, personKey, org.time_zone);
	if (!found) error(404, 'That person is not on your list.');
	const today = todayIn(org.time_zone);
	const first = firstName(found.person.name);
	const scoped = forOrg(db, org.id);
	// A delivery answers the volunteer's latest open request: how many, and when they asked.
	const request =
		kind === 'delivery'
			? (await scoped.select(schema.sheet_request, eq(schema.sheet_request.person_key, personKey)))
					.filter((r) => !r.delivered)
					.sort((a, b) => (b.date_asked ?? '').localeCompare(a.date_asked ?? ''))[0]
			: undefined;
	const sheets = open?.run.sheets ?? request?.sheets_needed ?? null;
	// The shift the run serves (G5): for a delivery the next one, the one with a drop-off answer first;
	// for a pickup the last one that has happened.
	const held = (await bookingsWithDays(db, org.id, personKey)).filter((x) => HOLDS_SPOT.includes(x.b.state));
	const plans = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.person_key, personKey));
	const planOf = (bookingKey: string) => plans.find((p) => p.booking_key === bookingKey) ?? null;
	const ahead = held.filter((x) => x.date >= today).sort((a, b) => a.date.localeCompare(b.date));
	const served =
		kind === 'delivery'
			? (ahead.find((x) => planOf(x.b.source_key)?.has === 'dropoff') ?? ahead[0] ?? null)
			: (held.filter((x) => x.date <= today).sort((a, b) => b.date.localeCompare(a.date))[0] ?? null);
	const plan = served ? planOf(served.b.source_key) : null;
	const view = served ? await describeShiftByKey(db, org.id, served.b.shift_key, org.time_zone) : null;
	const shiftDay = served?.date ?? null;
	// The day the volunteer asked for the sheets by, when it is before the shift ("so by Thursday").
	const wantBy = kind === 'delivery' && plan?.has === 'dropoff' && plan.want_by && shiftDay && plan.want_by < shiftDay ? plan.want_by : null;
	const byWords = wantBy && shiftDay ? (daysBetween(wantBy, shiftDay) < 7 ? weekdayWords(wantBy) : formatDay(wantBy)) : null;
	const askedWhen = (d: string) => {
		const ago = daysBetween(d, today);
		return ago === 0 ? 'today' : ago === 1 ? 'yesterday' : ago > 1 && ago < 7 ? `on ${weekdayWords(d)}` : `on ${shortDateWords(d)}`;
	};
	const many = sheets === null ? 'sheets' : `${sheets} ${sheets === 1 ? 'sheet' : 'sheets'}`;
	// The volunteer's own answer to the sheets question made the request (G5): "on sign-up, Mon Dec 7".
	const byVolunteer = !!request && request.source_key.startsWith('app:plan:') && !!plan?.answered_by.startsWith('volunteer:');
	// Where they answered, as the Pipeline says it (5.1): a sign-up that day, else their own link.
	const answeredDay = byVolunteer && plan ? todayIn(org.time_zone, plan.answered_at) : null;
	const atSignUp = answeredDay
		? (await scoped.select(schema.signup_answer, eq(schema.signup_answer.person_key, personKey))).some((x) => x.submitted_on === answeredDay)
		: false;
	const askedWords = request
		? byVolunteer
			? `Asked for ${many} ${atSignUp ? 'on sign-up' : 'on their own link'}${request.date_asked ? `, ${formatDay(request.date_asked)}` : ''}`
			: [`Asked for ${many}`, request.date_asked ? askedWhen(request.date_asked) : null].filter(Boolean).join(' ')
		: null;
	const shiftWords = kind === 'delivery' && shiftDay ? `Shift ${formatDay(shiftDay)}${byWords ? `, so by ${byWords}` : ''}` : null;
	const asked = askedWords ? [askedWords, shiftWords].filter(Boolean).join('. ') : null;
	// The note under "When?": the stop disc, the shift, and the day asked for.
	const stop = await stopNow(db, org, personKey);
	const stopInfo = stop ? (stopsFor(org.petition_on).find((s) => s.n === stop) ?? null) : null;
	const shift = shiftDay
		? {
				stop: stopInfo ? { n: stopInfo.n, name: stopInfo.name } : null,
				when: `${formatDay(shiftDay)}${view?.start ? `, ${timeWords(view.start, '')}` : ''}`,
				where: view?.where.name ?? null,
				by: byWords
			}
		: null;
	/** How a day stands to the shift: "2 days before · the day Rowan asked for". */
	const relation = (d: string): string | null => {
		if (!shiftDay) return null;
		if (kind === 'pickup') {
			const n = daysBetween(shiftDay, d);
			return n === 0 ? 'the day of the shift' : n === 1 ? 'the day after the shift' : n > 1 ? `${n} days after the shift` : null;
		}
		const n = daysBetween(d, shiftDay);
		const tail = wantBy ? (d === wantBy ? `the day ${first} asked for` : d > wantBy ? `later than ${first} asked` : null) : null;
		const head = n > 1 ? `${n} days before` : n === 1 ? 'the day before' : n === 0 ? 'the day of the shift' : n === -1 ? 'the day after the shift' : `${-n} days after the shift`;
		return tail ? `${head} · ${tail}` : n >= 1 ? `${head} the shift` : head;
	};
	const label = (d: string) => {
		const n = daysBetween(today, d);
		return n === 0 ? `Today, ${formatDay(d)}` : n === 1 ? `Tomorrow, ${formatDay(d)}` : formatDay(d);
	};
	const days = [...new Set([today, addDays(today, 1), addDays(today, 2), ...(open ? [open.run.date] : []), ...(wantBy && wantBy >= today ? [wantBy] : [])])].sort();
	// G18: a runner recommended for this run comes first, checked, marked.
	const recommended = open ? await recommendedFor(db, org.id, open.run.id) : [];
	const choices = await runnerChoices(db, org.id, personKey, today, recommended);
	return {
		stage: 'plan' as const,
		asked,
		sheets,
		kind,
		personKey,
		name: found.person.name ?? 'Someone',
		first,
		address: [found.person.home_address, found.person.unit].filter(Boolean).join(', '),
		dropOff: found.person.drop_off_instructions,
		runners: choices.list,
		map: choices.map,
		nearFirst: !!partLetters(found.person.home_quadrant),
		shift,
		dates: days.map((d) => ({ iso: d, label: label(d), relation: relation(d) })),
		date: open?.run.date ?? (wantBy && wantBy >= today ? wantBy : addDays(today, 1)),
		where: open?.run.where_text ?? null,
		runId: open?.run.id ?? null,
		from: safeBack(q.get('from'), BACK)
	};
};

export const actions: Actions = {
	default: async (event) => {
		const { member, org } = changer(event);
		const form = await event.request.formData();
		const kind = form.get('kind') === 'pickup' ? 'pickup' : 'delivery';
		const personKey = String(form.get('person') ?? '');
		const runnerKey = String(form.get('runner') ?? '');
		const other = String(form.get('other') ?? '').trim();
		const list = await runners(getDb(), org.id, personKey);
		const picked = list.find((r) => r.key === runnerKey);
		const runner = picked?.name ?? other;
		if (!runner) return fail(400, { error: 'Pick who goes, or write a name.' });
		const date = dateField(form.get('date'));
		if (!date) return fail(400, { error: 'Pick the day.' });
		const sheets = count(form.get('sheets'));
		const knows = form.get('how') === 'knows';
		const runId = String(form.get('runId') ?? '').trim();
		const before = personKey ? await stopNow(getDb(), org, personKey) : null;
		const done = await planRun(getDb(), org.id, member.email, {
			kind,
			personKey,
			runner,
			runnerKey: picked?.key ?? null,
			date,
			where: String(form.get('where') ?? '').trim() || null,
			sheets,
			runnerKnows: knows,
			...(runId ? { runId } : {})
		});
		if (!done) return fail(404, { error: runId ? 'That plan is not on the list.' : 'That person is not on your list.' });
		if (!done.ok) return fail(400, { error: done.why });
		flash(event.cookies, done.words, done.change, personKey ? await stopMove(getDb(), org, personKey, before) : null);
		// A job opened from another page returns there (G15, G23).
		const from = safeBack(form.get('from'), BACK);
		if (knows) redirect(303, from);
		redirect(303, `/petition/plan?run=${done.id}${from === BACK ? '' : `&from=${encodeURIComponent(from)}`}`);
	}
};
