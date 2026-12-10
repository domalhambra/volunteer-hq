import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { writesWorkbook } from '../app/mode';
import { BUDDY_COLUMN, BUDDY_NO, BUDDY_YES, LEGACY_BUDDY_NO, LEGACY_BUDDY_YES } from '../../workbook/shape';
import { columnOf, knownCell, queueWrite, same } from './outbox';
import { rowIdOf } from './shiftCells';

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
 * Queues the Buddy cell of a booking's own Shifts row (2026-12-07 call, S3-25):
 * the volunteer's own button, Wants Buddy or No Buddy Wanted (Dom, 2026-12-09).
 * It writes over a blank cell or a word the app writes (either button word, or
 * until D9-36 a legacy Yes or "Wants one"); a name or anything else someone
 * typed is left alone. Nothing for a group that does not write its workbook, a
 * workbook without Buddy (a missing column is not an error), a booking with no
 * answer, no row ID, or one the app cleared, and nothing when the cell already
 * holds the word. It is its own write, never folded into the booking's, so a
 * formula typed in that column holds only this cell. In the caller's
 * transaction; drain after it commits. Answers whether it queued.
 */
export async function queueWantsBuddyCell(t: Db, orgId: string, bookingKey: string): Promise<boolean> {
	const [group] = await t.select({ mode: schema.org.mode }).from(schema.org).where(eq(schema.org.id, orgId));
	if (!group || !writesWorkbook(group.mode)) return false;
	const [b] = await forOrg(t, orgId).select(schema.booking, eq(schema.booking.source_key, bookingKey));
	const sheetId = b ? rowIdOf(b) : null;
	if (!b || !sheetId || schema.CLEARED.includes(b.state) || b.wants_buddy === null) return false;
	const column = await buddyColumn(t, orgId);
	if (!column) return false;
	const known = await knownCell(t, orgId, 'Shifts', sheetId, column);
	const word = b.wants_buddy ? BUDDY_YES : BUDDY_NO;
	if (same(known, word)) return false;
	// TODO D9-36 (2026-12-09): the legacy words go after the live Buddy migration.
	const ours = [BUDDY_YES, BUDDY_NO, ...LEGACY_BUDDY_YES, LEGACY_BUDDY_NO];
	if (known.trim() !== '' && !ours.some((w) => same(known, w))) return false;
	await queueWrite(t, orgId, { tab: 'Shifts', sheetId, kind: 'update', cells: { [column]: word }, expect: { [column]: known }, recordKey: bookingKey });
	return true;
}
