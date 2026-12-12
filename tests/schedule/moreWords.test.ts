import { describe, expect, test } from 'vitest';
import { moreThanks, topUpThanks } from '../../src/lib/schedule/moreWords';

describe('moreThanks (W10)', () => {
	test('the count, the way, and the shifts line by number', () => {
		expect(moreThanks(3, 'pickup', 2)).toBe("Sheet pickup requested (3 sheets). We'll reach out soon to set a pickup time and place. Your shifts will stay tentative until pickup is scheduled.");
		expect(moreThanks(1, 'dropoff', 1)).toBe("Sheet drop-off requested (1 sheet). We'll reach out soon to set a drop-off time. Your shift will stay tentative until drop-off is scheduled.");
	});
});

describe('topUpThanks (D2c)', () => {
	test('future-day and same-day pickup and drop-off, singular and plural', () => {
		expect(topUpThanks(3, 'pickup', { place: 'Test Plaza', date: '2025-12-10', sameDay: false })).toBe(
			"Request received for 3 more sheets for Test Plaza on December 10th. You chose pickup. We'll reach out soon to set a pickup time and place."
		);
		expect(topUpThanks(1, 'dropoff', { place: 'Example Market', date: '2025-12-10', sameDay: false })).toBe(
			"Request received for 1 more sheet for Example Market on December 10th. You chose drop-off. We'll reach out soon to set a drop-off time."
		);
		expect(topUpThanks(2, 'pickup', { place: 'Test Plaza', date: '2025-12-05', sameDay: true })).toBe(
			"Request received for 2 more sheets for your shift today at Test Plaza. Because your shift is today, we'll do our best and reach out as soon as we can about pickup."
		);
		expect(topUpThanks(1, 'dropoff', { place: 'Test Plaza', date: '2025-12-05', sameDay: true })).toBe(
			"Request received for 1 more sheet for your shift today at Test Plaza. Because your shift is today, we'll do our best and reach out as soon as we can about drop-off."
		);
	});
});
