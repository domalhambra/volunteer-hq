import { eq, sql } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { GroupMovedError } from './store';

/**
 * Stops reading a group's workbook. In one transaction that first takes the
 * same per-group lock as `applyRead`, so it never lands in the middle of a
 * read: it clears `workbook_id`, `last_read_error` and `last_matched_at` and deletes the
 * group's mirrored rows, `import_row`, `problem` and `import_run`. Throws `GroupMovedError` for a
 * group that has moved over, because the app is then the place to edit.
 */
export async function stopReading(db: Db, orgId: string): Promise<void> {
	await db.transaction(async (tx) => {
		const t = tx as unknown as Db;
		await t.execute(sql`select pg_advisory_xact_lock(hashtext(${orgId}))`);
		// `org` has no org_id, so it is read and changed by its id.
		const [group] = await t
			.select({ mode: schema.org.mode })
			.from(schema.org)
			.where(eq(schema.org.id, orgId));
		if (!group) throw new Error('no such group');
		if (group.mode === 'moved') throw new GroupMovedError();

		const scoped = forOrg(t, orgId);
		for (const table of [
			schema.booking,
			schema.shift,
			schema.availability,
			schema.priority,
			schema.priority_star,
			schema.sheet_request,
			schema.handoff,
			schema.signup_answer,
			schema.count_change,
			schema.count_source,
			schema.home_setting,
			schema.email_template,
			schema.person,
			schema.place,
			schema.event,
			schema.import_row,
			schema.problem,
			schema.import_run
		]) {
			await scoped.delete(table);
		}
		await t
			.update(schema.org)
			.set({
				workbook_id: null,
				last_read_error: null,
				last_matched_at: null,
				people_sort_accepted_at: null,
				shifts_sort_accepted_at: null,
				sheet_log_sort_accepted_at: null
			})
			.where(eq(schema.org.id, orgId));
	});
}
