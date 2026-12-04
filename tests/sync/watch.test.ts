import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, test, vi } from 'vitest';
import * as schema from '../../src/lib/server/db/schema';
import { queueWrite, type Writer } from '../../src/lib/server/sync/outbox';
import { checkWorkbooks, markPending, rememberSyncedGroups, type Keep } from '../../src/lib/server/sync/watch';
import { makeOrg, testDb } from '../helpers/db';
import { SHEET_ID } from '../mirror/google';

const T1 = '2025-12-07T12:00:00.000Z';
const T2 = '2025-12-07T12:01:00.000Z';

afterEach(() => vi.restoreAllMocks());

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
		expect(keep.data.has(`pending:${orgId}`)).toBe(false);
	});

	test('a write that fails keeps the flag, so the next minute tries again', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const { db, orgId, keep } = await synced();
		keep.data.set(`seen:${orgId}`, T1);
		await markPending(orgId, keep);
		await queueOne(db, orgId);
		const writer: Writer = { ...noWriter, writeRow: async () => ({ ok: false, why: 'http-500' }) as never };
		await checkWorkbooks({ keep, openDb: () => db, read: okRead(), writer, changedAt: async () => T1 });
		expect(keep.data.has(`pending:${orgId}`)).toBe(true);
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

	test('a failed read of a transient kind is not marked seen; a lasting one is', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const { db, orgId, keep } = await synced();
		const run = (kind: string) =>
			checkWorkbooks({ keep, openDb: () => db, read: async () => ({ ok: false, kind }), writer: noWriter, changedAt: async () => T2 });
		await run('google-error');
		expect(keep.data.has(`seen:${orgId}`)).toBe(false);
		await run('missing-header');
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
