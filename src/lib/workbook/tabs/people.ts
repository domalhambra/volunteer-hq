import { parseNumber, parsePhone } from '../cells';
import { BUDDY_HEADER, LINK_HEADER, RUNNER_HEADER, SETUP_HEADER, SETUP_HEADER_OLD, SETUP_ON_FILE, TABS, WELCOME_HEADER } from '../shape';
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
	 * The Onboarding form is on file (D12): "Onboarding form on file" (People column V; "Setup form on file" before 2026-12-07)
	 * reads Yes, Staff or "Staff, not needed". A workbook without that column has no one on file.
	 */
	setupOnFile: boolean;
	/** People's "Requested buddy", as typed; null when blank or the column is missing. */
	requestedBuddy: string | null;
	/** People's "Runner" reads Yes (spec 7). A workbook without that column has no runners. */
	runner: boolean;
	/** People's "Web app link" as it stands: null without that column, '' when blank. The app writes it; it is never stored. */
	webAppLink: string | null;
	/** People's "Welcome email sent", as the script stamped it; null when blank or the column is missing. The app never writes it. */
	welcomeSent: string | null;
};

export function parsePeople(grid: Grid, columns: Columns) {
	const tab = TABS.people;
	return readTab<PersonRow>(tab.name, grid, tab.headerRow, columns, (r) => {
		const name = r.text('Name');
		if (!name) {
			r.problem('no-name', 'Name');
			return null;
		}
		// Phone (Best phone before 2026-12-08): `locate` finds either, under Phone.
		const phone = parsePhone(r.cell('Phone'));
		if (phone.digits && phone.short) r.problem('short-phone', 'Phone');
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
			dcResident: dcResident(r.text('DC resident'), r.yes('DC resident')),
			notes: r.text('Notes'),
			ward: parseNumber(r.cell('Ward')),
			listYear: parseNumber(r.cell('List year')),
			vanId: r.text('VAN ID'),
			unit: r.text('Unit'),
			dropOffInstructions: r.text('Drop-off instructions'),
			usualDays: r.text('Usual days'),
			usualTimes: r.text('Usual times'),
			setupOnFile: setupOnFile(r),
			requestedBuddy: r.has(BUDDY_HEADER) ? r.text(BUDDY_HEADER) : null,
			runner: r.has(RUNNER_HEADER) && r.yes(RUNNER_HEADER) === true,
			webAppLink: r.has(LINK_HEADER) ? (r.text(LINK_HEADER) ?? '') : null,
			welcomeSent: r.has(WELCOME_HEADER) ? r.text(WELCOME_HEADER) : null
		};
	});
}

/** "N, registered" (a registered non-resident circulator, 2026-12-08) is not a DC resident; else Y or N as `parseYes` reads it. */
function dcResident(text: string | null, yes: boolean | null): boolean | null {
	if (text && /^n\s*,\s*registered$/i.test(text.trim())) return false;
	return yes;
}

/** Fails closed: a missing column means no one is on file. The new name wins when both are there. */
function setupOnFile(r: { has(h: string): boolean; text(h: string): string | null }): boolean {
	const header = r.has(SETUP_HEADER) ? SETUP_HEADER : r.has(SETUP_HEADER_OLD) ? SETUP_HEADER_OLD : null;
	if (!header) return false;
	return SETUP_ON_FILE.includes((r.text(header) ?? '').trim().toLowerCase());
}
