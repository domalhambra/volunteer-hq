import { describe, expect, test } from 'vitest';
import { sheetsInHand, sheetsTag, tagWords, withScheduled } from '../../src/lib/schedule/sheetsTag';

const base = { petitionOn: true, has: null, delivered: false, gotBlank: false };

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
	test('petition off: no tag', () => {
		expect(sheetsTag({ ...base, petitionOn: false, has: 'have' })).toBeNull();
	});
});

describe('tagWords and sheetsInHand', () => {
	test('the on-the-way tag says we will contact them, never Tentative (B6, 2026-12-12)', () => {
		expect(tagWords('on-the-way')).toBe('We will contact you to make sure you have sheets.');
		expect(tagWords('in-hand')).toBe('Booked, sheets in hand');
		expect(tagWords('scheduled')).toBe('Booked');
		expect(tagWords(null)).toBe('Booked');
	});
	test('a scheduled drop-off or pickup reads Booked (B7)', () => {
		expect(withScheduled('on-the-way', true)).toBe('scheduled');
		expect(withScheduled('on-the-way', false)).toBe('on-the-way');
		expect(withScheduled('in-hand', true)).toBe('in-hand');
		expect(withScheduled(null, true)).toBeNull();
	});
	test('in hand means have, print, or the tag read without an ask', () => {
		expect(sheetsInHand({ petitionOn: true, has: 'have', delivered: false, gotBlank: false })).toBe(true);
		expect(sheetsInHand({ petitionOn: true, has: 'print', delivered: false, gotBlank: false })).toBe(true);
		expect(sheetsInHand({ petitionOn: true, has: 'pickup', delivered: true, gotBlank: false })).toBe(true);
		expect(sheetsInHand({ petitionOn: true, has: 'pickup', delivered: false, gotBlank: false })).toBe(false);
	});
});
