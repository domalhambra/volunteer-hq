import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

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

function fakeStore(): FakeStore {
	return {
		get: vi.fn(async () => null),
		set: vi.fn(async () => {}),
		delete: vi.fn(async () => {})
	};
}

function makeEvent(pathname: string, waitUntil?: (promise: Promise<unknown>) => void) {
	return {
		url: new URL(`https://example.test${pathname}`),
		locals: {} as App.Locals,
		cookies: { get: () => undefined },
		platform: waitUntil ? { context: { waitUntil } } : undefined
	};
}

const okResolve = async () => new Response('ok', { status: 200 });

beforeEach(() => {
	vi.resetModules();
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

describe('the server hook', () => {
	test('setting off: makes no Blobs call on page requests', async () => {
		const store = fakeStore();
		storeImpl = () => store;
		const { handle } = await import('../../src/hooks.server');
		for (const value of [undefined, '', '0', 'true']) {
			vi.stubEnv('READ_ONLY_WHEN_USED', value);
			const res = await handle({ event: makeEvent('/schedule') as never, resolve: okResolve });
			expect(res.status).toBe(200);
		}
		expect(getStore).not.toHaveBeenCalled();
		expect(store.set).not.toHaveBeenCalled();
	});

	test('setting on: a request to /warm does not stamp', async () => {
		vi.stubEnv('READ_ONLY_WHEN_USED', '1');
		const store = fakeStore();
		storeImpl = () => store;
		const { handle } = await import('../../src/hooks.server');
		const res = await handle({ event: makeEvent('/warm') as never, resolve: okResolve });
		expect(res.status).toBe(200);
		expect(getStore).not.toHaveBeenCalled();
		expect(store.set).not.toHaveBeenCalled();
	});

	test('setting on: stamps on another path without reading Blobs or delaying the request', async () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date('2026-12-20T15:00:00.000Z'));
		vi.stubEnv('READ_ONLY_WHEN_USED', '1');
		let finishWrite!: () => void;
		const store = fakeStore();
		store.set.mockImplementation(
			() =>
				new Promise<void>((resolve) => {
					finishWrite = resolve;
				})
		);
		storeImpl = () => store;
		const waited: Promise<unknown>[] = [];
		const { handle } = await import('../../src/hooks.server');
		const res = await handle({
			event: makeEvent('/schedule', (p) => waited.push(p)) as never,
			resolve: okResolve
		});
		expect(res.status).toBe(200);
		expect(store.get).not.toHaveBeenCalled();
		expect(store.set).toHaveBeenCalledTimes(1);
		expect(store.set).toHaveBeenCalledWith('used', '2026-12-20T15:00:00.000Z');
		expect(waited).toHaveLength(1);
		finishWrite();
		await waited[0];
	});

	test('setting on: a second request inside 10 minutes does not stamp again, and one after 10 minutes does', async () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date('2026-12-20T15:00:00.000Z'));
		vi.stubEnv('READ_ONLY_WHEN_USED', '1');
		const store = fakeStore();
		storeImpl = () => store;
		const { handle } = await import('../../src/hooks.server');

		await handle({ event: makeEvent('/schedule') as never, resolve: okResolve });
		vi.advanceTimersByTime(9 * 60 * 1000 + 59 * 1000);
		await handle({ event: makeEvent('/v/made-up-token') as never, resolve: okResolve });
		expect(store.set).toHaveBeenCalledTimes(1);
		expect(store.get).not.toHaveBeenCalled();

		vi.advanceTimersByTime(1000);
		await handle({ event: makeEvent('/v/made-up-token') as never, resolve: okResolve });
		expect(store.set).toHaveBeenCalledTimes(2);
		expect(store.set).toHaveBeenLastCalledWith('used', '2026-12-20T15:10:00.000Z');
	});

	test('setting on: a Blobs failure does not fail the request and logs one fixed line', async () => {
		vi.stubEnv('READ_ONLY_WHEN_USED', '1');
		const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
		const waited: Promise<unknown>[] = [];
		const { handle } = await import('../../src/hooks.server');
		const res = await handle({
			event: makeEvent('/schedule', (p) => waited.push(p)) as never,
			resolve: okResolve
		});
		expect(res.status).toBe(200);
		await Promise.all(waited);
		expect(errors).toHaveBeenCalledTimes(1);
		expect(errors).toHaveBeenCalledWith('used time not saved');
	});
});
