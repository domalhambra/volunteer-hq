import { describe, expect, test } from 'vitest';
import { beforeShiftLines, dayContactLine, dennisWords, heldCount, DEFAULT_BEFORE_SHIFT } from '../../src/lib/schedule/dennisWords';

describe("Dennis's words", () => {
	test('the default list is 7 lines, the last 3 held for their brackets', () => {
		const l = beforeShiftLines(null);
		expect(l).toHaveLength(7);
		expect(l.map((x) => x.held)).toEqual([false, false, false, false, true, true, true]);
		expect(l[0].text).toBe('Your petition sheets, printed on 8½ × 14 paper. Printed, not photocopied.');
		expect(DEFAULT_BEFORE_SHIFT.split('\n')).toHaveLength(7);
	});

	test('a line without brackets is not held; one with brackets is', () => {
		expect(beforeShiftLines('A black pen.')).toEqual([{ text: 'A black pen.', held: false }]);
		expect(beforeShiftLines('Pen: [which one]')[0].held).toBe(true);
		expect(heldCount(beforeShiftLines(null))).toBe(3);
	});

	test('blank lines, trailing spaces and Windows line endings are cleaned', () => {
		const l = beforeShiftLines('A black pen.\r\n\r\n  Clipboards  \n');
		expect(l).toEqual([
			{ text: 'A black pen.', held: false },
			{ text: 'Clipboards', held: false }
		]);
	});

	test('an empty contact gives null; one with no brackets is not held, one with brackets is', () => {
		expect(dayContactLine('   ')).toBeNull();
		expect(dayContactLine(null)).toBeNull();
		expect(dayContactLine('Sam Example, 555-0100')).toEqual({ text: 'Questions on the day: Sam Example, 555-0100', held: false });
		expect(dayContactLine('[campaign contact name and number]')?.held).toBe(true);
	});

	test('dennisWords takes no argument: the default list and no contact line', () => {
		const w = dennisWords();
		expect(w.before).toEqual(beforeShiftLines(null));
		expect(w.contact).toBeNull();
		expect(heldCount(undefined)).toBe(0);
	});
});
