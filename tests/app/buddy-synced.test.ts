import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { saveBuddyRequest } from '../../src/lib/server/app/buddy';
import { runRead } from '../../src/lib/server/mirror/run';
import { drainWrites } from '../../src/lib/server/sync/outbox';
import type { Workbook } from '../../src/lib/workbook/shape';
import { withBuddies } from '../fixtures/workbook';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { sheetsHolding, shown } from '../helpers/fakeSheets';
import { syncedCompute as compute, syncedWorkbook as synced } from '../helpers/syncedWorkbook';
import { token } from '../mirror/google';

type Db = Awaited<ReturnType<typeof testDb>>;
const BLAKE = 'email:blake@example.org';

/** The synced workbook with People's ID and Requested buddy columns, as the live one has them. */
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
	wb = withPeopleIds(withBuddies(synced(), {}));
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

describe('Requested buddy in a synced group', () => {
	test("the volunteer's text is queued for People's Requested buddy, by the row's ID", async () => {
		const p = await person();
		expect(p.sheet_id).toBeTruthy();
		await saveBuddyRequest(db, { id: orgId, mode: 'synced' }, BLAKE, 'Sammy S.', `volunteer:${BLAKE}`);
		const writes = await forOrg(db, orgId).select(schema.sheet_write);
		expect(writes).toHaveLength(1);
		expect(writes[0]).toMatchObject({ tab: 'People', sheet_id: p.sheet_id, kind: 'update', cells: { 'Requested buddy': 'Sammy S.' } });
		// A second save before the drain folds into the same write.
		await saveBuddyRequest(db, { id: orgId, mode: 'synced' }, BLAKE, 'Sam Sample', `volunteer:${BLAKE}`);
		const again = await forOrg(db, orgId).select(schema.sheet_write);
		expect(again).toHaveLength(1);
		expect(again[0].cells).toEqual({ 'Requested buddy': 'Sam Sample' });
	});

	test('a read before the drain keeps the request and takes the rest of the row from the workbook', async () => {
		const g = sheetsHolding(wb, compute);
		await saveBuddyRequest(db, { id: orgId, mode: 'synced' }, BLAKE, 'Sammy S.', `volunteer:${BLAKE}`);
		const id = (await person()).sheet_id!;
		// Someone edits Blake's Notes in the workbook meanwhile.
		const grid = g.wb['People'];
		const h = grid[0] as string[];
		grid.find((r) => r[h.indexOf('ID')] === id)![h.indexOf('Notes')] = 'Edited in the workbook';
		expect((await runRead(db, orgId, new Date(Date.now() + 60_000), g.fetch, { token })).ok).toBe(true);
		expect(await person()).toMatchObject({ requested_buddy: 'Sammy S.', notes: 'Edited in the workbook' });
	});

	test('the drain writes the cell, and the next read reads it back', async () => {
		const g = sheetsHolding(wb, compute);
		await saveBuddyRequest(db, { id: orgId, mode: 'synced' }, BLAKE, 'Sammy S.', `volunteer:${BLAKE}`);
		const id = (await person()).sheet_id!;
		const sent = await drainWrites(db, orgId, new Date(), g.writer);
		expect(sent).toEqual({ written: 1, failed: 0 });
		expect(peopleCell(g, id, 'Requested buddy')).toBe('Sammy S.');
		expect((await runRead(db, orgId, new Date(Date.now() + 60_000), g.fetch, { token })).ok).toBe(true);
		expect((await person()).requested_buddy).toBe('Sammy S.');
		const problems = await forOrg(db, orgId).select(schema.problem);
		expect(problems.filter((p) => p.kind === 'unknown-buddy')).toEqual([]);
	});
});

describe('a buddy request the workbook does not show yet (six-volunteer run, 2026-12-07)', () => {
	test('saved before the row had an ID, it survives the read, is sent once the ID is known, and lets go when the cell says it', async () => {
		const g = sheetsHolding(wb, compute);
		// The app has not learned Blake's row ID yet: nothing can be written.
		await forOrg(db, orgId).update(schema.person, { sheet_id: null }, eq(schema.person.source_key, BLAKE));
		await saveBuddyRequest(db, { id: orgId, mode: 'synced' }, BLAKE, 'Sammy S.', `volunteer:${BLAKE}`);
		expect(await forOrg(db, orgId).select(schema.sheet_write)).toHaveLength(0);
		expect(await person()).toMatchObject({ requested_buddy: 'Sammy S.', buddy_pending: 'Sammy S.' });
		// The read finds the row (and its ID) with a blank cell: the request stays, and is queued.
		expect((await runRead(db, orgId, new Date(Date.now() + 60_000), g.fetch, { token })).ok).toBe(true);
		const p = await person();
		expect(p).toMatchObject({ requested_buddy: 'Sammy S.', buddy_pending: 'Sammy S.' });
		expect(p.sheet_id).toBeTruthy();
		await drainWrites(db, orgId, new Date(Date.now() + 90_000), g.writer);
		expect(peopleCell(g, p.sheet_id!, 'Requested buddy')).toBe('Sammy S.');
		// The next read sees the cell: the request is the workbook's now.
		expect((await runRead(db, orgId, new Date(Date.now() + 120_000), g.fetch, { token })).ok).toBe(true);
		expect(await person()).toMatchObject({ requested_buddy: 'Sammy S.', buddy_pending: null, buddy_pending_at: null });
	});
});

describe('a buddy request with Shifts Buddy (2026-12-08)', () => {
	const NOW = new Date('2025-12-02T12:00:00Z');
	async function withBuddyColumn() {
		db = await testDb();
		const book = withPeopleIds(withBuddies(synced(), {}));
		book['Shifts'] = book['Shifts'].map((r, i) => (i === 0 ? [...r, 'Buddy'] : [...r, null]));
		orgId = await seededGroup(db, shown(book, compute));
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
	}

	test('a request queues a Shifts Buddy write on the next booking, and no People write', async () => {
		await withBuddyColumn();
		await saveBuddyRequest(db, { id: orgId, mode: 'synced' }, BLAKE, 'Avery Example', `volunteer:${BLAKE}`, false, NOW);
		const writes = await forOrg(db, orgId).select(schema.sheet_write);
		expect(writes.filter((w) => w.tab === 'People')).toEqual([]);
		expect(writes.map((w) => [w.tab, w.cells])).toEqual([['Shifts', { Buddy: 'Avery Example' }]]);
		const [next] = writes;
		const blakes = (await forOrg(db, orgId).select(schema.booking, eq(schema.booking.person_key, BLAKE))).filter((b) => b.sheet_id === next.sheet_id);
		expect(blakes).toHaveLength(1);
	});

	test('a name that matches nobody writes "Wants one" and stays in the app', async () => {
		await withBuddyColumn();
		await saveBuddyRequest(db, { id: orgId, mode: 'synced' }, BLAKE, 'Sammy S.', `volunteer:${BLAKE}`, false, NOW);
		const writes = await forOrg(db, orgId).select(schema.sheet_write);
		expect(writes.map((w) => w.cells)).toEqual([{ Buddy: 'Wants one' }]);
		expect((await person()).requested_buddy).toBe('Sammy S.');
	});
});
