import type { PageServerLoad } from './$types';
import { member } from '../../../../lib/server/app/guard';
import { getDb } from '../../../../lib/server/db/client';
import { isStep } from '../../../../lib/next/steps';
import { pipelinePage } from '../../../../lib/server/next/pipeline';
import { plural } from '../../../../lib/server/next/words';

export const load: PageServerLoad = async (event) => {
	const { org } = member(event);
	const asked = event.url.searchParams.get('open');
	const pipeline = await pipelinePage(getDb(), org);
	return {
		pipeline,
		openStep: isStep(asked) ? asked : null,
		sub: plural(pipeline.total, 'volunteer', 'volunteers')
	};
};
