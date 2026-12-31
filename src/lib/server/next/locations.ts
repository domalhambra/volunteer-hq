/**
 * Server data loaders for `/next/schedule/locations` and
 * `/next/schedule/locations/[key]`. Reads the group's tables once through
 * `forOrg` and builds both the sortable Recurring / One-Off Locations lists
 * and the location detail page (address + map link, notes, priority, visibility,
 * signatures, regular/one-off times grid, and 4-week calendar).
 */
import { and, eq, gt, gte, isNull, or } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { HOLDS_SPOT } from '../db/schema';
import { forOrg } from '../db/scope';
import { canChange, writesWorkbook } from '../app/mode';
import { latestGoodRun } from '../mirror/latestRun';
import { columnOf } from '../sync/outbox';
import type { Cells } from '../sync/sheets';
import {
	addDays,
	mondayOf,
	shortDateWords,
	shortWeekdayWords,
	weekday,
	zonedInstant
} from '../../schedule/dates';
import { readUsualDays, type UsualDay } from '../../schedule/usualDays';
import { wardOf, wardsIn } from '../../schedule/wards';
import { parseDate, parseFullYearTextDate, parseYes, shiftEnd } from '../../workbook/cells';
import { norm } from '../../workbook/keys';
import {
	DISPLAY_SHIFTS_HEADER,
	DISPLAYED_THROUGH_HEADER,
	END_TIME_HEADER,
	PRIORITY_HEADER,
	SEND_HEADER,
	SPOTS_PER_SHIFT_HEADER,
	START_TIME_HEADER,
	TABS,
	type Cell
} from '../../workbook/shape';
import { clockOf } from '../../workbook/tabs/places';
import { matchesPlaceRow, placeRowContentKey, postWritePlaceMatch } from './saves/places';
import { stepWords } from '../../next/steps';
import type { DayChoice, ScheduleBooking, ScheduleShift } from '../../next/schedule/types';
import type { BookedShiftCheck } from '../../next/locations/times';
import type {
	LocationCalendarDay,
	LocationCalendarWeek,
	LocationDetailData,
	LocationFieldConflicts,
	LocationListItem,
	LocationsListData,
	LocationSignaturePiece,
	LocationSortField,
	LocationSortLink,
	LocationTab,
	LocationTimeGrid,
	LocationTimeLine,
	PlaceTimesStatus,
	ResultsSortField,
	SortDir,
	TimeGridBlock,
	TimeGridColumn
} from '../../next/locations/types';
import { DEFAULT_SORT_DIR, locationsListUrl } from '../../next/locations/urls';
import { SNOOZE_PREFIX } from './saves/shifts';
import { isLocalPreview } from './saves/sheetHelpers';
import { emailChips, loadNextState, type BookingStateView, type Group, type PersonView } from './state';
import { fullDayHeading, joinNames, plural, shiftRangeWords, shortDayWords, shortHourWords } from './words';

const HOLDS = new Set<string>(HOLDS_SPOT);
const PLACES_TAB = TABS.places.name;
const WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;
const WEEKDAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
const VALID_SORTS = new Set<LocationSortField>(['name', 'ward', 'open', 'signatures']);
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

const cellStr = (v: unknown): string => (v === null || v === undefined ? '' : String(v).trim());
const isVolunteerPickup = (who: string | null | undefined) => (who ?? '').trim().toLowerCase() === 'volunteer picks up';

function firstWardNum(area: string | null | undefined): string | null {
	const found = wardsIn(area);
	if (found.length > 0) return found[0].replace(/^Ward\s*/i, '').trim();
	const w = wardOf(area);
	return w ? w.replace(/^Ward\s*/i, '').trim() : null;
}

/** "Ward 3 NW" (no comma), "Ward 3", "NW", or null. */
export function formatAreaLabel(wardNum: string | null, quadrant: string | null): string | null {
	const w = wardNum ? `Ward ${wardNum}` : null;
	const q = quadrant?.trim() || null;
	const parts = [w, q].filter(Boolean);
	return parts.length > 0 ? parts.join(' ') : null;
}

/** Google Maps search link for an address, or null when blank. */
export function mapLinkFor(address: string | null | undefined): string | null {
	const clean = (address ?? '').trim();
	if (!clean) return null;
	return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(clean)}`;
}

function ordinal(n: number): string {
	const v = n % 100;
	if (v >= 11 && v <= 13) return `${n}th`;
	const last = n % 10;
	if (last === 1) return `${n}st`;
	if (last === 2) return `${n}nd`;
	if (last === 3) return `${n}rd`;
	return `${n}th`;
}

function toHourNumber(hhmm: string): number {
	const [h, m] = hhmm.split(':').map(Number);
	return (Number.isFinite(h) ? h : 0) + (Number.isFinite(m) ? m : 0) / 60;
}

function formatHourAxis(hour: number): string {
	return shortHourWords(`${String(hour).padStart(2, '0')}:00`);
}

function distinctValues(values: readonly string[], normalize = (s: string) => s.trim()): boolean {
	if (values.length <= 1) return false;
	const first = normalize(values[0]);
	return values.some((v) => normalize(v) !== first);
}

const PLAIN_THROUGH_DATE_RE = /^[A-Z][a-z]{2}, [A-Z][a-z]{2} \d{1,2}$/;
const DAY_INDEX_BY_TOKEN: Record<UsualDay, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

type PlacesRowMeta = {
	notes: string | null;
	conflicts: LocationFieldConflicts;
	canSyncUpdate: boolean;
	sheetTimeLines: LocationTimeLine[] | null;
	timesStatus: PlaceTimesStatus;
};

function parseIsoCell(cell: unknown): string | null {
	if (cell === null || cell === undefined || cell === '') return null;
	if (typeof cell === 'number') {
		const d = parseDate(cell);
		return d.ok ? d.iso : null;
	}
	return parseFullYearTextDate(String(cell));
}

function parseSpotsNum(raw: unknown): number | null {
	const s = cellStr(raw);
	return /^\d+$/.test(s) ? Number(s) : null;
}

/**
 * Loads workbook `Places` row metadata (Notes, multi-row conflicts, hidden IDs,
 * weekly/one-off time rows, pending Display Shifts ticks, and script reasons)
 * in one batch for all locations.
 */
async function loadPlacesSheetMeta(
	db: Db,
	group: Group,
	places: readonly (typeof schema.place.$inferSelect)[],
	events: readonly (typeof schema.event.$inferSelect)[]
): Promise<Map<string, PlacesRowMeta>> {
	const out = new Map<string, PlacesRowMeta>();
	const scoped = forOrg(db, group.id);
	const local = isLocalPreview(group);
	const synced = writesWorkbook(group.mode);
	const editable = canChange(group.mode);

	const latest = await latestGoodRun(db, group.id);
	const cols = latest?.columns?.[PLACES_TAB];
	const hasStartEndCols =
		local ||
		Boolean(
			cols &&
				columnOf(cols, START_TIME_HEADER, PLACES_TAB) !== undefined &&
				columnOf(cols, END_TIME_HEADER, PLACES_TAB) !== undefined
		);
	const hasSpotsCol = local || Boolean(cols && columnOf(cols, SPOTS_PER_SHIFT_HEADER, PLACES_TAB) !== undefined);
	const hasDisplayShiftsCol =
		local || Boolean(cols && columnOf(cols, DISPLAY_SHIFTS_HEADER, PLACES_TAB) !== undefined);

	const sw = schema.sheet_write;
	const since = latest?.started_at;
	const activeWrites = synced
		? (
				await scoped.select(
					sw,
					and(
						eq(sw.tab, PLACES_TAB),
						isNull(sw.held_at),
						isNull(sw.given_up_at),
						since ? or(isNull(sw.written_at), gte(sw.written_at, since)) : undefined
					)
				)
			).sort((a, b) => a.created_at.getTime() - b.created_at.getTime())
		: [];

	type RawRow = {
		rowNumber: number;
		name: string;
		type: string;
		address: string;
		area: string;
		quadrant: string;
		notes: string;
		shown: boolean;
		days: string;
		weekdays: number[];
		eventDate: string | null;
		eventDateRaw: string;
		start: string | null;
		startRaw: string;
		end: string | null;
		endRaw: string;
		spots: number | null;
		displayShifts: boolean;
		hasPendingTick: boolean;
		displayedThrough: string;
	};
	const allRows: RawRow[] = [];

	const applyWriteToRaw = (row: RawRow, w: typeof schema.sheet_write.$inferSelect) => {
		const c = w.cells as Cells;
		if ('Name' in c) row.name = cellStr(c.Name);
		if ('Type' in c) row.type = cellStr(c.Type);
		if ('Address' in c) row.address = cellStr(c.Address);
		if ('Area' in c) row.area = cellStr(c.Area);
		if ('Quadrant' in c) row.quadrant = cellStr(c.Quadrant);
		if ('Notes' in c) row.notes = cellStr(c.Notes);
		for (const alias of [SEND_HEADER, 'Ready for Shifts', 'Send volunteers']) {
			if (alias in c) row.shown = parseYes(c[alias]) === true;
		}
		if ('Days (locations)' in c) {
			row.days = cellStr(c['Days (locations)']);
			row.weekdays = readUsualDays(row.days).map((d) => DAY_INDEX_BY_TOKEN[d]);
		}
		if ('Date (events)' in c) {
			row.eventDate = parseIsoCell(c['Date (events)']);
			row.eventDateRaw = row.eventDate ?? cellStr(c['Date (events)']);
		}
		if (START_TIME_HEADER in c) {
			row.startRaw = cellStr(c[START_TIME_HEADER]);
			row.start = clockOf(row.startRaw);
		}
		if (END_TIME_HEADER in c) {
			row.endRaw = cellStr(c[END_TIME_HEADER]);
			row.end = clockOf(row.endRaw);
		}
		if (SPOTS_PER_SHIFT_HEADER in c) row.spots = parseSpotsNum(c[SPOTS_PER_SHIFT_HEADER]);
		for (const alias of [DISPLAY_SHIFTS_HEADER, 'Create Shifts']) {
			if (alias in c) {
				row.displayShifts = parseYes(c[alias]) === true;
				if (row.displayShifts) row.hasPendingTick = true;
			}
		}
	};

	if (latest && cols) {
		const nameCol = columnOf(cols, 'Name', PLACES_TAB);
		if (nameCol !== undefined) {
			const typeCol = columnOf(cols, 'Type', PLACES_TAB);
			const addrCol = columnOf(cols, 'Address', PLACES_TAB);
			const areaCol = columnOf(cols, 'Area', PLACES_TAB);
			const quadCol = columnOf(cols, 'Quadrant', PLACES_TAB);
			const notesCol = columnOf(cols, 'Notes', PLACES_TAB);
			const sendCol = columnOf(cols, SEND_HEADER, PLACES_TAB);
			const daysCol = columnOf(cols, 'Days (locations)', PLACES_TAB);
			const dateCol = columnOf(cols, 'Date (events)', PLACES_TAB);
			const startCol = columnOf(cols, START_TIME_HEADER, PLACES_TAB);
			const endCol = columnOf(cols, END_TIME_HEADER, PLACES_TAB);
			const spotsCol = columnOf(cols, SPOTS_PER_SHIFT_HEADER, PLACES_TAB);
			const fillCol = columnOf(cols, DISPLAY_SHIFTS_HEADER, PLACES_TAB);
			const throughCol = columnOf(cols, DISPLAYED_THROUGH_HEADER, PLACES_TAB);

			const importRows = await scoped.select(
				schema.import_row,
				and(eq(schema.import_row.run_id, latest.id), eq(schema.import_row.tab, PLACES_TAB))
			);
			for (const r of importRows) {
				const rawName = cellStr(r.cells[nameCol]);
				if (!rawName) continue;
				const days = daysCol !== undefined ? cellStr(r.cells[daysCol]) : '';
				const evIso = dateCol !== undefined ? parseIsoCell(r.cells[dateCol]) : null;
				const row: RawRow = {
					rowNumber: r.row_number,
					name: rawName,
					type: typeCol !== undefined ? cellStr(r.cells[typeCol]) : 'Location',
					address: addrCol !== undefined ? cellStr(r.cells[addrCol]) : '',
					area: areaCol !== undefined ? cellStr(r.cells[areaCol]) : '',
					quadrant: quadCol !== undefined ? cellStr(r.cells[quadCol]) : '',
					notes: notesCol !== undefined ? cellStr(r.cells[notesCol]) : '',
					shown: sendCol !== undefined ? parseYes(r.cells[sendCol]) === true : true,
					days,
					weekdays: readUsualDays(days).map((d) => DAY_INDEX_BY_TOKEN[d]),
					eventDate: evIso,
					eventDateRaw: evIso ?? (dateCol !== undefined ? cellStr(r.cells[dateCol]) : ''),
					start: startCol !== undefined ? clockOf(r.cells[startCol] as Cell | undefined) : null,
					startRaw: startCol !== undefined ? cellStr(r.cells[startCol]) : '',
					end: endCol !== undefined ? clockOf(r.cells[endCol] as Cell | undefined) : null,
					endRaw: endCol !== undefined ? cellStr(r.cells[endCol]) : '',
					spots: spotsCol !== undefined ? parseSpotsNum(r.cells[spotsCol]) : null,
					displayShifts: fillCol !== undefined ? parseYes(r.cells[fillCol]) === true : false,
					hasPendingTick: false,
					displayedThrough: throughCol !== undefined ? cellStr(r.cells[throughCol]) : ''
				};
				allRows.push(row);
			}
		}
	}

	// Replay active writes in creation order by content match.
	let synthRowNum = 999999;
	for (const w of activeWrites) {
		const c = w.cells as Cells;
		if (w.kind === 'append') {
			const rawName = cellStr(c.Name);
			if (!rawName) continue;
			const afterMatch = postWritePlaceMatch({ kind: w.kind, cells: c, expect: w.expect });
			if (allRows.some((r) => matchesPlaceRow(r, afterMatch))) continue;
			const row: RawRow = {
				rowNumber: synthRowNum++,
				name: rawName,
				type: cellStr(c.Type) || 'Location',
				address: '',
				area: '',
				quadrant: '',
				notes: '',
				shown: true,
				days: '',
				weekdays: [],
				eventDate: null,
				eventDateRaw: '',
				start: null,
				startRaw: '',
				end: null,
				endRaw: '',
				spots: null,
				displayShifts: false,
				hasPendingTick: false,
				displayedThrough: ''
			};
			applyWriteToRaw(row, w);
			allRows.push(row);
		} else if (w.kind === 'update' && w.expect) {
			const matched = allRows.filter((r) => matchesPlaceRow(r, w.expect));
			if (matched.length === 1) applyWriteToRaw(matched[0], w);
		}
	}

	const byNormName = new Map<string, RawRow[]>();
	for (const row of allRows) {
		const key = norm(row.name);
		const list = byNormName.get(key) ?? [];
		list.push(row);
		byNormName.set(key, list);
	}

	const resolveMeta = (
		kind: 'place' | 'event',
		recordKey: string,
		name: string,
		fallbackNotes: string | null
	) => {
		const matched = (byNormName.get(norm(name)) ?? []).slice().sort((a, b) => a.rowNumber - b.rowNumber);
		const buildTimesStatus = (rowsForStatus: readonly RawRow[]): PlaceTimesStatus => {
			if (!editable) {
				return {
					canEditTimes: false,
					cannotEditWhy: `Edit ${name}’s times directly on the Places tab of the spreadsheet while the group is read-only.`,
					tickPending: false,
					scriptIssues: []
				};
			}
			let canEditTimes = true;
			let cannotEditWhy: string | null = null;
			if (synced && !local) {
				const missingCols: string[] = [];
				if (!hasStartEndCols) missingCols.push('Start time and End time');
				if (!hasSpotsCol) missingCols.push('Spots per shift');
				if (!hasDisplayShiftsCol) missingCols.push('Display Shifts (in Shifts tab)');
				if (missingCols.length > 0) {
					canEditTimes = false;
					cannotEditWhy = `The Places tab of the spreadsheet is missing ${joinNames(missingCols)}, so edit ${name}’s times in the spreadsheet.`;
				}
			}
			const tickPending = synced && !local && rowsForStatus.some((r) => r.displayShifts || r.hasPendingTick);
			const scriptIssues: { label: string; reason: string }[] = [];
			if (!local) {
				for (const r of rowsForStatus) {
					const isRemoved = r.spots === 0 && !r.shown;
					if (isRemoved || r.hasPendingTick) continue;
					const through = r.displayedThrough.trim();
					if (!through || PLAIN_THROUGH_DATE_RE.test(through)) continue;
					const when = kind === 'event' ? (r.eventDate ? shortDayWords(r.eventDate) : name) : r.days || name;
					const label = r.start && r.end ? `${when} (${shiftRangeWords(r.start, r.end)})` : when;
					scriptIssues.push({ label, reason: through });
				}
			}
			return { canEditTimes, cannotEditWhy, tickPending, scriptIssues };
		};

		if (matched.length > 0) {
			const conflicts: LocationFieldConflicts = {
				address: distinctValues(matched.map((r) => r.address)),
				ward: distinctValues(matched.map((r) => wardOf(r.area) ?? r.area), (s) => norm(s)),
				quadrant: distinctValues(matched.map((r) => r.quadrant.toUpperCase())),
				notes: distinctValues(matched.map((r) => r.notes))
			};
			const notes = conflicts.notes ? null : (matched[0].notes.trim() || fallbackNotes);

			const sheetTimeLines: LocationTimeLine[] = [];
			if (hasStartEndCols) {
				for (const r of matched) {
					if (r.spots === 0 && !r.shown) continue;
					if (!r.start || !r.end || r.end <= r.start) continue;
					if (kind === 'place' && r.weekdays.length === 0) continue;
					if (kind === 'event' && !r.eventDate) continue;
					sheetTimeLines.push({
						sheetId: placeRowContentKey(r),
						weekdays: kind === 'place' ? r.weekdays : [weekday(r.eventDate!)],
						date: kind === 'event' ? r.eventDate : null,
						start: r.start,
						end: r.end,
						spots: r.spots && r.spots > 0 ? r.spots : 2
					});
				}
			}

			out.set(recordKey, {
				notes,
				conflicts,
				canSyncUpdate: true,
				sheetTimeLines: hasStartEndCols ? sheetTimeLines : null,
				timesStatus: buildTimesStatus(matched)
			});
			return;
		}

		// Local preview or brand-new pending append before next read.
		const rowWrites = activeWrites.filter((w) => w.record_key === recordKey);
		let notes = fallbackNotes;
		for (const w of rowWrites) {
			const c = w.cells as Cells;
			if ('Notes' in c) notes = cellStr(c.Notes) || null;
		}
		out.set(recordKey, {
			notes,
			conflicts: { address: false, ward: false, quadrant: false, notes: false },
			canSyncUpdate: true,
			sheetTimeLines: null,
			timesStatus: buildTimesStatus([])
		});
	};

	for (const p of places) resolveMeta('place', p.source_key, p.name, null);
	for (const e of events) resolveMeta('event', e.source_key, e.event?.trim() || '', e.notes?.trim() || null);

	return out;
}

type PatternRule = {
	weekdays: number[]; // 1..7 (Mon..Sun)
	date: string | null; // for one-off
	start: string;
	end: string;
	spots: number;
};

/**
 * Derives a location's regular or one-off time blocks from `shift_rule` (if
 * present), else from its shifts (preferring upcoming shifts, falling back to
 * all shifts), else from `place.days` / `event` date+times.
 */
function derivePatterns(
	kind: 'place' | 'event',
	rules: readonly (typeof schema.shift_rule.$inferSelect)[],
	shifts: readonly (typeof schema.shift.$inferSelect)[],
	today: string,
	eventRow: typeof schema.event.$inferSelect | null
): PatternRule[] {
	if (kind === 'place') {
		if (rules.length > 0) {
			const byTime = new Map<string, { start: string; end: string; spots: number; days: Set<number> }>();
			for (const r of rules) {
				const k = `${r.start_time}|${r.end_time}|${r.spots}`;
				const entry = byTime.get(k) ?? { start: r.start_time, end: r.end_time, spots: r.spots, days: new Set<number>() };
				entry.days.add(r.weekday);
				byTime.set(k, entry);
			}
			return [...byTime.values()]
				.map((e) => ({
					weekdays: [...e.days].sort((a, b) => a - b),
					date: null,
					start: e.start,
					end: e.end,
					spots: e.spots
				}))
				.sort(
					(a, b) =>
						(a.weekdays[0] ?? 9) - (b.weekdays[0] ?? 9) ||
						a.start.localeCompare(b.start) ||
						a.end.localeCompare(b.end)
				);
		}

		const source = shifts.some((s) => s.date >= today) ? shifts.filter((s) => s.date >= today) : shifts;
		if (source.length > 0) {
			// Group by (start, end) and collect weekdays + median/typical spots.
			const byTime = new Map<string, { start: string; end: string; days: Set<number>; spots: number[] }>();
			for (const s of source) {
				const end = shiftEnd(s.start_time, s.end_time);
				const k = `${s.start_time}|${end}`;
				const entry = byTime.get(k) ?? { start: s.start_time, end, days: new Set<number>(), spots: [] };
				entry.days.add(weekday(s.date));
				entry.spots.push(s.spots);
				byTime.set(k, entry);
			}
			return [...byTime.values()]
				.map((e) => {
					const sortedSpots = [...e.spots].sort((a, b) => a - b);
					const typical = sortedSpots[Math.floor(sortedSpots.length / 2)] ?? 2;
					return {
						weekdays: [...e.days].sort((a, b) => a - b),
						date: null,
						start: e.start,
						end: e.end,
						spots: typical
					};
				})
				.sort(
					(a, b) =>
						(a.weekdays[0] ?? 9) - (b.weekdays[0] ?? 9) ||
						a.start.localeCompare(b.start) ||
						a.end.localeCompare(b.end)
				);
		}
		return [];
	}

	// One-off event
	if (shifts.length > 0) {
		const seen = new Map<string, PatternRule>();
		for (const s of shifts) {
			const end = shiftEnd(s.start_time, s.end_time);
			const k = `${s.date}|${s.start_time}|${end}`;
			if (!seen.has(k)) {
				seen.set(k, {
					weekdays: [weekday(s.date)],
					date: s.date,
					start: s.start_time,
					end,
					spots: s.spots
				});
			}
		}
		return [...seen.values()].sort(
			(a, b) => (a.date ?? '').localeCompare(b.date ?? '') || a.start.localeCompare(b.start)
		);
	}
	if (eventRow && eventRow.date && eventRow.start_time && eventRow.end_time) {
		return [
			{
				weekdays: [weekday(eventRow.date)],
				date: eventRow.date,
				start: eventRow.start_time,
				end: shiftEnd(eventRow.start_time, eventRow.end_time),
				spots: 2
			}
		];
	}
	return [];
}

function formatWeekdaysLabel(days: readonly number[]): string {
	const sorted = [...new Set(days)].sort((a, b) => a - b);
	if (sorted.length === 7) return 'Every day';
	if (sorted.length === 2 && sorted[0] === 6 && sorted[1] === 7) return 'Sat and Sun';
	return sorted.map((d) => WEEKDAY_SHORT[d - 1]).join(', ');
}

function formatTimesSummary(
	kind: 'place' | 'event',
	patterns: readonly PatternRule[],
	fallbackDays: string | null,
	eventRow: typeof schema.event.$inferSelect | null
): string {
	if (patterns.length === 0) {
		if (kind === 'place' && fallbackDays?.trim()) {
			const parsed = readUsualDays(fallbackDays);
			if (parsed.length > 0) {
				const mapToken: Record<UsualDay, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
				return formatWeekdaysLabel(parsed.map((d) => mapToken[d]));
			}
			return fallbackDays.trim();
		}
		if (kind === 'event' && eventRow?.date) {
			return shortDayWords(eventRow.date);
		}
		return 'No times yet.';
	}

	const byWhen = new Map<string, string[]>();
	for (const p of patterns) {
		const when = p.date ? shortDayWords(p.date) : formatWeekdaysLabel(p.weekdays);
		const list = byWhen.get(when) ?? [];
		const range = shiftRangeWords(p.start, p.end);
		if (!list.includes(range)) list.push(range);
		byWhen.set(when, list);
	}
	return [...byWhen.entries()].map(([when, times]) => `${when}: ${times.join(', ')}`).join('; ');
}

function formatSpotsSummary(patterns: readonly PatternRule[]): string {
	if (patterns.length === 0) return 'None';
	const vals = patterns.map((p) => p.spots).filter((n) => Number.isFinite(n) && n > 0);
	if (vals.length === 0) return 'None';
	const lo = Math.min(...vals);
	const hi = Math.max(...vals);
	return lo === hi ? plural(lo, 'spot', 'spots') : `${lo} to ${hi} spots`;
}

function buildTimeGrid(kind: 'place' | 'event', patterns: readonly PatternRule[]): LocationTimeGrid {
	const isRecurring = kind === 'place';
	const heading = isRecurring ? 'Recurring Time Settings' : 'One-Off Time Settings';
	const allBlocks: { startHour: number; endHour: number }[] = [];

	type RawBlock = { key: string; startHour: number; endHour: number; timeText: string; spotsText: string };
	const rawCols: { key: string; kind: 'weekly' | 'once'; label: string; shortLabel: string; blocks: RawBlock[] }[] = [];

	if (isRecurring) {
		const byWd = new Map<number, RawBlock[]>([1, 2, 3, 4, 5, 6, 7].map((wd) => [wd, []]));
		patterns.forEach((p, idx) => {
			const startHour = toHourNumber(p.start);
			const endHour = toHourNumber(p.end);
			const blk: RawBlock = {
				key: `w-${idx}-${p.start}-${p.end}`,
				startHour,
				endHour,
				timeText: shiftRangeWords(p.start, p.end),
				spotsText: plural(p.spots, 'spot', 'spots')
			};
			for (const wd of p.weekdays) {
				byWd.get(wd)?.push(blk);
				allBlocks.push({ startHour, endHour });
			}
		});
		for (let wd = 1; wd <= 7; wd++) {
			const blocks = (byWd.get(wd) ?? []).slice().sort((a, b) => a.startHour - b.startHour);
			rawCols.push({
				key: `wd-${wd}`,
				kind: 'weekly',
				label: WEEKDAY_NAMES[wd - 1],
				shortLabel: WEEKDAY_SHORT[wd - 1],
				blocks
			});
		}
	} else {
		const byDate = new Map<string, RawBlock[]>();
		patterns.forEach((p, idx) => {
			if (!p.date) return;
			const startHour = toHourNumber(p.start);
			const endHour = toHourNumber(p.end);
			const blk: RawBlock = {
				key: `o-${idx}-${p.date}-${p.start}`,
				startHour,
				endHour,
				timeText: shiftRangeWords(p.start, p.end),
				spotsText: plural(p.spots, 'spot', 'spots')
			};
			const list = byDate.get(p.date) ?? [];
			list.push(blk);
			byDate.set(p.date, list);
			allBlocks.push({ startHour, endHour });
		});
		for (const date of [...byDate.keys()].sort()) {
			const label = shortDayWords(date);
			rawCols.push({
				key: `d-${date}`,
				kind: 'once',
				label,
				shortLabel: label,
				blocks: (byDate.get(date) ?? []).slice().sort((a, b) => a.startHour - b.startHour)
			});
		}
	}

	if (allBlocks.length === 0) {
		return {
			isRecurring,
			heading,
			hasTimes: false,
			startHour: 9,
			endHour: 17,
			hours: [],
			columns: rawCols.map((c) => ({ ...c, blocks: [] }))
		};
	}

	const minStart = Math.floor(Math.min(...allBlocks.map((b) => b.startHour)));
	const maxEnd = Math.ceil(Math.max(...allBlocks.map((b) => b.endHour)));
	const startHour = Math.max(6, minStart - 1);
	const endHour = Math.min(22, maxEnd + 1);
	const span = Math.max(2, endHour - startHour);

	const hours: { hour: number; label: string; topPct: number }[] = [];
	for (let h = startHour; h < endHour; h++) {
		hours.push({
			hour: h,
			label: formatHourAxis(h),
			topPct: ((h - startHour) / span) * 100
		});
	}

	const columns: TimeGridColumn[] = rawCols.map((col) => ({
		...col,
		blocks: col.blocks.map((b): TimeGridBlock => ({
			key: b.key,
			startHour: b.startHour,
			endHour: b.endHour,
			topPct: ((b.startHour - startHour) / span) * 100,
			heightPct: (Math.max(0.5, b.endHour - b.startHour) / span) * 100,
			timeText: b.timeText,
			spotsText: b.spotsText
		}))
	}));

	return { isRecurring, heading, hasTimes: true, startHour, endHour, hours, columns };
}

type LocationStatsSummary = {
	reported: number;
	counted: number;
	reportsCount: number;
	perShift: number | null;
	toCount: number;
	toPickUp: number;
	missing: number;
	extra: number;
};

function computeLocationStats(bookings: readonly BookingStateView[]): LocationStatsSummary {
	let reported = 0;
	let counted = 0;
	let reportsCount = 0;
	let toCount = 0;
	let toPickUp = 0;
	let missing = 0;
	let extra = 0;

	const seenCountedStacks = new Set<string>();
	for (const b of bookings) {
		if (!HOLDS.has(b.booking.state) || b.booking.attendance === 'no-show') continue;
		if (b.reportedCount !== null) {
			reported += b.reportedCount;
			reportsCount += 1;
		}
		if (b.countedCount !== null) {
			const stackKey = b.backHandoff?.source_key ?? b.booking.source_key;
			if (!seenCountedStacks.has(stackKey)) {
				seenCountedStacks.add(stackKey);
				counted += b.countedCount;
				if (b.reportedCount !== null) {
					if (b.countedCount < b.reportedCount) missing += b.reportedCount - b.countedCount;
					else if (b.countedCount > b.reportedCount) extra += b.countedCount - b.reportedCount;
				}
			}
		} else if (b.reportedCount !== null && b.reportedCount > 0) {
			if (b.collected) toCount += b.reportedCount;
			else toPickUp += b.reportedCount;
		}
	}

	const perShift = reportsCount > 0 ? Math.round(reported / reportsCount) : null;
	return { reported, counted, reportsCount, perShift, toCount, toPickUp, missing, extra };
}

function computeRanks(entries: readonly { key: string; name: string; reported: number }[]): Map<string, number | null> {
	const sorted = [...entries].sort((a, b) => b.reported - a.reported || a.name.localeCompare(b.name));
	const ranks = new Map<string, number | null>();
	let rank = 0;
	sorted.forEach((item, i) => {
		if (item.reported === 0) {
			ranks.set(item.key, null);
		} else {
			if (i === 0 || sorted[i - 1].reported !== item.reported) rank = i + 1;
			ranks.set(item.key, rank);
		}
	});
	return ranks;
}

function bookingSheetsSummary(b: BookingStateView): string {
	if (b.hasSheets) return 'Has blank sheets.';
	if (b.blankHandOff.state === 'nobody') return 'Needs blank sheets.';
	if (isVolunteerPickup(b.whoDelivers)) return 'Picks up blank sheets from you.';
	if (b.whoDelivers) return `${b.whoDelivers} delivers blank sheets.`;
	return 'Blank sheets arranged.';
}

function shiftSheetsInfo(bookings: readonly BookingStateView[], isPast: boolean): { note: string; needed: boolean } {
	if (bookings.length === 0) return { note: '', needed: false };
	if (isPast) {
		const noShows = bookings.filter((b) => b.booking.attendance === 'no-show').length;
		return noShows > 0 ? { note: plural(noShows, 'no-show', 'no-shows'), needed: false } : { note: '', needed: false };
	}
	const needing = bookings.filter((b) => !b.hasSheets && b.booking.attendance !== 'no-show');
	if (needing.length === 0) return { note: '', needed: false };
	const unassigned = needing.filter((b) => b.blankHandOff.state === 'nobody');
	if (unassigned.length > 0) {
		return {
			note: unassigned.length === 1 ? 'Needs blank sheets' : `${unassigned.length} need blank sheets`,
			needed: true
		};
	}
	return { note: 'Blank sheets arranged', needed: false };
}

function pastSummaryText(bookings: readonly ScheduleBooking[]): string {
	const active = bookings.filter((b) => !b.noShow);
	if (active.length === 0) return 'Nobody';
	const reports = active.filter((b) => b.reportedCount !== null);
	if (reports.length > 0) {
		const total = reports.reduce((n, b) => n + (b.reportedCount ?? 0), 0);
		return plural(total, 'signature', 'signatures');
	}
	return 'No report yet';
}

/** Counts of non-archived Recurring Locations and One-Off Locations, for the Schedule tab bar. */
export async function scheduleLocationCounts(db: Db, group: Group): Promise<{ recurringCount: number; oneOffCount: number }> {
	const scoped = forOrg(db, group.id);
	const [places, events] = await Promise.all([
		scoped.select(schema.place, eq(schema.place.archived, false)),
		scoped.select(schema.event, eq(schema.event.archived, false))
	]);
	return {
		recurringCount: places.length,
		oneOffCount: events.filter((e) => Boolean(e.event?.trim())).length
	};
}

export type LocationsListQuery = {
	tab?: string | null;
	sort?: string | null;
	dir?: string | null;
	q?: string | null;
};

/** Loads `/next/schedule/locations` (Recurring Locations and One-Off Locations lists). */
export async function locationsListPage(
	db: Db,
	group: Group,
	query: LocationsListQuery = {}
): Promise<LocationsListData> {
	const scoped = forOrg(db, group.id);
	const state = await loadNextState(db, group);
	const { today, now } = state;
	const zone = group.time_zone;
	const next7End = addDays(today, 6);

	const [places, events, shifts, rules] = await Promise.all([
		scoped.select(schema.place, eq(schema.place.archived, false)),
		scoped.select(schema.event, eq(schema.event.archived, false)),
		scoped.select(schema.shift),
		scoped.select(schema.shift_rule)
	]);

	const activeEvents = events.filter((e) => Boolean(e.event?.trim()));
	const sheetMeta = await loadPlacesSheetMeta(db, group, places, activeEvents);

	const shiftsByLoc = new Map<string, (typeof schema.shift.$inferSelect)[]>();
	let upcomingShiftsCount = 0;
	for (const sh of shifts) {
		if (zonedInstant(sh.date, sh.start_time, zone) > now) upcomingShiftsCount += 1;
		const lk = sh.place_key ?? sh.event_key;
		if (!lk) continue;
		const list = shiftsByLoc.get(lk) ?? [];
		list.push(sh);
		shiftsByLoc.set(lk, list);
	}

	const rulesByPlace = new Map<string, (typeof schema.shift_rule.$inferSelect)[]>();
	for (const r of rules) {
		const list = rulesByPlace.get(r.place_key) ?? [];
		list.push(r);
		rulesByPlace.set(r.place_key, list);
	}

	const bookingsByLoc = new Map<string, BookingStateView[]>();
	const bookingsByShift = new Map<string, { pv: PersonView; bv: BookingStateView }[]>();
	for (const pv of state.people) {
		for (const bv of [...pv.upcoming, ...pv.past]) {
			if (bv.placeKey) {
				const list = bookingsByLoc.get(bv.placeKey) ?? [];
				list.push(bv);
				bookingsByLoc.set(bv.placeKey, list);
			}
			const sl = bookingsByShift.get(bv.shift.source_key) ?? [];
			sl.push({ pv, bv });
			bookingsByShift.set(bv.shift.source_key, sl);
		}
	}

	const buildItem = (
		kind: 'place' | 'event',
		row: typeof schema.place.$inferSelect | typeof schema.event.$inferSelect
	): LocationListItem => {
		const key = row.source_key;
		const name = kind === 'place' ? (row as typeof schema.place.$inferSelect).name : (row as typeof schema.event.$inferSelect).event!.trim();
		const ward = firstWardNum(row.area);
		const quadrant = kind === 'place' ? ((row as typeof schema.place.$inferSelect).quadrant?.trim() || null) : null;
		const areaLabel = formatAreaLabel(ward, quadrant);
		const locShifts = (shiftsByLoc.get(key) ?? []).sort(
			(a, b) => a.date.localeCompare(b.date) || a.start_time.localeCompare(b.start_time)
		);
		const upcomingShifts = locShifts.filter((s) => zonedInstant(s.date, s.start_time, zone) > now);
		const next7Shifts = upcomingShifts.filter((s) => s.date >= today && s.date <= next7End);

		let openNext7 = 0;
		const volunteersNext7Set = new Set<string>();
		for (const sh of next7Shifts) {
			const bks = (bookingsByShift.get(sh.source_key) ?? []).filter((x) => HOLDS.has(x.bv.booking.state));
			openNext7 += Math.max(0, sh.spots - bks.length);
			for (const b of bks) {
				if (b.bv.booking.attendance !== 'no-show') volunteersNext7Set.add(b.pv.who.key);
			}
		}

		let upcomingOpenShiftsCount = 0;
		let hasPinnedPriorityShift = false;
		const upcomingBookedNamesSet = new Set<string>();
		const upcomingBookedShifts: BookedShiftCheck[] = [];
		for (const sh of upcomingShifts) {
			const bks = (bookingsByShift.get(sh.source_key) ?? []).filter((x) => HOLDS.has(x.bv.booking.state));
			if (sh.spots - bks.length > 0) {
				upcomingOpenShiftsCount += 1;
				if (sh.priority) hasPinnedPriorityShift = true;
			}
			const activeVols: string[] = [];
			for (const b of bks) {
				if (b.bv.booking.attendance !== 'no-show') {
					upcomingBookedNamesSet.add(b.pv.who.name);
					if (!activeVols.includes(b.pv.who.name)) activeVols.push(b.pv.who.name);
				}
			}
			if (activeVols.length > 0) {
				const end = shiftEnd(sh.start_time, sh.end_time);
				upcomingBookedShifts.push({
					shiftKey: sh.source_key,
					date: sh.date,
					dateWords: shortDayWords(sh.date),
					weekday: weekday(sh.date),
					start: sh.start_time,
					end,
					timeWords: shiftRangeWords(sh.start_time, end),
					volunteers: activeVols.sort()
				});
			}
		}

		const shown =
			kind === 'place'
				? (row as typeof schema.place.$inferSelect).send_volunteers
				: (row as typeof schema.event.$inferSelect).bookable;
		const visibilityLabel: LocationListItem['visibilityLabel'] = !shown
			? 'Off schedule'
			: upcomingShifts.length === 0
				? 'No times'
				: 'Visible';
		const visibilityOff = visibilityLabel !== 'Visible';

		const meta = sheetMeta.get(key) ?? {
			notes: kind === 'event' ? (row as typeof schema.event.$inferSelect).notes : null,
			conflicts: { address: false, ward: false, quadrant: false, notes: false },
			canSyncUpdate: true,
			sheetTimeLines: null,
			timesStatus: {
				canEditTimes: canChange(group.mode),
				cannotEditWhy: null,
				tickPending: false,
				scriptIssues: []
			}
		};

		const fallbackPatterns = derivePatterns(
			kind,
			kind === 'place' ? (rulesByPlace.get(key) ?? []) : [],
			locShifts,
			today,
			kind === 'event' ? (row as typeof schema.event.$inferSelect) : null
		);
		const timeLines: LocationTimeLine[] =
			meta.sheetTimeLines !== null
				? meta.sheetTimeLines
				: fallbackPatterns.map((p) => ({
						sheetId: null,
						weekdays: p.weekdays,
						date: p.date,
						start: p.start,
						end: p.end,
						spots: p.spots
					}));
		const patternsForSummary: PatternRule[] = timeLines.map((tl) => ({
			weekdays: tl.weekdays,
			date: tl.date,
			start: tl.start,
			end: tl.end,
			spots: tl.spots
		}));
		const timesSummary = formatTimesSummary(
			kind,
			patternsForSummary,
			kind === 'place' ? (row as typeof schema.place.$inferSelect).days : null,
			kind === 'event' ? (row as typeof schema.event.$inferSelect) : null
		);
		const spotsSummary = formatSpotsSummary(patternsForSummary);
		const stats = computeLocationStats(bookingsByLoc.get(key) ?? []);

		const volunteersNext7 = volunteersNext7Set.size;
		const openNext7Words =
			next7Shifts.length === 0 ? 'No shifts' : openNext7 === 0 ? 'Full' : plural(openNext7, 'open spot', 'open spots');
		const volunteersNext7Words =
			volunteersNext7 === 0 ? 'Nobody booked' : plural(volunteersNext7, 'volunteer booked', 'volunteers booked');

		return {
			key,
			kind,
			name,
			href: `/next/schedule/locations/${encodeURIComponent(key)}`,
			ward,
			quadrant,
			areaLabel,
			address: row.address?.trim() || null,
			mapHref: mapLinkFor(row.address),
			notes: meta.notes,
			priority: Boolean(row.priority),
			shown,
			visibilityLabel,
			visibilityOff,
			timesSummary,
			spotsSummary,
			shiftsNext7: next7Shifts.length,
			openNext7,
			volunteersNext7,
			openNext7Words,
			volunteersNext7Words,
			upcomingOpenShiftsCount,
			hasPinnedPriorityShift,
			upcomingBookedNames: [...upcomingBookedNamesSet].sort(),
			reported: stats.reported,
			counted: stats.counted,
			reportsCount: stats.reportsCount,
			perShift: stats.perShift,
			rank: null,
			conflicts: meta.conflicts,
			canSyncUpdate: meta.canSyncUpdate,
			timeLines,
			upcomingBookedShifts,
			timesStatus: meta.timesStatus
		};
	};

	const recurringItems = places.map((p) => buildItem('place', p));
	const oneOffItems = activeEvents.map((e) => buildItem('event', e));
	const allItems = [...recurringItems, ...oneOffItems];
	const ranks = computeRanks(allItems);
	for (const item of allItems) item.rank = ranks.get(item.key) ?? null;

	const tab: LocationTab = query.tab === 'oneoff' ? 'oneoff' : query.tab === 'results' ? 'results' : 'recurring';
	const rawSort = (query.sort ?? 'name').trim().toLowerCase() as LocationSortField;
	const sort: LocationSortField = VALID_SORTS.has(rawSort) ? rawSort : 'name';
	const rawDir = (query.dir ?? '').trim().toLowerCase();
	const dir: SortDir = rawDir === 'asc' || rawDir === 'desc' ? rawDir : DEFAULT_SORT_DIR[sort];
	const resultsSort: ResultsSortField = (query.sort ?? '').trim() === 'perShift' ? 'perShift' : 'reported';

	let items: LocationListItem[];
	if (tab === 'results') {
		items = allItems.slice();
		items.sort((a, b) => {
			if (resultsSort === 'perShift') {
				const pa = a.perShift ?? -1;
				const pb = b.perShift ?? -1;
				if (pa !== pb) return pb - pa;
			}
			if (a.reported !== b.reported) return b.reported - a.reported;
			if (a.reportsCount !== b.reportsCount) return b.reportsCount - a.reportsCount;
			return a.name.localeCompare(b.name);
		});
		let rankNum = 0;
		for (const item of items) {
			if (item.reported > 0) {
				rankNum += 1;
				item.rank = rankNum;
			} else {
				item.rank = null;
			}
		}
	} else {
		items = (tab === 'oneoff' ? oneOffItems : recurringItems).slice();
		const mult = dir === 'asc' ? 1 : -1;
		items.sort((a, b) => {
			if (sort === 'ward') {
				const wa = a.ward ? Number(a.ward) : 999;
				const wb = b.ward ? Number(b.ward) : 999;
				if (wa !== wb) return (wa - wb) * mult;
				return a.name.localeCompare(b.name);
			}
			if (sort === 'open') {
				if (a.openNext7 !== b.openNext7) return (a.openNext7 - b.openNext7) * mult;
				return a.name.localeCompare(b.name);
			}
			if (sort === 'signatures') {
				if (a.reported !== b.reported) return (a.reported - b.reported) * mult;
				return a.name.localeCompare(b.name);
			}
			return a.name.localeCompare(b.name) * mult;
		});
	}

	const sortDefs: readonly { field: LocationSortField; label: string }[] = [
		{ field: 'name', label: 'Name' },
		{ field: 'ward', label: 'Ward' },
		{ field: 'open', label: 'Open Spots' },
		{ field: 'signatures', label: 'Signatures' }
	];
	const sortLinks: LocationSortLink[] = sortDefs.map((s) => {
		const active = sort === s.field;
		const nextDir: SortDir = active ? (dir === 'asc' ? 'desc' : 'asc') : DEFAULT_SORT_DIR[s.field];
		return {
			field: s.field,
			label: s.label,
			href: locationsListUrl({ tab, sort: s.field, dir: nextDir }),
			active,
			dir: active ? dir : DEFAULT_SORT_DIR[s.field]
		};
	});

	const existingLocations = allItems
		.map((item) => ({ key: item.key, name: item.name, href: item.href, areaLabel: item.areaLabel }))
		.sort((a, b) => a.name.localeCompare(b.name));

	const upcomingDays: DayChoice[] = Array.from({ length: 28 }, (_, i) => {
		const iso = addDays(today, i);
		return {
			iso,
			label: shortDayWords(iso),
			shortLabel: `${shortWeekdayWords(iso)}, ${shortDateWords(iso)}`
		};
	});

	return {
		today,
		canEdit: canChange(group.mode),
		tab,
		sort,
		dir,
		resultsSort,
		q: (query.q ?? '').trim(),
		upcomingShiftsCount,
		recurringCount: recurringItems.length,
		oneOffCount: oneOffItems.length,
		items,
		sortLinks,
		existingLocations,
		upcomingDays
	};
}

/** Loads `/next/schedule/locations/[key]` (one location's detail page). */
export async function locationDetailPage(db: Db, group: Group, key: string): Promise<LocationDetailData | null> {
	const scoped = forOrg(db, group.id);
	const state = await loadNextState(db, group);
	const { today, now } = state;
	const zone = group.time_zone;

	const [places, events, shifts, rules, snoozes] = await Promise.all([
		scoped.select(schema.place, eq(schema.place.archived, false)),
		scoped.select(schema.event, eq(schema.event.archived, false)),
		scoped.select(schema.shift),
		scoped.select(schema.shift_rule),
		scoped.select(schema.snooze, gt(schema.snooze.until, now))
	]);

	const activeEvents = events.filter((e) => Boolean(e.event?.trim()));
	const foundPlace = places.find((p) => p.source_key === key) ?? null;
	const foundEvent = foundPlace ? null : (activeEvents.find((e) => e.source_key === key) ?? null);
	if (!foundPlace && !foundEvent) return null;

	const kind: 'place' | 'event' = foundPlace ? 'place' : 'event';
	const name = foundPlace ? foundPlace.name : foundEvent!.event!.trim();
	const ward = firstWardNum(foundPlace ? foundPlace.area : foundEvent!.area);
	const quadrant = foundPlace ? (foundPlace.quadrant?.trim() || null) : null;
	const areaLabel = formatAreaLabel(ward, quadrant);
	const address = (foundPlace ? foundPlace.address : foundEvent!.address)?.trim() || null;
	const mapHref = mapLinkFor(address);
	const priority = Boolean(foundPlace ? foundPlace.priority : foundEvent!.priority);
	const shown = foundPlace ? foundPlace.send_volunteers : foundEvent!.bookable;

	const sheetMetaMap = await loadPlacesSheetMeta(
		db,
		group,
		foundPlace ? [foundPlace] : [],
		foundEvent ? [foundEvent] : []
	);
	const meta = sheetMetaMap.get(key) ?? {
		notes: foundEvent?.notes?.trim() || null,
		conflicts: { address: false, ward: false, quadrant: false, notes: false },
		canSyncUpdate: true,
		sheetTimeLines: null,
		timesStatus: {
			canEditTimes: canChange(group.mode),
			cannotEditWhy: null,
			tickPending: false,
			scriptIssues: []
		}
	};

	const leftEmptyKeys = new Set(
		snoozes.filter((s) => s.item.startsWith(SNOOZE_PREFIX)).map((s) => s.item.slice(SNOOZE_PREFIX.length))
	);
	const taskByPerson = new Map<string, string>();
	for (const entry of state.tasks) {
		const pk = entry.task.who?.key;
		if (pk && !taskByPerson.has(pk)) taskByPerson.set(pk, entry.task.title);
	}

	const bookingsByLoc = new Map<string, BookingStateView[]>();
	const bookingsByShift = new Map<string, { pv: PersonView; bv: BookingStateView }[]>();
	for (const pv of state.people) {
		for (const bv of [...pv.upcoming, ...pv.past]) {
			if (bv.placeKey) {
				const l = bookingsByLoc.get(bv.placeKey) ?? [];
				l.push(bv);
				bookingsByLoc.set(bv.placeKey, l);
			}
			const s = bookingsByShift.get(bv.shift.source_key) ?? [];
			s.push({ pv, bv });
			bookingsByShift.set(bv.shift.source_key, s);
		}
	}

	// Compute rank across all active locations.
	const allLocRankInput = [
		...places.map((p) => ({
			key: p.source_key,
			name: p.name,
			reported: computeLocationStats(bookingsByLoc.get(p.source_key) ?? []).reported
		})),
		...activeEvents.map((e) => ({
			key: e.source_key,
			name: e.event!.trim(),
			reported: computeLocationStats(bookingsByLoc.get(e.source_key) ?? []).reported
		}))
	];
	const ranks = computeRanks(allLocRankInput);
	const rank = ranks.get(key) ?? null;
	const totalLocations = allLocRankInput.length;
	const stats = computeLocationStats(bookingsByLoc.get(key) ?? []);

	const locShifts = shifts
		.filter((s) => (kind === 'place' ? s.place_key === key : s.event_key === key))
		.sort((a, b) => a.date.localeCompare(b.date) || a.start_time.localeCompare(b.start_time));
	const locRules = kind === 'place' ? rules.filter((r) => r.place_key === key) : [];

	const scheduleShifts: ScheduleShift[] = locShifts.map((sh) => {
		const endTime = shiftEnd(sh.start_time, sh.end_time);
		const isPast = zonedInstant(sh.date, sh.start_time, zone) <= now;
		const rawBookings = (bookingsByShift.get(sh.source_key) ?? []).filter((x) => HOLDS.has(x.bv.booking.state));
		rawBookings.sort((a, b) => a.pv.who.name.localeCompare(b.pv.who.name));

		const bookings: ScheduleBooking[] = rawBookings.map(({ pv, bv }) => ({
			bookingKey: bv.booking.source_key,
			personKey: pv.who.key,
			name: pv.who.name,
			href: pv.who.href,
			step: pv.step,
			stepWords: stepWords(pv.step),
			hasSheets: bv.hasSheets,
			sheetsSummary: bookingSheetsSummary(bv),
			taskTitle: taskByPerson.get(pv.who.key) ?? null,
			emailNotified: emailChips(bv.booking.emails_sent).has('confirmation'),
			noShow: bv.booking.attendance === 'no-show',
			reportedCount: bv.reportedCount
		}));

		const bookedCount = bookings.length;
		const openSpots = Math.max(0, sh.spots - bookedCount);
		const leftEmpty = !isPast && bookedCount === 0 && leftEmptyKeys.has(sh.source_key);
		const placePriority = sh.place_priority ?? priority;
		const shiftPriority = Boolean(sh.priority);
		const isPriority = shiftPriority || placePriority;
		const placeBookable = sh.offered ?? shown;
		const sheetsInfo = shiftSheetsInfo(
			rawBookings.map((x) => x.bv),
			isPast
		);

		const openSpotsWords = isPast
			? 'Finished'
			: leftEmpty
				? 'Left empty'
				: openSpots === 0
					? 'Full'
					: plural(openSpots, 'open spot', 'open spots');

		const activeNames = bookings.filter((b) => !b.noShow).map((b) => b.name);
		let chipWhoText: string;
		if (isPast) chipWhoText = pastSummaryText(bookings);
		else if (bookedCount === 0) chipWhoText = leftEmpty ? 'Left empty' : `Nobody, ${openSpots} open`;
		else if (activeNames.length === 1) chipWhoText = activeNames[0];
		else chipWhoText = `${activeNames[0]} +${activeNames.length - 1}`;

		return {
			key: sh.source_key,
			date: sh.date,
			dateWords: shortDayWords(sh.date),
			fullDateWords: fullDayHeading(sh.date),
			start: sh.start_time,
			end: endTime,
			startHour: toHourNumber(sh.start_time),
			endHour: toHourNumber(endTime),
			startLabel: shortHourWords(sh.start_time),
			timeWords: shiftRangeWords(sh.start_time, endTime),
			placeKey: key,
			placeName: name,
			placeHref: `/next/schedule/locations/${encodeURIComponent(key)}`,
			placeWard: ward,
			placeQuadrant: quadrant,
			placeBookable,
			placePriority,
			shiftPriority,
			isPriority,
			spots: sh.spots,
			bookedCount,
			openSpots,
			openSpotsWords,
			bookedRatioWords: `${bookedCount} of ${sh.spots} booked`,
			chipWhoText,
			isPast,
			leftEmpty,
			sheetsNote: sheetsInfo.note,
			sheetsNeeded: sheetsInfo.needed,
			bookings,
			fillShiftForm: { kind: 'fillShift', shift: sh.source_key }
		};
	});

	const upcomingShifts = scheduleShifts.filter((s) => !s.isPast);
	const next7End = addDays(today, 6);
	const next7Shifts = upcomingShifts.filter((s) => s.date >= today && s.date <= next7End);
	let openNext7 = 0;
	const volNext7 = new Set<string>();
	for (const sh of next7Shifts) {
		openNext7 += sh.openSpots;
		for (const b of sh.bookings) if (!b.noShow) volNext7.add(b.personKey);
	}

	const upcomingOpenShiftsCount = upcomingShifts.filter((s) => s.openSpots > 0).length;
	const hasPinnedPriorityShift = upcomingShifts.some((s) => s.openSpots > 0 && s.shiftPriority);
	const upcomingBookedSet = new Set<string>();
	const upcomingBookedShifts: BookedShiftCheck[] = [];
	for (const sh of upcomingShifts) {
		const activeVols: string[] = [];
		for (const b of sh.bookings) {
			if (!b.noShow) {
				upcomingBookedSet.add(b.name);
				if (!activeVols.includes(b.name)) activeVols.push(b.name);
			}
		}
		if (activeVols.length > 0) {
			upcomingBookedShifts.push({
				shiftKey: sh.key,
				date: sh.date,
				dateWords: sh.dateWords,
				weekday: weekday(sh.date),
				start: sh.start,
				end: sh.end,
				timeWords: sh.timeWords,
				volunteers: activeVols.sort()
			});
		}
	}
	const upcomingBookedNames = [...upcomingBookedSet].sort();

	// Four-week calendar starting on Monday of last week (or extending up to 12 weeks to cover future shifts).
	const startMonday = addDays(mondayOf(today), -7);
	const maxEnd = addDays(startMonday, 7 * 12 - 1);
	const inWindow = scheduleShifts.filter((s) => s.date >= startMonday && s.date <= maxEnd);
	const lastDate = inWindow.length > 0 ? inWindow[inWindow.length - 1].date : addDays(startMonday, 27);
	const daysDiff = Math.round((Date.parse(`${lastDate}T00:00:00Z`) - Date.parse(`${startMonday}T00:00:00Z`)) / 86_400_000);
	const weekCount = Math.max(4, Math.min(12, Math.ceil((daysDiff + 1) / 7)));
	const endSunday = addDays(startMonday, weekCount * 7 - 1);

	const shiftsByDate = new Map<string, ScheduleShift[]>();
	for (const sh of inWindow) {
		if (sh.date > endSunday) continue;
		const list = shiftsByDate.get(sh.date) ?? [];
		list.push(sh);
		shiftsByDate.set(sh.date, list);
	}

	const weeks: LocationCalendarWeek[] = [];
	const phoneDays: LocationCalendarDay[] = [];
	for (let w = 0; w < weekCount; w++) {
		const weekStart = addDays(startMonday, w * 7);
		const days: LocationCalendarDay[] = [];
		for (let i = 0; i < 7; i++) {
			const iso = addDays(weekStart, i);
			const monthIdx = Number(iso.slice(5, 7)) - 1;
			const dayNumNum = Number(iso.slice(8, 10));
			const dayObj: LocationCalendarDay = {
				iso,
				monthShort: MONTHS_SHORT[monthIdx] ?? '',
				showMonth: (w === 0 && i === 0) || dayNumNum === 1,
				dayNum: String(dayNumNum),
				fullDate: fullDayHeading(iso),
				isToday: iso === today,
				isPast: iso < today,
				shifts: shiftsByDate.get(iso) ?? []
			};
			days.push(dayObj);
			if (dayObj.shifts.length > 0) phoneDays.push(dayObj);
		}
		weeks.push({ weekStart, days });
	}

	// Kind summary ("Ward 3 NW. Recurring, every week." or "Ward 1 NW. One-off, Saturday, Jan 16.")
	const kindParts: string[] = [];
	if (areaLabel) kindParts.push(`${areaLabel}.`);
	if (kind === 'place') {
		kindParts.push('Recurring, every week.');
	} else {
		const dates = [...new Set([foundEvent!.date, ...locShifts.map((s) => s.date)].filter(Boolean))].sort();
		kindParts.push(dates.length > 0 ? `One-off, ${joinNames(dates.map((d) => shortDayWords(d)))}.` : 'One-off, no date yet.');
	}

	const visibilityLine = !shown
		? `Volunteers cannot see ${name}. ${name} is off the schedule.`
		: upcomingShifts.length === 0
			? `Volunteers cannot see ${name} yet. No upcoming shifts.`
			: `Volunteers can see ${name}.`;

	// Signature breakdown bar pieces
	const barTotal = Math.max(1, stats.counted + stats.missing + stats.toCount + stats.toPickUp);
	const rawPieces: { key: LocationSignaturePiece['key']; label: string; count: number }[] = [
		{ key: 'counted', label: 'Counted', count: stats.counted },
		{ key: 'missing', label: 'Lower than reported', count: stats.missing },
		{ key: 'toCount', label: 'Waiting to be counted', count: stats.toCount },
		{ key: 'toPickUp', label: 'Still out with volunteers', count: stats.toPickUp }
	];
	const signaturePieces: LocationSignaturePiece[] = rawPieces
		.filter((p) => p.count > 0)
		.map((p) => ({
			...p,
			pct: (p.count / barTotal) * 100
		}));

	const fallbackPatterns = derivePatterns(kind, locRules, locShifts, today, foundEvent);
	const timeLines: LocationTimeLine[] =
		meta.sheetTimeLines !== null
			? meta.sheetTimeLines
			: fallbackPatterns.map((p) => ({
					sheetId: null,
					weekdays: p.weekdays,
					date: p.date,
					start: p.start,
					end: p.end,
					spots: p.spots
				}));
	const timeGrid = buildTimeGrid(
		kind,
		timeLines.map((tl) => ({
			weekdays: tl.weekdays,
			date: tl.date,
			start: tl.start,
			end: tl.end,
			spots: tl.spots
		}))
	);

	const upcomingDays: DayChoice[] = Array.from({ length: 21 }, (_, i) => {
		const iso = addDays(today, i);
		return {
			iso,
			label: shortDayWords(iso),
			shortLabel: `${shortWeekdayWords(iso)}, ${shortDateWords(iso)}`
		};
	});

	const openSummary =
		openNext7 === 0 ? 'No open spots in the next 7 days.' : `${plural(openNext7, 'open spot', 'open spots')} in the next 7 days.`;
	const volSummary =
		volNext7.size === 0 ? 'Nobody booked.' : `${plural(volNext7.size, 'volunteer', 'volunteers')} booked.`;

	return {
		today,
		canEdit: canChange(group.mode),
		canSyncUpdate: meta.canSyncUpdate,
		key,
		kind,
		name,
		ward,
		quadrant,
		areaLabel,
		kindSummary: kindParts.join(' '),
		address,
		mapHref,
		notes: meta.notes,
		priority,
		shown,
		visibilityLine,
		allLocationsHref: locationsListUrl({ tab: kind === 'event' ? 'oneoff' : 'recurring' }),
		conflicts: meta.conflicts,
		upcomingOpenShiftsCount,
		hasPinnedPriorityShift,
		upcomingBookedNames,
		reported: stats.reported,
		counted: stats.counted,
		reportsCount: stats.reportsCount,
		perShift: stats.perShift,
		rank,
		rankWords: rank !== null ? `${ordinal(rank)} of ${totalLocations} locations` : null,
		totalLocations,
		signaturePieces,
		signatureExtra: stats.extra,
		openNext7,
		volunteersNext7: volNext7.size,
		openSummary,
		volSummary,
		calendarRangeEndWords: shortDayWords(endSunday),
		weeks,
		phoneDays,
		timeGrid,
		timeLines,
		upcomingBookedShifts,
		timesStatus: meta.timesStatus,
		placeChoice: {
			key,
			name,
			kind,
			ward,
			eventDate: foundEvent?.date ?? null
		},
		upcomingDays
	};
}
