import { getDb } from '../../src/lib/server/db/client';
import { runAll } from '../../src/lib/server/mirror/run';

/** Reads every mirroring group's workbook. One group's failure never stops the next. */
export default async function handler(): Promise<void> {
	await runAll(getDb(), new Date());
}

export const config = { schedule: '*/5 * * * *' };
