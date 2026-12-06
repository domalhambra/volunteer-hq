import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { askersOf, buddyPairs, cleanBuddy, unmatchedBuddies } from '../../schedule/buddy';
import { BUDDY_HEADER } from '../../workbook/shape';
import { queueWrite, replaceUntried } from '../sync/outbox';
import { inGroup, updateTracked } from './history';
import { writesWorkbook, type Mode } from './mode';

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
export async function saveBuddyRequest(db: Db, group: Group, personKey: string, typed: string | null, by: string) {
	const text = cleanBuddy(typed);
	return inGroup(db, group.id, async (t) => {
		const [p] = await forOrg(t, group.id).select(schema.person, eq(schema.person.source_key, personKey));
		if (!p) return null;
		const first = (p.name ?? '').split(' ')[0] || 'Someone';
		const words = text ? `${first} asked to go out with a friend.` : `${first} removed their buddy request.`;
		if ((p.requested_buddy ?? null) !== text) {
			await updateTracked(t, group.id, { by, words }, 'person', personKey, { requested_buddy: text });
			if (writesWorkbook(group.mode) && p.sheet_id) {
				const cells = { [BUDDY_HEADER]: text ?? '' };
				if (!(await replaceUntried(t, group.id, { tab: 'People', sheetId: p.sheet_id, cells, expect: {} }))) {
					await queueWrite(t, group.id, { tab: 'People', sheetId: p.sheet_id, kind: 'update', cells, recordKey: personKey, about: `${first}'s buddy request` });
				}
			}
		}
		return { words: text ? BUDDY_THANKS : BUDDY_CLEARED };
	});
}

/** Whether this person has a buddy request on file. Their own page says only that, never the name. */
export async function hasBuddyRequest(db: Db, orgId: string, personKey: string) {
	const [p] = await forOrg(db, orgId).select(schema.person, eq(schema.person.source_key, personKey));
	return !!cleanBuddy(p?.requested_buddy);
}

export { askersOf, buddyPairs, unmatchedBuddies };
