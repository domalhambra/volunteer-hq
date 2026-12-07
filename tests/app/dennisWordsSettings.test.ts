import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { eventFor, outcome } from '../helpers/event';
import { DEFAULT_BEFORE_SHIFT, DEFAULT_DAY_CONTACT } from '../../src/lib/schedule/dennisWords';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));

import * as settings from '../../src/routes/(app)/settings/+page.server';
import { approveWords, saveWords } from '../../src/lib/server/app/settings';

type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;

beforeEach(async () => {
	vi.spyOn(console, 'error').mockImplementation(() => {});
	db = await testDb();
	held.db = db;
	orgId = await seededGroup(db);
});
afterEach(() => vi.restoreAllMocks());

const org = async () => (await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0];
const lines = async () => (await forOrg(db, orgId).select(schema.change)).map((l) => l.words);
const BEFORE = 'Before your shift list';

describe('Words in emails', () => {
	test('saving unchanged words keeps ready, and writes no line', async () => {
		await approveWords(db, orgId, 'a@example.org', 'before_shift', true);
		const done = await saveWords(db, orgId, 'a@example.org', 'before_shift', DEFAULT_BEFORE_SHIFT.replace(/\n/g, '\r\n') + '\r\n  ');
		expect(done).toEqual({ changed: false });
		expect((await org()).before_shift_ready).toBe(true);
		expect(await lines()).toEqual(['Marked the Before your shift list approved by Dennis.']);
	});

	test('saving changed words clears ready and writes one line', async () => {
		await approveWords(db, orgId, 'a@example.org', 'day_contact', true);
		const done = await saveWords(db, orgId, 'a@example.org', 'day_contact', 'Sam, 202-555-0100');
		expect(done).toEqual({ changed: true });
		const g = await org();
		expect(g.day_contact_words).toBe('Sam, 202-555-0100');
		expect(g.day_contact_ready).toBe(false);
		expect((await lines()).filter((w) => w.startsWith('Changed'))).toEqual(["Changed the campaign contact in emails. It needs Dennis's approval again."]);
		expect(DEFAULT_DAY_CONTACT).toContain('[');
	});

	test('approving sets the flag and logs; taking back logs too', async () => {
		await approveWords(db, orgId, 'a@example.org', 'before_shift', true);
		expect((await org()).before_shift_ready).toBe(true);
		await approveWords(db, orgId, 'a@example.org', 'before_shift', false);
		expect((await org()).before_shift_ready).toBe(false);
		expect(await lines()).toEqual([`Marked the ${BEFORE} approved by Dennis.`, "Took back Dennis's approval of the Before your shift list."]);
	});

	test('the actions save and approve for an organizer', async () => {
		const w = await outcome(async () => settings.actions.words(await eventFor(db, orgId, { form: { block: 'before_shift', words: 'A pen.' } })));
		expect(w.thrown).toMatchObject({ status: 303 });
		expect((await org()).before_shift_words).toBe('A pen.');
		const a = await outcome(async () => settings.actions.approve(await eventFor(db, orgId, { form: { block: 'before_shift', ready: '1' } })));
		expect(a.thrown).toMatchObject({ status: 303 });
		expect((await org()).before_shift_ready).toBe(true);
	});

	test("a viewer's post is refused", async () => {
		const w = await outcome(async () => settings.actions.words(await eventFor(db, orgId, { role: 'viewer', form: { block: 'before_shift', words: 'A pen.' } })));
		expect(w.thrown?.status).toBe(403);
		const a = await outcome(async () => settings.actions.approve(await eventFor(db, orgId, { role: 'viewer', form: { block: 'before_shift', ready: '1' } })));
		expect(a.thrown?.status).toBe(403);
		expect((await org()).before_shift_words).toBeNull();
		expect((await org()).before_shift_ready).toBe(false);
	});

	test('the page shows the default list when the column is null', async () => {
		const data = (await settings.load((await eventFor(db, orgId)) as never)) as { emailWords: Record<string, { words: string; ready: boolean }> };
		expect(data.emailWords.before_shift).toEqual({ words: DEFAULT_BEFORE_SHIFT, ready: false });
		expect(data.emailWords.day_contact).toEqual({ words: DEFAULT_DAY_CONTACT, ready: false });
	});
});
