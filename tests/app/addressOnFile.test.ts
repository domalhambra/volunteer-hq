import { describe, expect, test } from 'vitest';
import { addressOnFileOf } from '../../src/lib/server/app/moreSheets';

// The address a volunteer reads on the sheets step: street, unit, then city and ZIP (Dennis, 2026-12-12).
describe('addressOnFileOf', () => {
	test('a DC ZIP reads Washington, DC after the street and unit', () => {
		expect(addressOnFileOf({ home_address: '100 Example St NW', unit: '2B', zip: '20009' })).toBe('100 Example St NW, 2B, Washington, DC 20009');
	});
	test('another ZIP stands alone', () => {
		expect(addressOnFileOf({ home_address: '1 Fixture Rd', unit: null, zip: '22201' })).toBe('1 Fixture Rd, 22201');
	});
	test('no ZIP keeps the street and unit', () => {
		expect(addressOnFileOf({ home_address: '100 Example St NW', unit: null, zip: ' ' })).toBe('100 Example St NW');
	});
	test('no street is no address, whatever the ZIP', () => {
		expect(addressOnFileOf({ home_address: null, unit: null, zip: '20009' })).toBeNull();
	});
});
