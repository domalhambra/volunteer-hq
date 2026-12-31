/**
 * Saves on locations (`Places` tab) for `/next/schedule/locations`:
 *   - `addPlace`: append a new Location row on Places (and insert `place` row)
 *   - `editPlace`: update Address, Area, Quadrant, Notes across every row of the location
 *   - `placePriority`: toggle Priority (`TRUE`/`FALSE`) across every row of the location
 *   - `showPlace`: toggle Info is in Order (`TRUE`/`FALSE`) across every row of the location
 *   - `undoPlaceSave`: all-or-nothing Undo for place/event saves, delegating other saves to `undoShiftSave`
 *
 * Rules:
 *   - Never update a Places row by Name: updates go only through hidden IDs (`ID_HEADER`).
 *   - When a synced group's Places tab has no ID column, or any row of the location lacks an ID,
 *     `editPlace`, `placePriority`, and `showPlace` save nothing (in the app either) and direct the
 *     organizer to edit the location on the Places tab of the spreadsheet.
 *   - Renaming is refused here: Shifts rows reference locations by Name.
 *   - Never overwrite a field whose multi-row Places rows disagree.
 *   - Never write to a formula cell, never log a cell value, never send email.
 */
import { and, eq, gte, inArray, isNull, or } from 'drizzle-orm';
import type { SaveName, Saved } from '../../../next/saves';
import type { Db } from '../../db/client';
import * as schema from '../../db/schema';
import { HOLDS_SPOT } from '../../db/schema';
import { forOrg } from '../../db/scope';
import { inGroup, insertTracked, newBatch, undo, updateTracked, type ChangeRow } from '../../app/history';
import { canChange, writesWorkbook } from '../../app/mode';
import { latestGoodRun } from '../../mirror/latestRun';
import { columnOf, knownCells, queueWrite, replaceUntried, same } from '../../sync/outbox';
import { newSheetId, type Cells } from '../../sync/sheets';
import { parseYes } from '../../../workbook/cells';
import { norm, placeKey } from '../../../workbook/keys';
import { ID_HEADER, PRIORITY_HEADER, SEND_HEADER, SPOTS_PER_SHIFT_HEADER, STATUS_HEADER, TABS } from '../../../workbook/shape';
import { zonedInstant } from '../../../schedule/dates';
import { wardOf } from '../../../schedule/wards';
import { joinNames, plural, possessive } from '../words';
import type { SaveContext, SaveRun } from './index';
import { isLocalPreview, flushIfReady, text, todayFor } from './sheetHelpers';
import { undoShiftSave } from './shifts';

const READ_ONLY_WHY = 'Not saved. Make changes directly in the spreadsheet while the group is read-only.';
const UNDONE = 'Undone. The change was taken back.';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const QUADRANTS = ['NW', 'NE', 'SE', 'SW'] as const;
const PLACES_TAB = TABS.places.name;

type PlaceRow = typeof schema.place.$inferSelect;
type EventRow = typeof schema.event.$inferSelect;

export type PlaceSheetRow = {
	rowNumber: number;
	sheetId: string | null;
	name: string;
	address: string;
	area: string;
	quadrant: string;
	notes: string;
	priority: boolean;
	priorityRaw: string;
	shown: boolean;
	shownRaw: string;
	spotsPerShift: number | null;
};

export type PlaceFieldConflicts = {
	address: boolean;
	ward: boolean;
	quadrant: boolean;
	notes: boolean;
};

export type PlaceSheetSnapshot = {
	hasIdColumn: boolean;
	hasPriorityColumn: boolean;
	hasSendColumn: boolean;
	hasStatusColumn: boolean;
	rows: PlaceSheetRow[];
	allRowsHaveIds: boolean;
	canSyncUpdate: boolean;
	notes: string | null;
	conflicts: PlaceFieldConflicts;
};

const cellStr = (v: unknown): string => (v === null || v === undefined ? '' : String(v).trim());

/** Formats a raw checkbox cell into the exact `expect` string `writeRow` checks against Sheets. */
function checkboxExpect(raw: unknown): string {
	if (typeof raw === 'boolean') return raw ? 'TRUE' : 'FALSE';
	const s = cellStr(raw);
	if (!s) return '';
	const upper = s.toUpperCase();
	if (upper === 'TRUE' || upper === 'FALSE') return upper;
	return s;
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
 * read's `import_row` plus any active `sheet_write` rows overlaid in order.
 * Works for both single-row and multi-row places, and synthesizes one row in
 * the local preview (`VHQ_DEV=newlook`) where `Places` is seeded in memory.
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
	const hasIdColumn = local || Boolean(cols && columnOf(cols, ID_HEADER, PLACES_TAB) !== undefined);
	const hasPriorityColumn = local || Boolean(cols && columnOf(cols, PRIORITY_HEADER, PLACES_TAB) !== undefined);
	const hasSendColumn = local || Boolean(cols && columnOf(cols, SEND_HEADER, PLACES_TAB) !== undefined);
	const hasStatusColumn = local || Boolean(cols && columnOf(cols, STATUS_HEADER, PLACES_TAB) !== undefined);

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
			const idCol = columnOf(cols, ID_HEADER, PLACES_TAB);
			const addrCol = columnOf(cols, 'Address', PLACES_TAB);
			const areaCol = columnOf(cols, 'Area', PLACES_TAB);
			const quadCol = columnOf(cols, 'Quadrant', PLACES_TAB);
			const notesCol = columnOf(cols, 'Notes', PLACES_TAB);
			const priCol = columnOf(cols, PRIORITY_HEADER, PLACES_TAB);
			const sendCol = columnOf(cols, SEND_HEADER, PLACES_TAB);
			const spotsCol = columnOf(cols, SPOTS_PER_SHIFT_HEADER, PLACES_TAB);

			const importRows = await scoped.select(
				schema.import_row,
				and(eq(schema.import_row.run_id, latest.id), eq(schema.import_row.tab, PLACES_TAB))
			);

			for (const r of importRows) {
				const rowName = cellStr(r.cells[nameCol]);
				if (!rowName || norm(rowName) !== norm(targetName)) continue;
				const sheetId = idCol !== undefined ? cellStr(r.cells[idCol]) || null : null;
				const base: PlaceSheetRow = {
					rowNumber: r.row_number,
					sheetId,
					name: rowName,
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
							: null
				};
				if (sheetId) {
					overlayWritesOnPlaceRow(base, activeWrites.filter((w) => w.sheet_id === sheetId));
				}
				rows.push(base);
			}
		}
	}

	// Brand-new place added by `addPlace` before the next read, or local preview seeded in memory.
	if (rows.length === 0) {
		const rowWrites = activeWrites.filter(
			(w) => w.record_key === recordKey || (target.row.sheet_id && w.sheet_id === target.row.sheet_id)
		);
		const appendWrite = rowWrites.find((w) => w.kind === 'append');
		if (local || (hasIdColumn && target.row.sheet_id && appendWrite)) {
			const sheetId = target.row.sheet_id ?? (local ? recordKey : null);
			const synth: PlaceSheetRow = {
				rowNumber: target.row.source_row || 0,
				sheetId,
				name: targetName,
				address: target.row.address ?? '',
				area: target.row.area ?? '',
				quadrant: target.kind === 'place' ? (target.row.quadrant ?? '') : '',
				notes: target.kind === 'event' ? (target.row.notes ?? '') : '',
				priority: Boolean(target.row.priority),
				priorityRaw: target.row.priority ? 'TRUE' : 'FALSE',
				shown: target.kind === 'place' ? target.row.send_volunteers : target.row.bookable,
				shownRaw: (target.kind === 'place' ? target.row.send_volunteers : target.row.bookable) ? 'TRUE' : 'FALSE',
				spotsPerShift: null
			};
			overlayWritesOnPlaceRow(synth, rowWrites);
			rows.push(synth);
		}
	}

	rows.sort((a, b) => a.rowNumber - b.rowNumber);

	const allRowsHaveIds = rows.length > 0 && rows.every((r) => Boolean(r.sheetId));
	const canSyncUpdate = !synced || local || (hasIdColumn && allRowsHaveIds);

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
		hasIdColumn,
		hasPriorityColumn,
		hasSendColumn,
		hasStatusColumn,
		rows,
		allRowsHaveIds,
		canSyncUpdate,
		notes,
		conflicts
	};
}

function overlayWritesOnPlaceRow(row: PlaceSheetRow, writes: readonly (typeof schema.sheet_write.$inferSelect)[]): void {
	for (const w of writes) {
		const c = w.cells as Cells;
		if ('Name' in c) row.name = cellStr(c.Name);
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

function editInSpreadsheetWhy(name: string): string {
	return `Not saved. Edit ${name} on the Places tab of the spreadsheet for now.`;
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
		const hasIdColumn = local || Boolean(cols && columnOf(cols, ID_HEADER, PLACES_TAB) !== undefined);
		const hasStatusColumn = local || Boolean(cols && columnOf(cols, STATUS_HEADER, PLACES_TAB) !== undefined);
		const hasSendColumn = local || !cols || columnOf(cols, SEND_HEADER, PLACES_TAB) !== undefined;
		const sheetId = synced ? newSheetId() : null;

		const batch = newBatch();
		const words = `Added ${name}.`;
		const { row: inserted, change } = await insertTracked(t, org.id, { by, batch, words }, 'place', {
			source_key: key,
			source_row: 0,
			sheet_id: hasIdColumn ? sheetId : null,
			name,
			address: address ?? null,
			area: wardParsed.area,
			quadrant: quadParsed.quadrant,
			days: null,
			send_volunteers: true,
			priority: false,
			archived: false
		});

		if (synced && sheetId) {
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
				sheetId,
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

	if (result.ok && queued) await flushIfReady(db, org, now);
	return result;
};

const editPlace: SaveRun = async ({ db, org, by, now }, form): Promise<Saved> => {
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
	const result = await inGroup(db, org.id, async (t): Promise<Saved> => {
		const loaded = await loadEditableLocation(t, org.id, key);
		if (!loaded.ok) return loaded;

		const { name } = loaded;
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
		if (synced && !snap.canSyncUpdate) {
			return { ok: false, why: editInSpreadsheetWhy(name) };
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
				if (!row.sheetId) continue;
				const cells: Cells = {};
				const expect: Cells = { Name: row.name };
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
					sheetId: row.sheetId,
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

	if (result.ok && queued) await flushIfReady(db, org, now);
	return result;
};

const placePriority: SaveRun = async ({ db, org, by, now }, form): Promise<Saved> => {
	if (!canChange(org.mode)) return { ok: false, why: READ_ONLY_WHY };

	const key = text(form.get('place')) ?? '';
	const on = parseBoolField(form.get('on'));
	if (on === null) return { ok: false, why: 'Not saved. Choose whether the priority star is on or off.' };

	let queued = false;
	const result = await inGroup(db, org.id, async (t): Promise<Saved> => {
		const loaded = await loadEditableLocation(t, org.id, key);
		if (!loaded.ok) return loaded;

		const { name } = loaded;
		const synced = writesWorkbook(org.mode);
		const snap = await readPlaceSheetState(t, org, loaded);
		if (synced && !snap.canSyncUpdate) {
			return { ok: false, why: editInSpreadsheetWhy(name) };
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
				if (!row.sheetId) continue;
				if (same(row.priorityRaw, want)) continue;
				await queueWrite(t, org.id, {
					tab: PLACES_TAB,
					sheetId: row.sheetId,
					kind: 'update',
					cells: { [PRIORITY_HEADER]: want },
					expect: { Name: row.name, [PRIORITY_HEADER]: row.priorityRaw },
					recordKey: key,
					about: `${name}: Priority`,
					record: { ...(updatedRow ?? loaded.row), _place_batch: batch }
				});
				queued = true;
			}
		}

		return { ok: true, words: `Saved. ${words}`, change: done?.change };
	});

	if (result.ok && queued) await flushIfReady(db, org, now);
	return result;
};

const showPlace: SaveRun = async ({ db, org, by, now }, form): Promise<Saved> => {
	if (!canChange(org.mode)) return { ok: false, why: READ_ONLY_WHY };

	const key = text(form.get('place')) ?? '';
	const on = parseBoolField(form.get('on'));
	if (on === null) return { ok: false, why: 'Not saved. Choose whether volunteers can see the location.' };

	let queued = false;
	const result = await inGroup(db, org.id, async (t): Promise<Saved> => {
		const loaded = await loadEditableLocation(t, org.id, key);
		if (!loaded.ok) return loaded;

		const { name } = loaded;
		const synced = writesWorkbook(org.mode);
		const snap = await readPlaceSheetState(t, org, loaded);
		if (synced && !snap.canSyncUpdate) {
			return { ok: false, why: editInSpreadsheetWhy(name) };
		}
		if (synced && !snap.hasSendColumn) {
			return { ok: false, why: 'Not saved. The Places tab in the spreadsheet does not have an Info is in Order column yet.' };
		}

		const currentlyShown = loaded.kind === 'place' ? loaded.row.send_volunteers : loaded.row.bookable;
		const rowsNeedWrite = snap.rows.some((r) => r.shown !== on);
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
		const openUpcomingShifts = upcomingShifts.filter((s) => s.spots - (bookedByShift.get(s.source_key) ?? 0) > 0).length;

		const batch = newBatch();
		let words: string;
		if (on) {
			const backLead =
				openUpcomingShifts > 0
					? `${name} is back on the schedule. Volunteers can see ${plural(openUpcomingShifts, 'open shift', 'open shifts')} at ${name}.`
					: `${name} is back on the schedule, with no open shifts yet.`;
			const backNote = synced
				? ` Any unbooked automatic shifts the spreadsheet removed while ${name} was off do not come back by turning ${name} back on; tick Display Shifts (in Shifts tab) on the Places tab of the spreadsheet to add automatic shifts back.`
				: '';
			words = `${backLead}${backNote}`;
		} else {
			const hideLead =
				openUpcomingShifts > 0
					? `Volunteers will stop seeing ${plural(openUpcomingShifts, 'open shift', 'open shifts')} at ${name}.`
					: `Volunteers will stop seeing ${possessive(name)} open shifts.`;
			const stayNote =
				bookedNames.length > 0
					? ` ${joinNames(bookedNames)} ${bookedNames.length === 1 ? 'stays' : 'stay'} booked.`
					: ' Everyone booked stays booked.';
			const scriptWarning = synced
				? ` Within about five minutes, the spreadsheet removes unbooked automatic shifts at ${name}, and putting ${name} back on the schedule will not bring removed automatic shifts back. Tick Display Shifts (in Shifts tab) on the Places tab of the spreadsheet to add automatic shifts back.`
				: '';
			words = `${hideLead}${stayNote}${scriptWarning}`;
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
				if (!row.sheetId) continue;
				// A removed time row holds Info is in Order off with Spots per shift 0: keep it off when showing the location again.
				if (on && row.spotsPerShift === 0 && !row.shown) continue;
				if (same(row.shownRaw, want)) continue;
				await queueWrite(t, org.id, {
					tab: PLACES_TAB,
					sheetId: row.sheetId,
					kind: 'update',
					cells: { [SEND_HEADER]: want },
					expect: { Name: row.name, [SEND_HEADER]: row.shownRaw },
					recordKey: key,
					about: `${name}: ${SEND_HEADER}`,
					record: { ...(updatedRow ?? loaded.row), _place_batch: batch }
				});
				queued = true;
			}
		}

		return { ok: true, words, change: done?.change };
	});

	if (result.ok && queued) await flushIfReady(db, org, now);
	return result;
};

type PlannedPlaceRestore = {
	sheetId: string;
	recordKey: string;
	cells: Cells;
	expect: Cells;
	about: string;
};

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
				if (!(await replaceUntried(t, org.id, { tab: PLACES_TAB, sheetId: u.sheetId, cells: u.cells, expect: u.expect }))) {
					await queueWrite(t, org.id, {
						tab: PLACES_TAB,
						sheetId: u.sheetId,
						kind: 'update',
						cells: u.cells,
						expect: u.expect,
						recordKey: u.recordKey,
						about: u.about
					});
				}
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
					(l.after?.name ?? l.before?.name ?? l.after?.event ?? l.before?.event ?? 'The location')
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

				// 2. Undoing editPlace / placePriority / showPlace across every row written in this batch.
				const updates = batchWrites.filter((w) => w.kind === 'update');
				for (const w of updates) {
					if (isUntried(w)) {
						deleteWriteIds.push(w.id);
						continue;
					}
					const headers = Object.keys(w.cells as Cells);
					if (headers.length === 0) continue;
					const known = await knownCells(t, org.id, PLACES_TAB, w.sheet_id, ['Name', ...headers]);
					const restoreCells: Cells = {};
					const expectNow: Cells = {};
					if (known.Name) expectNow.Name = known.Name;
					else if (w.expect?.Name) expectNow.Name = w.expect.Name;

					for (const h of headers) {
						const writtenVal = (w.cells as Cells)[h];
						const currentKnown = h in known ? known[h] : writtenVal;
						if (!same(currentKnown, writtenVal)) {
							return `Not undone. ${h} for ${placeName} changed in the spreadsheet since, so the app cannot put the old value back.`;
						}
						const prevVal = w.expect && h in w.expect ? w.expect[h] : '';
						restoreCells[h] = prevVal;
						expectNow[h] = currentKnown;
						if (h === SEND_HEADER && same(writtenVal, 'FALSE') && same(prevVal, 'TRUE')) {
							landedHidePlaceName = placeName;
						}
					}
					plannedUpdates.push({
						sheetId: w.sheet_id,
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
			words: `Put ${landedHidePlaceName} back on the schedule. Any unbooked automatic shifts the spreadsheet already removed do not come back with Undo; tick Display Shifts (in Shifts tab) on the Places tab of the spreadsheet to add automatic shifts back.`
		};
	}
	return { ok: true, words: UNDONE };
};

const undoSave: SaveRun = (at, form) => undoPlaceSave(at.db, at.org, at.by, at.now, text(form.get('change')) ?? '');

export const placeSaves: Partial<Record<SaveName, SaveRun>> = {
	addPlace,
	editPlace,
	placePriority,
	showPlace,
	undo: undoSave
};
