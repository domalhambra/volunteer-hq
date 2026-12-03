/** Parses CSV text: commas, double quotes with "" inside, CRLF or LF. Returns rows of cells. */
export function parseCsv(text: string): string[][] {
	const rows: string[][] = [];
	let row: string[] = [];
	let cell = '';
	let quoted = false;
	const src = text.replace(/^﻿/, '');
	for (let i = 0; i < src.length; i++) {
		const c = src[i];
		if (quoted) {
			if (c === '"' && src[i + 1] === '"') {
				cell += '"';
				i++;
			} else if (c === '"') quoted = false;
			else cell += c;
		} else if (c === '"') quoted = true;
		else if (c === ',') {
			row.push(cell);
			cell = '';
		} else if (c === '\n' || c === '\r') {
			if (c === '\r' && src[i + 1] === '\n') i++;
			row.push(cell);
			rows.push(row);
			row = [];
			cell = '';
		} else cell += c;
	}
	if (cell !== '' || row.length) {
		row.push(cell);
		rows.push(row);
	}
	return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

export const FIELDS = {
	name: 'Name',
	first: 'First name',
	last: 'Last name',
	email: 'Email',
	phone: 'Phone',
	home_address: 'Home address',
	zip: 'ZIP',
	home_quadrant: 'Part of town',
	notes: 'Notes',
	note: 'Keep as a note',
	skip: 'Leave out'
} as const;
export type Field = keyof typeof FIELDS;

/**
 * A first guess at each column. A column that names contributions or donations
 * is set to Leave out before the organizer sees it (spec section 10).
 */
export function guessField(header: string): Field {
	const h = header.trim().toLowerCase();
	if (/contribut|donat|amount|\$/.test(h)) return 'skip';
	if (/^(full )?name$/.test(h)) return 'name';
	if (/first/.test(h)) return 'first';
	if (/last|surname/.test(h)) return 'last';
	if (/e-?mail/.test(h)) return 'email';
	if (/phone|mobile|cell/.test(h)) return 'phone';
	if (/zip|postal/.test(h)) return 'zip';
	if (/address|street/.test(h)) return 'home_address';
	if (/quadrant|area|part of town|neighbo/.test(h)) return 'home_quadrant';
	if (/^notes?$/.test(h)) return 'notes';
	return 'note';
}
