import { describe, expect, test } from 'vitest';
import type { Db } from '../../src/lib/server/db/client';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { newlyAdded, newlyBooked } from '../../src/lib/server/mirror/firstSeen';
import { applyRead, type ReadOk } from '../../src/lib/server/mirror/store';
import { readWorkbook } from '../../src/lib/workbook/read';
import { TABS, type Cell, type Workbook } from '../../src/lib/workbook/shape';
import { makeWorkbook, withExtraColumn } from '../fixtures/workbook';
import { makeOrg, testDb } from '../helpers/db';

const NOW = new Date('2025-12-01T12:00:00Z');
const LATER = new Date('2025-12-01T13:00:00Z');
const LATEST = new Date('2025-12-01T14:00:00Z');

const DEVON = 'email:devon@example.org';
const EMERY = 'email:emery@example.org';
const BLAKE = 'email:blake@example.org';
const PLAZA_FRI = 'shift:place:test plaza:2025-12-05:11:00-14:00';
const MARKET_THU = 'shift:place:example market:2025-12-04:09:00-12:00';
const FRI = 45996;

describe('newlyBooked', () => {
	test('an empty table before stamps nothing', () => {
		expect(newlyBooked(null, [{ key: 'a', state: 'booked' }])).toEqual([]);
	});

	test('a key absent before and booked now is returned', () => {
		expect(newlyBooked(new Map([['b', 'booked']]), [{ key: 'a', state: 'booked' }])).toEqual(['a']);
	});

	test('a key booked before is not', () => {
		const before = new Map([['a', 'booked']]);
		expect(newlyBooked(before, [{ key: 'a', state: 'booked' }])).toEqual([]);
		expect(newlyBooked(before, [{ key: 'a', state: 'confirmed' }])).toEqual([]);
	});

	test('a key pencilled before and booked now is returned', () => {
		expect(newlyBooked(new Map([['a', 'pencilled']]), [{ key: 'a', state: 'booked' }])).toEqual(['a']);
		expect(newlyBooked(new Map([['a', 'cancelled']]), [{ key: 'a', state: 'confirmed' }])).toEqual(['a']);
	});

	test('a key pencilled now is not', () => {
		expect(newlyBooked(new Map([['b', 'booked']]), [{ key: 'a', state: 'pencilled' }])).toEqual([]);
		expect(newlyBooked(new Map([['a', 'booked']]), [{ key: 'a', state: 'cancelled' }])).toEqual([]);
	});
});

describe('newlyAdded', () => {
	test('an empty table before stamps nothing', () => {
		expect(newlyAdded(null, ['a'])).toEqual([]);
	});

	test('a key absent before is returned', () => {
		expect(newlyAdded(new Set(['b']), ['a', 'b'])).toEqual(['a']);
	});

	test('a key present before is not', () => {
		expect(newlyAdded(new Set(['a', 'b']), ['a', 'b'])).toEqual([]);
	});
});

function read(workbook: Workbook): ReadOk {
	const result = readWorkbook(workbook);
	if (!result.ok) throw new Error('expected the workbook to read');
	return result;
}

/** A copy with one made-up row added at the end of a tab, by header text. */
function withRow(tab: string, record: Record<string, Cell>, base: Workbook = makeWorkbook()): Workbook {
	const headerRow = Object.values(TABS).find((t) => t.name === tab)?.headerRow ?? 1;
	const headers = base[tab][headerRow - 1];
	return { ...base, [tab]: [...base[tab].map((r) => r.slice()), headers.map((h) => record[String(h)] ?? null)] };
}

/** The made-up workbook plus one Tentative Shifts row and one People row. */
const grown = () =>
	withRow(
		'People',
		{ Name: 'Emery Madeup', 'Best phone': '202-555-0105', Email: 'emery@example.org', Status: 'New' },
		withRow('Shifts', { Date: FRI, Time: '11am–2pm', Location: 'Test Plaza', Spots: '2 of 3', Volunteer: 'Devon Testwell', Status: 'Tentative', Confirmed: false })
	);

/** A copy whose Asked row for Blake on Thursday now reads Tentative. */
function blakeSaidYes(base: Workbook = makeWorkbook()): Workbook {
	const grid = base['Shifts'].map((r) => r.slice());
	const [headers] = grid;
	const row = grid.findIndex((r) => r[headers.indexOf('Volunteer')] === 'Blake Sample' && r[headers.indexOf('Status')] === 'Asked' && r[headers.indexOf('Location')] === 'Example Market');
	grid[row][headers.indexOf('Status')] = 'Tentative';
	return { ...base, Shifts: grid };
}

const bookings = (db: Db, orgId: string) => forOrg(db, orgId).select(schema.booking);
const people = (db: Db, orgId: string) => forOrg(db, orgId).select(schema.person);

describe('the read stamps first seen', () => {
	test('the first read into a new group stamps nothing', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		await applyRead(db, a, read(makeWorkbook()), NOW);

		const b = await bookings(db, a);
		expect(b.length).toBeGreaterThan(0);
		expect(b.filter((r) => r.state === 'booked' || r.state === 'confirmed').length).toBeGreaterThan(0);
		for (const r of b) expect(r.booked_seen_at, r.source_key).toBeNull();
		const p = await people(db, a);
		expect(p.length).toBeGreaterThan(0);
		for (const r of p) expect(r.first_seen_at, r.source_key).toBeNull();
	});

	test('a second read stamps the new Tentative row and the new person only, with the read time', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		await applyRead(db, a, read(makeWorkbook()), NOW);
		await applyRead(db, a, read(grown()), LATER);

		const stamped = (await bookings(db, a)).filter((r) => r.booked_seen_at !== null);
		expect(stamped.map((r) => [r.person_key, r.shift_key, r.state])).toEqual([[DEVON, PLAZA_FRI, 'booked']]);
		expect(stamped[0].booked_seen_at).toEqual(LATER);
		const added = (await people(db, a)).filter((r) => r.first_seen_at !== null);
		expect(added.map((r) => r.source_key)).toEqual([EMERY]);
		expect(added[0].first_seen_at).toEqual(LATER);
	});

	test('an Asked row that turns Tentative is stamped', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		await applyRead(db, a, read(makeWorkbook()), NOW);
		await applyRead(db, a, read(blakeSaidYes()), LATER);

		const stamped = (await bookings(db, a)).filter((r) => r.booked_seen_at !== null);
		expect(stamped.map((r) => [r.person_key, r.shift_key, r.state])).toEqual([[BLAKE, MARKET_THU, 'booked']]);
		expect(stamped[0].booked_seen_at).toEqual(LATER);
	});

	test('a later read leaves a stamp as it was', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		await applyRead(db, a, read(makeWorkbook()), NOW);
		await applyRead(db, a, read(grown()), LATER);
		await applyRead(db, a, read(grown()), LATEST);

		const stamped = (await bookings(db, a)).filter((r) => r.booked_seen_at !== null);
		expect(stamped).toHaveLength(1);
		expect(stamped[0].booked_seen_at).toEqual(LATER);
		const added = (await people(db, a)).filter((r) => r.first_seen_at !== null);
		expect(added).toHaveLength(1);
		expect(added[0].first_seen_at).toEqual(LATER);
	});

	test('a row that gains an ID keeps its stamp', async () => {
		const db = await testDb();
		const a = await makeOrg(db, 'A');
		await applyRead(db, a, read(makeWorkbook()), NOW);
		await applyRead(db, a, read(grown()), LATER);
		const [before] = (await bookings(db, a)).filter((r) => r.booked_seen_at !== null);
		expect(before.source_key).toMatch(/^booking:/);

		const wb = withExtraColumn(grown(), 'Shifts', 'ID', 99);
		const grid = wb['Shifts'];
		grid[grid.length - 1][grid[0].indexOf('ID')] = 'xyz789';
		await applyRead(db, a, read(wb), LATEST);

		const after = await bookings(db, a);
		const rekeyed = after.find((r) => r.source_key === 'row:xyz789')!;
		expect(rekeyed.id).toBe(before.id);
		expect(rekeyed.booked_seen_at).toEqual(LATER);
		expect(after.filter((r) => r.booked_seen_at !== null)).toHaveLength(1);
	});
});
