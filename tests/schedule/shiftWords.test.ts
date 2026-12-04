import { describe, expect, test } from 'vitest';
import { daysWords } from '../../src/lib/schedule/shiftWords';

describe('daysWords', () => {
	test('days that share a time are named together', () => {
		expect(
			daysWords([
				{ date: '2025-12-05', start: '10:00', end: '12:00' },
				{ date: '2025-12-06', start: '10:00', end: '12:00' },
				{ date: '2025-12-12', start: '10:00', end: '12:00' }
			])
		).toBe('Fri, Sat, 10 am to noon');
	});

	test('a day with two times lists both, joined by "and"', () => {
		expect(
			daysWords([
				{ date: '2025-12-06', start: '19:00', end: '20:00' },
				{ date: '2025-12-06', start: '10:00', end: '13:00' }
			])
		).toBe('Sat, 10 am to 1 pm and 7 to 8 pm');
	});

	test('no shifts gives no words', () => {
		expect(daysWords([])).toBe('');
	});
});
