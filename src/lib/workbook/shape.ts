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

/** People's column the workbook's Welcome email script stamps ("Sent 2026-12-08", "Drafted ...", "Not sent: no email"). Optional; the app only reads it. */
export const WELCOME_HEADER = 'Welcome email sent';

/** The answers in that column that mean on file, lowercased. The workbook's own staff answer is "Staff, not needed". */
export const SETUP_ON_FILE = ['yes', 'staff', 'staff, not needed', 'not needed'];

/** People's column for a buddy request: the name as typed. Shifts' column of the same name is a lookup of it. */
export const BUDDY_HEADER = 'Requested buddy';

/**
 * Shifts' column for a volunteer who wants a buddy on that shift: Yes or No. The
 * app writes it in a synced group when the volunteer books; optional, and a
 * workbook without it reads and books as before. The name stays in Requested buddy.
 */
export const WANTS_BUDDY_HEADER = 'Wants a buddy';

/**
 * Shifts' one buddy column (2026-12-08): "Wants one", or the People name of the
 * buddy asked for. Optional; without it the app reads and writes Wants a buddy.
 */
export const BUDDY_COLUMN = 'Buddy';

/** The Buddy cell's words for "wants a buddy, nobody named yet". */
export const WANTS_ONE = 'Wants one';

/** Shifts' hidden Stack ID: the Sheet log ID (column A) of the stack this shift's signatures go on. Optional. */
export const STACK_ID_HEADER = 'Stack ID';

/**
 * Headers renamed by the pipeline restructure (2026-12-08), per tab: the new
 * header to its old names. A read or a write accepts either, and the column is
 * known by the new name. Phase 4 drops the old names.
 */
export const HEADER_ALIASES: Record<string, Record<string, readonly string[]>> = {
	People: { Phone: ['Best phone'] },
	Shifts: {
		'Signatures reported': ['With circulator'],
		'Day-before call': ['Confirmed'],
		Caller: ['Deliverer']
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
			'Collect next'
		],
		// Onboarding form on file (column V; "Setup form on file" before 2026-12-07) is read when the workbook has it. Without it no one is on file, so a synced group books no one.
		// Onboarded leaves in phase 4 of the pipeline restructure (2026-12-08); read while it is there.
		optional: [SETUP_HEADER, SETUP_HEADER_OLD, LINK_HEADER, ID_HEADER, BUDDY_HEADER, RUNNER_HEADER, WELCOME_HEADER, 'Onboarded']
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
		// Sheets plan and Return plan carry the booking's sheets plan both ways
		// (W14); a workbook without them reads and writes as before. Wants a buddy
		// is the volunteer's Yes or No from booking (2026-12-07 call).
		// The pipeline restructure (2026-12-08) drops or renames the rest: they are
		// read while they are there, and a workbook without them reads. Buddy is
		// "Wants one" or a People name; Stack ID is the Sheet log ID of the stack
		// the shift's signatures go on.
		optional: [
			'Start',
			ID_HEADER,
			'Sheets plan',
			'Return plan',
			WANTS_BUDDY_HEADER,
			BUDDY_COLUMN,
			STACK_ID_HEADER,
			'Wants to petition near',
			'Day-before call',
			'Signatures',
			'Campaign contact',
			'Retriever',
			'Caller',
			'In field hands',
			'Validated'
		]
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
		optional: [PRIORITY_HEADER, STATUS_HEADER]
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
			'Plan to deliver',
			'Delivered on',
			'Who delivers',
			'Deliver to',
			'Due back',
			'Picked up on',
			'Who picks up',
			'Pick up at',
			'Signatures counted',
			'Signatures verified',
			'Notes'
		],
		// Status: the workbook fills it; the app works the stage out itself.
		// Reported on shifts is a formula over Shifts (2026-12-08). The other four
		// leave in phase 4 of the pipeline restructure; read while they are there.
		optional: ['Status', 'Reported on shifts', 'Signatures reported', 'Reported on', 'Petition Keeper', 'Keeper received on']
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
/** Tabs read only when present (2026-12-08): My usual days on People replaces Availability, which leaves in phase 4. */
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
