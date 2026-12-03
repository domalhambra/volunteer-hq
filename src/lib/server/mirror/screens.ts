import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { TABS } from '../../workbook/shape';
import type { TabCount } from '../../workbook/read';

const TAB_ORDER: string[] = Object.values(TABS).map((t) => t.name);
const byTab = (a: string, b: string) => TAB_ORDER.indexOf(a) - TAB_ORDER.indexOf(b);

/** The group, read fresh. A page's `locals.org` is from the start of the request. */
export async function readGroup(db: Db, orgId: string) {
	// `org` has no org_id, so it is read by its id.
	const [group] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
	return group;
}

/** Rows in, placed and to fix per tab, from the newest good read, in the workbook's tab order. */
export async function newestCounts(
	db: Db,
	orgId: string
): Promise<({ tab: string } & TabCount)[]> {
	const runs = (await forOrg(db, orgId).select(schema.import_run)).filter((r) => r.ok && r.counts);
	runs.sort((a, b) => b.started_at.getTime() - a.started_at.getTime());
	const counts = runs[0]?.counts ?? {};
	return Object.keys(counts)
		.sort(byTab)
		.map((tab) => ({ tab, ...counts[tab] }));
}

/**
 * The Problems list of the last good read: tab, row, kind and column only.
 * Never the row's cells.
 */
export async function problemList(db: Db, orgId: string) {
	const rows = await forOrg(db, orgId).select(schema.problem);
	return rows
		.map((p) => ({
			tab: p.tab,
			row: p.row_number,
			kind: p.kind,
			...(p.column_name ? { column: p.column_name } : {})
		}))
		.sort((a, b) => byTab(a.tab, b.tab) || a.row - b.row);
}

/** How many sheet rows are on the Problems list, each row once. */
export async function rowsToFix(db: Db, orgId: string): Promise<number> {
	const rows = await problemList(db, orgId);
	return new Set(rows.map((p) => `${p.tab}#${p.row}`)).size;
}
