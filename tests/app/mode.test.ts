import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { appEdits, canChange, keepsReading, writesWorkbook } from '../../src/lib/server/app/mode';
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
import { moveOver, turnOffSync, turnOnSync } from '../../src/lib/server/app/settings';
import * as people from '../../src/routes/(app)/people/+page.server';
import * as connect from '../../src/routes/home/connect/+page.server';
import * as layout from '../../src/routes/(app)/+layout.server';
import * as cant from '../../src/routes/(public)/v/[token]/cant/+page.server';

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
		expect(['mirror', 'moved', 'synced'].map((m) => [canChange(m as never), keepsReading(m as never), writesWorkbook(m as never), appEdits(m as never)])).toEqual([
			[false, true, false, false],
			[true, false, false, true],
			[true, true, true, false]
		]);
	});
});

describe('a synced group', () => {
	beforeEach(async () => {
		expect(await turnOnSync(db, orgId, 'organizer@example.org')).toBeNull();
	});

	test('a volunteer page: no "I will be there", no "when are you free", and no spots without the Setup form', async () => {
		await db.update(schema.org).set({ setup_form_url: 'https://forms.example.org/setup' }).where(eq(schema.org.id, orgId));
		await db.update(schema.person).set({ setup_on_file: true }).where(eq(schema.person.source_key, BLAKE));
		const load = async (key: string) => {
			const t = await personToken(db, orgId, key);
			return (await mine.load(await eventFor(db, orgId, { params: { token: t }, path: `/v/${t}` }))) as { mine: { canConfirm: boolean }[]; slug: string | null; setupNeeded: boolean; setupUrl: string | null; spots: unknown[] };
		};
		const blake = await load(BLAKE);
		expect(blake.mine.every((m) => !m.canConfirm)).toBe(true);
		expect(blake.slug).toBeNull();
		expect(blake.setupNeeded).toBe(false);
		const devon = await load('email:devon@example.org');
		expect(devon).toMatchObject({ setupNeeded: true, setupUrl: 'https://forms.example.org/setup', spots: [] });
	});

	test('serves a volunteer their own page, and a booking route is open', async () => {
		const token = await personToken(db, orgId, BLAKE);
		const page = await outcome(async () => mine.load(await eventFor(db, orgId, { params: { token }, path: `/v/${token}` })));
		expect(page.thrown).toBeUndefined();
		const route = await outcome(async () => cant.load(await eventFor(db, orgId, { params: { token }, path: `/v/${token}/cant` })));
		// Past the link check: the only complaint is that no such booking is on this person's list.
		expect(route.thrown?.body?.message).toBe('That shift is not on your list.');
	});

	test('refuses an organizer change the next read would erase; /join only finds people on People', async () => {
		const edit = await outcome(async () => people.actions.contact(await eventFor(db, orgId, { form: { person: BLAKE, kind: 'talked' } })));
		expect(edit.thrown).toMatchObject({ status: 403, body: { message: 'Change this in the workbook.' } });
		const slug = (await modeOf()).slug!;
		// The fallback lookup (D13): no sign-up form and no spots until someone is found.
		expect(await join.load(await eventFor(db, orgId, { params: { slug }, path: `/join/${slug}` }))).toMatchObject({ fallback: true, spots: [] });
		expect((await outcome(async () => changer((await eventFor(db, orgId)) as never))).thrown?.status).toBe(403);
	});

	test('the workbook connect and stop actions answer 403', async () => {
		const r = await outcome(async () => connect.actions.stop(await eventFor(db, orgId, { form: { confirm: 'yes' } })));
		expect(r.thrown?.status).toBe(403);
	});

	test('the rows-to-fix banner stays on for a synced group', async () => {
		await db.update(schema.org).set({ last_matched_at: NOW }).where(eq(schema.org.id, orgId));
		await forOrg(db, orgId).insert(schema.problem, { tab: 'Shifts', row_number: 9, kind: 'unknown-person', column_name: 'Volunteer' });
		const data = (await layout.load((await eventFor(db, orgId)) as never)) as unknown as { frame: { toFix: unknown } };
		expect(data.frame.toFix).not.toBeNull();
	});

	test('cannot be turned off while a write is waiting', async () => {
		await forOrg(db, orgId).insert(schema.sheet_write, { tab: 'Shifts', sheet_id: 'a', kind: 'update', cells: {}, record_key: 'row:a', created_at: new Date() });
		expect(await turnOffSync(db, orgId, 'x')).toBe('Changes are still waiting to go into the workbook.');
		expect((await modeOf()).mode).toBe('synced');
		await db.update(schema.sheet_write).set({ given_up_at: new Date() });
		expect(await turnOffSync(db, orgId, 'x')).toBeNull();
	});

	test('a held write never blocks turning it off: it stays listed for an organizer', async () => {
		await forOrg(db, orgId).insert(schema.sheet_write, { tab: 'Shifts', sheet_id: 'a', kind: 'update', cells: {}, record_key: 'row:a', created_at: new Date(), held_at: new Date() });
		expect(await turnOffSync(db, orgId, 'x')).toBeNull();
		expect((await modeOf()).mode).toBe('mirror');
	});

	test('cannot be moved over', async () => {
		expect(await moveOver(db, orgId, new Date())).toBe(false);
		expect((await modeOf()).mode).toBe('synced');
	});

	test('is read by the minute check, so the 15-minute run does not read it again', async () => {
		await db.update(schema.org).set({ workbook_id: SHEET_ID, last_matched_at: null }).where(eq(schema.org.id, orgId));
		const fetchFn = vi.fn() as unknown as typeof fetch;
		expect(await runAll(db, () => NOW, fetchFn, { token })).toEqual([]);
		expect(fetchFn).not.toHaveBeenCalled();
		expect((await modeOf()).last_matched_at).toBeNull();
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

describe('turning sync on and off, edge cases', () => {
	test('turnOnSync refuses a moved group', async () => {
		await moveOver(db, orgId, new Date());
		expect(await turnOnSync(db, orgId, 'x')).toBe('This is for a group that still uses the workbook.');
		expect((await modeOf()).mode).toBe('moved');
	});

	test('turnOffSync on a mirror group refuses and writes nothing', async () => {
		expect(await turnOffSync(db, orgId, 'x')).toBe('Changes are not being written to the workbook.');
		expect(await forOrg(db, orgId).select(schema.change)).toEqual([]);
	});
});

describe('turning sync on and off in settings', () => {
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
		expect((await lines()).map((l) => l.words)).toContain('Turned on writing changes to the workbook.');

		const off = await outcome(async () => settings.actions.syncoff(await asOperator()));
		expect(off.thrown).toMatchObject({ status: 303 });
		expect((await modeOf()).mode).toBe('mirror');
		expect((await lines()).map((l) => l.words)).toContain('Stopped writing changes to the workbook. The app reads it again.');
	});

	test('only an operator can turn it off', async () => {
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		const r = await outcome(async () => settings.actions.syncoff(await eventFor(db, orgId)));
		expect(r.thrown?.status).toBe(403);
		expect((await modeOf()).mode).toBe('synced');
	});
});
