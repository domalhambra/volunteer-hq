import { describe, expect, test } from 'vitest';
import { locate, TABS, type Cell, type TabKey } from '../../src/lib/workbook/shape';
import { parsePeople } from '../../src/lib/workbook/tabs/people';
import { parseShifts } from '../../src/lib/workbook/tabs/shifts';
import { parseLocations } from '../../src/lib/workbook/tabs/locations';
import { parseEvents } from '../../src/lib/workbook/tabs/events';
import { parseAvailability } from '../../src/lib/workbook/tabs/availability';
import { parsePriorities } from '../../src/lib/workbook/tabs/priorities';
import { dueBack, OVERDUE_DAYS, parseSheetLog } from '../../src/lib/workbook/tabs/sheetLog';
import { parseSignups } from '../../src/lib/workbook/tabs/signups';
import { makeWorkbook, withLeftoverRows, withRunners } from '../fixtures/workbook';

const PHONE = 'Phone Number -- Only digits please';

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
	priorities: [6, (w) => parsePriorities(w['Priorities'], columnsOf(w).priorities)],
	sheetLog: [4, (w) => parseSheetLog(w['Sheet log'], columnsOf(w).sheetLog)],
	signups: [3, (w) => parseSignups('Signups', w['Signups'], columnsOf(w).signups)],
	phoneSignups: [
		3,
		(w) => parseSignups('Phone & text signups', w['Phone & text signups'], columnsOf(w).phoneSignups)
	],
	formResponses: [
		3,
		(w) =>
			parseSignups('Form responses (raw)', w['Form responses (raw)'], columnsOf(w).formResponses)
	]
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
			{ tab: 'People', row: 2, kind: 'short-phone', column: 'Best phone' }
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

	test('a Runner of Yes reads as a runner; blank reads as not', () => {
		const names = parsePeople(makeWorkbook()['People'], columnsOf().people).rows.map((r) => r.name);
		const w = withRunners(makeWorkbook(), [names[0]]);
		const { rows, problems } = parsePeople(w['People'], columnsOf(w).people);
		expect(problems).toEqual([]);
		expect(rows.map((r) => r.runner)).toEqual(rows.map((r) => r.name === names[0]));
		expect(rows.some((r) => r.runner)).toBe(true);
	});

	test('Runner reads case-blind and trimmed; anything but Yes is not a runner', () => {
		const w = withRunners(makeWorkbook(), []);
		const col = w['People'][0].indexOf('Runner');
		const grid = w['People'].map((r) => r.slice());
		grid[1][col] = ' yes ';
		grid[2][col] = 'No';
		grid[3][col] = 'maybe';
		const w2 = { ...w, People: grid };
		const { rows } = parsePeople(w2['People'], columnsOf(w2).people);
		expect(rows.map((r) => r.runner)).toEqual([true, false, false, false]);
	});

	test('a workbook with no Runner column reads with no runners and no problem', () => {
		const { rows, problems } = parsePeople(makeWorkbook()['People'], columnsOf().people);
		expect(problems).toEqual([]);
		expect(rows.every((r) => r.runner === false)).toBe(true);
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
		TABS.shifts.headers.map((h) => cells[h] ?? null);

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
			confirmed: true,
			signatures: 12,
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

	test('a row with only an unticked Confirmed box or only a Spots result is skipped', () => {
		const result = edited((rows) => {
			rows.push(shiftRow({ Confirmed: false }), shiftRow({ Spots: '0 of 2' }));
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

	test('Tentative with the Confirmed box ticked becomes confirmed', () => {
		const result = edited((rows) => {
			rows[2][5] = 'Tentative';
			rows[2][7] = true;
		});
		expect(result.rows[2].status).toBe('confirmed');
	});

	test('Tentative without the box stays booked, and Asked with the box stays pencilled', () => {
		const result = edited((rows) => {
			rows[1][5] = 'Asked';
			rows[1][7] = true;
		});
		expect(result.rows[1].status).toBe('pencilled');
		expect(result.rows[2].status).toBe('booked');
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
		const p = blankFirst('Priorities', 0);
		cases.push(['Priorities', 0, 'Week of (Monday)', 5, () => parsePriorities(p['Priorities'], columnsOf(p).priorities)]);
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

	test('non-blank unknown status text is still unknown-status', () => {
		const result = shiftsWith((rows) => {
			rows[1][4] = null;
			rows[1][5] = 'Maybe';
		});
		expect(result.problems.map((p) => p.kind)).toEqual(['unknown-status']);
	});

	test('With circulator, In field hands, Validated and Signatures are numbers', () => {
		const result = shiftsWith((rows) => {
			rows[0][8] = 12;
			rows[0][13] = 5;
			rows[0][14] = '3';
			rows[0][15] = 'n/a';
		});
		expect(result.rows[0]).toMatchObject({
			signatures: 12,
			withCirculator: 5,
			inFieldHands: 3,
			validated: null
		});
	});

	test('a text signup timestamp gives a null submittedOn and no problem', () => {
		const w = makeWorkbook();
		const grid = w['Phone & text signups'].map((r) => r.slice());
		grid[1][0] = 'last week';
		const w2 = makeWorkbook({ 'Phone & text signups': grid });
		const result = parseSignups('Phone & text signups', w2['Phone & text signups'], columnsOf(w2).phoneSignups);
		expect(result.rows[0].submittedOn).toBeNull();
		expect(result.rows[1].submittedOn).toBe('2025-12-04');
		expect(result.problems).toEqual([]);
		expect(result.rows[0].answers.map((a) => a.question)).not.toContain('Date added');
	});

	test('Form responses (raw) reads Timestamp and has no Came in by', () => {
		const w = makeWorkbook();
		const result = parseSignups('Form responses (raw)', w['Form responses (raw)'], columnsOf(w).formResponses);
		expect(result.rows[0]).toMatchObject({ submittedOn: '2025-12-04', cameInBy: null });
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

describe('Availability, Priorities, Handoffs and Sheets', () => {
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

	test('Priorities rows are read below row 4 and numbered by sheet row', () => {
		const w = makeWorkbook();
		const result = parsePriorities(w['Priorities'], columnsOf(w).priorities);
		expect(result.rows[0]).toMatchObject({
			weekOf: '2025-12-01',
			place: 'Example Market',
			why: 'Made up',
			sourceRow: 5
		});
		expect(result.rows[1]).toMatchObject({ place: 'Example Street Fair', why: null, sourceRow: 6 });
	});

	test('a text Week of in Priorities is a problem and the row is not placed', () => {
		const w = withRows('Priorities', (rows) => {
			const copy = rows.map((r) => r.slice());
			copy[0][0] = 'Dec 1';
			return copy;
		});
		const result = parsePriorities(w['Priorities'], columnsOf(w).priorities);
		expect(result.problems).toEqual([
			{ tab: 'Priorities', row: 5, kind: 'date-as-text', column: 'Week of (Monday)' }
		]);
		expect(result.rows).toHaveLength(5);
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
			signaturesReported: 30,
			reportedOn: '2025-12-04',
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

	test('due back is Due back as typed, else Delivered on plus the overdue days, else none', () => {
		expect(OVERDUE_DAYS).toBe(7);
		expect(dueBack({ dueBack: '2025-12-08', deliveredOn: '2025-12-04' })).toBe('2025-12-08');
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
			area: 'Market district',
			quadrant: 'NW',
			days: 'Thu, Fri',
			peopleWanted: 2
		});
	});
});

describe('signup tabs', () => {
	test('a signup keeps name, lowercased email, phone digits and every other answer', () => {
		const w = makeWorkbook();
		const { rows } = parseSignups('Signups', w['Signups'], columnsOf(w).signups);
		expect(rows[0]).toMatchObject({
			name: 'Avery Example',
			email: 'avery@example.org',
			phone: '2025550101'
		});
		expect(rows[0].answers).toContainEqual({
			question: 'What shifts can you sign up for? [10am–12pm]',
			answer: 'Yes'
		});
		expect(rows[0].cameInBy).toBe('Web form');
		expect(rows[0].submittedOn).toBe('2025-12-04');
		const questions = rows[0].answers.map((a) => a.question);
		expect(questions).not.toContain('Full Name');
		expect(questions).not.toContain('Email');
		expect(questions).not.toContain(PHONE);
		expect(questions).not.toContain('Came in by');
		expect(questions).not.toContain('Timestamp');
	});

	test('a duplicated question header keeps both answers as separate entries', () => {
		const w = makeWorkbook();
		const grid = w['Form responses (raw)'].map((r) => r.slice());
		const dup = "If you'd like to collect signatures on a weekday, just tell us when and where you'd like to go!";
		const indexes = grid[0].flatMap((h, i) => (h === dup ? [i] : []));
		expect(indexes).toHaveLength(2);
		grid[1][indexes[0]] = 'Tuesdays';
		grid[1][indexes[1]] = 'Wednesdays';
		const w2 = makeWorkbook({ 'Form responses (raw)': grid });
		const { rows } = parseSignups('Form responses (raw)', w2['Form responses (raw)'], columnsOf(w2).formResponses);
		expect(rows[0].answers.filter((a) => a.question === dup)).toEqual([
			{ question: dup, answer: 'Tuesdays' },
			{ question: dup, answer: 'Wednesdays' }
		]);
	});

	const withSignupRow = (change: (row: Cell[]) => void) => {
		const w = makeWorkbook();
		const grid = w['Signups'].map((r) => r.slice());
		change(grid[1]);
		const w2 = makeWorkbook({ Signups: grid });
		return parseSignups('Signups', w2['Signups'], columnsOf(w2).signups);
	};

	test('an email is trimmed and lowercased', () => {
		const result = withSignupRow((row) => (row[3] = '  AVERY@Example.ORG '));
		expect(result.rows[0].email).toBe('avery@example.org');
	});

	test('no name but an email or phone is still placed', () => {
		const result = withSignupRow((row) => (row[2] = null));
		expect(result.rows[0].name).toBeNull();
		expect(result.rows[0].email).toBe('avery@example.org');
		expect(result.problems).toEqual([]);
	});

	test('no name, email or phone is a no-name problem and is not placed', () => {
		const result = withSignupRow((row) => {
			row[2] = null;
			row[3] = null;
			row[4] = null;
		});
		expect(result.problems).toEqual([{ tab: 'Signups', row: 2, kind: 'no-name', column: 'Full Name' }]);
		expect(result.rows).toHaveLength(2);
		expect(result.rowsIn).toBe(3);
	});
});
