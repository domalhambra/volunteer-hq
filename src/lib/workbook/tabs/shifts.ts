import { parseAttendance, parseSpots, parseStartOnly, parseStatus, type Status } from '../cells';
import { norm } from '../keys';
import { BUDDY_COLUMN, STACK_ID_HEADER, TABS, WANTS_BUDDY_HEADER, WANTS_ONE, type Grid } from '../shape';
import { readTab, type Columns, type RowBase } from './common';

export type ShiftRow = RowBase & {
	date: string;
	start: string;
	end: string;
	/** Trimmed text as typed. Matching it to a place is Task 6's job. */
	location: string | null;
	/** The n in "1 of n", a number as is, or null. */
	spots: number | null;
	/** Trimmed text as typed. Matching it to a person is Task 6's job. */
	volunteer: string | null;
	/** Null for an open shift (no volunteer and no status). */
	status: Status | null;
	wantsToPetitionNear: string | null;
	/** Day-before call (Confirmed before 2026-12-08) as typed: Reached, Left message, or null. Never decides the status. */
	dayBeforeCall: string | null;
	signatures: number | null;
	notes: string | null;
	campaignContact: string | null;
	retriever: string | null;
	deliverer: string | null;
	withCirculator: number | null;
	inFieldHands: number | null;
	validated: number | null;
	/**
	 * Buddy (2026-12-08): "Wants one" or a name is true, blank null. Without that
	 * column, Wants a buddy: Yes is true, No is false; blank, other words or no column is null.
	 */
	wantsBuddy: boolean | null;
	/** The buddy named in Buddy, as typed; null for "Wants one", blank or no column. */
	buddyName: string | null;
	/** Stack ID: the Sheet log ID of the stack this shift's signatures go on; null when blank or no column. */
	stackId: string | null;
	/** Status Went is "came", No-show "no-show"; else null. */
	attendance: 'came' | 'no-show' | null;
};

/** Buddy first, else Wants a buddy. */
function buddyOf(r: { has(h: string): boolean; text(h: string): string | null; yes(h: string): boolean | null }) {
	if (r.has(BUDDY_COLUMN)) {
		const cell = r.text(BUDDY_COLUMN);
		if (!cell) return { wantsBuddy: null, buddyName: null };
		return { wantsBuddy: true, buddyName: norm(cell) === norm(WANTS_ONE) ? null : cell };
	}
	return { wantsBuddy: r.has(WANTS_BUDDY_HEADER) ? r.yes(WANTS_BUDDY_HEADER) : null, buddyName: null };
}

/**
 * A row with a text or blank date, an unreadable time or an unknown status is listed as a
 * problem and not placed. Status alone decides (2026-12-08): the Day-before call
 * column never turns Tentative into confirmed.
 */
export function parseShifts(grid: Grid, columns: Columns) {
	const tab = TABS.shifts;
	return readTab<ShiftRow>(tab.name, grid, tab.headerRow, columns, (r) => {
		const date = r.requiredDate('Date');
		// The Time formula shows only the Start when End is blank: a start-only shift, its end ''.
		const startOnly = parseStartOnly(r.cell('Time'));
		const time = startOnly ? { start: startOnly, end: '' } : r.requiredTime('Time');
		const volunteer = r.text('Volunteer');
		const statusCell = r.text('Status');
		let status: Status | null = parseStatus(statusCell);
		let unknown = false;
		if (statusCell && !status) {
			r.problem('unknown-status', 'Status');
			unknown = true;
		} else if (!statusCell && volunteer) {
			status = 'pencilled';
		}
		if (!date || !time || unknown) return null;
		return {
			...r.base(),
			date,
			start: time.start,
			end: time.end,
			location: r.text('Location'),
			spots: parseSpots(r.cell('Spots')),
			volunteer,
			status,
			wantsToPetitionNear: r.text('Wants to petition near'),
			dayBeforeCall: r.text('Day-before call'),
			signatures: r.number('Signatures'),
			notes: r.text('Notes'),
			campaignContact: r.text('Campaign contact'),
			retriever: r.text('Retriever'),
			// Caller (Deliverer before 2026-12-08): kept as read; no rule uses it as the sheets giver.
			deliverer: r.text('Caller'),
			// Signatures reported (With circulator before 2026-12-08).
			withCirculator: r.number('Signatures reported'),
			inFieldHands: r.number('In field hands'),
			validated: r.number('Validated'),
			...buddyOf(r),
			stackId: r.text(STACK_ID_HEADER),
			attendance: parseAttendance(r.cell('Status'))
		};
	});
}
