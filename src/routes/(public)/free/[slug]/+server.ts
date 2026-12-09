import { error, redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getDb } from '../../../../lib/server/db/client';
import { fromPersonLink, groupForJoin } from '../../../../lib/server/app/volunteer';

/**
 * The old "When are you free" page, retired by the pipeline restructure
 * (2026-12-08): each volunteer keeps their usual days on their Volunteer
 * Scheduling Page instead. An old address still goes somewhere useful: a
 * visitor who came from their scheduling link (`?from=<token>`) to My usual
 * days there, anyone else to the sign-up link.
 */
export const GET: RequestHandler = async (event) => {
	const db = getDb();
	const group = await groupForJoin(db, event.params.slug);
	if (!group) error(404, 'This page is not open.');
	const from = event.url.searchParams.get('from');
	const known = from ? await fromPersonLink(db, from) : null;
	if (known && known.group.id === group.id) redirect(303, `/v/${encodeURIComponent(from!)}#usual-days`);
	redirect(303, `/join/${encodeURIComponent(event.params.slug)}`);
};
