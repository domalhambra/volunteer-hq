import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

/** A signed-in member goes straight to the schedule, which opens on tomorrow. */
export const load: PageServerLoad = async ({ locals }) => {
	if (locals.member) redirect(303, '/schedule');
	return {};
};
