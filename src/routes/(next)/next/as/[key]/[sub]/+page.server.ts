import { error, type Actions } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { member } from '../../../../../../lib/server/app/guard';
import { getDb } from '../../../../../../lib/server/db/client';
import { nextOpen } from '../../../../../../lib/server/next/gate';
import { asVolunteerSubPreview, isPreviewSub } from '../../../../../../lib/server/next/as';

export const load: PageServerLoad = async (event) => {
	if (!nextOpen()) error(404, 'Not found');
	const { org } = member(event);
	const sub = event.params.sub;
	if (!isPreviewSub(sub)) error(404, 'Not found');
	const preview = await asVolunteerSubPreview(
		getDb(),
		org,
		event.params.key,
		sub,
		event.url,
		event.url.searchParams.get('from')
	);
	if (!preview) error(404, 'That volunteer screen is not open for this person.');
	return { preview };
};

const blocked = async (event: Parameters<Actions[string]>[0]) => {
	if (!nextOpen()) error(404, 'Not found');
	member(event);
	return {
		previewNotice: 'Nothing was saved. You are in the look-only volunteer preview.',
		error: 'Nothing was saved. You are in the look-only volunteer preview.',
		errors: { form: 'Nothing was saved. You are in the look-only volunteer preview.' }
	};
};

export const actions: Actions = {
	preview: blocked,
	cancel: blocked,
	putback: blocked,
	why: blocked,
	have: blocked,
	need: blocked,
	send: blocked,
	places: blocked
};
