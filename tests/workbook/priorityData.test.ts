import { describe, expect, test } from 'vitest';
import { readWorkbook } from '../../src/lib/workbook/read';
import { readPriorityData } from '../../src/lib/workbook/tabs/priorityData';
import { makeWorkbook } from '../fixtures/workbook';

describe('Priority data parser', () => {
	test('missing tab or missing Place/Date columns return empty without errors', () => {
		expect(readPriorityData(undefined)).toEqual({ rows: [], problems: [] });
		expect(readPriorityData([])).toEqual({ rows: [], problems: [] });
		expect(readPriorityData([['Place'], ['Example Market']])).toEqual({ rows: [], problems: [] });
		expect(readPriorityData([['Date'], [45995]])).toEqual({ rows: [], problems: [] });
	});

	test('finds Place and Date columns case- and whitespace-insensitively and keeps past dates', () => {
		const grid = [
			['Notes', '  date ', '  PLACE  '],
			['Past', 45900, 'Example Market'],
			[null, null, null],
			['No date', '', 'Test Plaza'],
			['Current', 45995, 'Sample Library']
		];
		expect(readPriorityData(grid)).toEqual({
			rows: [
				{ row: 2, place: 'Example Market', date: '2025-08-31' },
				{ row: 5, place: 'Sample Library', date: '2025-12-04' }
			],
			problems: []
		});
	});

	test('unreadable text date is reported as a problem without dropping other rows', () => {
		const grid = [
			['Place', 'Date'],
			['Example Market', 'next Tuesday'],
			['Sample Library', 45996]
		];
		const out = readPriorityData(grid);
		expect(out.rows).toEqual([{ row: 3, place: 'Sample Library', date: '2025-12-05' }]);
		expect(out.problems).toEqual([{ tab: 'Priority data', row: 2, kind: 'date-as-text', column: 'Date' }]);
	});

	test('readWorkbook reads Priority data even when weekly Priorities tab is absent', () => {
		const wb = makeWorkbook();
		delete wb['Priorities'];
		wb['Priority data'] = [
			['Place', 'Date'],
			['Example Market', 45995],
			['Test Plaza', 45996]
		];
		const result = readWorkbook(wb);
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.priorityStars).toEqual([
			{ row: 2, place: 'Example Market', date: '2025-12-04' },
			{ row: 3, place: 'Test Plaza', date: '2025-12-05' }
		]);
		expect(result.priorities).toEqual([]);
	});
});
