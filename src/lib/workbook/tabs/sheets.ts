import { TABS, type Grid } from '../shape';
import { readTab, type Columns, type RowBase } from './common';

/**
 * One Sheets row: one circulator. It fills the same sheet request record the
 * old Petition sheets rows did. The address parts live on People, so the
 * request keeps only the delivery address; quadrant and ZIP are null.
 */
export type SheetsRow = RowBase & {
	/** From People's Onboarded: the day the circulator was set up. */
	dateAsked: string | null;
	volunteer: string | null;
	/** Delivery address; blank means the home address on People. */
	homeAddress: string | null;
	homeQuadrant: null;
	zip: null;
	whoDelivers: string | null;
	dateToDeliver: string | null;
	sheetsNeeded: number | null;
	/** Sum of Sheets on the log's out rows, as the workbook computes it. */
	sheetsGiven: number | null;
	/** Sheets given above zero. */
	delivered: boolean;
	notes: string | null;
	whoPicksUp: string | null;
	/** Date to pick up. */
	nextPickup: string | null;
	signaturesOnHand: number | null;
	estimateAsOf: string | null;
};

/**
 * Reads the Sheets table below its dashboard. Dates never make a problem: Onboarded
 * is a lookup no one types here, and the others are dates as the old tab read them.
 */
export function parseSheets(grid: Grid, columns: Columns) {
	const tab = TABS.sheets;
	return readTab<SheetsRow>(tab.name, grid, tab.headerRow, columns, (r) => {
		const sheetsGiven = r.number('Sheets given');
		return {
			...r.base(),
			dateAsked: r.quietDate('Onboarded'),
			volunteer: r.text('Circulator'),
			homeAddress: r.text('Delivery address'),
			homeQuadrant: null,
			zip: null,
			whoDelivers: r.text('Who delivers'),
			dateToDeliver: r.quietDate('Date to deliver'),
			sheetsNeeded: r.number('Sheets needed'),
			sheetsGiven,
			delivered: (sheetsGiven ?? 0) > 0,
			notes: r.text('Notes'),
			whoPicksUp: r.text('Who picks up'),
			nextPickup: r.quietDate('Date to pick up'),
			signaturesOnHand: r.number('Signatures on hand (their estimate)'),
			estimateAsOf: r.quietDate('Estimate as of')
		};
	});
}
