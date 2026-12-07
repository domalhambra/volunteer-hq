import { error } from '@sveltejs/kit';
import { inArray } from 'drizzle-orm';
import type { PageServerLoad } from './$types';
import { getDb } from '../../../../lib/server/db/client';
import * as schema from '../../../../lib/server/db/schema';
import { forOrg } from '../../../../lib/server/db/scope';
import { organizer } from '../../../../lib/server/app/guard';
import { messageFolds } from '../../../../lib/server/app/outbox';
import { offersFor } from '../../../../lib/server/app/waiting';
import { readGroup } from '../../../../lib/server/mirror/screens';
import { isStep, STEPS, togetherNames } from '../../../../lib/schedule/steps';

/**
 * One step of Messages by step (spec 5.2, mockup #step-<slug>): one email at a
 * time, the one named by `?at=<about>`, else the first still waiting. A stale
 * `at` (sent in another tab, or its booking cancelled) shows the first.
 */
export const load: PageServerLoad = async (event) => {
	const { member, org } = organizer(event);
	const slug = event.params.step;
	if (!isStep(slug)) error(404, 'There is no such step.');
	const db = getDb();
	const group = (await readGroup(db, org.id)) ?? org;
	const now = new Date();
	const [waiting, folds] = await Promise.all([offersFor(event, group, now), messageFolds(db, group, now, member.email)]);
	const step = STEPS.find((s) => s.slug === slug)!;
	const items = waiting.filter((o) => o.step === slug);
	const here = `/messages/${slug}`;
	const at = (about: string) => `${here}?at=${encodeURIComponent(about)}`;
	const found = items.findIndex((o) => o.message.about === event.url.searchParams.get('at'));
	const i = found === -1 ? 0 : found;
	const current = items[i] ?? null;

	// A person with no email gets a text instead: their phone, by person, for the card and for Show all.
	const noEmail = [...new Set(items.filter((o) => !o.message.to.length && o.message.personKey).map((o) => o.message.personKey!))];
	const people = noEmail.length ? await forOrg(db, org.id).select(schema.person, inArray(schema.person.source_key, noEmail)) : [];
	const phones: Record<string, string> = Object.fromEntries(people.filter((p) => p.phone?.trim()).map((p) => [p.source_key, p.phone!.trim()]));
	const phone = current?.message.personKey ? (phones[current.message.personKey] ?? null) : null;
	// "Or one email to Rowan and Finley together": the people with an email in this step that the place email goes
	// to, by place email. Offered only when two or more of them have an email (spec 5.2).
	const togetherNamesOf: Record<string, string> = {};
	for (const o of items) {
		const about = o.together?.about;
		if (!about || about in togetherNamesOf) continue;
		const names = items.filter((x) => x.together?.about === about && x.message.to.length).map((x) => x.message.toName ?? 'one person');
		if (names.length >= 2) togetherNamesOf[about] = togetherNames(names);
	}
	const together = current?.together ? (togetherNamesOf[current.together.about] ?? null) : null;
	// Sent, next one and Don't send this one land on the email after this one; from the last, on the one before (mockup).
	const after = items[i + 1] ?? items[i - 1];
	const nextStep = STEPS.find((s) => waiting.some((o) => o.step === s.slug)) ?? null;
	return {
		step,
		here,
		items,
		i,
		current,
		phone,
		phones,
		together,
		togetherNamesOf,
		// Skip for now is a link: nothing is saved, and the note says the email stays on the list.
		skip: items.length > 1 ? `${at(items[(i + 1) % items.length].message.about)}&skipped=1` : null,
		skipped: event.url.searchParams.get('skipped') === '1' && items.length > 1,
		back: after ? at(after.message.about) : here,
		nextStep: nextStep ? { slug: nextStep.slug, name: nextStep.name } : null,
		...folds
	};
};
