import { and, eq, getTableColumns, type SQL } from 'drizzle-orm';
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
	insert<T extends OrgTable>(
		table: T,
		values: Omit<T['$inferInsert'], 'org_id'>
	): Promise<T['$inferSelect'][]>;
	update<T extends OrgTable>(
		table: T,
		set: Partial<Omit<T['$inferInsert'], 'org_id' | 'id'>>,
		where?: SQL
	): Promise<void>;
	delete<T extends OrgTable>(table: T, where?: SQL): Promise<void>;
}

/**
 * The only way to query a group's rows. Every call adds org_id to the filter or
 * the values, so one group never reads or changes another group's rows.
 */
export function forOrg(db: Db, orgId: string): OrgDb {
	return {
		select(table, where) {
			const col = orgColumn(table);
			return db.select().from(table as PgTable).where(and(eq(col, orgId), where)) as never;
		},
		insert(table, values) {
			orgColumn(table);
			return db
				.insert(table)
				.values({ ...values, org_id: orgId } as never)
				.returning() as never;
		},
		update(table, set, where) {
			const col = orgColumn(table);
			return db
				.update(table)
				.set(set as never)
				.where(and(eq(col, orgId), where)) as unknown as Promise<void>;
		},
		delete(table, where) {
			const col = orgColumn(table);
			return db.delete(table).where(and(eq(col, orgId), where)) as unknown as Promise<void>;
		}
	};
}
