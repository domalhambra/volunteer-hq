import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { member } from '../../../../../../lib/server/app/guard';
import { getDb } from '../../../../../../lib/server/db/client';
import { nextOpen } from '../../../../../../lib/server/next/gate';
import { shiftsForPerson } from '../../../../../../lib/server/next/openShifts';

export const load: PageServerLoad = async (event) => {
	if (!nextOpen()) error(404, 'Not found');
	const { org } = member(event);
	const shifts = await shiftsForPerson(getDb(), org, event.params.key);
	if (!shifts) error(404, 'Nobody with that address is on record.');
	const rawWard = event.url.searchParams.get('ward')?.trim() ?? '';
	const ward = /^[1-8]$/.test(rawWard) ? rawWard : '';
	const answered = event.url.searchParams.get('hasSheets');
	const hasSheets: '0' | '1' | null = answered === '1' || answered === '0' ? answered : null;
	return { shifts, ward, hasSheets };
};
