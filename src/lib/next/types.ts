/**
 * What the new look's screens show (the trial under `/next`). The loaders in
 * `src/lib/server/next/` make these; the pages only draw them. Every word a
 * page shows about a person or a task is made on the server, so a page works
 * without JavaScript.
 */
import type { TaskForm } from './saves';

export type StepId = 'new' | 'talked' | 'needs_sheets' | 'ready' | 'waiting_report' | 'sheets_coming' | 'being_counted' | 'done_ask_again' | 'resting';

/** The eight steps. A step is always written with its number. `resting` is not a step. */
export const STEPS: readonly { id: StepId; n: number; name: string; heading: string }[] = [
	{ id: 'new', n: 1, name: 'New VHQ Signup', heading: 'New VHQ Signups' },
	{ id: 'talked', n: 2, name: 'Contacted, But Not Booked Yet', heading: 'Contacted, But Not Booked Yet' },
	{ id: 'needs_sheets', n: 3, name: 'Booked, But Needs Sheets', heading: 'Booked, But Needs Sheets' },
	{ id: 'ready', n: 4, name: 'Ready For Their Shift With Sheets', heading: 'Ready For Their Shift With Sheets' },
	{ id: 'waiting_report', n: 5, name: 'Receiving the After-Shift Report', heading: 'Receiving the After-Shift Report' },
	{ id: 'sheets_coming', n: 6, name: 'Returning Sheets and Signatures to the Campaign', heading: 'Returning Sheets and Signatures to the Campaign' },
	{ id: 'being_counted', n: 7, name: 'Signatures Being Counted', heading: 'Signatures Being Counted' },
	{ id: 'done_ask_again', n: 8, name: 'Shift Completed, Rebook', heading: 'Shift Completed, Rebook' }
];
export const RESTING = 'Temporarily Unavailable';

/** A label and its value, side by side: "Reported" "38 signatures". `open` marks what still has to happen. */
export type Fact = { label: string; value: string; open?: boolean; href?: string };

export type Who = { key: string; name: string; href: string; phone: string | null; email: string | null };

/** Where a hand-off of sheets is, read from the Sheet log's own cells. */
export type HandOff = {
	sheets: 'blank' | 'completed';
	/** nobody: no name on record. planned: a name, and the day is ahead. unconfirmed: the day came and nobody wrote that the sheets arrived. done: the log has the day. */
	state: 'nobody' | 'planned' | 'unconfirmed' | 'done';
	from: string;
	to: string;
	/** "Omar Haddad is going to deliver 10 blank sheets by Saturday, Jan 16." */
	words: string;
	/** Set when a runner holds the completed sheets on the way to the campaign. */
	held?: { by: string; since: string } | null;
};

export type Task = {
	id: string;
	who: Who | null;
	/** "Get Bram Sato’s signature count" */
	title: string;
	/** One line under the title, or empty. */
	sub: string;
	step: StepId | null;
	/** The button that finishes or opens the work: "Enter Signature Report". Title Case. Saves nothing in the trial. */
	action: string;
	/** True when one press would finish the task, so the button gets the tick box. */
	finishes: boolean;
	/** What an organizer needs in front of them once the task is open. */
	facts: Fact[];
	/** The organizer's or the volunteer's own words, with where they came from. */
	note: { text: string; from: string } | null;
	handOff: HandOff | null;
	/** The form that finishes the task. Left out: the button has nothing to save yet. */
	form?: TaskForm | null;
};

/** One row of the checklist: one task, or the same job for several people folded into one. */
export type Job = {
	id: string;
	/** "Follow up with 6 volunteers", or the task's own title when there is one. */
	title: string;
	sub: string;
	/** Set when every task in the job is at the same step. */
	step: StepId | null;
	/** "Show All 6", "Show 5 Shifts", or the task's own action. */
	button: string;
	tasks: Task[];
};

export type SectionId = 'calls' | 'messages' | 'blank_sheets' | 'completed_sheets' | 'sheets_to_count' | 'rebook' | 'open_shifts';
export type Section = {
	id: SectionId;
	title: string;
	/** Tasks, not jobs. */
	count: number;
	/** Blank sheets go out (dashed outline), completed sheets come back (filled). Null: a plain heading. */
	sheets: 'blank' | 'completed' | null;
	/** "You" → "Volunteers". One word: who has the sheets now. */
	flow: string[];
	jobs: Job[];
};

/** Someone at the picked step with nothing for the organizer to do. */
export type AtStep = { who: Who; facts: Fact[] };

export type Today = {
	/** "Thursday, January 14" */
	day: string;
	step: StepId | null;
	sections: Section[];
	others: { title: string; people: AtStep[] } | null;
	totals: { label: string; n: number | null; note: string }[];
};

export type PersonRow = {
	who: Who;
	quadrant: string | null;
	/** People's Priority reads 1 (or 1 High). */
	star: boolean;
	step: StepId;
	facts: Fact[];
	followUp?: { due: string; how: 'call' | 'email' | 'text'; text: string } | null;
};
export type PeopleFilters = { q: string; step: StepId | null; ward: string | null; missing: 'phone' | 'email' | 'either' | null; stars: boolean };
export type People = {
	total: number;
	filters: PeopleFilters;
	wards: string[];
	/** Priority volunteers first, then each step in order, then Temporarily Unavailable. Empty groups are left out. */
	groups: { id: 'stars' | StepId; heading: string; count: number; people: PersonRow[] }[];
};

/**
 * One row of a profile that opens: "Blank Sheets", "2 shifts still need blank sheets".
 * With no lines there is nothing to open, so the row is plain text and `summary` says when it will open.
 */
export type Part = {
	id: 'steps' | 'shift' | 'blank' | 'report' | 'completed' | 'signatures' | 'emails' | 'follow_up';
	title: string;
	summary: string;
	lines: Fact[];
	form?: TaskForm | null;
};
export type Profile = {
	who: Who;
	quadrant: string | null;
	address: string | null;
	star: boolean;
	runner: boolean;
	step: StepId;
	/** "Wards 3 and 6" */
	wards: string | null;
	canWork: string | null;
	next: Task[];
	/** What the person is waiting for, when there is no task: one sentence. */
	waiting: string | null;
	parts: Part[];
	notes: { text: string; from: string }[];
};
