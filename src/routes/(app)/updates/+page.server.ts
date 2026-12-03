import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

// Temporary: the Updates page is built in a later task. Until then the menu's
// Updates link goes to the page that holds the same list today.
export const load: PageServerLoad = () => {
	redirect(307, '/changes');
};
