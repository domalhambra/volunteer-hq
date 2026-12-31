import { and, eq, inArray, isNotNull, isNull, lt, notInArray, or, sql } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { latestGoodRun } from './latestRun';
import { isBlank } from '../../workbook/cells';
import { readWorkbook } from '../../workbook/read';
import { ID_HEADER, TABS } from '../../workbook/shape';
import { fetchWorkbook, ServiceAccountConfigError, type FetchOptions } from './fetch';
import {
	applyRead,
	GroupMovedError,
	NewerReadError,
	PeopleSortedError,
	rowsMissingIds,
	SheetLogSortedError,
	ShiftsSortedError,
	StoreError,
	WorkbookChangedError,
	type ReadOk
} from './store';
import { SORT_ERROR_KINDS } from './peopleSortGuard';
import { inGroup } from '../app/history';
import { keepsReading, writesWorkbook } from '../app/mode';
import { drainWrites, parityProblems, writerFor } from '../sync/outbox';
import { newSheetId, newSheetLogId, stampIds } from '../sync/sheets';
import { repairDroppedStacks, syncWaitingStacks } from '../sync/sheetLog';
import { syncPersonLinks } from '../sync/personLinks';

/** Failed runs are kept this long. A good run prunes every older run; a failed one prunes only failed ones. */
const KEEP_FAILED_RUNS_MS = 7 * 86_400_000;

export type RunResult = { ok: boolean; kind?: string; detail?: string };

/**
 * Reads one group's workbook and stores it. On any failure the group's
 * `last_read_error` and one `import_run` with `ok` false are written, and
 * nothing else changes: the mirrored rows, `import_row`, `problem`, older runs
 * and `last_matched_at` stay as the last good read left them. A failure prunes
 * only failed runs older than 7 days, never a good run, because `import_row`
 * cascades from the good run. A read older than the one already stored (its
 * `now` is earlier than `last_matched_at`) writes nothing, failed or not, and
 * returns `changed`.
 *
 * Logs group ids, error kinds, tab or header names and counts. Never a cell
 * value, never a message from Google or the driver.
 */
export async function runRead(
	db: Db,
	orgId: string,
	now: Date,
	fetchFn: typeof fetch = fetch,
	options: FetchOptions = {}
): Promise<RunResult> {
	// `org` has no org_id, so it is read by its id.
	const [group] = await db
		.select({ mode: schema.org.mode, workbookId: schema.org.workbook_id })
		.from(schema.org)
		.where(eq(schema.org.id, orgId));
	if (!group || !group.workbookId) return { ok: false, kind: 'no-workbook' };
	if (!keepsReading(group.mode)) return { ok: false, kind: 'moved' };

	const fetchedId = group.workbookId;
	/**
	 * Records a failed read. Takes the group's lock and writes only while the
	 * group still has the workbook that was fetched, so a stop that committed
	 * during the fetch is not undone, and only while no newer read has stored,
	 * so an old failure never covers a newer success. Otherwise nothing is written.
	 */
	const fail = async (kind: string, detail?: string): Promise<RunResult> => {
		const message = detail ? `${kind}: ${detail}` : kind;
		const wrote = await db.transaction(async (tx) => {
			const t = tx as unknown as Db;
			await t.execute(sql`select pg_advisory_xact_lock(hashtext(${orgId}))`);
			const [current] = await t
				.select({
					mode: schema.org.mode,
					workbookId: schema.org.workbook_id,
					lastMatchedAt: schema.org.last_matched_at
				})
				.from(schema.org)
				.where(eq(schema.org.id, orgId));
			if (!current || !keepsReading(current.mode) || current.workbookId !== fetchedId) return false;
			if (current.lastMatchedAt && current.lastMatchedAt > now) return false;
			await t
				.update(schema.org)
				.set({ last_read_error: message })
				.where(eq(schema.org.id, orgId));
			const scoped = forOrg(t, orgId);
			// Only failed runs: no import_row hangs off them, so nothing cascades. Keep sort-hold
			// runs until a successful read clears the hold, even if other errors intervene over >7 days.
			await scoped.delete(
				schema.import_run,
				and(
					eq(schema.import_run.ok, false),
					or(isNull(schema.import_run.error_kind), notInArray(schema.import_run.error_kind, [...SORT_ERROR_KINDS])),
					lt(schema.import_run.started_at, new Date(now.getTime() - KEEP_FAILED_RUNS_MS))
				)
			);
			await scoped.insert(schema.import_run, {
				started_at: now,
				finished_at: new Date(),
				ok: false,
				error_kind: kind,
				counts: null
			});
			return true;
		});
		if (!wrote) return { ok: false, kind: 'changed' };
		console.error(`read failed: group ${orgId}, ${message}`);
		return { ok: false, kind, detail };
	};

	let fetched;
	try {
		fetched = await fetchWorkbook(group.workbookId, fetchFn, options);
	} catch (error) {
		if (error instanceof ServiceAccountConfigError) return fail('not-configured');
		return fail('google-error');
	}
	if (!fetched.ok) return fail(fetched.kind);

	let result;
	try {
		result = readWorkbook(fetched.workbook);
	} catch {
		return fail('read-failed');
	}
	if (!result.ok) {
		if (result.missingTab) return fail('missing-tab', result.missingTab);
		if (result.missingHeader) {
			return fail('missing-header', `${result.missingHeader.tab}, ${result.missingHeader.header}`);
		}
		return fail('read-failed');
	}

	let stored: { runId: string; excludedOpenIds: Set<string> };
	try {
		stored = await applyRead(db, orgId, result, now, fetchedId);
	} catch (error) {
		if (error instanceof GroupMovedError) return { ok: false, kind: 'moved' };
		if (error instanceof WorkbookChangedError || error instanceof NewerReadError) {
			return { ok: false, kind: 'changed' };
		}
		if (error instanceof PeopleSortedError) {
			return fail('people-sorted', `${error.changed} of ${error.anchored}`);
		}
		if (error instanceof ShiftsSortedError) {
			return fail('shifts-sorted', `${error.changed} of ${error.anchored}`);
		}
		if (error instanceof SheetLogSortedError) {
			return fail('sheet-log-sorted', `${error.changed} of ${error.anchored}`);
		}
		if (error instanceof StoreError) return fail('store-failed', error.code);
		return fail('store-failed');
	}
	const rows = Object.values(result.counts).reduce((sum, c) => sum + c.rowsIn, 0);
	console.log(`read ok: group ${orgId}, ${Object.keys(result.counts).length} tabs, ${rows} rows`);
	if (stored.excludedOpenIds.size > 0) {
		console.log(`cleared cancels fixed: group ${orgId}, ${stored.excludedOpenIds.size}`);
	}
	if (writesWorkbook(group.mode)) {
		await afterSyncedRead(db, orgId, fetchedId, stored.runId, result, { ...options, fetch: fetchFn }, stored.excludedOpenIds);
	}
	return { ok: true };
}

/**
 * Carries IDs stamped on the workbook into the stored `import_row` cells,
 * `person.sheet_id`, `sheet_request.sheet_id` (rekeying `sheetlog:row:<n>` to
 * `sheetlog:<id>` and clearing its `no-id` problem), and `shift.open_sheet_ids`
 * so newly added rows are ready after this single read. Runs under the group
 * lock and stops if a newer good read already landed.
 */
async function carryStampedIds(
	db: Db,
	orgId: string,
	runId: string,
	tab: string,
	stamped: { row: number; id: string }[],
	result: ReadOk,
	excludedOpenIds: ReadonlySet<string> = new Set()
) {
	if (stamped.length === 0) return;
	const idCol = result.columns[tab]?.[ID_HEADER];
	if (idCol === undefined) return;
	const byRow = new Map(stamped.map((s) => [s.row, s.id]));

	await inGroup(db, orgId, async (t) => {
		const scoped = forOrg(t, orgId);
		const run = await latestGoodRun(t, orgId);
		if (run?.id !== runId) return;

		const storedRows = await scoped.select(
			schema.import_row,
			and(eq(schema.import_row.run_id, runId), eq(schema.import_row.tab, tab), inArray(schema.import_row.row_number, [...byRow.keys()]))
		);
		for (const r of storedRows) {
			const id = byRow.get(r.row_number);
			if (!id) continue;
			const cells = r.cells.slice();
			cells[idCol] = id;
			const targetKey = r.target_table === 'sheetRequests' && r.target_key ? `sheetlog:${id}` : undefined;
			await scoped.update(
				schema.import_row,
				{ cells, ...(targetKey ? { target_key: targetKey } : {}) },
				eq(schema.import_row.id, r.id)
			);
		}

		if (tab === TABS.people.name) {
			for (const s of stamped) {
				const orig = result.originals.find((o) => o.tab === tab && o.row === s.row);
				if (orig?.targetTable !== 'people' || !orig.targetKey) continue;
				await scoped.update(schema.person, { sheet_id: s.id }, eq(schema.person.source_key, orig.targetKey));
				const person = result.people.find((p) => p.key === orig.targetKey);
				if (person) person.sheetId = s.id;
			}
			return;
		}

		if (tab === TABS.places.name) {
			for (const s of stamped) {
				const orig = result.originals.find((o) => o.tab === tab && o.row === s.row);
				if (orig?.targetTable === 'places' && orig.targetKey) {
					await scoped.update(schema.place, { sheet_id: s.id }, eq(schema.place.source_key, orig.targetKey));
					const place = result.places.find((p) => p.key === orig.targetKey);
					if (place) place.sheetId = s.id;
				} else if (orig?.targetTable === 'events' && orig.targetKey) {
					await scoped.update(schema.event, { sheet_id: s.id }, eq(schema.event.source_key, orig.targetKey));
					const event = result.events.find((e) => e.key === orig.targetKey);
					if (event) event.sheetId = s.id;
				}
			}
			return;
		}

		if (tab === TABS.sheetLog.name) {
			await scoped.delete(
				schema.problem,
				and(
					eq(schema.problem.tab, tab),
					eq(schema.problem.kind, 'no-id'),
					inArray(schema.problem.row_number, stamped.map((s) => s.row))
				)
			);
			for (const s of stamped) {
				const orig = result.originals.find((o) => o.tab === tab && o.row === s.row);
				if (orig?.targetTable !== 'sheetRequests' || !orig.targetKey) continue;
				const oldKey = orig.targetKey;
				const newKey = `sheetlog:${s.id}`;
				await scoped.update(
					schema.sheet_request,
					{ sheet_id: s.id, source_key: newKey },
					eq(schema.sheet_request.source_key, oldKey)
				);
				for (const suffix of ['out', 'back', 'keeper'] as const) {
					await scoped.update(
						schema.handoff,
						{ source_key: `${newKey}:${suffix}` },
						eq(schema.handoff.source_key, `${oldKey}:${suffix}`)
					);
				}
				const req = result.sheetRequests.find((r) => r.key === oldKey);
				if (req) {
					req.key = newKey;
					req.sheetId = s.id;
				}
				for (const h of result.handoffs) {
					for (const suffix of ['out', 'back', 'keeper'] as const) {
						if (h.key === `${oldKey}:${suffix}`) h.key = `${newKey}:${suffix}`;
					}
				}
			}
			return;
		}

		if (tab !== TABS.shifts.name) return;
		const cols = result.columns[tab] ?? {};
		const [volCol, stCol] = [cols['Volunteer'], cols['Status']];
		if (volCol === undefined || stCol === undefined) return;

		const shiftOriginals = result.originals.filter((o) => o.tab === tab);
		const effectiveId = (o: (typeof shiftOriginals)[number]) =>
			byRow.get(o.row) ?? String(o.cells[idCol] ?? '').trim();
		const idCount = new Map<string, number>();
		const originalIds = new Set<string>();
		for (const o of shiftOriginals) {
			const raw = String(o.cells[idCol] ?? '').trim();
			if (raw) originalIds.add(raw);
			const id = effectiveId(o);
			if (id) idCount.set(id, (idCount.get(id) ?? 0) + 1);
		}

		const affectedShifts = new Set<string>();
		for (const s of stamped) {
			const orig = shiftOriginals.find((o) => o.row === s.row);
			if (orig?.targetTable === 'shifts' && orig.targetKey) affectedShifts.add(orig.targetKey);
		}
		if (affectedShifts.size === 0) return;

		const currentShifts = await scoped.select(schema.shift, inArray(schema.shift.source_key, [...affectedShifts]));
		const shiftByKey = new Map(currentShifts.map((s) => [s.source_key, s]));
		for (const shiftKey of affectedShifts) {
			const sh = shiftByKey.get(shiftKey);
			if (!sh) continue;
			const rowsOfShift = shiftOriginals
				.filter((o) => o.targetTable === 'shifts' && o.targetKey === shiftKey)
				.sort((a, b) => a.row - b.row);
			const openFromOriginals = rowsOfShift
				.filter((o) => isBlank(o.cells[volCol]) && isBlank(o.cells[stCol]))
				.map(effectiveId)
				.filter((id) => !!id && idCount.get(id) === 1 && !excludedOpenIds.has(id));
			// Keep any ID added after applyRead (such as a concurrent cancel's reopenRow).
			const stampedSet = new Set(byRow.values());
			const extra = (sh.open_sheet_ids ?? []).filter((id) => !originalIds.has(id) && !stampedSet.has(id));
			const nextOpenIds = [...new Set([...openFromOriginals, ...extra])];
			const firstId = sh.sheet_id ?? rowsOfShift.map(effectiveId).find(Boolean) ?? null;
			await scoped.update(
				schema.shift,
				{ open_sheet_ids: nextOpenIds, ...(firstId ? { sheet_id: firstId } : {}) },
				eq(schema.shift.source_key, shiftKey)
			);
		}
	});
}

/**
 * After a synced group's read: gives each row read without an ID a new one,
 * gives each open copy of a row its own, carries the stamped IDs into the
 * stored rows so new open Shifts rows count immediately, writes each stack that
 * waited for an open Sheet log row, and counts the cells the read shows
 * differently from what the app wrote. Pending writes were already put back
 * inside the read's transaction. A failure here never fails the read; the next
 * read tries again. Logs counts only.
 */
async function afterSyncedRead(
	db: Db,
	orgId: string,
	workbookId: string,
	runId: string,
	result: ReadOk,
	options: FetchOptions & { fetch: typeof fetch },
	excludedOpenIds: ReadonlySet<string> = new Set()
) {
	const makeId = (tab: string) => (tab === TABS.sheetLog.name ? newSheetLogId() : newSheetId());
	const byTab = new Map<string, { row: number; id: string; read: ReadOk['originals'][number]['cells']; replace?: string }[]>();
	for (const { tab, sourceRow } of rowsMissingIds(result)) {
		const original = result.originals.find((o) => o.tab === tab && o.row === sourceRow);
		if (!original) continue;
		if (!byTab.has(tab)) byTab.set(tab, []);
		byTab.get(tab)!.push({ row: sourceRow, id: makeId(tab), read: original.cells });
	}
	// Open copies of a row carry its ID: each gets its own, so a booking can fill it.
	for (const { tab, sourceRow, id } of result.restampIds) {
		const original = result.originals.find((o) => o.tab === tab && o.row === sourceRow);
		if (!original) continue;
		if (!byTab.has(tab)) byTab.set(tab, []);
		byTab.get(tab)!.push({ row: sourceRow, id: makeId(tab), read: original.cells, replace: id });
	}
	for (const [tab, stamps] of byTab) {
		try {
			const results = await stampIds(workbookId, tab, stamps, options);
			const stamped = stamps.filter((_, i) => results[i]?.ok);
			console.log(`ids stamped: group ${orgId}, ${tab}, ${stamped.length} of ${stamps.length}`);
			if (stamped.length > 0) await carryStampedIds(db, orgId, runId, tab, stamped, result, excludedOpenIds);
		} catch (error) {
			// Never fails the read: the rows are listed again next time.
			console.error(`ids not stamped: group ${orgId}, ${error instanceof ServiceAccountConfigError ? 'not-configured' : 'failed'}`);
			break;
		}
	}
	try {
		const mended = await repairDroppedStacks(db, orgId, new Date());
		if (mended.linked + mended.closed > 0) console.log(`sheet log links repaired: group ${orgId}, ${mended.linked} linked again, ${mended.closed} closed`);
	} catch {
		console.error(`sheet log links not repaired: group ${orgId}`);
	}
	try {
		const took = await syncWaitingStacks(db, orgId);
		if (took > 0) console.log(`sheet log rows taken: group ${orgId}, ${took}`);
	} catch {
		console.error(`sheet log rows not taken: group ${orgId}`);
	}
	try {
		const linked = await syncPersonLinks(db, orgId, result.people, process.env.ORIGIN ?? '');
		if (linked > 0) console.log(`web app links queued: group ${orgId}, ${linked}`);
	} catch {
		console.error(`web app links not queued: group ${orgId}`);
	}
	try {
		const differs = await parityProblems(db, orgId);
		if (differs.length > 0) console.error(`parity: group ${orgId}, ${differs.length} cells differ`);
	} catch {
		console.error(`parity check failed: group ${orgId}`);
	}
}

/**
 * Runs a read for every group that has a workbook and has not moved over, one
 * after another, and sends a synced group's due writes (its read is the minute check's). One group's failure
 * never stops the next. Each group's read
 * takes its own start time from `clock` when it begins, so a later group's
 * read is never dated before an earlier group's work finished.
 */
export async function runAll(
	db: Db,
	clock: () => Date = () => new Date(),
	fetchFn: typeof fetch = fetch,
	options: FetchOptions = {}
): Promise<{ orgId: string; result: RunResult }[]> {
	// A system-level query over every group: the scheduled read has no signed-in group.
	const groups = (
		await db
			.select({ id: schema.org.id, mode: schema.org.mode })
			.from(schema.org)
			.where(isNotNull(schema.org.workbook_id))
	).filter((g) => keepsReading(g.mode));
	const results: { orgId: string; result: RunResult }[] = [];
	for (const { id, mode } of groups) {
		// A synced group is read by the minute check, only when its workbook changed.
		if (!writesWorkbook(mode)) {
			try {
				results.push({ orgId: id, result: await runRead(db, id, clock(), fetchFn, options) });
			} catch {
				console.error(`read crashed: group ${id}`);
				results.push({ orgId: id, result: { ok: false, kind: 'crashed' } });
			}
			continue;
		}
		try {
			await drainWrites(db, id, clock(), writerFor({ ...options, fetch: fetchFn }), clock);
		} catch {
			console.error(`writes crashed: group ${id}`);
		}
	}
	return results;
}
