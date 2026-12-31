import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, test } from 'vitest';
import type { Db } from '../../src/lib/server/db/client';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import {
	applyRead,
	GroupMovedError,
	NewerReadError,
	StoreError,
	type ReadOk
} from '../../src/lib/server/mirror/store';
import { readWorkbook } from '../../src/lib/workbook/read';
import { TABS, type Cell, type Workbook } from '../../src/lib/workbook/shape';
import { makeWorkbook, withExtraColumn } from '../fixtures/workbook';
import { makeOrg, testDb } from '../helpers/db';

const NOW = new Date('2025-12-07T12:00:00Z');
const LATER = new Date('2025-12-07T12:05:00Z');
const DAY = 86_400_000;

const AVERY = 'email:avery@example.org';
const MARKET = 'place:example market';
const FAIR = 'event:2025-12-06:example street fair';
const FESTIVAL = 'event:2025-12-12:sample festival';
const MARKET_THU = `shift:${MARKET}:2025-12-04:09:00-12:00`;

/** Every mirrored table, by the ReadResult array that fills it. */
const MIRRORED = {
	people: schema.person,
	places: schema.place,
	events: schema.event,
	shifts: schema.shift,
	bookings: schema.booking,
	availability: schema.availability,
	sheetRequests: schema.sheet_request,
	handoffs: schema.handoff
} as const;
type Mirrored = keyof typeof MIRRORED;
const NAMES = Object.keys(MIRRORED) as Mirrored[];

function read(workbook: Workbook = makeWorkbook()): ReadOk {
	const result = readWorkbook(workbook);
	if (!result.ok) throw new Error('expected the workbook to read');
	return result;
}

const headerRowOf = (tab: string) =>
	Object.values(TABS).find((t) => t.name === tab)?.headerRow ?? 1;

/** A copy with one cell changed, by sheet row (1-based) and header text. */
function withCell(tab: string, row: number, header: string, value: Cell, base = makeWorkbook()) {
	const grid = base[tab].map((r) => r.slice());
	const col = grid[headerRowOf(tab) - 1].indexOf(header);
	grid[row - 1][col] = value;
	return { ...base, [tab]: grid };
}

/** A copy without one sheet row (1-based). */
function withoutRow(tab: string, row: number, base = makeWorkbook()) {
	return { ...base, [tab]: base[tab].filter((_, i) => i !== row - 1) };
}

const byKey = <T extends { source_key: string }>(rows: T[]) =>
	[...rows].sort((a, b) => a.source_key.localeCompare(b.source_key));

async function rowsOf(db: Db, orgId: string, name: Mirrored) {
	return byKey(await forOrg(db, orgId).select(MIRRORED[name]));
}

/** Every row a read writes for one group, in a stable order. */
async function snapshot(db: Db, orgId: string) {
	const scoped = forOrg(db, orgId);
	const tables: Record<string, unknown[]> = {};
	for (const name of NAMES) tables[name] = await rowsOf(db, orgId, name);
	const order = (a: { tab: string; row_number: number }, b: { tab: string; row_number: number }) =>
		a.tab.localeCompare(b.tab) || a.row_number - b.row_number;
	const [group] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
	return {
		tables,
		importRows: (await scoped.select(schema.import_row)).sort(order),
		problems: (await scoped.select(schema.problem)).sort(order),
		runs: await scoped.select(schema.import_run),
		group
	};
}

const one = async <T>(rows: Promise<T[]> | T[]) => {
	const list = await rows;
	expect(list).toHaveLength(1);
	return list[0];
};

describe('applyRead', () => {
	test('storing the made-up workbook puts every placed row in its table', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		await db.update(schema.org).set({ last_read_error: 'timeout' }).where(eq(schema.org.id, a));
		const result = read();

		const { runId } = await applyRead(db, a, result, NOW);

		for (const name of NAMES) {
			const rows = await rowsOf(db, a, name);
			const records = result[name] as { key: string; sourceRow: number }[];
			expect(
				rows.map((r) => r.source_key),
				name
			).toEqual(records.map((r) => r.key).sort());
			for (const record of records) {
				const row = rows.find((r) => r.source_key === record.key)!;
				expect(row.source_row, `${name} ${record.key}`).toBe(record.sourceRow);
				expect(row.org_id).toBe(a);
			}
		}

		const scoped = forOrg(db, a);
		const avery = await one(scoped.select(schema.person, eq(schema.person.source_key, AVERY)));
		expect(avery).toMatchObject({
			name: 'Avery Example',
			email: 'avery@example.org',
			phone: '2025550101',
			ward: 1,
			list_year: 2025,
			dc_resident: true,
			volunteer_prospect: true,
			last_contact: '2025-12-01',
			drop_off_instructions: 'Leave with front desk',
			source_tab: 'People',
			is_new: false
		});

		const market = await one(scoped.select(schema.place, eq(schema.place.source_key, MARKET)));
		expect(market).toMatchObject({ name: 'Example Market', quadrant: 'NW', people_wanted: 2 });

		const fair = await one(scoped.select(schema.event, eq(schema.event.source_key, FAIR)));
		expect(fair).toMatchObject({
			date: '2025-12-06',
			event: 'Example Street Fair',
			start_time: '10:00',
			end_time: '16:00',
			status: 'Confirmed',
			bookable: false,
			private: false
		});
		const festival = await one(scoped.select(schema.event, eq(schema.event.source_key, FESTIVAL)));
		expect(festival).toMatchObject({ confidential: true, private: true, status: 'Tentative' });

		const shift = await one(scoped.select(schema.shift, eq(schema.shift.source_key, MARKET_THU)));
		expect(shift).toMatchObject({
			place_key: MARKET,
			event_key: null,
			date: '2025-12-04',
			start_time: '09:00',
			end_time: '12:00',
			spots: 2
		});

		const booking = await one(
			scoped.select(schema.booking, eq(schema.booking.source_key, `booking:${AVERY}|${MARKET_THU}`))
		);
		expect(booking).toMatchObject({
			person_key: AVERY,
			shift_key: MARKET_THU,
			state: 'confirmed',
			signatures: null
		});

		const week = await one(
			scoped.select(schema.availability, eq(schema.availability.person_key, AVERY))
		);
		expect(week).toMatchObject({
			week_of: '2025-12-01',
			thu: true,
			mon: false,
			placed_that_week: 2
		});

		const request = await one(
			scoped.select(schema.sheet_request, eq(schema.sheet_request.source_key, 'sheetlog:S0002'))
		);
		expect(request).toMatchObject({ person_key: AVERY, date_asked: null, sheets_needed: 6, delivered: true, next_pickup: '2025-12-08', signatures_on_hand: 20 });

		const handoff = await one(
			scoped.select(schema.handoff, eq(schema.handoff.source_key, 'sheetlog:S0001:back'))
		);
		expect(handoff).toMatchObject({ date: '2025-12-05', signatures: 31, where_text: 'Test Plaza' });

		const importRows = await scoped.select(schema.import_row);
		expect(importRows).toHaveLength(result.originals.length);
		expect(importRows.every((r) => r.run_id === runId)).toBe(true);
		const first = result.originals[0];
		expect(importRows.find((r) => r.tab === first.tab && r.row_number === first.row)).toMatchObject(
			{
				cells: first.cells,
				target_table: first.targetTable,
				target_key: first.targetKey
			}
		);

		const storedProblems = await scoped.select(schema.problem);
		expect(storedProblems.filter((p) => p.kind !== 'no-id-column')).toHaveLength(result.problems.length);

		const run = await one(scoped.select(schema.import_run));
		expect(run).toMatchObject({ id: runId, ok: true, error_kind: null, counts: result.counts });
		expect(run.started_at.getTime()).toBe(NOW.getTime());
		expect(run.finished_at).toBeInstanceOf(Date);

		const [group] = await db.select().from(schema.org).where(eq(schema.org.id, a));
		expect(group.last_matched_at?.getTime()).toBe(NOW.getTime());
		expect(group.last_read_error).toBeNull();
	});

	test('storing the same read twice makes no duplicates and keeps row ids', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		const result = read();
		await applyRead(db, a, result, NOW);
		const before = await snapshot(db, a);

		await applyRead(db, a, read(), LATER);
		const after = await snapshot(db, a);

		expect(after.tables).toEqual(before.tables);
		expect(after.importRows).toHaveLength(result.originals.length);
		expect(after.problems.filter((p) => p.kind !== 'no-id-column')).toHaveLength(result.problems.length);
		expect(after.runs).toHaveLength(2);
		expect(after.group.last_matched_at?.getTime()).toBe(LATER.getTime());
	});

	test('a row changed in the workbook is changed after the next read', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		await applyRead(db, a, read(), NOW);
		const [before] = await forOrg(db, a).select(schema.person, eq(schema.person.source_key, AVERY));
		expect(before.notes).toBe('Made up');

		await applyRead(db, a, read(withCell('People', 2, 'Notes', 'Changed later')), LATER);

		const after = await one(
			forOrg(db, a).select(schema.person, eq(schema.person.source_key, AVERY))
		);
		expect(after.notes).toBe('Changed later');
		expect(after.id).toBe(before.id);
	});

	test('a person\'s reviewed time and reviewer survive the next read', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		await applyRead(db, a, read(), NOW);
		const at = new Date('2025-12-02T12:00:00Z');
		await forOrg(db, a).update(schema.person, { reviewed_at: at, reviewed_by: 'dana@example.org' }, eq(schema.person.source_key, AVERY));

		await applyRead(db, a, read(withCell('People', 2, 'Notes', 'Changed later')), LATER);

		const after = await one(forOrg(db, a).select(schema.person, eq(schema.person.source_key, AVERY)));
		expect(after.notes).toBe('Changed later');
		expect(after.reviewed_at?.getTime()).toBe(at.getTime());
		expect(after.reviewed_by).toBe('dana@example.org');
	});

	test('a place\'s Place to be confirmed flag survives the next read (final review M3)', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		await applyRead(db, a, read(), NOW);
		const [p] = await forOrg(db, a).select(schema.place);
		await forOrg(db, a).update(schema.place, { to_confirm: true }, eq(schema.place.source_key, p.source_key));
		await applyRead(db, a, read(), LATER);
		expect((await one(forOrg(db, a).select(schema.place, eq(schema.place.source_key, p.source_key)))).to_confirm).toBe(true);
	});

	test('a good read replaces the open Sheet log rows', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		const base = makeWorkbook();
		const open = (ids: string[]) => ({
			...base,
			'Sheet log': [
				...base['Sheet log'],
				...ids.map((id) => base['Sheet log'][0].map((h) => (h === 'ID' ? id : null)))
			]
		});
		await applyRead(db, a, read(open(['S0005', 'S0006'])), NOW);
		const rows = () =>
			forOrg(db, a).select(schema.sheet_log_open).then((r) => r.map((x) => [x.sheet_id, x.row]).sort());
		expect(await rows()).toEqual([['S0005', 6], ['S0006', 7]]);
		await applyRead(db, a, read(open(['S0006'])), LATER);
		expect(await rows()).toEqual([['S0006', 6]]);
	});

	test('an open Sheet log ID that appears twice is left out', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		const base = makeWorkbook();
		const blank = (id: string) => base['Sheet log'][0].map((h) => (h === 'ID' ? id : null));
		// S0007 twice open; S0001 is also a real stack's ID, copied onto an empty row.
		const wb = { ...base, 'Sheet log': [...base['Sheet log'], blank('S0007'), blank('S0007'), blank('S0001'), blank('S0008')] };
		await applyRead(db, a, read(wb), NOW);
		const kept = await forOrg(db, a).select(schema.sheet_log_open);
		expect(kept.map((x) => x.sheet_id)).toEqual(['S0008']);
	});

	test('a row deleted from the workbook is gone after the next read', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		const first = read();
		await applyRead(db, a, first, NOW);
		expect(await rowsOf(db, a, 'availability')).toHaveLength(3);

		// Casey's week is the last Availability row (sheet row 4).
		const second = read(withoutRow('Availability', 4));
		await applyRead(db, a, second, LATER);

		const left = byKey(await forOrg(db, a).select(schema.availability));
		expect(left.map((r) => r.source_key)).toEqual(second.availability.map((r) => r.key).sort());
		expect(left).toHaveLength(2);
		expect(left.some((r) => r.person_key === 'email:casey@example.org')).toBe(false);
		const rows = await forOrg(db, a).select(
			schema.import_row,
			eq(schema.import_row.tab, 'Availability')
		);
		expect(rows).toHaveLength(2);
	});

	test('a problem fixed in the workbook leaves the problem list', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		const broken = read(withCell('Shifts', 2, 'Date', 'Thu, Dec 4'));
		await applyRead(db, a, broken, NOW);
		const listed = await forOrg(db, a).select(schema.problem, eq(schema.problem.tab, 'Shifts'));
		expect(listed).toContainEqual(
			expect.objectContaining({ row_number: 2, kind: 'date-as-text', column_name: 'Date' })
		);

		const fixed = read();
		await applyRead(db, a, fixed, LATER);

		const problems = await forOrg(db, a).select(schema.problem);
		expect(problems.filter((p) => p.kind !== 'no-id-column')).toHaveLength(fixed.problems.length);
		expect(problems.some((p) => p.tab === 'Shifts' && p.row_number === 2)).toBe(false);
	});

	test("one group's read never touches another group's rows", async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		const b = await makeOrg(db, 'B');
		await applyRead(db, a, read(), NOW);
		const before = await snapshot(db, a);

		await applyRead(db, b, read(), NOW);
		await applyRead(
			db,
			b,
			read(withoutRow('Locations', 4, withCell('People', 2, 'Notes', 'B only'))),
			LATER
		);

		expect(await snapshot(db, a)).toEqual(before);
		const bAvery = await one(
			forOrg(db, b).select(schema.person, eq(schema.person.source_key, AVERY))
		);
		expect(bAvery.notes).toBe('B only');
		expect((await rowsOf(db, b, 'places')).map((p) => p.source_key)).not.toContain(
			'place:test plaza'
		);
	});

	test('two reads at once for one group leave exactly one copy of the rows', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		const result = read();

		await Promise.all([applyRead(db, a, result, NOW), applyRead(db, a, read(), LATER)]);

		for (const name of NAMES) {
			expect(await rowsOf(db, a, name), name).toHaveLength(result[name].length);
		}
		const after = await snapshot(db, a);
		expect(after.importRows).toHaveLength(result.originals.length);
		expect(after.problems.filter((p) => p.kind !== 'no-id-column')).toHaveLength(result.problems.length);
		expect(after.runs).toHaveLength(2);
	});

	test('a group that has moved over is refused', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		await db.update(schema.org).set({ mode: 'moved' }).where(eq(schema.org.id, a));

		await expect(applyRead(db, a, read(), NOW)).rejects.toThrow(GroupMovedError);

		const after = await snapshot(db, a);
		for (const name of NAMES) expect(after.tables[name], name).toEqual([]);
		expect(after.importRows).toEqual([]);
		expect(after.runs).toEqual([]);
		expect(after.group.last_matched_at).toBeNull();
	});

	test('a read dated before the stored one is refused and writes nothing', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		await applyRead(db, a, read(), LATER);
		const before = await snapshot(db, a);

		const older = read(withCell('People', 2, 'Notes', 'Never stored'));
		await expect(applyRead(db, a, older, NOW)).rejects.toThrow(NewerReadError);

		expect(await snapshot(db, a)).toEqual(before);
		// The same start time again is not older, so it stores.
		await applyRead(db, a, older, LATER);
		expect((await snapshot(db, a)).runs).toHaveLength(2);
	});

	test('a failure halfway leaves the previous read whole', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		await applyRead(db, a, read(), NOW);
		const before = await snapshot(db, a);

		// A changed person and a deleted place are written before handoffs; then a
		// handoff whose date Postgres refuses makes the transaction fail.
		const next = read(withoutRow('Locations', 4, withCell('People', 2, 'Notes', 'Never stored')));
		const handoffs = next.handoffs.map((h, i) =>
			i === next.handoffs.length - 1 ? { ...h, date: 'not a date' } : h
		);

		const error = await applyRead(db, a, { ...next, handoffs }, LATER).catch((e: unknown) => e);

		expect(await snapshot(db, a)).toEqual(before);
		// The error names the Postgres code only: no query, no cell value.
		expect(error).toBeInstanceOf(StoreError);
		expect((error as StoreError).code).toBe('22007');
		expect(String(error)).not.toMatch(/insert|not a date|Example|Never stored/);
		expect((error as Error).cause).toBeUndefined();
	});

	test('runs older than 7 days are deleted', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		const b = await makeOrg(db, 'B');
		const scoped = forOrg(db, a);
		const old = new Date(NOW.getTime() - 8 * DAY);
		const recent = new Date(NOW.getTime() - 6 * DAY);
		await scoped.insert(schema.import_run, {
			started_at: old,
			finished_at: old,
			ok: false,
			error_kind: 'timeout'
		});
		await scoped.insert(schema.import_run, {
			started_at: recent,
			finished_at: recent,
			ok: false,
			error_kind: 'timeout'
		});
		await forOrg(db, b).insert(schema.import_run, { started_at: old, finished_at: old, ok: false });

		const { runId } = await applyRead(db, a, read(), NOW);

		const runs = await scoped.select(schema.import_run);
		expect(runs.map((r) => r.started_at.getTime()).sort()).toEqual([
			recent.getTime(),
			NOW.getTime()
		]);
		expect(runs.map((r) => r.id)).toContain(runId);
		expect(await forOrg(db, b).select(schema.import_run)).toHaveLength(1);
	});
});

describe('row IDs in the mirror', () => {
	const stamped = () => {
		const wb = withExtraColumn(makeWorkbook(), 'Shifts', 'ID', 99);
		const col = wb['Shifts'][0].indexOf('ID');
		wb['Shifts'][1][col] = 'abc123';
		return wb;
	};

	test('a stored booking and its shift carry the row ID', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		await applyRead(db, a, read(stamped()), NOW);

		const bookings = await rowsOf(db, a, 'bookings');
		const booking = bookings.find((b) => b.source_key === 'row:abc123')!;
		expect(booking.sheet_id).toBe('abc123');
		expect(bookings.filter((b) => b.sheet_id === null).length).toBe(bookings.length - 1);
	});

	test('a booking re-keyed by a read keeps its plan and its report', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		await applyRead(db, a, read(), NOW);
		const [first] = await forOrg(db, a).select(schema.booking, eq(schema.booking.shift_key, MARKET_THU));
		const oldKey = first.source_key;
		expect(oldKey).toMatch(/^booking:/);
		const scoped = forOrg(db, a);
		await scoped.insert(schema.sheet_plan, { booking_key: oldKey, person_key: first.person_key, shift_key: MARKET_THU, answered_at: NOW, answered_by: 'dana@example.org', has: 'print' });
		await scoped.insert(schema.shift_report, { booking_key: oldKey, person_key: first.person_key, shift_key: MARKET_THU, went: 'yes', answered_by: 'dana@example.org' });

		await applyRead(db, a, read(stamped()), LATER);

		const newKey = 'row:abc123';
		const [moved] = await scoped.select(schema.booking, eq(schema.booking.source_key, newKey));
		expect(moved.person_key).toBe(first.person_key);
		const plans = await scoped.select(schema.sheet_plan);
		const reports = await scoped.select(schema.shift_report);
		expect(plans.map((p) => p.booking_key)).toEqual([newKey]);
		expect(reports.map((r) => r.booking_key)).toEqual([newKey]);
	});

	test('the same ID read twice updates one booking, never two', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		await applyRead(db, a, read(stamped()), NOW);
		const first = (await rowsOf(db, a, 'bookings')).find((b) => b.source_key === 'row:abc123')!;

		const wb = stamped();
		wb['Shifts'][1][wb['Shifts'][0].indexOf('Notes')] = 'Edited note';
		await applyRead(db, a, read(wb), LATER);

		const rows = (await rowsOf(db, a, 'bookings')).filter((b) => b.source_key === 'row:abc123');
		expect(rows).toHaveLength(1);
		expect(rows[0].id).toBe(first.id);
		const [stored] = await forOrg(db, a).select(schema.booking, eq(schema.booking.source_key, 'row:abc123'));
		expect(stored.notes).toBe('Edited note');
	});

	test('a workbook with no ID column stores null sheet_id everywhere', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		await applyRead(db, a, read(), NOW);
		// The Sheet log keeps its own IDs (S0001), which its rows carry.
		for (const name of NAMES.filter((n) => n !== 'sheetRequests')) {
			for (const row of await rowsOf(db, a, name)) expect(row.sheet_id).toBeNull();
		}
	});

	test('a Sheet log row carries its own ID', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		await applyRead(db, a, read(), NOW);
		const rows = await rowsOf(db, a, 'sheetRequests');
		expect(rows.map((r) => [r.source_key, r.sheet_id]).sort()).toEqual([
			['sheetlog:S0001', 'S0001'],
			['sheetlog:S0002', 'S0002'],
			['sheetlog:S0003', 'S0003'],
			['sheetlog:S0004', 'S0004']
		]);
	});
});

describe('Priority storage and retired tab preservation', () => {
	test('applyRead ignores a Priority data tab when present and never writes priority_star', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		const wb = makeWorkbook({
			'Priority data': [
				['Place', 'Date'],
				['Example Market', 45995],
				['Test Plaza', 'bad-date']
			]
		});
		const parsed = read(wb);
		expect(parsed.problems).toEqual([]);
		await applyRead(db, a, parsed, NOW);
		expect(await forOrg(db, a).select(schema.priority_star)).toEqual([]);
	});

	test('applyRead leaves existing schema.priority rows intact when Priorities tab is not read', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		await forOrg(db, a).insert(schema.priority, {
			source_key: 'app:priority:2025-12-01',
			source_row: 0,
			week_of: '2025-12-01',
			place_or_event_1: 'Example Market',
			place_or_event_1_key: MARKET,
			notes: 'App-set priority'
		});
		await applyRead(db, a, read(), NOW);
		const rows = await forOrg(db, a).select(schema.priority);
		expect(rows).toHaveLength(1);
		expect(rows[0].source_key).toBe('app:priority:2025-12-01');
		expect(rows[0].notes).toBe('App-set priority');
	});

	test('applyRead leaves existing schema.signup_answer rows intact when signup tabs are not read', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		await forOrg(db, a).insert(schema.signup_answer, {
			source_key: 'app:signup:1',
			source_row: 0,
			tab: 'Sign-up page',
			person_key: AVERY,
			submitted_on: '2025-12-04',
			answers: [{ question: 'Area', answer: 'NW' }]
		});
		await applyRead(db, a, read(), NOW);
		const rows = await forOrg(db, a).select(schema.signup_answer);
		expect(rows).toHaveLength(1);
		expect(rows[0].source_key).toBe('app:signup:1');
	});

	test('applyRead stores shift.priority from the optional Shifts Priority column and updates it on later reads', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		const base = makeWorkbook();
		const withCol = (tickRow: number | null) => ({
			...base,
			Shifts: base['Shifts'].map((r, i) => [...r, i === 0 ? 'Priority' : i === tickRow ? true : false])
		});
		await applyRead(db, a, read(withCol(1)), NOW);
		const first = await forOrg(db, a).select(schema.shift);
		expect(first.filter((s) => s.priority).map((s) => s.source_key)).toEqual(['shift:place:example market:2025-12-04:09:00-12:00']);

		await applyRead(db, a, read(withCol(null)), LATER);
		const second = await forOrg(db, a).select(schema.shift);
		expect(second.every((s) => !s.priority)).toBe(true);
	});
});

describe('the pipeline restructure columns in the mirror (2026-12-08)', () => {
	const EARLY = new Date('2025-12-01T12:00:00Z');
	/** Shifts with Buddy and Stack ID, and the Sheet log's IDs as the fixture has them. */
	const wb = () => withExtraColumn(withExtraColumn(makeWorkbook(), 'Shifts', 'Buddy', 16), 'Shifts', 'Stack ID', 17);
	const bookingOn = async (db: Db, org: string, row: number) => (await forOrg(db, org).select(schema.booking, eq(schema.booking.source_row, row)))[0];

	test("a booking's Stack ID is stored, and Who picks up comes from that Sheet log row", async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		// Row 2 is Avery's; S0002's Who picks up is Blake Sample. A Retriever column still there is not read.
		let book = withExtraColumn(wb(), 'Shifts', 'Retriever', 99);
		book = withCell('Shifts', 2, 'Stack ID', 'S0002', book);
		book = withCell('Shifts', 2, 'Retriever', 'Someone Typed', book);
		book = withCell('Shifts', 3, 'Retriever', 'Casey Placeholder', book);
		await applyRead(db, a, read(book), NOW);
		expect(await bookingOn(db, a, 2)).toMatchObject({ stack_sheet_id: 'S0002', retriever: 'Blake Sample' });
		// No Stack ID: no one picks up.
		expect(await bookingOn(db, a, 3)).toMatchObject({ stack_sheet_id: null, retriever: null });
	});

	test('Went sets the after-shift record to showed, No-show to no-show; other statuses keep the app\'s', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		await applyRead(db, a, read(), NOW);
		await forOrg(db, a).update(schema.booking, { attendance: 'late' }, eq(schema.booking.source_row, 4));
		let book = withCell('Shifts', 2, 'Status', 'Went');
		book = withCell('Shifts', 3, 'Status', 'No-show', book);
		await applyRead(db, a, read(book), LATER);
		expect(await bookingOn(db, a, 2)).toMatchObject({ state: 'confirmed', attendance: 'showed' });
		expect(await bookingOn(db, a, 3)).toMatchObject({ state: 'confirmed', attendance: 'no-show' });
		expect((await bookingOn(db, a, 4)).attendance).toBe('late');
	});

	test('a Buddy name in the workbook is no pairing: the app keeps the typed request; since D9-36 the name reads as no answer', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		// Row 2: Avery, a name (an unknown Buddy word since D9-36); row 3: Blake, Wants Buddy; row 4 (if any) stays blank.
		let book = withCell('Shifts', 2, 'Buddy', 'Casey Placeholder', wb());
		book = withCell('Shifts', 3, 'Buddy', 'Wants Buddy', book);
		await applyRead(db, a, read(book), EARLY);
		const people = await forOrg(db, a).select(schema.person);
		expect(people.find((p) => p.source_key === AVERY)!.requested_buddy).toBeNull();
		expect(people.find((p) => p.source_key === 'email:blake@example.org')!.requested_buddy).toBeNull();
		expect(await bookingOn(db, a, 2)).toMatchObject({ wants_buddy: null });
		expect(await bookingOn(db, a, 3)).toMatchObject({ wants_buddy: true });
		// The app's own typed request survives a read.
		await forOrg(db, a).update(schema.person, { requested_buddy: 'Sammy S.' }, eq(schema.person.source_key, AVERY));
		await applyRead(db, a, read(book), EARLY);
		expect((await forOrg(db, a).select(schema.person)).find((p) => p.source_key === AVERY)!.requested_buddy).toBe('Sammy S.');
	});
});

describe('keeping a person when their email changes on People', () => {
	const NEW_EMAIL = 'avery.new@example.org';
	const NEW_KEY = `email:${NEW_EMAIL}`;
	const BLAKE = 'email:blake@example.org';

	const withPeopleIds = (ids: Record<number, string>, base = makeWorkbook()) => {
		const wb = withExtraColumn(base, 'People', 'ID', 99);
		const col = wb['People'][0].indexOf('ID');
		for (const [row, id] of Object.entries(ids)) wb['People'][Number(row) - 1][col] = id;
		return wb;
	};

	test('changing email on a People row with an ID moves the person, token, and all app records to the new key', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		const b = await makeOrg(db, 'B');
		const firstWb = withPeopleIds({ 2: 'pid1', 3: 'pid2' });
		await applyRead(db, a, read(firstWb), NOW);
		await applyRead(db, b, read(firstWb), NOW);

		const scopedA = forOrg(db, a);
		const scopedB = forOrg(db, b);
		const [averyBefore] = await scopedA.select(schema.person, eq(schema.person.source_key, AVERY));
		const [availBefore] = await scopedA.select(schema.availability, eq(schema.availability.person_key, AVERY));
		const [bookingBefore] = await scopedA.select(schema.booking, eq(schema.booking.person_key, AVERY));
		const oldBookingKey = bookingBefore.source_key;
		const seenAt = new Date('2025-12-01T10:00:00Z');
		const reviewedAt = new Date('2025-12-02T10:00:00Z');
		const buddyAt = new Date('2025-12-03T10:00:00Z');
		await scopedA.update(
			schema.person,
			{
				first_seen_at: seenAt,
				reviewed_at: reviewedAt,
				reviewed_by: 'dana@example.org',
				buddy_pending: 'Blake Sample',
				buddy_pending_at: buddyAt,
				requested_buddy: 'Blake Sample'
			},
			eq(schema.person.id, averyBefore.id)
		);
		await scopedA.update(schema.booking, { booked_seen_at: seenAt, plus_one: true }, eq(schema.booking.id, bookingBefore.id));

		const [label] = await scopedA.insert(schema.label, { kind: 'group', name: 'Eastside' });
		await scopedA.insert(schema.person_label, { person_key: AVERY, label_id: label.id });
		await scopedA.insert(schema.note, { person_key: AVERY, at: NOW, by: 'dana@example.org', text: 'Kept note' });
		await scopedA.insert(schema.contact, { person_key: AVERY, at: NOW, kind: 'talked', by: 'dana@example.org' });
		await scopedA.insert(schema.follow_up, { person_key: AVERY, due: '2025-12-10', text: 'Call back' });
		await scopedA.insert(schema.signup_answer, {
			source_key: 'app:signup:avery',
			source_row: 0,
			tab: 'Sign-up page',
			person_key: AVERY,
			submitted_on: '2025-12-01',
			answers: [{ question: 'Area', answer: 'NW' }]
		});
		const personTokenStr = 'a'.repeat(43);
		const runnerTokenStr = 'c'.repeat(43);
		await scopedA.insert(schema.token, { token: personTokenStr, kind: 'person', person_key: AVERY, created_at: NOW });
		await scopedA.insert(schema.token, { token: runnerTokenStr, kind: 'runner', person_key: AVERY, created_at: NOW });
		const [stack] = await scopedA.insert(schema.sheet_stack, { person_key: AVERY, sheets: 10, opened_at: NOW });
		await scopedA.insert(schema.sheet_plan, {
			booking_key: oldBookingKey,
			person_key: AVERY,
			shift_key: MARKET_THU,
			has: 'pickup',
			stack_id: stack.id,
			answered_at: NOW,
			answered_by: `volunteer:${AVERY}`
		});
		await scopedA.insert(schema.shift_report, {
			booking_key: oldBookingKey,
			person_key: AVERY,
			shift_key: MARKET_THU,
			went: 'yes',
			signatures: 12,
			return_who_key: AVERY,
			answered_by: `volunteer:${AVERY}`
		});
		await scopedA.insert(schema.sheet_ask, {
			person_key: AVERY,
			count: 5,
			how: 'dropoff',
			asked_at: NOW,
			stack_id: stack.id
		});
		const [run] = await scopedA.insert(schema.sheet_run, { kind: 'delivery', person_key: AVERY, runner_key: AVERY, date: '2025-12-05' });
		await scopedA.insert(schema.run_suggestion, { run_id: run.id, by: 'dana@example.org', person_key: AVERY, created_at: NOW });
		await scopedA.insert(schema.handoff, {
			source_key: 'app:handoff:1',
			source_row: 0,
			person_key: AVERY,
			runner_key: AVERY,
			date: '2025-12-05',
			what_happened: 'Blank sheets delivered'
		});
		await scopedA.insert(schema.message_sent, { about: `setup:${AVERY}`, kind: 'setup', person_key: AVERY, at: NOW, by: 'dana@example.org' });
		await scopedA.insert(schema.message_sent, { about: `link:${AVERY}:12345678`, kind: 'link', person_key: AVERY, at: NOW, by: 'dana@example.org' });
		await scopedA.insert(schema.message_sent, { about: `booked:${oldBookingKey}`, kind: 'booked', person_key: AVERY, at: NOW, by: 'dana@example.org' });
		const future = new Date(LATER.getTime() + DAY);
		await scopedA.insert(schema.snooze, { item: `aside:buddy:${AVERY}:blake sample`, until: future });
		await scopedA.insert(schema.snooze, { item: `blank-mismatch:${AVERY}`, until: future });
		await scopedA.insert(schema.snooze, { item: `sheets-unlogged:${AVERY}`, until: future });
		await scopedA.insert(schema.snooze, { item: `petition-held:${AVERY}:2025-12-01`, until: future });
		await scopedA.insert(schema.snooze, { item: `pencil:${oldBookingKey}`, until: future });
		await scopedA.insert(schema.change, {
			at: NOW,
			by: 'dana@example.org',
			words: 'Marked Avery reviewed.',
			table_name: 'person',
			record_key: AVERY,
			before: null,
			after: null
		});
		await scopedA.insert(schema.sheet_write, {
			tab: 'People',
			sheet_id: 'pid1',
			kind: 'update',
			cells: { 'Usual days': 'Mon' },
			record_key: AVERY,
			record: { source_key: AVERY, usual_days: 'Mon' },
			created_at: NOW
		});
		await scopedA.insert(schema.sheet_write, {
			tab: 'Shifts',
			sheet_id: 'sh1',
			kind: 'update',
			cells: { Volunteer: 'Avery Example' },
			record_key: oldBookingKey,
			record: { person_key: AVERY, shift_key: MARKET_THU, state: 'booked' },
			created_at: NOW,
			held_at: NOW,
			dropped_at: NOW,
			volunteer_notice: 'Notice'
		});
		// Group B keeps its own records under the old key and same sheet_id.
		await scopedB.insert(schema.note, { person_key: AVERY, at: NOW, by: 'other@example.org', text: 'B note' });

		const nextWb = withCell('People', 2, 'Email', NEW_EMAIL, firstWb);
		await applyRead(db, a, read(nextWb), LATER);

		const averyAfter = await one(scopedA.select(schema.person, eq(schema.person.source_key, NEW_KEY)));
		expect(averyAfter.id).toBe(averyBefore.id);
		expect(averyAfter.sheet_id).toBe('pid1');
		expect(averyAfter.email).toBe(NEW_EMAIL);
		expect(averyAfter.first_seen_at?.getTime()).toBe(seenAt.getTime());
		expect(averyAfter.reviewed_at?.getTime()).toBe(reviewedAt.getTime());
		expect(averyAfter.reviewed_by).toBe('dana@example.org');
		expect(averyAfter.buddy_pending).toBe('Blake Sample');
		expect(averyAfter.buddy_pending_at?.getTime()).toBe(buddyAt.getTime());
		expect(averyAfter.requested_buddy).toBe('Blake Sample');
		expect(await scopedA.select(schema.person, eq(schema.person.source_key, AVERY))).toEqual([]);

		const newBookingKey = `booking:${NEW_KEY}|${MARKET_THU}`;
		const [bookingAfter] = await scopedA.select(schema.booking, eq(schema.booking.source_key, newBookingKey));
		expect(bookingAfter.id).toBe(bookingBefore.id);
		expect(bookingAfter.person_key).toBe(NEW_KEY);
		expect(bookingAfter.booked_seen_at?.getTime()).toBe(seenAt.getTime());
		expect(bookingAfter.plus_one).toBe(true);

		const [availAfter] = await scopedA.select(schema.availability, eq(schema.availability.person_key, NEW_KEY));
		expect(availAfter.id).toBe(availBefore.id);
		expect(availAfter.source_key).toBe(`availability:${NEW_KEY}:2025-12-01`);

		const [reqAfter] = await scopedA.select(schema.sheet_request, eq(schema.sheet_request.source_key, 'sheetlog:S0002'));
		expect(reqAfter.person_key).toBe(NEW_KEY);

		const tokens = await scopedA.select(schema.token);
		expect(tokens.map((t) => [t.kind, t.token, t.person_key, t.booking_key]).sort()).toEqual([
			['person', personTokenStr, NEW_KEY, null],
			['runner', runnerTokenStr, NEW_KEY, null]
		]);

		expect((await scopedA.select(schema.person_label)).map((r) => r.person_key)).toEqual([NEW_KEY]);
		expect((await scopedA.select(schema.note)).map((r) => r.person_key)).toEqual([NEW_KEY]);
		expect((await scopedA.select(schema.contact)).map((r) => r.person_key)).toEqual([NEW_KEY]);
		expect((await scopedA.select(schema.follow_up)).map((r) => r.person_key)).toEqual([NEW_KEY]);
		expect((await scopedA.select(schema.signup_answer)).map((r) => r.person_key)).toEqual([NEW_KEY]);
		expect((await scopedA.select(schema.sheet_stack)).map((r) => r.person_key)).toEqual([NEW_KEY]);
		expect((await scopedA.select(schema.sheet_ask)).map((r) => r.person_key)).toEqual([NEW_KEY]);
		expect((await scopedA.select(schema.run_suggestion)).map((r) => r.person_key)).toEqual([NEW_KEY]);
		expect((await scopedA.select(schema.sheet_run)).map((r) => [r.person_key, r.runner_key])).toEqual([[NEW_KEY, NEW_KEY]]);

		const [planAfter] = await scopedA.select(schema.sheet_plan);
		expect(planAfter).toMatchObject({ booking_key: newBookingKey, person_key: NEW_KEY, answered_by: `volunteer:${NEW_KEY}` });
		const [reportAfter] = await scopedA.select(schema.shift_report);
		expect(reportAfter).toMatchObject({ booking_key: newBookingKey, person_key: NEW_KEY, return_who_key: NEW_KEY, answered_by: `volunteer:${NEW_KEY}` });

		expect((await scopedA.select(schema.message_sent)).map((m) => [m.about, m.person_key]).sort()).toEqual([
			[`booked:${newBookingKey}`, NEW_KEY],
			[`link:${NEW_KEY}:12345678`, NEW_KEY],
			[`setup:${NEW_KEY}`, NEW_KEY]
		]);
		expect((await scopedA.select(schema.snooze)).map((s) => s.item).sort()).toEqual([
			`aside:buddy:${NEW_KEY}:blake sample`,
			`blank-mismatch:${NEW_KEY}`,
			`pencil:${newBookingKey}`,
			`petition-held:${NEW_KEY}:2025-12-01`,
			`sheets-unlogged:${NEW_KEY}`
		]);
		expect((await scopedA.select(schema.change)).map((c) => c.record_key)).toEqual([NEW_KEY]);

		const writesAfter = await scopedA.select(schema.sheet_write);
		const peopleWrite = writesAfter.find((w) => w.tab === 'People')!;
		expect(peopleWrite.record_key).toBe(NEW_KEY);
		expect(peopleWrite.record).toMatchObject({ source_key: NEW_KEY });
		const shiftsWrite = writesAfter.find((w) => w.tab === 'Shifts')!;
		expect(shiftsWrite.record_key).toBe(newBookingKey);
		expect(shiftsWrite.record).toMatchObject({ person_key: NEW_KEY });

		// Group B was untouched.
		expect((await scopedB.select(schema.person, eq(schema.person.source_key, AVERY)))[0].sheet_id).toBe('pid1');
		expect((await scopedB.select(schema.note)).map((n) => n.person_key)).toEqual([AVERY]);
	});

	test('changing email on a People row without an ID keeps today\'s delete-and-create behaviour', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		await applyRead(db, a, read(), NOW);
		const scoped = forOrg(db, a);
		const [averyBefore] = await scoped.select(schema.person, eq(schema.person.source_key, AVERY));
		expect(averyBefore.sheet_id).toBeNull();
		const tok = 'd'.repeat(43);
		await scoped.insert(schema.token, { token: tok, kind: 'person', person_key: AVERY, created_at: NOW });
		await scoped.insert(schema.note, { person_key: AVERY, at: NOW, by: 'dana@example.org', text: 'Old note' });

		await applyRead(db, a, read(withCell('People', 2, 'Email', NEW_EMAIL)), LATER);

		expect(await scoped.select(schema.person, eq(schema.person.source_key, AVERY))).toEqual([]);
		const [recreated] = await scoped.select(schema.person, eq(schema.person.source_key, NEW_KEY));
		expect(recreated.id).not.toBe(averyBefore.id);
		expect(recreated.first_seen_at?.getTime()).toBe(LATER.getTime());
		expect((await scoped.select(schema.token))[0].person_key).toBe(AVERY);
		expect((await scoped.select(schema.note))[0].person_key).toBe(AVERY);
	});

	test('a clash where the new key already belongs to another person (two rows merged) does not move', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		const firstWb = withPeopleIds({ 2: 'pid1', 3: 'pid2' });
		await applyRead(db, a, read(firstWb), NOW);
		const scoped = forOrg(db, a);
		const [blakeBefore] = await scoped.select(schema.person, eq(schema.person.source_key, BLAKE));
		const averyTok = 'e'.repeat(43);
		const blakeTok = 'f'.repeat(43);
		await scoped.insert(schema.token, { token: averyTok, kind: 'person', person_key: AVERY, created_at: NOW });
		await scoped.insert(schema.token, { token: blakeTok, kind: 'person', person_key: BLAKE, created_at: NOW });
		await scoped.insert(schema.note, { person_key: AVERY, at: NOW, by: 'dana@example.org', text: 'Avery note' });
		await scoped.insert(schema.note, { person_key: BLAKE, at: NOW, by: 'dana@example.org', text: 'Blake note' });

		// Merge: delete Blake (row 3) and change Avery (row 2, pid1) to Blake's email.
		const merged = withoutRow('People', 3, withCell('People', 2, 'Email', 'blake@example.org', firstWb));
		await applyRead(db, a, read(merged), LATER);

		const [blakeAfter] = await scoped.select(schema.person, eq(schema.person.source_key, BLAKE));
		expect(blakeAfter.id).toBe(blakeBefore.id);
		expect(blakeAfter.sheet_id).toBe('pid1');
		expect(await scoped.select(schema.person, eq(schema.person.source_key, AVERY))).toEqual([]);
		expect((await scoped.select(schema.token)).map((t) => [t.token, t.person_key]).sort()).toEqual([
			[averyTok, AVERY],
			[blakeTok, BLAKE]
		]);
		expect((await scoped.select(schema.note)).map((n) => [n.text, n.person_key]).sort()).toEqual([
			['Avery note', AVERY],
			['Blake note', BLAKE]
		]);
	});

	test('duplicate sheet_id on People (same-id-twice) does not move', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		const firstWb = withPeopleIds({ 2: 'pid1', 3: 'pid2' });
		await applyRead(db, a, read(firstWb), NOW);
		const scoped = forOrg(db, a);
		await scoped.insert(schema.note, { person_key: AVERY, at: NOW, by: 'dana@example.org', text: 'Avery note' });

		// Two incoming rows both carry pid1 (row 3 copied pid1 and row 2 changed email).
		const dupWb = withCell('People', 3, 'ID', 'pid1', withCell('People', 2, 'Email', NEW_EMAIL, firstWb));
		await applyRead(db, a, read(dupWb), LATER);

		expect((await scoped.select(schema.note))[0].person_key).toBe(AVERY);
		expect((await scoped.select(schema.problem)).some((p) => p.tab === 'People' && p.kind === 'same-id-twice')).toBe(true);
	});
});

describe('Can deliver and can_run_sheets', () => {
	const savedNext = process.env.VHQ_NEXT;
	afterEach(() => {
		if (savedNext === undefined) delete process.env.VHQ_NEXT;
		else process.env.VHQ_NEXT = savedNext;
	});

	test('leaves can_run_sheets false when VHQ_NEXT is off, and sets it from Can deliver when VHQ_NEXT=on', async () => {
		const db = await testDb();
		const orgId = await makeOrg(db, 'A');
		const scoped = forOrg(db, orgId);
		const wb = withCell('People', 2, 'Can deliver', 'Yes', withExtraColumn(makeWorkbook(), 'People', 'Can deliver', 99));

		// With VHQ_NEXT off, Can deliver = Yes does not turn on can_run_sheets (matches main).
		delete process.env.VHQ_NEXT;
		await applyRead(db, orgId, read(wb), NOW);
		const [offAvery] = await scoped.select(schema.person, eq(schema.person.source_key, AVERY));
		expect(offAvery.can_run_sheets).toBe(false);

		// Even if can_run_sheets was true before, a read with VHQ_NEXT off resets it to false.
		await scoped.update(schema.person, { can_run_sheets: true }, eq(schema.person.source_key, AVERY));
		await applyRead(db, orgId, read(wb), new Date(NOW.getTime() + 60_000));
		const [offReset] = await scoped.select(schema.person, eq(schema.person.source_key, AVERY));
		expect(offReset.can_run_sheets).toBe(false);

		// With VHQ_NEXT=on, Can deliver = Yes sets can_run_sheets to true.
		process.env.VHQ_NEXT = 'on';
		await applyRead(db, orgId, read(wb), LATER);
		const [onAvery] = await scoped.select(schema.person, eq(schema.person.source_key, AVERY));
		expect(onAvery.can_run_sheets).toBe(true);
	});
});
