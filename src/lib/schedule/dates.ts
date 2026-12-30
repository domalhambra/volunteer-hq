/**
 * Dates are ISO strings (`2025-12-04`) in the group's time zone, times are
 * `HH:MM`. Arithmetic on a date uses UTC, so no local zone shifts it.
 */

const DAY = 86_400_000;

const asUtc = (iso: string) => new Date(`${iso}T00:00:00Z`);
const toIso = (d: Date) => d.toISOString().slice(0, 10);

/** The date it is now in the zone. An unknown zone falls back to UTC. */
export function todayIn(zone: string, now: Date = new Date()): string {
	const format = (timeZone: string) =>
		new Intl.DateTimeFormat('en-CA', {
			timeZone,
			year: 'numeric',
			month: '2-digit',
			day: '2-digit'
		}).format(now);
	try {
		return format(zone);
	} catch {
		return format('UTC');
	}
}

export const addDays = (iso: string, n: number) => toIso(new Date(asUtc(iso).getTime() + n * DAY));

/** 1 is Monday, 7 is Sunday. */
export const weekday = (iso: string) => asUtc(iso).getUTCDay() || 7;

export const mondayOf = (iso: string) => addDays(iso, 1 - weekday(iso));

/** Whole days from `a` to `b`. */
export const daysBetween = (a: string, b: string) =>
	Math.round((asUtc(b).getTime() - asUtc(a).getTime()) / DAY);

/** The offset of the zone from UTC at an instant, in minutes. */
function offsetMinutes(zone: string, at: Date): number {
	let parts: Intl.DateTimeFormatPart[];
	try {
		parts = new Intl.DateTimeFormat('en-US', {
			timeZone: zone,
			hourCycle: 'h23',
			year: 'numeric',
			month: '2-digit',
			day: '2-digit',
			hour: '2-digit',
			minute: '2-digit'
		}).formatToParts(at);
	} catch {
		return 0;
	}
	const n = (type: string) => Number(parts.find((p) => p.type === type)?.value);
	const local = Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute'));
	return Math.round((local - at.getTime()) / 60_000);
}

/** The instant a local date and time happen in the zone. */
export function zonedInstant(iso: string, time: string, zone: string): Date {
	const [h, m] = time.split(':').map(Number);
	const naive = asUtc(iso).getTime() + (h * 60 + m) * 60_000;
	// Two passes settle the offset around a daylight-saving change.
	let guess = naive - offsetMinutes(zone, new Date(naive)) * 60_000;
	guess = naive - offsetMinutes(zone, new Date(guess)) * 60_000;
	return new Date(guess);
}

const formatUtc = (iso: string, options: Intl.DateTimeFormatOptions) =>
	new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options }).format(asUtc(iso));

/** "Thursday, December 4". */
export const dateWords = (iso: string) =>
	formatUtc(iso, { weekday: 'long', month: 'long', day: 'numeric' });

/** "Thu 4". */
export const dayWords = (iso: string) =>
	`${formatUtc(iso, { weekday: 'short' })} ${Number(iso.slice(8, 10))}`;

/** "December 4". */
export const monthDayWords = (iso: string) => formatUtc(iso, { month: 'long', day: 'numeric' });

function ordinal(n: number): string {
	const mod100 = n % 100;
	if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
	if (n % 10 === 1) return `${n}st`;
	if (n % 10 === 2) return `${n}nd`;
	if (n % 10 === 3) return `${n}rd`;
	return `${n}th`;
}

/** "December 10th". */
export const monthDayOrdinal = (iso: string) =>
	`${formatUtc(iso, { month: 'long' })} ${ordinal(Number(iso.slice(8, 10)))}`;

/** "Thursday". */
export const weekdayWords = (iso: string) => formatUtc(iso, { weekday: 'long' });

/** "Thu". */
export const shortWeekdayWords = (iso: string) => formatUtc(iso, { weekday: 'short' });

/** "Dec". */
export const shortMonthWords = (iso: string) => formatUtc(iso, { month: 'short' });

/** "Saturday, Dec 12th", or "Saturday, December 12th" with `long` (Dennis, 2026-12-12). */
export const dayMonthWords = (iso: string, long = false) =>
	`${formatUtc(iso, { weekday: 'long' })}, ${formatUtc(iso, { month: long ? 'long' : 'short' })} ${ordinal(Number(iso.slice(8, 10)))}`;

/** "Dec 4". */
export const shortDateWords = (iso: string) => formatUtc(iso, { month: 'short', day: 'numeric' });

/** "Sat Dec 13". */
export const shortDayWords = (iso: string) =>
	`${formatUtc(iso, { weekday: 'short' })} ${shortDateWords(iso)}`;

/** "Sat, Dec 19". */
export const shortWeekdayDateWords = (iso: string) =>
	`${formatUtc(iso, { weekday: 'short' })}, ${shortDateWords(iso)}`;

function clock(time: string): { words: string; half: 'am' | 'pm' | null } {
	const [h, m] = time.split(':').map(Number);
	if (m === 0 && h === 12) return { words: 'noon', half: null };
	if (m === 0 && h === 0) return { words: 'midnight', half: null };
	const hour = h % 12 || 12;
	return {
		words: m ? `${hour}:${String(m).padStart(2, '0')}` : `${hour}`,
		half: h < 12 ? 'am' : 'pm'
	};
}

function formatRange(start: string, end: string, join: string): string {
	// A shift with a Start and no End shows the start alone: "9:45 am".
	if (!end) {
		const only = clock(start);
		return only.half ? `${only.words} ${only.half}` : only.words;
	}
	const a = clock(start);
	const b = clock(end);
	const tail = b.half ? `${b.words} ${b.half}` : b.words;
	if (!a.half) return `${a.words}${join}${tail}`;
	if (a.half === b.half) return `${a.words}${join}${tail}`;
	return `${a.words} ${a.half}${join}${tail}`;
}

/** "10 am to noon", "4 to 6 pm", "9 am to 1 pm". */
export function timeWords(start: string, end: string): string {
	return formatRange(start, end, ' to ');
}

/** "10 am–noon", "4–6 pm", "9 am–1 pm": compact time range with an en dash and no spaces. */
export function timeRange(start: string, end: string): string {
	return formatRange(start, end, '–');
}

/** "5:20 pm": the clock time of an instant in the zone. An unknown zone falls back to UTC. */
export function clockAt(at: Date, zone: string): string {
	const format = (timeZone: string) =>
		new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', hour: '2-digit', minute: '2-digit' }).format(at);
	let hhmm: string;
	try {
		hhmm = format(zone);
	} catch {
		hhmm = format('UTC');
	}
	const c = clock(hhmm);
	return c.half ? `${c.words} ${c.half}` : c.words;
}

/** "Avery E.": the first name and the last name's initial. */
export function shortName(name: string | null | undefined): string {
	const words = (name ?? '').trim().split(/\s+/).filter(Boolean);
	if (words.length === 0) return 'Someone';
	if (words.length === 1) return words[0];
	return `${words[0]} ${words[words.length - 1][0].toUpperCase()}.`;
}

/** "today", "tomorrow", "on Saturday" within the week ahead, else "on Dec 12". */
export function whenWords(iso: string, today: string): string {
	const d = daysBetween(today, iso);
	if (d === 0) return 'today';
	if (d === 1) return 'tomorrow';
	if (d === -1) return 'yesterday';
	if (d > 1 && d < 7) return `on ${formatUtc(iso, { weekday: 'long' })}`;
	return `on ${shortDateWords(iso)}`;
}

/**
 * A typed "when" as the app says it (B9): a bare ISO date ("2026-12-07", as a
 * date field or the workbook writes it) reads "on Mon Dec 7"; any other text
 * ("after 5 pm") stays as typed.
 */
export function whenPhrase(raw: string): string {
	const t = raw.trim();
	return /^\d{4}-\d{2}-\d{2}$/.test(t) ? `on ${formatUtc(t, { weekday: 'short' })} ${shortDateWords(t)}` : t;
}

/** "202 555 0101" for ten digits; anything else as stored. */
export function phoneWords(phone: string | null | undefined): string {
	const d = (phone ?? '').replace(/\D/g, '');
	return d.length === 10 ? `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}` : (phone ?? '');
}
