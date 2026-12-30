import { describe, expect, test } from 'vitest';
import { ALL_GROUP_HEAD, MORE_PRIORITY_GROUP_HEAD, OTHER_GROUP_HEAD, PINNED_GROUP_HEAD, PRIORITY_GROUP_HEAD, dayGroups } from '../../src/lib/schedule/dayGroups';

describe('dayGroups', () => {
	type Row = {
		key: string;
		place: string;
		note?: string | null;
		address?: string | null;
		start: string;
		priority: boolean;
		pinned?: boolean;
	};
	const row = (key: string, place: string, start: string, priority: boolean, extra: Partial<Row> = {}): Row => ({
		key,
		place,
		start,
		priority,
		...extra
	});

	test('with nothing pinned, groups by place under one priority heading, counting places', () => {
		const groups = dayGroups([
			row('a1', 'Example Market', '10:00', false),
			row('b1', 'Test Plaza', '11:00', true),
			row('a2', 'Example Market', '14:00', false),
			row('c1', 'Sample Library', '09:00', true),
			row('b2', 'Test Plaza', '09:00', true)
		]);
		expect(groups.map((g) => [g.kind, g.head, g.count])).toEqual([
			['priority', PRIORITY_GROUP_HEAD, '2 places'],
			['other', OTHER_GROUP_HEAD, '1 place']
		]);
		expect(groups[0].places.map((p) => p.rows.map((r) => r.key))).toEqual([['c1'], ['b2', 'b1']]);
		expect(groups[1].places.map((p) => p.rows.map((r) => r.key))).toEqual([['a1', 'a2']]);
	});

	test('places with a pinned time have their own heading, with all their times, and other priority places come under More priority shifts', () => {
		const groups = dayGroups([
			row('m1', 'Maple Market', '09:00', true, { pinned: false }),
			row('r2', 'Riverside Fair', '17:00', false, { pinned: false }),
			row('r1', 'Riverside Fair', '13:00', true, { pinned: true }),
			row('h1', 'Harvest Hall', '10:00', true, { pinned: true }),
			row('c1', 'Cedar Station', '08:00', false)
		]);
		expect(groups.map((g) => [g.kind, g.head, g.count])).toEqual([
			['pinned', PINNED_GROUP_HEAD, '2 places'],
			['priority', MORE_PRIORITY_GROUP_HEAD, '1 place'],
			['other', OTHER_GROUP_HEAD, '1 place']
		]);
		// Harvest Hall 10:00, then Riverside Fair 13:00 with both times. Maple Market 09:00 is under the next heading.
		expect(groups[0].places.map((p) => ({ pinned: p.pinned, keys: p.rows.map((r) => r.key) }))).toEqual([
			{ pinned: true, keys: ['h1'] },
			{ pinned: true, keys: ['r1', 'r2'] }
		]);
		expect(groups[1].places.map((p) => p.rows.map((r) => r.key))).toEqual([['m1']]);
		expect(groups[2].places.map((p) => p.rows.map((r) => r.key))).toEqual([['c1']]);
	});

	test('matches places by normalized title, note and address, keeping distinct TBC places separate', () => {
		const groups = dayGroups([
			row('t1', 'Place to be confirmed', '09:00', false, { note: 'Ward 2. We message you the place the day before.', address: null }),
			row('t2', 'Place to be confirmed', '11:00', false, { note: 'Ward 5. We message you the place the day before.', address: null }),
			row('t3', '  place to be confirmed ', '14:00', false, { note: 'Ward 2. We message you the place the day before.', address: null }),
			row('a1', 'Example Market', '10:00', false, { note: 'Ward 1', address: '100 Main St' }),
			row('a2', 'Example Market', '12:00', false, { note: 'Ward 1', address: '200 Main St' })
		]);
		expect(groups).toHaveLength(1);
		expect(groups[0].count).toBe('4 places');
		expect(groups[0].places.map((p) => p.rows.map((r) => r.key))).toEqual([['t1', 't3'], ['a1'], ['t2'], ['a2']]);
	});

	test('a day with no priority place has one group, Shifts this day', () => {
		const groups = dayGroups([row('a', 'Example Market', '09:00', false)]);
		expect(groups).toHaveLength(1);
		expect(groups[0].kind).toBe('other');
		expect(groups[0].head).toBe(ALL_GROUP_HEAD);
		expect(groups[0].count).toBe('1 place');
	});

	test('a day of only priority places has no second group', () => {
		expect(dayGroups([row('a', 'Test Plaza', '09:00', true)]).map((g) => g.kind)).toEqual(['priority']);
	});

	test('a pinned shift that is no longer a priority row (such as one already booked) stays in the other group', () => {
		const groups = dayGroups([row('a', 'Test Plaza', '09:00', false, { pinned: true })]);
		expect(groups.map((g) => g.kind)).toEqual(['other']);
		expect(groups[0].places[0].pinned).toBe(false);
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
