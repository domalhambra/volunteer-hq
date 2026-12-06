/**
 * "Open in maps" (Dom, 2026-12-06): a Google Maps search for an address, in the
 * link format Google documents for apps (Maps URLs, `api=1`). It opens the Maps
 * app on a phone that has it, else Google Maps in the browser. The app sends
 * nothing to Google itself: the person's own tap opens the link.
 */
export function mapsUrl(address: string): string {
	return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address.trim())}`;
}
