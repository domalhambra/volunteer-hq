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
import { NOT_READ, TABS, type Cell, type Workbook } from '../../src/lib/workbook/shape';
import {
	makeWorkbook,
	withExtraColumn,
	withLeftoverRows,
	withRenamedHeader,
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

const READ_TABS = Object.values(TABS).map((t) => t.name);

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
		expect(result.people).toHaveLength(5); // four on People, one new from the signups
		expect(result.places).toHaveLength(3);
		expect(result.events).toHaveLength(3);
		expect(result.shifts).toHaveLength(5);
		expect(result.bookings).toHaveLength(7);
		expect(result.availability).toHaveLength(3);
		expect(result.priorities).toHaveLength(3);
		expect(result.sheetRequests).toHaveLength(3);
		expect(result.handoffs).toHaveLength(3);
		expect(result.signupAnswers).toHaveLength(9);
		expect(result.counts['Shifts']).toEqual({ rowsIn: 7, placed: 7, problems: 0 });
		expect(result.counts['Priorities']).toEqual({ rowsIn: 3, placed: 3, problems: 0 });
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
			area: 'Market district',
			quadrant: 'NW',
			days: 'Thu, Fri',
			peopleWanted: 2,
			address: null
		});
		expect(result.shifts[0]).toEqual({
			key: MARKET_THU,
			sourceRow: 2,
			placeKey: MARKET,
			eventKey: null,
			date: '2025-12-04',
			start: '09:00',
			end: '12:00',
			spots: 2
		});
		expect(result.bookings[0]).toEqual({
			key: bookingKey(AVERY, MARKET_THU),
			sourceRow: 2,
			personKey: AVERY,
			shiftKey: MARKET_THU,
			state: 'confirmed',
			signatures: 12,
			withCirculator: null,
			inFieldHands: null,
			validated: null,
			retriever: null,
			deliverer: null,
			campaignContact: null,
			notes: null,
			wantsToPetitionNear: null
		});
		expect(result.availability[0]).toMatchObject({
			key: `availability:${AVERY}:2025-12-01`,
			personKey: AVERY,
			weekOf: '2025-12-01',
			thu: true
		});
		expect(result.priorities[0]).toMatchObject({
			key: 'priority:2025-12-01',
			sourceRow: 5,
			placeOrEvent1: 'Example Market',
			placeOrEvent1Key: MARKET,
			placeOrEvent2Key: FAIR,
			placeOrEvent3Key: 'place:test plaza',
			placeOrEvent4Key: null
		});
		expect(result.sheetRequests[0]).toMatchObject({
			key: `sheet:${AVERY}`,
			sourceRow: 18,
			personKey: AVERY,
			dateAsked: '2025-12-01',
			whoDelivers: 'Blake Sample',
			delivered: true
		});
		expect(result.sheetRequests.map((s) => s.key)).toEqual([`sheet:${AVERY}`, `sheet:${CASEY}`, `sheet:${BLAKE}`]);
		expect(result.handoffs[0]).toMatchObject({ key: 'handoff:2', personKey: AVERY, sheets: 10 });
		expect(result.signupAnswers[0]).toMatchObject({
			key: 'signup:Signups:2',
			tab: 'Signups',
			sourceRow: 2,
			personKey: AVERY,
			submittedOn: '2025-12-04',
			cameInBy: 'Web form'
		});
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
					Spots: '1 of 5',
					Volunteer: 'Avery Example'
				},
				{ Date: FRI, Time: '9am–12pm', Location: 'Example Market', Volunteer: 'Blake Sample' },
				{ Date: FRI, Time: '1–2pm', Location: 'Example Market', Spots: 4 },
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
			'2025-12-05 09:00': 5, // the Spots cell
			'2025-12-05 13:00': 4, // a number in the Spots cell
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
				Spots: '2 of 6',
				Volunteer: 'Blake Sample'
			}
		]);
		expect(read(workbook).shifts[0].spots).toBe(6);
	});

	test('a person on overlapping shifts is double-booked; Moved and Cancelled do not count', () => {
		const workbook = withAdded('Shifts', [
			{
				Date: THU,
				Time: '10–11am',
				Location: 'Sample Library',
				Volunteer: 'Avery Example',
				Status: 'Asked'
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
				Status: 'Asked'
			},
			{
				Date: THU,
				Time: '7:30–8:30pm',
				Location: 'Sample Library',
				Volunteer: 'Avery Example',
				Status: 'Confirmed'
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

	test('Asked, Tentative, Confirmed map to pencilled, booked, confirmed', () => {
		const result = read(makeWorkbook());
		const state = (row: number) => result.bookings.find((b) => b.sourceRow === row)?.state;
		expect(state(2)).toBe('confirmed');
		expect(state(3)).toBe('pencilled');
		expect(state(4)).toBe('booked');
		expect(state(5)).toBe('moved');
		expect(state(6)).toBe('cancelled');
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

	test('a signup row for a known email adds answers and no person', () => {
		const result = read(makeWorkbook());
		const avery = result.signupAnswers.filter((s) => s.personKey === AVERY);
		expect(avery.map((s) => s.tab)).toEqual([
			'Signups',
			'Phone & text signups',
			'Form responses (raw)'
		]);
		expect(avery[0].answers).toContainEqual({
			question: 'Can we text you about petitions?',
			answer: 'Yes'
		});
		expect(result.people.filter((p) => p.key === AVERY)).toHaveLength(1);
	});

	test('a signup row with an unknown email but a known phone matches by phone', () => {
		const workbook = withCell('Signups', 2, 'Email', 'avery.new@example.org');
		const result = read(workbook);
		expect(result.signupAnswers[0].personKey).toBe(AVERY);
		expect(result.people.filter((p) => p.isNew)).toHaveLength(1);
	});

	test('a signup row for an unknown email adds a person marked new', () => {
		const result = read(makeWorkbook());
		const erin = result.people.filter((p) => p.isNew);
		expect(erin).toEqual([
			expect.objectContaining({
				key: 'email:erin@example.org',
				sourceTab: 'Signups',
				sourceRow: 4,
				isNew: true,
				name: 'Erin Newcomer',
				email: 'erin@example.org',
				phone: '2025550105',
				status: null
			})
		]);
		const answers = result.signupAnswers.filter((s) => s.personKey === 'email:erin@example.org');
		expect(answers).toHaveLength(3);
	});

	test('a later signup row with the same new phone adds answers to that same new person', () => {
		const PHONE = 'Phone Number -- Only digits please';
		const workbook = withAdded('Signups', [
			{ 'Full Name': 'Erin N', Email: 'erin.other@example.org', [PHONE]: '(202) 555-0105' }
		]);
		const result = read(workbook);
		expect(result.people.filter((p) => p.isNew)).toHaveLength(1);
		expect(result.signupAnswers.find((s) => s.key === 'signup:Signups:5')?.personKey).toBe(
			'email:erin@example.org'
		);
	});

	test('an unknown person on Availability, Sheets or Sheet Handoffs is listed and not placed', () => {
		let workbook = withCell('Availability', 3, 'Name', 'Nobody Known');
		workbook = withCell('Sheets', 18, 'Circulator', 'Nobody Known', workbook);
		workbook = withCell('Sheet Handoffs', 4, 'Volunteer (sheet holder)', 'Nobody Known', workbook);
		workbook = withCell('Sheets', 19, 'Who delivers', 'Nobody Known', workbook);
		workbook = withCell('Sheet Handoffs', 2, 'Handed by or to', 'Nobody Known', workbook);
		const result = read(workbook);
		expect(result.problems).toEqual([
			{ tab: 'Availability', row: 3, kind: 'unknown-person', column: 'Name' },
			{ tab: 'Sheets', row: 18, kind: 'unknown-person', column: 'Circulator' },
			{ tab: 'Sheet Handoffs', row: 4, kind: 'unknown-person', column: 'Volunteer (sheet holder)' }
		]);
		expect(result.availability).toHaveLength(2);
		expect(result.sheetRequests).toHaveLength(2);
		expect(result.handoffs.map((h) => h.handedByOrTo)).toEqual(['Nobody Known', 'Blake Sample']);
		expectBalanced(result);
	});

	test('a circulator on two Sheets rows is listed once and placed only from the first row', () => {
		const result = read(withCell('Sheets', 19, 'Circulator', 'Avery Example'));
		expect(result.problems).toEqual([
			{ tab: 'Sheets', row: 19, kind: 'same-circulator-twice', column: 'Circulator' }
		]);
		const avery = result.sheetRequests.filter((r) => r.personKey === AVERY);
		expect(avery).toHaveLength(1);
		expect(avery[0].sourceRow).toBe(18);
		expect(result.sheetRequests).toHaveLength(2);
		expectBalanced(result);
	});

	test('a Priorities slot naming an unknown place is listed; the row is placed with the slots that matched', () => {
		const result = read(withCell('Priorities', 5, 'Place or event 2', 'Nowhere Park'));
		expect(result.problems).toEqual([
			{ tab: 'Priorities', row: 5, kind: 'unknown-place', column: 'Place or event 2' }
		]);
		expect(result.priorities[0]).toMatchObject({
			placeOrEvent1Key: MARKET,
			placeOrEvent2Key: null,
			placeOrEvent3Key: 'place:test plaza'
		});
		expect(result.counts['Priorities']).toEqual({ rowsIn: 3, placed: 3, problems: 0 });
	});

	test('two source rows with the same key: the second gets #2', () => {
		let workbook = withAdded('Locations', [{ Location: 'example market', Area: 'Second' }]);
		workbook = withAdded('Priorities', [{ 'Week of (Monday)': 45992 }], workbook);
		const result = read(workbook);
		expect(result.places.map((p) => p.key)).toEqual([
			MARKET,
			'place:sample library',
			'place:test plaza',
			`${MARKET}#2`
		]);
		expect(result.priorities.map((p) => p.key)).toContain('priority:2025-12-01#2');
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
		expect(result.originals.find((o) => o.tab === 'Priorities' && o.row === 5)).toMatchObject({
			targetTable: 'priorities',
			targetKey: 'priority:2025-12-01'
		});
		expect(
			result.originals.find((o) => o.tab === 'Form responses (raw)' && o.row === 4)
		).toMatchObject({
			targetTable: 'signupAnswers',
			targetKey: 'signup:Form responses (raw):4'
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
		workbook = withCell('Priorities', 6, 'Place or event 2', 'Nowhere Park', workbook);
		workbook = withCell('Events', 3, 'Date', 'next Friday', workbook);
		workbook = withCell('Sheets', 20, 'Circulator', 'Nobody Known', workbook);
		workbook = withCell('Sheet Handoffs', 3, 'Date', null, workbook);
		workbook = withAdded('Signups', [{ 'Came in by': 'Web form' }], workbook);
		const result = read(workbook);
		expectBalanced(result);
		expect(result.counts).toMatchObject({
			Shifts: { rowsIn: 8, placed: 5, problems: 3 },
			People: { rowsIn: 4, placed: 3, problems: 1 },
			Availability: { rowsIn: 3, placed: 2, problems: 1 },
			Priorities: { rowsIn: 3, placed: 3, problems: 0 },
			Events: { rowsIn: 3, placed: 2, problems: 1 },
			Sheets: { rowsIn: 3, placed: 2, problems: 1 },
			'Sheet Handoffs': { rowsIn: 3, placed: 2, problems: 1 },
			Signups: { rowsIn: 4, placed: 3, problems: 1 },
			Locations: { rowsIn: 3, placed: 3, problems: 0 }
		});
		// The double booking is listed and both rows are still placed.
		expect(problemsOf(result, 'double-booked').map((p) => p.row)).toEqual([2, 9]);
		// Devon's People row has no name, so Devon's Shifts row names an unknown person.
		expect(problemsOf(result, 'unknown-person')).toEqual([
			{ tab: 'Shifts', row: 3, column: 'Volunteer' },
			{ tab: 'Shifts', row: 6, column: 'Volunteer' },
			{ tab: 'Availability', row: 2, column: 'Name' },
			{ tab: 'Sheets', row: 20, column: 'Circulator' }
		]);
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
			Priorities: ['Week of (Monday)'],
			Sheets: ['Onboarded', 'Date to deliver', 'Estimate as of', 'Date to pick up'],
			'Sheet Handoffs': ['Date'],
			Signups: ['Timestamp'],
			'Phone & text signups': ['Date added'],
			'Form responses (raw)': ['Timestamp']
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
			...result.bookings.map((b) => b.key),
			...result.signupAnswers.map((s) => s.key)
		];
		expect(keysOf(read(makeWorkbook()))).toEqual(keysOf(read(makeWorkbook())));
	});

	test('a log tab titled "Sheet handoffs" reads the same as "Sheet Handoffs"', () => {
		const wb = makeWorkbook();
		const { 'Sheet Handoffs': log, ...rest } = wb;
		expect(readWorkbook({ ...rest, 'Sheet handoffs': log })).toEqual(readWorkbook(wb));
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

	test('a Priorities week that is not a Monday moves to its Monday and is listed', () => {
		const r = read(withOnly('Priorities', [{ 'Week of (Monday)': WED, 'Place or event 1': 'Example Market' }]));
		expect(r.priorities.map((p) => p.weekOf)).toEqual(['2025-12-01']);
		expect(problemsOf(r, 'week-not-monday')).toEqual([{ tab: 'Priorities', row: 5, column: 'Week of (Monday)' }]);
	});

	test('a second Priorities row for a week is listed when it has places, and a blank one is not', () => {
		const r = read(
			withOnly('Priorities', [
				{ 'Week of (Monday)': MON },
				{ 'Week of (Monday)': MON, 'Place or event 1': 'Example Market' },
				{ 'Week of (Monday)': MON, 'Place or event 1': 'Test Plaza' }
			])
		);
		// Row 5 is blank, row 6 is the one used, row 7 is the duplicate with places.
		expect(problemsOf(r, 'same-week-twice')).toEqual([{ tab: 'Priorities', row: 7, column: 'Week of (Monday)' }]);
	});

	test('a shift at an event on another day is listed as event-other-day, not unknown-place', () => {
		const r = read(withAdded('Shifts', [{ Date: THU, Time: '10am–12pm', Location: 'Example Street Fair', Volunteer: 'Avery Example', Status: 'Asked' }]));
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

