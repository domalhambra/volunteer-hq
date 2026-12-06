import { describe, expect, it } from 'vitest';
import { nearTag } from '../../src/lib/schedule/nearWords';

describe('nearTag (M14)', () => {
	it('names the part when the run words do not end in it', () => {
		expect(nearTag('Drop 40 sheets for Avery', 'NE', 'same')).toBe('NE · near you');
		expect(nearTag('Pick up from Sample Library', 'SW', 'far')).toBe('SW · across town');
	});
	it('does not say the part twice when the address already ends in it', () => {
		expect(nearTag('Drop 40 sheets at 14 Example St NW', 'NW', 'same')).toBe('· near you');
		expect(nearTag('Pick up at 18 Sample St ne.', 'NE', 'next')).toBe('· next part over');
	});
	it('matches the part as a whole word only', () => {
		expect(nearTag('Drop at 2 Ownw Rd', 'NW', 'same')).toBe('NW · near you');
	});
});
