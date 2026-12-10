import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { saveBuddyRequest } from '../../src/lib/server/app/buddy';
import { runRead } from '../../src/lib/server/mirror/run';
import type { Workbook } from '../../src/lib/workbook/shape';
import { withBuddies } from '../fixtures/workbook';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { sheetsHolding, shown } from '../helpers/fakeSheets';
import { syncedCompute as compute, syncedWorkbook as synced } from '../helpers/syncedWorkbook';
import { token } from '../mirror/google';

type Db = Awaited<ReturnType<typeof testDb>>;
const BLAKE = 'email:blake@example.org';

/** The synced workbook with People's ID column, as the live one has it. */
function withPeopleIds(wb: Workbook): Workbook {
	const people = wb['People'].map((row, i) => [...row, i === 0 ? 'ID' : `pid${i + 1}`]);
	return { ...wb, People: people };
}

let db: Db;
let orgId: string;
let wb: Workbook;

beforeEach(async () => {
	vi.spyOn(console, 'error').mockImplementation(() => {});
	db = await testDb();
	wb = withPeopleIds(synced());
	orgId = await seededGroup(db, shown(wb, compute));
	await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
});
afterEach(() => vi.restoreAllMocks());

const person = async () => (await forOrg(db, orgId).select(schema.person, eq(schema.person.source_key, BLAKE)))[0];
const peopleCell = (g: ReturnType<typeof sheetsHolding>, id: string, header: string) => {
	const grid = g.wb['People'];
	const h = grid[0] as string[];
	return grid.find((r) => r[h.indexOf('ID')] === id)?.[h.indexOf(header)];
};

describe('a synced workbook without Shifts Buddy (People Requested buddy deleted 2026-12-08)', () => {
	test('a request is kept in the app, writes nothing, and survives a read', async () => {
		const g = sheetsHolding(wb, compute);
		await saveBuddyRequest(db, { id: orgId, mode: 'synced' }, BLAKE, 'Sammy S.', `volunteer:${BLAKE}`);
		expect(await forOrg(db, orgId).select(schema.sheet_write)).toEqual([]);
		// Someone edits Blake's Notes in the workbook meanwhile.
		const id = (await person()).sheet_id!;
		const grid = g.wb['People'];
		const h = grid[0] as string[];
		grid.find((r) => r[h.indexOf('ID')] === id)![h.indexOf('Notes')] = 'Edited in the workbook';
		expect((await runRead(db, orgId, new Date(Date.now() + 60_000), g.fetch, { token })).ok).toBe(true);
		expect(await person()).toMatchObject({ requested_buddy: 'Sammy S.', notes: 'Edited in the workbook', buddy_pending: null, buddy_pending_at: null });
		expect(await forOrg(db, orgId).select(schema.sheet_write)).toEqual([]);
		// A later read keeps it too.
		expect((await runRead(db, orgId, new Date(Date.now() + 120_000), g.fetch, { token })).ok).toBe(true);
		expect((await person()).requested_buddy).toBe('Sammy S.');
	});

	test('a People Requested buddy column still there is neither read nor written', async () => {
		db = await testDb();
		const book = withPeopleIds(withBuddies(synced(), { 'Blake Sample': 'Old words' }));
		orgId = await seededGroup(db, shown(book, compute));
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		expect((await person()).requested_buddy).toBeNull();
		const g = sheetsHolding(book, compute);
		await saveBuddyRequest(db, { id: orgId, mode: 'synced' }, BLAKE, 'Sammy S.', `volunteer:${BLAKE}`);
		expect(await forOrg(db, orgId).select(schema.sheet_write)).toEqual([]);
		expect((await runRead(db, orgId, new Date(Date.now() + 60_000), g.fetch, { token })).ok).toBe(true);
		expect((await person()).requested_buddy).toBe('Sammy S.');
		expect(peopleCell(g, (await person()).sheet_id!, 'Requested buddy')).toBe('Old words');
	});
});

describe('a buddy request with Shifts Buddy (2026-12-08)', () => {
	const NOW = new Date('2025-12-02T12:00:00Z');
	async function withBuddyColumn() {
		db = await testDb();
		const book = withPeopleIds(synced());
		book['Shifts'] = book['Shifts'].map((r, i) => (i === 0 ? [...r, 'Buddy'] : [...r, null]));
		orgId = await seededGroup(db, shown(book, compute));
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
	}

	test('a request queues Yes on the next booking, never the name, and no People write', async () => {
		await withBuddyColumn();
		await saveBuddyRequest(db, { id: orgId, mode: 'synced' }, BLAKE, 'Avery Example', `volunteer:${BLAKE}`, false, NOW);
		const writes = await forOrg(db, orgId).select(schema.sheet_write);
		expect(writes.filter((w) => w.tab === 'People')).toEqual([]);
		expect(writes.map((w) => [w.tab, w.cells])).toEqual([['Shifts', { Buddy: 'Yes' }]]);
		const [next] = writes;
		const blakes = (await forOrg(db, orgId).select(schema.booking, eq(schema.booking.person_key, BLAKE))).filter((b) => b.sheet_id === next.sheet_id);
		expect(blakes).toHaveLength(1);
		expect((await person()).requested_buddy).toBe('Avery Example');
	});

	test('a name that matches nobody writes Yes too and stays in the app', async () => {
		await withBuddyColumn();
		await saveBuddyRequest(db, { id: orgId, mode: 'synced' }, BLAKE, 'Sammy S.', `volunteer:${BLAKE}`, false, NOW);
		const writes = await forOrg(db, orgId).select(schema.sheet_write);
		expect(writes.map((w) => w.cells)).toEqual([{ Buddy: 'Yes' }]);
		expect((await person()).requested_buddy).toBe('Sammy S.');
	});

	test('clearing a request writes nothing to Buddy', async () => {
		await withBuddyColumn();
		await saveBuddyRequest(db, { id: orgId, mode: 'synced' }, BLAKE, 'Sammy S.', `volunteer:${BLAKE}`, false, NOW);
		const before = (await forOrg(db, orgId).select(schema.sheet_write)).length;
		await saveBuddyRequest(db, { id: orgId, mode: 'synced' }, BLAKE, null, `volunteer:${BLAKE}`, false, NOW);
		expect(await forOrg(db, orgId).select(schema.sheet_write)).toHaveLength(before);
		expect((await person()).requested_buddy).toBeNull();
	});
});
