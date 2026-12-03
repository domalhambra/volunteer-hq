import { parsePhone } from '../cells';
import { TABS, type Grid } from '../shape';
import { readTab, type Columns, type RowBase } from './common';

export type SignupAnswer = { question: string; answer: string };

export type SignupRow = RowBase & {
	name: string | null;
	/** Trimmed and lowercased. */
	email: string | null;
	/** Digits only, or null when blank. */
	phone: string | null;
	/** Every other non-blank cell, the question being the column's exact header text. */
	answers: SignupAnswer[];
};

const PHONE = 'Phone Number -- Only digits please';

/**
 * Shared by Signups, Phone & text signups and Form responses (raw). A row with
 * no name but an email or phone is placed; a row with none of the three is a
 * no-name problem and is not placed.
 */
export function parseSignups(tabName: string, grid: Grid, columns: Columns) {
	const tab = Object.values(TABS).find((t) => t.name === tabName);
	if (!tab) throw new Error(`Not a signup tab: ${tabName}`);
	const headers = grid[tab.headerRow - 1] ?? [];
	const located = new Set([columns['Full Name'], columns['Email'], columns[PHONE]]);
	return readTab<SignupRow>(tabName, grid, tab.headerRow, columns, (r) => {
		const name = r.text('Full Name');
		const email = r.text('Email')?.toLowerCase() ?? null;
		const phone = parsePhone(r.cell(PHONE)).digits || null;
		if (!name && !email && !phone) {
			r.problem('no-name', 'Full Name');
			return null;
		}
		const answers: SignupAnswer[] = [];
		r.original.forEach((cell, i) => {
			if (located.has(i)) return;
			if (cell === null || cell === undefined || (typeof cell === 'string' && !cell.trim())) return;
			answers.push({ question: String(headers[i] ?? ''), answer: String(cell).trim() });
		});
		return { ...r.base(), name, email, phone, answers };
	});
}
