import { eq, gt, like, or } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { addDays, timeWords, todayIn, whenWords, zonedInstant } from '../../schedule/dates';
import { groupPetition, needsYou, type NeedItem } from '../../schedule/needs';
import { shiftsBetween } from './schedule';
import { petitionNeeds } from './petition';
import { groupSettings } from './homeNumbers';

type Group = typeof schema.org.$inferSelect;

/** The marker on a snooze item that "Set aside for today" wrote, as opposed to "Leave it open". */
const ASIDE = 'aside:';

/**
 * The needs-you items for a group now: 7 days back to 8 days ahead. `items` is
 * what still needs the organizer, petition requests folded into one row each;
 * `setAside` is what "Set aside for today" hides until midnight, with "Bring back".
 * An opened spot left open (it hides until its shift) is in neither. "Set aside for
 * today" is told apart from "Leave it open" by its own marker on the snooze item
 * (`ASIDE`), never by the time it ends.
 */
export async function needsFor(db: Db, group: Group, now: Date): Promise<{ items: NeedItem[]; setAside: NeedItem[] }> {
	const today = todayIn(group.time_zone, now);
	const shifts = await shiftsBetween(db, group.id, addDays(today, -7), addDays(today, 8), {
		seesPrivate: true
	}, group.time_zone, now);
	const snoozes = await forOrg(db, group.id).select(schema.snooze, gt(schema.snooze.until, now));
	const extra = [...(group.petition_on ? await petitionNeeds(db, group, now) : []), ...(await fallbackNeeds(db, group, now))];
	const all = needsYou({ shifts, now, zone: group.time_zone, mode: group.mode, snoozed: new Set(), extra });

	// A folded petition row is set aside under its prefix, a single one under its own id.
	const until = new Map(snoozes.map((s) => [s.item, s.until]));
	const lookup = (mark: string) => (i: NeedItem) =>
		until.get(mark + i.id) ?? (i.kind === 'petition' ? until.get(mark + i.id.split(':')[0]) : undefined);
	const asideUntil = lookup(ASIDE);
	const otherUntil = lookup('');
	const items: NeedItem[] = [];
	const setAside: NeedItem[] = [];
	for (const i of all) {
		if (!asideUntil(i) && !otherUntil(i)) items.push(i);
		// "Leave it open" hides an opened spot until its shift starts: not a set-aside.
		else if (asideUntil(i) || i.kind !== 'opened') setAside.push(i);
	}
	const { overdueDays } = await groupSettings(db, group);
	return { items: groupPetition(items, overdueDays), setAside: groupPetition(setAside, overdueDays) };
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
	const shifts = await shiftsBetween(db, group.id, today, addDays(today, FALLBACK_DAYS), { seesPrivate: true }, group.time_zone, now);
	const items: NeedItem[] = [];
	for (const s of shifts) {
		const start = zonedInstant(s.date, s.start, group.time_zone);
		if (start <= now) continue;
		for (const p of s.people.filter((x) => x.source === 'fallback')) {
			items.push({
				id: `fallback:${p.bookingKey}`,
				kind: 'fallback',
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

/** "Set aside for today": hides an item until `until`, marked so it is listed with Bring back. */
export const setAsideItem = (db: Db, orgId: string, item: string, until: Date) => snoozeItem(db, orgId, ASIDE + item, until);

/**
 * Puts a set-aside item back on the list: deletes its snooze rows. A folded
 * petition row has an id with no colon (its prefix), and every snooze under
 * that prefix goes too, so items set aside one by one come back with it.
 */
export async function bringBack(db: Db, orgId: string, item: string) {
	const col = schema.snooze.item;
	const own = or(eq(col, item), eq(col, ASIDE + item));
	// The prefix is matched literally: a posted % or _ (or the escape character) is not a wildcard.
	const literal = item.replace(/[\\%_]/g, '\\$&');
	const where = item.includes(':') ? own : or(own, like(col, `${literal}:%`), like(col, `${ASIDE}${literal}:%`));
	await forOrg(db, orgId).delete(schema.snooze, where);
}
