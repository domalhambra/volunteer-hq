import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const runAll = vi.fn(async () => []);
const upkeep = vi.fn(async () => {});
let heldDb: unknown;
const getDb = vi.fn(() => heldDb);
const backstopReadSpy = vi.fn();
const rememberSyncedGroupsSpy = vi.fn();

type FakeStore = {
	get: ReturnType<typeof vi.fn>;
	set: ReturnType<typeof vi.fn>;
	delete: ReturnType<typeof vi.fn>;
};

let storeImpl: () => FakeStore = () => {
	throw new Error('MissingBlobsEnvironmentError');
};
const getStore = vi.fn(() => storeImpl());

vi.mock('@netlify/blobs', () => ({ getStore }));
vi.mock('../../src/lib/server/mirror/run', async (orig) => ({ ...(await orig<object>()), runAll }));
vi.mock('../../src/lib/server/app/settings', () => ({ upkeep }));
vi.mock('../../src/lib/server/db/client', async () => {
	const { testDb } = await import('../helpers/db');
	heldDb = await testDb();
	return { getDb };
});
vi.mock('../../src/lib/server/sync/watch', async (orig) => {
	const actual = await orig<typeof import('../../src/lib/server/sync/watch')>();
	return {
		...actual,
		backstopRead: (...args: Parameters<typeof actual.backstopRead>) => {
			backstopReadSpy(...args);
			return actual.backstopRead(...args);
		},
		rememberSyncedGroups: (...args: Parameters<typeof actual.rememberSyncedGroups>) => {
			rememberSyncedGroupsSpy(...args);
			return actual.rememberSyncedGroups(...args);
		}
	};
});

function fakeStore(start: Record<string, string> = {}): FakeStore {
	const data = new Map(Object.entries(start));
	return {
		get: vi.fn(async (key: string) => data.get(key) ?? null),
		set: vi.fn(async (key: string, value: string) => void data.set(key, value)),
		delete: vi.fn(async (key: string) => void data.delete(key))
	};
}

beforeEach(() => {
	runAll.mockClear();
	upkeep.mockClear();
	getDb.mockClear();
	backstopReadSpy.mockClear();
	rememberSyncedGroupsSpy.mockClear();
	getStore.mockClear();
	storeImpl = () => {
		throw new Error('MissingBlobsEnvironmentError');
	};
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
});

describe('the 15-minute function', () => {
	test('with no Blobs environment (getStore throws), runAll and upkeep still run', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const { default: handler } = await import('../../netlify/functions/read-workbooks.mts');
		await expect(handler()).resolves.toBeUndefined();
		expect(runAll).toHaveBeenCalledTimes(1);
		expect(upkeep).toHaveBeenCalledTimes(1);
	});

	test('setting off: opens the database as today and makes no used Blobs read', async () => {
		const { default: handler } = await import('../../netlify/functions/read-workbooks.mts');
		for (const value of [undefined, '', '0', 'true']) {
			const store = fakeStore();
			storeImpl = () => store;
			runAll.mockClear();
			upkeep.mockClear();
			getDb.mockClear();
			backstopReadSpy.mockClear();
			rememberSyncedGroupsSpy.mockClear();
			vi.stubEnv('READ_ONLY_WHEN_USED', value);
			await handler();
			expect(getDb).toHaveBeenCalled();
			expect(backstopReadSpy).toHaveBeenCalledTimes(1);
			expect(runAll).toHaveBeenCalledTimes(1);
			expect(upkeep).toHaveBeenCalledTimes(1);
			expect(rememberSyncedGroupsSpy).toHaveBeenCalledTimes(1);
			expect(store.get.mock.calls.map((c) => c[0])).not.toContain('used');
		}
	});

	test('setting on, not used (no stamp): logs one fixed line and never opens the database', async () => {
		const store = fakeStore();
		storeImpl = () => store;
		vi.stubEnv('READ_ONLY_WHEN_USED', '1');
		const logs = vi.spyOn(console, 'log').mockImplementation(() => {});
		const { default: handler } = await import('../../netlify/functions/read-workbooks.mts');
		await handler();
		expect(getDb).not.toHaveBeenCalled();
		expect(backstopReadSpy).not.toHaveBeenCalled();
		expect(runAll).not.toHaveBeenCalled();
		expect(upkeep).not.toHaveBeenCalled();
		expect(rememberSyncedGroupsSpy).not.toHaveBeenCalled();
		expect(logs).toHaveBeenCalledWith('read skipped: site not used');
	});

	test('setting on, stamp older than 60 minutes: skips and never opens the database', async () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date('2026-12-20T15:00:00.000Z'));
		const store = fakeStore({ used: '2026-12-20T13:59:59.000Z' });
		storeImpl = () => store;
		vi.stubEnv('READ_ONLY_WHEN_USED', '1');
		const logs = vi.spyOn(console, 'log').mockImplementation(() => {});
		const { default: handler } = await import('../../netlify/functions/read-workbooks.mts');
		await handler();
		expect(getDb).not.toHaveBeenCalled();
		expect(runAll).not.toHaveBeenCalled();
		expect(logs).toHaveBeenCalledWith('read skipped: site not used');
	});

	test('setting on, used within 60 minutes: runs all four steps as today', async () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date('2026-12-20T15:00:00.000Z'));
		const store = fakeStore({ used: '2026-12-20T14:30:00.000Z' });
		storeImpl = () => store;
		vi.stubEnv('READ_ONLY_WHEN_USED', '1');
		const { default: handler } = await import('../../netlify/functions/read-workbooks.mts');
		await handler();
		expect(getDb).toHaveBeenCalled();
		expect(backstopReadSpy).toHaveBeenCalledTimes(1);
		expect(runAll).toHaveBeenCalledTimes(1);
		expect(upkeep).toHaveBeenCalledTimes(1);
		expect(rememberSyncedGroupsSpy).toHaveBeenCalledTimes(1);
	});

	test('setting on, Blobs throws while reading the stamp: falls back and runs as today', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		vi.stubEnv('READ_ONLY_WHEN_USED', '1');
		const { default: handler } = await import('../../netlify/functions/read-workbooks.mts');
		await handler();
		expect(getDb).toHaveBeenCalled();
		expect(backstopReadSpy).toHaveBeenCalledTimes(1);
		expect(runAll).toHaveBeenCalledTimes(1);
		expect(upkeep).toHaveBeenCalledTimes(1);
		expect(rememberSyncedGroupsSpy).toHaveBeenCalledTimes(1);
	});
});
