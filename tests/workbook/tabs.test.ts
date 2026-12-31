import { describe, expect, test } from 'vitest';
import { readWorkbook } from '../../src/lib/workbook/read';
import {
	CAN_DELIVER_HEADER,
	FOLLOW_UP_ON_HEADER,
	ID_HEADER,
	INTERACTION_NOTES_HEADER,
	locate,
	PRIORITY_HEADER,
	RUNNER_HAS_HEADER,
	TABS,
	type Cell,
	type TabKey
} from '../../src/lib/workbook/shape';
import { parsePeople } from '../../src/lib/workbook/tabs/people';
import { parsePlaces } from '../../src/lib/workbook/tabs/places';
import { parseShifts } from '../../src/lib/workbook/tabs/shifts';
import { parseLocations } from '../../src/lib/workbook/tabs/locations';
import { parseEvents } from '../../src/lib/workbook/tabs/events';
import { parseAvailability } from '../../src/lib/workbook/tabs/availability';
import { dueBack, parseSheetLog } from '../../src/lib/workbook/tabs/sheetLog';
import { makeWorkbook, SHIFTS_HEADERS, withExtraColumn, withLeftoverRows, withPlaces } from '../fixtures/workbook';

function columnsOf(workbook = makeWorkbook()) {
	const located = locate(workbook);
	if (!located.ok) throw new Error('fixture must locate');
	// The made-up workbook has Locations and Events, so every tab but Places is located.
	return located.columns as Record<TabKey, Record<string, number>>;
}

type Run = (workbook: ReturnType<typeof makeWorkbook>) => {
	rows: unknown[];
	problems: unknown[];
	rowsIn: number;
};
// Places is read from a different workbook: tests/workbook/places.test.ts.
const runs: Record<Exclude<TabKey, 'places'>, [number, Run]> = {
	people: [4, (w) => parsePeople(w['People'], columnsOf(w).people)],
	shifts: [7, (w) => parseShifts(w['Shifts'], columnsOf(w).shifts)],
	locations: [3, (w) => parseLocations(w['Locations'], columnsOf(w).locations)],
	events: [3, (w) => parseEvents(w['Events'], columnsOf(w).events)],
	availability: [3, (w) => parseAvailability(w['Availability'], columnsOf(w).availability)],
	sheetLog: [4, (w) => parseSheetLog(w['Sheet log'], columnsOf(w).sheetLog)]
};

/** A copy of one tab with its rows below the header changed. */
function withRows(tab: string, edit: (rows: Cell[][]) => Cell[][]) {
	const workbook = makeWorkbook();
	const headerRow = Object.values(TABS).find((t) => t.name === tab)!.headerRow;
	const grid = workbook[tab];
	return makeWorkbook({
		[tab]: [...grid.slice(0, headerRow), ...edit(grid.slice(headerRow))]
	});
}

describe('every tab parser', () => {
	for (const [key, [count, run]] of Object.entries(runs)) {
		const name = TABS[key as TabKey].name;
		describe(name, () => {
			test('returns the fixture rows with no problems', () => {
				const result = run(makeWorkbook());
				expect(result.rows).toHaveLength(count);
				expect(result.rowsIn).toBe(count);
				expect(result.problems).toEqual([]);
			});

			test('skips a blank row in the middle and does not count it', () => {
				const result = run(
					withRows(name, (rows) => [rows[0], [null, '', '  ', null], ...rows.slice(1)])
				);
				expect(result.rows).toHaveLength(count);
				expect(result.rowsIn).toBe(count);
			});

			test('rows with only checkboxes, computed values or unread columns are skipped and not counted', () => {
				const result = run(withLeftoverRows());
				expect(result.rows).toHaveLength(count);
				expect(result.rowsIn).toBe(count);
				expect(result.problems).toEqual([]);
			});

			test('a tab with headers only has no rows and no problems', () => {
				const result = run(withRows(name, () => []));
				expect(result).toEqual({ rows: [], problems: [], rowsIn: 0 });
			});

			test('rows carry their sheet row number and the whole original row', () => {
				const workbook = makeWorkbook();
				const result = run(workbook).rows as { sourceRow: number; original: Cell[] }[];
				const headerRow = TABS[key as TabKey].headerRow;
				expect(result[0].sourceRow).toBe(headerRow + 1);
				expect(result[0].original).toEqual(workbook[name][headerRow]);
			});
		});
	}
});

describe('extra columns', () => {
	test('an extra column value is kept in original and breaks nothing', () => {
		const workbook = makeWorkbook();
		const grid = workbook['People'].map((row, r) => [...row, r === 0 ? 'Extra' : r === 1 ? 'kept' : null]);
		const w = makeWorkbook({ People: grid });
		const result = parsePeople(w['People'], columnsOf(w).people);
		expect(result.rows).toHaveLength(4);
		expect(result.rows[0].original.at(-1)).toBe('kept');
	});
});

describe('People', () => {
	test('reads a person into typed fields', () => {
		const w = makeWorkbook();
		const { rows } = parsePeople(w['People'], columnsOf(w).people);
		expect(rows[0]).toMatchObject({
			name: 'Avery Example',
			phone: '2025550101',
			email: 'avery@example.org',
			status: 'Active',
			lastContact: '2025-12-01',
			volunteerProspect: true,
			homeQuadrant: 'NW',
			zip: '20001',
			dcResident: true,
			ward: 1,
			listYear: 2025,
			vanId: 'X-0001',
			usualDays: 'Thu, Fri',
			sourceRow: 2
		});
	});

	test('a person with no name is a no-name problem and is not placed', () => {
		const w = withRows('People', (rows) => {
			const copy = rows.map((r) => r.slice());
			copy[1][0] = null;
			return copy;
		});
		const result = parsePeople(w['People'], columnsOf(w).people);
		expect(result.problems).toEqual([{ tab: 'People', row: 3, kind: 'no-name', column: 'Name' }]);
		expect(result.rows).toHaveLength(3);
		expect(result.rowsIn).toBe(4);
	});

	test('a short phone is a problem and the person is still placed', () => {
		const w = withRows('People', (rows) => {
			const copy = rows.map((r) => r.slice());
			copy[0][1] = '555-0123';
			return copy;
		});
		const result = parsePeople(w['People'], columnsOf(w).people);
		expect(result.problems).toEqual([
			{ tab: 'People', row: 2, kind: 'short-phone', column: 'Phone' }
		]);
		expect(result.rows).toHaveLength(4);
		expect(result.rows[0].phone).toBe('5550123');
	});

	test('a blank phone is not a problem', () => {
		const w = withRows('People', (rows) => {
			const copy = rows.map((r) => r.slice());
			copy[0][1] = null;
			return copy;
		});
		const result = parsePeople(w['People'], columnsOf(w).people);
		expect(result.problems).toEqual([]);
		expect(result.rows[0].phone).toBeNull();
	});

	test('an invalid or comma-separated email is a bad-email problem and the person is still placed', () => {
		const w = withRows('People', (rows) => {
			const copy = rows.map((r) => r.slice());
			copy[0][2] = 'a@example.com, b@example.com';
			copy[1][2] = 'not-an-email';
			return copy;
		});
		const result = parsePeople(w['People'], columnsOf(w).people);
		expect(result.problems).toEqual([
			{ tab: 'People', row: 2, kind: 'bad-email', column: 'Email' },
			{ tab: 'People', row: 3, kind: 'bad-email', column: 'Email' }
		]);
		expect(result.rows).toHaveLength(4);
		expect(result.rows[0].email).toBe('a@example.com, b@example.com');
		expect(JSON.stringify(result.problems)).not.toContain('example.com');
	});

	test('a semicolon-separated email and an address with no dot are bad-email problems', () => {
		const w = withRows('People', (rows) => {
			const copy = rows.map((r) => r.slice());
			copy[0][2] = 'a@example.com; b@example.com';
			copy[1][2] = 'a@b';
			return copy;
		});
		const result = parsePeople(w['People'], columnsOf(w).people);
		expect(result.problems).toEqual([
			{ tab: 'People', row: 2, kind: 'bad-email', column: 'Email' },
			{ tab: 'People', row: 3, kind: 'bad-email', column: 'Email' }
		]);
	});

	test('a blank email is not a problem', () => {
		const w = withRows('People', (rows) => {
			const copy = rows.map((r) => r.slice());
			copy[0][2] = null;
			return copy;
		});
		const result = parsePeople(w['People'], columnsOf(w).people);
		expect(result.problems).toEqual([]);
		expect(result.rows[0].email).toBeNull();
	});

	test('problems never hold a cell value', () => {
		const w = withRows('People', (rows) => {
			const copy = rows.map((r) => r.slice());
			copy[0][1] = '555-0123';
			return copy;
		});
		const { problems } = parsePeople(w['People'], columnsOf(w).people);
		expect(JSON.stringify(problems)).not.toContain('0123');
	});
});

describe('B8 (2026-12-12): Shifts with or without Going with a friend', () => {
	test('a Shifts tab with the column reads the same rows, and the value is not read into any field', () => {
		const plain = makeWorkbook();
		const grid = plain['Shifts'].map((row, r) => [...row, r === 0 ? 'Going with a friend' : r === 1 ? 'Yes' : r === 2 ? 'No' : null]);
		const w = makeWorkbook({ Shifts: grid });
		const located = locate(w);
		expect(located.ok).toBe(true);
		const withColumn = parseShifts(w['Shifts'], columnsOf(w).shifts);
		const without = parseShifts(plain['Shifts'], columnsOf(plain).shifts);
		expect(withColumn.problems).toEqual(without.problems);
		const strip = (rows: typeof without.rows) => rows.map(({ original: _o, ...rest }) => rest);
		expect(strip(withColumn.rows)).toEqual(strip(without.rows));
		expect(JSON.stringify(strip(withColumn.rows))).not.toMatch(/friend/i);
		expect(columnsOf(w).shifts).not.toHaveProperty('Going with a friend');
	});
});

describe('Shifts', () => {
	const edited = (change: (rows: Cell[][]) => void) => {
		const w = withRows('Shifts', (rows) => {
			const copy = rows.map((r) => r.slice());
			change(copy);
			return copy;
		});
		return parseShifts(w['Shifts'], columnsOf(w).shifts);
	};
	/** A Shifts row holding only the given cells, by header. */
	const shiftRow = (cells: Record<string, Cell>) =>
		SHIFTS_HEADERS.map((h) => cells[h] ?? null);

	test('reads a shift into typed fields', () => {
		const w = makeWorkbook();
		const { rows } = parseShifts(w['Shifts'], columnsOf(w).shifts);
		expect(rows[0]).toMatchObject({
			date: '2025-12-04',
			start: '09:00',
			end: '12:00',
			location: 'Example Market',
			spots: 2,
			volunteer: 'Avery Example',
			status: 'confirmed',
			emailsSent: null,
			signatures: null,
			sourceRow: 2
		});
		expect(rows.map((r) => r.status)).toEqual([
			'confirmed',
			'pencilled',
			'booked',
			'moved',
			'cancelled',
			'confirmed',
			'pencilled'
		]);
	});

	test('a shift with a text date is one date-as-text problem and is not placed', () => {
		const result = edited((rows) => (rows[2][0] = 'Thu, Dec 4'));
		expect(result.problems).toEqual([{ tab: 'Shifts', row: 4, kind: 'date-as-text', column: 'Date' }]);
		expect(result.rows).toHaveLength(6);
		expect(result.rowsIn).toBe(7);
		expect(result.rows.map((r) => r.sourceRow)).not.toContain(4);
	});

	test('a shift with an unambiguous M/D/YYYY or YYYY-MM-DD text date logs date-as-text yet keeps the shift placed', () => {
		for (const raw of ['12/17/2026', '2026-12-17']) {
			const result = edited((rows) => (rows[2][0] = raw));
			expect(result.problems).toEqual([{ tab: 'Shifts', row: 4, kind: 'date-as-text', column: 'Date' }]);
			expect(result.rows).toHaveLength(7);
			expect(result.rows[2]).toMatchObject({ sourceRow: 4, date: '2026-12-17' });
		}
		const short = edited((rows) => (rows[2][0] = '12/4'));
		expect(short.problems).toEqual([{ tab: 'Shifts', row: 4, kind: 'date-as-text', column: 'Date' }]);
		expect(short.rows).toHaveLength(6);
	});

	test.each([3000000, 2025550123])(
		'a date serial of %d is one date-unreadable problem and the shift is not placed',
		(serial) => {
			const result = edited((rows) => (rows[2][0] = serial));
			expect(result.problems).toEqual([
				{ tab: 'Shifts', row: 4, kind: 'date-unreadable', column: 'Date' }
			]);
			expect(result.rows).toHaveLength(6);
			expect(result.rowsIn).toBe(7);
		}
	);

	test('a row with only a Spots result is skipped', () => {
		const result = edited((rows) => {
			rows.push(shiftRow({ Spots: '0 of 2' }));
		});
		expect(result.rowsIn).toBe(7);
		expect(result.problems).toEqual([]);
	});

	test('an unreadable time is a problem and the shift is not placed', () => {
		const result = edited((rows) => (rows[0][1] = 'whenever'));
		expect(result.problems).toEqual([{ tab: 'Shifts', row: 2, kind: 'time-unreadable', column: 'Time' }]);
		expect(result.rows).toHaveLength(6);
	});

	test('a status of Maybe is unknown-status and the shift is not placed', () => {
		const result = edited((rows) => (rows[1][5] = 'Maybe'));
		expect(result.problems).toEqual([{ tab: 'Shifts', row: 3, kind: 'unknown-status', column: 'Status' }]);
		expect(result.rows).toHaveLength(6);
	});

	test('Status alone decides: Tentative with Emails sent Confirmation stays booked', () => {
		const sent = edited((rows) => {
			rows[2][5] = 'Tentative';
			rows[2][6] = 'Confirmation, Day-before';
		});
		expect(sent.rows[2].status).toBe('booked');
		expect(sent.rows[2].emailsSent).toBe('Confirmation, Day-before');
	});

	test('the new Status list reads (2026-12-09)', () => {
		const result = edited((rows) => {
			rows[0][5] = 'Confirmed, sheets scheduled';
			rows[1][5] = 'Tentative';
			rows[5][5] = 'Confirmed with sheets';
			rows[6][5] = 'Confirmed with sheets';
		});
		expect(result.problems).toEqual([]);
		expect(result.rows.map((r) => r.status)).toEqual(['confirmed', 'booked', 'booked', 'moved', 'cancelled', 'confirmed', 'confirmed']);
	});

	test('since the changeover cleanup (D9-36), Asked and plain Confirmed are unknown-status and the shift is not placed', () => {
		const result = edited((rows) => {
			rows[1][5] = 'Asked';
			rows[6][5] = 'Confirmed';
		});
		expect(result.problems.map((p) => [p.kind, p.column])).toEqual([
			['unknown-status', 'Status'],
			['unknown-status', 'Status']
		]);
		expect(result.rows).toHaveLength(5);
	});

	test('a Shifts Caller column is not read (2026-12-09)', () => {
		const result = edited(() => {});
		expect(result.rows[0]).not.toHaveProperty('deliverer');
	});

	test('a row with several problems lists each once', () => {
		const result = edited((rows) => {
			rows[0][0] = 'soon';
			rows[0][1] = 'later';
			rows[0][5] = 'Maybe';
		});
		expect(result.problems.map((p) => p.kind)).toEqual([
			'date-as-text',
			'time-unreadable',
			'unknown-status'
		]);
	});

	test('spots fall back to null when the cell is not readable', () => {
		const result = edited((rows) => (rows[0][3] = 'n/a'));
		expect(result.rows[0].spots).toBeNull();
	});

	test('volunteer and location are trimmed text, not matched', () => {
		const result = edited((rows) => {
			rows[0][4] = '  avery example ';
			rows[0][2] = ' Nowhere ';
		});
		expect(result.rows[0]).toMatchObject({ volunteer: 'avery example', location: 'Nowhere' });
		expect(result.problems).toEqual([]);
	});

	test('reads Start and optional End first when Time is blank or overwritten, falling back to Time (Row 2)', () => {
		let w = withExtraColumn(makeWorkbook(), 'Shifts', 'Start', 1);
		w = withExtraColumn(w, 'Shifts', 'End', 2);
		const cols = columnsOf(w).shifts;
		const rows = w['Shifts'].map((r) => r.slice());
		// Row 2: Start and End filled, Time blank (e.g. skipped row below per-row formula)
		rows[1][cols['Start']] = '10am';
		rows[1][cols['End']] = '1pm';
		rows[1][cols['Time']] = '';
		// Row 3: Start as day-fraction, End overwritten/blank, Time overwritten with garbage
		rows[2][cols['Start']] = 14 / 24;
		rows[2][cols['End']] = null;
		rows[2][cols['Time']] = '9 of 9';
		// Row 4: Start blank -> falls back to Time
		rows[3][cols['Start']] = null;
		rows[3][cols['End']] = null;
		rows[3][cols['Time']] = '7:30–8:30pm';
		// Row 5: Start blank and Time blank -> time-unreadable
		rows[4][cols['Start']] = null;
		rows[4][cols['Time']] = '';

		const result = parseShifts(rows, cols);
		expect(result.problems).toEqual([{ tab: 'Shifts', row: 5, kind: 'time-unreadable', column: 'Time' }]);
		expect(result.rows).toHaveLength(6);
		expect(result.rows[0]).toMatchObject({ sourceRow: 2, start: '10:00', end: '13:00' });
		expect(result.rows[1]).toMatchObject({ sourceRow: 3, start: '14:00', end: '' });
		expect(result.rows[2]).toMatchObject({ sourceRow: 4, start: '19:30', end: '20:30' });
	});
});

describe('ruling fixes', () => {
	const shiftsWith = (change: (rows: Cell[][]) => void) => {
		const w = withRows('Shifts', (rows) => {
			const copy = rows.map((r) => r.slice());
			change(copy);
			return copy;
		});
		return parseShifts(w['Shifts'], columnsOf(w).shifts);
	};

	test('a blank required date is a no-date problem and the row is not placed, on every dated tab', () => {
		const blankFirst = (tab: string, col: number) => {
			const w = withRows(tab, (rows) => {
				const copy = rows.map((r) => r.slice());
				copy[0][col] = null;
				return copy;
			});
			return w;
		};
		const cases: [string, number, string, number, () => { rows: unknown[]; problems: unknown[]; rowsIn: number }][] = [];
		const s = blankFirst('Shifts', 0);
		cases.push(['Shifts', 0, 'Date', 2, () => parseShifts(s['Shifts'], columnsOf(s).shifts)]);
		const e = blankFirst('Events', 0);
		cases.push(['Events', 0, 'Date', 2, () => parseEvents(e['Events'], columnsOf(e).events)]);
		const a = blankFirst('Availability', 1);
		cases.push(['Availability', 1, 'Week of (Monday)', 2, () => parseAvailability(a['Availability'], columnsOf(a).availability)]);
		for (const [tab, , column, row, run] of cases) {
			const result = run();
			expect(result.problems, tab).toEqual([{ tab, row, kind: 'no-date', column }]);
			expect(result.rows.length + 1, tab).toBe(result.rowsIn);
		}
	});

	test('a blank Shifts Time is listed, not placed, and the counts balance', () => {
		const result = shiftsWith((rows) => (rows[0][1] = null));
		expect(result.problems).toEqual([{ tab: 'Shifts', row: 2, kind: 'time-unreadable', column: 'Time' }]);
		expect(result.rows.length + 1).toBe(result.rowsIn);
	});

	test('a blank status with a volunteer is pencilled and raises no problem', () => {
		const result = shiftsWith((rows) => (rows[1][5] = null));
		expect(result.problems).toEqual([]);
		expect(result.rows[1].status).toBe('pencilled');
	});

	test('a shift with no volunteer and no status is an open shift: placed, nulls, no problem', () => {
		const result = shiftsWith((rows) => {
			rows[1][4] = null;
			rows[1][5] = null;
		});
		expect(result.problems).toEqual([]);
		expect(result.rows).toHaveLength(7);
		expect(result.rows[1]).toMatchObject({ volunteer: null, status: null });
	});

});

describe('Events', () => {
	test('reads times, and an unreadable Hours cell is a problem but the event is placed', () => {
		const w = withRows('Events', (rows) => {
			const copy = rows.map((r) => r.slice());
			copy[1][3] = 'all day';
			return copy;
		});
		const result = parseEvents(w['Events'], columnsOf(w).events);
		expect(result.rows[0]).toMatchObject({ date: '2025-12-06', start: '10:00', end: '16:00' });
		expect(result.rows[1]).toMatchObject({ start: null, end: null });
		expect(result.problems).toEqual([{ tab: 'Events', row: 3, kind: 'time-unreadable', column: 'Hours' }]);
		expect(result.rows).toHaveLength(3);
	});

	test('a blank Hours cell is not a problem', () => {
		const w = withRows('Events', (rows) => {
			const copy = rows.map((r) => r.slice());
			copy[1][3] = null;
			return copy;
		});
		expect(parseEvents(w['Events'], columnsOf(w).events).problems).toEqual([]);
	});

	test('a text date is a problem and the event is not placed', () => {
		const w = withRows('Events', (rows) => {
			const copy = rows.map((r) => r.slice());
			copy[0][0] = 'Sat';
			return copy;
		});
		const result = parseEvents(w['Events'], columnsOf(w).events);
		expect(result.problems).toEqual([{ tab: 'Events', row: 2, kind: 'date-as-text', column: 'Date' }]);
		expect(result.rows).toHaveLength(2);
	});
});

describe('Availability, Handoffs and Sheets', () => {
	test('a text Week of makes an availability problem and the row is not placed', () => {
		const w = withRows('Availability', (rows) => {
			const copy = rows.map((r) => r.slice());
			copy[0][1] = 'this week';
			return copy;
		});
		const result = parseAvailability(w['Availability'], columnsOf(w).availability);
		expect(result.problems).toEqual([
			{ tab: 'Availability', row: 2, kind: 'date-as-text', column: 'Week of (Monday)' }
		]);
		expect(result.rows).toHaveLength(2);
	});

	test('a text Asked on is a problem but the availability row is placed with a null date', () => {
		const w = withRows('Availability', (rows) => {
			const copy = rows.map((r) => r.slice());
			copy[0][11] = 'Monday';
			return copy;
		});
		const result = parseAvailability(w['Availability'], columnsOf(w).availability);
		expect(result.problems).toEqual([
			{ tab: 'Availability', row: 2, kind: 'date-as-text', column: 'Asked on' }
		]);
		expect(result.rows).toHaveLength(3);
		expect(result.rows[0]).toMatchObject({ askedOn: null, thu: true, mon: false });
	});

	test('an impossible Asked on serial is date-unreadable; the row is placed with a null date', () => {
		const w = withRows('Availability', (rows) => {
			const copy = rows.map((r) => r.slice());
			copy[0][11] = 3000000;
			return copy;
		});
		const result = parseAvailability(w['Availability'], columnsOf(w).availability);
		expect(result.problems).toEqual([
			{ tab: 'Availability', row: 2, kind: 'date-unreadable', column: 'Asked on' }
		]);
		expect(result.rows).toHaveLength(3);
		expect(result.rows[0].askedOn).toBeNull();
	});

	test('Sheet log rows are read from row 2, one per stack, with their IDs', () => {
		const w = makeWorkbook();
		const result = parseSheetLog(w['Sheet log'], columnsOf(w).sheetLog);
		expect(result.problems).toEqual([]);
		expect(result.rowsIn).toBe(4);
		expect(result.rows.map((r) => [r.sourceRow, r.id, r.circulator, r.deliveredOn, r.pickedUpOn])).toEqual([
			[2, 'S0001', 'Avery Example', '2025-12-04', '2025-12-05'],
			[3, 'S0002', 'Avery Example', '2025-12-04', null],
			[4, 'S0003', 'Casey Placeholder', '2025-12-06', null],
			[5, 'S0004', 'Blake Sample', null, null]
		]);
		expect(result.rows[0]).toMatchObject({
			sheets: 4,
			whoDelivers: 'Blake Sample',
			whoPicksUp: 'Blake Sample',
			pickUpAt: 'Test Plaza',
			signaturesReported: null,
			reportedOnShifts: 30,
			reportedOn: null,
			signaturesCounted: 31,
			petitionKeeper: null,
			keeperReceivedOn: null,
			signaturesVerified: null
		});
		expect(result.rows[1]).toMatchObject({ dueBack: '2025-12-08', notes: 'Made up' });
		expect(result.rows[2]).toMatchObject({ deliverTo: 'Sample Library', dueBack: null });
		expect(result.rows[3]).toMatchObject({ sheets: 8, planToDeliver: '2025-12-08', whoDelivers: 'Volunteer picks up' });
	});

	test('a row stamped with an ID and nothing typed is blank; a typed row with no ID is read with a null ID', () => {
		const w = withRows('Sheet log', (rows) => [
			...rows,
			['S0009', 'Needs a sheet count'],
			[null, null, 'Casey Placeholder', 3]
		]);
		const result = parseSheetLog(w['Sheet log'], columnsOf(w).sheetLog);
		expect(result.rowsIn).toBe(5);
		expect(result.rows.at(-1)).toMatchObject({ id: null, circulator: 'Casey Placeholder', sheets: 3 });
	});

	test('a Sheet log date typed as words is a problem; the row is still read with that date blank', () => {
		const w = withRows('Sheet log', (rows) => {
			const copy = rows.map((r) => r.slice());
			copy[1][5] = 'Thursday';
			return copy;
		});
		const result = parseSheetLog(w['Sheet log'], columnsOf(w).sheetLog);
		expect(result.problems).toEqual([{ tab: 'Sheet log', row: 3, kind: 'date-as-text', column: 'Delivered on' }]);
		expect(result.rows).toHaveLength(4);
		expect(result.rows[1]).toMatchObject({ id: 'S0002', deliveredOn: null });
	});

	test('a Sheet log date typed as 12/17/2026 logs date-as-text and keeps the parsed ISO date; 12/4 stays null', () => {
		const w = withRows('Sheet log', (rows) => {
			const copy = rows.map((r) => r.slice());
			copy[1][5] = '12/17/2026';
			copy[2][5] = '12/4';
			return copy;
		});
		const result = parseSheetLog(w['Sheet log'], columnsOf(w).sheetLog);
		expect(result.problems).toEqual([
			{ tab: 'Sheet log', row: 3, kind: 'date-as-text', column: 'Delivered on' },
			{ tab: 'Sheet log', row: 4, kind: 'date-as-text', column: 'Delivered on' }
		]);
		expect(result.rows[1]).toMatchObject({ id: 'S0002', deliveredOn: '2026-12-17' });
		expect(result.rows[2]).toMatchObject({ id: 'S0003', deliveredOn: null });
	});

	test('SL-9: all four Sheet log date columns parse full-year text dates via softDate while flagging date-as-text', () => {
		const w = withRows('Sheet log', (rows) => {
			const copy = rows.map((r) => r.slice());
			const cols = columnsOf(makeWorkbook()).sheetLog;
			copy[3][cols['Drop-off/pickup scheduled']] = '12/05/2026';
			copy[1][cols['Delivered on']] = '12/05/2026';
			copy[1][cols['Collection scheduled']] = '12/16/2026';
			copy[0][cols['Collected on']] = '2026-12-20';
			return copy;
		});
		const result = parseSheetLog(w['Sheet log'], columnsOf(w).sheetLog);
		expect(result.problems).toEqual([
			{ tab: 'Sheet log', row: 2, kind: 'date-as-text', column: 'Collected on' },
			{ tab: 'Sheet log', row: 3, kind: 'date-as-text', column: 'Delivered on' },
			{ tab: 'Sheet log', row: 3, kind: 'date-as-text', column: 'Collection scheduled' },
			{ tab: 'Sheet log', row: 5, kind: 'date-as-text', column: 'Drop-off/pickup scheduled' }
		]);
		expect(result.rows[0]).toMatchObject({ id: 'S0001', pickedUpOn: '2026-12-20' });
		expect(result.rows[1]).toMatchObject({ id: 'S0002', deliveredOn: '2026-12-05', dueBack: '2026-12-16' });
		expect(result.rows[3]).toMatchObject({ id: 'S0004', planToDeliver: '2026-12-05' });
	});

	test('due back is Due back as typed, else Delivered on plus the overdue days, else none', () => {
		expect(dueBack({ dueBack: '2025-12-08', deliveredOn: '2025-12-04' })).toBe('2025-12-08');
		// Seven days after Delivered on, not eight.
		expect(dueBack({ dueBack: null, deliveredOn: '2025-12-04' })).toBe('2025-12-11');
		expect(dueBack({ dueBack: null, deliveredOn: null })).toBeNull();
	});
});

describe('Locations', () => {
	test('a row with no name but other read cells is no-name and is not placed', () => {
		const w = withRows('Locations', (rows) => [...rows, [null, 'Somewhere', 'NW', null, 2]]);
		const result = parseLocations(w['Locations'], columnsOf(w).locations);
		expect(result.rows).toHaveLength(3);
		expect(result.rowsIn).toBe(4);
		expect(result.problems).toEqual([
			{ tab: 'Locations', row: 5, kind: 'no-name', column: 'Location' }
		]);
	});

	test('reads a place', () => {
		const w = makeWorkbook();
		const { rows } = parseLocations(w['Locations'], columnsOf(w).locations);
		expect(rows[0]).toMatchObject({
			name: 'Example Market',
			area: 'Ward 6',
			quadrant: 'NW',
			days: 'Thu, Fri',
			peopleWanted: 2
		});
	});
});

describe('rows with only optional new columns stay blank', () => {
	test('People: blank rows with a value only in Priority, Interaction notes, Follow up on, Away until or Can deliver are skipped', () => {
		let wb = makeWorkbook();
		const extras: [string, Cell][] = [
			[PRIORITY_HEADER, '1 High'],
			[INTERACTION_NOTES_HEADER, 'Stray note'],
			[FOLLOW_UP_ON_HEADER, 46000],
			['Away until', 46010],
			[CAN_DELIVER_HEADER, 'Yes']
		];
		for (const [header] of extras) wb = withExtraColumn(wb, 'People', header, 99);
		const headers = wb['People'][0] as string[];
		const blankRows = extras.map(([header, value]) => {
			const row: Cell[] = headers.map(() => null);
			row[headers.indexOf(header)] = value;
			return row;
		});
		wb = { ...wb, People: [...wb['People'], ...blankRows] };

		const parsed = parsePeople(wb['People'], columnsOf(wb).people);
		expect(parsed.rows).toHaveLength(4);
		expect(parsed.rowsIn).toBe(4);
		expect(parsed.problems).toEqual([]);

		const read = readWorkbook(wb);
		expect(read.ok).toBe(true);
		if (read.ok) {
			expect(read.counts['People']).toEqual({ rowsIn: 4, placed: 4, problems: 0 });
			expect(read.problems.filter((p) => p.tab === 'People')).toEqual([]);
		}
	});

	test('Places: a blank row with only an ID is skipped', () => {
		let wb = withExtraColumn(withPlaces(), 'Places', ID_HEADER, 99);
		const headers = wb['Places'][0] as string[];
		const idOnly: Cell[] = headers.map(() => null);
		idOnly[headers.indexOf(ID_HEADER)] = 'pl-blank-only';
		wb = { ...wb, Places: [...wb['Places'], idOnly] };

		const located = locate(wb);
		if (!located.ok) throw new Error('expected Places to locate');
		const parsed = parsePlaces(wb['Places'], located.columns.places!);
		expect(parsed.rows).toHaveLength(6);
		expect(parsed.rowsIn).toBe(6);
		expect(parsed.problems).toEqual([]);

		const read = readWorkbook(wb);
		expect(read.ok).toBe(true);
		if (read.ok) {
			expect(read.counts['Places']).toEqual({ rowsIn: 6, placed: 6, problems: 0 });
			expect(read.problems.filter((p) => p.tab === 'Places')).toEqual([]);
		}
	});

	test('Sheet log: a blank row with only Runner has sheets on (with or without ID) is skipped', () => {
		let wb = withExtraColumn(makeWorkbook(), 'Sheet log', RUNNER_HAS_HEADER, 99);
		const headers = wb['Sheet log'][0] as string[];
		const onlyHidden: Cell[] = headers.map(() => null);
		onlyHidden[headers.indexOf(RUNNER_HAS_HEADER)] = 46000;
		const idAndHidden: Cell[] = headers.map(() => null);
		idAndHidden[headers.indexOf(ID_HEADER)] = 'S0099';
		idAndHidden[headers.indexOf(RUNNER_HAS_HEADER)] = 46001;
		wb = { ...wb, 'Sheet log': [...wb['Sheet log'], onlyHidden, idAndHidden] };

		const parsed = parseSheetLog(wb['Sheet log'], columnsOf(wb).sheetLog);
		expect(parsed.rows).toHaveLength(4);
		expect(parsed.rowsIn).toBe(4);
		expect(parsed.problems).toEqual([]);

		const read = readWorkbook(wb);
		expect(read.ok).toBe(true);
		if (read.ok) {
			expect(read.counts['Sheet log']).toEqual({ rowsIn: 4, placed: 4, problems: 0 });
			expect(read.problems.filter((p) => p.tab === 'Sheet log')).toEqual([]);
		}
	});
});
