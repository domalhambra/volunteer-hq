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

describe('shiftsBetween', () => {
	test('Thursday has its two shifts, with people in state order and open spots counted', async () => {
		const day = await shiftsBetween(db, orgId, THU, THU, { seesPrivate: false });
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
		const sat = await shiftsBetween(db, orgId, '2025-12-06', '2025-12-06', { seesPrivate: false });
		const evening = sat.find((s) => s.start === '19:00')!;
		expect(evening.people).toEqual([]);
		expect(evening.gone.map((p) => p.state)).toEqual(['cancelled']);
		expect(evening.open).toBe(evening.spots);
		expect(evening.where.kind).toBe('event');
	});

	test('a private event is hidden unless the person may see it', async () => {
		const [ev] = await db.select().from(schema.event).where(eq(schema.event.org_id, orgId));
		await db.update(schema.event).set({ private: true }).where(eq(schema.event.id, ev.id));
		const all = await shiftsBetween(db, orgId, '2025-12-01', '2025-12-31', { seesPrivate: true });
		const some = await shiftsBetween(db, orgId, '2025-12-01', '2025-12-31', { seesPrivate: false });
		const onEvent = all.filter((s) => s.where.key === ev.source_key).length;
		expect(onEvent).toBeGreaterThan(0);
		expect(some.length).toBe(all.length - onEvent);
	});

	test('another group sees none of these shifts', async () => {
		const other = await seededGroup(db, undefined, 'Other Group');
		await db.delete(schema.booking).where(eq(schema.booking.org_id, other));
		await db.delete(schema.shift).where(eq(schema.shift.org_id, other));
		expect(await shiftsBetween(db, other, '2025-12-01', '2025-12-31', { seesPrivate: true })).toEqual([]);
	});
});

describe('sentences', () => {
	test('the day and the range say the state in words', async () => {
		const day = await shiftsBetween(db, orgId, THU, THU, { seesPrivate: false });
		expect(daySentence(day)).toBe('3 people are going out to 2 places. Every spot is filled.');
		expect(daySentence([])).toBe('Nobody is going out. No shifts are on the schedule.');
		const empty = day.map((s) => ({ ...s, people: [], open: s.spots }));
		expect(daySentence(empty)).toBe('Nobody has a spot yet at 2 places. 3 spots are still open.');
		const week = await shiftsBetween(db, orgId, THU, '2025-12-10', { seesPrivate: false });
		expect(rangeSentence(week)).toMatch(/^\d+ shifts? (is|are) filled\. /);
	});
});
