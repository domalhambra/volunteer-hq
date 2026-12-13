import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { and, eq, isNull } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { runRead } from '../../src/lib/server/mirror/run';
import { drainWrites } from '../../src/lib/server/sync/outbox';
import { queueNewLink, syncPersonLinks } from '../../src/lib/server/sync/personLinks';
import { replacePersonToken } from '../../src/lib/server/app/tokens';
import { fromPersonLink } from '../../src/lib/server/app/volunteer';
import { parsePeople } from '../../src/lib/workbook/tabs/people';
import { LINK_HEADER, type Workbook } from '../../src/lib/workbook/shape';
import { makeWorkbook } from '../fixtures/workbook';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { sheetsHolding, shown } from '../helpers/fakeSheets';
import { syncedCompute as compute, syncedWorkbook as synced } from '../helpers/syncedWorkbook';
import { token } from '../mirror/google';

type Db = Awaited<ReturnType<typeof testDb>>;
const ORIGIN = 'https://vhq.example.org';

/** The synced workbook with People's ID column and, when asked, a Web app link column. */
function withPeople(wb: Workbook, link: boolean): Workbook {
	const people = wb['People'].map((row, i) => [...row, i === 0 ? 'ID' : `pid${i + 1}`, ...(link ? [i === 0 ? LINK_HEADER : ''] : [])]);
	return { ...wb, People: people };
}

let db: Db;
let orgId: string;
let wb: Workbook;
let g: ReturnType<typeof sheetsHolding>;
const savedOrigin = process.env.ORIGIN;

async function setUp(link: boolean, mode: 'synced' | 'mirror' = 'synced') {
	wb = withPeople(synced(), link);
	orgId = await seededGroup(db, shown(wb, compute));
	await db.update(schema.org).set({ mode }).where(eq(schema.org.id, orgId));
	g = sheetsHolding(wb, compute);
}
const read = async (at = 60_000) => expect((await runRead(db, orgId, new Date(Date.now() + at), g.fetch, { token })).ok).toBe(true);
const linkWrites = async () =>
	(await forOrg(db, orgId).select(schema.sheet_write)).filter((w) => w.tab === 'People' && LINK_HEADER in (w.cells as Record<string, unknown>));
const liveToken = async (key: string) =>
	(await forOrg(db, orgId).select(schema.token, and(eq(schema.token.person_key, key), eq(schema.token.kind, 'person'), isNull(schema.token.revoked_at))))[0]?.token;
const cell = (id: string) => {
	const grid = g.wb['People'];
	const h = grid[0] as string[];
	return grid.find((r) => r[h.indexOf('ID')] === id)?.[h.indexOf(LINK_HEADER)];
};
const people = async () => (await forOrg(db, orgId).select(schema.person)).filter((p) => p.sheet_id);

beforeEach(async () => {
	vi.spyOn(console, 'error').mockImplementation(() => {});
	vi.spyOn(console, 'log').mockImplementation(() => {});
	process.env.ORIGIN = ORIGIN;
	db = await testDb();
});
afterEach(() => {
	vi.restoreAllMocks();
	process.env.ORIGIN = savedOrigin;
});

describe("People's Web app link column", () => {
	test('the reader reads the column: null without it, empty when blank, the text when typed', () => {
		const base = makeWorkbook()['People'];
		const cols = (grid: unknown[][]) => Object.fromEntries((grid[0] as string[]).map((h, i) => [h, i]));
		expect(parsePeople(base, cols(base)).rows.every((p) => p.webAppLink === null)).toBe(true);
		const withCol = base.map((r, i) => [...r, i === 0 ? LINK_HEADER : i === 1 ? ' https://x.example/v/abc ' : '']);
		expect(parsePeople(withCol, cols(withCol)).rows.map((p) => p.webAppLink).slice(0, 2)).toEqual(['https://x.example/v/abc', '']);
	});

	test("a read fills every person's row with their own link, making links for people who had none", async () => {
		await setUp(true);
		await read();
		const ps = await people();
		expect(ps.length).toBeGreaterThan(1);
		const writes = await linkWrites();
		expect(writes).toHaveLength(ps.length);
		for (const p of ps) {
			const t = await liveToken(p.source_key);
			expect(t).toBeTruthy();
			expect(writes.find((w) => w.sheet_id === p.sheet_id)!.cells).toEqual({ [LINK_HEADER]: `${ORIGIN}/v/${t}` });
		}
		// The drain writes them, and the next read finds nothing to change.
		await drainWrites(db, orgId, new Date(Date.now() + 61_000), g.writer);
		expect(cell(ps[0].sheet_id!)).toBe(`${ORIGIN}/v/${await liveToken(ps[0].source_key)}`);
		await db.delete(schema.sheet_write);
		await read(120_000);
		expect(await linkWrites()).toEqual([]);
	});

	test('a second read before the drain queues nothing more', async () => {
		await setUp(true);
		await read();
		const first = (await linkWrites()).length;
		await read(120_000);
		expect((await linkWrites()).length).toBe(first);
	});

	test('a cell typed over is written back', async () => {
		await setUp(true);
		await read();
		await drainWrites(db, orgId, new Date(Date.now() + 61_000), g.writer);
		await db.delete(schema.sheet_write);
		const [typed] = await people();
		const grid = g.wb['People'];
		const h = grid[0] as string[];
		grid.find((r) => r[h.indexOf('ID')] === typed.sheet_id)![h.indexOf(LINK_HEADER)] = 'typed by hand';
		await read(120_000);
		const writes = await linkWrites();
		expect(writes.map((w) => w.sheet_id)).toEqual([typed.sheet_id]);
		expect(writes[0].cells).toEqual({ [LINK_HEADER]: `${ORIGIN}/v/${await liveToken(typed.source_key)}` });
	});

	test('an archived person gets no link written, and none made', async () => {
		await setUp(true);
		await read();
		await db.delete(schema.sheet_write);
		const [p, other] = await people();
		await db.update(schema.person).set({ archived: true }).where(eq(schema.person.id, p.id));
		await db.delete(schema.token);
		const rows = [p, other].map((x) => ({ key: x.source_key, sheetId: x.sheet_id, sourceTab: 'People', webAppLink: '' }));
		expect(await syncPersonLinks(db, orgId, rows, ORIGIN)).toBe(1);
		expect((await linkWrites()).map((w) => w.sheet_id)).toEqual([other.sheet_id]);
		expect(await liveToken(p.source_key)).toBeUndefined();
	});

	test('no column, or a mirror group: no link is written', async () => {
		await setUp(false);
		await read();
		expect(await linkWrites()).toEqual([]);
		db = await testDb();
		await setUp(true, 'mirror');
		await read();
		expect(await linkWrites()).toEqual([]);
	});

	test('New link queues the new link for that row at once', async () => {
		await setUp(true);
		await read();
		await drainWrites(db, orgId, new Date(Date.now() + 61_000), g.writer);
		await db.delete(schema.sheet_write);
		const [p] = await people();
		const fresh = await replacePersonToken(db, orgId, p.source_key);
		await queueNewLink(db, { id: orgId, mode: 'synced' }, p.source_key, ORIGIN);
		const writes = await linkWrites();
		expect(writes).toHaveLength(1);
		expect(writes[0]).toMatchObject({ sheet_id: p.sheet_id, cells: { [LINK_HEADER]: `${ORIGIN}/v/${fresh}` } });
	});

	test('New link in a group whose People has no link column queues nothing', async () => {
		await setUp(false);
		await read();
		await db.delete(schema.sheet_write);
		const [p] = await people();
		await replacePersonToken(db, orgId, p.source_key);
		await queueNewLink(db, { id: orgId, mode: 'synced' }, p.source_key, ORIGIN);
		expect(await linkWrites()).toEqual([]);
	});

	test('changing email on a People row with an ID keeps the same link, writes nothing new, and resolves /v/[token]', async () => {
		await setUp(true);
		await read();
		await drainWrites(db, orgId, new Date(Date.now() + 61_000), g.writer);
		await db.delete(schema.sheet_write);

		const [p] = await people();
		const oldToken = await liveToken(p.source_key);
		expect(oldToken).toBeTruthy();
		const oldCell = cell(p.sheet_id!);
		expect(oldCell).toBe(`${ORIGIN}/v/${oldToken}`);

		// Change the person's email in the workbook while leaving Web app link as it is.
		const grid = g.wb['People'];
		const h = grid[0] as string[];
		const row = grid.find((r) => r[h.indexOf('ID')] === p.sheet_id)!;
		row[h.indexOf('Email')] = 'renamed@example.org';

		await read(120_000);

		expect(await linkWrites()).toEqual([]);
		expect(cell(p.sheet_id!)).toBe(oldCell);
		expect(await liveToken('email:renamed@example.org')).toBe(oldToken);
		expect(await liveToken(p.source_key)).toBeUndefined();

		const resolved = await fromPersonLink(db, oldToken!);
		expect(resolved?.person.source_key).toBe('email:renamed@example.org');
		expect(resolved?.person.email).toBe('renamed@example.org');
	});

	test('skips any person whose sheetId appears on more than one People row (P-7)', async () => {
		await setUp(true);
		const ps = await people();
		expect(ps.length).toBeGreaterThanOrEqual(3);
		const [first, second, third] = ps;
		const rows = [
			{ key: first.source_key, sheetId: first.sheet_id, sourceTab: 'People', webAppLink: '' },
			{ key: second.source_key, sheetId: first.sheet_id, sourceTab: 'People', webAppLink: '' },
			{ key: third.source_key, sheetId: third.sheet_id, sourceTab: 'People', webAppLink: '' }
		];
		expect(await syncPersonLinks(db, orgId, rows, ORIGIN)).toBe(1);
		expect((await linkWrites()).map((w) => w.sheet_id)).toEqual([third.sheet_id]);
	});

	test('does not queue another link write while a row already has a held un-dismissed link write, even across reads', async () => {
		await setUp(true);
		const ps = await people();
		const [first, second] = ps;

		// Simulate an earlier link write that was held on drain (for example duplicate or changed).
		await forOrg(db, orgId).insert(schema.sheet_write, {
			tab: 'People',
			sheet_id: first.sheet_id!,
			kind: 'update',
			cells: { [LINK_HEADER]: `${ORIGIN}/v/old` },
			record_key: first.source_key,
			created_at: new Date(),
			held_at: new Date(),
			last_error: 'duplicate'
		});
		// A held write for a different column on second's row must not block its link write.
		await forOrg(db, orgId).insert(schema.sheet_write, {
			tab: 'People',
			sheet_id: second.sheet_id!,
			kind: 'update',
			cells: { Buddy: 'Wants Buddy' },
			record_key: second.source_key,
			created_at: new Date(),
			held_at: new Date(),
			last_error: 'edited'
		});

		const rows = [first, second].map((p) => ({ key: p.source_key, sheetId: p.sheet_id, sourceTab: 'People', webAppLink: '' }));
		expect(await syncPersonLinks(db, orgId, rows, ORIGIN)).toBe(1);
		const pending = (await linkWrites()).filter((w) => !w.held_at);
		expect(pending.map((w) => w.sheet_id)).toEqual([second.sheet_id]);

		// Dismissing the held link write lets syncPersonLinks queue a fresh link write again.
		const [held] = (await linkWrites()).filter((w) => w.sheet_id === first.sheet_id && w.held_at);
		await forOrg(db, orgId).update(schema.sheet_write, { dismissed_at: new Date() }, eq(schema.sheet_write.id, held.id));
		expect(await syncPersonLinks(db, orgId, [rows[0]], ORIGIN)).toBe(1);
		expect((await linkWrites()).filter((w) => w.sheet_id === first.sheet_id && !w.held_at)).toHaveLength(1);
	});

	test('end-to-end read with a copied People row does not pile up held duplicate link writes', async () => {
		await setUp(true);
		await read();
		await drainWrites(db, orgId, new Date(Date.now() + 61_000), g.writer);

		// Copy a People row (same ID, blank Web app link) and read twice.
		const grid = g.wb['People'];
		const h = grid[0] as string[];
		const copy = grid[1].slice();
		copy[h.indexOf('Name')] = 'Copied Volunteer';
		copy[h.indexOf('Email')] = 'copied@example.org';
		copy[h.indexOf(LINK_HEADER)] = '';
		grid.push(copy);

		const before = (await linkWrites()).length;
		await read(120_000);
		await drainWrites(db, orgId, new Date(Date.now() + 121_000), g.writer);
		await read(180_000);
		await drainWrites(db, orgId, new Date(Date.now() + 181_000), g.writer);
		expect((await linkWrites()).length).toBe(before);
	});
});
