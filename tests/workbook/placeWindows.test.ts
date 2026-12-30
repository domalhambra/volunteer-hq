import { describe, expect, test } from 'vitest';
import { offeredByRow, type PlaceWindow } from '../../src/lib/workbook/placeWindows';

// Every name here is made up. 2026-01-02 is a Friday, 2026-01-03 a Saturday.
const FRI = '2026-01-02';
const SAT = '2026-01-03';
const row = (over: Partial<PlaceWindow>): PlaceWindow => ({ name: 'Test Station', days: [], date: null, start: null, end: null, offered: true, ...over });
const weekdays = row({ days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], start: '07:00', end: '09:00' });
const satEarly = row({ days: ['Sat'], start: '14:00', end: '15:30', offered: false });
const satLate = row({ days: ['Sat'], start: '15:30', end: '17:00', offered: false });
const at = (date: string, start: string, end: string) => ({ date, start, end });

describe('offeredByRow: which Places row decides for a shift', () => {
	test('one row, or rows that agree, leave it to the place', () => {
		expect(offeredByRow([weekdays], 'Test Station', at(FRI, '07:00', '09:00'))).toBeNull();
		expect(offeredByRow([satEarly, satLate], 'Test Station', at(SAT, '14:00', '15:30'))).toBeNull();
		expect(offeredByRow([weekdays, satEarly], 'Another Place', at(SAT, '14:00', '15:30'))).toBeNull();
	});

	test('an unticked row turns off only its own day and times', () => {
		const rows = [weekdays, satEarly, satLate];
		expect(offeredByRow(rows, ' test  station ', at(SAT, '14:00', '15:30'))).toBe(false);
		expect(offeredByRow(rows, 'Test Station', at(SAT, '15:30', '17:00'))).toBe(false);
		expect(offeredByRow(rows, 'Test Station', at(FRI, '07:00', '09:00'))).toBe(true);
	});

	test('the order of the rows does not matter: an unticked first row leaves the others on', () => {
		const rows = [satEarly, weekdays];
		expect(offeredByRow(rows, 'Test Station', at(FRI, '07:00', '09:00'))).toBe(true);
		expect(offeredByRow(rows, 'Test Station', at(SAT, '14:00', '15:30'))).toBe(false);
	});

	test('a shift inside two rows is on when either is ticked', () => {
		const rows = [satEarly, row({ days: ['Sat'], start: '12:00', end: '18:00' })];
		expect(offeredByRow(rows, 'Test Station', at(SAT, '14:00', '15:30'))).toBe(true);
	});

	test('a shift that fits no row follows the row it overlaps, as when the times on Places changed later', () => {
		const rows = [weekdays, satEarly];
		expect(offeredByRow(rows, 'Test Station', at(SAT, '13:30', '15:30'))).toBe(false);
		expect(offeredByRow(rows, 'Test Station', at(FRI, '06:30', '08:30'))).toBe(true);
	});

	test('a shift no row covers is on while any row is ticked', () => {
		const rows = [satEarly, weekdays];
		expect(offeredByRow(rows, 'Test Station', at(SAT, '09:00', '10:00'))).toBe(true);
	});

	test('a row that ends where the shift starts does not overlap it', () => {
		const rows = [weekdays, satEarly, row({ days: ['Sat'], start: '16:00', end: '18:00' })];
		expect(offeredByRow(rows, 'Test Station', at(SAT, '15:30', '16:30'))).toBe(true);
	});

	test('event rows go by their date', () => {
		const rows = [row({ date: SAT, start: '13:00', end: '15:00' }), row({ date: SAT, start: '15:00', end: '17:00', offered: false })];
		expect(offeredByRow(rows, 'Test Station', at(SAT, '13:00', '15:00'))).toBe(true);
		expect(offeredByRow(rows, 'Test Station', at(SAT, '15:00', '17:00'))).toBe(false);
	});
});
