import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';

/**
 * Moves a booking's plan and report to its new key, in the caller's
 * transaction, as a re-key moves the rest of the booking (11). System state,
 * not tracked. A row already under the new key is left as it is, so nothing is
 * copied over it.
 */
export async function moveBookingKey(t: Db, orgId: string, from: string, to: string): Promise<void> {
	if (from === to) return;
	const scoped = forOrg(t, orgId);
	for (const table of [schema.sheet_plan, schema.shift_report] as const) {
		const there = await scoped.select(table, eq(table.booking_key, to));
		if (there.length > 0) continue;
		await scoped.update(table, { booking_key: to }, eq(table.booking_key, from));
	}
}
