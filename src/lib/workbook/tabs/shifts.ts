import { parseSpots, parseStatus, type Status } from '../cells';
import { TABS, type Grid } from '../shape';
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
	status: Status;
	wantsToPetitionNear: string | null;
	confirmed: boolean | null;
	signatures: number | null;
	notes: string | null;
	campaignContact: string | null;
	retriever: string | null;
	deliverer: string | null;
	withCirculator: boolean | null;
	inFieldHands: boolean | null;
	validated: boolean | null;
};

/**
 * A row with a text date, an unreadable time or an unknown status is listed as a
 * problem and not placed. Tentative with the Confirmed box ticked becomes
 * confirmed; otherwise Status alone decides.
 */
export function parseShifts(grid: Grid, columns: Columns) {
	const tab = TABS.shifts;
	return readTab<ShiftRow>(tab.name, grid, tab.headerRow, columns, (r) => {
		const date = r.softDate('Date');
		const time = r.time('Time');
		let status = parseStatus(r.cell('Status'));
		if (!status) r.problem('unknown-status', 'Status');
		const confirmed = r.yes('Confirmed');
		if (status === 'booked' && confirmed === true) status = 'confirmed';
		if (!date || !time || !status) return null;
		return {
			...r.base(),
			date,
			start: time.start,
			end: time.end,
			location: r.text('Location'),
			spots: parseSpots(r.cell('Spots')),
			volunteer: r.text('Volunteer'),
			status,
			wantsToPetitionNear: r.text('Wants to petition near'),
			confirmed,
			signatures: r.number('Signatures'),
			notes: r.text('Notes'),
			campaignContact: r.text('Campaign contact'),
			retriever: r.text('Retriever'),
			deliverer: r.text('Deliverer'),
			withCirculator: r.yes('With circulator'),
			inFieldHands: r.yes('In field hands'),
			validated: r.yes('Validated')
		};
	});
}
