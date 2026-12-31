import type { PageServerLoad } from './$types';
import { member } from '../../../../lib/server/app/guard';
import { getDb } from '../../../../lib/server/db/client';
import { isStep } from '../../../../lib/next/steps';
import { peoplePage } from '../../../../lib/server/next/people';

export const load: PageServerLoad = async (event) => {
	const { org } = member(event);
	const q = event.url.searchParams;
	const step = q.get('step');
	const missing = q.get('missing');
	const people = await peoplePage(getDb(), org, {
		q: (q.get('q') ?? '').trim(),
		step: isStep(step) ? step : null,
		ward: q.get('ward') || null,
		missing: missing === 'phone' || missing === 'email' || missing === 'either' ? missing : null,
		stars: q.get('stars') === '1'
	});
	return { people, sub: `${people.total} people` };
};
