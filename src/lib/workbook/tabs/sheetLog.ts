import {
	COLLECT_AT_HEADER,
	COLLECTED_HEADER,
	COLLECTION_HEADER,
	DELIVERY_INSTRUCTIONS_HEADER,
	FOR_SHIFT_HEADER,
	HANDOFF_HEADER,
	RUNNER_HAS_HEADER,
	SCHEDULED_HEADER,
	TABS,
	WHO_COLLECTS_HEADER,
	type Grid
} from '../shape';
import { readTab, type Columns, type RowBase } from './common';

/**
 * One Sheet log row: one stack of petition sheets, from the request to the
 * count and the check. A row with no Delivered on is a request waiting to go out.
 * Blank Handoff location and Collect at mean the circulator's home address.
 * The headers took Lea's step words on 2026-12-09; since the changeover cleanup
 * (D9-36, 2026-12-10) the old names are not read.
 */
export type SheetLogRow = RowBase & {
	/** The stamped ID (S0001 and on), trimmed; null when the cell is blank. */
	id: string | null;
	circulator: string | null;
	sheets: number | null;
	/** Drop-off/pickup scheduled (was Plan to deliver): typed by the organizer only, never written by the app (2026-12-09). */
	planToDeliver: string | null;
	deliveredOn: string | null;
	/** Text as typed; may be "Volunteer picks up". */
	whoDelivers: string | null;
	/** Handoff location (was Deliver to). */
	deliverTo: string | null;
	/** Delivery instructions (2026-12-09); null when blank or the tab has no such column. */
	deliveryInstructions: string | null;
	/** Collection scheduled (was Due back), as typed. Blank means Delivered on plus the overdue days; see `dueBack`. */
	dueBack: string | null;
	/** Collected on (was Picked up on). */
	pickedUpOn: string | null;
	/** Who collects (was Who picks up): text as typed; may be "Volunteer drops off". */
	whoPicksUp: string | null;
	/** Collect at (was Pick up at). */
	pickUpAt: string | null;
	/** Signatures reported, Reported on, Petition Keeper and Keeper received on left the Sheet log in phase 4 (2026-12-08): always null. */
	signaturesReported: number | null;
	/** Reported on shifts (2026-12-08): the workbook's sum of Shifts Signatures reported on the shifts naming this stack. */
	reportedOnShifts: number | null;
	reportedOn: string | null;
	signaturesCounted: number | null;
	petitionKeeper: string | null;
	keeperReceivedOn: string | null;
	signaturesVerified: number | null;
	notes: string | null;
	/** For shift (2026-12-11): the Shifts row ID a top-up row serves; null when blank or missing. */
	forShift: string | null;
	/** Runner has sheets on (2026-12-30): the day a runner took the completed sheets; null when blank or missing. */
	runnerHasOn: string | null;
};

/** Days a stack can be out before its pickup is overdue: the workbook's overdue setting. */
export const OVERDUE_DAYS = 7;

/** The day a stack is due back: Collection scheduled as typed, else Delivered on plus `OVERDUE_DAYS`, else null. */
export function dueBack(row: Pick<SheetLogRow, 'dueBack' | 'deliveredOn'>): string | null {
	if (row.dueBack) return row.dueBack;
	if (!row.deliveredOn) return null;
	return new Date(Date.parse(row.deliveredOn) + OVERDUE_DAYS * 86_400_000).toISOString().slice(0, 10);
}

/**
 * Reads the Sheet log. Every date is typed, so a date typed as words is a
 * problem; the row is still read, with that date blank. An optional column the
 * workbook does not have reads as null.
 */
export function parseSheetLog(grid: Grid, columns: Columns) {
	const tab = TABS.sheetLog;
	return readTab<SheetLogRow>(tab.name, grid, tab.headerRow, columns, (r) => ({
		...r.base(),
		id: r.text('ID'),
		circulator: r.text('Circulator'),
		sheets: r.number('Sheets'),
		planToDeliver: r.softDate(SCHEDULED_HEADER),
		deliveredOn: r.softDate('Delivered on'),
		whoDelivers: r.text('Who delivers'),
		deliverTo: r.text(HANDOFF_HEADER),
		deliveryInstructions: r.has(DELIVERY_INSTRUCTIONS_HEADER) ? r.text(DELIVERY_INSTRUCTIONS_HEADER) : null,
		dueBack: r.softDate(COLLECTION_HEADER),
		pickedUpOn: r.softDate(COLLECTED_HEADER),
		whoPicksUp: r.text(WHO_COLLECTS_HEADER),
		pickUpAt: r.text(COLLECT_AT_HEADER),
		signaturesReported: null,
		reportedOnShifts: r.has('Reported on shifts') ? r.number('Reported on shifts') : null,
		reportedOn: null,
		signaturesCounted: r.number('Signatures counted'),
		petitionKeeper: null,
		keeperReceivedOn: null,
		signaturesVerified: r.number('Signatures verified'),
		notes: r.text('Notes'),
		forShift: r.has(FOR_SHIFT_HEADER) ? r.text(FOR_SHIFT_HEADER) : null,
		runnerHasOn: r.has(RUNNER_HAS_HEADER) ? r.softDate(RUNNER_HAS_HEADER) : null
	}));
}
