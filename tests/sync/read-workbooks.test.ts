import { afterEach, describe, expect, test, vi } from 'vitest';

const runAll = vi.fn(async () => []);
const upkeep = vi.fn(async () => {});
const getStore = vi.fn(() => {
	throw new Error('MissingBlobsEnvironmentError');
});

vi.mock('@netlify/blobs', () => ({ getStore }));
vi.mock('../../src/lib/server/mirror/run', async (orig) => ({ ...(await orig<object>()), runAll }));
vi.mock('../../src/lib/server/app/settings', () => ({ upkeep }));
vi.mock('../../src/lib/server/db/client', async () => {
	const { testDb } = await import('../helpers/db');
	const db = await testDb();
	return { getDb: () => db };
});

afterEach(() => vi.restoreAllMocks());

describe('the 15-minute function', () => {
	test('with no Blobs environment (getStore throws), runAll and upkeep still run', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const { default: handler } = await import('../../netlify/functions/read-workbooks.mts');
		await expect(handler()).resolves.toBeUndefined();
		expect(runAll).toHaveBeenCalledTimes(1);
		expect(upkeep).toHaveBeenCalledTimes(1);
	});
});
