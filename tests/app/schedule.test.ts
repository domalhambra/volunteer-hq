import { beforeEach, describe, expect, test } from 'vitest';
import { eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { daySentence, rangeSentence, shiftsBetween } from '../../src/lib/server/app/schedule';
import { testDb } from '../helpers/db';
import { seededGroup, THU } from '../helpers/seed';

type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;

beforeEach(async () => {
	db = await testDb();
	orgId = await seededGroup(db);
});

describe('New on the schedule', () => {
	test('a person with a logged contact no longer reads New', async () => {
		const AVERY = 'email:avery@example.org';
		await db.update(schema.person).set({ is_new: true }).where(eq(schema.person.source_key, AVERY));
		await db.delete(schema.contact).where(eq(schema.contact.person_key, AVERY));
		await db.delete(schema.booking).where(eq(schema.booking.person_key, AVERY));
		await db.insert(schema.shift).values({ org_id: orgId, source_key: 's:new', source_row: 0, place_key: 'place:test plaza', date: '2099-01-05', start_time: '10:00', end_time: '12:00', spots: 3 });
		await db.insert(schema.booking).values({ org_id: orgId, source_key: 'b:new', source_row: 0, person_key: AVERY, shift_key: 's:new', state: 'pencilled', source: 'signup' });
		const newOf = async () => (await shiftsBetween(db, orgId, '2099-01-05', '2099-01-05', { seesPrivate: false }, 'America/New_York'))[0].people[0].isNew;
		expect(await newOf()).toBe(true);
		await db.insert(schema.contact).values({ org_id: orgId, person_key: AVERY, at: new Date(), kind: 'left-message', by: 'organizer@example.org' } as never);
		expect(await newOf()).toBe(false);
	});
});

describe('the zone describeShifts is given', () => {
	// A pencilled New person on a shift dated 2025-12-04. At 03:00Z on December 5 it is still December 4 in New York
	// (the shift is not past, so New stays) and already December 5 afternoon in Auckland (the shift is past, so New clears).
	const NOW = new Date('2025-12-05T03:00:00Z');
	const AVERY = 'email:avery@example.org';
	const newIn = async (zone: string) => {
		await db.update(schema.person).set({ is_new: true }).where(eq(schema.person.source_key, AVERY));
		await db.delete(schema.contact).where(eq(schema.contact.person_key, AVERY));
		await db.delete(schema.booking).where(eq(schema.booking.person_key, AVERY));
		await db.insert(schema.shift).values({ org_id: orgId, source_key: 's:zone', source_row: 0, place_key: 'place:test plaza', date: '2025-12-04', start_time: '10:00', end_time: '12:00', spots: 3 });
		await db.insert(schema.booking).values({ org_id: orgId, source_key: 'b:zone', source_row: 0, person_key: AVERY, shift_key: 's:zone', state: 'pencilled', source: 'signup' });
		const day = await shiftsBetween(db, orgId, '2025-12-04', '2025-12-04', { seesPrivate: false }, zone, NOW);
		return day.find((s) => s.key === 's:zone')!.people[0].isNew;
	};

	test('a group in New York keeps New until its shift day is over there', async () => {
		expect(await newIn('America/New_York')).toBe(true);
	});

	test('a caller in another zone gets that zone\'s today, not New York\'s', async () => {
		expect(await newIn('Pacific/Auckland')).toBe(false);
	});
});

describe('shiftsBetween', () => {
	test('Thursday has its two shifts, with people in state order and open spots counted', async () => {
		const day = await shiftsBetween(db, orgId, THU, THU, { seesPrivate: false }, 'America/New_York');
		expect(day.map((s) => [s.where.name, s.start, s.end, s.spots, s.open])).toEqual([
			['Example Market', '09:00', '12:00', 2, 0],
			['Sample Library', '19:30', '20:30', 1, 0]
		]);
		expect(day[0].people.map((p) => [p.short, p.state])).toEqual([
			['Avery E.', 'confirmed'],
			['Blake S.', 'pencilled']
		]);
	});

	test('a moved or cancelled person holds no spot and is listed as gone', async () => {
		const sat = await shiftsBetween(db, orgId, '2025-12-06', '2025-12-06', { seesPrivate: false }, 'America/New_York');
		const evening = sat.find((s) => s.start === '19:00')!;
		expect(evening.people).toEqual([]);
		expect(evening.gone.map((p) => p.state)).toEqual(['cancelled']);
		expect(evening.open).toBe(evening.spots);
		expect(evening.where.kind).toBe('event');
	});

	test('a private event is hidden unless the person may see it', async () => {
		const [ev] = await db.select().from(schema.event).where(eq(schema.event.org_id, orgId));
		await db.update(schema.event).set({ private: true }).where(eq(schema.event.id, ev.id));
		const all = await shiftsBetween(db, orgId, '2025-12-01', '2025-12-31', { seesPrivate: true }, 'America/New_York');
		const some = await shiftsBetween(db, orgId, '2025-12-01', '2025-12-31', { seesPrivate: false }, 'America/New_York');
		const onEvent = all.filter((s) => s.where.key === ev.source_key).length;
		expect(onEvent).toBeGreaterThan(0);
		expect(some.length).toBe(all.length - onEvent);
	});

	test('another group sees none of these shifts', async () => {
		const other = await seededGroup(db, undefined, 'Other Group');
		await db.delete(schema.booking).where(eq(schema.booking.org_id, other));
		await db.delete(schema.shift).where(eq(schema.shift.org_id, other));
		expect(await shiftsBetween(db, other, '2025-12-01', '2025-12-31', { seesPrivate: true }, 'America/New_York')).toEqual([]);
	});
});

describe('sentences', () => {
	test('the day and the range say the state in words', async () => {
		const day = await shiftsBetween(db, orgId, THU, THU, { seesPrivate: false }, 'America/New_York');
		expect(daySentence(day)).toBe('3 people are going out to 2 places. Every spot is filled.');
		expect(daySentence([])).toBe('Nobody is going out. No shifts are on the schedule.');
		const empty = day.map((s) => ({ ...s, people: [], open: s.spots }));
		expect(daySentence(empty)).toBe('Nobody has a spot yet at 2 places. 3 spots are still open.');
		const week = await shiftsBetween(db, orgId, THU, '2025-12-10', { seesPrivate: false }, 'America/New_York');
		expect(rangeSentence(week)).toMatch(/^\d+ shifts? (is|are) filled\. /);
	});
});
