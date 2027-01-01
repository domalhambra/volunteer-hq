import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { member } from '../../../../../lib/server/app/guard';
import { getDb } from '../../../../../lib/server/db/client';
import { emailDetailPage } from '../../../../../lib/server/next/emails';

export const load: PageServerLoad = async (event) => {
	const { org } = member(event);
	const detail = await emailDetailPage(getDb(), org, event.params.key);
	if (!detail) error(404, 'Email not found');
	return { detail };
};
