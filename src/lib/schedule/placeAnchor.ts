/** A safe HTML id for a place's card on the schedule day: "place-" and the key, lowercase, runs of other characters as one hyphen. Links to a place use `#` plus this. */
export function placeAnchor(placeKey: string): string {
	const slug = placeKey.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
	return `place-${slug}`;
}
