import { error, redirect, type Actions } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { SAVES, type SaveName, type Saved } from '../../../../lib/next/saves';
import { answerer, flash } from '../../../../lib/server/app/guard';
import { getDb } from '../../../../lib/server/db/client';
import { now } from '../../../../lib/server/next/clock';
import { nextOpen, refusal } from '../../../../lib/server/next/gate';
import { notTaken } from '../../../../lib/server/next/notTaken';
import { RUNS } from '../../../../lib/server/next/saves';

export const load: PageServerLoad = () => redirect(303, '/next');

/** Only a page of the new look, so a form can never send anyone elsewhere. */
const backTo = (raw: FormDataEntryValue | null) => {
	const s = typeof raw === 'string' ? raw : '';
	return /^\/next(?:[/?#]|$)/.test(s) && !s.includes('\\') ? s : '/next';
};

async function run(name: SaveName, event: Parameters<Actions[string]>[0]) {
	if (!nextOpen()) error(404, 'Not found');
	const { member, org } = answerer(event);
	const form = await event.request.formData();
	const back = backTo(form.get('back'));
	const no = refusal(SAVES[name].emails);
	const save = RUNS[name];
	const since = now();
	let done: Saved = no
		? { ok: false, why: no }
		: save
			? await save({ db: getDb(), org, by: member.email, now: now() }, form)
			: { ok: false, why: 'Not saved. This button does not save yet.' };
	if (done.ok) {
		const why = await notTaken(getDb(), org.id, since);
		if (why) done = { ok: false, why };
	}
	// A form sent with JavaScript stays where it is and says the words itself.
	if (event.request.headers.get('x-sveltekit-action') === 'true') return done;
	flash(event.cookies, done.ok ? done.words : done.why, done.ok ? done.change : undefined);
	const bookAfter = name === 'addPerson' && form.get('then') === 'book';
	redirect(
		303,
		done.ok && done.person
			? `/next/people/${encodeURIComponent(done.person)}${bookAfter ? '/book' : ''}`
			: back
	);
}

export const actions: Actions = Object.fromEntries(
	(Object.keys(SAVES) as SaveName[]).map((name) => [name, (event) => run(name, event)])
);
