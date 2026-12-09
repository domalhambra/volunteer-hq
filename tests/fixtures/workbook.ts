// Made-up workbook. Every name, phone, email and address here is fake.
// Tabs and headers match the real workbook's shape, including columns the app does not read.
import { TABS, type Cell, type Grid, type Workbook } from '../../src/lib/workbook/shape';

const PHONE = 'Phone Number -- Only digits please';
const QUESTION = 'What shifts can you sign up for?';

// Dates are spreadsheet serial numbers (days since 1899-12-30). 45995 is 2025-12-04.
const THU = 45995;
const FRI = 45996;
const SAT = 45997;
const MON = 45992;
const NEXT_MON = 45999;

/** Builds a row by header text, so a fixture row cannot drift out of its columns. */
function rows(headers: readonly string[], data: Record<string, Cell | undefined>[]): Grid {
	return data.map((record) => headers.map((header) => record[header] ?? null));
}

/**
 * The live layout before the pipeline restructure (2026-12-08): old header
 * names and every column phase 4 deletes. The app reads it as well as the new
 * one (`NEW_HEADERS`).
 */
export const OLD_PEOPLE_HEADERS = [
	'Name',
	'Best phone',
	'Email',
	'Status',
	'Last contact',
	'Next step',
	"Ankit's category",
	'Volunteer prospect',
	'Wants to petition near',
	'Home quadrant',
	'Home address',
	'ZIP',
	'DC resident',
	'Notes',
	'Ward',
	'List year',
	'VAN ID',
	'Unit',
	'Drop-off instructions',
	'Usual days',
	'Usual times',
	'Onboarded',
	'Collect next'
] as const;
export const OLD_SHIFTS_HEADERS = [
	'Date',
	'Time',
	'Location',
	'Spots',
	'Volunteer',
	'Status',
	'Wants to petition near',
	'Confirmed',
	'Signatures',
	'Notes',
	'Campaign contact',
	'Retriever',
	'Deliverer',
	'With circulator',
	'In field hands',
	'Validated'
] as const;
export const OLD_SHEET_LOG_HEADERS = [
	'ID',
	'Circulator',
	'Sheets',
	'Plan to deliver',
	'Delivered on',
	'Who delivers',
	'Deliver to',
	'Due back',
	'Picked up on',
	'Who picks up',
	'Pick up at',
	'Signatures reported',
	'Reported on',
	'Signatures counted',
	'Petition Keeper',
	'Keeper received on',
	'Signatures verified',
	'Notes'
] as const;

/** The same tabs after phase 4 (plan section 9), as far as the app reads them. */
export const NEW_HEADERS = {
	People: [...TABS.people.headers],
	Shifts: [...TABS.shifts.headers, 'Day-before call', 'Caller', 'ID', 'Buddy', 'Stack ID'],
	'Sheet log': ['ID', 'Status', ...TABS.sheetLog.headers.slice(1), 'Reported on shifts']
};

const peopleHeaders: string[] = [...OLD_PEOPLE_HEADERS];
const people = [
	{
		Name: 'Avery Example',
		'Best phone': '202-555-0101',
		Email: 'avery@example.org',
		Status: 'Active',
		'Last contact': MON,
		'Next step': 'Ask for Thursday',
		"Ankit's category": 'A',
		'Volunteer prospect': true,
		'Wants to petition near': 'Example Market',
		'Home quadrant': 'NW',
		'Home address': '100 Example St NW',
		ZIP: '20001',
		'DC resident': true,
		Notes: 'Made up',
		Ward: 1,
		'List year': 2025,
		'VAN ID': 'X-0001',
		Unit: '2B',
		'Drop-off instructions': 'Leave with front desk',
		'Usual days': 'Thu, Fri',
		'Usual times': 'Mornings',
		Onboarded: MON,
		'Collect next': 'Weekend mornings'
	},
	{
		Name: 'Blake Sample',
		'Best phone': '202-555-0102',
		Email: 'blake@example.org',
		Status: 'Active',
		'Last contact': MON,
		'Next step': 'Confirm Saturday',
		"Ankit's category": 'B',
		'Volunteer prospect': false,
		'Wants to petition near': 'Sample Library',
		'Home quadrant': 'SE',
		'Home address': '200 Example St SE',
		ZIP: '20003',
		'DC resident': true,
		Ward: 6,
		'List year': 2025,
		'VAN ID': 'X-0002',
		'Usual days': 'Sat',
		'Usual times': 'Afternoons',
		Onboarded: FRI
	},
	{
		Name: 'Casey Placeholder',
		'Best phone': '202-555-0103',
		Email: 'casey@example.org',
		Status: 'New',
		'Wants to petition near': 'Test Plaza',
		'Home quadrant': 'NE',
		'Home address': '300 Example St NE',
		ZIP: '20002',
		'DC resident': false,
		Ward: 5,
		'List year': 2025,
		'VAN ID': 'X-0003',
		'Usual days': 'Fri',
		'Usual times': 'Evenings',
		Onboarded: THU,
		'Collect next': 'Friday evenings'
	},
	{
		Name: 'Devon Testwell',
		'Best phone': '202-555-0104',
		Email: 'devon@example.org',
		Status: 'Paused',
		'Home quadrant': 'SW',
		'Home address': '400 Example St SW',
		ZIP: '20024',
		'DC resident': true,
		Ward: 6
	}
];

const shiftHeaders = OLD_SHIFTS_HEADERS;
const shifts = [
	{ Date: THU, Time: '9am–12pm', Location: 'Example Market', Spots: '1 of 2', Volunteer: 'Avery Example', Status: 'Confirmed', Confirmed: true, Signatures: 12 },
	{ Date: THU, Time: '9am–12pm', Location: 'Example Market', Spots: '1 of 2', Volunteer: 'Blake Sample', Status: 'Asked', Confirmed: false },
	{ Date: THU, Time: '7:30–8:30pm', Location: 'Sample Library', Spots: '1 of 1', Volunteer: 'Casey Placeholder', Status: 'Tentative', Confirmed: false },
	{ Date: FRI, Time: '11am–2pm', Location: 'Test Plaza', Spots: '1 of 3', Volunteer: 'Avery Example', Status: 'Moved', Confirmed: false, Notes: 'Moved from Thursday' },
	{ Date: SAT, Time: '7–8pm', Location: 'Example Street Fair', Spots: '1 of 2', Volunteer: 'Devon Testwell', Status: 'Cancelled', Confirmed: false },
	{ Date: SAT, Time: '10am–1pm', Location: 'Example Street Fair', Spots: '1 of 2', Volunteer: 'Blake Sample', Status: 'Confirmed', Confirmed: true, Signatures: 8 },
	{ Date: SAT, Time: '10am–1pm', Location: 'Example Street Fair', Spots: '2 of 2', Volunteer: 'Casey Placeholder', Status: 'Asked', Confirmed: false }
];

const locationHeaders = [...TABS.locations.headers, '', 'Sign-up form settings', 'Change the yellow cells'];
const locations = [
	{ Location: 'Example Market', Area: 'Market district', Quadrant: 'NW', Days: 'Thu, Fri', 'People wanted per shift': 2 },
	{ Location: 'Sample Library', Area: 'Library row', Quadrant: 'SE', Days: 'Thu, Sat', 'People wanted per shift': 1 },
	{ Location: 'Test Plaza', Area: 'Plaza', Quadrant: 'NE', Days: 'Fri', 'People wanted per shift': 3 }
];

const eventHeaders = [...TABS.events.headers, 'Place list for Shifts (automatic)'];
const events = [
	{ Date: SAT, Event: 'Example Street Fair', Address: '500 Example Ave NW', Hours: '10am–4pm', 'Est. crowd': 2000, 'Est. DC residents': 1200, "Who's going (lead)": 'Blake Sample', Status: 'Confirmed', Notes: 'Made up', Confidential: false },
	{ Date: NEXT_MON + 4, Event: 'Sample Festival', Address: '600 Example Ave SE', Hours: '12–6pm', 'Est. crowd': 500, 'Est. DC residents': 300, Status: 'Tentative', Confidential: true },
	{ Date: NEXT_MON + 5, Event: 'Test Concert', Address: '700 Example Ave NE', Hours: '5–9pm', 'Est. crowd': 800, 'Est. DC residents': 400, Status: 'Asked', Confidential: false }
];

const availability = [
	{ Name: 'Avery Example', 'Week of (Monday)': MON, Mon: false, Tue: false, Wed: false, Thu: true, Fri: true, Sat: false, Sun: false, 'Times they can do': 'Mornings', "Areas they'd go to": 'NW', 'Asked on': MON, 'Placed that week': 2, Notes: 'Made up' },
	{ Name: 'Blake Sample', 'Week of (Monday)': MON, Sat: true, Sun: true, 'Times they can do': 'Afternoons', "Areas they'd go to": 'SE, NE', 'Asked on': MON },
	{ Name: 'Casey Placeholder', 'Week of (Monday)': NEXT_MON, Fri: true, 'Times they can do': 'Evenings', "Areas they'd go to": 'NE' }
];

const priorityHeaders = ['Week of (Monday)', 'Place', 'Why (note for Dennis)', 'Open spots that week', 'Booked that week'];
const priorities = [
	{ 'Week of (Monday)': MON, Place: 'Example Market', 'Why (note for Dennis)': 'Made up', 'Open spots that week': 1, 'Booked that week': 5 },
	{ 'Week of (Monday)': MON, Place: 'Example Street Fair' },
	{ 'Week of (Monday)': MON, Place: 'Test Plaza', 'Why (note for Dennis)': 'Busy at lunch' },
	{ 'Week of (Monday)': NEXT_MON, Place: 'Sample Library', 'Open spots that week': 3, 'Booked that week': 0 },
	{ 'Week of (Monday)': NEXT_MON, Place: 'Sample Festival' },
	{ 'Week of (Monday)': NEXT_MON + 7, Place: 'Test Concert' }
];

/**
 * The Sheet log: one row per stack of sheets. Status is the workbook's formula
 * and ID is stamped; the rest is typed. Avery has one stack back and one out,
 * Casey one out (due back a week after delivery), Blake a request waiting to go out.
 */
const sheetLogHeaders = ['ID', 'Status', ...OLD_SHEET_LOG_HEADERS.slice(1)];
const sheetLog = [
	{ ID: 'S0001', Status: 'Back', Circulator: 'Avery Example', Sheets: 4, 'Delivered on': THU, 'Who delivers': 'Blake Sample', 'Picked up on': FRI, 'Who picks up': 'Blake Sample', 'Pick up at': 'Test Plaza', 'Signatures reported': 30, 'Reported on': THU, 'Signatures counted': 31 },
	{ ID: 'S0002', Status: 'Out', Circulator: 'Avery Example', Sheets: 6, 'Delivered on': THU, 'Who delivers': 'Blake Sample', 'Due back': NEXT_MON, 'Who picks up': 'Blake Sample', 'Signatures reported': 20, 'Reported on': THU, Notes: 'Made up' },
	{ ID: 'S0003', Status: 'Out', Circulator: 'Casey Placeholder', Sheets: 5, 'Delivered on': SAT, 'Who delivers': 'Avery Example', 'Deliver to': 'Sample Library' },
	{ ID: 'S0004', Status: 'Waiting to go out', Circulator: 'Blake Sample', Sheets: 8, 'Plan to deliver': NEXT_MON, 'Who delivers': 'Volunteer picks up' }
];

const signupQuestions = [
	`${QUESTION} [8–10am]`,
	`${QUESTION} [10am–12pm]`,
	`${QUESTION} [12–2pm]`,
	`${QUESTION} [2-4pm]`,
	`${QUESTION} [4-6pm]`,
	'Which location would you prefer? Or suggest your own!',
	"If you'd like to collect signatures on a weekday, just tell us when and where you'd like to go!",
	'I want to actively reach out to my friends and family and get them to sign',
	'Can we text you about petitions?',
	'Any questions/comments/concerns?',
	'Which neighborhood or quadrant would you like to petition in? It can be near home or work.',
	'Home address (optional, so we can bring petition sheets to you)'
];
const signupHeaders = (first: string) => [
	first,
	'Came in by',
	'Full Name',
	'Email',
	PHONE,
	'Is this a cell number?',
	'Can Ankit count on you to collect signatures?',
	...signupQuestions
];
const signupPeople = [
	{ Name: 'Avery Example', Email: 'avery@example.org', Phone: '2025550101' },
	{ Name: 'Casey Placeholder', Email: 'casey@example.org', Phone: '2025550103' },
	{ Name: 'Erin Newcomer', Email: 'erin@example.org', Phone: '2025550105' }
];
const signupRows = (first: string): Grid =>
	rows(
		signupHeaders(first),
		signupPeople.map((p) => ({
			[first]: THU,
			'Came in by': 'Web form',
			'Full Name': p.Name,
			Email: p.Email,
			[PHONE]: p.Phone,
			'Is this a cell number?': 'Yes',
			'Can Ankit count on you to collect signatures?': 'Yes',
			[signupQuestions[1]]: 'Yes',
			'Can we text you about petitions?': 'Yes',
			'Any questions/comments/concerns?': 'Made up'
		}))
	);

const formHeaders = [
	'Timestamp',
	'Full Name',
	'Email',
	PHONE,
	signupQuestions[0],
	signupQuestions[1],
	signupQuestions[2],
	signupQuestions[5],
	signupQuestions[9],
	signupQuestions[8],
	signupQuestions[3],
	signupQuestions[4],
	'Can Ankit count on you to collect signatures?',
	signupQuestions[6], // appears twice in the real tab
	signupQuestions[7],
	'Is this a cell number?',
	'Column 14',
	`${QUESTION} [Row 5]`,
	signupQuestions[6],
	signupQuestions[10],
	signupQuestions[11]
];
const formResponses = rows(
	formHeaders,
	signupPeople.map((p, i) => ({
		Timestamp: THU,
		'Full Name': p.Name,
		Email: p.Email,
		[PHONE]: p.Phone,
		[signupQuestions[1]]: 'Yes',
		'Is this a cell number?': i === 2 ? 'No' : 'Yes'
	}))
);

/** Every tab, with the real tab names and header rows, and a few made-up rows that agree with each other. */
export function baseWorkbook(): Workbook {
	return {
		'How to use': [['Made-up instructions, ignored by the reader']],
		People: [peopleHeaders, ...rows(peopleHeaders, people)],
		Availability: [TABS.availability.headers.slice(), ...rows(TABS.availability.headers, availability)],
		Shifts: [shiftHeaders.slice(), ...rows(shiftHeaders, shifts)],
		'Sheet log': [sheetLogHeaders, ...rows(sheetLogHeaders, sheetLog)],
		'Petition sheets': [['Made-up old tab, hidden in the workbook, ignored by the reader']],
		Locations: [locationHeaders, ...rows(locationHeaders, locations)],
		Events: [eventHeaders, ...rows(eventHeaders, events)],
		'Priority data': [
			['Place', 'Date'],
			['Example Market', THU],
			['Example Street Fair', SAT],
			['Test Plaza', FRI],
			['Sample Library', NEXT_MON + 4]
		],
		'Form slots': [['Made-up slot list, ignored by the reader']],
		Calendar: [['Made-up calendar view, ignored by the reader']],
		Home: [['Made-up home page, ignored by the reader']],
		'Developer Decoded': [['Made-up notes for developers, ignored by the reader']],
		Problems: [['Made-up problems list, ignored by the reader']],
		'Calendar data': [['Made-up calendar data, ignored by the reader']]
	};
}

/** The made-up workbook. Overrides replace whole tabs by name. */
export function makeWorkbook(overrides: Partial<Workbook> = {}): Workbook {
	return { ...baseWorkbook(), ...overrides } as Workbook;
}

const headerRowOf = (tab: string) =>
	Object.values(TABS).find((t) => t.name === tab)?.headerRow ?? 1;

const editHeaderRow = (workbook: Workbook, tab: string, edit: (row: Cell[]) => Cell[]) => {
	const index = headerRowOf(tab) - 1;
	const grid = workbook[tab].map((row) => row.slice());
	grid[index] = edit(grid[index]);
	return { ...workbook, [tab]: grid };
};

/** A copy with the tab's header row changed one header's text. */
export function withRenamedHeader(workbook: Workbook, tab: string, from: string, to: string) {
	return editHeaderRow(workbook, tab, (row) => row.map((c) => (c === from ? to : c)));
}

/** A copy without the named columns (header and data), found by header text. */
export function withoutColumns(workbook: Workbook, tab: string, headers: readonly string[]) {
	const headerIndex = headerRowOf(tab) - 1;
	const header = workbook[tab][headerIndex];
	const drop = new Set(headers.map((h) => header.indexOf(h)).filter((i) => i >= 0));
	return { ...workbook, [tab]: workbook[tab].map((row) => row.filter((_, i) => !drop.has(i))) };
}

/** The header renames of phase 3 of the pipeline restructure (2026-12-08): tab, old, new. */
export const RENAMES: [string, string, string][] = [
	['People', 'Best phone', 'Phone'],
	['Shifts', 'With circulator', 'Signatures reported'],
	['Shifts', 'Confirmed', 'Day-before call'],
	['Shifts', 'Deliverer', 'Caller']
];

/** The columns phase 4 deletes, per tab, as far as the made-up workbook has them. */
export const DROPPED: Record<string, string[]> = {
	People: ['Onboarded'],
	Shifts: ['Wants to petition near', 'Signatures', 'Campaign contact', 'Retriever', 'In field hands', 'Validated'],
	'Sheet log': ['Signatures reported', 'Reported on', 'Petition Keeper', 'Keeper received on']
};

/** A copy with the phase 3 renames: the new headers in place of the old. */
export function withNewHeaders(workbook: Workbook = makeWorkbook()): Workbook {
	return RENAMES.reduce((wb, [tab, from, to]) => withRenamedHeader(wb, tab, from, to), workbook);
}

/** A copy with the phase 3 renames and the phase 4 deletions. */
export function withNewLayout(workbook: Workbook = makeWorkbook()): Workbook {
	return Object.entries(DROPPED).reduce((wb, [tab, headers]) => withoutColumns(wb, tab, headers), withNewHeaders(workbook));
}

/** A copy with two whole columns (header and data) swapped, found by header text. */
export function withColumnsSwapped(workbook: Workbook, tab: string, a: string, b: string) {
	const headerIndex = headerRowOf(tab) - 1;
	const header = workbook[tab][headerIndex];
	const i = header.indexOf(a);
	const j = header.indexOf(b);
	const grid = workbook[tab].map((row) => {
		const copy = row.slice();
		if (copy.length > Math.max(i, j)) [copy[i], copy[j]] = [copy[j], copy[i]];
		return copy;
	});
	return { ...workbook, [tab]: grid };
}

/** A copy with a new column inserted at `at`, with its header and an empty cell in every row below. */
export function withExtraColumn(workbook: Workbook, tab: string, header: string, at: number) {
	const headerIndex = headerRowOf(tab) - 1;
	const grid = workbook[tab].map((row, r) => {
		if (r < headerIndex) return row.slice();
		const copy = row.slice();
		copy.splice(at, 0, r === headerIndex ? header : null);
		return copy;
	});
	return { ...workbook, [tab]: grid };
}

/**
 * The Places tab's headers once the organizers trimmed it (decided 2026-12-07),
 * including the columns the app does not read.
 */
export const PLACES_HEADERS = [
	'Name',
	'Type',
	'Status',
	'Area',
	'Quadrant',
	'Address',
	'Days (locations)',
	'Date (events)',
	'Hours',
	'Notes',
	'Send volunteers',
	'Priority',
	'Signatures collected',
	'Worth going back?',
	'What volunteers said',
	'Place list for Shifts (automatic)',
	'Name last saved (automatic)'
];

/**
 * The Places tab's headers before the trim: today's live layout, with every
 * column that is coming out, plus Send volunteers and Priority.
 */
export const OLD_PLACES_HEADERS = [
	'Name',
	'Type',
	'Area',
	'Quadrant',
	'People wanted per shift',
	'Notes',
	'Days (locations)',
	'Date (events)',
	'Address',
	'Hours',
	'Est. crowd',
	'Est. DC residents',
	"Who's going (lead)",
	'Status (type to override)',
	'Confidential',
	'Status now (automatic)',
	'Shifts placed',
	'Send volunteers',
	'Signatures collected',
	'Last went',
	'Next 7 days',
	'Place list for Shifts (automatic)',
	'Priority'
];

/** The made-up places whose Send volunteers box is ticked. Every other one is unticked. */
export const SENDING = ['Example Market', 'Sample Library', 'Example Street Fair'];

/**
 * A copy with the workbook's Locations and Events rows moved onto one Places
 * tab, the way the workbook merged them: each Locations row as a Location,
 * then each Events row as an Event, and no Locations or Events tab. Send
 * volunteers is ticked for the names in `SENDING`: Test Plaza is an unticked
 * location, Example Street Fair a ticked event, the other two events unticked.
 * With `OLD_PLACES_HEADERS` the old columns are filled too: an Events Status
 * becomes "Status now (automatic)"; the typed override stays blank.
 */
export function withPlaces(workbook: Workbook = makeWorkbook(), headers: readonly string[] = PLACES_HEADERS): Workbook {
	const recordsOf = (tab: string) => {
		const [header, ...data] = workbook[tab];
		return data.map((row) => Object.fromEntries(header.map((h, i) => [String(h ?? ''), row[i] ?? null])));
	};
	const sending = (name: Cell) => SENDING.includes(String(name));
	const placeRows = [
		...recordsOf('Locations').map((r) => ({
			Name: r['Location'],
			Type: 'Location',
			Area: r['Area'],
			Quadrant: r['Quadrant'],
			'People wanted per shift': r['People wanted per shift'],
			'Days (locations)': r['Days'],
			Address: r['Address'],
			'Send volunteers': sending(r['Location'])
		})),
		...recordsOf('Events').map((r) => ({
			Name: r['Event'],
			Type: 'Event',
			Notes: r['Notes'],
			'Date (events)': r['Date'],
			Address: r['Address'],
			Hours: r['Hours'],
			'Est. crowd': r['Est. crowd'],
			'Est. DC residents': r['Est. DC residents'],
			"Who's going (lead)": r["Who's going (lead)"],
			Confidential: r['Confidential'],
			'Status now (automatic)': r['Status'],
			'Shifts placed': r['Shifts placed'],
			'Send volunteers': sending(r['Event'])
		}))
	];
	const copy = withoutTab(withoutTab(workbook, 'Locations'), 'Events');
	copy['Places'] = [headers.slice(), ...rows(headers, placeRows)];
	return copy;
}

/** `withPlaces` in today's live layout, before the trim: every old column is still there. */
export function withOldPlaces(workbook: Workbook = makeWorkbook()): Workbook {
	return withPlaces(workbook, OLD_PLACES_HEADERS);
}

/** A copy without one tab. */
export function withoutTab(workbook: Workbook, tab: string) {
	const copy = { ...workbook };
	delete copy[tab];
	return copy as Workbook;
}

/**
 * Rows no one typed in, the way a real workbook has them below its last entry:
 * an unticked or ticked checkbox, a formula's result, a form-settings cell, a
 * cell under no header. Each one is blank to the reader (Review Focus 3).
 */
export const LEFTOVER_ROWS: Record<string, Record<string, Cell>[]> = {
	People: [{ 'Volunteer prospect': false, 'DC resident': false }],
	Shifts: [
		{ Confirmed: false }, // checkbox only
		{ Spots: '0 of 2' }, // computed only
		{ Spots: 0, Confirmed: true },
		{ Date: '#REF!' } // a formula's error value only
	],
	Locations: [
		{ 'Sign-up form settings': 'Yes' }, // settings only
		{ 'Change the yellow cells': 4, '': 'Made up' }
	],
	Events: [
		{ 'Shifts placed': 0, Confidential: false },
		{ 'Place list for Shifts (automatic)': 'Example Market' }
	],
	// Read only when the workbook has Places (see `withPlaces`).
	Places: [
		{ 'Send volunteers': false, Priority: false, 'Signatures collected': 0 },
		{ 'Place list for Shifts (automatic)': 'Example Market', 'Name last saved (automatic)': 'Example Market' }
	],
	Availability: [
		{ Mon: false, Tue: false, Wed: false, Thu: false, Fri: false, Sat: false, Sun: false, 'Placed that week': 0 }
	],
	// Rows stamped with an ID ahead of use, and a Status formula with nothing to show.
	'Sheet log': [{ ID: 'S0005', Status: 'Needs a sheet count' }, { Status: '' }]
};

/** A copy with `LEFTOVER_ROWS` added below each tab's rows. Reads exactly as the workbook does without them. */
export function withLeftoverRows(workbook: Workbook = makeWorkbook()): Workbook {
	const copy = { ...workbook };
	for (const [tab, records] of Object.entries(LEFTOVER_ROWS)) {
		// Places, or Locations and Events: only the tabs this workbook has.
		if (!workbook[tab]) continue;
		const headers = workbook[tab][headerRowOf(tab) - 1];
		const added = records.map((record) =>
			headers.map((h) => record[String(h ?? '')] ?? null)
		);
		copy[tab] = [...workbook[tab], ...added];
	}
	return copy;
}

/**
 * A copy with People's "Setup form on file" column (column V in the real
 * workbook), reading Yes for each made-up name listed and blank for the rest.
 */
export function withSetupForms(workbook: Workbook, onFile: string[]): Workbook {
	const at = OLD_PEOPLE_HEADERS.indexOf('Onboarded');
	const grid = withExtraColumn(workbook, 'People', 'Setup form on file', at)['People'];
	const name = grid[0].indexOf('Name');
	return { ...workbook, People: grid.map((row, i) => (i === 0 ? row : Object.assign(row.slice(), { [at]: onFile.includes(String(row[name])) ? 'Yes' : null }))) };
}

/**
 * A copy with People's "Requested buddy" column (column Z in the real
 * workbook), the typed text for each made-up name in `asked` and blank for the rest.
 */
export function withBuddies(workbook: Workbook, asked: Record<string, string>): Workbook {
	const grid = workbook['People'];
	const at = grid[0].length;
	const people = withExtraColumn(workbook, 'People', 'Requested buddy', at)['People'];
	const name = people[0].indexOf('Name');
	return {
		...workbook,
		People: people.map((row, i) => (i === 0 ? row : Object.assign(row.slice(), { [at]: asked[String(row[name])] ?? null })))
	};
}

/**
 * A copy with People's "Runner" column at the end, Yes for each made-up name
 * listed and blank for the rest.
 */
export function withRunners(workbook: Workbook, runners: string[]): Workbook {
	const at = workbook['People'][0].length;
	const people = withExtraColumn(workbook, 'People', 'Runner', at)['People'];
	const name = people[0].indexOf('Name');
	return {
		...workbook,
		People: people.map((row, i) => (i === 0 ? row : Object.assign(row.slice(), { [at]: runners.includes(String(row[name])) ? 'Yes' : null })))
	};
}

/**
 * A copy that still has the four retired workbook tabs (Priorities, Signups,
 * Phone & text signups, Form responses (raw)) with made-up rows.
 */
export function withRetiredTabs(workbook: Workbook = makeWorkbook()): Workbook {
	return {
		...workbook,
		Priorities: [
			['Weekly priorities'],
			['Made-up sentence that explains this tab.'],
			[],
			priorityHeaders,
			...rows(priorityHeaders, priorities)
		],
		Signups: [signupHeaders('Timestamp'), ...signupRows('Timestamp')],
		'Phone & text signups': [signupHeaders('Date added'), ...signupRows('Date added')],
		'Form responses (raw)': [formHeaders, ...formResponses]
	};
}

/**
 * A copy with People's "Welcome email sent" column at the end, the stamp for
 * each made-up name in `stamps` and blank for the rest.
 */
export function withWelcomeStamps(workbook: Workbook, stamps: Record<string, string>): Workbook {
	const at = workbook['People'][0].length;
	const people = withExtraColumn(workbook, 'People', 'Welcome email sent', at)['People'];
	const name = people[0].indexOf('Name');
	return {
		...workbook,
		People: people.map((row, i) => (i === 0 ? row : Object.assign(row.slice(), { [at]: stamps[String(row[name])] ?? null })))
	};
}
