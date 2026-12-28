import { and, eq, isNotNull } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';

export type ImportRun = typeof schema.import_run.$inferSelect;

/**
 * The group's newest good reads, newest first. A group keeps a week of runs, up
 * to about 2,000, and each carries every header of the workbook: never select
 * them all to find the newest. Doing so on every read used up Neon's monthly
 * transfer (2026-12-27).
 */
export async function latestGoodRuns(db: Db, orgId: string, limit: number): Promise<ImportRun[]> {
	const r = schema.import_run;
	return forOrg(db, orgId).newest(r, r.started_at, limit, eq(r.ok, true));
}

/** The group's newest good read, or undefined before the first one. */
export async function latestGoodRun(db: Db, orgId: string): Promise<ImportRun | undefined> {
	return (await latestGoodRuns(db, orgId, 1))[0];
}

/** The newest good read that stored its counts. */
export async function latestCountedRun(db: Db, orgId: string): Promise<ImportRun | undefined> {
	const r = schema.import_run;
	return (await forOrg(db, orgId).newest(r, r.started_at, 1, and(eq(r.ok, true), isNotNull(r.counts))))[0];
}
