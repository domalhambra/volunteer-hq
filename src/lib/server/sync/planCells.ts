import { and, eq, inArray, isNotNull, isNull } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { writesWorkbook } from '../app/mode';
import { COLLECTED_HEADER, FOR_SHIFT_HEADER, ID_HEADER, STACK_ID_HEADER } from '../../workbook/shape';
import { norm } from '../../workbook/keys';
import type { Cells } from './sheets';
import { columnOf, knownCell, lastAppValue, queueWrite, replaceUntried, same, SHEET_LOG_TAB } from './outbox';
import { rowIdOf } from './shiftCells';

/** The Shifts column naming the Sheet log row of the booking's stack (R1, 2026-12-08). */
export const STACK_ID = STACK_ID_HEADER;

/**
 * Queues the Stack ID cell of a booking's own Shifts row (R1, 2026-12-08): the
 * ID of the Sheet log row its stack is linked to. Since the pipeline
 * restructure the app no longer writes Sheets plan or Return plan; the Sheet
 * log carries the plan, and the workbook sums Signatures reported by Stack ID.
 * Nothing for a group that does not write its workbook, a workbook without
 * Stack ID, a booking with no row ID, a booking that no longer holds its spot
 * (cancelled, moved or a no: its row keeps the Stack ID it had, 2026-12-10),
 * or a booking whose stack is not linked. The cell is written only when it is blank or holds the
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
	// A booking that no longer holds its spot (cancelled, moved, a no) keeps the Stack ID it had (2026-12-10).
	if (!b || !sheetId || !schema.HOLDS_SPOT.includes(b.state)) return [];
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
	await queueStackIdCell(t, orgId, bookingKey, sheetId, id, known);
	return [STACK_ID];
}

/** Queues one Stack ID cell, expecting it as the app last knew it, folded into an untried write for the row when there is one. */
async function queueStackIdCell(t: Db, orgId: string, bookingKey: string, sheetId: string, id: string, known: string): Promise<void> {
	const send: Cells = { [STACK_ID]: id };
	const expect: Cells = { [STACK_ID]: known };
	if (!(await replaceUntried(t, orgId, { tab: 'Shifts', sheetId, cells: send, expect }))) {
		await queueWrite(t, orgId, { tab: 'Shifts', sheetId, kind: 'update', cells: send, expect, recordKey: bookingKey });
	}
}

/** One open Sheet log row for a person: a Sheet log row without Collected on, with its holding stack when there is one. */
export type OpenSheetLogRow = {
	sheetId: string;
	stackId: string | null;
	sheets: number | null;
};

/** Whether any booking on a stack (by plan or by Stack ID) already has a retriever set (a receipt was pressed). */
async function stackHasRetriever(
	t: Db,
	orgId: string,
	stack: Pick<typeof schema.sheet_stack.$inferSelect, 'id' | 'sheet_log_id'>
): Promise<boolean> {
	const scoped = forOrg(t, orgId);
	const plans = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.stack_id, stack.id));
	const keys = plans.map((p) => p.booking_key);
	const sheetId = (stack.sheet_log_id ?? '').trim();
	const [byPlan, bySheetId] = await Promise.all([
		keys.length > 0 ? scoped.select(schema.booking, inArray(schema.booking.source_key, keys)) : Promise.resolve([]),
		sheetId ? scoped.select(schema.booking, eq(schema.booking.stack_sheet_id, sheetId)) : Promise.resolve([])
	]);
	return [...byPlan, ...bySheetId].some((b) => (b.retriever ?? '').trim() !== '');
}

/**
 * Open Sheet log rows for a person (no Collected on): every open
 * `sheet_request` row for the person regardless of whether a stack (open or
 * closed) still holds its ID, plus any linked `sheet_stack` row not yet seen
 * by a read. Rows held by another person's stack, by the person's own
 * unlinked stack, or by a closed stack whose receipt was already pressed (a
 * booking on the stack has a retriever set) are skipped so the app never links
 * a second stack to one Sheet log ID, writes to an unlinked stack, or reopens
 * a receipt-closed stack untracked. Deduped by Sheet log ID.
 */
export async function openSheetLogRows(t: Db, orgId: string, personKey: string): Promise<OpenSheetLogRow[]> {
	const scoped = forOrg(t, orgId);
	const st = schema.sheet_stack;
	const sr = schema.sheet_request;
	const [personRows, allLinkedStacks, requests, asks] = await Promise.all([
		scoped.select(schema.person, eq(schema.person.source_key, personKey)),
		scoped.select(st, isNotNull(st.sheet_log_id)),
		scoped.select(sr, and(eq(sr.person_key, personKey), isNotNull(sr.sheet_id))),
		scoped.select(schema.sheet_ask, eq(schema.sheet_ask.person_key, personKey))
	]);
	const askStackIds = new Set(asks.map((a) => a.stack_id).filter((id): id is string => !!id));
	const isNoShift = async (id: string) => (await knownCell(t, orgId, SHEET_LOG_TAB, id, FOR_SHIFT_HEADER)).trim() === 'No shift';
	const personName = personRows[0]?.name?.trim() ?? '';
	const stepKeys = requests.flatMap((r) => [`${r.source_key}:back`, `${r.source_key}:keeper`]);
	const doneSteps =
		stepKeys.length > 0
			? new Set((await scoped.select(schema.handoff, inArray(schema.handoff.source_key, stepKeys))).map((h) => h.source_key))
			: new Set<string>();
	const finishedSheetIds = new Set(
		requests
			.filter((r) => doneSteps.has(`${r.source_key}:back`) || doneSteps.has(`${r.source_key}:keeper`))
			.map((r) => (r.sheet_id ?? '').trim())
			.filter((id) => id !== '')
	);
	const requestIds = new Set(requests.map((r) => (r.sheet_id ?? '').trim()).filter((id) => id !== ''));
	const holderBySheetId = new Map<string, typeof schema.sheet_stack.$inferSelect>();
	for (const s of allLinkedStacks) {
		const id = (s.sheet_log_id ?? '').trim();
		if (id) holderBySheetId.set(id, s);
	}
	const personStacks = allLinkedStacks.filter((s) => s.person_key === personKey && s.unlinked_at === null);
	const isCollectedInKnown = async (id: string) => (await knownCell(t, orgId, SHEET_LOG_TAB, id, COLLECTED_HEADER)).trim() !== '';
	const out: OpenSheetLogRow[] = [];
	const seen = new Set<string>();
	for (const r of [...requests].sort((a, b) => b.source_row - a.source_row)) {
		const id = (r.sheet_id ?? '').trim();
		if (!id || seen.has(id) || finishedSheetIds.has(id)) continue;
		const holder = holderBySheetId.get(id);
		if (holder && askStackIds.has(holder.id)) continue;
		if (holder && (holder.person_key !== personKey || holder.unlinked_at !== null)) continue;
		if (await isNoShift(id)) continue;
		if (holder && holder.closed_at !== null && (await stackHasRetriever(t, orgId, holder))) continue;
		if (await isCollectedInKnown(id)) continue;
		seen.add(id);
		const sheets = holder ? holder.sheets : r.sheets_needed !== null && Number.isInteger(r.sheets_needed) ? r.sheets_needed : null;
		out.push({ sheetId: id, stackId: holder?.id ?? null, sheets });
	}
	for (const s of personStacks) {
		if (askStackIds.has(s.id)) continue;
		const id = (s.sheet_log_id ?? '').trim();
		if (!id || seen.has(id) || finishedSheetIds.has(id)) continue;
		if (await isNoShift(id)) continue;
		if (await isCollectedInKnown(id)) continue;
		if (s.closed_at !== null && (await stackHasRetriever(t, orgId, s))) continue;
		if (s.closed_at !== null && !requestIds.has(id)) {
			const circ = (await knownCell(t, orgId, SHEET_LOG_TAB, id, 'Circulator')).trim();
			if (!circ || (personName && norm(circ) !== norm(personName))) continue;
		}
		seen.add(id);
		out.push({ sheetId: id, stackId: s.id, sheets: s.sheets });
	}
	return out;
}

/**
 * Links a reported booking that belongs to no stack to the person's open stack
 * (2026-12-09), so the workbook counts its signatures once: Home adds a Shifts
 * row's Signatures reported unless its Stack ID names a Sheet log row with
 * Signatures counted. Only for a synced group whose latest read found Stack ID,
 * a booking with a row ID that the app has not cleared, with no Stack ID of its
 * own and no sheets plan on a stack. The person's open stacks (not closed, not
 * unlinked) with a Sheet log row are looked up: with exactly one, its ID is
 * queued into the booking's Stack ID cell and set on the app's copy
 * (`stack_sheet_id`) before the write is queued, so a read before it lands
 * keeps it; with none or more than one, nothing (never a guess). A Stack ID
 * cell that holds anything is left as it is. Answers the stack's id when the
 * booking is linked (queued, or the cell already held that ID), else null. The
 * caller decides the report qualifies (a count above 0, not "No"), writes the
 * stack's Sheet log row (`syncStack`) and drains after it commits.
 */
export async function linkToOpenStack(t: Db, orgId: string, bookingKey: string): Promise<string | null> {
	const [group] = await t.select({ mode: schema.org.mode }).from(schema.org).where(eq(schema.org.id, orgId));
	if (!group || !writesWorkbook(group.mode)) return null;
	if (!(await stackIdColumn(t, orgId))) return null;
	const scoped = forOrg(t, orgId);
	const [b] = await scoped.select(schema.booking, eq(schema.booking.source_key, bookingKey));
	const sheetId = b ? rowIdOf(b) : null;
	if (!b || !sheetId || schema.CLEARED.includes(b.state)) return null;
	if ((b.stack_sheet_id ?? '').trim() !== '') return null;
	const [plan] = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, bookingKey));
	if (plan?.stack_id) return null;
	const st = schema.sheet_stack;
	const askStackIds = new Set(
		(await scoped.select(schema.sheet_ask, eq(schema.sheet_ask.person_key, b.person_key))).map((a) => a.stack_id).filter((id): id is string => !!id)
	);
	const rawOpen = (
		await scoped.select(st, and(eq(st.person_key, b.person_key), isNull(st.closed_at), isNull(st.unlinked_at), isNotNull(st.sheet_log_id)))
	).filter((s) => (s.sheet_log_id ?? '').trim() !== '' && !askStackIds.has(s.id));
	const open: typeof rawOpen = [];
	for (const s of rawOpen) {
		if ((await knownCell(t, orgId, SHEET_LOG_TAB, s.sheet_log_id!.trim(), FOR_SHIFT_HEADER)).trim() === 'No shift') continue;
		open.push(s);
	}
	if (open.length !== 1) return null;
	const stack = open[0];
	const id = stack.sheet_log_id!.trim();
	const known = await knownCell(t, orgId, 'Shifts', sheetId, STACK_ID);
	if (known.trim() !== '' && !same(known, id)) return null;
	await scoped.update(schema.booking, { stack_sheet_id: id }, eq(schema.booking.source_key, bookingKey));
	if (!same(known, id)) await queueStackIdCell(t, orgId, bookingKey, sheetId, id, known);
	return stack.id;
}

/**
 * Links a pickup report's booking to the person's single open Sheet log row
 * (`openSheetLogRows`, including hand-typed rows and rows still open under a
 * closed stack). Queues Shifts Stack ID when Shifts has that column and the
 * booking has a row ID; never overwrites a typed Stack ID. When Shifts has no
 * Stack ID column or the booking has no row ID yet, still links the stack and
 * booking copy so `syncStack` can write the pickup cells there without adding
 * a duplicate Sheet log row.
 */
export async function linkPickupToOpenRow(t: Db, orgId: string, bookingKey: string, now: Date): Promise<{ stackId: string | null; queued: boolean }> {
	const [group] = await t.select({ mode: schema.org.mode }).from(schema.org).where(eq(schema.org.id, orgId));
	if (!group || !writesWorkbook(group.mode)) return { stackId: null, queued: false };
	const scoped = forOrg(t, orgId);
	const [b] = await scoped.select(schema.booking, eq(schema.booking.source_key, bookingKey));
	if (!b || schema.CLEARED.includes(b.state)) return { stackId: null, queued: false };
	if ((b.stack_sheet_id ?? '').trim() !== '') return { stackId: null, queued: false };
	const [plan] = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, bookingKey));
	if (plan?.stack_id) return { stackId: null, queued: false };
	const open = await openSheetLogRows(t, orgId, b.person_key);
	if (open.length !== 1) return { stackId: null, queued: false };
	const only = open[0];
	const id = only.sheetId;
	const sheetId = rowIdOf(b);
	const hasCol = !!sheetId && (await stackIdColumn(t, orgId));
	let known = '';
	if (hasCol && sheetId) {
		known = await knownCell(t, orgId, 'Shifts', sheetId, STACK_ID);
		if (known.trim() !== '' && !same(known, id)) return { stackId: null, queued: false };
	}
	let stackId = only.stackId;
	if (!stackId) {
		const [existing] = await scoped.select(schema.sheet_stack, eq(schema.sheet_stack.sheet_log_id, id));
		if (existing) {
			if (existing.person_key !== b.person_key || existing.unlinked_at !== null) return { stackId: null, queued: false };
			stackId = existing.id;
		} else {
			const [made] = await scoped.insert(schema.sheet_stack, {
				person_key: b.person_key,
				sheet_log_id: id,
				sheets: only.sheets,
				opened_at: now
			});
			stackId = made.id;
		}
	}
	const [stack] = await scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, stackId));
	if (stack && stack.person_key === b.person_key && stack.unlinked_at === null && stack.closed_at !== null) {
		if (await stackHasRetriever(t, orgId, stack)) return { stackId: null, queued: false };
		if ((await knownCell(t, orgId, SHEET_LOG_TAB, id, COLLECTED_HEADER)).trim() === '') {
			await scoped.update(schema.sheet_stack, { closed_at: null }, eq(schema.sheet_stack.id, stackId));
		}
	}
	await scoped.update(schema.booking, { stack_sheet_id: id }, eq(schema.booking.source_key, bookingKey));
	let queued = false;
	if (hasCol && sheetId && !same(known, id)) {
		await queueStackIdCell(t, orgId, bookingKey, sheetId, id, known);
		queued = true;
	}
	return { stackId, queued };
}

/**
 * Clears a booking's Shifts Stack ID cell when the app lets go of a Sheet log
 * row it created for a pickup, only if the cell still holds `oldId` and that
 * is the value the app last wrote there (never clears a typed value). Also
 * clears `booking.stack_sheet_id` when it still matches `oldId`. Answers
 * whether a clear was queued.
 */
export async function clearStackId(t: Db, orgId: string, bookingKey: string, oldId: string): Promise<boolean> {
	if (!oldId.trim()) return false;
	const [group] = await t.select({ mode: schema.org.mode }).from(schema.org).where(eq(schema.org.id, orgId));
	if (!group || !writesWorkbook(group.mode)) return false;
	const scoped = forOrg(t, orgId);
	const [b] = await scoped.select(schema.booking, eq(schema.booking.source_key, bookingKey));
	if (!b) return false;
	const sheetId = rowIdOf(b);
	if (!sheetId || !(await stackIdColumn(t, orgId))) {
		if (same(b.stack_sheet_id ?? '', oldId)) {
			await scoped.update(schema.booking, { stack_sheet_id: null }, eq(schema.booking.source_key, bookingKey));
		}
		return false;
	}
	const known = await knownCell(t, orgId, 'Shifts', sheetId, STACK_ID);
	if (!same(known, oldId)) return false;
	const last = await lastAppValue(t, orgId, 'Shifts', sheetId, STACK_ID);
	if (last === null || !same(last, oldId)) return false;
	if (same(b.stack_sheet_id ?? '', oldId)) {
		await scoped.update(schema.booking, { stack_sheet_id: null }, eq(schema.booking.source_key, bookingKey));
	}
	await queueStackIdCell(t, orgId, bookingKey, sheetId, '', known);
	return true;
}

/**
 * Moves a report-linked booking (no plan; `stack_sheet_id` set by
 * `linkToOpenStack`) from its stack's old Sheet log row to the new one, after
 * a dropped stack is linked again (2026-12-09). Only for a booking that still
 * holds its spot (a cancelled row is never repointed, 2026-12-10), and only
 * where the Stack ID cell still holds the old ID and that is the value the app
 * last wrote there: an ID someone typed is never written over. Answers whether it moved the booking.
 */
export async function repointStackId(t: Db, orgId: string, bookingKey: string, oldId: string, newId: string): Promise<boolean> {
	if (same(oldId, newId)) return false;
	if (!(await stackIdColumn(t, orgId))) return false;
	const scoped = forOrg(t, orgId);
	const [b] = await scoped.select(schema.booking, eq(schema.booking.source_key, bookingKey));
	const sheetId = b ? rowIdOf(b) : null;
	if (!b || !sheetId || !schema.HOLDS_SPOT.includes(b.state) || !same(b.stack_sheet_id ?? '', oldId)) return false;
	const known = await knownCell(t, orgId, 'Shifts', sheetId, STACK_ID);
	if (!same(known, oldId)) return false;
	const last = await lastAppValue(t, orgId, 'Shifts', sheetId, STACK_ID);
	if (last === null || !same(last, oldId)) return false;
	await scoped.update(schema.booking, { stack_sheet_id: newId }, eq(schema.booking.source_key, bookingKey));
	await queueStackIdCell(t, orgId, bookingKey, sheetId, newId, known);
	return true;
}

/** Whether the latest good read found Stack ID on Shifts. */
async function stackIdColumn(t: Db, orgId: string): Promise<boolean> {
	const runs = (await forOrg(t, orgId).select(schema.import_run, eq(schema.import_run.ok, true))).sort(
		(a, b) => b.started_at.getTime() - a.started_at.getTime()
	);
	const columns = runs[0]?.columns?.['Shifts'];
	return !!columns && columnOf(columns, STACK_ID) !== undefined && columnOf(columns, ID_HEADER) !== undefined;
}

/**
 * Keeps Shifts Status aligned when a volunteer changes their sheets answer on
 * an existing synced booking (V4/V5, 2026-12-10): Confirmed with sheets ->
 * Tentative when switching to pickup/dropoff, and Tentative -> Confirmed with
 * sheets when switching to have. Leaves Confirmed, sheets scheduled and any
 * other status untouched. Answers whether a write was queued.
 */
export async function queueSheetsStatus(t: Db, orgId: string, bookingKey: string, has: schema.SheetHas): Promise<boolean> {
	const [group] = await t.select({ mode: schema.org.mode }).from(schema.org).where(eq(schema.org.id, orgId));
	if (!group || !writesWorkbook(group.mode)) return false;
	const scoped = forOrg(t, orgId);
	const [b] = await scoped.select(schema.booking, eq(schema.booking.source_key, bookingKey));
	const sheetId = b ? rowIdOf(b) : null;
	if (!b || !sheetId || !schema.HOLDS_SPOT.includes(b.state)) return false;
	const known = await knownCell(t, orgId, 'Shifts', sheetId, 'Status');
	const next =
		(has === 'pickup' || has === 'dropoff') && same(known, 'Confirmed with sheets')
			? ({ status: 'Tentative', state: 'booked' } as const)
			: has === 'have' && same(known, 'Tentative')
				? ({ status: 'Confirmed with sheets', state: 'confirmed' } as const)
				: null;
	if (!next) return false;
	await scoped.update(schema.booking, { state: next.state }, eq(schema.booking.source_key, bookingKey));
	const send: Cells = { Status: next.status };
	const expect: Cells = { Status: known };
	if (!(await replaceUntried(t, orgId, { tab: 'Shifts', sheetId, cells: send, expect }))) {
		await queueWrite(t, orgId, { tab: 'Shifts', sheetId, kind: 'update', cells: send, expect, recordKey: bookingKey });
	}
	return true;
}
