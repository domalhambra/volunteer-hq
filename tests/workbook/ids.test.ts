import { describe, expect, test } from 'vitest';
import { readWorkbook, type ReadResult } from '../../src/lib/workbook/read';
import { rowKey } from '../../src/lib/workbook/keys';
import { rowsMissingIds, type ReadOk } from '../../src/lib/server/mirror/store';
import type { Workbook } from '../../src/lib/workbook/shape';
import { makeWorkbook, withExtraColumn, withPlaces } from '../fixtures/workbook';

function ok(result: ReadResult): ReadOk {
	if (!result.ok) throw new Error('expected the workbook to read');
	return result;
}

/** The made-up workbook with an ID column on Shifts; `ids` is by sheet row (1-based). */
function withShiftIds(ids: Record<number, string>, base: Workbook = makeWorkbook()): Workbook {
	const wb = withExtraColumn(base, 'Shifts', 'ID', 99);
	const col = wb['Shifts'][0].indexOf('ID');
	const grid = wb['Shifts'].map((row, i) => {
		const copy = row.slice();
		if (ids[i + 1]) copy[col] = ids[i + 1];
		return copy;
	});
	return { ...wb, Shifts: grid };
}

const ALL_ROWS = Object.fromEntries([2, 3, 4, 5, 6, 7, 8].map((n) => [n, `id${n}`]));

describe('row IDs', () => {
	test('a Shifts row with an ID gives its booking the key row:<ID>', () => {
		const result = ok(readWorkbook(withShiftIds({ 2: 'abc123' })));
		const booking = result.bookings.find((b) => b.sourceRow === 2)!;
		expect(booking.key).toBe(rowKey('abc123'));
		expect(booking.key).toBe('row:abc123');
		expect(booking.sheetId).toBe('abc123');
	});

	test('a row without an ID keeps its content key and is listed as missing an ID', () => {
		const { 3: _skip, ...rest } = ALL_ROWS;
		const result = ok(readWorkbook(withShiftIds(rest)));
		const booking = result.bookings.find((b) => b.sourceRow === 3)!;
		expect(booking.key.startsWith('booking:')).toBe(true);
		expect(booking.sheetId).toBeUndefined();
		expect(rowsMissingIds(result)).toEqual([{ tab: 'Shifts', sourceRow: 3 }]);
	});

	test('a Sheet log row with a blank ID is listed for stamping', () => {
		const wb = withShiftIds(ALL_ROWS);
		const log = wb['Sheet log'];
		const col = log[0].indexOf('ID');
		const statusCol = log[0].indexOf('Status');
		const grid = log.map((row, i) => {
			const copy = row.slice();
			if (i === 2 && col >= 0) copy[col] = '';
			return copy;
		});
		// A leftover row with only a computed Status and blank ID is blank and not listed.
		const blankRow = log[0].map((_, c) => (c === statusCol ? 'Needs a sheet count' : ''));
		const result = ok(readWorkbook({ ...wb, 'Sheet log': [...grid, blankRow] }));
		expect(rowsMissingIds(result)).toEqual([{ tab: 'Sheet log', sourceRow: 3 }]);
	});

	test('two Shifts or People rows with the same ID are each listed as same-id-twice, under ID', () => {
		const shifts = withShiftIds({ ...ALL_ROWS, 5: 'id3' });
		const wb = withExtraColumn(shifts, 'People', 'ID', 99);
		const col = wb['People'][0].indexOf('ID');
		wb['People'] = wb['People'].map((row, i) => (i === 0 ? row : Object.assign(row.slice(), { [col]: i <= 2 ? 'p1' : `p${i}` })));
		const result = ok(readWorkbook(wb));
		const listed = result.problems.filter((p) => p.kind === 'same-id-twice').map((p) => [p.tab, p.row, p.column]);
		expect(listed).toEqual([
			['People', 2, 'ID'],
			['People', 3, 'ID'],
			['Shifts', 3, 'ID'],
			['Shifts', 5, 'ID']
		]);
		// The Sheet log keeps its own S#### IDs; it is never checked here.
		expect(result.problems.filter((p) => p.kind === 'same-id-twice' && p.tab === 'Sheet log')).toEqual([]);
	});

	test('two Places rows with the same ID are each listed as same-id-twice, and Places with no ID column lists none', () => {
		const noId = ok(readWorkbook(withPlaces()));
		expect(noId.problems.filter((p) => p.tab === 'Places' && p.kind === 'same-id-twice')).toEqual([]);
		expect(rowsMissingIds(noId).filter((m) => m.tab === 'Places')).toEqual([]);

		const wb = withExtraColumn(withPlaces(), 'Places', 'ID', 99);
		const col = wb['Places'][0].indexOf('ID');
		wb['Places'] = wb['Places'].map((row, i) =>
			i === 0 ? row : Object.assign(row.slice(), { [col]: i === 1 || i === 4 ? 'pl-dup' : `pl-${i}` })
		);
		const result = ok(readWorkbook(wb));
		const listed = result.problems
			.filter((p) => p.tab === 'Places' && p.kind === 'same-id-twice')
			.map((p) => [p.tab, p.row, p.column]);
		expect(listed).toEqual([
			['Places', 2, 'ID'],
			['Places', 5, 'ID']
		]);
	});

	test('a workbook with no ID column reads exactly as before', () => {
		const before = ok(readWorkbook(makeWorkbook()));
		expect(rowsMissingIds(before)).toEqual([]);
		for (const list of [
			before.people,
			before.places,
			before.events,
			before.shifts,
			before.bookings,
			before.availability
		]) {
			for (const record of list) expect('sheetId' in record).toBe(false);
		}
		expect(before.bookings.every((b) => b.key.startsWith('booking:'))).toBe(true);
	});

	test('a blank ID keeps the content key, and the same row keeps its key when its text changes', () => {
		const a = ok(readWorkbook(withShiftIds({ 2: 'abc123' })));
		const edited = withShiftIds({ 2: 'abc123' });
		const notes = edited['Shifts'][0].indexOf('Notes');
		edited['Shifts'][1][notes] = 'Edited note';
		const b = ok(readWorkbook(edited));
		expect(b.bookings.find((x) => x.sourceRow === 2)!.key).toBe(
			a.bookings.find((x) => x.sourceRow === 2)!.key
		);
	});

	test('people, places and events carry their ID and keep their content keys', () => {
		let wb = makeWorkbook();
		wb = withExtraColumn(wb, 'People', 'ID', 99);
		wb = withExtraColumn(wb, 'Locations', 'ID', 99);
		const stamp = (tab: string, row: number, id: string) => {
			const col = wb[tab][0].indexOf('ID');
			wb = { ...wb, [tab]: wb[tab].map((r, i) => (i === row - 1 ? Object.assign(r.slice(), { [col]: id }) : r)) };
		};
		stamp('People', 2, 'p1');
		stamp('Locations', 2, 'l1');
		const plain = ok(readWorkbook(makeWorkbook()));
		const result = ok(readWorkbook(wb));
		expect(result.people[0].sheetId).toBe('p1');
		expect(result.people[0].key).toBe(plain.people[0].key);
		expect(result.places[0].sheetId).toBe('l1');
		expect(result.places[0].key).toBe(plain.places[0].key);
	});
});

describe('open rows: one Shifts row per spot', () => {
	/** Adds rows copied from sheet row `from`, with Volunteer and Status blank unless `keep`, and the given IDs. */
	function withCopies(wb: Workbook, from: number, ids: string[], keep = false): Workbook {
		const grid = wb['Shifts'];
		const h = grid[0];
		const [id, vol, st] = ['ID', 'Volunteer', 'Status'].map((c) => h.indexOf(c));
		const copies = ids.map((value) => {
			const copy = grid[from - 1].slice();
			if (!keep) [copy[vol], copy[st]] = ['', ''];
			copy[id] = value;
			return copy;
		});
		return { ...wb, Shifts: [...grid, ...copies] };
	}

	test("a shift lists its open rows' IDs in sheet order; a booked row is not open", () => {
		// Rows 9 and 10: two open rows beside row 5's shift (Test Plaza, Friday).
		const result = ok(readWorkbook(withCopies(withShiftIds(ALL_ROWS), 5, ['o9', 'o10'])));
		const plaza = result.shifts.find((s) => s.sheetId === 'id5')!;
		expect(plaza.openSheetIds).toEqual(['o9', 'o10']);
		const market = result.shifts.find((s) => s.sheetId === 'id2')!;
		expect(market.openSheetIds).toEqual([]);
	});

	test('an open row with no ID yet is not offered; it is listed for stamping', () => {
		const result = ok(readWorkbook(withCopies(withShiftIds(ALL_ROWS), 5, ['o9', ''])));
		expect(result.shifts.find((s) => s.sheetId === 'id5')!.openSheetIds).toEqual(['o9']);
		expect(rowsMissingIds(result)).toEqual([{ tab: 'Shifts', sourceRow: 10 }]);
	});

	test('a copied open row: its ID is not offered, and the copies after the first are listed for a new ID', () => {
		// Rows 9 to 11 are open; 10 and 11 share o10, as copying a row does.
		const result = ok(readWorkbook(withCopies(withShiftIds(ALL_ROWS), 5, ['o9', 'o10', 'o10'])));
		expect(result.shifts.find((s) => s.sheetId === 'id5')!.openSheetIds).toEqual(['o9']);
		expect(result.restampIds).toEqual([{ tab: 'Shifts', sourceRow: 11, id: 'o10' }]);
	});

	test('a booked row copied as an open row: the open copy is listed for a new ID, the booked row keeps it', () => {
		// Row 12 copies row 4 (Casey, Tentative) with Volunteer and Status cleared.
		const wb = withCopies(withShiftIds(ALL_ROWS), 4, ['id4']);
		const result = ok(readWorkbook(wb));
		expect(result.restampIds).toEqual([{ tab: 'Shifts', sourceRow: 9, id: 'id4' }]);
		expect(result.bookings.find((b) => b.sheetId === 'id4')!.sourceRow).toBe(4);
		expect(result.shifts.find((s) => s.sheetId === 'id4')!.openSheetIds).toEqual([]);
	});

	test('two booked rows with one ID are never re-stamped: both stay listed as same-id-twice', () => {
		const result = ok(readWorkbook(withCopies(withShiftIds(ALL_ROWS), 4, ['id4'], true)));
		expect(result.restampIds).toEqual([]);
		expect(result.problems.filter((p) => p.kind === 'same-id-twice').map((p) => p.row)).toEqual([4, 9]);
	});
});
