import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { canChange, keepsReading, writesWorkbook } from '../../src/lib/server/app/mode';
import { changer } from '../../src/lib/server/app/guard';
import { runAll } from '../../src/lib/server/mirror/run';
import { personToken } from '../../src/lib/server/app/tokens';
import { fakeGoogle, SHEET_ID, token } from '../mirror/google';
import { makeWorkbook } from '../fixtures/workbook';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { eventFor, outcome } from '../helpers/event';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));

import * as settings from '../../src/routes/(app)/settings/+page.server';
import * as mine from '../../src/routes/(public)/v/[token]/+page.server';
import * as join from '../../src/routes/(public)/join/[slug]/+page.server';
import { moveOver } from '../../src/lib/server/app/settings';

const NOW = new Date('2025-12-07T12:00:00Z');
type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;
const BLAKE = 'email:blake@example.org';

beforeEach(async () => {
	vi.spyOn(console, 'error').mockImplementation(() => {});
	db = await testDb();
	held.db = db;
	orgId = await seededGroup(db);
});
afterEach(() => vi.restoreAllMocks());

const modeOf = async () => (await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0];
const asOperator = async (opts: Parameters<typeof eventFor>[2] = {}) => {
	const e = (await eventFor(db, orgId, opts)) as { locals: { operator: string | null } };
	e.locals.operator = 'operator@example.org';
	return e as never;
};

describe('the mode helpers', () => {
	test('each mode answers what it can do', () => {
		expect(['mirror', 'moved', 'synced'].map((m) => [canChange(m as never), keepsReading(m as never), writesWorkbook(m as never)])).toEqual([
			[false, true, false],
			[true, false, false],
			[true, true, true]
		]);
	});
});

describe('a synced group', () => {
	beforeEach(async () => {
		await moveOver(db, orgId, new Date());
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
	});

	test('serves its volunteer pages', async () => {
		const token = await personToken(db, orgId, BLAKE);
		const slug = (await modeOf()).slug!;
		const mineOut = await outcome(async () => mine.load(await eventFor(db, orgId, { params: { token }, path: `/v/${token}` })));
		const joinOut = await outcome(async () => join.load(await eventFor(db, orgId, { params: { slug }, path: `/join/${slug}` })));
		expect(mineOut.thrown).toBeUndefined();
		expect(joinOut.thrown).toBeUndefined();
	});

	test('lets an organizer change the schedule', async () => {
		expect((await outcome(async () => changer((await eventFor(db, orgId)) as never))).thrown).toBeUndefined();
	});

	test('keeps being read on schedule', async () => {
		await db.update(schema.org).set({ workbook_id: SHEET_ID, last_matched_at: null }).where(eq(schema.org.id, orgId));
		const ran = await runAll(db, () => NOW, fakeGoogle(makeWorkbook()), { token });
		expect(ran.map((r) => r.orgId)).toEqual([orgId]);
		expect(ran[0].result.kind).not.toBe('moved');
		expect((await modeOf()).last_matched_at).not.toBeNull();
	});
});

describe('a moved group is not read; a mirror group changes nothing', () => {
	test('moved is skipped by the scheduled read', async () => {
		await moveOver(db, orgId, new Date());
		const fetchFn = vi.fn() as unknown as typeof fetch;
		expect(await runAll(db, () => new Date(), fetchFn)).toEqual([]);
		expect(fetchFn).not.toHaveBeenCalled();
	});

	test('a mirror group answers 404 on volunteer pages and 403 on a change', async () => {
		await moveOver(db, orgId, new Date());
		const token = await personToken(db, orgId, BLAKE);
		const slug = (await modeOf()).slug!;
		await db.update(schema.org).set({ mode: 'mirror' }).where(eq(schema.org.id, orgId));
		expect((await outcome(async () => mine.load(await eventFor(db, orgId, { params: { token }, path: `/v/${token}` })))).thrown?.status).toBe(404);
		expect((await outcome(async () => join.load(await eventFor(db, orgId, { params: { slug }, path: `/join/${slug}` })))).thrown?.status).toBe(404);
		expect((await outcome(async () => changer((await eventFor(db, orgId)) as never))).thrown?.status).toBe(403);
	});
});

describe('turning two-way sync on and off', () => {
	test('only an operator can turn it on', async () => {
		const r = await outcome(async () => settings.actions.sync(await eventFor(db, orgId)));
		expect(r.thrown?.status).toBe(403);
		expect((await modeOf()).mode).toBe('mirror');
	});

	test('it needs a connected workbook', async () => {
		await db.update(schema.org).set({ workbook_id: null }).where(eq(schema.org.id, orgId));
		const r = await outcome(async () => settings.actions.sync(await asOperator()));
		expect(r.returned).toMatchObject({ status: 400 });
		expect((await modeOf()).mode).toBe('mirror');
	});

	test('on: mode synced, a public address, and a history line; off: back to mirror, another line', async () => {
		const on = await outcome(async () => settings.actions.sync(await asOperator()));
		expect(on.thrown).toMatchObject({ status: 303 });
		const g = await modeOf();
		expect(g.mode).toBe('synced');
		expect(g.slug).toBeTruthy();
		const lines = () => forOrg(db, orgId).select(schema.change);
		expect((await lines()).map((l) => l.words)).toContain('Turned on two-way sync with the workbook.');

		const off = await outcome(async () => settings.actions.syncoff(await asOperator()));
		expect(off.thrown).toMatchObject({ status: 303 });
		expect((await modeOf()).mode).toBe('mirror');
		expect((await lines()).map((l) => l.words)).toContain('Turned off two-way sync. The app reads the workbook again.');
	});

	test('only an operator can turn it off', async () => {
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		const r = await outcome(async () => settings.actions.syncoff(await eventFor(db, orgId)));
		expect(r.thrown?.status).toBe(403);
		expect((await modeOf()).mode).toBe('synced');
	});
});
