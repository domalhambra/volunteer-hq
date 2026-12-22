import { shiftEnd } from '../workbook/cells';
import { addDays } from './dates';
import { timeOfDay } from './fit';
import { isVolunteerPriority } from './priorities';
import type { OpenSpot } from '../server/app/volunteer';

import { WARDS, wardOf, type Ward } from './wards';

export type TimeKind = 'any' | 'am' | 'pm' | 'eve';
/** The filters that narrow open spots by what they are, not by how far ahead: time of day, ward, priority places. */
export type SpotNarrow = { tod: TimeKind; ward: Ward | null; pri: boolean };
export type SpotQuery = { when: '3d' | 'week' | '2w'; tod: TimeKind; ward: Ward | null };

const WHEN = ['3d', 'week', '2w'] as const;
const TOD = ['any', 'am', 'pm', 'eve'] as const;
/** How many days each When step reaches, counting today. */
const DAYS: Record<SpotQuery['when'], number> = { '3d': 3, week: 7, '2w': 14 };
const PART_OF_DAY = { am: 'Mornings', pm: 'Afternoons', eve: 'Evenings' } as const;

/** The words of each filter's keys, the same on every page that shows them. */
export const TIME_WORDS = [
	['any', 'Any'],
	['am', 'Morning'],
	['pm', 'Afternoon'],
	['eve', 'Evening']
] as const;

/** A ward from the address: "6" or "Ward 6"; anything else is no ward (All). */
export function parseWard(v: string | null | undefined): Ward | null {
	const t = (v ?? '').trim();
	return /^[1-8]$/.test(t) ? (`Ward ${t}` as Ward) : wardOf(t);
}

/** A ward as it goes in the address: "Ward 6" is `6`. */
export const wardParam = (w: Ward): string => w.slice(5);

/** The filters in the address, each falling back to its default when missing or unknown. */
export function parseSpotQuery(params: URLSearchParams): SpotQuery {
	const when = params.get('when');
	const tod = params.get('tod');
	return {
		when: WHEN.find((w) => w === when) ?? '3d',
		tod: TOD.find((t) => t === tod) ?? 'any',
		ward: parseWard(params.get('ward'))
	};
}

/** Time of day, ward and priority places from the address (`tod`, `ward`, `pri`), each falling back to its default. Unknown parameters (such as old `days`) are ignored. */
export function parseSpotNarrow(params: URLSearchParams): SpotNarrow {
	const tod = params.get('tod');
	return {
		tod: TOD.find((t) => t === tod) ?? 'any',
		ward: parseWard(params.get('ward')),
		pri: params.get('pri') === '1'
	};
}

/** The address parts of the narrowing filters, defaults left out. */
export function narrowParams(n: SpotNarrow): [string, string][] {
	const out: [string, string][] = [];
	if (n.tod !== 'any') out.push(['tod', n.tod]);
	if (n.ward) out.push(['ward', wardParam(n.ward)]);
	if (n.pri) out.push(['pri', '1']);
	return out;
}

/** True when no narrowing filter is set. */
export const narrowsNothing = (n: SpotNarrow): boolean => n.tod === 'any' && !n.ward && !n.pri;

/**
 * Whether a spot passes the time, ward and priority filters. Time of day uses the
 * one split in fit.ts: before 12:00, 12:00 to before 17:00, from 17:00.
 * An unknown value is no filter. A spot with no ward passes only All, unless it
 * is ticked on Shifts with an open spot (lifted across wards).
 */
export function spotMatches(
	s: { date: string; start: string; ward: Ward | null; open?: number; shiftPriority?: boolean; placePriority?: boolean },
	n: Partial<SpotNarrow>
): boolean {
	const part = n.tod && n.tod in PART_OF_DAY ? PART_OF_DAY[n.tod as keyof typeof PART_OF_DAY] : null;
	if (part && timeOfDay(s.start) !== part) return false;
	const lifted = !!s.shiftPriority && (s.open ?? 0) > 0;
	if (n.ward && s.ward !== n.ward && !lifted) return false;
	if (n.pri && !isVolunteerPriority(s)) return false;
	return true;
}

/** The wards to offer as filter keys: those with an open spot among `spots`, in Ward 1 to 8 order, and the chosen one even with none. */
export function wardChoices(spots: { ward: Ward | null; open: number }[], chosen: Ward | null = null): Ward[] {
	const have = new Set(spots.filter((s) => s.open > 0 && s.ward).map((s) => s.ward));
	return WARDS.filter((w) => have.has(w) || w === chosen);
}

/**
 * Shown under the filters when a ward is picked, some shifts show (ticked
 * Shifts priorities from other wards), and none of the shown shifts is in
 * the picked ward (2026-12-22).
 */
export function emptyWardLine(ward: Ward | null, shown: readonly { ward: Ward | null }[]): string | null {
	if (!ward || shown.length === 0) return null;
	if (shown.some((s) => s.ward === ward)) return null;
	return `No open shift in ${ward} matches your filters. These priority shifts are in other wards.`;
}

/**
 * The open spots that pass the filters, and how many there were before them.
 * An unknown `when` or `tod` is the default.
 */
export function spotFilter(spots: OpenSpot[], q: SpotQuery, today: string): { shown: OpenSpot[]; total: number } {
	const last = addDays(today, (DAYS[q.when] ?? DAYS['3d']) - 1);
	const shown = spots.filter((s) => s.date <= last && spotMatches(s, { tod: q.tod, ward: q.ward }));
	return { shown, total: spots.length };
}

/** A shift's start and end as one clock, whatever the zone, so two shifts compare. */
export function floating(date: string, start: string, end: string | null): { start: Date; end: Date } {
	return { start: new Date(`${date}T${start}:00Z`), end: new Date(`${date}T${shiftEnd(start, end)}:00Z`) };
}

/** The overlap rule `book.ts` refuses with: same day, each starts before the other ends. */
export function overlapsHeld(spot: Pick<OpenSpot, 'date' | 'start' | 'end'>, held: { start: Date; end: Date }[]): boolean {
	const mine = floating(spot.date, spot.start, spot.end);
	return held.some((h) => mine.start < h.end && h.start < mine.end);
}

/** The next wider When, or null when it is the widest. */
export const widerWhen = (when: SpotQuery['when']): SpotQuery['when'] | null => WHEN[WHEN.indexOf(when) + 1] ?? null;
