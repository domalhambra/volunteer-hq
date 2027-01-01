import type { Cell, Grid } from '../shape';
import { EMAILS, type TemplateKey } from '../../schedule/templates';

/**
 * The workbook's optional Email templates tab: column A names a line ("setup subject",
 * "setup email"), column C holds its text. Rows are found by column A, never by position,
 * so a moved row or a note between two emails changes nothing.
 */
export const EMAIL_TEMPLATES = { name: 'Email templates' } as const;

/** The mode cell on Email templates: strictly Off, Draft or Send, else null. */
export type TemplateMode = 'off' | 'draft' | 'send';

/** One email as typed: `row` is the 1-based sheet row of its subject line. */
export type EmailTemplateRow = {
	key: TemplateKey;
	row: number;
	subject: string;
	body: string;
	mode: TemplateMode | null;
};

const norm = (c: Cell | undefined) => String(c ?? '').trim().toLowerCase();
/** Carriage returns out, each line's end trimmed. */
const text = (c: Cell | undefined) =>
	String(c ?? '')
		.replace(/\r/g, '')
		.split('\n')
		.map((l) => l.trimEnd())
		.join('\n');

const parseMode = (c: Cell | undefined): TemplateMode | null => {
	const v = norm(c);
	return v === 'off' || v === 'draft' || v === 'send' ? v : null;
};

export function readEmailTemplates(grid: Grid | undefined): EmailTemplateRow[] {
	const rows = grid ?? [];
	const first = (label: string) => rows.findIndex((cells) => norm(cells[0]) === label);
	const modeOf = (key: TemplateKey): TemplateMode | null => {
		const m = first(`${key} mode`);
		let cell: Cell | undefined = m >= 0 ? rows[m][2] : undefined;
		if (key === 'booked-scheduled' && (cell === undefined || String(cell ?? '').trim() === '')) {
			const booked = first('booked mode');
			cell = booked >= 0 ? rows[booked][2] : undefined;
		}
		return parseMode(cell);
	};
	const out: EmailTemplateRow[] = [];
	for (const key of Object.keys(EMAILS) as TemplateKey[]) {
		const s = first(`${key} subject`);
		const b = first(`${key} email`);
		if (s < 0 || b < 0) continue;
		out.push({ key, row: s + 1, subject: text(rows[s][2]), body: text(rows[b][2]), mode: modeOf(key) });
	}
	return out;
}
