import { describe, expect, test } from 'vitest';
import {
	buildPrioritySource,
	comparePrioritySpots,
	compareVolunteerSpots,
	isPriorityPlace,
	PRIORITY_BADGE,
	PRIORITY_LEGEND,
	PRIORITY_ONLY_LEGEND,
	priorityOfSpot,
	priorityPrefix,
	priorityRank,
	prioritySymbol
} from '../../src/lib/schedule/priorities';

describe('priority helper', () => {
	test('stars count on their date only and stop counting once passed', () => {
		const source = buildPrioritySource(
			'2025-12-05',
			[
				{ place: 'Example Market', date: '2025-12-04' }, // past
				{ place: '  example   market ', date: '2025-12-05' }, // today
				{ place: 'Test Plaza', date: '2025-12-06' } // future
			],
			['Sample Library']
		);
		expect(priorityOfSpot(source, 'Example Market', '2025-12-04')).toBeNull();
		expect(priorityOfSpot(source, 'Example Market', '2025-12-05')).toBe('star');
		expect(priorityOfSpot(source, 'Example Market', '2025-12-06')).toBeNull();
		expect(priorityOfSpot(source, 'Test Plaza', '2025-12-06')).toBe('star');
		expect(priorityOfSpot(source, 'Sample Library', '2025-12-05')).toBe('place');
		expect(priorityOfSpot(source, 'Other Place', '2025-12-05')).toBeNull();
	});

	test('the star and the tick on one spot make it a priority twice (C4)', () => {
		const source = buildPrioritySource(
			'2025-12-05',
			[{ place: 'Example Market', date: '2025-12-06' }],
			['Example Market']
		);
		expect(priorityOfSpot(source, 'Example Market', '2025-12-06')).toBe('both');
		expect(priorityOfSpot(source, 'Example Market', '2025-12-07')).toBe('place');
	});

	test('a spot that is a priority twice ranks above one with the star or the tick, which ranks above none (C4)', () => {
		// Made-up places: one for each case on the same day and start.
		const source = buildPrioritySource(
			'2025-12-05',
			[
				{ place: 'Star Only Plaza', date: '2025-12-06' },
				{ place: 'Both Market', date: '2025-12-06' }
			],
			['Tick Only Library', 'Both Market']
		);
		const spot = (place: string) => ({ id: place, priority: priorityOfSpot(source, place, '2025-12-06'), date: '2025-12-06', start: '09:00' });
		const spots = ['No Priority Corner', 'Tick Only Library', 'Star Only Plaza', 'Both Market'].map(spot);
		expect(spots.map((s) => s.priority)).toEqual([null, 'place', 'star', 'both']);
		expect([...spots].sort(comparePrioritySpots).map((s) => s.id)).toEqual(['Both Market', 'Star Only Plaza', 'Tick Only Library', 'No Priority Corner']);
		expect(priorityRank('both')).toBeLessThan(priorityRank('star'));
		expect(priorityRank('both')).toBeLessThan(priorityRank('place'));
		// A priority twice beats a single priority on an earlier date.
		const early = { id: 'tick-early', priority: 'place' as const, date: '2025-12-05', start: '08:00' };
		expect([early, spot('Both Market')].sort(comparePrioritySpots).map((s) => s.id)).toEqual(['Both Market', 'tick-early']);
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
		const source = buildPrioritySource('2025-12-05', [{ place: 'Test Plaza', date: '2025-12-06' }], ['Example Market']);
		expect(isPriorityPlace(source, '  example   MARKET ')).toBe(true);
		expect(isPriorityPlace(source, 'Test Plaza')).toBe(false);
		expect(isPriorityPlace(source, null)).toBe(false);
		expect(isPriorityPlace(source, '')).toBe(false);
	});
	test('compareVolunteerSpots: priority first, then start, then place', () => {
		const spots = [
			{ priority: false, start: '09:00', place: 'Example Market' },
			{ priority: true, start: '14:00', place: 'Test Plaza' },
			{ priority: true, start: '14:00', place: 'Sample Library' },
			{ priority: false, start: '09:00', place: 'Another Place' }
		];
		expect([...spots].sort(compareVolunteerSpots).map((s) => s.place)).toEqual([
			'Sample Library',
			'Test Plaza',
			'Another Place',
			'Example Market'
		]);
	});
	test('the legend and badge words', () => {
		expect(PRIORITY_LEGEND).toBe('★ Priority shift: please consider these first.');
		expect(PRIORITY_ONLY_LEGEND).toBe('Only priority shifts are displayed below.');
		expect(PRIORITY_BADGE).toBe('Priority shift');
	});
});
