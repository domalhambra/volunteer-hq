import { beforeEach, describe, expect, test } from 'vitest';
import { eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { finishRun, inHandOn, petitionNeeds, petitionState, planRun, recordCheck } from '../../src/lib/server/app/petition';
import { next7Sentence } from '../../src/lib/schedule/petitionWords';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';

type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;
const NOW = new Date('2025-12-08T15:00:00Z');
const group = async () => (await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0];

beforeEach(async () => {
	db = await testDb();
	orgId = await seededGroup(db);
	await db.update(schema.org).set({ mode: 'moved', petition_on: true }).where(eq(schema.org.id, orgId));
});

describe('petition', () => {
	test('in hand is validated plus turned in and not yet checked; estimates stay apart', async () => {
		let s = await petitionState(db, await group(), NOW);
		// The made-up handoffs: one pickup with 31 signatures.
		expect(s.numbers.turnedIn).toBe(31);
		expect(s.numbers.inHand).toBe(31);
		expect(s.numbers.estimate).toBe(20);
		await recordCheck(db, orgId, 'o', { date: '2025-12-08', checked: 20, good: 18 });
		s = await petitionState(db, await group(), NOW);
		expect(s.numbers.inHand).toBe(18 + 11);
	});

	test('who holds sheets: drop-offs less pick-ups', async () => {
		const s = await petitionState(db, await group(), NOW);
		const avery = s.holders.find((h) => h.key === 'email:avery@example.org');
		expect(avery?.sheetsOut).toBe(6);
		const casey = s.holders.find((h) => h.key === 'email:casey@example.org');
		expect(casey?.sheetsOut).toBe(5);
	});

	test('a request with no delivery planned needs you, until a delivery is planned', async () => {
		let items = await petitionNeeds(db, await group(), NOW);
		expect(items.some((i) => i.id.startsWith('petition-deliver:'))).toBe(true);
		const casey = 'email:casey@example.org';
		await planRun(db, orgId, 'o', { kind: 'delivery', personKey: casey, runner: 'Blake Sample', runnerKey: null, date: '2025-12-09', where: null, sheets: 5, runnerKnows: true });
		items = await petitionNeeds(db, await group(), NOW);
		expect(items.some((i) => i.words.startsWith('Casey P. asked'))).toBe(false);
	});

	test('a pickup marked done logs a handoff and adds to turned in', async () => {
		const run = await planRun(db, orgId, 'o', { kind: 'pickup', personKey: 'email:casey@example.org', runner: 'Blake Sample', runnerKey: null, date: '2025-12-09', where: null, sheets: 5, runnerKnows: true });
		await finishRun(db, orgId, 'o', run!.id, { sheets: 5, signatures: 40, where: null }, '2025-12-09');
		const s = await petitionState(db, await group(), NOW);
		expect(s.numbers.turnedIn).toBe(71);
		expect(s.holders.find((h) => h.key === 'email:casey@example.org')).toBeUndefined();
	});

	test('inHandOn is zero before any row, and counts only rows on or before the date', () => {
		const batches = [{ date: '2025-12-05', checked: 20, good: 18 }];
		const handoffs = [
			{ date: '2025-12-01', what_happened: 'Picked up', signatures: 30 },
			{ date: '2025-12-07', what_happened: 'Picked up', signatures: 10 },
			{ date: '2025-12-02', what_happened: 'Dropped off', signatures: null }
		];
		expect(inHandOn(batches, handoffs, '2025-11-30')).toBe(0);
		expect(inHandOn(batches, handoffs, '2025-12-04')).toBe(30);
		expect(inHandOn(batches, handoffs, '2025-12-05')).toBe(18 + 10);
		expect(inHandOn(batches, handoffs, '2025-12-08')).toBe(18 + 20);
	});

	test('with no goal, no checks, no handoffs: nulls, an empty history, and no NaN', async () => {
		await db.delete(schema.handoff).where(eq(schema.handoff.org_id, orgId));
		await db.delete(schema.signature_batch).where(eq(schema.signature_batch.org_id, orgId));
		await db.delete(schema.goal).where(eq(schema.goal.org_id, orgId));
		const s = await petitionState(db, await group(), NOW);
		expect(s.validRate).toBeNull();
		expect(s.estimateValid).toBeNull();
		expect(s.pace.onPaceToday).toBeNull();
		expect(s.pace.reachDate).toBeNull();
		expect(s.pace.perWeek).toBeNull();
		expect(s.history).toEqual([]);
		expect(s.next7).toHaveLength(7);
		const bad: string[] = [];
		const walk = (v: unknown, path: string) => {
			if (typeof v === 'number' && !Number.isFinite(v)) bad.push(path);
			else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`);
		};
		walk(s, 's');
		expect(bad).toEqual([]);
	});

	test('pace, history, next 7 days and valid rate from a goal and a check', async () => {
		await db.insert(schema.goal).values({ org_id: orgId, signatures: 1000, by_date: '2026-02-01' });
		await recordCheck(db, orgId, 'o', { date: '2025-12-08', checked: 20, good: 15 });
		const s = await petitionState(db, await group(), NOW);
		expect(s.validRate).toBeCloseTo(0.75);
		expect(s.estimateValid).toBe(Math.round((20 * 0.75) / 100) * 100);
		expect(s.pace.onPaceToday).toBeGreaterThanOrEqual(0);
		expect(s.pace.perWeek).not.toBeNull();
		expect(s.pace.perWeek! % 10).toBe(0);
		expect(s.history.at(-1)).toEqual({ date: s.today, inHand: s.numbers.inHand });
		expect(s.history.every((h, i, a) => i === 0 || h.date > a[i - 1].date)).toBe(true);
		expect(s.next7.map((d) => d.date)[0]).toBe(s.today);
		expect(s.heldOver10).toBe(s.holders.filter((h) => (h.daysHeld ?? 0) > 10).length);
	});

	test('pace numbers from a fixture with known figures', async () => {
		await db.delete(schema.handoff).where(eq(schema.handoff.org_id, orgId));
		await db.delete(schema.signature_batch).where(eq(schema.signature_batch.org_id, orgId));
		await db.delete(schema.goal).where(eq(schema.goal.org_id, orgId));
		await db.insert(schema.goal).values({ org_id: orgId, signatures: 1000, by_date: '2026-01-07' });
		await db.insert(schema.handoff).values({
			org_id: orgId,
			source_key: 'fixture:1',
			source_row: 1,
			person_key: 'email:avery@example.org',
			date: '2025-11-28',
			what_happened: 'Picked up',
			signatures: 140
		});
		const s = await petitionState(db, await group(), NOW);
		// 140 in hand; 140 in the last 14 days is 10 a day; 860 left at 10 a day is 86 days from December 8.
		expect(s.numbers.inHand).toBe(140);
		expect(s.pace.held).toBe(10);
		expect(s.pace.reachDate).toBe('2026-03-04');
		// 860 over 30 days, times 7, to the nearest 10.
		expect(s.pace.perWeek).toBe(200);
		// 1,000 x 10 days elapsed of 40 from the first row to the date.
		expect(s.pace.onPaceToday).toBe(250);
		expect(s.history.at(-1)).toEqual({ date: '2025-12-08', inHand: 140 });
		expect(s.history[0]).toEqual({ date: '2025-11-30', inHand: 140 });
	});

	const sentenceOf = (s: { next7: Parameters<typeof next7Sentence>[0]['next7'] }) => next7Sentence({ next7: s.next7, needed: null });

	test('with no counted bookings, next7 still counts the people booked', async () => {
		await db.update(schema.booking).set({ signatures: null }).where(eq(schema.booking.org_id, orgId));
		const [place] = await db.select().from(schema.place).where(eq(schema.place.org_id, orgId));
		await db.insert(schema.shift).values([
			{ org_id: orgId, source_key: 'fixture:s1', source_row: 1, place_key: place.source_key, date: '2025-12-09', start_time: '10:00', end_time: '12:00', spots: 3 },
			{ org_id: orgId, source_key: 'fixture:s2', source_row: 2, place_key: place.source_key, date: '2025-12-10', start_time: '10:00', end_time: '12:00', spots: 2 }
		]);
		await db.insert(schema.booking).values({
			org_id: orgId,
			source_key: 'fixture:b1',
			source_row: 1,
			person_key: 'email:avery@example.org',
			shift_key: 'fixture:s1',
			state: 'booked',
			signatures: null
		});
		const s = await petitionState(db, await group(), NOW);
		expect(s.perShift).toBe(0);
		for (const d of s.next7) {
			expect(d.booked).toBe(0);
			expect(d.ifFill).toBe(0);
		}
		expect(s.next7.find((d) => d.date === '2025-12-09')).toMatchObject({ people: 1, open: 2, booked: 0 });
		expect(s.next7.find((d) => d.date === '2025-12-10')).toMatchObject({ people: 0, open: 2 });
		expect(sentenceOf(s)).toContain('Wednesday has no one booked yet: 2 open spots.');
		const sentence = sentenceOf(s);
		for (const d of s.next7.filter((d) => d.people > 0)) {
			const name = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long' }).format(new Date(`${d.date}T00:00:00Z`));
			expect(sentence).not.toContain(`${name} has no one booked`);
		}
		expect(sentence).not.toMatch(/about 0\b/);
		expect(sentence).toContain('1 person is booked.');
	});
});
