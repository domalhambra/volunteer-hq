/**
 * Addresses as a volunteer reads them (B5 and C9, Dennis, 2026-12-12). Pure.
 * A blank quadrant, unit or ZIP leaves no stray comma, space or dot behind, and a
 * venue address with no ZIP ends cleanly.
 */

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
