import { describe, expect, test } from 'vitest';
import { tickByRow, type PlaceWindow } from '../../src/lib/workbook/placeWindows';

// Every name here is made up. 2026-01-02 is a Friday, 2026-01-03 a Saturday.
const FRI = '2026-01-02';
const SAT = '2026-01-03';
const row = (over: Partial<PlaceWindow>): PlaceWindow => ({ name: 'Test Station', days: [], date: null, start: null, end: null, offered: true, priority: false, ...over });
const weekdays = row({ days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], start: '07:00', end: '09:00' });
const satEarly = row({ days: ['Sat'], start: '14:00', end: '15:30', offered: false });
const satLate = row({ days: ['Sat'], start: '15:30', end: '17:00', offered: false });
const at = (date: string, start: string, end: string) => ({ date, start, end });

describe('tickByRow: which Places row decides for a shift', () => {
	test('one row, or rows that agree, leave it to the place', () => {
		expect(tickByRow([weekdays], 'offered', 'Test Station', at(FRI, '07:00', '09:00'))).toBeNull();
		expect(tickByRow([satEarly, satLate], 'offered', 'Test Station', at(SAT, '14:00', '15:30'))).toBeNull();
		expect(tickByRow([weekdays, satEarly], 'offered', 'Another Place', at(SAT, '14:00', '15:30'))).toBeNull();
	});

	test('an unticked row turns off only its own day and times', () => {
		const rows = [weekdays, satEarly, satLate];
		expect(tickByRow(rows, 'offered', ' test  station ', at(SAT, '14:00', '15:30'))).toBe(false);
		expect(tickByRow(rows, 'offered', 'Test Station', at(SAT, '15:30', '17:00'))).toBe(false);
		expect(tickByRow(rows, 'offered', 'Test Station', at(FRI, '07:00', '09:00'))).toBe(true);
	});

	test('the order of the rows does not matter: an unticked first row leaves the others on', () => {
		const rows = [satEarly, weekdays];
		expect(tickByRow(rows, 'offered', 'Test Station', at(FRI, '07:00', '09:00'))).toBe(true);
		expect(tickByRow(rows, 'offered', 'Test Station', at(SAT, '14:00', '15:30'))).toBe(false);
	});

	test('a shift inside two rows is on when either is ticked', () => {
		const rows = [satEarly, row({ days: ['Sat'], start: '12:00', end: '18:00' })];
		expect(tickByRow(rows, 'offered', 'Test Station', at(SAT, '14:00', '15:30'))).toBe(true);
	});

	test('a shift that fits no row follows the row it overlaps, as when the times on Places changed later', () => {
		const rows = [weekdays, satEarly];
		expect(tickByRow(rows, 'offered', 'Test Station', at(SAT, '13:30', '15:30'))).toBe(false);
		expect(tickByRow(rows, 'offered', 'Test Station', at(FRI, '06:30', '08:30'))).toBe(true);
	});

	test('a shift no row covers is on while any row is ticked', () => {
		const rows = [satEarly, weekdays];
		expect(tickByRow(rows, 'offered', 'Test Station', at(SAT, '09:00', '10:00'))).toBe(true);
	});

	test('a row that ends where the shift starts does not overlap it', () => {
		const rows = [weekdays, satEarly, row({ days: ['Sat'], start: '16:00', end: '18:00' })];
		expect(tickByRow(rows, 'offered', 'Test Station', at(SAT, '15:30', '16:30'))).toBe(true);
	});

	test('event rows go by their date', () => {
		const rows = [row({ date: SAT, start: '13:00', end: '15:00' }), row({ date: SAT, start: '15:00', end: '17:00', offered: false })];
		expect(tickByRow(rows, 'offered', 'Test Station', at(SAT, '13:00', '15:00'))).toBe(true);
		expect(tickByRow(rows, 'offered', 'Test Station', at(SAT, '15:00', '17:00'))).toBe(false);
	});

	test('Priority is read from the same row, apart from Info is in Order', () => {
		const evenings = row({ days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], start: '17:00', end: '18:30', priority: true });
		const weekend = row({ days: ['Sat', 'Sun'], start: '11:00', end: '13:00' });
		for (const rows of [[evenings, weekend], [weekend, evenings]]) {
			expect(tickByRow(rows, 'priority', 'Test Station', at(FRI, '17:00', '18:30'))).toBe(true);
			expect(tickByRow(rows, 'priority', 'Test Station', at(SAT, '11:00', '13:00'))).toBe(false);
			expect(tickByRow(rows, 'offered', 'Test Station', at(SAT, '11:00', '13:00'))).toBeNull();
		}
		expect(tickByRow([evenings], 'priority', 'Test Station', at(FRI, '17:00', '18:30'))).toBeNull();
	});
});
