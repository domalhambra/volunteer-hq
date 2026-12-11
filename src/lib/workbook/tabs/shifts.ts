import { parseAttendance, parseSpots, parseStartOnly, parseStatus, type Status } from '../cells';
import { norm } from '../keys';
import { BUDDY_COLUMN, BUDDY_NO, BUDDY_YES, EMAILS_SENT_HEADER, FRIEND_NO, FRIEND_YES, GOING_WITH_FRIEND_HEADER, STACK_ID_HEADER, TABS, type Grid } from '../shape';
import { readTab, type Columns, type RowBase, type RowReader } from './common';

export type ShiftRow = RowBase & {
	date: string;
	start: string;
	end: string;
	/** Trimmed text as typed. Matching it to a place is Task 6's job. */
	location: string | null;
	/** The n in "1 of n", a number as is, or null. */
	spots: number | null;
	/** Trimmed text as typed. Matching it to a person is Task 6's job. */
	volunteer: string | null;
	/** Null for an open shift (no volunteer and no status). */
	status: Status | null;
	/** Wants to petition near, Signatures, Campaign contact, Retriever, In field hands and Validated left Shifts in phase 4 (2026-12-08): always null. */
	wantsToPetitionNear: string | null;
	/** Emails sent as typed: the script's chips (Confirmation, Day-before, After-shift), or null. Unused: never decides anything (2026-12-09). */
	emailsSent: string | null;
	signatures: number | null;
	notes: string | null;
	campaignContact: string | null;
	retriever: string | null;
	withCirculator: number | null;
	inFieldHands: number | null;
	validated: number | null;
	/** Buddy (2026-12-09): Wants Buddy is true, No Buddy Wanted false; blank, no column or any other word is null (another word also lists as `unknown-buddy-word`). */
	wantsBuddy: boolean | null;
	/** Going with a friend (2026-12-11): Yes is true, No is false; blank or no column is null. Separate from Buddy. */
	goingWithFriend: boolean | null;
	/** Stack ID: the Sheet log ID of the stack this shift's signatures go on; null when blank or no column. */
	stackId: string | null;
	/** Status Went is "came", No-show "no-show"; else null. */
	attendance: 'came' | 'no-show' | null;
};

/**
 * The Buddy cell: Wants Buddy or No Buddy Wanted, case and spaces ignored.
 * Blank or no column is nobody asked. Any other word (an old Yes, No, "Wants
 * one" or a name) lists as an `unknown-buddy-word` problem and reads as nobody
 * asked; the shift itself is still placed, since a buddy word never decides a
 * booking (changeover cleanup, D9-36, 2026-12-10).
 */
function buddyOf(r: RowReader) {
	const cell = r.text(BUDDY_COLUMN);
	if (!cell) return { wantsBuddy: null };
	if (norm(cell) === norm(BUDDY_YES)) return { wantsBuddy: true };
	if (norm(cell) === norm(BUDDY_NO)) return { wantsBuddy: false };
	r.problem('unknown-buddy-word', BUDDY_COLUMN);
	return { wantsBuddy: null };
}

function friendOf(r: RowReader): boolean | null {
	const cell = r.text(GOING_WITH_FRIEND_HEADER);
	if (!cell) return null;
	if (norm(cell) === norm(FRIEND_YES)) return true;
	if (norm(cell) === norm(FRIEND_NO)) return false;
	return null;
}

/**
 * A row with a text or blank date, an unreadable time or an unknown status is listed as a
 * problem and not placed. Status alone decides (2026-12-08): the Emails sent
 * column never changes it.
 */
export function parseShifts(grid: Grid, columns: Columns) {
	const tab = TABS.shifts;
	return readTab<ShiftRow>(tab.name, grid, tab.headerRow, columns, (r) => {
		const date = r.requiredDate('Date');
		// The Time formula shows only the Start when End is blank: a start-only shift, its end ''.
		const startOnly = parseStartOnly(r.cell('Time'));
		const time = startOnly ? { start: startOnly, end: '' } : r.requiredTime('Time');
		const volunteer = r.text('Volunteer');
		const statusCell = r.text('Status');
		let status: Status | null = parseStatus(statusCell);
		let unknown = false;
		if (statusCell && !status) {
			r.problem('unknown-status', 'Status');
			unknown = true;
		} else if (!statusCell && volunteer) {
			status = 'pencilled';
		}
		if (!date || !time || unknown) return null;
		return {
			...r.base(),
			date,
			start: time.start,
			end: time.end,
			location: r.text('Location'),
			spots: parseSpots(r.cell('Spots')),
			volunteer,
			status,
			wantsToPetitionNear: null,
			emailsSent: r.text(EMAILS_SENT_HEADER),
			signatures: null,
			notes: r.text('Notes'),
			campaignContact: null,
			retriever: null,
			withCirculator: r.number('Signatures reported'),
			inFieldHands: null,
			validated: null,
			...buddyOf(r),
			goingWithFriend: friendOf(r),
			stackId: r.text(STACK_ID_HEADER),
			attendance: parseAttendance(r.cell('Status'))
		};
	});
}
