import { describe, expect, test } from 'vitest';
import { parseStartOnly, shiftEnd } from '../../src/lib/workbook/cells';
import { timeWords } from '../../src/lib/schedule/dates';
import { readWorkbook } from '../../src/lib/workbook/read';
import { makeWorkbook } from '../fixtures/workbook';

// The live Time formula shows only the Start when End is blank: "2pm", "9:45am".
describe('a shift with a Start and no End', () => {
	test('a single clock time with am or pm reads as a start; anything else does not', () => {
		expect(['2pm', '9:45am', ' 12pm ', '12am', '7:30 PM'].map(parseStartOnly)).toEqual(['14:00', '09:45', '12:00', '00:00', '19:30']);
		expect(['9', '9:45', '13pm', '2pm–4pm', '', 'noon', null].map((c) => parseStartOnly(c as string))).toEqual([null, null, null, null, null, null, null]);
	});

	test('it shows the start alone', () => {
		expect(timeWords('14:00', '')).toBe('2 pm');
		expect(timeWords('09:45', '')).toBe('9:45 am');
	});

	test('for overlaps and "has it ended", an unknown end is one hour after the start', () => {
		expect(shiftEnd('14:00', '')).toBe('15:00');
		expect(shiftEnd('23:30', '')).toBe('23:59');
		expect(shiftEnd('14:00', '16:00')).toBe('16:00');
	});

	test('the reader places a start-only row: end blank, no problem listed', () => {
		const wb = makeWorkbook();
		const h = wb['Shifts'][0] as string[];
		wb['Shifts'][3] = wb['Shifts'][3].slice();
		wb['Shifts'][3][h.indexOf('Time')] = '7:30pm';
		const result = readWorkbook(wb);
		if (!result.ok) throw new Error('expected a read');
		const shift = result.shifts.find((s) => s.sourceRow === 4)!;
		expect(shift).toMatchObject({ start: '19:30', end: '' });
		expect(result.problems.filter((p) => p.tab === 'Shifts' && p.row === 4)).toEqual([]);
	});

	test('an unreadable Time is still listed', () => {
		const wb = makeWorkbook();
		const h = wb['Shifts'][0] as string[];
		wb['Shifts'][3] = wb['Shifts'][3].slice();
		wb['Shifts'][3][h.indexOf('Time')] = 'sometime';
		const result = readWorkbook(wb);
		if (!result.ok) throw new Error('expected a read');
		expect(result.problems.filter((p) => p.tab === 'Shifts' && p.row === 4).map((p) => p.kind)).toEqual(['time-unreadable']);
	});

	test('a start-only shift counts as an hour for double bookings', () => {
		// Row 4 is Casey at Sample Library, Thursday 7:30 to 8:30 pm. Add Casey at Test Plaza, Thursday, 8pm, start only.
		const wb = makeWorkbook();
		const h = wb['Shifts'][0] as string[];
		const extra = wb['Shifts'][3].slice();
		extra[h.indexOf('Location')] = 'Test Plaza';
		extra[h.indexOf('Time')] = '8pm';
		wb['Shifts'] = [...wb['Shifts'], extra];
		const result = readWorkbook(wb);
		if (!result.ok) throw new Error('expected a read');
		const row = wb['Shifts'].length;
		expect(result.problems.filter((p) => p.kind === 'double-booked').map((p) => p.row)).toEqual([4, row]);
	});
});
