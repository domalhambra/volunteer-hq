import { norm } from '../../workbook/keys';

/**
 * Suspected one-column sort of the People tab: among rows whose hidden ID is
 * unchanged and whose Email or Phone is unchanged, fail the read when at least
 * this many rows AND at least this share of those rows changed Name. One or two
 * genuine renames stay under `minRows` and still go through.
 */
export const PEOPLE_SORT_GUARD = {
	minRows: 3,
	minShare: 0.1
} as const;

/** The People tab looks sorted on the Name column alone: IDs and emails/phones stayed put while names moved. */
export class PeopleSortedError extends Error {
	constructor(
		readonly changed: number,
		readonly anchored: number
	) {
		super(`people-sorted: ${changed} of ${anchored}`);
		this.name = 'PeopleSortedError';
	}
}

export type StoredPersonIdentity = {
	sheet_id: string | null;
	name: string | null;
	email: string | null;
	phone: string | null;
};

export type IncomingPersonIdentity = {
	sheetId?: string;
	name: string | null;
	email: string | null;
	phone: string | null;
};

const normEmail = (value: string | null | undefined) => (value ?? '').trim().toLowerCase();
const normPhone = (value: string | null | undefined) => (value ?? '').replace(/\D/g, '');
const normId = (value: string | null | undefined) => (value ?? '').trim();

/**
 * Compares the stored mirror of People with a fresh read. Only rows whose
 * hidden ID is unique on both sides and whose Email or Phone stayed the same
 * (non-blank match on either) count toward the anchor set; rows with a
 * different normalized Name in that set trigger the guard once both thresholds
 * in `PEOPLE_SORT_GUARD` are met.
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
		const id = normId(p.sheet_id);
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

	let anchored = 0;
	let changed = 0;
	for (const next of incoming) {
		const id = normId(next.sheetId);
		if (!id || incomingCount.get(id) !== 1 || existingCount.get(id) !== 1) continue;
		const old = existingById.get(id)!;
		const oldEmail = normEmail(old.email);
		const newEmail = normEmail(next.email);
		const oldPhone = normPhone(old.phone);
		const newPhone = normPhone(next.phone);
		const sameEmail = oldEmail !== '' && oldEmail === newEmail;
		const samePhone = oldPhone !== '' && oldPhone === newPhone;
		if (!sameEmail && !samePhone) continue;
		anchored++;
		if (norm(old.name ?? '') !== norm(next.name ?? '')) changed++;
	}

	const suspected =
		changed >= PEOPLE_SORT_GUARD.minRows &&
		anchored > 0 &&
		changed / anchored >= PEOPLE_SORT_GUARD.minShare;
	return { suspected, changed, anchored };
}
