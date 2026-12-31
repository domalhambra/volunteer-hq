import { error } from '@sveltejs/kit';
import type { LayoutServerLoad } from './$types';
import { member } from '../../lib/server/app/guard';

/** The new look is a trial: it opens in the local preview and nowhere else. A build answers 404. */
export const load: LayoutServerLoad = async (event) => {
	if (!import.meta.env.DEV) error(404, 'Not found');
	member(event);
	return { path: event.url.pathname };
};
