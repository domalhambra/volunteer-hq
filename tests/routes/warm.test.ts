import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const held = vi.hoisted(() => ({ execute: null as unknown as ReturnType<typeof vi.fn> }));
const getDb = vi.hoisted(() => vi.fn(() => ({ execute: held.execute })));
vi.mock('../../src/lib/server/db/client', async (orig) => ({ ...(await orig<object>()), getDb }));
import { GET } from '../../src/routes/warm/+server';

const call = () => GET({} as never) as Promise<Response>;
const text = (query: unknown) => new PgDialect().sqlToQuery(query as SQL).sql;

beforeEach(() => {
	held.execute = vi.fn(async () => ({ rows: [] }));
	getDb.mockClear();
});
afterEach(() => {
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
});

describe('the /warm route', () => {
	test('warm answers 204 with no body and no-store', async () => {
		vi.stubEnv('KEEP_DB_WARM', '');
		const res = await call();
		expect(res.status).toBe(204);
		expect(res.headers.get('cache-control')).toBe('no-store');
		expect(res.headers.get('x-robots-tag')).toBe('noindex');
		expect(await res.text()).toBe('');
	});

	test('warm never opens the database unless KEEP_DB_WARM is 1', async () => {
		vi.stubEnv('KEEP_DB_WARM', undefined);
		expect((await call()).status).toBe(204);
		for (const value of ['0', 'true']) {
			vi.stubEnv('KEEP_DB_WARM', value);
			expect((await call()).status).toBe(204);
		}
		expect(getDb).not.toHaveBeenCalled();
		expect(held.execute).not.toHaveBeenCalled();
	});

	test('warm runs one select when KEEP_DB_WARM is 1', async () => {
		vi.stubEnv('KEEP_DB_WARM', '1');
		expect((await call()).status).toBe(204);
		expect(held.execute).toHaveBeenCalledTimes(1);
		expect(text(held.execute.mock.calls[0][0])).toBe('select 1');
	});

	test('a database error still answers 204', async () => {
		vi.stubEnv('KEEP_DB_WARM', '1');
		const error = Object.assign(new Error('terminating connection, postgres://user:pw@host/db'), {
			code: '57P01'
		});
		held.execute = vi.fn(async () => {
			throw error;
		});
		const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
		const res = await call();
		expect(res.status).toBe(204);
		expect(logged).toHaveBeenCalledTimes(1);
		const line = logged.mock.calls[0].map(String).join(' ');
		expect(line).toContain('57P01');
		expect(line).not.toContain('postgres://');
	});
});
