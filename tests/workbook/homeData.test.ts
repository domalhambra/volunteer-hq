import { describe, expect, test } from 'vitest';
import { readHomeData } from '../../src/lib/workbook/tabs/homeData';

const HEAD = ['When', 'Source', 'With circulator', 'In field hands', 'Validated', 'Total', 'Change', 'Note', '', 'Who delivers list (Sheet log G)', '', '', 'Setting', 'Value', '', 'Source now', 'Now with circulator', 'Now in field hands', 'Now validated', 'Now as of'];
const row = (o: Record<number, string | number | boolean | null>) => HEAD.map((_, i) => o[i] ?? null);

describe('the Home data tab', () => {
	test('history, current counts and settings, each found by header', () => {
		const grid = [
			HEAD,
			row({ 0: 46000.34, 1: 'Online', 4: 129, 5: 129, 7: 'Starting point, Dec 4: counts typed before this.', 9: 'Avery', 12: 'Signature goal', 13: 5000, 15: 'Online', 18: 129, 19: 46000 }),
			row({ 0: 46001.5, 1: 'Online', 4: 140, 5: 140, 6: 11, 12: 'Goal deadline', 13: 46030, 15: 'Paid (estimate)', 16: 130 }),
			row({ 12: 'Weekly goal', 13: 500 }),
			row({ 12: 'Days out before a pickup is overdue', 13: 7 }),
			row({ 12: 'Campaign start', 13: 45990 })
		];
		const d = readHomeData(grid)!;
		expect(d.changes).toEqual([
			{ row: 2, on: '2025-12-09', source: 'Online', withCirculator: 0, inFieldHands: 0, validated: 129, change: null },
			{ row: 3, on: '2025-12-10', source: 'Online', withCirculator: 0, inFieldHands: 0, validated: 140, change: 11 }
		]);
		expect(d.sources).toEqual([
			{ row: 2, source: 'Online', withCirculator: 0, inFieldHands: 0, validated: 129, asOf: '2025-12-09' },
			{ row: 3, source: 'Paid (estimate)', withCirculator: 130, inFieldHands: 0, validated: 0, asOf: null }
		]);
		expect(d.settings).toEqual({ goal: 5000, deadline: '2026-01-08', weeklyGoal: 500, campaignStart: '2025-11-29', campaignEnd: null, overdueDays: 7 });
	});

	test('no tab, or no known headers: nothing', () => {
		expect(readHomeData(undefined)).toBeNull();
		expect(readHomeData([['Something else']])).toBeNull();
	});

	test('a block whose headers are missing reads empty; the others still read', () => {
		const grid = [['When', 'Source', 'With circulator', 'In field hands', 'Validated', 'Total', 'Change', 'Note'], [46001, 'Online', null, null, 5, 5, 5, null]];
		const d = readHomeData(grid)!;
		expect(d.changes).toHaveLength(1);
		expect(d.sources).toEqual([]);
		expect(d.settings.goal).toBeNull();
	});
});
