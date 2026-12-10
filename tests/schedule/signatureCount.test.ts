import { describe, expect, test } from 'vitest';
import { bestCount, sumKnown } from '../../src/lib/schedule/signatureCount';

describe('the most validated count of a stack (L-18)', () => {
	const none = { verified: null, counted: null, reported: null };
	test('verified only', () => {
		expect(bestCount({ ...none, verified: 28 })).toEqual({ n: 28, from: 'verified' });
	});
	test('counted only', () => {
		expect(bestCount({ ...none, counted: 31 })).toEqual({ n: 31, from: 'counted' });
	});
	test('reported only', () => {
		expect(bestCount({ ...none, reported: 30 })).toEqual({ n: 30, from: 'reported' });
	});
	test('all three: verified wins', () => {
		expect(bestCount({ verified: 28, counted: 31, reported: 30 })).toEqual({ n: 28, from: 'verified' });
	});
	test('none: no count', () => {
		expect(bestCount(none)).toBeNull();
	});
	test('counted differing from reported: counted wins', () => {
		expect(bestCount({ verified: null, counted: 12, reported: 40 })).toEqual({ n: 12, from: 'counted' });
	});
	test('a zero is a count, not a blank', () => {
		expect(bestCount({ verified: 0, counted: 31, reported: 30 })).toEqual({ n: 0, from: 'verified' });
		expect(bestCount({ verified: null, counted: 0, reported: 30 })).toEqual({ n: 0, from: 'counted' });
	});
	test('sumKnown: null when nothing is known', () => {
		expect(sumKnown([])).toBeNull();
		expect(sumKnown([null, undefined])).toBeNull();
		expect(sumKnown([null, 4, 3])).toBe(7);
	});
});
