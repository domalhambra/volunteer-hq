import type * as schema from '../db/schema';
import type { Db } from '../db/client';
import type { People, PeopleFilters, Profile } from '../../next/types';

type Group = typeof schema.org.$inferSelect;

export async function peoplePage(_db: Db, _org: Group, filters: PeopleFilters): Promise<People> {
	return { total: 0, filters, wards: [], groups: [] };
}
export async function profilePage(_db: Db, _org: Group, _key: string): Promise<Profile | null> {
	return null;
}
