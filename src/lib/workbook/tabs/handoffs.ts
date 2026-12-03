import { TABS, type Grid } from '../shape';
import { readTab, type Columns, type RowBase } from './common';

export type HandoffRow = RowBase & {
	date: string;
	whatHappened: string | null;
	/** The "Volunteer (sheet holder)" column, trimmed text as typed. */
	volunteer: string | null;
	handedByOrTo: string | null;
	sheets: number | null;
	signatures: number | null;
	where: string | null;
	notes: string | null;
};

export function parseHandoffs(grid: Grid, columns: Columns) {
	const tab = TABS.handoffs;
	return readTab<HandoffRow>(tab.name, grid, tab.headerRow, columns, (r) => {
		const date = r.requiredDate('Date');
		if (!date) return null;
		return {
			...r.base(),
			date,
			whatHappened: r.text('What happened'),
			volunteer: r.text('Volunteer (sheet holder)'),
			handedByOrTo: r.text('Handed by or to'),
			sheets: r.number('Sheets'),
			signatures: r.number('Signatures'),
			where: r.text('Where'),
			notes: r.text('Notes')
		};
	});
}
