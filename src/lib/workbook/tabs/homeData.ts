import type { Cell, Grid } from '../shape';
import { parseDate, parseNumber, parseText } from '../cells';

/**
 * The workbook's hidden Home data tab: the history of the signature counts typed
 * on Home (one row per change, logged by the workbook's own script), Home's
 * current typed counts, and Home's Settings, each mirrored there by formula.
 * Optional: a workbook without the tab, or without a block's headers, reads as
 * before, with that block empty. Columns are found by header text, never by position.
 */
export const HOME_DATA = {
	name: 'Home data',
	history: ['When', 'Source', 'With circulator', 'In field hands', 'Validated', 'Total', 'Change', 'Note'],
	now: ['Source now', 'Now with circulator', 'Now in field hands', 'Now validated', 'Now as of'],
	settings: ['Setting', 'Value'],
	/** The hidden key beside each Setting (L-80), so Lea can retype a Setting's label. */
	settingKey: 'Setting key'
} as const;

/** One logged change to a typed count. `change` is null on a starting point, which counts in no week. */
export type CountChange = { row: number; on: string; source: string; withCirculator: number; inFieldHands: number; validated: number; change: number | null };
/** One typed count as it stands on Home now. */
export type CountSource = { row: number; source: string; withCirculator: number; inFieldHands: number; validated: number; asOf: string | null };
/** Home's Settings, by the hidden key beside each one (or, for one deploy, the words in its Setting column). */
export type HomeSettings = {
	goal: number | null;
	deadline: string | null;
	weeklyGoal: number | null;
	campaignStart: string | null;
	campaignEnd: string | null;
	overdueDays: number | null;
};
export type HomeData = { changes: CountChange[]; sources: CountSource[]; settings: HomeSettings };

const norm = (c: Cell | undefined) => String(c ?? '').trim().toLowerCase();
const date = (c: Cell | undefined) => {
	const d = parseDate(c);
	return d.ok ? d.iso : null;
};
const n0 = (c: Cell | undefined) => parseNumber(c) ?? 0;

/** The hidden Setting keys (L-80, Dec 10), to the field each fills. Matched exactly, any case. */
const SETTING_KEYS = new Map<string, keyof HomeSettings>([
	['goal', 'goal'],
	['deadline', 'deadline'],
	['weekly', 'weeklyGoal'],
	['start', 'campaignStart'],
	['end', 'campaignEnd'],
	['overdue', 'overdueDays']
]);
// TODO D9-57 (2026-12-10): remove after the live key column. Read only when the tab has no Setting key column.
/** The Setting words Home uses, to the field each fills. Matched by how a label starts. */
const SETTING_WORDS: [RegExp, keyof HomeSettings][] = [
	[/^signature goal/, 'goal'],
	[/^goal deadline/, 'deadline'],
	[/^weekly goal/, 'weeklyGoal'],
	[/^campaign start/, 'campaignStart'],
	[/^campaign end/, 'campaignEnd'],
	[/overdue/, 'overdueDays']
];
const DATES: (keyof HomeSettings)[] = ['deadline', 'campaignStart', 'campaignEnd'];

export function readHomeData(grid: Grid | undefined): HomeData | null {
	if (!grid?.length) return null;
	const head = (grid[0] ?? []).map(norm);
	const col = (h: string) => head.indexOf(h.toLowerCase());
	const block = (headers: readonly string[]) => {
		const at = headers.map(col);
		return at.every((i) => i >= 0) ? at : null;
	};
	const h = block(HOME_DATA.history);
	const now = block(HOME_DATA.now);
	const s = block(HOME_DATA.settings);
	const keyAt = col(HOME_DATA.settingKey);
	if (!h && !now && !s) return null;
	const changes: CountChange[] = [];
	const sources: CountSource[] = [];
	const settings: HomeSettings = { goal: null, deadline: null, weeklyGoal: null, campaignStart: null, campaignEnd: null, overdueDays: null };
	grid.slice(1).forEach((cells, i) => {
		const row = i + 2;
		if (h) {
			const on = date(cells[h[0]]);
			const source = parseText(cells[h[1]]);
			const note = norm(cells[h[7]]);
			if (on && source)
				changes.push({
					row,
					on,
					source,
					withCirculator: n0(cells[h[2]]),
					inFieldHands: n0(cells[h[3]]),
					validated: n0(cells[h[4]]),
					change: note.startsWith('starting point') ? null : parseNumber(cells[h[6]])
				});
		}
		if (now) {
			const source = parseText(cells[now[0]]);
			if (source)
				sources.push({ row, source, withCirculator: n0(cells[now[1]]), inFieldHands: n0(cells[now[2]]), validated: n0(cells[now[3]]), asOf: date(cells[now[4]]) });
		}
		if (s) {
			let field: keyof HomeSettings | undefined;
			if (keyAt >= 0) field = SETTING_KEYS.get(norm(cells[keyAt]));
			// TODO D9-57 (2026-12-10): remove after the live key column (the label fallback below).
			else field = SETTING_WORDS.find(([re]) => re.test(norm(cells[s[0]])))?.[1];
			if (field) (settings as Record<string, string | number | null>)[field] = DATES.includes(field) ? date(cells[s[1]]) : parseNumber(cells[s[1]]);
		}
	});
	return { changes, sources, settings };
}
