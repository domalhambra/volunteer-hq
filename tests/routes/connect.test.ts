import { eq } from 'drizzle-orm';
import { render } from 'svelte/server';
import connectPage from '../../src/routes/home/connect/+page.svelte';
import problemsPage from '../../src/routes/home/problems/+page.svelte';
import { drainWrites, queueWrite, type Writer } from '../../src/lib/server/sync/outbox';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { EMAILS } from '../../src/lib/schedule/templates';
import { makeWorkbook } from '../fixtures/workbook';
import { makeOrg, testDb } from '../helpers/db';
import { fakeGoogle, failingGoogle, SHEET_ID, token } from '../mirror/google';

const held = vi.hoisted(() => ({
	db: null as unknown,
	fetchFn: null as unknown,
	options: [] as unknown[]
}));

vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));
vi.mock('../../src/lib/server/mirror/run', async (original) => {
	const actual = await original<typeof import('../../src/lib/server/mirror/run')>();
	return {
		...actual,
		runRead: (db: never, orgId: string, now: Date, _fetch: unknown, options: object = {}) => {
			held.options.push(options);
			return actual.runRead(db, orgId, now, held.fetchFn as typeof fetch, { ...options, token });
		}
	};
});

import { actions as connectActions, load as connectLoad } from '../../src/routes/home/connect/+page.server';
import { actions as problemsActions, load as problemsLoad } from '../../src/routes/home/problems/+page.server';
import { load as homeLoad } from '../../src/routes/home/+page.server';

type Db = Awaited<ReturnType<typeof testDb>>;
const KEY = JSON.stringify({ client_email: 'reader@made-up.iam.example.com', private_key: 'x' });
const LINK = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit`;

let db: Db;
let orgId: string;

const getOrg = async () =>
	(await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0];

function event(role: 'organizer' | 'viewer', form?: Record<string, string>, search = '') {
	const body = new FormData();
	for (const [k, v] of Object.entries(form ?? {})) body.set(k, v);
	return {
		locals: {
			member: { id: 'm1', org_id: orgId, email: 'a@example.org', role, sees_private: false },
			org: { id: orgId, name: 'Made-up Group' },
			operator: null
		},
		url: new URL(`http://localhost/home/connect${search}`),
		request: new Request('http://localhost/home/connect', { method: 'POST', body })
	} as never;
}

beforeEach(async () => {
	vi.stubEnv('GOOGLE_SERVICE_ACCOUNT_JSON', KEY);
	vi.spyOn(console, 'log').mockImplementation(() => {});
	vi.spyOn(console, 'error').mockImplementation(() => {});
	db = await testDb();
	held.db = db;
	orgId = await makeOrg(db, 'Made-up Group');
	await db.update(schema.org).set({ time_zone: 'America/New_York' }).where(eq(schema.org.id, orgId));
	held.fetchFn = fakeGoogle(makeWorkbook());
	held.options = [];
});

afterEach(() => {
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
});

async function connected() {
	await connectActions.connect(event('organizer', { link: LINK }));
}

describe('who may use the screens', () => {
	test('a viewer gets 403 on connect, its actions and problems', async () => {
		await expect(Promise.resolve().then(() => connectLoad(event('viewer')))).rejects.toMatchObject({ status: 403 });
		for (const name of ['connect', 'check', 'stop'] as const) {
			await expect(
				Promise.resolve().then(() => connectActions[name](event('viewer', { link: LINK, confirm: 'yes' })))
			).rejects.toMatchObject({ status: 403 });
		}
		await expect(Promise.resolve().then(() => problemsLoad(event('viewer')))).rejects.toMatchObject({ status: 403 });
		expect((await getOrg()).workbook_id).toBeNull();
	});
});

describe('connect', () => {
	test('before connecting, the load gives the address to share', async () => {
		const data = await connectLoad(event('organizer'));
		expect(data).toMatchObject({ connected: false, serviceEmail: 'reader@made-up.iam.example.com' });
	});

	test('a bad link shows the not-found words and saves nothing', async () => {
		const result = await connectActions.connect(event('organizer', { link: 'hello world' }));
		expect(result).toMatchObject({
			status: 400,
			data: { words: 'The app cannot find that workbook. Check the link.' }
		});
		expect((await getOrg()).workbook_id).toBeNull();
		expect(await forOrg(db, orgId).select(schema.import_run)).toHaveLength(0);
	});

	test('a good link saves the id, reads at once and shows the counts', async () => {
		await connectActions.connect(event('organizer', { link: LINK }));
		const group = await getOrg();
		expect(group.workbook_id).toBe(SHEET_ID);
		expect(group.last_matched_at).not.toBeNull();
		const data = (await connectLoad(event('organizer'))) as never as {
			connected: boolean;
			lastMatched: string;
			counts: { tab: string; rowsIn: number; placed: number; problems: number }[];
		};
		expect(data.connected).toBe(true);
		expect(data.lastMatched).toMatch(/^Last matched your workbook at \d{1,2}:\d{2}(am|pm) on /);
		expect(data.counts.map((c) => c.tab)[0]).toBe('People');
		expect(data.counts.find((c) => c.tab === 'People')?.rowsIn).toBeGreaterThan(0);
	});

	test('a link Google cannot open is saved and says why', async () => {
		held.fetchFn = failingGoogle(403, 'x');
		await connectActions.connect(event('organizer', { link: LINK }));
		expect((await getOrg()).workbook_id).toBe(SHEET_ID);
		const data = (await connectLoad(event('organizer'))) as never as { readError: string; lastMatched: string };
		expect(data.readError).toContain('Share it with the address below, as a viewer.');
		expect(data.lastMatched).toBe('The app has not read your workbook yet.');
	});

	test('Check the workbook now runs a read', async () => {
		await connected();
		const before = (await getOrg()).last_matched_at!;
		await new Promise((r) => setTimeout(r, 5));
		await connectActions.check(event('organizer'));
		expect((await getOrg()).last_matched_at!.getTime()).toBeGreaterThan(before.getTime());
		expect(await forOrg(db, orgId).select(schema.import_run)).toHaveLength(2);
	});

	test('Connect and Check the workbook now fetch with the 8-second timeout', async () => {
		await connected();
		await connectActions.check(event('organizer'));
		expect(held.options).toEqual([{ timeoutMs: 8_000 }, { timeoutMs: 8_000 }]);
	});

	test('with no service account key, the form is hidden, connect saves nothing, and the words say so', async () => {
		vi.stubEnv('GOOGLE_SERVICE_ACCOUNT_JSON', '');
		const data = await connectLoad(event('organizer'));
		expect(data).toMatchObject({ connected: false, serviceEmail: null });
		const result = await connectActions.connect(event('organizer', { link: LINK }));
		expect(result).toMatchObject({
			status: 400,
			data: { words: 'The app is not set up to read workbooks yet.' }
		});
		expect((await getOrg()).workbook_id).toBeNull();
		expect(held.options).toEqual([]);
	});

	test('a synced group can check the workbook now, but not connect or stop', async () => {
		await connected();
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		const before = (await getOrg()).last_matched_at!;
		await new Promise((r) => setTimeout(r, 5));
		await expect(connectActions.check(event('organizer'))).resolves.toEqual({ checked: true });
		expect((await getOrg()).last_matched_at!.getTime()).toBeGreaterThan(before.getTime());
		for (const name of ['connect', 'stop'] as const) {
			await expect(
				Promise.resolve().then(() => connectActions[name](event('organizer', { link: LINK, confirm: 'yes' })))
			).rejects.toMatchObject({ status: 403 });
		}
		expect((await getOrg()).workbook_id).toBe(SHEET_ID);
	});

	test('a moved group cannot connect, check or stop', async () => {
		await connected();
		await db.update(schema.org).set({ mode: 'moved' }).where(eq(schema.org.id, orgId));
		for (const name of ['connect', 'check', 'stop'] as const) {
			await expect(
				Promise.resolve().then(() => connectActions[name](event('organizer', { link: LINK, confirm: 'yes' })))
			).rejects.toMatchObject({ status: 403 });
		}
		expect((await getOrg()).workbook_id).toBe(SHEET_ID);
		expect((await forOrg(db, orgId).select(schema.person)).length).toBeGreaterThan(0);
	});
});

describe('stop reading', () => {
	test('?stop=1 asks once, and nothing changes until the confirm button', async () => {
		await connected();
		expect(await connectLoad(event('organizer', undefined, '?stop=1'))).toMatchObject({ stopping: true });
		expect(await connectLoad(event('organizer'))).toMatchObject({ stopping: false });
		await connectActions.stop(event('organizer'));
		expect((await getOrg()).workbook_id).toBe(SHEET_ID);
	});

	test('confirming clears the id, the error and every mirrored row', async () => {
		await connected();
		await db.update(schema.org).set({ last_read_error: 'google-error' }).where(eq(schema.org.id, orgId));
		const scoped = forOrg(db, orgId);
		expect((await scoped.select(schema.import_row)).length).toBeGreaterThan(0);
		await connectActions.stop(event('organizer', { confirm: 'yes' }));
		const group = await getOrg();
		expect(group.workbook_id).toBeNull();
		expect(group.last_read_error).toBeNull();
		expect(group.last_matched_at).toBeNull();
		for (const table of [
			schema.person, schema.place, schema.event, schema.shift, schema.booking,
			schema.availability, schema.priority, schema.sheet_request, schema.handoff,
			schema.signup_answer, schema.import_row, schema.problem, schema.import_run
		]) {
			expect(await scoped.select(table)).toHaveLength(0);
		}
	});

	test('another group keeps its rows', async () => {
		await connected();
		const other = await makeOrg(db, 'Other');
		await forOrg(db, other).insert(schema.problem, { tab: 'People', row_number: 3, kind: 'no-name', column_name: null });
		await connectActions.stop(event('organizer', { confirm: 'yes' }));
		expect(await forOrg(db, other).select(schema.problem)).toHaveLength(1);
	});
});

describe('problems and home', () => {
	test('problems return tab, row, kind and column and nothing else', async () => {
		const wb = makeWorkbook();
		held.fetchFn = fakeGoogle(wb);
		await connected();
		const scoped = forOrg(db, orgId);
		await scoped.insert(schema.problem, { tab: 'Shifts', row_number: 9, kind: 'unknown-person', column_name: 'Volunteer' });
		const data = (await problemsLoad(event('organizer'))) as never as {
			tabs: { tab: string; problems: Record<string, unknown>[] }[];
			workbookUrl: string;
		};
		expect(data.workbookUrl).toBe(`https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit`);
		const shifts = data.tabs.find((t) => t.tab === 'Shifts')!;
		const mine = shifts.problems.find((p) => p.row === 9)!;
		expect(Object.keys(mine).sort()).toEqual(['column', 'kind', 'row', 'words']);
		expect(mine).toMatchObject({ column: 'Volunteer', words: 'This name is not on the People tab.' });
		expect(JSON.stringify(data)).not.toContain('cells');
	});

	test('a write given up or held is listed for an organizer, with no value', async () => {
		await db.update(schema.org).set({ workbook_id: SHEET_ID, mode: 'synced' }).where(eq(schema.org.id, orgId));
		const base = { tab: 'Shifts', kind: 'update' as const, cells: { Volunteer: 'Zelda-Private-Name' }, created_at: new Date() };
		await forOrg(db, orgId).insert(schema.sheet_write, { ...base, sheet_id: 'a', record_key: 'row:a', tries: 5, given_up_at: new Date() });
		await forOrg(db, orgId).insert(schema.sheet_write, { ...base, sheet_id: 'b', record_key: 'row:b', held_at: new Date(), last_error: 'changed', row_number: 12, about: 'Made-up Person at Test Plaza, Friday, December 5, 4 to 6 pm' });
		const data = (await problemsLoad(event('organizer'))) as never as { writes: Record<string, unknown>[] };
		expect(data.writes).toEqual([
			{ id: expect.any(String), tab: 'Shifts', column: null, about: null, words: 'Not written to the workbook' },
			{ id: expect.any(String), tab: 'Shifts', row: 12, column: null, about: 'Made-up Person at Test Plaza, Friday, December 5, 4 to 6 pm', words: 'Row moved: ID beside a different shift' }
		]);
		expect(JSON.stringify(data)).not.toContain('Zelda-Private-Name');
	});

	test('an organizer dismisses a held write from the list; a viewer cannot', async () => {
		await db.update(schema.org).set({ workbook_id: SHEET_ID, mode: 'synced' }).where(eq(schema.org.id, orgId));
		const [w] = await forOrg(db, orgId).insert(schema.sheet_write, { tab: 'Shifts', kind: 'update', cells: { Status: 'Cancelled' }, created_at: new Date(), sheet_id: 'b', record_key: 'row:b', held_at: new Date() });
		await expect(Promise.resolve().then(() => problemsActions.dismiss(event('viewer', { id: w.id })))).rejects.toMatchObject({ status: 403 });
		const withCookies = Object.assign(event('organizer', { id: w.id }), { cookies: { get: () => undefined, set: () => {}, delete: () => {} } });
		await expect(Promise.resolve().then(() => problemsActions.dismiss(withCookies as never))).rejects.toMatchObject({ status: 303 });
		const data = (await problemsLoad(event('organizer'))) as never as { writes: unknown[] };
		expect(data.writes).toEqual([]);
	});

	test('problems with no workbook return no tabs, no link, and not connected', async () => {
		const data = await problemsLoad(event('organizer'));
		expect(data).toMatchObject({ connected: false, tabs: [], workbookUrl: null });
	});

	test('an organizer accepts People as-is on /home/problems (even after an intervening read error), lifting the hold on the next read', async () => {
		const rawWb = makeWorkbook();
		const baseWb = {
			...rawWb,
			People: rawWb.People.map((row, i) => [...row, i === 0 ? 'ID' : `p-${i}`])
		};
		held.fetchFn = fakeGoogle(baseWb);
		await connected();
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));

		// Sort Name descending across rows 1..4 while keeping other columns tied to their IDs.
		const rotatedWb = structuredClone(baseWb);
		const p = rotatedWb.People;
		const names = [p[1][0], p[2][0], p[3][0], p[4][0]];
		p[1][0] = names[3];
		p[2][0] = names[2];
		p[3][0] = names[1];
		p[4][0] = names[0];
		held.fetchFn = fakeGoogle(rotatedWb);
		await connectActions.check(event('organizer'));
		expect((await getOrg()).last_read_error).toContain('people-sorted');

		// Queue an outbox write and trigger an intervening Google error.
		await queueWrite(db, orgId, { tab: 'Shifts', sheetId: 'shift-1', kind: 'update', cells: { Status: 'Tentative' }, recordKey: 'row:shift-1' });
		held.fetchFn = failingGoogle(500, 'temporary glitch');
		await connectActions.check(event('organizer'));
		expect((await getOrg()).last_read_error).not.toContain('people-sorted');

		// /home/problems still surfaces the People sort hold.
		const probBefore = (await problemsLoad(event('organizer'))) as never as { peopleSortHeld: boolean; peopleSortAccepted: boolean };
		expect(probBefore.peopleSortHeld).toBe(true);
		expect(probBefore.peopleSortAccepted).toBe(false);
		const htmlBefore = render(problemsPage as never, { props: { data: probBefore, form: null } as never }).body;
		expect(htmlBefore).toContain('?/acceptPeople');
		expect(htmlBefore).toContain('this may be a one-column sort, or several values moved or pasted at once');
		expect(htmlBefore).toContain('If it was a sort, undo it');
		expect(htmlBefore).toContain('Otherwise, ask Dom to release the hold');
		expect(htmlBefore).toContain('Only Dom releases this hold, after checking the workbook.');
		for (let i = 1; i < p.length; i++) {
			expect(htmlBefore).not.toContain(String(p[i][0] ?? ''));
		}

		// A viewer gets 403.
		await expect(Promise.resolve().then(() => problemsActions.acceptPeople(event('viewer')))).rejects.toMatchObject({ status: 403 });

		// Organizer confirms keeping People as-is; outbox remains held until next read stores the rows.
		const withCookies = Object.assign(event('organizer'), { cookies: { get: () => undefined, set: () => {}, delete: () => {} } });
		await expect(Promise.resolve().then(() => problemsActions.acceptPeople(withCookies as never))).rejects.toMatchObject({ status: 303 });
		expect((await getOrg()).people_sort_accepted_at).not.toBeNull();
		const written: string[] = [];
		const writer: Writer = {
			writeRow: async (_w, tab, row) => (written.push(`${tab}:${row}`), { ok: true }) as never,
			appendRow: async () => ({ ok: true }) as never
		};
		expect(await drainWrites(db, orgId, new Date(), writer)).toEqual({ written: 0, failed: 0 });

		// Next read with rotatedWb accepts it as the new baseline, clears the flag, and outbox drains.
		held.fetchFn = fakeGoogle(rotatedWb);
		await connectActions.check(event('organizer'));
		const orgAfter = await getOrg();
		expect(orgAfter.last_read_error).toBeNull();
		expect(orgAfter.people_sort_accepted_at).toBeNull();
		const probAfter = (await problemsLoad(event('organizer'))) as never as { peopleSortHeld: boolean };
		expect(probAfter.peopleSortHeld).toBe(false);
		expect(await drainWrites(db, orgId, new Date(), writer)).toEqual({ written: 1, failed: 0 });
		expect(written).toHaveLength(1);
	});

	test('an organizer accepts Shifts and Sheet log as-is on /home/problems, lifting each hold on the next read', async () => {
		const rawWb = makeWorkbook();
		const baseWb = {
			...rawWb,
			People: rawWb.People.map((row, i) => [...row, i === 0 ? 'ID' : `p-${i}`]),
			Shifts: rawWb.Shifts.map((row, i) => [...row, i === 0 ? 'ID' : `sh-${i}`])
		};
		held.fetchFn = fakeGoogle(baseWb);
		await connected();
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));

		// Sort Shifts Volunteer descending across rows 1..5 while ID and other columns stay in place.
		const shiftsSortedWb = structuredClone(baseWb);
		const s = shiftsSortedWb.Shifts;
		const vCol = s[0].indexOf('Volunteer');
		const vols = [s[1][vCol], s[2][vCol], s[3][vCol], s[4][vCol], s[5][vCol]].sort().reverse();
		for (let i = 0; i < vols.length; i++) s[i + 1][vCol] = vols[i];
		held.fetchFn = fakeGoogle(shiftsSortedWb);
		await connectActions.check(event('organizer'));
		expect((await getOrg()).last_read_error).toContain('shifts-sorted');

		const probShifts = (await problemsLoad(event('organizer'))) as never as { shiftsSortHeld: boolean; shiftsSortAccepted: boolean };
		expect(probShifts.shiftsSortHeld).toBe(true);
		expect(probShifts.shiftsSortAccepted).toBe(false);
		const shiftsHtml = render(problemsPage as never, { props: { data: probShifts, form: null } as never }).body;
		expect(shiftsHtml).toContain('?/acceptShifts');
		expect(shiftsHtml).toContain('Only Dom releases this hold, after checking the workbook.');
		await expect(Promise.resolve().then(() => problemsActions.acceptShifts(event('viewer')))).rejects.toMatchObject({ status: 403 });

		const withCookies = Object.assign(event('organizer'), { cookies: { get: () => undefined, set: () => {}, delete: () => {} } });
		await expect(Promise.resolve().then(() => problemsActions.acceptShifts(withCookies as never))).rejects.toMatchObject({ status: 303 });
		expect((await getOrg()).shifts_sort_accepted_at).not.toBeNull();

		held.fetchFn = fakeGoogle(shiftsSortedWb);
		await connectActions.check(event('organizer'));
		expect((await getOrg()).last_read_error).toBeNull();
		expect((await getOrg()).shifts_sort_accepted_at).toBeNull();

		// Sort Sheet log Circulator descending across rows 1..4 while IDs stay in place.
		const logSortedWb = structuredClone(shiftsSortedWb) as Record<string, (string | number | boolean | null)[][]>;
		const sl = logSortedWb['Sheet log'];
		const cCol = sl[0].indexOf('Circulator');
		const circs = [sl[1][cCol], sl[2][cCol], sl[3][cCol], sl[4][cCol]].sort().reverse();
		for (let i = 0; i < circs.length; i++) sl[i + 1][cCol] = circs[i];
		held.fetchFn = fakeGoogle(logSortedWb);
		await connectActions.check(event('organizer'));
		expect((await getOrg()).last_read_error).toContain('sheet-log-sorted');

		const probLog = (await problemsLoad(event('organizer'))) as never as { sheetLogSortHeld: boolean; sheetLogSortAccepted: boolean };
		expect(probLog.sheetLogSortHeld).toBe(true);
		expect(probLog.sheetLogSortAccepted).toBe(false);
		const logHtml = render(problemsPage as never, { props: { data: probLog, form: null } as never }).body;
		expect(logHtml).toContain('?/acceptSheetLog');
		expect(logHtml).toContain('Only Dom releases this hold, after checking the workbook.');
		await expect(Promise.resolve().then(() => problemsActions.acceptSheetLog(event('viewer')))).rejects.toMatchObject({ status: 403 });

		await expect(Promise.resolve().then(() => problemsActions.acceptSheetLog(withCookies as never))).rejects.toMatchObject({ status: 303 });
		expect((await getOrg()).sheet_log_sort_accepted_at).not.toBeNull();

		held.fetchFn = fakeGoogle(logSortedWb);
		await connectActions.check(event('organizer'));
		expect((await getOrg()).last_read_error).toBeNull();
		expect((await getOrg()).sheet_log_sort_accepted_at).toBeNull();
	});

	test('home shows the address to share with when the workbook is not shared', async () => {
		held.fetchFn = failingGoogle(403, 'x');
		await connected();
		const [org] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
		const data = await homeLoad({ locals: { member: { role: 'organizer' }, org } } as never);
		expect(data).toMatchObject({
			readError: 'The app cannot open the workbook. Share it with the address below, as a viewer.',
			shareAddress: 'reader@made-up.iam.example.com'
		});
	});

	test('home gives a viewer the name and the last-matched line only', async () => {
		const org = { id: orgId, name: 'Made-up Group', time_zone: 'America/New_York', last_matched_at: new Date('2025-12-03T19:05:00Z'), last_read_error: 'timeout', workbook_id: SHEET_ID };
		const e = { locals: { member: { role: 'viewer' }, org } } as never;
		const data = await homeLoad(e);
		expect(data).toEqual({
			orgName: 'Made-up Group',
			role: 'viewer',
			lastMatched: 'Last matched your workbook at 2:05pm on Wednesday, December 3'
		});
	});

	test('home gives an organizer the read error, the count and the connect link state', async () => {
		await connected();
		await forOrg(db, orgId).insert(schema.problem, { tab: 'Shifts', row_number: 9, kind: 'no-name', column_name: null });
		await forOrg(db, orgId).insert(schema.problem, { tab: 'Shifts', row_number: 9, kind: 'no-date', column_name: 'Date' });
		await db.update(schema.org).set({ last_read_error: 'timeout' }).where(eq(schema.org.id, orgId));
		const [org] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
		const data = await homeLoad({ locals: { member: { role: 'organizer' }, org } } as never);
		expect(data).toMatchObject({
			role: 'organizer',
			connected: true,
			readError: 'Google did not answer. The app will try again in a few minutes.'
		});
		expect((data as { toFix: number }).toFix).toBe(3); // 1 missing People ID column + 1 missing Shifts ID column + 1 inserted Shifts problem
	});
});

describe('the connect page keeps one primary action in each state', () => {
	const draw = async (search = '') =>
		render(connectPage as never, { props: { data: await connectLoad(event('organizer', undefined, search)), form: null } as never }).body.replace(/<!--[^>]*-->/g, '');
	const keys = (body: string, cls: string) => (body.match(new RegExp(`class="key ${cls}"`, 'g')) ?? []).length;

	test('before connecting: Connect is the primary', async () => {
		const body = await draw();
		expect(keys(body, 'key-primary')).toBe(1);
		expect(body).toContain('key-primary">Connect</button>');
	});

	test('connected: Check the workbook now is the primary', async () => {
		await connected();
		const body = await draw();
		expect(keys(body, 'key-primary')).toBe(1);
		expect(body).toContain('key-primary">Check the workbook now</button>');
	});

	test('asking to stop: Yes, stop reading is the only primary', async () => {
		await connected();
		const body = await draw('?stop=1');
		expect(keys(body, 'key-primary')).toBe(1);
		expect(body).toContain('>Yes, stop reading</button>');
		expect(body).toContain('key-action">Check the workbook now</button>');
	});
});


describe('the Email templates line', () => {
	const addRows = async (keys: string[], red: string[]) => {
		for (const [i, key] of keys.entries()) {
			await forOrg(db, orgId).insert(schema.email_template, {
				source_key: key, source_row: i + 2, sheet_id: null,
				subject: 'A made-up subject', body: 'A made-up body.',
				tone: red.includes(key) ? 'red' : 'green', check: red.includes(key) ? 'unknown' : 'ok'
			});
		}
	};
	const keys = Object.keys(EMAILS);
	const draw = async () =>
		render(connectPage as never, { props: { data: await connectLoad(event('organizer')), form: null } as never }).body.replace(/<!--[^>]*-->/g, '');

	test('every row with one red: the count says one needs a look and links to Problems', async () => {
		await connected();
		await db.delete(schema.email_template);
		await addRows(keys, [keys[0]]);
		const data = (await connectLoad(event('organizer'))) as never as { emailTemplates: { read: number; needLook: number } };
		expect(data.emailTemplates).toEqual({ read: keys.length, needLook: 1 });
		const body = await draw();
		expect(body.replace(/<[^>]*>/g, '')).toContain(`Email templates: ${keys.length} emails read, 1 needs a look.`);
		expect(body).toContain('href="/home/problems"');
	});

	test('a key with no row counts as needing a look while any row exists', async () => {
		await connected();
		await db.delete(schema.email_template);
		await addRows(keys.filter((k) => k !== 'booked'), []);
		const data = (await connectLoad(event('organizer'))) as never as { emailTemplates: { read: number; needLook: number } };
		expect(data.emailTemplates).toEqual({ read: keys.length - 1, needLook: 1 });
	});

	test('the optional emails the workbook deleted (Sheets question, The week) do not count as needing a look', async () => {
		await connected();
		await db.delete(schema.email_template);
		await addRows(keys.filter((k) => k !== 'sheets' && k !== 'week'), []);
		const data = (await connectLoad(event('organizer'))) as never as { emailTemplates: { read: number; needLook: number } };
		expect(data.emailTemplates).toEqual({ read: keys.length - 2, needLook: 0 });
	});

	test('all ready when nothing needs a look', async () => {
		await connected();
		await db.delete(schema.email_template);
		await addRows(keys, []);
		expect(await draw()).toContain(`Email templates: ${keys.length} emails read, all ready.`);
		expect(keys).toHaveLength(11); // booked-scheduled and generic-link added 2026-12-10; lost-link removed 2026-12-11
	});

	test('no rows at all: the app uses its own words', async () => {
		await connected();
		await db.delete(schema.email_template);
		const data = (await connectLoad(event('organizer'))) as never as { emailTemplates: { read: number; needLook: number } };
		expect(data.emailTemplates).toEqual({ read: 0, needLook: 0 });
		expect(await draw()).toContain('No Email templates tab. The app uses its own words.');
	});
});
