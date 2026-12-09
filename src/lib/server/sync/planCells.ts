import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { writesWorkbook } from '../app/mode';
import { ID_HEADER, STACK_ID_HEADER } from '../../workbook/shape';
import type { Cells } from './sheets';
import { columnOf, knownCell, lastAppValue, queueWrite, replaceUntried, same } from './outbox';
import { rowIdOf } from './shiftCells';

/** The Shifts column naming the Sheet log row of the booking's stack (R1, 2026-12-08). */
export const STACK_ID = STACK_ID_HEADER;

/**
 * Queues the Stack ID cell of a booking's own Shifts row (R1, 2026-12-08): the
 * ID of the Sheet log row its stack is linked to. Since the pipeline
 * restructure the app no longer writes Sheets plan or Return plan; the Sheet
 * log carries the plan, and the workbook sums Signatures reported by Stack ID.
 * Nothing for a group that does not write its workbook, a workbook without
 * Stack ID, a booking with no row ID or one the app cleared, or a booking whose
 * stack is not linked. The cell is written only when it is blank or holds the
 * app's last value, so an ID typed by hand stays. Each write expects the cell
 * as the app last knew it. In the caller's transaction; the caller drains after
 * it commits. Answers the headers queued.
 */
export async function queuePlanCells(t: Db, orgId: string, bookingKey: string): Promise<string[]> {
	const [group] = await t.select({ mode: schema.org.mode }).from(schema.org).where(eq(schema.org.id, orgId));
	if (!group || !writesWorkbook(group.mode)) return [];
	if (!(await stackIdColumn(t, orgId))) return [];
	const scoped = forOrg(t, orgId);
	const [b] = await scoped.select(schema.booking, eq(schema.booking.source_key, bookingKey));
	const sheetId = b ? rowIdOf(b) : null;
	if (!b || !sheetId || schema.CLEARED.includes(b.state)) return [];
	const [plan] = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, bookingKey));
	if (!plan?.stack_id) return [];
	const [stack] = await scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, plan.stack_id));
	const id = stack?.sheet_log_id?.trim();
	if (!id) return [];
	const known = await knownCell(t, orgId, 'Shifts', sheetId, STACK_ID);
	if (same(known, id)) return [];
	if (known.trim() !== '') {
		const last = await lastAppValue(t, orgId, 'Shifts', sheetId, STACK_ID);
		if (last === null || !same(known, last)) return [];
	}
	const send: Cells = { [STACK_ID]: id };
	const expect: Cells = { [STACK_ID]: known };
	if (!(await replaceUntried(t, orgId, { tab: 'Shifts', sheetId, cells: send, expect }))) {
		await queueWrite(t, orgId, { tab: 'Shifts', sheetId, kind: 'update', cells: send, expect, recordKey: bookingKey });
	}
	return [STACK_ID];
}

/** Whether the latest good read found Stack ID on Shifts. */
async function stackIdColumn(t: Db, orgId: string): Promise<boolean> {
	const runs = (await forOrg(t, orgId).select(schema.import_run, eq(schema.import_run.ok, true))).sort(
		(a, b) => b.started_at.getTime() - a.started_at.getTime()
	);
	const columns = runs[0]?.columns?.['Shifts'];
	return !!columns && columnOf(columns, STACK_ID) !== undefined && columnOf(columns, ID_HEADER) !== undefined;
}
