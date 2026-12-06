import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../lib/server/db/client';
import { fromRunnerLink, linkProblem } from '../../../../lib/server/app/volunteer';
import { cancelRun, finishRun, runForToken } from '../../../../lib/server/app/petition';
import { dateWords, todayIn } from '../../../../lib/schedule/dates';

async function load_(token: string) {
	const found = await fromRunnerLink(getDb(), token);
	if (!found) return null;
	const run = await runForToken(getDb(), found.group.id, found.runId);
	// A run with no runner has nobody a runner link could belong to (PF20).
	return run && run.run.runner ? { ...found, ...run, runner: run.run.runner } : null;
}

/** Opening the link changes nothing (Review Focus 4). */
export const load: PageServerLoad = async (event) => {
	const found = await load_(event.params.token);
	if (!found) return await linkProblem(getDb(), event.params.token);
	return {
		group: found.group.name,
		kind: found.run.kind,
		first: (found.person?.name ?? 'the volunteer').split(' ')[0],
		address: [found.person?.home_address, found.person?.unit].filter(Boolean).join(', ') || null,
		dropOff: found.person?.drop_off_instructions ?? null,
		where: found.run.where_text,
		date: dateWords(found.run.date),
		sheets: found.run.sheets,
		done: !!found.run.done_at,
		said: event.url.searchParams.get('said')
	};
};

export const actions: Actions = {
	done: async (event) => {
		const found = await load_(event.params.token);
		if (!found) return fail(404, { error: 'This link is not working.' });
		const form = await event.request.formData();
		const num = (k: string) => (String(form.get(k) ?? '').trim() === '' ? null : Number(form.get(k)));
		await finishRun(getDb(), found.group.id, `runner:${found.runner}`, found.run.id, { sheets: num('sheets'), signatures: num('signatures'), where: null }, todayIn(found.group.time_zone));
		redirect(303, `/r/${event.params.token}?said=done`);
	},
	cannot: async (event) => {
		const found = await load_(event.params.token);
		if (!found) return fail(404, { error: 'This link is not working.' });
		await cancelRun(getDb(), found.group.id, `runner:${found.runner}`, found.run.id);
		redirect(303, `/r/${event.params.token}?said=cannot`);
	}
};
