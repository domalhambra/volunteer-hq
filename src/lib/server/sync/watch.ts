import { getStore } from '@netlify/blobs';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { writesWorkbook } from '../app/mode';
import { runRead, type RunResult } from '../mirror/run';
import { drainWrites, hasPendingWrites, writerFor, type Writer } from './outbox';
import { workbookChangedAt, type SheetOptions } from './sheets';

/**
 * The minute check keeps what it needs in Netlify Blobs, so a minute with nothing
 * to do never opens the database (Neon sleeps after 5 idle minutes):
 *   groups          the synced groups and their workbook IDs (JSON)
 *   seen:<orgId>    the workbook's Drive modifiedTime at the last good read
 *   pending:<orgId> set when a change is queued for the workbook; cleared by the
 *                   check once the outbox is empty
 * Values are IDs and timestamps. No cell value is ever kept here.
 */
export type Keep = {
	get(key: string): Promise<string | null>;
	set(key: string, value: string): Promise<void>;
	delete(key: string): Promise<void>;
};

export type SyncedGroup = { orgId: string; workbookId: string };

/** The Blobs store the check uses. Strong reads, so a flag set by a page request is seen at once. */
export function blobKeep(): Keep {
	const store = getStore({ name: 'sync-watch', consistency: 'strong' });
	return {
		get: async (key) => (await store.get(key, { type: 'text' })) ?? null,
		set: async (key, value) => {
			await store.set(key, value);
		},
		delete: async (key) => {
			await store.delete(key);
		}
	};
}

/**
 * Flags that a change was queued for the group's workbook. Never throws: outside
 * Netlify (tests, local dev) there is no Blobs store, and a lost flag is picked up
 * by the 15-minute run, which drains every synced group.
 */
export async function markPending(orgId: string, keep?: Keep): Promise<void> {
	try {
		await (keep ?? blobKeep()).set(`pending:${orgId}`, new Date().toISOString());
	} catch {
		console.error(`pending flag not set: group ${orgId}`);
	}
}

/** Replaces the list of synced groups the check watches. Called whenever the database is open anyway. */
export async function rememberSyncedGroups(db: Db, keep?: Keep): Promise<void> {
	try {
		const rows = await db
			.select({ id: schema.org.id, mode: schema.org.mode, workbookId: schema.org.workbook_id })
			.from(schema.org);
		const groups: SyncedGroup[] = rows
			.filter((g) => writesWorkbook(g.mode) && g.workbookId)
			.map((g) => ({ orgId: g.id, workbookId: g.workbookId! }));
		await (keep ?? blobKeep()).set('groups', JSON.stringify(groups));
	} catch {
		console.error('synced group list not saved');
	}
}

/** Read failures worth trying again next minute. Others wait for the workbook to change. */
const RETRY_KINDS = new Set(['google-error', 'changed', 'crashed', 'store-failed', 'not-configured']);

export type CheckDeps = {
	keep: Keep;
	/** Opens the database. Called only when a group needs a read or a drain. */
	openDb: () => Db;
	now?: () => Date;
	options?: SheetOptions;
	changedAt?: typeof workbookChangedAt;
	read?: (db: Db, orgId: string, now: Date) => Promise<RunResult>;
	writer?: Writer;
};

export type CheckResult = { orgId: string; did: 'nothing' | 'drive-error' | 'work' };

/**
 * The scheduled minute check. For each synced group: asks Drive when the workbook
 * last changed. Only when that differs from the last good read, or the group has
 * pending writes, does it open the database and read, then drain. A Drive error is
 * logged (the group only, no values) and tried again next minute. One group's
 * failure never stops the next.
 */
export async function checkWorkbooks(deps: CheckDeps): Promise<CheckResult[]> {
	const { keep, openDb, now = () => new Date(), options = {}, changedAt = workbookChangedAt } = deps;
	let groups: SyncedGroup[] = [];
	try {
		const saved = await keep.get('groups');
		groups = saved ? (JSON.parse(saved) as SyncedGroup[]) : [];
	} catch {
		console.error('synced group list not read');
		return [];
	}
	const results: CheckResult[] = [];
	for (const { orgId, workbookId } of groups) {
		try {
			results.push({ orgId, did: await checkOne(orgId, workbookId) });
		} catch {
			console.error(`check crashed: group ${orgId}`);
			results.push({ orgId, did: 'drive-error' });
		}
	}
	return results;

	async function checkOne(orgId: string, workbookId: string): Promise<CheckResult['did']> {
		let modified: string | null;
		try {
			modified = await changedAt(workbookId, options);
		} catch {
			modified = null;
		}
		if (modified === null) console.error(`drive check failed: group ${orgId}`);
		const seen = await keep.get(`seen:${orgId}`);
		const flag = await keep.get(`pending:${orgId}`);
		const changed = modified !== null && modified !== seen;
		// Writes already waiting are still sent when Drive cannot answer.
		if (!changed && !flag) return modified === null ? 'drive-error' : 'nothing';

		const db = openDb();
		if (changed) {
			const run = deps.read ?? ((d, id, at) => runRead(d, id, at, options.fetch ?? fetch, options));
			const result = await run(db, orgId, now());
			// Dated by the time seen before the read, so a change during the read shows up next minute.
			if (result.ok || !RETRY_KINDS.has(result.kind ?? '')) await keep.set(`seen:${orgId}`, modified!);
		}
		await drainWrites(db, orgId, now(), deps.writer ?? writerFor(options), now);
		if (!(await hasPendingWrites(db, orgId)) && (await keep.get(`pending:${orgId}`)) === flag) {
			if (flag) await keep.delete(`pending:${orgId}`);
		}
		return 'work';
	}
}
