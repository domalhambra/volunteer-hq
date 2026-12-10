import { norm } from './keys';

export type Cell = string | number | boolean | null;
export type Grid = Cell[][];
export type Workbook = Record<string, Grid>;

/** The hidden column that gives a row a stable ID. Optional: a workbook without it reads as it always did. */
export const ID_HEADER = 'ID';

/** People's column for the Onboarding form: Yes, Staff or "Staff, not needed" means it is on file (D12). */
export const SETUP_HEADER = 'Onboarding form on file';

/** The column's name before 2026-12-07. Still read, so a workbook renamed early or late keeps who is on file. */
export const SETUP_HEADER_OLD = 'Setup form on file';

/** People's column for each volunteer's own web app link. The app writes it in a synced group; optional. */
export const LINK_HEADER = 'Web app link';

/** People's column for Email Status (and its earlier name, Welcome email sent), written by the workbook's email scripts. Optional; the app only reads it. */
export const EMAIL_STATUS_HEADER = 'Email Status';
export const WELCOME_HEADER = 'Welcome email sent';

/** The answers in that column that mean on file, lowercased. The workbook's own staff answer is "Staff, not needed". */
export const SETUP_ON_FILE = ['yes', 'staff', 'staff, not needed', 'not needed'];

/**
 * Shifts' one buddy column (2026-12-09): a strict Yes or No dropdown, blank
 * for not asked. Optional; without it the app reads and writes no buddy cell.
 * Old cells may still hold Yes, No, "Wants one" or a name until D9-36.
 */
export const BUDDY_COLUMN = 'Buddy';

/** The Buddy cell's word for "wants a buddy": the volunteer's button (Dom, 2026-12-09). */
export const BUDDY_YES = 'Wants Buddy';
/** The Buddy cell's word for "does not want one": the volunteer's button (Dom, 2026-12-09). */
export const BUDDY_NO = 'No Buddy Wanted';
/**
 * Buddy words the cell held before 2026-12-09, read but never written: Yes,
 * "Wants one" and a name read as wanting a buddy, No as not.
 * TODO D9-36 (2026-12-09): remove after the live Buddy migration.
 */
export const LEGACY_BUDDY_YES = ['Yes', 'Wants one'] as const;
/** TODO D9-36 (2026-12-09): remove after the live Buddy migration. */
export const LEGACY_BUDDY_NO = 'No';

/** Shifts' hidden Stack ID: the Sheet log ID (column A) of the stack this shift's signatures go on. Optional. */
export const STACK_ID_HEADER = 'Stack ID';

/**
 * Shifts I, Emails sent (2026-12-09): the script's chips (Confirmation,
 * Day-before, After-shift). Optional. The app never decides on it; it only
 * clears it when it fills an open row with a person.
 */
export const EMAILS_SENT_HEADER = 'Emails sent';

/**
 * Shifts' Worth going back (dropdown Yes, Maybe, No) and Report note (free
 * text): the place answer and the note of the volunteer's after-shift report,
 * which a synced group writes (2026-12-09). Places' Worth going back? and What
 * volunteers said read them. Optional; without them the app writes neither.
 */
export const WORTH_GOING_BACK_HEADER = 'Worth going back';
export const REPORT_NOTE_HEADER = 'Report note';

/** Sheet log's step columns, renamed to match Lea's step words (2026-12-09, spec section 4). */
export const SCHEDULED_HEADER = 'Drop-off/pickup scheduled';
export const HANDOFF_HEADER = 'Handoff location';
export const COLLECTION_HEADER = 'Collection scheduled';
export const COLLECTED_HEADER = 'Collected on';
export const WHO_COLLECTS_HEADER = 'Who collects';
export const COLLECT_AT_HEADER = 'Collect at';
/** Sheet log's optional Delivery instructions (2026-12-09): People's Drop-off instructions, after Handoff location. */
export const DELIVERY_INSTRUCTIONS_HEADER = 'Delivery instructions';

/**
 * Renamed headers, per tab: the new header to its old names. A read or a write
 * accepts either, and the column is known by the new name. Holds the Sheet log
 * renames of 2026-12-09, so the app reads the tab before and after the live
 * rename.
 */
export const HEADER_ALIASES: Record<string, Record<string, readonly string[]>> = {
	// TODO D9-36 (2026-12-09): remove after the live People J rename.
	People: { 'Preferred areas to volunteer': ['Wants to petition near'] },
	'Sheet log': {
		// TODO D9-36 (2026-12-09): remove after the live Sheet log renames.
		[SCHEDULED_HEADER]: ['Plan to deliver'],
		// TODO D9-36 (2026-12-09): remove after the live Sheet log renames.
		[HANDOFF_HEADER]: ['Deliver to'],
		// TODO D9-36 (2026-12-09): remove after the live Sheet log renames.
		[COLLECTION_HEADER]: ['Due back'],
		// TODO D9-36 (2026-12-09): remove after the live Sheet log renames.
		[COLLECTED_HEADER]: ['Picked up on'],
		// TODO D9-36 (2026-12-09): remove after the live Sheet log renames.
		[WHO_COLLECTS_HEADER]: ['Who picks up'],
		// TODO D9-36 (2026-12-09): remove after the live Sheet log renames.
		[COLLECT_AT_HEADER]: ['Pick up at']
	}
};

/**
 * Every name a header goes by on a tab, the given one first: a new header and
 * its old names, or an old name and the new header it became.
 */
export function headerNames(tab: string, header: string): string[] {
	const aliases = HEADER_ALIASES[tab] ?? {};
	const key = (h: string) => h.trim().toLowerCase();
	for (const [now, old] of Object.entries(aliases)) {
		const all = [now, ...old];
		if (all.some((h) => key(h) === key(header))) return [header, ...all.filter((h) => key(h) !== key(header))];
	}
	return [header];
}

/** People's column for a runner: Yes means the person delivers and picks up sheets. Blank or a missing column means not. */
export const RUNNER_HEADER = 'Runner';

/**
 * Places' on/off switch (decided 2026-12-07): ticked, the place or event is
 * offered for booking; unticked, it is offered nowhere. Required.
 */
export const SEND_HEADER = 'Send volunteers';

/**
 * Places' Status column (kept 2026-12-08): Suggested, Active or Done.
 * Suggested marks a place someone suggested, for example on the Onboarding
 * form, that nobody has checked yet; Done marks a place the campaign is
 * finished with. A Suggested or Done place or event is not offered, whatever
 * Send volunteers says. Existing shifts there are kept, and setting the place
 * back to Active offers it again. Optional; Active and blank change nothing.
 */
export const STATUS_HEADER = 'Status';

/** Places' Start time and End time (2026-12-09, L-46): half-hour dropdowns; Hours joins them. Optional. */
export const START_TIME_HEADER = 'Start time';
export const END_TIME_HEADER = 'End time';

/** Places' column for priority sites: TRUE makes every open shift at that place a priority on every day (◆). */
export const PRIORITY_HEADER = 'Priority';

/**
 * The workbook's hidden Priority data tab: one row per starred spot (Place, Date).
 * Optional: a workbook without the tab or its headers has no starred spots.
 */
export const PRIORITY_DATA = {
	name: 'Priority data',
	headerRow: 1,
	headers: ['Place', 'Date']
} as const;

/**
 * Every tab the app reads. `headerRow` is 1-based.
 */
export const TABS = {
	people: {
		name: 'People',
		headerRow: 1,
		headers: [
			'Name',
			'Phone',
			'Email',
			'Status',
			'Last contact',
			'Next step',
			"Ankit's category",
			'Volunteer prospect',
			'Preferred areas to volunteer',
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
			'Collect next'
		],
		// Onboarding form on file (column V; "Setup form on file" before 2026-12-07) is read when the workbook has it. Without it no one is on file, so a synced group books no one.
		optional: [SETUP_HEADER, SETUP_HEADER_OLD, LINK_HEADER, ID_HEADER, RUNNER_HEADER, EMAIL_STATUS_HEADER, WELCOME_HEADER]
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
			'Notes',
			'Signatures reported'
		],
		// Start is typed text in the live layout (Time is a formula over Start and
		// End). Located only so a write can check its row is the one the app read.
		// Buddy is Yes or No; Stack ID is the Sheet log ID of
		// the stack the shift's signatures go on (2026-12-08). Worth going back and
		// Report note carry the after-shift report's place answer (2026-12-09).
		// Emails sent is the script's record of Shifts emails (2026-12-09).
		optional: ['Start', ID_HEADER, BUDDY_COLUMN, STACK_ID_HEADER, EMAILS_SENT_HEADER, WORTH_GOING_BACK_HEADER, REPORT_NOTE_HEADER]
	},
	// One row per place: a Location or an Event, by Type. When the workbook has
	// Places, Locations and Events are not read (see `tabsToRead`).
	places: {
		name: 'Places',
		headerRow: 1,
		// The trimmed tab (2026-12-07). Today's layout still has the columns that
		// are coming out (Status, Est. crowd, People wanted per shift, Confidential
		// and the rest); they are not read, so either layout reads.
		headers: [
			'Name',
			'Type',
			'Area',
			'Quadrant',
			'Address',
			'Days (locations)',
			'Date (events)',
			'Hours',
			'Notes',
			SEND_HEADER
		],
		// Start time and End time (2026-12-09, L-46): an event's times when both are
		// filled; Hours, now their joined formula, is read otherwise.
		optional: [PRIORITY_HEADER, STATUS_HEADER, START_TIME_HEADER, END_TIME_HEADER]
	},
	// Locations and Events are read only when the workbook has no Places tab.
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
	// One row per stack of petition sheets, filled in across the stack's life.
	// ID is stamped and Status is a formula: both are computed (see COMPUTED).
	sheetLog: {
		name: 'Sheet log',
		headerRow: 1,
		headers: [
			'ID',
			'Circulator',
			'Sheets',
			SCHEDULED_HEADER,
			'Delivered on',
			'Who delivers',
			HANDOFF_HEADER,
			COLLECTION_HEADER,
			COLLECTED_HEADER,
			WHO_COLLECTS_HEADER,
			COLLECT_AT_HEADER,
			'Signatures counted',
			'Signatures verified',
			'Notes'
		],
		// Status: the workbook fills it; the app works the stage out itself.
		// Reported on shifts is a formula over Shifts (2026-12-08). Delivery
		// instructions is new (2026-12-09): a workbook without it still reads.
		optional: ['Status', 'Reported on shifts', DELIVERY_INSTRUCTIONS_HEADER]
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
	// A row stamped with an ID and nothing typed is blank.
	sheetLog: ['ID', 'Status', 'Reported on shifts']
};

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

/** Places replaces these two. A workbook is read one way or the other, never both. */
const OLD_PLACE_TABS = ['locations', 'events'] as const;
/** Tabs read only when present: My usual days on People replaced Availability, deleted in phase 4 (2026-12-08). */
const OPTIONAL_TABS = ['availability'] as const;
type Switched = 'places' | (typeof OLD_PLACE_TABS)[number] | (typeof OPTIONAL_TABS)[number];

/**
 * The tabs a read uses: every tab, with Places when the workbook has a Places
 * tab and Locations and Events when it does not, and Availability only when the
 * workbook has it. Found by title as `canonicalTabs` finds them.
 */
export function tabsToRead(given: Workbook): TabKey[] {
	const canonical = canonicalTabs(given);
	const hasPlaces = TABS.places.name in canonical;
	const skip: TabKey[] = hasPlaces ? [...OLD_PLACE_TABS] : ['places'];
	for (const key of OPTIONAL_TABS) if (!(TABS[key].name in canonical)) skip.push(key);
	return (Object.keys(TABS) as TabKey[]).filter((key) => !skip.includes(key));
}

/** Header indexes per read tab. Only one of Places vs Locations/Events is present. */
export type LocatedColumns = Record<Exclude<TabKey, Switched>, Record<string, number>> &
	Partial<Record<Switched, Record<string, number>>>;

export type Located =
	| { ok: true; columns: LocatedColumns }
	| { ok: false; missingTab?: string; missingHeader?: { tab: string; header: string } };

const normalize = (cell: Cell | undefined) => String(cell ?? '').trim().toLowerCase();

/**
 * The workbook with each read tab keyed by its app name (`TABS[*].name`). An
 * exact title wins; else the one title equal under `norm` (capitals and spaces),
 * so a "Sheet Log" is read as "Sheet log". Two loose matches
 * and no exact one leave the tab missing. Other tabs keep their own titles.
 */
export function canonicalTabs(workbook: Workbook): Workbook {
	const out: Workbook = { ...workbook };
	for (const { name } of [...Object.values(TABS), PRIORITY_DATA]) {
		if (name in workbook) continue;
		const loose = Object.keys(workbook).filter((title) => norm(title) === norm(name));
		if (loose.length !== 1) continue;
		out[name] = workbook[loose[0]];
		delete out[loose[0]];
	}
	return out;
}

/**
 * Finds each header of each tab `tabsToRead` names by trimmed,
 * case-insensitive text anywhere in its header row. Columns are never found by position. Indexes are 0-based. When a
 * header appears twice, the first one wins.
 */
export function locate(given: Workbook): Located {
	const workbook = canonicalTabs(given);
	const columns = {} as LocatedColumns;
	for (const key of tabsToRead(workbook)) {
		const tab = TABS[key];
		const grid = workbook[tab.name];
		if (!grid) return { ok: false, missingTab: tab.name };
		const seen = (grid[tab.headerRow - 1] ?? []).map(normalize);
		const found: Record<string, number> = {};
		// A renamed header is found under its new name or an old one (HEADER_ALIASES).
		const find = (header: string) => {
			for (const name of headerNames(tab.name, header)) {
				const index = seen.indexOf(normalize(name));
				if (index >= 0) return index;
			}
			return -1;
		};
		for (const header of tab.headers) {
			const index = find(header);
			if (index < 0) return { ok: false, missingHeader: { tab: tab.name, header } };
			found[header] = index;
		}
		for (const header of ('optional' in tab ? tab.optional : []) as readonly string[]) {
			const index = find(header);
			if (index >= 0) found[header] = index;
		}
		columns[key] = found;
	}
	return { ok: true, columns };
}
