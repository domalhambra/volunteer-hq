import type { PageServerLoad } from './$types';
import { organizer } from '../../../lib/server/app/guard';

export const load: PageServerLoad = async (event) => {
	organizer(event);
	return {};
};
