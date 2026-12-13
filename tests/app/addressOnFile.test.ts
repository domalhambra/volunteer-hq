import { describe, expect, test } from 'vitest';
import { addressOnFileOf } from '../../src/lib/server/app/moreSheets';

// The address a volunteer reads on the sheets step (Dennis, 2026-12-12). People's Home address
// holds "street, Washington, DC" and Unit a bare number; before this the page read "…, Washington, DC, 800".
describe('addressOnFileOf', () => {
	test('street, Washington, DC with a bare unit reads street, Unit, city and ZIP', () => {
		expect(addressOnFileOf({ home_address: '100 Example St NW, Washington, DC', unit: '800', zip: '20009' })).toBe(
			'100 Example St NW, Unit 800, Washington, DC 20009'
		);
	});
	test('no comma and D.C. spellings read the same', () => {
		expect(addressOnFileOf({ home_address: '100 Example St NW Washington D.C.', unit: null, zip: '20009' })).toBe('100 Example St NW, Washington, DC 20009');
	});
	test('a unit that already says what it is keeps its words', () => {
		expect(addressOnFileOf({ home_address: '100 Example St NW, Washington, DC', unit: 'Apt 4', zip: '20009' })).toBe('100 Example St NW, Apt 4, Washington, DC 20009');
	});
	test('no ZIP still ends at DC, without doubling the city', () => {
		expect(addressOnFileOf({ home_address: '100 Example St NW, Washington, DC', unit: null, zip: null })).toBe('100 Example St NW, Washington, DC');
	});
	test('another shape keeps its words, adding the unit and a ZIP it lacks', () => {
		expect(addressOnFileOf({ home_address: '1 Fixture Rd, Arlington, VA', unit: '2', zip: '22201' })).toBe('1 Fixture Rd, Arlington, VA, Unit 2, 22201');
		expect(addressOnFileOf({ home_address: '1 Fixture Rd, Arlington, VA 22201', unit: null, zip: '22201' })).toBe('1 Fixture Rd, Arlington, VA 22201');
	});
	test('no street is no address, whatever the ZIP', () => {
		expect(addressOnFileOf({ home_address: null, unit: '800', zip: '20009' })).toBeNull();
	});
});
