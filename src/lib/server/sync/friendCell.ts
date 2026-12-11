import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { writesWorkbook } from '../app/mode';
import { FRIEND_NO, FRIEND_YES, GOING_WITH_FRIEND_HEADER } from '../../workbook/shape';
import { columnOf, knownCell, queueWrite, replaceUntried, same } from './outbox';
import { rowIdOf } from './shiftCells';

/** Whether the latest good read saw "Going with a friend" on Shifts. */
export async function goingWithFriendColumn(t: Db, orgId: string): Promise<typeof GOING_WITH_FRIEND_HEADER | null> {
	const runs = (await forOrg(t, orgId).select(schema.import_run, eq(schema.import_run.ok, true))).sort(
		(a, b) => b.started_at.getTime() - a.started_at.getTime()
	);
	const columns = runs[0]?.columns?.['Shifts'];
	if (!columns) return null;
	return columnOf(columns, GOING_WITH_FRIEND_HEADER) !== undefined ? GOING_WITH_FRIEND_HEADER : null;
}

/**
 * Queues the "Going with a friend" cell of a booking's own Shifts row (2026-12-11):
 * Yes or No, separate from People's Buddy (campaign pairing). Writes over a blank
 * cell or Yes/No; anything else someone typed stays. Nothing when Shifts has no
 * such column, the booking holds no spot, has no row ID or no answer, or the cell
 * already holds the word. In the caller's transaction; drain after it commits.
 */
export async function queueGoingWithFriendCell(t: Db, orgId: string, bookingKey: string): Promise<boolean> {
	const [group] = await t.select({ mode: schema.org.mode }).from(schema.org).where(eq(schema.org.id, orgId));
	if (!group || !writesWorkbook(group.mode)) return false;
	const [b] = await forOrg(t, orgId).select(schema.booking, eq(schema.booking.source_key, bookingKey));
	const sheetId = b ? rowIdOf(b) : null;
	if (!b || !sheetId || !schema.HOLDS_SPOT.includes(b.state) || b.going_with_friend === null) return false;
	const column = await goingWithFriendColumn(t, orgId);
	if (!column) return false;
	const known = await knownCell(t, orgId, 'Shifts', sheetId, column);
	const word = b.going_with_friend ? FRIEND_YES : FRIEND_NO;
	if (same(known, word)) return false;
	const ours = [FRIEND_YES, FRIEND_NO];
	if (known.trim() !== '' && !ours.some((w) => same(known, w))) return false;
	const cells = { [column]: word };
	const expect = { [column]: known };
	if (!(await replaceUntried(t, orgId, { tab: 'Shifts', sheetId, cells, expect }))) {
		await queueWrite(t, orgId, { tab: 'Shifts', sheetId, kind: 'update', cells, expect, recordKey: bookingKey });
	}
	return true;
}
