import { norm } from './keys';

export type Cell = string | number | boolean | null;
export type Grid = Cell[][];
export type Workbook = Record<string, Grid>;

/** The hidden column that gives a row a stable ID. Optional: a workbook without it reads as it always did. */
export const ID_HEADER = 'ID';

/** People's column for the Setup form: Yes or Staff means it is on file (D12). */
export const SETUP_HEADER = 'Setup form on file';

const PHONE_HEADER = 'Phone Number -- Only digits please';

/**
 * Every tab the app reads. `headerRow` is 1-based. For the three signup tabs
 * only the headers listed here are located; every other column is kept as a
 * question and its answer.
 */
export const TABS = {
	people: {
		name: 'People',
		headerRow: 1,
		headers: [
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
		],
		// Setup form on file (column V) is read when the workbook has it. Without it no one is on file, so a synced group books no one.
		optional: [SETUP_HEADER, ID_HEADER]
	},
	shifts: {
		name: 'Shifts',
		headerRow: 1,
		headers: [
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
		],
		optional: [ID_HEADER]
	},
	locations: {
		name: 'Locations',
		headerRow: 1,
		headers: ['Location', 'Area', 'Quadrant', 'Days', 'People wanted per shift'],
		// Read when the workbook has it; a workbook without it still reads.
		optional: ['Address', ID_HEADER]
	},
	events: {
		name: 'Events',
		headerRow: 1,
		headers: [
			'Date',
			'Event',
			'Address',
			'Hours',
			'Est. crowd',
			'Est. DC residents',
			"Who's going (lead)",
			'Status',
			'Notes',
			'Shifts placed',
			'Confidential'
		],
		optional: [ID_HEADER]
	},
	availability: {
		name: 'Availability',
		headerRow: 1,
		headers: [
			'Name',
			'Week of (Monday)',
			'Mon',
			'Tue',
			'Wed',
			'Thu',
			'Fri',
			'Sat',
			'Sun',
			'Times they can do',
			"Areas they'd go to",
			'Asked on',
			'Placed that week',
			'Notes'
		],
		optional: [ID_HEADER]
	},
	priorities: {
		name: 'Priorities',
		headerRow: 4,
		headers: [
			'Week of (Monday)',
			'Place or event 1',
			'Place or event 2',
			'Place or event 3',
			'Place or event 4',
			'Notes'
		]
	},
	// One row per circulator, below a dashboard in rows 1 to 16. Only the typed
	// columns are read, plus Onboarded (from People) and Sheets given (from the log).
	sheets: {
		name: 'Sheets',
		headerRow: 17,
		headers: [
			'Circulator',
			'Onboarded',
			'Delivery address',
			'Who delivers',
			'Date to deliver',
			'Sheets needed',
			'Sheets given',
			'Signatures on hand (their estimate)',
			'Estimate as of',
			'Who picks up',
			'Date to pick up',
			'Notes'
		]
	},
	handoffs: {
		name: 'Sheet Handoffs',
		headerRow: 1,
		headers: [
			'Date',
			'What happened',
			'Volunteer (sheet holder)',
			'Handed by or to',
			'Sheets',
			'Signatures',
			'Where',
			'Notes'
		]
	},
	signups: {
		name: 'Signups',
		headerRow: 1,
		headers: ['Full Name', 'Email', PHONE_HEADER]
	},
	phoneSignups: {
		name: 'Phone & text signups',
		headerRow: 1,
		headers: ['Full Name', 'Email', PHONE_HEADER]
	},
	formResponses: {
		name: 'Form responses (raw)',
		headerRow: 1,
		headers: ['Full Name', 'Email', PHONE_HEADER]
	}
} as const;

export type TabKey = keyof typeof TABS;

/**
 * Read columns that the workbook computes with a formula. They are read, but a
 * row that holds only these (and checkboxes) is blank: not counted, not listed.
 * The other computed columns sit outside the read headers and never count.
 */
export const COMPUTED: Partial<Record<TabKey, readonly string[]>> = {
	shifts: ['Spots'],
	events: ['Shifts placed'],
	availability: ['Placed that week'],
	sheets: ['Onboarded', 'Sheets given']
};

/** The tabs whose every headed column is kept, as a question and its answer. */
export const SIGNUP_TABS: readonly string[] = [
	TABS.signups.name,
	TABS.phoneSignups.name,
	TABS.formResponses.name
];

/** Tabs in the workbook that the app never reads. */
export const NOT_READ = [
	'How to use',
	'Home',
	'Developer Decoded',
	'Calendar',
	'Problems',
	'Form slots',
	'Calendar data',
	'Petition sheets'
] as const;

export type Located =
	| { ok: true; columns: Record<TabKey, Record<string, number>> }
	| { ok: false; missingTab?: string; missingHeader?: { tab: string; header: string } };

const normalize = (cell: Cell | undefined) => String(cell ?? '').trim().toLowerCase();

/**
 * The workbook with each read tab keyed by its app name (`TABS[*].name`). An
 * exact title wins; else the one title equal under `norm` (capitals and spaces),
 * so the live "Sheet handoffs" is read as "Sheet Handoffs". Two loose matches
 * and no exact one leave the tab missing. Other tabs keep their own titles.
 */
export function canonicalTabs(workbook: Workbook): Workbook {
	const out: Workbook = { ...workbook };
	for (const { name } of Object.values(TABS)) {
		if (name in workbook) continue;
		const loose = Object.keys(workbook).filter((title) => norm(title) === norm(name));
		if (loose.length !== 1) continue;
		out[name] = workbook[loose[0]];
		delete out[loose[0]];
	}
	return out;
}

/**
 * Finds each header by trimmed, case-insensitive text anywhere in its header
 * row. Columns are never found by position. Indexes are 0-based. When a
 * header appears twice, the first one wins.
 */
export function locate(given: Workbook): Located {
	const workbook = canonicalTabs(given);
	const columns = {} as Record<TabKey, Record<string, number>>;
	for (const key of Object.keys(TABS) as TabKey[]) {
		const tab = TABS[key];
		const grid = workbook[tab.name];
		if (!grid) return { ok: false, missingTab: tab.name };
		const seen = (grid[tab.headerRow - 1] ?? []).map(normalize);
		const found: Record<string, number> = {};
		for (const header of tab.headers) {
			const index = seen.indexOf(normalize(header));
			if (index < 0) return { ok: false, missingHeader: { tab: tab.name, header } };
			found[header] = index;
		}
		for (const header of ('optional' in tab ? tab.optional : []) as readonly string[]) {
			const index = seen.indexOf(normalize(header));
			if (index >= 0) found[header] = index;
		}
		columns[key] = found;
	}
	return { ok: true, columns };
}
