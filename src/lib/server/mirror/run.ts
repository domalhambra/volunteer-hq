import { and, eq, isNotNull, sql } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { readWorkbook } from '../../workbook/read';
import { fetchWorkbook, ServiceAccountConfigError, type FetchOptions } from './fetch';
import { applyRead, GroupMovedError, StoreError, WorkbookChangedError } from './store';

export type RunResult = { ok: boolean; kind?: string; detail?: string };

/**
 * Reads one group's workbook and stores it. On any failure the group's
 * `last_read_error` and one `import_run` with `ok` false are written, and
 * nothing else changes: the mirrored rows, `import_row`, `problem`, older runs
 * and `last_matched_at` stay as the last good read left them. Failures never
 * prune `import_run`, because `import_row` cascades from it.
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
	if (group.mode === 'moved') return { ok: false, kind: 'moved' };

	const fetchedId = group.workbookId;
	/**
	 * Records a failed read. Takes the group's lock and writes only while the
	 * group still has the workbook that was fetched, so a stop that committed
	 * during the fetch is not undone. On a mismatch nothing is written.
	 */
	const fail = async (kind: string, detail?: string): Promise<RunResult> => {
		const message = detail ? `${kind}: ${detail}` : kind;
		const wrote = await db.transaction(async (tx) => {
			const t = tx as unknown as Db;
			await t.execute(sql`select pg_advisory_xact_lock(hashtext(${orgId}))`);
			const [now_] = await t
				.select({ mode: schema.org.mode, workbookId: schema.org.workbook_id })
				.from(schema.org)
				.where(eq(schema.org.id, orgId));
			if (!now_ || now_.mode !== 'mirror' || now_.workbookId !== fetchedId) return false;
			await t
				.update(schema.org)
				.set({ last_read_error: message })
				.where(eq(schema.org.id, orgId));
			await forOrg(t, orgId).insert(schema.import_run, {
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
		if (error instanceof WorkbookChangedError) return { ok: false, kind: 'changed' };
		if (error instanceof StoreError) return fail('store-failed', error.code);
		return fail('store-failed');
	}
	const rows = Object.values(result.counts).reduce((sum, c) => sum + c.rowsIn, 0);
	console.log(`read ok: group ${orgId}, ${Object.keys(result.counts).length} tabs, ${rows} rows`);
	return { ok: true };
}

/**
 * Runs a read for every group that has a workbook and has not moved over, one
 * after another. One group's failure never stops the next.
 */
export async function runAll(
	db: Db,
	now: Date,
	fetchFn: typeof fetch = fetch,
	options: FetchOptions = {}
): Promise<{ orgId: string; result: RunResult }[]> {
	// A system-level query over every group: the scheduled read has no signed-in group.
	const groups = await db
		.select({ id: schema.org.id })
		.from(schema.org)
		.where(and(isNotNull(schema.org.workbook_id), eq(schema.org.mode, 'mirror')));
	const results: { orgId: string; result: RunResult }[] = [];
	for (const { id } of groups) {
		try {
			results.push({ orgId: id, result: await runRead(db, id, now, fetchFn, options) });
		} catch {
			console.error(`read crashed: group ${id}`);
			results.push({ orgId: id, result: { ok: false, kind: 'crashed' } });
		}
	}
	return results;
}
