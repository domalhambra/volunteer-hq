/**
 * Who fits an open spot, by day: the one rule the call list, the open spots
 * board and Refill share, and the same rule as the workbook's Home tab
 * (sections 4 and 5). Matching is by day, not time of day: "times they can do"
 * is free text.
 */

const SHORT = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;

/** Usual days ("Sat, Sun", "Every day", "Thursdays") include this weekday, 0 Monday to 6 Sunday. */
export function usualOn(usualDays: string | null | undefined, weekdayIndex: number): boolean {
	const t = (usualDays ?? '').toLowerCase();
	if (!t.trim()) return false;
	if (/every\s*day|daily|any\s*day/.test(t)) return true;
	return t.includes(SHORT[weekdayIndex]);
}

export type ContactFlags = { phoneMissing: boolean; phoneCheck: boolean; emailMissing: boolean };

/** A phone is good with 10 digits, or 11 starting with 1. Anything else typed is flagged to check. */
export function contactFlags(phone: string | null | undefined, email: string | null | undefined): ContactFlags {
	const digits = (phone ?? '').replace(/\D/g, '');
	const phoneMissing = digits.length === 0;
	const phoneCheck = !phoneMissing && !(digits.length === 10 || (digits.length === 11 && digits.startsWith('1')));
	return { phoneMissing, phoneCheck, emailMissing: !(email ?? '').trim() };
}

/** One open spot a person fits: ticked that day on Availability, or on their usual days. */
export type SpotChoice = {
	shiftKey: string;
	date: string;
	start: string;
	/** Ticked that day on Availability for that week: the surest. */
	ticked: boolean;
	usual: boolean;
	/** A priority place or event that week. */
	star: boolean;
};

/** Ticked first, then a priority, then the soonest, then the earliest start. */
export function bestSpot<T extends SpotChoice>(spots: T[]): T | null {
	if (!spots.length) return null;
	return [...spots].sort(
		(a, b) =>
			Number(b.ticked) - Number(a.ticked) ||
			Number(b.star) - Number(a.star) ||
			a.date.localeCompare(b.date) ||
			a.start.localeCompare(b.start)
	)[0];
}

/** The call list's groups, best call first. */
export const TIERS = ['ticked', 'priority', 'usual', 'unreachable', 'ask', 'other-days', 'booked', 'said-no'] as const;
export type Tier = (typeof TIERS)[number];

export function callTier(p: {
	best: SpotChoice | null;
	booked: boolean;
	saidNo: boolean;
	/** A phone or an email on file. */
	reachable: boolean;
	/** Usual days typed on People. Defaults to true. */
	usualDays?: boolean;
	/** Usual days or any Availability row on file. */
	knowsDays: boolean;
}): Tier {
	if (p.saidNo) return 'said-no';
	if (p.booked) return 'booked';
	if (!p.best) return p.knowsDays ? 'other-days' : 'ask';
	if (!p.reachable && p.usualDays === false) return 'unreachable';
	if (p.best.ticked) return 'ticked';
	if (p.best.star) return 'priority';
	return 'usual';
}
