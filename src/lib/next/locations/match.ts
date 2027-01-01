/**
 * Pure name matching for Add a Location: checks whether a typed location name
 * matches or nearly matches an existing location on the schedule.
 */

export type PlaceNameEntry = {
	key: string;
	name: string;
	href: string;
	areaLabel: string | null;
};

export type SimilarPlaceMatch = PlaceNameEntry & {
	exact: boolean;
};

const STOP_WORDS = new Set([
	'the',
	'at',
	'in',
	'on',
	'of',
	'and',
	'for',
	'by',
	'near',
	'to',
	'a',
	'an'
]);

const ABBREV: Record<string, string> = {
	st: 'street',
	ave: 'avenue',
	rd: 'road',
	blvd: 'boulevard',
	dr: 'drive',
	ln: 'lane',
	ct: 'court',
	pl: 'place',
	sq: 'square',
	pk: 'park',
	pkwy: 'parkway',
	ctr: 'center',
	cnt: 'center',
	lib: 'library',
	mkt: 'market',
	sta: 'station',
	mt: 'mount',
	n: 'north',
	s: 'south',
	e: 'east',
	w: 'west'
};

export function normalizePlaceName(raw: string): string {
	return raw.trim().toLowerCase().replace(/\s+/g, ' ');
}

function canonicalTokens(raw: string): string[] {
	return raw
		.toLowerCase()
		.replace(/[^a-z0-9\s]/g, ' ')
		.split(/\s+/)
		.filter(Boolean)
		.map((t) => ABBREV[t] ?? t)
		.filter((t) => !STOP_WORDS.has(t));
}

function editDistance(a: string, b: string): number {
	if (a === b) return 0;
	if (Math.abs(a.length - b.length) > 2) return 3;
	const dp = Array.from({ length: b.length + 1 }, (_, j) => j);
	for (let i = 1; i <= a.length; i++) {
		let prev = dp[0];
		dp[0] = i;
		for (let j = 1; j <= b.length; j++) {
			const cur = dp[j];
			dp[j] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[j], dp[j - 1]);
			prev = cur;
		}
	}
	return dp[b.length];
}

/**
 * Finds locations whose name is the same or nearly the same as `typed`:
 * - exact match after trimming and collapsing spaces
 * - canonical match after expanding common street/place abbreviations (St -> Street)
 * - substring containment (length >= 4)
 * - small typo (edit distance <= 2 on comparable-length names)
 * - high token overlap (all significant words of the shorter name match)
 */
export function findSimilarPlaces(typed: string, existing: readonly PlaceNameEntry[]): SimilarPlaceMatch[] {
	const clean = normalizePlaceName(typed);
	if (clean.length < 2) return [];

	const typedTokens = canonicalTokens(typed);
	const typedCanon = typedTokens.join(' ');
	const out: SimilarPlaceMatch[] = [];

	for (const entry of existing) {
		const candClean = normalizePlaceName(entry.name);
		if (!candClean) continue;
		if (candClean === clean) {
			out.push({ ...entry, exact: true });
			continue;
		}

		const candTokens = canonicalTokens(entry.name);
		const candCanon = candTokens.join(' ');

		let similar = false;
		if (typedCanon && candCanon && typedCanon === candCanon) {
			similar = true;
		} else if (
			clean.length >= 4 &&
			candClean.length >= 4 &&
			(candClean.includes(clean) || clean.includes(candClean))
		) {
			similar = true;
		} else if (
			typedCanon.length >= 4 &&
			candCanon.length >= 4 &&
			(candCanon.includes(typedCanon) || typedCanon.includes(candCanon))
		) {
			similar = true;
		} else if (typedCanon.length >= 5 && candCanon.length >= 5 && editDistance(typedCanon, candCanon) <= 2) {
			similar = true;
		} else if (typedTokens.length >= 2 && candTokens.length >= 2) {
			const [shorter, longer] =
				typedTokens.length <= candTokens.length ? [typedTokens, candTokens] : [candTokens, typedTokens];
			const matched = shorter.filter((t) =>
				longer.some((u) => u === t || (t.length >= 4 && u.length >= 4 && editDistance(t, u) <= 1))
			).length;
			if (matched === shorter.length || (shorter.length >= 3 && matched >= shorter.length - 1)) {
				similar = true;
			}
		}

		if (similar) out.push({ ...entry, exact: false });
	}

	out.sort((a, b) => Number(b.exact) - Number(a.exact) || a.name.localeCompare(b.name));
	return out;
}
