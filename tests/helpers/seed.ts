import { eq } from 'drizzle-orm';
import type { Db } from '../../src/lib/server/db/client';
import * as schema from '../../src/lib/server/db/schema';
import { applyRead } from '../../src/lib/server/mirror/store';
import { readWorkbook } from '../../src/lib/workbook/read';
import type { Workbook } from '../../src/lib/workbook/shape';
import { makeWorkbook } from '../fixtures/workbook';
import { makeOrg } from './db';

/** The made-up workbook's Thursday, 2025-12-04, and the evening before it in New York. */
export const THU = '2025-12-04';
export const WED_EVENING = new Date('2025-12-03T23:00:00Z');

/** A group in New York that has read the made-up workbook. */
export async function seededGroup(db: Db, wb: Workbook = makeWorkbook(), name = 'Made-up Group') {
	const orgId = await makeOrg(db, name);
	await db
		.update(schema.org)
		.set({ time_zone: 'America/New_York', workbook_id: 'made-up-sheet' })
		.where(eq(schema.org.id, orgId));
	const result = readWorkbook(wb);
	if (!result.ok) throw new Error('the made-up workbook did not read');
	await applyRead(db, orgId, result, new Date('2025-12-01T12:00:00Z'));
	return orgId;
}
