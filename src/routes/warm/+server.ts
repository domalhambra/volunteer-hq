import { sql } from 'drizzle-orm';
import type { RequestHandler } from './$types';
import { getDb, poolErrorKind } from '../../lib/server/db/client';
// Imported for their load only: the keep-warm ping then leaves the function
// instance warm with the code a booking runs (see docs/decisions.md, 2026-12-13).
import '../../lib/server/app/book';
import '../../lib/server/sync/sheets';

const HEADERS = { 'cache-control': 'no-store', 'x-robots-tag': 'noindex' };

/**
 * The keep-warm ping's target (`netlify/functions/keep-warm.mts`). Answers 204
 * with no body. Opens the database only when `KEEP_DB_WARM` is exactly `1`,
 * so Neon can sleep otherwise. A database error still answers 204 and logs
 * only its kind, never its message (a driver message can hold the address).
 */
export const GET: RequestHandler = async () => {
	if (process.env.KEEP_DB_WARM === '1') {
		try {
			await getDb().execute(sql`select 1`);
		} catch (error) {
			console.error(`warm: database ${poolErrorKind(error)}`);
		}
	}
	return new Response(null, { status: 204, headers: HEADERS });
};
