import { describe, expect, test } from 'vitest';
import {
	ALL_DAYS,
	buildPlacesSuggestCells,
	formatSuggestDate,
	formatSuggestNotes,
	readDays,
	resolveSuggestedName,
	SUGGEST_TIMES,
	suggestArea,
	suggestQuadrant,
	timeMinutes,
	workbookTime
} from '../../src/lib/schedule/suggestPlace';

describe('suggestPlace helpers', () => {
	test('SUGGEST_TIMES starts at 7:00 AM in half-hour steps through 11:30 PM', () => {
		expect(SUGGEST_TIMES[0]).toBe('7:00 AM');
		expect(SUGGEST_TIMES[1]).toBe('7:30 AM');
		expect(SUGGEST_TIMES).toContain('12:00 PM');
		expect(SUGGEST_TIMES.at(-1)).toBe('11:30 PM');
		expect(timeMinutes('9:00 AM')).toBeLessThan(timeMinutes('1:30 PM')!);
		expect(timeMinutes('8:00 AM')).toBe(timeMinutes('8:00 AM'));
		expect(timeMinutes('not a time')).toBeNull();
	});

	test('resolveSuggestedName adds (suggested) only on trimmed case-insensitive match', () => {
		const existing = ['  Example Market ', 'Sample Library', 'Test Plaza'];
		expect(resolveSuggestedName('example market', existing)).toBe('example market (suggested)');
		expect(resolveSuggestedName('  Sample Library  ', existing)).toBe('Sample Library (suggested)');
		expect(resolveSuggestedName('Fresh Bakery', existing)).toBe('Fresh Bakery');
	});

	test('formatSuggestDate formats short weekday, short month and day', () => {
		expect(formatSuggestDate('2026-12-14')).toBe('Mon, Dec 14');
		expect(formatSuggestDate('2026-12-19')).toBe('Sat, Dec 19');
	});

	test('formatSuggestNotes uses en dash between times and appends Note when given', () => {
		expect(
			formatSuggestNotes({
				first: 'Avery',
				todayIso: '2026-12-14',
				goDate: '2026-12-19',
				from: '10:00 AM',
				to: '1:00 PM'
			})
		).toBe('Suggested by Avery on Mon, Dec 14 for Sat, Dec 19, 10am\u20131pm.');

		expect(
			formatSuggestNotes({
				first: 'Avery',
				todayIso: '2026-12-14',
				goDate: '2026-12-19',
				from: '10:00 AM',
				to: '1:00 PM',
				note: 'Busy Saturday morning crowd\nNear the east entrance'
			})
		).toBe(
			'Suggested by Avery on Mon, Dec 14 for Sat, Dec 19, 10am\u20131pm. Note: Busy Saturday morning crowd Near the east entrance'
		);

		expect(
			formatSuggestNotes({
				first: 'Blake',
				todayIso: '2026-12-14',
				goDate: '2026-12-20'
			})
		).toBe('Suggested by Blake on Mon, Dec 14 for Sun, Dec 20.');
	});

	test('suggestArea leaves Not sure blank and keeps Ward 1..8', () => {
		expect(suggestArea('Not sure')).toBe('');
		expect(suggestArea('')).toBe('');
		expect(suggestArea('Ward 4')).toBe('Ward 4');
	});

	test('workbookTime writes a time as Places\' own menus word it (Dennis, 2026-12-26)', () => {
		expect(workbookTime('2:00 PM')).toBe('2pm');
		expect(workbookTime('7:00 AM')).toBe('7am');
		expect(workbookTime('10:30 AM')).toBe('10:30am');
		expect(workbookTime('12:00 PM')).toBe('12pm');
		expect(workbookTime('12:30 PM')).toBe('12:30pm');
		expect(workbookTime('not a time')).toBe('');
		// Every time on the form is worded like the menus: no space, no :00, lower case.
		for (const t of SUGGEST_TIMES) expect(workbookTime(t), t).toMatch(/^([1-9]|1[0-2])(:30)?(am|pm)$/);
	});

	test('suggestQuadrant reads the quadrant an address names, and leaves it blank when there is none or two', () => {
		for (const [address, quadrant] of [
			['123 Cedar St NW', 'NW'],
			['45 Pine St ne, Washington, DC', 'NE'],
			['45 Pine St S.E., Suite 4', 'SE'],
			['9 Oak Ave Southwest', 'SW'],
			['9 Oak Ave SW Unit 2', 'SW'],
			['400 Pine Ave', ''],
			['Newport Plaza', ''],
			['NW corner of Pine St SE', ''],
			['', ''],
			[null, '']
		] as const) {
			expect(suggestQuadrant(address), String(address)).toBe(quadrant);
		}
	});

	test('buildPlacesSuggestCells formats a regular spot and omits send, priority and automatic columns', () => {
		const cells = buildPlacesSuggestCells({
			input: {
				name: 'Cedar Grocery',
				kind: 'location',
				address: '123 Cedar St NW',
				ward: 'Ward 3',
				days: ['Sat', 'Wed', 'Mon'],
				goDate: '2026-12-19',
				from: '9:00 AM',
				to: '12:30 PM',
				note: 'Lots of foot traffic'
			},
			writtenName: 'Cedar Grocery',
			firstName: 'Avery',
			todayIso: '2026-12-14'
		});
		expect(cells).toEqual({
			Name: 'Cedar Grocery',
			Type: 'Location',
			Status: 'Suggested',
			Area: 'Ward 3',
			Address: '123 Cedar St NW',
			Quadrant: 'NW',
			'Days (locations)': 'Mon, Wed, Sat',
			'Start time': '9am',
			'End time': '12:30pm',
			Notes: 'Suggested by Avery on Mon, Dec 14 for Sat, Dec 19, 9am\u201312:30pm. Note: Lots of foot traffic'
		});
		expect('Send volunteers' in cells).toBe(false);
		expect('Priority' in cells).toBe(false);
		// How many people a place needs is the organizer's call (2026-12-27).
		expect('Spots per shift' in cells).toBe(false);
		expect('Hours' in cells).toBe(false);
		expect('Date (events)' in cells).toBe(false);
	});

	test('buildPlacesSuggestCells formats a one-time event with Date (events) and omits Area for Not sure', () => {
		const cells = buildPlacesSuggestCells({
			input: {
				name: 'Winter Market',
				kind: 'event',
				address: '400 Pine Ave',
				ward: 'Not sure',
				eventDate: '2026-12-20',
				goDate: '2026-12-20',
				from: '11:00 AM',
				to: '3:00 PM'
			},
			writtenName: 'Winter Market (suggested)',
			firstName: 'Casey',
			todayIso: '2026-12-14'
		});
		expect(cells).toEqual({
			Name: 'Winter Market (suggested)',
			Type: 'Event',
			Status: 'Suggested',
			Address: '400 Pine Ave',
			'Date (events)': '2026-12-20',
			'Start time': '11am',
			'End time': '3pm',
			Notes: 'Suggested by Casey on Mon, Dec 14 for Sun, Dec 20, 11am\u20133pm.'
		});
		expect('Area' in cells).toBe(false);
		expect('Quadrant' in cells).toBe(false);
		expect('Days (locations)' in cells).toBe(false);
	});

	test('readDays reads All days as Mon to Sun, with or without the day boxes', () => {
		expect(readDays([ALL_DAYS])).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
		expect(readDays([ALL_DAYS, 'Tue'])).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
		expect(readDays(['Tue', 'Thu'])).toEqual(['Tue', 'Thu']);
		expect(readDays([])).toEqual([]);
	});
});
