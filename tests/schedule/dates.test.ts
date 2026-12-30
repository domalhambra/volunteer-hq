import { describe, expect, test } from 'vitest';
import {
	addDays,
	dateWords,
	dayWords,
	mondayOf,
	monthDayOrdinal,
	shortName,
	shortWeekdayDateWords,
	timeRange,
	timeWords,
	todayIn,
	whenPhrase,
	weekday,
	zonedInstant
} from '../../src/lib/schedule/dates';

describe('dates in the group zone', () => {
	test('today is the date in the zone, not in UTC', () => {
		// 03:00 UTC on the 4th is still the 3rd in New York.
		expect(todayIn('America/New_York', new Date('2025-12-04T03:00:00Z'))).toBe('2025-12-03');
		expect(todayIn('UTC', new Date('2025-12-04T03:00:00Z'))).toBe('2025-12-04');
		expect(todayIn('Not/AZone', new Date('2025-12-04T03:00:00Z'))).toBe('2025-12-04');
	});

	test('adding days crosses months and years', () => {
		expect(addDays('2025-12-31', 1)).toBe('2026-01-01');
		expect(addDays('2025-03-01', -1)).toBe('2025-02-28');
	});

	test('Monday is 1 and Sunday is 7; a week starts on Monday', () => {
		expect(weekday('2025-12-01')).toBe(1);
		expect(weekday('2025-12-07')).toBe(7);
		expect(mondayOf('2025-12-07')).toBe('2025-12-01');
		expect(mondayOf('2025-12-01')).toBe('2025-12-01');
	});

	test('a local time becomes the right instant', () => {
		expect(zonedInstant('2025-12-04', '09:00', 'America/New_York').toISOString()).toBe(
			'2025-12-04T14:00:00.000Z'
		);
		expect(zonedInstant('2025-07-04', '09:00', 'America/New_York').toISOString()).toBe(
			'2025-07-04T13:00:00.000Z'
		);
	});
});

describe('words', () => {
	test('a date and a short day', () => {
		expect(dateWords('2025-12-04')).toBe('Thursday, December 4');
		expect(dayWords('2025-12-04')).toBe('Thu 4');
		expect(shortWeekdayDateWords('2025-12-19')).toBe('Fri, Dec 19');
		expect(shortWeekdayDateWords('2026-12-19')).toBe('Sat, Dec 19');
	});

	test('month and ordinal day handles st, nd, rd, and teens', () => {
		expect(monthDayOrdinal('2025-12-01')).toBe('December 1st');
		expect(monthDayOrdinal('2025-12-02')).toBe('December 2nd');
		expect(monthDayOrdinal('2025-12-03')).toBe('December 3rd');
		expect(monthDayOrdinal('2025-12-04')).toBe('December 4th');
		expect(monthDayOrdinal('2025-12-10')).toBe('December 10th');
		expect(monthDayOrdinal('2025-12-11')).toBe('December 11th');
		expect(monthDayOrdinal('2025-12-12')).toBe('December 12th');
		expect(monthDayOrdinal('2025-12-13')).toBe('December 13th');
		expect(monthDayOrdinal('2025-12-21')).toBe('December 21st');
		expect(monthDayOrdinal('2025-12-22')).toBe('December 22nd');
		expect(monthDayOrdinal('2025-12-23')).toBe('December 23rd');
		expect(monthDayOrdinal('2025-12-31')).toBe('December 31st');
	});

	test('a time range drops the first am or pm when both halves match', () => {
		expect(timeWords('10:00', '12:00')).toBe('10 am to noon');
		expect(timeWords('09:00', '13:00')).toBe('9 am to 1 pm');
		expect(timeWords('16:00', '18:00')).toBe('4 to 6 pm');
		expect(timeWords('16:30', '18:00')).toBe('4:30 to 6 pm');
		expect(timeWords('09:00', '11:00')).toBe('9 to 11 am');
		expect(timeWords('00:00', '01:00')).toBe('midnight to 1 am');
	});

	test('timeRange uses an en dash with no spaces and shows the start alone when there is no end', () => {
		expect(timeRange('09:00', '10:00')).toBe('9–10 am');
		expect(timeRange('11:00', '13:00')).toBe('11 am–1 pm');
		expect(timeRange('10:00', '12:00')).toBe('10 am–noon');
		expect(timeRange('16:00', '18:00')).toBe('4–6 pm');
		expect(timeRange('11:30', '13:30')).toBe('11:30 am–1:30 pm');
		expect(timeRange('12:00', '14:00')).toBe('noon–2 pm');
		expect(timeRange('00:00', '01:00')).toBe('midnight–1 am');
		expect(timeRange('09:45', '')).toBe('9:45 am');
		expect(timeRange('12:00', '')).toBe('noon');
		expect(timeRange('00:00', '')).toBe('midnight');
	});

	test('a short name is the first name and an initial', () => {
		expect(shortName('Avery Example')).toBe('Avery E.');
		expect(shortName('  Avery  ')).toBe('Avery');
		expect(shortName('Mary Ann de Example')).toBe('Mary E.');
		expect(shortName(null)).toBe('Someone');
	});
});

describe('whenPhrase (B9)', () => {
	test('a bare ISO date reads as the app\'s date words; any other text stays as typed', () => {
		expect(whenPhrase('2026-12-07')).toBe('on Mon Dec 7');
		expect(whenPhrase(' 2026-12-08 ')).toBe('on Tue Dec 8');
		expect(whenPhrase('after 5 pm')).toBe('after 5 pm');
		expect(whenPhrase('Saturday, 2026-12-07')).toBe('Saturday, 2026-12-07');
	});
});
