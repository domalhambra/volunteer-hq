import { beforeEach, describe, expect, test } from 'vitest';
import { eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { openUpdates, updatesFor } from '../../src/lib/server/app/updates';
import { needsFor } from '../../src/lib/server/app/needs';
import { forOrg } from '../../src/lib/server/db/scope';
import { testDb } from '../helpers/db';
import { seededGroup, WED_EVENING } from '../helpers/seed';

type Db = Awaited<ReturnType<typeof testDb>>;
const HOUR = 3_600_000;
const NOW = new Date('2025-12-04T15:00:00Z');
let db: Db;
let orgId: string;
let memberId: string;

const group = async () => (await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0];
const addChange = (at: Date, words: string, extra: Partial<typeof schema.change.$inferInsert> = {}) =>
	db.insert(schema.change).values({ org_id: orgId, at, by: 'organizer@example.org', words, table_name: 'person', record_key: 'p', ...extra });

beforeEach(async () => {
	db = await testDb();
	orgId = await seededGroup(db);
	await db.update(schema.org).set({ mode: 'moved' }).where(eq(schema.org.id, orgId));
	const [m] = await db.insert(schema.member).values({ org_id: orgId, email: 'o@example.org', role: 'organizer' }).returning();
	memberId = m.id;
	// The made-up workbook's own sign-ups would crowd these tests.
	await db.delete(schema.signup_answer).where(eq(schema.signup_answer.org_id, orgId));
});

describe('openUpdates', () => {
	test('a first visit looks back two days', async () => {
		const since = await openUpdates(db, memberId, NOW);
		expect(since.getTime()).toBe(NOW.getTime() - 2 * 86_400_000);
	});

	test('a visit 10 minutes later keeps the same start', async () => {
		const first = await openUpdates(db, memberId, NOW);
		const again = await openUpdates(db, memberId, new Date(NOW.getTime() + HOUR / 6));
		expect(again.getTime()).toBe(first.getTime());
	});

	test('a visit 2 hours later starts at the first visit', async () => {
		await openUpdates(db, memberId, NOW);
		const later = await openUpdates(db, memberId, new Date(NOW.getTime() + 2 * HOUR));
		expect(later.getTime()).toBe(NOW.getTime());
	});

	test('a member who is not stored still gets the two-day window', async () => {
		const since = await openUpdates(db, '00000000-0000-0000-0000-000000000000', NOW);
		expect(since.getTime()).toBe(NOW.getTime() - 2 * 86_400_000);
	});
});

describe('updatesFor', () => {
	test('a change after the start appears; one before does not', async () => {
		const since = new Date('2025-12-03T12:00:00Z');
		await addChange(new Date('2025-12-03T13:00:00Z'), 'After the start.');
		await addChange(new Date('2025-12-03T11:00:00Z'), 'Before the start.');
		const { days } = await updatesFor(db, await group(), since, NOW);
		const words = days.flatMap((d) => d.lines.map((l) => l.words));
		expect(words).toContain('After the start.');
		expect(words).not.toContain('Before the start.');
		expect(days.flatMap((d) => d.lines)[0]).toMatchObject({ kind: 'change', undone: false, href: null });
	});

	test('a sign-up on or after the start date is a signup line that links to the person', async () => {
		const since = new Date('2025-12-03T20:00:00Z');
		await forOrg(db, orgId).insert(schema.signup_answer, { source_key: 's1', source_row: 1, tab: 'Signups', person_key: 'email:avery@example.org', name: 'Avery Example', email: 'avery@example.org', phone: null, submitted_on: '2025-12-03', came_in_by: 'Signups', answers: [] });
		await forOrg(db, orgId).insert(schema.signup_answer, { source_key: 's2', source_row: 2, tab: 'Signups', person_key: 'email:old@example.org', name: 'Old Timer', email: null, phone: null, submitted_on: '2025-12-02', came_in_by: 'Signups', answers: [] });
		const { days } = await updatesFor(db, await group(), since, NOW);
		const lines = days.flatMap((d) => d.lines).filter((l) => l.kind === 'signup');
		expect(lines).toHaveLength(1);
		expect(lines[0]).toMatchObject({ words: 'Avery E. signed up on the web form.', changeId: null, undone: false, href: '/people/email%3Aavery%40example.org' });
	});

	test('every needs-you item comes back, not only the first', async () => {
		const g = await group();
		const all = await needsFor(db, g, WED_EVENING);
		expect(all.length).toBeGreaterThan(1);
		const { needs } = await updatesFor(db, g, new Date(WED_EVENING.getTime() - 2 * 86_400_000), WED_EVENING);
		expect(needs.map((n) => n.id)).toEqual(all.map((n) => n.id));
	});

	test('lines group by date in the group zone, newest day first', async () => {
		// 03:00 UTC on Dec 4 is still Dec 3 in New York.
		await addChange(new Date('2025-12-04T03:00:00Z'), 'Late Wednesday.');
		await addChange(new Date('2025-12-04T14:00:00Z'), 'Thursday morning.');
		await addChange(new Date('2025-12-04T14:30:00Z'), 'Thursday later.');
		const { days } = await updatesFor(db, await group(), new Date('2025-12-02T00:00:00Z'), NOW);
		expect(days.map((d) => d.date)).toEqual(['2025-12-04', '2025-12-03']);
		expect(days[0].lines.map((l) => l.words)).toEqual(['Thursday later.', 'Thursday morning.']);
		expect(days[1].lines.map((l) => l.words)).toEqual(['Late Wednesday.']);
	});
});
