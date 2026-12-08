import { parseSpots, parseStartOnly, parseStatus, type Status } from '../cells';
import { TABS, WANTS_BUDDY_HEADER, type Grid } from '../shape';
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
	confirmed: boolean | null;
	signatures: number | null;
	notes: string | null;
	campaignContact: string | null;
	retriever: string | null;
	deliverer: string | null;
	withCirculator: number | null;
	inFieldHands: number | null;
	validated: number | null;
	/** Wants a buddy: Yes is true, No is false; blank, other words or no column is null. */
	wantsBuddy: boolean | null;
};

/**
 * A row with a text or blank date, an unreadable time or an unknown status is listed as a
 * problem and not placed. Tentative with the Confirmed box ticked becomes
 * confirmed; otherwise Status alone decides.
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
		const confirmed = r.yes('Confirmed');
		if (status === 'booked' && confirmed === true) status = 'confirmed';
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
			confirmed,
			signatures: r.number('Signatures'),
			notes: r.text('Notes'),
			campaignContact: r.text('Campaign contact'),
			retriever: r.text('Retriever'),
			deliverer: r.text('Deliverer'),
			withCirculator: r.number('With circulator'),
			inFieldHands: r.number('In field hands'),
			validated: r.number('Validated'),
			wantsBuddy: r.has(WANTS_BUDDY_HEADER) ? r.yes(WANTS_BUDDY_HEADER) : null
		};
	});
}
