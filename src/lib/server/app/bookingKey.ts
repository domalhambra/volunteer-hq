import { randomUUID } from 'node:crypto';
import { and, eq, isNull, ne } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';

/**
 * Moves a booking's plan, report, and open top-up asks to its new key, in the
 * caller's transaction, as a re-key moves the rest of the booking (11). System
 * state, not tracked. A plan or report already under the new key is left as it
 * is, so nothing is copied over it.
 */
export async function moveBookingKey(t: Db, orgId: string, from: string, to: string): Promise<void> {
	if (from === to) return;
	const scoped = forOrg(t, orgId);
	for (const table of [schema.sheet_plan, schema.shift_report] as const) {
		const there = await scoped.select(table, eq(table.booking_key, to));
		if (there.length > 0) continue;
		await scoped.update(table, { booking_key: to }, eq(table.booking_key, from));
	}
	await scoped.update(schema.sheet_ask, { booking_key: to }, and(eq(schema.sheet_ask.booking_key, from), isNull(schema.sheet_ask.closed_at)));
}

/**
 * Lets go of the plan and report tied to a booking key that no longer belongs
 * to `personKey` (or to anyone: `null`), in the caller's transaction: each one
 * whose person is not `personKey` moves to a `gone:` key, kept as history and
 * tied to no booking. A Shifts row's key (`row:<ID>`) outlives its volunteer, so
 * without this the next person on the row would take over the last person's
 * answer (six-volunteer run, 2026-12-07). System state, not tracked.
 */
export async function releaseBookingKey(t: Db, orgId: string, key: string, personKey: string | null): Promise<void> {
	const scoped = forOrg(t, orgId);
	for (const table of [schema.sheet_plan, schema.shift_report] as const) {
		const stale = personKey ? and(eq(table.booking_key, key), ne(table.person_key, personKey)) : eq(table.booking_key, key);
		for (const row of await scoped.select(table, stale)) {
			await scoped.update(table, { booking_key: `gone:${randomUUID()}` }, eq(table.id, row.id));
		}
	}
}
