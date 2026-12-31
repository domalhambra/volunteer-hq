/**
 * Saves on shifts for `/next/schedule`:
 *   - `addShift`: add open Shifts rows across one or more upcoming days
 *   - `shiftTime`: move a shift's Start and End on every active row
 *   - `shiftSpots`: add open rows, or mark empty rows Cancelled (never delete, never drop a volunteer)
 *   - `shiftPriority`: toggle Pinned Priority on every active row of a shift
 *   - `leaveEmpty`: mark an empty shift as intentionally left empty (app-only snooze)
 *   - Undo for all five, all-or-nothing while every touched row is still untouched.
 *
 * Never deletes a workbook row, never writes a formula column, never logs a cell value.
 */
import { and, eq, gt, inArray, isNull } from 'drizzle-orm';
import type { SaveName, Saved } from '../../../next/saves';
import { HOLDS_SPOT } from '../../db/schema';
import * as schema from '../../db/schema';
import type { Db } from '../../db/client';
import { forOrg } from '../../db/scope';
import { freeRows } from '../../app/book';
import { inGroup, insertTracked, newBatch, undo, updateTracked, type ChangeRow } from '../../app/history';
import { canChange, writesWorkbook } from '../../app/mode';
import { knownCells, lastAppValue, queueWrite, replaceUntried, same, shiftsHas } from '../../sync/outbox';
import { newSheetId, type Cells } from '../../sync/sheets';
import { clockCell, dateCell, rowIdOf } from '../../sync/shiftCells';
import { parseYes, shiftEnd } from '../../../workbook/cells';
import { shiftKey } from '../../../workbook/keys';
import { SHIFT_PRIORITY_HEADER, SHIFT_SOURCE_HEADER } from '../../../workbook/shape';
import { zonedInstant } from '../../../schedule/dates';
import { joinNames, plural, shiftRangeWords, shortDayWords } from '../words';
import type { SaveContext, SaveRun } from './index';
import { runNextUndo } from './personUndo';
import {
	filled,
	flushIfReady,
	isLocalPreview,
	parseDay,
	parsePosInt,
	placeNameOf,
	text,
	todayFor
} from './sheetHelpers';

const READ_ONLY_WHY = 'Not saved. Make changes directly in the spreadsheet while the group is read-only.';
const UNDONE = 'Undone. The change was taken back.';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const MAX_SPOTS = 50;

export const SNOOZE_PREFIX = 'opened:';

type ShiftRow = typeof schema.shift.$inferSelect;
type BookingRow = typeof schema.booking.$inferSelect;

function parseClock(raw: FormDataEntryValue | null): string | null {
	const s = text(raw);
	if (!s || !HHMM_RE.test(s)) return null;
	return s;
}

function parseBool(raw: FormDataEntryValue | null): boolean | null {
	if (typeof raw !== 'string') return null;
	const s = raw.trim().toLowerCase();
	if (s === '1' || s === 'true' || s === 'yes' || s === 'on') return true;
	if (s === '0' || s === 'false' || s === 'no' || s === 'off' || s === '') return false;
	return null;
}

function timesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
	return aStart < shiftEnd(bStart, bEnd) && bStart < shiftEnd(aStart, aEnd);
}

/** Active row IDs on Shifts for one shift: all free open rows plus every held booking's row ID. */
function activeRowIds(shift: ShiftRow, bookingsOnShift: readonly BookingRow[]): {
	free: string[];
	booked: string[];
	all: string[];
	missingBookedId: boolean;
} {
	const free = freeRows(shift, bookingsOnShift as BookingRow[]);
	const held = bookingsOnShift.filter((b) => HOLDS_SPOT.includes(b.state));
	const booked: string[] = [];
	let missingBookedId = false;
	for (const b of held) {
		const id = rowIdOf(b);
		if (!id) missingBookedId = true;
		else booked.push(id);
	}
	const all = [...new Set([...free, ...booked])];
	return { free, booked, all, missingBookedId };
}

async function hasShiftsColumn(t: Db, org: SaveContext['org'], header: string): Promise<boolean> {
	if (isLocalPreview(org)) return true;
	return shiftsHas(t, org.id, header);
}

async function resolveLocation(
	t: Db,
	orgId: string,
	key: string
): Promise<
	| { ok: true; kind: 'place'; key: string; name: string; eventDate: null }
	| { ok: true; kind: 'event'; key: string; name: string; eventDate: string }
	| { ok: false; why: string }
> {
	const scoped = forOrg(t, orgId);
	if (!key) return { ok: false, why: 'Not saved. Choose a location for the shift.' };
	const [pl] = await scoped.select(schema.place, eq(schema.place.source_key, key));
	if (pl && !pl.archived) {
		return { ok: true, kind: 'place', key: pl.source_key, name: pl.name, eventDate: null };
	}
	const [ev] = await scoped.select(schema.event, eq(schema.event.source_key, key));
	if (ev && !ev.archived && filled(ev.event)) {
		return { ok: true, kind: 'event', key: ev.source_key, name: ev.event.trim(), eventDate: ev.date };
	}
	return { ok: false, why: 'Not saved. Choose a location on the schedule.' };
}

function buildNewShiftRowCells(input: {
	date: string;
	start: string;
	end: string;
	location: string;
	hasSource: boolean;
	hasPriority: boolean;
	priority: boolean;
}): Cells {
	const cells: Cells = {
		Date: dateCell(input.date),
		Start: clockCell(input.start),
		End: clockCell(input.end),
		Location: input.location
	};
	if (input.hasSource) cells[SHIFT_SOURCE_HEADER] = 'Manual';
	if (input.hasPriority) cells[SHIFT_PRIORITY_HEADER] = input.priority ? 'TRUE' : 'FALSE';
	return cells;
}

const addShift: SaveRun = async ({ db, org, by, now }, form): Promise<Saved> => {
	if (!canChange(org.mode)) return { ok: false, why: READ_ONLY_WHY };

	const placeKeyRaw = text(form.get('place')) ?? '';
	const start = parseClock(form.get('start'));
	const end = parseClock(form.get('end'));
	const spots = parsePosInt(form.get('spots'));
	const rawDays = form.getAll('day');

	if (!placeKeyRaw) return { ok: false, why: 'Not saved. Choose a location for the shift.' };
	if (!start || !end) return { ok: false, why: 'Not saved. Choose a start time and an end time.' };
	if (end <= start) return { ok: false, why: 'Not saved. The end time must be after the start time.' };
	if (spots === null || spots > MAX_SPOTS) {
		return { ok: false, why: `Not saved. Enter between 1 and ${MAX_SPOTS} volunteer spots.` };
	}

	const daySet = new Set<string>();
	for (const entry of rawDays) {
		const parsed = parseDay(entry);
		if (!parsed.ok) return { ok: false, why: 'Not saved. Choose valid dates for the shifts.' };
		if (parsed.day) daySet.add(parsed.day);
	}
	const days = [...daySet].sort();
	if (days.length === 0) return { ok: false, why: 'Not saved. Choose at least one day for the shift.' };

	const today = todayFor(org, now);
	for (const day of days) {
		if (day < today || zonedInstant(day, start, org.time_zone) <= now) {
			return {
				ok: false,
				why: `Not saved. ${shortDayWords(day)} at ${shiftRangeWords(start, end)} is in the past. Choose an upcoming day and start time.`
			};
		}
	}

	let queued = false;
	const result = await inGroup(db, org.id, async (t): Promise<Saved> => {
		const loc = await resolveLocation(t, org.id, placeKeyRaw);
		if (!loc.ok) return loc;

		if (loc.kind === 'event') {
			const wrongDay = days.find((d) => d !== loc.eventDate);
			if (wrongDay) {
				return {
					ok: false,
					why: `Not saved. ${loc.name} is a one-day event on ${shortDayWords(loc.eventDate)}.`
				};
			}
		}

		const scoped = forOrg(t, org.id);
		const samePlaceShifts = await scoped.select(
			schema.shift,
			loc.kind === 'place' ? eq(schema.shift.place_key, loc.key) : eq(schema.shift.event_key, loc.key)
		);

		const timeWords = shiftRangeWords(start, end);
		const summaryWords =
			days.length === 1
				? `Added 1 shift at ${loc.name} on ${shortDayWords(days[0])}, ${timeWords} (${plural(spots, 'spot', 'spots')}).`
				: `Added ${days.length} shifts at ${loc.name}, ${timeWords} (${plural(spots, 'spot', 'spots')} each).`;

		// Check overlaps and idempotency (two presses of the exact same Add Shifts form do one thing).
		const exactExisting: ShiftRow[] = [];
		for (const day of days) {
			const onDay = samePlaceShifts.filter((s) => s.date === day);
			const exact = onDay.find((s) => s.start_time === start && s.end_time === end && s.spots === spots);
			const clash = onDay.find((s) => timesOverlap(start, end, s.start_time, s.end_time));
			if (exact && !onDay.some((s) => s.source_key !== exact.source_key && timesOverlap(start, end, s.start_time, s.end_time))) {
				exactExisting.push(exact);
			} else if (clash) {
				return {
					ok: false,
					why: `Not saved. ${loc.name} already has a shift on ${shortDayWords(day)}, ${shiftRangeWords(clash.start_time, clash.end_time)} that overlaps ${timeWords}.`
				};
			}
		}

		if (exactExisting.length === days.length) {
			// Only treat as idempotent repeat if every matched shift was added via the app and not undone.
			const keys = exactExisting.map((s) => s.source_key);
			const historyRows = await scoped.select(
				schema.change,
				and(eq(schema.change.table_name, 'shift'), inArray(schema.change.record_key, keys), isNull(schema.change.undone_at))
			);
			const addedByApp = new Set(
				historyRows.filter((h) => h.before === null && h.after !== null && !h.undoes).map((h) => h.record_key)
			);
			if (keys.every((k) => addedByApp.has(k))) {
				return { ok: true, words: summaryWords };
			}
			const firstDay = days[0];
			return {
				ok: false,
				why: `Not saved. ${loc.name} already has a shift on ${shortDayWords(firstDay)}, ${timeWords}.`
			};
		}

		if (exactExisting.length > 0) {
			const first = exactExisting[0];
			return {
				ok: false,
				why: `Not saved. ${loc.name} already has a shift on ${shortDayWords(first.date)}, ${timeWords}.`
			};
		}

		const synced = writesWorkbook(org.mode);
		const hasSource = synced ? await hasShiftsColumn(t, org, SHIFT_SOURCE_HEADER) : false;
		const hasPriority = synced ? await hasShiftsColumn(t, org, SHIFT_PRIORITY_HEADER) : false;
		const batch = newBatch();
		let firstChange: string | undefined;

		for (const day of days) {
			const key = shiftKey(loc.key, day, start, end);
			const newIds = synced ? Array.from({ length: spots }, () => newSheetId()) : [];
			const rowWords = `Added ${loc.name} on ${shortDayWords(day)}, ${timeWords} (${plural(spots, 'spot', 'spots')}).`;
			const { change } = await insertTracked(t, org.id, { by, batch, words: rowWords }, 'shift', {
				source_key: key,
				source_row: 0,
				sheet_id: newIds[0] ?? null,
				place_key: loc.kind === 'place' ? loc.key : null,
				event_key: loc.kind === 'event' ? loc.key : null,
				date: day,
				start_time: start,
				end_time: end,
				spots,
				priority: false,
				open_sheet_ids: synced ? newIds : null
			});
			firstChange ??= change;

			if (synced) {
				const cells = buildNewShiftRowCells({
					date: day,
					start,
					end,
					location: loc.name,
					hasSource,
					hasPriority,
					priority: false
				});
				for (const sheetId of newIds) {
					await queueWrite(t, org.id, {
						tab: 'Shifts',
						sheetId,
						kind: 'append',
						recordKey: key,
						cells,
						about: `New shift: ${loc.name}, ${shortDayWords(day)}, ${timeWords}`
					});
				}
				queued = true;
			}
		}

		return { ok: true, words: summaryWords, change: firstChange };
	});

	if (result.ok && queued) await flushIfReady(db, org, now);
	return result;
};

const shiftTime: SaveRun = async ({ db, org, by, now }, form): Promise<Saved> => {
	if (!canChange(org.mode)) return { ok: false, why: READ_ONLY_WHY };

	const key = text(form.get('shift')) ?? '';
	const start = parseClock(form.get('start'));
	const end = parseClock(form.get('end'));
	if (!key) return { ok: false, why: 'Not saved. Choose a shift to edit.' };
	if (!start || !end) return { ok: false, why: 'Not saved. Choose a start time and an end time.' };
	if (end <= start) return { ok: false, why: 'Not saved. The end time must be after the start time.' };

	let queued = false;
	const result = await inGroup(db, org.id, async (t): Promise<Saved> => {
		const scoped = forOrg(t, org.id);
		const [shift] = await scoped.select(schema.shift, eq(schema.shift.source_key, key));
		if (!shift) return { ok: false, why: 'Not saved. That shift is not on the schedule.' };

		const locName = await placeNameOf(t, org.id, shift);
		const dayLabel = shortDayWords(shift.date);
		const oldRange = shiftRangeWords(shift.start_time, shift.end_time);
		const newRange = shiftRangeWords(start, end);

		if (zonedInstant(shift.date, shift.start_time, org.time_zone) <= now) {
			return { ok: false, why: `Not saved. The shift at ${locName} on ${dayLabel} has already started.` };
		}
		if (zonedInstant(shift.date, start, org.time_zone) <= now) {
			return { ok: false, why: `Not saved. ${dayLabel} at ${newRange} is in the past. Choose a later start time.` };
		}

		// Idempotency: two presses with the same Start and End do one thing.
		if (shift.start_time === start && shift.end_time === end) {
			return { ok: true, words: `${locName} on ${dayLabel} is already scheduled for ${newRange}.` };
		}

		// Check overlap with other shifts at the same location on the same day.
		const sameDayAtPlace = (
			await scoped.select(
				schema.shift,
				shift.place_key
					? and(eq(schema.shift.place_key, shift.place_key), eq(schema.shift.date, shift.date))
					: and(eq(schema.shift.event_key, shift.event_key!), eq(schema.shift.date, shift.date))
			)
		).filter((s) => s.source_key !== shift.source_key);
		const placeClash = sameDayAtPlace.find((s) => timesOverlap(start, end, s.start_time, s.end_time));
		if (placeClash) {
			return {
				ok: false,
				why: `Not saved. ${locName} already has a shift on ${dayLabel}, ${shiftRangeWords(placeClash.start_time, placeClash.end_time)} that overlaps ${newRange}.`
			};
		}

		const bookingsOnShift = await scoped.select(schema.booking, eq(schema.booking.shift_key, shift.source_key));
		const heldBookings = bookingsOnShift.filter((b) => HOLDS_SPOT.includes(b.state));

		// Check overlap for every booked volunteer against their other shifts on the same day.
		const bookedNames: string[] = [];
		if (heldBookings.length > 0) {
			const personKeys = [...new Set(heldBookings.map((b) => b.person_key))];
			const [people, otherBookings] = await Promise.all([
				scoped.select(schema.person, inArray(schema.person.source_key, personKeys)),
				scoped.select(schema.booking, inArray(schema.booking.person_key, personKeys))
			]);
			const personByKey = new Map(people.map((p) => [p.source_key, p.name?.trim() || 'Volunteer']));
			const otherShiftKeys = [
				...new Set(
					otherBookings
						.filter((b) => HOLDS_SPOT.includes(b.state) && b.shift_key !== shift.source_key)
						.map((b) => b.shift_key)
				)
			];
			const otherShifts = otherShiftKeys.length
				? await scoped.select(schema.shift, inArray(schema.shift.source_key, otherShiftKeys))
				: [];
			const otherShiftByKey = new Map(otherShifts.map((s) => [s.source_key, s]));

			for (const b of heldBookings) {
				const name = personByKey.get(b.person_key) ?? 'Volunteer';
				bookedNames.push(name);
				for (const ob of otherBookings) {
					if (ob.person_key !== b.person_key || !HOLDS_SPOT.includes(ob.state) || ob.shift_key === shift.source_key) {
						continue;
					}
					const os = otherShiftByKey.get(ob.shift_key);
					if (!os || os.date !== shift.date) continue;
					if (timesOverlap(start, end, os.start_time, os.end_time)) {
						const otherPlace = await placeNameOf(t, org.id, os);
						return {
							ok: false,
							why: `Not saved. ${name} is also booked at ${otherPlace} on ${dayLabel}, ${shiftRangeWords(os.start_time, os.end_time)}, which overlaps ${newRange}.`
						};
					}
				}
			}
		}

		const synced = writesWorkbook(org.mode);
		const rows = activeRowIds(shift, bookingsOnShift);
		if (synced && (rows.missingBookedId || rows.all.length === 0)) {
			return {
				ok: false,
				why: `Not saved. One or more rows for ${locName} on ${dayLabel} have no row ID on Shifts yet.`
			};
		}

		const hasEndCol = synced ? await hasShiftsColumn(t, org, 'End') : false;
		const startCellVal = clockCell(start);
		const endCellVal = clockCell(end);
		const oldStartCell = clockCell(shift.start_time);
		const oldEndCell = shift.end_time ? clockCell(shift.end_time) : '';

		const tellNote =
			bookedNames.length > 0 ? ` No email says the time changed, so tell ${joinNames(bookedNames)} about the new time.` : '';
		const words = `Changed ${locName} on ${dayLabel} from ${oldRange} to ${newRange}.${tellNote}`;
		const batch = newBatch();

		const done = await updateTracked(t, org.id, { by, batch, words }, 'shift', shift.source_key, {
			start_time: start,
			end_time: end
		});

		if (synced) {
			const bookedRowSet = new Set(rows.booked);
			const bookingByRow = new Map<string, BookingRow>();
			for (const b of heldBookings) {
				const rid = rowIdOf(b);
				if (rid) bookingByRow.set(rid, b);
			}
			for (const sheetId of rows.all) {
				const known = await knownCells(t, org.id, 'Shifts', sheetId, hasEndCol ? ['Start', 'End'] : ['Start']);
				const cells: Cells = { Start: startCellVal };
				const expect: Cells = { Start: known.Start ?? oldStartCell };
				if (hasEndCol) {
					cells.End = endCellVal;
					expect.End = known.End ?? oldEndCell;
				}
				const recordKey = bookedRowSet.has(sheetId) ? (bookingByRow.get(sheetId)?.source_key ?? shift.source_key) : shift.source_key;
				if (!(await replaceUntried(t, org.id, { tab: 'Shifts', sheetId, cells, expect }))) {
					await queueWrite(t, org.id, {
						tab: 'Shifts',
						sheetId,
						kind: 'update',
						recordKey,
						cells,
						expect,
						about: `Time change: ${locName}, ${dayLabel}, ${oldRange} to ${newRange}`
					});
				}
			}
			queued = true;
		}

		return { ok: true, words, change: done?.change };
	});

	if (result.ok && queued) await flushIfReady(db, org, now);
	return result;
};

const shiftSpots: SaveRun = async ({ db, org, by, now }, form): Promise<Saved> => {
	if (!canChange(org.mode)) return { ok: false, why: READ_ONLY_WHY };

	const key = text(form.get('shift')) ?? '';
	const spots = parsePosInt(form.get('spots'));
	if (!key) return { ok: false, why: 'Not saved. Choose a shift to update.' };
	if (spots === null || spots > MAX_SPOTS) {
		return { ok: false, why: `Not saved. A shift can have between 1 and ${MAX_SPOTS} spots.` };
	}

	let queued = false;
	const result = await inGroup(db, org.id, async (t): Promise<Saved> => {
		const scoped = forOrg(t, org.id);
		const [shift] = await scoped.select(schema.shift, eq(schema.shift.source_key, key));
		if (!shift) return { ok: false, why: 'Not saved. That shift is not on the schedule.' };

		const locName = await placeNameOf(t, org.id, shift);
		const dayLabel = shortDayWords(shift.date);
		const timeWords = shiftRangeWords(shift.start_time, shift.end_time);

		if (zonedInstant(shift.date, shift.start_time, org.time_zone) <= now) {
			return { ok: false, why: `Not saved. The shift at ${locName} on ${dayLabel} has already started.` };
		}

		const bookingsOnShift = await scoped.select(schema.booking, eq(schema.booking.shift_key, shift.source_key));
		const bookedCount = bookingsOnShift.filter((b) => HOLDS_SPOT.includes(b.state)).length;
		if (spots < bookedCount) {
			return {
				ok: false,
				why: `Not saved. ${plural(bookedCount, 'volunteer is', 'volunteers are')} booked at ${locName} on ${dayLabel}, so spots cannot go below ${bookedCount}.`
			};
		}

		const words = `Updated ${locName} on ${dayLabel}, ${timeWords} to ${plural(spots, 'spot', 'spots')}.`;
		// Idempotency: two presses for the same spot count do one thing.
		if (shift.spots === spots) {
			return { ok: true, words };
		}

		const synced = writesWorkbook(org.mode);
		const delta = spots - shift.spots;
		const existingOpen = shift.open_sheet_ids ?? (shift.sheet_id ? [shift.sheet_id] : []);
		const batch = newBatch();

		if (delta > 0) {
			const hasSource = synced ? await hasShiftsColumn(t, org, SHIFT_SOURCE_HEADER) : false;
			const hasPriority = synced ? await hasShiftsColumn(t, org, SHIFT_PRIORITY_HEADER) : false;
			const addedIds = synced ? Array.from({ length: delta }, () => newSheetId()) : [];
			const nextOpen = synced ? [...existingOpen, ...addedIds] : shift.open_sheet_ids;

			const done = await updateTracked(t, org.id, { by, batch, words }, 'shift', shift.source_key, {
				spots,
				open_sheet_ids: nextOpen
			});

			if (synced) {
				const cells = buildNewShiftRowCells({
					date: shift.date,
					start: shift.start_time,
					end: shift.end_time,
					location: locName,
					hasSource,
					hasPriority,
					priority: shift.priority
				});
				for (const sheetId of addedIds) {
					await queueWrite(t, org.id, {
						tab: 'Shifts',
						sheetId,
						kind: 'append',
						recordKey: shift.source_key,
						cells,
						about: `Added spot: ${locName}, ${dayLabel}, ${timeWords}`
					});
				}
				queued = true;
			}
			return { ok: true, words, change: done?.change };
		}

		// Reducing spots: mark empty open rows Cancelled, never deleting rows and never touching booked rows.
		const removeCount = -delta;
		const free = freeRows(shift, bookingsOnShift);
		if (synced && free.length < removeCount) {
			return {
				ok: false,
				why: `Not saved. Not enough open rows with IDs are available on Shifts for ${locName} on ${dayLabel}.`
			};
		}
		const toCancel = synced ? free.slice(free.length - removeCount) : [];
		const cancelSet = new Set(toCancel);
		const nextOpen = synced ? existingOpen.filter((id) => !cancelSet.has(id)) : shift.open_sheet_ids;

		const done = await updateTracked(t, org.id, { by, batch, words }, 'shift', shift.source_key, {
			spots,
			open_sheet_ids: nextOpen
		});

		if (synced) {
			for (const sheetId of toCancel) {
				await queueWrite(t, org.id, {
					tab: 'Shifts',
					sheetId,
					kind: 'update',
					recordKey: shift.source_key,
					cells: { Status: 'Cancelled' },
					expect: { Volunteer: '', Status: '' },
					about: `Removed open spot: ${locName}, ${dayLabel}, ${timeWords}`
				});
			}
			queued = true;
		}
		return { ok: true, words, change: done?.change };
	});

	if (result.ok && queued) await flushIfReady(db, org, now);
	return result;
};

const shiftPriority: SaveRun = async ({ db, org, by, now }, form): Promise<Saved> => {
	if (!canChange(org.mode)) return { ok: false, why: READ_ONLY_WHY };

	const key = text(form.get('shift')) ?? '';
	const on = parseBool(form.get('on'));
	if (!key) return { ok: false, why: 'Not saved. Choose a shift to update.' };
	if (on === null) return { ok: false, why: 'Not saved. Choose whether priority is on or off.' };

	let queued = false;
	const result = await inGroup(db, org.id, async (t): Promise<Saved> => {
		const scoped = forOrg(t, org.id);
		const [shift] = await scoped.select(schema.shift, eq(schema.shift.source_key, key));
		if (!shift) return { ok: false, why: 'Not saved. That shift is not on the schedule.' };

		const locName = await placeNameOf(t, org.id, shift);
		const dayLabel = shortDayWords(shift.date);
		const timeWords = shiftRangeWords(shift.start_time, shift.end_time);

		if (zonedInstant(shift.date, shift.start_time, org.time_zone) <= now) {
			return { ok: false, why: `Not saved. The shift at ${locName} on ${dayLabel} has already started.` };
		}

		const synced = writesWorkbook(org.mode);
		if (synced && !(await hasShiftsColumn(t, org, SHIFT_PRIORITY_HEADER))) {
			return {
				ok: false,
				why: 'Not saved. The Shifts tab in the spreadsheet does not have a Pinned Priority column yet.'
			};
		}

		// Determine if the location itself is a priority location (◆).
		let placeIsPriority = shift.place_priority ?? null;
		if (placeIsPriority === null) {
			if (shift.place_key) {
				const [pl] = await scoped.select(schema.place, eq(schema.place.source_key, shift.place_key));
				placeIsPriority = Boolean(pl?.priority);
			} else if (shift.event_key) {
				const [ev] = await scoped.select(schema.event, eq(schema.event.source_key, shift.event_key));
				placeIsPriority = Boolean(ev?.priority);
			} else {
				placeIsPriority = false;
			}
		}

		const words = on
			? `Marked ${locName} on ${dayLabel}, ${timeWords} as a priority shift.`
			: placeIsPriority
				? `Removed the pinned shift star on ${locName} on ${dayLabel}, ${timeWords}. ${locName} is still a priority location.`
				: `Removed priority from ${locName} on ${dayLabel}, ${timeWords}.`;

		// Idempotency: two presses for the same priority state do one thing.
		if (shift.priority === on) {
			return { ok: true, words };
		}

		const bookingsOnShift = await scoped.select(schema.booking, eq(schema.booking.shift_key, shift.source_key));
		const rows = activeRowIds(shift, bookingsOnShift);
		if (synced && (rows.missingBookedId || rows.all.length === 0)) {
			return {
				ok: false,
				why: `Not saved. One or more rows for ${locName} on ${dayLabel} have no row ID on Shifts yet.`
			};
		}

		const batch = newBatch();
		const done = await updateTracked(t, org.id, { by, batch, words }, 'shift', shift.source_key, {
			priority: on
		});

		if (synced) {
			const cellVal = on ? 'TRUE' : 'FALSE';
			const defaultPrev = shift.priority ? 'TRUE' : 'FALSE';
			for (const sheetId of rows.all) {
				const known = await knownCells(t, org.id, 'Shifts', sheetId, [SHIFT_PRIORITY_HEADER]);
				const prevVal =
					SHIFT_PRIORITY_HEADER in known
						? parseYes(known[SHIFT_PRIORITY_HEADER]) === true
							? 'TRUE'
							: 'FALSE'
						: defaultPrev;
				const cells: Cells = { [SHIFT_PRIORITY_HEADER]: cellVal };
				const expect: Cells = { [SHIFT_PRIORITY_HEADER]: prevVal };
				if (!(await replaceUntried(t, org.id, { tab: 'Shifts', sheetId, cells, expect }))) {
					await queueWrite(t, org.id, {
						tab: 'Shifts',
						sheetId,
						kind: 'update',
						recordKey: shift.source_key,
						cells,
						expect,
						about: `Priority: ${locName}, ${dayLabel}, ${timeWords}`
					});
				}
			}
			queued = true;
		}

		return { ok: true, words, change: done?.change };
	});

	if (result.ok && queued) await flushIfReady(db, org, now);
	return result;
};

const leaveEmpty: SaveRun = async ({ db, org, by, now }, form): Promise<Saved> => {
	const key = text(form.get('shift')) ?? '';
	const on = parseBool(form.get('on'));
	if (!key) return { ok: false, why: 'Not saved. Choose a shift to update.' };
	if (on === null) return { ok: false, why: 'Not saved. Choose whether to leave the shift empty.' };

	return inGroup(db, org.id, async (t): Promise<Saved> => {
		const scoped = forOrg(t, org.id);
		const [shift] = await scoped.select(schema.shift, eq(schema.shift.source_key, key));
		if (!shift) return { ok: false, why: 'Not saved. That shift is not on the schedule.' };

		const locName = await placeNameOf(t, org.id, shift);
		const dayLabel = shortDayWords(shift.date);
		const timeWords = shiftRangeWords(shift.start_time, shift.end_time);
		const startInstant = zonedInstant(shift.date, shift.start_time, org.time_zone);

		if (startInstant <= now) {
			return { ok: false, why: `Not saved. The shift at ${locName} on ${dayLabel} has already started.` };
		}

		if (on) {
			const bookingsOnShift = await scoped.select(schema.booking, eq(schema.booking.shift_key, shift.source_key));
			const bookedCount = bookingsOnShift.filter((b) => HOLDS_SPOT.includes(b.state)).length;
			if (bookedCount > 0) {
				return {
					ok: false,
					why: `Not saved. ${plural(bookedCount, 'volunteer is', 'volunteers are')} booked at ${locName} on ${dayLabel}, so the shift cannot be left empty.`
				};
			}
		}

		const item = `${SNOOZE_PREFIX}${shift.source_key}`;
		const existing = await scoped.select(schema.snooze, and(eq(schema.snooze.item, item), gt(schema.snooze.until, now)));
		const active = existing[0] ?? null;

		const words = on
			? `Left ${locName} on ${dayLabel}, ${timeWords} empty.`
			: `Put ${locName} on ${dayLabel}, ${timeWords} back on open shifts.`;

		// Idempotency: two presses do one thing.
		if (on && active) return { ok: true, words };
		if (!on && !active) return { ok: true, words };

		const batch = newBatch();
		let before: Record<string, unknown> | null = null;
		let after: Record<string, unknown> | null = null;

		if (on) {
			await scoped.delete(schema.snooze, eq(schema.snooze.item, item));
			const [inserted] = await scoped.insert(schema.snooze, { item, until: startInstant });
			after = { id: inserted.id, item: inserted.item, until: inserted.until.toISOString() };
		} else if (active) {
			before = { id: active.id, item: active.item, until: active.until.toISOString() };
			await scoped.delete(schema.snooze, eq(schema.snooze.item, item));
		}

		const [chg] = await scoped.insert(schema.change, {
			at: now,
			by,
			words,
			table_name: 'snooze',
			record_key: item,
			before,
			after,
			batch
		});

		return { ok: true, words, change: chg.id };
	});
};

type PlannedShiftWrite = {
	sheetId: string;
	recordKey: string;
	cells: Cells;
	expect: Cells;
	about: string;
};

/** Undoes a `snooze` (`leaveEmpty`) batch all-or-nothing while the snooze row matches `after`. */
async function undoSnoozeBatch(db: Db, org: SaveContext['org'], by: string, now: Date, changeId: string): Promise<Saved> {
	return inGroup(db, org.id, async (t): Promise<Saved> => {
		const scoped = forOrg(t, org.id);
		const [line] = await scoped.select(schema.change, eq(schema.change.id, changeId));
		if (!line) return { ok: false, why: 'Not undone. The change record could not be found.' };
		if (line.undone_at) return { ok: false, why: 'Not undone. That change was already undone.' };
		if (line.undoes) return { ok: false, why: 'Not undone. An Undo cannot be undone. Make the change again.' };

		const item = line.record_key;
		const [current] = await scoped.select(schema.snooze, eq(schema.snooze.item, item));

		if (line.after) {
			if (!current || current.id !== line.after.id) {
				return { ok: false, why: 'Not undone. The shift status changed again since, so the app cannot put the old setting back.' };
			}
			await scoped.delete(schema.snooze, eq(schema.snooze.id, current.id));
		} else if (line.before) {
			if (current) {
				return { ok: false, why: 'Not undone. The shift was left empty again since, so the app cannot put the old setting back.' };
			}
			await scoped.insert(schema.snooze, {
				item,
				until: new Date(String(line.before.until))
			});
		}

		await scoped.update(schema.change, { undone_at: now }, eq(schema.change.id, line.id));
		await scoped.insert(schema.change, {
			at: now,
			by,
			words: `Undid: ${line.words}`,
			table_name: 'snooze',
			record_key: item,
			before: line.after,
			after: line.before,
			undoes: line.id
		});
		return { ok: true, words: UNDONE };
	});
}

function asStringArray(v: unknown): string[] {
	return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim() !== '') : [];
}

function isUntried(w: typeof schema.sheet_write.$inferSelect): boolean {
	return w.written_at === null && w.tries === 0 && w.next_try_at === null && w.held_at === null && w.given_up_at === null;
}

/**
 * Undoes any batch touching `shift` or `snooze` (all-or-nothing while every
 * affected DB row and workbook Shifts row is still untouched), and delegates
 * every other batch to `runNextUndo`.
 */
export async function undoShiftSave(db: Db, org: SaveContext['org'], by: string, now: Date, changeId: string): Promise<Saved> {
	const id = changeId.trim();
	if (!UUID_RE.test(id)) return { ok: false, why: 'Not undone. The change record could not be found.' };

	const scoped = forOrg(db, org.id);
	const [line] = await scoped.select(schema.change, eq(schema.change.id, id));
	if (!line) return { ok: false, why: 'Not undone. The change record could not be found.' };
	if (line.undoes) return { ok: false, why: 'Not undone. An Undo cannot be undone. Make the change again.' };

	const batchLines = line.batch
		? (await scoped.select(schema.change, eq(schema.change.batch, line.batch))).filter((l) => !l.undoes)
		: [line];

	if (batchLines.every((l) => l.table_name === 'snooze')) {
		return undoSnoozeBatch(db, org, by, now, id);
	}
	if (!batchLines.some((l) => l.table_name === 'shift')) {
		return runNextUndo(db, org, by, now, id);
	}

	const deleteWriteIds: string[] = [];
	const plannedUpdates: PlannedShiftWrite[] = [];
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
				if (!(await replaceUntried(t, org.id, { tab: 'Shifts', sheetId: u.sheetId, cells: u.cells, expect: u.expect }))) {
					await queueWrite(t, org.id, {
						tab: 'Shifts',
						sheetId: u.sheetId,
						kind: 'update',
						recordKey: u.recordKey,
						cells: u.cells,
						expect: u.expect,
						about: u.about
					});
				}
				queued = true;
			}
		},
		async (t, lines: ChangeRow[]): Promise<string | null> => {
			deleteWriteIds.length = 0;
			plannedUpdates.length = 0;
			const txScoped = forOrg(t, org.id);
			const synced = writesWorkbook(org.mode);
			const sw = schema.sheet_write;

			for (const l of lines) {
				if (l.table_name !== 'shift') continue;
				const shiftKeyVal = l.record_key;
				const bookingsOnShift = await txScoped.select(schema.booking, eq(schema.booking.shift_key, shiftKeyVal));
				const heldCount = bookingsOnShift.filter((b) => HOLDS_SPOT.includes(b.state)).length;

				// 1. Undoing addShift (`!before && after`)
				if (!l.before && l.after) {
					if (heldCount > 0) {
						return 'Not undone. A volunteer booked that shift since, so the shift cannot be removed.';
					}
					if (!synced) continue;
					const addedIds = asStringArray(l.after.open_sheet_ids);
					for (const sheetId of addedIds) {
						const writes = await txScoped.select(
							sw,
							and(eq(sw.tab, 'Shifts'), eq(sw.sheet_id, sheetId), isNull(sw.held_at), isNull(sw.given_up_at))
						);
						if (writes.length > 0 && writes.every(isUntried)) {
							for (const w of writes) deleteWriteIds.push(w.id);
						} else {
							const known = await knownCells(t, org.id, 'Shifts', sheetId, ['Volunteer', 'Status']);
							if (filled(known.Volunteer) || filled(known.Status)) {
								return 'Not undone. One of the added Shifts rows changed in the spreadsheet since, so the app cannot remove the shift.';
							}
							plannedUpdates.push({
								sheetId,
								recordKey: shiftKeyVal,
								cells: { Status: 'Cancelled' },
								expect: { Volunteer: '', Status: '' },
								about: 'Undo added shift'
							});
						}
					}
					continue;
				}

				if (!l.before || !l.after) continue;
				const [currentShift] = await txScoped.select(schema.shift, eq(schema.shift.source_key, shiftKeyVal));

				// 2. Undoing shiftSpots (`before.spots !== after.spots`)
				if (l.before.spots !== l.after.spots) {
					const prevSpots = Number(l.before.spots);
					if (heldCount > prevSpots) {
						return 'Not undone. A volunteer took one of the added spots since, so the spots cannot be put back.';
					}
					if (!synced) continue;
					const beforeIds = asStringArray(l.before.open_sheet_ids);
					const afterIds = asStringArray(l.after.open_sheet_ids);
					const beforeSet = new Set(beforeIds);
					const afterSet = new Set(afterIds);
					const addedIds = afterIds.filter((x) => !beforeSet.has(x));
					const cancelledIds = beforeIds.filter((x) => !afterSet.has(x));

					for (const sheetId of addedIds) {
						const writes = await txScoped.select(
							sw,
							and(eq(sw.tab, 'Shifts'), eq(sw.sheet_id, sheetId), isNull(sw.held_at), isNull(sw.given_up_at))
						);
						if (writes.length > 0 && writes.every(isUntried)) {
							for (const w of writes) deleteWriteIds.push(w.id);
						} else {
							const known = await knownCells(t, org.id, 'Shifts', sheetId, ['Volunteer', 'Status']);
							if (filled(known.Volunteer) || filled(known.Status)) {
								return 'Not undone. One of the added spot rows changed in the spreadsheet since, so the app cannot put the spots back.';
							}
							plannedUpdates.push({
								sheetId,
								recordKey: shiftKeyVal,
								cells: { Status: 'Cancelled' },
								expect: { Volunteer: '', Status: '' },
								about: 'Undo added spot'
							});
						}
					}

					for (const sheetId of cancelledIds) {
						const writes = (
							await txScoped.select(
								sw,
								and(eq(sw.tab, 'Shifts'), eq(sw.sheet_id, sheetId), isNull(sw.held_at), isNull(sw.given_up_at))
							)
						).sort((a, b) => b.created_at.getTime() - a.created_at.getTime());
						const cancelWrite = writes.find((w) => w.kind === 'update' && same(w.cells.Status ?? '', 'Cancelled'));
						if (cancelWrite && isUntried(cancelWrite) && Object.keys(cancelWrite.cells).length === 1) {
							deleteWriteIds.push(cancelWrite.id);
						} else {
							const known = await knownCells(t, org.id, 'Shifts', sheetId, ['Volunteer', 'Status']);
							const lastStatus = await lastAppValue(t, org.id, 'Shifts', sheetId, 'Status');
							if (filled(known.Volunteer) || !same(known.Status ?? '', 'Cancelled') || lastStatus === null || !same(lastStatus, 'Cancelled')) {
								return 'Not undone. One of the cancelled spot rows changed in the spreadsheet since, so the app cannot reopen the spot.';
							}
							plannedUpdates.push({
								sheetId,
								recordKey: shiftKeyVal,
								cells: { Status: '' },
								expect: { Volunteer: '', Status: 'Cancelled' },
								about: 'Undo removed spot'
							});
						}
					}
				}

				// 3. Undoing shiftTime (`before.start_time !== after.start_time || before.end_time !== after.end_time`)
				if (l.before.start_time !== l.after.start_time || l.before.end_time !== l.after.end_time) {
					const prevStart = String(l.before.start_time);
					const prevEnd = String(l.before.end_time ?? '');
					const curStart = String(l.after.start_time);
					const curEnd = String(l.after.end_time ?? '');
					const rows = currentShift ? activeRowIds(currentShift, bookingsOnShift) : { all: asStringArray(l.after.open_sheet_ids) };
					if (synced) {
						const hasEndCol = await hasShiftsColumn(t, org, 'End');
						for (const sheetId of rows.all) {
							const writes = (
								await txScoped.select(
									sw,
									and(eq(sw.tab, 'Shifts'), eq(sw.sheet_id, sheetId), isNull(sw.held_at), isNull(sw.given_up_at))
								)
							).sort((a, b) => b.created_at.getTime() - a.created_at.getTime());
							const timeWrite = writes.find((w) => w.kind === 'update' && 'Start' in w.cells);
							if (
								timeWrite &&
								isUntried(timeWrite) &&
								Object.keys(timeWrite.cells).every((k) => k === 'Start' || k === 'End')
							) {
								deleteWriteIds.push(timeWrite.id);
								continue;
							}
							const known = await knownCells(t, org.id, 'Shifts', sheetId, hasEndCol ? ['Start', 'End'] : ['Start']);
							const lastStart = await lastAppValue(t, org.id, 'Shifts', sheetId, 'Start');
							if (lastStart === null || !same(known.Start ?? '', clockCell(curStart)) || !same(lastStart, clockCell(curStart))) {
								return 'Not undone. The shift time changed in the spreadsheet since, so the app cannot put the old time back.';
							}
							const cells: Cells = { Start: clockCell(prevStart) };
							const expect: Cells = { Start: known.Start ?? clockCell(curStart) };
							if (hasEndCol) {
								const lastEnd = await lastAppValue(t, org.id, 'Shifts', sheetId, 'End');
								if (lastEnd !== null && !same(known.End ?? '', clockCell(curEnd))) {
									return 'Not undone. The shift end time changed in the spreadsheet since, so the app cannot put the old time back.';
								}
								cells.End = clockCell(prevEnd);
								expect.End = known.End ?? clockCell(curEnd);
							}
							plannedUpdates.push({
								sheetId,
								recordKey: shiftKeyVal,
								cells,
								expect,
								about: 'Undo shift time change'
							});
						}
					}
				}

				// 4. Undoing shiftPriority (`before.priority !== after.priority`)
				if (l.before.priority !== l.after.priority) {
					const prevPri = Boolean(l.before.priority);
					const curPri = Boolean(l.after.priority);
					const rows = currentShift ? activeRowIds(currentShift, bookingsOnShift) : { all: asStringArray(l.after.open_sheet_ids) };
					if (synced) {
						const wantAfter = curPri ? 'TRUE' : 'FALSE';
						const wantBefore = prevPri ? 'TRUE' : 'FALSE';
						for (const sheetId of rows.all) {
							const writes = (
								await txScoped.select(
									sw,
									and(eq(sw.tab, 'Shifts'), eq(sw.sheet_id, sheetId), isNull(sw.held_at), isNull(sw.given_up_at))
								)
							).sort((a, b) => b.created_at.getTime() - a.created_at.getTime());
							const priWrite = writes.find((w) => w.kind === 'update' && SHIFT_PRIORITY_HEADER in w.cells);
							if (priWrite && isUntried(priWrite) && Object.keys(priWrite.cells).length === 1) {
								deleteWriteIds.push(priWrite.id);
								continue;
							}
							const known = await knownCells(t, org.id, 'Shifts', sheetId, [SHIFT_PRIORITY_HEADER]);
							const lastPri = await lastAppValue(t, org.id, 'Shifts', sheetId, SHIFT_PRIORITY_HEADER);
							const knownNorm =
								SHIFT_PRIORITY_HEADER in known
									? parseYes(known[SHIFT_PRIORITY_HEADER]) === true
										? 'TRUE'
										: 'FALSE'
									: wantAfter;
							if (lastPri === null || !same(knownNorm, wantAfter) || !same(lastPri, wantAfter)) {
								return 'Not undone. Pinned Priority changed in the spreadsheet since, so the app cannot put the old setting back.';
							}
							plannedUpdates.push({
								sheetId,
								recordKey: shiftKeyVal,
								cells: { [SHIFT_PRIORITY_HEADER]: wantBefore },
								expect: { [SHIFT_PRIORITY_HEADER]: knownNorm },
								about: 'Undo shift priority change'
							});
						}
					}
				}
			}

			return null;
		}
	);

	if (!res.ok) {
		const why = res.why.startsWith('Not undone.') ? res.why : `Not undone. ${res.why.replace(/\bIt\b/g, 'The shift').replace(/\bit\b/g, 'the shift').replace(/\bThat\b/g, 'The')}`;
		return { ok: false, why };
	}
	if (queued) await flushIfReady(db, org, now);
	return { ok: true, words: UNDONE };
}

const undoSave: SaveRun = (at, form) => undoShiftSave(at.db, at.org, at.by, at.now, text(form.get('change')) ?? '');

export const shiftSaves: Partial<Record<SaveName, SaveRun>> = {
	addShift,
	shiftTime,
	shiftSpots,
	shiftPriority,
	leaveEmpty,
	undo: undoSave
};
