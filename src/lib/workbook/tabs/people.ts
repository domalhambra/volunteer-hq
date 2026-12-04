import { isBlank, isErrorValue, parseNumber, parsePhone } from '../cells';
import { SETUP_HEADER, TABS } from '../shape';
import { readTab, type Columns, type RowBase } from './common';
import type { Grid } from '../shape';

export type PersonRow = RowBase & {
	name: string;
	/** Digits only, or null when blank. */
	phone: string | null;
	/** Trimmed and lowercased. */
	email: string | null;
	status: string | null;
	lastContact: string | null;
	nextStep: string | null;
	ankitsCategory: string | null;
	volunteerProspect: boolean | null;
	wantsToPetitionNear: string | null;
	homeQuadrant: string | null;
	homeAddress: string | null;
	zip: string | null;
	dcResident: boolean | null;
	notes: string | null;
	ward: number | null;
	listYear: number | null;
	vanId: string | null;
	unit: string | null;
	dropOffInstructions: string | null;
	usualDays: string | null;
	usualTimes: string | null;
	/**
	 * The Setup form is on file (D12): "Setup form on file" reads Yes or Staff.
	 * A workbook without that column: Onboarded holds a date or anything typed.
	 */
	setupOnFile: boolean;
};

export function parsePeople(grid: Grid, columns: Columns) {
	const tab = TABS.people;
	return readTab<PersonRow>(tab.name, grid, tab.headerRow, columns, (r) => {
		const name = r.text('Name');
		if (!name) {
			r.problem('no-name', 'Name');
			return null;
		}
		const phone = parsePhone(r.cell('Best phone'));
		if (phone.digits && phone.short) r.problem('short-phone', 'Best phone');
		return {
			...r.base(),
			name,
			phone: phone.digits || null,
			email: r.text('Email')?.toLowerCase() ?? null,
			status: r.text('Status'),
			lastContact: r.quietDate('Last contact'),
			nextStep: r.text('Next step'),
			ankitsCategory: r.text("Ankit's category"),
			volunteerProspect: r.yes('Volunteer prospect'),
			wantsToPetitionNear: r.text('Wants to petition near'),
			homeQuadrant: r.text('Home quadrant'),
			homeAddress: r.text('Home address'),
			zip: r.text('ZIP'),
			dcResident: r.yes('DC resident'),
			notes: r.text('Notes'),
			ward: parseNumber(r.cell('Ward')),
			listYear: parseNumber(r.cell('List year')),
			vanId: r.text('VAN ID'),
			unit: r.text('Unit'),
			dropOffInstructions: r.text('Drop-off instructions'),
			usualDays: r.text('Usual days'),
			usualTimes: r.text('Usual times'),
			setupOnFile: setupOnFile(r)
		};
	});
}

function setupOnFile(r: { has(h: string): boolean; text(h: string): string | null; cell(h: string): unknown }): boolean {
	if (r.has(SETUP_HEADER)) return ['yes', 'staff'].includes((r.text(SETUP_HEADER) ?? '').toLowerCase());
	const onboarded = r.cell('Onboarded') as Parameters<typeof isBlank>[0];
	return !isBlank(onboarded) && !isErrorValue(onboarded);
}
