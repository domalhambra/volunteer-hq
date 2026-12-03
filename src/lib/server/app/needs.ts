import { eq, gt } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { addDays, todayIn } from '../../schedule/dates';
import { needsYou, type NeedItem } from '../../schedule/needs';
import { shiftsBetween } from './schedule';
import { petitionNeeds } from './petition';

type Group = typeof schema.org.$inferSelect;

/** The needs-you items for a group now: 7 days back to 8 days ahead, less what "Not now" hides. */
export async function needsFor(db: Db, group: Group, now: Date): Promise<NeedItem[]> {
	const today = todayIn(group.time_zone, now);
	const shifts = await shiftsBetween(db, group.id, addDays(today, -7), addDays(today, 8), {
		seesPrivate: true
	});
	const snoozes = await forOrg(db, group.id).select(schema.snooze, gt(schema.snooze.until, now));
	const extra = group.petition_on ? await petitionNeeds(db, group, now) : [];
	return needsYou({
		shifts,
		now,
		zone: group.time_zone,
		mode: group.mode,
		snoozed: new Set(snoozes.map((s) => s.item)),
		extra
	});
}

/** Hides an item until `until`. */
export async function snoozeItem(db: Db, orgId: string, item: string, until: Date) {
	const scoped = forOrg(db, orgId);
	await scoped.delete(schema.snooze, eq(schema.snooze.item, item));
	await scoped.insert(schema.snooze, { item, until });
}
