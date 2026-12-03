import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad, RequestEvent } from './$types';
import { getDb } from '../../../../lib/server/db/client';
import { changer, flash } from '../../../../lib/server/app/guard';
import { HANDOFF_KINDS, handoffSentence, logHandoff, petitionState, type HandoffKind } from '../../../../lib/server/app/petition';
import { peopleList } from '../../../../lib/server/app/people';
import { dateField } from '../../../../lib/server/app/forms';
import { todayIn } from '../../../../lib/schedule/dates';

type Picked = { key: string; name: string };

/** The picker posts a key. A typed full name that matches one person also counts. */
function pick(people: Picked[], raw: string): Picked | null {
	const v = raw.trim();
	const byKey = people.find((p) => p.key === v);
	if (byKey) return byKey;
	const named = people.filter((p) => p.name.toLowerCase() === v.toLowerCase());
	return named.length === 1 ? named[0] : null;
}

/** "Has 6 sheets out, about 70 signatures": what the chosen person holds now. */
async function holds(event: RequestEvent, key: string) {
	const { org } = changer(event);
	const s = await petitionState(getDb(), org, new Date());
	const h = s.holders.find((x) => x.key === key);
	if (!h) return 'Has no sheets out';
	const sheets = `Has ${h.sheetsOut} ${h.sheetsOut === 1 ? 'sheet' : 'sheets'} out`;
	return h.estimate !== null ? `${sheets}, about ${h.estimate} ${h.estimate === 1 ? 'signature' : 'signatures'}` : sheets;
}

async function people(event: RequestEvent) {
	const { org } = changer(event);
	return (await peopleList(getDb(), org.id, todayIn(org.time_zone))).map((p) => ({ key: p.key, name: p.name }));
}

/** Reads the form. Returns the handoff, or the words for what is missing. */
async function read(event: RequestEvent) {
	const form = await event.request.formData();
	const list = await people(event);
	const chosen = pick(list, String(form.get('person') ?? ''));
	const rawKind = String(form.get('what') ?? '');
	const kind: HandoffKind =
		rawKind in HANDOFF_KINDS
			? (rawKind as HandoffKind)
			: ((Object.entries(HANDOFF_KINDS).find(([, w]) => w === rawKind)?.[0] as HandoffKind | undefined) ?? 'dropped-off');
	const num = (k: string) => {
		const v = String(form.get(k) ?? '').trim();
		return v === '' || !Number.isFinite(Number(v)) ? null : Math.max(0, Math.round(Number(v)));
	};
	const date = dateField(form.get('date'));
	if (!chosen) return { error: 'Pick whose sheets these are.' } as const;
	if (!date) return { error: 'Pick the date.' } as const;
	return {
		handoff: {
			person: chosen.key,
			name: chosen.name,
			kind,
			date,
			other: String(form.get('other') ?? '').trim(),
			sheets: num('sheets'),
			signatures: num('signatures'),
			where: String(form.get('where') ?? '').trim() || null
		}
	} as const;
}

export const load: PageServerLoad = async (event) => {
	const { org } = changer(event);
	const list = await people(event);
	const chosen = pick(list, event.url.searchParams.get('person') ?? '');
	return {
		today: todayIn(org.time_zone),
		people: list,
		person: chosen?.key ?? '',
		name: chosen?.name ?? null,
		holds: chosen ? await holds(event, chosen.key) : null,
		kinds: Object.entries(HANDOFF_KINDS).map(([value, words]) => ({ value, words }))
	};
};

export const actions: Actions = {
	review: async (event) => {
		changer(event);
		const r = await read(event);
		if ('error' in r) return fail(400, { error: r.error });
		const h = r.handoff;
		return {
			review: {
				...h,
				holds: await holds(event, h.person),
				sentence: handoffSentence(h)
			}
		};
	},
	default: async (event) => {
		const { member, org } = changer(event);
		const r = await read(event);
		if ('error' in r) return fail(400, { error: r.error });
		const h = r.handoff;
		const done = await logHandoff(getDb(), org.id, member.email, {
			personKey: h.person,
			date: h.date,
			kind: h.kind,
			other: h.other,
			sheets: h.sheets,
			signatures: h.signatures,
			where: h.where
		});
		if (!done) return fail(400, { error: 'Pick whose sheets these are.' });
		flash(event.cookies, done.words, done.change);
		redirect(303, '/petition/sheets');
	}
};
