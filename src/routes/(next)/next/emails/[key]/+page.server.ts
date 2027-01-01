import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { member } from '../../../../../lib/server/app/guard';
import { getDb } from '../../../../../lib/server/db/client';
import { emailDetailPage } from '../../../../../lib/server/next/emails';
import { loadTestEmailState } from '../../../../../lib/server/next/testEmails';

export const load: PageServerLoad = async (event) => {
	const { member: current, org } = member(event);
	const isOrganizer = current.role === 'organizer';
	const [detail, testEmails] = await Promise.all([
		emailDetailPage(getDb(), org, event.params.key),
		isOrganizer ? loadTestEmailState(org) : Promise.resolve(null)
	]);
	if (!detail) error(404, 'Email not found');
	return { detail, isOrganizer, testEmails };
};
