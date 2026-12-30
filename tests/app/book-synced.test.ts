import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { and, eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { answer, CONFIRM_LATER, freeRows, JUST_TAKEN, placePerson, takeSpots } from '../../src/lib/server/app/book';
import { needsFor } from '../../src/lib/server/app/needs';
import { openSpots } from '../../src/lib/server/app/volunteer';
import { upkeep } from '../../src/lib/server/app/settings';
import { runRead } from '../../src/lib/server/mirror/run';
import { dismissVolunteerNotice, drainWrites, droppedBookingWrites, parityProblems, queueWrite, volunteerNotices, writeProblems } from '../../src/lib/server/sync/outbox';
import { ServiceAccountConfigError } from '../../src/lib/server/mirror/fetch';
import { appendRow, checkRow, writeRow, type Cells, type WriteResult } from '../../src/lib/server/sync/sheets';
import { clockCell, dateCell } from '../../src/lib/server/sync/shiftCells';
import { parseShifts } from '../../src/lib/workbook/tabs/shifts';
import { parsePeople } from '../../src/lib/workbook/tabs/people';
import { locate, TABS, type Cell, type Workbook } from '../../src/lib/workbook/shape';
import { makeWorkbook, SHIFTS_HEADERS } from '../fixtures/workbook';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { asTyped, sheetsHolding, shown } from '../helpers/fakeSheets';
import { syncedCompute as compute, syncedWorkbook as synced } from '../helpers/syncedWorkbook';
import { token } from '../mirror/google';

type Db = Awaited<ReturnType<typeof testDb>>;
const ZONE = 'America/New_York';
const NOW = new Date('2025-12-02T12:00:00Z');
const AVERY = 'email:avery@example.org';
const BLAKE = 'email:blake@example.org';
const CASEY = 'email:casey@example.org';
const DEVON = 'email:devon@example.org';
const MARKET_THU = 'shift:place:example market:2025-12-04:09:00-12:00';
/** Friday 4 to 6 pm at Test Plaza: two open rows, two spots (one row per spot). */
const PLAZA_LATE = 'shift:place:test plaza:2025-12-05:16:00-18:00';
/** Friday 7 to 8 am at Test Plaza: one open row, one spot. */
const PLAZA_EARLY = 'shift:place:test plaza:2025-12-05:07:00-08:00';

/** A writer whose answers are scripted; every call is recorded. */
function scripted(answer: WriteResult = { ok: true }) {
	const calls: { fn: 'writeRow' | 'appendRow'; args: unknown[] }[] = [];
	return {
		calls,
		writer: {
			writeRow: (async (...args: unknown[]) => (calls.push({ fn: 'writeRow', args }), answer)) as typeof writeRow,
			appendRow: (async (...args: unknown[]) => (calls.push({ fn: 'appendRow', args }), answer)) as typeof appendRow
		}
	};
}

let db: Db;
let orgId: string;
let wb: Workbook;

beforeEach(async () => {
	vi.spyOn(console, 'error').mockImplementation(() => {});
	db = await testDb();
	wb = synced();
	orgId = await seededGroup(db, shown(wb, compute));
	await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
});
afterEach(() => vi.restoreAllMocks());

const book = (personKey: string, shiftKey: string, w = scripted()) =>
	placePerson(db, orgId, ZONE, { personKey, shiftKey, source: 'volunteer', by: `volunteer:${personKey}`, now: NOW, writer: w.writer });
const writes = () => forOrg(db, orgId).select(schema.sheet_write);
const bookingOf = async (personKey: string, shiftKey: string) =>
	(await db.select().from(schema.booking).where(and(eq(schema.booking.person_key, personKey), eq(schema.booking.shift_key, shiftKey))))[0];
const group = async () => (await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0];
const cellOf = (g: ReturnType<typeof sheetsHolding>, id: string, header: string) => {
	const grid = g.wb['Shifts'];
	const h = grid[0] as string[];
	return grid.find((r) => r[h.indexOf('ID')] === id)?.[h.indexOf(header)];
};

describe('booking in a synced group', () => {
	test('the reader reads the Onboarding form: Casey has it on file, Devon does not', async () => {
		const people = await db.select().from(schema.person);
		expect(Object.fromEntries(people.map((p) => [p.source_key, p.setup_on_file]))).toMatchObject({ [AVERY]: true, [CASEY]: true, [DEVON]: false });
	});

	test('"Setup form on file" reads Yes or Staff, in any case; a workbook without the column has no one on file', () => {
		const people = makeWorkbook()['People'];
		const answers = ['Yes', 'staff', 'No', null];
		const grid = people.map((r, i) => [...r, i === 0 ? 'Setup form on file' : answers[i - 1]]);
		const columns = Object.fromEntries((grid[0] as string[]).map((h, i) => [h, i]));
		expect(parsePeople(grid, columns).rows.map((p) => p.setupOnFile)).toEqual([true, true, false, false]);
		// Without the column, Onboarded (which three of the four have) does not count: it fails closed.
		const without = Object.fromEntries((people[0] as string[]).map((h, i) => [h, i]));
		expect(parsePeople(people, without).rows.map((p) => p.setupOnFile)).toEqual([false, false, false, false]);
	});

	test('the column renamed "Onboarding form on file" reads the same, and wins when both are there', () => {
		const people = makeWorkbook()['People'];
		const answers = ['Yes', 'staff', 'No', null];
		const grid = people.map((r, i) => [...r, i === 0 ? 'Onboarding form on file' : answers[i - 1]]);
		const columns = Object.fromEntries((grid[0] as string[]).map((h, i) => [h, i]));
		expect(parsePeople(grid, columns).rows.map((p) => p.setupOnFile)).toEqual([true, true, false, false]);
		const both = people.map((r, i) => [...r, i === 0 ? 'Setup form on file' : 'No', i === 0 ? 'Onboarding form on file' : answers[i - 1]]);
		const bothColumns = Object.fromEntries((both[0] as string[]).map((h, i) => [h, i]));
		expect(parsePeople(both, bothColumns).rows.map((p) => p.setupOnFile)).toEqual([true, true, false, false]);
	});

	test('locate finds the renamed column as an optional People header', () => {
		const w = makeWorkbook();
		w['People'] = w['People'].map((r, i) => [...r, i === 0 ? 'Onboarding form on file' : 'Yes']);
		const located = locate(w);
		expect(located.ok && 'Onboarding form on file' in located.columns.people).toBe(true);
	});

	test('"Staff, not needed", the workbook\'s own staff answer, counts as on file', () => {
		const people = makeWorkbook()['People'];
		const answers = ['Staff, not needed', ' staff, NOT needed ', 'Staff, maybe', ''];
		const grid = people.map((r, i) => [...r, i === 0 ? 'Setup form on file' : answers[i - 1]]);
		const columns = Object.fromEntries((grid[0] as string[]).map((h, i) => [h, i]));
		expect(parsePeople(grid, columns).rows.map((p) => p.setupOnFile)).toEqual([true, true, false, false]);
	});

	test('"Not needed" (long-time campaign volunteers) counts as on file', () => {
		const people = makeWorkbook()['People'];
		const answers = ['Not needed', ' NOT NEEDED ', 'Not yet needed', ''];
		const grid = people.map((r, i) => [...r, i === 0 ? 'Onboarding form on file' : answers[i - 1]]);
		const columns = Object.fromEntries((grid[0] as string[]).map((h, i) => [h, i]));
		expect(parsePeople(grid, columns).rows.map((p) => p.setupOnFile)).toEqual([true, true, false, false]);
	});

	test('booking an open row fills it: Volunteer and Status Tentative, same ID', async () => {
		const w = scripted();
		const done = await book(CASEY, PLAZA_LATE, w);
		expect(done).toMatchObject({ ok: true, bookingKey: 'row:open1' });
		expect(await bookingOf(CASEY, PLAZA_LATE)).toMatchObject({ source_key: 'row:open1', sheet_id: 'open1', state: 'booked', source: 'volunteer' });
		// Written in the same request, after the booking committed.
		expect(w.calls).toEqual([
			{ fn: 'writeRow', args: ['made-up-sheet', 'Shifts', 'open1', { Volunteer: 'Casey Placeholder', Status: 'Tentative', 'Emails sent': '' }, { expect: { Date: '45996', Location: 'Test Plaza', Start: '4pm', Volunteer: '', Status: '' } }] }
		]);
		const [sent] = await writes();
		expect(sent).toMatchObject({ kind: 'update', sheet_id: 'open1', record_key: 'row:open1' });
		expect(sent.written_at).not.toBeNull();
	});

	test("booking a shift whose first open row is taken fills its next open row, in sheet order", async () => {
		await book(CASEY, PLAZA_LATE);
		const w = scripted();
		const done = await book(AVERY, PLAZA_LATE, w);
		expect(done.ok).toBe(true);
		const avery = await bookingOf(AVERY, PLAZA_LATE);
		expect(avery).toMatchObject({ sheet_id: 'open3', source_key: 'row:open3' });
		expect(w.calls).toEqual([
			{ fn: 'writeRow', args: ['made-up-sheet', 'Shifts', 'open3', { Volunteer: 'Avery Example', Status: 'Tentative', 'Emails sent': '' }, { expect: { Date: '45996', Location: 'Test Plaza', Start: '4pm', Volunteer: '', Status: '' } }] }
		]);
	});

	test('a shift with no open row left is full: nothing is added to Shifts and nothing is booked', async () => {
		await book(CASEY, PLAZA_LATE);
		await book(AVERY, PLAZA_LATE);
		// Spots reads 2, but say a third spot were allowed: there is still no row to fill.
		await forOrg(db, orgId).update(schema.shift, { spots: 3 }, eq(schema.shift.source_key, PLAZA_LATE));
		const w = scripted();
		const done = await book(BLAKE, PLAZA_LATE, w);
		expect(done).toEqual({ ok: false, why: 'This shift is full. Every spot is taken.' });
		expect(w.calls).toEqual([]);
		expect(await bookingOf(BLAKE, PLAZA_LATE)).toBeUndefined();
	});

	test('two bookings for the last spot: one ok, one told it is full', async () => {
		const results = await Promise.all([book(CASEY, PLAZA_EARLY), book(AVERY, PLAZA_EARLY)]);
		expect(results.filter((r) => r.ok)).toHaveLength(1);
		expect(results.find((r) => !r.ok)).toEqual({ ok: false, why: 'This shift is full. Every spot is taken.' });
		// One write, for the one booking.
		expect(await writes()).toHaveLength(1);
	});

	test('open spots offer only shifts with a free row on Shifts, and never more spots than free rows', async () => {
		const offered = async () => Object.fromEntries((await openSpots(db, await group(), NOW, 14, BLAKE)).map((s) => [s.key, s.open]));
		// Spots says 3, but only two rows exist: two spots are offered.
		await forOrg(db, orgId).update(schema.shift, { spots: 3 }, eq(schema.shift.source_key, PLAZA_LATE));
		expect((await offered())[PLAZA_LATE]).toBe(2);
		// Casey is pencilled in (Asked), so a no can clear the row later.
		await placePerson(db, orgId, ZONE, { personKey: CASEY, shiftKey: PLAZA_LATE, pencil: true, source: 'organizer', by: 'organizer:x', now: NOW, writer: scripted().writer });
		expect((await offered())[PLAZA_LATE]).toBe(1);
		// Both rows filled: no longer offered, though Spots still says one is left.
		await book(AVERY, PLAZA_LATE);
		expect(await offered()).not.toHaveProperty(PLAZA_LATE);
		// A no clears its row: the spot is offered again before any read.
		await answer(db, orgId, ZONE, 'row:open1', 'no', { by: 'volunteer:x', as: 'volunteer' }, NOW, scripted().writer);
		expect((await offered())[PLAZA_LATE]).toBe(1);
	});

	test('a self-scheduler booking with sheets in hand writes Confirmed with sheets; one that needs sheets writes Tentative (2026-12-09)', async () => {
		const have = scripted();
		const one = await takeSpots(db, orgId, ZONE, { personKey: CASEY, shiftKeys: [PLAZA_LATE], sheets: { have: true }, by: `volunteer:${CASEY}`, now: NOW, writer: have.writer });
		expect(one.booked).toEqual([PLAZA_LATE]);
		expect(have.calls[0].args[3]).toMatchObject({ Volunteer: 'Casey Placeholder', Status: 'Confirmed with sheets' });
		const need = scripted();
		const two = await takeSpots(db, orgId, ZONE, { personKey: AVERY, shiftKeys: [PLAZA_EARLY], sheets: { have: false, count: 5, how: 'pickup' }, by: `volunteer:${AVERY}`, now: NOW, writer: need.writer });
		expect(two.booked).toEqual([PLAZA_EARLY]);
		expect(need.calls[0].args[3]).toMatchObject({ Volunteer: 'Avery Example', Status: 'Tentative' });
	});

	test('booking clears Emails sent on the row it fills, and writes no such cell when the column is not there (2026-12-09)', async () => {
		const w = scripted();
		expect((await book(CASEY, PLAZA_LATE, w)).ok).toBe(true);
		expect(w.calls[0].args[3]).toEqual({ Volunteer: 'Casey Placeholder', Status: 'Tentative', 'Emails sent': '' });
		// The same workbook without the column.
		const without = synced();
		const at = (without['Shifts'][0] as string[]).indexOf('Emails sent');
		without['Shifts'] = without['Shifts'].map((r) => r.filter((_c, i) => i !== at));
		db = await testDb();
		orgId = await seededGroup(db, shown(without, compute));
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		const v = scripted();
		expect((await book(CASEY, PLAZA_LATE, v)).ok).toBe(true);
		expect(v.calls[0].args[3]).toEqual({ Volunteer: 'Casey Placeholder', Status: 'Tentative' });
	});

	test('booking clears Stack ID on the row it fills when the column is present (S-7)', async () => {
		const withStackId = synced();
		const idCol = (withStackId['Shifts'][0] as string[]).indexOf('ID');
		withStackId['Shifts'] = withStackId['Shifts'].map((r, i) => [
			...r,
			i === 0 ? 'Stack ID' : r[idCol] === 'open1' ? 'SL-old' : null
		]);
		db = await testDb();
		orgId = await seededGroup(db, shown(withStackId, compute));
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		const g = sheetsHolding(withStackId, compute);
		expect((await book(CASEY, PLAZA_LATE, { calls: [], writer: g.writer })).ok).toBe(true);
		expect(cellOf(g, 'open1', 'Volunteer')).toBe('Casey Placeholder');
		expect(cellOf(g, 'open1', 'Stack ID')).toBe('');
		const [sent] = await writes();
		expect(sent.cells).toEqual({ Volunteer: 'Casey Placeholder', Status: 'Tentative', 'Emails sent': '', 'Stack ID': '' });
	});

	test('book-first: a person on People with Onboarding form on file blank books Tentative', async () => {
		expect((await openSpots(db, await group(), NOW, 14, DEVON)).map((s) => s.key)).toContain(PLAZA_LATE);
		const w = scripted();
		const done = await book(DEVON, PLAZA_LATE, w);
		expect(done).toMatchObject({ ok: true });
		expect(await bookingOf(DEVON, PLAZA_LATE)).toMatchObject({ state: 'booked' });
		expect(w.calls[0].args[3]).toEqual({ Volunteer: 'Devon Testwell', Status: 'Tentative', 'Emails sent': '' });
	});

	test('an archived person is still not booked', async () => {
		await forOrg(db, orgId).update(schema.person, { archived: true }, eq(schema.person.source_key, DEVON));
		expect(await openSpots(db, await group(), NOW, 14, DEVON)).toEqual([]);
		expect(await book(DEVON, PLAZA_LATE)).toEqual({ ok: false, why: 'That person is not on your list.' });
		expect(await writes()).toHaveLength(0);
	});

	test('a moved group still books without the Onboarding form, and writes nothing', async () => {
		await db.update(schema.org).set({ mode: 'moved' }).where(eq(schema.org.id, orgId));
		const w = scripted();
		const done = await book(DEVON, PLAZA_LATE, w);
		expect(done).toMatchObject({ ok: true });
		expect((await bookingOf(DEVON, PLAZA_LATE)).source_key).toMatch(/^app:/);
		expect(w.calls).toEqual([]);
		expect(await writes()).toHaveLength(0);
	});

	test('a write that fails stays queued, and the booking stands', async () => {
		const done = await book(CASEY, PLAZA_LATE, scripted({ ok: false, why: 'google-error' }));
		expect(done.ok).toBe(true);
		const [w] = await writes();
		expect(w.written_at).toBeNull();
		expect(w.tries).toBe(1);
		expect(w.next_try_at).not.toBeNull();
	});
});

describe('changes to a booking in a synced group', () => {
	const blakeAsked = async () => (await bookingOf(BLAKE, MARKET_THU)).source_key;

	test('the ask link yes writes Tentative on the row', async () => {
		const w = scripted();
		const done = await answer(db, orgId, ZONE, await blakeAsked(), 'yes', { by: 'volunteer:x', as: 'volunteer' }, NOW, w.writer);
		expect(done.ok).toBe(true);
		expect(w.calls.map((c) => c.args.slice(1, 4))).toEqual([['Shifts', 'id3', { Status: 'Tentative' }]]);
	});

	test('the ask link no clears Volunteer and Status, so the spot reads open', async () => {
		const w = scripted();
		await answer(db, orgId, ZONE, await blakeAsked(), 'no', { by: 'volunteer:x', as: 'volunteer' }, NOW, w.writer);
		expect(w.calls.map((c) => c.args.slice(1, 4))).toEqual([['Shifts', 'id3', { Volunteer: '', Status: '' }]]);
	});

	const LIBRARY = 'shift:place:sample library:2025-12-04:19:30-20:30';

	test("can't make it writes Cancelled and adds one open row for the same shift, offered at once", async () => {
		const casey = (await bookingOf(CASEY, LIBRARY)).source_key;
		const w = scripted();
		const done = await answer(db, orgId, ZONE, casey, 'cancel', { by: 'volunteer:x', as: 'volunteer' }, NOW, w.writer);
		expect(done.ok).toBe(true);
		expect(w.calls.map((c) => [c.fn, ...c.args.slice(1, 3)])).toEqual([
			['writeRow', 'Shifts', 'id4'],
			['appendRow', 'Shifts', expect.any(String)]
		]);
		expect(w.calls[0].args[3]).toEqual({ Status: 'Cancelled' });
		const added = w.calls[1].args[2] as string;
		expect(w.calls[1].args[3]).toEqual({ Date: '2025-12-04', Start: '7:30pm', End: '8:30pm', Location: 'Sample Library' });
		const [s] = await forOrg(db, orgId).select(schema.shift, eq(schema.shift.source_key, LIBRARY));
		expect(s.open_sheet_ids).toContain(added);
		// The cancelled row is the record; the new row is the open spot.
		expect(await bookingOf(CASEY, LIBRARY)).toMatchObject({ state: 'cancelled', sheet_id: 'id4' });
	});

	test('the reopened spot keeps the cancelled row\'s Automatic or Manual word when the column is there (2026-12-21)', async () => {
		const withSource = synced();
		const head = withSource['Shifts'][0] as string[];
		const [idCol, at] = [head.indexOf('ID'), head.indexOf('Location') + 1];
		withSource['Shifts'] = withSource['Shifts'].map((r, i) => {
			const copy = r.slice();
			copy.splice(at, 0, i === 0 ? 'Automatic or Manual' : r[idCol] === 'id4' ? 'Automatic' : null);
			return copy;
		});
		db = await testDb();
		orgId = await seededGroup(db, shown(withSource, compute));
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		const w = scripted();
		await answer(db, orgId, ZONE, (await bookingOf(CASEY, LIBRARY)).source_key, 'cancel', { by: 'volunteer:x', as: 'volunteer' }, NOW, w.writer);
		expect(w.calls[1].args[3]).toMatchObject({ Location: 'Sample Library', 'Automatic or Manual': 'Automatic' });
		expect(w.calls[1].args[3]).not.toHaveProperty('Priority');
		expect(w.calls[1].args[3]).not.toHaveProperty('Pinned Priority');
	});

	test('the reopened spot copies Priority TRUE when ticked and writes FALSE when unticked (2026-12-22)', async () => {
		// The three headings before Pinned Priority still read (renamed 2026-12-23, 2026-12-27 and 2026-12-30).
		for (const [label, heading, cell, expected] of [
			['ticked', 'Pinned Priority', true, 'TRUE'],
			['unticked', 'Pinned Priority', false, 'FALSE'],
			['blank', 'Pinned Priority', null, 'FALSE'],
			['ticked, heading until 2026-12-30', 'Priority shift', true, 'TRUE'],
			['unticked, heading until 2026-12-30', 'Priority shift', false, 'FALSE'],
			['ticked, heading until 2026-12-27', 'Prioritize just this shift', true, 'TRUE'],
			['unticked, heading until 2026-12-27', 'Prioritize just this shift', false, 'FALSE'],
			['ticked, old heading', 'Priority', true, 'TRUE'],
			['unticked, old heading', 'Priority', false, 'FALSE']
		] as const) {
			const withPriority = synced();
			const head = withPriority['Shifts'][0] as string[];
			const [idCol, at] = [head.indexOf('ID'), head.indexOf('Location') + 1];
			withPriority['Shifts'] = withPriority['Shifts'].map((r, i) => {
				const copy = r.slice();
				copy.splice(at, 0, i === 0 ? heading : r[idCol] === 'id4' ? cell : false);
				return copy;
			});
			db = await testDb();
			orgId = await seededGroup(db, shown(withPriority, compute));
			await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
			const w = scripted();
			await answer(db, orgId, ZONE, (await bookingOf(CASEY, LIBRARY)).source_key, 'cancel', { by: 'volunteer:x', as: 'volunteer' }, NOW, w.writer);
			expect(w.calls[1].args[3], label).toMatchObject({ Location: 'Sample Library', 'Pinned Priority': expected });
		}
	});

	test('put me back fills the reopened row as a new booking; the cancelled row stays Cancelled', async () => {
		const casey = (await bookingOf(CASEY, LIBRARY)).source_key;
		const first = scripted();
		await answer(db, orgId, ZONE, casey, 'cancel', { by: 'volunteer:x', as: 'volunteer' }, NOW, first.writer);
		const added = first.calls[1].args[2] as string;
		const w = scripted();
		const done = await answer(db, orgId, ZONE, casey, 'putback', { by: 'volunteer:x', as: 'volunteer' }, NOW, w.writer);
		expect(done).toMatchObject({ ok: true, bookingKey: `row:${added}` });
		expect(w.calls.map((c) => [c.fn, ...c.args.slice(1, 4)])).toEqual([
			['writeRow', 'Shifts', added, { Volunteer: 'Casey Placeholder', Status: 'Tentative', 'Emails sent': '' }]
		]);
		const all = await forOrg(db, orgId).select(schema.booking, and(eq(schema.booking.person_key, CASEY), eq(schema.booking.shift_key, LIBRARY)));
		expect(all.map((b) => [b.sheet_id, b.state]).sort()).toEqual([[added, 'booked'], ['id4', 'cancelled']].sort());
		// Cancelling again adds one more open row, and nothing else.
		const again = scripted();
		await answer(db, orgId, ZONE, `row:${added}`, 'cancel', { by: 'volunteer:x', as: 'volunteer' }, NOW, again.writer);
		expect(again.calls.map((c) => [c.fn, c.args[2] === added])).toEqual([['writeRow', true], ['appendRow', false]]);
	});

	test('put me back when someone took the reopened row: the spot is taken, nothing is written', async () => {
		const casey = (await bookingOf(CASEY, LIBRARY)).source_key;
		await answer(db, orgId, ZONE, casey, 'cancel', { by: 'volunteer:x', as: 'volunteer' }, NOW, scripted().writer);
		expect((await book(AVERY, LIBRARY)).ok).toBe(true);
		const w = scripted();
		const done = await answer(db, orgId, ZONE, casey, 'putback', { by: 'volunteer:x', as: 'volunteer' }, NOW, w.writer);
		expect(done.ok).toBe(false);
		expect(done.ok ? '' : done.why).toMatch(/^The spot is taken now/);
		expect(w.calls).toEqual([]);
	});

	test('put me back moves the plan and its stack to the new booking, never a copy', async () => {
		const casey = (await bookingOf(CASEY, LIBRARY)).source_key;
		const [stack] = await forOrg(db, orgId).insert(schema.sheet_stack, { person_key: CASEY, sheets: 20, opened_at: NOW });
		await forOrg(db, orgId).insert(schema.sheet_plan, { booking_key: casey, person_key: CASEY, shift_key: LIBRARY, answered_at: NOW, answered_by: 'dana@example.org', has: 'print', stack_id: stack.id });
		await answer(db, orgId, ZONE, casey, 'cancel', { by: 'volunteer:x', as: 'volunteer' }, NOW, scripted().writer);
		const done = await answer(db, orgId, ZONE, casey, 'putback', { by: 'volunteer:x', as: 'volunteer' }, NOW, scripted().writer);
		expect(done.ok).toBe(true);
		const plans = await forOrg(db, orgId).select(schema.sheet_plan);
		expect(plans).toHaveLength(1);
		expect(plans[0]).toMatchObject({ booking_key: done.ok ? done.bookingKey : '', stack_id: stack.id });
		expect(plans[0].booking_key).not.toBe(casey);
	});

	test('a no on an ask clears its row and adds none: the cleared row is the open spot', async () => {
		const w = scripted();
		await answer(db, orgId, ZONE, await blakeAsked(), 'no', { by: 'volunteer:x', as: 'volunteer' }, NOW, w.writer);
		expect(w.calls.map((c) => c.fn)).toEqual(['writeRow']);
	});

	test('"I will be there" does not mark a confirmed Status: that comes from the sheets', async () => {
		const casey = (await bookingOf(CASEY, 'shift:place:sample library:2025-12-04:19:30-20:30')).source_key;
		expect(await answer(db, orgId, ZONE, casey, 'confirm', { by: 'volunteer:x', as: 'volunteer' }, NOW)).toEqual({ ok: false, why: CONFIRM_LATER });
		expect(await writes()).toHaveLength(0);
	});

	const START_FRI_LATE = new Date('2025-12-05T21:30:00Z');
	const askBlake = () =>
		placePerson(db, orgId, ZONE, { personKey: BLAKE, shiftKey: PLAZA_LATE, pencil: true, source: 'organizer', by: 'organizer@example.org', now: NOW, writer: scripted().writer });

	test('Pencil in writes Tentative on the open row (2026-12-09)', async () => {
		const w = scripted();
		const done = await placePerson(db, orgId, ZONE, { personKey: BLAKE, shiftKey: PLAZA_LATE, pencil: true, source: 'organizer', by: 'organizer@example.org', now: NOW, writer: w.writer });
		expect(done.ok).toBe(true);
		expect(w.calls.map((c) => c.args[3])).toEqual([{ Volunteer: 'Blake Sample', Status: 'Tentative', 'Emails sent': '' }]);
		expect((await writes()).some((x) => x.cells.Status === 'Asked')).toBe(false);
	});

	test('a pencil-in never lapses: the scheduled upkeep changes no booking and clears no row in a synced group (2026-12-09)', async () => {
		expect((await askBlake()).ok).toBe(true);
		const shiftsBefore = (await db.select().from(schema.shift)).length;
		const writesBefore = (await writes()).length;
		await upkeep(db, START_FRI_LATE);
		expect((await bookingOf(BLAKE, PLAZA_LATE)).state).toBe('pencilled');
		expect(await writes()).toHaveLength(writesBefore);
		expect((await db.select().from(schema.shift)).length).toBe(shiftsBefore);
	});
});

describe('a change goes only to the row the app read', () => {
	const SAMPLE_THU = 'shift:place:sample library:2025-12-04:19:30-20:30';
	/** Thursday 2025-12-04 as a Sheets date serial. */
	const THU_SERIAL = 45995;
	const cancel = (key: string, writer: Parameters<typeof answer>[7]) =>
		answer(db, orgId, ZONE, key, 'cancel', { by: 'volunteer:x', as: 'volunteer' }, NOW, writer);
	test('each change carries the row as last read: Location, Start and Volunteer', async () => {
		const w = scripted();
		await cancel((await bookingOf(CASEY, SAMPLE_THU)).source_key, w.writer);
		expect(w.calls.filter((c) => c.fn === 'writeRow').map((c) => c.args.slice(2))).toEqual([
			['id4', { Status: 'Cancelled' }, { expect: { Date: String(THU_SERIAL), Location: 'Sample Library', Start: '7:30pm', Volunteer: 'Casey Placeholder' } }]
		]);
	});

	test('a change before the next read checks the cells the app wrote', async () => {
		await book(CASEY, PLAZA_LATE);
		await book(AVERY, PLAZA_LATE);
		const avery = (await bookingOf(AVERY, PLAZA_LATE)).source_key;
		const w = scripted();
		await cancel('row:open1', w.writer);
		await cancel(avery, w.writer);
		expect(w.calls.filter((c) => c.fn === 'writeRow').map((c) => c.args[4])).toEqual([
			{ expect: { Date: '45996', Location: 'Test Plaza', Start: '4pm', Volunteer: 'Casey Placeholder' } },
			// Avery's row was filled by the app and not read since: the last read, with the Volunteer the app wrote.
			{ expect: { Date: '45996', Location: 'Test Plaza', Start: '4pm', Volunteer: 'Avery Example' } }
		]);
	});

	test('a cancel lands Cancelled and adds one open row below the last shift, which the next read offers', async () => {
		const g = sheetsHolding(wb, compute);
		const grid = g.wb['Shifts'];
		const h = grid[0] as string[];
		const before = grid.filter((r) => r[h.indexOf('ID')]).length;
		await cancel((await bookingOf(CASEY, SAMPLE_THU)).source_key, g.writer);
		expect(cellOf(g, 'id4', 'Status')).toBe('Cancelled');
		const ids = grid.filter((r) => r[h.indexOf('ID')]);
		expect(ids).toHaveLength(before + 1);
		const added = ids[ids.length - 1];
		const at = (name: string) => added[h.indexOf(name)];
		expect([at('Start'), at('End'), at('Location'), at('Volunteer') ?? '', at('Status') ?? '']).toEqual(['7:30pm', '8:30pm', 'Sample Library', '', '']);
		expect((await writes()).every((w) => w.written_at && !w.held_at)).toBe(true);
		const read = await runRead(db, orgId, new Date(Date.now() + 60_000), g.fetch, { token });
		expect(read.ok).toBe(true);
		const [s] = await forOrg(db, orgId).select(schema.shift, eq(schema.shift.source_key, SAMPLE_THU));
		expect(s.open_sheet_ids).toContain(at('ID'));
		expect(await bookingOf(CASEY, SAMPLE_THU)).toMatchObject({ state: 'cancelled', sheet_id: 'id4' });
	});

	test('cleared cancel: keeps X out of free rows, queues Cancelled with blank expect, restores Cancelled on drain, and queues no second write', async () => {
		const g = sheetsHolding(wb, compute);
		expect((await book(CASEY, PLAZA_LATE, { calls: [], writer: g.writer })).ok).toBe(true);
		const casey = await bookingOf(CASEY, PLAZA_LATE);
		const xId = casey.sheet_id!;
		await cancel(casey.source_key, g.writer);
		expect((await writes()).every((w) => w.written_at && !w.held_at)).toBe(true);
		const rId = (await writes()).find((w) => w.tab === 'Shifts' && w.kind === 'append' && w.expect?.ID === xId)!.sheet_id;

		const [shiftAfterCancel] = await forOrg(db, orgId).select(schema.shift, eq(schema.shift.source_key, PLAZA_LATE));
		const bookingsAfterCancel = await forOrg(db, orgId).select(schema.booking, eq(schema.booking.shift_key, PLAZA_LATE));
		const openCountAfterCancel = freeRows(shiftAfterCancel, bookingsAfterCancel).length;

		// Someone clears Volunteer and Status on the cancelled row X in the workbook.
		const grid = g.wb['Shifts'];
		const h = grid[0] as string[];
		const rowX = grid.find((r) => r[h.indexOf('ID')] === xId)!;
		rowX[h.indexOf('Volunteer')] = null;
		rowX[h.indexOf('Status')] = null;

		const logs = vi.spyOn(console, 'log').mockImplementation(() => {});
		const read1 = await runRead(db, orgId, new Date(Date.now() + 60_000), g.fetch, { token });
		expect(read1.ok).toBe(true);

		const [shiftAfterRead1] = await forOrg(db, orgId).select(schema.shift, eq(schema.shift.source_key, PLAZA_LATE));
		const bookingsAfterRead1 = await forOrg(db, orgId).select(schema.booking, eq(schema.booking.shift_key, PLAZA_LATE));
		const free1 = freeRows(shiftAfterRead1, bookingsAfterRead1);
		expect(free1).not.toContain(xId);
		expect(free1).toContain(rId);
		expect(free1).toHaveLength(openCountAfterCancel);

		const pending1 = (await writes()).filter((w) => w.tab === 'Shifts' && w.sheet_id === xId && !w.written_at);
		expect(pending1).toHaveLength(1);
		expect(pending1[0]).toMatchObject({
			kind: 'update',
			cells: { Status: 'Cancelled' },
			expect: expect.objectContaining({ Volunteer: '', Status: '' })
		});

		const changes1 = await forOrg(db, orgId).select(schema.change);
		const notice = changes1.filter((c) => c.words.includes('cancelled row was cleared'));
		expect(notice).toHaveLength(1);
		expect(notice[0].words).toMatch(/^Test Plaza .+: a cancelled row was cleared, so it would have added an extra spot\. It is marked Cancelled again\.$/);
		expect(notice[0].words).not.toMatch(/[—–]/);
		expect(logs.mock.calls.flat().map(String).join(' ')).not.toMatch(/Casey|Test Plaza|Cancelled/);

		// A second read before draining queues no second write and keeps X out of free rows.
		const writesCountBeforeRead2 = (await writes()).length;
		const read2 = await runRead(db, orgId, new Date(Date.now() + 120_000), g.fetch, { token });
		expect(read2.ok).toBe(true);
		expect(await writes()).toHaveLength(writesCountBeforeRead2);
		const [shiftAfterRead2] = await forOrg(db, orgId).select(schema.shift, eq(schema.shift.source_key, PLAZA_LATE));
		const bookingsAfterRead2 = await forOrg(db, orgId).select(schema.booking, eq(schema.booking.shift_key, PLAZA_LATE));
		expect(freeRows(shiftAfterRead2, bookingsAfterRead2)).not.toContain(xId);
		expect((await forOrg(db, orgId).select(schema.change)).filter((c) => c.words.includes('cancelled row was cleared'))).toHaveLength(1);

		// Draining writes restores Status: Cancelled on X in the fake sheet.
		await drainWrites(db, orgId, new Date(Date.now() + 180_000), g.writer);
		expect(cellOf(g, xId, 'Status')).toBe('Cancelled');
		expect((await writes()).every((w) => w.written_at && !w.held_at)).toBe(true);

		// Reading again after drain queues no second write.
		const writesCountAfterDrain = (await writes()).length;
		const read3 = await runRead(db, orgId, new Date(Date.now() + 240_000), g.fetch, { token });
		expect(read3.ok).toBe(true);
		expect(await writes()).toHaveLength(writesCountAfterDrain);
		const [shiftAfterRead3] = await forOrg(db, orgId).select(schema.shift, eq(schema.shift.source_key, PLAZA_LATE));
		const bookingsAfterRead3 = await forOrg(db, orgId).select(schema.booking, eq(schema.booking.shift_key, PLAZA_LATE));
		expect(freeRows(shiftAfterRead3, bookingsAfterRead3)).not.toContain(xId);
	});

	test('cleared cancel with replacement deleted: nothing is queued and X is offered as an open row', async () => {
		const g = sheetsHolding(wb, compute);
		expect((await book(CASEY, PLAZA_LATE, { calls: [], writer: g.writer })).ok).toBe(true);
		const casey = await bookingOf(CASEY, PLAZA_LATE);
		const xId = casey.sheet_id!;
		await cancel(casey.source_key, g.writer);
		const rId = (await writes()).find((w) => w.tab === 'Shifts' && w.kind === 'append' && w.expect?.ID === xId)!.sheet_id;
		const writesCountAfterCancel = (await writes()).length;

		// Clear X and delete its replacement row R on purpose.
		const grid = g.wb['Shifts'];
		const h = grid[0] as string[];
		const rowX = grid.find((r) => r[h.indexOf('ID')] === xId)!;
		rowX[h.indexOf('Volunteer')] = null;
		rowX[h.indexOf('Status')] = null;
		const rIndex = grid.findIndex((r) => r[h.indexOf('ID')] === rId);
		expect(rIndex).toBeGreaterThan(0);
		grid.splice(rIndex, 1);

		const read = await runRead(db, orgId, new Date(Date.now() + 60_000), g.fetch, { token });
		expect(read.ok).toBe(true);

		expect(await writes()).toHaveLength(writesCountAfterCancel);
		expect((await forOrg(db, orgId).select(schema.change)).filter((c) => c.words.includes('cancelled row was cleared'))).toHaveLength(0);
		const [shift] = await forOrg(db, orgId).select(schema.shift, eq(schema.shift.source_key, PLAZA_LATE));
		const onShift = await forOrg(db, orgId).select(schema.booking, eq(schema.booking.shift_key, PLAZA_LATE));
		expect(freeRows(shift, onShift)).toContain(xId);
		const offered = await openSpots(db, (await group())!, NOW, 14, BLAKE);
		expect(offered.find((s) => s.key === PLAZA_LATE)?.open).toBe(2);
	});

	test('cleared cancel reused with another volunteer: nothing is queued', async () => {
		const g = sheetsHolding(wb, compute);
		expect((await book(CASEY, PLAZA_LATE, { calls: [], writer: g.writer })).ok).toBe(true);
		const casey = await bookingOf(CASEY, PLAZA_LATE);
		const xId = casey.sheet_id!;
		await cancel(casey.source_key, g.writer);
		const writesCountAfterCancel = (await writes()).length;

		// Clear X and reuse it for Avery Example in the workbook.
		const grid = g.wb['Shifts'];
		const h = grid[0] as string[];
		const rowX = grid.find((r) => r[h.indexOf('ID')] === xId)!;
		rowX[h.indexOf('Volunteer')] = 'Avery Example';
		rowX[h.indexOf('Status')] = null;

		const read = await runRead(db, orgId, new Date(Date.now() + 60_000), g.fetch, { token });
		expect(read.ok).toBe(true);

		expect(await writes()).toHaveLength(writesCountAfterCancel);
		expect((await forOrg(db, orgId).select(schema.change)).filter((c) => c.words.includes('cancelled row was cleared'))).toHaveLength(0);
		expect(await bookingOf(AVERY, PLAZA_LATE)).toMatchObject({ sheet_id: xId, state: 'pencilled' });
	});

	test('cleared cancel in a non-synced group is unaffected', async () => {
		const g = sheetsHolding(wb, compute);
		expect((await book(CASEY, PLAZA_LATE, { calls: [], writer: g.writer })).ok).toBe(true);
		const casey = await bookingOf(CASEY, PLAZA_LATE);
		const xId = casey.sheet_id!;
		await cancel(casey.source_key, g.writer);
		const writesCountAfterCancel = (await writes()).length;

		await db.update(schema.org).set({ mode: 'mirror' }).where(eq(schema.org.id, orgId));
		const grid = g.wb['Shifts'];
		const h = grid[0] as string[];
		const rowX = grid.find((r) => r[h.indexOf('ID')] === xId)!;
		rowX[h.indexOf('Volunteer')] = null;
		rowX[h.indexOf('Status')] = null;

		const read = await runRead(db, orgId, new Date(Date.now() + 60_000), g.fetch, { token });
		expect(read.ok).toBe(true);

		expect(await writes()).toHaveLength(writesCountAfterCancel);
		expect((await forOrg(db, orgId).select(schema.change)).filter((c) => c.words.includes('cancelled row was cleared'))).toHaveLength(0);
		const [shift] = await forOrg(db, orgId).select(schema.shift, eq(schema.shift.source_key, PLAZA_LATE));
		expect(shift.open_sheet_ids).toContain(xId);
	});

	test('cleared cancel stays out of open_sheet_ids when another row on the same shift is stamped with an ID', async () => {
		const g = sheetsHolding(wb, compute);
		expect((await book(CASEY, PLAZA_LATE, { calls: [], writer: g.writer })).ok).toBe(true);
		const casey = await bookingOf(CASEY, PLAZA_LATE);
		const xId = casey.sheet_id!;
		await cancel(casey.source_key, g.writer);

		const grid = g.wb['Shifts'];
		const h = grid[0] as string[];
		const rowX = grid.find((r) => r[h.indexOf('ID')] === xId)!;
		rowX[h.indexOf('Volunteer')] = null;
		rowX[h.indexOf('Status')] = null;
		// Add an unstamped open row for the same shift so carryStampedIds rebuilds open_sheet_ids.
		grid.push(
			h.map((c) => ({
				Date: asTyped(dateCell('2025-12-05')),
				Start: clockCell('16:00'),
				End: clockCell('18:00'),
				Time: '=TIME',
				Location: 'Test Plaza',
				Spots: '=SPOTS(2)',
				ID: ''
			}[c] ?? null))
		);

		const read = await runRead(db, orgId, new Date(Date.now() + 60_000), g.fetch, { token });
		expect(read.ok).toBe(true);

		const [shift] = await forOrg(db, orgId).select(schema.shift, eq(schema.shift.source_key, PLAZA_LATE));
		expect(shift.open_sheet_ids).not.toContain(xId);
		expect(shift.open_sheet_ids).toHaveLength(3);
	});

	test('a change to a row the app just filled, before any read, lands', async () => {
		const g = sheetsHolding(wb, compute);
		const opts = (personKey: string) => ({ personKey, shiftKey: PLAZA_LATE, source: 'volunteer' as const, by: 'volunteer:x', now: NOW, writer: g.writer });
		await placePerson(db, orgId, ZONE, opts(CASEY));
		await placePerson(db, orgId, ZONE, opts(AVERY));
		const avery = await bookingOf(AVERY, PLAZA_LATE);
		await cancel(avery.source_key, g.writer);
		expect(cellOf(g, avery.sheet_id!, 'Status')).toBe('Cancelled');
		expect((await writes()).every((w) => w.written_at && !w.held_at)).toBe(true);
	});

	test('a sort of part of the columns moved the IDs: the change is held and nothing is written', async () => {
		const g = sheetsHolding(wb, compute);
		const grid = g.wb['Shifts'];
		const id = (grid[0] as string[]).indexOf('ID');
		const [a, b] = [grid.findIndex((r) => r[id] === 'id4'), grid.findIndex((r) => r[id] === 'id2')];
		[grid[a][id], grid[b][id]] = [grid[b][id], grid[a][id]];
		const status = cellOf(g, 'id4', 'Status');
		expect((await cancel((await bookingOf(CASEY, SAMPLE_THU)).source_key, g.writer)).ok).toBe(true);
		expect(cellOf(g, 'id4', 'Status')).toBe(status);
		const held = (await writes()).find((w) => w.kind === 'update')!;
		expect(held).toMatchObject({ last_error: 'changed', written_at: null });
		expect(held.held_at).not.toBeNull();
		// The cancel did not land, so no spot is added: the new row waits for it.
		expect((await writes()).find((w) => w.kind === 'append')).toMatchObject({ last_error: 'waiting', written_at: null });
	});

	test('a sort moved the ID onto an open row: a clear that would "already hold" there is held, not marked written', async () => {
		const g = sheetsHolding(wb, compute);
		const grid = g.wb['Shifts'];
		const h = grid[0] as string[];
		const [id, vol, st] = ['ID', 'Volunteer', 'Status'].map((c) => h.indexOf(c));
		// Blake's row id3 swaps IDs with an open row, as a sort of part of the columns would.
		const open = grid.findIndex((r, i) => i > 0 && r[id] && r[id] !== 'id3' && !r[vol] && !r[st]);
		expect(open).toBeGreaterThan(0);
		const mine = grid.findIndex((r) => r[id] === 'id3');
		[grid[mine][id], grid[open][id]] = [grid[open][id], grid[mine][id]];
		const before = [grid[mine][vol], grid[mine][st]];
		await answer(db, orgId, ZONE, (await bookingOf(BLAKE, MARKET_THU)).source_key, 'no', { by: 'volunteer:x', as: 'volunteer' }, NOW, g.writer);
		expect([grid[mine][vol], grid[mine][st]]).toEqual(before);
		const [held] = await writes();
		expect(held).toMatchObject({ last_error: 'changed', written_at: null });
	});

	test('a copied row carries the ID twice: the change is held and neither row is written', async () => {
		const g = sheetsHolding(wb, compute);
		const grid = g.wb['Shifts'];
		const id = (grid[0] as string[]).indexOf('ID');
		const copy = grid.find((r) => r[id] === 'id4')!.slice();
		grid[12] = copy;
		await cancel((await bookingOf(CASEY, SAMPLE_THU)).source_key, g.writer);
		expect(grid.filter((r) => r[id] === 'id4').map((r) => r[(grid[0] as string[]).indexOf('Status')])).not.toContain('Cancelled');
		expect((await writes()).find((w) => w.kind === 'update')).toMatchObject({ last_error: 'duplicate', written_at: null });
	});

	test('a Volunteer retyped in the workbook since the last read is not cleared', async () => {
		const g = sheetsHolding(wb, compute);
		const grid = g.wb['Shifts'];
		const h = grid[0] as string[];
		grid.find((r) => r[h.indexOf('ID')] === 'id3')![h.indexOf('Volunteer')] = 'Avery Example';
		await answer(db, orgId, ZONE, (await bookingOf(BLAKE, MARKET_THU)).source_key, 'no', { by: 'volunteer:x', as: 'volunteer' }, NOW, g.writer);
		expect(cellOf(g, 'id3', 'Volunteer')).toBe('Avery Example');
		expect((await writes())[0]).toMatchObject({ last_error: 'edited', written_at: null });
	});
});

describe('a booking the workbook did not take', () => {
	const CASEY_LATE = 'Casey Placeholder at Test Plaza, Friday, December 5, 4 to 6 pm';

	test('a held booking keeps a trace after the next read: Problems, Updates, and the volunteer notice fire with no cell values', async () => {
		const g = sheetsHolding(wb, compute);
		const grid = g.wb['Shifts'];
		const h = grid[0] as string[];
		// Someone typed a name on the open row after the last read.
		grid.find((r) => r[h.indexOf('ID')] === 'open1')![h.indexOf('Volunteer')] = 'Avery Example';
		const errors = vi.mocked(console.error);
		// Pre-check is temporarily unreachable, so the booking confirms and queues; drain hits the held guard.
		const writer = { ...g.writer, checkRow: async () => ({ ok: false as const, why: 'google-error' as const }) };
		expect((await book(CASEY, PLAZA_LATE, { calls: [], writer })).ok).toBe(true);
		expect((await writes())[0]).toMatchObject({ last_error: 'edited' });
		const read = await runRead(db, orgId, new Date(Date.now() + 60_000), g.fetch, { token });
		expect(read.ok).toBe(true);
		// The read shows Avery on that row; Casey's booking is not in the workbook.
		expect((await bookingOf(CASEY, PLAZA_LATE))?.state ?? 'gone').not.toBe('booked');
		expect((await writeProblems(db, orgId)).map((p) => [p.kind, p.about])).toEqual([['held', CASEY_LATE]]);
		const dropped = await droppedBookingWrites(db, orgId);
		expect(dropped).toHaveLength(1);
		expect(dropped[0]).toMatchObject({ tab: 'Shifts', kind: 'held', about: CASEY_LATE, personKey: CASEY });
		expect(dropped[0].row).toBeTypeOf('number');
		const updateItem = (await needsFor(db, (await group())!, NOW)).items.find((n) => n.id.startsWith('write-dropped:'));
		expect(updateItem).toMatchObject({ kind: 'workbook', who: 'Casey Placeholder' });
		expect(updateItem!.words).toContain('Shifts row');
		expect(updateItem!.words).not.toContain('Avery');
		const notices = await volunteerNotices(db, orgId, CASEY);
		expect(notices.map((n) => n.words)).toEqual(['Your spot on Friday, Dec 5th at Test Plaza was taken in the sheet before it saved. Pick another.']);
		// Names stay on the organizer's screen: none is logged, and sheet text never leaks.
		expect(errors.mock.calls.flat().map(String).join(' ')).not.toMatch(/Casey|Avery|Test Plaza/);
	});

	test('a booking given up after 5 tries names the person and the shift too, and notifies after a read drops it', async () => {
		const failing = scripted({ ok: false, why: 'google-error' });
		await book(CASEY, PLAZA_LATE, failing);
		for (const m of [1, 3, 7, 15]) await drainWrites(db, orgId, new Date(NOW.getTime() + m * 60_000), failing.writer);
		expect((await writeProblems(db, orgId)).map((p) => [p.kind, p.about])).toEqual([['not-written', CASEY_LATE]]);
		expect(await droppedBookingWrites(db, orgId)).toEqual([]);
		// Next read drops the never-written booking when someone else filled the row.
		const g = sheetsHolding(wb, compute);
		const grid = g.wb['Shifts'];
		const h = grid[0] as string[];
		grid.find((r) => r[h.indexOf('ID')] === 'open1')![h.indexOf('Volunteer')] = 'Avery Example';
		expect((await runRead(db, orgId, new Date(Date.now() + 60_000), g.fetch, { token })).ok).toBe(true);
		const dropped = await droppedBookingWrites(db, orgId);
		expect(dropped).toHaveLength(1);
		expect(dropped[0]).toMatchObject({ tab: 'Shifts', kind: 'not-written', about: CASEY_LATE, personKey: CASEY });
		expect((await volunteerNotices(db, orgId, CASEY)).map((n) => n.words)).toEqual([
			'Your spot on Friday, Dec 5th at Test Plaza did not save to the sheet before it updated. Pick another.'
		]);
		expect(await dismissVolunteerNotice(db, orgId, CASEY, dropped[0].id)).toBe(true);
		expect(await volunteerNotices(db, orgId, CASEY)).toEqual([]);
	});
});

describe('a cleared row is filled again', () => {
	const pencil = (personKey: string, shiftKey: string, w = scripted()) =>
		placePerson(db, orgId, ZONE, { personKey, shiftKey, pencil: true, source: 'organizer', by: 'organizer@example.org', now: NOW, writer: w.writer });

	test('after a no clears the row, the next booking fills that same row', async () => {
		expect((await pencil(BLAKE, PLAZA_LATE)).ok).toBe(true);
		const blake = await bookingOf(BLAKE, PLAZA_LATE);
		expect(blake.source_key).toBe('row:open1');
		await answer(db, orgId, ZONE, blake.source_key, 'no', { by: 'volunteer:x', as: 'volunteer' }, NOW, scripted().writer);
		const w = scripted();
		expect((await book(CASEY, PLAZA_LATE, w)).ok).toBe(true);
		expect(w.calls).toEqual([
			{ fn: 'writeRow', args: ['made-up-sheet', 'Shifts', 'open1', { Volunteer: 'Casey Placeholder', Status: 'Tentative', 'Emails sent': '' }, { expect: { Date: '45996', Location: 'Test Plaza', Start: '4pm', Volunteer: '', Status: '' } }] }
		]);
		expect((await bookingOf(CASEY, PLAZA_LATE)).source_key).toBe('row:open1');
		// Blake's no stays, as an app record, and its queued clear moved with it.
		const declined = await bookingOf(BLAKE, PLAZA_LATE);
		expect(declined).toMatchObject({ state: 'declined', sheet_id: null });
		expect(declined.source_key).toMatch(/^app:/);
		const clears = (await writes()).filter((x) => x.cells.Volunteer === '');
		expect(clears.map((x) => x.record_key)).toEqual([declined.source_key]);
	});

	test("a refilled row's old booking takes its plan with it", async () => {
		expect((await pencil(BLAKE, PLAZA_LATE)).ok).toBe(true);
		const blake = await bookingOf(BLAKE, PLAZA_LATE);
		await forOrg(db, orgId).insert(schema.sheet_plan, { booking_key: blake.source_key, person_key: BLAKE, shift_key: PLAZA_LATE, answered_at: NOW, answered_by: 'dana@example.org', has: 'print' });
		await answer(db, orgId, ZONE, blake.source_key, 'no', { by: 'volunteer:x', as: 'volunteer' }, NOW, scripted().writer);
		expect((await book(CASEY, PLAZA_LATE)).ok).toBe(true);
		const declined = await bookingOf(BLAKE, PLAZA_LATE);
		expect(declined.source_key).toMatch(/^app:/);
		const plans = await forOrg(db, orgId).select(schema.sheet_plan);
		expect(plans.map((p) => p.booking_key)).toEqual([declined.source_key]);
	});

	test('a cancelled row keeps its name, so the next booking fills the next open row', async () => {
		await book(CASEY, PLAZA_LATE);
		await answer(db, orgId, ZONE, 'row:open1', 'cancel', { by: 'volunteer:x', as: 'volunteer' }, NOW, scripted().writer);
		const w = scripted();
		expect((await book(AVERY, PLAZA_LATE, w)).ok).toBe(true);
		expect(w.calls.map((c) => [c.fn, c.args[2]])).toEqual([['writeRow', 'open3']]);
	});
});

describe('written rows read back the same', () => {
	test('dates, starts and ends the app writes read back as the same shift', () => {
		const headers = ['Date', 'Start', 'End', 'Time', 'Location', 'Volunteer', 'Status', ...SHIFTS_HEADERS.filter((h) => !['Date', 'Time', 'Location', 'Volunteer', 'Status'].includes(h))];
		const cases: [string, string, string][] = [
			['2025-12-05', '09:00', '12:00'],
			['2026-01-31', '19:30', '20:30'],
			['2026-02-28', '11:00', '14:00'],
			['2026-03-01', '12:00', '13:15'],
			['2026-06-15', '07:00', '08:00']
		];
		// The date goes in as typed; Start and End go in RAW, as text.
		const typed = cases.map(([d, s, e]) => [asTyped(dateCell(d)), clockCell(s), clockCell(e), '=TIME', 'Test Plaza', 'Avery Example', 'Tentative']);
		const grid = shown({ Shifts: [headers, ...typed] } as Workbook, compute)['Shifts'];
		const columns = Object.fromEntries(headers.map((h, i) => [h, i]));
		const { rows, problems } = parseShifts(grid as Cell[][], columns);
		expect(problems).toEqual([]);
		expect(rows.map((r) => [r.date, r.start, r.end, r.status])).toEqual(cases.map(([d, s, e]) => [d, s, e, 'booked']));
	});

	test('filled rows read back the same: no row is added, no formula is written, and parity finds nothing', async () => {
		const g = sheetsHolding(wb, compute);
		const opts = (personKey: string, shiftKey: string) => ({ personKey, shiftKey, source: 'volunteer' as const, by: 'volunteer:x', now: NOW, writer: g.writer });
		const rows = g.wb['Shifts'].length;
		expect((await placePerson(db, orgId, ZONE, opts(CASEY, PLAZA_LATE))).ok).toBe(true);
		expect((await placePerson(db, orgId, ZONE, opts(AVERY, PLAZA_LATE))).ok).toBe(true);
		const sent = await writes();
		expect(sent.every((w) => w.written_at && w.kind === 'update')).toBe(true);
		expect(g.overwritten).toEqual([]);
		expect(g.wb['Shifts'].length).toBe(rows);
		expect([cellOf(g, 'open1', 'Volunteer'), cellOf(g, 'open3', 'Volunteer')]).toEqual(['Casey Placeholder', 'Avery Example']);

		const before = (await db.select().from(schema.booking).where(eq(schema.booking.shift_key, PLAZA_LATE))).map((b) => [b.source_key, b.person_key, b.state]).sort();
		const read = await runRead(db, orgId, new Date(Date.now() + 60_000), g.fetch, { token });
		expect(read.ok).toBe(true);
		const after = (await db.select().from(schema.booking).where(eq(schema.booking.shift_key, PLAZA_LATE))).map((b) => [b.source_key, b.person_key, b.state]).sort();
		expect(after).toEqual(before);
		expect(await parityProblems(db, orgId)).toEqual([]);
	});

	test('two drains at once never run together: the rows land on different rows', async () => {
		const g = sheetsHolding(wb, compute);
		const add = (id: string) =>
			queueWrite(db, orgId, { tab: 'Shifts', sheetId: id, kind: 'append', recordKey: `row:${id}`, cells: { Date: '2025-12-06', Start: '9am', End: '10am', Location: 'Test Plaza', Volunteer: 'Avery Example', Status: 'Tentative' } });
		await add('first');
		const one = drainWrites(db, orgId, NOW, g.writer);
		await add('second');
		const two = drainWrites(db, orgId, NOW, g.writer);
		await Promise.all([one, two]);
		// A drain that found the group taken returned at once; what it left goes on the next.
		await drainWrites(db, orgId, NOW, g.writer);
		const ids = g.wb['Shifts'].map((r) => r[(g.wb['Shifts'][0] as string[]).indexOf('ID')]);
		const rows = ['first', 'second'].map((id) => ids.indexOf(id));
		expect(rows.every((r) => r > 0)).toBe(true);
		expect(new Set(rows).size).toBe(2);
		expect(g.overwritten).toEqual([]);
	});
});

describe('book every pick and its sheets answer in a synced group', () => {
	test('a sheets answer with two picks saves both plans and fills open rows, adding none', async () => {
		// The Shifts tab with the two plan columns at its right end.
		const withPlan = synced();
		withPlan['Shifts'] = withPlan['Shifts'].map((r, i) => (i === 0 ? [...r, 'Sheets plan', 'Return plan'] : [...r, null, null]));
		db = await testDb();
		orgId = await seededGroup(db, shown(withPlan, compute));
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		const g = sheetsHolding(withPlan, compute);
		const shiftsBefore = await forOrg(db, orgId).select(schema.shift);

		const done = await takeSpots(db, orgId, ZONE, {
			personKey: CASEY,
			shiftKeys: [PLAZA_LATE, PLAZA_EARLY],
			sheets: { have: false, count: 5, how: 'pickup' },
			by: `volunteer:${CASEY}`,
			now: NOW,
			writer: g.writer
		});
		expect([...done.booked].sort()).toEqual([PLAZA_EARLY, PLAZA_LATE].sort());
		const plans = await forOrg(db, orgId).select(schema.sheet_plan, eq(schema.sheet_plan.person_key, CASEY));
		expect(plans.filter((p) => p.has === 'pickup' && p.sheets === 5)).toHaveLength(2);

		// Since 2026-12-08 the plan words stay off Shifts: the Sheet log carries the plan, and Stack ID links the row.
		const sent = await writes();
		expect(sent.filter((w) => 'Sheets plan' in w.cells || 'Return plan' in w.cells)).toHaveLength(0);
		for (const shiftKey of [PLAZA_LATE, PLAZA_EARLY]) {
			const b = await bookingOf(CASEY, shiftKey);
			expect(b.state).toBe('booked');
			expect(cellOf(g, b.sheet_id!, 'Volunteer')).toBe('Casey Placeholder');
			expect(cellOf(g, b.sheet_id!, 'Sheets plan') ?? '').toBe('');
		}
		// A booking fills an open row and never adds one.
		expect(sent.every((w) => w.kind === 'update')).toBe(true);
		expect(await forOrg(db, orgId).select(schema.shift)).toHaveLength(shiftsBefore.length);
	});
});

describe('a Shifts row reused by a new volunteer (six-volunteer run, 2026-12-07)', () => {
	test('the new volunteer never takes over the last one\'s sheets plan, and booking two shifts plans both', async () => {
		const g = sheetsHolding(wb, compute);
		const take = (personKey: string, shiftKeys: string[], sheets: { have: true } | { have: false; count: number; how: 'pickup' | 'dropoff' }, at: Date) =>
			takeSpots(db, orgId, ZONE, { personKey, shiftKeys, sheets, by: `volunteer:${personKey}`, now: at, writer: g.writer });
		const plans = (personKey: string) => forOrg(db, orgId).select(schema.sheet_plan, eq(schema.sheet_plan.person_key, personKey));
		// Avery takes the one early spot and needs a drop-off.
		expect((await take(AVERY, [PLAZA_EARLY], { have: false, count: 5, how: 'dropoff' }, NOW)).booked).toEqual([PLAZA_EARLY]);
		const averys = await bookingOf(AVERY, PLAZA_EARLY);
		// Dennis clears Avery off the row in the workbook, and the app reads it.
		const grid = g.wb['Shifts'];
		const h = grid[0] as string[];
		const row = grid.find((r) => `row:${r[h.indexOf('ID')]}` === averys.source_key)!;
		row[h.indexOf('Volunteer')] = null;
		row[h.indexOf('Status')] = null;
		expect((await runRead(db, orgId, new Date(Date.now() + 60_000), g.fetch, { token })).ok).toBe(true);
		// Casey books the same row, and both Friday shifts together, with sheets in hand.
		const later = new Date(NOW.getTime() + 3_600_000);
		expect((await take(CASEY, [PLAZA_EARLY, PLAZA_LATE], { have: true }, later)).booked.sort()).toEqual([PLAZA_EARLY, PLAZA_LATE].sort());
		const caseys = await plans(CASEY);
		expect(caseys).toHaveLength(2);
		expect(caseys.every((p) => p.has === 'have')).toBe(true);
		expect(caseys.map((p) => p.booking_key)).toContain(averys.source_key);
		// Avery's answer is kept as Avery's, on a key no booking has.
		const [old] = await plans(AVERY);
		expect(old).toMatchObject({ has: 'dropoff', sheets: 5 });
		expect(old.booking_key.startsWith('gone:')).toBe(true);
		// A read after keeps it so.
		expect((await runRead(db, orgId, new Date(Date.now() + 120_000), g.fetch, { token })).ok).toBe(true);
		expect((await plans(CASEY)).map((p) => p.booking_key)).toContain(averys.source_key);
	});
});

describe('new open Shifts rows with no hidden ID (Bug 1)', () => {
	test('a new open Shifts row with no ID is stamped and offered on openSpots in a single read, and can be booked right away', async () => {
		const g = sheetsHolding(wb, compute);
		const locHeaders = g.wb['Locations'][0] as string[];
		g.wb['Locations'].push(locHeaders.map((c) => ({ Location: 'Mock Park', Quadrant: 'NE', Days: 'Sat', 'People wanted per shift': 1 }[c] ?? null)));
		const grid = g.wb['Shifts'];
		const h = grid[0] as string[];
		const newPark = h.map((c) => ({
			Date: asTyped(dateCell('2025-12-06')),
			Start: clockCell('14:00'),
			End: clockCell('16:00'),
			Time: '=TIME',
			Location: 'Mock Park',
			Spots: '=SPOTS(1)',
			ID: ''
		}[c] ?? null));
		grid.push(newPark);
		const SAT_PARK = 'shift:place:mock park:2025-12-06:14:00-16:00';

		const read = await runRead(db, orgId, new Date(Date.now() + 60_000), g.fetch, { token });
		expect(read.ok).toBe(true);
		// stampIds gave the row an ID in the sheet...
		const stampedId = String(newPark[h.indexOf('ID')] ?? '');
		expect(stampedId).not.toBe('');
		// ...and that same read carried it into open_sheet_ids so openSpots offers it right away.
		const spots = await openSpots(db, (await group())!, NOW, 14, CASEY);
		expect(spots.map((s) => s.key)).toContain(SAT_PARK);

		const res = await book(CASEY, SAT_PARK, { calls: [], writer: g.writer });
		expect(res.ok).toBe(true);
		expect((await bookingOf(CASEY, SAT_PARK))?.sheet_id).toBe(stampedId);
		expect(cellOf(g, stampedId, 'Volunteer')).toBe('Casey Placeholder');
	});
});

describe('live sheet pre-check before booking (Bug 2)', () => {
	test('if open1 was taken in the sheet, booking checks open3 and uses it cleanly', async () => {
		const g = sheetsHolding(wb, compute);
		const grid = g.wb['Shifts'];
		const h = grid[0] as string[];
		grid.find((r) => r[h.indexOf('ID')] === 'open1')![h.indexOf('Volunteer')] = 'Avery Example';
		const checked: string[] = [];
		const writer = {
			...g.writer,
			checkRow: async (id: string, tab: string, rowId: string, cells: Cells, opts?: Parameters<typeof g.writer.checkRow>[4]) => {
				checked.push(rowId);
				return g.writer.checkRow(id, tab, rowId, cells, opts);
			}
		};
		const res = await book(CASEY, PLAZA_LATE, { calls: [], writer });
		expect(res.ok).toBe(true);
		expect(checked).toEqual(['open1', 'open3']);
		expect((await bookingOf(CASEY, PLAZA_LATE))?.sheet_id).toBe('open3');
		expect(cellOf(g, 'open3', 'Volunteer')).toBe('Casey Placeholder');
	});

	test('booking uses checkRow with known ID column and writeRow with one batchGet each (5 Sheets requests total)', async () => {
		const g = sheetsHolding(wb, compute);
		const urls: string[] = [];
		const countingFetch = ((input: string | URL | Request, init?: RequestInit) => {
			urls.push(String(input));
			return g.fetch(input, init);
		}) as typeof fetch;
		const writer = {
			writeRow: ((w, t, i, c, o = {}) => writeRow(w, t, i, c, { ...o, token, fetch: countingFetch })) as typeof writeRow,
			appendRow: ((w, t, i, c, o = {}) => appendRow(w, t, i, c, { ...o, token, fetch: countingFetch })) as typeof appendRow,
			checkRow: ((w, t, i, e, o = {}) => checkRow(w, t, i, e, { ...o, token, fetch: countingFetch })) as typeof checkRow
		};
		// Use a unique workbook ID so no cached ID column from other tests exists.
		await db.update(schema.org).set({ workbook_id: 'made-up-sheet-count-check' }).where(eq(schema.org.id, orgId));
		const res = await placePerson(db, orgId, ZONE, {
			personKey: CASEY,
			shiftKey: PLAZA_LATE,
			source: 'volunteer',
			by: `volunteer:${CASEY}`,
			now: NOW,
			writer
		});
		expect(res.ok).toBe(true);
		// checkRow: 2 GETs (batchGet headers+ID column, batchGet row cells); writeRow: 2 GETs + 1 POST (batchUpdate).
		expect(urls).toHaveLength(5);
		expect(urls[0]).toContain('values:batchGet');
		const idHeaderIdx = (wb['Shifts'][0] as string[]).indexOf('ID');
		const idLetter = String.fromCharCode(65 + idHeaderIdx);
		expect(new URL(urls[0]).searchParams.getAll('ranges')).toEqual(["'Shifts'!1:1", `'Shifts'!${idLetter}:${idLetter}`]);
		expect(urls[2]).toContain('values:batchGet');
		expect(new URL(urls[2]).searchParams.getAll('ranges')).toEqual(["'Shifts'!1:1", `'Shifts'!${idLetter}:${idLetter}`]);
	});

	test('when the only open row is filled or shifted in the sheet, placePerson and takeSpots return JUST_TAKEN and book nothing for it', async () => {
		const g = sheetsHolding(wb, compute);
		const grid = g.wb['Shifts'];
		const h = grid[0] as string[];
		// Single open row for PLAZA_EARLY is filled by Avery; open1 for PLAZA_LATE has its Location changed.
		grid.find((r) => r[h.indexOf('ID')] === 'open2')![h.indexOf('Volunteer')] = 'Avery Example';
		grid.find((r) => r[h.indexOf('ID')] === 'open1')![h.indexOf('Location')] = 'Other Place';

		const single = await book(CASEY, PLAZA_EARLY, { calls: [], writer: g.writer });
		expect(single).toEqual({ ok: false, why: JUST_TAKEN });
		expect(await bookingOf(CASEY, PLAZA_EARLY)).toBeUndefined();
		expect(await writes()).toEqual([]);

		// Batch pick: PLAZA_EARLY fails with justTaken while PLAZA_LATE falls back to open3 and succeeds.
		const multi = await takeSpots(db, orgId, ZONE, {
			personKey: CASEY,
			shiftKeys: [PLAZA_EARLY, PLAZA_LATE],
			sheets: { have: true },
			by: `volunteer:${CASEY}`,
			now: NOW,
			writer: g.writer
		});
		expect(multi.booked).toEqual([PLAZA_LATE]);
		expect(multi.justTaken).toEqual([PLAZA_EARLY]);
		expect(await bookingOf(CASEY, PLAZA_EARLY)).toBeUndefined();
		expect((await bookingOf(CASEY, PLAZA_LATE))?.sheet_id).toBe('open3');
	});

	test('when the sheet is unreachable during pre-check, booking still confirms and queues', async () => {
		const errs: unknown[] = [
			{ ok: false, why: 'google-error' as const },
			{ ok: false, why: 'timeout' as const },
			new ServiceAccountConfigError()
		];
		for (const err of errs) {
			const g = sheetsHolding(synced(), compute);
			const freshDb = await testDb();
			const freshOrgId = await seededGroup(freshDb, shown(g.wb, compute));
			await freshDb.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, freshOrgId));
			const unreachableWriter = {
				...g.writer,
				checkRow: async () => {
					if (err instanceof Error) throw err;
					return err as WriteResult;
				}
			};
			const res = await placePerson(freshDb, freshOrgId, ZONE, {
				personKey: CASEY,
				shiftKey: PLAZA_EARLY,
				source: 'volunteer',
				by: `volunteer:${CASEY}`,
				now: NOW,
				writer: unreachableWriter
			});
			expect(res.ok).toBe(true);
			expect(await forOrg(freshDb, freshOrgId).select(schema.sheet_write)).toHaveLength(1);
		}
	});

	test('cancelling before read or finding the same volunteer already on the shift leaves no false taken notice', async () => {
		const g = sheetsHolding(wb, compute);
		const grid = g.wb['Shifts'];
		const h = grid[0] as string[];
		// Held booking for Casey, then organizer writes Casey on open3 in the sheet -> no lost spot notice.
		grid.find((r) => r[h.indexOf('ID')] === 'open1')![h.indexOf('Volunteer')] = 'Avery Example';
		const unreachablePrecheck = { ...g.writer, checkRow: async () => ({ ok: false as const, why: 'google-error' as const }) };
		expect((await book(CASEY, PLAZA_LATE, { calls: [], writer: unreachablePrecheck })).ok).toBe(true);
		const r3 = grid.find((r) => r[h.indexOf('ID')] === 'open3')!;
		r3[h.indexOf('Volunteer')] = 'Casey Placeholder';
		r3[h.indexOf('Status')] = 'Tentative';
		expect((await runRead(db, orgId, new Date(Date.now() + 60_000), g.fetch, { token })).ok).toBe(true);
		expect(await volunteerNotices(db, orgId, CASEY)).toEqual([]);

		// Cancelling a held booking before the next read also leaves no false taken notice.
		const freshDb = await testDb();
		const freshOrgId = await seededGroup(freshDb, shown(wb, compute));
		await freshDb.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, freshOrgId));
		const g2 = sheetsHolding(synced(), compute);
		const grid2 = g2.wb['Shifts'];
		const h2 = grid2[0] as string[];
		grid2.find((r) => r[h2.indexOf('ID')] === 'open2')![h2.indexOf('Volunteer')] = 'Avery Example';
		expect((await placePerson(freshDb, freshOrgId, ZONE, { personKey: CASEY, shiftKey: PLAZA_EARLY, source: 'volunteer', by: `volunteer:${CASEY}`, now: NOW, writer: unreachablePrecheck })).ok).toBe(true);
		await answer(freshDb, freshOrgId, ZONE, 'row:open2', 'cancel', { by: `volunteer:${CASEY}`, as: 'volunteer' }, NOW, unreachablePrecheck);
		expect((await runRead(freshDb, freshOrgId, new Date(Date.now() + 60_000), g2.fetch, { token })).ok).toBe(true);
		expect(await volunteerNotices(freshDb, freshOrgId, CASEY)).toEqual([]);
	});
});
