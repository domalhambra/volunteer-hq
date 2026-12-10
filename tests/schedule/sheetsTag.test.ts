import { describe, expect, test } from 'vitest';
import { sheetsInHand, sheetsTag, tagWords } from '../../src/lib/schedule/sheetsTag';

const base = { petitionOn: true, has: null, delivered: false, gotBlank: false, moreAskedAt: null, reachedAt: null };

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
	test('an open ask for more turns in hand back to on the way', () => {
		const moreAskedAt = new Date('2025-12-02T10:00:00Z');
		expect(sheetsTag({ ...base, has: 'have', moreAskedAt })).toBe('on-the-way');
		expect(sheetsTag({ ...base, gotBlank: true, moreAskedAt })).toBe('on-the-way');
	});
	test('a delivery done after the ask turns the tag back to in hand', () => {
		const moreAskedAt = new Date('2025-12-02T10:00:00Z');
		expect(sheetsTag({ ...base, delivered: true, moreAskedAt, reachedAt: new Date('2025-12-03T16:00:00Z') })).toBe('in-hand');
		// Even for a booking whose own answer was a drop-off still on its way.
		expect(sheetsTag({ ...base, has: 'dropoff', delivered: true, moreAskedAt, reachedAt: new Date('2025-12-02T10:00:01Z') })).toBe('in-hand');
	});
	test('a delivery done before the ask does not', () => {
		const moreAskedAt = new Date('2025-12-02T10:00:00Z');
		expect(sheetsTag({ ...base, delivered: true, moreAskedAt, reachedAt: new Date('2025-12-01T16:00:00Z') })).toBe('on-the-way');
		expect(sheetsTag({ ...base, delivered: true, moreAskedAt, reachedAt: moreAskedAt })).toBe('on-the-way');
	});
	test('petition off: no tag', () => {
		expect(sheetsTag({ ...base, petitionOn: false, has: 'have' })).toBeNull();
	});
});

describe('tagWords and sheetsInHand', () => {
	test('the on-the-way tag reads as tentative', () => {
		expect(tagWords('on-the-way')).toBe("Tentative: we'll call about sheets");
		expect(tagWords('in-hand')).toBe('Booked, sheets in hand');
		expect(tagWords(null)).toBe('Booked');
	});
	test('in hand means have, print, or the tag read without an ask', () => {
		expect(sheetsInHand({ petitionOn: true, has: 'have', delivered: false, gotBlank: false })).toBe(true);
		expect(sheetsInHand({ petitionOn: true, has: 'print', delivered: false, gotBlank: false })).toBe(true);
		expect(sheetsInHand({ petitionOn: true, has: 'pickup', delivered: true, gotBlank: false })).toBe(true);
		expect(sheetsInHand({ petitionOn: true, has: 'pickup', delivered: false, gotBlank: false })).toBe(false);
	});
});
