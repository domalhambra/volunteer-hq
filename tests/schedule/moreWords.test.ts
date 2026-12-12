import { describe, expect, test } from 'vitest';
import { moreThanks } from '../../src/lib/schedule/moreWords';

describe('moreThanks (4.5)', () => {
	test('the count, the way, and the shifts line by number', () => {
		expect(moreThanks(3, 'pickup', 2)).toBe("Sheet pickup requested (3 sheets). We'll reach out soon to set a pickup time and place. Your shifts will stay tentative until pickup is scheduled.");
		expect(moreThanks(1, 'dropoff', 1)).toBe("Sheet drop-off requested (1 sheet). We'll reach out soon to set a drop-off time. Your shift will stay tentative until drop-off is scheduled.");
		expect(moreThanks(4, 'dropoff', 0)).toBe("Sheet drop-off requested (4 sheets). We'll reach out soon to set a drop-off time.");
		expect(moreThanks(1, 'pickup', 0)).toBe("Sheet pickup requested (1 sheet). We'll reach out soon to set a pickup time and place.");
	});
});
