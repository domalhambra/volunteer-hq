import { describe, expect, test } from 'vitest';
import { moreThanks } from '../../src/lib/schedule/moreWords';

describe('moreThanks (4.5)', () => {
	test('the count, the way, and the shifts line by number', () => {
		expect(moreThanks(3, 'pickup', 2)).toBe('Thanks. We get 3 sheets to you. You can pick them up. You\'ll hear from us to schedule pickup. Your shifts show "sheets on the way" until they reach you.');
		expect(moreThanks(1, 'dropoff', 1)).toBe('Thanks. We get 1 sheet to you. You will need them dropped off. You\'ll hear from us to schedule drop-off. Your shift shows "sheets on the way" until they reach you.');
		expect(moreThanks(4, 'dropoff', 0)).toBe('Thanks. We get 4 sheets to you. You will need them dropped off. You\'ll hear from us to schedule drop-off.');
	});
});
