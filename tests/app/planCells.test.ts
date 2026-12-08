import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { planFor, saveReturn, saveSheetPlan } from '../../src/lib/server/app/sheetPlan';
import { answer } from '../../src/lib/server/app/book';
import { myShifts } from '../../src/lib/server/app/volunteer';
import { sendReport } from '../../src/lib/server/app/report';
import { undoWithSheetLog } from '../../src/lib/server/sync/sheetLog';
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

describe('the app writes the plan to Shifts (W14)', () => {
	let g: ReturnType<typeof sheetsHolding>;
	beforeEach(async () => {
		g = await group(withPlanColumns());
	});

	test('a sheets answer writes both words on the booking row, and nothing else', async () => {
		const c = await caseysBooking();
		expect((await saveSheetPlan(db, orgId, BY, [c.key], HAVE, { now: NOW, writer: g.writer })).ok).toBe(true);
		expect(cell(g, c.id, 'Sheets plan')).toBe('Has sheets');
		// Casey has an address on People, but the app guesses no pickup from it (Dec 7): the way back waits, and stays in the app.
		expect((await planFor(db, orgId, c.key))?.return_how).toBe('later');
		expect(cell(g, c.id, 'Return plan') ?? '').toBe('');
		const writes = await forOrg(db, orgId).select(schema.sheet_write);
		expect(writes.every((w) => w.written_at)).toBe(true);
		expect(writes.flatMap((w) => Object.keys(w.cells)).sort()).toEqual(['Sheets plan']);
		// The read after sees the app's own words: nothing changes.
		const before = await planFor(db, orgId, c.key);
		expect((await read(g)).ok).toBe(true);
		expect(await planFor(db, orgId, c.key)).toEqual(before);
	});

	test('a new way back changes only the Return plan, and Undo puts the old words back', async () => {
		const c = await caseysBooking();
		await saveSheetPlan(db, orgId, BY, [c.key], HAVE, { now: NOW, writer: g.writer });
		const r = await saveReturn(db, orgId, BY, [c.key], { how: 'handover', where: null }, { now: NOW, writer: g.writer });
		expect(r.ok).toBe(true);
		expect(cell(g, c.id, 'Return plan')).toBe('Hand to organizer at shift');
		expect((await planFor(db, orgId, c.key))?.return_answered_at).not.toBeNull();
		if (!r.ok) return;
		await undoWithSheetLog(db, orgId, r.change, BY);
		expect((await planFor(db, orgId, c.key))?.return_how).toBe('later');
		// The guess is back, unanswered: the app takes its words off the cell.
		const pending = (await forOrg(db, orgId).select(schema.sheet_write)).filter((w) => !w.written_at);
		expect(pending.map((w) => w.cells)).toEqual([{ 'Return plan': '' }]);
	});

	test('put me back writes the plan on the new row, and the page lists the shift once (eight-volunteer run)', async () => {
		// Casey's booked (not pencilled) shift, as in book-synced.test.ts.
		const [lib] = (await forOrg(db, orgId).select(schema.booking, eq(schema.booking.person_key, CASEY))).filter((b) => b.shift_key === 'shift:place:sample library:2025-12-04:19:30-20:30');
		const c = { key: lib.source_key, id: rowIdOf(lib)! };
		await saveSheetPlan(db, orgId, BY, [c.key], HAVE, { now: NOW, writer: g.writer });
		const who = { by: 'volunteer:x', as: 'volunteer' as const };
		expect((await answer(db, orgId, 'America/New_York', c.key, 'cancel', who, NOW, g.writer)).ok).toBe(true);
		const back = await answer(db, orgId, 'America/New_York', c.key, 'putback', who, NOW, g.writer);
		expect(back.ok ? 'ok' : back.why).toBe('ok');
		if (!back.ok) return;
		const [nb] = await forOrg(db, orgId).select(schema.booking, eq(schema.booking.source_key, back.bookingKey));
		const id = rowIdOf(nb)!;
		expect(id).not.toBe(c.id);
		expect(cell(g, id, 'Sheets plan')).toBe('Has sheets');
		const [org] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
		const mine = (await myShifts(db, org, CASEY, NOW)).filter((m) => m.shift.key === nb.shift_key);
		expect(mine.map((m) => [m.bookingKey, m.state])).toEqual([[back.bookingKey, 'booked']]);
	});

	test("the report's \"I'll bring them to you\" is the plan's way back, on Return plan (eight-volunteer run)", async () => {
		const [lib] = (await forOrg(db, orgId).select(schema.booking, eq(schema.booking.person_key, CASEY))).filter((b) => b.shift_key === 'shift:place:sample library:2025-12-04:19:30-20:30');
		const c = { key: lib.source_key, id: rowIdOf(lib)! };
		await saveSheetPlan(db, orgId, BY, [c.key], HAVE, { now: NOW, writer: g.writer });
		const [org] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
		const after = new Date('2025-12-05T15:00:00Z');
		const r = await sendReport(db, org, CASEY, c.key, { went: 'yes', what: null, signatures: 34, back: 'bring', blank: null, place: 'good', time: null, note: null }, after, { writer: g.writer });
		expect(r).toEqual({ ok: true, next: 'thanks' });
		expect(await planFor(db, orgId, c.key)).toMatchObject({ return_how: 'handover' });
		expect((await planFor(db, orgId, c.key))?.return_answered_at).not.toBeNull();
		expect(cell(g, c.id, 'Return plan')).toBe('Hand to organizer at shift');
	});

	test('a note typed by hand in the column is never written over', async () => {
		const c = await caseysBooking();
		type(g, c.id, 'Return plan', 'ask Dennis');
		await read(g);
		await saveSheetPlan(db, orgId, BY, [c.key], HAVE, { now: NOW, writer: g.writer });
		expect(cell(g, c.id, 'Sheets plan')).toBe('Has sheets');
		expect(cell(g, c.id, 'Return plan')).toBe('ask Dennis');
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
		// The next app change goes back out over the typed words.
		await saveSheetPlan(db, orgId, BY, [c.key], HAVE, { now: NOW, writer: g.writer });
		expect(cell(g, c.id, 'Sheets plan')).toBe('Has sheets');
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
