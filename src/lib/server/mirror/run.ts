import { and, eq, isNotNull, lt, sql } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { readWorkbook } from '../../workbook/read';
import { fetchWorkbook, ServiceAccountConfigError, type FetchOptions } from './fetch';
import {
	applyRead,
	GroupMovedError,
	NewerReadError,
	rowsMissingIds,
	StoreError,
	WorkbookChangedError,
	type ReadOk
} from './store';
import { keepsReading, writesWorkbook } from '../app/mode';
import { drainWrites, parityProblems, writerFor } from '../sync/outbox';
import { newSheetId, stampIds } from '../sync/sheets';
import { syncWaitingStacks } from '../sync/sheetLog';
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
			// Only failed runs: no import_row hangs off them, so nothing cascades.
			await scoped.delete(
				schema.import_run,
				and(
					eq(schema.import_run.ok, false),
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

	try {
		await applyRead(db, orgId, result, now, fetchedId);
	} catch (error) {
		if (error instanceof GroupMovedError) return { ok: false, kind: 'moved' };
		if (error instanceof WorkbookChangedError || error instanceof NewerReadError) {
			return { ok: false, kind: 'changed' };
		}
		if (error instanceof StoreError) return fail('store-failed', error.code);
		return fail('store-failed');
	}
	const rows = Object.values(result.counts).reduce((sum, c) => sum + c.rowsIn, 0);
	console.log(`read ok: group ${orgId}, ${Object.keys(result.counts).length} tabs, ${rows} rows`);
	if (writesWorkbook(group.mode)) await afterSyncedRead(db, orgId, fetchedId, result, { ...options, fetch: fetchFn });
	return { ok: true };
}

/**
 * After a synced group's read: gives each row read without an ID a new one,
 * gives each open copy of a row its own, writes each stack that waited for an
 * open Sheet log row, and counts the cells the read shows differently from what the app wrote. Pending
 * writes were already put back inside the read's transaction. A failure here
 * never fails the read; the next read tries again. Logs counts only.
 */
async function afterSyncedRead(
	db: Db,
	orgId: string,
	workbookId: string,
	result: ReadOk,
	options: FetchOptions & { fetch: typeof fetch }
) {
	const byTab = new Map<string, { row: number; id: string; read: ReadOk['originals'][number]['cells']; replace?: string }[]>();
	for (const { tab, sourceRow } of rowsMissingIds(result)) {
		const original = result.originals.find((o) => o.tab === tab && o.row === sourceRow);
		if (!original) continue;
		if (!byTab.has(tab)) byTab.set(tab, []);
		byTab.get(tab)!.push({ row: sourceRow, id: newSheetId(), read: original.cells });
	}
	// Open copies of a row carry its ID: each gets its own, so a booking can fill it.
	for (const { tab, sourceRow, id } of result.restampIds) {
		const original = result.originals.find((o) => o.tab === tab && o.row === sourceRow);
		if (!original) continue;
		if (!byTab.has(tab)) byTab.set(tab, []);
		byTab.get(tab)!.push({ row: sourceRow, id: newSheetId(), read: original.cells, replace: id });
	}
	for (const [tab, stamps] of byTab) {
		try {
			const results = await stampIds(workbookId, tab, stamps, options);
			const stamped = results.filter((r) => r.ok).length;
			console.log(`ids stamped: group ${orgId}, ${tab}, ${stamped} of ${stamps.length}`);
		} catch (error) {
			// Never fails the read: the rows are listed again next time.
			console.error(`ids not stamped: group ${orgId}, ${error instanceof ServiceAccountConfigError ? 'not-configured' : 'failed'}`);
			break;
		}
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
