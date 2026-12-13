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
	// B5 and C9 (2026-12-12): People's Quadrant after the street, never twice, and no stray marks when a piece is blank.
	test('the quadrant follows the street', () => {
		expect(addressOnFileOf({ home_address: '1234 Example St, Washington, DC', unit: '800', zip: '20009', home_quadrant: 'NW' })).toBe(
			'1234 Example St NW, Unit 800, Washington, DC 20009'
		);
		expect(addressOnFileOf({ home_address: '1234 Example St, Washington, DC', unit: null, zip: null, home_quadrant: 'Northeast' })).toBe('1234 Example St NE, Washington, DC');
	});
	test('a street that already ends with its quadrant does not get it twice', () => {
		expect(addressOnFileOf({ home_address: '1234 Example St NW, Washington, DC', unit: null, zip: '20009', home_quadrant: 'NW' })).toBe('1234 Example St NW, Washington, DC 20009');
		expect(addressOnFileOf({ home_address: '1234 Example St N.W., Washington, DC', unit: null, zip: '20009', home_quadrant: 'NW' })).toBe('1234 Example St N.W., Washington, DC 20009');
	});
	test('a blank or unknown quadrant, unit or ZIP leaves no stray comma, space or dot', () => {
		expect(addressOnFileOf({ home_address: '1234 Example St ,  Washington, DC', unit: ' ', zip: '', home_quadrant: '' })).toBe('1234 Example St, Washington, DC');
		expect(addressOnFileOf({ home_address: '1234 Example St, , Washington, DC,', unit: null, zip: null, home_quadrant: 'somewhere' })).toBe('1234 Example St, Washington, DC');
		expect(addressOnFileOf({ home_address: '1 Fixture Rd, Arlington, VA, .', unit: null, zip: null, home_quadrant: null })).toBe('1 Fixture Rd, Arlington, VA');
	});
	test('no street is no address, whatever the ZIP', () => {
		expect(addressOnFileOf({ home_address: null, unit: '800', zip: '20009' })).toBeNull();
	});
});
