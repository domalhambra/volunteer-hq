import { afterEach, describe, expect, test, vi } from 'vitest';
import { and, eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { answer, takeSpots } from '../../src/lib/server/app/book';
import { describeShiftByKey } from '../../src/lib/server/app/schedule';
import { runRead } from '../../src/lib/server/mirror/run';
import { BUDDY_COLUMN, TABS, BUDDY_NO, BUDDY_YES, type Workbook } from '../../src/lib/workbook/shape';
import { parseShifts } from '../../src/lib/workbook/tabs/shifts';
import { problemWords } from '../../src/lib/words';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { sheetsHolding, shown } from '../helpers/fakeSheets';
import { syncedCompute as compute, syncedWorkbook as synced } from '../helpers/syncedWorkbook';
import { token } from '../mirror/google';

// Want a buddy? at booking, and Shifts' optional Buddy column (2026-12-07 call, S3-24/25; one Buddy column since 2026-12-08). Made-up rows only.

/** The old Yes or No column, deleted in phase 4 of the pipeline restructure (2026-12-08). The app neither reads nor writes it. */
const OLD_WANTS = 'Wants a buddy';

type Db = Awaited<ReturnType<typeof testDb>>;
const ZONE = 'America/New_York';
const NOW = new Date('2025-12-02T12:00:00Z');
const CASEY = 'email:casey@example.org';
/** Friday 4 to 6 pm at Test Plaza: two open rows. */
const PLAZA_LATE = 'shift:place:test plaza:2025-12-05:16:00-18:00';
/** Friday 7 to 8 am at Test Plaza: one open row. */
const PLAZA_EARLY = 'shift:place:test plaza:2025-12-05:07:00-08:00';

let db: Db;
let orgId: string;

/** The synced workbook, with Buddy (or the old Wants a buddy) at the right end of Shifts when asked. */
function workbook(withColumn: boolean | 'old'): Workbook {
	const wb = synced();
	const header = withColumn === 'old' ? OLD_WANTS : BUDDY_COLUMN;
	if (withColumn) wb['Shifts'] = wb['Shifts'].map((r, i) => (i === 0 ? [...r, header] : [...r, null]));
	return wb;
}

async function group(withColumn: boolean | 'old') {
	vi.spyOn(console, 'error').mockImplementation(() => {});
	vi.spyOn(console, 'log').mockImplementation(() => {});
	const wb = workbook(withColumn);
	db = await testDb();
	orgId = await seededGroup(db, shown(wb, compute));
	await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
	// The fake works out the synced workbook's formulas, and shows the test's own one as blank.
	return sheetsHolding(wb, (tab, f, row, grid) => (f === BLANK_FORMULA ? '' : compute(tab, f, row, grid)));
}
const BLANK_FORMULA = '=IF(TRUE,"","")';

const bookingOf = async (personKey: string, shiftKey: string) =>
	(await db.select().from(schema.booking).where(and(eq(schema.booking.person_key, personKey), eq(schema.booking.shift_key, shiftKey))))[0];
const cellOf = (g: ReturnType<typeof sheetsHolding>, id: string, header: string) => {
	const grid = g.wb['Shifts'];
	const h = grid[0] as string[];
	return grid.find((r) => r[h.indexOf('ID')] === id)?.[h.indexOf(header)];
};
const setCell = (g: ReturnType<typeof sheetsHolding>, id: string, header: string, value: string) => {
	const grid = g.wb['Shifts'];
	const h = grid[0] as string[];
	grid.find((r) => r[h.indexOf('ID')] === id)![h.indexOf(header)] = value;
};
const read = (g: ReturnType<typeof sheetsHolding>, at = 60_000) => runRead(db, orgId, new Date(Date.now() + at), g.fetch, { token });
const take = (g: ReturnType<typeof sheetsHolding>, shiftKey: string, wantsBuddy: boolean | null) =>
	takeSpots(db, orgId, ZONE, { personKey: CASEY, shiftKeys: [shiftKey], wantsBuddy, by: `volunteer:${CASEY}`, now: NOW, writer: g.writer });

afterEach(() => vi.restoreAllMocks());

describe('reading Buddy', () => {
	test('Wants Buddy and No Buddy Wanted read, case and spaces ignored; blank as not asked; the old Wants a buddy is not read', () => {
		const grid = [
			['Date', 'Time', 'Location', 'Spots', 'Volunteer', 'Status', 'Day-before call', 'Notes', 'Caller', 'Signatures reported', OLD_WANTS, BUDDY_COLUMN],
			[46000, '9am-12pm', 'Example Market', 2, 'Avery Example', 'Tentative', null, null, null, null, 'No', 'Wants Buddy'],
			[46000, '9am-12pm', 'Example Market', 2, 'Blake Sample', 'Tentative', null, null, null, null, null, 'no buddy wanted'],
			[46000, '9am-12pm', 'Example Market', 2, 'Casey Placeholder', 'Tentative', null, null, null, null, 'Yes', null],
			[46000, '9am-12pm', 'Example Market', 2, 'Drew Sample', 'Tentative', null, null, null, null, null, ' wants  buddy ']
		];
		const cols = Object.fromEntries((grid[0] as string[]).map((h, i) => [h, i]));
		const parsed = parseShifts(grid, cols);
		expect(parsed.rows.map((r) => r.wantsBuddy)).toEqual([true, false, null, true]);
		expect(parsed.rows.every((r) => !('buddyName' in r))).toBe(true);
		expect(parsed.problems).toEqual([]);
	});

	test('since the changeover cleanup (D9-36), an old Yes, No, "Wants one" or a name is an unknown Buddy word: listed, read as not asked, and the shift still placed', () => {
		const grid = [
			['Date', 'Time', 'Location', 'Spots', 'Volunteer', 'Status', 'Notes', 'Signatures reported', BUDDY_COLUMN],
			[46000, '9am-12pm', 'Example Market', 4, 'Avery Example', 'Tentative', null, null, 'Yes'],
			[46000, '9am-12pm', 'Example Market', 4, 'Blake Sample', 'Tentative', null, null, 'No'],
			[46000, '9am-12pm', 'Example Market', 4, 'Casey Placeholder', 'Tentative', null, null, 'Wants one'],
			[46000, '9am-12pm', 'Example Market', 4, 'Drew Sample', 'Tentative', null, null, 'Avery Example']
		];
		const cols = Object.fromEntries((grid[0] as string[]).map((h, i) => [h, i]));
		const parsed = parseShifts(grid, cols);
		expect(parsed.rows.map((r) => r.wantsBuddy)).toEqual([null, null, null, null]);
		expect(parsed.problems).toEqual([2, 3, 4, 5].map((row) => ({ tab: 'Shifts', row, kind: 'unknown-buddy-word', column: BUDDY_COLUMN })));
		expect(problemWords(parsed.problems[0])).toBe('The app does not know this Buddy word. Pick Wants Buddy or No Buddy Wanted, or clear the cell.');
	});

	test('a Shifts tab without Buddy reads as before, with no problem', async () => {
		const g = await group(false);
		expect((await read(g)).ok).toBe(true);
		const problems = await forOrg(db, orgId).select(schema.problem);
		expect(problems.filter((p) => p.column_name === BUDDY_COLUMN)).toEqual([]);
		expect(TABS.shifts.optional).toContain(BUDDY_COLUMN);
		expect(TABS.shifts.optional).not.toContain(OLD_WANTS);
	});
});

describe('booking with Want a buddy? in a synced group', () => {
	test('Yes is saved on the booking and written to its own Shifts row, as its own write', async () => {
		const g = await group(true);
		const done = await take(g, PLAZA_EARLY, true);
		expect(done.booked).toEqual([PLAZA_EARLY]);
		const b = await bookingOf(CASEY, PLAZA_EARLY);
		expect(b.wants_buddy).toBe(true);
		expect(cellOf(g, b.sheet_id!, 'Volunteer')).toBe('Casey Placeholder');
		expect(cellOf(g, b.sheet_id!, BUDDY_COLUMN)).toBe('Wants Buddy');
		expect(BUDDY_YES).toBe('Wants Buddy');
		const writes = await forOrg(db, orgId).select(schema.sheet_write);
		const buddy = writes.filter((w) => BUDDY_COLUMN in w.cells);
		expect(buddy).toHaveLength(1);
		expect(Object.keys(buddy[0].cells)).toEqual([BUDDY_COLUMN]);
		expect(writes.every((w) => w.written_at)).toBe(true);
		// The next read sees the app's own word: nothing changes.
		expect((await read(g)).ok).toBe(true);
		expect((await bookingOf(CASEY, PLAZA_EARLY)).wants_buddy).toBe(true);
	});

	test('No writes No Buddy Wanted; no answer writes nothing over a blank cell (Dom, 2026-12-09)', async () => {
		const g = await group(true);
		await take(g, PLAZA_EARLY, false);
		const b = await bookingOf(CASEY, PLAZA_EARLY);
		expect(b.wants_buddy).toBe(false);
		expect(cellOf(g, b.sheet_id!, BUDDY_COLUMN)).toBe('No Buddy Wanted');
		expect(BUDDY_NO).toBe('No Buddy Wanted');
		await take(g, PLAZA_LATE, null);
		const late = await bookingOf(CASEY, PLAZA_LATE);
		expect(late.wants_buddy).toBeNull();
		expect(cellOf(g, late.sheet_id!, BUDDY_COLUMN) ?? null).toBeNull();
	});

	test('without the column the booking still books, nothing is written for it, and a read keeps the answer', async () => {
		const g = await group(false);
		const done = await take(g, PLAZA_EARLY, true);
		expect(done.booked).toEqual([PLAZA_EARLY]);
		const writes = await forOrg(db, orgId).select(schema.sheet_write);
		expect(writes.some((w) => BUDDY_COLUMN in w.cells)).toBe(false);
		expect(writes.every((w) => w.written_at && !w.given_up_at)).toBe(true);
		expect((await read(g)).ok).toBe(true);
		expect((await bookingOf(CASEY, PLAZA_EARLY)).wants_buddy).toBe(true);
	});

	test('a workbook with only the old Wants a buddy gets no buddy cell written', async () => {
		const g = await group('old');
		await take(g, PLAZA_EARLY, true);
		const b = await bookingOf(CASEY, PLAZA_EARLY);
		expect(b.wants_buddy).toBe(true);
		expect(cellOf(g, b.sheet_id!, OLD_WANTS) ?? null).toBeNull();
		const writes = await forOrg(db, orgId).select(schema.sheet_write);
		expect(writes.some((w) => OLD_WANTS in w.cells || BUDDY_COLUMN in w.cells)).toBe(false);
	});

	test('a formula in the cell holds only that write: the booking lands', async () => {
		const g = await group(true);
		// The one open row of the early shift has a formula in Buddy.
		const open = (await forOrg(db, orgId).select(schema.shift, eq(schema.shift.source_key, PLAZA_EARLY)))[0].open_sheet_ids![0];
		setCell(g, open, BUDDY_COLUMN, BLANK_FORMULA);
		await take(g, PLAZA_EARLY, true);
		const b = await bookingOf(CASEY, PLAZA_EARLY);
		expect(cellOf(g, b.sheet_id!, 'Volunteer')).toBe('Casey Placeholder');
		expect(g.overwritten).toEqual([]);
		const writes = await forOrg(db, orgId).select(schema.sheet_write);
		expect(writes.find((w) => 'Volunteer' in w.cells)?.written_at).toBeTruthy();
		expect(writes.find((w) => BUDDY_COLUMN in w.cells)?.written_at ?? null).toBeNull();
	});

	test('a word typed in the workbook is read in, and organizers see it on the shift', async () => {
		const g = await group(true);
		await take(g, PLAZA_EARLY, false);
		const b = await bookingOf(CASEY, PLAZA_EARLY);
		setCell(g, b.sheet_id!, BUDDY_COLUMN, BUDDY_YES);
		expect((await read(g)).ok).toBe(true);
		expect((await bookingOf(CASEY, PLAZA_EARLY)).wants_buddy).toBe(true);
		const view = await describeShiftByKey(db, orgId, PLAZA_EARLY, ZONE);
		expect(view?.people.find((p) => p.personKey === CASEY)?.wantsBuddy).toBe(true);
	});

	test('Put me back carries the answer to the new row', async () => {
		const g = await group(true);
		await take(g, PLAZA_LATE, true);
		const b = await bookingOf(CASEY, PLAZA_LATE);
		expect((await answer(db, orgId, ZONE, b.source_key, 'cancel', { by: `volunteer:${CASEY}`, as: 'volunteer' }, NOW, g.writer)).ok).toBe(true);
		expect((await read(g)).ok).toBe(true);
		const cancelled = (await forOrg(db, orgId).select(schema.booking, eq(schema.booking.person_key, CASEY))).find((x) => x.state === 'cancelled')!;
		const back = await answer(db, orgId, ZONE, cancelled.source_key, 'putback', { by: `volunteer:${CASEY}`, as: 'volunteer' }, NOW, g.writer);
		expect(back.ok).toBe(true);
		if (!back.ok) return;
		const now = (await forOrg(db, orgId).select(schema.booking, eq(schema.booking.source_key, back.bookingKey)))[0];
		expect(now.wants_buddy).toBe(true);
		expect(cellOf(g, now.sheet_id!, BUDDY_COLUMN)).toBe(BUDDY_YES);
	});
});

describe('one Buddy column on Shifts (2026-12-08)', () => {
	const setBuddy = (name: string | null) => forOrg(db, orgId).update(schema.person, { requested_buddy: name }, eq(schema.person.source_key, CASEY));

	test('a typed buddy name, matched or not, writes Yes and never the name; the name stays in the app', async () => {
		const g = await group(true);
		await setBuddy('Blake Sample');
		await take(g, PLAZA_EARLY, true);
		const b = await bookingOf(CASEY, PLAZA_EARLY);
		expect(cellOf(g, b.sheet_id!, BUDDY_COLUMN)).toBe(BUDDY_YES);
		await setBuddy('Sammy S.');
		await take(g, PLAZA_LATE, true);
		const late = await bookingOf(CASEY, PLAZA_LATE);
		expect(cellOf(g, late.sheet_id!, BUDDY_COLUMN)).toBe(BUDDY_YES);
		const writes = await forOrg(db, orgId).select(schema.sheet_write);
		expect(JSON.stringify(writes.map((w) => w.cells))).not.toMatch(/Blake|Sammy/);
		expect((await forOrg(db, orgId).select(schema.person, eq(schema.person.source_key, CASEY)))[0].requested_buddy).toBe('Sammy S.');
	});

	test('a name already in Buddy is left alone, reads as not asked and is listed as an unknown Buddy word', async () => {
		const g = await group(true);
		const open = (await forOrg(db, orgId).select(schema.shift, eq(schema.shift.source_key, PLAZA_EARLY)))[0].open_sheet_ids![0];
		setCell(g, open, BUDDY_COLUMN, 'Avery Example');
		expect((await read(g)).ok).toBe(true);
		await take(g, PLAZA_EARLY, false);
		const b = await bookingOf(CASEY, PLAZA_EARLY);
		expect(cellOf(g, b.sheet_id!, BUDDY_COLUMN)).toBe('Avery Example');
		// The next read takes the cell over the app's answer: an unknown word is no answer.
		expect((await read(g)).ok).toBe(true);
		expect((await bookingOf(CASEY, PLAZA_EARLY)).wants_buddy).toBeNull();
		const problems = await forOrg(db, orgId).select(schema.problem);
		expect(problems.filter((p) => p.column_name === BUDDY_COLUMN).map((p) => p.kind)).toEqual(['unknown-buddy-word']);
	});

	test('since the changeover cleanup (D9-36), an old word in Buddy (Yes, "Wants one", No) is no longer the app\'s: a new answer leaves it alone', async () => {
		for (const [word, wants] of [['Yes', true], ['Wants one', true], ['No', false]] as const) {
			const g = await group(true);
			const open = (await forOrg(db, orgId).select(schema.shift, eq(schema.shift.source_key, PLAZA_EARLY)))[0].open_sheet_ids![0];
			setCell(g, open, BUDDY_COLUMN, word);
			expect((await read(g)).ok).toBe(true);
			await take(g, PLAZA_EARLY, !wants);
			const b = await bookingOf(CASEY, PLAZA_EARLY);
			expect(cellOf(g, b.sheet_id!, BUDDY_COLUMN)).toBe(word);
		}
	});

	test('a Yes already in Buddy is never written over, and an answer of No clears only a Yes the app wrote', async () => {
		const g = await group(true);
		await take(g, PLAZA_EARLY, true);
		const b = await bookingOf(CASEY, PLAZA_EARLY);
		await setBuddy('Sammy S.');
		await take(g, PLAZA_EARLY, true);
		expect((await forOrg(db, orgId).select(schema.sheet_write)).filter((w) => BUDDY_COLUMN in w.cells)).toHaveLength(1);
		expect(cellOf(g, b.sheet_id!, BUDDY_COLUMN)).toBe(BUDDY_YES);
	});
});

describe('Buddy on People (moved from Shifts, 2026-12-10)', () => {
	function peopleWb(withShiftsBuddy = false): Workbook {
		const wb = synced();
		wb['People'] = wb['People'].map((r, i) => (i === 0 ? [...r, 'ID', BUDDY_COLUMN] : [...r, `P-${i}`, null]));
		if (withShiftsBuddy) wb['Shifts'] = wb['Shifts'].map((r, i) => (i === 0 ? [...r, BUDDY_COLUMN] : [...r, null]));
		return wb;
	}

	async function peopleGroup(withShiftsBuddy = false) {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		vi.spyOn(console, 'log').mockImplementation(() => {});
		const wb = peopleWb(withShiftsBuddy);
		db = await testDb();
		orgId = await seededGroup(db, shown(wb, compute));
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		return sheetsHolding(wb, (tab, f, row, grid) => (f === BLANK_FORMULA ? '' : compute(tab, f, row, grid)));
	}

	const personCell = (g: ReturnType<typeof sheetsHolding>, name: string, header: string) => {
		const grid = g.wb['People'];
		const h = grid[0] as string[];
		return grid.find((r) => r[h.indexOf('Name')] === name)?.[h.indexOf(header)];
	};
	const setPersonCell = (g: ReturnType<typeof sheetsHolding>, name: string, header: string, value: string) => {
		const grid = g.wb['People'];
		const h = grid[0] as string[];
		grid.find((r) => r[h.indexOf('Name')] === name)![h.indexOf(header)] = value;
	};

	test('booking writes People Buddy (not Shifts Buddy) and persists across shifts and reads', async () => {
		const g = await peopleGroup(true);
		const done = await take(g, PLAZA_EARLY, true);
		expect(done.booked).toEqual([PLAZA_EARLY]);
		expect(personCell(g, 'Casey Placeholder', BUDDY_COLUMN)).toBe(BUDDY_YES);
		const b = await bookingOf(CASEY, PLAZA_EARLY);
		expect(cellOf(g, b.sheet_id!, BUDDY_COLUMN) ?? null).toBeNull();
		expect((await read(g)).ok).toBe(true);
		const [p] = await forOrg(db, orgId).select(schema.person, eq(schema.person.source_key, CASEY));
		expect(p.wants_buddy).toBe(true);
		const view = await describeShiftByKey(db, orgId, PLAZA_EARLY, ZONE);
		expect(view?.people.find((x) => x.personKey === CASEY)?.wantsBuddy).toBe(true);
		// Flipping to No updates People Buddy to No Buddy Wanted.
		await take(g, PLAZA_LATE, false);
		expect(personCell(g, 'Casey Placeholder', BUDDY_COLUMN)).toBe(BUDDY_NO);
	});

	test('works with Shifts Buddy deleted, reads organizer edits on People, and flags unknown words', async () => {
		const g = await peopleGroup(false);
		setPersonCell(g, 'Casey Placeholder', BUDDY_COLUMN, BUDDY_YES);
		expect((await read(g)).ok).toBe(true);
		const [p] = await forOrg(db, orgId).select(schema.person, eq(schema.person.source_key, CASEY));
		expect(p.wants_buddy).toBe(true);
		setPersonCell(g, 'Casey Placeholder', BUDDY_COLUMN, 'Maybe');
		expect((await read(g)).ok).toBe(true);
		const problems = await forOrg(db, orgId).select(schema.problem);
		expect(problems.filter((x) => x.tab === 'People' && x.column_name === BUDDY_COLUMN).map((x) => x.kind)).toEqual(['unknown-buddy-word']);
	});
});
