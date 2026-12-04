import { getStore } from '@netlify/blobs';
import { randomUUID } from 'node:crypto';
import { isNotNull } from 'drizzle-orm';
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
 *   pending:<orgId> a fresh value each time a change is queued for the workbook
 *   cleared:<orgId> the pending value the check last found the outbox empty for.
 *                   The flag is set when the two differ. Each side writes only its
 *                   own key, so a flag set while the check clears is never lost.
 * Values are IDs and timestamps. No cell value is ever kept here.
 */
export type Keep = {
	get(key: string): Promise<string | null>;
	set(key: string, value: string): Promise<void>;
	delete(key: string): Promise<void>;
};

export type SyncedGroup = { orgId: string; workbookId: string };

/**
 * The Blobs store the check uses. Strong reads, so a flag set by a page request is seen at once.
 * Lazy: `getStore` throws when there is no Blobs environment, so each call opens the store
 * itself, and that throw is an ordinary rejection the caller already handles.
 */
export function blobKeep(): Keep {
	const store = () => getStore({ name: 'sync-watch', consistency: 'strong' });
	return {
		get: async (key) => (await store().get(key, { type: 'text' })) ?? null,
		set: async (key, value) => {
			await store().set(key, value);
		},
		delete: async (key) => {
			await store().delete(key);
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
		await (keep ?? blobKeep()).set(`pending:${orgId}`, `${new Date().toISOString()}-${randomUUID().slice(0, 8)}`);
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

/**
 * Read failures that trying again cannot fix: the sheet itself is wrong, or the
 * group no longer reads. They wait for the workbook to change, so a broken sheet
 * does not wake Neon every minute. Every other failure (timeout, google-error,
 * store-failed, not-configured, changed, crashed, any new kind) is tried again.
 */
const LASTING_KINDS = new Set(['missing-tab', 'missing-header', 'read-failed', 'not-shared', 'not-found', 'no-workbook', 'moved']);

/** Whether a read's outcome means this modified time need not be read again. */
export const settled = (r: RunResult) => r.ok || LASTING_KINDS.has(r.kind ?? '');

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

export type CheckResult = { orgId: string; did: 'nothing' | 'drive-error' | 'crashed' | 'work' };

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
			results.push({ orgId, did: 'crashed' });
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
		const raised = await keep.get(`pending:${orgId}`);
		const flag = raised && raised !== (await keep.get(`cleared:${orgId}`)) ? raised : null;
		const changed = modified !== null && modified !== seen;
		// Writes already waiting are still sent when Drive cannot answer.
		if (!changed && !flag) return modified === null ? 'drive-error' : 'nothing';

		const db = openDb();
		if (changed) {
			const run = deps.read ?? ((d, id, at) => runRead(d, id, at, options.fetch ?? fetch, options));
			const result = await run(db, orgId, now());
			// Dated by the time seen before the read, so a change during the read shows up next minute.
			if (settled(result)) await keep.set(`seen:${orgId}`, modified!);
		}
		await drainWrites(db, orgId, now(), deps.writer ?? writerFor(options), now);
		// Marks only the value seen at the start: a flag raised during this check differs, so it stays set.
		if (flag && !(await hasPendingWrites(db, orgId))) await keep.set(`cleared:${orgId}`, flag);
		return 'work';
	}
}

export type BackstopDeps = {
	keep: Keep;
	now?: () => Date;
	options?: SheetOptions;
	changedAt?: typeof workbookChangedAt;
	read?: CheckDeps['read'];
};

/**
 * The 15-minute run's read of the synced groups, taken from the database, so a
 * group missing from the Blobs list is found. Cheap when nothing changed: one
 * Drive call and one Blobs read per group. It reads when the modified time
 * differs from the last good read, and also when Blobs cannot answer or Drive
 * cannot, so a broken Blobs store or Drive API never hides a workbook edit.
 * Writes are drained by `runAll`. Logs group IDs and kinds only.
 */
export async function backstopRead(db: Db, deps: BackstopDeps): Promise<{ orgId: string; read: boolean }[]> {
	const { keep, now = () => new Date(), options = {}, changedAt = workbookChangedAt } = deps;
	const run = deps.read ?? ((d, id, at) => runRead(d, id, at, options.fetch ?? fetch, options));
	const rows = await db
		.select({ id: schema.org.id, mode: schema.org.mode, workbookId: schema.org.workbook_id })
		.from(schema.org)
		.where(isNotNull(schema.org.workbook_id));
	const out: { orgId: string; read: boolean }[] = [];
	for (const g of rows.filter((r) => writesWorkbook(r.mode))) {
		try {
			let modified: string | null = null;
			try {
				modified = await changedAt(g.workbookId!, options);
			} catch {
				// Treated as Drive not answering.
			}
			let seen: string | null | undefined;
			try {
				seen = await keep.get(`seen:${g.id}`);
			} catch {
				seen = undefined;
			}
			if (modified === null) console.error(`drive check failed: group ${g.id}`);
			if (seen === undefined) console.error(`blobs read failed: group ${g.id}`);
			if (modified !== null && seen !== undefined && modified === seen) {
				out.push({ orgId: g.id, read: false });
				continue;
			}
			const result = await run(db, g.id, now());
			out.push({ orgId: g.id, read: true });
			if (modified !== null && settled(result)) {
				try {
					await keep.set(`seen:${g.id}`, modified);
				} catch {
					console.error(`seen time not saved: group ${g.id}`);
				}
			}
		} catch {
			console.error(`backstop read crashed: group ${g.id}`);
			out.push({ orgId: g.id, read: false });
		}
	}
	return out;
}
