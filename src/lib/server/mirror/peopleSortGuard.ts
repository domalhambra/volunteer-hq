import { and, eq, inArray, or, sql } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { parseDate, parseNumber, parseStartOnly, parseTimeRange } from '../../workbook/cells';
import { norm } from '../../workbook/keys';
import { clockOf } from '../../workbook/tabs/places';
import {
	COLLECT_AT_HEADER,
	COLLECTED_HEADER,
	COLLECTION_HEADER,
	DELIVERY_INSTRUCTIONS_HEADER,
	EMAILS_SENT_HEADER,
	FOR_SHIFT_HEADER,
	HANDOFF_HEADER,
	ID_HEADER,
	LINK_HEADER,
	SCHEDULED_HEADER,
	STACK_ID_HEADER,
	WHO_COLLECTS_HEADER,
	type Cell
} from '../../workbook/shape';
import { parseReadError } from '../../words';

/**
 * Suspected partial or one-column sort of a guarded tab (`People`, `Shifts`,
 * `Sheet log`): for each tracked field, check whether the changed rows' old
 * values and new values are the exact same multiset reshuffled (blanks
 * included) AND the changed rows' new values are in sorted order (ascending or
 * descending, blanks all first or all last). Hold when any field matches with at
 * least `minRows` non-blank values that changed rows. Swaps, moves to open
 * rows, genuine new-value edits, and Status pipeline chains fail one of those
 * checks and still go through.
 */
export const PEOPLE_SORT_GUARD = {
	minRows: 3
} as const;

export const SORT_ERROR_KINDS = ['people-sorted', 'shifts-sorted', 'sheet-log-sorted'] as const;
export type SortErrorKind = (typeof SORT_ERROR_KINDS)[number];

/** The People tab looks sorted without moving the hidden ID column. */
export class PeopleSortedError extends Error {
	constructor(
		readonly changed: number,
		readonly anchored: number
	) {
		super(`people-sorted: ${changed} of ${anchored}`);
		this.name = 'PeopleSortedError';
	}
}

/** The Shifts tab looks sorted without moving the hidden ID column. */
export class ShiftsSortedError extends Error {
	constructor(
		readonly changed: number,
		readonly anchored: number
	) {
		super(`shifts-sorted: ${changed} of ${anchored}`);
		this.name = 'ShiftsSortedError';
	}
}

/** The Sheet log tab looks sorted without moving the hidden ID column. */
export class SheetLogSortedError extends Error {
	constructor(
		readonly changed: number,
		readonly anchored: number
	) {
		super(`sheet-log-sorted: ${changed} of ${anchored}`);
		this.name = 'SheetLogSortedError';
	}
}

/**
 * Identity fields for one People row. `undefined` or `null` means the sheet
 * lacks that column (skipped); `''` means the column exists and the cell is blank.
 */
export type StoredPersonIdentity = {
	sheetId: string | null | undefined;
	name?: string | null;
	email?: string | null;
	phone?: string | null;
	webAppLink?: string | null;
	status?: string | null;
};

export type IncomingPersonIdentity = {
	sheetId?: string | null;
	name?: string | null;
	email?: string | null;
	phone?: string | null;
	webAppLink?: string | null;
	status?: string | null;
};

export type ShiftIdentity = {
	sheetId?: string | null;
	volunteer?: string | null;
	date?: string | null;
	time?: string | null;
	location?: string | null;
	status?: string | null;
	emailsSent?: string | null;
	stackId?: string | null;
};

export type SheetLogIdentity = {
	sheetId?: string | null;
	circulator?: string | null;
	sheets?: string | null;
	status?: string | null;
	planToDeliver?: string | null;
	whoDelivers?: string | null;
	handoffLocation?: string | null;
	deliveryInstructions?: string | null;
	deliveredOn?: string | null;
	collectionScheduled?: string | null;
	whoCollects?: string | null;
	collectAt?: string | null;
	collectedOn?: string | null;
	notes?: string | null;
	forShift?: string | null;
};

const normName = (value: string) => norm(value);
const normEmail = (value: string) => value.trim().toLowerCase();
const normPhone = (value: string) => {
	const digits = value.replace(/\D/g, '');
	return digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
};
const normTrim = (value: string) => value.trim();
const normId = (value: string | null | undefined) => (value ?? '').trim();
const normChips = (value: string) =>
	value
		.split(',')
		.map((c) => norm(c))
		.filter(Boolean)
		.join(', ');

type FieldSpec<T> = {
	read: (row: T) => string | null | undefined;
	normalize: (v: string) => string;
};

const PEOPLE_FIELDS: readonly FieldSpec<StoredPersonIdentity | IncomingPersonIdentity>[] = [
	{ read: (p) => p.name, normalize: normName },
	{ read: (p) => p.email, normalize: normEmail },
	{ read: (p) => p.phone, normalize: normPhone },
	{ read: (p) => p.webAppLink, normalize: normTrim },
	{ read: (p) => p.status, normalize: normName }
];

const SHIFTS_FIELDS: readonly FieldSpec<ShiftIdentity>[] = [
	{ read: (s) => s.volunteer, normalize: normName },
	{ read: (s) => s.date, normalize: normTrim },
	{ read: (s) => s.time, normalize: normTrim },
	{ read: (s) => s.location, normalize: normName },
	{ read: (s) => s.status, normalize: normName },
	{ read: (s) => s.emailsSent, normalize: normChips },
	{ read: (s) => s.stackId, normalize: normName }
];

const SHEET_LOG_FIELDS: readonly FieldSpec<SheetLogIdentity>[] = [
	{ read: (l) => l.circulator, normalize: normName },
	{ read: (l) => l.sheets, normalize: normTrim },
	{ read: (l) => l.status, normalize: normName },
	{ read: (l) => l.planToDeliver, normalize: normTrim },
	{ read: (l) => l.whoDelivers, normalize: normName },
	{ read: (l) => l.handoffLocation, normalize: normName },
	{ read: (l) => l.deliveryInstructions, normalize: normName },
	{ read: (l) => l.deliveredOn, normalize: normTrim },
	{ read: (l) => l.collectionScheduled, normalize: normTrim },
	{ read: (l) => l.whoCollects, normalize: normName },
	{ read: (l) => l.collectAt, normalize: normName },
	{ read: (l) => l.collectedOn, normalize: normTrim },
	{ read: (l) => l.notes, normalize: normName },
	{ read: (l) => l.forShift, normalize: normTrim }
];

function isSortedOrder(vals: readonly string[]): boolean {
	if (vals.length <= 1) return true;
	let blanks = 0;
	for (const v of vals) if (v === '') blanks++;
	const nonBlanks: string[] = [];
	if (blanks > 0) {
		const blanksFirst = vals.slice(0, blanks).every((v) => v === '');
		const blanksLast = vals.slice(vals.length - blanks).every((v) => v === '');
		if (!blanksFirst && !blanksLast) return false;
		for (const v of vals) if (v !== '') nonBlanks.push(v);
	} else {
		nonBlanks.push(...vals);
	}
	if (nonBlanks.length <= 1) return true;
	let asc = true;
	let desc = true;
	for (let i = 1; i < nonBlanks.length; i++) {
		if (nonBlanks[i - 1] > nonBlanks[i]) asc = false;
		if (nonBlanks[i - 1] < nonBlanks[i]) desc = false;
		if (!asc && !desc) return false;
	}
	return true;
}

function detectTabSort<T extends { sheetId?: string | null }>(
	existing: readonly T[],
	incoming: readonly T[],
	fields: readonly FieldSpec<T>[]
): { suspected: boolean; changed: number; anchored: number } {
	if (existing.length === 0 || incoming.length === 0) {
		return { suspected: false, changed: 0, anchored: 0 };
	}

	const existingCount = new Map<string, number>();
	const existingById = new Map<string, T>();
	for (const row of existing) {
		const id = normId(row.sheetId);
		if (!id) continue;
		existingCount.set(id, (existingCount.get(id) ?? 0) + 1);
		existingById.set(id, row);
	}

	const incomingCount = new Map<string, number>();
	for (const row of incoming) {
		const id = normId(row.sheetId);
		if (!id) continue;
		incomingCount.set(id, (incomingCount.get(id) ?? 0) + 1);
	}

	const pairs: { old: T; next: T }[] = [];
	for (const next of incoming) {
		const id = normId(next.sheetId);
		if (!id || incomingCount.get(id) !== 1 || existingCount.get(id) !== 1) continue;
		pairs.push({ old: existingById.get(id)!, next });
	}

	const anchored = pairs.length;
	let maxMoved = 0;

	for (const field of fields) {
		let changedCount = 0;
		const oldCounts = new Map<string, number>();
		const newVals: string[] = [];
		for (const { old, next } of pairs) {
			const rawOld = field.read(old);
			const rawNew = field.read(next);
			if (rawOld === undefined || rawOld === null || rawNew === undefined || rawNew === null) continue;
			const oldVal = field.normalize(rawOld);
			const newVal = field.normalize(rawNew);
			if (oldVal === newVal) continue;
			changedCount++;
			oldCounts.set(oldVal, (oldCounts.get(oldVal) ?? 0) + 1);
			newVals.push(newVal);
		}
		if (changedCount === 0) continue;
		// Set test (blanks included): a sort reshuffles the changed rows' own
		// multiset (including blanks); Status chains and genuine edits change counts.
		let nonBlankMoved = 0;
		let sameMultiset = true;
		for (const v of newVals) {
			const left = oldCounts.get(v) ?? 0;
			if (left <= 0) {
				sameMultiset = false;
				break;
			}
			oldCounts.set(v, left - 1);
			if (v !== '') nonBlankMoved++;
		}
		if (!sameMultiset) continue;
		if (!isSortedOrder(newVals)) continue;
		if (nonBlankMoved > maxMoved) maxMoved = nonBlankMoved;
	}

	return {
		suspected: maxMoved >= PEOPLE_SORT_GUARD.minRows,
		changed: maxMoved,
		anchored
	};
}

/**
 * Compares the stored mirror of People with a fresh read.
 */
export function detectPeopleSort(
	existing: readonly StoredPersonIdentity[],
	incoming: readonly IncomingPersonIdentity[]
): { suspected: boolean; changed: number; anchored: number } {
	return detectTabSort(existing, incoming, PEOPLE_FIELDS);
}

/**
 * Compares the stored mirror of Shifts with a fresh read across Volunteer,
 * Date, Start or Time, Location, Status, and Emails sent.
 */
export function detectShiftsSort(
	existing: readonly ShiftIdentity[],
	incoming: readonly ShiftIdentity[]
): { suspected: boolean; changed: number; anchored: number } {
	return detectTabSort(existing, incoming, SHIFTS_FIELDS);
}

/**
 * Compares the stored mirror of Sheet log with a fresh read across Circulator,
 * Sheets, Status, and the handoff columns the app writes.
 */
export function detectSheetLogSort(
	existing: readonly SheetLogIdentity[],
	incoming: readonly SheetLogIdentity[]
): { suspected: boolean; changed: number; anchored: number } {
	return detectTabSort(existing, incoming, SHEET_LOG_FIELDS);
}

const rawCell = (cells: Cell[], cols: Record<string, number>, header: string): Cell | undefined => {
	const col = cols[header];
	return col === undefined ? undefined : (cells[col] ?? null);
};

const textCell = (cells: Cell[], cols: Record<string, number>, header: string): string | undefined => {
	const v = rawCell(cells, cols, header);
	if (v === undefined) return undefined;
	return v === null ? '' : String(v);
};

const dateCell = (cells: Cell[], cols: Record<string, number>, header: string): string | undefined => {
	const v = rawCell(cells, cols, header);
	if (v === undefined) return undefined;
	if (v === null) return '';
	const d = parseDate(v);
	if (d.ok) return d.iso;
	return norm(String(v));
};

const numberOrTextCell = (cells: Cell[], cols: Record<string, number>, header: string): string | undefined => {
	const v = rawCell(cells, cols, header);
	if (v === undefined) return undefined;
	if (v === null) return '';
	const n = parseNumber(v);
	return n !== null ? String(n) : norm(String(v));
};

function shiftTimeCell(cells: Cell[], cols: Record<string, number>): string | undefined {
	const startRaw = rawCell(cells, cols, 'Start');
	const timeRaw = rawCell(cells, cols, 'Time');
	if (startRaw === undefined && timeRaw === undefined) return undefined;
	if (startRaw !== undefined && startRaw !== null && String(startRaw).trim() !== '') {
		return clockOf(startRaw) ?? norm(String(startRaw));
	}
	if (timeRaw !== undefined && timeRaw !== null && String(timeRaw).trim() !== '') {
		const startOnly = parseStartOnly(timeRaw);
		if (startOnly) return startOnly;
		const range = parseTimeRange(timeRaw);
		if (range.ok) return range.start;
		return norm(String(timeRaw));
	}
	return '';
}

/** Builds a People identity record from raw sheet cells and located column indexes. */
export function personIdentityFromCells(cells: Cell[], cols: Record<string, number>): StoredPersonIdentity {
	return {
		sheetId: textCell(cells, cols, ID_HEADER),
		name: textCell(cells, cols, 'Name'),
		email: textCell(cells, cols, 'Email'),
		phone: textCell(cells, cols, 'Phone'),
		webAppLink: textCell(cells, cols, LINK_HEADER),
		status: textCell(cells, cols, 'Status')
	};
}

/** Builds a Shifts identity record from raw sheet cells and located column indexes. */
export function shiftIdentityFromCells(cells: Cell[], cols: Record<string, number>): ShiftIdentity {
	return {
		sheetId: textCell(cells, cols, ID_HEADER),
		volunteer: textCell(cells, cols, 'Volunteer'),
		date: dateCell(cells, cols, 'Date'),
		time: shiftTimeCell(cells, cols),
		location: textCell(cells, cols, 'Location'),
		status: textCell(cells, cols, 'Status'),
		emailsSent: textCell(cells, cols, EMAILS_SENT_HEADER),
		stackId: textCell(cells, cols, STACK_ID_HEADER)
	};
}

/** Builds a Sheet log identity record from raw sheet cells and located column indexes. */
export function sheetLogIdentityFromCells(cells: Cell[], cols: Record<string, number>): SheetLogIdentity {
	return {
		sheetId: textCell(cells, cols, ID_HEADER),
		circulator: textCell(cells, cols, 'Circulator'),
		sheets: numberOrTextCell(cells, cols, 'Sheets'),
		status: textCell(cells, cols, 'Status'),
		planToDeliver: dateCell(cells, cols, SCHEDULED_HEADER),
		whoDelivers: textCell(cells, cols, 'Who delivers'),
		handoffLocation: textCell(cells, cols, HANDOFF_HEADER),
		deliveryInstructions: textCell(cells, cols, DELIVERY_INSTRUCTIONS_HEADER),
		deliveredOn: dateCell(cells, cols, 'Delivered on'),
		collectionScheduled: dateCell(cells, cols, COLLECTION_HEADER),
		whoCollects: textCell(cells, cols, WHO_COLLECTS_HEADER),
		collectAt: textCell(cells, cols, COLLECT_AT_HEADER),
		collectedOn: dateCell(cells, cols, COLLECTED_HEADER),
		notes: textCell(cells, cols, 'Notes'),
		forShift: textCell(cells, cols, FOR_SHIFT_HEADER)
	};
}

export type SortHoldFlags = { people: boolean; shifts: boolean; sheetLog: boolean };

/**
 * Reports which tabs are currently held because of a suspected one-column sort:
 * either the latest read error names that tab's sort error kind, or the newest
 * failed run for that kind is newer than the newest successful read.
 */
export async function heldSorts(db: Db, orgId: string): Promise<SortHoldFlags> {
	const [group] = await db
		.select({
			workbookId: schema.org.workbook_id,
			lastReadError: schema.org.last_read_error,
			lastMatchedAt: schema.org.last_matched_at
		})
		.from(schema.org)
		.where(eq(schema.org.id, orgId));
	if (!group || !group.workbookId) return { people: false, shifts: false, sheetLog: false };

	const errKind = group.lastReadError ? parseReadError(group.lastReadError).kind : null;
	const r = schema.import_run;
	const runs = await forOrg(db, orgId).select(
		r,
		or(
			and(eq(r.ok, true), sql`${r.started_at} = (select max(i.started_at) from import_run i where i.org_id = ${orgId} and i.ok)`),
			and(eq(r.ok, false), inArray(r.error_kind, [...SORT_ERROR_KINDS]))
		)
	);
	let latestOk = group.lastMatchedAt ? group.lastMatchedAt.getTime() : -Infinity;
	const latestFail: Record<SortErrorKind, number> = {
		'people-sorted': -Infinity,
		'shifts-sorted': -Infinity,
		'sheet-log-sorted': -Infinity
	};
	for (const r of runs) {
		const t = r.started_at.getTime();
		if (r.ok) {
			if (t > latestOk) latestOk = t;
		} else if (r.error_kind && r.error_kind in latestFail) {
			const k = r.error_kind as SortErrorKind;
			if (t > latestFail[k]) latestFail[k] = t;
		}
	}
	return {
		people: errKind === 'people-sorted' || latestFail['people-sorted'] > latestOk,
		shifts: errKind === 'shifts-sorted' || latestFail['shifts-sorted'] > latestOk,
		sheetLog: errKind === 'sheet-log-sorted' || latestFail['sheet-log-sorted'] > latestOk
	};
}

export async function isPeopleSortHeld(db: Db, orgId: string): Promise<boolean> {
	return (await heldSorts(db, orgId)).people;
}

export async function isShiftsSortHeld(db: Db, orgId: string): Promise<boolean> {
	return (await heldSorts(db, orgId)).shifts;
}

export async function isSheetLogSortHeld(db: Db, orgId: string): Promise<boolean> {
	return (await heldSorts(db, orgId)).sheetLog;
}

export async function isAnySortHeld(db: Db, orgId: string): Promise<boolean> {
	const h = await heldSorts(db, orgId);
	return h.people || h.shifts || h.sheetLog;
}
