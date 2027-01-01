/**
 * Saves on locations (`Places` tab) for `/next/schedule/locations`:
 *   - `addPlace`: append a new Location row on Places (and insert `place` row)
 *   - `editPlace`: update Address, Area, Quadrant, Notes across every row of the location
 *   - `placePriority`: toggle Priority (`TRUE`/`FALSE`) across every row of the location
 *   - `showPlace`: toggle Info is in Order (`TRUE`/`FALSE`) across every row of the location
 *     (and tick Display Shifts when turning on so open shifts come back)
 *   - `undoPlaceSave`: all-or-nothing Undo for place/event saves, delegating other saves to `undoShiftSave`
 *
 * Rules:
 *   - Places has no hidden ID column: rows are found by their six content cells
 *     (Name, Type, Days (locations), Date (events), Start time, End time).
 *   - Renaming is refused here: Shifts rows reference locations by Name.
 *   - Never overwrite a field whose multi-row Places rows disagree.
 *   - Never write to a formula cell, never log a cell value, never send email.
 */
import { and, eq, gte, inArray, isNotNull, isNull, or } from 'drizzle-orm';
import type { SaveName, Saved } from '../../../next/saves';
import type { Db } from '../../db/client';
import * as schema from '../../db/schema';
import { HOLDS_SPOT } from '../../db/schema';
import { forOrg } from '../../db/scope';
import { inGroup, insertTracked, newBatch, undo, updateTracked, type ChangeRow } from '../../app/history';
import { canChange, writesWorkbook } from '../../app/mode';
import { latestGoodRun } from '../../mirror/latestRun';
import { columnOf, drainWrites, queueWrite, same, type Writer } from '../../sync/outbox';
import { newSheetId, PLACES_ROW_MATCH_HEADERS, samePlaceCell, type Cells } from '../../sync/sheets';
import { parseDate, parseFullYearTextDate, parseYes } from '../../../workbook/cells';
import { norm, placeKey } from '../../../workbook/keys';
import {
	DISPLAY_SHIFTS_HEADER,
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
import { zonedInstant } from '../../../schedule/dates';
import { wardOf } from '../../../schedule/wards';
import { joinNames, plural, possessive } from '../words';
import type { SaveContext, SaveRun } from './index';
import { isLocalPreview, flushIfReady, text, todayFor } from './sheetHelpers';
import { addsWords } from '../spotScript';
import { groupSettings } from '../../app/homeNumbers';
import { readUsualDays, USUAL_DAY_TOKENS } from '../../../schedule/usualDays';
import { undoShiftSave } from './shifts';

const READ_ONLY_WHY = 'Not saved. Make changes directly in the spreadsheet while the group is read-only.';
const UNDONE = 'Undone. The change was taken back.';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const QUADRANTS = ['NW', 'NE', 'SE', 'SW'] as const;
const PLACES_TAB = TABS.places.name;

type PlaceRow = typeof schema.place.$inferSelect;
type EventRow = typeof schema.event.$inferSelect;

export type PlaceMatchFields = {
	name: string;
	type: string;
	days: string;
	eventDateRaw: string;
	startRaw: string;
	endRaw: string;
};

export type PlaceSheetRow = PlaceMatchFields & {
	rowNumber: number;
	rowKey: string;
	address: string;
	area: string;
	quadrant: string;
	notes: string;
	priority: boolean;
	priorityRaw: string;
	shown: boolean;
	shownRaw: string;
	spotsPerShift: number | null;
	displayShifts: boolean;
	displayShiftsRaw: string;
};

export type PlaceFieldConflicts = {
	address: boolean;
	ward: boolean;
	quadrant: boolean;
	notes: boolean;
};

export type PlaceSheetSnapshot = {
	hasPriorityColumn: boolean;
	hasSendColumn: boolean;
	hasStatusColumn: boolean;
	hasDisplayShiftsColumn: boolean;
	rows: PlaceSheetRow[];
	hasDuplicateMatchRows: boolean;
	canSyncUpdate: boolean;
	notes: string | null;
	conflicts: PlaceFieldConflicts;
};

const cellStr = (v: unknown): string => (v === null || v === undefined ? '' : String(v).trim());

/** Formats a raw checkbox cell into the exact `expect` string `writePlaceRow` checks against Sheets. */
function checkboxExpect(raw: unknown): string {
	if (typeof raw === 'boolean') return raw ? 'TRUE' : 'FALSE';
	const s = cellStr(raw);
	if (!s) return '';
	const upper = s.toUpperCase();
	if (upper === 'TRUE' || upper === 'FALSE') return upper;
	return s;
}

function parseDateRaw(cell: unknown): string {
	if (cell === null || cell === undefined || cell === '') return '';
	if (typeof cell === 'number') {
		const d = parseDate(cell);
		return d.ok ? d.iso : String(cell);
	}
	const s = cellStr(cell);
	return parseFullYearTextDate(s) ?? s;
}

/** The six content-match cells of one Places row, for `writePlaceRow`. */
export function placeRowMatch(row: PlaceMatchFields): Cells {
	return {
		Name: row.name,
		Type: row.type,
		'Days (locations)': row.days,
		'Date (events)': row.eventDateRaw,
		[START_TIME_HEADER]: row.startRaw,
		[END_TIME_HEADER]: row.endRaw
	};
}

/** Stable logical key for one Places row derived from its six match cells. */
export function placeRowContentKey(row: PlaceMatchFields): string {
	const d = parseDateRaw(row.eventDateRaw);
	const st = clockOf(row.startRaw) ?? norm(row.startRaw);
	const en = clockOf(row.endRaw) ?? norm(row.endRaw);
	return [norm(row.name), norm(row.type), norm(row.days), d, st, en].join('|');
}

/** True when `row`'s six match cells match `expected` under `samePlaceCell`. */
export function matchesPlaceRow(row: PlaceMatchFields, expected: Cells | null | undefined): boolean {
	if (!expected) return false;
	const cur = placeRowMatch(row);
	return PLACES_ROW_MATCH_HEADERS.every((h) => samePlaceCell(cur[h], expected[h] ?? ''));
}

/** The six match cells that a Places write leaves on the row after landing. */
export function postWritePlaceMatch(w: { kind: string; cells: Cells; expect: Cells | null }): Cells {
	const base: Cells = w.kind === 'append' ? {} : { ...(w.expect ?? {}) };
	const out: Cells = {};
	for (const h of PLACES_ROW_MATCH_HEADERS) {
		out[h] = h in w.cells ? w.cells[h] : (base[h] ?? '');
	}
	return out;
}

/** True when any two rows in `rows` share the exact same six match cells. */
export function hasDuplicatePlaceMatch(rows: readonly PlaceMatchFields[]): boolean {
	for (let i = 0; i < rows.length; i++) {
		const m = placeRowMatch(rows[i]);
		for (let j = i + 1; j < rows.length; j++) {
			if (matchesPlaceRow(rows[j], m)) return true;
		}
	}
	return false;
}

export function placeHoldWords(name: string, lastError: string | null): string {
	if (lastError === 'duplicate') {
		return `Not saved. Two rows on the Places tab say the same for ${name}.`;
	}
	if (lastError === 'formula') {
		return `Not saved. A cell for ${name} on the Places tab holds a formula.`;
	}
	if (lastError === 'no-column') {
		return `Not saved. A column is missing from the Places tab of the spreadsheet.`;
	}
	return `Not saved. ${name} changed on the Places tab since the last check. Try again in a minute.`;
}

/**
 * Drains queued Places writes (using `writer` in tests or `flushIfReady` in
 * production) and checks whether any write in `batch` was immediately held. If
 * so, drops remaining untried writes of the batch, undoes the local DB change,
 * and returns the plain-language refusal.
 */
export async function flushAndCheckPlaceHold(
	db: Db,
	org: SaveContext['org'],
	now: Date,
	batch: string,
	name: string,
	changeId: string | undefined,
	by: string,
	writer?: Writer
): Promise<Saved | null> {
	if (writer) {
		await drainWrites(db, org.id, now, writer);
	} else {
		await flushIfReady(db, org, now);
	}
	const sw = schema.sheet_write;
	const writes = await forOrg(db, org.id).select(sw, eq(sw.tab, PLACES_TAB));
	const inBatch = writes.filter((w) => {
		const rec = w.record as Record<string, unknown> | null;
		return rec?._place_batch === batch || rec?._place_times_batch === batch;
	});
	const held = inBatch.find((w) => w.held_at !== null);
	if (!held) return null;

	const untriedIds = inBatch
		.filter((w) => w.held_at === null && w.written_at === null && w.tries === 0)
		.map((w) => w.id);
	if (untriedIds.length > 0) {
		await forOrg(db, org.id).delete(sw, inArray(sw.id, untriedIds));
	}
	if (changeId) {
		await undo(db, org.id, changeId, by);
	}
	return { ok: false, why: placeHoldWords(name, held.last_error) };
}

function parseBoolField(raw: FormDataEntryValue | null): boolean | null {
	if (typeof raw !== 'string') return null;
	const s = raw.trim().toLowerCase();
	if (s === '1' || s === 'true' || s === 'yes' || s === 'on') return true;
	if (s === '0' || s === 'false' || s === 'no' || s === 'off' || s === '') return false;
	return null;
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

/** After a location goes back on the schedule: what the spreadsheet's script will add for its rows with spots. */
async function backTail(t: Db, org: SaveContext['org'], now: Date, name: string, rows: readonly PlaceSheetRow[]): Promise<string> {
	const lines = rows
		.filter((r) => r.spotsPerShift !== 0)
		.map((r) =>
			norm(r.type) === 'event'
				? { weekdays: [], date: /^\d{4}-\d{2}-\d{2}$/.test(r.eventDateRaw) ? r.eventDateRaw : null }
				: { weekdays: readUsualDays(r.days).map((d) => USUAL_DAY_TOKENS.indexOf(d) + 1), date: null }
		);
	return addsWords(name, todayFor(org, now), lines, (await groupSettings(t, org)).deadline);
}

function isUntried(w: typeof schema.sheet_write.$inferSelect): boolean {
	return w.written_at === null && w.tries === 0 && w.next_try_at === null && w.held_at === null && w.given_up_at === null;
}

function distinctValues(values: readonly string[], normalize = (s: string) => s.trim()): boolean {
	if (values.length <= 1) return false;
	const first = normalize(values[0]);
	return values.some((v) => normalize(v) !== first);
}

/**
 * Reads every workbook Places row matching `targetName` from the latest good
 * read's `import_row`, replaying active `sheet_write` rows in creation order by
 * content match so chained writes and Undo see what earlier writes left.
 */
export async function readPlaceSheetState(
	t: Db,
	org: SaveContext['org'],
	target: { kind: 'place'; row: PlaceRow } | { kind: 'event'; row: EventRow }
): Promise<PlaceSheetSnapshot> {
	const scoped = forOrg(t, org.id);
	const targetName = target.kind === 'place' ? target.row.name : (target.row.event ?? '').trim();
	const recordKey = target.row.source_key;
	const local = isLocalPreview(org);
	const synced = writesWorkbook(org.mode);

	const latest = await latestGoodRun(t, org.id);
	const cols = latest?.columns?.[PLACES_TAB];
	const hasPriorityColumn = local || Boolean(cols && columnOf(cols, PRIORITY_HEADER, PLACES_TAB) !== undefined);
	const hasSendColumn = local || Boolean(cols && columnOf(cols, SEND_HEADER, PLACES_TAB) !== undefined);
	const hasStatusColumn = local || Boolean(cols && columnOf(cols, STATUS_HEADER, PLACES_TAB) !== undefined);
	const hasDisplayShiftsColumn =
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

	const rows: PlaceSheetRow[] = [];

	if (latest && cols) {
		const nameCol = columnOf(cols, 'Name', PLACES_TAB);
		if (nameCol !== undefined) {
			const typeCol = columnOf(cols, 'Type', PLACES_TAB);
			const daysCol = columnOf(cols, 'Days (locations)', PLACES_TAB);
			const dateCol = columnOf(cols, 'Date (events)', PLACES_TAB);
			const startCol = columnOf(cols, START_TIME_HEADER, PLACES_TAB);
			const endCol = columnOf(cols, END_TIME_HEADER, PLACES_TAB);
			const addrCol = columnOf(cols, 'Address', PLACES_TAB);
			const areaCol = columnOf(cols, 'Area', PLACES_TAB);
			const quadCol = columnOf(cols, 'Quadrant', PLACES_TAB);
			const notesCol = columnOf(cols, 'Notes', PLACES_TAB);
			const priCol = columnOf(cols, PRIORITY_HEADER, PLACES_TAB);
			const sendCol = columnOf(cols, SEND_HEADER, PLACES_TAB);
			const spotsCol = columnOf(cols, SPOTS_PER_SHIFT_HEADER, PLACES_TAB);
			const fillCol = columnOf(cols, DISPLAY_SHIFTS_HEADER, PLACES_TAB);

			const importRows = await scoped.select(
				schema.import_row,
				and(eq(schema.import_row.run_id, latest.id), eq(schema.import_row.tab, PLACES_TAB))
			);

			for (const r of importRows) {
				const rowName = cellStr(r.cells[nameCol]);
				if (!rowName || norm(rowName) !== norm(targetName)) continue;
				const base: PlaceSheetRow = {
					rowNumber: r.row_number,
					rowKey: `places:row:${r.row_number}`,
					name: rowName,
					type: typeCol !== undefined ? cellStr(r.cells[typeCol]) : target.kind === 'event' ? 'Event' : 'Location',
					days: daysCol !== undefined ? cellStr(r.cells[daysCol]) : '',
					eventDateRaw: dateCol !== undefined ? parseDateRaw(r.cells[dateCol]) : '',
					startRaw: startCol !== undefined ? cellStr(r.cells[startCol]) : '',
					endRaw: endCol !== undefined ? cellStr(r.cells[endCol]) : '',
					address: addrCol !== undefined ? cellStr(r.cells[addrCol]) : '',
					area: areaCol !== undefined ? cellStr(r.cells[areaCol]) : '',
					quadrant: quadCol !== undefined ? cellStr(r.cells[quadCol]) : '',
					notes: notesCol !== undefined ? cellStr(r.cells[notesCol]) : '',
					priority: priCol !== undefined ? parseYes(r.cells[priCol]) === true : false,
					priorityRaw: priCol !== undefined ? checkboxExpect(r.cells[priCol]) : '',
					shown: sendCol !== undefined ? parseYes(r.cells[sendCol]) === true : true,
					shownRaw: sendCol !== undefined ? checkboxExpect(r.cells[sendCol]) : '',
					spotsPerShift:
						spotsCol !== undefined && /^\d+$/.test(cellStr(r.cells[spotsCol]))
							? Number(cellStr(r.cells[spotsCol]))
							: null,
					displayShifts: fillCol !== undefined ? parseYes(r.cells[fillCol]) === true : false,
					displayShiftsRaw: fillCol !== undefined ? checkboxExpect(r.cells[fillCol]) : ''
				};
				rows.push(base);
			}
		}
	}

	// Replay active writes in creation order: appends add rows not yet in `latest`,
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
			const synth: PlaceSheetRow = {
				rowNumber: synthRowNum++,
				rowKey: w.sheet_id,
				name: c.Name ?? targetName,
				type: c.Type ?? (target.kind === 'event' ? 'Event' : 'Location'),
				days: '',
				eventDateRaw: '',
				startRaw: '',
				endRaw: '',
				address: target.row.address ?? '',
				area: target.row.area ?? '',
				quadrant: target.kind === 'place' ? (target.row.quadrant ?? '') : '',
				notes: target.kind === 'event' ? (target.row.notes ?? '') : '',
				priority: Boolean(target.row.priority),
				priorityRaw: target.row.priority ? 'TRUE' : 'FALSE',
				shown: target.kind === 'place' ? target.row.send_volunteers : target.row.bookable,
				shownRaw: (target.kind === 'place' ? target.row.send_volunteers : target.row.bookable) ? 'TRUE' : 'FALSE',
				spotsPerShift: null,
				displayShifts: false,
				displayShiftsRaw: 'FALSE'
			};
			overlayWriteOnPlaceRow(synth, w);
			rows.push(synth);
		} else if (w.kind === 'update' && w.expect) {
			const matched = rows.filter((r) => matchesPlaceRow(r, w.expect));
			if (matched.length === 1) {
				overlayWriteOnPlaceRow(matched[0], w);
				matched[0].rowKey = w.sheet_id;
			}
		}
	}

	// Local preview seeded in memory (no import_row).
	if (rows.length === 0 && local) {
		rows.push({
			rowNumber: target.row.source_row || 0,
			rowKey: recordKey,
			name: targetName,
			type: target.kind === 'event' ? 'Event' : 'Location',
			days: target.kind === 'place' ? (target.row.days ?? '') : '',
			eventDateRaw: target.kind === 'event' ? target.row.date : '',
			startRaw: target.kind === 'event' ? (target.row.start_time ?? '') : '',
			endRaw: target.kind === 'event' ? (target.row.end_time ?? '') : '',
			address: target.row.address ?? '',
			area: target.row.area ?? '',
			quadrant: target.kind === 'place' ? (target.row.quadrant ?? '') : '',
			notes: target.kind === 'event' ? (target.row.notes ?? '') : '',
			priority: Boolean(target.row.priority),
			priorityRaw: target.row.priority ? 'TRUE' : 'FALSE',
			shown: target.kind === 'place' ? target.row.send_volunteers : target.row.bookable,
			shownRaw: (target.kind === 'place' ? target.row.send_volunteers : target.row.bookable) ? 'TRUE' : 'FALSE',
			spotsPerShift: null,
			displayShifts: false,
			displayShiftsRaw: 'FALSE'
		});
	}

	rows.sort((a, b) => a.rowNumber - b.rowNumber);

	const hasDuplicateMatchRows = hasDuplicatePlaceMatch(rows);
	const canSyncUpdate = true;

	const conflicts: PlaceFieldConflicts = {
		address: distinctValues(rows.map((r) => r.address)),
		ward: distinctValues(rows.map((r) => wardOf(r.area) ?? r.area), (s) => norm(s)),
		quadrant: distinctValues(rows.map((r) => r.quadrant.toUpperCase())),
		notes: distinctValues(rows.map((r) => r.notes))
	};

	let notes: string | null = null;
	if (rows.length > 0 && !conflicts.notes) {
		notes = rows[0].notes.trim() || null;
	} else if (target.kind === 'event') {
		notes = target.row.notes?.trim() || null;
	}

	return {
		hasPriorityColumn,
		hasSendColumn,
		hasStatusColumn,
		hasDisplayShiftsColumn,
		rows,
		hasDuplicateMatchRows,
		canSyncUpdate,
		notes,
		conflicts
	};
}

function overlayWriteOnPlaceRow(row: PlaceSheetRow, w: typeof schema.sheet_write.$inferSelect): void {
	const c = w.cells as Cells;
	if ('Name' in c) row.name = cellStr(c.Name);
	if ('Type' in c) row.type = cellStr(c.Type);
	if ('Days (locations)' in c) row.days = cellStr(c['Days (locations)']);
	if ('Date (events)' in c) row.eventDateRaw = parseDateRaw(c['Date (events)']);
	if (START_TIME_HEADER in c) row.startRaw = cellStr(c[START_TIME_HEADER]);
	if (END_TIME_HEADER in c) row.endRaw = cellStr(c[END_TIME_HEADER]);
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
	if (SPOTS_PER_SHIFT_HEADER in c) {
		const sp = cellStr(c[SPOTS_PER_SHIFT_HEADER]);
		row.spotsPerShift = /^\d+$/.test(sp) ? Number(sp) : null;
	}
	for (const alias of [DISPLAY_SHIFTS_HEADER, 'Create Shifts']) {
		if (alias in c) {
			row.displayShifts = parseYes(c[alias]) === true;
			row.displayShiftsRaw = checkboxExpect(c[alias]);
		}
	}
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

const addPlace: SaveRun = async ({ db, org, by, now }, form): Promise<Saved> => {
	if (!canChange(org.mode)) return { ok: false, why: READ_ONLY_WHY };

	const name = text(form.get('name'));
	if (!name) return { ok: false, why: 'Not saved. Enter a location name.' };

	const address = text(form.get('address'));
	const wardParsed = parseWardField(text(form.get('ward')));
	if (!wardParsed.ok) return wardParsed;
	const quadParsed = parseQuadrantField(text(form.get('quadrant')));
	if (!quadParsed.ok) return quadParsed;
	const notes = text(form.get('notes'));

	let queued = false;
	let createdToken: string | null = null;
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

		const usedKeys = new Set(places.map((p) => p.source_key));
		const baseKey = placeKey(name);
		let key = baseKey;
		for (let n = 2; usedKeys.has(key); n++) key = `${baseKey}#${n}`;

		const synced = writesWorkbook(org.mode);
		const local = isLocalPreview(org);
		const latest = synced ? await latestGoodRun(t, org.id) : null;
		const cols = latest?.columns?.[PLACES_TAB];
		const hasStatusColumn = local || Boolean(cols && columnOf(cols, STATUS_HEADER, PLACES_TAB) !== undefined);
		const hasSendColumn = local || !cols || columnOf(cols, SEND_HEADER, PLACES_TAB) !== undefined;
		const rowToken = synced ? newSheetId() : null;
		createdToken = rowToken;

		const batch = newBatch();
		const words = `Added ${name}.`;
		const { row: inserted, change } = await insertTracked(t, org.id, { by, batch, words }, 'place', {
			source_key: key,
			source_row: 0,
			sheet_id: null,
			name,
			address: address ?? null,
			area: wardParsed.area,
			quadrant: quadParsed.quadrant,
			days: null,
			send_volunteers: true,
			priority: false,
			archived: false
		});

		if (synced && rowToken) {
			const cells: Cells = {
				Name: name,
				Type: 'Location'
			};
			if (hasStatusColumn) cells[STATUS_HEADER] = 'Active';
			if (wardParsed.area) cells.Area = wardParsed.area;
			if (quadParsed.quadrant) cells.Quadrant = quadParsed.quadrant;
			if (address) cells.Address = address;
			if (notes) cells.Notes = notes;
			if (hasSendColumn) cells[SEND_HEADER] = 'TRUE';

			await queueWrite(t, org.id, {
				tab: PLACES_TAB,
				sheetId: rowToken,
				kind: 'append',
				cells,
				recordKey: key,
				about: `New location: ${name}`,
				record: { ...inserted, _place_batch: batch }
			});
			queued = true;
		}

		return { ok: true, words: `Saved. Added ${name}.`, change };
	});

	if (result.ok && queued) {
		await flushIfReady(db, org, now);
		if (createdToken) {
			const writes = await forOrg(db, org.id).select(
				schema.sheet_write,
				and(eq(schema.sheet_write.tab, PLACES_TAB), eq(schema.sheet_write.sheet_id, createdToken))
			);
			const tried = writes.some((w) => !isUntried(w));
			if (tried) {
				return {
					ok: true,
					words: `${result.words} To undo, remove the row for ${name} on the Places tab.`
				};
			}
		}
	}
	return result;
};

export async function runEditPlace({ db, org, by, now }: SaveContext, form: FormData, writer?: Writer): Promise<Saved> {
	if (!canChange(org.mode)) return { ok: false, why: READ_ONLY_WHY };

	const key = text(form.get('place')) ?? '';
	const rawName = text(form.get('name'));
	const address = text(form.get('address'));
	const wardParsed = parseWardField(text(form.get('ward')));
	if (!wardParsed.ok) return wardParsed;
	const quadParsed = parseQuadrantField(text(form.get('quadrant')));
	if (!quadParsed.ok) return quadParsed;
	const notes = text(form.get('notes'));

	const hasAddress = form.has('address');
	const hasWard = form.has('ward');
	const hasQuadrant = form.has('quadrant');
	const hasNotes = form.has('notes');

	let queued = false;
	let batchForHold = '';
	let nameForHold = '';
	const result = await inGroup(db, org.id, async (t): Promise<Saved> => {
		const loaded = await loadEditableLocation(t, org.id, key);
		if (!loaded.ok) return loaded;

		const { name } = loaded;
		nameForHold = name;
		const scoped = forOrg(t, org.id);

		// Renaming is refused here: Shifts rows reference locations by Name.
		if (rawName !== null && norm(rawName) !== norm(name)) {
			const shifts = await scoped.select(
				schema.shift,
				loaded.kind === 'place' ? eq(schema.shift.place_key, key) : eq(schema.shift.event_key, key)
			);
			const upcomingCount = shifts.filter((s) => zonedInstant(s.date, s.start_time, org.time_zone) > now).length;
			if (upcomingCount > 0) {
				return {
					ok: false,
					why: `Not saved. ${name} has ${plural(upcomingCount, 'upcoming shift', 'upcoming shifts')} that name the location. To rename ${name}, use the Places tab of the spreadsheet.`
				};
			}
			return {
				ok: false,
				why: `Not saved. To rename ${name}, use the Places tab of the spreadsheet.`
			};
		}

		const synced = writesWorkbook(org.mode);
		const snap = await readPlaceSheetState(t, org, loaded);
		if (synced && snap.hasDuplicateMatchRows) {
			return { ok: false, why: `Not saved. Two rows on the Places tab say the same for ${name}.` };
		}

		const nextAddress = hasAddress ? (address ?? null) : loaded.row.address;
		const nextArea = hasWard ? wardParsed.area : loaded.row.area;
		const nextQuadrant =
			loaded.kind === 'place' ? (hasQuadrant ? quadParsed.quadrant : loaded.row.quadrant) : null;
		const currentNotes = snap.notes;
		const nextNotes = hasNotes ? (notes ?? null) : currentNotes;

		const addressChanged = hasAddress && (nextAddress ?? '') !== (loaded.row.address ?? '');
		const wardChanged = hasWard && norm(nextArea ?? '') !== norm(loaded.row.area ?? '');
		const quadrantChanged =
			loaded.kind === 'place' && hasQuadrant && (nextQuadrant ?? '') !== (loaded.row.quadrant ?? '');
		const notesChanged = hasNotes && (nextNotes ?? '') !== (currentNotes ?? '');

		// Multi-row conflict checks: refuse editing any field whose rows disagree.
		if (addressChanged && snap.conflicts.address) {
			return {
				ok: false,
				why: `Not saved. The rows for ${name} on the Places tab hold different Address values, so edit Address in the spreadsheet.`
			};
		}
		if (wardChanged && snap.conflicts.ward) {
			return {
				ok: false,
				why: `Not saved. The rows for ${name} on the Places tab hold different Area values, so edit Area in the spreadsheet.`
			};
		}
		if (quadrantChanged && snap.conflicts.quadrant) {
			return {
				ok: false,
				why: `Not saved. The rows for ${name} on the Places tab hold different Quadrant values, so edit Quadrant in the spreadsheet.`
			};
		}
		if (notesChanged && snap.conflicts.notes) {
			return {
				ok: false,
				why: `Not saved. The rows for ${name} on the Places tab hold different Notes values, so edit Notes in the spreadsheet.`
			};
		}

		if (!addressChanged && !wardChanged && !quadrantChanged && !notesChanged) {
			return { ok: true, words: `No changes to save for ${name}.` };
		}

		const batch = newBatch();
		batchForHold = batch;
		const words = `Saved changes to ${name}.`;
		let changeId: string | undefined;

		if (loaded.kind === 'place') {
			const done = await updateTracked(t, org.id, { by, batch, words }, 'place', key, {
				address: nextAddress,
				area: nextArea,
				quadrant: nextQuadrant
			});
			changeId = done?.change;
		} else {
			const done = await updateTracked(t, org.id, { by, batch, words }, 'event', key, {
				address: nextAddress,
				area: nextArea,
				notes: nextNotes
			});
			changeId = done?.change;
		}

		if (synced) {
			const [updatedRow] =
				loaded.kind === 'place'
					? await scoped.select(schema.place, eq(schema.place.source_key, key))
					: await scoped.select(schema.event, eq(schema.event.source_key, key));

			for (const row of snap.rows) {
				const cells: Cells = {};
				const expect: Cells = placeRowMatch(row);
				if (addressChanged) {
					cells.Address = nextAddress ?? '';
					expect.Address = row.address;
				}
				if (wardChanged) {
					cells.Area = nextArea ?? '';
					expect.Area = row.area;
				}
				if (quadrantChanged) {
					cells.Quadrant = nextQuadrant ?? '';
					expect.Quadrant = row.quadrant;
				}
				if (notesChanged) {
					cells.Notes = nextNotes ?? '';
					expect.Notes = row.notes;
				}
				if (Object.keys(cells).length === 0) continue;

				await queueWrite(t, org.id, {
					tab: PLACES_TAB,
					sheetId: row.rowKey,
					kind: 'update',
					cells,
					expect,
					recordKey: key,
					about: `${name}: location details`,
					record: { ...(updatedRow ?? loaded.row), _place_batch: batch }
				});
				queued = true;
			}
		}

		return { ok: true, words, change: changeId };
	});

	if (result.ok && queued) {
		const held = await flushAndCheckPlaceHold(db, org, now, batchForHold, nameForHold, result.change, by, writer);
		if (held) return held;
	}
	return result;
}

const editPlace: SaveRun = (at, form) => runEditPlace(at, form);

export async function runPlacePriority({ db, org, by, now }: SaveContext, form: FormData, writer?: Writer): Promise<Saved> {
	if (!canChange(org.mode)) return { ok: false, why: READ_ONLY_WHY };

	const key = text(form.get('place')) ?? '';
	const on = parseBoolField(form.get('on'));
	if (on === null) return { ok: false, why: 'Not saved. Choose whether the priority star is on or off.' };

	let queued = false;
	let batchForHold = '';
	let nameForHold = '';
	const result = await inGroup(db, org.id, async (t): Promise<Saved> => {
		const loaded = await loadEditableLocation(t, org.id, key);
		if (!loaded.ok) return loaded;

		const { name } = loaded;
		nameForHold = name;
		const synced = writesWorkbook(org.mode);
		const snap = await readPlaceSheetState(t, org, loaded);
		if (synced && snap.hasDuplicateMatchRows) {
			return { ok: false, why: `Not saved. Two rows on the Places tab say the same for ${name}.` };
		}
		if (synced && !snap.hasPriorityColumn) {
			return { ok: false, why: 'Not saved. The Places tab in the spreadsheet does not have a Priority column yet.' };
		}

		const rowsNeedWrite = snap.rows.some((r) => r.priority !== on);
		if (loaded.row.priority === on && !rowsNeedWrite) {
			return {
				ok: true,
				words: on ? `${name} is already a priority location.` : `${name} is already not a priority location.`
			};
		}

		const batch = newBatch();
		batchForHold = batch;
		const words = on ? `${name} is now a priority location.` : `${name} is no longer a priority location.`;
		const scoped = forOrg(t, org.id);

		const done = await updateTracked(
			t,
			org.id,
			{ by, batch, words },
			loaded.kind === 'place' ? 'place' : 'event',
			key,
			{ priority: on }
		);

		// All Places rows for this location now agree, so clear any per-shift disagreement override.
		const shifts = await scoped.select(
			schema.shift,
			loaded.kind === 'place' ? eq(schema.shift.place_key, key) : eq(schema.shift.event_key, key)
		);
		for (const sh of shifts) {
			if (sh.place_priority !== null) {
				await updateTracked(t, org.id, { by, batch, words }, 'shift', sh.source_key, { place_priority: null });
			}
		}

		if (synced) {
			const [updatedRow] =
				loaded.kind === 'place'
					? await scoped.select(schema.place, eq(schema.place.source_key, key))
					: await scoped.select(schema.event, eq(schema.event.source_key, key));
			const want = on ? 'TRUE' : 'FALSE';
			for (const row of snap.rows) {
				if (same(row.priorityRaw, want)) continue;
				await queueWrite(t, org.id, {
					tab: PLACES_TAB,
					sheetId: row.rowKey,
					kind: 'update',
					cells: { [PRIORITY_HEADER]: want },
					expect: { ...placeRowMatch(row), [PRIORITY_HEADER]: row.priorityRaw },
					recordKey: key,
					about: `${name}: Priority`,
					record: { ...(updatedRow ?? loaded.row), _place_batch: batch }
				});
				queued = true;
			}
		}

		return { ok: true, words: `Saved. ${words}`, change: done?.change };
	});

	if (result.ok && queued) {
		const held = await flushAndCheckPlaceHold(db, org, now, batchForHold, nameForHold, result.change, by, writer);
		if (held) return held;
	}
	return result;
}

const placePriority: SaveRun = (at, form) => runPlacePriority(at, form);

export async function runShowPlace({ db, org, by, now }: SaveContext, form: FormData, writer?: Writer): Promise<Saved> {
	if (!canChange(org.mode)) return { ok: false, why: READ_ONLY_WHY };

	const key = text(form.get('place')) ?? '';
	const on = parseBoolField(form.get('on'));
	if (on === null) return { ok: false, why: 'Not saved. Choose whether volunteers can see the location.' };

	let queued = false;
	let batchForHold = '';
	let nameForHold = '';
	const result = await inGroup(db, org.id, async (t): Promise<Saved> => {
		const loaded = await loadEditableLocation(t, org.id, key);
		if (!loaded.ok) return loaded;

		const { name } = loaded;
		nameForHold = name;
		const synced = writesWorkbook(org.mode);
		const snap = await readPlaceSheetState(t, org, loaded);
		if (synced && snap.hasDuplicateMatchRows) {
			return { ok: false, why: `Not saved. Two rows on the Places tab say the same for ${name}.` };
		}
		if (synced && !snap.hasSendColumn) {
			return { ok: false, why: 'Not saved. The Places tab in the spreadsheet does not have an Info is in Order column yet.' };
		}

		const currentlyShown = loaded.kind === 'place' ? loaded.row.send_volunteers : loaded.row.bookable;
		const rowsNeedWrite = snap.rows.some((r) => !(on && r.spotsPerShift === 0 && !r.shown) && r.shown !== on);
		if (currentlyShown === on && !rowsNeedWrite) {
			return {
				ok: true,
				words: on ? `${name} is already on the schedule.` : `${name} is already off the schedule.`
			};
		}

		const scoped = forOrg(t, org.id);
		const shifts = await scoped.select(
			schema.shift,
			loaded.kind === 'place' ? eq(schema.shift.place_key, key) : eq(schema.shift.event_key, key)
		);
		const upcomingShifts = shifts.filter((s) => zonedInstant(s.date, s.start_time, org.time_zone) > now);
		const upcomingShiftKeys = upcomingShifts.map((s) => s.source_key);
		const bookings =
			upcomingShiftKeys.length > 0
				? (await scoped.select(schema.booking, inArray(schema.booking.shift_key, upcomingShiftKeys))).filter(
						(b) => HOLDS_SPOT.includes(b.state) && b.attendance !== 'no-show'
					)
				: [];

		const bookedPersonKeys = [...new Set(bookings.map((b) => b.person_key))];
		const people =
			bookedPersonKeys.length > 0
				? await scoped.select(schema.person, inArray(schema.person.source_key, bookedPersonKeys))
				: [];
		const bookedNames = people.map((p) => p.name?.trim()).filter((n): n is string => Boolean(n)).sort();

		const bookedByShift = new Map<string, number>();
		for (const b of bookings) bookedByShift.set(b.shift_key, (bookedByShift.get(b.shift_key) ?? 0) + 1);
		const openUpcomingShifts = upcomingShifts.filter((s) => s.spots - (bookedByShift.get(s.source_key) ?? 0) > 0);
		const hasPinnedPriorityShift = openUpcomingShifts.some((s) => s.priority);

		const batch = newBatch();
		batchForHold = batch;
		let words: string;
		if (on) {
			words = synced
				? `${name} is back on the schedule.${await backTail(t, org, now, name, snap.rows)}`
				: `${name} is back on the schedule.`;
		} else {
			const stayNote =
				bookedNames.length > 0
					? `${joinNames(bookedNames)} ${bookedNames.length === 1 ? 'stays' : 'stay'} booked.`
					: 'Everyone booked stays booked.';
			const pinnedNote = hasPinnedPriorityShift
				? ' Priority stars on single shifts that are removed do not come back.'
				: '';
			words = synced
				? `Within about five minutes, the spreadsheet removes the open shifts at ${name}. ${stayNote}${pinnedNote}`
				: `${
						openUpcomingShifts.length > 0
							? `Volunteers will stop seeing ${plural(openUpcomingShifts.length, 'open shift', 'open shifts')} at ${name}.`
							: `Volunteers will stop seeing ${possessive(name)} open shifts.`
					} ${stayNote}`;
		}

		const done =
			loaded.kind === 'place'
				? await updateTracked(t, org.id, { by, batch, words }, 'place', key, { send_volunteers: on })
				: await updateTracked(t, org.id, { by, batch, words }, 'event', key, { bookable: on });

		// All Places rows for this location now agree, so clear any per-shift disagreement override.
		for (const sh of shifts) {
			if (sh.offered !== null) {
				await updateTracked(t, org.id, { by, batch, words }, 'shift', sh.source_key, { offered: null });
			}
		}

		if (synced) {
			const [updatedRow] =
				loaded.kind === 'place'
					? await scoped.select(schema.place, eq(schema.place.source_key, key))
					: await scoped.select(schema.event, eq(schema.event.source_key, key));
			const want = on ? 'TRUE' : 'FALSE';
			for (const row of snap.rows) {
				// A removed time row holds Info is in Order off with Spots per shift 0: keep it off when showing the location again.
				if (on && row.spotsPerShift === 0 && !row.shown) continue;
				if (same(row.shownRaw, want)) continue;
				const cells: Cells = { [SEND_HEADER]: want };
				if (on && snap.hasDisplayShiftsColumn) {
					cells[DISPLAY_SHIFTS_HEADER] = 'TRUE';
				}
				await queueWrite(t, org.id, {
					tab: PLACES_TAB,
					sheetId: row.rowKey,
					kind: 'update',
					cells,
					expect: { ...placeRowMatch(row), [SEND_HEADER]: row.shownRaw },
					recordKey: key,
					about: `${name}: ${SEND_HEADER}`,
					record: { ...(updatedRow ?? loaded.row), _place_batch: batch }
				});
				queued = true;
			}
		}

		return { ok: true, words, change: done?.change };
	});

	if (result.ok && queued) {
		const held = await flushAndCheckPlaceHold(db, org, now, batchForHold, nameForHold, result.change, by, writer);
		if (held) return held;
	}
	return result;
}

const showPlace: SaveRun = (at, form) => runShowPlace(at, form);

type PlannedPlaceRestore = {
	sheetId: string;
	recordKey: string;
	cells: Cells;
	expect: Cells;
	about: string;
};

function currentPlaceCell(row: PlaceSheetRow, header: string): string {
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
		case 'Address':
			return row.address;
		case 'Area':
			return row.area;
		case 'Quadrant':
			return row.quadrant;
		case 'Notes':
			return row.notes;
		case PRIORITY_HEADER:
			return row.priorityRaw;
		case SEND_HEADER:
		case 'Ready for Shifts':
		case 'Send volunteers':
			return row.shownRaw;
		case SPOTS_PER_SHIFT_HEADER:
			return row.spotsPerShift !== null ? String(row.spotsPerShift) : '';
		case DISPLAY_SHIFTS_HEADER:
		case 'Create Shifts':
			return row.displayShiftsRaw;
		default:
			return '';
	}
}

const SKIP_RESTORE_HEADERS = new Set<string>([DISPLAY_SHIFTS_HEADER, 'Create Shifts']);

/**
 * Undoes any batch touching `place` or `event` (all-or-nothing while every
 * affected DB row and workbook Places row is still untouched), and delegates
 * all other batches to `undoShiftSave`.
 */
export async function undoPlaceSave(
	db: Db,
	org: SaveContext['org'],
	by: string,
	now: Date,
	changeId: string
): Promise<Saved> {
	const id = changeId.trim();
	if (!UUID_RE.test(id)) return { ok: false, why: 'Not undone. The change record could not be found.' };

	const scoped = forOrg(db, org.id);
	const [line] = await scoped.select(schema.change, eq(schema.change.id, id));
	if (!line) return { ok: false, why: 'Not undone. The change record could not be found.' };
	if (line.undoes) return { ok: false, why: 'Not undone. An Undo cannot be undone. Make the change again.' };

	const batchLines = line.batch
		? (await scoped.select(schema.change, eq(schema.change.batch, line.batch))).filter((l) => !l.undoes)
		: [line];

	const touchesPlaceOrEvent = batchLines.some((l) => l.table_name === 'place' || l.table_name === 'event');
	if (!touchesPlaceOrEvent) {
		return undoShiftSave(db, org, by, now, id);
	}

	const deleteWriteIds: string[] = [];
	const plannedUpdates: PlannedPlaceRestore[] = [];
	let landedHidePlaceName: string | null = null;
	let landedTail = '';
	let queued = false;

	const res = await undo(
		db,
		org.id,
		id,
		by,
		async (t) => {
			if (!writesWorkbook(org.mode)) return;
			const txScoped = forOrg(t, org.id);
			if (deleteWriteIds.length > 0) {
				await txScoped.delete(schema.sheet_write, inArray(schema.sheet_write.id, [...new Set(deleteWriteIds)]));
			}
			for (const u of plannedUpdates) {
				await queueWrite(t, org.id, {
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
			landedHidePlaceName = null;
			if (!writesWorkbook(org.mode)) return null;

			const txScoped = forOrg(t, org.id);
			const sw = schema.sheet_write;
			const batchId = line.batch;
			const allPlaceWrites = (
				await txScoped.select(sw, and(eq(sw.tab, PLACES_TAB), isNull(sw.held_at), isNull(sw.given_up_at)))
			).sort((a, b) => b.created_at.getTime() - a.created_at.getTime());

			for (const l of lines) {
				if (l.table_name !== 'place' && l.table_name !== 'event') continue;
				const placeName = String(
					l.after?.name ?? l.before?.name ?? l.after?.event ?? l.before?.event ?? 'The location'
				).trim();

				const batchWrites = allPlaceWrites.filter(
					(w) =>
						w.record_key === l.record_key &&
						(batchId ? (w.record as Record<string, unknown> | null)?._place_batch === batchId : true)
				);

				// 1. Undoing addPlace (`!before && after`): only safe while the append is untried.
				if (!l.before && l.after) {
					const appends = batchWrites.filter((w) => w.kind === 'append');
					const sentOrTried = appends.some((w) => !isUntried(w));
					if (sentOrTried) {
						return `Not undone. ${placeName} has already been sent to Places in the spreadsheet, so remove the row in the spreadsheet instead.`;
					}
					for (const w of appends) deleteWriteIds.push(w.id);
					continue;
				}

				if (!l.before || !l.after) continue;

				const loaded = await loadEditableLocation(t, org.id, l.record_key);
				const snap = loaded.ok ? await readPlaceSheetState(t, org, loaded) : null;

				// 2. Undoing editPlace / placePriority / showPlace across every row written in this batch.
				const updates = batchWrites.filter((w) => w.kind === 'update');
				for (const w of updates) {
					if (isUntried(w)) {
						deleteWriteIds.push(w.id);
						continue;
					}
					const headers = Object.keys(w.cells as Cells).filter((h) => !SKIP_RESTORE_HEADERS.has(h));
					if (headers.length === 0) continue;

					const afterMatch = postWritePlaceMatch(w);
					const matchedRows = snap ? snap.rows.filter((r) => matchesPlaceRow(r, afterMatch)) : [];
					if (matchedRows.length !== 1) {
						return `Not undone. ${placeName} changed on the Places tab since, so the app cannot put the old value back.`;
					}
					const currentRow = matchedRows[0];

					const restoreCells: Cells = {};
					const expectNow: Cells = placeRowMatch(currentRow);
					let restoringShowOn = false;

					for (const h of headers) {
						const writtenVal = (w.cells as Cells)[h];
						const currentVal = currentPlaceCell(currentRow, h);
						if (!samePlaceCell(currentVal, writtenVal)) {
							return `Not undone. ${h} for ${placeName} changed in the spreadsheet since, so the app cannot put the old value back.`;
						}
						const prevVal = w.expect && h in w.expect ? w.expect[h] : '';
						restoreCells[h] = prevVal;
						expectNow[h] = currentVal;
						if (h === SEND_HEADER && same(writtenVal, 'FALSE') && same(prevVal, 'TRUE')) {
							landedHidePlaceName = placeName;
							landedTail = snap ? await backTail(t, org, now, placeName, snap.rows) : '';
							restoringShowOn = true;
						}
					}

					// Undoing a hide ticks Display Shifts last on every row that is not a removed time.
					const isRemovedRow = currentRow.spotsPerShift === 0 && !currentRow.shown && !restoringShowOn;
					if (restoringShowOn && !isRemovedRow && snap?.hasDisplayShiftsColumn) {
						restoreCells[DISPLAY_SHIFTS_HEADER] = 'TRUE';
					}

					plannedUpdates.push({
						sheetId: currentRow.rowKey,
						recordKey: l.record_key,
						cells: restoreCells,
						expect: expectNow,
						about: `Undo for ${placeName}`
					});
				}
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
	if (queued) await flushIfReady(db, org, now);
	if (landedHidePlaceName) {
		return {
			ok: true,
			words: `${landedHidePlaceName} is back on the schedule.${landedTail}`
		};
	}
	return { ok: true, words: UNDONE };
}

const undoSave: SaveRun = (at, form) => undoPlaceSave(at.db, at.org, at.by, at.now, text(form.get('change')) ?? '');

export const placeSaves: Partial<Record<SaveName, SaveRun>> = {
	addPlace,
	editPlace,
	placePriority,
	showPlace,
	undo: undoSave
};
