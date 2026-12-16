import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, test, vi } from 'vitest';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { takeSpots } from '../../src/lib/server/app/book';
import { requestSheets } from '../../src/lib/server/app/sheetRequest';
import { saveSheetPlan } from '../../src/lib/server/app/sheetPlan';
import { saveWayBack, sendReport } from '../../src/lib/server/app/report';
import { drainWrites } from '../../src/lib/server/sync/outbox';
import { headerNames, SCHEDULED_HEADER, type Cell, type Workbook } from '../../src/lib/workbook/shape';
import type { FollowUp } from '../../src/lib/schedule/followUp';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { sheetsHolding, shown } from '../helpers/fakeSheets';
import { syncedCompute, syncedWorkbook } from '../helpers/syncedWorkbook';

/**
 * Dom's guard (2026-12-09): Drop-off/pickup scheduled (Sheet log E, once Plan
 * to deliver) is the organizer's alone. Its date confirms the stack's shifts
 * through the workbook's script, so no volunteer path may write it: booking
 * with a sheets answer, "I need more sheets", Change (a new sheets answer), and
 * the after-shift report. Each path runs against a synced group's made-up
 * workbook, under the new header and under the old one, and fails if any write
 * names the column or the column's cells change.
 *
 * The same paths never write Signatures counted (the collector's own count at
 * pickup) or Signatures verified (the official count, final): L-18, Dom
 * 2026-12-09. The app only reads them (`bestCount`).
 */

type Db = Awaited<ReturnType<typeof testDb>>;
const ZONE = 'America/New_York';
const LOG = 'Sheet log';
const AVERY = 'email:avery@example.org';
const DEVON = 'email:devon@example.org';
const CASEY = 'email:casey@example.org';
/** Friday 7 to 8 am and 4 to 6 pm at Test Plaza: open rows in the synced workbook. */
const PLAZA_EARLY = 'shift:place:test plaza:2025-12-05:07:00-08:00';
const PLAZA_LATE = 'shift:place:test plaza:2025-12-05:16:00-18:00';
/** Casey's Thursday shift, row id4. */
const CASEY_THU = 'row:id4';
const DANA = 'dana@example.org';
const TUE = new Date('2025-12-02T15:00:00Z');
const FRI = new Date('2025-12-05T15:00:00Z');
const at = (base: Date, n: number) => new Date(base.getTime() + n * 60_000);
const ANSWERED: FollowUp = { went: 'yes', signatures: 3, back: 'bring', blank: null, place: 'good', time: null, note: null };

afterEach(() => vi.restoreAllMocks());

/** Every name the column goes by. */
const SCHEDULED_NAMES = headerNames(LOG, SCHEDULED_HEADER);
/** The two count columns, typed by people only, under every name each goes by. */
const COUNT_NAMES = ['Signatures counted', 'Signatures verified'].map((h) => headerNames(LOG, h));

async function group(wb: Workbook) {
	vi.spyOn(console, 'log').mockImplementation(() => {});
	vi.spyOn(console, 'error').mockImplementation(() => {});
	const db: Db = await testDb();
	const orgId = await seededGroup(db, shown(wb, syncedCompute));
	await db.update(schema.org).set({ mode: 'synced', petition_on: true }).where(eq(schema.org.id, orgId));
	const g = sheetsHolding(wb, syncedCompute);
	const scoped = forOrg(db, orgId);
	const theGroup = async () => (await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0];
	const logWrites = async () => (await scoped.select(schema.sheet_write)).filter((w) => w.tab === LOG);
	/** One column of the fake workbook's Sheet log, by row ID, under whichever name it has. */
	const columnOf = (names: string[]) => {
		const grid = g.wb[LOG];
		const h = grid[0] as string[];
		const col = h.findIndex((x) => names.includes(x));
		expect(col).toBeGreaterThanOrEqual(0);
		return Object.fromEntries(grid.slice(1).map((r) => [String(r[h.indexOf('ID')] ?? ''), (r[col] ?? null) as Cell]));
	};
	const drain = (now: Date) => drainWrites(db, orgId, now, g.writer, () => now);
	const scheduledColumn = () => columnOf(SCHEDULED_NAMES);
	const countColumns = () => COUNT_NAMES.map(columnOf);
	return { db, orgId, g, scoped, theGroup, logWrites, scheduledColumn, countColumns, drain };
}

// The old header (Plan to deliver) left with the changeover cleanup (D9-36): a workbook under it does not read.
const WORKBOOKS: [string, () => Workbook][] = [['the new header', () => syncedWorkbook()]];

describe.each(WORKBOOKS)('no volunteer path writes Drop-off/pickup scheduled, Signatures counted or Signatures verified, under %s', (_name, workbook) => {
	test('booking with a sheets answer, I need more sheets, Change and the report', async () => {
		const wb = workbook();
		// A verified count typed on a stack that is back, so the verified column has a cell to keep.
		const lh = wb[LOG][0] as string[];
		wb[LOG].find((r) => r[lh.indexOf('ID')] === 'S0001')![lh.indexOf('Signatures verified')] = 29;
		const t = await group(wb);
		const before = t.scheduledColumn();
		const countsBefore = t.countColumns();
		expect(Object.values(countsBefore[0])).toContain(31);
		expect(Object.values(countsBefore[1])).toContain(29);
		const seen: Record<string, number> = {};
		const step = async (path: string, run: () => Promise<unknown>, now: Date) => {
			const n = (await t.logWrites()).length;
			await run();
			await t.drain(now);
			seen[path] = (await t.logWrites()).length - n;
		};

		// Booking: a drop-off and a pickup, each with a day the volunteer could want.
		await step(
			'booking',
			async () => {
				const drop = await takeSpots(t.db, t.orgId, ZONE, { personKey: DEVON, shiftKeys: [PLAZA_EARLY], sheets: { have: false, count: 5, how: 'dropoff' }, by: `volunteer:${DEVON}`, now: TUE, writer: t.g.writer });
				expect(drop.booked).toEqual([PLAZA_EARLY]);
				const pick = await takeSpots(t.db, t.orgId, ZONE, { personKey: AVERY, shiftKeys: [PLAZA_LATE], sheets: { have: false, count: 6, how: 'pickup' }, by: `volunteer:${AVERY}`, now: at(TUE, 1), writer: t.g.writer });
				expect(pick.booked).toEqual([PLAZA_LATE]);
			},
			at(TUE, 2)
		);

		// Own-time sheet requests: a drop-off and a pickup.
		await step(
			'own-time requests',
			async () => {
				await requestSheets(t.db, await t.theGroup(), CASEY, { count: 7, how: 'dropoff', returnHow: 'bring', backBy: '2025-12-19' }, at(TUE, 3), t.g.writer);
				await requestSheets(t.db, await t.theGroup(), DEVON, { count: 9, how: 'pickup', returnHow: 'bring', backBy: '2025-12-19' }, at(TUE, 4), t.g.writer);
			},
			at(TUE, 5)
		);

		// Change: Devon's new answer names a day wanted and a place.
		await step(
			'change',
			async () => {
				const b = (await t.scoped.select(schema.booking, eq(schema.booking.person_key, DEVON))).find((x) => x.shift_key === PLAZA_EARLY)!;
				const done = await saveSheetPlan(t.db, t.orgId, `volunteer:${DEVON}`, [b.source_key], { has: 'dropoff', sheets: 12, deliverTo: '12 Sample St NE', wantBy: '2025-12-04', pickupAt: null }, { now: at(TUE, 6), writer: t.g.writer });
				expect(done).toMatchObject({ ok: true });
			},
			at(TUE, 7)
		);

		// The report: Casey's Thursday shift (answered as a pickup first, so it has a stack), then its way back handed to a member.
		const plan = await saveSheetPlan(t.db, t.orgId, `volunteer:${CASEY}`, [CASEY_THU], { has: 'pickup', sheets: 4, deliverTo: null, wantBy: '2025-12-03', pickupAt: 'Campaign office' }, { now: at(TUE, 8), writer: t.g.writer });
		expect(plan).toMatchObject({ ok: true });
		await t.drain(at(TUE, 9));
		await step(
			'report',
			async () => {
				expect(await sendReport(t.db, await t.theGroup(), CASEY, CASEY_THU, ANSWERED, FRI, { writer: t.g.writer })).toMatchObject({ ok: true });
				const [m] = await t.scoped.insert(schema.member, { email: DANA, name: 'Dana Organizer', role: 'organizer' });
				const back = await saveWayBack(t.db, t.orgId, `volunteer:${CASEY}`, CASEY_THU, { how: 'handover', where: null, when: null, whoKey: m.id, laterBooking: null }, { now: at(FRI, 1), writer: t.g.writer });
				expect(back).toMatchObject({ ok: true });
			},
			at(FRI, 2)
		);

		// Each path wrote to the Sheet log, so the guard is not vacuous.
		expect(seen).toEqual({ booking: expect.any(Number), 'own-time requests': expect.any(Number), change: expect.any(Number), report: expect.any(Number) });
		for (const [path, n] of Object.entries(seen)) expect(n, path).toBeGreaterThan(0);

		// No write names the column, under any of its names, and its cells are as they were.
		for (const w of await t.logWrites()) for (const name of SCHEDULED_NAMES) expect(name in w.cells, `${w.record_key} wrote ${name}`).toBe(false);
		// A row the app added has the column blank.
		const after = t.scheduledColumn();
		expect(after).toEqual(Object.fromEntries(Object.keys(after).map((id) => [id, before[id] ?? null])));

		// Nor Signatures counted or Signatures verified (L-18): no write names either, and their cells are as they were.
		for (const w of await t.logWrites()) for (const name of COUNT_NAMES.flat()) expect(name in w.cells, `${w.record_key} wrote ${name}`).toBe(false);
		t.countColumns().forEach((col, i) => expect(col).toEqual(Object.fromEntries(Object.keys(col).map((id) => [id, countsBefore[i][id] ?? null]))));
	});
});
