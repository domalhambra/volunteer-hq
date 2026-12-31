import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { member } from '../../../../lib/server/app/guard';
import { getDb } from '../../../../lib/server/db/client';
import { nextOpen } from '../../../../lib/server/next/gate';
import { asPickerData } from '../../../../lib/server/next/as';

export const load: PageServerLoad = async (event) => {
	if (!nextOpen()) error(404, 'Not found');
	const { org } = member(event);
	const query = event.url.searchParams.get('q') ?? '';
	const from = event.url.searchParams.get('from');
	const picker = await asPickerData(getDb(), org, { query, from });
	return { picker };
};
