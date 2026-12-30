/**
 * The days of the volunteer calendar. Pure: the page passes the open spots,
 * the dates of the shifts the person holds, and the dates of their picks.
 */
import { addDays, weekday } from './dates';
import { isVolunteerPriority } from './priorities';
import type { OpenSpot } from '../server/app/volunteer';

export type CalDay = {
	date: string;
	/** open: a spot to take, or a shift the person holds; past: before today; none: nothing. */
	state: 'open' | 'none' | 'past';
	booked: boolean;
	picked: boolean;
	/** Open shifts that day, not counting ones the person holds. On a runner's calendar: their runs that day. */
	open: number;
	today: boolean;
	/** An open spot that day is a priority (Shifts or Places Priority). Never on a past day. */
	priority: boolean;
	/** A runner's calendar only (spec 7): runs that day asked of every runner, with the pool on. */
	asked?: number;
};

/** The calendar never shows fewer weeks than this, so a short list of dates still reads as a calendar. */
const LEAST_WEEKS = 4;

/**
 * Whole weeks, Sunday first, from the week of `today` to the week of `last`, the
 * furthest day with something on it, straight across the end of a month (Dom,
 * 2026-12-30: a December page ending on the 31st read as no shifts after it).
 */
export function comingDays(today: string, last: string | null, open: OpenSpot[], booked: string[], picked: string[]): CalDay[] {
	const first = addDays(today, -(weekday(today) % 7));
	const least = addDays(first, LEAST_WEEKS * 7 - 1);
	const end = last && last > least ? addDays(last, 6 - (weekday(last) % 7)) : least;
	const days: CalDay[] = [];
	const openOn = new Map<string, number>();
	for (const s of open) openOn.set(s.date, (openOn.get(s.date) ?? 0) + 1);
	const priorityOn = new Set(open.filter(isVolunteerPriority).map((s) => s.date));
	const hasBooked = new Set(booked);
	const hasPicked = new Set(picked);
	for (let date = first; date <= end; date = addDays(date, 1)) {
		const live = openOn.has(date) || hasBooked.has(date);
		days.push({
			date,
			state: date < today ? 'past' : live ? 'open' : 'none',
			booked: hasBooked.has(date),
			picked: hasPicked.has(date),
			open: openOn.get(date) ?? 0,
			today: date === today,
			priority: date >= today && priorityOn.has(date)
		});
	}
	return days;
}

/**
 * Every day of `month` on a runner's Sheet runs calendar (spec 7): a day with
 * runs given to this runner is open, past or not, since a run still to do is
 * theirs until it is done; a day ahead with runs asked of the runners is open
 * too. `mine` and `asked` are run dates, one per run.
 */
export function runDays(month: string, today: string, mine: string[], asked: string[]): CalDay[] {
	const count = (dates: string[]) => {
		const m = new Map<string, number>();
		for (const d of dates) m.set(d, (m.get(d) ?? 0) + 1);
		return m;
	};
	const mineOn = count(mine);
	const askedOn = count(asked.filter((d) => d >= today));
	const days: CalDay[] = [];
	for (let date = `${month}-01`; date.slice(0, 7) === month; date = addDays(date, 1)) {
		const n = mineOn.get(date) ?? 0;
		const a = askedOn.get(date) ?? 0;
		days.push({ date, state: n + a > 0 ? 'open' : date < today ? 'past' : 'none', booked: false, picked: false, open: n, today: date === today, priority: false, asked: a });
	}
	return days;
}

/** The first day with something to show; null when there is none. */
export function firstOpenDay(days: CalDay[]): string | null {
	return days.find((d) => d.state === 'open')?.date ?? null;
}

/** The place line of a shift: ward first, so a long list can be scanned by ward (2026-12-21). A place not set yet has no address. */
export function placeLine(s: Pick<OpenSpot, 'where' | 'address' | 'part' | 'toConfirm'> & Partial<Pick<OpenSpot, 'ward'>>): { title: string; note: string; confirm: boolean } {
	const area = [s.ward, s.part].filter(Boolean).join(' · ');
	if (s.toConfirm) {
		return { title: 'Place to be confirmed', note: `${area ? `${area}. ` : ''}We message you the place the day before.`, confirm: true };
	}
	return { title: s.where, note: [area, s.address].filter(Boolean).join(' · '), confirm: false };
}
