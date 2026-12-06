import { norm } from '../workbook/keys';

/**
 * Requested buddy: the name a person typed, matched against People. Pure.
 *
 * A name matches when exactly one other person has it, by `norm`: the whole
 * name, not a first name or a near spelling. Two people with that name, or none,
 * or the asker's own name, is no match, and the request goes to organizers.
 * A volunteer is never told which (Dom, 2026-12-06).
 */
export type BuddyPerson = { key: string; name: string | null; archived?: boolean };

/** The longest buddy name the app keeps. Longer text is cut. */
export const BUDDY_MAX = 80;

/** The typed text, trimmed and cut to `BUDDY_MAX`; null when blank. */
export function cleanBuddy(typed: string | null | undefined): string | null {
	const t = (typed ?? '').replace(/\s+/g, ' ').trim().slice(0, BUDDY_MAX).trim();
	return t || null;
}

/** The key of the one person the typed name matches, else null. */
export function matchBuddy(typed: string | null | undefined, askerKey: string, people: readonly BuddyPerson[]): string | null {
	const t = cleanBuddy(typed);
	if (!t) return null;
	const want = norm(t);
	const found = people.filter((p) => !p.archived && p.name && norm(p.name) === want);
	if (found.length !== 1 || found[0].key === askerKey) return null;
	return found[0].key;
}

/** Each asker's matched buddy, by asker key. Only askers whose request matches are in it. */
export function buddyPairs(people: readonly (BuddyPerson & { requestedBuddy: string | null })[]): Map<string, string> {
	const out = new Map<string, string>();
	for (const p of people) {
		if (p.archived || !p.requestedBuddy) continue;
		const b = matchBuddy(p.requestedBuddy, p.key, people);
		if (b) out.set(p.key, b);
	}
	return out;
}

/** The people who asked for `key` as their buddy, by matched request. */
export function askersOf(key: string, people: readonly (BuddyPerson & { requestedBuddy: string | null })[]): string[] {
	return [...buddyPairs(people)].filter(([, b]) => b === key).map(([a]) => a);
}

/** The people whose request matches nobody: the typed text stays theirs, for organizers only. */
export function unmatchedBuddies(people: readonly (BuddyPerson & { requestedBuddy: string | null })[]): string[] {
	const pairs = buddyPairs(people);
	return people.filter((p) => !p.archived && cleanBuddy(p.requestedBuddy) && !pairs.has(p.key)).map((p) => p.key);
}
