import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { answer, placePerson } from '../../src/lib/server/app/book';
import { needsFor } from '../../src/lib/server/app/needs';
import { runRead } from '../../src/lib/server/mirror/run';
import {
	dismissWrite,
	drainWrites,
	droppedBookingWrites,
	queueWrite,
	volunteerNotices,
	writeProblems
} from '../../src/lib/server/sync/outbox';
import { appendRow, writeRow, type WriteResult } from '../../src/lib/server/sync/sheets';
import type { Workbook } from '../../src/lib/workbook/shape';
import { load as problemsLoad } from '../../src/routes/home/problems/+page.server';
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
const BLAKE = 'email:blake@example.org';
const CASEY = 'email:casey@example.org';
const PLAZA_LATE = 'shift:place:test plaza:2025-12-05:16:00-18:00';
const PLAZA_EARLY = 'shift:place:test plaza:2025-12-05:07:00-08:00';

let db: Db;
let orgId: string;
let wb: Workbook;

vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => db }));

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

function scripted(answer: WriteResult) {
	const calls: { fn: 'writeRow' | 'appendRow'; args: unknown[] }[] = [];
	return {
		calls,
		writer: {
			writeRow: (async (...args: unknown[]) => (calls.push({ fn: 'writeRow', args }), answer)) as typeof writeRow,
			appendRow: (async (...args: unknown[]) => (calls.push({ fn: 'appendRow', args }), answer)) as typeof appendRow
		}
	};
}

describe('Row 13: deterministic failures hold at once', () => {
	test.each([
		['Shifts', 'no-row', 'Held: the row is gone from Shifts'],
		['People', 'no-row', 'Held: the row is gone from People'],
		['Shifts', 'no-column', 'Held: a column is missing from Shifts'],
		['People', 'no-column', 'Held: a column is missing from People'],
		['Shifts', 'formula', 'Held: the cell holds a formula'],
		['People', 'formula', 'Held: the cell holds a formula']
	] as const)('%s %s holds on first try without retrying 5 times', async (tab, why, expectedWords) => {
		await queueWrite(db, orgId, {
			tab,
			sheetId: 'id2',
			kind: 'update',
			cells: { Status: 'Tentative' },
			recordKey: 'row:id2'
		});
		const s = scripted({ ok: false, why });
		expect(await drainWrites(db, orgId, NOW, s.writer, () => NOW)).toEqual({ written: 0, failed: 1 });
		// Later drains must not retry a held deterministic failure.
		expect(await drainWrites(db, orgId, min(10), s.writer, () => min(10))).toEqual({ written: 0, failed: 0 });
		expect(s.calls).toHaveLength(1);

		const [w] = await writes();
		expect(w.held_at).toEqual(NOW);
		expect(w.given_up_at).toBeNull();
		expect(w.tries).toBe(0);
		expect(w.last_error).toBe(why);

		const problems = await writeProblems(db, orgId);
		expect(problems).toHaveLength(1);
		expect(problems[0]).toMatchObject({ tab, kind: 'held', words: expectedWords });
	});
});

describe('Row 13: in-place changes get their own plain words (not Row moved)', () => {
	test('in-place edit on Shifts gets in-place words while a moved row keeps Row moved words', async () => {
		const g = sheetsHolding(wb, compute);
		const grid = g.wb['Shifts'];
		const h = grid[0] as string[];
		// Organizer edited Status on Casey's row id4 in place (Date, Location, Start, Volunteer still match).
		grid.find((r) => r[h.indexOf('ID')] === 'id4')![h.indexOf('Status')] = 'Went';
		await answer(db, orgId, ZONE, 'row:id4', 'cancel', { by: `volunteer:${CASEY}`, as: 'volunteer' }, NOW, g.writer);

		const [cancelProblem] = await writeProblems(db, orgId);
		expect(cancelProblem.kind).toBe('held');
		expect(cancelProblem.words).not.toContain('Row moved');
		expect(cancelProblem.words).toBe('Held: the row changed in the workbook first');

		// Now a partial sort swaps id2 onto a different shift (identity moved).
		const idCol = h.indexOf('ID');
		const r2 = grid.findIndex((r) => r[idCol] === 'id2');
		const r3 = grid.findIndex((r) => r[idCol] === 'id3');
		[grid[r2][idCol], grid[r3][idCol]] = [grid[r3][idCol], grid[r2][idCol]];
		await queueWrite(db, orgId, {
			tab: 'Shifts',
			sheetId: 'id2',
			kind: 'update',
			cells: { Status: 'Went' },
			expect: { Status: 'Confirmed with sheets' },
			recordKey: 'row:id2'
		});
		await drainWrites(db, orgId, min(1), g.writer, () => min(1));
		const movedProblem = (await writeProblems(db, orgId)).find((p) => p.recordKey === 'row:id2')!;
		expect(movedProblem.kind).toBe('held');
		expect(movedProblem.words).toBe('Row moved: ID beside a different shift');
	});

	test('in-place edit on an open Shifts row when someone filled Volunteer gets in-place words', async () => {
		const g = sheetsHolding(wb, compute);
		const grid = g.wb['Shifts'];
		const h = grid[0] as string[];
		grid.find((r) => r[h.indexOf('ID')] === 'open1')![h.indexOf('Volunteer')] = 'Avery Example';
		const writer = { ...g.writer, checkRow: async () => ({ ok: false as const, why: 'google-error' as const }) };

		await placePerson(db, orgId, ZONE, {
			personKey: CASEY,
			shiftKey: PLAZA_LATE,
			source: 'volunteer',
			by: `volunteer:${CASEY}`,
			now: NOW,
			writer
		});
		const [problem] = await writeProblems(db, orgId);
		expect(problem.kind).toBe('held');
		expect(problem.words).toBe('Held: the row changed in the workbook first');
		expect(problem.words).not.toContain('Row moved');
		expect(problem.words).not.toContain('Avery');
	});
});

describe('Row 13: given-up rows on /home/problems show actual cause from last_error', () => {
	test('each given-up last_error maps to plain cause words on /home/problems with no cell values', async () => {
		const base = {
			tab: 'Shifts',
			kind: 'update' as const,
			cells: { Volunteer: 'Zelda-Secret-Value' },
			created_at: NOW,
			tries: 5,
			given_up_at: NOW
		};
		const cases: [string | null, string][] = [
			['google-error', 'Not written to the workbook: Google Sheets returned an error'],
			['timeout', 'Not written to the workbook: Google Sheets took too long to answer'],
			['waiting', 'Not written to the workbook: waited for another workbook row to update first'],
			['not-configured', 'Not written to the workbook: Google access is not set up'],
			[null, 'Not written to the workbook']
		];
		for (const [i, [lastError]] of cases.entries()) {
			await forOrg(db, orgId).insert(schema.sheet_write, {
				...base,
				sheet_id: `g${i}`,
				record_key: `row:g${i}`,
				last_error: lastError,
				created_at: new Date(NOW.getTime() + i * 1000)
			});
		}

		const org = await group();
		const data = (await problemsLoad({
			locals: { member: { id: 'm1', email: 'organizer@example.org', role: 'organizer' }, org }
		} as never)) as unknown as { writes: { words: string }[] };

		expect(data.writes.map((w) => w.words)).toEqual(cases.map(([, words]) => words));
		const serialized = JSON.stringify(data);
		expect(serialized).not.toContain('Zelda-Secret-Value');
		expect(serialized).not.toMatch(/[—–]/);
	});
});

describe('Row 13: W-25 dropped-booking alerts survive pre-read dismiss', () => {
	test('W-25: dismissing a held booking write before the next read still keeps the dropped-booking alert after the read drops it', async () => {
		const g = sheetsHolding(wb, compute);
		const grid = g.wb['Shifts'];
		const h = grid[0] as string[];
		// Someone else took open1 in the sheet.
		grid.find((r) => r[h.indexOf('ID')] === 'open1')![h.indexOf('Volunteer')] = 'Avery Example';
		const writer = { ...g.writer, checkRow: async () => ({ ok: false as const, why: 'google-error' as const }) };

		expect(
			(
				await placePerson(db, orgId, ZONE, {
					personKey: CASEY,
					shiftKey: PLAZA_LATE,
					source: 'volunteer',
					by: `volunteer:${CASEY}`,
					now: NOW,
					writer
				})
			).ok
		).toBe(true);
		const [held] = await writes();
		expect(held.held_at).not.toBeNull();

		// Organizer dismisses the held write BEFORE the next workbook read runs.
		expect(await dismissWrite(db, orgId, held.id, min(1))).toBe(true);
		expect(await writeProblems(db, orgId)).toEqual([]);

		// Next read runs and drops Casey's booking because Avery holds open1.
		expect((await runRead(db, orgId, min(2), g.fetch, { token })).ok).toBe(true);

		// Dropped-booking alert must still surface in droppedBookingWrites and Updates.
		const dropped = await droppedBookingWrites(db, orgId);
		expect(dropped).toHaveLength(1);
		expect(dropped[0]).toMatchObject({ id: held.id, tab: 'Shifts', kind: 'held', personKey: CASEY });

		const updateItem = (await needsFor(db, (await group())!, min(2))).items.find((n) => n.id === `write-dropped:${held.id}`);
		expect(updateItem).toBeDefined();
		expect(updateItem!.kind).toBe('workbook');

		// Volunteer notice also fires.
		expect(await volunteerNotices(db, orgId, CASEY)).toHaveLength(1);

		// Dismissing AFTER the read dropped it clears the alert.
		expect(await dismissWrite(db, orgId, held.id, min(3))).toBe(true);
		expect(await droppedBookingWrites(db, orgId)).toEqual([]);
	});
});

describe('Row 13: W-42 volunteer notices cover confirmed and pencilled bookings', () => {
	test('W-42: a held or given-up confirmed booking dropped by a read builds a volunteer notice', async () => {
		const g = sheetsHolding(wb, compute);
		// Avery cancels id2 (Confirmed with sheets), then puts back while someone takes the reopened row and pre-check is unreachable.
		expect((await answer(db, orgId, ZONE, 'row:id2', 'cancel', { by: `volunteer:${AVERY}`, as: 'volunteer' }, NOW, g.writer)).ok).toBe(true);
		const [shift] = await forOrg(db, orgId).select(schema.shift, eq(schema.shift.source_key, 'shift:place:example market:2025-12-04:09:00-12:00'));
		const reopenedId = (shift.open_sheet_ids ?? []).find((id) => id !== 'id2')!;
		expect(reopenedId).toBeTruthy();

		const grid = g.wb['Shifts'];
		const h = grid[0] as string[];
		grid.find((r) => r[h.indexOf('ID')] === reopenedId)![h.indexOf('Volunteer')] = 'Casey Placeholder';
		const writer = { ...g.writer, checkRow: async () => ({ ok: false as const, why: 'google-error' as const }) };

		const back = await answer(db, orgId, ZONE, 'row:id2', 'putback', { by: `volunteer:${AVERY}`, as: 'volunteer' }, min(1), writer);
		expect(back.ok).toBe(true);
		// Confirm the stored write record has state 'confirmed'.
		const held = (await writes()).find((w) => w.sheet_id === reopenedId && w.held_at !== null)!;
		expect(held.record?.state).toBe('confirmed');

		expect((await runRead(db, orgId, min(2), g.fetch, { token })).ok).toBe(true);
		const notices = await volunteerNotices(db, orgId, AVERY);
		expect(notices).toHaveLength(1);
		expect(notices[0].words).toBe('Your spot on Thursday, Dec 4th at Example Market was taken in the sheet before it saved. Pick another.');
	});

	test('W-42: a held or given-up pencilled booking dropped by a read builds a volunteer notice', async () => {
		const g = sheetsHolding(wb, compute);
		const grid = g.wb['Shifts'];
		const h = grid[0] as string[];
		grid.find((r) => r[h.indexOf('ID')] === 'open2')![h.indexOf('Volunteer')] = 'Avery Example';
		const writer = { ...g.writer, checkRow: async () => ({ ok: false as const, why: 'google-error' as const }) };

		const res = await placePerson(db, orgId, ZONE, {
			personKey: BLAKE,
			shiftKey: PLAZA_EARLY,
			pencil: true,
			source: 'organizer',
			by: 'organizer@example.org',
			now: NOW,
			writer
		});
		expect(res.ok).toBe(true);
		const [held] = await writes();
		expect(held.record?.state).toBe('pencilled');
		expect(held.held_at).not.toBeNull();

		expect((await runRead(db, orgId, min(1), g.fetch, { token })).ok).toBe(true);
		const notices = await volunteerNotices(db, orgId, BLAKE);
		expect(notices).toHaveLength(1);
		expect(notices[0].words).toBe('Your spot on Friday, Dec 5th at Test Plaza was taken in the sheet before it saved. Pick another.');
	});
});

describe('Row 13: volunteer notices match the real failure cause', () => {
	test.each(['changed', 'edited', 'duplicate'] as const)(
		'held booking dropped with %s tells the volunteer the spot was taken',
		async (why) => {
			const g = sheetsHolding(wb, compute);
			const writer = {
				...scripted({ ok: false, why: why === 'edited' ? 'changed' : why, ...(why === 'edited' ? { inPlace: true } : {}) }).writer,
				checkRow: async () => ({ ok: false as const, why: 'google-error' as const })
			};
			expect(
				(
					await placePerson(db, orgId, ZONE, {
						personKey: CASEY,
						shiftKey: PLAZA_LATE,
						source: 'volunteer',
						by: `volunteer:${CASEY}`,
						now: NOW,
						writer
					})
				).ok
			).toBe(true);
			const [held] = await writes();
			expect(held.held_at).not.toBeNull();
			expect(held.last_error).toBe(why);

			expect((await runRead(db, orgId, min(1), g.fetch, { token })).ok).toBe(true);
			const notices = await volunteerNotices(db, orgId, CASEY);
			expect(notices).toHaveLength(1);
			expect(notices[0].words).toBe('Your spot on Friday, Dec 5th at Test Plaza was taken in the sheet before it saved. Pick another.');
		}
	);

	test.each(['no-row', 'no-column', 'formula'] as const)(
		'held booking dropped with %s tells the volunteer it did not save, not that it was taken',
		async (why) => {
			const g = sheetsHolding(wb, compute);
			const writer = {
				...scripted({ ok: false, why }).writer,
				checkRow: async () => ({ ok: false as const, why: 'google-error' as const })
			};
			expect(
				(
					await placePerson(db, orgId, ZONE, {
						personKey: CASEY,
						shiftKey: PLAZA_LATE,
						source: 'volunteer',
						by: `volunteer:${CASEY}`,
						now: NOW,
						writer
					})
				).ok
			).toBe(true);
			const [held] = await writes();
			expect(held.held_at).not.toBeNull();
			expect(held.last_error).toBe(why);

			expect((await runRead(db, orgId, min(1), g.fetch, { token })).ok).toBe(true);
			const notices = await volunteerNotices(db, orgId, CASEY);
			expect(notices).toHaveLength(1);
			expect(notices[0].words).toBe('Your spot on Friday, Dec 5th at Test Plaza did not save to the sheet before it updated. Pick another.');
		}
	);
});
