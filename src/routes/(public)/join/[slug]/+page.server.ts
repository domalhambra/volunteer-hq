import { error, fail, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../lib/server/db/client';
import * as schema from '../../../../lib/server/db/schema';
import { forOrg } from '../../../../lib/server/db/scope';
import { findByPhoneOrEmail, groupForJoin } from '../../../../lib/server/app/volunteer';
import { isHeld } from '../../../../lib/server/app/personEdit';
import { livePersonToken, personToken } from '../../../../lib/server/app/tokens';
import { appEdits } from '../../../../lib/server/app/mode';
import { inGroup } from '../../../../lib/server/app/history';
import { flush } from '../../../../lib/server/app/book';
import { queueNewLink } from '../../../../lib/server/sync/personLinks';
import { groupContact } from '../../../../lib/schedule/contact';

type Group = typeof schema.org.$inferSelect;

/**
 * Where "Open the Onboarding form" goes: the group's Onboarding form, or for a moved group
 * with none, its own sign-up form (`/join/<slug>/new`, spec 13.6). Null: ask the organizer.
 */
const setupLink = (group: Group, slug: string) => group.setup_form_url ?? (appEdits(group.mode) ? `/join/${slug}/new` : null);

/**
 * The sign-up link (spec 5): it only finds the person. It never books and never
 * creates a person, in any mode. A found, reviewed person goes to their
 * scheduling link; a held one sees the pending words; anyone else is sent to the Onboarding form.
 */
export const load: PageServerLoad = async (event) => {
	const group = await groupForJoin(getDb(), event.params.slug);
	if (!group) error(404, 'This sign-up page is not open.');
	return {
		group: group.name,
		slug: event.params.slug,
		setupUrl: setupLink(group, event.params.slug),
		petition: group.petition_on,
		contact: groupContact(group)
	};
};

export const actions: Actions = {
	default: async (event) => {
		const db = getDb();
		const group = await groupForJoin(db, event.params.slug);
		if (!group) return fail(404, { screen: 'find' as const, error: 'This sign-up page is not open.', who: '' });
		const form = await event.request.formData();
		const who = String(form.get('who') ?? '').trim().slice(0, 200);
		// A field people never see. A form that fills it is a robot: the find step again, and nothing looked up.
		if (String(form.get('website') ?? '')) return { screen: 'find' as const, who: '' };
		// Try again (a field of the one action: SvelteKit does not mix a default action with named ones): the find step,
		// with what was typed back in the field. It looks nothing up, and the value never goes in the address.
		if (form.has('retry')) return { screen: 'find' as const, who };
		if (!who) return fail(400, { screen: 'find' as const, error: 'Type your phone number or email.', who });
		const first = String(form.get('first') ?? '').trim().slice(0, 80);
		const full = String(form.get('full') ?? '').trim().slice(0, 160);
		const found = await findByPhoneOrEmail(db, group.id, who, { first, full });
		// One phone or email, several people: ask for a first name, then first and last, then stop. What was typed comes back in a hidden field, never the address.
		if (found && 'shared' in found) return { screen: 'shared' as const, who, by: found.shared, ask: found.ask, tried: !!first };
		const [person] = found ? await forOrg(db, group.id).select(schema.person, eq(schema.person.source_key, found.personKey)) : [];
		// What was typed comes back only to the person who typed it, never into a log or the address.
		if (!person) return fail(400, { screen: 'notfound' as const, who, setupUrl: setupLink(group, event.params.slug) });
		if (isHeld(person)) return { screen: 'pending' as const };
		// Their existing scheduling link, or one made the way the app makes them (`personToken`, untracked like every link).
		// Book-first (2026-12-08): anyone on People books there; the Onboarding form gates sheets only.
		// Under the group's lock, so two finds at once make one link.
		const { token, minted } = await inGroup(db, group.id, async (t) => {
			const had = await livePersonToken(t, group.id, person.source_key);
			if (had) return { token: had, minted: false };
			return { token: await personToken(t, group.id, person.source_key), minted: true };
		});
		if (minted) {
			try {
				if (await queueNewLink(db, group, person.source_key, event.url.origin)) {
					await flush(db, group.id, new Date());
				}
			} catch {
				console.error(`link queue failed: group ${group.id}`);
			}
		}
		redirect(303, `/v/${token}?first=1`);
	}
};
