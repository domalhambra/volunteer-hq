import { pingWarm } from '../../src/lib/server/warm';

/**
 * Every 5 minutes from 6 am to midnight Eastern: asks the site's `/warm` route
 * for a 204, so the first click after a quiet spell finds the app warm. Neon
 * is touched only when `KEEP_DB_WARM` is `1` (docs/decisions.md, 2026-12-13).
 */
export default async function handler(): Promise<void> {
	await pingWarm(process.env);
}

export const config = { schedule: '*/5 0-4,11-23 * * *' };
