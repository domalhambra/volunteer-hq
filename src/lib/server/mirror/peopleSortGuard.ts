import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { norm } from '../../workbook/keys';
import { parseReadError } from '../../words';

/**
 * Suspected partial or one-column sort of the People tab: for each tracked
 * field (Name, Email, Phone, Web app link, Status), count changed rows whose
 * new value is an old value of another changed row (each old value once). Hold
 * when any field has at least `minRows` moved values, making up at least three
 * quarters of that field's changes. One or two swaps, or genuine new-value renames,
 * stay under the threshold and still go through.
 */
export const PEOPLE_SORT_GUARD = {
	minRows: 3
} as const;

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
	sheetId?: string;
	name?: string | null;
	email?: string | null;
	phone?: string | null;
	webAppLink?: string | null;
	status?: string | null;
};

const normName = (value: string) => norm(value);
const normEmail = (value: string) => value.trim().toLowerCase();
const normPhone = (value: string) => {
	const digits = value.replace(/\D/g, '');
	return digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
};
const normLink = (value: string) => value.trim();
const normStatus = (value: string) => norm(value);
const normId = (value: string | null | undefined) => (value ?? '').trim();

type FieldSpec = {
	read: (p: StoredPersonIdentity | IncomingPersonIdentity) => string | null | undefined;
	normalize: (v: string) => string;
};

const FIELDS: readonly FieldSpec[] = [
	{ read: (p) => p.name, normalize: normName },
	{ read: (p) => p.email, normalize: normEmail },
	{ read: (p) => p.phone, normalize: normPhone },
	{ read: (p) => p.webAppLink, normalize: normLink },
	{ read: (p) => p.status, normalize: normStatus }
];

/**
 * Compares the stored mirror of People with a fresh read. Among rows whose
 * hidden ID is unique on both sides, checks each tracked field (Name, Email,
 * Phone, Web app link, Status; skipping absent columns) for rows whose new
 * normalized non-blank value claims an old value of a changed row in the same
 * field (each old value once). Holds once that count reaches `minRows` and is
 * at least three quarters of that field's changed rows.
 */
export function detectPeopleSort(
	existing: readonly StoredPersonIdentity[],
	incoming: readonly IncomingPersonIdentity[]
): { suspected: boolean; changed: number; anchored: number } {
	if (existing.length === 0 || incoming.length === 0) {
		return { suspected: false, changed: 0, anchored: 0 };
	}

	const existingCount = new Map<string, number>();
	const existingById = new Map<string, StoredPersonIdentity>();
	for (const p of existing) {
		const id = normId(p.sheetId);
		if (!id) continue;
		existingCount.set(id, (existingCount.get(id) ?? 0) + 1);
		existingById.set(id, p);
	}

	const incomingCount = new Map<string, number>();
	for (const p of incoming) {
		const id = normId(p.sheetId);
		if (!id) continue;
		incomingCount.set(id, (incomingCount.get(id) ?? 0) + 1);
	}

	const pairs: { old: StoredPersonIdentity; next: IncomingPersonIdentity }[] = [];
	for (const next of incoming) {
		const id = normId(next.sheetId);
		if (!id || incomingCount.get(id) !== 1 || existingCount.get(id) !== 1) continue;
		pairs.push({ old: existingById.get(id)!, next });
	}

	const anchored = pairs.length;
	let maxMoved = 0;

	for (const field of FIELDS) {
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
		// Multiset match: each old value can be claimed once. A sort moves the
		// changed rows' own values between them; real edits bring new values or
		// shift how many rows hold each value (a Status pipeline update).
		let moved = 0;
		for (const v of newVals) {
			const left = oldCounts.get(v) ?? 0;
			if (v !== '' && left > 0) {
				oldCounts.set(v, left - 1);
				moved++;
			}
		}
		if (moved * 4 < changedCount * 3) continue;
		if (moved > maxMoved) maxMoved = moved;
	}

	return {
		suspected: maxMoved >= PEOPLE_SORT_GUARD.minRows,
		changed: maxMoved,
		anchored
	};
}

/**
 * True while a group's workbook is held because of a suspected one-column People
 * sort: either the latest read error is `people-sorted`, or the newest failed
 * `people-sorted` run is newer than the newest successful read (so an
 * intervening timeout/Google error never opens the outbox into a sorted sheet).
 */
export async function isPeopleSortHeld(db: Db, orgId: string): Promise<boolean> {
	const [group] = await db
		.select({
			workbookId: schema.org.workbook_id,
			lastReadError: schema.org.last_read_error,
			lastMatchedAt: schema.org.last_matched_at
		})
		.from(schema.org)
		.where(eq(schema.org.id, orgId));
	if (!group || !group.workbookId) return false;
	if (group.lastReadError && parseReadError(group.lastReadError).kind === 'people-sorted') {
		return true;
	}
	const runs = await forOrg(db, orgId).select(schema.import_run);
	let latestOk = group.lastMatchedAt ? group.lastMatchedAt.getTime() : -Infinity;
	let latestSortFail = -Infinity;
	for (const r of runs) {
		const t = r.started_at.getTime();
		if (r.ok) {
			if (t > latestOk) latestOk = t;
		} else if (r.error_kind === 'people-sorted') {
			if (t > latestSortFail) latestSortFail = t;
		}
	}
	return latestSortFail > latestOk;
}
