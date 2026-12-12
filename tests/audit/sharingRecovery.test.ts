import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import * as schema from '../../src/lib/server/db/schema';
import { makeWorkbook } from '../fixtures/workbook';
import { makeOrg, testDb } from '../helpers/db';
import { fakeGoogle, failingGoogle, SHEET_ID, token } from '../mirror/google';

const held = vi.hoisted(() => ({
	db: null as unknown,
	fetchFn: null as unknown,
	modified: null as string | null,
	onChangedAt: null as (() => Promise<string | null>) | null,
	onRead: null as (() => void) | null,
	blobs: new Map<string, string>()
}));

vi.mock('@netlify/blobs', () => ({
	getStore: () => ({
		get: async (key: string) => held.blobs.get(key) ?? null,
		set: async (key: string, value: string) => {
			held.blobs.set(key, value);
		},
		delete: async (key: string) => {
			held.blobs.delete(key);
		}
	})
}));

vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));

vi.mock('../../src/lib/server/mirror/run', async (original) => {
	const actual = await original<typeof import('../../src/lib/server/mirror/run')>();
	return {
		...actual,
		runRead: (db: never, orgId: string, now: Date, fetchFn: typeof fetch = fetch, options: object = {}) => {
			held.onRead?.();
			const fn = (held.fetchFn as typeof fetch | null) ?? fetchFn;
			return actual.runRead(db, orgId, now, fn, { ...options, token });
		}
	};
});

vi.mock('../../src/lib/server/sync/sheets', async (original) => {
	const actual = await original<typeof import('../../src/lib/server/sync/sheets')>();
	return {
		...actual,
		workbookChangedAt: async () => (held.onChangedAt ? held.onChangedAt() : held.modified)
	};
});

import { runRead } from '../../src/lib/server/mirror/run';
import { backstopRead, blobKeep, checkWorkbooks, type Keep } from '../../src/lib/server/sync/watch';
import { actions as connectActions } from '../../src/routes/home/connect/+page.server';

type Db = Awaited<ReturnType<typeof testDb>>;

const T1 = '2025-12-07T12:00:00.000Z';
const T2 = '2025-12-07T12:05:00.000Z';
const KEY = JSON.stringify({ client_email: 'reader@made-up.iam.example.com', private_key: 'x' });

function memoryKeep(start: Record<string, string> = {}): Keep & { data: Map<string, string> } {
	const data = new Map(Object.entries(start));
	return {
		data,
		get: async (k) => data.get(k) ?? null,
		set: async (k, v) => void data.set(k, v),
		delete: async (k) => void data.delete(k)
	};
}

/** Routes Drive metadata requests separately from Sheets workbook requests. */
function routedFetch(drive: () => Response | Promise<Response>, sheets: typeof fetch): typeof fetch {
	return (async (input: RequestInfo | URL, init?: RequestInit) => {
		const url = String(input);
		if (url.startsWith('https://www.googleapis.com/drive/v3/files/')) return drive();
		return sheets(input, init);
	}) as typeof fetch;
}

function connectEvent(orgId: string) {
	return {
		locals: {
			member: { id: 'm1', org_id: orgId, email: 'organizer@example.org', role: 'organizer', sees_private: false },
			org: { id: orgId, name: 'Made-up Group' },
			operator: null
		},
		url: new URL('http://localhost/home/connect'),
		request: new Request('http://localhost/home/connect', { method: 'POST', body: new FormData() })
	} as never;
}

let db: Db;
let orgId: string;

const getOrg = async () => (await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0];

beforeEach(async () => {
	vi.stubEnv('GOOGLE_SERVICE_ACCOUNT_JSON', KEY);
	vi.spyOn(console, 'log').mockImplementation(() => {});
	vi.spyOn(console, 'error').mockImplementation(() => {});
	held.blobs.clear();
	held.fetchFn = null;
	held.modified = null;
	held.onChangedAt = null;
	held.onRead = null;
	db = await testDb();
	held.db = db;
	orgId = await makeOrg(db, 'Made-up Group');
	await db.update(schema.org).set({ workbook_id: SHEET_ID, mode: 'synced' }).where(eq(schema.org.id, orgId));
});

afterEach(() => {
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
});

describe('sharing loss and recovery (audit row 15: W-45, W-46, W-48)', () => {
	test('minute check surfaces not-shared on a sustained Drive 404 and stops waking the database after', async () => {
		const keep = memoryKeep({
			groups: JSON.stringify([{ orgId, workbookId: SHEET_ID }]),
			[`seen:${orgId}`]: T1
		});
		const openDb = vi.fn(() => db);
		const fetchFn = routedFetch(() => new Response('not found', { status: 404 }), failingGoogle(403, 'forbidden'));
		const run = () =>
			checkWorkbooks({
				keep,
				openDb,
				options: { fetch: fetchFn, token },
				read: (d, id, at) => runRead(d, id, at, fetchFn, { token })
			});

		// First two 404s do not wake the database.
		expect(await run()).toEqual([{ orgId, did: 'drive-error' }]);
		expect(await run()).toEqual([{ orgId, did: 'drive-error' }]);
		expect(openDb).not.toHaveBeenCalled();
		expect((await getOrg()).last_read_error).toBeNull();

		// Third consecutive 404 is sustained: opens DB, runs read, sets last_read_error = 'not-shared'.
		expect(await run()).toEqual([{ orgId, did: 'work' }]);
		expect(openDb).toHaveBeenCalledTimes(1);
		expect((await getOrg()).last_read_error).toBe('not-shared');
		expect(keep.data.get(`denied:${orgId}`)).toBe('reported');
		expect(keep.data.get(`seen:${orgId}`)).toBe(T1);

		// Fourth consecutive 404 does not wake the database again once surfaced.
		expect(await run()).toEqual([{ orgId, did: 'drive-error' }]);
		expect(openDb).toHaveBeenCalledTimes(1);
	});

	test('minute check surfaces not-shared on a sustained Drive 403 and stops waking the database after', async () => {
		const keep = memoryKeep({
			groups: JSON.stringify([{ orgId, workbookId: SHEET_ID }]),
			[`seen:${orgId}`]: T1
		});
		const openDb = vi.fn(() => db);
		const fetchFn = routedFetch(() => new Response('forbidden', { status: 403 }), failingGoogle(403, 'forbidden'));
		const run = () =>
			checkWorkbooks({
				keep,
				openDb,
				options: { fetch: fetchFn, token },
				read: (d, id, at) => runRead(d, id, at, fetchFn, { token })
			});

		// First two 403s do not wake the database.
		expect(await run()).toEqual([{ orgId, did: 'drive-error' }]);
		expect(await run()).toEqual([{ orgId, did: 'drive-error' }]);
		expect(openDb).not.toHaveBeenCalled();
		expect((await getOrg()).last_read_error).toBeNull();

		// Third consecutive 403 is sustained: opens DB, runs read, sets last_read_error = 'not-shared'.
		expect(await run()).toEqual([{ orgId, did: 'work' }]);
		expect(openDb).toHaveBeenCalledTimes(1);
		expect((await getOrg()).last_read_error).toBe('not-shared');
		expect(keep.data.get(`denied:${orgId}`)).toBe('reported');
		expect(keep.data.get(`seen:${orgId}`)).toBe(T1);

		// Fourth consecutive 403 does not wake the database again once surfaced.
		expect(await run()).toEqual([{ orgId, did: 'drive-error' }]);
		expect(openDb).toHaveBeenCalledTimes(1);
	});

	test('minute check retries next minute and never marks reported when the read after the third Drive 404 fails', async () => {
		const keep = memoryKeep({
			groups: JSON.stringify([{ orgId, workbookId: SHEET_ID }]),
			[`seen:${orgId}`]: T1
		});
		const openDb = vi.fn(() => db);
		const fetchFn = routedFetch(() => new Response('not found', { status: 404 }), failingGoogle(500, 'server error'));
		const run = () =>
			checkWorkbooks({
				keep,
				openDb,
				options: { fetch: fetchFn, token },
				read: (d, id, at) => runRead(d, id, at, fetchFn, { token })
			});

		// First two 404s count up without waking the database.
		expect(await run()).toEqual([{ orgId, did: 'drive-error' }]);
		expect(await run()).toEqual([{ orgId, did: 'drive-error' }]);
		expect(openDb).not.toHaveBeenCalled();

		// Third 404 runs the read, which fails transiently (google-error): never marked reported.
		expect(await run()).toEqual([{ orgId, did: 'work' }]);
		expect(openDb).toHaveBeenCalledTimes(1);
		expect(keep.data.get(`denied:${orgId}`)).not.toBe('reported');

		// Next minute tries again and still never marks reported while the read keeps failing.
		expect(await run()).toEqual([{ orgId, did: 'work' }]);
		expect(openDb).toHaveBeenCalledTimes(2);
		expect(keep.data.get(`denied:${orgId}`)).not.toBe('reported');
	});

	test('minute check ignores transient Drive 404s, 403s and 500s without opening the database', async () => {
		const keep = memoryKeep({
			groups: JSON.stringify([{ orgId, workbookId: SHEET_ID }]),
			[`seen:${orgId}`]: T1
		});
		const openDb = vi.fn(() => db);
		let status = 404;
		const fetchFn = routedFetch(
			() => (status === 200 ? Response.json({ modifiedTime: T1 }) : new Response('err', { status })),
			failingGoogle(403, 'forbidden')
		);
		const run = () => checkWorkbooks({ keep, openDb, options: { fetch: fetchFn, token } });

		// Two 404s, then a 200 resets the counter; two 403s still do not trigger.
		expect(await run()).toEqual([{ orgId, did: 'drive-error' }]);
		expect(await run()).toEqual([{ orgId, did: 'drive-error' }]);
		status = 200;
		expect(await run()).toEqual([{ orgId, did: 'nothing' }]);
		status = 403;
		expect(await run()).toEqual([{ orgId, did: 'drive-error' }]);
		expect(await run()).toEqual([{ orgId, did: 'drive-error' }]);
		// Sustained 500s never trigger not-shared either.
		status = 500;
		for (let i = 0; i < 4; i++) expect(await run()).toEqual([{ orgId, did: 'drive-error' }]);
		expect(openDb).not.toHaveBeenCalled();
	});

	test('minute check recovers automatically when sharing is restored with unchanged modifiedTime (W-46)', async () => {
		const keep = memoryKeep({
			groups: JSON.stringify([{ orgId, workbookId: SHEET_ID }]),
			[`seen:${orgId}`]: T1
		});
		const openDb = vi.fn(() => db);
		let shared = false;
		const goodSheets = fakeGoogle(makeWorkbook());
		const badSheets = failingGoogle(403, 'forbidden');
		const fetchFn = routedFetch(
			() => (shared ? Response.json({ modifiedTime: T1 }) : new Response('not found', { status: 404 })),
			(input, init) => (shared ? goodSheets(input, init) : badSheets(input, init))
		);
		const run = () =>
			checkWorkbooks({
				keep,
				openDb,
				options: { fetch: fetchFn, token },
				read: (d, id, at) => runRead(d, id, at, fetchFn, { token })
			});

		// Lose sharing for 3 minutes until not-shared is surfaced.
		await run();
		await run();
		await run();
		expect((await getOrg()).last_read_error).toBe('not-shared');

		// Restore sharing without editing any cell: modifiedTime is still T1.
		shared = true;
		expect(await run()).toEqual([{ orgId, did: 'work' }]);
		expect((await getOrg()).last_read_error).toBeNull();
		expect((await getOrg()).last_matched_at).not.toBeNull();
		expect(keep.data.get(`seen:${orgId}`)).toBe(T1);

		// Next minute check with unchanged T1 goes back to sleeping.
		const callsAfterRecovery = openDb.mock.calls.length;
		expect(await run()).toEqual([{ orgId, did: 'nothing' }]);
		expect(openDb).toHaveBeenCalledTimes(callsAfterRecovery);
	});

	test('backstopRead bypasses same-modifiedTime skip while last_read_error is not-shared', async () => {
		const keep = memoryKeep({ [`seen:${orgId}`]: T1 });
		await db.update(schema.org).set({ last_read_error: 'not-shared' }).where(eq(schema.org.id, orgId));
		const goodSheets = fakeGoogle(makeWorkbook());

		// Sharing restored without editing any cell: Drive returns T1 === seen.
		const first = await backstopRead(db, {
			keep,
			changedAt: async () => T1,
			read: (d, id, at) => runRead(d, id, at, goodSheets, { token })
		});
		expect(first).toEqual([{ orgId, read: true }]);
		expect((await getOrg()).last_read_error).toBeNull();
		expect(keep.data.get(`seen:${orgId}`)).toBe(T1);

		// Once recovered, an unchanged T1 is skipped again.
		const readAgain = vi.fn(async () => ({ ok: true }));
		const second = await backstopRead(db, { keep, changedAt: async () => T1, read: readAgain });
		expect(second).toEqual([{ orgId, read: false }]);
		expect(readAgain).not.toHaveBeenCalled();

		// Other lasting errors (such as missing-header) still skip unchanged modifiedTime.
		await db.update(schema.org).set({ last_read_error: 'missing-header: People, Name' }).where(eq(schema.org.id, orgId));
		const third = await backstopRead(db, { keep, changedAt: async () => T1, read: readAgain });
		expect(third).toEqual([{ orgId, read: false }]);
		expect(readAgain).not.toHaveBeenCalled();
	});

	test('/home/connect?/check updates seen:<orgId> on success and leaves it alone on failure', async () => {
		held.blobs.set('groups', JSON.stringify([{ orgId, workbookId: SHEET_ID }]));
		held.blobs.set(`seen:${orgId}`, T1);
		held.blobs.set(`denied:${orgId}`, 'reported');
		await db.update(schema.org).set({ last_read_error: 'not-shared' }).where(eq(schema.org.id, orgId));

		// Manual check succeeds after sharing is restored and workbook moved to T2.
		held.fetchFn = fakeGoogle(makeWorkbook());
		held.modified = T2;
		await expect(connectActions.check(connectEvent(orgId))).resolves.toEqual({ checked: true });
		expect((await getOrg()).last_read_error).toBeNull();
		expect(held.blobs.get(`seen:${orgId}`)).toBe(T2);
		expect(held.blobs.has(`denied:${orgId}`)).toBe(false);

		// A subsequent minute check seeing T2 does not re-read or open the database.
		const openDb = vi.fn(() => db);
		expect(await checkWorkbooks({ keep: blobKeep(), openDb, changedAt: async () => T2 })).toEqual([
			{ orgId, did: 'nothing' }
		]);
		expect(openDb).not.toHaveBeenCalled();

		// A failed manual check leaves seen:<orgId> unchanged.
		held.fetchFn = failingGoogle(403, 'forbidden');
		held.modified = null;
		await expect(connectActions.check(connectEvent(orgId))).resolves.toEqual({ checked: true });
		expect((await getOrg()).last_read_error).toBe('not-shared');
		expect(held.blobs.get(`seen:${orgId}`)).toBe(T2);
	});

	test('/home/connect?/check awaits Drive modifiedTime before runRead and records the pre-read time', async () => {
		held.blobs.set('groups', JSON.stringify([{ orgId, workbookId: SHEET_ID }]));
		held.fetchFn = fakeGoogle(makeWorkbook());

		let workbookTime = T1;
		const order: string[] = [];
		held.onChangedAt = async () => {
			order.push('drive:start');
			// Yield so any concurrent read runs before Drive finishes.
			await Promise.resolve();
			const at = workbookTime;
			order.push('drive:end');
			return at;
		};
		held.onRead = () => {
			order.push('read:start');
			// An edit lands after the read begins, advancing Drive's modifiedTime to T2.
			workbookTime = T2;
		};

		await expect(connectActions.check(connectEvent(orgId))).resolves.toEqual({ checked: true });
		expect(order).toEqual(['drive:start', 'drive:end', 'read:start']);
		expect(held.blobs.get(`seen:${orgId}`)).toBe(T1);

		// The next minute check seeing T2 still detects the mid-read edit and runs a read.
		const openDb = vi.fn(() => db);
		const read = vi.fn(async () => ({ ok: true }));
		expect(await checkWorkbooks({ keep: blobKeep(), openDb, changedAt: async () => T2, read })).toEqual([
			{ orgId, did: 'work' }
		]);
		expect(read).toHaveBeenCalledTimes(1);
		expect(held.blobs.get(`seen:${orgId}`)).toBe(T2);
	});
});
