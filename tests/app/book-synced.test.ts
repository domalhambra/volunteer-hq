import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { and, eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { answer, CONFIRM_LATER, lapsePencils, placePerson, SETUP_FIRST } from '../../src/lib/server/app/book';
import { openSpots } from '../../src/lib/server/app/volunteer';
import { upkeep } from '../../src/lib/server/app/settings';
import { runRead } from '../../src/lib/server/mirror/run';
import { parityProblems } from '../../src/lib/server/sync/outbox';
import { appendRow, writeRow, type WriteResult } from '../../src/lib/server/sync/sheets';
import { dateCell, timeCell } from '../../src/lib/server/sync/shiftCells';
import { parseShifts } from '../../src/lib/workbook/tabs/shifts';
import { parsePeople } from '../../src/lib/workbook/tabs/people';
import { TABS, type Cell, type Workbook } from '../../src/lib/workbook/shape';
import { makeWorkbook, withExtraColumn } from '../fixtures/workbook';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { asTyped, sheetsHolding } from '../helpers/fakeSheets';
import { token } from '../mirror/google';

type Db = Awaited<ReturnType<typeof testDb>>;
const ZONE = 'America/New_York';
const NOW = new Date('2025-12-02T12:00:00Z');
const AVERY = 'email:avery@example.org';
const BLAKE = 'email:blake@example.org';
const CASEY = 'email:casey@example.org';
const DEVON = 'email:devon@example.org';
const MARKET_THU = 'shift:place:example market:2025-12-04:09:00-12:00';
/** Friday 4 to 6 pm at Test Plaza: one open row, two spots. */
const PLAZA_LATE = 'shift:place:test plaza:2025-12-05:16:00-18:00';
/** Friday 7 to 8 am at Test Plaza: one open row, one spot. */
const PLAZA_EARLY = 'shift:place:test plaza:2025-12-05:07:00-08:00';
const ID_AT = 16;

/** The made-up workbook with an ID on every Shifts row, and two open rows on Friday. */
function synced(): Workbook {
	const wb = withExtraColumn(makeWorkbook(), 'Shifts', 'ID', ID_AT);
	const headers = wb['Shifts'][0] as string[];
	const row = (r: Record<string, Cell>) => headers.map((h) => r[h] ?? null);
	wb['Shifts'] = [
		...wb['Shifts'].map((r, i) => (i === 0 ? r : Object.assign(r.slice(), { [ID_AT]: `id${i + 1}` }))),
		row({ Date: 45996, Time: '4–6pm', Location: 'Test Plaza', Spots: '0 of 2', ID: 'open1' }),
		row({ Date: 45996, Time: '7–8am', Location: 'Test Plaza', Spots: '0 of 1', ID: 'open2' })
	];
	return wb;
}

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
	orgId = await seededGroup(db, wb);
	await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
});
afterEach(() => vi.restoreAllMocks());

const book = (personKey: string, shiftKey: string, w = scripted()) =>
	placePerson(db, orgId, ZONE, { personKey, shiftKey, source: 'volunteer', by: `volunteer:${personKey}`, now: NOW, writer: w.writer });
const writes = () => forOrg(db, orgId).select(schema.sheet_write);
const bookingOf = async (personKey: string, shiftKey: string) =>
	(await db.select().from(schema.booking).where(and(eq(schema.booking.person_key, personKey), eq(schema.booking.shift_key, shiftKey))))[0];
const group = async () => (await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0];

describe('booking in a synced group', () => {
	test('the reader reads the Setup form: Casey has it on file, Devon does not', async () => {
		const people = await db.select().from(schema.person);
		expect(Object.fromEntries(people.map((p) => [p.source_key, p.setup_on_file]))).toMatchObject({ [AVERY]: true, [CASEY]: true, [DEVON]: false });
	});

	test('"Setup form on file" decides when the workbook has it: Yes or Staff, in any case', () => {
		const people = makeWorkbook()['People'];
		const at = people[0].length;
		const answers = ['Yes', 'staff', 'No', null];
		const grid = people.map((r, i) => [...r, i === 0 ? 'Setup form on file' : answers[i - 1]]);
		const columns = Object.fromEntries((grid[0] as string[]).map((h, i) => [h, i]));
		expect(columns['Setup form on file']).toBe(at);
		// The column wins over Onboarded, which three of the four have.
		expect(parsePeople(grid, columns).rows.map((p) => p.setupOnFile)).toEqual([true, true, false, false]);
	});

	test('booking an open row fills it: Volunteer and Status Tentative, same ID', async () => {
		const w = scripted();
		const done = await book(CASEY, PLAZA_LATE, w);
		expect(done).toMatchObject({ ok: true, bookingKey: 'row:open1' });
		expect(await bookingOf(CASEY, PLAZA_LATE)).toMatchObject({ source_key: 'row:open1', sheet_id: 'open1', state: 'booked', source: 'volunteer' });
		// Written in the same request, after the booking committed.
		expect(w.calls).toEqual([
			{ fn: 'writeRow', args: ['made-up-sheet', 'Shifts', 'open1', { Volunteer: 'Casey Placeholder', Status: 'Tentative' }, { expect: { Volunteer: '' } }] }
		]);
		const [sent] = await writes();
		expect(sent).toMatchObject({ kind: 'update', sheet_id: 'open1', record_key: 'row:open1' });
		expect(sent.written_at).not.toBeNull();
	});

	test('booking a shift whose open row is taken appends a row with a new ID', async () => {
		await book(CASEY, PLAZA_LATE);
		const w = scripted();
		const done = await book(AVERY, PLAZA_LATE, w);
		expect(done.ok).toBe(true);
		const avery = await bookingOf(AVERY, PLAZA_LATE);
		expect(avery.sheet_id).toMatch(/^[A-Za-z0-9_-]{12}$/);
		expect(avery.sheet_id).not.toBe('open1');
		expect(avery.source_key).toBe(`row:${avery.sheet_id}`);
		expect(w.calls).toEqual([
			{
				fn: 'appendRow',
				args: ['made-up-sheet', 'Shifts', avery.sheet_id, { Date: '2025-12-05', Time: '4pm–6pm', Location: 'Test Plaza', Volunteer: 'Avery Example', Status: 'Tentative' }]
			}
		]);
	});

	test('two bookings for the last spot: one ok, one told it is full', async () => {
		const results = await Promise.all([book(CASEY, PLAZA_EARLY), book(AVERY, PLAZA_EARLY)]);
		expect(results.filter((r) => r.ok)).toHaveLength(1);
		expect(results.find((r) => !r.ok)).toEqual({ ok: false, why: 'This shift is full. Every spot is taken.' });
		// One write, for the one booking.
		expect(await writes()).toHaveLength(1);
	});

	test('a person without the Setup form on file is not offered a booking', async () => {
		expect(await openSpots(db, await group(), NOW, 14, DEVON)).toEqual([]);
		expect((await openSpots(db, await group(), NOW, 14, CASEY)).map((s) => s.key)).toContain(PLAZA_LATE);
		expect(await book(DEVON, PLAZA_LATE)).toEqual({ ok: false, why: SETUP_FIRST });
		expect(await writes()).toHaveLength(0);
	});

	test('a moved group still books without the Setup form, and writes nothing', async () => {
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

	test("can't make it writes Cancelled; put me back writes Tentative", async () => {
		const casey = (await bookingOf(CASEY, 'shift:place:sample library:2025-12-04:19:30-20:30')).source_key;
		const w = scripted();
		await answer(db, orgId, ZONE, casey, 'cancel', { by: 'volunteer:x', as: 'volunteer' }, NOW, w.writer);
		await answer(db, orgId, ZONE, casey, 'putback', { by: 'volunteer:x', as: 'volunteer' }, NOW, w.writer);
		expect(w.calls.map((c) => c.args.slice(1, 4))).toEqual([
			['Shifts', 'id4', { Status: 'Cancelled' }],
			['Shifts', 'id4', { Status: 'Tentative' }]
		]);
	});

	test('"I will be there" does not mark Confirmed: that waits for the check-in', async () => {
		const casey = (await bookingOf(CASEY, 'shift:place:sample library:2025-12-04:19:30-20:30')).source_key;
		expect(await answer(db, orgId, ZONE, casey, 'confirm', { by: 'volunteer:x', as: 'volunteer' }, NOW)).toEqual({ ok: false, why: CONFIRM_LATER });
		expect(await writes()).toHaveLength(0);
	});

	test('a pencil-in that ran out clears its row', async () => {
		const w = scripted();
		expect(await lapsePencils(db, orgId, ZONE, new Date('2025-12-04T15:00:00Z'), w.writer)).toBe(1);
		expect((await bookingOf(BLAKE, MARKET_THU)).state).toBe('lapsed');
		expect(w.calls.map((c) => c.args.slice(1, 4))).toEqual([['Shifts', 'id3', { Volunteer: '', Status: '' }]]);
	});

	test('the scheduled upkeep lapses a synced group\'s pencil-ins, and makes no shifts ahead', async () => {
		const shiftsBefore = (await db.select().from(schema.shift)).length;
		await upkeep(db, new Date('2025-12-04T15:00:00Z'));
		expect((await bookingOf(BLAKE, MARKET_THU)).state).toBe('lapsed');
		expect((await writes()).map((w) => [w.sheet_id, w.cells])).toEqual([['id3', { Volunteer: '', Status: '' }]]);
		expect((await db.select().from(schema.shift)).length).toBe(shiftsBefore);
	});
});

describe('written rows read back the same', () => {
	test('dates and times the app writes read back as the same shift', () => {
		const headers = ['Date', 'Time', 'Location', 'Volunteer', 'Status', ...TABS.shifts.headers.filter((h) => !['Date', 'Time', 'Location', 'Volunteer', 'Status'].includes(h))];
		const cases: [string, string, string][] = [
			['2025-12-05', '09:00', '12:00'],
			['2026-01-31', '19:30', '20:30'],
			['2026-02-28', '11:00', '14:00'],
			['2026-03-01', '12:00', '13:15'],
			['2026-06-15', '07:00', '08:00']
		];
		const grid = [headers, ...cases.map(([d, s, e]) => [asTyped(dateCell(d)), asTyped(timeCell(s, e)), 'Test Plaza', 'Avery Example', 'Tentative'])];
		const columns = Object.fromEntries(headers.map((h, i) => [h, i]));
		const { rows, problems } = parseShifts(grid as Cell[][], columns);
		expect(problems).toEqual([]);
		expect(rows.map((r) => [r.date, r.start, r.end, r.status])).toEqual(cases.map(([d, s, e]) => [d, s, e, 'booked']));
	});

	test('a booked row lands in the workbook, the next read shows the same booking, and parity finds nothing', async () => {
		const g = sheetsHolding(wb);
		const opts = (personKey: string, shiftKey: string) => ({ personKey, shiftKey, source: 'volunteer' as const, by: 'volunteer:x', now: NOW, writer: g.writer });
		expect((await placePerson(db, orgId, ZONE, opts(CASEY, PLAZA_LATE))).ok).toBe(true);
		expect((await placePerson(db, orgId, ZONE, opts(AVERY, PLAZA_LATE))).ok).toBe(true);
		const sent = await writes();
		expect(sent.every((w) => w.written_at)).toBe(true);
		const before = (await db.select().from(schema.booking).where(eq(schema.booking.shift_key, PLAZA_LATE))).map((b) => [b.source_key, b.person_key, b.state]).sort();

		const read = await runRead(db, orgId, new Date(Date.now() + 60_000), g.fetch, { token });
		expect(read.ok).toBe(true);
		const after = (await db.select().from(schema.booking).where(eq(schema.booking.shift_key, PLAZA_LATE))).map((b) => [b.source_key, b.person_key, b.state]).sort();
		expect(after).toEqual(before);
		expect(await parityProblems(db, orgId)).toEqual([]);
		// The appended row's date went in as a true date, not text.
		const appended = g.wb['Shifts'].at(-1)!;
		expect(typeof appended[0]).toBe('number');
	});
});
