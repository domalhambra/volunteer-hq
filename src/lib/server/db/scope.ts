import { and, desc, eq, getTableColumns, type SQL } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import type { Db } from './client';

type OrgTable = PgTable & { org_id: PgColumn };

function orgColumn(table: PgTable): PgColumn {
	const col = (getTableColumns(table) as Record<string, PgColumn>).org_id;
	if (!col) throw new Error('forOrg needs a table with an org_id column');
	return col;
}

export interface OrgDb {
	select<T extends OrgTable>(table: T, where?: SQL): Promise<T['$inferSelect'][]>;
	/** The `limit` rows with the highest `by`, highest first. The database picks them, so only they are sent. */
	newest<T extends OrgTable>(table: T, by: PgColumn, limit: number, where?: SQL): Promise<T['$inferSelect'][]>;
	insert<T extends OrgTable>(
		table: T,
		values: Omit<T['$inferInsert'], 'org_id'>
	): Promise<T['$inferSelect'][]>;
	update<T extends OrgTable>(
		table: T,
		set: Partial<Omit<T['$inferInsert'], 'org_id' | 'id'>>,
		where?: SQL
	): Promise<void>;
	/** An update that answers the rows it changed, for a conditional take (one caller wins). */
	updateReturning<T extends OrgTable>(
		table: T,
		set: Partial<Omit<T['$inferInsert'], 'org_id' | 'id'>>,
		where?: SQL
	): Promise<T['$inferSelect'][]>;
	delete<T extends OrgTable>(table: T, where?: SQL): Promise<void>;
}

/**
 * The only way to query a group's rows. Every call adds org_id to the filter or
 * the values, so one group never reads or changes another group's rows.
 */
export function forOrg(db: Db, orgId: string): OrgDb {
	return {
		async select(table, where) {
			const col = orgColumn(table);
			const rows = await db
				.select()
				.from(table as PgTable)
				.where(and(eq(col, orgId), where));
			return rows as never;
		},
		async newest(table, by, limit, where) {
			const col = orgColumn(table);
			const rows = await db
				.select()
				.from(table as PgTable)
				.where(and(eq(col, orgId), where))
				.orderBy(desc(by))
				.limit(limit);
			return rows as never;
		},
		async insert(table, values) {
			orgColumn(table);
			const rows = await db
				.insert(table)
				.values({ ...values, org_id: orgId } as never)
				.returning();
			return rows as never;
		},
		async update(table, set, where) {
			const col = orgColumn(table);
			// The types forbid these keys, but a widened object would pass the types.
			if ('org_id' in set || 'id' in set) {
				throw new Error('a scoped update cannot change org_id or id');
			}
			await db
				.update(table)
				.set(set as never)
				.where(and(eq(col, orgId), where));
		},
		async updateReturning(table, set, where) {
			const col = orgColumn(table);
			if ('org_id' in set || 'id' in set) {
				throw new Error('a scoped update cannot change org_id or id');
			}
			const rows = await db
				.update(table)
				.set(set as never)
				.where(and(eq(col, orgId), where))
				.returning();
			return rows as never;
		},
		async delete(table, where) {
			const col = orgColumn(table);
			await db.delete(table).where(and(eq(col, orgId), where));
		}
	};
}
