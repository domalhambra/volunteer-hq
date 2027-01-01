import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { landing } from '../lib/server/next/gate';

/** A signed-in organizer goes straight to the new pages once they are open. Anyone else goes to the schedule. */
export const load: PageServerLoad = async ({ locals }) => {
	if (locals.member) redirect(303, landing(locals.member.role));
	return {};
};
