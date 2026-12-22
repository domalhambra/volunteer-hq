import { describe, expect, test } from 'vitest';
import {
	buildPrioritySource,
	comparePrioritySpots,
	compareVolunteerSpots,
	isPriorityPlace,
	isVolunteerPriority,
	PRIORITY_BADGE,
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
	test('compareVolunteerSpots: ticked on Shifts at 14:00, then Places priority at 09:00, then neither at 08:00', () => {
		const spots = [
			{ rank: volunteerPriorityRank({}), start: '08:00', place: 'Example Market' },
			{ rank: volunteerPriorityRank({ placePriority: true }), start: '09:00', place: 'Test Plaza' },
			{ rank: volunteerPriorityRank({ shiftPriority: true }), start: '14:00', place: 'Sample Library' }
		];
		expect([...spots].sort(compareVolunteerSpots).map((s) => s.place)).toEqual([
			'Sample Library',
			'Test Plaza',
			'Example Market'
		]);
	});
	test('compareVolunteerSpots breaks ties within a rank by earliest start, then place name', () => {
		const spots = [
			{ rank: 2 as const, start: '09:00', place: 'Example Market' },
			{ rank: 1 as const, start: '14:00', place: 'Test Plaza' },
			{ rank: 1 as const, start: '14:00', place: 'Sample Library' },
			{ rank: 2 as const, start: '09:00', place: 'Another Place' }
		];
		expect([...spots].sort(compareVolunteerSpots).map((s) => s.place)).toEqual([
			'Sample Library',
			'Test Plaza',
			'Another Place',
			'Example Market'
		]);
	});
	test('the legend and badge words', () => {
		expect(PRIORITY_ONLY_LEGEND).toBe('Only priority shifts are displayed below.');
		expect(PRIORITY_BADGE).toBe('Priority shift');
	});
});
