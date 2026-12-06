import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { eventFor, outcome } from '../helpers/event';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));

import * as mine from '../../src/routes/(public)/v/[token]/+page.server';
import { moveOver } from '../../src/lib/server/app/settings';
import { personToken } from '../../src/lib/server/app/tokens';
import { BUDDY_THANKS } from '../../src/lib/server/app/buddy';
import { placePerson } from '../../src/lib/server/app/book';

type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;
const BLAKE = 'email:blake@example.org';
const DEVON = 'email:devon@example.org';
const PLAZA_FRI = 'shift:place:test plaza:2025-12-05:11:00-14:00';

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2025-12-02T15:00:00Z'));
	vi.spyOn(console, 'error').mockImplementation(() => {});
	db = await testDb();
	held.db = db;
	orgId = await seededGroup(db);
	await moveOver(db, orgId, new Date());
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

const nameOf = async (key: string) => (await db.select().from(schema.person).where(eq(schema.person.source_key, key)))[0];
const save = async (key: string, form: Record<string, string>) => {
	const token = await personToken(db, orgId, key);
	return outcome(async () => mine.actions.buddy(await eventFor(db, orgId, { params: { token }, path: `/v/${token}`, form })));
};
const page = async (key: string) => {
	const token = await personToken(db, orgId, key);
	return (await mine.load(await eventFor(db, orgId, { params: { token }, path: `/v/${token}` }))) as {
		buddyAsks: { first: string; shiftKey: string; words: string; open: number }[];
		hasBuddyRequest: boolean;
	};
};
const doneWords = (r: Awaited<ReturnType<typeof save>>) =>
	decodeURIComponent(new URL(`http://x${(r.thrown as { location: string }).location}`).searchParams.get('done') ?? '');

describe('Requested buddy on the own link', () => {
	test('a matching name and a name that matches no one get the same thanks', async () => {
		const devon = (await nameOf(DEVON)).name!;
		const a = await save(BLAKE, { buddy: `  ${devon.toLowerCase()} ` });
		expect(doneWords(a)).toBe(BUDDY_THANKS);
		expect((await nameOf(BLAKE)).requested_buddy).toBe(devon.toLowerCase());
		const b = await save(BLAKE, { buddy: 'Sammy S.' });
		expect(doneWords(b)).toBe(BUDDY_THANKS);
		expect((await nameOf(BLAKE)).requested_buddy).toBe('Sammy S.');
	});

	test('blank is refused; Remove my request clears it', async () => {
		expect((await save(BLAKE, { buddy: '   ' })).returned).toMatchObject({ status: 400 });
		await save(BLAKE, { buddy: 'Sammy S.' });
		expect((await page(BLAKE)).hasBuddyRequest).toBe(true);
		await save(BLAKE, { clear: '1' });
		expect((await nameOf(BLAKE)).requested_buddy).toBeNull();
		expect((await page(BLAKE)).hasBuddyRequest).toBe(false);
	});

	test("the asker's own page never shows the name typed or any other name", async () => {
		const devon = (await nameOf(DEVON)).name!;
		await save(BLAKE, { buddy: devon });
		const data = JSON.stringify(await page(BLAKE));
		expect(data).not.toContain(devon);
		expect(data).not.toContain(devon.split(' ')[0]);
	});

	test("the buddy's page names the asker by first name, on a shift with a spot to take", async () => {
		const devon = (await nameOf(DEVON)).name!;
		const blake = (await nameOf(BLAKE)).name!;
		expect((await page(DEVON)).buddyAsks).toEqual([]);
		await save(BLAKE, { buddy: devon });
		// Blake's seeded shifts are full: nothing to take, so nothing shows.
		expect((await page(DEVON)).buddyAsks).toEqual([]);
		const placed = await placePerson(db, orgId, 'America/New_York', { personKey: BLAKE, shiftKey: PLAZA_FRI, source: 'organizer', by: 'x' });
		expect(placed.ok).toBe(true);
		const asks = (await page(DEVON)).buddyAsks;
		expect(asks.map((a) => a.shiftKey)).toEqual([PLAZA_FRI]);
		for (const a of asks) {
			expect(a.first).toBe(blake.split(' ')[0]);
			expect(a.words).toMatch(/^Test Plaza, /);
			expect(JSON.stringify(a)).not.toContain(blake);
			expect(a.open).toBeGreaterThan(0);
		}
	});

	test('a name that matches no one shows on no one\'s page', async () => {
		await placePerson(db, orgId, 'America/New_York', { personKey: BLAKE, shiftKey: PLAZA_FRI, source: 'organizer', by: 'x' });
		await save(BLAKE, { buddy: 'Sammy S.' });
		for (const key of [DEVON, 'email:avery@example.org', 'email:casey@example.org']) {
			expect((await page(key)).buddyAsks).toEqual([]);
		}
	});
});
