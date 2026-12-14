import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, test, vi } from 'vitest';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { runRead } from '../../src/lib/server/mirror/run';
import { rowsToFix } from '../../src/lib/server/mirror/screens';
import { drainWrites, queueWrite, type Writer } from '../../src/lib/server/sync/outbox';
import { readErrorWords } from '../../src/lib/words';
import { makeWorkbook, PEOPLE_HEADERS, SHEET_LOG_HEADERS, SHIFTS_HEADERS, withoutColumns } from '../fixtures/workbook';
import { makeOrg, testDb } from '../helpers/db';
import { cellValues, failingGoogle, fakeGoogle, SHEET_ID, token } from './google';

const NOW = new Date('2025-12-07T12:00:00Z');
const LATER = new Date('2025-12-07T12:05:00Z');
const AFTER = new Date('2025-12-07T12:10:00Z');
const options = { token };

afterEach(() => vi.restoreAllMocks());

type FakeShift = {
	id: string;
	date: number | string;
	start?: string;
	end?: string;
	time?: string;
	location: string;
	volunteer: string;
	status: string;
	emailsSent?: string;
	stackId?: string;
};

type FakeSheetLog = {
	id: string;
	status?: string;
	circulator: string;
	sheets: number | string;
	planToDeliver?: number | string;
	whoDelivers?: string;
	handoffLocation?: string;
	deliveryInstructions?: string;
	deliveredOn?: number | string;
	collectionScheduled?: number | string;
	whoCollects?: string;
	collectAt?: string;
	collectedOn?: number | string;
	notes?: string;
	forShift?: string;
};

const BASE_PEOPLE = [
	['Name', 'Email', 'Phone', 'Status', 'ID'],
	['Avery Example', 'avery@example.org', '202-555-0101', 'Active', 'p-1'],
	['Blake Sample', 'blake@example.org', '202-555-0102', 'Active', 'p-2'],
	['Casey Placeholder', 'casey@example.org', '202-555-0103', 'Active', 'p-3'],
	['Devon Testwell', 'devon@example.org', '202-555-0104', 'Active', 'p-4'],
	['Erin Newcomer', 'erin@example.org', '202-555-0105', 'Active', 'p-5'],
	['Finley Specimen', 'finley@example.org', '202-555-0106', 'Active', 'p-6']
];

const VOLS = ['Avery Example', 'Blake Sample', 'Casey Placeholder', 'Devon Testwell', 'Erin Newcomer', 'Finley Specimen'];
const PLACES = ['Example Market', 'Sample Library', 'Test Plaza', 'Example Market', 'Sample Library', 'Test Plaza'];
const STATUSES = ['Confirmed with sheets', 'Tentative', 'Confirmed, sheets scheduled', 'Went', 'No-show', ''];

/** An hour (0 to 23) as a Time cell label such as 9am or 1pm. Every row's time is a real one. */
const clockLabel = (h: number) => (h === 12 ? '12pm' : h < 12 ? `${h}am` : `${h - 12}pm`);

function makeShifts(count = 6): FakeShift[] {
	return Array.from({ length: count }, (_, i) => ({
		id: `sh-${String(i + 1).padStart(3, '0')}`,
		date: 45995 + (i % 5),
		start: clockLabel([8, 9, 10, 13][i % 4]),
		end: clockLabel([10, 11, 12, 15][i % 4]),
		time: `${clockLabel([8, 9, 10, 13][i % 4])}-${clockLabel([10, 11, 12, 15][i % 4])}`,
		location: PLACES[i % PLACES.length],
		volunteer: i === 5 ? '' : VOLS[i % VOLS.length],
		status: STATUSES[i % STATUSES.length],
		emailsSent: i % 2 === 0 ? 'Confirmation' : 'Confirmation, Day-before',
		stackId: `S${String(i + 1).padStart(4, '0')}`
	}));
}

function makeSheetLogs(count = 6): FakeSheetLog[] {
	return Array.from({ length: count }, (_, i) => ({
		id: `S${String(i + 1).padStart(4, '0')}`,
		status: i % 2 === 0 ? 'Out' : 'Waiting to go out',
		circulator: VOLS[i % VOLS.length],
		sheets: 4 + i,
		planToDeliver: 45992 + i,
		whoDelivers: VOLS[(i + 1) % VOLS.length],
		handoffLocation: PLACES[i % PLACES.length],
		deliveryInstructions: `Gate ${i + 1}`,
		deliveredOn: 45995 + i,
		collectionScheduled: 46002 + i,
		whoCollects: VOLS[(i + 2) % VOLS.length],
		collectAt: `Spot ${i + 1}`,
		collectedOn: 46004 + i,
		notes: `Note ${i + 1}`,
		forShift: `sh-${String(i + 1).padStart(3, '0')}`
	}));
}

function workbookWithShifts(
	shifts: FakeShift[],
	opts: { withStart?: boolean; withoutEmailsSent?: boolean; withoutId?: boolean } = {}
) {
	const wb = makeWorkbook();
	const headers = [
		...SHIFTS_HEADERS.filter((h) => !(opts.withoutEmailsSent && h === 'Emails sent')),
		...(opts.withStart !== false ? ['Start', 'End'] : []),
		'Stack ID',
		...(opts.withoutId ? [] : ['ID'])
	];
	const rows = shifts.map((s) =>
		headers.map((h) => {
			if (h === 'ID') return s.id;
			if (h === 'Date') return s.date;
			if (h === 'Start') return s.start ?? '';
			if (h === 'End') return s.end ?? '';
			if (h === 'Time') return s.time ?? '9am-11am';
			if (h === 'Location') return s.location;
			if (h === 'Spots') return '1 of 1';
			if (h === 'Volunteer') return s.volunteer;
			if (h === 'Status') return s.status;
			if (h === 'Emails sent') return s.emailsSent ?? '';
			if (h === 'Stack ID') return s.stackId ?? '';
			return null;
		})
	);
	return {
		...wb,
		People: [
			[...PEOPLE_HEADERS, 'ID'],
			...BASE_PEOPLE.slice(1).map((p) =>
				[...PEOPLE_HEADERS, 'ID'].map((h) => {
					if (h === 'Name') return p[0];
					if (h === 'Email') return p[1];
					if (h === 'Phone') return p[2];
					if (h === 'Status') return p[3];
					if (h === 'ID') return p[4];
					return null;
				})
			)
		],
		Shifts: [headers, ...rows],
		Availability: [wb['Availability'][0]],
		'Sheet log': [wb['Sheet log'][0]]
	};
}

function workbookWithSheetLog(
	logs: FakeSheetLog[],
	opts: { withoutOptional?: boolean } = {}
) {
	const wb = makeWorkbook();
	const headers = opts.withoutOptional
		? SHEET_LOG_HEADERS.filter((h) => h !== 'Status')
		: [...SHEET_LOG_HEADERS, 'Delivery instructions', 'For shift'];
	const rows = logs.map((l) =>
		headers.map((h) => {
			if (h === 'ID') return l.id;
			if (h === 'Status') return l.status ?? '';
			if (h === 'Circulator') return l.circulator;
			if (h === 'Sheets') return l.sheets;
			if (h === 'Drop-off/pickup scheduled') return l.planToDeliver ?? '';
			if (h === 'Who delivers') return l.whoDelivers ?? '';
			if (h === 'Handoff location') return l.handoffLocation ?? '';
			if (h === 'Delivery instructions') return l.deliveryInstructions ?? '';
			if (h === 'Delivered on') return l.deliveredOn ?? '';
			if (h === 'Collection scheduled') return l.collectionScheduled ?? '';
			if (h === 'Who collects') return l.whoCollects ?? '';
			if (h === 'Collect at') return l.collectAt ?? '';
			if (h === 'Collected on') return l.collectedOn ?? '';
			if (h === 'Notes') return l.notes ?? '';
			if (h === 'For shift') return l.forShift ?? '';
			return null;
		})
	);
	return {
		...workbookWithShifts(makeShifts(4)),
		'Sheet log': [headers, ...rows]
	};
}

async function linkedOrg(mode: 'mirror' | 'synced' = 'synced') {
	const db = await testDb();
	const orgId = await makeOrg(db, 'Shifts and Sheet Log Guard Group');
	await db.update(schema.org).set({ workbook_id: SHEET_ID, mode }).where(eq(schema.org.id, orgId));
	return { db, orgId };
}

const getOrg = async (db: Awaited<ReturnType<typeof testDb>>, id: string) =>
	(await db.select().from(schema.org).where(eq(schema.org.id, id)))[0];

describe('Shifts one-column sort guard (app)', () => {
	test('sorting Volunteer alone holds read with shifts-sorted, keeps mirror, holds outbox, logs counts only, and undo recovers', async () => {
		const { db, orgId } = await linkedOrg('synced');
		const lines: string[] = [];
		for (const method of ['log', 'info', 'warn', 'error'] as const) {
			vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
				lines.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
			});
		}

		const original = makeShifts(6);
		const wb1 = workbookWithShifts(original);
		expect(await runRead(db, orgId, NOW, fakeGoogle(wb1), options)).toEqual({ ok: true });

		const scoped = forOrg(db, orgId);
		const beforeBookings = await scoped.select(schema.booking);
		const beforeImportRows = await scoped.select(schema.import_row);

		await queueWrite(db, orgId, {
			tab: 'Shifts',
			sheetId: 'sh-001',
			kind: 'update',
			recordKey: 'row:sh-001',
			cells: { Status: 'Confirmed with sheets' }
		});

		// Sort Volunteer descending across first 4 rows while ID, Date, Start, Location stay in place.
		const sorted = original.map((s, i) => (i < 4 ? { ...s, volunteer: original[3 - i].volunteer } : s));
		const failed = await runRead(db, orgId, LATER, fakeGoogle(workbookWithShifts(sorted)), options);

		expect(failed.ok).toBe(false);
		expect(failed.kind).toBe('shifts-sorted');
		const group = await getOrg(db, orgId);
		expect(group.last_matched_at).toEqual(NOW);
		expect(group.last_read_error).toMatch(/^shifts-sorted/);
		expect(await scoped.select(schema.booking)).toEqual(beforeBookings);
		expect(await scoped.select(schema.import_row)).toEqual(beforeImportRows);

		// Outbox writes are held.
		const writeSpy = vi.fn(async () => ({ ok: true as const }));
		const writer: Writer = { writeRow: writeSpy, appendRow: vi.fn(async () => ({ ok: true as const })) };
		expect(await drainWrites(db, orgId, LATER, writer)).toEqual({ written: 0, failed: 0 });
		expect(writeSpy).not.toHaveBeenCalled();

		// Logs hold error kind and counts only, never a cell value.
		expect(lines.some((l) => l.includes('shifts-sorted') && l.includes('4') && l.includes('6'))).toBe(true);
		for (const secret of cellValues(wb1)) {
			for (const line of lines) expect(line).not.toContain(secret);
		}

		// Undo recovers and drains outbox.
		expect(await runRead(db, orgId, AFTER, fakeGoogle(wb1), options)).toEqual({ ok: true });
		expect((await getOrg(db, orgId)).last_read_error).toBeNull();
		expect(await drainWrites(db, orgId, AFTER, writer)).toEqual({ written: 1, failed: 0 });
		expect(writeSpy).toHaveBeenCalledTimes(1);
	});

	test.each([
		['Date alone', (s: FakeShift, i: number, all: FakeShift[]) => (i < 4 ? { ...s, date: all[3 - i].date } : s)],
		['Start alone', (s: FakeShift, i: number, all: FakeShift[]) => (i < 4 ? { ...s, start: all[3 - i].start } : s)],
		['Place (Location) alone', (s: FakeShift, i: number) => ({ ...s, location: ['Example Market', 'Example Market', 'Sample Library', 'Sample Library', 'Test Plaza', 'Test Plaza'][i] })],
		['Status alone', (s: FakeShift, i: number) => (i < 5 ? { ...s, status: ['Went', 'Tentative', 'No-show', 'Confirmed, sheets scheduled', 'Confirmed with sheets'][i] } : s)],
		['Emails sent alone', (s: FakeShift, i: number) => (i < 4 ? { ...s, emailsSent: ['Day-before', 'Confirmation, Day-before, After-shift', 'Confirmation, Day-before', 'Confirmation'][i] } : s)],
		['Stack ID alone', (s: FakeShift, i: number, all: FakeShift[]) => (i < 4 ? { ...s, stackId: all[3 - i].stackId } : s)]
	])('sorting %s triggers shifts-sorted', async (_label, mutate) => {
		const { db, orgId } = await linkedOrg('mirror');
		vi.spyOn(console, 'log').mockImplementation(() => {});
		vi.spyOn(console, 'error').mockImplementation(() => {});

		const original = makeShifts(6);
		// Ensure distinct Emails sent values on the first 4 rows so rotating Emails sent changes >= 3 rows.
		original[0].emailsSent = 'Confirmation';
		original[1].emailsSent = 'Confirmation, Day-before';
		original[2].emailsSent = 'Confirmation, Day-before, After-shift';
		original[3].emailsSent = 'Day-before';
		expect(await runRead(db, orgId, NOW, fakeGoogle(workbookWithShifts(original)), options)).toEqual({ ok: true });

		const mutated = original.map((s, i) => mutate(s, i, original));
		const res = await runRead(db, orgId, LATER, fakeGoogle(workbookWithShifts(mutated)), options);
		expect(res.ok).toBe(false);
		expect(res.kind).toBe('shifts-sorted');
	});

	test('Time alone (when Start column is absent) triggers shifts-sorted', async () => {
		const { db, orgId } = await linkedOrg('mirror');
		vi.spyOn(console, 'log').mockImplementation(() => {});
		vi.spyOn(console, 'error').mockImplementation(() => {});

		const original = makeShifts(6);
		expect(await runRead(db, orgId, NOW, fakeGoogle(workbookWithShifts(original, { withStart: false })), options)).toEqual({ ok: true });

		const mutated = original.map((s, i) => (i < 4 ? { ...s, time: original[3 - i].time } : s));
		const res = await runRead(db, orgId, LATER, fakeGoogle(workbookWithShifts(mutated, { withStart: false })), options);
		expect(res.ok).toBe(false);
		expect(res.kind).toBe('shifts-sorted');
	});

	test('4-row text M/D/YYYY Date sorted as text triggers shifts-sorted', async () => {
		const { db, orgId } = await linkedOrg('mirror');
		vi.spyOn(console, 'log').mockImplementation(() => {});
		vi.spyOn(console, 'error').mockImplementation(() => {});

		const original = makeShifts(6).map((s, i) =>
			i < 4 ? { ...s, date: ['12/9/2026', '12/10/2026', '12/11/2026', '12/3/2026'][i] } : s
		);
		expect(await runRead(db, orgId, NOW, fakeGoogle(workbookWithShifts(original)), options)).toEqual({ ok: true });

		const mutated = original.map((s, i) =>
			i < 4 ? { ...s, date: ['12/10/2026', '12/11/2026', '12/3/2026', '12/9/2026'][i] } : s
		);
		const res = await runRead(db, orgId, LATER, fakeGoogle(workbookWithShifts(mutated)), options);
		expect(res.ok).toBe(false);
		expect(res.kind).toBe('shifts-sorted');
	});

	test('2 swapped rows, genuine new edits, Status pipeline updates, and whole-row sort do not hold', async () => {
		const { db, orgId } = await linkedOrg('mirror');
		vi.spyOn(console, 'log').mockImplementation(() => {});

		const original = makeShifts(6);
		expect(await runRead(db, orgId, NOW, fakeGoogle(workbookWithShifts(original)), options)).toEqual({ ok: true });

		// 2 swapped Volunteer rows -> OK
		const swapped2 = original.map((s, i) => (i < 2 ? { ...s, volunteer: original[(i + 1) % 2].volunteer } : s));
		expect(await runRead(db, orgId, LATER, fakeGoogle(workbookWithShifts(swapped2)), options)).toEqual({ ok: true });

		// Whole-row sort -> OK
		const whole = [...swapped2].reverse();
		expect(await runRead(db, orgId, AFTER, fakeGoogle(workbookWithShifts(whole)), options)).toEqual({ ok: true });

		// 3 rows move Tentative -> Confirmed, sheets scheduled while 3 rows move Confirmed, sheets scheduled -> Went -> OK (three-quarters rule)
		const pipeBase = makeShifts(6).map((s, i) => ({
			...s,
			status: i < 3 ? 'Tentative' : 'Confirmed, sheets scheduled'
		}));
		const T4 = new Date(AFTER.getTime() + 60_000);
		const T5 = new Date(T4.getTime() + 60_000);
		expect(await runRead(db, orgId, T4, fakeGoogle(workbookWithShifts(pipeBase)), options)).toEqual({ ok: true });
		const pipeNext = pipeBase.map((s, i) => ({
			...s,
			status: i < 3 ? 'Confirmed, sheets scheduled' : 'Went'
		}));
		expect(await runRead(db, orgId, T5, fakeGoogle(workbookWithShifts(pipeNext)), options)).toEqual({ ok: true });

		// Two separate 2-person Volunteer swaps and three volunteers moved to open rows -> no hold.
		const T6 = new Date(T5.getTime() + 60_000);
		const T7 = new Date(T6.getTime() + 60_000);
		const swappedTwoPairs = pipeNext.map((s, i) => ({
			...s,
			volunteer: [VOLS[1], VOLS[0], VOLS[3], VOLS[2], VOLS[4], ''][i]
		}));
		expect(await runRead(db, orgId, T6, fakeGoogle(workbookWithShifts(swappedTwoPairs)), options)).toEqual({ ok: true });
		const movedThree = swappedTwoPairs.map((s, i) => ({
			...s,
			volunteer: [VOLS[1], '', '', '', VOLS[2], VOLS[0]][i]
		}));
		expect(await runRead(db, orgId, T7, fakeGoogle(workbookWithShifts(movedThree)), options)).toEqual({ ok: true });
	});

	test('two-value Shifts columns hold at 8 moved values and leave 7 moved values and 3-row block swaps unheld', async () => {
		const { db, orgId } = await linkedOrg('mirror');
		vi.spyOn(console, 'log').mockImplementation(() => {});
		vi.spyOn(console, 'error').mockImplementation(() => {});

		const base7 = makeShifts(8).map((s, i) => ({
			...s,
			location: i < 3 ? 'Sample Library' : i === 3 ? '' : 'Example Market'
		}));
		expect(await runRead(db, orgId, NOW, fakeGoogle(workbookWithShifts(base7)), options)).toEqual({ ok: true });
		const moved7 = base7.map((s, i) => ({
			...s,
			location: i < 4 ? 'Example Market' : i < 7 ? 'Sample Library' : ''
		}));
		expect(await runRead(db, orgId, LATER, fakeGoogle(workbookWithShifts(moved7)), options)).toEqual({ ok: true });

		// 3-row block swap on a 2-value column (6 moved values) -> no hold.
		const blockBase = makeShifts(8).map((s, i) => ({ ...s, location: i < 3 ? 'Example Market' : 'Sample Library' }));
		expect(await runRead(db, orgId, AFTER, fakeGoogle(workbookWithShifts(blockBase)), options)).toEqual({ ok: true });
		const T3 = new Date(AFTER.getTime() + 60_000);
		const blockSwap = blockBase.map((s, i) => ({
			...s,
			location: i < 3 ? 'Sample Library' : i < 6 ? 'Example Market' : 'Sample Library'
		}));
		expect(await runRead(db, orgId, T3, fakeGoogle(workbookWithShifts(blockSwap)), options)).toEqual({ ok: true });

		// 8 moved values on a 2-value column -> shifts-sorted hold.
		const base8 = makeShifts(8).map((s, i) => ({ ...s, location: i < 4 ? 'Sample Library' : 'Example Market' }));
		const T4 = new Date(T3.getTime() + 60_000);
		const T5 = new Date(T4.getTime() + 60_000);
		expect(await runRead(db, orgId, T4, fakeGoogle(workbookWithShifts(base8)), options)).toEqual({ ok: true });
		const moved8 = base8.map((s, i) => ({ ...s, location: i < 4 ? 'Example Market' : 'Sample Library' }));
		const held = await runRead(db, orgId, T5, fakeGoogle(workbookWithShifts(moved8)), options);
		expect(held.ok).toBe(false);
		expect(held.kind).toBe('shifts-sorted');
	});

	test('missing Shifts ID column records no-id-column without stopping reads, and clears when restored', async () => {
		const { db, orgId } = await linkedOrg('mirror');
		vi.spyOn(console, 'log').mockImplementation(() => {});

		const withId = workbookWithShifts(makeShifts(4).map((s) => ({ ...s, stackId: '' })));
		const withoutId = withoutColumns(withId, 'Shifts', ['ID']);

		expect(await runRead(db, orgId, NOW, fakeGoogle(withoutId), options)).toEqual({ ok: true });
		const problems = await forOrg(db, orgId).select(schema.problem);
		expect(problems.map((p) => [p.tab, p.row_number, p.kind, p.column_name])).toEqual([
			['Shifts', 1, 'no-id-column', 'ID']
		]);
		expect(await rowsToFix(db, orgId)).toBe(1);

		expect(await runRead(db, orgId, LATER, fakeGoogle(withId), options)).toEqual({ ok: true });
		expect(await forOrg(db, orgId).select(schema.problem)).toEqual([]);
	});

	test('outbox stays held across intervening non-sort read errors and >7d pruning until a good read clears shifts-sorted', async () => {
		const { db, orgId } = await linkedOrg('synced');
		vi.spyOn(console, 'log').mockImplementation(() => {});
		vi.spyOn(console, 'error').mockImplementation(() => {});

		const original = makeShifts(6);
		expect(await runRead(db, orgId, NOW, fakeGoogle(workbookWithShifts(original)), options)).toEqual({ ok: true });

		await queueWrite(db, orgId, {
			tab: 'Shifts',
			sheetId: 'sh-001',
			kind: 'update',
			cells: { Status: 'Tentative' },
			recordKey: 'row:sh-001'
		});
		const written: string[] = [];
		const writer: Writer = {
			writeRow: async (_w, tab, row) => (written.push(`${tab}:${row}`), { ok: true }) as never,
			appendRow: async () => ({ ok: true }) as never
		};

		const sorted = original.map((s, i) => (i < 4 ? { ...s, volunteer: original[3 - i].volunteer } : s));
		expect((await runRead(db, orgId, LATER, fakeGoogle(workbookWithShifts(sorted)), options)).kind).toBe('shifts-sorted');
		expect(await drainWrites(db, orgId, LATER, writer)).toEqual({ written: 0, failed: 0 });

		const EIGHT_DAYS_LATER = new Date(AFTER.getTime() + 8 * 86_400_000);
		await runRead(db, orgId, EIGHT_DAYS_LATER, failingGoogle(500, 'down'), options);
		expect(await drainWrites(db, orgId, EIGHT_DAYS_LATER, writer)).toEqual({ written: 0, failed: 0 });
		expect(written).toEqual([]);

		const NINE_DAYS_LATER = new Date(EIGHT_DAYS_LATER.getTime() + 60_000);
		expect(await runRead(db, orgId, NINE_DAYS_LATER, fakeGoogle(workbookWithShifts(original)), options)).toEqual({ ok: true });
		expect(await drainWrites(db, orgId, NINE_DAYS_LATER, writer)).toEqual({ written: 1, failed: 0 });
		expect(written).toHaveLength(1);
	});

	test('organizer-facing words for shifts-sorted match exact wording and carry no cell values', () => {
		const words = readErrorWords('shifts-sorted', '4 of 6');
		expect(words).toBe(
			'On Shifts, this may be a one-column sort, or several values moved or pasted at once. If it was a sort, undo it with Edit then Undo, or open File, then Version history, and restore the version from before the sort. Sorting again does not fix it. Otherwise, ask Dom to release the hold. The app is holding its changes.'
		);
		expect(words).toContain('this may be a one-column sort, or several values moved or pasted at once');
		expect(words).toContain('If it was a sort, undo it');
		expect(words).toContain('Otherwise, ask Dom to release the hold');
		for (const s of makeShifts(4)) {
			expect(words).not.toContain(s.volunteer);
			expect(words).not.toContain(s.location);
		}
		expect(words).not.toMatch(/[—–]/);
	});
});

describe('Sheet log one-column sort guard (app)', () => {
	test.each([
		['Circulator', (l: FakeSheetLog, i: number, all: FakeSheetLog[]) => (i < 4 ? { ...l, circulator: all[3 - i].circulator } : l)],
		['Sheets', (l: FakeSheetLog, i: number, all: FakeSheetLog[]) => (i < 4 ? { ...l, sheets: all[3 - i].sheets } : l)],
		['Drop-off/pickup scheduled', (l: FakeSheetLog, i: number, all: FakeSheetLog[]) => (i < 4 ? { ...l, planToDeliver: all[3 - i].planToDeliver } : l)],
		['Status', (l: FakeSheetLog, i: number) => (i < 4 ? { ...l, status: ['Back', 'Due for pickup', 'Out', 'Waiting to go out'][i] } : l)],
		['Who delivers', (l: FakeSheetLog, i: number) => ({ ...l, whoDelivers: VOLS[i] })],
		['Handoff location', (l: FakeSheetLog, i: number) => ({ ...l, handoffLocation: ['Example Market', 'Example Market', 'Sample Library', 'Sample Library', 'Test Plaza', 'Test Plaza'][i] })],
		['Delivery instructions', (l: FakeSheetLog, i: number, all: FakeSheetLog[]) => (i < 4 ? { ...l, deliveryInstructions: all[3 - i].deliveryInstructions } : l)],
		['Delivered on', (l: FakeSheetLog, i: number, all: FakeSheetLog[]) => (i < 4 ? { ...l, deliveredOn: all[3 - i].deliveredOn } : l)],
		['Collection scheduled', (l: FakeSheetLog, i: number, all: FakeSheetLog[]) => (i < 4 ? { ...l, collectionScheduled: all[3 - i].collectionScheduled } : l)],
		['Who collects', (l: FakeSheetLog, i: number) => ({ ...l, whoCollects: VOLS[i] })],
		['Collect at', (l: FakeSheetLog, i: number, all: FakeSheetLog[]) => (i < 4 ? { ...l, collectAt: all[3 - i].collectAt } : l)],
		['Collected on', (l: FakeSheetLog, i: number, all: FakeSheetLog[]) => (i < 4 ? { ...l, collectedOn: all[3 - i].collectedOn } : l)],
		['Notes', (l: FakeSheetLog, i: number, all: FakeSheetLog[]) => (i < 4 ? { ...l, notes: all[3 - i].notes } : l)],
		['For shift', (l: FakeSheetLog, i: number, all: FakeSheetLog[]) => (i < 4 ? { ...l, forShift: all[3 - i].forShift } : l)]
	])('sorting %s alone triggers sheet-log-sorted', async (_label, mutate) => {
		const { db, orgId } = await linkedOrg('mirror');
		vi.spyOn(console, 'log').mockImplementation(() => {});
		vi.spyOn(console, 'error').mockImplementation(() => {});

		const original = makeSheetLogs(6);
		original[0].status = 'Waiting to go out';
		original[1].status = 'Out';
		original[2].status = 'Due for pickup';
		original[3].status = 'Back';
		expect(await runRead(db, orgId, NOW, fakeGoogle(workbookWithSheetLog(original)), options)).toEqual({ ok: true });

		const mutated = original.map((l, i) => mutate(l, i, original));
		const res = await runRead(db, orgId, LATER, fakeGoogle(workbookWithSheetLog(mutated)), options);
		expect(res.ok).toBe(false);
		expect(res.kind).toBe('sheet-log-sorted');
	});

	test('Sheet log A:D block including ID sorted by Circulator (leaving E-N in place) triggers sheet-log-sorted', async () => {
		const { db, orgId } = await linkedOrg('mirror');
		vi.spyOn(console, 'log').mockImplementation(() => {});
		vi.spyOn(console, 'error').mockImplementation(() => {});

		const base = makeSheetLogs(6).map((l, i) =>
			i < 4
				? {
						...l,
						id: `S000${[4, 3, 1, 2][i]}`,
						circulator: ['Zed', 'Kim', 'Amy', 'Bo'][i],
						sheets: [12, 8, 4, 20][i],
						planToDeliver: [45999, 45996, 45992, 45994][i],
						whoDelivers: ['Runner Z', 'Runner M', 'Runner A', 'Runner B'][i],
						handoffLocation: ['Zoo', 'Mall', 'Alley', 'Bakery'][i],
						deliveryInstructions: ['Gate Z', 'Gate M', 'Gate A', 'Gate B'][i],
						deliveredOn: [46009, 46005, 46001, 46002][i],
						collectionScheduled: [46019, 46015, 46011, 46012][i],
						whoCollects: ['Collector Z', 'Collector M', 'Collector A', 'Collector B'][i],
						collectAt: ['Spot Z', 'Spot M', 'Spot A', 'Spot B'][i],
						collectedOn: [46029, 46025, 46021, 46022][i],
						notes: ['Note Z', 'Note M', 'Note A', 'Note B'][i],
						forShift: ['sh-099', 'sh-050', 'sh-001', 'sh-002'][i]
					}
				: l
		);
		expect(await runRead(db, orgId, NOW, fakeGoogle(workbookWithSheetLog(base)), options)).toEqual({ ok: true });

		const order = [2, 3, 1, 0]; // Amy, Bo, Kim, Zed
		const sorted = base.map((l, i) =>
			i < 4
				? {
						...l,
						id: base[order[i]].id,
						status: base[order[i]].status,
						circulator: base[order[i]].circulator,
						sheets: base[order[i]].sheets
					}
				: l
		);
		const res = await runRead(db, orgId, LATER, fakeGoogle(workbookWithSheetLog(sorted)), options);
		expect(res.ok).toBe(false);
		expect(res.kind).toBe('sheet-log-sorted');
	});

	test('holds outbox writes, preserves hold across errors, logs no cell values, allows whole-row sort and 2 swaps, and undo recovers', async () => {
		const { db, orgId } = await linkedOrg('synced');
		const lines: string[] = [];
		for (const method of ['log', 'info', 'warn', 'error'] as const) {
			vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
				lines.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
			});
		}

		const original = makeSheetLogs(6);
		const wb1 = workbookWithSheetLog(original);
		expect(await runRead(db, orgId, NOW, fakeGoogle(wb1), options)).toEqual({ ok: true });
		const beforeRequests = await forOrg(db, orgId).select(schema.sheet_request);

		await queueWrite(db, orgId, {
			tab: 'Sheet log',
			sheetId: 'S0001',
			kind: 'update',
			recordKey: 'sheetlog:S0001',
			cells: { Notes: 'Test' }
		});

		const sorted = original.map((l, i) => (i < 4 ? { ...l, circulator: original[3 - i].circulator } : l));
		const failed = await runRead(db, orgId, LATER, fakeGoogle(workbookWithSheetLog(sorted)), options);
		expect(failed.ok).toBe(false);
		expect(failed.kind).toBe('sheet-log-sorted');
		expect(await forOrg(db, orgId).select(schema.sheet_request)).toEqual(beforeRequests);

		const writeSpy = vi.fn(async () => ({ ok: true as const }));
		const writer: Writer = { writeRow: writeSpy, appendRow: vi.fn(async () => ({ ok: true as const })) };
		expect(await drainWrites(db, orgId, LATER, writer)).toEqual({ written: 0, failed: 0 });
		expect(writeSpy).not.toHaveBeenCalled();

		expect(lines.some((l) => l.includes('sheet-log-sorted') && l.includes('4') && l.includes('6'))).toBe(true);
		for (const secret of cellValues(wb1)) {
			for (const line of lines) expect(line).not.toContain(secret);
		}

		// Undo recovers and whole-row sort succeeds.
		expect(await runRead(db, orgId, AFTER, fakeGoogle(workbookWithSheetLog([...original].reverse())), options)).toEqual({ ok: true });
		expect(await drainWrites(db, orgId, AFTER, writer)).toEqual({ written: 1, failed: 0 });
		expect(writeSpy).toHaveBeenCalledTimes(1);
	});

	test('organizer-facing words for sheet-log-sorted match exact wording and carry no cell values', () => {
		const words = readErrorWords('sheet-log-sorted', '4 of 6');
		expect(words).toBe(
			'On Sheet log, this may be a one-column sort, or several values moved or pasted at once. If it was a sort, undo it with Edit then Undo, or open File, then Version history, and restore the version from before the sort. Sorting again does not fix it. Otherwise, ask Dom to release the hold. The app is holding its changes.'
		);
		expect(words).toContain('this may be a one-column sort, or several values moved or pasted at once');
		expect(words).toContain('If it was a sort, undo it');
		expect(words).toContain('Otherwise, ask Dom to release the hold');
		for (const l of makeSheetLogs(4)) {
			expect(words).not.toContain(l.circulator);
			expect(words).not.toContain(l.handoffLocation ?? 'MISSING');
		}
		expect(words).not.toMatch(/[—–]/);
	});

	test('Sheet log Status chain does not hold, and interleaved blanks sorted alone hold', async () => {
		const { db, orgId } = await linkedOrg('mirror');
		vi.spyOn(console, 'log').mockImplementation(() => {});
		vi.spyOn(console, 'error').mockImplementation(() => {});

		const base: FakeSheetLog[] = Array.from({ length: 10 }, (_, i) => ({
			id: `S${String(i + 1).padStart(4, '0')}`,
			status: ['Need sheets', 'Drop-off/pickup scheduled', 'In use', 'Due for pickup', 'Need sheets', 'Need sheets', 'Need sheets', 'Need sheets', 'Need sheets', 'Need sheets'][i],
			circulator: VOLS[i % VOLS.length],
			sheets: 5,
			whoDelivers: i % 2 === 0 ? `Runner ${String.fromCharCode(74 - i)}` : ''
		}));
		expect(await runRead(db, orgId, NOW, fakeGoogle(workbookWithSheetLog(base)), options)).toEqual({ ok: true });

		// 4 rows each advance one Status step -> no hold.
		const chain = base.map((l, i) => ({
			...l,
			status: ['Drop-off/pickup scheduled', 'In use', 'Due for pickup', 'Collection scheduled', 'Need sheets', 'Need sheets', 'Need sheets', 'Need sheets', 'Need sheets', 'Need sheets'][i]
		}));
		expect(await runRead(db, orgId, LATER, fakeGoogle(workbookWithSheetLog(chain)), options)).toEqual({ ok: true });

		// Sorting Who delivers (half blank) alone -> hold.
		const delivs = chain.map((l) => l.whoDelivers ?? '');
		const sortedDelivs = delivs.filter(Boolean).sort().concat(delivs.filter((d) => !d));
		const sorted = chain.map((l, i) => ({ ...l, whoDelivers: sortedDelivs[i] }));
		const res = await runRead(db, orgId, AFTER, fakeGoogle(workbookWithSheetLog(sorted)), options);
		expect(res.ok).toBe(false);
		expect(res.kind).toBe('sheet-log-sorted');
	});

	test('4-row Sheet log Sheets distinguishes numbers stored as text from actual numbers through runRead', async () => {
		const { db, orgId } = await linkedOrg('mirror');
		vi.spyOn(console, 'log').mockImplementation(() => {});
		vi.spyOn(console, 'error').mockImplementation(() => {});

		const textBase = makeSheetLogs(4).map((l, i) => ({ ...l, sheets: ['30', '4', '9', '12'][i] }));
		expect(await runRead(db, orgId, NOW, fakeGoogle(workbookWithSheetLog(textBase)), options)).toEqual({ ok: true });

		const numericOrderText = textBase.map((l, i) => ({ ...l, sheets: ['4', '9', '12', '30'][i] }));
		expect(await runRead(db, orgId, LATER, fakeGoogle(workbookWithSheetLog(numericOrderText)), options)).toEqual({ ok: true });

		const textSorted = textBase.map((l, i) => ({ ...l, sheets: ['12', '30', '4', '9'][i] }));
		const textRes = await runRead(db, orgId, AFTER, fakeGoogle(workbookWithSheetLog(textSorted)), options);
		expect(textRes.ok).toBe(false);
		expect(textRes.kind).toBe('sheet-log-sorted');

		// Actual numeric Sheets cells still sort numerically.
		const numOrg = await linkedOrg('mirror');
		const numBase = makeSheetLogs(4).map((l, i) => ({ ...l, sheets: [30, 4, 9, 12][i] }));
		expect(await runRead(numOrg.db, numOrg.orgId, NOW, fakeGoogle(workbookWithSheetLog(numBase)), options)).toEqual({ ok: true });

		const numSorted = numBase.map((l, i) => ({ ...l, sheets: [4, 9, 12, 30][i] }));
		const numRes = await runRead(numOrg.db, numOrg.orgId, LATER, fakeGoogle(workbookWithSheetLog(numSorted)), options);
		expect(numRes.ok).toBe(false);
		expect(numRes.kind).toBe('sheet-log-sorted');
	});

	test('two-value Sheet log column holds at 8 moved values and leaves 7 moved values and 3-row block swaps unheld', async () => {
		const { db, orgId } = await linkedOrg('mirror');
		vi.spyOn(console, 'log').mockImplementation(() => {});
		vi.spyOn(console, 'error').mockImplementation(() => {});

		const base7 = makeSheetLogs(8).map((l, i) => ({
			...l,
			whoDelivers: i < 3 ? 'Runner B' : i === 3 ? '' : 'Runner A'
		}));
		expect(await runRead(db, orgId, NOW, fakeGoogle(workbookWithSheetLog(base7)), options)).toEqual({ ok: true });
		const moved7 = base7.map((l, i) => ({
			...l,
			whoDelivers: i < 4 ? 'Runner A' : i < 7 ? 'Runner B' : ''
		}));
		expect(await runRead(db, orgId, LATER, fakeGoogle(workbookWithSheetLog(moved7)), options)).toEqual({ ok: true });

		const blockBase = makeSheetLogs(8).map((l, i) => ({ ...l, whoDelivers: i < 3 ? 'Runner A' : 'Runner B' }));
		expect(await runRead(db, orgId, AFTER, fakeGoogle(workbookWithSheetLog(blockBase)), options)).toEqual({ ok: true });
		const T3 = new Date(AFTER.getTime() + 60_000);
		const blockSwap = blockBase.map((l, i) => ({
			...l,
			whoDelivers: i < 3 ? 'Runner B' : i < 6 ? 'Runner A' : 'Runner B'
		}));
		expect(await runRead(db, orgId, T3, fakeGoogle(workbookWithSheetLog(blockSwap)), options)).toEqual({ ok: true });

		const base8 = makeSheetLogs(8).map((l, i) => ({ ...l, whoDelivers: i < 4 ? 'Runner B' : 'Runner A' }));
		const T4 = new Date(T3.getTime() + 60_000);
		const T5 = new Date(T4.getTime() + 60_000);
		expect(await runRead(db, orgId, T4, fakeGoogle(workbookWithSheetLog(base8)), options)).toEqual({ ok: true });
		const moved8 = base8.map((l, i) => ({ ...l, whoDelivers: i < 4 ? 'Runner A' : 'Runner B' }));
		const held = await runRead(db, orgId, T5, fakeGoogle(workbookWithSheetLog(moved8)), options);
		expect(held.ok).toBe(false);
		expect(held.kind).toBe('sheet-log-sorted');
	});
});
