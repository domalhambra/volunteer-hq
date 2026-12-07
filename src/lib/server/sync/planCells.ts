import { and, eq, gte, isNull, or } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { writesWorkbook } from '../app/mode';
import { ID_HEADER } from '../../workbook/shape';
import { PLAN_HEADERS, RETURN_PLAN, SHEETS_PLAN, parseReturnPlan, parseSheetsPlan, planCells } from '../../schedule/planCells';
import type { Cells } from './sheets';
import { columnOf, knownCell, lastAppValue, lastAppValues, queueWrite, replaceUntried, same } from './outbox';
import { rowIdOf } from './shiftCells';

/** Who a plan taken in from the workbook is answered by, in `sheet_plan.answered_by` and history. */
export const WORKBOOK_BY = 'workbook';

const text = (v: unknown) => String(v ?? '').trim();
const PARSE: Record<string, (v: string) => unknown> = { [SHEETS_PLAN]: parseSheetsPlan, [RETURN_PLAN]: parseReturnPlan };

/** The latest good read, with the column of each plan header on Shifts; null when the workbook has not both. */
async function planColumns(t: Db, orgId: string) {
	const runs = (await forOrg(t, orgId).select(schema.import_run, eq(schema.import_run.ok, true))).sort(
		(a, b) => b.started_at.getTime() - a.started_at.getTime()
	);
	const run = runs[0];
	const columns = run?.columns?.['Shifts'];
	if (!run || !columns) return null;
	const id = columnOf(columns, ID_HEADER);
	const sheets = columnOf(columns, SHEETS_PLAN);
	const back = columnOf(columns, RETURN_PLAN);
	if (id === undefined || sheets === undefined || back === undefined) return null;
	return { run, id, sheets, back };
}

/**
 * Queues the Sheets plan and Return plan cells of a booking's own Shifts row
 * (W14) from its plan as it is now. Nothing for a group that does not write its
 * workbook, a workbook without both columns, a booking with no row ID or one
 * the app cleared. Return plan is written only once the way back was answered
 * (`return_answered_at`), never from the guess. A cell that already says the same is left alone; so is a
 * cell holding words that are not on the list (a note typed by hand). Each
 * write expects the cell as the app last knew it, so a cell changed in the
 * workbook since the last read is never written over: the next read takes it
 * in. In the caller's transaction; the caller drains after it commits.
 * Answers the headers queued.
 */
export async function queuePlanCells(t: Db, orgId: string, bookingKey: string): Promise<string[]> {
	const [group] = await t.select({ mode: schema.org.mode }).from(schema.org).where(eq(schema.org.id, orgId));
	if (!group || !writesWorkbook(group.mode)) return [];
	if (!(await planColumns(t, orgId))) return [];
	const scoped = forOrg(t, orgId);
	const [b] = await scoped.select(schema.booking, eq(schema.booking.source_key, bookingKey));
	const sheetId = b ? rowIdOf(b) : null;
	if (!b || !sheetId || schema.CLEARED.includes(b.state)) return [];
	const [plan] = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, bookingKey));
	const words = planCells(plan ?? null);
	const send: Cells = {};
	const expect: Cells = {};
	for (const header of PLAN_HEADERS) {
		const known = await knownCell(t, orgId, 'Shifts', sheetId, header);
		if (header === RETURN_PLAN && !plan?.return_answered_at) {
			// The way back goes to the workbook only once someone answered it, never the
			// app's guess. Words the app wrote itself are taken back (an answer undone).
			const last = await lastAppValue(t, orgId, 'Shifts', sheetId, header);
			if (known.trim() === '' || last === null || !same(known, last)) continue;
			send[header] = '';
			expect[header] = known;
			continue;
		}
		if (same(known, words[header])) continue;
		if (known.trim() !== '' && PARSE[header](known) === null) continue;
		send[header] = words[header];
		expect[header] = known;
	}
	const queued = Object.keys(send);
	if (queued.length === 0) return queued;
	if (!(await replaceUntried(t, orgId, { tab: 'Shifts', sheetId, cells: send, expect }))) {
		await queueWrite(t, orgId, { tab: 'Shifts', sheetId, kind: 'update', cells: send, expect, recordKey: bookingKey });
	}
	return queued;
}

/** What one booking's row says that the app does not, for `takeTypedPlans`. */
export type TypedPlan = { bookingKey: string; has: ReturnType<typeof parseSheetsPlan>; back: ReturnType<typeof parseReturnPlan> };

/**
 * In a synced read's transaction, after the rows are stored: each booking that
 * holds a spot whose Shifts row says a Sheets plan or Return plan from the list
 * that differs from its plan, and that the app did not write itself (its last
 * value for the cell), was typed in the workbook (W14). A row with an app write
 * the read cannot show yet (pending, or landed since `readStart`) is left
 * alone. A blank cell or words not on the list change nothing. The caller
 * applies each answer through the app's own saves.
 */
export async function typedPlans(t: Db, orgId: string, readStart: Date): Promise<TypedPlan[]> {
	const cols = await planColumns(t, orgId);
	if (!cols) return [];
	const scoped = forOrg(t, orgId);
	const rows = await scoped.select(schema.import_row, and(eq(schema.import_row.run_id, cols.run.id), eq(schema.import_row.tab, 'Shifts')));
	const byId = new Map(rows.map((r) => [text(r.cells[cols.id]), r]));
	const sw = schema.sheet_write;
	const flying = new Set(
		(
			await scoped.select(
				sw,
				and(eq(sw.tab, 'Shifts'), isNull(sw.held_at), isNull(sw.given_up_at), or(isNull(sw.written_at), gte(sw.written_at, readStart)))
			)
		)
			.filter((w) => PLAN_HEADERS.some((h) => h in w.cells))
			.map((w) => w.sheet_id)
	);
	const lastSheets = await lastAppValues(t, orgId, 'Shifts', SHEETS_PLAN);
	const lastBack = await lastAppValues(t, orgId, 'Shifts', RETURN_PLAN);
	const plans = new Map((await scoped.select(schema.sheet_plan)).map((p) => [p.booking_key, p]));
	const out: TypedPlan[] = [];
	for (const b of await scoped.select(schema.booking)) {
		if (!schema.HOLDS_SPOT.includes(b.state)) continue;
		const id = rowIdOf(b);
		const row = id ? byId.get(id) : undefined;
		if (!id || !row || flying.has(id)) continue;
		const plan = plans.get(b.source_key);
		const sheetsCell = text(row.cells[cols.sheets]);
		const backCell = text(row.cells[cols.back]);
		const mine = (last: Map<string, string>, cell: string) => last.has(id) && same(last.get(id)!, cell);
		let has = parseSheetsPlan(sheetsCell);
		if (has === (plan?.has ?? null) || mine(lastSheets, sheetsCell)) has = null;
		let back = parseReturnPlan(backCell);
		if (back === (plan?.return_how ?? null) || mine(lastBack, backCell)) back = null;
		if (has || back) out.push({ bookingKey: b.source_key, has, back });
	}
	return out;
}
