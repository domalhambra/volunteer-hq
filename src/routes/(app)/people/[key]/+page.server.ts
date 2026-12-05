import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../lib/server/db/client';
import { changer, flash, linker, organizer } from '../../../../lib/server/app/guard';
import { AREAS, GOOD_TO_KNOW, personDetail } from '../../../../lib/server/app/people';
import {
	addNote,
	CONTACT_KINDS,
	logContact,
	PERSON_FIELDS,
	setFollowUp,
	setLabel,
	updatePerson,
	type ContactKind,
	type PersonField
} from '../../../../lib/server/app/personEdit';
import { personToken, replacePersonToken } from '../../../../lib/server/app/tokens';
import { addDays, daysBetween, shortDateWords, todayIn } from '../../../../lib/schedule/dates';
import { spotsFor } from '../../../../lib/server/app/refill';
import { appEdits, canChange } from '../../../../lib/server/app/mode';
import { gaveWithGap } from '../../../../lib/server/app/petition';


export const load: PageServerLoad = async (event) => {
	const { org, member } = organizer(event);
	const key = event.params.key;
	const found = await personDetail(getDb(), org.id, key, org.time_zone, member.email);
	if (!found) error(404, 'That person is not on your list.');
	const today = todayIn(org.time_zone);
	const spots = await spotsFor(getDb(), org.id, key, today, org.time_zone);
	const last = [found.person.last_contact, ...found.contacts.map((c) => todayIn(org.time_zone, c.at))]
		.filter((d): d is string => !!d)
		.sort()
		.pop();
	const moved = appEdits(org.mode);
	// A person's own link: synced or moved, never mirror (no volunteer pages there).
	const links = canChange(org.mode);
	return {
		...found,
		key,
		today,
		lastWords: last
			? `You last talked on ${shortDateWords(last)}, ${daysBetween(last, today)} ${daysBetween(last, today) === 1 ? 'day' : 'days'} ago.`
			: 'No contact written down yet.',
		moved,
		canAnswer: canChange(org.mode),
		spots,
		links,
		petitionOn: org.petition_on,
		// S2: a handoff given with a gap in the record shows that gap in red.
		gaveWithGap: org.petition_on ? await gaveWithGap(getDb(), org.id, key) : null,
		fields: Object.entries(PERSON_FIELDS).map(([k, label]) => ({
			key: k,
			label,
			value: (found.person as Record<string, unknown>)[k] as string | null
		})),
		editing: event.url.searchParams.get('edit') === '1' && moved,
		goodToKnow: GOOD_TO_KNOW,
		areas: AREAS,
		link: links && found.link ? `${event.url.origin}/v/${found.link}` : null,
		contactKinds: Object.entries(CONTACT_KINDS).slice(0, 4)
	};
};

const back = (key: string) => `/people/${encodeURIComponent(key)}`;

async function done(
	event: Parameters<Actions[string]>[0],
	result: { words: string; change?: string; error?: boolean } | null
) {
	if (!result) return fail(404, { error: 'That person is not on your list.' });
	if (result.error) return fail(400, { error: result.words });
	flash(event.cookies, result.words, result.change);
	redirect(303, back(event.params.key!));
}

export const actions: Actions = {
	contact: async (event) => {
		const { member, org } = changer(event);
		const kind = String((await event.request.formData()).get('kind') ?? '') as ContactKind;
		if (!(kind in CONTACT_KINDS)) return fail(400, { error: 'Pick what happened.' });
		return done(event, await logContact(getDb(), org.id, member.email, event.params.key!, kind));
	},
	followup: async (event) => {
		const { member, org } = changer(event);
		const form = await event.request.formData();
		const today = todayIn(org.time_zone);
		const when = String(form.get('when') ?? '');
		const picked = String(form.get('date') ?? '');
		const due =
			when === 'tomorrow'
				? addDays(today, 1)
				: when === '3'
					? addDays(today, 3)
					: when === 'week'
						? addDays(today, 7)
						: when === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(picked)
							? picked
							: null;
		if (when === 'date' && !due) return fail(400, { error: 'Pick a date.' });
		const text = String(form.get('text') ?? '');
		return done(event, await setFollowUp(getDb(), org.id, member.email, event.params.key!, due, text));
	},
	note: async (event) => {
		const { member, org } = changer(event);
		const text = String((await event.request.formData()).get('text') ?? '');
		if (!text.trim()) return fail(400, { error: 'Write the note first.' });
		return done(event, await addNote(getDb(), org.id, member.email, event.params.key!, text));
	},
	label: async (event) => {
		const { member, org } = changer(event);
		const form = await event.request.formData();
		const kind = String(form.get('kind') ?? '') as 'good-to-know' | 'group' | 'area';
		if (!['good-to-know', 'group', 'area'].includes(kind)) return fail(400, { error: 'Pick a label.' });
		const id = String(form.get('id') ?? '') || undefined;
		const name = String(form.get('name') ?? '') || undefined;
		const on = form.get('on') === '1';
		return done(event, await setLabel(getDb(), org.id, member.email, event.params.key!, { id, kind, name }, on));
	},
	edit: async (event) => {
		const { member, org } = changer(event);
		const form = await event.request.formData();
		const fields: Partial<Record<PersonField, string>> = {};
		for (const k of Object.keys(PERSON_FIELDS) as PersonField[]) {
			if (form.has(k)) fields[k] = String(form.get(k));
		}
		return done(event, await updatePerson(getDb(), org.id, member.email, event.params.key!, fields));
	},
	runner: async (event) => {
		const { member, org } = changer(event);
		const on = (await event.request.formData()).get('on') === '1';
		return done(event, await updatePerson(getDb(), org.id, member.email, event.params.key!, { can_run_sheets: on }));
	},
	archive: async (event) => {
		const { member, org } = changer(event);
		const result = await updatePerson(getDb(), org.id, member.email, event.params.key!, { archived: true });
		if (!result) return fail(404, { error: 'That person is not on your list.' });
		flash(event.cookies, result.words, result.change);
		redirect(303, '/people');
	},
	link: async (event) => {
		const { org } = linker(event);
		await personToken(getDb(), org.id, event.params.key!);
		redirect(303, `${back(event.params.key!)}#link`);
	},
	newlink: async (event) => {
		const { org } = linker(event);
		await replacePersonToken(getDb(), org.id, event.params.key!);
		flash(event.cookies, 'The old link is turned off. Send the new one.');
		redirect(303, `${back(event.params.key!)}#link`);
	}
};
