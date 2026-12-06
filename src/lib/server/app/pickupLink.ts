/**
 * The link a pickup carries (Dom, 2026-12-06): "A pickup should be associated
 * with an initial drop off of sheets, so we don't have this wrong attachment
 * issue." Set once, when the pickup is made: `booking_key`, the booking whose
 * signatures it collects, and `closes_run`, the drop-off that brought that
 * booking its sheets (null when the volunteer had their own or collected them).
 * The Pipeline, the report lock and the two counts read the link, never the
 * run's date, for any run that has it.
 */
import { eq, inArray } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { HOLDS_SPOT } from '../db/schema';
import { forOrg } from '../db/scope';
import { isLiveRun } from '../../schedule/custody';

export type PickupLink = { booking_key: string | null; closes_run: string | null };

/**
 * The link for a new pickup for `personKey`. With `bookingKey` (a report's way
 * back, Choose who picks up) that booking; without one (the plan form with no
 * open pickup) the person's latest shift on or before `today` whose report
 * asked for a pickup, else their latest shift on or before `today`. The drop-off
 * is the delivery with a runner dated on or before the shift's day and after
 * the shift held before it, the latest.
 */
export async function pickupLink(t: Db, orgId: string, personKey: string, bookingKey: string | null, today: string): Promise<PickupLink> {
	const scoped = forOrg(t, orgId);
	const held = (await scoped.select(schema.booking, eq(schema.booking.person_key, personKey))).filter((b) => HOLDS_SPOT.includes(b.state));
	const shifts = held.length ? await scoped.select(schema.shift, inArray(schema.shift.source_key, held.map((b) => b.shift_key))) : [];
	const dateOf = new Map(held.map((b) => [b.source_key, shifts.find((s) => s.source_key === b.shift_key)?.date ?? null]));
	let key = bookingKey;
	if (!key) {
		const past = held.filter((b) => (dateOf.get(b.source_key) ?? '9999') <= today).sort((a, b) => (dateOf.get(b.source_key) ?? '').localeCompare(dateOf.get(a.source_key) ?? ''));
		const reports = past.length ? await scoped.select(schema.shift_report, inArray(schema.shift_report.booking_key, past.map((b) => b.source_key))) : [];
		key = (past.find((b) => reports.some((r) => r.booking_key === b.source_key && r.return_how === 'pickup')) ?? past[0])?.source_key ?? null;
	}
	const day = key ? (dateOf.get(key) ?? null) : null;
	if (!key || !day) return { booking_key: key, closes_run: null };
	const prev = [...dateOf.values()].filter((d): d is string => !!d && d < day).sort().at(-1) ?? null;
	const drop = (await scoped.select(schema.sheet_run, eq(schema.sheet_run.person_key, personKey)))
		.filter((r) => r.kind === 'delivery' && isLiveRun(r) && !!r.runner?.trim() && r.date <= day && (prev === null || r.date > prev))
		.sort((a, b) => b.date.localeCompare(a.date))[0];
	return { booking_key: key, closes_run: drop?.id ?? null };
}
