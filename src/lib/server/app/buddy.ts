import { and, eq, isNotNull, isNull } from 'drizzle-orm';
import { flush } from './book';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { askersOf, buddyPairs, cleanBuddy, matchBuddy, unmatchedBuddies } from '../../schedule/buddy';
import { BUDDY_COLUMN } from '../../workbook/shape';
import { buddyColumn, queueWantsBuddyCell } from '../sync/buddyCell';
import { rowIdOf } from '../sync/shiftCells';
import { inGroup, updateTracked } from './history';
import { appEdits, writesWorkbook, type Mode } from './mode';
import { HOLDS_SPOT } from '../db/schema';
import { describeShiftByKey } from './schedule';
import { dateWords, timeWords } from '../../schedule/dates';
import type { BuddyOffer } from './guard';

/** What a volunteer reads after saving, matched or not (Dom, 2026-12-06). */
export const BUDDY_THANKS = "Thanks. We'll try to put you on the same shift.";
export const BUDDY_CLEARED = 'Your buddy request is removed.';
/** What a volunteer reads after booking with Want a buddy? Yes and no name (2026-12-07 call). */
export const BUDDY_PAIR = "Thanks. We'll try to pair you with a buddy.";

type Group = { id: string; mode: Mode };

/** The group's people, as the buddy rules read them. */
export async function buddyPeople(db: Db, orgId: string) {
	const people = await forOrg(db, orgId).select(schema.person);
	return people.map((p) => ({ key: p.source_key, name: p.name, archived: p.archived, requestedBuddy: p.requested_buddy }));
}

/**
 * Saves the name a person typed, or clears it (blank). A synced group writes it
 * to Shifts "Buddy" on the person's next booking (2026-12-08): the People name
 * when it equals exactly one, else "Wants one", the typed words staying in the
 * app for Updates. A workbook without Buddy takes nothing: People's Requested
 * buddy was deleted in phase 4, so the request lives in the app. Until the
 * workbook shows it, the app holds it, so a read never loses it. The answer
 * never says whether it matched.
 */
export async function saveBuddyRequest(db: Db, group: Group, personKey: string, typed: string | null, by: string, organizer = false, now: Date = new Date()) {
	const text = cleanBuddy(typed);
	let queued = false;
	const result = await inGroup(db, group.id, async (t) => {
		const [p] = await forOrg(t, group.id).select(schema.person, eq(schema.person.source_key, personKey));
		if (!p) return null;
		const first = (p.name ?? '').split(' ')[0] || 'Someone';
		const words = organizer
			? text
				? `${first}'s requested buddy is ${text}.`
				: `${first} has no requested buddy.`
			: text
				? `${first} asked to go out with a friend.`
				: `${first} removed their buddy request.`;
		if ((p.requested_buddy ?? null) !== text) {
			await updateTracked(t, group.id, { by, words }, 'person', personKey, { requested_buddy: text });
			if (writesWorkbook(group.mode)) {
				// Held in the app until the workbook shows it, so a read never loses it (2026-12-07).
				await forOrg(t, group.id).update(schema.person, { buddy_pending: text, buddy_pending_at: now }, eq(schema.person.source_key, personKey));
				if (await queueBuddy(t, group.id, { ...p, requested_buddy: text }, now)) queued = true;
			}
		}
		if (organizer) return { words: `Saved. ${words}` };
		return { words: text ? BUDDY_THANKS : BUDDY_CLEARED };
	});
	// Sent at once, as a booking is, not left for the minute check.
	if (queued) await flush(db, group.id, now);
	return result;
}

/** The person's next booking that holds a spot and has a Shifts row ID, by shift date from today; null when none. */
async function nextBooking(t: Db, orgId: string, personKey: string, now: Date) {
	const scoped = forOrg(t, orgId);
	const today = now.toISOString().slice(0, 10);
	const dates = new Map((await scoped.select(schema.shift)).map((s) => [s.source_key, s.date]));
	const held = (await scoped.select(schema.booking, eq(schema.booking.person_key, personKey)))
		.filter((b) => HOLDS_SPOT.includes(b.state) && rowIdOf(b) && (dates.get(b.shift_key) ?? '') >= today)
		.sort((a, b) => (dates.get(a.shift_key) ?? '').localeCompare(dates.get(b.shift_key) ?? ''));
	return held[0] ?? null;
}

/** Queues a buddy request to Shifts Buddy on the next booking, when the workbook has Buddy (2026-12-08). Answers whether it queued. */
async function queueBuddy(t: Db, orgId: string, p: { source_key: string; requested_buddy: string | null }, now: Date): Promise<boolean> {
	if ((await buddyColumn(t, orgId)) !== BUDDY_COLUMN) return false;
	const next = await nextBooking(t, orgId, p.source_key, now);
	return next ? queueWantsBuddyCell(t, orgId, next.source_key, p.requested_buddy) : false;
}

/**
 * In a synced read's transaction, after People is stored: each buddy request
 * the workbook does not show yet goes back over the Shifts Buddy cell just read,
 * and is queued once the next booking's row has an ID. A cell that says the
 * same lets it go. Without Buddy the request is let go into the app. Answers
 * whether anything was queued; the caller drains after it commits.
 */
export async function keepPendingBuddies(t: Db, orgId: string, now: Date = new Date()): Promise<boolean> {
	const scoped = forOrg(t, orgId);
	const people = await scoped.select(schema.person, isNotNull(schema.person.buddy_pending_at));
	let queued = false;
	const shiftsBuddy = (await buddyColumn(t, orgId)) === BUDDY_COLUMN;
	for (const p of people) {
		if (shiftsBuddy) {
			if (await keepOnShifts(t, orgId, p, now)) queued = true;
			continue;
		}
		// No Buddy column: the request is the app's alone, and the read keeps it.
		await scoped.update(schema.person, { requested_buddy: p.buddy_pending, buddy_pending: null, buddy_pending_at: null }, eq(schema.person.source_key, p.source_key));
	}
	return queued;
}

/**
 * One held request, in a workbook with Shifts Buddy (2026-12-08). The cell on
 * the next booking shows it once it reads the matched name, "Wants one" for a
 * name that matches nobody, or no name for a cleared request; a matched name
 * read back lets the hold go. Otherwise the app's words go back over the read
 * and the cell is queued again unless a write is already on its way.
 */
async function keepOnShifts(t: Db, orgId: string, p: typeof schema.person.$inferSelect, now: Date): Promise<boolean> {
	const scoped = forOrg(t, orgId);
	const pending = cleanBuddy(p.buddy_pending);
	if ((cleanBuddy(p.requested_buddy) ?? null) === (pending ?? null)) {
		await scoped.update(schema.person, { buddy_pending: null, buddy_pending_at: null }, eq(schema.person.source_key, p.source_key));
		return false;
	}
	await scoped.update(schema.person, { requested_buddy: pending }, eq(schema.person.source_key, p.source_key));
	const next = await nextBooking(t, orgId, p.source_key, now);
	if (!next) return false;
	const id = rowIdOf(next)!;
	const sw = schema.sheet_write;
	const waiting = await scoped.select(sw, and(eq(sw.tab, 'Shifts'), eq(sw.sheet_id, id), isNull(sw.written_at), isNull(sw.given_up_at), isNull(sw.held_at)));
	if (waiting.some((w) => BUDDY_COLUMN in w.cells)) return false;
	return queueWantsBuddyCell(t, orgId, next.source_key, pending);
}

/** Whether this person has a buddy request on file. Their Volunteer Scheduling Page says only that, never the name. */
export async function hasBuddyRequest(db: Db, orgId: string, personKey: string) {
	const [p] = await forOrg(db, orgId).select(schema.person, eq(schema.person.source_key, personKey));
	return !!cleanBuddy(p?.requested_buddy);
}

/** The person page's Requested buddy line, for organizers: the text, and who it matches. */
export async function buddyLine(db: Db, orgId: string, personKey: string) {
	const people = await buddyPeople(db, orgId);
	const me = people.find((p) => p.key === personKey);
	const typed = cleanBuddy(me?.requestedBuddy);
	const match = typed ? matchBuddy(typed, personKey, people) : null;
	const askers = askersOf(personKey, people).map((k) => people.find((p) => p.key === k)!);
	return {
		typed,
		match: match ? { key: match, name: people.find((p) => p.key === match)!.name } : null,
		askedBy: askers.map((a) => ({ key: a.key, name: a.name })),
		names: [...new Set(people.filter((p) => !p.archived && p.name && p.key !== personKey).map((p) => p.name!))].sort()
	};
}

/**
 * After an organizer books someone whose request matches: whether the buddy is
 * on this shift, booked elsewhere that day (Move <first> here, moved groups), or
 * free to book here while a spot is left (Book <first> too). Null when no match.
 */
export async function buddyOffer(db: Db, group: Group & { time_zone: string }, personKey: string, shiftKey: string, back: string): Promise<BuddyOffer | null> {
	const people = await buddyPeople(db, group.id);
	const me = people.find((p) => p.key === personKey);
	const buddy = me ? matchBuddy(me.requestedBuddy, personKey, people) : null;
	if (!me || !buddy) return null;
	const shift = await describeShiftByKey(db, group.id, shiftKey, group.time_zone);
	if (!shift) return null;
	const [b] = await forOrg(db, group.id).select(schema.person, eq(schema.person.source_key, buddy));
	const first = (me.name ?? '').split(' ')[0] || 'They';
	const bName = b.name ?? 'their buddy';
	const bFirst = bName.split(' ')[0];
	const asked = `${first} asked to go with ${bName}.`;
	if (shift.people.some((p) => p.personKey === buddy)) return { words: `${asked} ${bFirst} is on this shift too.` };
	// The buddy's own booking that day, if any.
	const theirs = await forOrg(db, group.id).select(schema.booking, eq(schema.booking.person_key, buddy));
	for (const bk of theirs.filter((x) => HOLDS_SPOT.includes(x.state))) {
		const other = await describeShiftByKey(db, group.id, bk.shift_key, group.time_zone);
		if (!other || other.date !== shift.date) continue;
		return {
			words: `${asked} ${bFirst} is booked at ${other.where.name}, ${timeWords(other.start, other.end)} that day.`,
			...(appEdits(group.mode)
				? { move: { label: `Move ${bFirst} here`, href: `/book?person=${encodeURIComponent(buddy)}&shift=${encodeURIComponent(shiftKey)}&move=${encodeURIComponent(bk.source_key)}` } }
				: {})
		};
	}
	if (shift.open <= 0) return { words: `${asked} No spot is left on this shift.` };
	const usual = b.usual_days ? ` (Usual days: ${b.usual_days})` : '';
	return {
		words: `${asked} ${bFirst} is not booked on ${dateWords(shift.date)}${usual}. ${shift.open} ${shift.open === 1 ? 'spot' : 'spots'} left.`,
		book: { label: `Book ${bFirst} too`, person: buddy, shift: shiftKey, back }
	};
}

export { askersOf, buddyPairs, unmatchedBuddies };
