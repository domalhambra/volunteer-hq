import { getDb } from '../../src/lib/server/db/client';
import { runAll } from '../../src/lib/server/mirror/run';
import { upkeep } from '../../src/lib/server/app/settings';

/**
 * Reads every mirroring group's workbook, then does the upkeep for groups that moved over. One group's failure never stops the
 * next. Each group's read is dated when it starts, and keeps the 20-second fetch
 * timeout: a scheduled function may run longer than a page request.
 */
export default async function handler(): Promise<void> {
	await runAll(getDb());
	// Groups that moved over: keep shifts 28 days ahead, and lapse pencil-ins whose shift started.
	await upkeep(getDb());
}

// Every 15 minutes from 6 am to midnight Eastern (11:00 to 04:59 UTC in winter).
// Neon suspends the database after 5 minutes idle; a read every 5 minutes kept it
// awake all day and night. Check the workbook now still reads at once.
export const config = { schedule: '*/15 0-4,11-23 * * *' };
