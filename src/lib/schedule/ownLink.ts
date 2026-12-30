/**
 * The scheduling link's booking area as rows to show (spec 4.2, 4.3). Pure: the page
 * load passes what it read, and gets back the rows of one day and the words of
 * each picked shift. Links are built by the caller with picksQuery.
 */
import type { PublicShift } from '../server/app/volunteer';
import { placeLine } from './calendarMonth';
import { dayMonthWords, monthDayOrdinal, shortMonthWords, shortWeekdayWords, timeRange, timeWords, weekdayWords } from './dates';
import { isVolunteerPriority, volunteerDayOrder, volunteerPriorityRank } from './priorities';
import { floating, overlapsHeld } from './spotFilter';

/** What a shift row on a day offers: book it, it is yours, picked, full, or at the same time as one held or picked. */
export type RowKind = 'open' | 'mine' | 'picked' | 'full' | 'clash';

export type ShiftRow = {
	key: string;
	date: string;
	start: string;
	from: string;
	to: string;
	/** Compact range with an en dash ("9–10 am", "11 am–1 pm", "10 am–noon") for time keys and notes. */
	time: string;
	place: ReturnType<typeof placeLine>;
	address: string | null;
	spots: number;
	open: number;
	kind: RowKind;
	/** An open, picked or clash row that is a priority (ticked on Shifts or Places): starred and lifts its place. */
	priority: boolean;
	/** A priority row ticked Pinned Priority on Shifts: puts its place ahead of other priority places. */
	pinned: boolean;
};

/** "10 am" and "1 pm": a row's start and end, each on its own. */
const clock = (t: string) => (t ? timeWords(t, '') : '');

export function shiftRow(s: PublicShift, kind: RowKind): ShiftRow {
	const priority = isVolunteerPriority(s) && (kind === 'open' || kind === 'picked' || kind === 'clash');
	return {
		key: s.key,
		date: s.date,
		start: s.start,
		from: clock(s.start),
		to: clock(s.end),
		time: timeRange(s.start, s.end),
		place: placeLine(s),
		address: s.toConfirm ? null : s.address,
		spots: s.spots,
		open: Math.max(0, s.open),
		kind,
		priority,
		pinned: priority && !!s.shiftPriority
	};
}

/**
 * Every shift on `date`, in the order of `volunteerDayOrder`: open ones, full ones
 * and the ones the person holds. `held` are the shifts the person holds that count against a new
 * one (a shift being swapped out does not); `picked` the shifts in the tray.
 */
export function dayRows(date: string, open: PublicShift[], full: PublicShift[], mine: PublicShift[], held: PublicShift[], picked: PublicShift[]): ShiftRow[] {
	const span = (s: PublicShift) => floating(s.date, s.start, s.end);
	const pickedKeys = new Set(picked.map((s) => s.key));
	const rows = [
		...mine.filter((s) => s.date === date).map((s) => shiftRow(s, 'mine')),
		...full.filter((s) => s.date === date).map((s) => shiftRow(s, 'full')),
		...open
			.filter((s) => s.date === date)
			.map((s) => {
				if (pickedKeys.has(s.key)) return shiftRow(s, 'picked');
				const others = [...held, ...picked].filter((o) => o.key !== s.key).map(span);
				return shiftRow(s, overlapsHeld(s, others) ? 'clash' : 'open');
			})
	];
	const byKey = new Map([...mine, ...full, ...open].map((s) => [s.key, s]));
	const order = (r: ShiftRow) => {
		const s = byKey.get(r.key);
		return {
			rank: r.priority && s ? volunteerPriorityRank(s) : (2 as const),
			start: r.start,
			place: r.place.title,
			note: r.place.note,
			address: r.address
		};
	};
	return volunteerDayOrder(rows.sort((a, b) => a.key.localeCompare(b.key)), order);
}

export type TrayItem = {
	key: string;
	date: string;
	weekday: string;
	day: string;
	month: string;
	fullDate: string;
	time: string;
	place: string;
	words: string;
	removeHref: string;
};

/** A picked shift in the tray: "Saturday 12 Dec, 10 am · Union Market". */
export function trayWords(s: PublicShift): string {
	return `${dayMonthWords(s.date)}, ${clock(s.start)} · ${placeLine(s).title}`;
}

/** A picked shift in the tray, with separate fields for the card and date tile (D10). */
export function trayItem(s: PublicShift, removeHref: string): TrayItem {
	return {
		key: s.key,
		date: s.date,
		weekday: shortWeekdayWords(s.date).toUpperCase(),
		day: String(Number(s.date.slice(8, 10))),
		month: shortMonthWords(s.date).toUpperCase(),
		fullDate: `${weekdayWords(s.date)}, ${monthDayOrdinal(s.date)}`,
		time: timeWords(s.start, s.end),
		place: placeLine(s).title,
		words: trayWords(s),
		removeHref
	};
}

/** "Saturday 12 Dec at Union Market": a shift named in a sentence (4.3). */
export function shiftAt(s: Pick<PublicShift, 'date' | 'where' | 'address' | 'part' | 'toConfirm'>): string {
	return `${dayMonthWords(s.date)} at ${s.toConfirm ? 'a place to be confirmed' : s.where}`;
}
