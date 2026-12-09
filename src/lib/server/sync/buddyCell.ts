import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { writesWorkbook } from '../app/mode';
import { BUDDY_COLUMN, WANTS_BUDDY_HEADER, WANTS_ONE } from '../../workbook/shape';
import { cleanBuddy, matchBuddy } from '../../schedule/buddy';
import { columnOf, knownCell, queueWrite, same } from './outbox';
import { rowIdOf } from './shiftCells';

/** The word a Wants a buddy cell holds for an answer. */
export const wantsBuddyWord = (wants: boolean) => (wants ? 'Yes' : 'No');

/** Which buddy column the latest good read saw on Shifts: Buddy (2026-12-08), else Wants a buddy, else none. */
export async function buddyColumn(t: Db, orgId: string): Promise<typeof BUDDY_COLUMN | typeof WANTS_BUDDY_HEADER | null> {
	const runs = (await forOrg(t, orgId).select(schema.import_run, eq(schema.import_run.ok, true))).sort(
		(a, b) => b.started_at.getTime() - a.started_at.getTime()
	);
	const columns = runs[0]?.columns?.['Shifts'];
	if (!columns) return null;
	if (columnOf(columns, BUDDY_COLUMN) !== undefined) return BUDDY_COLUMN;
	if (columnOf(columns, WANTS_BUDDY_HEADER) !== undefined) return WANTS_BUDDY_HEADER;
	return null;
}

/**
 * The Buddy cell for a typed name (2026-12-08): the People name when it equals
 * exactly one person on People (not the asker), else "Wants one". The typed
 * words stay in the app, where Updates lists a name that matches nobody.
 */
export async function buddyWord(t: Db, orgId: string, personKey: string, typed: string | null): Promise<string> {
	const text = cleanBuddy(typed);
	if (!text) return WANTS_ONE;
	const people = (await forOrg(t, orgId).select(schema.person)).map((p) => ({ key: p.source_key, name: p.name, archived: p.archived }));
	const match = matchBuddy(text, personKey, people);
	return match ? (people.find((p) => p.key === match)!.name ?? WANTS_ONE).trim() : WANTS_ONE;
}

/**
 * Queues the buddy cell of a booking's own Shifts row (2026-12-07 call, S3-25;
 * one Buddy column since 2026-12-08). With a Buddy column: "Wants one", or the
 * person's typed buddy name when it equals exactly one People name, for a
 * booking that wants a buddy; blank for one that answered No. `typed` (a buddy
 * request just saved) writes that name, or blanks a name the cell holds when
 * the request is cleared. A name already in the cell is never replaced by
 * "Wants one". Without Buddy, the old Wants a buddy column takes Yes or No.
 * Nothing for a group that does not write its workbook, a workbook with neither
 * column (a missing column is not an error), a booking with no answer, no row
 * ID, or one the app cleared, or a cell that already says the same. It is its
 * own write, never folded into the booking's, so a formula typed in that column
 * holds only this cell. In the caller's transaction; drain after it commits.
 * Answers whether it queued.
 */
export async function queueWantsBuddyCell(t: Db, orgId: string, bookingKey: string, typed?: string | null): Promise<boolean> {
	const [group] = await t.select({ mode: schema.org.mode }).from(schema.org).where(eq(schema.org.id, orgId));
	if (!group || !writesWorkbook(group.mode)) return false;
	const [b] = await forOrg(t, orgId).select(schema.booking, eq(schema.booking.source_key, bookingKey));
	const sheetId = b ? rowIdOf(b) : null;
	if (!b || !sheetId || schema.CLEARED.includes(b.state)) return false;
	const column = await buddyColumn(t, orgId);
	if (!column) return false;
	const known = await knownCell(t, orgId, 'Shifts', sheetId, column);
	let word: string;
	if (column === BUDDY_COLUMN) {
		const named = known.trim() !== '' && !same(known, WANTS_ONE);
		if (typed !== undefined) {
			if (cleanBuddy(typed) === null) {
				if (!named) return false;
				word = '';
			} else word = await buddyWord(t, orgId, b.person_key, typed);
		} else {
			if (b.wants_buddy === null) return false;
			if (!b.wants_buddy) word = '';
			else {
				const [p] = await forOrg(t, orgId).select(schema.person, eq(schema.person.source_key, b.person_key));
				word = await buddyWord(t, orgId, b.person_key, p?.requested_buddy ?? null);
			}
		}
		if (same(word, WANTS_ONE) && named) return false;
	} else {
		if (typed !== undefined || b.wants_buddy === null) return false;
		word = wantsBuddyWord(b.wants_buddy);
	}
	if (same(known, word)) return false;
	await queueWrite(t, orgId, { tab: 'Shifts', sheetId, kind: 'update', cells: { [column]: word }, expect: { [column]: known }, recordKey: bookingKey });
	return true;
}
