import { describe, expect, test } from 'vitest';
import { readWorkbook } from '../../src/lib/workbook/read';
import { locate, tabsToRead, type Cell, type Workbook } from '../../src/lib/workbook/shape';
import { parsePlaces } from '../../src/lib/workbook/tabs/places';
import {
	makeWorkbook,
	PLACES_HEADERS,
	withLeftoverRows,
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
	});

	test('(3) every place and event gets the same key and record either way, and so do shifts and bookings', () => {
		const old = read(makeWorkbook());
		const now = read(withPlaces());
		expect(now.places.map((p) => p.key)).toEqual([MARKET, 'place:sample library', 'place:test plaza']);
		expect(now.events.map((e) => e.key)).toContain(FAIR);
		expect(placesAndEvents(now)).toEqual(placesAndEvents(old));
		expect(now.shifts.map((s) => s.key)).toEqual(old.shifts.map((s) => s.key));
		expect(now.bookings.map((b) => b.key)).toEqual(old.bookings.map((b) => b.key));
		expect(now.priorities).toEqual(old.priorities);
	});

	test('keys match even when two places share a name: the second still gets #2', () => {
		const twice = (wb: Workbook, tab: string, row: Cell[]) => ({ ...wb, [tab]: [...wb[tab], row] });
		const oldBook = makeWorkbook();
		const locHeaders = oldBook['Locations'][0];
		const old = read(
			twice(oldBook, 'Locations', locHeaders.map((h) => (h === 'Location' ? 'Example Market' : h === 'Area' ? 'Second' : null)))
		);
		const now = read(withPlacesAdded([{ Name: 'Example Market', Type: 'Location', Area: 'Second' }]));
		expect(now.places.map((p) => p.key)).toEqual(old.places.map((p) => p.key));
		expect(now.places.at(-1)!.key).toBe(`${MARKET}#2`);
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

	test('a missing Places header stops the read and names Places', () => {
		expect(readWorkbook(withRenamedHeader(withPlaces(), 'Places', 'Status now (automatic)', 'Status now'))).toEqual({
			ok: false,
			missingHeader: { tab: 'Places', header: 'Status now (automatic)' }
		});
	});

	test('without Places, a missing Locations tab is still named', () => {
		expect(readWorkbook(withoutTab(makeWorkbook(), 'Locations'))).toEqual({ ok: false, missingTab: 'Locations' });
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

	test('an event takes its status from Status now (automatic), never the typed override alone', () => {
		let workbook = withPlacesCell(5, 'Status now (automatic)', 'Going');
		workbook = withPlacesCell(6, 'Status (type to override)', 'Going', workbook);
		const result = read(workbook);
		const fair = result.events.find((e) => e.key === FAIR)!;
		expect(fair).toMatchObject({ status: 'Going', bookable: true });
		const festival = result.events.find((e) => e.event === 'Sample Festival')!;
		expect(festival).toMatchObject({ status: 'Tentative', bookable: false });
	});

	test("a formula's error value in Status now is no status", () => {
		const result = read(withPlacesCell(5, 'Status now (automatic)', '#N/A'));
		expect(result.events.find((e) => e.key === FAIR)).toMatchObject({ status: null, bookable: false });
	});

	test('Confidential is TRUE or FALSE on events; blank on a location is fine', () => {
		const result = read(withPlaces());
		expect(result.events.map((e) => e.private)).toEqual([false, true, false]);
		expect(result.problems).toEqual([]);
	});

	test('a blank People wanted per shift on an event row means 2 spots', () => {
		let workbook = withPlacesAdded([
			{ Name: 'Quiet Fair', Type: 'Event', 'Date (events)': 45997, Hours: '1–2pm', Confidential: false }
		]);
		const shiftHeaders = workbook['Shifts'][0];
		const shiftRow = shiftHeaders.map((h) => ({ Date: 45997, Time: '1–2pm', Location: 'Quiet Fair' })[String(h)] ?? null);
		workbook = { ...workbook, Shifts: [...workbook['Shifts'], shiftRow] };
		const result = read(workbook);
		const quiet = result.events.find((e) => e.event === 'Quiet Fair')!;
		expect(quiet).toMatchObject({ key: 'event:2025-12-06:quiet fair', private: false });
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
});

function locatedPlaces(workbook: Workbook) {
	const located = locate(workbook);
	if (!located.ok || !located.columns.places) throw new Error('Places must locate');
	return located.columns.places;
}
