import { parseNumber, parsePhone } from '../cells';
import { norm } from '../keys';
import {
	BUDDY_COLUMN,
	BUDDY_NO,
	BUDDY_YES,
	CAN_DELIVER_HEADER,
	EMAIL_STATUS_HEADER,
	FOLLOW_UP_ON_HEADER,
	INTERACTION_NOTES_HEADER,
	LINK_HEADER,
	PRIORITY_HEADER,
	SETUP_HEADER,
	SETUP_HEADER_OLD,
	SETUP_ON_FILE,
	TABS,
	WELCOME_HEADER
} from '../shape';
import { readTab, type Columns, type RowBase, type RowReader } from './common';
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
	awayUntil: string | null;
	/** People's optional Priority column (e.g. "1 High" or "2 Medium"); null when blank or absent. */
	priority: string | null;
	/** People's optional Can deliver column (Yes/No); null when blank or absent. */
	canDeliver: boolean | null;
	/** People's optional Follow up on date; null when blank, unreadable, or absent. */
	followUpOn: string | null;
	/** People's optional Interaction notes text; null when blank or absent. */
	interactionNotes: string | null;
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
	/** People's Requested buddy left in phase 4 (2026-12-08): always null. */
	requestedBuddy: string | null;
	/** People's Buddy column (2026-12-10): Wants Buddy is true, No Buddy Wanted false; blank, no column or any other word is null (another word also lists as `unknown-buddy-word`). */
	wantsBuddy: boolean | null;
	/** People's "Web app link" as it stands: null without that column, '' when blank. The app writes it; it is never stored. */
	webAppLink: string | null;
	/** People's "Email Status" (or earlier "Welcome email sent"), as the script wrote it; null when blank or the column is missing. The app never writes it. */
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
		const phone = parsePhone(r.cell('Phone'));
		if (phone.digits && phone.short) r.problem('short-phone', 'Phone');
		const email = r.text('Email')?.toLowerCase() ?? null;
		if (email && !/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(email)) r.problem('bad-email', 'Email');
		return {
			...r.base(),
			name,
			phone: phone.digits || null,
			email,
			status: r.text('Status'),
			lastContact: r.quietDate('Last contact'),
			nextStep: r.text('Next step'),
			awayUntil: r.quietDate('Away until'),
			priority: r.text(PRIORITY_HEADER),
			canDeliver: r.has(CAN_DELIVER_HEADER) ? r.yes(CAN_DELIVER_HEADER) : null,
			followUpOn: r.quietDate(FOLLOW_UP_ON_HEADER),
			interactionNotes: r.text(INTERACTION_NOTES_HEADER),
			ankitsCategory: r.text("Ankit's category"),
			volunteerProspect: r.yes('Volunteer prospect'),
			wantsToPetitionNear: r.text('Preferred areas to volunteer'),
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
			requestedBuddy: null,
			wantsBuddy: buddyOf(r),
			webAppLink: r.has(LINK_HEADER) ? (r.text(LINK_HEADER) ?? '') : null,
			welcomeSent: welcomeSent(r)
		};
	});
}

/** "N, registered" (a registered non-resident circulator, 2026-12-08) is not a DC resident; else Y or N as `parseYes` reads it. */
function dcResident(text: string | null, yes: boolean | null): boolean | null {
	if (text && /^n\s*,\s*registered$/i.test(text.trim())) return false;
	return yes;
}

/** Reads Email Status when present, else Welcome email sent. The new name wins if both are there. */
function welcomeSent(r: { has(h: string): boolean; text(h: string): string | null }): string | null {
	const header = r.has(EMAIL_STATUS_HEADER) ? EMAIL_STATUS_HEADER : r.has(WELCOME_HEADER) ? WELCOME_HEADER : null;
	return header ? r.text(header) : null;
}

/** People's Buddy cell: Wants Buddy or No Buddy Wanted, case and spaces ignored; blank or absent is null; other words list as `unknown-buddy-word`. */
function buddyOf(r: RowReader): boolean | null {
	const cell = r.text(BUDDY_COLUMN);
	if (!cell) return null;
	if (norm(cell) === norm(BUDDY_YES)) return true;
	if (norm(cell) === norm(BUDDY_NO)) return false;
	r.problem('unknown-buddy-word', BUDDY_COLUMN);
	return null;
}

/** Fails closed: a missing column means no one is on file. The new name wins when both are there. */
function setupOnFile(r: { has(h: string): boolean; text(h: string): string | null }): boolean {
	const header = r.has(SETUP_HEADER) ? SETUP_HEADER : r.has(SETUP_HEADER_OLD) ? SETUP_HEADER_OLD : null;
	if (!header) return false;
	return SETUP_ON_FILE.includes((r.text(header) ?? '').trim().toLowerCase());
}
