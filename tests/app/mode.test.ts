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

const held = vi.hoisted(() => ({ db: null as unknown, blobs: new Map<string, string>() }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));
vi.mock('@netlify/blobs', () => ({
	getStore: () => ({
		get: async (k: string) => held.blobs.get(k) ?? null,
		set: async (k: string, v: string) => {
			held.blobs.set(k, v);
		},
		delete: async (k: string) => {
			held.blobs.delete(k);
		}
	})
}));

import * as settings from '../../src/routes/(app)/settings/+page.server';
import * as mine from '../../src/routes/(public)/v/[token]/+page.server';
import * as join from '../../src/routes/(public)/join/[slug]/+page.server';
import { moveBack, moveOver, turnOffSync, turnOnSync } from '../../src/lib/server/app/settings';
import { markAssigned, plansFor, saveSheetPlan } from '../../src/lib/server/app/sheetPlan';
import { queueSheetLog } from '../../src/lib/server/sync/sheetLog';
import { lastAppValue, writeProblems, type Writer } from '../../src/lib/server/sync/outbox';
import { HOLDS_SPOT } from '../../src/lib/server/db/schema';
import * as people from '../../src/routes/(app)/people/+page.server';
import * as person from '../../src/routes/(app)/people/[key]/+page.server';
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
	held.blobs.clear();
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

	test('a volunteer page: no "I will be there", and book-first: spots whatever the Onboarding form says', async () => {
		await db.update(schema.org).set({ setup_form_url: 'https://forms.example.org/setup' }).where(eq(schema.org.id, orgId));
		await db.update(schema.person).set({ setup_on_file: true }).where(eq(schema.person.source_key, BLAKE));
		const load = async (key: string) => {
			const t = await personToken(db, orgId, key);
			return (await mine.load(await eventFor(db, orgId, { params: { token: t }, path: `/v/${t}` }))) as { mine: { canConfirm: boolean }[]; days: { state: string }[]; none: boolean };
		};
		const blake = await load(BLAKE);
		expect(blake.mine.every((m) => !m.canConfirm)).toBe(true);
		expect(blake).not.toHaveProperty('setupNeeded');
		const devon = await load('email:devon@example.org');
		expect(devon).not.toHaveProperty('setupNeeded');
		expect(devon.days.some((d) => d.state === 'open')).toBe(blake.days.some((d) => d.state === 'open'));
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
		const edit = await outcome(async () => person.actions.edit(await eventFor(db, orgId, { params: { key: BLAKE }, form: { name: 'X' } })));
		expect(edit.thrown).toMatchObject({ status: 403, body: { message: 'Change this in the workbook.' } });
		// A logged call is the app's own record, which no read erases: it saves (decisions, 2026-12-07).
		const call = await outcome(async () => people.actions.contact(await eventFor(db, orgId, { form: { person: BLAKE, kind: 'talked' } })));
		expect(call.thrown).toMatchObject({ status: 303 });
		const slug = (await modeOf()).slug!;
		// The sign-up link only finds a person (spec 5): no spots, and no sign-up form of the app's own.
		// With no Onboarding form address, a synced group offers no sign-up link at all, never `/join/<slug>/new` (decisions, 2026-12-11).
		expect(await join.load(await eventFor(db, orgId, { params: { slug }, path: `/join/${slug}` }))).toEqual({
			group: expect.any(String),
			slug,
			setupUrl: null,
			petition: false,
			contact: expect.any(Object)
		});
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
		expect(held.blobs.has('groups')).toBe(false);
	});

	test('turnOffSync on a mirror group refuses and writes nothing', async () => {
		expect(await turnOffSync(db, orgId, 'x')).toBe('Changes are not being written to the workbook.');
		expect(await forOrg(db, orgId).select(schema.change)).toEqual([]);
	});

	test('turnOnSync refreshes the synced-groups list when turning on and when already synced', async () => {
		expect(await turnOnSync(db, orgId, 'organizer@example.org')).toBeNull();
		expect(JSON.parse(held.blobs.get('groups') ?? 'null')).toEqual([{ orgId, workbookId: 'made-up-sheet' }]);

		// Simulate an empty Blobs store after a database restore while the group is already synced.
		held.blobs.clear();
		expect(await turnOnSync(db, orgId, 'organizer@example.org')).toBe('Changes are already written to the workbook.');
		expect(JSON.parse(held.blobs.get('groups') ?? 'null')).toEqual([{ orgId, workbookId: 'made-up-sheet' }]);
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

describe('mode changes keep every record (5.7, W13)', () => {
	const SPOT = 'Office front desk';
	const landed: Writer = { writeRow: async () => ({ ok: true }), appendRow: async () => ({ ok: true }) } as never;
	const blakeBooking = async () =>
		(await forOrg(db, orgId).select(schema.booking, eq(schema.booking.person_key, BLAKE))).find((b) => HOLDS_SPOT.includes(b.state))!.source_key;
	const stacks = () => forOrg(db, orgId).select(schema.sheet_stack);
	const writes = () => forOrg(db, orgId).select(schema.sheet_write);
	const pickup = { has: 'pickup' as const, sheets: 8, deliverTo: null, wantBy: null, pickupAt: SPOT };

	test('sync off keeps plans and reports, read only, and writes nothing', async () => {
		await db.update(schema.org).set({ drop_spots: [{ name: SPOT, taker: null }] }).where(eq(schema.org.id, orgId));
		expect(await turnOnSync(db, orgId, 'o')).toBeNull();
		const booking = await blakeBooking();
		expect((await saveSheetPlan(db, orgId, 'o', [booking], pickup, { writer: landed })).ok).toBe(true);
		expect((await markAssigned(db, orgId, 'o', booking, { kind: 'spot', who: SPOT, day: '2025-12-10' }, { writer: landed })).ok).toBe(true);
		const [stack] = await stacks();
		// The stack linked Blake's own open row, and its write landed.
		expect(stack.sheet_log_id).toBe('S0004');
		const [b] = await forOrg(db, orgId).select(schema.booking, eq(schema.booking.source_key, booking));
		await forOrg(db, orgId).insert(schema.shift_report, { booking_key: booking, person_key: BLAKE, shift_key: b.shift_key, went: 'yes', signatures: 12, answered_by: `volunteer:${BLAKE}` });
		await forOrg(db, orgId).insert(schema.sheet_write, { tab: 'Sheet log', sheet_id: 'S0004', kind: 'update', cells: { Sheets: '9' }, record_key: `stack:${stack.id}`, created_at: new Date(), given_up_at: new Date(), last_error: 'formula' });
		const plans = await plansFor(db, orgId, BLAKE);
		const before = (await writes()).length;

		expect(await turnOffSync(db, orgId, 'o')).toBeNull();
		expect((await modeOf()).mode).toBe('mirror');
		expect(await plansFor(db, orgId, BLAKE)).toEqual(plans);
		expect(await forOrg(db, orgId).select(schema.shift_report)).toHaveLength(1);
		// The link is kept, unused.
		expect((await stacks()).map((s) => [s.id, s.sheet_log_id, s.unlinked_at])).toEqual([[stack.id, 'S0004', null]]);
		// The given-up write stays on Problems.
		expect((await writeProblems(db, orgId)).map((p) => p.kind)).toEqual(['not-written']);
		// Read only: every change is refused, and nothing new is queued.
		expect(await saveSheetPlan(db, orgId, 'o', [booking], { ...pickup, sheets: 20 }, { writer: landed })).toEqual({ ok: false, why: 'Change it in the workbook.' });
		expect((await markAssigned(db, orgId, 'o', booking, { kind: 'spot', who: SPOT, day: '2025-12-11' }, { writer: landed })).ok).toBe(false);
		expect(await queueSheetLog(db, orgId, stack.id, { 'Collection scheduled': '2025-12-11' })).toMatchObject({ queued: [], skipped: [{ why: 'not-synced' }] });
		expect(await writes()).toHaveLength(before);
		expect(await plansFor(db, orgId, BLAKE)).toEqual(plans);
	});

	test('the move folds an undelivered Sheet log request into the person\'s stack', async () => {
		expect(await moveOver(db, orgId, NOW)).toBe(true);
		// Blake's S0004 waits to go out; Avery's and Casey's rows are out or back.
		expect((await stacks()).map((s) => [s.person_key, s.sheet_log_id, s.sheets])).toEqual([[BLAKE, 'S0004', 8]]);
		const booking = await blakeBooking();
		expect((await saveSheetPlan(db, orgId, 'o', [booking], pickup)).ok).toBe(true);
		const [stack] = await stacks();
		expect(await stacks()).toHaveLength(1);
		expect((await plansFor(db, orgId, BLAKE)).map((p) => p.stack_id)).toEqual([stack.id]);
		// The request read from the Sheet log is the one on the waiting list: no second, app-made one.
		const requests = await forOrg(db, orgId).select(schema.sheet_request, eq(schema.sheet_request.person_key, BLAKE));
		expect(requests.map((r) => r.source_key)).toEqual(['sheetlog:S0004']);
		// A second move (after a move back) folds nothing twice.
		await db.update(schema.org).set({ mode: 'mirror' }).where(eq(schema.org.id, orgId));
		expect(await moveOver(db, orgId, NOW)).toBe(true);
		expect(await stacks()).toHaveLength(1);
	});

	/** Devon's Sheet log row with no ID, waiting to go out. */
	const idless = () =>
		forOrg(db, orgId).insert(schema.sheet_request, { source_key: 'sheetlog:row:9', source_row: 9, sheet_id: null, person_key: 'email:devon@example.org', sheets_needed: 3, delivered: false });

	test('a Sheet log row with no ID is folded once, even on a second move', async () => {
		await idless();
		expect(await moveOver(db, orgId, NOW)).toBe(true);
		const folded = () => stacks().then((all) => all.map((s) => [s.person_key, s.sheet_log_id]).sort());
		expect(await folded()).toEqual([[BLAKE, 'S0004'], ['email:devon@example.org', null]]);
		await db.update(schema.org).set({ mode: 'mirror' }).where(eq(schema.org.id, orgId));
		expect(await moveOver(db, orgId, new Date(NOW.getTime() + 60_000))).toBe(true);
		expect(await folded()).toEqual([[BLAKE, 'S0004'], ['email:devon@example.org', null]]);
	});

	test('moving back removes the stacks the move folded that no plan joined', async () => {
		await idless();
		// A stack from before the move (an earlier synced spell) stays.
		const [earlier] = await forOrg(db, orgId).insert(schema.sheet_stack, { person_key: 'email:avery@example.org', sheets: 4, opened_at: new Date(NOW.getTime() - 86_400_000) });
		expect(await moveOver(db, orgId, NOW)).toBe(true);
		expect(await stacks()).toHaveLength(3);
		expect(await moveBack(db, orgId)).toBe(true);
		expect((await stacks()).map((s) => s.id)).toEqual([earlier.id]);
		// The next move folds them once again.
		expect(await moveOver(db, orgId, NOW)).toBe(true);
		expect(await stacks()).toHaveLength(3);
	});

	test('turning sync on again: a cell the app wrote before is not the app\'s', async () => {
		const at = (m: number) => new Date(NOW.getTime() + m * 60_000);
		expect(await turnOnSync(db, orgId, 'o', at(0))).toBeNull();
		const [stack] = await forOrg(db, orgId).insert(schema.sheet_stack, { person_key: BLAKE, sheet_log_id: 'S0004', sheets: 8, opened_at: at(0) });
		const wrote = (m: number, who: string) =>
			forOrg(db, orgId).insert(schema.sheet_write, { tab: 'Sheet log', sheet_id: 'S0004', kind: 'update', cells: { 'Who delivers': who }, record_key: `stack:${stack.id}`, created_at: at(m), written_at: at(m) });
		await wrote(1, 'Alex Sample');
		expect(await lastAppValue(db, orgId, 'Sheet log', 'S0004', 'Who delivers')).toBe('Alex Sample');

		expect(await turnOffSync(db, orgId, 'o')).toBeNull();
		expect(await turnOnSync(db, orgId, 'o', at(10))).toBeNull();
		expect((await modeOf()).sync_since).toEqual(at(10));
		expect(await lastAppValue(db, orgId, 'Sheet log', 'S0004', 'Who delivers')).toBeNull();
		// Typed by hand as far as the app knows: it is not written over.
		expect(await queueSheetLog(db, orgId, stack.id, { 'Who delivers': 'Morgan Fixture' })).toMatchObject({
			queued: [],
			skipped: [{ header: 'Who delivers', why: 'typed-by-hand' }]
		});
		// Until a new write lands.
		await wrote(11, 'Alex Sample');
		expect(await lastAppValue(db, orgId, 'Sheet log', 'S0004', 'Who delivers')).toBe('Alex Sample');
		expect((await queueSheetLog(db, orgId, stack.id, { 'Who delivers': 'Morgan Fixture' })).queued).toEqual(['Who delivers']);
	});
});
