import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Keep } from '../../src/lib/server/sync/watch';

const getDb = vi.fn(() => ({ madeUpDb: true }));
const checkWorkbooksSpy = vi.fn(async (_opts: { keep: Keep; openDb: () => unknown }) => []);

type FakeStore = {
	get: ReturnType<typeof vi.fn>;
	set: ReturnType<typeof vi.fn>;
	delete: ReturnType<typeof vi.fn>;
};

let store: FakeStore;
const getStore = vi.fn(() => store);

vi.mock('@netlify/blobs', () => ({ getStore }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb }));
vi.mock('../../src/lib/server/sync/watch', async (orig) => {
	const actual = await orig<typeof import('../../src/lib/server/sync/watch')>();
	return {
		...actual,
		checkWorkbooks: (opts: Parameters<typeof actual.checkWorkbooks>[0]) => checkWorkbooksSpy(opts)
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
	store = fakeStore({ groups: '[]' });
	getStore.mockClear();
	getDb.mockClear();
	checkWorkbooksSpy.mockClear();
});

afterEach(() => {
	vi.restoreAllMocks();
});

describe('the minute check-workbooks function', () => {
	test('calls checkWorkbooks with the sync-watch blob store and getDb', async () => {
		const { default: handler, config } = await import('../../netlify/functions/check-workbooks.mts');
		expect(config).toEqual({ schedule: '* * * * *' });

		await expect(handler()).resolves.toBeUndefined();
		expect(checkWorkbooksSpy).toHaveBeenCalledTimes(1);

		const [{ keep, openDb }] = checkWorkbooksSpy.mock.calls[0];
		expect(openDb).toBe(getDb);

		// Confirm keep is backed by the strong sync-watch Blobs store.
		expect(await keep.get('groups')).toBe('[]');
		await keep.set('seen:made-up', '2026-12-21T00:00:00.000Z');
		expect(await keep.get('seen:made-up')).toBe('2026-12-21T00:00:00.000Z');
		await keep.delete('seen:made-up');
		expect(await keep.get('seen:made-up')).toBeNull();
		expect(getStore).toHaveBeenCalledWith({ name: 'sync-watch', consistency: 'strong' });
	});
});
