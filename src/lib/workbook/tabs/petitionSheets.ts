import { TABS, type Grid } from '../shape';
import { readTab, type Columns, type RowBase } from './common';

export type PetitionSheetRow = RowBase & {
	/** A text date is a problem and this is null; the row is still placed. */
	dateAsked: string | null;
	volunteer: string | null;
	homeAddress: string | null;
	homeQuadrant: string | null;
	zip: string | null;
	sheetsNeeded: number | null;
	whoDelivers: string | null;
	delivered: boolean | null;
	notes: string | null;
	whoPicksUp: string | null;
	nextPickup: string | null;
	signaturesOnHand: number | null;
	estimateAsOf: string | null;
};

export function parsePetitionSheets(grid: Grid, columns: Columns) {
	const tab = TABS.petitionSheets;
	return readTab<PetitionSheetRow>(tab.name, grid, tab.headerRow, columns, (r) => ({
		...r.base(),
		dateAsked: r.softDate('Date asked'),
		volunteer: r.text('Volunteer'),
		homeAddress: r.text('Home address'),
		homeQuadrant: r.text('Home quadrant'),
		zip: r.text('ZIP'),
		sheetsNeeded: r.number('Sheets needed'),
		whoDelivers: r.text('Who delivers'),
		delivered: r.yes('Delivered'),
		notes: r.text('Notes'),
		whoPicksUp: r.text('Who picks up'),
		nextPickup: r.quietDate('Next pickup'),
		signaturesOnHand: r.number('Signatures on hand (their estimate)'),
		estimateAsOf: r.quietDate('Estimate as of')
	}));
}
