import type { PageServerLoad } from './$types';
import { member } from '../../../../../lib/server/app/guard';

export const load: PageServerLoad = async (event) => {
	member(event);
	return {};
};
