import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { pingWarm } from '../../src/lib/server/warm';

let lines: string[];

beforeEach(() => {
	lines = [];
	const keep = (...args: unknown[]) => void lines.push(args.map(String).join(' '));
	vi.spyOn(console, 'log').mockImplementation(keep);
	vi.spyOn(console, 'error').mockImplementation(keep);
});
afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe('the keep-warm ping', () => {
	test("pings the site's warm route", async () => {
		const fakeFetch = vi.fn(async () => new Response(null, { status: 204 }));
		await expect(pingWarm({ URL: 'https://example.test' }, fakeFetch as typeof fetch)).resolves.toBe('pinged');
		expect(fakeFetch).toHaveBeenCalledTimes(1);
		const [url, init] = fakeFetch.mock.calls[0] as unknown as [string, RequestInit];
		expect(url).toBe('https://example.test/warm');
		expect(init.method ?? 'GET').toBe('GET');
		expect(lines).toEqual(['keep-warm: 204']);
	});

	test('a trailing slash on the site address is trimmed', async () => {
		const fakeFetch = vi.fn(async () => new Response(null, { status: 204 }));
		await pingWarm({ URL: 'https://example.test/' }, fakeFetch as typeof fetch);
		expect((fakeFetch.mock.calls[0] as unknown as [string])[0]).toBe('https://example.test/warm');
	});

	test('no URL means no ping', async () => {
		const fakeFetch = vi.fn();
		await expect(pingWarm({}, fakeFetch as typeof fetch)).resolves.toBe('no-url');
		expect(fakeFetch).not.toHaveBeenCalled();
		expect(lines).toHaveLength(1);
		expect(lines[0]).toContain('keep-warm: no URL');
	});

	test('a slow site is given up on after 5 seconds', async () => {
		vi.useFakeTimers();
		let signal: AbortSignal | undefined;
		const neverSettles = vi.fn((_url: string, init?: RequestInit) => {
			signal = init?.signal ?? undefined;
			return new Promise<Response>(() => {});
		});
		const result = pingWarm({ URL: 'https://example.test' }, neverSettles as unknown as typeof fetch);
		await vi.advanceTimersByTimeAsync(5000);
		await expect(result).resolves.toBe('failed');
		expect(signal?.aborted).toBe(true);
		expect(lines).toHaveLength(1);
	});

	test('a failed ping does not throw', async () => {
		const rejects = vi.fn(async () => {
			throw new TypeError('fetch failed for https://example.test/warm?x=1');
		});
		await expect(pingWarm({ URL: 'https://example.test' }, rejects as typeof fetch)).resolves.toBe('failed');
		expect(lines).toHaveLength(1);
		expect(lines[0]).toContain('TypeError');
		expect(lines[0]).not.toContain('/warm');
		expect(lines[0]).not.toContain('x=1');
	});

	test('a server error is a failed ping, logged by its status', async () => {
		const fakeFetch = vi.fn(async () => new Response('oops', { status: 502 }));
		await expect(pingWarm({ URL: 'https://example.test' }, fakeFetch as typeof fetch)).resolves.toBe('failed');
		expect(lines).toEqual(['keep-warm: 502']);
	});

	test("the schedule matches the read's hours", async () => {
		const { config } = await import('../../netlify/functions/keep-warm.mts');
		expect(config.schedule).toBe('*/5 0-4,11-23 * * *');
	});
});
