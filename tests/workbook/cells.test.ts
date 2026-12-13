import { describe, expect, test } from 'vitest';
import {
	isBlankRow,
	parseDate,
	parseFullYearTextDate,
	parsePhone,
	parseSpots,
	parseAttendance,
	parseStatus,
	parseTimeRange,
	parseYes
} from '../../src/lib/workbook/cells';

const table = <I, O>(fn: (input: I) => O, cases: [I, O][]) => {
	for (const [input, expected] of cases) {
		test(`${JSON.stringify(input)} -> ${JSON.stringify(expected)}`, () => {
			expect(fn(input)).toEqual(expected);
		});
	}
};

const range = (start: string, end: string) => ({ ok: true, start, end }) as const;
const unreadable = { ok: false, kind: 'time-unreadable' } as const;
const blank = () => ({ ok: false, kind: 'blank' }) as const;

describe('parseDate', () => {
	table(parseDate, [
		[45995, { ok: true, iso: '2025-12-04' }],
		[45995.6, { ok: true, iso: '2025-12-04' }],
		[1, { ok: true, iso: '1899-12-31' }],
		[2958465, { ok: true, iso: '9999-12-31' }],
		[2958465.9, { ok: true, iso: '9999-12-31' }],
		['12/4', { ok: false, kind: 'date-as-text' }],
		['Thu, Nov 19', { ok: false, kind: 'date-as-text' }],
		[true, { ok: false, kind: 'date-as-text' }],
		['', blank()],
		['   ', blank()],
		[null, blank()]
	]);
});

describe('parseDate: a number no date can be made from is date-unreadable', () => {
	const bad = { ok: false, kind: 'date-unreadable' } as const;
	table(parseDate, [
		[3000000, bad], // would be year 10113
		[2025550123, bad], // a phone number in a date column; toISOString would throw
		[2958466, bad],
		[0, bad],
		[0.5, bad],
		[-1, bad],
		[-2025550123, bad],
		[Number.NaN, bad],
		[Number.POSITIVE_INFINITY, bad],
		[Number.MAX_VALUE, bad]
	]);
});

describe('parseFullYearTextDate', () => {
	table(parseFullYearTextDate, [
		['12/17/2026', '2026-12-17'],
		['1/5/2026', '2026-01-05'],
		[' 12/04/2026 ', '2026-12-04'],
		['2026-12-17', '2026-12-17'],
		[' 2026-01-05 ', '2026-01-05'],
		['12/4', null],
		['12/17/26', null],
		['13/17/2026', null],
		['2/29/2026', null],
		['2/29/2024', '2024-02-29'],
		['2026-02-30', null],
		['Thu, Nov 19', null],
		['not a date', null],
		['', null],
		[null, null],
		[45995, null],
		[true, null]
	]);
});

describe('parseTimeRange', () => {
	table(parseTimeRange, [
		['8–10am', range('08:00', '10:00')],
		['10am–12pm', range('10:00', '12:00')],
		['2-4pm', range('14:00', '16:00')],
		['4:30-6pm', range('16:30', '18:00')],
		['10 am - 12 pm', range('10:00', '12:00')],
		['7:30–8:30pm', range('19:30', '20:30')],
		['7–8pm', range('19:00', '20:00')],
		['9am–12pm', range('09:00', '12:00')],
		['11am–2pm', range('11:00', '14:00')],
		['12–2pm', range('12:00', '14:00')],
		['10–12pm', range('10:00', '12:00')],
		['12–6pm', range('12:00', '18:00')],
		['whenever', unreadable],
		['9–5', range('09:00', '17:00')],
		['9-12', range('09:00', '12:00')],
		['10-2', range('10:00', '14:00')],
		['1-3', range('13:00', '15:00')],
		['6-9', range('18:00', '21:00')],
		['8:30-11', range('08:30', '11:00')],
		['5-5', unreadable],
		['9am-', unreadable],
		['13am–2pm', unreadable],
		['2pm–1pm', unreadable],
		[900, unreadable],
		['', blank()],
		[null, blank()]
	]);
});

describe('parseTimeRange: Sheets turns a typed "9-5" into a date', () => {
	const serial = (y: number, m: number, d: number) =>
		(Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86_400_000;
	table(parseTimeRange, [
		[serial(2026, 9, 5), range('09:00', '17:00')],
		[serial(2027, 10, 2), range('10:00', '14:00')],
		[serial(2026, 6, 9), range('18:00', '21:00')],
		[serial(2026, 9, 12), range('09:00', '12:00')],
		[serial(2026, 12, 25), unreadable], // 25 is no hour
		[serial(2026, 5, 5), unreadable],
		[serial(2026, 9, 5) + 0.5, unreadable] // a date with a time is not typed hours
	]);
});

describe('parsePhone', () => {
	table(parsePhone, [
		[2025550123, { digits: '2025550123', short: false }],
		['(202) 555-0123', { digits: '2025550123', short: false }],
		['1-202-555-0123', { digits: '2025550123', short: false }],
		['555-0123', { digits: '5550123', short: true }],
		['', { digits: '', short: true }],
		[null, { digits: '', short: true }]
	]);
});

describe('parseYes', () => {
	table(parseYes, [
		['Y', true],
		['Yes', true],
		['TRUE', true],
		['true', true],
		['✓', true],
		['x', true],
		[true, true],
		['N', false],
		['No', false],
		['FALSE', false],
		[false, false],
		['?', null],
		['Maybe', null],
		['', null],
		[null, null]
	]);
});

describe('parseStatus', () => {
	table(parseStatus, [
		['Tentative', 'booked'],
		['tentative', 'booked'],
		['Confirmed, sheets scheduled', 'confirmed'],
		[' confirmed,  SHEETS scheduled ', 'confirmed'],
		['Confirmed with sheets', 'confirmed'],
		['confirmed  with sheets', 'confirmed'],
		// The words from before 2026-12-09 no longer read since the changeover cleanup (D9-36).
		['Asked', null],
		['Confirmed', null],
		['CONFIRMED', null],
		// The comma is part of the word.
		['Confirmed sheets scheduled', null],
		['Rescheduled', 'moved'],
		[' Moved ', 'moved'],
		['Cancelled', 'cancelled'],
		// After the shift (2026-12-08): the spot was held.
		['Went', 'confirmed'],
		['No-show', 'confirmed'],
		['no show', 'confirmed'],
		['Maybe', null],
		['', null],
		[null, null]
	]);
});

describe('parseAttendance', () => {
	table(parseAttendance, [
		['Went', 'came'],
		[' went ', 'came'],
		['No-show', 'no-show'],
		['No show', 'no-show'],
		['Confirmed', null],
		['', null],
		[null, null]
	]);
});

describe('parseSpots', () => {
	table(parseSpots, [
		[3, 3],
		['1 of 2', 2],
		['2 of 3', 3],
		['2', null],
		['', null],
		[null, null]
	]);
});

describe('isBlankRow and error values', () => {
	test('a row whose only content is a Sheets error value is blank', () => {
		for (const error of ['#N/A', '#REF!', '#VALUE!', '#DIV/0!', '#NAME?', '#NUM!', '#NULL!', '#ERROR!', '#SPILL!']) {
			expect(isBlankRow([error, null, false], [0, 1, 2])).toBe(true);
		}
	});
	test('an error code followed by Google\'s explanation is an error value', () => {
		expect(isBlankRow(['#N/A No matches are found in FILTER evaluation.', null], [0, 1])).toBe(true);
		expect(isBlankRow(['#REF!  Reference does not exist.', null], [0, 1])).toBe(true);
	});
	test('typed text that starts with # is not an error value', () => {
		expect(isBlankRow(['#5 Made Up St', null], [0, 1])).toBe(false);
		expect(isBlankRow(['#N/Afternoon shift', null], [0, 1])).toBe(false);
		expect(isBlankRow(['#Need follow-up', null], [0, 1])).toBe(false);
	});
	test('an error value beside typed text keeps the row', () => {
		expect(isBlankRow(['#N/A', 'Made Up Name'], [0, 1])).toBe(false);
	});
});
