import { describe, expect, test } from 'vitest';
import { ALL_GROUP_HEAD, MORE_PRIORITY_GROUP_HEAD, OTHER_GROUP_HEAD, PINNED_GROUP_HEAD, PRIORITY_GROUP_HEAD, dayGroups } from '../../src/lib/schedule/dayGroups';

describe('dayGroups', () => {
	const row = (key: string, priority: boolean) => ({ key, priority });

	test('priority rows come first, then the rest, each keeping its order', () => {
		const groups = dayGroups([row('a', false), row('b', true), row('c', false), row('d', true)]);
		expect(groups.map((g) => g.kind)).toEqual(['priority', 'other']);
		expect(groups[0].rows.map((r) => r.key)).toEqual(['b', 'd']);
		expect(groups[1].rows.map((r) => r.key)).toEqual(['a', 'c']);
		expect(groups[0].head).toBe(PRIORITY_GROUP_HEAD);
		expect(groups[1].head).toBe(OTHER_GROUP_HEAD);
		expect(groups[0].count).toBe('2 shifts');
	});

	test('a day with no priority shift has one group, Shifts this day', () => {
		const groups = dayGroups([row('a', false)]);
		expect(groups).toHaveLength(1);
		expect(groups[0].head).toBe(ALL_GROUP_HEAD);
		expect(groups[0].count).toBe('1 shift');
	});

	test('a day of only priority shifts has no second group', () => {
		expect(dayGroups([row('a', true)]).map((g) => g.kind)).toEqual(['priority']);
	});

	test('pinned shifts have their own heading, and the other priority shifts come under More priority shifts (2026-12-30)', () => {
		const groups = dayGroups([{ key: 'a', priority: true, pinned: true }, { key: 'b', priority: true, pinned: false }, { key: 'c', priority: false, pinned: false }]);
		expect(groups.map((g) => [g.kind, g.head, g.count])).toEqual([
			['pinned', PINNED_GROUP_HEAD, '1 shift'],
			['priority', MORE_PRIORITY_GROUP_HEAD, '1 shift'],
			['other', OTHER_GROUP_HEAD, '1 shift']
		]);
	});

	test('a pinned shift that is no longer a priority row, such as one already booked, goes with the rest', () => {
		expect(dayGroups([{ key: 'a', priority: false, pinned: true }]).map((g) => g.kind)).toEqual(['other']);
	});

	test('no rows, no groups', () => {
		expect(dayGroups([])).toEqual([]);
	});

	test('the words', () => {
		expect(PRIORITY_GROUP_HEAD).toBe('★ Priority shifts: please consider these first');
		expect(PINNED_GROUP_HEAD).toBe('★ Top priority shifts: please consider these first');
		expect(MORE_PRIORITY_GROUP_HEAD).toBe('★ More priority shifts');
		expect(OTHER_GROUP_HEAD).toBe('Other shifts this day');
		expect(ALL_GROUP_HEAD).toBe('Shifts this day');
	});
});
