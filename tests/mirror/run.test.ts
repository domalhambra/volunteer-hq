import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, test, vi } from 'vitest';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { runAll, runRead } from '../../src/lib/server/mirror/run';
import { stopReading } from '../../src/lib/server/mirror/stop';
import { TABS } from '../../src/lib/workbook/shape';
import { problemList, rowsToFix } from '../../src/lib/server/mirror/screens';
import { problemWords } from '../../src/lib/words';
import { makeWorkbook, withExtraColumn, withoutTab, withPlaces, withRenamedHeader, withRetiredTabs } from '../fixtures/workbook';
import { makeOrg, testDb } from '../helpers/db';
import { sheetsHolding } from '../helpers/fakeSheets';
import { syncedCompute, syncedWorkbook } from '../helpers/syncedWorkbook';
import { cellValues, failingGoogle, fakeGoogle, SHEET_ID, token } from './google';

const NOW = new Date('2025-12-07T12:00:00Z');
const LATER = new Date('2025-12-07T12:05:00Z');
const options = { token };

afterEach(() => vi.restoreAllMocks());

async function linkedOrg(name = 'Group', mode: 'mirror' | 'moved' | 'synced' = 'mirror') {
	const db = await testDb();
	const orgId = await makeOrg(db, name);
	await db.update(schema.org).set({ workbook_id: SHEET_ID, mode }).where(eq(schema.org.id, orgId));
	return { db, orgId };
}

const getOrg = async (db: Awaited<ReturnType<typeof testDb>>, id: string) =>
	(await db.select().from(schema.org).where(eq(schema.org.id, id)))[0];

describe('runRead', () => {
	test('a good run stores the read and sets last matched', async () => {
		const { db, orgId } = await linkedOrg();
		vi.spyOn(console, 'log').mockImplementation(() => {});
		const result = await runRead(db, orgId, NOW, fakeGoogle(makeWorkbook()), options);
		expect(result).toEqual({ ok: true });
		const group = await getOrg(db, orgId);
		expect(group.last_matched_at).toEqual(NOW);
		expect(group.last_read_error).toBeNull();
		const scoped = forOrg(db, orgId);
		expect((await scoped.select(schema.person)).length).toBeGreaterThan(0);
		const runs = await scoped.select(schema.import_run);
		expect(runs.map((r) => r.ok)).toEqual([true]);
	});

	test('a failed run keeps the last good rows and last matched, and records why', async () => {
		const { db, orgId } = await linkedOrg();
		vi.spyOn(console, 'log').mockImplementation(() => {});
		vi.spyOn(console, 'error').mockImplementation(() => {});
		await runRead(db, orgId, NOW, fakeGoogle(makeWorkbook()), options);
		const scoped = forOrg(db, orgId);
		const before = {
			people: await scoped.select(schema.person),
			importRows: await scoped.select(schema.import_row),
			problems: await scoped.select(schema.problem)
		};
		expect(before.importRows.length).toBeGreaterThan(0);

		for (const [status, kind] of [
			[403, 'not-shared'],
			[404, 'not-found'],
			[500, 'google-error']
		] as const) {
			const result = await runRead(db, orgId, LATER, failingGoogle(status, 'x'), options);
			expect(result).toEqual({ ok: false, kind, detail: undefined });
			const group = await getOrg(db, orgId);
			expect(group.last_matched_at).toEqual(NOW);
			expect(group.last_read_error).toBe(kind);
		}
		expect(await scoped.select(schema.person)).toEqual(before.people);
		expect(await scoped.select(schema.import_row)).toEqual(before.importRows);
		expect(await scoped.select(schema.problem)).toEqual(before.problems);
		const runs = await scoped.select(schema.import_run);
		expect(runs.map((r) => [r.ok, r.error_kind]).sort()).toEqual(
			[
				[false, 'google-error'],
				[false, 'not-found'],
				[false, 'not-shared'],
				[true, null]
			].sort()
		);

		// The next good read clears the error.
		await runRead(db, orgId, LATER, fakeGoogle(makeWorkbook()), options);
		const group = await getOrg(db, orgId);
		expect(group.last_read_error).toBeNull();
		expect(group.last_matched_at).toEqual(LATER);
	});

	test('a missing key records not-configured and changes nothing else', async () => {
		const { db, orgId } = await linkedOrg();
		vi.spyOn(console, 'error').mockImplementation(() => {});
		vi.stubEnv('GOOGLE_SERVICE_ACCOUNT_JSON', '');
		const result = await runRead(db, orgId, NOW, fakeGoogle(makeWorkbook()));
		vi.unstubAllEnvs();
		expect(result.kind).toBe('not-configured');
		expect((await getOrg(db, orgId)).last_read_error).toBe('not-configured');
	});

	test('a renamed tab is recorded by name and the last good rows stay', async () => {
		const { db, orgId } = await linkedOrg();
		vi.spyOn(console, 'log').mockImplementation(() => {});
		vi.spyOn(console, 'error').mockImplementation(() => {});
		await runRead(db, orgId, NOW, fakeGoogle(makeWorkbook()), options);
		const scoped = forOrg(db, orgId);
		const people = await scoped.select(schema.person);

		const tab = await runRead(db, orgId, LATER, fakeGoogle(withoutTab(makeWorkbook(), 'Shifts')), options);
		expect(tab).toEqual({ ok: false, kind: 'missing-tab', detail: 'Shifts' });
		expect((await getOrg(db, orgId)).last_read_error).toBe('missing-tab: Shifts');

		const header = TABS.events.headers[1];
		const renamed = withRenamedHeader(makeWorkbook(), 'Events', header, 'Renamed');
		const result = await runRead(db, orgId, LATER, fakeGoogle(renamed), options);
		expect(result).toEqual({ ok: false, kind: 'missing-header', detail: `Events, ${header}` });
		expect((await getOrg(db, orgId)).last_read_error).toBe(`missing-header: Events, ${header}`);

		expect(await scoped.select(schema.person)).toEqual(people);
		expect((await getOrg(db, orgId)).last_matched_at).toEqual(NOW);
		const runs = await scoped.select(schema.import_run);
		expect(runs).toHaveLength(3);
		expect((await scoped.select(schema.import_row)).length).toBeGreaterThan(0);
	});

	test('a failed run prunes failed runs older than 7 days and never a good run', async () => {
		const { db, orgId } = await linkedOrg();
		vi.spyOn(console, 'log').mockImplementation(() => {});
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const daysBefore = (days: number) => new Date(NOW.getTime() - days * 86_400_000);
		await runRead(db, orgId, daysBefore(9), fakeGoogle(makeWorkbook()), options);
		const scoped = forOrg(db, orgId);
		const importRows = await scoped.select(schema.import_row);
		expect(importRows.length).toBeGreaterThan(0);
		for (const days of [8, 1]) {
			await scoped.insert(schema.import_run, {
				started_at: daysBefore(days),
				finished_at: daysBefore(days),
				ok: false,
				error_kind: 'google-error',
				counts: null
			});
		}

		await runRead(db, orgId, NOW, failingGoogle(500, 'x'), options);

		const runs = await scoped.select(schema.import_run);
		expect(runs.map((r) => [r.ok, r.started_at.getTime()]).sort()).toEqual(
			[
				[true, daysBefore(9).getTime()],
				[false, daysBefore(1).getTime()],
				[false, NOW.getTime()]
			].sort()
		);
		expect(await scoped.select(schema.import_row)).toEqual(importRows);
	});

	test('a date no date can be made from is listed and the read still stores', async () => {
		const { db, orgId } = await linkedOrg();
		vi.spyOn(console, 'log').mockImplementation(() => {});
		const wb = makeWorkbook();
		const shifts = wb['Shifts'].map((r) => r.slice());
		shifts[1][0] = 3000000;
		shifts[2][0] = 2025550123;
		const people = wb['People'].map((r) => r.slice());
		people[1][TABS.people.headers.indexOf('Last contact')] = 3000000;
		const result = await runRead(db, orgId, NOW, fakeGoogle({ ...wb, Shifts: shifts, People: people }), options);
		expect(result).toEqual({ ok: true });
		const problems = await forOrg(db, orgId).select(schema.problem);
		expect(
			problems
				.filter((p) => p.kind === 'date-unreadable')
				.map((p) => [p.tab, p.row_number])
				.sort()
		).toEqual([
			['Shifts', 2],
			['Shifts', 3]
		]);
	});

	test('header-row spill errors on Places and Sheet log keep reading and surface formula-spill problems', async () => {
		const { db, orgId } = await linkedOrg();
		vi.spyOn(console, 'log').mockImplementation(() => {});
		let wb = withRenamedHeader(withPlaces(), 'Places', 'Hours', '#REF! Array result was not expanded.');
		wb = withRenamedHeader(wb, 'Sheet log', 'Status', '#REF!');
		wb = withRenamedHeader(wb, 'Sheet log', 'Reported on shifts', '#REF!');
		const result = await runRead(db, orgId, NOW, fakeGoogle(wb), options);
		expect(result).toEqual({ ok: true });
		const group = await getOrg(db, orgId);
		expect(group.last_read_error).toBeNull();
		expect(group.last_matched_at).toEqual(NOW);
		expect(await rowsToFix(db, orgId)).toBe(4);
		const listed = await problemList(db, orgId);
		const spills = listed.filter((p) => p.kind === 'formula-spill');
		expect(spills).toEqual([
			{ tab: 'Places', row: 1, kind: 'formula-spill', column: 'Hours' },
			{ tab: 'Sheet log', row: 1, kind: 'formula-spill', column: 'Status' },
			{ tab: 'Sheet log', row: 1, kind: 'formula-spill', column: 'Reported on shifts' }
		]);
		expect(listed.filter((p) => p.kind !== 'formula-spill')).toEqual([
			{ tab: 'People', row: 1, kind: 'no-id-column', column: 'ID' },
			{ tab: 'Shifts', row: 1, kind: 'no-id-column', column: 'ID' }
		]);
		expect(problemWords(spills[0] as never)).toBe(
			'Someone typed into a cell this column fills on its own. Clear that cell, and the column fills again.'
		);
	});

	test('a group that has moved over is skipped and nothing is written', async () => {
		const { db, orgId } = await linkedOrg('Moved', 'moved');
		const calls = vi.fn(fakeGoogle(makeWorkbook()));
		const result = await runRead(db, orgId, NOW, calls as unknown as typeof fetch, options);
		expect(result.ok).toBe(false);
		expect(calls).not.toHaveBeenCalled();
		expect(await forOrg(db, orgId).select(schema.import_run)).toEqual([]);
	});

	test('no log line holds a cell value', async () => {
		const { db, orgId } = await linkedOrg();
		const wb = makeWorkbook();
		const secrets = cellValues(wb);
		expect(secrets.length).toBeGreaterThan(10);
		const lines: string[] = [];
		for (const method of ['log', 'info', 'warn', 'error', 'debug', 'trace'] as const) {
			vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
				lines.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
			});
		}
		await runRead(db, orgId, NOW, fakeGoogle(wb), options);
		await runRead(db, orgId, LATER, failingGoogle(500, secrets[0]), options);
		await runRead(db, orgId, LATER, fakeGoogle(withRenamedHeader(wb, 'Events', TABS.events.headers[1], 'X')), options);
		expect(lines.length).toBeGreaterThan(0);
		for (const line of lines) for (const secret of secrets) expect(line).not.toContain(secret);
	});
});

describe('runAll', () => {
	test('one failing group does not stop the next group', async () => {
		const db = await testDb();
		const make = async (name: string, workbookId: string | null, mode: 'mirror' | 'moved' = 'mirror') => {
			const id = await makeOrg(db, name);
			await db.update(schema.org).set({ workbook_id: workbookId, mode }).where(eq(schema.org.id, id));
			return id;
		};
		const broken = await make('Broken', 'broken-sheet-0000000000000000');
		const good = await make('Good', 'good-sheet-00000000000000000');
		await make('Unlinked', null);
		await make('Moved', 'moved-sheet-0000000000000000', 'moved');
		vi.spyOn(console, 'log').mockImplementation(() => {});
		vi.spyOn(console, 'error').mockImplementation(() => {});

		const google = fakeGoogle(makeWorkbook());
		const fetchFn = ((url: string, init?: RequestInit) => {
			if (url.includes('broken-sheet')) throw new Error('boom');
			return google(url, init);
		}) as typeof fetch;
		const results = await runAll(db, () => NOW, fetchFn, options);

		expect(results.map((r) => r.orgId).sort()).toEqual([broken, good].sort());
		expect((await getOrg(db, broken)).last_read_error).toBe('google-error');
		expect((await getOrg(db, good)).last_matched_at).toEqual(NOW);
		expect(results.find((r) => r.orgId === good)?.result.ok).toBe(true);
	});

	test('a crash inside one group is caught and the next group still runs', async () => {
		const db = await testDb();
		const make = async (name: string) => {
			const id = await makeOrg(db, name);
			await db.update(schema.org).set({ workbook_id: SHEET_ID }).where(eq(schema.org.id, id));
			return id;
		};
		await make('A');
		await make('B');
		vi.spyOn(console, 'log').mockImplementation(() => {});
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const google = fakeGoogle(makeWorkbook());
		// The first group's failure write itself throws: its transaction is rejected once.
		let first = true;
		const realTransaction = db.transaction.bind(db);
		vi.spyOn(db, 'transaction').mockImplementation(((run: never) => {
			if (first) {
				first = false;
				throw new Error('db down');
			}
			return realTransaction(run);
		}) as never);
		const results = await runAll(db, () => NOW, failOnceThenGood(google), options);
		expect(results).toHaveLength(2);
		expect(results.filter((r) => r.result.kind === 'crashed')).toHaveLength(1);
		expect(results.filter((r) => r.result.ok)).toHaveLength(1);
	});
});

/** A copy of the made-up workbook without its last People row, so a stale read would change the mirror. */
function withoutPerson(workbook: ReturnType<typeof makeWorkbook>) {
	return { ...workbook, People: workbook['People'].slice(0, -1) };
}

function failOnceThenGood(good: typeof fetch): typeof fetch {
	let failing = true;
	return ((url: string, init?: RequestInit) => {
		if (failing && !url.includes('batchGet')) {
			failing = false;
			return Promise.resolve(new Response('{}', { status: 500 }));
		}
		return good(url, init);
	}) as typeof fetch;
}

describe('a stop, a change or a newer read during the fetch', () => {
	/** A fake Google that runs `during` before it answers, as a stop would land mid-fetch. */
	/** Runs `during` once, before the first call only. */
	const once = (during: () => Promise<void>) => {
		let done = false;
		return async () => {
			if (done) return;
			done = true;
			await during();
		};
	};
	const slow = (inner: typeof fetch, during: () => Promise<void>): typeof fetch =>
		(async (input: string | URL | Request, init?: RequestInit) => {
			await during();
			return inner(input, init);
		}) as typeof fetch;

	async function everything(db: Awaited<ReturnType<typeof testDb>>, orgId: string) {
		const scoped = forOrg(db, orgId);
		return {
			org: await getOrg(db, orgId),
			people: await scoped.select(schema.person),
			runs: await scoped.select(schema.import_run),
			rows: await scoped.select(schema.import_row),
			problems: await scoped.select(schema.problem)
		};
	}

	test.each([
		['a good read', () => makeWorkbook()],
		['a failed read', () => withoutTab(makeWorkbook(), 'Shifts')]
	])('after a stop, %s writes nothing back', async (_name, workbook) => {
		const { db, orgId } = await linkedOrg();
		vi.spyOn(console, 'log').mockImplementation(() => {});
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const result = await runRead(
			db,
			orgId,
			NOW,
			slow(fakeGoogle(workbook()), () => stopReading(db, orgId)),
			options
		);
		expect(result).toEqual({ ok: false, kind: 'changed' });
		const after = await everything(db, orgId);
		expect(after.org.workbook_id).toBeNull();
		expect(after.org.last_matched_at).toBeNull();
		expect(after.org.last_read_error).toBeNull();
		expect(after.people).toHaveLength(0);
		expect(after.runs).toHaveLength(0);
		expect(after.rows).toHaveLength(0);
		expect(after.problems).toHaveLength(0);
	});

	test('an older good read that lands after a newer one writes nothing', async () => {
		const { db, orgId } = await linkedOrg();
		vi.spyOn(console, 'log').mockImplementation(() => {});
		const newer = () =>
			runRead(db, orgId, LATER, fakeGoogle(makeWorkbook()), options).then((r) => {
				expect(r).toEqual({ ok: true });
			});
		let snapshot: Awaited<ReturnType<typeof everything>> | undefined;
		const older = withoutPerson(makeWorkbook());
		const result = await runRead(
			db,
			orgId,
			NOW,
			slow(
				fakeGoogle(older),
				once(async () => {
					await newer();
					snapshot = await everything(db, orgId);
				})
			),
			options
		);
		expect(result).toEqual({ ok: false, kind: 'changed' });
		const after = await everything(db, orgId);
		expect(after).toEqual(snapshot);
		expect(after.org.last_matched_at).toEqual(LATER);
		expect(after.runs.map((r) => [r.ok, r.started_at])).toEqual([[true, LATER]]);
	});

	test('an older failed read that lands after a newer good one writes no error and no run', async () => {
		const { db, orgId } = await linkedOrg();
		vi.spyOn(console, 'log').mockImplementation(() => {});
		vi.spyOn(console, 'error').mockImplementation(() => {});
		let snapshot: Awaited<ReturnType<typeof everything>> | undefined;
		const result = await runRead(
			db,
			orgId,
			NOW,
			slow(
				failingGoogle(500, 'x'),
				once(async () => {
					await runRead(db, orgId, LATER, fakeGoogle(makeWorkbook()), options);
					snapshot = await everything(db, orgId);
				})
			),
			options
		);
		expect(result).toEqual({ ok: false, kind: 'changed' });
		const after = await everything(db, orgId);
		expect(after).toEqual(snapshot);
		expect(after.org.last_read_error).toBeNull();
		expect(after.org.last_matched_at).toEqual(LATER);
		expect(after.runs.map((r) => r.ok)).toEqual([true]);
	});

	test('after the workbook is changed, a read of the old one writes nothing', async () => {
		const { db, orgId } = await linkedOrg();
		vi.spyOn(console, 'log').mockImplementation(() => {});
		const change = () =>
			db
				.update(schema.org)
				.set({ workbook_id: 'another-made-up-workbook-id-0123456789' })
				.where(eq(schema.org.id, orgId))
				.then(() => {});
		const result = await runRead(db, orgId, NOW, slow(fakeGoogle(makeWorkbook()), change), options);
		expect(result).toEqual({ ok: false, kind: 'changed' });
		const after = await everything(db, orgId);
		expect(after.people).toHaveLength(0);
		expect(after.runs).toHaveLength(0);
		expect(after.org.last_matched_at).toBeNull();
	});
});

describe('stamping blank Sheet log IDs', () => {
	test('a synced read stamps blank Sheet log IDs with 12-char IDs, carries them to sheet_request and handoffs, and clears no-id', async () => {
		const { db, orgId } = await linkedOrg('Synced', 'synced');
		vi.spyOn(console, 'log').mockImplementation(() => {});
		const wb = syncedWorkbook();
		const log = wb['Sheet log'];
		const idCol = log[0].indexOf('ID');
		log[1][idCol] = ''; // row 2: Avery Example, Delivered on + Collected on (:out and :back)
		log[4][idCol] = '  '; // row 5: Blake Sample, waiting to go out
		const g = sheetsHolding(wb, syncedCompute);

		const first = await runRead(db, orgId, NOW, g.fetch, options);
		expect(first).toEqual({ ok: true });

		const idRow2 = String(g.wb['Sheet log'][1][idCol] ?? '');
		const idRow5 = String(g.wb['Sheet log'][4][idCol] ?? '');
		expect(idRow2).toMatch(/^[A-Z][A-Z0-9]{11}$/);
		expect(idRow5).toMatch(/^[A-Z][A-Z0-9]{11}$/);
		expect(idRow2).not.toBe(idRow5);

		const scoped = forOrg(db, orgId);
		const requests = await scoped.select(schema.sheet_request);
		expect(requests.some((r) => r.source_key.startsWith('sheetlog:row:'))).toBe(false);
		const req2 = requests.find((r) => r.source_row === 2)!;
		const req5 = requests.find((r) => r.source_row === 5)!;
		expect(req2).toMatchObject({ source_key: `sheetlog:${idRow2}`, sheet_id: idRow2 });
		expect(req5).toMatchObject({ source_key: `sheetlog:${idRow5}`, sheet_id: idRow5 });

		const handoffs = await scoped.select(schema.handoff);
		expect(handoffs.some((h) => h.source_key.startsWith('sheetlog:row:'))).toBe(false);
		expect(handoffs.filter((h) => h.source_key.startsWith(`sheetlog:${idRow2}:`)).map((h) => h.source_key).sort()).toEqual([
			`sheetlog:${idRow2}:back`,
			`sheetlog:${idRow2}:out`
		]);

		const importRows = await scoped.select(schema.import_row, eq(schema.import_row.tab, 'Sheet log'));
		expect(importRows.find((r) => r.row_number === 2)?.cells[idCol]).toBe(idRow2);
		expect(importRows.find((r) => r.row_number === 2)?.target_key).toBe(`sheetlog:${idRow2}`);
		expect(importRows.find((r) => r.row_number === 5)?.cells[idCol]).toBe(idRow5);
		expect(importRows.find((r) => r.row_number === 5)?.target_key).toBe(`sheetlog:${idRow5}`);

		const problemsAfterFirst = await scoped.select(schema.problem);
		expect(problemsAfterFirst.filter((p) => p.tab === 'Sheet log' && p.kind === 'no-id')).toEqual([]);

		const second = await runRead(db, orgId, LATER, g.fetch, options);
		expect(second).toEqual({ ok: true });
		const requestsAfterSecond = await scoped.select(schema.sheet_request);
		expect(requestsAfterSecond.find((r) => r.source_row === 2)?.id).toBe(req2.id);
		expect(requestsAfterSecond.find((r) => r.source_row === 5)?.id).toBe(req5.id);
		expect((await scoped.select(schema.problem)).filter((p) => p.tab === 'Sheet log' && p.kind === 'no-id')).toEqual([]);
	});

	test('a synced read still stamps a blank Sheet log ID when Circulator is unknown, without crashing carryStampedIds', async () => {
		const { db, orgId } = await linkedOrg('Synced', 'synced');
		vi.spyOn(console, 'log').mockImplementation(() => {});
		const wb = syncedWorkbook();
		const log = wb['Sheet log'];
		const idCol = log[0].indexOf('ID');
		const circCol = log[0].indexOf('Circulator');
		log[3][idCol] = '';
		log[3][circCol] = 'Nobody Known';
		const g = sheetsHolding(wb, syncedCompute);

		const res = await runRead(db, orgId, NOW, g.fetch, options);
		expect(res).toEqual({ ok: true });

		const stampedId = String(g.wb['Sheet log'][3][idCol] ?? '');
		expect(stampedId).toMatch(/^[A-Z][A-Z0-9]{11}$/);
		const problems = await forOrg(db, orgId).select(schema.problem);
		expect(problems.filter((p) => p.tab === 'Sheet log' && p.kind === 'no-id')).toEqual([]);
		expect(problems.filter((p) => p.tab === 'Sheet log' && p.kind === 'unknown-person').map((p) => p.row_number)).toEqual([4]);
	});

	test('a mirror read leaves blank Sheet log IDs unstamped and keeps no-id', async () => {
		const { db, orgId } = await linkedOrg('Mirror', 'mirror');
		vi.spyOn(console, 'log').mockImplementation(() => {});
		const wb = syncedWorkbook();
		const log = wb['Sheet log'];
		const idCol = log[0].indexOf('ID');
		log[4][idCol] = '';
		const g = sheetsHolding(wb, syncedCompute);

		const res = await runRead(db, orgId, NOW, g.fetch, options);
		expect(res).toEqual({ ok: true });

		expect(g.wb['Sheet log'][4][idCol]).toBe('');
		const scoped = forOrg(db, orgId);
		expect((await scoped.select(schema.sheet_request)).find((r) => r.source_row === 5)).toMatchObject({
			source_key: 'sheetlog:row:5',
			sheet_id: null
		});
		expect((await scoped.select(schema.problem)).filter((p) => p.tab === 'Sheet log' && p.kind === 'no-id').map((p) => p.row_number)).toEqual([5]);
	});

	test('a synced read stamps blank Sheet log rows with uppercase IDs while blank Shifts rows keep newSheetId format', async () => {
		const { db, orgId } = await linkedOrg('Synced', 'synced');
		vi.spyOn(console, 'log').mockImplementation(() => {});
		const wb = syncedWorkbook();
		const log = wb['Sheet log'];
		const logIdCol = log[0].indexOf('ID');
		log[1][logIdCol] = '';
		const shifts = wb['Shifts'];
		const shiftIdCol = shifts[0].indexOf('ID');
		const blankShiftRows: number[] = [];
		for (let i = 1; i < shifts.length; i++) {
			if (shifts[i][shiftIdCol]) {
				shifts[i][shiftIdCol] = '';
				blankShiftRows.push(i);
			}
		}
		expect(blankShiftRows.length).toBeGreaterThanOrEqual(8);
		const g = sheetsHolding(wb, syncedCompute);

		const res = await runRead(db, orgId, NOW, g.fetch, options);
		expect(res).toEqual({ ok: true });

		const logStamped = String(g.wb['Sheet log'][1][logIdCol] ?? '');
		expect(logStamped).toMatch(/^[A-Z][A-Z0-9]{11}$/);

		const shiftStamped = blankShiftRows.map((i) => String(g.wb['Shifts'][i][shiftIdCol] ?? ''));
		for (const id of shiftStamped) expect(id).toMatch(/^[A-Za-z0-9_-]{12}$/);
		expect(shiftStamped.some((id) => !/^[A-Z][A-Z0-9]{11}$/.test(id))).toBe(true);
	});

	test('a synced read stamps blank Places IDs and sets place.sheet_id and event.sheet_id at once, and changes nothing without a Places ID column', async () => {
		vi.spyOn(console, 'log').mockImplementation(() => {});

		// 1. Without a Places ID column, nothing is stamped and sheet_id stays null.
		const noIdOrg = await linkedOrg('No Places ID', 'synced');
		const noIdWb = withPlaces(syncedWorkbook());
		const gNoId = sheetsHolding(noIdWb, syncedCompute);
		expect(await runRead(noIdOrg.db, noIdOrg.orgId, NOW, gNoId.fetch, options)).toEqual({ ok: true });
		const noIdScoped = forOrg(noIdOrg.db, noIdOrg.orgId);
		expect((await noIdScoped.select(schema.place)).every((p) => p.sheet_id === null)).toBe(true);
		expect((await noIdScoped.select(schema.event)).every((e) => e.sheet_id === null)).toBe(true);

		// 2. With a Places ID column, blank Location and Event IDs are stamped and carried into place/event immediately.
		const withIdOrg = await linkedOrg('With Places ID', 'synced');
		const withIdWb = withExtraColumn(withPlaces(syncedWorkbook()), 'Places', 'ID', 99);
		const placesGrid = withIdWb['Places'];
		const idCol = placesGrid[0].indexOf('ID');
		const typeCol = placesGrid[0].indexOf('Type');
		const gWithId = sheetsHolding(withIdWb, syncedCompute);

		expect(await runRead(withIdOrg.db, withIdOrg.orgId, NOW, gWithId.fetch, options)).toEqual({ ok: true });

		const scoped = forOrg(withIdOrg.db, withIdOrg.orgId);
		const places = await scoped.select(schema.place);
		const events = await scoped.select(schema.event);
		expect(places.length).toBeGreaterThan(0);
		expect(events.length).toBeGreaterThan(0);
		for (const p of places) {
			const expected = String(gWithId.wb['Places'][p.source_row - 1][idCol] ?? '');
			expect(expected).toMatch(/^[A-Za-z0-9_-]{12}$/);
			expect(p.sheet_id).toBe(expected);
		}
		for (const e of events) {
			const expected = String(gWithId.wb['Places'][e.source_row - 1][idCol] ?? '');
			expect(expected).toMatch(/^[A-Za-z0-9_-]{12}$/);
			expect(e.sheet_id).toBe(expected);
		}
		expect(gWithId.wb['Places'].slice(1).some((r) => r[typeCol] === 'Event')).toBe(true);
	});
});
