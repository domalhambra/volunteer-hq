import { partLetters } from './planWords';

/**
 * Addresses as a volunteer reads them (B5 and C9, Dennis, 2026-12-12). Pure.
 * A blank quadrant, unit or ZIP leaves no stray comma, space or dot behind, and a
 * venue address with no ZIP ends cleanly.
 */

export type AddressFields = {
	home_address: string | null;
	unit: string | null;
	zip: string | null;
	home_quadrant?: string | null;
};

const blank = (v: string | null | undefined) => (v ?? '').trim() === '';
const text = (v: string | null | undefined) => (blank(v) ? null : v!.trim());

/** The pieces between commas, each trimmed, empty ones and lone dots dropped, joined again with ", ". Null when nothing is left. */
export function tidyAddress(address: string | null | undefined): string | null {
	const parts = (address ?? '')
		.split(',')
		.map((p) => p.replace(/\s+/g, ' ').trim())
		.filter((p) => p !== '' && !/^[.\s]+$/.test(p));
	return parts.length ? parts.join(', ') : null;
}

const QUADRANT_END = /\b(n\.?\s?w|n\.?\s?e|s\.?\s?w|s\.?\s?e|northwest|northeast|southwest|southeast)\.?$/i;

/** Whether a street already ends with a quadrant: "NW", "N.W.", "Northwest". */
export const endsWithQuadrant = (street: string) => QUADRANT_END.test(street.trim());

/**
 * The address on file as a volunteer reads it (Dennis, 2026-12-12): "1234 X St NW, Unit 800, Washington, DC 20009".
 * People's Home address holds "street, Washington, DC" and Unit a bare number, so the unit goes after the street,
 * labelled, and the ZIP after DC. People's Quadrant follows the street, unless the street already ends with one
 * (B5 and C9, 2026-12-12). Any other shape keeps its words, the quadrant after its first part, with the unit and a
 * ZIP it lacks after them. A blank quadrant, unit or ZIP leaves no stray comma, space or dot (`tidyAddress`).
 */
export function addressOnFileOf(p: AddressFields): string | null {
	const whole = tidyAddress(p.home_address);
	if (!whole) return null;
	const rawUnit = text(p.unit);
	const unit = rawUnit ? (/^[0-9a-z-]+$/i.test(rawUnit) ? `Unit ${rawUnit}` : rawUnit) : null;
	const zip = text(p.zip);
	const quadrant = partLetters(p.home_quadrant);
	const withQuadrant = (street: string) => (quadrant && !endsWithQuadrant(street) ? `${street} ${quadrant}` : street);
	const dc = /^(.*?)[,\s]*washington[,\s]+d\.?\s?c\.?\s*$/i.exec(whole);
	if (dc && tidyAddress(dc[1])) return tidyAddress([withQuadrant(tidyAddress(dc[1])!), unit, `Washington, DC${zip ? ` ${zip}` : ''}`].filter(Boolean).join(', '));
	const [first, ...rest] = whole.split(', ');
	const tail = zip && !whole.includes(zip) ? zip : null;
	return tidyAddress([withQuadrant(first), ...rest, unit, tail].filter(Boolean).join(', '));
}
