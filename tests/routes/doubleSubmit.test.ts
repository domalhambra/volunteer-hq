import { and, eq, getTableName } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { makeWorkbook } from '../fixtures/workbook';
import { eventFor, outcome } from '../helpers/event';
import { moveOver } from '../../src/lib/server/app/settings';
import { personToken } from '../../src/lib/server/app/tokens';
import { placePerson } from '../../src/lib/server/app/book';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));

import * as join from '../../src/routes/(public)/join/[slug]/+page.server';
import * as signup from '../../src/routes/(public)/join/[slug]/new/+page.server';
import * as mine from '../../src/routes/(public)/v/[token]/+page.server';
import * as sheets from '../../src/routes/(public)/v/[token]/sheets/+page.server';
import * as more from '../../src/routes/(public)/v/[token]/more/+page.server';
import * as report from '../../src/routes/(public)/v/[token]/report/+page.server';
import * as cant from '../../src/routes/(public)/v/[token]/cant/+page.server';
import * as suggest from '../../src/routes/(public)/v/[token]/suggest/+page.server';

// A7 (2026-12-09): every volunteer POST is safe to receive twice. The second press has no extra effect
// (no row, no history line, no Sheet log write, no doubled count) and lands where the first press did.

type Db = Awaited<ReturnType<typeof testDb>>;
const AVERY = 'email:avery@example.org';
const DEVON = 'email:devon@example.org';
const CASEY = 'email:casey@example.org';
const DANA = 'dana@example.org';
const SLUG = 'made-up-group';
const PLAZA_FRI = 'shift:place:test plaza:2025-12-05:11:00-14:00';
const MARKET_NEXT = 'shift:place:example market:2025-12-11:09:00-12:00';

let db: Db;
let orgId: string;
let devonRun: string;
let averyRun: string;

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2025-12-02T15:00:00Z'));
	vi.spyOn(console, 'error').mockImplementation(() => {});
	db = await testDb();
	held.db = db;
	orgId = await seededGroup(db, makeWorkbook());
	await moveOver(db, orgId, new Date());
	await db.update(schema.org).set({ petition_on: true, slug: SLUG, runner_pool: true, drop_spots: [{ name: 'Campaign office', taker: DANA }] }).where(eq(schema.org.id, orgId));
	const scoped = forOrg(db, orgId);
	await scoped.insert(schema.member, { email: DANA, role: 'organizer', name: 'Dana Organizer' });
	await db.update(schema.person).set({ can_run_sheets: true }).where(eq(schema.person.source_key, CASEY));
	await scoped.insert(schema.handoff, { source_key: 'app:stock', source_row: 0, person_key: CASEY, date: '2025-12-01', what_happened: 'Blank sheets delivered', sheets: 60, runner_key: CASEY });
	devonRun = (await scoped.insert(schema.sheet_run, { kind: 'pickup', person_key: DEVON, runner: null, date: '2025-12-02', where_text: 'after 5 pm', assigned_by: DANA, asked: true }))[0].id;
	averyRun = (await scoped.insert(schema.sheet_run, { kind: 'delivery', person_key: AVERY, runner: 'Casey Placeholder', runner_key: CASEY, date: '2025-12-04', sheets: 40, assigned_by: DANA }))[0].id;
});
afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

const TABLES = [schema.change, schema.booking, schema.person, schema.note, schema.handoff, schema.sheet_run, schema.sheet_ask, schema.sheet_stack, schema.sheet_plan, schema.shift_report, schema.token, schema.sheet_write, schema.sheet_log_open];
/** Every table the actions write, whole: a second press must leave all of it as it was (rows, history, Sheet log queue). */
const snap = async () => {
	const out: Record<string, string> = {};
	for (const t of TABLES) out[getTableName(t)] = JSON.stringify((await db.select().from(t)).map((r) => JSON.stringify(r)).sort());
	return out;
};
/** The names of the tables whose rows differ between two snapshots. */
const differing = (a: Record<string, string>, b: Record<string, string>) => Object.keys(a).filter((k) => a[k] !== b[k]);

type Route = Record<string, (e: never) => unknown>;
type Mod = { actions?: unknown };
/** One press of a form on a page of the route. */
const press = async (mod: Mod, action: string, token: string, path: string, form: Record<string, string | string[]> = {}, params: Record<string, string> = {}) =>
	outcome(async () => (mod.actions as Route)[action]((await eventFor(db, orgId, { params: { token, ...params }, path, form, signedOut: true })) as never));
/** Where the press went. A `note` in the address is a sentence on the page (such as already booked), not a different page. */
const where = (r: { thrown?: unknown; returned?: unknown }) => {
	const t = r.thrown as { status?: number; location?: string } | undefined;
	if (t?.status !== 303) return `no redirect: ${JSON.stringify(r.thrown ?? r.returned)}`;
	const u = new URL(t.location!, 'http://x');
	u.searchParams.delete('note');
	return `${u.pathname}${u.search}`;
};

/** Presses twice. The second press changes nothing, shows no error box and lands on the same page as the first. */
async function twice(go: () => Promise<{ thrown?: unknown; returned?: unknown }>, opts: { sameLocation?: boolean } = {}) {
	const first = await go();
	expect(where(first)).toMatch(/^\//);
	const before = await snap();
	const second = await go();
	expect(where(second)).toMatch(/^\//);
	if (opts.sameLocation !== false) expect(where(second)).toBe(where(first));
	expect(differing(before, await snap())).toEqual([]);
}

const runner = async (action: string, form: Record<string, string>, who = CASEY, query = '?cal=runs') => {
	const token = await personToken(db, orgId, who);
	return press(mine, action, token, `/v/${token}${query}`, form);
};
const book = async (who: string, key: string) => {
	await placePerson(db, orgId, 'America/New_York', { personKey: who, shiftKey: key, source: 'organizer', by: 'x' });
	return (await db.select().from(schema.booking).where(and(eq(schema.booking.person_key, who), eq(schema.booking.shift_key, key))))[0].source_key;
};

describe('the public link actions, pressed twice (A7)', () => {
	test('join: the same person found twice makes one link', async () => {
		await twice(async () => press(join, 'default', '', `/join/${SLUG}`, { who: 'devon@example.org' }, { slug: SLUG }));
	});

	test('sign-up: the same person and spots twice books once', async () => {
		const form = { name: 'Pat Newperson', email: 'pat@example.org', phone: '', shift: [PLAZA_FRI, MARKET_NEXT], has: 'pickup', sheets: '5' };
		await twice(async () => press(signup, 'default', '', `/join/${SLUG}/new`, form, { slug: SLUG }));
		const mineRows = await db.select().from(schema.booking).where(eq(schema.booking.source, 'signup'));
		expect(mineRows.length).toBeGreaterThan(0);
		expect(new Set(mineRows.map((b) => b.shift_key)).size).toBe(mineRows.length);
	});

	test('book: twice is already booked, no second booking', async () => {
		const token = await personToken(db, orgId, DEVON);
		await twice(async () => press(mine, 'book', token, `/v/${token}`, { pick: [PLAZA_FRI], have: '1' }));
	});

	test('sheets: Next on the Sheets step only sends the answer on, writes nothing', async () => {
		const token = await personToken(db, orgId, DEVON);
		await twice(async () => press(mine, 'sheets', token, `/v/${token}`, { step: 'check', pick: [PLAZA_FRI], want: 'need', n: '3', how: 'dropoff', instructions: 'Side gate' }));
	});

	test('take: only builds the tray, writes nothing', async () => {
		const token = await personToken(db, orgId, DEVON);
		await twice(async () => press(mine, 'take', token, `/v/${token}`, { shift: [PLAZA_FRI] }));
	});

	test('usualdays and dismissnotice', async () => {
		const token = await personToken(db, orgId, DEVON);
		await twice(async () => press(mine, 'usualdays', token, `/v/${token}`, { day: ['mon', 'tue'], time: ['evenings'] }), { sameLocation: false });
		await twice(async () => press(mine, 'dismissnotice', token, `/v/${token}`, {}));
	});

	test('confirm', async () => {
		const key = await book(DEVON, PLAZA_FRI);
		const token = await personToken(db, orgId, DEVON);
		await twice(async () => press(mine, 'confirm', token, `/v/${token}`, { booking: key }));
	});

	test('cancel, put me back, and the why note', async () => {
		const key = await book(DEVON, PLAZA_FRI);
		const token = await personToken(db, orgId, DEVON);
		const path = `/v/${token}/cant?booking=${encodeURIComponent(key)}`;
		await twice(async () => press(cant, 'why', token, path, { why: 'Work came up' }));
		await twice(async () => press(cant, 'cancel', token, path));
		await twice(async () => press(cant, 'putback', token, path));
	});

	test('sheets: I already have sheets', async () => {
		const key = await book(DEVON, PLAZA_FRI);
		const token = await personToken(db, orgId, DEVON);
		await twice(async () => press(sheets, 'have', token, `/v/${token}/sheets?booking=${encodeURIComponent(key)}`));
	});

	test('sheets: I need sheets, a pickup and then a drop-off with another count', async () => {
		const key = await book(DEVON, PLAZA_FRI);
		const token = await personToken(db, orgId, DEVON);
		const path = `/v/${token}/sheets?booking=${encodeURIComponent(key)}`;
		await twice(async () => press(sheets, 'need', token, path, { n: '5', how: 'pickup' }));
		await twice(async () => press(sheets, 'need', token, path, { n: '7', how: 'dropoff' }));
	});

	test('I need more sheets: Send twice makes one ask, and a later different answer still changes it', async () => {
		await placePerson(db, orgId, 'America/New_York', { personKey: DEVON, shiftKey: PLAZA_FRI, source: 'organizer', by: 'x', hasSheets: true });
		await forOrg(db, orgId).insert(schema.sheet_run, { kind: 'delivery', person_key: DEVON, runner: 'Rowan Sample', date: '2025-12-02', sheets: 5, done_at: new Date() });
		const key = (await db.select().from(schema.booking).where(and(eq(schema.booking.person_key, DEVON), eq(schema.booking.shift_key, PLAZA_FRI))))[0].source_key;
		const token = await personToken(db, orgId, DEVON);
		const path = `/v/${token}/more?shift=${encodeURIComponent(key)}`;
		const send = (n: string, how = 'pickup', instructions?: string) => press(more, 'send', token, path, { n, how, ...(instructions ? { instructions } : {}) });
		await twice(() => send('5'));
		await twice(() => send('5', 'dropoff', 'Side gate'), { sameLocation: false });
		const asks = await db.select().from(schema.sheet_ask);
		expect(asks).toHaveLength(1);
		expect(asks[0]).toMatchObject({ count: 5, how: 'dropoff', booking_key: key, delivery_instructions: 'Side gate' });
		// A different count is a real change: it updates the same open ask.
		await send('8', 'dropoff', 'Side gate');
		expect((await db.select().from(schema.sheet_ask)).map((a) => a.count)).toEqual([8]);
	});

	test('after-shift report: Send twice, and the places note twice', async () => {
		const key = await book(DEVON, PLAZA_FRI);
		const token = await personToken(db, orgId, DEVON);
		vi.setSystemTime(new Date('2025-12-06T15:00:00Z'));
		const base = `/v/${token}/report?booking=${encodeURIComponent(key)}`;
		await twice(async () => press(report, 'send', token, `${base}&went=yes&sig=34&back=pickup&checked=ok&place=good&step=check`));
		await twice(async () => press(report, 'places', token, base, { places: 'Library steps' }));
	});

	test('suggest a place and time: Send twice adds one Places row', async () => {
		await db.update(schema.org).set({ mode: 'synced', workbook_id: 'wb-double' }).where(eq(schema.org.id, orgId));
		const token = await personToken(db, orgId, DEVON);
		await twice(async () =>
			press(suggest, 'default', token, `/v/${token}/suggest`, {
				name: 'Double Submit Plaza',
				kind: 'location',
				address: '10 Test Way',
				ward: 'Ward 2',
				days: ['Fri'],
				goDate: '2025-12-05',
				from: '10:00 AM',
				to: '1:00 PM',
				note: 'Busy corner'
			})
		);
		const writes = await db.select().from(schema.sheet_write).where(eq(schema.sheet_write.tab, 'Places'));
		expect(writes).toHaveLength(1);
	});
});

describe('the runner and Your sheets actions, pressed twice (A7)', () => {
	test("I'll call them (takerun)", async () => {
		await twice(() => runner('takerun', { run: devonRun }));
	});

	test("I can't do it (cantdo)", async () => {
		await twice(() => runner('cantdo', { run: averyRun }));
	});

	test('when and where', async () => {
		await twice(() => runner('whenwhere', { run: averyRun, when: 'Mon 9 am, at the door' }));
	});

	test('how many sheets I carry', async () => {
		await twice(() => runner('carry', { blank: '20', signed: '3' }));
	});

	test('Done on a run (rundone)', async () => {
		await twice(() => runner('rundone', { run: averyRun, sheets: '40' }));
	});

	test('use sheets from my stock (fromstock)', async () => {
		const key = await book(CASEY, PLAZA_FRI);
		await twice(() => runner('fromstock', { booking: key, sheets: '4' }));
	});

	test('I got them (gotblank)', async () => {
		await twice(() => runner('gotblank', { run: averyRun }, AVERY, ''));
	});

	test("They haven't come (notcome), and They came after all (came)", async () => {
		await db.update(schema.sheet_run).set({ date: '2025-12-02' }).where(eq(schema.sheet_run.id, averyRun));
		await twice(() => runner('notcome', { run: averyRun }, AVERY, ''));
		await twice(() => runner('came', { run: averyRun }, AVERY, ''));
	});
});
