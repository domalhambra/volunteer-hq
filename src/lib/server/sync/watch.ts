import { getStore } from '@netlify/blobs';
import { randomUUID } from 'node:crypto';
import { isNotNull } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { writesWorkbook } from '../app/mode';
import { dropCachedToken, tokenFor } from '../mirror/fetch';
import { runRead, type RunResult } from '../mirror/run';
import { parseReadError } from '../../words';
import { drainWrites, hasPendingWrites, writerFor, type Writer } from './outbox';
import { CHANGE_CHECK_SCOPES, workbookChangedAt, type SheetOptions } from './sheets';
import { markUsed, readOnlyWhenUsed } from './used';

/**
 * The minute check keeps what it needs in Netlify Blobs, so a minute with nothing
 * to do never opens the database (Neon sleeps after 5 idle minutes):
 *   groups          the synced groups and their workbook IDs (JSON)
 *   seen:<orgId>    the workbook's Drive modifiedTime at the last good read
 *   denied:<orgId>  consecutive Drive 403/404 count, or 'reported' once surfaced
 *   pending:<orgId> a fresh value each time a change is queued for the workbook
 *   cleared:<orgId> the pending value the check last found the outbox empty for.
 *                   The flag is set when the two differ. Each side writes only its
 *                   own key, so a flag set while the check clears is never lost.
 *   used            ISO timestamp of when the site was last used (written only when READ_ONLY_WHEN_USED is 1)
 * Values are IDs, counts and timestamps. No cell value is ever kept here.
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

/** Consecutive Drive 403/404s before the minute check opens the database to surface `not-shared`. */
export const SUSTAINED_DENIED_TRIES = 3;

export type DriveCheck =
	| { ok: true; modified: string }
	| { ok: false; kind: 'not-shared' | 'drive-error' };

const DRIVE = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_TIMEOUT_MS = 20_000;
const driveToken = tokenFor(CHANGE_CHECK_SCOPES);

/**
 * Drive's `modifiedTime` for the workbook, distinguishing HTTP 403 and 404
 * (`not-shared`) from other Drive errors so the minute check can surface lost
 * sharing on sustained denials. Asks for the Drive metadata scope only; never
 * logs values.
 */
export async function driveCheck(workbookId: string, opts: SheetOptions = {}): Promise<DriveCheck> {
	const { token = driveToken, timeoutMs = DRIVE_TIMEOUT_MS, fetch: fetchFn = fetch } = opts;
	const signal = AbortSignal.timeout(timeoutMs);
	const within = <T>(promise: Promise<T>) =>
		new Promise<T>((resolve, reject) => {
			const stop = () => reject(signal.reason);
			if (signal.aborted) return stop();
			signal.addEventListener('abort', stop, { once: true });
			promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop));
		});
	try {
		let bearer = await within(token());
		const send = (b: string) =>
			within(
				fetchFn(`${DRIVE}/${encodeURIComponent(workbookId)}?fields=modifiedTime&supportsAllDrives=true`, {
					signal,
					headers: { authorization: `Bearer ${b}` }
				})
			);
		let res = await send(bearer);
		if (res.status === 401 && dropCachedToken(token, bearer)) {
			await res.body?.cancel().catch(() => {});
			bearer = await within(token());
			res = await send(bearer);
		}
		if (res.status === 403 || res.status === 404) return { ok: false, kind: 'not-shared' };
		if (res.status < 200 || res.status >= 300) return { ok: false, kind: 'drive-error' };
		const body = (await within(res.json())) as { modifiedTime?: unknown };
		return typeof body.modifiedTime === 'string'
			? { ok: true, modified: body.modifiedTime }
			: { ok: false, kind: 'drive-error' };
	} catch {
		return { ok: false, kind: 'drive-error' };
	}
}

/**
 * Records Drive's `modifiedTime` as `seen:<orgId>` and clears any denied
 * counter after a manual check succeeds. Never throws: outside Netlify there is
 * no Blobs store, and a missed update is picked up on the next check.
 */
export async function recordSeen(orgId: string, modified: string | null, keep?: Keep): Promise<void> {
	const store = keep ?? blobKeep();
	if (modified !== null) {
		try {
			await store.set(`seen:${orgId}`, modified);
		} catch {
			console.error(`seen time not saved: group ${orgId}`);
		}
	}
	try {
		await store.delete(`denied:${orgId}`);
	} catch {
		// Outside Netlify there is no Blobs store; the next check clears it.
	}
}

/** Clears the cached `seen:<orgId>` time so the next watch check re-reads the sheet. */
export async function clearSeen(orgId: string, keep?: Keep): Promise<void> {
	const store = keep ?? blobKeep();
	try {
		await store.delete(`seen:${orgId}`);
	} catch {
		// Outside Netlify there is no Blobs store; backstopRead also sees the DB flag.
	}
}

/**
 * Read failures that trying again cannot fix: the sheet itself is wrong, or the
 * group no longer reads. They wait for the workbook to change, so a broken sheet
 * does not wake Neon every minute. Every other failure (timeout, google-error,
 * store-failed, not-configured, changed, crashed, any new kind) is tried again.
 */
const LASTING_KINDS = new Set(['missing-tab', 'missing-header', 'read-failed', 'not-shared', 'not-found', 'no-workbook', 'moved', 'people-sorted', 'shifts-sorted', 'sheet-log-sorted']);

/** Whether a read's outcome means this modified time need not be read again. */
export const settled = (r: RunResult) => r.ok || LASTING_KINDS.has(r.kind ?? '');

export type CheckDeps = {
	keep: Keep;
	/** Opens the database. Called only when a group needs a read or a drain. */
	openDb: () => Db;
	now?: () => Date;
	options?: SheetOptions;
	changedAt?: typeof workbookChangedAt;
	checkDrive?: (workbookId: string, opts?: SheetOptions) => Promise<DriveCheck>;
	read?: (db: Db, orgId: string, now: Date) => Promise<RunResult>;
	writer?: Writer;
};

export type CheckResult = { orgId: string; did: 'nothing' | 'drive-error' | 'crashed' | 'work' };

/**
 * The scheduled minute check. For each synced group: asks Drive when the workbook
 * last changed. Only when that differs from the last good read, a sustained Drive
 * 403/404 needs surfacing, sharing just came back after one, or the group has pending
 * writes, does it open the database and read, then drain. A Drive error is logged
 * (the group only, no values) and tried again next minute. One group's failure
 * never stops the next.
 */
export async function checkWorkbooks(deps: CheckDeps): Promise<CheckResult[]> {
	const { keep, openDb, now = () => new Date(), options = {} } = deps;
	const probeDrive = deps.checkDrive
		? deps.checkDrive
		: deps.changedAt
			? async (id: string, o: SheetOptions): Promise<DriveCheck> => {
					const m = await deps.changedAt!(id, o);
					return m !== null ? { ok: true, modified: m } : { ok: false, kind: 'drive-error' };
				}
			: driveCheck;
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
	if (readOnlyWhenUsed() && results.some((r) => r.did === 'work')) {
		await markUsed(keep, now());
	}
	return results;

	async function checkOne(orgId: string, workbookId: string): Promise<CheckResult['did']> {
		let probe: DriveCheck;
		try {
			probe = await probeDrive(workbookId, options);
		} catch {
			probe = { ok: false, kind: 'drive-error' };
		}
		const modified = probe.ok ? probe.modified : null;
		if (!probe.ok) console.error(`drive check failed: group ${orgId}`);

		const denied = await keep.get(`denied:${orgId}`);
		let needDeniedRead = false;
		if (!probe.ok && probe.kind === 'not-shared') {
			if (denied !== 'reported') {
				const count = (Number(denied) || 0) + 1;
				if (count >= SUSTAINED_DENIED_TRIES) {
					needDeniedRead = true;
				} else {
					await keep.set(`denied:${orgId}`, String(count));
				}
			}
		} else if (probe.ok && denied && denied !== 'reported') {
			await keep.delete(`denied:${orgId}`);
		}

		const seen = await keep.get(`seen:${orgId}`);
		const raised = await keep.get(`pending:${orgId}`);
		const flag = raised && raised !== (await keep.get(`cleared:${orgId}`)) ? raised : null;
		const changed = modified !== null && modified !== seen;
		// Sharing restored without editing a cell keeps the old modifiedTime: read once to recover.
		const recovered = probe.ok && denied === 'reported';
		const needRead = changed || recovered || needDeniedRead;
		// Writes already waiting are still sent when Drive cannot answer.
		if (!needRead && !flag) return modified === null ? 'drive-error' : 'nothing';

		const db = openDb();
		if (needRead) {
			const run = deps.read ?? ((d, id, at) => runRead(d, id, at, options.fetch ?? fetch, options));
			const result = await run(db, orgId, now());
			// Dated by the time seen before the read, so a change during the read shows up next minute.
			if (settled(result)) {
				if (modified !== null) await keep.set(`seen:${orgId}`, modified);
				if (needDeniedRead) await keep.set(`denied:${orgId}`, 'reported');
				else if (recovered) await keep.delete(`denied:${orgId}`);
			}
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
 * differs from the last good read, while `last_read_error` is `not-shared` (so
 * restoring sharing without editing a cell recovers automatically), and also when
 * Blobs cannot answer or Drive cannot, so a broken Blobs store or Drive API never
 * hides a workbook edit. Writes are drained by `runAll`. Logs group IDs and kinds only.
 */
export async function backstopRead(db: Db, deps: BackstopDeps): Promise<{ orgId: string; read: boolean }[]> {
	const { keep, now = () => new Date(), options = {}, changedAt = workbookChangedAt } = deps;
	const run = deps.read ?? ((d, id, at) => runRead(d, id, at, options.fetch ?? fetch, options));
	const rows = await db
		.select({
			id: schema.org.id,
			mode: schema.org.mode,
			workbookId: schema.org.workbook_id,
			lastReadError: schema.org.last_read_error,
			peopleSortAcceptedAt: schema.org.people_sort_accepted_at,
			shiftsSortAcceptedAt: schema.org.shifts_sort_accepted_at,
			sheetLogSortAcceptedAt: schema.org.sheet_log_sort_accepted_at
		})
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
			const notShared = g.lastReadError ? parseReadError(g.lastReadError).kind === 'not-shared' : false;
			const sortAccepted = Boolean(g.peopleSortAcceptedAt || g.shiftsSortAcceptedAt || g.sheetLogSortAcceptedAt);
			if (!notShared && !sortAccepted && modified !== null && seen !== undefined && modified === seen) {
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
			if (result.ok) {
				try {
					await keep.delete(`denied:${g.id}`);
				} catch {
					// Best effort; the next minute check clears it too.
				}
			}
		} catch {
			console.error(`backstop read crashed: group ${g.id}`);
			out.push({ orgId: g.id, read: false });
		}
	}
	return out;
}
