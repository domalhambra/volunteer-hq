import { and, eq, gte, inArray, isNotNull, isNull } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { logChange, type Tracked } from '../app/history';
import { isBlank, parseNumber } from '../../workbook/cells';
import type { ReadResult } from '../../workbook/read';
import { BUDDY_COLUMN, COLLECTED_HEADER, headerNames, ID_HEADER, TABS, type Cell } from '../../workbook/shape';
import { columnOf } from '../sync/outbox';
import { same } from '../sync/sheets';

type ReadOk = Extract<ReadResult, { ok: true }>;
type WriteRow = typeof schema.sheet_write.$inferSelect;

const SHEET_LOG_TAB = TABS.sheetLog.name;

/** Workbook cells the app writes from a volunteer's answer (excluding retired Going with a friend). */
const WATCHED_HEADERS: Record<string, readonly string[]> = {
	[TABS.people.name]: ['Usual days', 'Usual times', BUDDY_COLUMN],
	[TABS.shifts.name]: [BUDDY_COLUMN],
	[SHEET_LOG_TAB]: ['Sheets']
};

export type SheetOverride = {
	tab: string;
	row: number;
	column: string;
	sheetId: string;
	recordKey: string;
	table: Tracked;
	wantsBuddy?: boolean | null;
	personKey?: string | null;
	hasPersonBuddy?: boolean;
	hasShiftBuddy?: boolean;
	stackId?: string | null;
	delivered?: boolean;
	sheetsCount?: number | null;
};

const cellText = (v: unknown) => (v === null || v === undefined ? '' : String(v));
const keyIn = (cells: Record<string, string>, tab: string, header: string) =>
	headerNames(tab, header).find((h) => h in cells);

/**
 * Finds volunteer-answered workbook cells whose incoming sheet value no longer
 * matches the newest landed write the app sent for that cell, skipping cells
 * with a pending/unseen write and overrides already noticed by the previous read.
 */
export async function findSheetOverrides(
	t: Db,
	orgId: string,
	result: ReadOk,
	now: Date
): Promise<SheetOverride[]> {
	const [group] = await t
		.select({ syncSince: schema.org.sync_since })
		.from(schema.org)
		.where(eq(schema.org.id, orgId));
	const scoped = forOrg(t, orgId);
	const sw = schema.sheet_write;
	const writes = await scoped.select(
		sw,
		and(
			inArray(sw.tab, Object.keys(WATCHED_HEADERS)),
			isNull(sw.held_at),
			isNull(sw.given_up_at),
			group?.syncSince ? gte(sw.created_at, group.syncSince) : undefined
		)
	);
	if (writes.length === 0) return [];

	const pendingKeys = new Set<string>();
	const newestLanded = new Map<string, { write: WriteRow; value: string }>();
	writes.sort(
		(a, b) =>
			b.created_at.getTime() - a.created_at.getTime() ||
			(b.written_at?.getTime() ?? 0) - (a.written_at?.getTime() ?? 0)
	);

	for (const w of writes) {
		const watched = WATCHED_HEADERS[w.tab];
		if (!watched) continue;
		const unseen = !w.written_at || w.written_at >= now;
		for (const header of watched) {
			const k = keyIn(w.cells, w.tab, header);
			if (!k) continue;
			const cellKey = `${w.tab}\n${w.sheet_id}\n${header}`;
			if (unseen) {
				pendingKeys.add(cellKey);
				continue;
			}
			if (!newestLanded.has(cellKey)) {
				newestLanded.set(cellKey, { write: w, value: w.cells[k] });
			}
		}
	}
	if (newestLanded.size === 0) return [];

	const latestRun = (await scoped.select(schema.import_run, eq(schema.import_run.ok, true))).sort(
		(a, b) => b.started_at.getTime() - a.started_at.getTime()
	)[0];
	const prevRowsByTabId = new Map<string, Cell[]>();
	if (latestRun?.columns) {
		const prevRows = await scoped.select(schema.import_row, eq(schema.import_row.run_id, latestRun.id));
		for (const r of prevRows) {
			const cols = latestRun.columns[r.tab];
			const idCol = cols ? columnOf(cols, ID_HEADER, r.tab) : undefined;
			const id = idCol !== undefined ? cellText(r.cells[idCol]).trim() : '';
			if (id) prevRowsByTabId.set(`${r.tab}\n${id}`, r.cells);
		}
	}

	const incomingByTabId = new Map<string, ReadOk['originals'][number][]>();
	for (const o of result.originals) {
		const cols = result.columns[o.tab];
		const idCol = cols ? columnOf(cols, ID_HEADER, o.tab) : undefined;
		const id = idCol !== undefined ? cellText(o.cells[idCol]).trim() : '';
		if (!id) continue;
		const key = `${o.tab}\n${id}`;
		const list = incomingByTabId.get(key);
		if (list) list.push(o);
		else incomingByTabId.set(key, [o]);
	}

	const stacksByLogId = new Map<string, typeof schema.sheet_stack.$inferSelect>();
	for (const s of await scoped.select(schema.sheet_stack, isNotNull(schema.sheet_stack.sheet_log_id))) {
		if (s.sheet_log_id) stacksByLogId.set(s.sheet_log_id, s);
	}
	const reqById = new Map(result.sheetRequests.filter((r) => r.sheetId).map((r) => [r.sheetId!, r]));
	const personById = new Map(result.people.filter((p) => p.sheetId).map((p) => [p.sheetId!, p]));
	const bookingById = new Map(result.bookings.filter((b) => b.sheetId).map((b) => [b.sheetId!, b]));
	const hasPersonBuddy = result.columns[TABS.people.name]?.[BUDDY_COLUMN] !== undefined;
	const hasShiftBuddy = result.columns[TABS.shifts.name]?.[BUDDY_COLUMN] !== undefined;

	const overrides: SheetOverride[] = [];
	for (const [cellKey, { write, value: writtenText }] of newestLanded) {
		if (pendingKeys.has(cellKey)) continue;
		const tab = write.tab;
		const sheetId = write.sheet_id;
		const header = cellKey.split('\n')[2];

		if (tab === SHEET_LOG_TAB) {
			if (writtenText.trim() === '') continue;
			const stack = stacksByLogId.get(sheetId);
			if (!stack || stack.unlinked_at || write.record_key !== `stack:${stack.id}`) continue;
		}

		const rows = incomingByTabId.get(`${tab}\n${sheetId}`);
		if (rows?.length !== 1) continue;
		const incomingRow = rows[0];
		const cols = result.columns[tab];
		const col = cols ? columnOf(cols, header, tab) : undefined;
		if (col === undefined) continue;

		const incomingText = cellText(incomingRow.cells[col]);
		if (same(incomingText, writtenText)) continue;

		if (latestRun && latestRun.started_at.getTime() > write.written_at!.getTime()) {
			const prevCols = latestRun.columns?.[tab];
			const prevCol = prevCols ? columnOf(prevCols, header, tab) : undefined;
			const prevCells = prevRowsByTabId.get(`${tab}\n${sheetId}`);
			if (prevCells && prevCol !== undefined && same(incomingText, cellText(prevCells[prevCol]))) {
				continue;
			}
		}

		if (tab === TABS.people.name) {
			const p = personById.get(sheetId);
			overrides.push({
				tab,
				row: incomingRow.row,
				column: header,
				sheetId,
				recordKey: write.record_key,
				table: 'person',
				...(header === BUDDY_COLUMN
					? { wantsBuddy: p?.wantsBuddy ?? null, personKey: p?.key ?? write.record_key, hasShiftBuddy }
					: {})
			});
		} else if (tab === TABS.shifts.name) {
			const b = bookingById.get(sheetId);
			overrides.push({
				tab,
				row: incomingRow.row,
				column: header,
				sheetId,
				recordKey: write.record_key,
				table: 'booking',
				wantsBuddy: b?.wantsBuddy ?? null,
				personKey: b?.personKey ?? null,
				hasPersonBuddy
			});
		} else if (tab === SHEET_LOG_TAB) {
			const stack = stacksByLogId.get(sheetId)!;
			const req = reqById.get(sheetId);
			const deliveredCol = cols ? columnOf(cols, 'Delivered on', tab) : undefined;
			const collectedCol = cols ? columnOf(cols, COLLECTED_HEADER, tab) : undefined;
			const verifiedCol = cols ? columnOf(cols, 'Signatures verified', tab) : undefined;
			const delivered = Boolean(
				req?.delivered ||
					(deliveredCol !== undefined && !isBlank(incomingRow.cells[deliveredCol])) ||
					(collectedCol !== undefined && !isBlank(incomingRow.cells[collectedCol])) ||
					(verifiedCol !== undefined && !isBlank(incomingRow.cells[verifiedCol]))
			);
			const parsed = req ? req.sheetsNeeded : parseNumber(incomingRow.cells[col]);
			const sheetsCount = parsed !== null && Number.isFinite(parsed) ? Math.round(parsed) : null;
			overrides.push({
				tab,
				row: incomingRow.row,
				column: header,
				sheetId,
				recordKey: write.record_key,
				table: 'sheet_stack',
				stackId: stack.id,
				delivered,
				sheetsCount
			});
		}
	}

	return overrides;
}

/**
 * Applies sheet-wins sync-back to app records for overridden volunteer cells
 * and logs one plain notice per overridden cell (tab, row and column only,
 * never cell values).
 */
export async function applySheetOverrides(
	t: Db,
	orgId: string,
	overrides: SheetOverride[],
	now: Date
): Promise<void> {
	if (overrides.length === 0) return;
	const scoped = forOrg(t, orgId);

	for (const o of overrides) {
		if (o.tab === TABS.people.name && o.column === BUDDY_COLUMN && o.personKey) {
			if (!o.hasShiftBuddy) {
				await scoped.update(
					schema.booking,
					{ wants_buddy: o.wantsBuddy ?? null },
					eq(schema.booking.person_key, o.personKey)
				);
			}
		} else if (o.tab === TABS.shifts.name && o.column === BUDDY_COLUMN) {
			await scoped.update(
				schema.booking,
				{ wants_buddy: o.wantsBuddy ?? null },
				eq(schema.booking.source_key, o.recordKey)
			);
			if (!o.hasPersonBuddy && o.personKey) {
				const bookings = await scoped.select(
					schema.booking,
					eq(schema.booking.person_key, o.personKey)
				);
				const active = bookings.filter((b) => schema.HOLDS_SPOT.includes(b.state));
				const hasOther = active.some((b) => b.source_key !== o.recordKey && b.wants_buddy !== null);
				if (!hasOther) {
					await scoped.update(
						schema.person,
						{ wants_buddy: o.wantsBuddy ?? null },
						eq(schema.person.source_key, o.personKey)
					);
				}
			}
		} else if (o.tab === SHEET_LOG_TAB && headerNames(SHEET_LOG_TAB, 'Sheets').includes(o.column) && o.stackId && !o.delivered) {
			const [stack] = await scoped.select(schema.sheet_stack, eq(schema.sheet_stack.id, o.stackId));
			if (stack && stack.sheet_log_id === o.sheetId && !stack.closed_at && !stack.unlinked_at) {
				const count = o.sheetsCount ?? null;
				await scoped.update(schema.sheet_stack, { sheets: count }, eq(schema.sheet_stack.id, stack.id));
				const plans = await scoped.select(schema.sheet_plan, eq(schema.sheet_plan.stack_id, stack.id));
				const needPlans = plans.filter((p) => p.has === 'pickup' || p.has === 'dropoff');
				if (needPlans.length > 0) {
					const bookings = await scoped.select(
						schema.booking,
						inArray(schema.booking.source_key, needPlans.map((p) => p.booking_key))
					);
					const liveKeys = new Set(
						bookings.filter((b) => schema.HOLDS_SPOT.includes(b.state)).map((b) => b.source_key)
					);
					const livePlanIds = needPlans.filter((p) => liveKeys.has(p.booking_key)).map((p) => p.id);
					if (livePlanIds.length > 0) {
						await scoped.update(
							schema.sheet_plan,
							{ sheets: count },
							inArray(schema.sheet_plan.id, livePlanIds)
						);
					}
				}
				if (count !== null && count >= 1) {
					await scoped.update(
						schema.sheet_ask,
						{ count },
						and(eq(schema.sheet_ask.stack_id, stack.id), isNull(schema.sheet_ask.closed_at))
					);
				} else if (count === 0) {
					await scoped.update(
						schema.sheet_ask,
						{ closed_at: now },
						and(eq(schema.sheet_ask.stack_id, stack.id), isNull(schema.sheet_ask.closed_at))
					);
				}
			}
		}

		await logChange(t, orgId, {
			by: 'The app',
			words: `${o.tab} row ${o.row}, ${o.column} was changed in the workbook. The workbook value is kept.`,
			table: o.table,
			key: o.recordKey,
			before: null,
			after: null,
			at: now
		});
	}
}
