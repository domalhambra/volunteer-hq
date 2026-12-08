import { describe, expect, test } from 'vitest';
import {
	buildPrioritySource,
	comparePrioritySpots,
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

	test('★ beats ◆ when both apply to the same place and date', () => {
		const source = buildPrioritySource(
			'2025-12-05',
			[{ place: 'Example Market', date: '2025-12-06' }],
			['Example Market']
		);
		expect(priorityOfSpot(source, 'Example Market', '2025-12-06')).toBe('star');
		expect(priorityOfSpot(source, 'Example Market', '2025-12-07')).toBe('place');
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
