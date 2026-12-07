import { describe, expect, test } from 'vitest';
import { beforeShiftLines, dayContactLine, dennisWords, heldCount, DEFAULT_BEFORE_SHIFT } from '../../src/lib/schedule/dennisWords';

describe("Dennis's words", () => {
	test('the default list is 7 lines, the last 3 held when ready', () => {
		const l = beforeShiftLines(null, true);
		expect(l).toHaveLength(7);
		expect(l.map((x) => x.held)).toEqual([false, false, false, false, true, true, true]);
		expect(l[0].text).toBe('Your petition sheets, printed on 8½ × 14 paper. Printed, not photocopied.');
		expect(DEFAULT_BEFORE_SHIFT.split('\n')).toHaveLength(7);
	});

	test('when not ready every line is held', () => {
		const l = beforeShiftLines(null, false);
		expect(l.every((x) => x.held)).toBe(true);
		expect(heldCount(l)).toBe(7);
	});

	test('blank lines, trailing spaces and Windows line endings are cleaned', () => {
		const l = beforeShiftLines('A black pen.\r\n\r\n  Clipboards  \n', true);
		expect(l).toEqual([
			{ text: 'A black pen.', held: false },
			{ text: 'Clipboards', held: false }
		]);
	});

	test('an empty contact gives null; a ready one with no brackets is not held', () => {
		expect(dayContactLine('   ', true)).toBeNull();
		expect(dayContactLine(null, true)).toBeNull();
		expect(dayContactLine('Sam Example, 555-0100', true)).toEqual({ text: 'Questions on the day: Sam Example, 555-0100', held: false });
		expect(dayContactLine('Sam Example, 555-0100', false)?.held).toBe(true);
		expect(dayContactLine('[campaign contact name and number]', true)?.held).toBe(true);
	});

	test('dennisWords reads the org columns', () => {
		const w = dennisWords({ before_shift_words: null, before_shift_ready: true, day_contact_words: 'Sam', day_contact_ready: true });
		expect(w.before).toHaveLength(7);
		expect(w.contact?.text).toBe('Questions on the day: Sam');
		expect(heldCount(undefined)).toBe(0);
	});
});
