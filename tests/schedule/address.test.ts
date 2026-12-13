import { describe, expect, test } from 'vitest';
import { endsWithQuadrant, tidyAddress } from '../../src/lib/schedule/address';

// B5 and C9 (Dennis, 2026-12-12): venue and home addresses read with no stray comma, space or dot.
describe('tidyAddress', () => {
	test('a venue address with no ZIP ends cleanly', () => {
		expect(tidyAddress('100 Sample Ave NE, Washington, DC, ')).toBe('100 Sample Ave NE, Washington, DC');
		expect(tidyAddress('100 Sample Ave NE , Washington, DC ,  .')).toBe('100 Sample Ave NE, Washington, DC');
	});
	test('a clean address is unchanged', () => {
		expect(tidyAddress('100 Sample Ave NE, Washington, DC 20002')).toBe('100 Sample Ave NE, Washington, DC 20002');
	});
	test('nothing left is null', () => {
		expect(tidyAddress(' , ')).toBeNull();
		expect(tidyAddress(null)).toBeNull();
	});
});

describe('endsWithQuadrant', () => {
	test('reads each way People writes a quadrant', () => {
		for (const s of ['1 Example St NW', '1 Example St N.W.', '1 Example St ne', '1 Example St Southeast']) expect(endsWithQuadrant(s)).toBe(true);
		for (const s of ['1 Example St', '1 Newark St', '1 Swann St']) expect(endsWithQuadrant(s)).toBe(false);
	});
});
