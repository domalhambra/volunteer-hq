import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { and, eq, isNull } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { runRead } from '../../src/lib/server/mirror/run';
import { drainWrites } from '../../src/lib/server/sync/outbox';
import { LINK_HEADER, type Workbook } from '../../src/lib/workbook/shape';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { sheetsHolding, shown } from '../helpers/fakeSheets';
import { syncedCompute as compute, syncedWorkbook as synced } from '../helpers/syncedWorkbook';
import { eventFor, outcome } from '../helpers/event';
import { token as googleToken } from '../mirror/google';

const held = vi.hoisted(() => ({
	db: null as unknown,
	writer: null as null | { writeRow?: unknown; appendRow?: unknown; checkRow?: unknown },
	queueError: null as Error | null
}));

vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));
vi.mock('../../src/lib/server/sync/personLinks', async (importOriginal) => {
	const actual = await importOriginal<typeof import('../../src/lib/server/sync/personLinks')>();
	return {
		...actual,
		queueNewLink: (...args: Parameters<typeof actual.queueNewLink>) => {
			if (held.queueError) throw held.queueError;
			return actual.queueNewLink(...args);
		}
	};
});
vi.mock('../../src/lib/server/sync/sheets', async (importOriginal) => {
	const actual = await importOriginal<typeof import('../../src/lib/server/sync/sheets')>();
	return {
		...actual,
		writeRow: (...args: Parameters<typeof actual.writeRow>) =>
			args[4]?.fetch ? actual.writeRow(...args) : held.writer?.writeRow ? (held.writer.writeRow as typeof actual.writeRow)(...args) : actual.writeRow(...args),
		appendRow: (...args: Parameters<typeof actual.appendRow>) =>
			args[4]?.fetch ? actual.appendRow(...args) : held.writer?.appendRow ? (held.writer.appendRow as typeof actual.appendRow)(...args) : actual.appendRow(...args),
		checkRow: (...args: Parameters<typeof actual.checkRow>) =>
			args[4]?.fetch ? actual.checkRow(...args) : held.writer?.checkRow ? (held.writer.checkRow as typeof actual.checkRow)(...args) : actual.checkRow(...args)
	};
});

import * as join from '../../src/routes/(public)/join/[slug]/+page.server';
import { actions as personActions } from '../../src/routes/(app)/people/[key]/+page.server';

type Db = Awaited<ReturnType<typeof testDb>>;
const SLUG = 'made-up-group';
const ORIGIN = 'http://localhost';
const AVERY = 'email:avery@example.org';

function withPeopleLink(wb: Workbook): Workbook {
	const people = wb['People'].map((row, i) => [...row, i === 0 ? 'ID' : `pid${i + 1}`, i === 0 ? LINK_HEADER : '']);
	return { ...wb, People: people };
}

let db: Db;
let orgId: string;
let g: ReturnType<typeof sheetsHolding>;
let errSpy: ReturnType<typeof vi.spyOn>;
const savedOrigin = process.env.ORIGIN;

async function setUp(mode: 'synced' | 'moved' = 'synced') {
	const wb = withPeopleLink(synced());
	orgId = await seededGroup(db, shown(wb, compute));
	await db.update(schema.org).set({ mode: 'synced', slug: SLUG }).where(eq(schema.org.id, orgId));
	g = sheetsHolding(wb, compute);
	expect((await runRead(db, orgId, new Date(Date.now() + 60_000), g.fetch, { token: googleToken })).ok).toBe(true);
	await drainWrites(db, orgId, new Date(Date.now() + 61_000), g.writer);
	await db.delete(schema.sheet_write);
	if (mode === 'moved') await db.update(schema.org).set({ mode: 'moved' }).where(eq(schema.org.id, orgId));
}

const linkWrites = async () =>
	(await forOrg(db, orgId).select(schema.sheet_write)).filter((w) => w.tab === 'People' && LINK_HEADER in (w.cells as Record<string, unknown>));

const liveToken = async (key: string) =>
	(await forOrg(db, orgId).select(schema.token, and(eq(schema.token.person_key, key), eq(schema.token.kind, 'person'), isNull(schema.token.revoked_at))))[0]?.token;

const personByKey = async (key: string) =>
	(await forOrg(db, orgId).select(schema.person, eq(schema.person.source_key, key)))[0];

const linkCell = (sheetId: string) => {
	const grid = g.wb['People'];
	const h = grid[0] as string[];
	return grid.find((r) => r[h.indexOf('ID')] === sheetId)?.[h.indexOf(LINK_HEADER)];
};

const clearLinkCell = (sheetId: string) => {
	const grid = g.wb['People'];
	const h = grid[0] as string[];
	const row = grid.find((r) => r[h.indexOf('ID')] === sheetId);
	if (row) row[h.indexOf(LINK_HEADER)] = '';
};

beforeEach(async () => {
	errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
	vi.spyOn(console, 'log').mockImplementation(() => {});
	process.env.ORIGIN = ORIGIN;
	db = await testDb();
	held.db = db;
	held.writer = null;
	held.queueError = null;
});

afterEach(() => {
	held.writer = null;
	held.queueError = null;
	vi.restoreAllMocks();
	process.env.ORIGIN = savedOrigin;
});

describe('row 11: volunteer links reach the workbook right away', () => {
	test('join minting a missing token in synced mode queues the Web app link write and flushes it', async () => {
		await setUp('synced');
		const avery = await personByKey(AVERY);
		await db.delete(schema.token).where(eq(schema.token.person_key, AVERY));
		clearLinkCell(avery.sheet_id!);
		held.writer = g.writer;

		const res = await outcome(async () =>
			join.actions.default(await eventFor(db, orgId, { params: { slug: SLUG }, path: `/join/${SLUG}`, form: { who: 'avery@example.org' }, signedOut: true }))
		);

		const minted = await liveToken(AVERY);
		expect(minted).toBeTruthy();
		expect(res.thrown).toMatchObject({ status: 303, location: `/v/${minted}?first=1` });

		const writes = await linkWrites();
		expect(writes).toHaveLength(1);
		expect(writes[0]).toMatchObject({
			sheet_id: avery.sheet_id,
			cells: { [LINK_HEADER]: `${ORIGIN}/v/${minted}` }
		});
		expect(writes[0].written_at).toBeInstanceOf(Date);
		expect(linkCell(avery.sheet_id!)).toBe(`${ORIGIN}/v/${minted}`);
	});

	test('join with an existing token in synced mode does not queue a redundant link write', async () => {
		await setUp('synced');
		const existing = await liveToken(AVERY);
		expect(existing).toBeTruthy();
		held.writer = g.writer;

		const res = await outcome(async () =>
			join.actions.default(await eventFor(db, orgId, { params: { slug: SLUG }, path: `/join/${SLUG}`, form: { who: 'avery@example.org' }, signedOut: true }))
		);

		expect(res.thrown).toMatchObject({ status: 303, location: `/v/${existing}?first=1` });
		expect(await linkWrites()).toEqual([]);
	});

	test('join minting a missing token in moved mode queues no workbook write', async () => {
		await setUp('moved');
		await db.delete(schema.token).where(eq(schema.token.person_key, AVERY));
		held.writer = g.writer;

		const res = await outcome(async () =>
			join.actions.default(await eventFor(db, orgId, { params: { slug: SLUG }, path: `/join/${SLUG}`, form: { who: 'avery@example.org' }, signedOut: true }))
		);

		const minted = await liveToken(AVERY);
		expect(minted).toBeTruthy();
		expect(res.thrown).toMatchObject({ status: 303, location: `/v/${minted}?first=1` });
		expect(await linkWrites()).toEqual([]);
	});

	test('people/[key]?/newlink in synced mode queues and flushes the replacement link right away', async () => {
		await setUp('synced');
		const avery = await personByKey(AVERY);
		const oldToken = await liveToken(AVERY);
		expect(linkCell(avery.sheet_id!)).toBe(`${ORIGIN}/v/${oldToken}`);
		held.writer = g.writer;

		const res = await outcome(async () =>
			personActions.newlink(await eventFor(db, orgId, { params: { key: AVERY }, path: `/people/${encodeURIComponent(AVERY)}` }))
		);

		expect(res.thrown).toMatchObject({ status: 303, location: `/people/${encodeURIComponent(AVERY)}#link` });
		const fresh = await liveToken(AVERY);
		expect(fresh).toBeTruthy();
		expect(fresh).not.toBe(oldToken);

		const writes = await linkWrites();
		expect(writes).toHaveLength(1);
		expect(writes[0]).toMatchObject({
			sheet_id: avery.sheet_id,
			cells: { [LINK_HEADER]: `${ORIGIN}/v/${fresh}` }
		});
		expect(writes[0].written_at).toBeInstanceOf(Date);
		expect(linkCell(avery.sheet_id!)).toBe(`${ORIGIN}/v/${fresh}`);
	});

	test('people/[key]?/newlink keeps the link write queued and still redirects when the flush fails', async () => {
		await setUp('synced');
		const avery = await personByKey(AVERY);
		const oldToken = await liveToken(AVERY);
		held.writer = {
			writeRow: async () => ({ ok: false as const, why: 'google-error' as const })
		};

		const res = await outcome(async () =>
			personActions.newlink(await eventFor(db, orgId, { params: { key: AVERY }, path: `/people/${encodeURIComponent(AVERY)}` }))
		);

		expect(res.thrown).toMatchObject({ status: 303, location: `/people/${encodeURIComponent(AVERY)}#link` });
		const fresh = await liveToken(AVERY);
		expect(fresh).not.toBe(oldToken);

		const writes = await linkWrites();
		expect(writes).toHaveLength(1);
		expect(writes[0]).toMatchObject({
			sheet_id: avery.sheet_id,
			cells: { [LINK_HEADER]: `${ORIGIN}/v/${fresh}` },
			written_at: null,
			tries: 1
		});
	});

	test('join still redirects to /v/<token>?first=1 and logs only the group id when queueNewLink throws', async () => {
		await setUp('synced');
		const avery = await personByKey(AVERY);
		await db.delete(schema.token).where(eq(schema.token.person_key, AVERY));
		clearLinkCell(avery.sheet_id!);
		held.queueError = new Error('boom avery@example.org');

		const res = await outcome(async () =>
			join.actions.default(await eventFor(db, orgId, { params: { slug: SLUG }, path: `/join/${SLUG}`, form: { who: 'avery@example.org' }, signedOut: true }))
		);

		const minted = await liveToken(AVERY);
		expect(minted).toBeTruthy();
		expect(res.thrown).toMatchObject({ status: 303, location: `/v/${minted}?first=1` });
		expect(errSpy).toHaveBeenCalledWith(`link queue failed: group ${orgId}`);
		for (const call of errSpy.mock.calls) {
			const line = call.map(String).join(' ');
			expect(line).not.toContain('avery@example.org');
			expect(line).not.toContain('Avery');
			expect(line).not.toContain(minted!);
		}
	});
});
