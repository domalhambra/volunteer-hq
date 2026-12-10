import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { writesWorkbook } from '../app/mode';
import { BUDDY_COLUMN, BUDDY_NO, BUDDY_YES } from '../../workbook/shape';
import { columnOf, knownCell, queueWrite, replaceUntried, same } from './outbox';
import { rowIdOf } from './shiftCells';

async function tabBuddyColumn(t: Db, orgId: string, tab: 'People' | 'Shifts'): Promise<typeof BUDDY_COLUMN | null> {
	const runs = (await forOrg(t, orgId).select(schema.import_run, eq(schema.import_run.ok, true))).sort(
		(a, b) => b.started_at.getTime() - a.started_at.getTime()
	);
	const columns = runs[0]?.columns?.[tab];
	if (!columns) return null;
	return columnOf(columns, BUDDY_COLUMN) !== undefined ? BUDDY_COLUMN : null;
}

/** Which buddy column the latest good read saw on People: Buddy, else none. */
export const peopleBuddyColumn = (t: Db, orgId: string) => tabBuddyColumn(t, orgId, 'People');

/** Which buddy column the latest good read saw on Shifts: Buddy, else none. */
export const buddyColumn = (t: Db, orgId: string) => tabBuddyColumn(t, orgId, 'Shifts');

/**
 * Queues the Buddy cell of the volunteer's People row (moved from Shifts to
 * People, 2026-12-10): Wants Buddy or No Buddy Wanted. Writes over a blank cell
 * or either button word; any other word someone typed is left alone. Nothing
 * when People has no Buddy column, the person has no row ID or no answer, or
 * the cell already holds the word. In the caller's transaction; drain after it
 * commits. Answers whether it queued.
 */
export async function queuePersonBuddyCell(t: Db, orgId: string, personKey: string): Promise<boolean> {
	const [group] = await t.select({ mode: schema.org.mode }).from(schema.org).where(eq(schema.org.id, orgId));
	if (!group || !writesWorkbook(group.mode)) return false;
	const [p] = await forOrg(t, orgId).select(schema.person, eq(schema.person.source_key, personKey));
	if (!p || !p.sheet_id || p.wants_buddy === null) return false;
	const column = await peopleBuddyColumn(t, orgId);
	if (!column) return false;
	const known = await knownCell(t, orgId, 'People', p.sheet_id, column);
	const word = p.wants_buddy ? BUDDY_YES : BUDDY_NO;
	if (same(known, word)) return false;
	const ours = [BUDDY_YES, BUDDY_NO];
	if (known.trim() !== '' && !ours.some((w) => same(known, w))) return false;
	const cells = { [column]: word };
	const expect = { [column]: known };
	if (!(await replaceUntried(t, orgId, { tab: 'People', sheetId: p.sheet_id, cells, expect }))) {
		const first = (p.name ?? '').split(' ')[0] || 'Someone';
		await queueWrite(t, orgId, { tab: 'People', sheetId: p.sheet_id, kind: 'update', cells, expect, recordKey: personKey, about: `${first}'s buddy preference` });
	}
	return true;
}

/**
 * Legacy fallback when a workbook still has Buddy on Shifts and not on People:
 * queues the Buddy cell of a booking's own Shifts row.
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
	const ours = [BUDDY_YES, BUDDY_NO];
	if (known.trim() !== '' && !ours.some((w) => same(known, w))) return false;
	await queueWrite(t, orgId, { tab: 'Shifts', sheetId, kind: 'update', cells: { [column]: word }, expect: { [column]: known }, recordKey: bookingKey });
	return true;
}
