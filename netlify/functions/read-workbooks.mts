import { getDb } from '../../src/lib/server/db/client';
import { runAll } from '../../src/lib/server/mirror/run';

/**
 * Reads every mirroring group's workbook. One group's failure never stops the
 * next. Each group's read is dated when it starts, and keeps the 20-second fetch
 * timeout: a scheduled function may run longer than a page request.
 */
export default async function handler(): Promise<void> {
	await runAll(getDb());
}

export const config = { schedule: '*/5 * * * *' };
