import { error } from '@sveltejs/kit';
import type { LayoutServerLoad } from './$types';
import { member, takeFlash } from '../../lib/server/app/guard';
import { getDb } from '../../lib/server/db/client';
import { choices } from '../../lib/server/next/choices';
import { nextOpen } from '../../lib/server/next/gate';

/** The new look is a trial: a site shows it only once its switch is on (`gate.ts`). Otherwise it answers 404. */
export const load: LayoutServerLoad = async (event) => {
	if (!nextOpen()) error(404, 'Not found');
	const { org } = member(event);
	return { path: event.url.pathname, choices: await choices(getDb(), org), flash: takeFlash(event.cookies), local: import.meta.env.DEV };
};
