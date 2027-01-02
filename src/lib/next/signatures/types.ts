/**
 * What the Signatures page (`/next/signatures`) shows: the bar of where every
 * reported signature is now, the lists behind each piece, Do Next task groups
 * in two sheet lanes, Sheets to Pick Up, Volunteers Collecting Next, signature
 * checker results by day (no volunteer names), shift records, and Runners.
 */
import type { TaskForm } from '../saves';
import type { HandOff, Task, Who } from '../types';

export type BarPieceKey = 'verified' | 'notValid' | 'toCheck' | 'missing' | 'toCount' | 'toPickUp';
export type BarPieceTone = 's4' | 'gone' | 's3' | 'muted' | 's2' | 's1';

export type SignaturesListKind = 'reported' | 'counted' | 'verified';
export type RecordFilterId = 'reported' | 'counted' | 'uncounted' | 'lower';

export type SignatureBarPiece = {
	key: BarPieceKey;
	tone: BarPieceTone;
	name: string;
	/** Title Case heading used when the piece is open. */
	heading: string;
	n: number;
	/** Plain-language explanation of what this piece represents. */
	why: string;
	/** Whether pressing this piece opens checker results (no names) rather than volunteers. */
	kind: 'checker' | 'unchecked' | 'volunteers';
};

export type BehindVolunteerRow = {
	id: string;
	bookingKey: string;
	who: Who;
	shift: string;
	way: string;
	reported: number | null;
	counted: number | null;
	n: number;
	carrier: string | null;
	/** Active task for this booking if one exists, so the organizer can act inline. */
	task: Task | null;
};

export type BehindPieceData = {
	key: BarPieceKey;
	rows: BehindVolunteerRow[];
	/** Signatures from other/earlier campaign records with no volunteer rows. */
	before: number;
	/** Plain-language summary of missing signatures grouped by carrier. */
	byCarrierNote: string | null;
};

export type CheckerResultRow = {
	id: string;
	date: string;
	/** Always carries its weekday, e.g. "Monday, Jan 11". */
	dayWords: string;
	checked: number;
	verified: number;
	notValid: number;
	recordedBy: string;
};

export type CheckerResultsData = {
	why: string;
	unchecked: number;
	uncheckedWords: string;
	rows: CheckerResultRow[];
	/** Earlier/other sources (keeper handoffs or Home count sources) with no batch row. */
	other: {
		label: string;
		checked: number;
		verified: number;
		notValid: number;
	} | null;
	totals: {
		checked: number;
		verified: number;
		notValid: number;
	};
};

export type SignaturesDoNextGroup = {
	id: 'in' | 'count' | 'report' | 'out';
	lane: 'in' | 'out';
	title: string;
	tasks: Task[];
};

export type PickUpRow = {
	bookingKey: string;
	who: Who;
	/** Plain-language summary of who holds the sheets now and how/when they return. */
	where: string;
	/** Null when the volunteer has not entered a Signature Report yet (left out of the total). */
	reported: number | null;
	wayBack: 'runner' | 'dropoff' | null;
	/** True when the volunteer holds the sheets and already has a plan that can be edited. */
	canChange: boolean;
	/** Inline form to edit pickup or hand-off plan, when applicable. */
	planForm: Extract<TaskForm, { kind: 'planCompleted' }> | null;
	/** Active task for this booking if one exists. */
	task: Task | null;
};

export type CollectingNextRow = {
	bookingKey: string;
	who: Who;
	/** Weekday + short date + start hour, e.g. "Thursday, Jan 14, 10 am". */
	when: string;
	placeName: string;
	/** Blank sheets status in plain words. */
	sheets: string;
	/** True when no pickup or delivery has been chosen yet. */
	needs: boolean;
	/** Inline form to choose pickup or delivery when needed. */
	planForm: Extract<TaskForm, { kind: 'planBlank' }> | null;
	/** Active task for this booking if one exists. */
	task: Task | null;
};

export type ShiftRecordRow = {
	bookingKey: string;
	who: Who;
	shiftDate: string;
	/** Weekday + short date + time range, e.g. "Wednesday, Jan 13, 7 to 9 pm". */
	shiftWhen: string;
	placeName: string;
	wards: string[];
	reported: number | null;
	/** Who recorded the reported number. */
	reportedBy: string | null;
	/** Counted total for this shift's stack (shown on the stack's first row; null if not counted or already shown on a shared stack). */
	counted: number | null;
	/** True whenever this shift's stack has been counted, even on secondary rows of a shared stack. */
	isCounted: boolean;
	/** Non-null when this shift shares one counted stack with other shifts. */
	sharedStackNote: string | null;
	/** Set when the shift is from before the Sheet log: where to check its signatures. */
	earlierNote: string | null;
	/** Unique stack key used to deduplicate counted totals across multi-shift stacks. */
	countedStackKey: string | null;
	/** Stack's full counted value (deduplicated by countedStackKey). */
	countedStackTotal: number | null;
	/** Who recorded the counted number. */
	countedBy: string | null;
	/** Missing signatures for this row (only on single-shift stacks where counted < reported). */
	fewer: number;
};

export type ShiftRecordsData = {
	rows: ShiftRecordRow[];
	wards: string[];
	/** Totals from Home count_source rows that have no individual shift rows. */
	other: {
		label: string;
		reported: number;
		counted: number;
	} | null;
	totalReported: number;
	totalCounted: number;
};

export type RunnerHoldingItem = {
	bookingKey: string;
	who: Who;
	shiftWhen: string;
	placeName: string;
	reported: number | null;
	sinceWords: string | null;
};

export type RunnerDeliveryItem = {
	bookingKey: string;
	who: Who;
	shiftWhen: string;
	placeName: string;
	blankCount: number;
	dueWords: string;
	state: HandOff['state'];
	address: string | null;
};

export type RunnerPickupItem = {
	bookingKey: string;
	who: Who;
	shiftWhen: string;
	placeName: string;
	reported: number | null;
	dueWords: string | null;
	where: string | null;
	state: HandOff['state'];
	address: string | null;
};

export type RunnerSummary = {
	id: string;
	name: string;
	role: 'team' | 'runner' | 'unmarked';
	who: Who | null;
	email: string | null;
	holding: RunnerHoldingItem[];
	deliveries: RunnerDeliveryItem[];
	pickups: RunnerPickupItem[];
	/** Same Task cards as Today's Checklist for this runner's active sheet runs. */
	tasks: Task[];
};

export type SignaturesPageData = {
	today: string;
	canChange: boolean;
	/** Exact totals matching Today's Checklist to the last signature. */
	totals: {
		reported: number;
		counted: number;
		verified: number | null;
	};
	/** Extra signatures counted above reported on one or more stacks/sources. */
	extra: number;
	/** Plain-language sentence when extra > 0. */
	extraWords: string | null;
	/** One sentence explaining why Reported differs from Counted. */
	reportedToCountedWhy: string;
	/** One sentence explaining why Counted differs from Verified. */
	countedToVerifiedWhy: string;
	/** All six bar pieces in canonical order. */
	pieces: SignatureBarPiece[];
	/** Volunteer rows behind missing, toCount, and toPickUp pieces. */
	behind: Record<'missing' | 'toCount' | 'toPickUp', BehindPieceData>;
	/** Do Next task groups split across Completed Sheets Coming In and Blank Sheets Going Out. */
	doNext: SignaturesDoNextGroup[];
	/** Completed sheets still to pick up (includes people with no report yet, left out of total). */
	pickUp: PickUpRow[];
	/** Count of pickUp rows with no Signature Report yet. */
	pickUpNoReportCount: number;
	/** Upcoming shifts collecting next. */
	collectingNext: CollectingNextRow[];
	/** Campaign-wide signature checker results by day, with no volunteer names. */
	checker: CheckerResultsData;
	/** Every reported/counted shift record with who recorded each number. */
	records: ShiftRecordsData;
	/** Runners (volunteers marked as runners, team organizers, and anyone else carrying sheets). */
	runners: RunnerSummary[];
	/** Initial URL query state so every view works without JavaScript. */
	initial: {
		piece: BarPieceKey | null;
		list: SignaturesListKind | null;
		filter: RecordFilterId;
		ward: string;
		q: string;
	};
};
