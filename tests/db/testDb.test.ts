import { PGlite } from '@electric-sql/pglite';
import { type SQL, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { describe, expect, onTestFinished, test } from 'vitest';
import type { Db } from '../../src/lib/server/db/client';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { makeOrg, testDb } from '../helpers/db';

const COLUMNS_SQL = sql`
	select
		table_schema,
		table_name,
		ordinal_position,
		column_name,
		data_type,
		udt_name,
		is_nullable,
		column_default
	from information_schema.columns
	where table_schema not in ('pg_catalog', 'information_schema')
	order by table_schema, table_name, ordinal_position
`;

const MIGRATIONS_SQL = sql`
	select id, hash, created_at
	from drizzle.__drizzle_migrations
	order by id
`;

async function queryRows(db: Db, query: SQL): Promise<Record<string, unknown>[]> {
	const result = (await db.execute(query)) as { rows: Record<string, unknown>[] };
	return result.rows;
}

describe('testDb snapshot helper', () => {
	test('matches a database migrated from scratch in schema and migrations', async () => {
		const fromSnapshot = await testDb();

		const scratchClient = new PGlite();
		onTestFinished(() => scratchClient.close());
		const fromScratch = drizzle(scratchClient, { schema });
		await migrate(fromScratch, { migrationsFolder: 'drizzle' });

		const snapshotColumns = await queryRows(fromSnapshot, COLUMNS_SQL);
		const scratchColumns = (await fromScratch.execute(COLUMNS_SQL)).rows;
		expect(snapshotColumns.length).toBeGreaterThan(0);
		expect(snapshotColumns).toEqual(scratchColumns);

		const snapshotMigrations = await queryRows(fromSnapshot, MIGRATIONS_SQL);
		const scratchMigrations = (await fromScratch.execute(MIGRATIONS_SQL)).rows;
		expect(snapshotMigrations.length).toBeGreaterThan(0);
		expect(snapshotMigrations).toEqual(scratchMigrations);
	});

	test('gives each call an isolated database', async () => {
		const [first, second] = await Promise.all([testDb(), testDb()]);

		const orgId = await makeOrg(first, 'Made Up Group');
		await forOrg(first, orgId).insert(schema.person, {
			name: 'Made Up Volunteer',
			source_key: 'k1',
			source_row: 2
		});

		expect(await first.select().from(schema.org)).toHaveLength(1);
		expect(await first.select().from(schema.person)).toHaveLength(1);
		expect(await second.select().from(schema.org)).toEqual([]);
		expect(await second.select().from(schema.person)).toEqual([]);
	});
});
