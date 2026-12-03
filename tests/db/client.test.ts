import { afterEach, describe, expect, test, vi } from 'vitest';
import { makePool, poolErrorKind } from '../../src/lib/server/db/client';

// Made up: never a real database. Building the pool does not connect.
const URL = 'postgres://made-up:made-up@made-up.example.invalid/made-up';

afterEach(() => vi.restoreAllMocks());

describe('the database pool', () => {
	test('an error on an idle connection is logged by kind and does not throw', async () => {
		const lines: string[] = [];
		vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
			lines.push(args.map(String).join(' '));
		});
		const pool = makePool(URL);
		const error = Object.assign(new Error('terminating connection: Made-up Value 202-555-0101'), {
			code: '57P01'
		});
		expect(() => pool.emit('error', error)).not.toThrow();
		expect(lines).toEqual(['database pool error: 57P01']);
		await pool.end();
	});

	test('idle connections are closed after a short time', async () => {
		const pool = makePool(URL);
		expect((pool as unknown as { options: { idleTimeoutMillis: number } }).options.idleTimeoutMillis).toBeLessThanOrEqual(10_000);
		await pool.end();
	});

	test('the kind is the code, else the name, never the message', () => {
		expect(poolErrorKind(Object.assign(new Error('a value'), { code: 'ECONNRESET' }))).toBe('ECONNRESET');
		expect(poolErrorKind(new TypeError('a value'))).toBe('TypeError');
		expect(poolErrorKind('a value')).toBe('unknown');
		expect(poolErrorKind(null)).toBe('unknown');
	});
});
