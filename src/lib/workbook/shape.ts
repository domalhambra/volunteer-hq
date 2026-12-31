import { isErrorValue } from './cells';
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
 * People's buddy column (moved from Shifts to People, 2026-12-10): a strict
 * dropdown of Wants Buddy or No Buddy Wanted, blank for not asked. Optional;
 * without it on People the app falls back to Shifts' optional Buddy column if
 * present, else writes no buddy cell. Any other word lists as an
 * `unknown-buddy-word` problem and reads as not asked.
 */
export const BUDDY_COLUMN = 'Buddy';

/** The Buddy cell's word for "wants a buddy": the volunteer's button (Dom, 2026-12-09). */
export const BUDDY_YES = 'Wants Buddy';
/** The Buddy cell's word for "does not want one": the volunteer's button (Dom, 2026-12-09). */
export const BUDDY_NO = 'No Buddy Wanted';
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
/**
 * Shifts' optional "Went instead to" column (2026-12-11): the Places name when
 * the volunteer's after-shift report says "I petitioned somewhere else" and
 * picks from the list (2026-12-12). A typed place goes to Report note instead.
 */
export const WENT_INSTEAD_TO_HEADER = 'Went instead to';
/**
 * Shifts' optional "Automatic or Manual" column (2026-12-21): Automatic when
 * Display Shifts or Refresh all places added the row, Manual when a person did.
 * The workbook's scripts fill it. The app only copies it onto a reopened spot.
 */
export const SHIFT_SOURCE_HEADER = 'Automatic or Manual';
/**
 * Shifts' optional checkbox column (2026-12-22): ticking any non-cancelled,
 * non-rescheduled row of a shift puts it first in its day for every volunteer,
 * whichever ward they picked (★). Optional; a workbook without it reads as false.
 * Renamed from Priority to Prioritize just this shift (2026-12-23), then to
 * Priority shift (2026-12-27), then to Pinned Priority (Dom, 2026-12-30). The old
 * names still read. Priority location, the formula column beside it, is not read.
 */
export const SHIFT_PRIORITY_HEADER = 'Pinned Priority';

/** Sheet log's step columns, renamed to match Lea's step words (2026-12-09, spec section 4). */
export const SCHEDULED_HEADER = 'Drop-off/pickup scheduled';
export const HANDOFF_HEADER = 'Handoff location';
export const COLLECTION_HEADER = 'Collection scheduled';
export const COLLECTED_HEADER = 'Collected on';
export const WHO_COLLECTS_HEADER = 'Who collects';
export const COLLECT_AT_HEADER = 'Collect at';
/** People's column for Drop-off instructions. Filled from a drop-off note when blank; optional in a write check. */
export const DROP_OFF_INSTRUCTIONS_HEADER = 'Drop-off instructions';
/** Sheet log's optional Delivery instructions (2026-12-09): People's Drop-off instructions, after Handoff location. */
export const DELIVERY_INSTRUCTIONS_HEADER = 'Delivery instructions';
/** Sheet log's optional For shift (2026-12-11): the Shifts row ID that a top-up request serves. */
export const FOR_SHIFT_HEADER = 'For shift';
/** Sheet log's optional Runner has sheets on (2026-12-30): the day a runner took the completed sheets; written only by the app. */
export const RUNNER_HAS_HEADER = 'Runner has sheets on';

/**
 * Renamed headers, per tab: the new header to its old names. A read or a write
 * accepts either, and the column is known by the new name. Holds the 2026-12-15
 * Sheet log renames so the app reads both names until Live is renamed.
 */
export const HEADER_ALIASES: Record<string, Record<string, readonly string[]>> = {
	// TODO (2026-12-15): remove after the Live Sheet log rename.
	'Sheet log': {
		'Blank sheets needed': ['Sheets'],
		'Blank sheets handoff date': [SCHEDULED_HEADER]
	},
	// TODO (2026-12-20): remove after the Live and Sandbox Places renames.
	Places: {
		'Info is in Order': ['Ready for Shifts', 'Send volunteers'],
		'Display Shifts (in Shifts tab)': ['Create Shifts']
	},
	// TODO (2026-12-30): remove after the Live and Sandbox Shifts renames to Pinned Priority.
	Shifts: {
		'Pinned Priority': ['Priority shift', 'Prioritize just this shift', 'Priority']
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

/**
 * Places' on/off switch (decided 2026-12-07): ticked, the place or event is
 * offered for booking; unticked, it is offered nowhere. Required. Renamed from
 * Send volunteers to Ready for Shifts (Dom, 2026-12-18), then to Info is in
 * Order (Dom, 2026-12-20); the old names still read.
 */
export const SEND_HEADER = 'Info is in Order';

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
/** Places' spot-builder columns (2026-12-18): spots per shift, the tick box, and the script's status cell. Optional. */
export const SPOTS_PER_SHIFT_HEADER = 'Spots per shift';
export const DISPLAY_SHIFTS_HEADER = 'Display Shifts (in Shifts tab)';
export const DISPLAYED_THROUGH_HEADER = 'Shifts displayed through';

/** Places' column for priority sites: TRUE makes the open shifts on that row's days and times a priority (◆). Also People's optional Priority column (1 High / 2 Medium). */
export const PRIORITY_HEADER = 'Priority';
/** People's optional Yes/No help column for volunteers who can deliver and pick up sheets. */
export const CAN_DELIVER_HEADER = 'Can deliver';
/** People's optional Follow up on date column. */
export const FOLLOW_UP_ON_HEADER = 'Follow up on';
/** People's optional Interaction notes column for dated conversation notes. */
export const INTERACTION_NOTES_HEADER = 'Interaction notes';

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
			DROP_OFF_INSTRUCTIONS_HEADER,
			'Usual days',
			'Usual times'
		],
		// Onboarding form on file (column V; "Setup form on file" before 2026-12-07) is read when the workbook has it. Without it no one is on file, so a synced group books no one.
		optional: [
			SETUP_HEADER,
			SETUP_HEADER_OLD,
			LINK_HEADER,
			ID_HEADER,
			EMAIL_STATUS_HEADER,
			WELCOME_HEADER,
			BUDDY_COLUMN,
			'Away until',
			PRIORITY_HEADER,
			CAN_DELIVER_HEADER,
			FOLLOW_UP_ON_HEADER,
			INTERACTION_NOTES_HEADER
		]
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
		// Start and End are typed in the live layout (Time is a formula over Start and
		// End). Located so the reader reads them first and writes can check row identity.
		// Buddy is Yes or No; Stack ID is the Sheet log ID of
		// the stack the shift's signatures go on (2026-12-08). Worth going back and
		// Report note carry the after-shift report's place answer (2026-12-09).
		// Emails sent is the script's record of Shifts emails (2026-12-09).
		// Going with a friend (2026-12-11) is no longer read or written (2026-12-12, B8): the column may stay on the tab, or be hidden.
		optional: ['Start', 'End', ID_HEADER, BUDDY_COLUMN, STACK_ID_HEADER, EMAILS_SENT_HEADER, WORTH_GOING_BACK_HEADER, REPORT_NOTE_HEADER, WENT_INSTEAD_TO_HEADER, SHIFT_SOURCE_HEADER, SHIFT_PRIORITY_HEADER]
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
		// ID is optional: present workbooks do not have it yet, so nothing is stamped when absent.
		optional: [
			PRIORITY_HEADER,
			STATUS_HEADER,
			START_TIME_HEADER,
			END_TIME_HEADER,
			SPOTS_PER_SHIFT_HEADER,
			DISPLAY_SHIFTS_HEADER,
			DISPLAYED_THROUGH_HEADER,
			ID_HEADER
		]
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
		// instructions is new (2026-12-09), For shift is new (2026-12-11), and
		// Runner has sheets on is new (2026-12-30): a workbook without any of them still reads.
		optional: ['Status', 'Reported on shifts', DELIVERY_INSTRUCTIONS_HEADER, FOR_SHIFT_HEADER, RUNNER_HAS_HEADER]
	}
} as const;

export type TabKey = keyof typeof TABS;

/**
 * Read columns that the workbook computes with a formula. They are read, but a
 * row that holds only these (and checkboxes) is blank: not counted, not listed.
 * The other computed columns sit outside the read headers and never count.
 */
export const COMPUTED: Partial<Record<TabKey, readonly string[]>> = {
	places: [DISPLAYED_THROUGH_HEADER],
	shifts: ['Spots'],
	events: ['Shifts placed'],
	availability: ['Placed that week'],
	// A row stamped with an ID and nothing typed is blank.
	sheetLog: ['ID', 'Status', 'Reported on shifts']
};

/**
 * Optional read columns that never make an otherwise blank row count as a row.
 * Keeps blank rows with stray values in these columns from becoming `no-name`
 * or `unknown-type` problems, matching `main`.
 */
export const NOT_COUNTED: Partial<Record<TabKey, readonly string[]>> = {
	people: ['Away until', PRIORITY_HEADER, CAN_DELIVER_HEADER, FOLLOW_UP_ON_HEADER, INTERACTION_NOTES_HEADER],
	places: [ID_HEADER],
	sheetLog: [RUNNER_HAS_HEADER]
};

/** Tabs in the workbook that the app never reads. */
export const NOT_READ = [
	'How to use',
	'Home',
	'Developer Decoded',
	'Calendar',
	'Needs Attention',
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

export type SpillError = { tab: string; row: number; column: string };

/**
 * Columns computed by a single spilling formula in the header row (`=ARRAYFORMULA`
 * or `=MAP`). When someone types into a spilled cell, row 1 turns into `#REF!`
 * and the column name disappears; `locate` omits the column and reports a spill
 * error instead of stopping the read or staying silent.
 */
export const SPILL_HEADERS: Partial<Record<TabKey, readonly string[]>> = {
	places: ['Hours'],
	sheetLog: ['Status', 'Reported on shifts']
};

/** Neighbor headers used to tell which missing spill column an error cell belongs to. */
const SPILL_NEIGHBORS: Partial<Record<TabKey, Record<string, { after?: string; before?: string }>>> = {
	places: {
		Hours: { after: 'Date (events)', before: 'Notes' }
	},
	sheetLog: {
		Status: { after: 'ID', before: 'Circulator' },
		'Reported on shifts': { after: 'Collect at', before: 'Signatures counted' }
	}
};

/** A column letter from a 0-based index: 0 is A, 25 is Z, 26 is AA. */
export function columnLetter(index: number): string {
	let n = index + 1;
	let letters = '';
	while (n > 0) {
		const rem = (n - 1) % 26;
		letters = String.fromCharCode(65 + rem) + letters;
		n = Math.floor((n - 1) / 26);
	}
	return letters;
}

export type Located =
	| { ok: true; columns: LocatedColumns; spillErrors: SpillError[] }
	| { ok: false; missingTab?: string; missingHeader?: { tab: string; header: string } };

const normalize = (cell: Cell | undefined) => String(cell ?? '').trim().toLowerCase();

function matchSpillErrors(
	key: TabKey,
	tabName: string,
	headerRowNumber: number,
	rawHeaders: Cell[],
	found: Record<string, number>,
	missingSpills: string[]
): SpillError[] {
	const errorCols = rawHeaders.flatMap((cell, i) => (isErrorValue(cell) ? [i] : []));
	if (errorCols.length === 0) return [];
	const neighbors = SPILL_NEIGHBORS[key] ?? {};
	const fits = (header: string, col: number) => {
		const n = neighbors[header];
		if (!n) return false;
		const after = n.after !== undefined ? found[n.after] : undefined;
		const before = n.before !== undefined ? found[n.before] : undefined;
		if (after !== undefined && col <= after) return false;
		if (before !== undefined && col >= before) return false;
		return after !== undefined || before !== undefined;
	};
	const remaining = [...missingSpills];
	const out: SpillError[] = [];
	const unmatchedCols: number[] = [];
	for (const col of errorCols) {
		const fitIdx = remaining.findIndex((h) => fits(h, col));
		if (fitIdx >= 0) {
			const [header] = remaining.splice(fitIdx, 1);
			out.push({ tab: tabName, row: headerRowNumber, column: header });
		} else {
			unmatchedCols.push(col);
		}
	}
	for (const col of unmatchedCols) {
		const header = remaining.shift();
		out.push({ tab: tabName, row: headerRowNumber, column: header ?? `Column ${columnLetter(col)}` });
	}
	return out;
}

/**
 * The workbook with each read tab keyed by its app name (`TABS[*].name`). An
 * exact title wins; else the one title equal under `norm` (capitals and spaces),
 * so a "Sheet Log" is read as "Sheet log". Two loose matches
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
 * Finds each header of each tab `tabsToRead` names by trimmed,
 * case-insensitive text anywhere in its header row. Columns are never found by position. Indexes are 0-based. When a
 * header appears twice, the first one wins.
 */
export function locate(given: Workbook): Located {
	const workbook = canonicalTabs(given);
	const columns = {} as LocatedColumns;
	const spillErrors: SpillError[] = [];
	for (const key of tabsToRead(workbook)) {
		const tab = TABS[key];
		const grid = workbook[tab.name];
		if (!grid) return { ok: false, missingTab: tab.name };
		const rawHeaders = grid[tab.headerRow - 1] ?? [];
		const seen = rawHeaders.map(normalize);
		const hasHeaderError = rawHeaders.some(isErrorValue);
		const spillSet = new Set(SPILL_HEADERS[key] ?? []);
		const found: Record<string, number> = {};
		const missingSpills: string[] = [];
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
			if (index < 0) {
				if (hasHeaderError && spillSet.has(header)) {
					missingSpills.push(header);
					continue;
				}
				return { ok: false, missingHeader: { tab: tab.name, header } };
			}
			found[header] = index;
		}
		for (const header of ('optional' in tab ? tab.optional : []) as readonly string[]) {
			const index = find(header);
			if (index >= 0) found[header] = index;
			else if (hasHeaderError && spillSet.has(header)) missingSpills.push(header);
		}
		columns[key] = found;
		spillErrors.push(...matchSpillErrors(key, tab.name, tab.headerRow, rawHeaders, found, missingSpills));
	}
	return { ok: true, columns, spillErrors };
}
