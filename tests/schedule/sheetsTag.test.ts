import { describe, expect, test } from 'vitest';
import { sheetsTag } from '../../src/lib/schedule/sheetsTag';

const base = { petitionOn: true, has: null, delivered: false, gotBlank: false, moreAskedAt: null, bookedAt: new Date('2025-12-01T10:00:00Z') };

describe('sheetsTag (4.4)', () => {
	test('"I already have sheets" is in hand', () => {
		expect(sheetsTag({ ...base, has: 'have' })).toBe('in-hand');
	});
	test('a done delivery is in hand', () => {
		expect(sheetsTag({ ...base, delivered: true })).toBe('in-hand');
	});
	test('their own "I got them" is in hand', () => {
		expect(sheetsTag({ ...base, gotBlank: true })).toBe('in-hand');
	});
	test('any other booking is on the way', () => {
		expect(sheetsTag(base)).toBe('on-the-way');
		expect(sheetsTag({ ...base, has: 'dropoff' })).toBe('on-the-way');
	});
	test('asking for more after booking turns in hand back to on the way', () => {
		const moreAskedAt = new Date('2025-12-02T10:00:00Z');
		expect(sheetsTag({ ...base, has: 'have', moreAskedAt })).toBe('on-the-way');
		expect(sheetsTag({ ...base, delivered: true, moreAskedAt })).toBe('on-the-way');
	});
	test('an ask from before the booking does not turn it back', () => {
		expect(sheetsTag({ ...base, has: 'have', moreAskedAt: new Date('2025-11-30T10:00:00Z') })).toBe('in-hand');
	});
	test('petition off: no tag', () => {
		expect(sheetsTag({ ...base, petitionOn: false, has: 'have' })).toBeNull();
	});
});
