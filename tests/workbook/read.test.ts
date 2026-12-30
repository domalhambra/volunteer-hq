import { describe, expect, test } from 'vitest';
import { readWorkbook, type ReadResult } from '../../src/lib/workbook/read';
import {
	bookingKey,
	eventKey,
	norm,
	personKey,
	placeKey,
	shiftKey
} from '../../src/lib/workbook/keys';
import { NOT_READ, TABS, tabsToRead, type Cell, type Workbook } from '../../src/lib/workbook/shape';
import {
	makeWorkbook,
	withExtraColumn,
	withLeftoverRows,
	withoutColumns,
	withRenamedHeader,
	withRetiredTabs,
	withoutTab
} from '../fixtures/workbook';

// Fixture dates: Thursday 2025-12-04, Friday 2025-12-05, Saturday 2025-12-06.
const THU = 45995;
const FRI = 45996;
const SAT = 45997;

const AVERY = 'email:avery@example.org';
const BLAKE = 'email:blake@example.org';
const CASEY = 'email:casey@example.org';
const MARKET = 'place:example market';
const FAIR = 'event:2025-12-06:example street fair';
const MARKET_THU = `shift:${MARKET}:2025-12-04:09:00-12:00`;
const LIBRARY_THU = 'shift:place:sample library:2025-12-04:19:30-20:30';

const headerRowOf = (tab: string) =>
	Object.values(TABS).find((t) => t.name === tab)?.headerRow ?? 1;

/** A row for `tab`, built by the tab's own header row so extra columns line up. */
function rowFor(workbook: Workbook, tab: string, record: Record<string, Cell>): Cell[] {
	const headers = workbook[tab][headerRowOf(tab) - 1];
	return headers.map((h) => record[String(h)] ?? null);
}

/** A copy with rows appended to `tab`. */
function withAdded(tab: string, records: Record<string, Cell>[], base = makeWorkbook()) {
	return { ...base, [tab]: [...base[tab], ...records.map((r) => rowFor(base, tab, r))] };
}

/** A copy with one cell changed, by sheet row (1-based) and header text. */
function withCell(tab: string, row: number, header: string, value: Cell, base = makeWorkbook()) {
	const grid = base[tab].map((r) => r.slice());
	const col = grid[headerRowOf(tab) - 1].indexOf(header);
	// A header the fixture lacks would change nothing, and a test on it could never fail.
	if (col < 0) throw new Error(`No ${header} on ${tab}`);
	grid[row - 1][col] = value;
	return { ...base, [tab]: grid };
}

/** A copy whose `tab` holds only its header rows plus these records. */
function withOnly(tab: string, records: Record<string, Cell>[], base = makeWorkbook()) {
	const head = base[tab].slice(0, headerRowOf(tab));
	return { ...base, [tab]: [...head, ...records.map((r) => rowFor(base, tab, r))] };
}

function read(workbook: Workbook) {
	const result = readWorkbook(workbook);
	if (!result.ok) throw new Error('expected the workbook to read');
	return result;
}

type Ok = Extract<ReadResult, { ok: true }>;
const problemsOf = (result: Ok, kind: string) =>
	result.problems
		.filter((p) => p.kind === kind)
		.map(({ tab, row, column }) => ({ tab, row, column }));

// The made-up workbook has Locations and Events, so Places is not read.
const READ_TABS = tabsToRead(makeWorkbook()).map((key) => TABS[key].name);

function expectBalanced(result: Ok) {
	for (const tab of READ_TABS) {
		const c = result.counts[tab];
		expect(c, tab).toBeDefined();
		expect(c.rowsIn, tab).toBe(c.placed + c.problems);
	}
}

describe('keys', () => {
	test('norm trims, lowercases and makes inner spaces one', () => {
		expect(norm('  Avery   EXAMPLE ')).toBe('avery example');
	});

	test('a person is keyed by email, then phone digits, then name', () => {
		expect(personKey({ email: 'Avery@Example.org', phone: '2025550101', name: 'Avery' })).toBe(
			'email:avery@example.org'
		);
		expect(personKey({ email: null, phone: '202-555-0101', name: 'Avery' })).toBe(
			'phone:2025550101'
		);
		expect(personKey({ email: null, phone: null, name: ' Avery  Example ' })).toBe(
			'name:avery example'
		);
	});

	test('place, event, shift and booking keys', () => {
		expect(placeKey(' Example  Market ')).toBe('place:example market');
		expect(eventKey('2025-12-06', 'Example Street Fair')).toBe(FAIR);
		expect(shiftKey(MARKET, '2025-12-04', '09:00', '12:00')).toBe(MARKET_THU);
		expect(bookingKey(AVERY, MARKET_THU)).toBe(`booking:${AVERY}|${MARKET_THU}`);
	});
});

describe('readWorkbook', () => {
	test('the made-up workbook reads with no problems and balanced counts', () => {
		const result = read(makeWorkbook());
		expect(result.problems).toEqual([]);
		expectBalanced(result);
		expect(result.people).toHaveLength(4);
		expect(result.places).toHaveLength(3);
		expect(result.events).toHaveLength(3);
		expect(result.shifts).toHaveLength(5);
		expect(result.bookings).toHaveLength(7);
		expect(result.availability).toHaveLength(3);
		expect(result.sheetRequests).toHaveLength(4);
		expect(result.handoffs).toHaveLength(4); // three deliveries, one pickup
		expect(result.counts['Shifts']).toEqual({ rowsIn: 7, placed: 7, problems: 0 });
	});

	test('the result carries keyed, typed rows ready to store', () => {
		const result = read(makeWorkbook());
		expect(result.people[0]).toMatchObject({
			key: AVERY,
			sourceTab: 'People',
			sourceRow: 2,
			isNew: false,
			name: 'Avery Example',
			phone: '2025550101'
		});
		expect(result.places[0]).toEqual({
			key: MARKET,
			sourceRow: 2,
			name: 'Example Market',
			area: 'Ward 6',
			quadrant: 'NW',
			days: 'Thu, Fri',
			peopleWanted: 2,
			address: null,
			sendVolunteers: true,
			priority: false
		});
		expect(result.shifts[0]).toEqual({
			key: MARKET_THU,
			sourceRow: 2,
			placeKey: MARKET,
			eventKey: null,
			date: '2025-12-04',
			start: '09:00',
			end: '12:00',
			spots: 2,
			priority: false,
			openSheetIds: []
		});
		expect(result.bookings[0]).toMatchObject({
			key: bookingKey(AVERY, MARKET_THU),
			sourceRow: 2,
			personKey: AVERY,
			shiftKey: MARKET_THU,
			state: 'confirmed',
			withCirculator: null,
			notes: null,
			wantsBuddy: null,
			stackId: null,
			attendance: null
		});
		expect(result.availability[0]).toMatchObject({
			key: `availability:${AVERY}:2025-12-01`,
			personKey: AVERY,
			weekOf: '2025-12-01',
			thu: true
		});
		expect(result.sheetRequests[0]).toMatchObject({
			key: 'sheetlog:S0001',
			sourceRow: 2,
			personKey: AVERY,
			dateAsked: null,
			whoDelivers: 'Blake Sample',
			delivered: true
		});
		expect(result.sheetRequests.map((s) => s.key)).toEqual(['sheetlog:S0001', 'sheetlog:S0002', 'sheetlog:S0003', 'sheetlog:S0004']);
		expect(result.handoffs.map((h) => h.key)).toEqual(['sheetlog:S0001:out', 'sheetlog:S0001:back', 'sheetlog:S0002:out', 'sheetlog:S0003:out']);
		expect(result.handoffs[0]).toMatchObject({ personKey: AVERY, sheets: 4, date: '2025-12-04' });
	});

	test('Shifts names match People without case or spacing', () => {
		const result = read(withCell('Shifts', 2, 'Volunteer', ' avery  EXAMPLE '));
		expect(result.problems).toEqual([]);
		expect(result.bookings[0]).toMatchObject({ personKey: AVERY, shiftKey: MARKET_THU });
	});

	test('a volunteer name that matches two people is listed, not guessed', () => {
		const workbook = withAdded('People', [
			{ Name: 'avery   EXAMPLE', Email: 'avery.two@example.org' }
		]);
		const result = read(workbook);
		expect(problemsOf(result, 'same-name-twice')).toContainEqual({
			tab: 'Shifts',
			row: 2,
			column: 'Volunteer'
		});
		expect(result.bookings.some((b) => b.sourceRow === 2)).toBe(false);
		expect(result.people.filter((p) => norm(p.name ?? '') === 'avery example')).toHaveLength(2);
		expectBalanced(result);
	});

	test('an unknown volunteer and an unknown location are listed with tab and row', () => {
		let workbook = withCell('Shifts', 3, 'Volunteer', 'Nobody Known');
		workbook = withCell('Shifts', 5, 'Location', 'Nowhere Park', workbook);
		const result = read(workbook);
		expect(result.problems).toEqual([
			{ tab: 'Shifts', row: 2, kind: 'spots-mismatch', column: 'Spots' },
			{ tab: 'Shifts', row: 3, kind: 'unknown-person', column: 'Volunteer' },
			{ tab: 'Shifts', row: 5, kind: 'unknown-place', column: 'Location' }
		]);
		expect(result.bookings).toHaveLength(5);
		expect(result.counts['Shifts']).toEqual({ rowsIn: 7, placed: 5, problems: 2 });
	});

	test('a Shifts location matches an Events row by name and date, not by name alone', () => {
		const result = read(makeWorkbook());
		const fair = result.shifts.filter((s) => s.eventKey === FAIR);
		expect(fair).toHaveLength(2);
		expect(fair[0].placeKey).toBeNull();

		const moved = read(withCell('Shifts', 7, 'Date', FRI));
		expect(problemsOf(moved, 'event-other-day')).toEqual([
			{ tab: 'Shifts', row: 7, column: 'Location' }
		]);
	});

	test('a row with no volunteer is an open shift with no booking; it still needs a known place', () => {
		const workbook = withAdded('Shifts', [
			{ Date: SAT, Time: '9am–12pm', Location: 'Test Plaza' },
			{ Date: SAT, Time: '9am–12pm', Location: 'Nowhere Park' },
			{ Date: SAT, Time: '9am–12pm' }
		]);
		const result = read(workbook);
		const key = 'shift:place:test plaza:2025-12-06:09:00-12:00';
		expect(result.shifts.find((s) => s.key === key)).toMatchObject({ sourceRow: 9, spots: 3 });
		expect(result.bookings.some((b) => b.shiftKey === key)).toBe(false);
		expect(result.problems).toEqual([
			{ tab: 'Shifts', row: 10, kind: 'unknown-place', column: 'Location' },
			{ tab: 'Shifts', row: 11, kind: 'unknown-place', column: 'Location' }
		]);
		expect(result.originals.find((o) => o.tab === 'Shifts' && o.row === 9)).toMatchObject({
			targetTable: 'shifts',
			targetKey: key
		});
		expectBalanced(result);
	});

	test('three rows for one place, date and time make one shift with three bookings', () => {
		const workbook = withAdded('Shifts', [
			{ Date: THU, Time: '9am–12pm', Location: 'example  MARKET', Volunteer: 'Casey Placeholder' }
		]);
		const result = read(workbook);
		expect(result.shifts.filter((s) => s.key === MARKET_THU)).toHaveLength(1);
		expect(
			result.bookings.filter((b) => b.shiftKey === MARKET_THU).map((b) => b.personKey)
		).toEqual([AVERY, BLAKE, CASEY]);
	});

	test('spots fall back from the Spots cell to the place, then to 2', () => {
		const workbook = withOnly(
			'Shifts',
			[
				{
					Date: FRI,
					Time: '9am–12pm',
					Location: 'Example Market',
					Spots: '2 of 3',
					Volunteer: 'Avery Example'
				},
				{ Date: FRI, Time: '9am–12pm', Location: 'Example Market', Volunteer: 'Blake Sample' },
				{ Date: FRI, Time: '9am–12pm', Location: 'Example Market' },
				{ Date: FRI, Time: '1–2pm', Location: 'Example Market', Spots: 1 },
				{
					Date: FRI,
					Time: '3–4pm',
					Location: 'Example Market',
					Spots: 'open',
					Volunteer: 'Avery Example'
				},
				{ Date: FRI, Time: '11am–2pm', Location: 'Test Plaza', Volunteer: 'Casey Placeholder' },
				{ Date: FRI, Time: '5–6pm', Location: 'Quiet Corner', Volunteer: 'Devon Testwell' },
				{ Date: SAT, Time: '10am–1pm', Location: 'Example Street Fair', Volunteer: 'Blake Sample' }
			],
			withAdded('Locations', [{ Location: 'Quiet Corner', Area: 'Made up' }])
		);
		const result = read(workbook);
		expect(result.problems).toEqual([]);
		const spots = Object.fromEntries(result.shifts.map((s) => [`${s.date} ${s.start}`, s.spots]));
		expect(spots).toEqual({
			'2025-12-05 09:00': 3, // the Spots cell
			'2025-12-05 13:00': 1, // a number in the Spots cell
			'2025-12-05 15:00': 2, // unreadable Spots, place wants 2
			'2025-12-05 11:00': 3, // the place's People wanted per shift
			'2025-12-05 17:00': 2, // the place has no number: 2
			'2025-12-06 10:00': 2 // an event: 2
		});
	});

	test('a later row for the same shift gives the spots when the first has none', () => {
		const workbook = withOnly('Shifts', [
			{ Date: FRI, Time: '11am–2pm', Location: 'Test Plaza', Volunteer: 'Avery Example' },
			{
				Date: FRI,
				Time: '11am–2pm',
				Location: 'Test Plaza',
				Spots: '2 of 2',
				Volunteer: 'Blake Sample'
			}
		]);
		expect(read(workbook).shifts[0].spots).toBe(2);
	});

	test('S-6: pasted Spots ("9 of 9") larger than the shift\'s non-cancelled/non-moved rows uses row count and flags spots-mismatch', () => {
		const workbook = withOnly('Shifts', [
			{ Date: FRI, Time: '11am–2pm', Location: 'Test Plaza', Spots: '1 of 2', Volunteer: 'Avery Example', Status: 'Confirmed with sheets' },
			{ Date: FRI, Time: '11am–2pm', Location: 'Test Plaza', Spots: '9 of 9' },
			{ Date: FRI, Time: '11am–2pm', Location: 'Test Plaza', Spots: '0 of 0', Volunteer: 'Blake Sample', Status: 'Cancelled' },
			{ Date: FRI, Time: '11am–2pm', Location: 'Test Plaza', Spots: '0 of 0', Volunteer: 'Casey Placeholder', Status: 'Moved' }
		]);
		const result = read(workbook);
		expect(result.shifts[0].spots).toBe(2);
		expect(problemsOf(result, 'spots-mismatch')).toEqual([
			{ tab: 'Shifts', row: 3, column: 'Spots' }
		]);
		expectBalanced(result);
	});

	test('a person on overlapping shifts is double-booked; Moved and Cancelled do not count', () => {
		const workbook = withAdded('Shifts', [
			{
				Date: THU,
				Time: '10–11am',
				Location: 'Sample Library',
				Volunteer: 'Avery Example',
				Status: 'Tentative'
			},
			{
				Date: THU,
				Time: '11am–1pm',
				Location: 'Test Plaza',
				Volunteer: 'Avery Example',
				Status: 'Moved'
			},
			{
				Date: THU,
				Time: '9am–12pm',
				Location: 'Test Plaza',
				Volunteer: 'Avery Example',
				Status: 'Cancelled'
			},
			{
				Date: THU,
				Time: '12–1pm',
				Location: 'Sample Library',
				Volunteer: 'Avery Example',
				Status: 'Tentative'
			}
		]);
		const result = read(workbook);
		expect(problemsOf(result, 'double-booked')).toEqual([
			{ tab: 'Shifts', row: 2, column: 'Volunteer' },
			{ tab: 'Shifts', row: 9, column: 'Volunteer' }
		]);
		expect(result.bookings.filter((b) => b.personKey === AVERY)).toHaveLength(6);
		expect(result.counts['Shifts']).toEqual({ rowsIn: 11, placed: 11, problems: 0 });
	});

	test('a row on three overlapping shifts is listed once', () => {
		const workbook = withAdded('Shifts', [
			{ Date: THU, Time: '10–11am', Location: 'Sample Library', Volunteer: 'Avery Example' },
			{ Date: THU, Time: '11am–12pm', Location: 'Test Plaza', Volunteer: 'Avery Example' }
		]);
		const rows = problemsOf(read(workbook), 'double-booked').map((p) => p.row);
		expect(rows).toEqual([2, 9, 10]);
	});

	test('a shift over its spots is listed once', () => {
		const workbook = withAdded('Shifts', [
			{
				Date: THU,
				Time: '7:30–8:30pm',
				Location: 'Sample Library',
				Volunteer: 'Blake Sample',
				Status: 'Tentative'
			},
			{
				Date: THU,
				Time: '7:30–8:30pm',
				Location: 'Sample Library',
				Volunteer: 'Avery Example',
				Status: 'Confirmed with sheets'
			},
			{
				Date: THU,
				Time: '7:30–8:30pm',
				Location: 'Sample Library',
				Volunteer: 'Devon Testwell',
				Status: 'Moved'
			}
		]);
		const result = read(workbook);
		expect(problemsOf(result, 'over-spots')).toEqual([
			{ tab: 'Shifts', row: 4, column: 'Volunteer' }
		]);
		expect(result.bookings.filter((b) => b.shiftKey === LIBRARY_THU)).toHaveLength(4);
		expect(result.counts['Shifts'].problems).toBe(0);
	});

	test('a blank Status is pencilled; Tentative, Confirmed with sheets and Confirmed, sheets scheduled map to booked and confirmed', () => {
		const result = read(makeWorkbook());
		const state = (row: number) => result.bookings.find((b) => b.sourceRow === row)?.state;
		expect(state(2)).toBe('confirmed');
		expect(state(3)).toBe('pencilled');
		expect(state(4)).toBe('booked');
		expect(state(5)).toBe('moved');
		expect(state(6)).toBe('cancelled');
		const rescheduled = read(withCell('Shifts', 5, 'Status', 'Rescheduled'));
		expect(rescheduled.bookings.find((b) => b.sourceRow === 5)?.state).toBe('moved');
	});

	test('an event keeps its Status as typed: Going and Maybe are not lost', () => {
		const result = read(withCell('Events', 3, 'Status', '  Maybe ', withCell('Events', 2, 'Status', 'Going')));
		expect(result.events.map((e) => e.status)).toEqual(['Going', 'Maybe', 'Asked']);
	});

	test('a Confidential event is private; a Going event is bookable', () => {
		const result = read(withCell('Events', 2, 'Status', 'Going'));
		const fair = result.events.find((e) => e.key === FAIR);
		expect(fair).toMatchObject({ bookable: true, private: false, status: 'Going' });
		const festival = result.events.find((e) => e.event === 'Sample Festival');
		expect(festival).toMatchObject({ bookable: false, private: true });
	});

	test('an unknown person on Availability or the Sheet log is listed and not placed', () => {
		let workbook = withCell('Availability', 3, 'Name', 'Nobody Known');
		workbook = withCell('Sheet log', 4, 'Circulator', 'Nobody Known', workbook);
		workbook = withCell('Sheet log', 3, 'Who delivers', 'Nobody Known', workbook);
		const result = read(workbook);
		expect(result.problems).toEqual([
			{ tab: 'Availability', row: 3, kind: 'unknown-person', column: 'Name' },
			{ tab: 'Sheet log', row: 4, kind: 'unknown-person', column: 'Circulator' }
		]);
		expect(result.availability).toHaveLength(2);
		expect(result.sheetRequests.map((r) => r.key)).toEqual(['sheetlog:S0001', 'sheetlog:S0002', 'sheetlog:S0004']);
		// Who delivers stays as text and is not matched.
		expect(result.handoffs.find((h) => h.key === 'sheetlog:S0002:out')?.handedByOrTo).toBe('Nobody Known');
		expectBalanced(result);
	});

	test('two source rows with the same key: the second gets #2', () => {
		let workbook = withAdded('Locations', [{ Location: 'example market', Area: 'Second' }]);
		const result = read(workbook);
		expect(result.places.map((p) => p.key)).toEqual([
			MARKET,
			'place:sample library',
			'place:test plaza',
			`${MARKET}#2`
		]);
		// A Shifts row still matches the first place of that name.
		expect(result.shifts[0].placeKey).toBe(MARKET);
	});

	test('every row is in originals with its tab and row number', () => {
		const workbook = withCell('Shifts', 3, 'Volunteer', 'Nobody Known');
		const result = read(workbook);
		const expected = READ_TABS.reduce((sum, tab) => sum + result.counts[tab].rowsIn, 0);
		expect(result.originals).toHaveLength(expected);
		expect(result.originals.some((o) => (NOT_READ as readonly string[]).includes(o.tab))).toBe(
			false
		);
		expect(result.originals.find((o) => o.tab === 'Shifts' && o.row === 2)).toEqual({
			tab: 'Shifts',
			row: 2,
			cells: workbook['Shifts'][1],
			targetTable: 'bookings',
			targetKey: bookingKey(AVERY, MARKET_THU)
		});
		expect(result.originals.find((o) => o.tab === 'Shifts' && o.row === 3)).toMatchObject({
			targetTable: null,
			targetKey: null
		});
	});

	test('counts balance when rows have problems', () => {
		let workbook = withCell('Shifts', 3, 'Volunteer', 'Nobody Known');
		workbook = withCell('Shifts', 4, 'Date', 'Thursday', workbook);
		workbook = withAdded(
			'Shifts',
			[{ Date: THU, Time: '10–11am', Location: 'Sample Library', Volunteer: 'Avery Example' }],
			workbook
		);
		workbook = withCell('People', 5, 'Name', null, workbook);
		workbook = withCell('Availability', 2, 'Name', 'Nobody Known', workbook);
		workbook = withCell('Events', 3, 'Date', 'next Friday', workbook);
		workbook = withCell('Sheet log', 5, 'Circulator', 'Nobody Known', workbook);
		workbook = withCell('Sheet log', 3, 'ID', null, workbook);
		const result = read(workbook);
		expectBalanced(result);
		expect(result.counts).toMatchObject({
			Shifts: { rowsIn: 8, placed: 5, problems: 3 },
			People: { rowsIn: 4, placed: 3, problems: 1 },
			Availability: { rowsIn: 3, placed: 2, problems: 1 },
			Events: { rowsIn: 3, placed: 2, problems: 1 },
			// The row with no ID is listed and still placed; the unknown circulator is not placed.
			'Sheet log': { rowsIn: 4, placed: 3, problems: 1 },
			Locations: { rowsIn: 3, placed: 3, problems: 0 }
		});
		// The double booking is listed and both rows are still placed.
		expect(problemsOf(result, 'double-booked').map((p) => p.row)).toEqual([2, 9]);
		// Devon's People row has no name, so Devon's Shifts row names an unknown person.
		expect(problemsOf(result, 'unknown-person')).toEqual([
			{ tab: 'Shifts', row: 3, column: 'Volunteer' },
			{ tab: 'Shifts', row: 6, column: 'Volunteer' },
			{ tab: 'Availability', row: 2, column: 'Name' },
			{ tab: 'Sheet log', row: 5, column: 'Circulator' }
		]);
		expect(problemsOf(result, 'no-id')).toEqual([{ tab: 'Sheet log', row: 3, column: 'ID' }]);
	});

	test('Review Focus 3: rows with only checkboxes, computed values or unread columns are not counted or listed', () => {
		const plain = read(makeWorkbook());
		const leftover = read(withLeftoverRows());
		expect(leftover.problems).toEqual([]);
		expect(leftover.counts).toEqual(plain.counts);
		expect(leftover.originals).toEqual(plain.originals);
		expect(leftover.places.map((p) => p.key)).toEqual(plain.places.map((p) => p.key));
	});

	test('a Locations row with no name is no-name and is not a place', () => {
		const result = read(withAdded('Locations', [{ Area: 'Somewhere', 'People wanted per shift': 2 }]));
		expect(problemsOf(result, 'no-name')).toEqual([{ tab: 'Locations', row: 5, column: 'Location' }]);
		expect(result.places).toHaveLength(3);
		expect(result.places.map((p) => p.key)).not.toContain('place:');
		expect(result.counts['Locations']).toEqual({ rowsIn: 4, placed: 3, problems: 1 });
		expectBalanced(result);
	});

	describe('never throws on any value in a date column', () => {
		const DATE_COLUMNS: Record<string, string[]> = {
			People: ['Last contact'],
			Shifts: ['Date'],
			Events: ['Date'],
			Availability: ['Week of (Monday)', 'Asked on'],
			'Sheet log': ['Drop-off/pickup scheduled', 'Delivered on', 'Collection scheduled', 'Collected on']
		};
		const VALUES: Cell[] = [
			3000000,
			2025550123,
			-2025550123,
			2958466,
			2958465,
			1,
			0,
			-1,
			0.5,
			1e300,
			-1e300,
			Number.MAX_VALUE,
			Number.NaN,
			Number.POSITIVE_INFINITY,
			Number.NEGATIVE_INFINITY,
			true,
			false,
			'',
			'  ',
			'Thursday',
			'2025-12-04',
			null
		];
		for (const [tab, headers] of Object.entries(DATE_COLUMNS)) {
			for (const header of headers) {
				test(`${tab}, ${header}`, () => {
					for (const value of VALUES) {
						const row = headerRowOf(tab) + 1;
						const result = readWorkbook(withCell(tab, row, header, value));
						expect(result.ok, String(value)).toBe(true);
						if (result.ok) expectBalanced(result);
					}
				});
			}
		}
	});

	test('reading the same workbook twice gives the same keys', () => {
		const keysOf = (result: Ok) => [
			...result.people.map((p) => p.key),
			...result.shifts.map((s) => s.key),
			...result.bookings.map((b) => b.key)
		];
		expect(keysOf(read(makeWorkbook()))).toEqual(keysOf(read(makeWorkbook())));
	});

	test('a log tab titled "Sheet Log" reads the same as "Sheet log"', () => {
		const wb = makeWorkbook();
		const { 'Sheet log': log, ...rest } = wb;
		expect(readWorkbook({ ...rest, 'Sheet Log': log })).toEqual(readWorkbook(wb));
	});

	test('a missing tab returns ok: false and names it', () => {
		expect(readWorkbook(withoutTab(makeWorkbook(), 'Locations'))).toEqual({
			ok: false,
			missingTab: 'Locations'
		});
	});

	test('a missing header returns ok: false and names the tab and header', () => {
		const workbook = withRenamedHeader(makeWorkbook(), 'Shifts', 'Volunteer', 'Helper');
		expect(readWorkbook(workbook)).toEqual({
			ok: false,
			missingHeader: { tab: 'Shifts', header: 'Volunteer' }
		});
	});
});

// Found by the 2026-12-03 stress test on the rehearsal copy.
describe('stress test fixes', () => {
	const MON = 45992; // Monday 2025-12-01
	const WED = 45994; // Wednesday 2025-12-03

	test('an Availability week that is not a Monday moves to its Monday and is listed', () => {
		const r = read(withAdded('Availability', [{ Name: 'Casey Placeholder', 'Week of (Monday)': WED, Sat: true }]));
		const row = r.availability.find((a) => a.personKey === CASEY && a.sat === true && a.weekOf === '2025-12-01');
		expect(row).toBeDefined();
		const sheetRow = r.originals.filter((o) => o.tab === 'Availability').at(-1)!.row;
		expect(problemsOf(r, 'week-not-monday')).toEqual([{ tab: 'Availability', row: sheetRow, column: 'Week of (Monday)' }]);
		expectBalanced(r);
	});

	test('a shift at an event on another day is listed as event-other-day, not unknown-place', () => {
		const r = read(withAdded('Shifts', [{ Date: THU, Time: '10am–12pm', Location: 'Example Street Fair', Volunteer: 'Avery Example', Status: 'Tentative' }]));
		const row = r.originals.filter((o) => o.tab === 'Shifts').at(-1)!.row;
		expect(problemsOf(r, 'event-other-day')).toEqual([{ tab: 'Shifts', row, column: 'Location' }]);
		expect(problemsOf(r, 'unknown-place').filter((p) => p.row === row)).toEqual([]);
	});

	test('a Locations Address column is read when the workbook has one, and not required', () => {
		const withAddress = withExtraColumn(makeWorkbook(), 'Locations', 'Address', 5);
		const r = read(withCell('Locations', 2, 'Address', '100 Example St NW', withAddress));
		expect(r.places.find((p) => p.key === MARKET)?.address).toBe('100 Example St NW');
		expect(read(makeWorkbook()).places.find((p) => p.key === MARKET)?.address).toBeNull();
	});
});


describe('the Sheet log', () => {
	const NOV_20 = 45981; // Thursday 2025-11-20

	test('Delivery instructions is optional on the Sheet log (2026-12-09)', () => {
		const without = read(makeWorkbook());
		expect(without.problems).toEqual([]);
		const withIt = read(withExtraColumn(makeWorkbook(), 'Sheet log', 'Delivery instructions', 7));
		expect(withIt.problems).toEqual([]);
		expect(withIt.sheetRequests).toEqual(without.sheetRequests);
	});

	test('old Sheets and Sheet handoffs tabs, still in a workbook, are ignored', () => {
		const wb = makeWorkbook({ Sheets: [['Made-up old tab']], 'Sheet handoffs': [['Made-up old tab']] });
		const result = read(wb);
		const plain = read(makeWorkbook());
		expect(result.counts).toEqual(plain.counts);
		expect(result.originals.some((o) => o.tab === 'Sheets' || o.tab === 'Sheet handoffs')).toBe(false);
	});

	test('rows are keyed by their ID, so moving a row keeps its key', () => {
		const wb = makeWorkbook();
		const [head, ...rows] = wb['Sheet log'];
		const moved = read(makeWorkbook({ 'Sheet log': [head, ...rows.reverse()] }));
		const keyOf = (r: Ok, id: string) => r.sheetRequests.find((s) => s.key === `sheetlog:${id}`);
		expect(keyOf(moved, 'S0004')?.sourceRow).toBe(2);
		expect(keyOf(moved, 'S0004')?.personKey).toBe(BLAKE);
		expect(moved.sheetRequests.map((s) => s.key).sort()).toEqual(read(wb).sheetRequests.map((s) => s.key).sort());
		expect(moved.handoffs.map((h) => h.key).sort()).toEqual(read(wb).handoffs.map((h) => h.key).sort());
		expect(read(wb).originals.find((o) => o.tab === 'Sheet log' && o.row === 3)).toMatchObject({
			targetTable: 'sheetRequests',
			targetKey: 'sheetlog:S0002'
		});
	});

	test('two rows with one ID: the second gets #2 and both are placed', () => {
		const result = read(withCell('Sheet log', 3, 'ID', 'S0001'));
		expect(result.sheetRequests.map((s) => s.key)).toEqual(['sheetlog:S0001', 'sheetlog:S0001#2', 'sheetlog:S0003', 'sheetlog:S0004']);
		expect(result.handoffs.map((h) => h.key)).toContain('sheetlog:S0001#2:out');
	});

	test('a Sheet log row with only an ID is listed as open, not as a stack', () => {
		const plain = read(makeWorkbook());
		const result = read(withAdded('Sheet log', [{ ID: 'S0005', Status: 'Needs a sheet count' }, { ID: ' S0006 ' }]));
		expect(result.openSheetLogIds).toEqual([
			{ sheetId: 'S0005', row: 6 },
			{ sheetId: 'S0006', row: 7 }
		]);
		expect(result.sheetRequests).toEqual(plain.sheetRequests);
		expect(result.counts).toEqual(plain.counts);
		expect(result.problems).toEqual(plain.problems);
		expect(plain.openSheetLogIds).toEqual([]);
	});

	test('a Sheet log ID on two rows is same-id-twice and never restamped', () => {
		const result = read(withCell('Sheet log', 3, 'ID', 'S0001'));
		expect(problemsOf(result, 'same-id-twice')).toEqual([
			{ tab: 'Sheet log', row: 2, column: 'ID' },
			{ tab: 'Sheet log', row: 3, column: 'ID' }
		]);
		expect(result.restampIds.filter((r) => r.tab === 'Sheet log')).toEqual([]);
		expect(result.missingIds.filter((r) => r.tab === 'Sheet log')).toEqual([]);
	});

	test('a row with no ID is listed as a problem, not dropped: it is placed, keyed by its row', () => {
		const result = read(withCell('Sheet log', 4, 'ID', '  '));
		expect(problemsOf(result, 'no-id')).toEqual([{ tab: 'Sheet log', row: 4, column: 'ID' }]);
		expect(result.sheetRequests.map((s) => s.key)).toEqual(['sheetlog:S0001', 'sheetlog:S0002', 'sheetlog:row:4', 'sheetlog:S0004']);
		expect(result.sheetRequests[2]).toMatchObject({ personKey: CASEY, delivered: true, sheetsNeeded: 5 });
		expect(result.counts['Sheet log']).toEqual({ rowsIn: 4, placed: 4, problems: 0 });
		expectBalanced(result);
	});

	test('a request, an out stack, an overdue stack and a stack that is back each land as the screens read them', () => {
		const result = read(
			withOnly('Sheet log', [
				{ ID: 'S0010', Circulator: 'Blake Sample', Sheets: 8, 'Who delivers': 'Volunteer picks up', 'Drop-off/pickup scheduled': NOV_20 + 18 },
				{ ID: 'S0011', Circulator: 'Avery Example', Sheets: 6, 'Delivered on': THU, 'Who delivers': 'Blake Sample', 'Handoff location': 'Example Market', 'Reported on shifts': 20 },
				{ ID: 'S0012', Circulator: 'Casey Placeholder', Sheets: 5, 'Delivered on': NOV_20, 'Who delivers': 'Avery Example', 'Who collects': 'Blake Sample' },
				{ ID: 'S0013', Circulator: 'Avery Example', Sheets: 4, 'Delivered on': NOV_20, 'Collected on': SAT, 'Who collects': 'Volunteer drops off', 'Collect at': 'Test Plaza', 'Reported on shifts': 30, 'Signatures counted': 28, 'Signatures verified': 25 }
			])
		);
		expect(result.problems).toEqual([]);
		const req = (id: string) => result.sheetRequests.find((s) => s.key === `sheetlog:${id}`)!;
		const steps = (id: string) => result.handoffs.filter((h) => h.key.startsWith(`sheetlog:${id}:`));

		// A request: Sheets and no Delivered on. Waiting to go out; no date asked since People's Onboarded left (2026-12-08).
		expect(req('S0010')).toMatchObject({ personKey: BLAKE, delivered: false, sheetsNeeded: 8, whoDelivers: 'Volunteer picks up', dateAsked: null, nextPickup: null });
		expect(steps('S0010')).toEqual([]);

		// Out: one delivery; due back a week after Delivered on; Reported on shifts is its estimate.
		expect(req('S0011')).toMatchObject({ delivered: true, homeAddress: 'Example Market', nextPickup: '2025-12-11', signaturesOnHand: 20, estimateAsOf: null });
		expect(steps('S0011')).toEqual([
			expect.objectContaining({ key: 'sheetlog:S0011:out', date: '2025-12-04', whatHappened: 'Blank sheets delivered', handedByOrTo: 'Blake Sample', sheets: 6, signatures: null, where: 'Example Market' })
		]);

		// Overdue: out since November 20 with no Due back, so due November 27.
		expect(req('S0012')).toMatchObject({ delivered: true, nextPickup: '2025-11-27', whoPicksUp: 'Blake Sample' });
		expect(steps('S0012').map((h) => h.whatHappened)).toEqual(['Blank sheets delivered']);

		// Back: delivered, then dropped off; counted signatures are what came back; no due date or estimate left.
		expect(req('S0013')).toMatchObject({ delivered: true, nextPickup: null, signaturesOnHand: null, estimateAsOf: null });
		expect(steps('S0013')).toEqual([
			expect.objectContaining({ key: 'sheetlog:S0013:out', date: '2025-11-20', whatHappened: 'Blank sheets delivered', sheets: 4 }),
			expect.objectContaining({ key: 'sheetlog:S0013:back', date: '2025-12-06', whatHappened: 'Filled sheets dropped off', handedByOrTo: 'Volunteer drops off', sheets: 4, signatures: 28, where: 'Test Plaza' }),
			expect.objectContaining({ key: 'sheetlog:S0013:keeper', date: '2025-12-06', whatHappened: 'Turned in to campaign', handedByOrTo: null, signatures: 25 })
		]);
	});

	test('a pickup with no count carries no count, even when the old Signatures reported is still there', () => {
		const result = read(withOnly('Sheet log', [{ ID: 'S0020', Circulator: 'Avery Example', Sheets: 3, 'Delivered on': THU, 'Collected on': FRI, 'Who collects': 'Blake Sample', 'Signatures reported': 17 }], withExtraColumn(makeWorkbook(), 'Sheet log', 'Signatures reported', 99)));
		expect(result.handoffs.find((h) => h.key === 'sheetlog:S0020:back')).toMatchObject({ whatHappened: 'Filled sheets picked up', signatures: null });
	});

	test('SL-6: Sheet log Status and Reported on shifts broken to #REF! flags both columns instead of passing silently', () => {
		let wb = withRenamedHeader(makeWorkbook(), 'Sheet log', 'Status', '#REF! Array result was not expanded because it would overwrite data in B3.');
		wb = withRenamedHeader(wb, 'Sheet log', 'Reported on shifts', '#REF! Array result was not expanded because it would overwrite data in O2.');
		wb = withCell('Sheet log', 3, 'Circulator', 'Avery Example', wb);
		const logGrid = wb['Sheet log'].map((r) => r.slice());
		logGrid[2][1] = 'Verified';
		logGrid[1][12] = 999;
		wb = { ...wb, 'Sheet log': logGrid };
		const result = read(wb);
		expect(result.problems).toEqual([
			{ tab: 'Sheet log', row: 1, kind: 'formula-spill', column: 'Status' },
			{ tab: 'Sheet log', row: 1, kind: 'formula-spill', column: 'Reported on shifts' }
		]);
		expect(result.sheetRequests).toHaveLength(4);
		expect(result.sheetRequests[1].signaturesOnHand).toBeNull();
		expectBalanced(result);
	});

	test('SL-9: Sheet log full-year text dates keep delivered/nextPickup/handoff dates in readWorkbook while flagging date-as-text', () => {
		let wb = withCell('Sheet log', 5, 'Delivered on', '12/05/2026');
		wb = withCell('Sheet log', 5, 'Collection scheduled', '12/16/2026', wb);
		const result = read(wb);
		expect(result.problems).toEqual([
			{ tab: 'Sheet log', row: 5, kind: 'date-as-text', column: 'Delivered on' },
			{ tab: 'Sheet log', row: 5, kind: 'date-as-text', column: 'Collection scheduled' }
		]);
		expect(result.sheetRequests.find((s) => s.key === 'sheetlog:S0004')).toMatchObject({
			delivered: true,
			nextPickup: '2026-12-16'
		});
		expect(result.handoffs.find((h) => h.key === 'sheetlog:S0004:out')).toMatchObject({
			date: '2026-12-05'
		});
		expectBalanced(result);
	});
});

describe('retired Priorities and signup tabs', () => {
	const RETIRED = ['Priorities', 'Signups', 'Phone & text signups', 'Form responses (raw)'] as const;

	test('a workbook that still has the four retired tabs reads identically and ignores them', () => {
		const plain = read(makeWorkbook());
		const withOld = read(withRetiredTabs(makeWorkbook()));
		expect(withOld.problems).toEqual([]);
		expect(withOld.counts).toEqual(plain.counts);
		expect(withOld.people).toEqual(plain.people);
		expect(withOld.originals).toEqual(plain.originals);
		expect(withOld.originals.some((o) => (RETIRED as readonly string[]).includes(o.tab))).toBe(false);
	});
});

describe('the pipeline restructure (2026-12-08)', () => {
	test('a workbook without Availability reads, with no availability rows (P4-10)', () => {
		const wb = makeWorkbook();
		delete wb['Availability'];
		expect(tabsToRead(wb)).not.toContain('availability');
		const r = readWorkbook(wb);
		expect(r.ok).toBe(true);
		if (!r.ok) return;
		expect(r.availability).toEqual([]);
		expect(r.people.length).toBeGreaterThan(0);
	});

	test('DC resident "N, registered" is not a resident, with no problem', () => {
		const result = read(withCell('People', 2, 'DC resident', 'N, registered'));
		expect(result.people[0].dcResident).toBe(false);
		expect(result.problems.filter((p) => p.tab === 'People' && p.row === 2)).toEqual([]);
	});

	test('each sheet request has no date asked, even when People still has Onboarded', () => {
		let wb = withExtraColumn(makeWorkbook(), 'People', 'Onboarded', 99);
		wb = withCell('People', 2, 'Onboarded', THU, wb);
		const result = read(wb);
		expect(result.sheetRequests.length).toBeGreaterThan(0);
		for (const r of result.sheetRequests) expect(r.dateAsked).toBeNull();
	});

	test('a workbook that still has the columns phase 4 deleted reads the same, and they are not read (2026-12-08)', () => {
		const before = read(makeWorkbook());
		let wb = makeWorkbook();
		for (const h of ['Requested buddy', 'Onboarded']) wb = withExtraColumn(wb, 'People', h, 99);
		for (const h of ['Wants to petition near', 'Signatures', 'Campaign contact', 'Retriever', 'In field hands', 'Validated', 'Wants a buddy', 'Sheets plan', 'Return plan']) wb = withExtraColumn(wb, 'Shifts', h, 99);
		for (const h of ['Signatures reported', 'Reported on', 'Petition Keeper', 'Keeper received on']) wb = withExtraColumn(wb, 'Sheet log', h, 99);
		wb = withCell('People', 2, 'Requested buddy', 'Blake Sample', wb);
		for (const [h, v] of [['Wants to petition near', 'Test Plaza'], ['Signatures', 12], ['Campaign contact', 'Dana'], ['Retriever', 'Dana'], ['In field hands', 5], ['Validated', 4], ['Wants a buddy', 'Yes']] as [string, Cell][]) wb = withCell('Shifts', 2, h, v, wb);
		for (const [h, v] of [['Signatures reported', 9], ['Reported on', THU], ['Petition Keeper', 'Dana'], ['Keeper received on', FRI]] as [string, Cell][]) wb = withCell('Sheet log', 2, h, v, wb);
		const after = read(wb);
		expect(after.people).toEqual(before.people);
		expect(after.bookings).toEqual(before.bookings);
		expect(after.sheetRequests).toEqual(before.sheetRequests);
		expect(after.handoffs).toEqual(before.handoffs);
	});

	test('a Shifts row at Went is placed as confirmed with attendance came; No-show with no-show', () => {
		let wb = withCell('Shifts', 2, 'Status', 'Went');
		wb = withCell('Shifts', 4, 'Status', 'No-show', wb);
		const result = read(wb);
		expect(result.problems.filter((p) => p.kind === 'unknown-status')).toEqual([]);
		expect(result.bookings[0]).toMatchObject({ state: 'confirmed', attendance: 'came' });
		const casey = result.bookings.find((b) => b.sourceRow === 4)!;
		expect(casey).toMatchObject({ state: 'confirmed', attendance: 'no-show' });
	});

	test('Signatures reported is read onto the booking', () => {
		expect(read(withCell('Shifts', 2, 'Signatures reported', 9)).bookings[0].withCirculator).toBe(9);
	});

	test('Buddy and Stack ID are read onto the booking', () => {
		let wb = withExtraColumn(makeWorkbook(), 'Shifts', 'Buddy', 16);
		wb = withExtraColumn(wb, 'Shifts', 'Stack ID', 17);
		wb = withCell('Shifts', 2, 'Buddy', 'Wants Buddy', wb);
		wb = withCell('Shifts', 3, 'Buddy', 'Wants Buddy', wb);
		wb = withCell('Shifts', 2, 'Stack ID', 'S0002', wb);
		const result = read(wb);
		expect(result.bookings[0]).toMatchObject({ wantsBuddy: true, stackId: 'S0002' });
		expect(result.bookings[1]).toMatchObject({ wantsBuddy: true, stackId: null });
		expect(result.bookings[1]).not.toHaveProperty('buddyName');
		expect(result.bookings[2]).toMatchObject({ wantsBuddy: null });
		expect(problemsOf(result, 'unknown-stack')).toEqual([]);
	});

	test('an orphan Shifts Stack ID flags unknown-stack while keeping the shift placed (audit row 35)', () => {
		let wb = withExtraColumn(makeWorkbook(), 'Shifts', 'Stack ID', 17);
		wb = withCell('Shifts', 2, 'Stack ID', 'S9999', wb);
		wb = withCell('Shifts', 3, 'Stack ID', 'S0002', wb);
		const result = read(wb);
		expect(result.bookings.find((b) => b.sourceRow === 2)).toMatchObject({ stackId: 'S9999' });
		expect(result.bookings.find((b) => b.sourceRow === 3)).toMatchObject({ stackId: 'S0002' });
		expect(result.problems).toEqual([{ tab: 'Shifts', row: 2, kind: 'unknown-stack', column: 'Stack ID' }]);
		expectBalanced(result);
	});

	test('a Shifts Stack ID pointing to a pre-stamped blank Sheet log row flags unknown-stack, while a Sheet log row with an ID does not', () => {
		let wb = withExtraColumn(makeWorkbook(), 'Shifts', 'Stack ID', 17);
		wb = withAdded('Sheet log', [
			{ ID: 'S8888' },
			{ ID: 'S7777', Circulator: 'Nobody Known', Sheets: 2 }
		], wb);
		wb = withCell('Shifts', 2, 'Stack ID', 'S8888', wb);
		wb = withCell('Shifts', 3, 'Stack ID', 'S7777', wb);
		const result = read(wb);
		expect(problemsOf(result, 'unknown-stack')).toEqual([{ tab: 'Shifts', row: 2, column: 'Stack ID' }]);
		expect(result.bookings.find((b) => b.sourceRow === 2)).toMatchObject({ stackId: 'S8888' });
	});

	test('Buddy reads the button words: Wants Buddy wants one, No Buddy Wanted does not (Dom, 2026-12-09)', () => {
		let wb = withExtraColumn(makeWorkbook(), 'Shifts', 'Buddy', 16);
		wb = withCell('Shifts', 2, 'Buddy', 'Wants Buddy', wb);
		wb = withCell('Shifts', 3, 'Buddy', 'No Buddy Wanted', wb);
		const result = read(wb);
		expect(result.bookings[0]).toMatchObject({ wantsBuddy: true });
		expect(result.bookings[1]).toMatchObject({ wantsBuddy: false });
	});

	test('since the changeover cleanup (D9-36), an old Buddy word (Yes, "Wants one", No, a name) reads as not asked and is listed as unknown-buddy-word', () => {
		for (const word of ['Yes', 'Wants one', 'No', 'no', 'Casey Placeholder']) {
			let wb = withExtraColumn(makeWorkbook(), 'Shifts', 'Buddy', 16);
			wb = withCell('Shifts', 2, 'Buddy', word, wb);
			const result = read(wb);
			expect(result.bookings[0]).toMatchObject({ wantsBuddy: null });
			expect(result.problems).toEqual([{ tab: 'Shifts', row: 2, kind: 'unknown-buddy-word', column: 'Buddy' }]);
		}
	});

	test('a Sheet log without Reported on shifts reads, with no signatures on hand', () => {
		const result = read(withoutColumns(makeWorkbook(), 'Sheet log', ['Reported on shifts']));
		expect(result.sheetRequests.map((r) => r.key)).toEqual(['sheetlog:S0001', 'sheetlog:S0002', 'sheetlog:S0003', 'sheetlog:S0004']);
		expect(result.sheetRequests[1].signaturesOnHand).toBeNull();
	});

	test('Turned in to campaign is made once Signatures verified is filled, dated Picked up on', () => {
		let wb = makeWorkbook();
		expect(read(wb).handoffs.some((h) => h.whatHappened === 'Turned in to campaign')).toBe(false);
		wb = withCell('Sheet log', 2, 'Signatures verified', 29, wb);
		const keeper = read(wb).handoffs.find((h) => h.whatHappened === 'Turned in to campaign');
		expect(keeper).toMatchObject({ key: 'sheetlog:S0001:keeper', date: '2025-12-05', signatures: 29 });
	});
});

describe('People "Preferred areas to volunteer" (renamed 2026-12-09)', () => {
	test('the new header reads', () => {
		const r = read(makeWorkbook());
		expect(r.people[0].wantsToPetitionNear).toBe('Ward 2, Ward 6');
	});
});

describe('Shifts Priority column (2026-12-22)', () => {
	test('one ticked row of three makes the shift priority true', () => {
		let wb = withExtraColumn(makeWorkbook(), 'Shifts', 'Priority', 4);
		wb = withOnly(
			'Shifts',
			[
				{ Date: FRI, Time: '9am–12pm', Location: 'Example Market', Priority: false },
				{ Date: FRI, Time: '9am–12pm', Location: 'Example Market', Priority: true },
				{ Date: FRI, Time: '9am–12pm', Location: 'Example Market', Priority: false }
			],
			wb
		);
		const result = read(wb);
		expect(result.problems).toEqual([]);
		expect(result.shifts).toHaveLength(1);
		expect(result.shifts[0].priority).toBe(true);
	});

	test('the heading before it still reads, and Place is a priority beside it is left alone (2026-12-23)', () => {
		let wb = withExtraColumn(makeWorkbook(), 'Shifts', 'Prioritize just this shift', 4);
		wb = withExtraColumn(wb, 'Shifts', 'Place is a priority', 5);
		wb = withOnly(
			'Shifts',
			[
				{ Date: FRI, Time: '9am–12pm', Location: 'Example Market', 'Prioritize just this shift': true, 'Place is a priority': '' },
				{ Date: FRI, Time: '1–3pm', Location: 'Test Plaza', 'Prioritize just this shift': false, 'Place is a priority': '◆' }
			],
			wb
		);
		const result = read(wb);
		expect(result.problems).toEqual([]);
		expect(result.shifts.map((s) => s.priority)).toEqual([true, false]);
	});

	test.each(['Pinned Priority', 'Priority shift'])('%s reads, and Priority location beside it is left alone (2026-12-30)', (heading) => {
		let wb = withExtraColumn(makeWorkbook(), 'Shifts', heading, 4);
		wb = withExtraColumn(wb, 'Shifts', 'Priority location', 5);
		wb = withOnly(
			'Shifts',
			[
				{ Date: FRI, Time: '9am–12pm', Location: 'Example Market', [heading]: true, 'Priority location': '' },
				{ Date: FRI, Time: '1–3pm', Location: 'Test Plaza', [heading]: false, 'Priority location': '◆' }
			],
			wb
		);
		const result = read(wb);
		expect(result.problems).toEqual([]);
		expect(result.shifts.map((s) => s.priority)).toEqual([true, false]);
	});

	test('a tick only on a Cancelled row or only on a Rescheduled row gives priority false', () => {
		let wb = withExtraColumn(makeWorkbook(), 'Shifts', 'Priority', 4);
		wb = withOnly(
			'Shifts',
			[
				{ Date: FRI, Time: '9am–12pm', Location: 'Example Market', Priority: false },
				{ Date: FRI, Time: '9am–12pm', Location: 'Example Market', Volunteer: 'Avery Example', Status: 'Cancelled', Priority: true },
				{ Date: FRI, Time: '1–3pm', Location: 'Test Plaza', Priority: false },
				{ Date: FRI, Time: '1–3pm', Location: 'Test Plaza', Volunteer: 'Blake Sample', Status: 'Rescheduled', Priority: true }
			],
			wb
		);
		const result = read(wb);
		expect(result.problems).toEqual([]);
		expect(result.shifts).toHaveLength(2);
		for (const s of result.shifts) expect(s.priority).toBe(false);
	});

	test('no Priority column gives priority false and no problem', () => {
		const result = read(makeWorkbook());
		expect(result.problems).toEqual([]);
		for (const s of result.shifts) expect(s.priority).toBe(false);
	});

	test('a blank row with only a Priority checkbox is skipped and not counted', () => {
		let wb = withExtraColumn(makeWorkbook(), 'Shifts', 'Priority', 4);
		wb = withAdded('Shifts', [{ Priority: false }, { Priority: true }], wb);
		const result = read(wb);
		expect(result.problems).toEqual([]);
		expect(result.counts['Shifts']).toEqual({ rowsIn: 7, placed: 7, problems: 0 });
	});
});
