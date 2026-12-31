import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';
import { describe, expect, test } from 'vitest';
import {
	addTimeOnCalendar,
	buildPreviewWeek,
	moveTimeOnCalendar,
	describeSplit,
	displacedBookedShifts,
	findDraftOverlap,
	moveStartKeepingLength,
	parseWeekdays,
	splitShiftWindow,
	validateTimeLines,
	weekdaysToCell
} from '../../src/lib/next/locations/times';

function loadScriptSplitWindow(): (startMin: number, endMin: number) => { startMin: number; endMin: number }[] {
	const corePath = resolve('apps-script/spots/Core.js');
	const code = readFileSync(corePath, 'utf8');
	const sandbox: Record<string, unknown> = {};
	vm.createContext(sandbox);
	vm.runInContext(code, sandbox, { filename: corePath });
	return sandbox.spotsSplitWindow as (startMin: number, endMin: number) => { startMin: number; endMin: number }[];
}

describe('splitShiftWindow parity with apps-script/spots/Core.js spotsSplitWindow', () => {
	test('matches spotsSplitWindow on every half-hour pair from 6 am to 10 pm and edge cases', () => {
		const scriptSplit = loadScriptSplitWindow();

		// Exhaustive half-hour sweep 6:00 am (360) .. 10:00 pm (1320)
		let checked = 0;
		for (let start = 360; start <= 1320; start += 30) {
			for (let end = 360; end <= 1320; end += 30) {
				const ours = splitShiftWindow(start, end);
				const theirs = JSON.parse(JSON.stringify(scriptSplit(start, end)));
				expect(ours, `mismatch for ${start}..${end}`).toEqual(theirs);
				checked += 1;
			}
		}
		expect(checked).toBe(33 * 33);

		// Extra edge cases (zero, negative, odd durations, midnight boundary)
		for (const [s, e] of [
			[0, 0],
			[600, 540],
			[0, 30],
			[540, 690], // 2.5 hours -> 1 piece
			[540, 720], // 3 hours -> 2 pieces of 1.5h
			[540, 750], // 3.5 hours -> 2h + 1.5h (earlier piece gets extra half hour)
			[540, 900], // 6 hours -> 3 pieces of 2h
			[540, 930], // 6.5 hours -> 2.5h + 2h + 2h
			[540, 1020] // 8 hours -> 4 pieces of 2h
		]) {
			const ours = splitShiftWindow(s, e);
			const theirs = JSON.parse(JSON.stringify(scriptSplit(s, e)));
			expect(ours, `edge mismatch for ${s}..${e}`).toEqual(theirs);
		}
	});

	test('describeSplit puts the split into plain organizer words', () => {
		expect(describeSplit('09:00', '15:00', 'weekly')).toBe(
			'Makes 3 shifts a day: 9 to 11 am, 11 am to 1 pm, 1 to 3 pm'
		);
		expect(describeSplit('09:00', '11:30', 'weekly')).toBe('Makes 1 shift a day: 9 to 11:30 am');
		expect(describeSplit('09:00', '12:30', 'weekly')).toBe(
			'Makes 2 shifts a day: 9 to 11 am, 11 am to 12:30 pm'
		);
		expect(describeSplit('10:00', '16:00', 'once')).toBe(
			'Makes 3 shifts: 10 am to 12 pm, 12 to 2 pm, 2 to 4 pm'
		);
		expect(describeSplit('14:00', '12:00', 'weekly')).toBeNull();
		expect(describeSplit('09:15', '11:00', 'weekly')).toBeNull();
	});
});

describe('validateTimeLines and helper rules', () => {
	test('formats and parses weekdays in dropdown order', () => {
		expect(weekdaysToCell([5, 1, 3])).toBe('Mon, Wed, Fri');
		expect(parseWeekdays('Sat, Mon, Wed')).toEqual([1, 3, 6]);
		expect(parseWeekdays(['7', '2'])).toEqual([2, 7]);
	});

	test('refuses non-half-hours, end before start, bad spots, and same-day overlaps in plain words', () => {
		const offHalf = validateTimeLines(
			'weekly',
			[{ weekdays: [1], date: '', start: '09:15', end: '11:00', spots: 2 }],
			'Elm Street Library'
		);
		expect(offHalf.ok).toBe(false);
		if (!offHalf.ok) expect(offHalf.why).toContain('whole or half hour');

		const badOrder = validateTimeLines(
			'weekly',
			[{ weekdays: [1], date: '', start: '13:00', end: '13:00', spots: 2 }],
			'Elm Street Library'
		);
		expect(badOrder.ok).toBe(false);
		if (!badOrder.ok) expect(badOrder.why).toContain('End time must be after start time');

		const weeklyOverlap = validateTimeLines(
			'weekly',
			[
				{ weekdays: [1, 3], date: '', start: '09:00', end: '13:00', spots: 2 },
				{ weekdays: [3, 5], date: '', start: '12:00', end: '15:00', spots: 2 }
			],
			'Elm Street Library'
		);
		expect(weeklyOverlap.ok).toBe(false);
		if (!weeklyOverlap.ok) {
			expect(weeklyOverlap.why).toContain('overlap on Wednesday');
			expect(weeklyOverlap.why).not.toContain('—');
		}

		// Adjacent times (end === next start) do NOT overlap.
		const adjacent = validateTimeLines(
			'weekly',
			[
				{ weekdays: [1, 3], date: '', start: '09:00', end: '12:00', spots: 2 },
				{ weekdays: [3, 5], date: '', start: '12:00', end: '15:00', spots: 3 }
			],
			'Elm Street Library'
		);
		expect(adjacent.ok).toBe(true);

		// One-off overlap names the date with weekday.
		const onceOverlap = validateTimeLines(
			'once',
			[
				{ weekdays: [], date: '2027-01-16', start: '10:00', end: '14:00', spots: 2 },
				{ weekdays: [], date: '2027-01-16', start: '13:30', end: '16:00', spots: 2 }
			],
			'Winter Fair at Union Square'
		);
		expect(onceOverlap.ok).toBe(false);
		if (!onceOverlap.ok) {
			expect(onceOverlap.why).toContain('Saturday, Jan 16');
		}

		expect(
			findDraftOverlap(
				'weekly',
				[
					{ weekdays: [2], date: '', start: '09:00', end: '12:00', spots: 2 },
					{ weekdays: [2], date: '', start: '11:00', end: '13:00', spots: 2 }
				],
				'Cedar Park'
			)
		).toContain('Tuesday');
	});

	test('moveStartKeepingLength shifts end to preserve duration and clamps at 10 pm', () => {
		expect(moveStartKeepingLength('09:00', '13:00', '11:30')).toBe('15:30');
		expect(moveStartKeepingLength('09:00', '15:00', '19:00')).toBe('22:00');
		expect(moveStartKeepingLength('', '', '10:00')).toBe('12:00');
	});

	test('displacedBookedShifts finds upcoming booked shifts that no longer fit', () => {
		const booked = [
			{
				shiftKey: 's1',
				date: '2027-01-15',
				dateWords: 'Friday, Jan 15',
				weekday: 5,
				start: '16:00',
				end: '18:00',
				timeWords: '4 to 6 pm',
				volunteers: ['Bram Sato']
			},
			{
				shiftKey: 's2',
				date: '2027-01-16',
				dateWords: 'Saturday, Jan 16',
				weekday: 6,
				start: '10:00',
				end: '12:00',
				timeWords: '10 am to 12 pm',
				volunteers: ['Priya Nair']
			}
		];

		const kept = displacedBookedShifts(
			'weekly',
			[{ weekdays: [5], date: '', start: '15:00', end: '19:00', spots: 2 }],
			booked
		);
		expect(kept.map((s) => s.shiftKey)).toEqual(['s2']);
	});

	test('buildPreviewWeek computes split cut markers for windows longer than 2.5 hours', () => {
		const week = buildPreviewWeek(
			'weekly',
			[{ weekdays: [1, 3], date: '', start: '09:00', end: '15:00', spots: 2 }],
			'2027-01-14',
			0
		);
		expect(week.columns).toHaveLength(7);
		const mon = week.columns[0];
		expect(mon.blocks).toHaveLength(1);
		expect(mon.blocks[0].cuts.map((c) => c.label)).toEqual(['11 am', '1 pm']);
		expect(week.totalShiftsPerWeek).toBe(6);
	});
});

describe('times set on the calendar', () => {
	const line = (weekdays: number[], start: string, end: string, sheetId: string | null = null, spots = '2') => ({ sheetId, weekdays, date: '', start, end, spots });
	const day = (weekday: number) => ({ iso: `2027-01-${17 + weekday}`, weekday });

	test('a pressed time joins the line with the same times, fills an empty line, or starts one', () => {
		const tue = line([2], '17:00', '19:00', 'a', '3');
		expect(addTimeOnCalendar('weekly', [tue], day(4), 1020, 1140)).toEqual([{ ...tue, weekdays: [2, 4] }]);
		expect(addTimeOnCalendar('weekly', [tue, line([], '10:00', '12:00')], day(6), 540, 660)[1]).toMatchObject({ weekdays: [6], start: '09:00', end: '11:00' });
		expect(addTimeOnCalendar('weekly', [tue], day(6), 540, 660)[1]).toMatchObject({ sheetId: null, weekdays: [6], start: '09:00', spots: '3' });
		expect(addTimeOnCalendar('once', [], day(6), 540, 660)).toMatchObject([{ date: '2027-01-23', weekdays: [] }]);
	});

	test('moving one day of several leaves the other days, and their row, alone', () => {
		const three = line([2, 3, 5], '17:00', '19:00', 'a');
		expect(moveTimeOnCalendar('weekly', [three], 0, day(5), day(6), 1020, 1140)).toEqual([{ ...three, weekdays: [2, 3, 6] }]);
		const cut = moveTimeOnCalendar('weekly', [three], 0, day(5), day(5), 1020, 1200);
		expect(cut).toEqual([{ ...three, weekdays: [2, 3] }, line([5], '17:00', '20:00')]);
		expect(moveTimeOnCalendar('weekly', cut, 0, day(3), day(3), 1020, 1200)[1].weekdays).toEqual([3, 5]);
	});

	test('a line on one day follows the block and keeps its row', () => {
		expect(moveTimeOnCalendar('weekly', [line([2], '17:00', '19:00', 'a')], 0, day(2), day(1), 600, 720)).toEqual([line([1], '10:00', '12:00', 'a')]);
	});
});
