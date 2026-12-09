/**
 * Who fits an open spot, by day: the one rule the call list, the open spots
 * board and Refill share, and the same rule as the workbook's Home tab
 * (sections 4 and 5). Matching is by day; "times they can do" is free text,
 * read only for morning, afternoon and evening (`timesFit`).
 */

import { slotsFit } from './usualDays';

const SHORT = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;

/** Which part of the day a start time falls in: before 12:00, 12:00 to before 17:00, from 17:00. */
export function timeOfDay(start: string): 'Mornings' | 'Afternoons' | 'Evenings' {
	const hour = Number(start.slice(0, 2));
	return hour < 12 ? 'Mornings' : hour < 17 ? 'Afternoons' : 'Evenings';
}

const PARTS: Record<'Mornings' | 'Afternoons' | 'Evenings', RegExp> = { Mornings: /morning/, Afternoons: /afternoon/, Evenings: /evening/ };

/**
 * Whether the times someone typed ("Mornings", "Afternoons, evenings") fit a
 * shift's start. Text that names none of the three (blank, "Any time",
 * "Weekends", "after work") fits any start. The call list, the open spots
 * board and Refill all use this.
 */
export function timesFit(freeTimes: string, start: string): boolean {
	// The Usual times chips (2026-12-08): a start fits when it falls in a slot picked.
	const slot = slotsFit(freeTimes, start);
	if (slot !== null) return slot;
	const t = freeTimes.toLowerCase();
	const named = Object.values(PARTS).some((re) => re.test(t));
	return !named || PARTS[timeOfDay(start)].test(t);
}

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
import { priorityRank, type PriorityKind } from './priorities';

export type SpotChoice = {
	shiftKey: string;
	date: string;
	start: string;
	/** Ticked that day on Availability for that week: the surest. */
	ticked: boolean;
	usual: boolean;
	/** True when the spot is any priority (★ or ◆). */
	star: boolean;
	/** Priority kind (`'star'` for Priority data ★, `'place'` for Places.Priority ◆, or null). */
	priority?: PriorityKind;
};

export const choicePriority = (s: Pick<SpotChoice, 'star' | 'priority'>): PriorityKind =>
	s.priority !== undefined ? s.priority : s.star ? 'star' : null;

/** Ticked first, then ★, then ◆, then the soonest, then the earliest start. */
export function bestSpot<T extends SpotChoice>(spots: T[]): T | null {
	if (!spots.length) return null;
	return [...spots].sort(
		(a, b) =>
			Number(b.ticked) - Number(a.ticked) ||
			priorityRank(choicePriority(a)) - priorityRank(choicePriority(b)) ||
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
	if (choicePriority(p.best) !== null) return 'priority';
	return 'usual';
}

const QUAD: Record<string, string> = { nw: 'northwest', ne: 'northeast', se: 'southeast', sw: 'southwest' };

/** A part of town as typed (NW, Northwest, ...), lowercased and spelled out. */
export const normArea = (s: string | null | undefined): string => {
	const t = (s ?? '').trim().toLowerCase();
	return QUAD[t] ?? t;
};

const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** What a person has told the group, for scoring one shift. */
export type FitPerson = {
	key: string;
	isNew: boolean;
	/** Days ticked on Availability for the shift's week: 'mon' to 'sun'. */
	freeDays: string[];
	/** "Times they can do" for that week, as typed. */
	freeTimes: string;
	/** Parts of town they will go to, as typed. */
	areas: string[];
	/** Neighborhood regions from "Wants to petition near", split on ";". Empty when none. */
	regions?: string[];
	/** Usual days as typed ("Sat, Sun"): the text, or an empty list. */
	usualDays: string[];
	/** When the latest "Can't help now" was logged. */
	cantHelpSince: Date | null;
};

/** One shift to score: its place's part of town as typed, or null. */
export type FitShift = { key: string; date: string; start: string; end: string; area: string | null; /** The place's Area (a neighborhood region), or null. */ region?: string | null };

/** "Wants to petition near" split into its regions: on ";", trimmed, empties dropped. */
export const splitRegions = (s: string | null | undefined): string[] => (s ?? '').split(';').map((x) => x.trim()).filter(Boolean);

/** Region text for comparing: trimmed, spaces collapsed, lowercase, curly quotes straightened. */
export const normRegion = (s: string | null | undefined): string =>
	(s ?? '').replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * Part of town match, one rule. When the place has an Area and the person
 * named at least one region, they match when a region equals the Area, and the
 * quadrant is not looked at. Otherwise the quadrant comparison decides.
 * Returns the text to show as the reason, or null for no match.
 */
export function areaMatch(p: Pick<FitPerson, 'areas' | 'regions'>, s: Pick<FitShift, 'area' | 'region'>): string | null {
	const regions = (p.regions ?? []).map(normRegion).filter(Boolean);
	const region = normRegion(s.region);
	if (region && regions.length) return regions.includes(region) ? (s.region ?? '').trim() : null;
	const here = normArea(s.area);
	return here && p.areas.map(normArea).includes(here) ? (s.area ?? here) : null;
}

export type FitResult = {
	score: number;
	reasons: string[];
	tier: 'strong' | 'could' | 'other';
	/** Said "Can't help now" in the last 14 days: last in `other`. */
	recentNo: boolean;
};

const FOURTEEN_DAYS = 14 * 86_400_000;

/**
 * How well a shift suits a person: free that day +5, usual day +3, will go to
 * its part of town +2, new +1. The call list, the open spots board, Refill
 * and the person page all score this way. The tier: strong when free that
 * weekday at a time that fits the start (and no "Can't help now" in the last
 * 14 days); could when free that weekday or usually that day; otherwise other,
 * a recent "Can't help now" always other.
 */
export function fitScore(p: FitPerson, s: FitShift, now: Date = new Date()): FitResult {
	const dayIndex = (new Date(`${s.date}T00:00:00Z`).getUTCDay() + 6) % 7;
	const reasons: string[] = [];
	let score = 0;
	if (p.freeDays.includes(SHORT[dayIndex])) {
		reasons.push(`Free ${DAY_NAMES[dayIndex]}${p.freeTimes.trim() ? ` ${p.freeTimes.trim().toLowerCase()}` : ''}`);
		score += 5;
	}
	const usual = p.usualDays.join(', ');
	if (usualOn(usual, dayIndex)) {
		reasons.push(`Usually does ${usual}`);
		score += 3;
	}
	const where = areaMatch(p, s);
	if (where) {
		reasons.push(where);
		score += 2;
	}
	if (p.isNew) {
		reasons.push('New. No shift yet');
		score += 1;
	}
	const free = p.freeDays.includes(SHORT[dayIndex]);
	const recentNo = !!p.cantHelpSince && now.getTime() - p.cantHelpSince.getTime() < FOURTEEN_DAYS;
	const tier = recentNo ? 'other' : free && timesFit(p.freeTimes, s.start) ? 'strong' : free || usualOn(usual, dayIndex) ? 'could' : 'other';
	return { score, reasons, tier, recentNo };
}
