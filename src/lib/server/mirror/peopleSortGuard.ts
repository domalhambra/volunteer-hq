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
	headerNames,
	ID_HEADER,
	LINK_HEADER,
	SCHEDULED_HEADER,
	STACK_ID_HEADER,
	TABS,
	WHO_COLLECTS_HEADER,
	type Cell
} from '../../workbook/shape';
import { parseReadError } from '../../words';

/**
 * Suspected partial or one-column sort of a guarded tab (`People`, `Shifts`,
 * `Sheet log`): for each tracked field, check whether the changed rows' old
 * values and new values are the exact same multiset reshuffled (blanks
 * included) with at least `minRows` (4) non-blank values moved when at least
 * `minDistinct` (3) distinct non-blank values move, or at least
 * `twoValueMinRows` (8) non-blank values moved when 2 distinct non-blank
 * values move. For `minRows` to `orderMaxRows` moved values, also require
 * Sheets-order sorted evidence on that field (or on `ID` / another guarded
 * field whose values changed at sheet position when `ID` moved on every
 * changed row); larger reshuffles already hold on the multiset and
 * distinctness rules alone.
 */
export const PEOPLE_SORT_GUARD = {
	minRows: 4,
	minDistinct: 3,
	twoValueMinRows: 8,
	orderMaxRows: 4
} as const;

function meetsMovedThreshold(nonBlankMoved: number, distinctMovedCount: number): boolean {
	if (distinctMovedCount >= PEOPLE_SORT_GUARD.minDistinct) {
		return nonBlankMoved >= PEOPLE_SORT_GUARD.minRows;
	}
	if (distinctMovedCount === 2) {
		return nonBlankMoved >= PEOPLE_SORT_GUARD.twoValueMinRows;
	}
	return false;
}

// 5+ moved or pasted values hold here; Dom releases holds after checking the sheet.
function isBulkMoveHold(nonBlankMoved: number): boolean {
	return nonBlankMoved > PEOPLE_SORT_GUARD.orderMaxRows;
}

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
	sheetIdRaw?: string | number | null;
	name?: string | null;
	nameRaw?: string | number | null;
	email?: string | null;
	emailRaw?: string | number | null;
	phone?: string | null;
	phoneRaw?: string | number | null;
	webAppLink?: string | null;
	webAppLinkRaw?: string | number | null;
	status?: string | null;
	statusRaw?: string | number | null;
};

export type IncomingPersonIdentity = {
	sheetId?: string | null;
	sheetIdRaw?: string | number | null;
	name?: string | null;
	nameRaw?: string | number | null;
	email?: string | null;
	emailRaw?: string | number | null;
	phone?: string | null;
	phoneRaw?: string | number | null;
	webAppLink?: string | null;
	webAppLinkRaw?: string | number | null;
	status?: string | null;
	statusRaw?: string | number | null;
};

export type ShiftIdentity = {
	sheetId?: string | null;
	sheetIdRaw?: string | number | null;
	volunteer?: string | null;
	volunteerRaw?: string | number | null;
	date?: string | null;
	dateRaw?: string | null;
	time?: string | null;
	timeRaw?: string | null;
	location?: string | null;
	locationRaw?: string | number | null;
	status?: string | null;
	statusRaw?: string | number | null;
	emailsSent?: string | null;
	emailsSentRaw?: string | number | null;
	stackId?: string | null;
	stackIdRaw?: string | number | null;
};

export type SheetLogIdentity = {
	sheetId?: string | null;
	sheetIdRaw?: string | number | null;
	circulator?: string | null;
	circulatorRaw?: string | number | null;
	sheets?: string | null;
	sheetsRaw?: string | number | null;
	status?: string | null;
	statusRaw?: string | number | null;
	planToDeliver?: string | null;
	planToDeliverRaw?: string | null;
	whoDelivers?: string | null;
	whoDeliversRaw?: string | number | null;
	handoffLocation?: string | null;
	handoffLocationRaw?: string | number | null;
	deliveryInstructions?: string | null;
	deliveryInstructionsRaw?: string | number | null;
	deliveredOn?: string | null;
	deliveredOnRaw?: string | null;
	collectionScheduled?: string | null;
	collectionScheduledRaw?: string | null;
	whoCollects?: string | null;
	whoCollectsRaw?: string | number | null;
	collectAt?: string | null;
	collectAtRaw?: string | number | null;
	collectedOn?: string | null;
	collectedOnRaw?: string | null;
	notes?: string | null;
	notesRaw?: string | number | null;
	forShift?: string | null;
	forShiftRaw?: string | number | null;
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
	raw?: (row: T) => string | number | null | undefined;
	normalize: (v: string) => string;
};

const PEOPLE_FIELDS: readonly FieldSpec<StoredPersonIdentity | IncomingPersonIdentity>[] = [
	{ read: (p) => p.name, raw: (p) => p.nameRaw ?? p.name, normalize: normName },
	{ read: (p) => p.email, raw: (p) => p.emailRaw ?? p.email, normalize: normEmail },
	{ read: (p) => p.phone, raw: (p) => p.phoneRaw ?? p.phone, normalize: normPhone },
	{ read: (p) => p.webAppLink, raw: (p) => p.webAppLinkRaw ?? p.webAppLink, normalize: normTrim },
	{ read: (p) => p.status, raw: (p) => p.statusRaw ?? p.status, normalize: normName }
];

const SHIFTS_FIELDS: readonly FieldSpec<ShiftIdentity>[] = [
	{ read: (s) => s.volunteer, raw: (s) => s.volunteerRaw ?? s.volunteer, normalize: normName },
	{ read: (s) => s.date, raw: (s) => s.dateRaw ?? s.date, normalize: normTrim },
	{ read: (s) => s.time, normalize: normTrim },
	{ read: (s) => s.location, raw: (s) => s.locationRaw ?? s.location, normalize: normName },
	{ read: (s) => s.status, raw: (s) => s.statusRaw ?? s.status, normalize: normName },
	{ read: (s) => s.emailsSent, raw: (s) => s.emailsSentRaw ?? s.emailsSent, normalize: normChips },
	{ read: (s) => s.stackId, raw: (s) => s.stackIdRaw ?? s.stackId, normalize: normName }
];

const SHEET_LOG_FIELDS: readonly FieldSpec<SheetLogIdentity>[] = [
	{ read: (l) => l.circulator, raw: (l) => l.circulatorRaw ?? l.circulator, normalize: normName },
	{ read: (l) => l.sheets, raw: (l) => l.sheetsRaw ?? l.sheets, normalize: normTrim },
	{ read: (l) => l.status, raw: (l) => l.statusRaw ?? l.status, normalize: normName },
	{ read: (l) => l.planToDeliver, raw: (l) => l.planToDeliverRaw ?? l.planToDeliver, normalize: normTrim },
	{ read: (l) => l.whoDelivers, raw: (l) => l.whoDeliversRaw ?? l.whoDelivers, normalize: normName },
	{ read: (l) => l.handoffLocation, raw: (l) => l.handoffLocationRaw ?? l.handoffLocation, normalize: normName },
	{ read: (l) => l.deliveryInstructions, raw: (l) => l.deliveryInstructionsRaw ?? l.deliveryInstructions, normalize: normName },
	{ read: (l) => l.deliveredOn, raw: (l) => l.deliveredOnRaw ?? l.deliveredOn, normalize: normTrim },
	{ read: (l) => l.collectionScheduled, raw: (l) => l.collectionScheduledRaw ?? l.collectionScheduled, normalize: normTrim },
	{ read: (l) => l.whoCollects, raw: (l) => l.whoCollectsRaw ?? l.whoCollects, normalize: normName },
	{ read: (l) => l.collectAt, raw: (l) => l.collectAtRaw ?? l.collectAt, normalize: normName },
	{ read: (l) => l.collectedOn, raw: (l) => l.collectedOnRaw ?? l.collectedOn, normalize: normTrim },
	{ read: (l) => l.notes, raw: (l) => l.notesRaw ?? l.notes, normalize: normName },
	{ read: (l) => l.forShift, raw: (l) => l.forShiftRaw ?? l.forShift, normalize: normTrim }
];

type SortKey = { kind: 0; num: number; text: '' } | { kind: 1; num: 0; text: string } | { kind: 2; num: 0; text: '' };
const SHEET_COLLATOR = new Intl.Collator('en', { sensitivity: 'base' });

function toSortKey(raw: string | number | null | undefined): SortKey {
	if (raw === undefined || raw === null) return { kind: 2, num: 0, text: '' };
	if (typeof raw === 'number') {
		return Number.isFinite(raw) ? { kind: 0, num: raw, text: '' } : { kind: 2, num: 0, text: '' };
	}
	const str = String(raw);
	if (str.trim() === '') return { kind: 2, num: 0, text: '' };
	return { kind: 1, num: 0, text: str };
}

function compareSortKeys(a: SortKey, b: SortKey): number {
	if (a.kind !== b.kind) return a.kind - b.kind;
	if (a.kind === 0 && b.kind === 0) return a.num < b.num ? -1 : a.num > b.num ? 1 : 0;
	if (a.kind === 1 && b.kind === 1) return SHEET_COLLATOR.compare(a.text, b.text);
	return 0;
}

function sortKeyId(k: SortKey): string {
	return k.kind === 0 ? `n:${k.num}` : k.kind === 1 ? `t:${k.text}` : '';
}

function isSortedSortKeys(keys: readonly SortKey[]): boolean {
	if (keys.length <= 1) return true;
	let blanks = 0;
	for (const k of keys) if (k.kind === 2) blanks++;
	const nonBlanks: SortKey[] = [];
	if (blanks > 0) {
		const blanksFirst = keys.slice(0, blanks).every((k) => k.kind === 2);
		const blanksLast = keys.slice(keys.length - blanks).every((k) => k.kind === 2);
		if (!blanksFirst && !blanksLast) return false;
		for (const k of keys) if (k.kind !== 2) nonBlanks.push(k);
	} else {
		nonBlanks.push(...keys);
	}
	if (nonBlanks.length <= 1) return true;
	let asc = true;
	let desc = true;
	for (let i = 1; i < nonBlanks.length; i++) {
		const cmp = compareSortKeys(nonBlanks[i - 1], nonBlanks[i]);
		if (cmp > 0) asc = false;
		if (cmp < 0) desc = false;
		if (!asc && !desc) return false;
	}
	return true;
}

function detectTabSort<T extends { sheetId?: string | null; sheetIdRaw?: string | number | null }>(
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

	const anchoredIds = new Set<string>();
	const existingOrder: string[] = [];
	for (const row of existing) {
		const id = normId(row.sheetId);
		if (!id || existingCount.get(id) !== 1 || incomingCount.get(id) !== 1) continue;
		anchoredIds.add(id);
		existingOrder.push(id);
	}

	const pairs: { id: string; idRaw: string | number; oldIdAtPos: string; old: T; next: T }[] = [];
	let pos = 0;
	for (const next of incoming) {
		const id = normId(next.sheetId);
		if (!id || !anchoredIds.has(id)) continue;
		pairs.push({ id, idRaw: next.sheetIdRaw ?? id, oldIdAtPos: existingOrder[pos++], old: existingById.get(id)!, next });
	}

	const anchored = pairs.length;
	let maxHeld = 0;
	let maxCandidate = 0;

	for (const field of fields) {
		let changedCount = 0;
		const oldCounts = new Map<string, number>();
		const newVals: string[] = [];
		const changedIdx: number[] = [];
		for (let p = 0; p < pairs.length; p++) {
			const { old, next } = pairs[p];
			const rawOld = field.read(old);
			const rawNew = field.read(next);
			if (rawOld === undefined || rawOld === null || rawNew === undefined || rawNew === null) continue;
			const oldVal = field.normalize(rawOld);
			const newVal = field.normalize(rawNew);
			if (oldVal === newVal) continue;
			changedCount++;
			oldCounts.set(oldVal, (oldCounts.get(oldVal) ?? 0) + 1);
			newVals.push(newVal);
			changedIdx.push(p);
		}
		if (changedCount === 0) continue;
		// Set test (blanks included): a sort reshuffles the changed rows' own
		// multiset (including blanks); Status chains and genuine edits change counts.
		let nonBlankMoved = 0;
		const distinctMoved = new Set<string>();
		let sameMultiset = true;
		for (const v of newVals) {
			const left = oldCounts.get(v) ?? 0;
			if (left <= 0) {
				sameMultiset = false;
				break;
			}
			oldCounts.set(v, left - 1);
			if (v !== '') {
				nonBlankMoved++;
				distinctMoved.add(v);
			}
		}
		if (!sameMultiset) continue;

		const rawRead = field.raw ?? field.read;
		let changedAtPosField = 0;
		for (const p of changedIdx) {
			const atPosRaw = field.read(existingById.get(pairs[p].oldIdAtPos)!);
			const nextRawV = field.read(pairs[p].next);
			if (
				atPosRaw !== undefined &&
				atPosRaw !== null &&
				nextRawV !== undefined &&
				nextRawV !== null &&
				field.normalize(atPosRaw) !== field.normalize(nextRawV)
			) {
				changedAtPosField++;
			}
		}
		const fieldSorted = changedAtPosField >= 2 && isSortedSortKeys(changedIdx.map((p) => toSortKey(rawRead(pairs[p].next))));

		if (!meetsMovedThreshold(nonBlankMoved, distinctMoved.size)) {
			if (fieldSorted && nonBlankMoved > maxCandidate) maxCandidate = nonBlankMoved;
			continue;
		}

		let hasSortEvidence = isBulkMoveHold(nonBlankMoved) || fieldSorted;
		if (!hasSortEvidence && changedIdx.every((p) => pairs[p].oldIdAtPos !== pairs[p].id)) {
			const idKeys = changedIdx.map((p) => toSortKey(pairs[p].idRaw));
			const distinctIds = new Set(idKeys.map(sortKeyId).filter(Boolean));
			if (distinctIds.size >= PEOPLE_SORT_GUARD.minDistinct && isSortedSortKeys(idKeys)) {
				hasSortEvidence = true;
			}
			if (!hasSortEvidence) {
				for (const other of fields) {
					if (other === field) continue;
					const otherRawRead = other.raw ?? other.read;
					const otherKeys: SortKey[] = [];
					const distinctOther = new Set<string>();
					let missingOther = false;
					let changedAtPos = 0;
					for (const p of changedIdx) {
						const nextRow = pairs[p].next;
						const oldByIdRow = pairs[p].old;
						const oldAtPosRow = existingById.get(pairs[p].oldIdAtPos)!;
						const nextRawV = other.read(nextRow);
						const oldByIdV = other.read(oldByIdRow);
						const oldAtPosV = other.read(oldAtPosRow);
						if (
							nextRawV === undefined ||
							nextRawV === null ||
							oldByIdV === undefined ||
							oldByIdV === null ||
							oldAtPosV === undefined ||
							oldAtPosV === null
						) {
							missingOther = true;
							break;
						}
						const nextNorm = other.normalize(nextRawV);
						const oldAtPosNorm = other.normalize(oldAtPosV);
						if (nextNorm !== oldAtPosNorm) changedAtPos++;
						if (nextNorm !== '') distinctOther.add(nextNorm);
						otherKeys.push(toSortKey(otherRawRead(nextRow)));
					}
					if (
						!missingOther &&
						distinctOther.size >= PEOPLE_SORT_GUARD.minDistinct &&
						changedAtPos >= 2 &&
						isSortedSortKeys(otherKeys)
					) {
						hasSortEvidence = true;
						break;
					}
				}
			}
		}

		if (hasSortEvidence && nonBlankMoved > maxHeld) maxHeld = nonBlankMoved;
	}

	const suspected = maxHeld >= PEOPLE_SORT_GUARD.minRows;
	return {
		suspected,
		changed: suspected ? maxHeld : maxCandidate,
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

const rawCell = (cells: Cell[], cols: Record<string, number>, header: string, tab = ''): Cell | undefined => {
	let col = cols[header];
	if (col === undefined && tab) {
		for (const each of headerNames(tab, header)) {
			if (each in cols) {
				col = cols[each];
				break;
			}
			const found = Object.keys(cols).find((h) => norm(h) === norm(each));
			if (found !== undefined) {
				col = cols[found];
				break;
			}
		}
	}
	return col === undefined ? undefined : (cells[col] ?? null);
};

const textCell = (cells: Cell[], cols: Record<string, number>, header: string, tab = ''): string | undefined => {
	const v = rawCell(cells, cols, header, tab);
	if (v === undefined) return undefined;
	return v === null ? '' : String(v);
};

const dateCell = (cells: Cell[], cols: Record<string, number>, header: string, tab = ''): string | undefined => {
	const v = rawCell(cells, cols, header, tab);
	if (v === undefined) return undefined;
	if (v === null) return '';
	const d = parseDate(v);
	if (d.ok) return d.iso;
	return norm(String(v));
};

const numberOrTextCell = (cells: Cell[], cols: Record<string, number>, header: string, tab = ''): string | undefined => {
	const v = rawCell(cells, cols, header, tab);
	if (v === undefined) return undefined;
	if (v === null) return '';
	const n = parseNumber(v);
	return n !== null ? String(n) : norm(String(v));
};

function shiftTimeCell(cells: Cell[], cols: Record<string, number>): string | undefined {
	const startRaw = rawCell(cells, cols, 'Start', TABS.shifts.name);
	const timeRaw = rawCell(cells, cols, 'Time', TABS.shifts.name);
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

const rawOrderCell = (cells: Cell[], cols: Record<string, number>, header: string, tab = ''): string | number | undefined => {
	const v = rawCell(cells, cols, header, tab);
	if (v === undefined) return undefined;
	if (v === null) return '';
	if (typeof v === 'number') return Number.isFinite(v) ? v : '';
	if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
	const s = String(v);
	return s.trim() === '' ? '' : s;
};

const rawDateOrTextCell = (cells: Cell[], cols: Record<string, number>, header: string, iso: string | undefined, tab = ''): string | undefined => {
	const v = rawCell(cells, cols, header, tab);
	if (v === undefined) return undefined;
	if (typeof v === 'number') return iso;
	return textCell(cells, cols, header, tab);
};

function shiftTimeRawCell(cells: Cell[], cols: Record<string, number>, normTime: string | undefined): string | undefined {
	const startRaw = rawCell(cells, cols, 'Start', TABS.shifts.name);
	const timeRaw = rawCell(cells, cols, 'Time', TABS.shifts.name);
	if (startRaw === undefined && timeRaw === undefined) return undefined;
	if (startRaw !== undefined && startRaw !== null && String(startRaw).trim() !== '') {
		return typeof startRaw === 'number' ? normTime : String(startRaw);
	}
	if (timeRaw !== undefined && timeRaw !== null && String(timeRaw).trim() !== '') {
		return typeof timeRaw === 'number' ? normTime : String(timeRaw);
	}
	return normTime;
}

/** Builds a People identity record from raw sheet cells and located column indexes. */
export function personIdentityFromCells(cells: Cell[], cols: Record<string, number>): StoredPersonIdentity {
	const tab = TABS.people.name;
	return {
		sheetId: textCell(cells, cols, ID_HEADER, tab),
		sheetIdRaw: rawOrderCell(cells, cols, ID_HEADER, tab),
		name: textCell(cells, cols, 'Name', tab),
		nameRaw: rawOrderCell(cells, cols, 'Name', tab),
		email: textCell(cells, cols, 'Email', tab),
		emailRaw: rawOrderCell(cells, cols, 'Email', tab),
		phone: textCell(cells, cols, 'Phone', tab),
		phoneRaw: rawOrderCell(cells, cols, 'Phone', tab),
		webAppLink: textCell(cells, cols, LINK_HEADER, tab),
		webAppLinkRaw: rawOrderCell(cells, cols, LINK_HEADER, tab),
		status: textCell(cells, cols, 'Status', tab),
		statusRaw: rawOrderCell(cells, cols, 'Status', tab)
	};
}

/** Builds a Shifts identity record from raw sheet cells and located column indexes. */
export function shiftIdentityFromCells(cells: Cell[], cols: Record<string, number>): ShiftIdentity {
	const tab = TABS.shifts.name;
	const date = dateCell(cells, cols, 'Date', tab);
	const time = shiftTimeCell(cells, cols);
	return {
		sheetId: textCell(cells, cols, ID_HEADER, tab),
		sheetIdRaw: rawOrderCell(cells, cols, ID_HEADER, tab),
		volunteer: textCell(cells, cols, 'Volunteer', tab),
		volunteerRaw: rawOrderCell(cells, cols, 'Volunteer', tab),
		date,
		dateRaw: rawDateOrTextCell(cells, cols, 'Date', date, tab),
		time,
		timeRaw: shiftTimeRawCell(cells, cols, time),
		location: textCell(cells, cols, 'Location', tab),
		locationRaw: rawOrderCell(cells, cols, 'Location', tab),
		status: textCell(cells, cols, 'Status', tab),
		statusRaw: rawOrderCell(cells, cols, 'Status', tab),
		emailsSent: textCell(cells, cols, EMAILS_SENT_HEADER, tab),
		emailsSentRaw: rawOrderCell(cells, cols, EMAILS_SENT_HEADER, tab),
		stackId: textCell(cells, cols, STACK_ID_HEADER, tab),
		stackIdRaw: rawOrderCell(cells, cols, STACK_ID_HEADER, tab)
	};
}

/** Builds a Sheet log identity record from raw sheet cells and located column indexes. */
export function sheetLogIdentityFromCells(cells: Cell[], cols: Record<string, number>): SheetLogIdentity {
	const tab = TABS.sheetLog.name;
	const planToDeliver = dateCell(cells, cols, SCHEDULED_HEADER, tab);
	const deliveredOn = dateCell(cells, cols, 'Delivered on', tab);
	const collectionScheduled = dateCell(cells, cols, COLLECTION_HEADER, tab);
	const collectedOn = dateCell(cells, cols, COLLECTED_HEADER, tab);
	return {
		sheetId: textCell(cells, cols, ID_HEADER, tab),
		sheetIdRaw: rawOrderCell(cells, cols, ID_HEADER, tab),
		circulator: textCell(cells, cols, 'Circulator', tab),
		circulatorRaw: rawOrderCell(cells, cols, 'Circulator', tab),
		sheets: numberOrTextCell(cells, cols, 'Sheets', tab),
		sheetsRaw: rawOrderCell(cells, cols, 'Sheets', tab),
		status: textCell(cells, cols, 'Status', tab),
		statusRaw: rawOrderCell(cells, cols, 'Status', tab),
		planToDeliver,
		planToDeliverRaw: rawDateOrTextCell(cells, cols, SCHEDULED_HEADER, planToDeliver, tab),
		whoDelivers: textCell(cells, cols, 'Who delivers', tab),
		whoDeliversRaw: rawOrderCell(cells, cols, 'Who delivers', tab),
		handoffLocation: textCell(cells, cols, HANDOFF_HEADER, tab),
		handoffLocationRaw: rawOrderCell(cells, cols, HANDOFF_HEADER, tab),
		deliveryInstructions: textCell(cells, cols, DELIVERY_INSTRUCTIONS_HEADER, tab),
		deliveryInstructionsRaw: rawOrderCell(cells, cols, DELIVERY_INSTRUCTIONS_HEADER, tab),
		deliveredOn,
		deliveredOnRaw: rawDateOrTextCell(cells, cols, 'Delivered on', deliveredOn, tab),
		collectionScheduled,
		collectionScheduledRaw: rawDateOrTextCell(cells, cols, COLLECTION_HEADER, collectionScheduled, tab),
		whoCollects: textCell(cells, cols, WHO_COLLECTS_HEADER, tab),
		whoCollectsRaw: rawOrderCell(cells, cols, WHO_COLLECTS_HEADER, tab),
		collectAt: textCell(cells, cols, COLLECT_AT_HEADER, tab),
		collectAtRaw: rawOrderCell(cells, cols, COLLECT_AT_HEADER, tab),
		collectedOn,
		collectedOnRaw: rawDateOrTextCell(cells, cols, COLLECTED_HEADER, collectedOn, tab),
		notes: textCell(cells, cols, 'Notes', tab),
		notesRaw: rawOrderCell(cells, cols, 'Notes', tab),
		forShift: textCell(cells, cols, FOR_SHIFT_HEADER, tab),
		forShiftRaw: rawOrderCell(cells, cols, FOR_SHIFT_HEADER, tab)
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
