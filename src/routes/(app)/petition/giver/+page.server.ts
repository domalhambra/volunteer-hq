import { error, fail, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../lib/server/db/client';
import * as schema from '../../../../lib/server/db/schema';
import { forOrg } from '../../../../lib/server/db/scope';
import { answerer, flash } from '../../../../lib/server/app/guard';
import { confirmOwn, markAssigned, planFor, type Giver } from '../../../../lib/server/app/sheetPlan';
import { firstName, runners } from '../../../../lib/server/app/petition';
import { members } from '../../../../lib/server/app/settings';
import { appEdits } from '../../../../lib/server/app/mode';
import { count, dateField } from '../../../../lib/server/app/forms';
import { safeBack } from '../../../../lib/server/safeBack';
import { readGroup } from '../../../../lib/server/mirror/screens';
import { stopMove, stopNow } from '../../../../lib/server/app/pipeline';
import { weekdayWords } from '../../../../lib/schedule/dates';

const BACK = '/petition/sheets';

/**
 * The job page that names who gets a volunteer the sheets (G8): "Choose who
 * hands Jules the sheets", and in a synced group "Sheets are assigned" and
 * "Sheets are ready for Jules". A runner is offered only in a synced group,
 * which has no runs; a moved group names a runner through a planned run.
 */
export const load: PageServerLoad = async (event) => {
	const { org } = answerer(event);
	const db = getDb();
	const group = (await readGroup(db, org.id)) ?? org;
	const q = event.url.searchParams;
	const bookingKey = q.get('booking') ?? '';
	const plan = bookingKey ? await planFor(db, org.id, bookingKey) : null;
	if (!plan) error(404, 'That shift has no sheets answer yet.');
	const scoped = forOrg(db, org.id);
	const [[person], [shift]] = await Promise.all([
		scoped.select(schema.person, eq(schema.person.source_key, plan.person_key)),
		scoped.select(schema.shift, eq(schema.shift.source_key, plan.shift_key))
	]);
	const first = firstName(person?.name);
	const moved = appEdits(group.mode);
	const title =
		plan.has === 'pickup' ? (moved ? `Choose who hands ${first} the sheets` : `Sheets are ready for ${first}`) : moved ? `Choose who hands ${first} the sheets` : 'Sheets are assigned';
	const team = await members(db, org.id);
	return {
		title,
		first,
		name: person?.name ?? 'Someone',
		booking: bookingKey,
		from: safeBack(q.get('from'), BACK),
		when: shift ? weekdayWords(shift.date) : null,
		pickupAt: plan.pickup_at,
		deliverTo: plan.deliver_to,
		// A runner only for a synced drop-off; a pickup is set aside at a drop spot or by a member (5.4).
		runners: moved || plan.has === 'pickup' ? [] : await runners(db, org.id, plan.person_key),
		spots: group.drop_spots.map((s) => s.name),
		members: team.map((m) => ({ email: m.email, name: m.name?.trim() || m.email.split('@')[0] })),
		day: plan.giver_day ?? plan.want_by ?? shift?.date ?? null
	};
};

/** "runner:<key>", "spot:<name>", "member:<email>" as the giver it names. */
function giverFrom(raw: string, day: string | null): Giver | null {
	const at = raw.indexOf(':');
	if (at < 1) return null;
	const kind = raw.slice(0, at);
	if (kind !== 'runner' && kind !== 'spot' && kind !== 'member') return null;
	return { kind, who: raw.slice(at + 1), day };
}

/** Named only: SvelteKit refuses a page that mixes `default` with named actions (B4). */
export const actions: Actions = {
	/** The form on this page: who gets the volunteer the sheets, and which day. */
	assign: async (event) => {
		const { member, org } = answerer(event);
		const form = await event.request.formData();
		const booking = String(form.get('booking') ?? '');
		const day = dateField(form.get('day'));
		const giver = giverFrom(String(form.get('giver') ?? ''), day);
		if (!giver) return fail(400, { error: 'Choose who gets them the sheets.' });
		// A pickup is set aside at a drop spot or by a member, never brought by a runner (5.4).
		if (giver.kind === 'runner' && (await planFor(getDb(), org.id, booking))?.has === 'pickup') return fail(400, { error: 'Choose a drop spot or a member.' });
		const done = await markAssigned(getDb(), org.id, member.email, booking, giver);
		if (!done.ok) return fail(400, { error: done.why });
		flash(event.cookies, done.words, done.change);
		redirect(303, safeBack(form.get('from'), BACK));
	},
	/** "Yes, Avery has 20" and "Yes, Quinn prints their own" (5.4): the volunteer's own sheets, on the record. */
	own: async (event) => {
		const { member, org } = answerer(event);
		const form = await event.request.formData();
		const back = safeBack(form.get('from') ?? form.get('back'), BACK);
		const n = count(form.get('count'));
		const person = String(form.get('person') ?? '');
		const before = person ? await stopNow(getDb(), org, person) : null;
		const done = await confirmOwn(getDb(), org.id, member.email, person, n);
		// The key posts from a list, so a refusal goes back there with its words.
		if (!done.ok) flash(event.cookies, done.why);
		// W7: the one press names where the person went, as every other save does.
		else flash(event.cookies, done.words, done.change, person ? await stopMove(getDb(), org, person, before) : null);
		redirect(303, back);
	}
};
