/**
 * Weekly and one-off location time saves for `/next/schedule/locations`:
 *   - `placeTimes`: set, change, or remove a location's weekly or one-off times
 *     on the `Places` tab and tick `Display Shifts (in Shifts tab)` so the
 *     workbook's five-minute script (`spotsSweepTicked_`) creates or replaces
 *     the open shifts. Never makes shifts itself outside dev local preview.
 *   - `addPlace` (extended): adds a new location with optional weekly or one-off
 *     times. Without an ID column on `Places`, adding a location with zero or
 *     one set of times works via `appendRow`.
 *   - `undoPlaceTimes`: restores prior `Places` cells and ticks again; when a
 *     script run came in between, states truthfully what Undo can and cannot
 *     restore.
 *
 * Rules:
 *   - Places has no hidden ID column: rows are found by their six content cells
 *     (Name, Type, Days (locations), Date (events), Start time, End time).
 *   - The tick comes last: in `sheets.ts`, `put()` sends RAW cells (`Days`,
 *     `Start time`, `End time`) first and USER_ENTERED cells (`Date (events)`,
 *     `Spots per shift`, `Info is in Order`, `Display Shifts (in Shifts tab)`)
 *     together in one atomic second batchUpdate call. Removed rows (no tick)
 *     are queued before active rows.
 *   - Removed times never delete a row: they set `Info is in Order` to FALSE
 *     and `Spots per shift` to 0 so `spotsSettlePlaces_` clears their open
 *     shifts and `showPlace` keeps them off when the location is shown again.
 *   - Open rows have no volunteer, so neither `placeTimes` nor `addPlace` can
 *     send an email (`emails: 'never'`).
 *   - Never log a cell value.
 */
import { and, eq, gte, inArray, isNull, or } from 'drizzle-orm';
import type { SaveName, Saved } from '../../../next/saves';
import type { Db } from '../../db/client';
import * as schema from '../../db/schema';
import { HOLDS_SPOT } from '../../db/schema';
import { forOrg } from '../../db/scope';
import {
	deleteTracked,
	inGroup,
	insertTracked,
	newBatch,
	undo,
	updateTracked,
	type ChangeRow
} from '../../app/history';
import { groupSettings } from '../../app/homeNumbers';
import { canChange, writesWorkbook } from '../../app/mode';
import { latestGoodRun } from '../../mirror/latestRun';
import { columnOf, queueWrite, same, type Writer } from '../../sync/outbox';
import { newSheetId, samePlaceCell, type Cells } from '../../sync/sheets';
import { clockCell, dateCell } from '../../sync/shiftCells';
import { parseDate, parseFullYearTextDate, parseYes, shiftEnd } from '../../../workbook/cells';
import { eventKey, norm, placeKey } from '../../../workbook/keys';
import {
	DISPLAY_SHIFTS_HEADER,
	DISPLAYED_THROUGH_HEADER,
	END_TIME_HEADER,
	PRIORITY_HEADER,
	SEND_HEADER,
	SPOTS_PER_SHIFT_HEADER,
	START_TIME_HEADER,
	STATUS_HEADER,
	TABS,
	type Cell
} from '../../../workbook/shape';
import { clockOf } from '../../../workbook/tabs/places';
import { weekday, zonedInstant } from '../../../schedule/dates';
import { readUsualDays, type UsualDay } from '../../../schedule/usualDays';
import { wardOf } from '../../../schedule/wards';
import {
	displacedBookedShifts,
	formatMinutesRange,
	parseWeekdays,
	validateTimeLines,
	WEEKDAY_FULL,
	weekdaysToCell,
	type BookedShiftCheck,
	type TimeLineDraft,
	type ValidTimeLine
} from '../../../next/locations/times';
import { joinNames, plural, shiftRangeWords, shortDayWords } from '../words';
import { addsWords, type ShiftLine } from '../spotScript';
import type { SaveContext, SaveRun } from './index';
import {
	flushAndCheckPlaceHold,
	hasDuplicatePlaceMatch,
	matchesPlaceRow,
	placeRowContentKey,
	placeRowMatch,
	postWritePlaceMatch
} from './places';
import { flushIfReady, isLocalPreview, text, todayFor } from './sheetHelpers';

const READ_ONLY_WHY = 'Not saved. Make changes directly in the spreadsheet while the group is read-only.';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PLACES_TAB = TABS.places.name;
const QUADRANTS = ['NW', 'NE', 'SE', 'SW'] as const;
const PLAIN_THROUGH_DATE_RE = /^[A-Z][a-z]{2}, [A-Z][a-z]{2} \d{1,2}$/;

const DAY_INDEX: Record<UsualDay, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

type PlaceRow = typeof schema.place.$inferSelect;
type EventRow = typeof schema.event.$inferSelect;

export type PlaceTimeSheetRow = {
	rowNumber: number;
	rowKey: string;
	name: string;
	type: string;
	status: string;
	address: string;
	area: string;
	quadrant: string;
	notes: string;
	priority: boolean;
	priorityRaw: string;
	shown: boolean;
	shownRaw: string;
	days: string;
	weekdays: number[];
	eventDate: string | null;
	eventDateRaw: string;
	start: string | null;
	startRaw: string;
	end: string | null;
	endRaw: string;
	spotsPerShift: number | null;
	spotsRaw: string;
	displayShifts: boolean;
	displayShiftsRaw: string;
	displayedThrough: string;
	hasPendingTickWrite: boolean;
	isRemoved: boolean;
};

export type PlaceTimesScriptIssue = {
	label: string;
	reason: string;
};

export type PlaceTimesSnapshot = {
	hasStartEndColumns: boolean;
	hasSpotsColumn: boolean;
	hasDisplayShiftsColumn: boolean;
	hasDisplayedThroughColumn: boolean;
	hasStatusColumn: boolean;
	hasSendColumn: boolean;
	hasPriorityColumn: boolean;
	rows: PlaceTimeSheetRow[];
	hasDuplicateMatchRows: boolean;
	canEditTimes: boolean;
	cannotEditWhy: string | null;
	tickPending: boolean;
	scriptIssues: PlaceTimesScriptIssue[];
};

const cellStr = (v: unknown): string => (v === null || v === undefined ? '' : String(v).trim());

function checkboxExpect(raw: unknown): string {
	if (typeof raw === 'boolean') return raw ? 'TRUE' : 'FALSE';
	const s = cellStr(raw);
	if (!s) return '';
	const upper = s.toUpperCase();
	if (upper === 'TRUE' || upper === 'FALSE') return upper;
	return s;
}

function parseDateFromCell(cell: unknown): { iso: string | null; raw: string } {
	if (cell === null || cell === undefined || cell === '') return { iso: null, raw: '' };
	if (typeof cell === 'number') {
		const d = parseDate(cell);
		return d.ok ? { iso: d.iso, raw: d.iso } : { iso: null, raw: String(cell) };
	}
	const s = cellStr(cell);
	const iso = parseFullYearTextDate(s);
	return { iso, raw: iso ?? s };
}

function parseSpotsCell(raw: unknown): { spots: number | null; rawStr: string } {
	const s = cellStr(raw);
	if (!s) return { spots: null, rawStr: '' };
	if (/^\d+$/.test(s)) return { spots: Number(s), rawStr: s };
	return { spots: null, rawStr: s };
}

function isUntried(w: typeof schema.sheet_write.$inferSelect): boolean {
	return w.written_at === null && w.tries === 0 && w.next_try_at === null && w.held_at === null && w.given_up_at === null;
}

function isLocalPreviewActive(org: Pick<SaveContext['org'], 'workbook_id'>): boolean {
	return Boolean(import.meta.env.DEV && process.env.VHQ_DEV === 'newlook' && org.workbook_id === 'made-up-newlook');
}

function parseWardField(raw: string | null): { ok: true; area: string | null } | { ok: false; why: string } {
	if (!raw) return { ok: true, area: null };
	const m = /^(?:ward\s*)?([1-8])$/i.exec(raw.trim());
	if (m) return { ok: true, area: `Ward ${m[1]}` };
	const found = wardOf(raw);
	if (found) return { ok: true, area: found };
	return { ok: false, why: 'Not saved. Choose a ward from Ward 1 to Ward 8, or leave the ward blank.' };
}

function parseQuadrantField(raw: string | null): { ok: true; quadrant: string | null } | { ok: false; why: string } {
	if (!raw) return { ok: true, quadrant: null };
	const up = raw.trim().toUpperCase();
	if ((QUADRANTS as readonly string[]).includes(up)) return { ok: true, quadrant: up };
	return { ok: false, why: 'Not saved. Choose NW, NE, SE, SW, or leave the quadrant blank.' };
}

function rowLabelForIssue(row: PlaceTimeSheetRow, kind: 'place' | 'event'): string {
	const when =
		kind === 'event'
			? row.eventDate
				? shortDayWords(row.eventDate)
				: row.name
			: row.days || row.name;
	if (row.start && row.end) return `${when} (${shiftRangeWords(row.start, row.end)})`;
	return when;
}

function overlayTimeWrites(
	row: PlaceTimeSheetRow,
	writes: readonly (typeof schema.sheet_write.$inferSelect)[]
): void {
	for (const w of writes) {
		const c = w.cells as Cells;
		if ('Name' in c) row.name = cellStr(c.Name);
		if ('Type' in c) row.type = cellStr(c.Type);
		if (STATUS_HEADER in c) row.status = cellStr(c[STATUS_HEADER]);
		if ('Address' in c) row.address = cellStr(c.Address);
		if ('Area' in c) row.area = cellStr(c.Area);
		if ('Quadrant' in c) row.quadrant = cellStr(c.Quadrant);
		if ('Notes' in c) row.notes = cellStr(c.Notes);
		if (PRIORITY_HEADER in c) {
			row.priority = parseYes(c[PRIORITY_HEADER]) === true;
			row.priorityRaw = checkboxExpect(c[PRIORITY_HEADER]);
		}
		for (const alias of [SEND_HEADER, 'Ready for Shifts', 'Send volunteers']) {
			if (alias in c) {
				row.shown = parseYes(c[alias]) === true;
				row.shownRaw = checkboxExpect(c[alias]);
			}
		}
		if ('Days (locations)' in c) {
			row.days = cellStr(c['Days (locations)']);
			row.weekdays = readUsualDays(row.days).map((d) => DAY_INDEX[d]);
		}
		if ('Date (events)' in c) {
			const parsed = parseDateFromCell(c['Date (events)']);
			row.eventDate = parsed.iso;
			row.eventDateRaw = parsed.raw;
		}
		if (START_TIME_HEADER in c) {
			const raw = cellStr(c[START_TIME_HEADER]);
			row.start = clockOf(raw);
			row.startRaw = raw;
		}
		if (END_TIME_HEADER in c) {
			const raw = cellStr(c[END_TIME_HEADER]);
			row.end = clockOf(raw);
			row.endRaw = raw;
		}
		if (SPOTS_PER_SHIFT_HEADER in c) {
			const sp = parseSpotsCell(c[SPOTS_PER_SHIFT_HEADER]);
			row.spotsPerShift = sp.spots;
			row.spotsRaw = sp.rawStr;
		}
		for (const alias of [DISPLAY_SHIFTS_HEADER, 'Create Shifts']) {
			if (alias in c) {
				row.displayShifts = parseYes(c[alias]) === true;
				row.displayShiftsRaw = checkboxExpect(c[alias]);
				if (row.displayShifts) row.hasPendingTickWrite = true;
			}
		}
	}
	row.isRemoved = row.spotsPerShift === 0 && !row.shown;
}

/** `addsWords` with the group's own last day. */
async function addsTail(t: Db, org: SaveContext['org'], now: Date, name: string, lines: readonly ShiftLine[]): Promise<string> {
	return addsWords(name, todayFor(org, now), lines, (await groupSettings(t, org)).deadline);
}

/**
 * Reads every workbook `Places` row for one location, including its days/date,
 * Start/End time, Spots per shift, Info is in Order, Display Shifts tick state,
 * and Shifts displayed through status message.
 */
export async function readPlaceTimeState(
	t: Db,
	org: SaveContext['org'],
	target: { kind: 'place'; row: PlaceRow } | { kind: 'event'; row: EventRow }
): Promise<PlaceTimesSnapshot> {
	const scoped = forOrg(t, org.id);
	const targetName = target.kind === 'place' ? target.row.name : (target.row.event ?? '').trim();
	const recordKey = target.row.source_key;
	const local = isLocalPreview(org);
	const synced = writesWorkbook(org.mode);

	const latest = await latestGoodRun(t, org.id);
	const cols = latest?.columns?.[PLACES_TAB];
	const hasStartEndColumns =
		local ||
		Boolean(
			cols &&
				columnOf(cols, START_TIME_HEADER, PLACES_TAB) !== undefined &&
				columnOf(cols, END_TIME_HEADER, PLACES_TAB) !== undefined
		);
	const hasSpotsColumn = local || Boolean(cols && columnOf(cols, SPOTS_PER_SHIFT_HEADER, PLACES_TAB) !== undefined);
	const hasDisplayShiftsColumn =
		local || Boolean(cols && columnOf(cols, DISPLAY_SHIFTS_HEADER, PLACES_TAB) !== undefined);
	const hasDisplayedThroughColumn =
		local || Boolean(cols && columnOf(cols, DISPLAYED_THROUGH_HEADER, PLACES_TAB) !== undefined);
	const hasStatusColumn = local || Boolean(cols && columnOf(cols, STATUS_HEADER, PLACES_TAB) !== undefined);
	const hasSendColumn = local || Boolean(cols && columnOf(cols, SEND_HEADER, PLACES_TAB) !== undefined);
	const hasPriorityColumn = local || Boolean(cols && columnOf(cols, PRIORITY_HEADER, PLACES_TAB) !== undefined);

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

	const rows: PlaceTimeSheetRow[] = [];

	if (latest && cols) {
		const nameCol = columnOf(cols, 'Name', PLACES_TAB);
		if (nameCol !== undefined) {
			const typeCol = columnOf(cols, 'Type', PLACES_TAB);
			const statusCol = columnOf(cols, STATUS_HEADER, PLACES_TAB);
			const addrCol = columnOf(cols, 'Address', PLACES_TAB);
			const areaCol = columnOf(cols, 'Area', PLACES_TAB);
			const quadCol = columnOf(cols, 'Quadrant', PLACES_TAB);
			const notesCol = columnOf(cols, 'Notes', PLACES_TAB);
			const priCol = columnOf(cols, PRIORITY_HEADER, PLACES_TAB);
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
				const rowName = cellStr(r.cells[nameCol]);
				if (!rowName || norm(rowName) !== norm(targetName)) continue;
				const rawDays = daysCol !== undefined ? cellStr(r.cells[daysCol]) : '';
				const rawDate = dateCol !== undefined ? parseDateFromCell(r.cells[dateCol]) : { iso: null, raw: '' };
				const rawStartCell = startCol !== undefined ? (r.cells[startCol] as Cell | undefined) : undefined;
				const rawEndCell = endCol !== undefined ? (r.cells[endCol] as Cell | undefined) : undefined;
				const sp = spotsCol !== undefined ? parseSpotsCell(r.cells[spotsCol]) : { spots: null, rawStr: '' };
				const fillBool = fillCol !== undefined ? parseYes(r.cells[fillCol]) === true : false;
				const shownBool = sendCol !== undefined ? parseYes(r.cells[sendCol]) === true : true;

				const base: PlaceTimeSheetRow = {
					rowNumber: r.row_number,
					rowKey: `places:row:${r.row_number}`,
					name: rowName,
					type: typeCol !== undefined ? cellStr(r.cells[typeCol]) : target.kind === 'event' ? 'Event' : 'Location',
					status: statusCol !== undefined ? cellStr(r.cells[statusCol]) : '',
					address: addrCol !== undefined ? cellStr(r.cells[addrCol]) : '',
					area: areaCol !== undefined ? cellStr(r.cells[areaCol]) : '',
					quadrant: quadCol !== undefined ? cellStr(r.cells[quadCol]) : '',
					notes: notesCol !== undefined ? cellStr(r.cells[notesCol]) : '',
					priority: priCol !== undefined ? parseYes(r.cells[priCol]) === true : false,
					priorityRaw: priCol !== undefined ? checkboxExpect(r.cells[priCol]) : '',
					shown: shownBool,
					shownRaw: sendCol !== undefined ? checkboxExpect(r.cells[sendCol]) : '',
					days: rawDays,
					weekdays: readUsualDays(rawDays).map((d) => DAY_INDEX[d]),
					eventDate: rawDate.iso,
					eventDateRaw: rawDate.raw,
					start: clockOf(rawStartCell),
					startRaw: cellStr(rawStartCell),
					end: clockOf(rawEndCell),
					endRaw: cellStr(rawEndCell),
					spotsPerShift: sp.spots,
					spotsRaw: sp.rawStr,
					displayShifts: fillBool,
					displayShiftsRaw: fillCol !== undefined ? checkboxExpect(r.cells[fillCol]) : '',
					displayedThrough: throughCol !== undefined ? cellStr(r.cells[throughCol]) : '',
					hasPendingTickWrite: false,
					isRemoved: sp.spots === 0 && !shownBool
				};
				rows.push(base);
			}
		}
	}

	// Replay active writes in creation order by content match: appends add rows not yet in `latest`,
	// updates overlay onto the row matching `w.expect`.
	let synthRowNum = rows.length > 0 ? Math.max(...rows.map((r) => r.rowNumber)) + 1 : 2;
	for (const w of activeWrites) {
		const c = w.cells as Cells;
		if (w.kind === 'append') {
			const belongs =
				w.record_key === recordKey || (Boolean(c.Name) && norm(c.Name) === norm(targetName));
			if (!belongs) continue;
			const afterMatch = postWritePlaceMatch(w);
			if (rows.some((r) => matchesPlaceRow(r, afterMatch))) continue;
			const synth: PlaceTimeSheetRow = {
				rowNumber: synthRowNum++,
				rowKey: w.sheet_id,
				name: c.Name ?? targetName,
				type: c.Type ?? (target.kind === 'event' ? 'Event' : 'Location'),
				status: 'Active',
				address: target.row.address ?? '',
				area: target.row.area ?? '',
				quadrant: target.kind === 'place' ? (target.row.quadrant ?? '') : '',
				notes: target.kind === 'event' ? (target.row.notes ?? '') : '',
				priority: Boolean(target.row.priority),
				priorityRaw: target.row.priority ? 'TRUE' : 'FALSE',
				shown: target.kind === 'place' ? target.row.send_volunteers : target.row.bookable,
				shownRaw: (target.kind === 'place' ? target.row.send_volunteers : target.row.bookable) ? 'TRUE' : 'FALSE',
				days: '',
				weekdays: [],
				eventDate: null,
				eventDateRaw: '',
				start: null,
				startRaw: '',
				end: null,
				endRaw: '',
				spotsPerShift: null,
				spotsRaw: '',
				displayShifts: false,
				displayShiftsRaw: 'FALSE',
				displayedThrough: '',
				hasPendingTickWrite: false,
				isRemoved: false
			};
			overlayTimeWrites(synth, [w]);
			rows.push(synth);
		} else if (w.kind === 'update' && w.expect) {
			const matched = rows.filter((r) => matchesPlaceRow(r, w.expect));
			if (matched.length === 1) {
				overlayTimeWrites(matched[0], [w]);
				matched[0].rowKey = w.sheet_id;
			}
		}
	}

	rows.sort((a, b) => a.rowNumber - b.rowNumber);

	const hasDuplicateMatchRows = hasDuplicatePlaceMatch(rows);

	let canEditTimes = canChange(org.mode);
	let cannotEditWhy: string | null = null;
	if (!canEditTimes) {
		cannotEditWhy = `Edit ${targetName}’s times directly on the Places tab of the spreadsheet while the group is read-only.`;
	} else if (synced && !local) {
		const missingCols: string[] = [];
		if (!hasStartEndColumns) missingCols.push('Start time and End time');
		if (!hasSpotsColumn) missingCols.push('Spots per shift');
		if (!hasDisplayShiftsColumn) missingCols.push('Display Shifts (in Shifts tab)');
		if (missingCols.length > 0) {
			canEditTimes = false;
			cannotEditWhy = `The Places tab of the spreadsheet is missing ${joinNames(missingCols)}, so edit ${targetName}’s times in the spreadsheet.`;
		}
	}

	const tickPending =
		synced &&
		!local &&
		rows.some((r) => r.displayShifts || r.hasPendingTickWrite);

	const scriptIssues: PlaceTimesScriptIssue[] = [];
	if (!local) {
		for (const row of rows) {
			if (row.isRemoved) continue;
			if (row.hasPendingTickWrite) continue;
			const through = row.displayedThrough.trim();
			if (!through || PLAIN_THROUGH_DATE_RE.test(through)) continue;
			scriptIssues.push({
				label: rowLabelForIssue(row, target.kind),
				reason: through
			});
		}
	}

	return {
		hasStartEndColumns,
		hasSpotsColumn,
		hasDisplayShiftsColumn,
		hasDisplayedThroughColumn,
		hasStatusColumn,
		hasSendColumn,
		hasPriorityColumn,
		rows,
		hasDuplicateMatchRows,
		canEditTimes,
		cannotEditWhy,
		tickPending,
		scriptIssues
	};
}

/**
 * Parses time lines from either indexed HTML form fields (`lineCount`, `days_0`,
 * `date_0`, `start_0`, `end_0`, `spots_0`, `rowId_0`, `remove_0`) or repeated
 * fields (`days`, `date`, `start`, `end`, `spots`, `rowId`).
 */
export function parseTimeLinesFromForm(
	form: FormData,
	mode: 'weekly' | 'once',
	opts: { skipBlank?: boolean } = {}
): TimeLineDraft[] {
	const countRaw = text(form.get('lineCount'));
	const drafts: TimeLineDraft[] = [];

	if (countRaw !== null && /^\d+$/.test(countRaw)) {
		const count = Math.min(40, Number(countRaw));
		for (let i = 0; i < count; i++) {
			const removeFlag = text(form.get(`remove_${i}`));
			if (removeFlag === '1' || removeFlag === 'true' || removeFlag === 'on') continue;
			const sheetId = text(form.get(`rowId_${i}`));
			const dayVals = form.getAll(`days_${i}`).map((v) => String(v));
			const weekdays = mode === 'weekly' ? parseWeekdays(dayVals) : [];
			const date = mode === 'once' ? (text(form.get(`date_${i}`)) ?? '') : '';
			const start = text(form.get(`start_${i}`)) ?? '';
			const end = text(form.get(`end_${i}`)) ?? '';
			const spots = text(form.get(`spots_${i}`)) ?? '';

			const isBlankLine =
				!start && !end && (mode === 'weekly' ? weekdays.length === 0 : !date);
			if (opts.skipBlank && isBlankLine) continue;

			drafts.push({ sheetId, weekdays, date, start, end, spots: spots || '2' });
		}
		return drafts;
	}

	const starts = form.getAll('start').map((v) => String(v).trim());
	const ends = form.getAll('end').map((v) => String(v).trim());
	const daysList = form.getAll('days').map((v) => String(v).trim());
	const dates = form.getAll('date').map((v) => String(v).trim());
	const spotsList = form.getAll('spots').map((v) => String(v).trim());
	const rowIds = form.getAll('rowId').map((v) => String(v).trim());
	const max = Math.max(starts.length, ends.length, daysList.length, dates.length, spotsList.length);

	for (let i = 0; i < max; i++) {
		const weekdays = mode === 'weekly' ? parseWeekdays(daysList[i] ?? '') : [];
		const date = mode === 'once' ? (dates[i] ?? '') : '';
		const start = starts[i] ?? '';
		const end = ends[i] ?? '';
		const spots = spotsList[i] ?? '';
		const sheetId = rowIds[i] || null;
		const isBlankLine = !start && !end && (mode === 'weekly' ? weekdays.length === 0 : !date);
		if (opts.skipBlank && isBlankLine) continue;
		drafts.push({ sheetId, weekdays, date, start, end, spots: spots || '2' });
	}
	return drafts;
}

async function loadEditableLocation(
	t: Db,
	orgId: string,
	key: string
): Promise<
	| { ok: true; kind: 'place'; row: PlaceRow; name: string }
	| { ok: true; kind: 'event'; row: EventRow; name: string }
	| { ok: false; why: string }
> {
	if (!key) return { ok: false, why: 'Not saved. Choose a location on the schedule.' };
	const scoped = forOrg(t, orgId);
	const [pl] = await scoped.select(schema.place, eq(schema.place.source_key, key));
	if (pl && !pl.archived) return { ok: true, kind: 'place', row: pl, name: pl.name };
	const [ev] = await scoped.select(schema.event, eq(schema.event.source_key, key));
	if (ev && !ev.archived && ev.event?.trim()) {
		return { ok: true, kind: 'event', row: ev, name: ev.event.trim() };
	}
	return { ok: false, why: 'Not saved. The location could not be found.' };
}

async function loadUpcomingBookedShifts(
	t: Db,
	org: SaveContext['org'],
	now: Date,
	kind: 'place' | 'event',
	key: string
): Promise<BookedShiftCheck[]> {
	const scoped = forOrg(t, org.id);
	const shifts = await scoped.select(
		schema.shift,
		kind === 'place' ? eq(schema.shift.place_key, key) : eq(schema.shift.event_key, key)
	);
	const upcoming = shifts
		.filter((s) => zonedInstant(s.date, s.start_time, org.time_zone) > now)
		.sort((a, b) => a.date.localeCompare(b.date) || a.start_time.localeCompare(b.start_time));
	if (upcoming.length === 0) return [];

	const bookings = (
		await scoped.select(
			schema.booking,
			inArray(
				schema.booking.shift_key,
				upcoming.map((s) => s.source_key)
			)
		)
	).filter((b) => HOLDS_SPOT.includes(b.state) && b.attendance !== 'no-show');
	if (bookings.length === 0) return [];

	const people = await scoped.select(
		schema.person,
		inArray(
			schema.person.source_key,
			[...new Set(bookings.map((b) => b.person_key))]
		)
	);
	const nameByKey = new Map(people.map((p) => [p.source_key, p.name?.trim() || 'Volunteer']));
	const byShift = new Map<string, string[]>();
	for (const b of bookings) {
		const list = byShift.get(b.shift_key) ?? [];
		const nm = nameByKey.get(b.person_key) ?? 'Volunteer';
		if (!list.includes(nm)) list.push(nm);
		byShift.set(b.shift_key, list);
	}

	const out: BookedShiftCheck[] = [];
	for (const sh of upcoming) {
		const volunteers = (byShift.get(sh.source_key) ?? []).sort();
		if (volunteers.length === 0) continue;
		const end = shiftEnd(sh.start_time, sh.end_time);
		out.push({
			shiftKey: sh.source_key,
			date: sh.date,
			dateWords: shortDayWords(sh.date),
			weekday: weekday(sh.date),
			start: sh.start_time,
			end,
			timeWords: shiftRangeWords(sh.start_time, end),
			volunteers
		});
	}
	return out;
}

function summarizeLine(mode: 'weekly' | 'once', line: ValidTimeLine): string {
	const when =
		mode === 'once' && line.date
			? shortDayWords(line.date)
			: line.weekdays.length === 7
				? 'every day'
				: joinNames(line.weekdays.map((wd) => WEEKDAY_FULL[wd - 1]));
	return `${when}, ${formatMinutesRange(line.startMin, line.endMin)}, ${plural(line.spots, 'spot', 'spots')} per shift`;
}

function displacedSentence(displaced: readonly BookedShiftCheck[]): string {
	if (displaced.length === 0) return '';
	const parts = displaced.map(
		(sh) =>
			`${joinNames(sh.volunteers)} on ${sh.dateWords}, ${sh.timeWords} ${sh.volunteers.length === 1 ? 'stays' : 'stay'} booked`
	);
	return ` ${parts.join('; ')}.`;
}

/**
 * Matches desired active time lines onto existing `Places` rows:
 *   - Keeps matched row IDs where possible so unchanged rows stay in place.
 *   - Guarantees the earliest existing row stays active whenever >= 1 active
 *     line exists, so `parsePlaces` (which reads the first row) never marks an
 *     active location off the schedule.
 *   - Reuses dormant removed rows before appending new rows.
 */
function assignLinesToExistingRows(
	existing: readonly PlaceTimeSheetRow[],
	desired: readonly ValidTimeLine[]
): {
	assigned: { row: PlaceTimeSheetRow; line: ValidTimeLine }[];
	toAppend: ValidTimeLine[];
	toRemove: PlaceTimeSheetRow[];
} {
	const assignedByRow = new Map<PlaceTimeSheetRow, ValidTimeLine>();
	const unmatchedLines: ValidTimeLine[] = [];
	const byKey = new Map<string, PlaceTimeSheetRow>();
	for (const r of existing) {
		byKey.set(r.rowKey, r);
		byKey.set(placeRowContentKey(r), r);
	}

	for (const line of desired) {
		const found = line.sheetId ? byKey.get(line.sheetId) : undefined;
		if (found && !assignedByRow.has(found)) {
			assignedByRow.set(found, line);
		} else {
			unmatchedLines.push(line);
		}
	}

	const freeRows = existing.filter((r) => !assignedByRow.has(r));
	// Prefer active free rows first, then dormant rows, in sheet order.
	const freeOrdered = [
		...freeRows.filter((r) => !r.isRemoved),
		...freeRows.filter((r) => r.isRemoved)
	];
	const toAppend: ValidTimeLine[] = [];
	for (const line of unmatchedLines) {
		const slot = freeOrdered.shift();
		if (slot) assignedByRow.set(slot, line);
		else toAppend.push(line);
	}

	// Keep row 0 (earliest sheet row) active whenever at least one desired line exists.
	if (existing.length > 0 && desired.length > 0 && !assignedByRow.has(existing[0])) {
		const donorRow = existing.slice(1).find((r) => assignedByRow.has(r));
		if (donorRow) {
			const movedLine = assignedByRow.get(donorRow)!;
			assignedByRow.delete(donorRow);
			assignedByRow.set(existing[0], movedLine);
		}
	}

	const assigned: { row: PlaceTimeSheetRow; line: ValidTimeLine }[] = [];
	const toRemove: PlaceTimeSheetRow[] = [];
	for (const row of existing) {
		const line = assignedByRow.get(row);
		if (line) assigned.push({ row, line });
		else if (!row.isRemoved) toRemove.push(row);
	}
	return { assigned, toAppend, toRemove };
}

function sameLineAsRow(mode: 'weekly' | 'once', row: PlaceTimeSheetRow, line: ValidTimeLine, wantShown: boolean): boolean {
	if (row.shown !== wantShown) return false;
	if (row.spotsPerShift !== line.spots) return false;
	if (row.start !== line.start || row.end !== line.end) return false;
	if (mode === 'weekly') {
		return row.weekdays.length === line.weekdays.length && row.weekdays.every((w, i) => w === line.weekdays[i]);
	}
	return row.eventDate === line.date;
}

export async function runPlaceTimes({ db, org, by, now }: SaveContext, form: FormData, writer?: Writer): Promise<Saved> {
	if (!canChange(org.mode)) return { ok: false, why: READ_ONLY_WHY };

	const key = text(form.get('place')) ?? '';
	let queued = false;
	let batchForHold = '';
	let nameForHold = '';

	const result = await inGroup(db, org.id, async (t): Promise<Saved> => {
		const loaded = await loadEditableLocation(t, org.id, key);
		if (!loaded.ok) return loaded;

		const { name, kind } = loaded;
		nameForHold = name;
		const mode: 'weekly' | 'once' = kind === 'event' ? 'once' : 'weekly';
		const synced = writesWorkbook(org.mode);
		const local = isLocalPreviewActive(org);
		const snap = await readPlaceTimeState(t, org, loaded);

		if (synced && !local && !snap.canEditTimes) {
			return {
				ok: false,
				why: `Not saved. ${snap.cannotEditWhy ?? `Edit ${name}’s times on the Places tab of the spreadsheet.`}`
			};
		}
		if (synced && !local && snap.hasDuplicateMatchRows) {
			return { ok: false, why: `Not saved. Two rows on the Places tab say the same for ${name}.` };
		}

		const drafts = parseTimeLinesFromForm(form, mode);
		const validated = validateTimeLines(mode, drafts, name, { allowEmpty: true });
		if (!validated.ok) return validated;
		const lines = validated.lines;

		const shown = kind === 'place' ? loaded.row.send_volunteers : loaded.row.bookable;
		const upcomingBooked = await loadUpcomingBookedShifts(t, org, now, kind, key);
		const displaced = displacedBookedShifts(mode, drafts, upcomingBooked);

		const scoped = forOrg(t, org.id);
		const batch = newBatch();
		batchForHold = batch;
		const changeWords =
			lines.length === 0
				? `Removed all ${mode === 'once' ? 'one-off' : 'weekly'} times for ${name}.`
				: `Updated ${mode === 'once' ? 'date and times' : 'weekly times'} for ${name}.`;
		let primaryChange: string | undefined;
		const rememberChange = (id: string | null | undefined) => {
			if (!primaryChange && id) primaryChange = id;
		};

		// Update app records (`shift_rule` + `place.days` for recurring, `event` fields for one-off).
		if (kind === 'place') {
			const existingRules = await scoped.select(schema.shift_rule, eq(schema.shift_rule.place_key, key));
			for (const r of existingRules) {
				rememberChange(await deleteTracked(t, org.id, { by, batch, words: changeWords }, 'shift_rule', r.id));
			}
			for (const line of lines) {
				for (const wd of line.weekdays) {
					const made = await insertTracked(t, org.id, { by, batch, words: changeWords }, 'shift_rule', {
						place_key: key,
						weekday: wd,
						start_time: line.start,
						end_time: line.end,
						spots: line.spots
					});
					rememberChange(made.change);
				}
			}
			const combinedDays = weekdaysToCell(lines.flatMap((l) => l.weekdays)) || null;
			if ((loaded.row.days ?? null) !== combinedDays || !primaryChange) {
				const upd = await updateTracked(t, org.id, { by, batch, words: changeWords }, 'place', key, {
					days: combinedDays
				});
				rememberChange(upd?.change);
			}
		} else {
			const first = lines[0] ?? null;
			const upd = await updateTracked(t, org.id, { by, batch, words: changeWords }, 'event', key, {
				date: first?.date ?? loaded.row.date,
				start_time: first?.start ?? null,
				end_time: first?.end ?? null
			});
			rememberChange(upd?.change);
		}

		// Queue spreadsheet writes for synced groups (outside local preview, or recorded cleanly).
		let changedSheetRows = 0;
		let removedSheetRows = 0;
		let appendedSheetRows = 0;

		if (synced && !local) {
			const [freshLoc] =
				kind === 'place'
					? await scoped.select(schema.place, eq(schema.place.source_key, key))
					: await scoped.select(schema.event, eq(schema.event.source_key, key));
			const recordSnapshot = { ...(freshLoc ?? loaded.row), _place_times_batch: batch };

			const plan = assignLinesToExistingRows(snap.rows, lines);
			const activeAfterMatches = plan.assigned.map(({ row, line }) => ({
				name: row.name,
				type: row.type,
				days: mode === 'weekly' ? weekdaysToCell(line.weekdays) : '',
				eventDateRaw: mode === 'once' ? (line.date ?? '') : '',
				startRaw: clockCell(line.start),
				endRaw: clockCell(line.end)
			}));

			// 1. Deactivate removed rows FIRST (no tick: spotsSettlePlaces_ clears their open shifts
			//    and showPlace skips rows with Info is in Order FALSE + Spots per shift 0).
			//    If an active row is taking this row's days/date and times, clear Days/Date on the
			//    deactivated row so two rows on Places never share the same content-match cells.
			for (const row of plan.toRemove) {
				const cells: Cells = {
					[SEND_HEADER]: 'FALSE',
					[SPOTS_PER_SHIFT_HEADER]: '0'
				};
				if (activeAfterMatches.some((m) => matchesPlaceRow(row, placeRowMatch(m)))) {
					if (mode === 'weekly') cells['Days (locations)'] = '';
					else cells['Date (events)'] = '';
				}
				const expect: Cells = {
					...placeRowMatch(row),
					[SEND_HEADER]: row.shownRaw,
					[SPOTS_PER_SHIFT_HEADER]: row.spotsRaw
				};
				await queueWrite(t, org.id, {
					tab: PLACES_TAB,
					sheetId: row.rowKey,
					kind: 'update',
					cells,
					expect,
					recordKey: key,
					about: `${name}: removed times`,
					record: recordSnapshot
				});
				removedSheetRows += 1;
				queued = true;
			}

			// 2. Update existing active rows (RAW days/times land before USER_ENTERED spots/date/Info/Display Shifts).
			for (const { row, line } of plan.assigned) {
				if (sameLineAsRow(mode, row, line, shown)) continue;

				const cells: Cells = {};
				const expect: Cells = placeRowMatch(row);

				if (mode === 'weekly') {
					const wantDays = weekdaysToCell(line.weekdays);
					if (row.days !== wantDays) {
						cells['Days (locations)'] = wantDays;
					}
				} else if (line.date) {
					const wantDate = dateCell(line.date);
					if (row.eventDate !== line.date) {
						cells['Date (events)'] = wantDate;
					}
				}

				const wantStart = clockCell(line.start);
				if (row.start !== line.start || !same(row.startRaw, wantStart)) {
					cells[START_TIME_HEADER] = wantStart;
				}
				const wantEnd = clockCell(line.end);
				if (row.end !== line.end || !same(row.endRaw, wantEnd)) {
					cells[END_TIME_HEADER] = wantEnd;
				}
				const wantSpots = String(line.spots);
				if (row.spotsPerShift !== line.spots) {
					cells[SPOTS_PER_SHIFT_HEADER] = wantSpots;
					expect[SPOTS_PER_SHIFT_HEADER] = row.spotsRaw;
				}
				const wantShownStr = shown ? 'TRUE' : 'FALSE';
				if (row.shown !== shown) {
					cells[SEND_HEADER] = wantShownStr;
					expect[SEND_HEADER] = row.shownRaw;
				}
				if (shown) {
					cells[DISPLAY_SHIFTS_HEADER] = 'TRUE';
				}

				await queueWrite(t, org.id, {
					tab: PLACES_TAB,
					sheetId: row.rowKey,
					kind: 'update',
					cells,
					expect,
					recordKey: key,
					about: `${name}: weekly times`,
					record: recordSnapshot
				});
				changedSheetRows += 1;
				queued = true;
			}

			// 3. Append any extra new rows (RAW cells land first; USER_ENTERED date/spots/Info/Display Shifts land together second).
			const templateRow = snap.rows[0] ?? null;
			const notesAgree =
				snap.rows.length <= 1 || snap.rows.every((r) => r.notes.trim() === snap.rows[0].notes.trim());
			for (const line of plan.toAppend) {
				const newId = newSheetId();
				const cells: Cells = {
					Name: name,
					Type: kind === 'event' ? 'Event' : 'Location'
				};
				if (snap.hasStatusColumn) cells[STATUS_HEADER] = 'Active';
				const area = templateRow?.area || loaded.row.area || '';
				if (area) cells.Area = area;
				const quadrant = kind === 'place' ? templateRow?.quadrant || loaded.row.quadrant || '' : '';
				if (quadrant) cells.Quadrant = quadrant;
				const address = templateRow?.address || loaded.row.address || '';
				if (address) cells.Address = address;
				const notes = notesAgree ? templateRow?.notes || (kind === 'event' ? loaded.row.notes || '' : '') : '';
				if (notes) cells.Notes = notes;
				if (snap.hasPriorityColumn) cells[PRIORITY_HEADER] = loaded.row.priority ? 'TRUE' : 'FALSE';
				if (mode === 'weekly') {
					cells['Days (locations)'] = weekdaysToCell(line.weekdays);
				} else if (line.date) {
					cells['Date (events)'] = dateCell(line.date);
				}
				cells[START_TIME_HEADER] = clockCell(line.start);
				cells[END_TIME_HEADER] = clockCell(line.end);
				cells[SPOTS_PER_SHIFT_HEADER] = String(line.spots);
				if (snap.hasSendColumn) cells[SEND_HEADER] = shown ? 'TRUE' : 'FALSE';
				if (shown) cells[DISPLAY_SHIFTS_HEADER] = 'TRUE';

				await queueWrite(t, org.id, {
					tab: PLACES_TAB,
					sheetId: newId,
					kind: 'append',
					cells,
					recordKey: key,
					about: `${name}: additional times`,
					record: recordSnapshot
				});
				appendedSheetRows += 1;
				queued = true;
			}

			if (changedSheetRows === 0 && removedSheetRows === 0 && appendedSheetRows === 0) {
				return { ok: true, words: `No time changes to save for ${name}.` };
			}
		}

		// Local preview ONLY (`VHQ_DEV === 'newlook'` in dev): materialize made-up shifts at once.
		// Vite strips this entire dynamic import in production and Sandbox builds.
		let previewCounts: { added: number; updated: number; removed: number } | null = null;
		if (import.meta.env.DEV && process.env.VHQ_DEV === 'newlook' && org.workbook_id === 'made-up-newlook') {
			const { materializePreviewShifts } = await import('./previewShifts');
			previewCounts = await materializePreviewShifts(t, org, by, batch, todayFor(org, now), {
				kind,
				key,
				name,
				shown,
				lines
			});
		}

		const summary =
			lines.length === 0
				? `Removed all ${mode === 'once' ? 'one-off' : 'weekly'} times for ${name}.`
				: `Saved ${mode === 'once' ? 'date and times' : 'weekly times'} for ${name} (${lines.map((l) => summarizeLine(mode, l)).join('; ')}).`;

		let tail: string;
		if (previewCounts !== null) {
			const parts: string[] = [];
			if (previewCounts.added > 0) parts.push(`added ${plural(previewCounts.added, 'shift', 'shifts')}`);
			if (previewCounts.updated > 0) parts.push(`updated ${plural(previewCounts.updated, 'shift', 'shifts')}`);
			if (previewCounts.removed > 0) parts.push(`removed ${plural(previewCounts.removed, 'open shift', 'open shifts')}`);
			tail =
				parts.length > 0
					? ` In the preview, ${parts.join(', ')}.`
					: !shown
						? ` ${name} is off the schedule, so no open shifts were added.`
						: ' Upcoming preview shifts already match.';
		} else if (!shown) {
			tail = ` ${name} is off the schedule, so the spreadsheet adds shifts once you put ${name} back on the schedule.`;
		} else if (lines.length === 0) {
			tail = ' The spreadsheet takes open shifts off within about five minutes.';
		} else {
			tail = await addsTail(t, org, now, name, lines);
		}

		return {
			ok: true,
			words: `${summary}${tail}${displacedSentence(displaced)}`,
			change: primaryChange
		};
	});

	if (result.ok && queued) {
		const held = await flushAndCheckPlaceHold(db, org, now, batchForHold, nameForHold, result.change, by, writer);
		if (held) return held;
	}
	return result;
}

const placeTimes: SaveRun = (at, form) => runPlaceTimes(at, form);

/**
 * Extended `addPlace`: adds a recurring or one-off location with optional times
 * (zero, one, or several sets of times; each appended row is told apart by its
 * content and times on retry).
 */
const addPlaceWithTimes: SaveRun = async ({ db, org, by, now }, form): Promise<Saved> => {
	if (!canChange(org.mode)) return { ok: false, why: READ_ONLY_WHY };

	const name = text(form.get('name'));
	if (!name) return { ok: false, why: 'Not saved. Enter a location name.' };

	const address = text(form.get('address'));
	const wardParsed = parseWardField(text(form.get('ward')));
	if (!wardParsed.ok) return wardParsed;
	const quadParsed = parseQuadrantField(text(form.get('quadrant')));
	if (!quadParsed.ok) return quadParsed;
	const notes = text(form.get('notes'));

	const rawKind = (text(form.get('kind')) ?? 'recurring').toLowerCase();
	const isOneOff = rawKind === 'once' || rawKind === 'oneoff' || rawKind === 'event';
	const mode: 'weekly' | 'once' = isOneOff ? 'once' : 'weekly';

	const drafts = parseTimeLinesFromForm(form, mode, { skipBlank: true });
	let lines: ValidTimeLine[] = [];
	if (drafts.length > 0) {
		const validated = validateTimeLines(mode, drafts, name);
		if (!validated.ok) return validated;
		lines = validated.lines;
	} else if (isOneOff) {
		return { ok: false, why: `Not saved. Choose a date and times for ${name}.` };
	}

	let addedBatch = '';
	let addedName = '';
	let queued = false;
	const result = await inGroup(db, org.id, async (t): Promise<Saved> => {
		const scoped = forOrg(t, org.id);
		const [places, events] = await Promise.all([
			scoped.select(schema.place),
			scoped.select(schema.event)
		]);

		const targetNorm = norm(name);
		const clashPlace = places.find((p) => !p.archived && norm(p.name) === targetNorm);
		if (clashPlace) {
			return { ok: false, why: `Not saved. ${clashPlace.name} is already on the schedule.` };
		}
		const clashEvent = events.find((e) => !e.archived && e.event && norm(e.event) === targetNorm);
		if (clashEvent) {
			return { ok: false, why: `Not saved. ${clashEvent.event} is already on the schedule.` };
		}

		const synced = writesWorkbook(org.mode);
		const local = isLocalPreviewActive(org);
		const latest = synced ? await latestGoodRun(t, org.id) : null;
		const cols = latest?.columns?.[PLACES_TAB];
		const hasStatusColumn = local || Boolean(cols && columnOf(cols, STATUS_HEADER, PLACES_TAB) !== undefined);
		const hasSendColumn = local || !cols || columnOf(cols, SEND_HEADER, PLACES_TAB) !== undefined;
		const hasStartEndColumns =
			local ||
			!cols ||
			(columnOf(cols, START_TIME_HEADER, PLACES_TAB) !== undefined &&
				columnOf(cols, END_TIME_HEADER, PLACES_TAB) !== undefined);
		const hasSpotsColumn = local || !cols || columnOf(cols, SPOTS_PER_SHIFT_HEADER, PLACES_TAB) !== undefined;
		const hasDisplayShiftsColumn =
			local || !cols || columnOf(cols, DISPLAY_SHIFTS_HEADER, PLACES_TAB) !== undefined;

		if (synced && !local && lines.length > 0 && (!hasStartEndColumns || !hasSpotsColumn || !hasDisplayShiftsColumn)) {
			const missingCols: string[] = [];
			if (!hasStartEndColumns) missingCols.push('Start time and End time');
			if (!hasSpotsColumn) missingCols.push('Spots per shift');
			if (!hasDisplayShiftsColumn) missingCols.push('Display Shifts (in Shifts tab)');
			return {
				ok: false,
				why: `Not saved. The Places tab of the spreadsheet is missing ${joinNames(missingCols)}, so add ${name} without times or enter times in the spreadsheet.`
			};
		}

		const batch = newBatch();
		const words = `Added ${name}.`;
		let key: string;
		let primaryChange: string;
		let insertedRow: Record<string, unknown>;
		const firstSheetId = synced ? newSheetId() : null;

		if (isOneOff) {
			const first = lines[0];
			const usedKeys = new Set(events.map((e) => e.source_key));
			const baseKey = eventKey(first.date!, name);
			key = baseKey;
			for (let n = 2; usedKeys.has(key); n++) key = `${baseKey}#${n}`;
			const { row, change } = await insertTracked(t, org.id, { by, batch, words }, 'event', {
				source_key: key,
				source_row: 0,
				sheet_id: null,
				date: first.date!,
				event: name,
				address: address ?? null,
				area: wardParsed.area,
				start_time: first.start,
				end_time: first.end,
				notes: notes ?? null,
				bookable: true,
				private: false,
				priority: false,
				archived: false
			});
			insertedRow = row;
			primaryChange = change;
		} else {
			const usedKeys = new Set(places.map((p) => p.source_key));
			const baseKey = placeKey(name);
			key = baseKey;
			for (let n = 2; usedKeys.has(key); n++) key = `${baseKey}#${n}`;
			const combinedDays = lines.length > 0 ? weekdaysToCell(lines.flatMap((l) => l.weekdays)) || null : null;
			const { row, change } = await insertTracked(t, org.id, { by, batch, words }, 'place', {
				source_key: key,
				source_row: 0,
				sheet_id: null,
				name,
				address: address ?? null,
				area: wardParsed.area,
				quadrant: quadParsed.quadrant,
				days: combinedDays,
				send_volunteers: true,
				priority: false,
				archived: false
			});
			insertedRow = row;
			primaryChange = change;

			for (const line of lines) {
				for (const wd of line.weekdays) {
					await insertTracked(t, org.id, { by, batch, words }, 'shift_rule', {
						place_key: key,
						weekday: wd,
						start_time: line.start,
						end_time: line.end,
						spots: line.spots
					});
				}
			}
		}

		addedBatch = batch;
		addedName = name;
		const batchTag = lines.length > 0 ? { _place_times_batch: batch, _place_batch: batch } : { _place_batch: batch };

		if (synced && !local && firstSheetId) {
			const rowsToQueue = lines.length > 0 ? lines : [null];
			for (let i = 0; i < rowsToQueue.length; i++) {
				const line = rowsToQueue[i];
				const sheetId = i === 0 ? firstSheetId : newSheetId();
				const cells: Cells = {
					Name: name,
					Type: isOneOff ? 'Event' : 'Location'
				};
				if (hasStatusColumn) cells[STATUS_HEADER] = 'Active';
				if (wardParsed.area) cells.Area = wardParsed.area;
				if (!isOneOff && quadParsed.quadrant) cells.Quadrant = quadParsed.quadrant;
				if (address) cells.Address = address;
				if (notes) cells.Notes = notes;
				if (line) {
					if (isOneOff && line.date) cells['Date (events)'] = dateCell(line.date);
					else cells['Days (locations)'] = weekdaysToCell(line.weekdays);
					cells[START_TIME_HEADER] = clockCell(line.start);
					cells[END_TIME_HEADER] = clockCell(line.end);
					cells[SPOTS_PER_SHIFT_HEADER] = String(line.spots);
				}
				if (hasSendColumn) cells[SEND_HEADER] = 'TRUE';
				if (line && hasDisplayShiftsColumn) cells[DISPLAY_SHIFTS_HEADER] = 'TRUE';

				await queueWrite(t, org.id, {
					tab: PLACES_TAB,
					sheetId,
					kind: 'append',
					cells,
					recordKey: key,
					about: `New location: ${name}`,
					record: { ...insertedRow, ...batchTag }
				});
				queued = true;
			}
		}

		// Local preview ONLY (`VHQ_DEV === 'newlook'` in dev): materialize made-up shifts at once.
		let previewAdded = 0;
		if (lines.length > 0 && import.meta.env.DEV && process.env.VHQ_DEV === 'newlook' && org.workbook_id === 'made-up-newlook') {
			const { materializePreviewShifts } = await import('./previewShifts');
			const made = await materializePreviewShifts(t, org, by, batch, todayFor(org, now), {
				kind: isOneOff ? 'event' : 'place',
				key,
				name,
				shown: true,
				lines
			});
			previewAdded = made.added;
		}

		if (lines.length === 0) {
			return { ok: true, words: `Saved. Added ${name}.`, change: primaryChange };
		}
		const lineWords = lines.map((l) => summarizeLine(mode, l)).join('; ');
		const tail = local
			? previewAdded > 0
				? ` Added ${plural(previewAdded, 'shift', 'shifts')} in the preview.`
				: ''
			: await addsTail(t, org, now, name, lines);
		return {
			ok: true,
			words: `Saved. Added ${name} (${lineWords}).${tail}`,
			change: primaryChange
		};
	});

	if (result.ok && queued) {
		await flushIfReady(db, org, now);
		// Once a row has gone to Places, Undo can only refuse, so no Undo is offered.
		const sent = (await forOrg(db, org.id).select(schema.sheet_write, eq(schema.sheet_write.tab, PLACES_TAB))).some(
			(w) =>
				w.kind === 'append' &&
				(w.record as Record<string, unknown> | null)?._place_batch === addedBatch &&
				(w.written_at !== null || w.tries > 0 || w.next_try_at !== null || w.held_at !== null || w.given_up_at !== null)
		);
		if (sent) {
			const { change: _none, ...rest } = result;
			return { ...rest, words: `${result.words} To undo, remove the row for ${addedName} on the Places tab.` };
		}
	}
	return result;
};

type PlannedTimesRestore = {
	sheetId: string;
	recordKey: string;
	cells: Cells;
	expect: Cells;
	about: string;
};

/**
 * Detects whether a `Places` script run likely happened after a write landed:
 * a good workbook read finished after `w.written_at`, and the read saw
 * `Display Shifts (in Shifts tab)` cleared back to FALSE (or blank) on a row
 * the app had ticked TRUE.
 */
async function scriptRanAfterWrites(
	t: Db,
	orgId: string,
	writes: readonly (typeof schema.sheet_write.$inferSelect)[]
): Promise<boolean> {
	const landed = writes.filter((w) => w.written_at !== null);
	if (landed.length === 0) return false;
	const latest = await latestGoodRun(t, orgId);
	if (!latest || !latest.finished_at) return false;
	const earliestWrite = Math.min(...landed.map((w) => w.written_at!.getTime()));
	if (latest.finished_at.getTime() < earliestWrite) return false;

	const cols = latest.columns?.[PLACES_TAB];
	if (!cols) return false;
	const nameCol = columnOf(cols, 'Name', PLACES_TAB);
	const typeCol = columnOf(cols, 'Type', PLACES_TAB);
	const daysCol = columnOf(cols, 'Days (locations)', PLACES_TAB);
	const dateCol = columnOf(cols, 'Date (events)', PLACES_TAB);
	const startCol = columnOf(cols, START_TIME_HEADER, PLACES_TAB);
	const endCol = columnOf(cols, END_TIME_HEADER, PLACES_TAB);
	const fillCol = columnOf(cols, DISPLAY_SHIFTS_HEADER, PLACES_TAB);
	const throughCol = columnOf(cols, DISPLAYED_THROUGH_HEADER, PLACES_TAB);
	if (nameCol === undefined) return false;

	const importRows = await forOrg(t, orgId).select(
		schema.import_row,
		and(eq(schema.import_row.run_id, latest.id), eq(schema.import_row.tab, PLACES_TAB))
	);
	const parsedRows = importRows.map((r) => ({
		raw: r,
		match: {
			name: cellStr(r.cells[nameCol]),
			type: typeCol !== undefined ? cellStr(r.cells[typeCol]) : '',
			days: daysCol !== undefined ? cellStr(r.cells[daysCol]) : '',
			eventDateRaw: dateCol !== undefined ? parseDateFromCell(r.cells[dateCol]).raw : '',
			startRaw: startCol !== undefined ? cellStr(r.cells[startCol]) : '',
			endRaw: endCol !== undefined ? cellStr(r.cells[endCol]) : ''
		}
	}));

	for (const w of landed) {
		const cells = w.cells as Cells;
		const wasTicked =
			parseYes(cells[DISPLAY_SHIFTS_HEADER]) === true || parseYes(cells['Create Shifts']) === true;
		const wasTurnedOff = parseYes(cells[SEND_HEADER]) === false;
		const afterMatch = postWritePlaceMatch({ kind: w.kind, cells, expect: w.expect });
		const found = parsedRows.filter((p) => matchesPlaceRow(p.match, afterMatch));
		if (found.length !== 1) continue;
		const row = found[0].raw;
		if (wasTicked && fillCol !== undefined && parseYes(row.cells[fillCol]) !== true) {
			return true;
		}
		if (wasTurnedOff && throughCol !== undefined && /^Taken off Shifts/i.test(cellStr(row.cells[throughCol]))) {
			return true;
		}
	}
	return false;
}

function currentTimeCell(row: PlaceTimeSheetRow, header: string): string {
	switch (header) {
		case 'Name':
			return row.name;
		case 'Type':
			return row.type;
		case 'Days (locations)':
			return row.days;
		case 'Date (events)':
			return row.eventDateRaw;
		case START_TIME_HEADER:
			return row.startRaw;
		case END_TIME_HEADER:
			return row.endRaw;
		case SPOTS_PER_SHIFT_HEADER:
			return row.spotsRaw;
		case SEND_HEADER:
		case 'Ready for Shifts':
		case 'Send volunteers':
			return row.shownRaw;
		case DISPLAY_SHIFTS_HEADER:
		case 'Create Shifts':
			return row.displayShiftsRaw;
		default:
			return '';
	}
}

const DATA_RESTORE_SKIP = new Set([DISPLAY_SHIFTS_HEADER, 'Create Shifts', DISPLAYED_THROUGH_HEADER]);

/** The fields a priority star or a hide changes on a location. */
const STAR_OR_HIDE = ['priority', 'send_volunteers', 'bookable'];

/**
 * Undoes a `placeTimes` (or `addPlace` with times) batch, restoring prior
 * `Places` cells and ticking `Display Shifts (in Shifts tab)` again. Delegates
 * every other batch to `fallbackUndo`.
 */
export async function undoPlaceTimes(
	at: SaveContext,
	changeId: string,
	fallbackUndo: SaveRun
): Promise<Saved> {
	const id = changeId.trim();
	if (!UUID_RE.test(id)) {
		const f = new FormData();
		f.set('change', changeId);
		return fallbackUndo(at, f);
	}

	const scoped = forOrg(at.db, at.org.id);
	const [line] = await scoped.select(schema.change, eq(schema.change.id, id));
	if (!line) {
		const f = new FormData();
		f.set('change', changeId);
		return fallbackUndo(at, f);
	}

	const batchLines = line.batch
		? (await scoped.select(schema.change, eq(schema.change.batch, line.batch))).filter((l) => !l.undoes)
		: [line];

	const sw = schema.sheet_write;
	const batchWritesCheck = line.batch
		? (await scoped.select(sw, and(eq(sw.tab, PLACES_TAB), isNull(sw.held_at), isNull(sw.given_up_at)))).filter(
				(w) => (w.record as Record<string, unknown> | null)?._place_times_batch === line.batch
			)
		: [];

	// A star or a hide also touches the location and its shifts, and is undone in `places.ts`.
	const starOrHide = batchLines.some(
		(l) =>
			(l.table_name === 'place' || l.table_name === 'event') &&
			l.before &&
			l.after &&
			Object.keys(l.after).some((k) => STAR_OR_HIDE.includes(k) && l.before![k] !== l.after![k])
	);
	const isOurBatch =
		batchLines.some((l) => l.table_name === 'shift_rule') ||
		batchWritesCheck.length > 0 ||
		(!starOrHide && batchLines.some((l) => l.table_name === 'place' || l.table_name === 'event') &&
			batchLines.some((l) => l.table_name === 'shift'));

	if (!isOurBatch) {
		const f = new FormData();
		f.set('change', changeId);
		return fallbackUndo(at, f);
	}

	if (line.undoes) {
		return { ok: false, why: 'Not undone. An Undo cannot be undone. Make the change again.' };
	}

	const deleteWriteIds: string[] = [];
	const plannedUpdates: PlannedTimesRestore[] = [];
	let queued = false;
	let scriptRanInBetween = false;
	let tickedAgain = false;
	let hadLandedAppend = false;
	let hadLandedWrite = false;
	let locationName = 'the location';

	const res = await undo(
		at.db,
		at.org.id,
		id,
		at.by,
		async (t) => {
			if (!writesWorkbook(at.org.mode) || isLocalPreviewActive(at.org)) return;
			const txScoped = forOrg(t, at.org.id);
			if (deleteWriteIds.length > 0) {
				await txScoped.delete(schema.sheet_write, inArray(schema.sheet_write.id, [...new Set(deleteWriteIds)]));
			}
			// Queue deactivation restores (removed appended rows, no tick) before active row restores (ticked).
			const deactivations = plannedUpdates.filter((u) => !(DISPLAY_SHIFTS_HEADER in u.cells));
			const activations = plannedUpdates.filter((u) => DISPLAY_SHIFTS_HEADER in u.cells);
			for (const u of [...deactivations, ...activations]) {
				await queueWrite(t, at.org.id, {
					tab: PLACES_TAB,
					sheetId: u.sheetId,
					kind: 'update',
					cells: u.cells,
					expect: u.expect,
					recordKey: u.recordKey,
					about: u.about
				});
				queued = true;
			}
		},
		async (t, lines: ChangeRow[]): Promise<string | null> => {
			deleteWriteIds.length = 0;
			plannedUpdates.length = 0;
			scriptRanInBetween = false;
			hadLandedAppend = false;
			hadLandedWrite = false;

			const placeLine = lines.find((l) => l.table_name === 'place' || l.table_name === 'event');
			if (placeLine) {
				locationName = String(
					placeLine.after?.name ??
						placeLine.before?.name ??
						placeLine.after?.event ??
						placeLine.before?.event ??
						'the location'
				).trim();
			}

			if (!writesWorkbook(at.org.mode) || isLocalPreviewActive(at.org)) return null;

			const txScoped = forOrg(t, at.org.id);
			const batchId = line.batch;
			const allPlaceWrites = (
				await txScoped.select(sw, and(eq(sw.tab, PLACES_TAB), isNull(sw.held_at), isNull(sw.given_up_at)))
			).sort((a, b) => a.created_at.getTime() - b.created_at.getTime());

			const batchWrites = allPlaceWrites.filter(
				(w) => batchId && (w.record as Record<string, unknown> | null)?._place_times_batch === batchId
			);

			// If this was `addPlace` with times and the brand-new location's append already landed, refuse as places.ts does.
			const isNewLocation = Boolean(placeLine && !placeLine.before && placeLine.after);
			if (isNewLocation) {
				const sentOrTried = batchWrites.some((w) => !isUntried(w));
				if (sentOrTried) {
					return `Not undone. ${locationName} has already been sent to Places in the spreadsheet, so remove the row in the spreadsheet instead.`;
				}
				for (const w of batchWrites) deleteWriteIds.push(w.id);
				return null;
			}

			scriptRanInBetween = await scriptRanAfterWrites(t, at.org.id, batchWrites);

			const latest = await latestGoodRun(t, at.org.id);
			const cols = latest?.columns?.[PLACES_TAB];
			const hasDisplayShiftsCol = Boolean(cols && columnOf(cols, DISPLAY_SHIFTS_HEADER, PLACES_TAB) !== undefined);
			const loadedLoc = placeLine ? await loadEditableLocation(t, at.org.id, placeLine.record_key) : null;
			const snap = loadedLoc?.ok ? await readPlaceTimeState(t, at.org, loadedLoc) : null;

			for (const w of batchWrites) {
				if (isUntried(w)) {
					deleteWriteIds.push(w.id);
					continue;
				}
				hadLandedWrite = true;

				const afterMatch = postWritePlaceMatch({ kind: w.kind, cells: w.cells as Cells, expect: w.expect });
				const matchedRows = snap ? snap.rows.filter((r) => matchesPlaceRow(r, afterMatch)) : [];
				if (matchedRows.length !== 1) {
					return `Not undone. ${locationName} changed on the Places tab since, so the app cannot put the old value back.`;
				}
				const currentRow = matchedRows[0];

				if (w.kind === 'append') {
					hadLandedAppend = true;
					// Never delete a workbook row: take the added row off Shifts with Info is in Order FALSE and Spots 0.
					const expectNow: Cells = {
						...placeRowMatch(currentRow),
						[SEND_HEADER]: currentRow.shownRaw,
						[SPOTS_PER_SHIFT_HEADER]: currentRow.spotsRaw
					};
					plannedUpdates.push({
						sheetId: currentRow.rowKey,
						recordKey: w.record_key,
						cells: { [SEND_HEADER]: 'FALSE', [SPOTS_PER_SHIFT_HEADER]: '0' },
						expect: expectNow,
						about: `Undo added times for ${locationName}`
					});
					continue;
				}

				const dataHeaders = Object.keys(w.cells as Cells).filter((h) => !DATA_RESTORE_SKIP.has(h));
				if (dataHeaders.length === 0) continue;

				const restoreCells: Cells = {};
				const expectNow: Cells = placeRowMatch(currentRow);

				for (const h of dataHeaders) {
					const writtenVal = (w.cells as Cells)[h];
					const currentVal = currentTimeCell(currentRow, h);
					if (!samePlaceCell(currentVal, writtenVal)) {
						return `Not undone. ${h} for ${locationName} changed in the spreadsheet since, so the app cannot put the old value back.`;
					}
					const prevVal = w.expect && h in w.expect ? w.expect[h] : '';
					restoreCells[h] = prevVal;
					expectNow[h] = currentVal;
				}

				const restoredShown =
					SEND_HEADER in restoreCells
						? parseYes(restoreCells[SEND_HEADER]) === true
						: currentRow.shown;
				const restoredSpotsRaw =
					SPOTS_PER_SHIFT_HEADER in restoreCells
						? restoreCells[SPOTS_PER_SHIFT_HEADER]
						: currentRow.spotsRaw;
				const restoredSpots = /^\d+$/.test(restoredSpotsRaw.trim()) ? Number(restoredSpotsRaw.trim()) : 1;

				if (hasDisplayShiftsCol && restoredShown && restoredSpots > 0) {
					restoreCells[DISPLAY_SHIFTS_HEADER] = 'TRUE';
					tickedAgain = true;
				}

				plannedUpdates.push({
					sheetId: currentRow.rowKey,
					recordKey: w.record_key,
					cells: restoreCells,
					expect: expectNow,
					about: `Undo times for ${locationName}`
				});
			}

			return null;
		}
	);

	if (!res.ok) {
		const why = res.why.startsWith('Not undone.')
			? res.why
			: `Not undone. ${res.why
					.replace(/\bIt\b/g, 'The location')
					.replace(/\bit\b/g, 'the location')
					.replace(/\bThat\b/g, 'The')
					.replace(/\bThis\b/g, 'The')}`;
		return { ok: false, why };
	}

	if (queued) await flushIfReady(at.db, at.org, at.now);

	if (!hadLandedWrite) {
		return { ok: true, words: `Undone. The previous times for ${locationName} are back.` };
	}

	const parts = [
		tickedAgain
			? `Undone. Put the previous times for ${locationName} back on the Places tab and ticked Display Shifts so the spreadsheet restores open shifts within about five minutes.`
			: `Undone. Put the previous times for ${locationName} back on the Places tab.`
	];
	if (scriptRanInBetween) {
		parts.push(
			'A spreadsheet run happened in between: any volunteer who already booked a shift made in between stays booked, and any Pinned Priority tick lost when open shifts were cleared does not come back.'
		);
	}
	if (hadLandedAppend) {
		parts.push(
			'The extra row already added to the Places tab stays there with 0 spots and Info is in Order off so no open shifts show for the row.'
		);
	}
	return { ok: true, words: parts.join(' ') };
}

export function placeTimesSaves(fallbackUndo: SaveRun): Partial<Record<SaveName, SaveRun>> {
	return {
		placeTimes,
		addPlace: addPlaceWithTimes,
		undo: (at, form) => undoPlaceTimes(at, text(form.get('change')) ?? '', fallbackUndo)
	};
}
