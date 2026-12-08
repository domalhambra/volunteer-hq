import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { writesWorkbook } from '../app/mode';
import { WANTS_BUDDY_HEADER } from '../../workbook/shape';
import { columnOf, knownCell, queueWrite, same } from './outbox';
import { rowIdOf } from './shiftCells';

/** The word a Wants a buddy cell holds for an answer. */
export const wantsBuddyWord = (wants: boolean) => (wants ? 'Yes' : 'No');

/** Whether the latest good read saw Shifts' Wants a buddy column. */
async function hasColumn(t: Db, orgId: string): Promise<boolean> {
	const runs = (await forOrg(t, orgId).select(schema.import_run, eq(schema.import_run.ok, true))).sort(
		(a, b) => b.started_at.getTime() - a.started_at.getTime()
	);
	const columns = runs[0]?.columns?.['Shifts'];
	return !!columns && columnOf(columns, WANTS_BUDDY_HEADER) !== undefined;
}

/**
 * Queues the Wants a buddy cell of a booking's own Shifts row from its answer
 * (2026-12-07 call, S3-25). Nothing for a group that does not write its
 * workbook, a workbook whose last read had no such column (a missing column is
 * not an error), a booking with no answer, no row ID, or one the app cleared,
 * or a cell that already says the same. It is its own write, never folded into
 * the booking's, so a formula typed in that column holds only this cell, not
 * the booking. In the caller's transaction; queue it after the booking's other
 * cells, and drain after it commits. Answers whether it queued.
 */
export async function queueWantsBuddyCell(t: Db, orgId: string, bookingKey: string): Promise<boolean> {
	const [group] = await t.select({ mode: schema.org.mode }).from(schema.org).where(eq(schema.org.id, orgId));
	if (!group || !writesWorkbook(group.mode)) return false;
	const [b] = await forOrg(t, orgId).select(schema.booking, eq(schema.booking.source_key, bookingKey));
	const sheetId = b ? rowIdOf(b) : null;
	if (!b || !sheetId || b.wants_buddy === null || schema.CLEARED.includes(b.state)) return false;
	if (!(await hasColumn(t, orgId))) return false;
	const word = wantsBuddyWord(b.wants_buddy);
	const known = await knownCell(t, orgId, 'Shifts', sheetId, WANTS_BUDDY_HEADER);
	if (same(known, word)) return false;
	await queueWrite(t, orgId, {
		tab: 'Shifts',
		sheetId,
		kind: 'update',
		cells: { [WANTS_BUDDY_HEADER]: word },
		expect: { [WANTS_BUDDY_HEADER]: known },
		recordKey: bookingKey
	});
	return true;
}
