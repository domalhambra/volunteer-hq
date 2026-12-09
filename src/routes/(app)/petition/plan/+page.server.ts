import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../lib/server/db/client';
import { changer, flash } from '../../../../lib/server/app/guard';
import { stopMove, stopNow } from '../../../../lib/server/app/pipeline';
import { stopsFor } from '../../../../lib/schedule/pipeline';
import { personDetail } from '../../../../lib/server/app/people';
import { isRunId, openRun, planRun, runForToken } from '../../../../lib/server/app/petition';
import { planShift, runnerChoices } from '../../../../lib/server/app/planForm';
import { areaWords, askedDayWords, dateAgainstShift, dayChoiceWords } from '../../../../lib/schedule/planWords';
import { personToken } from '../../../../lib/server/app/tokens';
import { sentMarks } from '../../../../lib/server/app/outbox';
import { runnerRequest } from '../../../../lib/schedule/messages';
import { groupTemplates } from '../../../../lib/server/app/templates';
import { count, dateField } from '../../../../lib/server/app/forms';
import { addDays, daysBetween, shortDateWords, todayIn, weekdayWords } from '../../../../lib/schedule/dates';
import { forOrg } from '../../../../lib/server/db/scope';
import * as schema from '../../../../lib/server/db/schema';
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
		// G22: the runner message carries the runner's scheduling link, which holds this run.
		const own = found.run.runner_key ? `${event.url.origin}/v/${await personToken(db, org.id, found.run.runner_key)}` : null;
		const runnerPerson = found.run.runner_key ? await personDetail(db, org.id, found.run.runner_key, org.time_zone) : null;
		const { runner: template } = await groupTemplates(db, org.id);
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
			link: own,
			template
		});
		const sent = await sentMarks(db, org.id, org.time_zone);
		// P4: the stop before the save, so I sent it can name the move as Just save does.
		const before = /^[0-7]$/.test(q.get('before') ?? '') ? q.get('before') : null;
		return { stage: 'words' as const, message, knows: found.run.runner_knows, sent: sent.get(message.about) ?? null, from: safeBack(q.get('from'), BACK), before };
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
	// A delivery answers the volunteer's latest open request: how many, and when they asked.
	const request =
		kind === 'delivery'
			? (await forOrg(db, org.id).select(schema.sheet_request, eq(schema.sheet_request.person_key, personKey)))
					.filter((r) => !r.delivered)
					.sort((a, b) => (b.date_asked ?? '').localeCompare(a.date_asked ?? ''))[0]
			: undefined;
	const sheets = open?.run.sheets ?? request?.sheets_needed ?? null;
	const askedWhen = (d: string) => {
		const ago = daysBetween(d, today);
		return ago === 0 ? 'today' : ago === 1 ? 'yesterday' : ago > 1 && ago < 7 ? `on ${weekdayWords(d)}` : `on ${shortDateWords(d)}`;
	};
	const asked = request
		? [`Asked for ${sheets === null ? 'sheets' : `${sheets} ${sheets === 1 ? 'sheet' : 'sheets'}`}`, request.date_asked ? askedWhen(request.date_asked) : null].filter(Boolean).join(' ')
		: null;
	const first = (found.person.name ?? 'Someone').trim().split(/\s+/)[0];
	const shift = await planShift(db, org.id, personKey, kind, today);
	// The volunteer's stop, for the disc in the When? note.
	const at = shift ? await stopNow(db, org, personKey) : null;
	const stop = at === null ? null : (stopsFor(org.petition_on).find((x) => x.n === at) ?? null);
	const { runners, map } = await runnerChoices(db, org.id, personKey, today, open?.run.id ?? null);
	// The next three days, the open run's own day, and the day asked for when it is still ahead.
	const askedDay = shift?.askedBy && shift.askedBy >= today ? [shift.askedBy] : [];
	const dates = [...new Set([today, addDays(today, 1), addDays(today, 2), ...(open ? [open.run.date] : []), ...askedDay])].sort();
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
		runners: runners.map((r) => ({ ...r, area: areaWords(r) })),
		map,
		shift,
		stop: stop ? { n: stop.n, name: stop.name } : null,
		askedBy: shift?.askedBy ? askedDayWords(shift.askedBy, today) : null,
		dates: dates.map((d) => ({ date: d, words: dayChoiceWords(d, today), against: dateAgainstShift(d, shift, first) })),
		date: open?.run.date ?? addDays(today, 1),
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
		const list = (await runnerChoices(getDb(), org.id, personKey, todayIn(org.time_zone))).runners;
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
		// P4: the words page hands the stop before the save to I sent it, which names the move again.
		redirect(303, `/petition/plan?run=${done.id}&before=${before ?? 0}${from === BACK ? '' : `&from=${encodeURIComponent(from)}`}`);
	}
};
