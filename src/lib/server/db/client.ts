import { Pool } from '@neondatabase/serverless';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { drizzle } from 'drizzle-orm/neon-serverless';
import * as schema from './schema';

/** One type for production (Neon) and tests (PGlite). */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

/** An idle connection is closed after this long, before Neon or the network drops it. */
const IDLE_MS = 5_000;

let db: Db | undefined;

/**
 * The kind of a pool error, for the log: its Postgres or network code, else its
 * name. Never its message: a driver message can hold a query's values.
 */
export function poolErrorKind(error: unknown): string {
	const { code, name } = (error ?? {}) as { code?: unknown; name?: unknown };
	if (typeof code === 'string' && code) return code;
	if (typeof name === 'string' && name) return name;
	return 'unknown';
}

/**
 * The pool, with a listener for errors on idle connections. Without one, a
 * connection Neon closes while idle is re-emitted on the pool as an 'error'
 * event with no listener, which crashes the function.
 */
export function makePool(url: string): Pool {
	const pool = new Pool({ connectionString: url, idleTimeoutMillis: IDLE_MS });
	pool.on('error', (error: unknown) => {
		console.error(`database pool error: ${poolErrorKind(error)}`);
	});
	return pool;
}

/** Sets the database: used only by the local preview (`src/lib/server/dev.ts`). */
export function setDb(next: Db) {
	db = next;
}

/** Creates the pool on first use, never at import time. */
export function getDb(): Db {
	if (!db) {
		const url = process.env.DATABASE_URL;
		if (!url) throw new Error('DATABASE_URL is not set');
		db = drizzle(makePool(url), { schema });
	}
	return db;
}
