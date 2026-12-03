import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../lib/server/db/client';
import { changer, flash, organizer } from '../../../../lib/server/app/guard';
import { cancelRun, finishRun, petitionState } from '../../../../lib/server/app/petition';
import { readGroup } from '../../../../lib/server/mirror/screens';
import { todayIn } from '../../../../lib/schedule/dates';

export const load: PageServerLoad = async (event) => {
	const { org } = organizer(event);
	const group = (await readGroup(getDb(), org.id)) ?? org;
	const s = await petitionState(getDb(), group, new Date());
	return {
		holders: s.holders,
		waiting: s.waiting,
		runs: s.runs.map((r) => ({ id: r.id, kind: r.kind, date: r.date, runner: r.runner, personKey: r.person_key, sheets: r.sheets, late: r.date < s.today })),
		names: Object.fromEntries([...s.holders.map((h) => [h.key, h.name]), ...s.waiting.map((w) => [w.personKey, w.name])]),
		moved: group.mode === 'moved',
		today: s.today
	};
};

export const actions: Actions = {
	done: async (event) => {
		const { member, org } = changer(event);
		const form = await event.request.formData();
		const num = (k: string) => (String(form.get(k) ?? '').trim() === '' ? null : Number(form.get(k)));
		const done = await finishRun(getDb(), org.id, member.email, String(form.get('run') ?? ''), { sheets: num('sheets'), signatures: num('signatures'), where: null }, todayIn(org.time_zone));
		if (!done) return fail(404, { error: 'That plan is not open any more.' });
		flash(event.cookies, done.words, done.change);
		redirect(303, '/petition/sheets');
	},
	drop: async (event) => {
		const { member, org } = changer(event);
		const done = await cancelRun(getDb(), org.id, member.email, String((await event.request.formData()).get('run') ?? ''));
		if (!done) return fail(404, { error: 'That plan is not open any more.' });
		flash(event.cookies, done.words, done.change);
		redirect(303, '/petition/sheets');
	}
};
