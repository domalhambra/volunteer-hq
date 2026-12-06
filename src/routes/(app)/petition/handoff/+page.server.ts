import { fail, redirect } from '@sveltejs/kit';
import { safeBack } from '../../../../lib/server/safeBack';
import type { Actions, PageServerLoad, RequestEvent } from './$types';
import { getDb } from '../../../../lib/server/db/client';
import { changer, flash } from '../../../../lib/server/app/guard';
import { stopMove, stopNow } from '../../../../lib/server/app/pipeline';
import { HANDOFF_KINDS, handoffSentence, logHandoff, petitionState, type HandoffKind } from '../../../../lib/server/app/petition';
import { peopleList } from '../../../../lib/server/app/people';
import { dateField } from '../../../../lib/server/app/forms';
import { phoneWords, todayIn } from '../../../../lib/schedule/dates';

/** One person in the picker. `label` is what the list shows and the form posts: the name, told apart when two share it. */
type Pickable = { key: string; name: string; label: string };

/** What the form holds, so a page that answers with an error or a review keeps every field. */
export type HandoffValues = {
	personKey: string;
	person: string;
	name: string | null;
	holds: string | null;
	what: string;
	date: string;
	other: string;
	sheets: string;
	signatures: string;
	where: string;
};

/** Names for the picker. Two people with one name are told apart by their email or phone, else by a number. */
async function pickable(event: RequestEvent): Promise<Pickable[]> {
	const { org } = changer(event);
	const rows = await peopleList(getDb(), org.id, org.time_zone, todayIn(org.time_zone));
	const count = new Map<string, number>();
	for (const p of rows) count.set(p.name.toLowerCase(), (count.get(p.name.toLowerCase()) ?? 0) + 1);
	const used = new Set<string>();
	return rows.map((p) => {
		let label = p.name;
		if ((count.get(p.name.toLowerCase()) ?? 0) > 1) {
			const tell = p.email ?? (p.phone ? phoneWords(p.phone) : null);
			label = tell ? `${p.name} (${tell})` : p.name;
			for (let n = 2; used.has(label.toLowerCase()); n++) label = `${p.name} (${n})`;
		}
		used.add(label.toLowerCase());
		return { key: p.key, name: p.name, label };
	});
}

/** The posted name, or the key a resolved person carries, to one person. A name two people share does not resolve. */
function resolve(list: Pickable[], label: string, key: string): Pickable | null {
	const byKey = key ? list.find((p) => p.key === key) : undefined;
	if (byKey) return byKey;
	const v = label.trim().toLowerCase();
	if (!v) return null;
	const byLabel = list.find((p) => p.label.toLowerCase() === v);
	if (byLabel) return byLabel;
	const named = list.filter((p) => p.name.toLowerCase() === v);
	return named.length === 1 ? named[0] : null;
}

/** How many sheets a person has out now. */
async function sheetsOut(event: RequestEvent, key: string) {
	const { org } = changer(event);
	const s = await petitionState(getDb(), org, new Date());
	return s.holders.find((x) => x.key === key)?.sheetsOut ?? 0;
}

/** "Has 6 sheets out, about 70 signatures": what the person holds now. */
async function holds(event: RequestEvent, key: string) {
	const { org } = changer(event);
	const s = await petitionState(getDb(), org, new Date());
	const h = s.holders.find((x) => x.key === key);
	if (!h) return 'Has no sheets out';
	const sheets = `Has ${h.sheetsOut} ${h.sheetsOut === 1 ? 'sheet' : 'sheets'} out`;
	return h.estimate !== null ? `${sheets}, about ${h.estimate} ${h.estimate === 1 ? 'signature' : 'signatures'}` : sheets;
}

const blank = (today: string): HandoffValues => ({ personKey: '', person: '', name: null, holds: null, what: '', date: today, other: '', sheets: '', signatures: '', where: '' });

/** Reads the form into values, with the person resolved when the name matches. */
async function read(event: RequestEvent, form: FormData) {
	const { org } = changer(event);
	const list = await pickable(event);
	const str = (k: string) => String(form.get(k) ?? '').trim();
	const chosen = resolve(list, str('person'), str('personKey'));
	const values: HandoffValues = {
		...blank(todayIn(org.time_zone)),
		personKey: chosen?.key ?? '',
		person: chosen?.label ?? str('person'),
		name: chosen?.name ?? null,
		holds: chosen ? await holds(event, chosen.key) : null,
		what: str('what'),
		date: str('date'),
		other: str('other'),
		sheets: str('sheets'),
		signatures: str('signatures'),
		where: str('where')
	};
	return { values, chosen };
}

/** The runner's kinds carry a runner's key that only a run writes (C3), so they are not logged by hand. */
const RUNNER_ONLY: readonly string[] = ['with-runner', 'own-from-stock'];
const loggable = (kind: string) => Object.hasOwn(HANDOFF_KINDS, kind) && !RUNNER_ONLY.includes(kind);

/** The handoff from the values, or the words for what is missing. */
function check(values: HandoffValues, chosen: Pickable | null, list: Pickable[], out: number) {
	const num = (v: string) => (v === '' || !Number.isFinite(Number(v)) ? null : Math.max(0, Math.round(Number(v))));
	if (!chosen) return { error: values.person ? 'No one by that name. Pick a name from the list.' : 'Pick whose sheets these are.' } as const;
	if (!loggable(values.what)) return { error: 'Pick what happened.' } as const;
	const date = dateField(values.date);
	if (!date) return { error: 'Pick the date.' } as const;
	// A pass names the person who now holds the sheets, from the list, in the Handed by or to field.
	let to: Pickable | null = null;
	const sheets = num(values.sheets);
	if (values.what === 'passed-on') {
		to = resolve(list, values.other, '');
		if (!to) return { error: values.other ? 'No one by that name to pass them to. Pick a name from the list.' : 'Say who the sheets were passed to.' } as const;
		if (to.key === chosen.key) return { error: 'Pick someone other than the person who held them.' } as const;
		if (!sheets) return { error: 'Say how many sheets were passed.' } as const;
		// A pass cannot move more sheets than the giver has out.
		if (sheets > out) return { error: `${chosen.name} has ${out} ${out === 1 ? 'sheet' : 'sheets'}. Pass ${out} or fewer.` } as const;
	}
	return {
		handoff: {
			to: to?.key,
			person: chosen.key,
			name: chosen.name,
			kind: values.what as HandoffKind,
			date,
			other: to?.name ?? values.other,
			sheets,
			signatures: num(values.signatures),
			where: values.where || null
		}
	} as const;
}

export const load: PageServerLoad = async (event) => {
	const { org } = changer(event);
	const list = await pickable(event);
	// A link from a row's More menu names the kind too; anything else is ignored.
	const kind = event.url.searchParams.get('kind') ?? '';
	const what = loggable(kind) ? kind : '';
	// A link from Who has sheets names the person by key.
	const asked = event.url.searchParams.get('person') ?? '';
	const chosen = resolve(list, asked, asked);
	// "A different number" from a person's page names the count the volunteer gave.
	const guess = event.url.searchParams.get('sheets') ?? '';
	return {
		names: list.map((p) => p.label),
		start: {
			...blank(todayIn(org.time_zone)),
			personKey: chosen?.key ?? '',
			person: chosen?.label ?? '',
			name: chosen?.name ?? null,
			holds: chosen ? await holds(event, chosen.key) : null,
			what,
			sheets: /^\d{1,6}$/.test(guess) ? guess : ''
		} satisfies HandoffValues,
		/** A job opened from another page returns there (G23). */
		from: safeBack(event.url.searchParams.get('from'), '/petition/sheets'),
		kinds: Object.entries(HANDOFF_KINDS).filter(([value]) => loggable(value)).map(([value, words]) => ({ value, words }))
	};
};

export const actions: Actions = {
	review: async (event) => {
		const { values, chosen } = await read(event, await event.request.formData());
		const r = check(values, chosen, await pickable(event), chosen ? await sheetsOut(event, chosen.key) : 0);
		if ('error' in r) return fail(400, { error: r.error, values });
		return { values, review: { sentence: handoffSentence(r.handoff) } };
	},
	/** Back to the form with every field kept; "Change person" also clears who. */
	edit: async (event) => {
		const form = await event.request.formData();
		const { values } = await read(event, form);
		if (form.get('change') === 'person') return { values: { ...values, personKey: '', person: '', name: null, holds: null } };
		return { values };
	},
	save: async (event) => {
		const { member, org } = changer(event);
		const posted = await event.request.formData();
		const { values, chosen } = await read(event, posted);
		const r = check(values, chosen, await pickable(event), chosen ? await sheetsOut(event, chosen.key) : 0);
		if ('error' in r) return fail(400, { error: r.error, values });
		const h = r.handoff;
		const before = h.person ? await stopNow(getDb(), org, h.person) : null;
		const done = await logHandoff(getDb(), org.id, member.email, {
			personKey: h.person,
			date: h.date,
			kind: h.kind,
			other: h.other,
			sheets: h.sheets,
			signatures: h.signatures,
			where: h.where,
			toKey: h.to
		});
		if (!done) return fail(400, { error: 'Pick whose sheets these are.', values });
		flash(event.cookies, done.words, done.change, h.person ? await stopMove(getDb(), org, h.person, before) : null);
		redirect(303, safeBack(posted.get('from'), '/petition/sheets'));
	}
};
