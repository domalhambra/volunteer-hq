import { describe, expect, it } from 'vitest';
import { WARDS, wardOf, wardsIn } from '../../src/lib/schedule/wards';

describe('wards', () => {
	it('lists the eight wards', () => expect(WARDS).toHaveLength(8));
	it('reads wards whatever the separator, once each', () => {
		expect(wardsIn('Ward 2, Ward 6')).toEqual(['Ward 2', 'Ward 6']);
		expect(wardsIn('ward 6; Ward 2;ward 6')).toEqual(['Ward 6', 'Ward 2']);
	});
	it('ignores neighborhood text and wards outside 1 to 8', () => {
		expect(wardsIn('Capitol Hill & Eastern Market')).toEqual([]);
		expect(wardsIn('Ward 9, Ward 12')).toEqual([]);
		expect(wardsIn(null)).toEqual([]);
	});
	it('reads a place Area', () => {
		expect(wardOf('Ward 4')).toBe('Ward 4');
		expect(wardOf('')).toBeNull();
	});
});
