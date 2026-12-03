import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import type { Db } from '../../src/lib/server/db/client';
import * as schema from '../../src/lib/server/db/schema';

/** A fresh in-memory Postgres with every migration applied. */
export async function testDb(): Promise<Db> {
	const db = drizzle(new PGlite(), { schema });
	await migrate(db, { migrationsFolder: 'drizzle' });
	return db as unknown as Db;
}

/** Makes a group and returns its id. */
export async function makeOrg(db: Db, name: string): Promise<string> {
	const [row] = await db.insert(schema.org).values({ name }).returning({ id: schema.org.id });
	return row.id;
}
