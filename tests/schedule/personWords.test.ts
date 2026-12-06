import { describe, expect, test } from 'vitest';
import type { PersonOnShift } from '../../src/lib/server/app/schedule';
import { personWords, statusWord, stillNew } from '../../src/lib/schedule/personWords';

// A made-up Thursday; the shift is tomorrow unless a case says otherwise.
const TODAY = '2026-12-03';
const TOMORROW = '2026-12-04';
const ZONE = 'America/New_York';

function person(over: Partial<PersonOnShift>): PersonOnShift {
	return {
		bookingKey: 'b1',
		personKey: 'email:avery@example.org',
		name: 'Avery Example',
		short: 'Avery E.',
		state: 'booked',
		cancelReason: null,
		plusOne: false,
		askedAt: null,
		attendance: null,
		afterDone: false,
		signatures: null,
		shiftDate: TOMORROW,
		isNew: false,
		source: 'workbook',
		sheet: null,
		...over
	};
}

describe('personWords', () => {
	test('a confirmed person is Confirmed', () => {
		expect(personWords(person({ state: 'confirmed' }), TODAY, ZONE)).toBe('Confirmed');
	});

	test('booked for tomorrow and not confirmed: has not answered the reminder', () => {
		expect(personWords(person({ state: 'booked' }), TODAY, ZONE)).toBe('Booked. Has not answered the reminder yet');
	});

	test('booked for a later day is just Booked', () => {
		expect(personWords(person({ state: 'booked', shiftDate: '2026-12-09' }), TODAY, ZONE)).toBe('Booked');
	});

	test('pencilled in says the weekday it was asked', () => {
		// Wednesday, November 25, at noon in the zone.
		const askedAt = new Date('2026-11-25T17:00:00Z');
		expect(personWords(person({ state: 'pencilled', askedAt, shiftDate: '2026-12-09' }), '2026-11-28', ZONE)).toBe('Asked Wednesday');
	});

	test('the weekday comes from the group zone, not UTC', () => {
		// 11:30 pm Wednesday in New York is already Thursday in UTC.
		const askedAt = new Date('2026-11-26T04:30:00Z');
		expect(personWords(person({ state: 'pencilled', askedAt }), '2026-11-28', ZONE)).toBe('Asked Wednesday');
	});

	test('asked today, or more than a week ago, says so plainly', () => {
		expect(personWords(person({ state: 'pencilled', askedAt: new Date('2026-12-03T15:00:00Z') }), TODAY, ZONE)).toBe('Asked today');
		expect(personWords(person({ state: 'pencilled', askedAt: new Date('2026-11-20T15:00:00Z') }), TODAY, ZONE)).toBe('Asked Nov 20');
	});

	test('pencilled in with no ask time is Tentative', () => {
		expect(personWords(person({ state: 'pencilled' }), TODAY, ZONE)).toBe('Tentative');
	});

	test('a new person who picked the spot on the sign-up page', () => {
		expect(personWords(person({ source: 'signup', isNew: true }), TODAY, ZONE)).toBe('New. Picked this spot online');
		expect(personWords(person({ source: 'signup', isNew: true, shiftDate: '2026-12-09' }), TODAY, ZONE)).toBe('New. Picked this spot online');
	});

	test('a sign-up from someone already known reads as any booking', () => {
		expect(personWords(person({ source: 'signup', isNew: false, shiftDate: '2026-12-09' }), TODAY, ZONE)).toBe('Booked');
	});

	test('confirmed outranks new', () => {
		expect(personWords(person({ state: 'confirmed', source: 'signup', isNew: true }), TODAY, ZONE)).toBe('Confirmed');
	});

	test('the zone defaults to UTC', () => {
		expect(personWords(person({ state: 'pencilled', askedAt: new Date('2026-12-02T12:00:00Z') }), TODAY)).toBe('Asked Wednesday');
	});

	test('a signup who is no longer new does not say New', () => {
		expect(personWords(person({ source: 'signup', isNew: false }), TODAY, ZONE)).not.toMatch(/^New/);
	});
});

describe('stillNew', () => {
	test('is new only while flagged, never contacted and never booked', () => {
		expect(stillNew({ isNew: true, contacts: 0, heldOrPast: 0 })).toBe(true);
		expect(stillNew({ isNew: true, contacts: 1, heldOrPast: 0 })).toBe(false);
		expect(stillNew({ isNew: true, contacts: 0, heldOrPast: 1 })).toBe(false);
		expect(stillNew({ isNew: false, contacts: 0, heldOrPast: 0 })).toBe(false);
	});
});

describe('statusWord', () => {
	test.each([
		['confirmed', { state: 'confirmed' }, 'Confirmed'],
		['booked for tomorrow, not answered', { state: 'booked' }, 'No reply'],
		['booked for today, not answered', { state: 'booked', shiftDate: TODAY }, 'No reply'],
		['booked for two days out, not answered', { state: 'booked', shiftDate: '2026-12-05' }, 'No reply'],
		['booked for a later day', { state: 'booked', shiftDate: '2026-12-06' }, 'Booked'],
		['pencilled in', { state: 'pencilled' }, 'Tentative'],
		['pencilled in, asked', { state: 'pencilled', askedAt: new Date('2026-12-02T15:00:00Z') }, 'Tentative'],
		['picked online and still new', { state: 'pencilled', source: 'signup', isNew: true }, 'New'],
		['picked online, no longer new', { state: 'pencilled', source: 'signup', isNew: false }, 'Tentative'],
		['confirmed outranks new', { state: 'confirmed', source: 'signup', isNew: true }, 'Confirmed']
	] as const)('%s', (_name, over, word) => {
		expect(statusWord(person(over as Partial<PersonOnShift>), TODAY, ZONE)).toBe(word);
	});

});
