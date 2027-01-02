import { describe, expect, test } from 'vitest';
import { readWorkbook } from '../../src/lib/workbook/read';
import { locate, tabsToRead, type Cell, type Workbook } from '../../src/lib/workbook/shape';
import { parsePlaces } from '../../src/lib/workbook/tabs/places';
import {
	makeWorkbook,
	OLD_PLACES_HEADERS,
	PLACES_HEADERS,
	withLeftoverRows,
	withOldPlaces,
	withoutTab,
	withPlaces,
	withRenamedHeader
} from '../fixtures/workbook';

// Every name and address here is made up.
const MARKET = 'place:example market';
const FAIR = 'event:2025-12-06:example street fair';

function read(workbook: Workbook) {
	const result = readWorkbook(workbook);
	if (!result.ok) throw new Error('expected the workbook to read');
	return result;
}

/** A copy with one Places cell changed, by sheet row (1-based) and header text. */
function withPlacesCell(row: number, header: string, value: Cell, base = withPlaces()): Workbook {
	const grid = base['Places'].map((r) => r.slice());
	grid[row - 1][PLACES_HEADERS.indexOf(header)] = value;
	return { ...base, Places: grid };
}

/** A copy with rows appended to Places. */
function withPlacesAdded(records: Record<string, Cell>[], base = withPlaces()): Workbook {
	const added = records.map((r) => PLACES_HEADERS.map((h) => r[h] ?? null));
	return { ...base, Places: [...base['Places'], ...added] };
}

/** Everything about the places and events but where they sit in the sheet. */
const placesAndEvents = (result: ReturnType<typeof read>) => ({
	places: result.places.map(({ sourceRow: _s, ...rest }) => rest),
	events: result.events.map(({ sourceRow: _s, ...rest }) => rest)
});

describe('the Places tab', () => {
	test('(1) a workbook with Places and no Locations or Events tab reads', () => {
		const workbook = withPlaces();
		expect(workbook['Locations']).toBeUndefined();
		expect(workbook['Events']).toBeUndefined();
		const result = read(workbook);
		expect(result.places.map((p) => p.name)).toEqual(['Example Market', 'Sample Library', 'Test Plaza']);
		expect(result.events.map((e) => e.event)).toEqual(['Example Street Fair', 'Sample Festival', 'Test Concert']);
		expect(result.problems).toEqual(read(makeWorkbook()).problems);
		expect(result.counts['Places']).toEqual({ rowsIn: 6, placed: 6, problems: 0 });
		expect(result.counts['Locations']).toBeUndefined();
		expect(result.counts['Events']).toBeUndefined();
	});

	test('(2) a workbook with Locations and Events and no Places reads as before', () => {
		const workbook = makeWorkbook();
		expect(workbook['Places']).toBeUndefined();
		expect(tabsToRead(workbook)).not.toContain('places');
		const result = read(workbook);
		expect(result.places).toHaveLength(3);
		expect(result.events).toHaveLength(3);
		expect(result.counts['Places']).toBeUndefined();
		expect(result.counts['Locations']).toEqual({ rowsIn: 3, placed: 3, problems: 0 });
		expect(result.counts['Events']).toEqual({ rowsIn: 3, placed: 3, problems: 0 });
		// The old tabs have no Send volunteers: every location is offered, an event when its Status reads Going.
		expect(result.places.every((p) => p.sendVolunteers)).toBe(true);
		expect(result.events.map((e) => e.bookable)).toEqual([false, false, false]);
		expect(result.events.map((e) => e.private)).toEqual([false, true, false]);
	});

	test('(3) every place and event gets the same key and record either way, and so do shifts and bookings', () => {
		const old = read(makeWorkbook());
		const now = read(withPlaces());
		expect(now.places.map((p) => p.key)).toEqual([MARKET, 'place:sample library', 'place:test plaza']);
		expect(now.events.map((e) => e.key)).toContain(FAIR);
		// The columns both layouts still share read the same.
		const shared = (r: ReturnType<typeof read>) => ({
			places: r.places.map((p) => [p.key, p.name, p.area, p.quadrant, p.days, p.address, p.priority]),
			events: r.events.map((e) => [e.key, e.date, e.event, e.address, e.start, e.end, e.notes, e.priority])
		});
		expect(shared(now)).toEqual(shared(old));
		expect(now.shifts.map((s) => s.key)).toEqual(old.shifts.map((s) => s.key));
		expect(now.bookings.map((b) => b.key)).toEqual(old.bookings.map((b) => b.key));
	});

	test("today's layout, with every column that is coming out, reads exactly as the trimmed one", () => {
		const today = withOldPlaces();
		expect(today['Places'][0]).toContain('People wanted per shift');
		expect(today['Places'][0]).toContain('Status now (automatic)');
		const result = read(today);
		expect(placesAndEvents(result)).toEqual(placesAndEvents(read(withPlaces())));
		expect(result.shifts.map((s) => [s.key, s.spots])).toEqual(read(withPlaces()).shifts.map((s) => [s.key, s.spots]));
		expect(result.problems).toEqual([]);
	});

	test('a Location reads Send volunteers', () => {
		const result = read(withOldPlaces());
		expect(result.places.map((p) => [p.name, p.sendVolunteers])).toEqual([
			['Example Market', true],
			['Sample Library', true],
			['Test Plaza', false]
		]);
	});

	test('an Event is bookable when Send volunteers is ticked, whatever its old Status says', () => {
		let workbook = withOldPlaces();
		const at = (h: string) => OLD_PLACES_HEADERS.indexOf(h);
		const grid = workbook['Places'].map((r) => r.slice());
		grid[5][at('Status now (automatic)')] = 'Going';
		grid[5][at('Status (type to override)')] = 'Going';
		workbook = { ...workbook, Places: grid };
		const result = read(workbook);
		expect(result.events.map((e) => [e.event, e.bookable])).toEqual([
			['Example Street Fair', true],
			['Sample Festival', false],
			['Test Concert', false]
		]);
	});

	test('an Event read from Places is never private, even with Confidential ticked', () => {
		const result = read(withOldPlaces());
		expect(result.events.map((e) => e.private)).toEqual([false, false, false]);
		expect(result.problems).toEqual([]);
	});

	test('Locations still allows two rows with the same name (#2), while Places reads them as one place', () => {
		const twice = (wb: Workbook, tab: string, row: Cell[]) => ({ ...wb, [tab]: [...wb[tab], row] });
		const oldBook = makeWorkbook();
		const locHeaders = oldBook['Locations'][0];
		const old = read(
			twice(oldBook, 'Locations', locHeaders.map((h) => (h === 'Location' ? 'Example Market' : h === 'Area' ? 'Second' : null)))
		);
		expect(old.places.at(-1)!.key).toBe(`${MARKET}#2`);

		const now = read(withPlacesAdded([{ Name: 'Example Market', Type: 'Location', Area: 'Second', 'Days (locations)': 'Mon' }]));
		expect(now.places.map((p) => p.key)).toEqual([MARKET, 'place:sample library', 'place:test plaza']);
		expect(now.problems).toEqual([]);
		expect(now.counts['Places']).toEqual({ rowsIn: 7, placed: 7, problems: 0 });
		expect(now.originals.find((o) => o.tab === 'Places' && o.row === 8)).toMatchObject({ targetTable: 'places', targetKey: MARKET });
	});

	describe('the same warnings as Needs Attention', () => {
		const HEADERS = [...PLACES_HEADERS, 'Start time', 'End time'];
		const FRI = 45996; // Friday 2025-12-05
		const SAT = 45997; // Saturday 2025-12-06
		const SUN = 45998; // Sunday 2025-12-07
		const withRows = (records: Record<string, Cell>[], shifts: Record<string, Cell>[] = []) => {
			const base = withPlaces(undefined, HEADERS);
			const shiftHeaders = base['Shifts'][0];
			return {
				...base,
				Places: [...base['Places'], ...records.map((r) => HEADERS.map((h) => r[h] ?? null))],
				Shifts: [...base['Shifts'], ...shifts.map((r) => shiftHeaders.map((h) => r[String(h)] ?? null))]
			};
		};
		const slot = (days: string, start: string, end: string, more: Record<string, Cell> = {}) => ({
			Name: 'Mock Metro', Type: 'Location', 'Days (locations)': days, 'Start time': start, 'End time': end, 'Send volunteers': true, ...more
		});
		const event = (date: Cell, more: Record<string, Cell> = {}) => ({
			Name: 'Mock Parade', Type: 'Event', 'Date (events)': date, 'Start time': '10am', 'End time': '12pm', 'Send volunteers': true, ...more
		});
		const shift = (name: string, date: number) => ({ Date: date, Time: '10am–12pm', Location: name });
		const onPlaces = (r: ReturnType<typeof read>) => r.problems.filter((p) => p.tab === 'Places');
		const atShift = (r: ReturnType<typeof read>) => r.problems.filter((p) => p.tab === 'Shifts' && p.column === 'Location');

		test('a place with a row for each set of times is one place, with nothing listed', () => {
			const r = read(withRows([slot('Mon, Tue', '7am', '9am'), slot('Mon, Tue', '5pm', '6:30pm'), slot('Sat', '7am', '9am')]));
			expect(r.problems).toEqual([]);
			expect(r.places.filter((p) => p.name === 'Mock Metro')).toHaveLength(1);
		});

		test('an exact copy is listed on both rows, whatever the case or spacing, and is still one place', () => {
			const r = read(withRows([slot('Mon, Tue', '7am', '9am'), slot('Tue, Mon', '7am', '9am', { Name: ' mock  METRO ' })]));
			expect(onPlaces(r)).toEqual([
				{ tab: 'Places', row: 8, kind: 'same-name-twice', column: 'Name' },
				{ tab: 'Places', row: 9, kind: 'same-name-twice', column: 'Name' }
			]);
			expect(r.places.filter((p) => p.key === 'place:mock metro')).toHaveLength(1);
		});

		test('an event with several times on one day is one event, and on two days is two', () => {
			const r = read(withRows([event(SAT), event(SAT, { 'Start time': '1pm', 'End time': '3pm' }), event(SUN)], [shift('Mock Parade', SUN)]));
			expect(r.problems).toEqual([]);
			expect(r.events.map((e) => e.key).filter((k) => k.endsWith('mock parade'))).toEqual(['event:2025-12-06:mock parade', 'event:2025-12-07:mock parade']);
			expect(r.shifts.at(-1)!.eventKey).toBe('event:2025-12-07:mock parade');
		});

		test.each(['before', 'after'])('a one-off dated row %s a place\'s weekly rows belongs to the place', (where) => {
			const weekly = slot('Mon, Tue', '7am', '9am');
			const oneOff = event(FRI, { Name: 'Mock Metro' });
			const r = read(withRows(where === 'before' ? [oneOff, weekly] : [weekly, oneOff], [shift('Mock Metro', FRI)]));
			expect(r.problems).toEqual([]);
			expect(r.events.some((e) => e.event === 'Mock Metro')).toBe(false);
			expect(r.shifts.at(-1)!.placeKey).toBe('place:mock metro');
		});

		test('an event idea with no date is listed only once its send box is ticked, and is never an event', () => {
			const idea = read(withRows([event(null, { 'Send volunteers': false })]));
			expect(idea.problems).toEqual([]);
			expect(idea.events).toHaveLength(3);
			const ticked = read(withRows([event(null)]));
			expect(ticked.problems).toEqual([{ tab: 'Places', row: 8, kind: 'no-date', column: 'Date (events)' }]);
			expect(ticked.events).toHaveLength(3);
		});

		test('an event takes a shift on one of its Days, and lists one on any other day', () => {
			const weekly = event(SAT, { 'Days (locations)': 'Fri, Sat' });
			const r = read(withRows([weekly], [shift('Mock Parade', FRI)]));
			expect(r.problems).toEqual([]);
			expect(r.shifts.at(-1)).toMatchObject({ date: '2025-12-05', eventKey: 'event:2025-12-06:mock parade' });
			expect(atShift(read(withRows([weekly], [shift('Mock Parade', SUN)]))).map((p) => p.kind)).toEqual(['event-other-day']);
			expect(atShift(read(withRows([event(SAT)], [shift('Mock Parade', FRI)]))).map((p) => p.kind)).toEqual(['event-other-day']);
		});
	});

	test('PL-6: Places Hours broken to #REF! keeps reading, preserves Start/End events, and flags row 1 Hours as formula-spill', () => {
		const headers = [...PLACES_HEADERS, 'Start time', 'End time'];
		const base = withPlaces(undefined, headers);
		const grid = base['Places'].map((r) => r.slice());
		const hoursCol = headers.indexOf('Hours');
		const startCol = headers.indexOf('Start time');
		const endCol = headers.indexOf('End time');
		grid[0][hoursCol] = '#REF! Array result was not expanded because it would overwrite data in K2.';
		grid[1][hoursCol] = 'bad hours';
		grid[4][startCol] = '10:00 AM';
		grid[4][endCol] = '4:00 PM';
		const result = read({ ...base, Places: grid });
		expect(result.places).toHaveLength(3);
		expect(result.events).toHaveLength(3);
		expect(result.events[0]).toMatchObject({ event: 'Example Street Fair', start: '10:00', end: '16:00' });
		expect(result.events[1]).toMatchObject({ event: 'Sample Festival', start: null, end: null });
		expect(result.problems).toEqual([{ tab: 'Places', row: 1, kind: 'formula-spill', column: 'Hours' }]);
		expect(result.counts['Places']).toEqual({ rowsIn: 6, placed: 6, problems: 0 });
	});

	test('PL-9: trailing and leading spaces on Places Name match 12 Shifts rows cleanly', () => {
		let wb = withPlacesCell(2, 'Name', 'Example Market ');
		wb = withPlacesCell(3, 'Name', '  Sample Library ', wb);
		const shiftHeaders = wb['Shifts'][0];
		const extraShifts = Array.from({ length: 12 }, (_, i) => {
			const row: Record<string, Cell> = {
				Date: 45999 + i,
				Time: '10am–12pm',
				Location: i % 2 === 0 ? 'Example Market' : ' example market  ',
				Volunteer: 'Avery Example',
				Status: 'Confirmed with sheets'
			};
			return shiftHeaders.map((h) => row[String(h)] ?? null);
		});
		wb = { ...wb, Shifts: [...wb['Shifts'], ...extraShifts] };
		const result = read(wb);
		expect(result.problems.filter((p) => p.kind === 'unknown-place')).toEqual([]);
		expect(result.problems).toEqual([]);
		expect(result.counts['Shifts']).toEqual({ rowsIn: 19, placed: 19, problems: 0 });
		expect(result.bookings.filter((b) => b.shiftKey.includes(MARKET))).toHaveLength(14);
	});

	test('when the workbook has Places, Locations and Events are ignored, even if they are still there', () => {
		const both = { ...makeWorkbook(), Places: withPlaces()['Places'] };
		// A frozen old tab that drifts, or loses a header, changes nothing.
		const drifted = withRenamedHeader(both, 'Events', 'Event', 'Renamed');
		expect(tabsToRead(drifted)).not.toContain('locations');
		expect(tabsToRead(drifted)).not.toContain('events');
		const result = read(drifted);
		expect(placesAndEvents(result)).toEqual(placesAndEvents(read(withPlaces())));
		expect(result.originals.some((o) => o.tab === 'Locations' || o.tab === 'Events')).toBe(false);
		expect(Object.keys(result.counts)).not.toContain('Events');
	});

	test('a Places tab titled in other capitals is still Places', () => {
		const workbook = withPlaces();
		const { Places, ...rest } = workbook;
		const result = read({ ...rest, places: Places });
		expect(result.places).toHaveLength(3);
	});

	test('a workbook without Info is in Order (or its old names Ready for Shifts / Send volunteers) stops the read and names it', () => {
		expect(readWorkbook(withRenamedHeader(withPlaces(), 'Places', 'Send volunteers', 'Send'))).toEqual({
			ok: false,
			missingHeader: { tab: 'Places', header: 'Info is in Order' }
		});
		expect(readWorkbook(withRenamedHeader(withOldPlaces(), 'Places', 'Send volunteers', 'Send'))).toEqual({
			ok: false,
			missingHeader: { tab: 'Places', header: 'Info is in Order' }
		});
	});

	test('Places reads the switch under Info is in Order, Ready for Shifts, and Send volunteers (2026-12-20)', () => {
		const oldest = readWorkbook(withPlaces());
		const prev = readWorkbook(withRenamedHeader(withPlaces(), 'Places', 'Send volunteers', 'Ready for Shifts'));
		const current = readWorkbook(withRenamedHeader(withPlaces(), 'Places', 'Send volunteers', 'Info is in Order'));
		expect(oldest.ok).toBe(true);
		expect(prev).toEqual(oldest);
		expect(current).toEqual(oldest);
	});

	test('a missing Places header stops the read and names Places', () => {
		expect(readWorkbook(withRenamedHeader(withPlaces(), 'Places', 'Days (locations)', 'Days'))).toEqual({
			ok: false,
			missingHeader: { tab: 'Places', header: 'Days (locations)' }
		});
	});

	test('a row goes to its table by Type, and each row is recorded under Places', () => {
		const result = read(withPlaces());
		const places = result.originals.filter((o) => o.tab === 'Places');
		expect(places.map((o) => [o.row, o.targetTable])).toEqual([
			[2, 'places'],
			[3, 'places'],
			[4, 'places'],
			[5, 'events'],
			[6, 'events'],
			[7, 'events']
		]);
		expect(result.places[0].sourceRow).toBe(2);
		expect(result.events[0].sourceRow).toBe(5);
	});

	test('Send volunteers ticked: Test Plaza is an unticked location, Example Street Fair a ticked event', () => {
		const result = read(withPlaces());
		expect(result.places.map((p) => [p.name, p.sendVolunteers])).toEqual([
			['Example Market', true],
			['Sample Library', true],
			['Test Plaza', false]
		]);
		expect(result.events.map((e) => [e.event, e.bookable, e.private])).toEqual([
			['Example Street Fair', true, false],
			['Sample Festival', false, false],
			['Test Concert', false, false]
		]);
		expect(result.problems).toEqual([]);
	});

	test('a Status of Suggested is not offered, even with Send volunteers ticked', () => {
		const result = read(
			withPlacesAdded([
				{ Name: 'Idea Park', Type: 'Location', Status: 'Suggested', 'Send volunteers': true },
				{ Name: 'Checked Park', Type: 'Location', Status: 'Going', 'Send volunteers': true },
				{ Name: 'Idea Fair', Type: 'Event', Status: ' suggested ', 'Date (events)': 45997, 'Send volunteers': true }
			])
		);
		const sending = Object.fromEntries(result.places.map((p) => [p.name, p.sendVolunteers]));
		expect(sending['Idea Park']).toBe(false);
		expect(sending['Checked Park']).toBe(true);
		expect(result.events.find((e) => e.event === 'Idea Fair')?.bookable).toBe(false);
		expect(result.problems).toEqual([]);
	});

	test('a Status of Done is not offered either; Active and blank are', () => {
		const result = read(
			withPlacesAdded([
				{ Name: 'Closed Park', Type: 'Location', Status: 'Done', 'Send volunteers': true },
				{ Name: 'Open Park', Type: 'Location', Status: 'Active', 'Send volunteers': true },
				{ Name: 'Plain Park', Type: 'Location', 'Send volunteers': true },
				{ Name: 'Closed Fair', Type: 'Event', Status: ' done ', 'Date (events)': 45997, 'Send volunteers': true }
			])
		);
		const sending = Object.fromEntries(result.places.map((p) => [p.name, p.sendVolunteers]));
		expect(sending['Closed Park']).toBe(false);
		expect(sending['Open Park']).toBe(true);
		expect(sending['Plain Park']).toBe(true);
		expect(result.events.find((e) => e.event === 'Closed Fair')?.bookable).toBe(false);
		expect(result.problems).toEqual([]);
	});

	test('a Places tab without a Status column still reads', () => {
		const headers = PLACES_HEADERS.filter((h) => h !== 'Status');
		const result = read(withPlaces(undefined, headers));
		expect(result.places.map((p) => [p.name, p.sendVolunteers])).toEqual([
			['Example Market', true],
			['Sample Library', true],
			['Test Plaza', false]
		]);
	});

	test('an event takes its time from Start time and End time when both are filled, else from Hours (2026-12-09)', () => {
		const headers = [...PLACES_HEADERS, 'Start time', 'End time'];
		const base = withPlaces(undefined, headers);
		const row = (r: Record<string, Cell>) => headers.map((h) => r[h] ?? null);
		const wb = {
			...base,
			Places: [
				...base['Places'],
				row({ Name: 'Clock Fair', Type: 'Event', 'Date (events)': 45997, Hours: '1–2pm', 'Start time': 10 / 24, 'End time': 13.5 / 24, 'Send volunteers': true }),
				row({ Name: 'Typed Fair', Type: 'Event', 'Date (events)': 45997, Hours: '1–2pm', 'Start time': '9am', 'End time': '11am', 'Send volunteers': true }),
				row({ Name: 'Half Fair', Type: 'Event', 'Date (events)': 45997, Hours: '1–2pm', 'Start time': '9am', 'Send volunteers': true })
			]
		};
		const result = read(wb);
		const at = (name: string) => result.events.find((e) => e.event === name)!;
		expect(at('Clock Fair')).toMatchObject({ start: '10:00', end: '13:30' });
		expect(at('Typed Fair')).toMatchObject({ start: '09:00', end: '11:00' });
		// Only one of the two: Hours.
		expect(at('Half Fair')).toMatchObject({ start: '13:00', end: '14:00' });
		expect(result.problems.filter((p) => p.tab === 'Places')).toEqual([]);
	});

	test('an event keeps its Area, so volunteers can find it by ward (2026-12-30)', () => {
		const result = read(
			withPlacesAdded([
				{ Name: 'Ward Fair', Type: 'Event', Area: 'Ward 2', 'Date (events)': 45997, Hours: '1–2pm', 'Send volunteers': true },
				{ Name: 'No Ward Fair', Type: 'Event', 'Date (events)': 45997, Hours: '1–2pm', 'Send volunteers': true }
			])
		);
		expect(result.events.filter((e) => e.event?.endsWith('Ward Fair')).map((e) => [e.event, e.area])).toEqual([
			['Ward Fair', 'Ward 2'],
			['No Ward Fair', null]
		]);
	});

	test('an event shift with no Spots on Shifts means 2 spots', () => {
		let workbook = withPlacesAdded([
			{ Name: 'Quiet Fair', Type: 'Event', 'Date (events)': 45997, Hours: '1–2pm', 'Send volunteers': true }
		]);
		const shiftHeaders = workbook['Shifts'][0];
		const shiftRow = shiftHeaders.map((h) => ({ Date: 45997, Time: '1–2pm', Location: 'Quiet Fair' })[String(h)] ?? null);
		workbook = { ...workbook, Shifts: [...workbook['Shifts'], shiftRow] };
		const result = read(workbook);
		const quiet = result.events.find((e) => e.event === 'Quiet Fair')!;
		expect(quiet).toMatchObject({ key: 'event:2025-12-06:quiet fair', private: false, bookable: true });
		expect(result.shifts.find((s) => s.eventKey === quiet.key)).toMatchObject({ spots: 2 });
	});

	test('a Type that is neither Location nor Event is listed and not placed', () => {
		const result = read(withPlacesAdded([{ Name: 'Somewhere', Type: 'Rally' }, { Name: 'Nowhere' }]));
		expect(result.problems.filter((p) => p.tab === 'Places')).toEqual([
			{ tab: 'Places', row: 8, kind: 'unknown-type', column: 'Type' },
			{ tab: 'Places', row: 9, kind: 'unknown-type', column: 'Type' }
		]);
		expect(result.counts['Places']).toEqual({ rowsIn: 8, placed: 6, problems: 2 });
	});

	test('Type is read in any capitals', () => {
		const result = read(withPlacesAdded([{ Name: 'Quiet Corner', Type: ' location ' }]));
		expect(result.places.at(-1)).toMatchObject({ key: 'place:quiet corner' });
	});

	test('a Location with no name is no-name; an Event with a text date is date-as-text', () => {
		const result = read(
			withPlacesAdded([
				{ Type: 'Location', Area: 'Somewhere' },
				{ Name: 'Wordy Fair', Type: 'Event', 'Date (events)': 'next Friday' }
			])
		);
		expect(result.problems).toEqual([
			{ tab: 'Places', row: 8, kind: 'no-name', column: 'Name' },
			{ tab: 'Places', row: 9, kind: 'date-as-text', column: 'Date (events)' }
		]);
	});

	test('an Event with an unambiguous text date (12/17/2026) logs date-as-text yet keeps the event placed (Row 4)', () => {
		const result = read(
			withPlacesAdded([
				{ Name: 'Text Date Fair', Type: 'Event', 'Date (events)': '12/17/2026', Hours: '10am–12pm', 'Send volunteers': true }
			])
		);
		expect(result.problems).toEqual([
			{ tab: 'Places', row: 8, kind: 'date-as-text', column: 'Date (events)' }
		]);
		expect(result.events.find((e) => e.event === 'Text Date Fair')).toMatchObject({ date: '2026-12-17', bookable: true });
	});

	test('a row with only automatic values or checkboxes is blank', () => {
		const workbook = withLeftoverRows(withPlaces());
		expect(workbook['Places']).toHaveLength(9);
		const result = parsePlaces(workbook['Places'], locatedPlaces(workbook));
		expect(result.rowsIn).toBe(6);
		expect(result.problems).toEqual([]);
		const read6 = read(workbook);
		expect(read6.places).toHaveLength(3);
		expect(read6.events).toHaveLength(3);
		expect(read6.problems).toEqual([]);
	});

	test('Places Priority column sets priority=true for TRUE and false for FALSE, blank or missing column', () => {
		const withTicks = withPlacesCell(2, 'Priority', true);
		const withFalse = withPlacesCell(3, 'Priority', false, withTicks);
		const withEventTick = withPlacesCell(5, 'Priority', true, withFalse);
		const parsed = read(withEventTick);
		expect(parsed.places.map((p) => [p.name, p.priority])).toEqual([
			['Example Market', true],
			['Sample Library', false],
			['Test Plaza', false]
		]);
		expect(parsed.events.map((e) => [e.event, e.priority])).toEqual([
			['Example Street Fair', true],
			['Sample Festival', false],
			['Test Concert', false]
		]);
		const noPriorityCol = withRenamedHeader(withPlaces(), 'Places', 'Priority', 'Ignored');
		const withoutCol = read(noPriorityCol);
		expect(withoutCol.places.every((p) => p.priority === false)).toBe(true);
		expect(withoutCol.events.every((e) => e.priority === false)).toBe(true);
	});

	test('ignores the optional Shifts displayed through column on Places without problems', () => {
		const base = withPlaces();
		const grid = base['Places'].map((row, i) => [
			...row,
			i === 0 ? 'Shifts displayed through' : i === 1 ? 'Sun, Jan 3' : i === 4 ? 'Sat, Dec 6' : ''
		]);
		const parsed = read({ ...base, Places: grid });
		expect(placesAndEvents(parsed)).toEqual(placesAndEvents(read(base)));
		expect(parsed.problems).toEqual([]);
	});
});

function locatedPlaces(workbook: Workbook) {
	const located = locate(workbook);
	if (!located.ok || !located.columns.places) throw new Error('Places must locate');
	return located.columns.places;
}

describe('the spot builder’s columns on empty rows', () => {
	test('a number or an unticked box filled down an empty row is not a location to fix', () => {
		const base = withPlaces();
		const wide = base['Places'].map((r, i) => [...r, i === 0 ? 'Spots per shift' : 2, i === 0 ? 'Display Shifts (in Shifts tab)' : false]);
		const empty: Cell[] = [...PLACES_HEADERS.map(() => null), 2, false];
		const before = read({ ...base, Places: wide });
		const after = read({ ...base, Places: [...wide, empty, empty] });
		expect(after.problems).toEqual(before.problems);
		expect(placesAndEvents(after)).toEqual(placesAndEvents(before));
	});
});
