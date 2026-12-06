import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { askersOf, buddyPairs, cleanBuddy, matchBuddy, unmatchedBuddies } from '../../schedule/buddy';
import { BUDDY_HEADER } from '../../workbook/shape';
import { queueWrite, replaceUntried } from '../sync/outbox';
import { inGroup, updateTracked } from './history';
import { appEdits, writesWorkbook, type Mode } from './mode';
import { HOLDS_SPOT } from '../db/schema';
import { describeShiftByKey } from './schedule';
import { dateWords, timeWords } from '../../schedule/dates';
import type { BuddyOffer } from './guard';

/** What a volunteer reads after saving, matched or not (Dom, 2026-12-06). */
export const BUDDY_THANKS = "Thanks. We'll try to put you on the same shift.";
export const BUDDY_CLEARED = 'Your buddy request is removed.';

type Group = { id: string; mode: Mode };

/** The group's people, as the buddy rules read them. */
export async function buddyPeople(db: Db, orgId: string) {
	const people = await forOrg(db, orgId).select(schema.person);
	return people.map((p) => ({ key: p.source_key, name: p.name, archived: p.archived, requestedBuddy: p.requested_buddy }));
}

/**
 * Saves the name a person typed, or clears it (blank). A synced group writes it
 * to People "Requested buddy" by the row's hidden ID; a row without an ID keeps
 * it in the app until the next read. The answer never says whether it matched.
 */
export async function saveBuddyRequest(db: Db, group: Group, personKey: string, typed: string | null, by: string, organizer = false) {
	const text = cleanBuddy(typed);
	return inGroup(db, group.id, async (t) => {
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
			if (writesWorkbook(group.mode) && p.sheet_id) {
				const cells = { [BUDDY_HEADER]: text ?? '' };
				if (!(await replaceUntried(t, group.id, { tab: 'People', sheetId: p.sheet_id, cells, expect: {} }))) {
					await queueWrite(t, group.id, { tab: 'People', sheetId: p.sheet_id, kind: 'update', cells, recordKey: personKey, about: `${first}'s buddy request` });
				}
			}
		}
		if (organizer) return { words: `Saved. ${words}` };
		return { words: text ? BUDDY_THANKS : BUDDY_CLEARED };
	});
}

/** Whether this person has a buddy request on file. Their own page says only that, never the name. */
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
