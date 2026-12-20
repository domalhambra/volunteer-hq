import { getDb } from '../../src/lib/server/db/client';
import { runAll } from '../../src/lib/server/mirror/run';
import { readOnlyWhenUsed, usedRecently } from '../../src/lib/server/sync/used';
import { backstopRead, blobKeep, rememberSyncedGroups } from '../../src/lib/server/sync/watch';
import { upkeep } from '../../src/lib/server/app/settings';

/**
 * Reads every mirroring group's workbook (a synced group is read by the minute check), then does the upkeep for groups that moved over. One group's failure never stops the
 * next. Each group's read is dated when it starts, and keeps the 20-second fetch
 * timeout: a scheduled function may run longer than a page request.
 */
export default async function handler(): Promise<void> {
	if (readOnlyWhenUsed() && !(await usedRecently(blobKeep()))) {
		console.log('read skipped: site not used');
		return;
	}
	// Synced groups: read when Drive says the workbook changed, or when Blobs or Drive cannot say.
	try {
		await backstopRead(getDb(), { keep: blobKeep() });
	} catch {
		console.error('backstop read failed');
	}
	await runAll(getDb());
	// Groups that moved over: keep shifts 28 days ahead, and lapse pencil-ins whose shift started.
	await upkeep(getDb());
	// Tell the minute check which groups are synced, so it needs no database to know.
	await rememberSyncedGroups(getDb());
}

// Every 15 minutes, 11:00 to 04:59 UTC. That is 6 am to midnight Eastern in winter and
// 7 am to 1 am in summer.
// Neon suspends the database after 5 minutes idle; a read every 5 minutes kept it
// awake all day and night. Check the workbook now still reads at once.
export const config = { schedule: '*/15 0-4,11-23 * * *' };
