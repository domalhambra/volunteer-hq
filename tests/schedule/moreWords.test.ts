import { describe, expect, test } from 'vitest';
import {
	moreThanks,
	OWN_TIME_BUTTON,
	ownTimeCancelDone,
	ownTimeCardLine,
	ownTimeReturnLine,
	ownTimeThanks
} from '../../src/lib/schedule/moreWords';

describe('moreThanks (W10)', () => {
	test('the count, the way, and the shifts line by number', () => {
		expect(moreThanks(3, 'pickup', 2)).toBe("Sheet pickup requested (3 sheets). We'll reach out soon to set a pickup time and place. Your shifts will stay tentative until pickup is scheduled.");
		expect(moreThanks(1, 'dropoff', 1)).toBe("Sheet drop-off requested (1 sheet). We'll reach out soon to set a drop-off time. Your shift will stay tentative until drop-off is scheduled.");
	});
});

describe('own-time sheets words', () => {
	test('thanks, card lines, return lines, and cancel wording', () => {
		expect(OWN_TIME_BUTTON).toBe('Get sheets without picking a shift');
		expect(ownTimeThanks(5, 'dropoff')).toBe("Request received for 5 sheets. We'll be in contact to schedule a drop-off.");
		expect(ownTimeThanks(1, 'pickup')).toBe("Request received for 1 sheet. We'll be in contact to schedule your pickup.");
		expect(ownTimeCardLine(5, 'dropoff', false)).toBe("We'll be in contact to schedule a drop-off of 5 sheets.");
		expect(ownTimeCardLine(5, 'pickup', false)).toBe("We'll be in contact to schedule your pickup of 5 sheets.");
		expect(ownTimeCardLine(5, 'dropoff', true)).toBe('You have 5 sheets.');
		expect(ownTimeReturnLine('pickup', '123 Oak St', '2026-12-19')).toBe("When you're done: we'll pick them up at 123 Oak St, by Sat, Dec 19.");
		expect(ownTimeReturnLine('bring', null, '2026-12-19')).toBe("When you're done: bring them to us by Sat, Dec 19.");
		// No date picked (optional since 2026-12-21).
		expect(ownTimeReturnLine('pickup', '123 Oak St', null)).toBe("When you're done: we'll pick them up at 123 Oak St.");
		expect(ownTimeReturnLine('bring', null, null)).toBe("When you're done: bring them to us.");
		expect(ownTimeCancelDone(1)).toBe('Got it. We cancelled your request for 1 sheet.');
	});
});
