import { describe, expect, test } from 'vitest';
import { compareRowsToFix } from '../../scripts/rowsToFixCompare.mjs';

describe('the app and Needs Attention, side by side', () => {
	test('a row both list is on both, and one side alone is named by tab, row and rule only', () => {
		const r = compareRowsToFix(
			[
				{ tab: 'Places', row: 8, kind: 'same-name-twice' },
				{ tab: 'Shifts', row: 5, kind: 'unknown-place' },
				{ tab: 'Shifts', row: 6, kind: 'over-spots' },
				{ tab: 'Shifts', row: 11, kind: 'double-booked' }
			],
			[
				['Shifts', '5', 'Sam Placeholder', 'Fri, Dec 11', "Place isn't on Places. To clear: pick a place from the list"],
				['Shifts', '7', 'Sam Placeholder', 'Fri, Dec 11', "This event isn't on this date on Places; No report yet: the shift has passed"],
				['Shifts', '9', 'Sam Placeholder', 'Fri, Dec 11', 'No report yet: the shift has passed']
			]
		);
		expect(r).toEqual({
			both: ['Shifts row 5: place'],
			onlyApp: ['Places row 8: exact copy'],
			expected: ['Shifts row 11: booked twice'],
			onlySheet: ['Shifts row 7: place'],
			appOnlyRules: { 'Shifts, over-spots': 1 },
			sheetOnlyRules: { Shifts: 1 }
		});
	});

	test('an empty Needs Attention says nothing', () => {
		expect(compareRowsToFix([], [['Nothing to fix right now.', '', '', '', '']])).toEqual({
			both: [], onlyApp: [], expected: [], onlySheet: [], appOnlyRules: {}, sheetOnlyRules: {}
		});
	});
});
