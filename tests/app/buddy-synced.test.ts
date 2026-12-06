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
		expect(problems.filter((p) => p.kind === 'unknown-buddy')).toHaveLength(1);
	});
});
