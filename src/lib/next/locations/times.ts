/**
 * Pure weekly and one-off time rules for `/next/schedule/locations`:
 *   - `splitShiftWindow`: exact port of `spotsSplitWindow` in `apps-script/spots/Core.js`
 *   - `describeSplit`: plain-language preview of the shifts a window makes
 *   - `validateTimeLines`: whole/half hours, end after start, spots, and same-day overlap checks
 *   - `displacedBookedShifts`: upcoming booked shifts that no longer fit the edited times
 *   - `buildPreviewWeek`: data for the "Week After Saving" preview beside the editor
 */
import { USUAL_DAY_TOKENS, usualDaysCell, type UsualDay } from '../../schedule/usualDays';
import { addDays, mondayOf, shortDateWords, weekday, weekdayWords } from '../../schedule/dates';

export const MAX_PIECE_MINUTES = 150;
export const SPLIT_STEP_MINUTES = 30;
export const MIN_SPOTS = 1;
export const MAX_SPOTS = 50;

export const WEEKDAY_FULL = [
	'Monday',
	'Tuesday',
	'Wednesday',
	'Thursday',
	'Friday',
	'Saturday',
	'Sunday'
] as const;

export const WEEKDAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

const HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export type ShiftPiece = { startMin: number; endMin: number };

/**
 * Split [startMin, endMin) into the fewest pieces <= 150 min on half-hour
 * boundaries; earlier pieces get any extra half hours. Matches
 * `spotsSplitWindow` in `apps-script/spots/Core.js`.
 */
export function splitShiftWindow(startMin: number, endMin: number): ShiftPiece[] {
	const dur = endMin - startMin;
	if (!(dur > 0)) return [];
	if (dur <= MAX_PIECE_MINUTES) {
		return [{ startMin, endMin }];
	}
	const halfHours = Math.round(dur / SPLIT_STEP_MINUTES);
	const n = Math.ceil(dur / MAX_PIECE_MINUTES);
	const base = Math.floor(halfHours / n);
	const rem = halfHours % n;
	const pieces: ShiftPiece[] = [];
	let cursor = startMin;
	for (let i = 0; i < n; i++) {
		const lenMin = (base + (i < rem ? 1 : 0)) * SPLIT_STEP_MINUTES;
		const next = i === n - 1 ? endMin : cursor + lenMin;
		pieces.push({ startMin: cursor, endMin: next });
		cursor = next;
	}
	return pieces;
}

/** Minutes since midnight for `HH:MM` (00:00..23:59), or null if invalid. */
export function hhmmToMinutes(hhmm: string | null | undefined): number | null {
	const s = (hhmm ?? '').trim();
	const m = HHMM_RE.exec(s);
	if (!m) return null;
	return Number(m[1]) * 60 + Number(m[2]);
}

/** Formats minutes since midnight (0..1439) as `HH:MM`. */
export function minutesToHhmm(minutes: number): string {
	const total = ((Math.round(minutes) % 1440) + 1440) % 1440;
	const h = Math.floor(total / 60);
	const m = total % 60;
	return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function isHalfHourMinutes(minutes: number): boolean {
	return Number.isInteger(minutes) && minutes >= 0 && minutes < 1440 && minutes % SPLIT_STEP_MINUTES === 0;
}

function clockPartsMin(minutes: number): { text: string; period: 'am' | 'pm' } {
	const total = ((Math.round(minutes) % 1440) + 1440) % 1440;
	const h = Math.floor(total / 60);
	const m = total % 60;
	const period: 'am' | 'pm' = h >= 12 ? 'pm' : 'am';
	const h12 = h % 12 === 0 ? 12 : h % 12;
	return { text: m ? `${h12}:${String(m).padStart(2, '0')}` : `${h12}`, period };
}

/** "9 am", "12 pm", "4:30 pm". */
export function formatMinutesClock(minutes: number): string {
	const { text, period } = clockPartsMin(minutes);
	return `${text} ${period}`;
}

/** "9 to 11 am", "11 am to 1 pm", "1 to 3 pm". */
export function formatMinutesRange(startMin: number, endMin: number): string {
	const a = clockPartsMin(startMin);
	const b = clockPartsMin(endMin);
	if (a.period === b.period) return `${a.text} to ${b.text} ${b.period}`;
	return `${a.text} ${a.period} to ${b.text} ${b.period}`;
}

/**
 * Plain-language description of how the spreadsheet script splits one time
 * window, e.g. "Makes 3 shifts a day: 9 to 11 am, 11 am to 1 pm, 1 to 3 pm".
 * Returns null if start or end is missing, invalid, off the half hour, or end <= start.
 */
export function describeSplit(
	start: string | null | undefined,
	end: string | null | undefined,
	mode: 'weekly' | 'once'
): string | null {
	const startMin = hhmmToMinutes(start);
	const endMin = hhmmToMinutes(end);
	if (startMin === null || endMin === null || endMin <= startMin) return null;
	if (!isHalfHourMinutes(startMin) || !isHalfHourMinutes(endMin)) return null;
	const pieces = splitShiftWindow(startMin, endMin);
	if (pieces.length === 0) return null;
	const listed = pieces.map((p) => formatMinutesRange(p.startMin, p.endMin)).join(', ');
	const countWord = pieces.length === 1 ? '1 shift' : `${pieces.length} shifts`;
	return mode === 'weekly' ? `Makes ${countWord} a day: ${listed}` : `Makes ${countWord}: ${listed}`;
}

export function isValidIsoDate(iso: string | null | undefined): iso is string {
	if (!iso || !ISO_DATE_RE.test(iso)) return false;
	const [y, m, d] = iso.split('-').map(Number);
	const dt = new Date(Date.UTC(y, m - 1, d));
	return dt.getUTCFullYear() === y && dt.getUTCMonth() + 1 === m && dt.getUTCDate() === d;
}

/** Converts 1..7 (Mon..Sun) weekday numbers to the workbook's `Days (locations)` dropdown text. */
export function weekdaysToCell(weekdays: readonly number[]): string {
	const tokens: UsualDay[] = [];
	for (const wd of weekdays) {
		const token = USUAL_DAY_TOKENS[wd - 1];
		if (token && !tokens.includes(token)) tokens.push(token);
	}
	return usualDaysCell(tokens);
}

/** Converts weekday tokens ("Mon", "Wed") or numbers ("1", "3") into sorted unique 1..7 weekday numbers. */
export function parseWeekdays(raw: string | readonly string[]): number[] {
	const parts = Array.isArray(raw) ? raw : String(raw ?? '').split(/[,/;&\s]+/);
	const out = new Set<number>();
	for (const part of parts) {
		const clean = String(part ?? '').trim().toLowerCase().replace(/\.$/, '');
		if (!clean) continue;
		if (/^[1-7]$/.test(clean)) {
			out.add(Number(clean));
			continue;
		}
		const idx = WEEKDAY_SHORT.findIndex((s) => clean.startsWith(s.toLowerCase()));
		if (idx >= 0) out.add(idx + 1);
	}
	return [...out].sort((a, b) => a - b);
}

export type TimeLineDraft = {
	sheetId?: string | null;
	/** 1 = Monday .. 7 = Sunday (weekly mode). */
	weekdays: number[];
	/** YYYY-MM-DD (one-off mode). */
	date: string;
	/** HH:MM */
	start: string;
	/** HH:MM */
	end: string;
	spots: string | number;
};

export type ValidTimeLine = {
	sheetId: string | null;
	weekdays: number[];
	date: string | null;
	start: string;
	end: string;
	startMin: number;
	endMin: number;
	spots: number;
};

function shortDayWithWeekday(iso: string): string {
	return `${weekdayWords(iso)}, ${shortDateWords(iso)}`;
}

/**
 * Validates one location's weekly or one-off time lines:
 *   - whole or half hours only
 *   - end strictly after start
 *   - spots a whole number from 1 to 50
 *   - at least one weekday (weekly) or a valid date (one-off)
 *   - no two lines overlapping on the same weekday or date
 */
export function validateTimeLines(
	mode: 'weekly' | 'once',
	drafts: readonly TimeLineDraft[],
	locationName: string,
	opts: { allowEmpty?: boolean } = {}
): { ok: true; lines: ValidTimeLine[] } | { ok: false; why: string } {
	const name = locationName.trim() || 'the location';
	if (drafts.length === 0) {
		if (opts.allowEmpty) return { ok: true, lines: [] };
		return { ok: false, why: `Not saved. Add at least one set of times for ${name}.` };
	}

	const lines: ValidTimeLine[] = [];
	for (let i = 0; i < drafts.length; i++) {
		const d = drafts[i];
		const rowLabel = drafts.length === 1 ? `for ${name}` : `on time ${i + 1} for ${name}`;

		let weekdays: number[] = [];
		let date: string | null = null;
		if (mode === 'weekly') {
			weekdays = [...new Set(d.weekdays.filter((w) => Number.isInteger(w) && w >= 1 && w <= 7))].sort((a, b) => a - b);
			if (weekdays.length === 0) {
				return { ok: false, why: `Not saved. Pick at least one day of the week ${rowLabel}.` };
			}
		} else {
			const cleanDate = (d.date ?? '').trim();
			if (!isValidIsoDate(cleanDate)) {
				return { ok: false, why: `Not saved. Choose a valid date ${rowLabel}.` };
			}
			date = cleanDate;
			weekdays = [weekday(cleanDate)];
		}

		const startMin = hhmmToMinutes(d.start);
		const endMin = hhmmToMinutes(d.end);
		if (startMin === null) {
			return { ok: false, why: `Not saved. Choose a start time ${rowLabel}.` };
		}
		if (endMin === null) {
			return { ok: false, why: `Not saved. Choose an end time ${rowLabel}.` };
		}
		if (!isHalfHourMinutes(startMin)) {
			return {
				ok: false,
				why: `Not saved. Start time ${formatMinutesClock(startMin)} ${rowLabel} must be on a whole or half hour.`
			};
		}
		if (!isHalfHourMinutes(endMin)) {
			return {
				ok: false,
				why: `Not saved. End time ${formatMinutesClock(endMin)} ${rowLabel} must be on a whole or half hour.`
			};
		}
		if (endMin <= startMin) {
			return {
				ok: false,
				why: `Not saved. End time must be after start time ${rowLabel}.`
			};
		}

		const spotsRaw = typeof d.spots === 'number' ? String(d.spots) : String(d.spots ?? '').trim();
		if (!/^\d+$/.test(spotsRaw)) {
			return {
				ok: false,
				why: `Not saved. Spots per shift must be a whole number from ${MIN_SPOTS} to ${MAX_SPOTS} ${rowLabel}.`
			};
		}
		const spots = Number(spotsRaw);
		if (!Number.isSafeInteger(spots) || spots < MIN_SPOTS || spots > MAX_SPOTS) {
			return {
				ok: false,
				why: `Not saved. Spots per shift must be a whole number from ${MIN_SPOTS} to ${MAX_SPOTS} ${rowLabel}.`
			};
		}

		lines.push({
			sheetId: d.sheetId?.trim() || null,
			weekdays,
			date,
			start: minutesToHhmm(startMin),
			end: minutesToHhmm(endMin),
			startMin,
			endMin,
			spots
		});
	}

	// Check same-day overlaps across all pairs of lines.
	for (let i = 0; i < lines.length; i++) {
		for (let j = i + 1; j < lines.length; j++) {
			const a = lines[i];
			const b = lines[j];
			if (!(a.startMin < b.endMin && b.startMin < a.endMin)) continue;
			if (mode === 'weekly') {
				const shared = a.weekdays.find((wd) => b.weekdays.includes(wd));
				if (shared !== undefined) {
					const dayName = WEEKDAY_FULL[shared - 1];
					return {
						ok: false,
						why: `Not saved. Two sets of times for ${name} overlap on ${dayName}: ${formatMinutesRange(a.startMin, a.endMin)} and ${formatMinutesRange(b.startMin, b.endMin)}.`
					};
				}
			} else if (a.date && b.date && a.date === b.date) {
				return {
					ok: false,
					why: `Not saved. Two sets of times for ${name} overlap on ${shortDayWithWeekday(a.date)}: ${formatMinutesRange(a.startMin, a.endMin)} and ${formatMinutesRange(b.startMin, b.endMin)}.`
				};
			}
		}
	}

	return { ok: true, lines };
}

/**
 * Checks only for overlaps among already-parseable draft lines (for live UI
 * feedback while the organizer is still filling out another row).
 */
export function findDraftOverlap(
	mode: 'weekly' | 'once',
	drafts: readonly TimeLineDraft[],
	locationName: string
): string | null {
	const complete = drafts.filter((d) => {
		const s = hhmmToMinutes(d.start);
		const e = hhmmToMinutes(d.end);
		if (s === null || e === null || e <= s || !isHalfHourMinutes(s) || !isHalfHourMinutes(e)) return false;
		return mode === 'weekly' ? d.weekdays.length > 0 : isValidIsoDate(d.date);
	});
	if (complete.length < 2) return null;
	const checked = validateTimeLines(
		mode,
		complete.map((d) => ({ ...d, spots: 1 })),
		locationName
	);
	return checked.ok ? null : checked.why.replace(/^Not saved\.\s*/, '');
}

export type BookedShiftCheck = {
	shiftKey: string;
	date: string;
	dateWords: string;
	weekday: number;
	start: string;
	end: string;
	timeWords: string;
	volunteers: string[];
};

/**
 * Returns upcoming booked shifts that would no longer fit inside any valid
 * active time line in `drafts` (matching `spotsFitsAnyWindow` in
 * `apps-script/spots/Core.js`). Volunteers always keep their booked shifts.
 */
export function displacedBookedShifts(
	mode: 'weekly' | 'once',
	drafts: readonly TimeLineDraft[],
	bookedShifts: readonly BookedShiftCheck[]
): BookedShiftCheck[] {
	if (bookedShifts.length === 0) return [];
	const validWindows: { weekdays: number[]; date: string | null; startMin: number; endMin: number }[] = [];
	for (const d of drafts) {
		const startMin = hhmmToMinutes(d.start);
		const endMin = hhmmToMinutes(d.end);
		if (startMin === null || endMin === null || endMin <= startMin) continue;
		if (!isHalfHourMinutes(startMin) || !isHalfHourMinutes(endMin)) continue;
		if (mode === 'weekly') {
			if (d.weekdays.length === 0) continue;
			validWindows.push({ weekdays: d.weekdays, date: null, startMin, endMin });
		} else {
			if (!isValidIsoDate(d.date)) continue;
			validWindows.push({ weekdays: [], date: d.date, startMin, endMin });
		}
	}

	return bookedShifts.filter((sh) => {
		const sMin = hhmmToMinutes(sh.start);
		const eMin = hhmmToMinutes(sh.end);
		if (sMin === null || eMin === null || eMin <= sMin) return true;
		const fits = validWindows.some((w) => {
			const dayOk = mode === 'once' ? w.date === sh.date : w.weekdays.includes(sh.weekday);
			return dayOk && sMin >= w.startMin && eMin <= w.endMin;
		});
		return !fits;
	});
}

/** Shifts a row's end time when its start moves, keeping the previous duration (clamped to 22:00). */
export function moveStartKeepingLength(
	prevStart: string,
	prevEnd: string,
	nextStart: string,
	fallbackMinutes = 120
): string {
	const nextSt = hhmmToMinutes(nextStart);
	if (nextSt === null) return prevEnd;
	const oldSt = hhmmToMinutes(prevStart);
	const oldEn = hhmmToMinutes(prevEnd);
	const len = oldSt !== null && oldEn !== null && oldEn > oldSt ? oldEn - oldSt : fallbackMinutes;
	const clamped = Math.min(22 * 60, Math.max(nextSt + SPLIT_STEP_MINUTES, nextSt + len));
	const aligned = Math.round(clamped / SPLIT_STEP_MINUTES) * SPLIT_STEP_MINUTES;
	return minutesToHhmm(Math.min(22 * 60, Math.max(nextSt + SPLIT_STEP_MINUTES, aligned)));
}

export type PreviewBlock = {
	key: string;
	/** Which line of the form the block shows, and its times: the calendar can move the block. */
	idx: number;
	startMin: number;
	endMin: number;
	topPct: number;
	heightPct: number;
	timeText: string;
	spotsText: string;
	cuts: { label: string; topPct: number }[];
};

export type PreviewColumn = {
	key: string;
	shortLabel: string;
	dateNum: string | null;
	fullLabel: string;
	isPast: boolean;
	isToday: boolean;
	blocks: PreviewBlock[];
};

export type PreviewWeek = {
	startHour: number;
	endHour: number;
	hours: { hour: number; label: string; topPct: number }[];
	rangeLabel: string;
	columns: PreviewColumn[];
	totalShiftsPerWeek: number;
};

/**
 * Builds the "Week After Saving" preview grid beside the times editor, showing
 * the resulting shifts and split cut lines for windows longer than 2.5 hours.
 */
export function buildPreviewWeek(
	mode: 'weekly' | 'once',
	drafts: readonly TimeLineDraft[],
	todayIso: string,
	weekOffset = 0
): PreviewWeek {
	const baseMonday = mondayOf(todayIso);
	const weekStart = addDays(baseMonday, weekOffset * 7);
	const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

	const parsed: {
		idx: number;
		weekdays: number[];
		date: string | null;
		startMin: number;
		endMin: number;
		spots: number;
	}[] = [];

	drafts.forEach((d, idx) => {
		const startMin = hhmmToMinutes(d.start);
		const endMin = hhmmToMinutes(d.end);
		if (startMin === null || endMin === null || endMin <= startMin) return;
		if (!isHalfHourMinutes(startMin) || !isHalfHourMinutes(endMin)) return;
		const spotsNum = Number(d.spots);
		const spots = Number.isInteger(spotsNum) && spotsNum > 0 ? spotsNum : 1;
		if (mode === 'weekly') {
			if (d.weekdays.length === 0) return;
			parsed.push({ idx, weekdays: d.weekdays, date: null, startMin, endMin, spots });
		} else {
			if (!isValidIsoDate(d.date)) return;
			parsed.push({ idx, weekdays: [], date: d.date, startMin, endMin, spots });
		}
	});

	let startHour = 8;
	let endHour = 21;
	if (parsed.length > 0) {
		const minSt = Math.floor(Math.min(...parsed.map((p) => p.startMin / 60)));
		const maxEn = Math.ceil(Math.max(...parsed.map((p) => p.endMin / 60)));
		startHour = Math.max(6, Math.min(8, minSt - 1));
		endHour = Math.min(22, Math.max(21, maxEn + 1));
	}
	const spanMin = Math.max(120, (endHour - startHour) * 60);
	const originMin = startHour * 60;

	const hours: { hour: number; label: string; topPct: number }[] = [];
	for (let h = startHour; h < endHour; h++) {
		hours.push({
			hour: h,
			label: formatMinutesClock(h * 60),
			topPct: (((h - startHour) * 60) / spanMin) * 100
		});
	}

	let totalShiftsPerWeek = 0;
	const columns: PreviewColumn[] = days.map((iso, i) => {
		const wd = i + 1;
		const isPast = iso < todayIso;
		const isToday = iso === todayIso;
		const dayBlocks: PreviewBlock[] = [];

		for (const p of parsed) {
			const matches = mode === 'weekly' ? p.weekdays.includes(wd) : p.date === iso;
			if (!matches) continue;
			const pieces = splitShiftWindow(p.startMin, p.endMin);
			if (!isPast || mode === 'weekly') totalShiftsPerWeek += pieces.length;
			const visStart = Math.max(originMin, p.startMin);
			const visEnd = Math.min(endHour * 60, p.endMin);
			const blockSpan = Math.max(30, visEnd - visStart);
			const cuts = pieces.slice(1).map((pc) => ({
				label: formatMinutesClock(pc.startMin),
				topPct: ((pc.startMin - visStart) / blockSpan) * 100
			}));
			dayBlocks.push({
				key: `${p.idx}-${iso}-${p.startMin}-${p.endMin}`,
				idx: p.idx,
				startMin: p.startMin,
				endMin: p.endMin,
				topPct: ((visStart - originMin) / spanMin) * 100,
				heightPct: (blockSpan / spanMin) * 100,
				timeText: formatMinutesRange(p.startMin, p.endMin),
				spotsText: p.spots === 1 ? '1 spot' : `${p.spots} spots`,
				cuts
			});
		}

		dayBlocks.sort((a, b) => a.topPct - b.topPct);

		return {
			key: iso,
			shortLabel: WEEKDAY_SHORT[i],
			dateNum: String(Number(iso.slice(8, 10))),
			fullLabel: shortDayWithWeekday(iso),
			isPast,
			isToday,
			blocks: dayBlocks
		};
	});

	return {
		startHour,
		endHour,
		hours,
		rangeLabel: `${shortDayWithWeekday(days[0])} to ${shortDayWithWeekday(days[6])}`,
		columns,
		totalShiftsPerWeek
	};
}

/** One day on the calendar: its date, and 1 for Monday to 7 for Sunday. */
export type CalendarDay = { iso: string; weekday: number };

/** A time pressed or drawn on the calendar. The same times on another day join that line; a line with no day yet is filled. */
export function addTimeOnCalendar(
	mode: 'weekly' | 'once',
	lines: readonly TimeLineDraft[],
	day: CalendarDay,
	startMin: number,
	endMin: number
): TimeLineDraft[] {
	const start = minutesToHhmm(startMin);
	const end = minutesToHhmm(endMin);
	const on = (l: TimeLineDraft): TimeLineDraft =>
		mode === 'weekly' ? { ...l, weekdays: [...new Set([...l.weekdays, day.weekday])].sort((a, b) => a - b) } : { ...l, date: day.iso };
	if (mode === 'weekly') {
		const same = lines.findIndex((l) => l.weekdays.length > 0 && l.start === start && l.end === end);
		if (same >= 0) return lines.map((l, i) => (i === same ? on(l) : l));
	}
	const blank = lines.findIndex((l) => (mode === 'weekly' ? l.weekdays.length === 0 : !l.date));
	if (blank >= 0) return lines.map((l, i) => (i === blank ? on({ ...l, start, end }) : l));
	const spots = String(lines[lines.length - 1]?.spots ?? '').trim() || '2';
	return [...lines, on({ sheetId: null, weekdays: [], date: '', start, end, spots })];
}

/**
 * A block moved or stretched on the calendar. A line on one day follows the block. When the
 * line has other days, only the moved day changes: it leaves the line and gets its own.
 */
export function moveTimeOnCalendar(
	mode: 'weekly' | 'once',
	lines: readonly TimeLineDraft[],
	idx: number,
	from: CalendarDay,
	to: CalendarDay,
	startMin: number,
	endMin: number
): TimeLineDraft[] {
	const line = lines[idx];
	if (!line) return [...lines];
	const start = minutesToHhmm(startMin);
	const end = minutesToHhmm(endMin);
	if (mode === 'once') return lines.map((l, i) => (i === idx ? { ...l, date: to.iso, start, end } : l));
	if (line.weekdays.length <= 1) return lines.map((l, i) => (i === idx ? { ...l, weekdays: [to.weekday], start, end } : l));
	const days = line.weekdays.filter((d) => d !== from.weekday);
	if (line.start === start && line.end === end) {
		const next = [...new Set([...days, to.weekday])].sort((a, b) => a - b);
		return lines.map((l, i) => (i === idx ? { ...l, weekdays: next } : l));
	}
	const rest = lines.map((l, i) => (i === idx ? { ...l, weekdays: days } : l));
	const same = rest.findIndex((l, i) => i !== idx && l.weekdays.length > 0 && l.start === start && l.end === end && l.spots === line.spots);
	if (same >= 0) return rest.map((l, i) => (i === same ? { ...l, weekdays: [...new Set([...l.weekdays, to.weekday])].sort((a, b) => a - b) } : l));
	return [...rest, { sheetId: null, weekdays: [to.weekday], date: '', start, end, spots: line.spots }];
}

/** One removed time line held for an inline Undo before Save. */
export type RemovedTimeLine = {
	index: number;
	row: TimeLineDraft;
	words: string;
};

/** Plain-language summary for a removed time line, e.g. "Removed Tue, Wed, 5 to 7 pm." */
export function removedLineWords(
	mode: 'weekly' | 'once',
	row: TimeLineDraft,
	upcomingDays?: readonly { iso: string; shortLabel: string }[]
): string {
	const days =
		mode === 'once'
			? (upcomingDays?.find((d) => d.iso === row.date)?.shortLabel ??
				(row.date ? shortDateWords(row.date) : ''))
			: row.weekdays.length === 7
				? 'Every day'
				: row.weekdays.map((d) => WEEKDAY_SHORT[d - 1]).join(', ');
	const from = hhmmToMinutes(row.start);
	const to = hhmmToMinutes(row.end);
	const times = from !== null && to !== null && to > from ? formatMinutesRange(from, to) : '';
	if (days && times) return `Removed ${days}, ${times}.`;
	if (days) return `Removed ${days}.`;
	if (times) return `Removed ${times}.`;
	return 'Removed empty time row.';
}

/** Removes one time line and returns the Undo record for putting the row back in place. */
export function removeTimeLineAt(
	lines: readonly TimeLineDraft[],
	idx: number,
	mode: 'weekly' | 'once',
	upcomingDays?: readonly { iso: string; shortLabel: string }[]
): { lines: TimeLineDraft[]; removed: RemovedTimeLine | null } {
	const row = lines[idx];
	if (!row) return { lines: [...lines], removed: null };
	const copy: TimeLineDraft = { ...row, weekdays: [...row.weekdays] };
	return {
		lines: lines.filter((_, i) => i !== idx),
		removed: {
			index: idx,
			row: copy,
			words: removedLineWords(mode, copy, upcomingDays)
		}
	};
}

/** Puts a removed time line back at its previous index with all of its values intact. */
export function restoreRemovedTimeLine(
	lines: readonly TimeLineDraft[],
	removed: RemovedTimeLine
): { lines: TimeLineDraft[]; restoredIndex: number } {
	const restoredIndex = Math.max(0, Math.min(removed.index, lines.length));
	const copy: TimeLineDraft = { ...removed.row, weekdays: [...removed.row.weekdays] };
	const next = [...lines];
	next.splice(restoredIndex, 0, copy);
	return { lines: next, restoredIndex };
}
