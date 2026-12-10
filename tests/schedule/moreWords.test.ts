import { describe, expect, test } from 'vitest';
import { moreThanks } from '../../src/lib/schedule/moreWords';

describe('moreThanks (4.5)', () => {
	test('the count, the way, and the shifts line by number', () => {
		expect(moreThanks(3, 'pickup', 2)).toBe('Thanks. We\'ll get 3 sheets to you. You can pick them up. Your shifts won\'t be confirmed until someone calls you to schedule the sheet pickup.');
		expect(moreThanks(1, 'dropoff', 1)).toBe('Thanks. We\'ll get 1 sheet to you. You will need them dropped off. Your shift won\'t be confirmed until someone calls you to schedule the sheet drop-off.');
		expect(moreThanks(4, 'dropoff', 0)).toBe('Thanks. We\'ll get 4 sheets to you. You will need them dropped off. You\'ll hear from us soon to schedule drop-off.');
	});
});
