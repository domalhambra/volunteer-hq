import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { member } from '../../../../../lib/server/app/guard';
import { getDb } from '../../../../../lib/server/db/client';
import { profilePage } from '../../../../../lib/server/next/people';
import { loadProfileEdit } from '../../../../../lib/server/next/profileEdit';

export const load: PageServerLoad = async (event) => {
	const { org } = member(event);
	const db = getDb();
	const [profile, edit] = await Promise.all([
		profilePage(db, org, event.params.key),
		loadProfileEdit(db, org, event.params.key)
	]);
	if (!profile) error(404, 'Nobody with that address is on record.');
	return { profile, edit };
};
