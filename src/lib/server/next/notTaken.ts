import { and, gte, isNotNull, isNull, or } from 'drizzle-orm';
import type { Db } from '../db/client';
import { forOrg } from '../db/scope';
import * as schema from '../db/schema';
import { dismissWrite } from '../sync/outbox';

/**
 * A save is stored in the app first and then sent to the spreadsheet, which can turn it down: someone
 * typed in the same cell, the rows were sorted in part, or the cell holds a formula. The spreadsheet's
 * version always stays. These two say so, since "Saved" alone would be wrong.
 */
const WHY: Record<string, (tab: string) => string> = {
	edited: (tab) => `Someone changed the same cell on the ${tab} tab since the app last read the spreadsheet, so the spreadsheet’s version stays.`,
	changed: (tab) => `A row on the ${tab} tab no longer matches the app, so nothing was written over. The rows may have been sorted.`,
	duplicate: (tab) => `Two rows on the ${tab} tab share the same ID.`,
	formula: (tab) => `The cell on the ${tab} tab holds a formula.`,
	'no-row': (tab) => `The row is gone from the ${tab} tab.`,
	'no-column': (tab) => `A column is missing from the ${tab} tab.`
};

/** What to say when the spreadsheet turned down a write queued since `since`, or null when none was. */
export async function notTaken(db: Db, orgId: string, since: Date): Promise<string | null> {
	const sw = schema.sheet_write;
	const held = await forOrg(db, orgId).select(sw, and(gte(sw.created_at, since), isNotNull(sw.held_at), isNull(sw.dismissed_at)));
	if (held.length === 0) return null;
	// A person who has just been told needs no second notice. A booking stays listed: the volunteer may need a call.
	for (const w of held) if (w.tab === 'People') await dismissWrite(db, orgId, w.id);
	const { tab, last_error } = held[0];
	const why = WHY[last_error ?? ''] ?? WHY.edited;
	return `Not saved in the spreadsheet. ${why(tab)} Wait a minute, reload the page, and try again if the change is still needed.`;
}

/** How many changes never reached the spreadsheet and have not been set aside on Problems. */
export async function neverTaken(db: Db, orgId: string): Promise<number> {
	const sw = schema.sheet_write;
	const stuck = await forOrg(db, orgId).select(sw, and(or(isNotNull(sw.held_at), isNotNull(sw.given_up_at)), isNull(sw.dismissed_at)));
	return stuck.length;
}
