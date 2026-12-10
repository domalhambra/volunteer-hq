import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { writesWorkbook } from '../app/mode';
import { BUDDY_COLUMN, BUDDY_YES } from '../../workbook/shape';
import { cleanBuddy } from '../../schedule/buddy';
import { columnOf, knownCell, queueWrite, same } from './outbox';
import { rowIdOf } from './shiftCells';

/** The word the Buddy cell held before 2026-12-09; read as Yes, never written. */
const LEGACY_WANTS_ONE = 'Wants one';

/** Which buddy column the latest good read saw on Shifts: Buddy, else none. */
export async function buddyColumn(t: Db, orgId: string): Promise<typeof BUDDY_COLUMN | null> {
	const runs = (await forOrg(t, orgId).select(schema.import_run, eq(schema.import_run.ok, true))).sort(
		(a, b) => b.started_at.getTime() - a.started_at.getTime()
	);
	const columns = runs[0]?.columns?.['Shifts'];
	if (!columns) return null;
	return columnOf(columns, BUDDY_COLUMN) !== undefined ? BUDDY_COLUMN : null;
}

/**
 * Queues the Buddy cell of a booking's own Shifts row (2026-12-07 call, S3-25;
 * Yes or No since 2026-12-09): "Yes" for a booking that wants a buddy, never a
 * name. `typed` (a buddy request just saved) counts as wanting one; clearing a
 * request writes nothing. A booking that answered No clears a cell holding
 * only what the app wrote (Yes or legacy "Wants one"). A cell holding any other
 * value, a Yes, a No or a name someone typed, is left alone.
 * Nothing for a group that does not write its workbook, a workbook without
 * Buddy (a missing column is not an error), a booking with no answer, no row
 * ID, or one the app cleared. It is its own write, never folded into the
 * booking's, so a formula typed in that column holds only this cell. In the
 * caller's transaction; drain after it commits. Answers whether it queued.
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
	if (typed !== undefined) {
		if (cleanBuddy(typed) === null) return false;
		word = BUDDY_YES;
	} else {
		if (b.wants_buddy === null) return false;
		word = b.wants_buddy ? BUDDY_YES : '';
	}
	if (word === BUDDY_YES) {
		// Never over a value already there: Yes says the same, anything else is someone's.
		if (known.trim() !== '') return false;
	} else if (!same(known, BUDDY_YES) && !same(known, LEGACY_WANTS_ONE)) return false;
	await queueWrite(t, orgId, { tab: 'Shifts', sheetId, kind: 'update', cells: { [column]: word }, expect: { [column]: known }, recordKey: bookingKey });
	return true;
}
