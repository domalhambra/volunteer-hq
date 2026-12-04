import { eq, gt } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { addDays, timeWords, todayIn, whenWords, zonedInstant } from '../../schedule/dates';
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
	const extra = [...(group.petition_on ? await petitionNeeds(db, group, now) : []), ...(await fallbackNeeds(db, group, now))];
	return needsYou({
		shifts,
		now,
		zone: group.time_zone,
		mode: group.mode,
		snoozed: new Set(snoozes.map((s) => s.item)),
		extra
	});
}

/** How far ahead a booking made without a link is flagged: past the 21 days the sign-up page offers. */
const FALLBACK_DAYS = 31;

/**
 * A booking made by phone or email, without the volunteer's link, is flagged
 * until its shift starts, so an organizer checks it was them (D13).
 */
async function fallbackNeeds(db: Db, group: Group, now: Date): Promise<NeedItem[]> {
	const booked = await forOrg(db, group.id).select(schema.booking, eq(schema.booking.source, 'fallback'));
	if (!booked.some((b) => schema.HOLDS_SPOT.includes(b.state))) return [];
	const today = todayIn(group.time_zone, now);
	const shifts = await shiftsBetween(db, group.id, today, addDays(today, FALLBACK_DAYS), { seesPrivate: true });
	const items: NeedItem[] = [];
	for (const s of shifts) {
		const start = zonedInstant(s.date, s.start, group.time_zone);
		if (start <= now) continue;
		for (const p of s.people.filter((x) => x.source === 'fallback')) {
			items.push({
				id: `fallback:${p.bookingKey}`,
				words: `Booked without their link: check it was them. ${p.short}, ${s.where.name} ${whenWords(s.date, today)}, ${timeWords(s.start, s.end)}.`,
				actions: [{ label: `See ${p.short.split(' ')[0]}'s details`, href: `/people/${encodeURIComponent(p.personKey)}` }],
				at: start
			});
		}
	}
	return items;
}

/** Hides an item until `until`. */
export async function snoozeItem(db: Db, orgId: string, item: string, until: Date) {
	const scoped = forOrg(db, orgId);
	await scoped.delete(schema.snooze, eq(schema.snooze.item, item));
	await scoped.insert(schema.snooze, { item, until });
}
