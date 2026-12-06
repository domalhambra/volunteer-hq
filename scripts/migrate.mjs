// Applies the migrations in drizzle/ before the build (docs/decisions.md, "the build runs the migrations").
// Plain Node: drizzle-kit is a dev dependency and is not used here.
// Never logs the connection string or any part of it, nor a driver's message.
import { fileURLToPath } from 'node:url';
import { Pool } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-serverless';
import { migrate } from 'drizzle-orm/neon-serverless/migrator';
import { backfillLine, backfillPickupLinks } from './backfillPickupLinks.mjs';

/**
 * @param {Record<string, string | undefined>} env
 * @returns {string | undefined}
 * The direct connection when set (Neon advises it for a schema change), else the app's. */
export function urlOf(env) {
	return env.DATABASE_URL_DIRECT || env.DATABASE_URL || undefined;
}

/**
 * @param {Record<string, string | undefined>} env
 * @returns {'run' | 'skip' | 'fail'}
 * 'run' on a production deploy, or elsewhere only with MIGRATE=1; 'fail' for a
 * production deploy with no URL; 'skip' otherwise. A deploy preview never
 * changes the production schema, even with a URL set.
 */
export function decide(env) {
	const url = urlOf(env);
	if (env.NETLIFY === 'true') {
		if (env.CONTEXT !== 'production') return 'skip';
		return url ? 'run' : 'fail';
	}
	return env.MIGRATE === '1' && url ? 'run' : 'skip';
}

/**
 * The kind of an error, for the log: its code, else its name. Never its message.
 * @param {unknown} error
 */
function errorKind(error) {
	const { code, name } = /** @type {{ code?: unknown, name?: unknown }} */ (error ?? {});
	if (typeof code === 'string' && code) return code;
	if (typeof name === 'string' && name) return name;
	return 'unknown';
}

/** @param {Record<string, string | undefined>} env */
function skipReason(env) {
	if (env.NETLIFY === 'true') return `${env.CONTEXT || 'unknown'} context, only production migrates`;
	if (env.MIGRATE !== '1') return 'set MIGRATE=1 to run them here';
	return 'DATABASE_URL is not set';
}

/** @param {import('@neondatabase/serverless').Pool} pool */
async function countApplied(pool) {
	const { rows } = await pool.query(`select to_regclass('drizzle.__drizzle_migrations') as t`);
	if (!rows[0]?.t) return 0;
	const counted = await pool.query('select count(*)::int as n from drizzle.__drizzle_migrations');
	return counted.rows[0].n;
}

/** @param {Record<string, string | undefined>} env */
async function main(env) {
	const decision = decide(env);
	if (decision === 'fail') {
		console.error('migrations: DATABASE_URL is not set for a production deploy');
		return 1;
	}
	if (decision === 'skip') {
		console.log(`migrations: skipped (${skipReason(env)})`);
		return 0;
	}
	const pool = new Pool({ connectionString: urlOf(env) });
	pool.on('error', () => {});
	try {
		const before = await countApplied(pool);
		await migrate(drizzle(pool), { migrationsFolder: 'drizzle' });
		const after = await countApplied(pool);
		console.log(`migrations: ${after - before} applied, ${before} already there`);
		// Data backfills that are safe to run on every build (no-ops once done).
		console.log(backfillLine(await backfillPickupLinks((text) => pool.query(text))));
		return 0;
	} catch (error) {
		console.error(`migrations: failed (${errorKind(error)})`);
		return 1;
	} finally {
		await pool.end().catch(() => {});
	}
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	process.exit(await main(process.env));
}
