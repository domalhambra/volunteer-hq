import { beforeEach, describe, expect, test } from 'vitest';
import { eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { todayBoard } from '../../src/lib/server/app/today';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';

type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;
const NOW = new Date('2025-12-04T14:00:00Z');
const group = async () => (await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0];

beforeEach(async () => {
	db = await testDb();
	orgId = await seededGroup(db);
});

describe('the Today board', () => {
	test('one tile per job in pipeline order, each a link; zero is quiet', async () => {
		const tiles = await todayBoard(db, await group(), NOW);
		expect(tiles.map((t) => t.key)).toEqual(['call', 'new', 'open', 'checkin', 'phone', 'fix']);
		for (const t of tiles) {
			expect(t.href.startsWith('/')).toBe(true);
			if (t.n === 0) expect(t.state).toBe('done');
		}
	});

	test('a booked person within 2 days who has not confirmed is a check-in, in red', async () => {
		const tiles = await todayBoard(db, await group(), NOW);
		const checkIn = tiles.find((t) => t.key === 'checkin')!;
		expect(checkIn.n).toBeGreaterThan(0);
		expect(checkIn.state).toBe('act');
	});

	test('with the petition on, the sheet tiles join, after the schedule ones', async () => {
		await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
		const keys = (await todayBoard(db, await group(), NOW)).map((t) => t.key);
		expect(keys).toEqual(['call', 'new', 'open', 'checkin', 'runs', 'overdue', 'still-out', 'phone', 'fix']);
	});
});

describe('the Today panel and the Pipeline (PF24)', () => {
	test('the Today panel gains one line and nothing else', async () => {
		const { pipelineLate } = await import('../../src/lib/server/app/pipeline');
		await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
		const tiles = await todayBoard(db, await group(), NOW);
		expect(tiles.map((t) => t.key)).toEqual(['call', 'new', 'open', 'checkin', 'runs', 'overdue', 'still-out', 'phone', 'fix']);
		const late = await pipelineLate(db, await group(), NOW);
		expect(Number.isInteger(late)).toBe(true);
		expect(late).toBeGreaterThanOrEqual(0);
	});
});
