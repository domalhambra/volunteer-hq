import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Keep } from '../../src/lib/server/sync/watch';
import { USED_KEY, USED_WINDOW_MS, markUsed, readOnlyWhenUsed, usedRecently } from '../../src/lib/server/sync/used';

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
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

describe('readOnlyWhenUsed', () => {
	test('is true only when READ_ONLY_WHEN_USED is exactly 1', () => {
		vi.stubEnv('READ_ONLY_WHEN_USED', undefined);
		expect(readOnlyWhenUsed()).toBe(false);
		for (const value of ['', '0', 'true', 'yes', ' 1', '1 ']) {
			vi.stubEnv('READ_ONLY_WHEN_USED', value);
			expect(readOnlyWhenUsed()).toBe(false);
		}
		vi.stubEnv('READ_ONLY_WHEN_USED', '1');
		expect(readOnlyWhenUsed()).toBe(true);
	});
});

describe('markUsed', () => {
	test('writes the ISO timestamp under the used key', async () => {
		const keep = memoryKeep();
		const at = new Date('2026-12-20T15:00:00.000Z');
		await markUsed(keep, at);
		expect(keep.data.get(USED_KEY)).toBe('2026-12-20T15:00:00.000Z');
	});

	test('swallows a Blobs error and logs one fixed line', async () => {
		const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
		const keep: Keep = {
			get: async () => null,
			set: async () => {
				throw new Error('store failed for https://example.test/secret');
			},
			delete: async () => {}
		};
		await expect(markUsed(keep, new Date('2026-12-20T15:00:00.000Z'))).resolves.toBeUndefined();
		expect(errors).toHaveBeenCalledTimes(1);
		expect(errors).toHaveBeenCalledWith('used time not saved');
	});
});

describe('usedRecently', () => {
	const base = new Date('2026-12-20T15:00:00.000Z');

	test('returns false when no stamp is stored or the value is unparseable', async () => {
		expect(await usedRecently(memoryKeep(), base)).toBe(false);
		expect(await usedRecently(memoryKeep({ [USED_KEY]: '' }), base)).toBe(false);
		expect(await usedRecently(memoryKeep({ [USED_KEY]: 'not-a-timestamp' }), base)).toBe(false);
	});

	test('returns true within the 60-minute window and false once older', async () => {
		expect(USED_WINDOW_MS).toBe(60 * 60 * 1000);
		const keep = memoryKeep({ [USED_KEY]: base.toISOString() });
		expect(await usedRecently(keep, base)).toBe(true);
		expect(await usedRecently(keep, new Date(base.getTime() + 30 * 60 * 1000))).toBe(true);
		expect(await usedRecently(keep, new Date(base.getTime() + USED_WINDOW_MS))).toBe(true);
		expect(await usedRecently(keep, new Date(base.getTime() + USED_WINDOW_MS + 1))).toBe(false);
		expect(await usedRecently(keep, new Date(base.getTime() - 60 * 1000))).toBe(true);
	});

	test('returns true and logs one fixed line when Blobs throws', async () => {
		const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
		const keep: Keep = {
			get: async () => {
				throw new Error('MissingBlobsEnvironmentError https://example.test');
			},
			set: async () => {},
			delete: async () => {}
		};
		expect(await usedRecently(keep, base)).toBe(true);
		expect(errors).toHaveBeenCalledTimes(1);
		expect(errors).toHaveBeenCalledWith('used time not read');
	});
});
