import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { planFor, saveSheetPlan } from '../../src/lib/server/app/sheetPlan';
import { sendReport } from '../../src/lib/server/app/report';
import { queuePlanCells } from '../../src/lib/server/sync/planCells';
import { drainWrites } from '../../src/lib/server/sync/outbox';
import { runRead } from '../../src/lib/server/mirror/run';
import { rowIdOf } from '../../src/lib/server/sync/shiftCells';
import { parseReturnPlan, parseSheetsPlan, planCells } from '../../src/lib/schedule/planCells';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { sheetsHolding, shown } from '../helpers/fakeSheets';
import { syncedCompute, syncedWorkbook } from '../helpers/syncedWorkbook';
import { token } from '../mirror/google';
import type { Workbook } from '../../src/lib/workbook/shape';

type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;
const CASEY = 'email:casey@example.org';
const NOW = new Date('2025-12-02T15:00:00Z');
const BY = 'dana@example.org';
const HAVE = { has: 'have' as const, sheets: 20, deliverTo: null, wantBy: null, pickupAt: null };

describe('the plan words', () => {
	test('each answer has one word, and the word reads back', () => {
		expect(planCells({ has: 'dropoff', return_how: 'pickup' })).toEqual({ 'Sheets plan': 'Needs a drop-off', 'Return plan': 'We pick them up' });
		expect(planCells(null)).toEqual({ 'Sheets plan': '', 'Return plan': '' });
		expect(parseSheetsPlan('needs a  DROP-OFF')).toBe('dropoff');
		expect(parseSheetsPlan('Has sheets, about 20')).toBe('have');
		expect(parseSheetsPlan('Has sheetsy')).toBeNull();
		expect(parseSheetsPlan('')).toBeNull();
		expect(parseReturnPlan('Hand to organizer at shift')).toBe('handover');
		expect(parseReturnPlan('call Dennis')).toBeNull();
	});
});

/** The synced workbook with the two plan columns at the right end of Shifts. */
function withPlanColumns(): Workbook {
	const wb = syncedWorkbook();
	wb['Shifts'] = wb['Shifts'].map((r, i) => (i === 0 ? [...r, 'Sheets plan', 'Return plan'] : [...r, null, null]));
	return wb;
}

async function group(wb: Workbook) {
	vi.spyOn(console, 'log').mockImplementation(() => {});
	vi.spyOn(console, 'error').mockImplementation(() => {});
	db = await testDb();
	orgId = await seededGroup(db, shown(wb, syncedCompute));
	await db.update(schema.org).set({ mode: 'synced', petition_on: true }).where(eq(schema.org.id, orgId));
	return sheetsHolding(wb, syncedCompute);
}

/** Casey's first booking that holds a spot, with its Shifts row ID. */
async function caseysBooking() {
	const rows = await forOrg(db, orgId).select(schema.booking, eq(schema.booking.person_key, CASEY));
	const b = rows.filter((r) => schema.HOLDS_SPOT.includes(r.state) && rowIdOf(r)).sort((x, y) => x.shift_key.localeCompare(y.shift_key))[0];
	return { key: b.source_key, id: rowIdOf(b)! };
}

function cell(g: ReturnType<typeof sheetsHolding>, id: string, header: string) {
	const grid = g.wb['Shifts'];
	const h = grid[0] as string[];
	return grid.find((r) => r[h.indexOf('ID')] === id)?.[h.indexOf(header)] ?? null;
}
function type(g: ReturnType<typeof sheetsHolding>, id: string, header: string, value: string) {
	const grid = g.wb['Shifts'];
	const h = grid[0] as string[];
	grid.find((r) => r[h.indexOf('ID')] === id)![h.indexOf(header)] = value;
}
const read = (g: ReturnType<typeof sheetsHolding>) => runRead(db, orgId, new Date(Date.now() + 60_000), g.fetch, { token });

afterEach(() => vi.restoreAllMocks());

/** The plan columns plus Stack ID at the right end of Shifts (P2-18). */
function withStackId(): Workbook {
	const wb = withPlanColumns();
	wb['Shifts'] = wb['Shifts'].map((r, i) => (i === 0 ? [...r, 'Stack ID'] : [...r, null]));
	// One open Sheet log row (ID only) for a stack to claim.
	const sh = wb['Sheet log'][0] as string[];
	wb['Sheet log'].push(sh.map((h) => (h === 'ID' ? 'S0042' : null)));
	return wb;
}

/** Links the booking's stack to a made-up Sheet log row ID, as a claim does. */
async function linkStack(bookingKey: string, sheetId: string) {
	const plan = await planFor(db, orgId, bookingKey);
	await forOrg(db, orgId).update(schema.sheet_stack, { sheet_log_id: sheetId }, eq(schema.sheet_stack.id, plan!.stack_id!));
}

describe('the app writes Stack ID on Shifts, not the plan words (P2-18, 2026-12-08)', () => {
	let g: ReturnType<typeof sheetsHolding>;
	beforeEach(async () => {
		g = await group(withStackId());
	});

	test('a sheets answer writes no Sheets plan or Return plan; a linked stack writes its row ID to Stack ID', async () => {
		const c = await caseysBooking();
		expect((await saveSheetPlan(db, orgId, BY, [c.key], HAVE, { now: NOW, writer: g.writer })).ok).toBe(true);
		expect(cell(g, c.id, 'Sheets plan') ?? '').toBe('');
		expect(cell(g, c.id, 'Return plan') ?? '').toBe('');
		// An own stack has no Sheet log row yet: nothing at all is written.
		expect(await forOrg(db, orgId).select(schema.sheet_write)).toEqual([]);
		await linkStack(c.key, 'S0077');
		expect(await queuePlanCells(db, orgId, c.key)).toEqual(['Stack ID']);
		const [w] = await forOrg(db, orgId).select(schema.sheet_write);
		expect(w.cells).toEqual({ 'Stack ID': 'S0077' });
		expect(w.expect).toMatchObject({ 'Stack ID': '' });
		// Already holding the ID: nothing more.
		await drainWrites(db, orgId, NOW, g.writer, () => NOW);
		expect(cell(g, c.id, 'Stack ID')).toBe('S0077');
		expect(await queuePlanCells(db, orgId, c.key)).toEqual([]);
	});

	test('an ID typed by hand in Stack ID is never written over; the app\'s own value is', async () => {
		const c = await caseysBooking();
		await saveSheetPlan(db, orgId, BY, [c.key], HAVE, { now: NOW, writer: g.writer });
		type(g, c.id, 'Stack ID', 'S0099');
		await read(g);
		await linkStack(c.key, 'S0077');
		expect(await queuePlanCells(db, orgId, c.key)).toEqual([]);
		type(g, c.id, 'Stack ID', '');
		await read(g);
		// A read lets go of a link to a row it cannot find, so the made-up link is set again after each read.
		await linkStack(c.key, 'S0077');
		expect(await queuePlanCells(db, orgId, c.key)).toEqual(['Stack ID']);
		await drainWrites(db, orgId, NOW, g.writer, () => NOW);
		await read(g);
		await linkStack(c.key, 'S0078');
		expect(await queuePlanCells(db, orgId, c.key)).toEqual(['Stack ID']);
	});

	test('"I already have sheets" claims no row until the report has a count; then the row takes Notes "Own sheets" and the shift its Stack ID', async () => {
		const [lib] = (await forOrg(db, orgId).select(schema.booking, eq(schema.booking.person_key, CASEY))).filter((b) => b.shift_key === 'shift:place:sample library:2025-12-04:19:30-20:30');
		const c = { key: lib.source_key, id: rowIdOf(lib)! };
		await saveSheetPlan(db, orgId, BY, [c.key], HAVE, { now: NOW, writer: g.writer });
		expect((await forOrg(db, orgId).select(schema.sheet_write)).filter((w) => w.tab === 'Sheet log')).toEqual([]);
		const [org] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
		const after = new Date('2025-12-05T15:00:00Z');
		const r = await sendReport(db, org, CASEY, c.key, { went: 'yes', what: null, signatures: 34, back: 'bring', blank: null, place: 'good', time: null, note: null }, after, { writer: g.writer });
		expect(r).toEqual({ ok: true, next: 'thanks' });
		const log = (await forOrg(db, orgId).select(schema.sheet_write)).filter((w) => w.tab === 'Sheet log');
		expect(log.length).toBeGreaterThan(0);
		const claimed = log[0].sheet_id;
		expect(log.some((w) => w.cells.Notes === 'Own sheets')).toBe(true);
		expect(log.flatMap((w) => Object.keys(w.cells))).not.toContain('Signatures reported');
		expect(cell(g, c.id, 'Stack ID')).toBe(claimed);
		expect(cell(g, c.id, 'Return plan') ?? '').toBe('');
	});
});

describe('the app takes in a plan typed on Shifts (W14)', () => {
	let g: ReturnType<typeof sheetsHolding>;
	beforeEach(async () => {
		g = await group(withPlanColumns());
	});

	test('a Sheets plan typed with no plan in the app becomes the plan, answered by the workbook', async () => {
		const c = await caseysBooking();
		type(g, c.id, 'Sheets plan', 'Prints their own');
		await db.update(schema.org).set({ print_own: true }).where(eq(schema.org.id, orgId));
		expect((await read(g)).ok).toBe(true);
		const plan = await planFor(db, orgId, c.key);
		expect(plan).toMatchObject({ has: 'print', answered_by: 'workbook', return_how: 'later', return_answered_at: null });
		// The guessed way back stays in the app: nothing goes to the Return plan cell.
		const pending = (await forOrg(db, orgId).select(schema.sheet_write)).filter((w) => !w.written_at);
		expect(pending).toEqual([]);
	});

	test('a changed word replaces the kind and keeps the count', async () => {
		const c = await caseysBooking();
		await saveSheetPlan(db, orgId, BY, [c.key], HAVE, { now: NOW, writer: g.writer });
		type(g, c.id, 'Sheets plan', 'Will pick up');
		type(g, c.id, 'Return plan', 'They drop them off');
		await read(g);
		expect(await planFor(db, orgId, c.key)).toMatchObject({ has: 'pickup', sheets: 20, return_how: 'dropoff', answered_by: 'workbook' });
		// The app no longer writes the plan words back (2026-12-08): the typed words stay.
		await saveSheetPlan(db, orgId, BY, [c.key], HAVE, { now: NOW, writer: g.writer });
		expect(cell(g, c.id, 'Sheets plan')).toBe('Will pick up');
	});

	test('a drop-off typed with no address saves with none', async () => {
		const c = await caseysBooking();
		type(g, c.id, 'Sheets plan', 'Needs a drop-off');
		await read(g);
		expect(await planFor(db, orgId, c.key)).toMatchObject({ has: 'dropoff', deliver_to: null });
	});

	test('words not on the list, a blank cell, or a print in a group that does not print change nothing', async () => {
		const c = await caseysBooking();
		type(g, c.id, 'Sheets plan', 'maybe');
		await read(g);
		expect(await planFor(db, orgId, c.key)).toBeNull();
		type(g, c.id, 'Sheets plan', 'Prints their own');
		await read(g);
		expect(await planFor(db, orgId, c.key)).toBeNull();
	});

	test('a Return plan with no Sheets plan changes nothing', async () => {
		const c = await caseysBooking();
		type(g, c.id, 'Return plan', 'We pick them up');
		await read(g);
		expect(await planFor(db, orgId, c.key)).toBeNull();
	});

	test('a row with an app write the read cannot show yet is left alone', async () => {
		const c = await caseysBooking();
		await saveSheetPlan(db, orgId, BY, [c.key], HAVE, { now: NOW, writer: g.writer });
		await read(g);
		// The app changes the plan, but the write has not landed (no writer: it stays pending).
		await saveSheetPlan(db, orgId, BY, [c.key], { ...HAVE, has: 'pickup', pickupAt: 'Office' }, { now: NOW });
		await read(g);
		expect((await planFor(db, orgId, c.key))?.has).toBe('pickup');
	});
});

describe('a workbook without the columns', () => {
	test('reads and writes as before', async () => {
		const g = await group(syncedWorkbook());
		const c = await caseysBooking();
		await saveSheetPlan(db, orgId, BY, [c.key], HAVE, { now: NOW, writer: g.writer });
		expect(await forOrg(db, orgId).select(schema.sheet_write)).toEqual([]);
		expect((await read(g)).ok).toBe(true);
	});
});
