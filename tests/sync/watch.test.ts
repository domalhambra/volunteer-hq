import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, test, vi } from 'vitest';

let mintTokenImpl: () => Promise<{ token?: string | null }> = async () => ({ token: 'minted-token' });
vi.mock('google-auth-library', () => ({
	JWT: class {
		async getAccessToken() {
			return mintTokenImpl();
		}
	}
}));

import * as schema from '../../src/lib/server/db/schema';
import { tokenFor } from '../../src/lib/server/mirror/fetch';
import { queueWrite, type Writer } from '../../src/lib/server/sync/outbox';
import { backstopRead, checkWorkbooks, clearSeen, driveCheck, markPending, rememberSyncedGroups, type Keep } from '../../src/lib/server/sync/watch';
import { makeOrg, testDb } from '../helpers/db';
import { SHEET_ID } from '../mirror/google';

const KEY = JSON.stringify({ client_email: 'watcher@made-up.iam.example.com', private_key: 'not-a-key' });

const T1 = '2025-12-07T12:00:00.000Z';
const T2 = '2025-12-07T12:01:00.000Z';

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
	mintTokenImpl = async () => ({ token: 'minted-token' });
});

function memoryKeep(start: Record<string, string> = {}): Keep & { data: Map<string, string> } {
	const data = new Map(Object.entries(start));
	return {
		data,
		get: async (k) => data.get(k) ?? null,
		set: async (k, v) => void data.set(k, v),
		delete: async (k) => void data.delete(k)
	};
}

async function synced() {
	const db = await testDb();
	const orgId = await makeOrg(db, 'Made-up Group');
	await db.update(schema.org).set({ workbook_id: SHEET_ID, mode: 'synced' }).where(eq(schema.org.id, orgId));
	const keep = memoryKeep({ groups: JSON.stringify([{ orgId, workbookId: SHEET_ID }]) });
	return { db, orgId, keep };
}

const okRead = () => vi.fn(async () => ({ ok: true }));
const noWriter: Writer = {
	writeRow: async () => ({ ok: true }) as never,
	appendRow: async () => ({ ok: true }) as never
};
const recording = (written: string[]): Writer => ({
	...noWriter,
	writeRow: async (_w, tab) => (written.push(tab), { ok: true }) as never
});

async function queueOne(db: Awaited<ReturnType<typeof testDb>>, orgId: string) {
	await queueWrite(db, orgId, { tab: 'Shifts', sheetId: 'id1', kind: 'update', cells: { Status: 'Tentative' }, recordKey: 'row:id1' });
}

describe('the minute check', () => {
	test('an unchanged modified time and no pending writes: no read, and the database is never opened', async () => {
		const { orgId, keep } = await synced();
		keep.data.set(`seen:${orgId}`, T1);
		const openDb = vi.fn(() => {
			throw new Error('database opened');
		});
		const read = okRead();
		const results = await checkWorkbooks({ keep, openDb, read, changedAt: async () => T1 });
		expect(results).toEqual([{ orgId, did: 'nothing' }]);
		expect(openDb).not.toHaveBeenCalled();
		expect(read).not.toHaveBeenCalled();
	});

	test('a changed modified time: a read, then a drain, and the new time is kept', async () => {
		const { db, orgId, keep } = await synced();
		keep.data.set(`seen:${orgId}`, T1);
		await queueOne(db, orgId);
		const written: string[] = [];
		const order: string[] = [];
		const read = vi.fn(async () => (order.push(`read:${written.length}`), { ok: true }));
		const results = await checkWorkbooks({ keep, openDb: () => db, read, writer: recording(written), changedAt: async () => T2 });
		expect(results).toEqual([{ orgId, did: 'work' }]);
		expect(order).toEqual(['read:0']);
		expect(written).toEqual(['Shifts']);
		expect(keep.data.get(`seen:${orgId}`)).toBe(T2);
	});

	test('a group never read has no seen time, so it is read', async () => {
		const { db, orgId, keep } = await synced();
		const read = okRead();
		await checkWorkbooks({ keep, openDb: () => db, read, writer: noWriter, changedAt: async () => T1 });
		expect(read).toHaveBeenCalledTimes(1);
		expect(keep.data.get(`seen:${orgId}`)).toBe(T1);
	});

	test('pending writes with an unchanged time: a drain and no read; the flag clears once the outbox is empty', async () => {
		const { db, orgId, keep } = await synced();
		keep.data.set(`seen:${orgId}`, T1);
		await markPending(orgId, keep);
		await queueOne(db, orgId);
		const written: string[] = [];
		const read = okRead();
		await checkWorkbooks({ keep, openDb: () => db, read, writer: recording(written), changedAt: async () => T1 });
		expect(read).not.toHaveBeenCalled();
		expect(written).toEqual(['Shifts']);
		expect(keep.data.get(`cleared:${orgId}`)).toBe(keep.data.get(`pending:${orgId}`));
	});

	test('a write that fails keeps the flag, so the next minute tries again', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const { db, orgId, keep } = await synced();
		keep.data.set(`seen:${orgId}`, T1);
		await markPending(orgId, keep);
		await queueOne(db, orgId);
		const writer: Writer = { ...noWriter, writeRow: async () => ({ ok: false, why: 'http-500' }) as never };
		await checkWorkbooks({ keep, openDb: () => db, read: okRead(), writer, changedAt: async () => T1 });
		expect(keep.data.get(`cleared:${orgId}`)).toBeUndefined();
	});

	test('a Drive error: no read, no crash, nothing logged but the group, and a retry next minute', async () => {
		const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
		const { orgId, keep } = await synced();
		keep.data.set(`seen:${orgId}`, T1);
		const openDb = vi.fn(() => {
			throw new Error('database opened');
		});
		const read = okRead();
		for (const changedAt of [async () => null, async () => Promise.reject(new Error('leaks Avery Example'))]) {
			const results = await checkWorkbooks({ keep, openDb, read, changedAt });
			expect(results).toEqual([{ orgId, did: 'drive-error' }]);
		}
		expect(read).not.toHaveBeenCalled();
		expect(openDb).not.toHaveBeenCalled();
		expect(keep.data.get(`seen:${orgId}`)).toBe(T1);
		expect(JSON.stringify(errors.mock.calls)).not.toContain('Avery');
		// Next minute Drive answers with a new time: it is read.
		const db = await testDb();
		await checkWorkbooks({ keep, openDb: () => db, read, writer: noWriter, changedAt: async () => T2 });
		expect(read).toHaveBeenCalledTimes(1);
	});

	test('a failed read, a timeout included, is not marked seen unless it is a lasting kind', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const { db, orgId, keep } = await synced();
		const run = (kind: string) =>
			checkWorkbooks({ keep, openDb: () => db, read: async () => ({ ok: false, kind }), writer: noWriter, changedAt: async () => T2 });
		for (const kind of ['google-error', 'timeout', 'store-failed', 'not-configured', 'changed', 'crashed', 'something-new']) {
			await run(kind);
			expect(keep.data.has(`seen:${orgId}`)).toBe(false);
		}
		await run('missing-header');
		expect(keep.data.get(`seen:${orgId}`)).toBe(T2);
		keep.data.delete(`seen:${orgId}`);
		await run('not-shared');
		expect(keep.data.get(`seen:${orgId}`)).toBe(T2);
		keep.data.delete(`seen:${orgId}`);
		await run('people-sorted');
		expect(keep.data.get(`seen:${orgId}`)).toBe(T2);
		keep.data.delete(`seen:${orgId}`);
		await run('shifts-sorted');
		expect(keep.data.get(`seen:${orgId}`)).toBe(T2);
		keep.data.delete(`seen:${orgId}`);
		await run('sheet-log-sorted');
		expect(keep.data.get(`seen:${orgId}`)).toBe(T2);
	});

	test('no list of synced groups: nothing happens and the database is not opened', async () => {
		const openDb = vi.fn();
		expect(await checkWorkbooks({ keep: memoryKeep(), openDb: openDb as never })).toEqual([]);
		expect(openDb).not.toHaveBeenCalled();
	});

	test('one group failing does not stop the next', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const keep = memoryKeep({ groups: JSON.stringify([{ orgId: 'a', workbookId: 'wa' }, { orgId: 'b', workbookId: 'wb' }]) });
		const seen: string[] = [];
		const results = await checkWorkbooks({
			keep,
			openDb: () => {
				throw new Error('db down');
			},
			changedAt: async (w) => (seen.push(w), T2)
		});
		expect(seen).toEqual(['wa', 'wb']);
		expect(results).toHaveLength(2);
	});
});

describe('a flag raised while the check clears it', () => {
	test('is not lost: the next check still does the work', async () => {
		const { db, orgId, keep } = await synced();
		keep.data.set(`seen:${orgId}`, T1);
		await markPending(orgId, keep);
		await queueOne(db, orgId);
		// A booking lands mid-drain and raises the flag again.
		const writer: Writer = { ...noWriter, writeRow: async () => (await markPending(orgId, keep), { ok: true }) as never };
		await checkWorkbooks({ keep, openDb: () => db, read: okRead(), writer, changedAt: async () => T1 });
		const opened = vi.fn(() => db);
		await checkWorkbooks({ keep, openDb: opened, read: okRead(), writer: noWriter, changedAt: async () => T1 });
		expect(opened).toHaveBeenCalled();
		// With the outbox empty, that second check clears it, and a third does nothing.
		const third = vi.fn(() => db);
		await checkWorkbooks({ keep, openDb: third, read: okRead(), changedAt: async () => T1 });
		expect(third).not.toHaveBeenCalled();
	});
});

describe('marking site use from the minute check', () => {
	test('setting off: doing work makes no used Blobs write', async () => {
		vi.stubEnv('READ_ONLY_WHEN_USED', undefined);
		const { db, orgId, keep } = await synced();
		keep.data.set(`seen:${orgId}`, T1);
		const setSpy = vi.spyOn(keep, 'set');
		const results = await checkWorkbooks({ keep, openDb: () => db, read: okRead(), writer: noWriter, changedAt: async () => T2 });
		expect(results).toEqual([{ orgId, did: 'work' }]);
		expect(keep.data.has('used')).toBe(false);
		expect(setSpy.mock.calls.map((c) => c[0])).not.toContain('used');
	});

	test('setting on: stamps used when a group returns work', async () => {
		vi.stubEnv('READ_ONLY_WHEN_USED', '1');
		const { db, orgId, keep } = await synced();
		keep.data.set(`seen:${orgId}`, T1);
		const at = new Date('2026-12-20T15:00:00.000Z');
		const results = await checkWorkbooks({
			keep,
			openDb: () => db,
			now: () => at,
			read: okRead(),
			writer: noWriter,
			changedAt: async () => T2
		});
		expect(results).toEqual([{ orgId, did: 'work' }]);
		expect(keep.data.get('used')).toBe('2026-12-20T15:00:00.000Z');
	});

	test('setting on: does not stamp when every group returns nothing or drive-error', async () => {
		vi.stubEnv('READ_ONLY_WHEN_USED', '1');
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const { orgId, keep } = await synced();
		keep.data.set(`seen:${orgId}`, T1);
		const setSpy = vi.spyOn(keep, 'set');
		const openDb = vi.fn(() => {
			throw new Error('database opened');
		});
		const quiet = await checkWorkbooks({ keep, openDb, read: okRead(), changedAt: async () => T1 });
		expect(quiet).toEqual([{ orgId, did: 'nothing' }]);
		const erred = await checkWorkbooks({ keep, openDb, read: okRead(), changedAt: async () => null });
		expect(erred).toEqual([{ orgId, did: 'drive-error' }]);
		expect(keep.data.has('used')).toBe(false);
		expect(setSpy.mock.calls.map((c) => c[0])).not.toContain('used');
	});
});

describe('the 15-minute backstop read', () => {
	const run = async (opts: { seen?: string | null; changedAt: () => Promise<string | null>; getFails?: boolean; inList?: boolean }) => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const { db, orgId, keep } = await synced();
		if (!opts.inList && opts.inList !== undefined) keep.data.delete('groups');
		if (opts.seen) keep.data.set(`seen:${orgId}`, opts.seen);
		if (opts.getFails) keep.get = async () => Promise.reject(new Error('blobs down'));
		const read = okRead();
		const out = await backstopRead(db, { keep, read, changedAt: opts.changedAt });
		return { out, read, keep, orgId };
	};

	test('an unchanged time: no read', async () => {
		const { out, read } = await run({ seen: T1, changedAt: async () => T1 });
		expect(out[0].read).toBe(false);
		expect(read).not.toHaveBeenCalled();
	});

	test('a changed time: read, and the new time is saved', async () => {
		const { read, keep, orgId } = await run({ seen: T1, changedAt: async () => T2 });
		expect(read).toHaveBeenCalledTimes(1);
		expect(keep.data.get(`seen:${orgId}`)).toBe(T2);
	});

	test('a group missing from the Blobs list is still found, from the database', async () => {
		const { read, keep, orgId } = await run({ inList: false, changedAt: async () => T1 });
		expect(read).toHaveBeenCalledTimes(1);
		expect(keep.data.get(`seen:${orgId}`)).toBe(T1);
	});

	test('Blobs cannot answer: read anyway', async () => {
		const { read } = await run({ seen: T1, getFails: true, changedAt: async () => T1 });
		expect(read).toHaveBeenCalledTimes(1);
	});

	test('Drive cannot answer (null or an error): read anyway, and nothing is marked seen', async () => {
		for (const changedAt of [async () => null, async () => Promise.reject(new Error('x'))]) {
			const { read, keep, orgId } = await run({ seen: T1, changedAt });
			expect(read).toHaveBeenCalledTimes(1);
			expect(keep.data.get(`seen:${orgId}`)).toBe(T1);
		}
	});

	test('a read that timed out does not mark the time as seen', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const { db, orgId, keep } = await synced();
		keep.data.set(`seen:${orgId}`, T1);
		await backstopRead(db, { keep, read: async () => ({ ok: false, kind: 'timeout' }), changedAt: async () => T2 });
		expect(keep.data.get(`seen:${orgId}`)).toBe(T1);
	});

	test('a mirror group is left to runAll', async () => {
		const db = await testDb();
		const id = await makeOrg(db, 'Mirror');
		await db.update(schema.org).set({ workbook_id: SHEET_ID }).where(eq(schema.org.id, id));
		const read = okRead();
		expect(await backstopRead(db, { keep: memoryKeep(), read, changedAt: async () => T1 })).toEqual([]);
		expect(read).not.toHaveBeenCalled();
	});

	test('when people_sort_accepted_at is set, backstopRead reads even if modified time matches seen; clearSeen deletes seen key', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const { db, orgId, keep } = await synced();
		keep.data.set(`seen:${orgId}`, T1);
		await db.update(schema.org).set({ people_sort_accepted_at: new Date() }).where(eq(schema.org.id, orgId));
		const read = okRead();
		const out = await backstopRead(db, { keep, read, changedAt: async () => T1 });
		expect(out[0].read).toBe(true);
		expect(read).toHaveBeenCalledTimes(1);

		await clearSeen(orgId, keep);
		expect(keep.data.has(`seen:${orgId}`)).toBe(false);
	});

	test.each([
		['shifts_sort_accepted_at', { shifts_sort_accepted_at: new Date() }],
		['sheet_log_sort_accepted_at', { sheet_log_sort_accepted_at: new Date() }]
	])('when %s is set, backstopRead reads even if modified time matches seen', async (_label, patch) => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const { db, orgId, keep } = await synced();
		keep.data.set(`seen:${orgId}`, T1);
		await db.update(schema.org).set(patch).where(eq(schema.org.id, orgId));
		const read = okRead();
		const out = await backstopRead(db, { keep, read, changedAt: async () => T1 });
		expect(out[0].read).toBe(true);
		expect(read).toHaveBeenCalledTimes(1);
	});
});

describe('the group list and the flag', () => {
	test('rememberSyncedGroups lists only synced groups with a workbook', async () => {
		const { db, orgId } = await synced();
		await makeOrg(db, 'Mirror group');
		const keep = memoryKeep();
		await rememberSyncedGroups(db, keep);
		expect(JSON.parse(keep.data.get('groups')!)).toEqual([{ orgId, workbookId: SHEET_ID }]);
	});

	test('markPending never throws, even with no Blobs store', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		await expect(markPending('some-group')).resolves.toBeUndefined();
	});
});

describe('blobKeep with no Blobs environment', () => {
	test('building it does not throw; each call rejects, and the check finds nothing', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const { blobKeep } = await import('../../src/lib/server/sync/watch');
		const keep = blobKeep();
		await expect(keep.get('groups')).rejects.toThrow();
		expect(await checkWorkbooks({ keep, openDb: vi.fn() as never })).toEqual([]);
	});
});

describe('driveCheck', () => {
	test('on a 401 with a cached token, driveCheck cancels the 401 body, drops the token, fetches a fresh token once, and retries once; a second 401 returns drive-error', async () => {
		vi.stubEnv('GOOGLE_SERVICE_ACCOUNT_JSON', KEY);
		let n = 0;
		mintTokenImpl = async () => ({ token: `drive-tok-${++n}` });
		const cached = tokenFor(['https://www.googleapis.com/auth/drive.metadata.readonly', 'https://example.com/retry-drive']);
		expect(await cached()).toBe('drive-tok-1');

		const seenAuth: string[] = [];
		let cancelled = 0;
		const retryFetch = (async (_input: string | URL | Request, init?: RequestInit) => {
			const auth = (init?.headers as Record<string, string>)?.authorization ?? '';
			seenAuth.push(auth);
			if (auth === 'Bearer drive-tok-1') {
				return {
					status: 401,
					body: {
						cancel: async () => {
							cancelled++;
						}
					}
				} as unknown as Response;
			}
			return Response.json({ modifiedTime: T1 });
		}) as typeof fetch;
		expect(await driveCheck(SHEET_ID, { token: cached, fetch: retryFetch })).toEqual({ ok: true, modified: T1 });
		expect(n).toBe(2);
		expect(cancelled).toBe(1);
		expect(seenAuth).toEqual(['Bearer drive-tok-1', 'Bearer drive-tok-2']);

		// A fake 401 Response without a body does not throw, and a second 401 returns drive-error.
		let callsOnDouble401 = 0;
		const always401 = (async () => {
			callsOnDouble401++;
			return { status: 401 } as unknown as Response;
		}) as typeof fetch;
		expect(await driveCheck(SHEET_ID, { token: cached, fetch: always401 })).toEqual({ ok: false, kind: 'drive-error' });
		expect(callsOnDouble401).toBe(2);
		expect(n).toBe(3);
	});
});
