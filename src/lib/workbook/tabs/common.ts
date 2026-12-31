import {
	isBlank,
	isBlankRow,
	parseDate,
	parseFullYearTextDate,
	parseNumber,
	parseText,
	parseTimeRange,
	parseYes
} from '../cells';
import { COMPUTED, ID_HEADER, NOT_COUNTED, TABS, type Cell, type Grid, type TabKey } from '../shape';

export type ProblemKind =
	| 'date-as-text'
	| 'date-unreadable'
	| 'time-unreadable'
	| 'short-phone'
	| 'bad-email'
	| 'no-name'
	| 'no-date'
	| 'unknown-person'
	| 'unknown-place'
	| 'unknown-stack'
	| 'same-name-twice'
	| 'same-id-twice'
	| 'no-id'
	| 'no-id-column'
	| 'double-booked'
	| 'over-spots'
	| 'spots-mismatch'
	| 'unknown-status'
	| 'week-not-monday'
	| 'event-other-day'
	| 'unknown-type'
	| 'unknown-buddy'
	| 'unknown-buddy-word'
	| 'template-blank'
	| 'template-unknown'
	| 'template-unfit'
	| 'template-subject-lines'
	| 'template-needs'
	| 'template-missing'
	| 'formula-spill';

/** `row` is the 1-based sheet row and `column` the exact header text. A problem never holds a cell value. */
export type Problem = { tab: string; row: number; kind: ProblemKind; column?: string };

/** `sheetId` is the row's hidden ID cell, trimmed; null when the tab has no ID column or the cell is blank. */
export type RowBase = { sourceRow: number; original: Cell[]; sheetId: string | null };

export type TabResult<Row> = { rows: Row[]; problems: Problem[]; rowsIn: number };

export type Columns = Record<string, number>;

/** One row, read by header text. Missing cells and short rows read as null. */
export class RowReader {
	constructor(
		private readonly tab: string,
		readonly sourceRow: number,
		readonly original: Cell[],
		private readonly columns: Columns,
		private readonly problems: Problem[]
	) {}

	/** The tab has this column. An optional header may be missing. */
	has(header: string): boolean {
		return header in this.columns;
	}
	cell(header: string): Cell {
		return this.original[this.columns[header]] ?? null;
	}
	text(header: string) {
		return parseText(this.cell(header));
	}
	number(header: string) {
		return parseNumber(this.cell(header));
	}
	yes(header: string) {
		return parseYes(this.cell(header));
	}
	base(): RowBase {
		return { sourceRow: this.sourceRow, original: this.original, sheetId: this.text(ID_HEADER) };
	}
	problem(kind: ProblemKind, column: string) {
		this.problems.push({ tab: this.tab, row: this.sourceRow, kind, column });
	}
	/**
	 * Text or an impossible number is a problem, blank is null. Unambiguous
	 * `YYYY-MM-DD` or US `M/D/YYYY` text dates keep the `date-as-text` problem
	 * while returning ISO so the row is not dropped.
	 */
	softDate(header: string): string | null {
		const date = parseDate(this.cell(header));
		if (date.ok) return date.iso;
		if (date.kind === 'date-as-text') {
			this.problem('date-as-text', header);
			return parseFullYearTextDate(this.cell(header));
		}
		if (date.kind !== 'blank') this.problem(date.kind, header);
		return null;
	}
	/**
	 * A date the row cannot be placed without. Text is `date-as-text`, an
	 * impossible number `date-unreadable`, blank `no-date`; each returns null.
	 */
	requiredDate(header: string): string | null {
		if (isBlank(this.cell(header))) {
			this.problem('no-date', header);
			return null;
		}
		return this.softDate(header);
	}
	/**
	 * A required week-of date. A date that is not a Monday moves back to the
	 * Monday of its week and is listed as `week-not-monday`; the row is still placed.
	 */
	weekOf(header: string): string | null {
		const date = this.requiredDate(header);
		if (!date) return null;
		const day = new Date(date + 'T00:00:00Z').getUTCDay();
		if (day === 1) return date;
		this.problem('week-not-monday', header);
		return new Date(Date.parse(date + 'T00:00:00Z') - ((day + 6) % 7) * 86_400_000).toISOString().slice(0, 10);
	}
	/** Quiet date for columns where text is not a problem. */
	quietDate(header: string): string | null {
		const date = parseDate(this.cell(header));
		return date.ok ? date.iso : null;
	}
	/** A time range the row cannot be placed without: blank or unreadable is `time-unreadable`. */
	requiredTime(header: string): { start: string; end: string } | null {
		if (isBlank(this.cell(header))) {
			this.problem('time-unreadable', header);
			return null;
		}
		return this.time(header);
	}
	/** A time range: unreadable is a problem, blank is null. */
	time(header: string): { start: string; end: string } | null {
		const time = parseTimeRange(this.cell(header));
		if (time.ok) return { start: time.start, end: time.end };
		if (time.kind === 'time-unreadable') this.problem('time-unreadable', header);
		return null;
	}
}

const KEY_OF: Record<string, TabKey> = Object.fromEntries(
	(Object.keys(TABS) as TabKey[]).map((key) => [TABS[key].name, key])
);

/**
 * The columns that decide whether a row is blank: the tab's read headers less
 * the computed ones. Columns outside these (form settings, the workbook's own
 * formulas, columns with no header) never make a row count.
 */
export function countedColumns(tab: string, _grid: Grid, _headerRow: number, columns: Columns): number[] {
	const key = KEY_OF[tab];
	const skip = [...(COMPUTED[key] ?? []), ...(NOT_COUNTED[key] ?? [])];
	return Object.entries(columns)
		.filter(([header]) => !skip.includes(header))
		.map(([, index]) => index);
}

/**
 * Walks the rows below the header row. Blank rows (see `isBlankRow` and
 * `countedColumns`) are skipped and not counted.
 * `read` returns the placed row, or null when the row cannot be placed.
 */
export function readTab<Row>(
	tab: string,
	grid: Grid,
	headerRow: number,
	columns: Columns,
	read: (r: RowReader) => Row | null
): TabResult<Row> {
	const rows: Row[] = [];
	const problems: Problem[] = [];
	let rowsIn = 0;
	const counted = countedColumns(tab, grid, headerRow, columns);
	grid.slice(headerRow).forEach((original, i) => {
		if (isBlankRow(original, counted)) return;
		rowsIn += 1;
		const row = read(new RowReader(tab, headerRow + i + 1, original, columns, problems));
		if (row) rows.push(row);
	});
	return { rows, problems, rowsIn };
}
