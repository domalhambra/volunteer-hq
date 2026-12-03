import type { Db } from '../db/client';
import type * as schema from '../db/schema';
import type { NeedItem } from '../../schedule/needs';

type Group = typeof schema.org.$inferSelect;

/** The petition add-on's needs-you items. Filled in with the petition screens. */
export async function petitionNeeds(_db: Db, _group: Group, _now: Date): Promise<NeedItem[]> {
	return [];
}
