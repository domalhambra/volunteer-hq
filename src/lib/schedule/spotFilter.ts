import { shiftEnd } from '../workbook/cells';
import { addDays } from './dates';
import { timeOfDay } from './fit';
import type { OpenSpot } from '../server/app/volunteer';

export type SpotQuery = { when: '3d' | 'week' | '2w'; tod: 'any' | 'am' | 'pm' | 'eve'; part: string | null };

const WHEN = ['3d', 'week', '2w'] as const;
const TOD = ['any', 'am', 'pm', 'eve'] as const;
/** How many days each When step reaches, counting today. */
const DAYS: Record<SpotQuery['when'], number> = { '3d': 3, week: 7, '2w': 14 };
const PART_OF_DAY = { am: 'Mornings', pm: 'Afternoons', eve: 'Evenings' } as const;

/** The filters in the address, each falling back to its default when missing or unknown. */
export function parseSpotQuery(params: URLSearchParams): SpotQuery {
	const when = params.get('when');
	const tod = params.get('tod');
	return {
		when: WHEN.find((w) => w === when) ?? '3d',
		tod: TOD.find((t) => t === tod) ?? 'any',
		part: params.get('part')?.trim() || null
	};
}

/**
 * The open spots that pass the filters, and how many there were before them.
 * Time of day uses the one split in fit.ts: before 12:00, 12:00 to before
 * 17:00, from 17:00. An unknown `when` or `tod` is the default.
 */
export function spotFilter(spots: OpenSpot[], q: SpotQuery, today: string): { shown: OpenSpot[]; total: number } {
	const last = addDays(today, (DAYS[q.when] ?? DAYS['3d']) - 1);
	const part = q.tod in PART_OF_DAY ? PART_OF_DAY[q.tod as keyof typeof PART_OF_DAY] : null;
	const shown = spots.filter(
		(s) => s.date <= last && (!part || timeOfDay(s.start) === part) && (!q.part || s.part === q.part)
	);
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
