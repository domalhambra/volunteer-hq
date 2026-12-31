import type * as schema from '../db/schema';
import type { Db } from '../db/client';
import type { StepId, Today } from '../../next/types';

type Group = typeof schema.org.$inferSelect;

export async function todayPage(_db: Db, _org: Group, step: StepId | null): Promise<Today> {
	return { day: '', step, sections: [], others: null, totals: [] };
}
