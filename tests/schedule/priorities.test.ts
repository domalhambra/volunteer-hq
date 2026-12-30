import { describe, expect, test } from 'vitest';
import {
	buildPrioritySource,
	comparePrioritySpots,
	volunteerDayOrder,
	isPriorityPlace,
	isVolunteerPriority,
	PRIORITY_ONLY_LEGEND,
	priorityOfSpot,
	priorityPrefix,
	priorityRank,
	prioritySymbol,
	volunteerPriorityRank
} from '../../src/lib/schedule/priorities';

describe('priority helper', () => {
	test('a Shifts tick is star, a Places tick is place, both make both, neither is null', () => {
		const source = buildPrioritySource(['Sample Library']);
		expect(priorityOfSpot(source, 'Example Market', false)).toBeNull();
		expect(priorityOfSpot(source, 'Example Market', true)).toBe('star');
		expect(priorityOfSpot(source, '  sample   library ', false)).toBe('place');
		expect(priorityOfSpot(source, 'Sample Library', true)).toBe('both');
		expect(priorityOfSpot(source, 'Other Place', false)).toBeNull();
	});

	test('the star and the tick on one spot make it a priority twice (C4)', () => {
		const source = buildPrioritySource(['Example Market']);
		expect(priorityOfSpot(source, 'Example Market', true)).toBe('both');
		expect(priorityOfSpot(source, 'Example Market', false)).toBe('place');
	});

	test('a spot that is a priority twice ranks above one with the star or the tick, which ranks above none (C4)', () => {
		// Made-up places: one for each case on the same day and start.
		const source = buildPrioritySource(['Tick Only Library', 'Both Market']);
		const spot = (place: string, ticked: boolean) => ({ id: place, priority: priorityOfSpot(source, place, ticked), date: '2025-12-06', start: '09:00' });
		const spots = [
			spot('No Priority Corner', false),
			spot('Tick Only Library', false),
			spot('Star Only Plaza', true),
			spot('Both Market', true)
		];
		expect(spots.map((s) => s.priority)).toEqual([null, 'place', 'star', 'both']);
		expect([...spots].sort(comparePrioritySpots).map((s) => s.id)).toEqual(['Both Market', 'Star Only Plaza', 'Tick Only Library', 'No Priority Corner']);
		expect(priorityRank('both')).toBeLessThan(priorityRank('star'));
		expect(priorityRank('both')).toBeLessThan(priorityRank('place'));
		// A priority twice beats a single priority on an earlier date.
		const early = { id: 'tick-early', priority: 'place' as const, date: '2025-12-05', start: '08:00' };
		expect([early, spot('Both Market', true)].sort(comparePrioritySpots).map((s) => s.id)).toEqual(['Both Market', 'tick-early']);
		expect(prioritySymbol('both')).toBe('★◆');
		expect(priorityPrefix('both')).toBe('★◆ ');
	});

	test('ranks ★ before ◆ before earliest date and exposes ★ / ◆ symbols', () => {
		expect(prioritySymbol('star')).toBe('★');
		expect(prioritySymbol('place')).toBe('◆');
		expect(prioritySymbol(null)).toBe('');
		expect(priorityPrefix('star')).toBe('★ ');
		expect(priorityPrefix('place')).toBe('◆ ');
		expect(priorityPrefix(null)).toBe('');

		const spots = [
			{ id: 'none-early', priority: null, date: '2025-12-05', start: '09:00' },
			{ id: 'place-late', priority: 'place' as const, date: '2025-12-08', start: '09:00' },
			{ id: 'place-early', priority: 'place' as const, date: '2025-12-06', start: '13:00' },
			{ id: 'star-later', priority: 'star' as const, date: '2025-12-09', start: '09:00' },
			{ id: 'star-early', priority: 'star' as const, date: '2025-12-07', start: '10:00' }
		];
		expect([...spots].sort(comparePrioritySpots).map((s) => s.id)).toEqual([
			'star-early',
			'star-later',
			'place-early',
			'place-late',
			'none-early'
		]);
		expect(priorityRank('star')).toBeLessThan(priorityRank('place'));
		expect(priorityRank('place')).toBeLessThan(priorityRank(null));
	});
});

describe('volunteer priority', () => {
	test('isPriorityPlace reads the Places tick only, by normalized name', () => {
		const source = buildPrioritySource(['Example Market']);
		expect(isPriorityPlace(source, '  example   MARKET ')).toBe(true);
		expect(isPriorityPlace(source, 'Test Plaza')).toBe(false);
		expect(isPriorityPlace(source, null)).toBe(false);
		expect(isPriorityPlace(source, '')).toBe(false);
	});
	test('isVolunteerPriority is true for either a Shifts tick or a Places tick', () => {
		expect(isVolunteerPriority({ shiftPriority: true, placePriority: false })).toBe(true);
		expect(isVolunteerPriority({ shiftPriority: false, placePriority: true })).toBe(true);
		expect(isVolunteerPriority({ shiftPriority: true, placePriority: true })).toBe(true);
		expect(isVolunteerPriority({ shiftPriority: false, placePriority: false })).toBe(false);
		expect(isVolunteerPriority({})).toBe(false);
	});
	const order = (spots: { rank: 0 | 1 | 2; start: string; place: string; note?: string | null; address?: string | null }[]) =>
		volunteerDayOrder(spots, (s) => s).map((s) => `${s.start} ${s.place}${s.note ? ` (${s.note})` : ''}`);
	test('volunteerDayOrder: pinned places, then other priority places, then the rest, whatever the time', () => {
		expect(
			order([
				{ rank: volunteerPriorityRank({}), start: '08:00', place: 'Example Market' },
				{ rank: volunteerPriorityRank({ placePriority: true }), start: '09:00', place: 'Test Plaza' },
				{ rank: volunteerPriorityRank({ shiftPriority: true }), start: '14:00', place: 'Sample Library' }
			])
		).toEqual(['14:00 Sample Library', '09:00 Test Plaza', '08:00 Example Market']);
	});
	test("volunteerDayOrder keeps a place's shifts together, and places go by their first shift, then name (2026-12-30)", () => {
		expect(
			order([
				{ rank: 1, start: '14:00', place: 'Test Plaza' },
				{ rank: 1, start: '11:00', place: 'Example Market' },
				{ rank: 1, start: '09:00', place: 'Test Plaza' },
				{ rank: 1, start: '09:00', place: 'Another Place' },
				{ rank: 1, start: '16:00', place: 'example market ' }
			])
		).toEqual(['09:00 Another Place', '09:00 Test Plaza', '14:00 Test Plaza', '11:00 Example Market', '16:00 example market ']);
	});
	test('volunteerDayOrder keeps a place with one pinned shift and one plain shift together in the pinned part, ordered by its earliest time', () => {
		expect(
			order([
				{ rank: 2, start: '13:00', place: 'Example Fair' },
				{ rank: 0, start: '16:00', place: 'Example Fair' },
				{ rank: 0, start: '14:00', place: 'Later Pin Hall' },
				{ rank: 1, start: '09:00', place: 'Test Plaza' }
			])
		).toEqual(['13:00 Example Fair', '16:00 Example Fair', '14:00 Later Pin Hall', '09:00 Test Plaza']);
	});
	test('volunteerDayOrder separates places whose title matches when note or address differs', () => {
		expect(
			order([
				{ rank: 2, start: '09:00', place: 'Place to be confirmed', note: 'Ward 2' },
				{ rank: 2, start: '09:00', place: 'Place to be confirmed', note: 'Ward 1' },
				{ rank: 2, start: '14:00', place: 'Place to be confirmed', note: 'Ward 2' },
				{ rank: 2, start: '13:00', place: 'Place to be confirmed', note: 'Ward 1' }
			])
		).toEqual([
			'09:00 Place to be confirmed (Ward 1)',
			'13:00 Place to be confirmed (Ward 1)',
			'09:00 Place to be confirmed (Ward 2)',
			'14:00 Place to be confirmed (Ward 2)'
		]);
	});
	test('the legend words', () => {
		expect(PRIORITY_ONLY_LEGEND).toBe('Only priority shifts are displayed below.');
	});
});
