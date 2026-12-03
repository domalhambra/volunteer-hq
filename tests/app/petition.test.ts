import { beforeEach, describe, expect, test } from 'vitest';
import { eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { finishRun, petitionNeeds, petitionState, planRun, recordCheck } from '../../src/lib/server/app/petition';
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
});
