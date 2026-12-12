import { and, eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { answer, JUST_TAKEN, placePerson, takeSpots } from '../../src/lib/server/app/book';
import { openSpots } from '../../src/lib/server/app/volunteer';
import { drainWrites, queueWrite } from '../../src/lib/server/sync/outbox';
import { appendRow, type Cells } from '../../src/lib/server/sync/sheets';
import type { Workbook } from '../../src/lib/workbook/shape';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { sheetsHolding, shown } from '../helpers/fakeSheets';
import { syncedCompute as compute, syncedWorkbook as synced } from '../helpers/syncedWorkbook';
import { SHEET_ID, token } from '../mirror/google';

type Db = Awaited<ReturnType<typeof testDb>>;
const ZONE = 'America/New_York';
const NOW = new Date('2025-12-02T12:00:00Z');
const min = (n: number) => new Date(NOW.getTime() + n * 60_000);

const AVERY = 'email:avery@example.org';
const CASEY = 'email:casey@example.org';
const MARKET_THU = 'shift:place:example market:2025-12-04:09:00-12:00';
const LIBRARY = 'shift:place:sample library:2025-12-04:19:30-20:30';
const PLAZA_LATE = 'shift:place:test plaza:2025-12-05:16:00-18:00';
const PLAZA_EARLY = 'shift:place:test plaza:2025-12-05:07:00-08:00';

let db: Db;
let orgId: string;
let wb: Workbook;

beforeEach(async () => {
	vi.spyOn(console, 'log').mockImplementation(() => {});
	vi.spyOn(console, 'error').mockImplementation(() => {});
	db = await testDb();
	wb = synced();
	orgId = await seededGroup(db, shown(wb, compute));
	await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
});
afterEach(() => vi.restoreAllMocks());

const writes = () => forOrg(db, orgId).select(schema.sheet_write);
const group = async () => (await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0];
const cellOf = (g: ReturnType<typeof sheetsHolding>, id: string, header: string) => {
	const grid = g.wb['Shifts'];
	const h = grid[0] as string[];
	return grid.find((r) => r[h.indexOf('ID')] === id)?.[h.indexOf(header)];
};

describe('Row 12: safer spot writes', () => {
	test('W-1: fillOpenRow expects Status blank and holds when Status was already set in the sheet', async () => {
		const g = sheetsHolding(wb, compute);
		const grid = g.wb['Shifts'];
		const h = grid[0] as string[];
		// Status was written in the sheet while Volunteer is still blank.
		grid.find((r) => r[h.indexOf('ID')] === 'open1')![h.indexOf('Status')] = 'Cancelled';
		// Pre-check is unreachable so booking proceeds to queue and drain.
		const writer = { ...g.writer, checkRow: async () => ({ ok: false as const, why: 'google-error' as const }) };

		const res = await placePerson(db, orgId, ZONE, {
			personKey: CASEY,
			shiftKey: PLAZA_LATE,
			source: 'volunteer',
			by: `volunteer:${CASEY}`,
			now: NOW,
			writer
		});
		expect(res.ok).toBe(true);
		const [w] = await writes();
		expect(w.expect).toMatchObject({ Volunteer: '', Status: '' });
		expect(w.held_at).not.toBeNull();
		expect(w.written_at).toBeNull();
		// Sheet row was not overwritten.
		expect(cellOf(g, 'open1', 'Volunteer') ?? '').toBe('');
		expect(cellOf(g, 'open1', 'Status')).toBe('Cancelled');
	});

	test('W-3: cancel goes through when Status changed from Tentative to Confirmed, sheets scheduled', async () => {
		const g = sheetsHolding(wb, compute);
		const grid = g.wb['Shifts'];
		const h = grid[0] as string[];
		// Workbook email script moved Casey's shift from Tentative to Confirmed, sheets scheduled.
		grid.find((r) => r[h.indexOf('ID')] === 'id4')![h.indexOf('Status')] = 'Confirmed, sheets scheduled';

		const res = await answer(db, orgId, ZONE, 'row:id4', 'cancel', { by: `volunteer:${CASEY}`, as: 'volunteer' }, NOW, g.writer);
		expect(res.ok).toBe(true);
		const cancelWrite = (await writes()).find((w) => w.kind === 'update' && w.sheet_id === 'id4')!;
		expect(cancelWrite.expect).toMatchObject({ Volunteer: 'Casey Placeholder' });
		expect(cancelWrite.expect).not.toHaveProperty('Status');
		expect(cancelWrite.held_at).toBeNull();
		expect(cancelWrite.written_at).not.toBeNull();
		expect(cellOf(g, 'id4', 'Status')).toBe('Cancelled');
	});

	test('W-3: cancel goes through when Status changed from Tentative to Confirmed with sheets', async () => {
		const g = sheetsHolding(wb, compute);
		const grid = g.wb['Shifts'];
		const h = grid[0] as string[];
		// Organizer typed Confirmed with sheets on Casey's row before the volunteer cancelled.
		grid.find((r) => r[h.indexOf('ID')] === 'id4')![h.indexOf('Status')] = 'Confirmed with sheets';

		const res = await answer(db, orgId, ZONE, 'row:id4', 'cancel', { by: `volunteer:${CASEY}`, as: 'volunteer' }, NOW, g.writer);
		expect(res.ok).toBe(true);
		const cancelWrite = (await writes()).find((w) => w.kind === 'update' && w.sheet_id === 'id4')!;
		expect(cancelWrite.expect).not.toHaveProperty('Status');
		expect(cancelWrite.held_at).toBeNull();
		expect(cancelWrite.written_at).not.toBeNull();
		expect(cellOf(g, 'id4', 'Status')).toBe('Cancelled');
	});

	test('W-3: cancel is held when Status in the sheet is Rescheduled', async () => {
		const g = sheetsHolding(wb, compute);
		const grid = g.wb['Shifts'];
		const h = grid[0] as string[];
		grid.find((r) => r[h.indexOf('ID')] === 'id4')![h.indexOf('Status')] = 'Rescheduled';

		const res = await answer(db, orgId, ZONE, 'row:id4', 'cancel', { by: `volunteer:${CASEY}`, as: 'volunteer' }, NOW, g.writer);
		expect(res.ok).toBe(true);
		const cancelWrite = (await writes()).find((w) => w.kind === 'update' && w.sheet_id === 'id4')!;
		expect(cancelWrite.expect).not.toHaveProperty('Status');
		expect(cancelWrite.held_at).not.toBeNull();
		expect(cancelWrite.written_at).toBeNull();
		expect(cancelWrite.last_error).toBe('edited');
		expect(cellOf(g, 'id4', 'Status')).toBe('Rescheduled');
	});

	test.each(['Went', 'No-show', 'Cancelled'] as const)(
		'W-3: cancel is held when Status in the sheet is %s',
		async (liveStatus) => {
			const g = sheetsHolding(wb, compute);
			const grid = g.wb['Shifts'];
			const h = grid[0] as string[];
			grid.find((r) => r[h.indexOf('ID')] === 'id4')![h.indexOf('Status')] = liveStatus;

			const res = await answer(db, orgId, ZONE, 'row:id4', 'cancel', { by: `volunteer:${CASEY}`, as: 'volunteer' }, NOW, g.writer);
			expect(res.ok).toBe(true);
			const cancelWrite = (await writes()).find((w) => w.kind === 'update' && w.sheet_id === 'id4')!;
			expect(cancelWrite.expect).not.toHaveProperty('Status');
			expect(cancelWrite.held_at).not.toBeNull();
			expect(cancelWrite.written_at).toBeNull();
			expect(cellOf(g, 'id4', 'Status')).toBe(liveStatus);
		}
	);

	test('W-4: synced putback runs verifyOpenRows first and refuses when the reopened row was taken in the sheet', async () => {
		const g = sheetsHolding(wb, compute);
		const took = await takeSpots(db, orgId, ZONE, {
			personKey: CASEY,
			shiftKeys: [PLAZA_EARLY],
			sheets: { have: false, count: 5, how: 'pickup' },
			by: `volunteer:${CASEY}`,
			now: NOW,
			writer: g.writer
		});
		expect(took.booked).toEqual([PLAZA_EARLY]);
		const cancelled = await answer(db, orgId, ZONE, 'row:open2', 'cancel', { by: `volunteer:${CASEY}`, as: 'volunteer' }, min(1), g.writer);
		expect(cancelled.ok).toBe(true);
		const [shift] = await forOrg(db, orgId).select(schema.shift, eq(schema.shift.source_key, PLAZA_EARLY));
		const reopenedId = (shift.open_sheet_ids ?? []).find((id) => id !== 'open2')!;
		expect(reopenedId).toBeTruthy();

		// Someone else takes the reopened row directly in the workbook before putback.
		const grid = g.wb['Shifts'];
		const h = grid[0] as string[];
		const row = grid.find((r) => r[h.indexOf('ID')] === reopenedId)!;
		row[h.indexOf('Volunteer')] = 'Avery Example';
		row[h.indexOf('Status')] = 'Tentative';

		const checked: string[] = [];
		const spyWriter = {
			...g.writer,
			checkRow: async (id: string, tab: string, rowId: string, cells: Cells, opts?: Parameters<typeof g.writer.checkRow>[4]) => {
				checked.push(rowId);
				return g.writer.checkRow(id, tab, rowId, cells, opts);
			}
		};

		const back = await answer(db, orgId, ZONE, 'row:open2', 'putback', { by: `volunteer:${CASEY}`, as: 'volunteer' }, min(2), spyWriter);
		expect(checked).toContain(reopenedId);
		expect(back).toEqual({ ok: false, why: JUST_TAKEN });
		expect(cellOf(g, reopenedId, 'Volunteer')).toBe('Avery Example');
		const liveBookings = (
			await forOrg(db, orgId).select(schema.booking, and(eq(schema.booking.person_key, CASEY), eq(schema.booking.shift_key, PLAZA_EARLY)))
		).filter((b) => schema.HOLDS_SPOT.includes(b.state));
		expect(liveBookings).toEqual([]);
	});

	test('W-4: synced putback keeps Confirmed with sheets when the booking had Confirmed with sheets before cancel', async () => {
		const g = sheetsHolding(wb, compute);
		// Avery's row id2 on MARKET_THU was read from the workbook with Status: Confirmed with sheets.
		expect(cellOf(g, 'id2', 'Status')).toBe('Confirmed with sheets');
		const cancelled = await answer(db, orgId, ZONE, 'row:id2', 'cancel', { by: `volunteer:${AVERY}`, as: 'volunteer' }, NOW, g.writer);
		expect(cancelled.ok).toBe(true);

		const back = await answer(db, orgId, ZONE, 'row:id2', 'putback', { by: `volunteer:${AVERY}`, as: 'volunteer' }, min(1), g.writer);
		expect(back.ok).toBe(true);
		if (!back.ok) throw new Error(back.why);
		const newId = back.bookingKey.replace(/^row:/, '');
		expect(cellOf(g, newId, 'Volunteer')).toBe('Avery Example');
		expect(cellOf(g, newId, 'Status')).toBe('Confirmed with sheets');
		const [rebooked] = await forOrg(db, orgId).select(schema.booking, eq(schema.booking.source_key, back.bookingKey));
		expect(rebooked.state).toBe('confirmed');

		// Also verify a freshly booked Confirmed with sheets row (takeSpots with sheets.have) keeps Confirmed with sheets on putback.
		const took = await takeSpots(db, orgId, ZONE, {
			personKey: CASEY,
			shiftKeys: [PLAZA_EARLY],
			sheets: { have: true },
			by: `volunteer:${CASEY}`,
			now: min(2),
			writer: g.writer
		});
		expect(took.booked).toEqual([PLAZA_EARLY]);
		expect((await answer(db, orgId, ZONE, 'row:open2', 'cancel', { by: `volunteer:${CASEY}`, as: 'volunteer' }, min(3), g.writer)).ok).toBe(true);
		const back2 = await answer(db, orgId, ZONE, 'row:open2', 'putback', { by: `volunteer:${CASEY}`, as: 'volunteer' }, min(4), g.writer);
		expect(back2.ok).toBe(true);
		if (!back2.ok) throw new Error(back2.why);
		const newId2 = back2.bookingKey.replace(/^row:/, '');
		expect(cellOf(g, newId2, 'Status')).toBe('Confirmed with sheets');
		const [rebooked2] = await forOrg(db, orgId).select(schema.booking, eq(schema.booking.source_key, back2.bookingKey));
		expect(rebooked2.state).toBe('confirmed');
	});

	test('W-39: a held cancel whose reopen append gives up never leaves a phantom open row on the shift', async () => {
		const g = sheetsHolding(wb, compute);
		const grid = g.wb['Shifts'];
		const h = grid[0] as string[];
		const idCol = h.indexOf('ID');
		// Partial sort swaps id4 and id2 so the cancel write is held as changed and the reopen append waits forever.
		const a = grid.findIndex((r) => r[idCol] === 'id4');
		const b = grid.findIndex((r) => r[idCol] === 'id2');
		[grid[a][idCol], grid[b][idCol]] = [grid[b][idCol], grid[a][idCol]];

		const cancelled = await answer(db, orgId, ZONE, 'row:id4', 'cancel', { by: `volunteer:${CASEY}`, as: 'volunteer' }, NOW, g.writer);
		expect(cancelled.ok).toBe(true);
		const appendWrite = (await writes()).find((w) => w.kind === 'append')!;
		expect(appendWrite).toBeTruthy();
		expect(appendWrite.written_at).toBeNull();

		// While waiting, the synthetic row ID must not be advertised as an open row.
		const [shiftWhileWaiting] = await forOrg(db, orgId).select(schema.shift, eq(schema.shift.source_key, LIBRARY));
		expect(shiftWhileWaiting.open_sheet_ids ?? []).not.toContain(appendWrite.sheet_id);

		// Drive the append through 5 tries until it gives up.
		for (const m of [1, 3, 7, 15]) {
			await drainWrites(db, orgId, min(m), g.writer, () => min(m));
		}
		const [givenUp] = await forOrg(db, orgId).select(schema.sheet_write, eq(schema.sheet_write.id, appendWrite.id));
		expect(givenUp.given_up_at).not.toBeNull();

		const [shiftAfterGiveUp] = await forOrg(db, orgId).select(schema.shift, eq(schema.shift.source_key, LIBRARY));
		expect(shiftAfterGiveUp.open_sheet_ids ?? []).not.toContain(appendWrite.sheet_id);
		const offered = await openSpots(db, (await group())!, NOW, 14, AVERY);
		expect(offered.find((s) => s.key === LIBRARY)).toBeUndefined();
	});

	test('W-39: a delayed reopen append advertises its open row once the append lands', async () => {
		const g = sheetsHolding(wb, compute);
		// First drain times out on both cancel and append; neither lands yet.
		const timeoutWriter = {
			writeRow: async () => ({ ok: false as const, why: 'timeout' as const }),
			appendRow: async () => ({ ok: false as const, why: 'timeout' as const })
		};
		expect((await answer(db, orgId, ZONE, 'row:id4', 'cancel', { by: `volunteer:${CASEY}`, as: 'volunteer' }, NOW, timeoutWriter)).ok).toBe(true);
		const appendWrite = (await writes()).find((w) => w.kind === 'append')!;
		const [beforeLand] = await forOrg(db, orgId).select(schema.shift, eq(schema.shift.source_key, LIBRARY));
		expect(beforeLand.open_sheet_ids ?? []).not.toContain(appendWrite.sheet_id);

		// Next drain lands both cancel and reopen append: now open_sheet_ids includes the new row.
		expect(await drainWrites(db, orgId, min(1), g.writer, () => min(1))).toEqual({ written: 2, failed: 0 });
		const [afterLand] = await forOrg(db, orgId).select(schema.shift, eq(schema.shift.source_key, LIBRARY));
		expect(afterLand.open_sheet_ids ?? []).toContain(appendWrite.sheet_id);
	});

	test('W-40: appendRow retry after a timeout checks the ID column and does not add a second open row', async () => {
		const g = sheetsHolding(wb, compute);
		const h = g.wb['Shifts'][0] as string[];
		const idCol = h.indexOf('ID');
		const dateCol = h.indexOf('Date');

		// Case A: full append landed on first try, then response timed out.
		await queueWrite(db, orgId, {
			tab: 'Shifts',
			sheetId: 'reopenA',
			kind: 'append',
			recordKey: 'row:reopenA',
			cells: { Date: '2025-12-05', Start: '4pm', End: '6pm', Location: 'Test Plaza' }
		});
		let timedOutOnce = false;
		const timeoutAfterLand = {
			...g.writer,
			appendRow: (async (...args: Parameters<typeof appendRow>) => {
				const res = await g.writer.appendRow(...args);
				if (!timedOutOnce) {
					timedOutOnce = true;
					return { ok: false as const, why: 'timeout' as const };
				}
				return res;
			}) as typeof appendRow
		};
		await drainWrites(db, orgId, NOW, timeoutAfterLand, () => NOW);
		expect(await drainWrites(db, orgId, min(1), timeoutAfterLand, () => min(1))).toEqual({ written: 1, failed: 0 });
		expect(g.wb['Shifts'].filter((r) => r[idCol] === 'reopenA')).toHaveLength(1);

		// Case B: RAW batch (ID, Start, End, Location) landed, then USER_ENTERED Date batch timed out.
		let postCalls = 0;
		const halfTimeoutFetch = (async (input: string | URL | Request, init?: RequestInit) => {
			if (String(input).includes('values:batchUpdate')) {
				postCalls++;
				if (postCalls === 2) {
					// Simulate timeout on the second (USER_ENTERED Date) batch.
					throw new DOMException('timed out', 'TimeoutError');
				}
			}
			return g.fetch(input, init);
		}) as typeof fetch;

		const firstTry = await appendRow(
			SHEET_ID,
			'Shifts',
			'reopenB',
			{ Date: '2025-12-05', Start: '4pm', End: '6pm', Location: 'Test Plaza' },
			{ token, fetch: halfTimeoutFetch }
		);
		expect(firstTry.ok).toBe(false);
		expect(g.wb['Shifts'].filter((r) => r[idCol] === 'reopenB')).toHaveLength(1);
		expect(g.wb['Shifts'].find((r) => r[idCol] === 'reopenB')![dateCol]).toBeNull();

		// Retry finds reopenB in the ID column, fills Date on that same row, and adds no second row.
		const retry = await appendRow(
			SHEET_ID,
			'Shifts',
			'reopenB',
			{ Date: '2025-12-05', Start: '4pm', End: '6pm', Location: 'Test Plaza' },
			{ token, fetch: g.fetch }
		);
		expect(retry).toEqual({ ok: true });
		const matching = g.wb['Shifts'].filter((r) => r[idCol] === 'reopenB');
		expect(matching).toHaveLength(1);
		expect(matching[0][dateCol]).toBe(45996);
	});

	test('undo right after a cancel whose flush did not send succeeds on a one-spot shift and leaves no queued writes', async () => {
		const g = sheetsHolding(wb, compute);
		// LIBRARY (row:id4, Casey) is a one-spot shift with no other open rows.
		const timeoutWriter = {
			writeRow: async () => ({ ok: false as const, why: 'timeout' as const }),
			appendRow: async () => ({ ok: false as const, why: 'timeout' as const })
		};
		const cancelled = await answer(db, orgId, ZONE, 'row:id4', 'cancel', { by: `volunteer:${CASEY}`, as: 'volunteer' }, NOW, timeoutWriter);
		expect(cancelled.ok).toBe(true);
		expect(await writes()).toHaveLength(2);
		expect(cellOf(g, 'id4', 'Status')).toBe('Tentative');

		let sheetCalls = 0;
		const spyWriter = {
			writeRow: (async (...args: Parameters<typeof g.writer.writeRow>) => {
				sheetCalls++;
				return g.writer.writeRow(...args);
			}) as typeof g.writer.writeRow,
			appendRow: (async (...args: Parameters<typeof g.writer.appendRow>) => {
				sheetCalls++;
				return g.writer.appendRow(...args);
			}) as typeof g.writer.appendRow,
			checkRow: (async (...args: Parameters<typeof g.writer.checkRow>) => {
				sheetCalls++;
				return g.writer.checkRow(...args);
			}) as typeof g.writer.checkRow
		};

		const back = await answer(db, orgId, ZONE, 'row:id4', 'putback', { by: `volunteer:${CASEY}`, as: 'volunteer' }, min(1), spyWriter);
		expect(back).toMatchObject({ ok: true, bookingKey: 'row:id4' });
		expect(sheetCalls).toBe(0);
		expect(await writes()).toEqual([]);
		const live = await forOrg(db, orgId).select(schema.booking, and(eq(schema.booking.person_key, CASEY), eq(schema.booking.shift_key, LIBRARY)));
		expect(live).toHaveLength(1);
		expect(live[0]).toMatchObject({ source_key: 'row:id4', sheet_id: 'id4', state: 'booked' });
		expect(cellOf(g, 'id4', 'Status')).toBe('Tentative');
	});

	test('undo when the cancel write is held keeps the original row and fills no other open row', async () => {
		const g = sheetsHolding(wb, compute);
		// PLAZA_LATE has two open rows (open1 and open3). Casey books open1; open3 stays open.
		const booked = await placePerson(db, orgId, ZONE, {
			personKey: CASEY,
			shiftKey: PLAZA_LATE,
			source: 'volunteer',
			by: `volunteer:${CASEY}`,
			now: NOW,
			writer: g.writer
		});
		expect(booked).toMatchObject({ ok: true, bookingKey: 'row:open1' });
		expect(cellOf(g, 'open1', 'Volunteer')).toBe('Casey Placeholder');
		expect(cellOf(g, 'open3', 'Volunteer') ?? '').toBe('');

		// Simulate a duplicate ID on open1 so the cancel write is held while open1 still shows Casey.
		const grid = g.wb['Shifts'];
		const h = grid[0] as string[];
		const copy = [...grid.find((r) => r[h.indexOf('ID')] === 'open1')!];
		grid.push(copy);

		const cancelled = await answer(db, orgId, ZONE, 'row:open1', 'cancel', { by: `volunteer:${CASEY}`, as: 'volunteer' }, min(1), g.writer);
		expect(cancelled.ok).toBe(true);
		const heldCancel = (await writes()).find((w) => w.kind === 'update' && w.sheet_id === 'open1' && w.cells.Status === 'Cancelled')!;
		expect(heldCancel.held_at).not.toBeNull();
		expect(heldCancel.written_at).toBeNull();

		let sheetCalls = 0;
		const spyWriter = {
			writeRow: (async (...args: Parameters<typeof g.writer.writeRow>) => {
				sheetCalls++;
				return g.writer.writeRow(...args);
			}) as typeof g.writer.writeRow,
			appendRow: (async (...args: Parameters<typeof g.writer.appendRow>) => {
				sheetCalls++;
				return g.writer.appendRow(...args);
			}) as typeof g.writer.appendRow,
			checkRow: (async (...args: Parameters<typeof g.writer.checkRow>) => {
				sheetCalls++;
				return g.writer.checkRow(...args);
			}) as typeof g.writer.checkRow
		};

		const back = await answer(db, orgId, ZONE, 'row:open1', 'putback', { by: `volunteer:${CASEY}`, as: 'volunteer' }, min(2), spyWriter);
		expect(back).toMatchObject({ ok: true, bookingKey: 'row:open1' });
		expect(sheetCalls).toBe(0);
		// Other open row open3 was not filled (no double booking).
		expect(cellOf(g, 'open3', 'Volunteer') ?? '').toBe('');
		const caseyBookings = await forOrg(db, orgId).select(
			schema.booking,
			and(eq(schema.booking.person_key, CASEY), eq(schema.booking.shift_key, PLAZA_LATE))
		);
		expect(caseyBookings).toHaveLength(1);
		expect(caseyBookings[0]).toMatchObject({ source_key: 'row:open1', sheet_id: 'open1', state: 'booked' });
		// Held cancel and its reopen append were removed; only the original landed booking write remains.
		const remaining = await writes();
		expect(remaining.filter((w) => w.written_at === null)).toEqual([]);
	});

	test('putback writes Tentative when no prior Status was recorded, even if booking was confirmed before cancel', async () => {
		const g = sheetsHolding(wb, compute);
		// Avery's row id2 on MARKET_THU was confirmed (state: 'confirmed'), then cancelled and reopened.
		expect((await answer(db, orgId, ZONE, 'row:id2', 'cancel', { by: `volunteer:${AVERY}`, as: 'volunteer' }, NOW, g.writer)).ok).toBe(true);
		// Remove any recorded prior Status on the cancel write (simulating a cancel with no recorded prior Status).
		const cancelWrite = (await writes()).find((w) => w.kind === 'update' && w.sheet_id === 'id2' && w.cells.Status === 'Cancelled')!;
		const recWithoutPrior = { ...(cancelWrite.record ?? {}) };
		delete recWithoutPrior.prior_status;
		await forOrg(db, orgId).update(schema.sheet_write, { record: recWithoutPrior }, eq(schema.sheet_write.id, cancelWrite.id));
		// Also attach a sheet_plan with has: 'have' to prove only an exact recorded prior Status keeps Confirmed with sheets.
		await forOrg(db, orgId).insert(schema.sheet_plan, {
			booking_key: 'row:id2',
			person_key: AVERY,
			shift_key: MARKET_THU,
			answered_at: NOW,
			answered_by: `volunteer:${AVERY}`,
			has: 'have'
		});

		const back = await answer(db, orgId, ZONE, 'row:id2', 'putback', { by: `volunteer:${AVERY}`, as: 'volunteer' }, min(1), g.writer);
		expect(back.ok).toBe(true);
		if (!back.ok) throw new Error(back.why);
		const newId = back.bookingKey.replace(/^row:/, '');
		expect(cellOf(g, newId, 'Status')).toBe('Tentative');
		const [rebooked] = await forOrg(db, orgId).select(schema.booking, eq(schema.booking.source_key, back.bookingKey));
		expect(rebooked.state).toBe('booked');
	});

	test('putback writes Tentative when prior Status was Confirmed, sheets scheduled and keeps Confirmed with sheets when prior Status was Confirmed with sheets', async () => {
		// Case 1: workbook had Status "Confirmed, sheets scheduled" before cancel -> putback writes Tentative.
		const wbScheduled = synced();
		const sGrid = wbScheduled['Shifts'];
		const sh = sGrid[0] as string[];
		sGrid.find((r) => r[sh.indexOf('ID')] === 'id2')![sh.indexOf('Status')] = 'Confirmed, sheets scheduled';
		const org2 = await seededGroup(db, shown(wbScheduled, compute));
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, org2));
		const g2 = sheetsHolding(wbScheduled, compute);

		expect((await answer(db, org2, ZONE, 'row:id2', 'cancel', { by: `volunteer:${AVERY}`, as: 'volunteer' }, NOW, g2.writer)).ok).toBe(true);
		const backScheduled = await answer(db, org2, ZONE, 'row:id2', 'putback', { by: `volunteer:${AVERY}`, as: 'volunteer' }, min(1), g2.writer);
		expect(backScheduled.ok).toBe(true);
		if (!backScheduled.ok) throw new Error(backScheduled.why);
		expect(cellOf(g2, backScheduled.bookingKey.replace(/^row:/, ''), 'Status')).toBe('Tentative');

		// Case 2: workbook had Status "Confirmed with sheets" before cancel -> putback keeps Confirmed with sheets.
		const g = sheetsHolding(wb, compute);
		expect(cellOf(g, 'id2', 'Status')).toBe('Confirmed with sheets');
		expect((await answer(db, orgId, ZONE, 'row:id2', 'cancel', { by: `volunteer:${AVERY}`, as: 'volunteer' }, NOW, g.writer)).ok).toBe(true);
		const backWithSheets = await answer(db, orgId, ZONE, 'row:id2', 'putback', { by: `volunteer:${AVERY}`, as: 'volunteer' }, min(1), g.writer);
		expect(backWithSheets.ok).toBe(true);
		if (!backWithSheets.ok) throw new Error(backWithSheets.why);
		expect(cellOf(g, backWithSheets.bookingKey.replace(/^row:/, ''), 'Status')).toBe('Confirmed with sheets');
	});
});
