import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { eventFor, jar, outcome } from '../helpers/event';
import { render } from 'svelte/server';
import { DEFAULT_BEFORE_SHIFT, DEFAULT_DAY_CONTACT } from '../../src/lib/schedule/dennisWords';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));

import * as settings from '../../src/routes/(app)/settings/+page.server';
import SettingsPage from '../../src/routes/(app)/settings/+page.svelte';
import { approveWords, saveWords, wordsHash } from '../../src/lib/server/app/settings';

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
		await approveWords(db, orgId, 'a@example.org', 'before_shift', true, wordsHash(DEFAULT_BEFORE_SHIFT));
		const done = await saveWords(db, orgId, 'a@example.org', 'before_shift', DEFAULT_BEFORE_SHIFT.replace(/\n/g, '\r\n') + '\r\n  ');
		expect(done).toEqual({ changed: false });
		expect((await org()).before_shift_ready).toBe(true);
		expect(await lines()).toEqual(['Marked the Before your shift list approved by Dennis.']);
	});

	test('saving changed words clears ready and writes one line', async () => {
		await approveWords(db, orgId, 'a@example.org', 'day_contact', true, wordsHash(DEFAULT_DAY_CONTACT));
		const done = await saveWords(db, orgId, 'a@example.org', 'day_contact', 'Sam, 202-555-0100');
		expect(done).toEqual({ changed: true });
		const g = await org();
		expect(g.day_contact_words).toBe('Sam, 202-555-0100');
		expect(g.day_contact_ready).toBe(false);
		expect((await lines()).filter((w) => w.startsWith('Changed'))).toEqual(["Changed the campaign contact in emails. It needs Dennis's approval again."]);
		expect(DEFAULT_DAY_CONTACT).toContain('[');
	});

	test('approving sets the flag and logs; taking back logs too', async () => {
		expect(await approveWords(db, orgId, 'a@example.org', 'before_shift', true, wordsHash(DEFAULT_BEFORE_SHIFT))).toEqual({ ok: true });
		expect((await org()).before_shift_ready).toBe(true);
		await approveWords(db, orgId, 'a@example.org', 'before_shift', false);
		expect((await org()).before_shift_ready).toBe(false);
		expect(await lines()).toEqual([`Marked the ${BEFORE} approved by Dennis.`, "Took back Dennis's approval of the Before your shift list."]);
	});

	test('the actions save and approve for an organizer', async () => {
		const w = await outcome(async () => settings.actions.words(await eventFor(db, orgId, { form: { block: 'before_shift', words: 'A pen.' } })));
		expect(w.thrown).toMatchObject({ status: 303 });
		expect((await org()).before_shift_words).toBe('A pen.');
		const a = await outcome(async () => settings.actions.approve(await eventFor(db, orgId, { form: { block: 'before_shift', ready: '1', shown: wordsHash('A pen.') } })));
		expect(a.thrown).toMatchObject({ status: 303 });
		expect((await org()).before_shift_ready).toBe(true);
	});

	test('Mark approved is refused when the words changed since the page showed them', async () => {
		const shown = wordsHash(DEFAULT_BEFORE_SHIFT);
		// Another organizer saves new words in another tab.
		await saveWords(db, orgId, 'b@example.org', 'before_shift', 'A pen.');
		const before = await lines();
		expect(await approveWords(db, orgId, 'a@example.org', 'before_shift', true, shown)).toEqual({ ok: false });
		expect((await org()).before_shift_ready).toBe(false);
		expect(await lines()).toEqual(before);
		// No fingerprint at all is refused too.
		expect(await approveWords(db, orgId, 'a@example.org', 'before_shift', true)).toEqual({ ok: false });
		expect((await org()).before_shift_ready).toBe(false);
		// The same words with other line endings and trailing spaces are the same words.
		expect(await approveWords(db, orgId, 'a@example.org', 'before_shift', true, wordsHash('A pen.\r\n  '))).toEqual({ ok: true });
	});

	test('the approve action says the words changed and to read them again', async () => {
		await saveWords(db, orgId, 'b@example.org', 'before_shift', 'A pen.');
		const event = await eventFor(db, orgId, { form: { block: 'before_shift', ready: '1', shown: wordsHash(DEFAULT_BEFORE_SHIFT) } });
		const a = await outcome(async () => settings.actions.approve(event));
		expect(a.thrown).toMatchObject({ status: 303 });
		expect((await org()).before_shift_ready).toBe(false);
		const cookies = (event as unknown as { cookies: ReturnType<typeof jar> }).cookies;
		const flashed = [...cookies.store.values()].join(' ');
		expect(decodeURIComponent(flashed)).toContain('The words changed since this page opened. Read them again');
	});

	test('the page says whether Dennis approved, beside the one key, and posts the words it shows', async () => {
		const draw = async () => {
			const data = (await settings.load((await eventFor(db, orgId)) as never)) as Record<string, unknown>;
			return render(SettingsPage as never, { props: { data: { frame: {}, ...data }, form: null } as never }).body;
		};
		const fresh = await draw();
		expect(fresh).toContain('Not yet approved by Dennis.');
		expect(fresh).not.toContain('Dennis approved these words');
		expect(fresh).toContain(`name="shown" value="${wordsHash(DEFAULT_BEFORE_SHIFT)}"`);
		await approveWords(db, orgId, 'a@example.org', 'before_shift', true, wordsHash(DEFAULT_BEFORE_SHIFT));
		const approved = await draw();
		expect(approved).toContain('Approved by Dennis.');
		expect(approved).toContain('Take back approval');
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
		expect(data.emailWords.before_shift).toEqual({ words: DEFAULT_BEFORE_SHIFT, ready: false, hash: wordsHash(DEFAULT_BEFORE_SHIFT) });
		expect(data.emailWords.day_contact).toEqual({ words: DEFAULT_DAY_CONTACT, ready: false, hash: wordsHash(DEFAULT_DAY_CONTACT) });
	});
});
