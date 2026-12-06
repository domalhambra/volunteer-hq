import { describe, expect, test } from 'vitest';
import { COUNT_MAX, isCount, parseCount } from '../../src/lib/schedule/counts';

describe('the shared count rule (re-check 4)', () => {
	test('a count is a whole number from 0 to 10,000', () => {
		expect(COUNT_MAX).toBe(10_000);
		for (const n of [0, 1, 10_000]) expect(isCount(n)).toBe(true);
		for (const n of [-1, 2.5, 10_001, NaN, null, undefined, '3']) expect(isCount(n)).toBe(false);
	});

	test('typed text: blank is null, a count is a number, anything else undefined', () => {
		expect(parseCount('')).toBeNull();
		expect(parseCount('  ')).toBeNull();
		expect(parseCount(null)).toBeNull();
		expect(parseCount('40')).toBe(40);
		expect(parseCount('10001')).toBeUndefined();
		expect(parseCount('many')).toBeUndefined();
		expect(parseCount('2.5')).toBeUndefined();
	});
});
