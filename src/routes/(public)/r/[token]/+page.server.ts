import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { getDb } from '../../../../lib/server/db/client';
import { fromRunnerLink, linkProblem } from '../../../../lib/server/app/volunteer';
import { runForToken } from '../../../../lib/server/app/petition';
import { livePersonToken } from '../../../../lib/server/app/tokens';

/**
 * The old per-run link (G22): it goes to the runner's scheduling link, which holds the
 * same run, for the runner the link was issued to while they still have the
 * run. A revoked or unknown token, a run with no runner's key, or a run given
 * to someone else, a finished run, or a person with no live scheduling link keeps `linkProblem`. The page has no actions: nothing here marks or deletes a run.
 */
export const load: PageServerLoad = async (event) => {
	const db = getDb();
	const found = await fromRunnerLink(db, event.params.token);
	const run = found ? await runForToken(db, found.group.id, found.runId) : null;
	// Only the runner the link was issued to, and only while they still have the run (C1).
	// A finished run's link stops, and it never makes a scheduling link: one the organizer turned off stays off.
	const runnerKey = run?.run.runner_key ?? null;
	if (!found || !runnerKey || found.issuedTo !== runnerKey || run?.run.done_at) return await linkProblem(db, event.params.token);
	const own = await livePersonToken(db, found.group.id, found.issuedTo);
	if (!own) return await linkProblem(db, event.params.token);
	redirect(303, `/v/${own}`);
};
