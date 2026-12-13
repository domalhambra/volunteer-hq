import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, test, vi } from 'vitest';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { saveReport, saveWayBack, sendReport } from '../../src/lib/server/app/report';
import { markAssigned, saveSheetPlan } from '../../src/lib/server/app/sheetPlan';
import { homeNumbers } from '../../src/lib/server/app/homeNumbers';
import { linkToOpenStack } from '../../src/lib/server/sync/planCells';
import { stackFacts } from '../../src/lib/server/sync/sheetLog';
import { drainWrites } from '../../src/lib/server/sync/outbox';
import { runRead } from '../../src/lib/server/mirror/run';
import type { FollowUp } from '../../src/lib/schedule/followUp';
import type { Cell, Workbook } from '../../src/lib/workbook/shape';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { sheetsHolding, shown } from '../helpers/fakeSheets';
import { syncedCompute, syncedWorkbook } from '../helpers/syncedWorkbook';
import { token } from '../mirror/google';

// Made-up rows only. Casey's Saturday booking (row id8) has the sheets plan, and its stack claimed the open
// Sheet log row S0009. Casey's Thursday booking at Sample Library (row id4) was booked by phone: no plan, no Stack ID.

let db: Awaited<ReturnType<typeof testDb>>;
let orgId: string;

afterEach(() => vi.restoreAllMocks());

const CASEY = 'email:casey@example.org';
const BY = `volunteer:${CASEY}`;
const CASEY_THU = 'row:id4';
const CASEY_SAT = 'row:id8';
const DANA = 'dana@example.org';
const SPOT = 'Sample Tenants Union';
const SR = 'Signatures reported';
const STACK = 'Stack ID';
/** Friday morning in New York, after Casey's Thursday evening shift. */
const FRI = new Date('2025-12-05T15:00:00Z');
const secs = (n: number) => new Date(FRI.getTime() + n * 1000);
const ANSWERED: FollowUp = { went: 'yes', signatures: 3, back: 'bring', blank: null, place: 'good', time: null, note: null };

const scoped = () => forOrg(db, orgId);
const group = async () => (await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0];
const bookingOf = async (key: string) => (await scoped().select(schema.booking, eq(schema.booking.source_key, key)))[0];
const writesTo = async (sheetId: string) => (await scoped().select(schema.sheet_write)).filter((w) => w.sheet_id === sheetId);
const stackOf = async () => (await scoped().select(schema.sheet_stack, eq(schema.sheet_stack.person_key, CASEY)))[0];

/** The synced workbook with Stack ID on Shifts and one open Sheet log row, S0009, in place of Casey's old row. */
function workbook(): Workbook {
	const wb = syncedWorkbook();
	wb['Shifts'] = wb['Shifts'].map((r, i) => (i === 0 ? [...r, STACK] : [...r, null]));
	const sh = wb['Sheet log'][0] as string[];
	wb['Sheet log'] = wb['Sheet log'].filter((r) => r[sh.indexOf('Circulator')] !== 'Casey Placeholder');
	wb['Sheet log'].push(sh.map((h) => (h === 'ID' ? 'S0009' : null)));
	return wb;
}

/** A synced group: `planned` gives Casey's Saturday booking a drop-off plan whose stack claims S0009. */
async function synced(opts: { planned?: boolean; edit?: (wb: Workbook) => void } = {}) {
	vi.spyOn(console, 'log').mockImplementation(() => {});
	vi.spyOn(console, 'error').mockImplementation(() => {});
	db = await testDb();
	const wb = workbook();
	opts.edit?.(wb);
	orgId = await seededGroup(db, shown(wb, syncedCompute));
	await db.update(schema.org).set({ mode: 'synced', petition_on: true, drop_spots: [{ name: SPOT, taker: null }] }).where(eq(schema.org.id, orgId));
	const g = sheetsHolding(wb, syncedCompute);
	const shiftsAt = (id: string, header: string) => {
		const grid = g.wb['Shifts'];
		const h = grid[0] as string[];
		return { row: grid.find((r) => r[h.indexOf('ID')] === id)!, col: h.indexOf(header) };
	};
	const cell = (id: string, header: string) => {
		const { row, col } = shiftsAt(id, header);
		return row?.[col] ?? null;
	};
	const setCell = (id: string, header: string, value: Cell) => {
		const { row, col } = shiftsAt(id, header);
		row[col] = value;
	};
	const logCell = (id: string, header: string) => {
		const grid = g.wb['Sheet log'];
		const h = grid[0] as string[];
		return grid.find((r) => r[h.indexOf('ID')] === id)?.[h.indexOf(header)] ?? null;
	};
	const setLogCell = (id: string, header: string, value: Cell) => {
		const grid = g.wb['Sheet log'];
		const h = grid[0] as string[];
		grid.find((r) => r[h.indexOf('ID')] === id)![h.indexOf(header)] = value;
	};
	const readAt = (at: Date) => runRead(db, orgId, at, g.fetch, { token });
	if (opts.planned !== false) await planSat(g);
	return { g, cell, setCell, logCell, setLogCell, readAt };
}

/** Casey's Saturday booking gets the drop-off plan; naming the drop spot claims S0009 for its stack. */
async function planSat(g: ReturnType<typeof sheetsHolding>) {
	await saveSheetPlan(db, orgId, DANA, [CASEY_SAT], { has: 'dropoff', sheets: 40, deliverTo: '300 Example St NE', wantBy: null, pickupAt: null }, { now: FRI, writer: g.writer });
	await markAssigned(db, orgId, DANA, CASEY_SAT, { kind: 'spot', who: SPOT, day: '2025-12-03' }, { now: FRI, writer: g.writer });
}

const caseyStep = (s: Parameters<typeof saveReport>[4], values: Parameters<typeof saveReport>[5], g: ReturnType<typeof sheetsHolding>, key = CASEY_THU, at = FRI) =>
	saveReport(db, orgId, BY, key, s, values, { now: at, writer: g.writer });

describe('a count on a booking of no stack joins the open stack (2026-12-09)', () => {
	test("one open stack: the count queues that stack's ID into the booking's Stack ID with the count, and the app keeps the link", async () => {
		const { g, cell, readAt } = await synced();
		// Before: the Saturday stack holds S0009, and the Thursday booking has no plan and no Stack ID.
		expect(await stackOf()).toMatchObject({ sheet_log_id: 'S0009', closed_at: null, unlinked_at: null });
		expect(cell('id8', STACK)).toBe('S0009');
		expect(cell('id4', STACK)).toBeNull();
		expect((await bookingOf(CASEY_THU)).stack_sheet_id).toBeNull();
		await caseyStep('went', { went: 'yes' }, g);
		expect(await caseyStep('count', { signatures: 3 }, g)).toMatchObject({ ok: true });
		const own = await writesTo('id4');
		expect(own).toHaveLength(1);
		expect(own[0].cells).toEqual({ [SR]: '3', [STACK]: 'S0009' });
		expect(own[0].expect).toMatchObject({ [STACK]: '' });
		expect(cell('id4', STACK)).toBe('S0009');
		expect(cell('id4', SR)).toBe(3);
		expect((await bookingOf(CASEY_THU)).stack_sheet_id).toBe('S0009');
		// A read after it lands keeps the link, and queues nothing more.
		expect(await readAt(secs(5))).toEqual({ ok: true });
		expect((await bookingOf(CASEY_THU)).stack_sheet_id).toBe('S0009');
		expect(await writesTo('id4')).toHaveLength(1);
		// A later syncStack sees the Thursday booking as part of the stack.
		const facts = await stackFacts(db, orgId, await stackOf());
		expect(facts.reports.map((r) => r.bookingKey)).toContain(CASEY_THU);
	});

	test("the linked report's way back rewrites the stack's Sheet log row", async () => {
		const { g, logCell } = await synced();
		const [m] = await scoped().insert(schema.member, { email: DANA, name: 'Dana Organizer', role: 'organizer' });
		await caseyStep('went', { went: 'yes' }, g);
		await caseyStep('count', { signatures: 3 }, g);
		await caseyStep('place', {}, g);
		expect(logCell('S0009', 'Who collects')).toBeNull();
		const back = await saveWayBack(db, orgId, BY, CASEY_THU, { how: 'handover', where: null, when: null, whoKey: m.id, laterBooking: null }, { now: FRI, writer: g.writer });
		expect(back).toMatchObject({ ok: true });
		expect(logCell('S0009', 'Who collects')).toBe('Dana Organizer');
	});

	test('Home counts the signatures once after the organizer counts the stack', async () => {
		const { g, setLogCell, readAt } = await synced();
		expect(await readAt(secs(1))).toEqual({ ok: true });
		const before = (await homeNumbers(db, await group(), FRI)).total;
		expect(await sendReport(db, await group(), CASEY, CASEY_THU, ANSWERED, secs(2), { writer: g.writer })).toEqual({ ok: true, next: 'thanks' });
		expect(await readAt(secs(3))).toEqual({ ok: true });
		expect((await homeNumbers(db, await group(), FRI)).total).toBe(before + 3);
		// The organizer counts the stack's 3 on its Sheet log row: the shift's 3 gives way to the count.
		setLogCell('S0009', 'Signatures counted', 3);
		expect(await readAt(secs(4))).toEqual({ ok: true });
		expect((await homeNumbers(db, await group(), FRI)).total).toBe(before + 3);
	});

	test('two open stacks with a Sheet log row: nothing is linked', async () => {
		const { g, cell } = await synced();
		await scoped().insert(schema.sheet_stack, { person_key: CASEY, sheet_log_id: 'S0010', sheets: 10, opened_at: FRI });
		await caseyStep('went', { went: 'yes' }, g);
		await caseyStep('count', { signatures: 3 }, g);
		expect((await writesTo('id4')).map((w) => w.cells)).toEqual([{ [SR]: '3' }]);
		expect(cell('id4', STACK)).toBeNull();
		expect((await bookingOf(CASEY_THU)).stack_sheet_id).toBeNull();
	});

	test('a second stack with no Sheet log row, or a closed or unlinked one, does not count', async () => {
		const { g, cell } = await synced();
		await scoped().insert(schema.sheet_stack, { person_key: CASEY, sheet_log_id: null, sheets: 10, opened_at: FRI });
		await scoped().insert(schema.sheet_stack, { person_key: CASEY, sheet_log_id: 'S0011', sheets: 10, opened_at: FRI, closed_at: FRI });
		await scoped().insert(schema.sheet_stack, { person_key: CASEY, sheet_log_id: 'S0012', sheets: 10, opened_at: FRI, unlinked_at: FRI });
		await caseyStep('went', { went: 'yes' }, g);
		await caseyStep('count', { signatures: 3 }, g);
		expect(cell('id4', STACK)).toBe('S0009');
	});

	test('no open stack: nothing is linked', async () => {
		const { g, cell } = await synced({ planned: false });
		await caseyStep('went', { went: 'yes' }, g);
		await caseyStep('count', { signatures: 3 }, g);
		expect((await writesTo('id4')).map((w) => w.cells)).toEqual([{ [SR]: '3' }]);
		expect(cell('id4', STACK)).toBeNull();
	});

	test('the open stack closed: nothing is linked', async () => {
		const { g, cell } = await synced();
		await scoped().update(schema.sheet_stack, { closed_at: FRI }, eq(schema.sheet_stack.person_key, CASEY));
		await caseyStep('went', { went: 'yes' }, g);
		await caseyStep('count', { signatures: 3 }, g);
		expect(cell('id4', STACK)).toBeNull();
	});

	test('"No, I couldn\'t go" links nothing', async () => {
		const { g, cell } = await synced();
		expect(await sendReport(db, await group(), CASEY, CASEY_THU, { ...ANSWERED, went: 'no' }, FRI, { writer: g.writer })).toEqual({ ok: true, next: 'thanks' });
		expect((await writesTo('id4')).map((w) => w.cells)).toEqual([{ Status: 'No-show' }]);
		expect(cell('id4', STACK)).toBeNull();
	});

	test('a count of none links nothing', async () => {
		const { g, cell } = await synced();
		await caseyStep('went', { went: 'yes' }, g);
		await caseyStep('none', {}, g);
		expect((await writesTo('id4')).flatMap((w) => Object.keys(w.cells))).not.toContain(STACK);
		expect(cell('id4', STACK)).toBeNull();
	});

	test('a Stack ID typed in the workbook and read is never written over', async () => {
		const { g, cell, setCell, readAt } = await synced();
		setCell('id4', STACK, 'S0077');
		expect(await readAt(secs(1))).toEqual({ ok: true });
		await caseyStep('went', { went: 'yes' }, g, CASEY_THU, secs(2));
		await caseyStep('count', { signatures: 3 }, g, CASEY_THU, secs(2));
		expect((await writesTo('id4')).flatMap((w) => Object.keys(w.cells))).not.toContain(STACK);
		expect(cell('id4', STACK)).toBe('S0077');
		expect((await bookingOf(CASEY_THU)).stack_sheet_id).toBe('S0077');
	});

	test('a Stack ID typed after the read: the write is held, not written over', async () => {
		const { g, cell, setCell } = await synced();
		setCell('id4', STACK, 'S0077');
		await caseyStep('went', { went: 'yes' }, g);
		await caseyStep('count', { signatures: 3 }, g);
		const [w] = await writesTo('id4');
		expect(w.cells[STACK]).toBe('S0009');
		expect(w.held_at).not.toBeNull();
		expect(cell('id4', STACK)).toBe('S0077');
	});

	test('a booking that already has a stack behaves as today', async () => {
		const { g, cell } = await synced();
		// The plan's own booking: its Stack ID is the plan's (R1), never linked again.
		expect(await linkToOpenStack(db, orgId, CASEY_SAT)).toBeNull();
		expect(cell('id8', STACK)).toBe('S0009');
		// A booking whose Stack ID the workbook already holds is not linked to another stack.
		await scoped().update(schema.booking, { stack_sheet_id: 'S0077' }, eq(schema.booking.source_key, CASEY_THU));
		await caseyStep('went', { went: 'yes' }, g);
		await caseyStep('count', { signatures: 3 }, g);
		expect((await writesTo('id4')).map((w) => w.cells)).toEqual([{ [SR]: '3' }]);
		expect((await bookingOf(CASEY_THU)).stack_sheet_id).toBe('S0077');
	});

	test('a moved group writes nothing and links nothing', async () => {
		const { g, cell } = await synced();
		await db.update(schema.org).set({ mode: 'moved' }).where(eq(schema.org.id, orgId));
		const before = (await scoped().select(schema.sheet_write)).length;
		await caseyStep('went', { went: 'yes' }, g);
		await caseyStep('count', { signatures: 3 }, g);
		expect(await scoped().select(schema.sheet_write)).toHaveLength(before);
		expect(cell('id4', STACK)).toBeNull();
		expect((await bookingOf(CASEY_THU)).stack_sheet_id).toBeNull();
	});

	test('a mirror group writes nothing and links nothing', async () => {
		const { g, cell } = await synced();
		await db.update(schema.org).set({ mode: 'mirror' }).where(eq(schema.org.id, orgId));
		const before = (await scoped().select(schema.sheet_write)).length;
		expect(await caseyStep('went', { went: 'yes' }, g)).toEqual({ ok: false, why: 'Change it in the workbook.' });
		expect(await linkToOpenStack(db, orgId, CASEY_THU)).toBeNull();
		expect(await scoped().select(schema.sheet_write)).toHaveLength(before);
		expect(cell('id4', STACK)).toBeNull();
	});
});

describe('a dropped stack mended by a read takes its report-linked bookings along (2026-12-09)', () => {
	/** Casey's Thursday count links the Thursday booking to S0009; then S0009 is deleted from the Sheet log. */
	async function linkedThenDeleted(edit?: (t: Awaited<ReturnType<typeof synced>>) => void) {
		const t = await synced();
		await caseyStep('went', { went: 'yes' }, t.g);
		await caseyStep('count', { signatures: 3 }, t.g);
		expect(await t.readAt(secs(1))).toEqual({ ok: true });
		expect((await bookingOf(CASEY_THU)).stack_sheet_id).toBe('S0009');
		edit?.(t);
		const log = t.g.wb['Sheet log'];
		const h = log[0] as string[];
		t.g.wb['Sheet log'] = log.filter((r) => r[h.indexOf('ID')] !== 'S0009');
		// The write log keeps the wall clock, so the read that sees the row gone runs after it.
		const later = new Date(Date.now() + 1000);
		expect(await t.readAt(later)).toEqual({ ok: true });
		await drainWrites(db, orgId, new Date(later.getTime() + 1000), t.g.writer);
		return t;
	}

	test("the report-linked booking's Stack ID follows the stack to its new row", async () => {
		const { cell } = await linkedThenDeleted();
		const stack = await stackOf();
		expect(stack).toMatchObject({ unlinked_at: null, closed_at: null });
		expect(stack.sheet_log_id).not.toBeNull();
		expect(stack.sheet_log_id).not.toBe('S0009');
		expect(cell('id8', STACK)).toBe(stack.sheet_log_id);
		expect(cell('id4', STACK)).toBe(stack.sheet_log_id);
		expect((await bookingOf(CASEY_THU)).stack_sheet_id).toBe(stack.sheet_log_id);
	});

	test('a report-linked booking alone keeps the stack wanted', async () => {
		const { cell } = await linkedThenDeleted((t) => t.setCell('id8', 'Status', 'Cancelled'));
		const stack = await stackOf();
		expect(stack).toMatchObject({ unlinked_at: null, closed_at: null });
		expect(cell('id4', STACK)).toBe(stack.sheet_log_id);
	});

	test('a Stack ID typed over the app\'s is never written over', async () => {
		const { cell } = await linkedThenDeleted((t) => t.setCell('id4', STACK, 'S0077'));
		expect(cell('id4', STACK)).toBe('S0077');
	});
});

describe('a report sent before the booking has a row ID links once the ID arrives (2026-12-09)', () => {
	const CASEY_NO_ID = 'booking:email:casey@example.org|shift:place:sample library:2025-12-04:19:30-20:30';

	test('the next read gives the ID, then queues the count and the Stack ID once', async () => {
		let row: Cell[] = [];
		let h: string[] = [];
		const { g, readAt } = await synced({
			planned: false,
			edit: (wb) => {
				h = wb['Shifts'][0] as string[];
				row = wb['Shifts'].find((r) => r[h.indexOf('ID')] === 'id4')!;
				row[h.indexOf('ID')] = '';
			}
		});
		await planSat(g);
		expect(await readAt(secs(1))).toMatchObject({ ok: true });
		const stampedId = String(row[h.indexOf('ID')] ?? '');
		expect(stampedId).not.toBe('');
		expect(await sendReport(db, await group(), CASEY, CASEY_NO_ID, ANSWERED, secs(2), { writer: g.writer })).toEqual({ ok: true, next: 'thanks' });
		expect(await writesTo(stampedId)).toEqual([]);

		expect(await readAt(secs(3))).toMatchObject({ ok: true });
		const queued = await writesTo(stampedId);
		expect(queued).toHaveLength(1);
		expect(queued[0].cells).toMatchObject({ [SR]: '3', [STACK]: 'S0009' });
		expect(await drainWrites(db, orgId, secs(4), g.writer, () => secs(4))).toMatchObject({ failed: 0 });
		expect(row[h.indexOf(STACK)]).toBe('S0009');

		// A second read queues nothing more.
		expect(await readAt(secs(5))).toMatchObject({ ok: true });
		expect(await writesTo(stampedId)).toHaveLength(1);
	});
});

describe('own-sheets volunteer with no prior Sheet log row claims one on report (audit row 22)', () => {
	test('own-sheets volunteer with sheets: null and no prior Sheet log row claims an open row and queues Shifts.Stack ID', async () => {
		const { g, cell, logCell, readAt } = await synced({ planned: false });
		await saveSheetPlan(
			db,
			orgId,
			BY,
			[CASEY_THU],
			{ has: 'have', sheets: null, deliverTo: null, wantBy: null, pickupAt: null },
			{ now: FRI, writer: g.writer }
		);
		expect(await stackOf()).toMatchObject({ sheets: null, sheet_log_id: null });
		expect(logCell('S0009', 'Circulator')).toBeNull();
		expect(cell('id4', STACK)).toBeNull();

		await caseyStep('went', { went: 'yes' }, g);
		expect(await caseyStep('count', { signatures: 3 }, g)).toMatchObject({ ok: true });

		expect(await stackOf()).toMatchObject({ sheets: null, sheet_log_id: 'S0009' });
		expect(logCell('S0009', 'Circulator')).toBe('Casey Placeholder');
		expect(logCell('S0009', 'Sheets')).toBeNull();
		expect(logCell('S0009', 'Notes')).toBe('Own sheets');
		expect(cell('id4', STACK)).toBe('S0009');
		expect((await writesTo('id4')).some((w) => w.cells[STACK] === 'S0009')).toBe(true);

		// A subsequent read picks up Shifts.Stack ID and keeps the link (wall clock matches flush's written_at).
		expect(await readAt(new Date(Date.now() + 1000))).toEqual({ ok: true });
		expect(await stackOf()).toMatchObject({ sheet_log_id: 'S0009' });
		expect((await bookingOf(CASEY_THU)).stack_sheet_id).toBe('S0009');
	});

	test('a hand-typed Sheet log row with a blank ID: after a read stamps it, linkable links the volunteer stack to it', async () => {
		let typedRow: Cell[] = [];
		let sh: string[] = [];
		const { g, cell, logCell, readAt } = await synced({
			planned: false,
			edit: (wb) => {
				sh = wb['Sheet log'][0] as string[];
				typedRow = sh.map((h) => (h === 'ID' ? '' : h === 'Circulator' ? 'Casey Placeholder' : h === 'Sheets' ? 12 : null));
				wb['Sheet log'].push(typedRow);
			}
		});
		expect(await readAt(secs(1))).toEqual({ ok: true });
		const stampedId = String(typedRow[sh.indexOf('ID')] ?? '');
		expect(stampedId).toMatch(/^[A-Z][A-Z0-9]{11}$/);

		await saveSheetPlan(
			db,
			orgId,
			BY,
			[CASEY_THU],
			{ has: 'have', sheets: null, deliverTo: null, wantBy: null, pickupAt: null },
			{ now: secs(2), writer: g.writer }
		);
		await caseyStep('went', { went: 'yes' }, g, CASEY_THU, secs(2));
		expect(await caseyStep('count', { signatures: 3 }, g, CASEY_THU, secs(2))).toMatchObject({ ok: true });

		expect(await stackOf()).toMatchObject({ sheet_log_id: stampedId });
		expect(logCell(stampedId, 'Notes')).toBe('Own sheets');
		expect(logCell('S0009', 'Circulator')).toBeNull();
		expect(cell('id4', STACK)).toBe(stampedId);
	});

	test('no open row left: adds a Sheet log row with an ID in the new format', async () => {
		const { g, cell, logCell, readAt } = await synced({
			planned: false,
			edit: (wb) => {
				wb['Sheet log'] = wb['Sheet log'].slice(0, -1);
			}
		});
		expect(await scoped().select(schema.sheet_log_open)).toEqual([]);
		await saveSheetPlan(
			db,
			orgId,
			BY,
			[CASEY_THU],
			{ has: 'have', sheets: null, deliverTo: null, wantBy: null, pickupAt: null },
			{ now: FRI, writer: g.writer }
		);
		await caseyStep('went', { went: 'yes' }, g);
		expect(await caseyStep('count', { signatures: 3 }, g)).toMatchObject({ ok: true });

		const stack = await stackOf();
		const id = stack.sheet_log_id!;
		expect(id).toMatch(/^[A-Z][A-Z0-9]{11}$/);
		expect(id).not.toMatch(/^S\d+$/);
		expect(logCell(id, 'Circulator')).toBe('Casey Placeholder');
		expect(logCell(id, 'Sheets')).toBeNull();
		expect(logCell(id, 'Notes')).toBe('Own sheets');
		expect(cell('id4', STACK)).toBe(id);

		expect(await readAt(new Date(Date.now() + 1000))).toEqual({ ok: true });
		expect((await bookingOf(CASEY_THU)).stack_sheet_id).toBe(id);
	});

	test('a count of 0 claims no Sheet log row', async () => {
		const { g, cell, logCell } = await synced({ planned: false });
		await saveSheetPlan(
			db,
			orgId,
			BY,
			[CASEY_THU],
			{ has: 'have', sheets: null, deliverTo: null, wantBy: null, pickupAt: null },
			{ now: FRI, writer: g.writer }
		);
		await caseyStep('went', { went: 'yes' }, g);
		expect(await caseyStep('count', { signatures: 0 }, g)).toMatchObject({ ok: true });

		expect(await stackOf()).toMatchObject({ sheets: null, sheet_log_id: null });
		expect(logCell('S0009', 'Circulator')).toBeNull();
		expect(cell('id4', STACK)).toBeNull();
		expect((await writesTo('id4')).map((w) => w.cells)).toEqual([{ Status: 'Confirmed with sheets' }, { [SR]: '0' }]);
		expect((await scoped().select(schema.sheet_write)).filter((w) => w.tab === 'Sheet log')).toEqual([]);
	});

	test('an open row already held by another stack is skipped, not taken', async () => {
		const { g, cell, logCell } = await synced({
			planned: false,
			edit: (wb) => {
				const sh = wb['Sheet log'][0] as string[];
				wb['Sheet log'].push(sh.map((h) => (h === 'ID' ? 'S0010' : null)));
			}
		});
		await scoped().insert(schema.sheet_stack, { person_key: 'email:blake@example.org', sheet_log_id: 'S0009', sheets: 10, opened_at: FRI });
		await saveSheetPlan(
			db,
			orgId,
			BY,
			[CASEY_THU],
			{ has: 'have', sheets: null, deliverTo: null, wantBy: null, pickupAt: null },
			{ now: FRI, writer: g.writer }
		);
		await caseyStep('went', { went: 'yes' }, g);
		expect(await caseyStep('count', { signatures: 3 }, g)).toMatchObject({ ok: true });

		expect(logCell('S0009', 'Circulator')).toBeNull();
		expect(await stackOf()).toMatchObject({ sheets: null, sheet_log_id: 'S0010' });
		expect(logCell('S0010', 'Circulator')).toBe('Casey Placeholder');
		expect(logCell('S0010', 'Notes')).toBe('Own sheets');
		expect(cell('id4', STACK)).toBe('S0010');
	});
});
