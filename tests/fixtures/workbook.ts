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

const peopleHeaders = [...TABS.people.headers];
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

const shiftHeaders = TABS.shifts.headers;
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

const priorityHeaders = [...TABS.priorities.headers, 'Shifts booked that week', 'Still needs a shift'];
const priorities = [
	{ 'Week of (Monday)': MON, 'Place or event 1': 'Example Market', 'Place or event 2': 'Example Street Fair', 'Place or event 3': 'Test Plaza', Notes: 'Made up', 'Shifts booked that week': 5, 'Still needs a shift': 1 },
	{ 'Week of (Monday)': NEXT_MON, 'Place or event 1': 'Sample Library', 'Place or event 2': 'Sample Festival', 'Shifts booked that week': 0, 'Still needs a shift': 3 },
	{ 'Week of (Monday)': NEXT_MON + 7, 'Place or event 1': 'Test Concert' }
];

/**
 * The Sheets tab: a dashboard in rows 1 to 16, the table's header in row 17.
 * Every column of the real tab is here; the app reads only the typed ones
 * (`TABS.sheets.headers`), and of those Onboarded and Sheets given are formulas.
 */
const sheetsHeaders = [
	'Stage',
	'Circulator',
	'Onboarded',
	'Phone',
	'Email',
	'Home address',
	'Drop-off',
	'Delivery address',
	'Who delivers',
	'Date to deliver',
	'Sheets needed',
	'Sheets given',
	'Sheets back',
	'Sheets out',
	'Signatures on hand (their estimate)',
	'Estimate as of',
	'Signatures back',
	'Signatures verified',
	'Who picks up',
	'Date to pick up',
	'They can collect',
	'Petition Keeper',
	'Target area',
	'Notes'
];
const sheetsDashboard: Grid = [
	['Sheets'],
	['To do: next 7 days'],
	['When', 'Do this', 'Circulator', 'Who goes', 'Where'],
	['Made-up run', 'Pick up', 'Made-up name', 'Made-up runner', 'Made-up place'],
	[],
	[],
	[],
	[],
	[],
	[],
	[],
	['Pipeline'],
	['Not started', 'Ready for sheets', 'Has sheets', 'Pickup due', 'With the Petition Keeper', 'Sheets back', 'Done'],
	[0, 1, 1, 0, 0, 0, 0],
	['Signatures', null, null, null, null, 'Lines per sheet', 10],
	[]
];
const sheets = [
	{ Stage: 'Has sheets since Dec 4', Circulator: 'Avery Example', Onboarded: MON, Phone: '202-555-0101', 'Delivery address': '100 Example St NW', 'Who delivers': 'Blake Sample', 'Date to deliver': THU, 'Sheets needed': 10, 'Sheets given': 10, 'Sheets back': 4, 'Sheets out': 6, 'Signatures on hand (their estimate)': 20, 'Estimate as of': THU, 'Signatures back': 31, 'Who picks up': 'Blake Sample', 'Date to pick up': NEXT_MON, 'Target area': 'Example Market', Notes: 'Made up' },
	{ Stage: 'Ready for sheets', Circulator: 'Casey Placeholder', Onboarded: THU, 'Delivery address': '300 Example St NE', 'Sheets needed': 5, 'Sheets given': 0, 'Sheets back': 0, 'Sheets out': 0 },
	{ Stage: 'Ready for sheets', Circulator: 'Blake Sample', Onboarded: FRI, 'Delivery address': '200 Example St SE', 'Sheets needed': 8, 'Who delivers': 'Avery Example', 'Sheets given': 0, 'Sheets back': 0, 'Sheets out': 0 }
];

const handoffs = [
	{ Date: THU, 'What happened': 'Dropped off', 'Volunteer (sheet holder)': 'Avery Example', 'Handed by or to': 'Blake Sample', Sheets: 10, Where: 'Example Market', Notes: 'Made up' },
	{ Date: FRI, 'What happened': 'Picked up', 'Volunteer (sheet holder)': 'Avery Example', 'Handed by or to': 'Blake Sample', Sheets: 4, Signatures: 31, Where: 'Test Plaza' },
	{ Date: SAT, 'What happened': 'Dropped off', 'Volunteer (sheet holder)': 'Casey Placeholder', 'Handed by or to': 'Avery Example', Sheets: 5, Where: 'Sample Library' }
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
		Sheets: [...sheetsDashboard, sheetsHeaders, ...rows(sheetsHeaders, sheets)],
		'Petition sheets': [['Made-up old tab, hidden in the workbook, ignored by the reader']],
		'Sheet Handoffs': [TABS.handoffs.headers.slice(), ...rows(TABS.handoffs.headers, handoffs)],
		Locations: [locationHeaders, ...rows(locationHeaders, locations)],
		Events: [eventHeaders, ...rows(eventHeaders, events)],
		Priorities: [
			['Weekly priorities'],
			['Made-up sentence that explains this tab.'],
			[],
			priorityHeaders,
			...rows(priorityHeaders, priorities)
		],
		'Form slots': [['Made-up slot list, ignored by the reader']],
		Calendar: [['Made-up calendar view, ignored by the reader']],
		Home: [['Made-up home page, ignored by the reader']],
		'Developer Decoded': [['Made-up notes for developers, ignored by the reader']],
		Problems: [['Made-up problems list, ignored by the reader']],
		Signups: [signupHeaders('Timestamp'), ...signupRows('Timestamp')],
		'Phone & text signups': [signupHeaders('Date added'), ...signupRows('Date added')],
		'Form responses (raw)': [formHeaders, ...formResponses],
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
	Availability: [
		{ Mon: false, Tue: false, Wed: false, Thu: false, Fri: false, Sat: false, Sun: false, 'Placed that week': 0 }
	],
	Priorities: [{ 'Shifts booked that week': 0, 'Still needs a shift': 3 }],
	// The Sheets formulas fill every row: Stage, the People lookups and the log counts.
	Sheets: [{ Stage: 'Not started', Onboarded: '#N/A', 'Sheets given': 0, 'Sheets back': 0, 'Sheets out': 0, 'Signatures back': 0 }],
	Signups: [
		{ 'Is this a cell number?': false },
		{ 'Full Name': '#N/A' }, // an ARRAYFORMULA with nothing to show gives an error value
		{ 'Full Name': '#N/A No matches are found in FILTER evaluation.' } // as the Sheets API returns it
	]
};

/** A copy with `LEFTOVER_ROWS` added below each tab's rows. Reads exactly as the workbook does without them. */
export function withLeftoverRows(workbook: Workbook = makeWorkbook()): Workbook {
	const copy = { ...workbook };
	for (const [tab, records] of Object.entries(LEFTOVER_ROWS)) {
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
	const at = TABS.people.headers.indexOf('Onboarded');
	const grid = withExtraColumn(workbook, 'People', 'Setup form on file', at)['People'];
	const name = grid[0].indexOf('Name');
	return { ...workbook, People: grid.map((row, i) => (i === 0 ? row : Object.assign(row.slice(), { [at]: onFile.includes(String(row[name])) ? 'Yes' : null }))) };
}
