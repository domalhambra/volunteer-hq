import { getDb } from '../../src/lib/server/db/client';
import { blobKeep, checkWorkbooks } from '../../src/lib/server/sync/watch';

/**
 * Every minute: for each synced group, asks Drive whether the workbook changed,
 * and opens the database only when it did or a change is waiting to be written.
 * A quiet minute never touches Neon, so it can sleep. The 15-minute run keeps the
 * list of synced groups and reads the mirror groups.
 */
export default async function handler(): Promise<void> {
	await checkWorkbooks({ keep: blobKeep(), openDb: getDb });
}

export const config = { schedule: '* * * * *' };
