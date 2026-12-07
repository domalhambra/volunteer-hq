import type { Cell, Grid } from '../shape';
import { EMAILS, type TemplateKey } from '../../schedule/templates';

/**
 * The workbook's optional Email templates tab: column A names a line ("setup subject",
 * "setup email"), column C holds its text. Rows are found by column A, never by position,
 * so a moved row or a note between two emails changes nothing.
 */
export const EMAIL_TEMPLATES = { name: 'Email templates' } as const;

/** One email as typed: `row` is the 1-based sheet row of its subject line. */
export type EmailTemplateRow = { key: TemplateKey; row: number; subject: string; body: string };

const norm = (c: Cell | undefined) => String(c ?? '').trim().toLowerCase();
/** Carriage returns out, each line's end trimmed. */
const text = (c: Cell | undefined) =>
	String(c ?? '')
		.replace(/\r/g, '')
		.split('\n')
		.map((l) => l.trimEnd())
		.join('\n');

export function readEmailTemplates(grid: Grid | undefined): EmailTemplateRow[] {
	const rows = grid ?? [];
	const first = (label: string) => rows.findIndex((cells) => norm(cells[0]) === label);
	const out: EmailTemplateRow[] = [];
	for (const key of Object.keys(EMAILS) as TemplateKey[]) {
		const s = first(`${key} subject`);
		const b = first(`${key} email`);
		if (s < 0 || b < 0) continue;
		out.push({ key, row: s + 1, subject: text(rows[s][2]), body: text(rows[b][2]) });
	}
	return out;
}
