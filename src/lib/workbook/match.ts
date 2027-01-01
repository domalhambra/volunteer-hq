import { shiftEnd, type Status } from './cells';
import { bookingKey, keyring, rowKey, shiftKey } from './keys';
import type { ProblemKind } from './tabs/common';
import type { ShiftRow } from './tabs/shifts';

/** Shifts rows with the same place or event, date and time are one shift. */
export type ShiftRecord = {
	key: string;
	/** The shift's first source row on Shifts. */
	sourceRow: number;
	/** Exactly one of placeKey and eventKey is set. */
	placeKey: string | null;
	eventKey: string | null;
	date: string;
	start: string;
	end: string;
	spots: number;
	/** True when any non-cancelled, non-rescheduled row of this shift has Priority ticked. */
	priority: boolean;
	/** The first row's ID, when it has one. */
	sheetId?: string;
	/**
	 * The IDs of the shift's open rows (no Volunteer, no Status), in sheet order:
	 * one row per spot, so a booking fills one of these. An ID on two rows is
	 * left out until the copy gets its own.
	 */
	openSheetIds: string[];
	/**
	 * Set only when the place has several Places rows and they disagree: whether
	 * the row this shift belongs to is offered. Absent, the place decides.
	 */
	offered?: boolean;
	/** Set only when the place's Places rows disagree on Priority: whether the row this shift belongs to is ticked. */
	placePriority?: boolean;
};

/** One Shifts row that names a volunteer. */
export type BookingRecord = {
	key: string;
	sourceRow: number;
	personKey: string;
	shiftKey: string;
	state: Status;
	signatures: number | null;
	withCirculator: number | null;
	inFieldHands: number | null;
	validated: number | null;
	retriever: string | null;
	campaignContact: string | null;
	notes: string | null;
	wantsToPetitionNear: string | null;
	/** Shifts' Buddy: true for Yes (or a legacy word), false for No, null when blank or the column is missing. */
	wantsBuddy: boolean | null;
	/** Shifts' Stack ID: the Sheet log ID of the stack the shift's signatures go on. */
	stackId: string | null;
	/** Shifts' optional Emails sent chips (Confirmation, Day-before, After-shift, No report). */
	emailsSent: string | null;
	/** Status Went is "came", No-show "no-show"; else null. */
	attendance: 'came' | 'no-show' | null;
	/** The row's ID, when it has one. */
	sheetId?: string;
};

/** What the Shifts rules need from the rest of the workbook. */
export type ShiftContext = {
	/** A Locations row by name, else an Events row by name on that date. */
	placeFor(
		name: string,
		date: string
	): { key: string; isPlace: boolean; peopleWanted: number | null } | null;
	/** The person's key, or null after listing the row. */
	matchPerson(row: number, name: string): string | null;
	list(row: number, kind: ProblemKind, column: string): void;
	/** Why no place was found: an event with that name on another day, or no such place. */
	missKind?(name: string): ProblemKind;
	place(row: number, table: 'shifts' | 'bookings', key: string): void;
};

const DEFAULT_SPOTS = 2;
const ACTIVE: ReadonlySet<Status | null> = new Set<Status | null>([
	'pencilled',
	'booked',
	'confirmed'
]);

type Group = {
	shift: ShiftRecord;
	rows: ShiftRow[];
	peopleWanted: number | null;
	active: number;
};

/**
 * Groups placed Shifts rows into shifts and bookings, then lists double
 * bookings and shifts over their spots. Both kinds leave their rows placed.
 */
export function placeShifts(rows: ShiftRow[], ctx: ShiftContext) {
	const groups = new Map<string, Group>();
	const bookings: BookingRecord[] = [];
	const active: { row: ShiftRow; personKey: string }[] = [];
	const bookingKeys = keyring();
	const idCount = new Map<string, number>();
	for (const row of rows) if (row.sheetId) idCount.set(row.sheetId, (idCount.get(row.sheetId) ?? 0) + 1);

	for (const row of rows) {
		const target = row.location ? ctx.placeFor(row.location, row.date) : null;
		if (!target) ctx.list(row.sourceRow, row.location ? (ctx.missKind?.(row.location) ?? 'unknown-place') : 'unknown-place', 'Location');
		const pk = row.volunteer ? ctx.matchPerson(row.sourceRow, row.volunteer) : null;
		if (!target || (row.volunteer && !pk)) continue;

		const key = shiftKey(target.key, row.date, row.start, row.end);
		let group = groups.get(key);
		if (!group) {
			group = {
				shift: {
					key,
					sourceRow: row.sourceRow,
					placeKey: target.isPlace ? target.key : null,
					eventKey: target.isPlace ? null : target.key,
					date: row.date,
					start: row.start,
					end: row.end,
					spots: DEFAULT_SPOTS,
					priority: false,
					...(row.sheetId ? { sheetId: row.sheetId } : {}),
					openSheetIds: []
				},
				rows: [],
				peopleWanted: target.isPlace ? target.peopleWanted : null,
				active: 0
			};
			groups.set(key, group);
		}
		group.rows.push(row);

		if (!pk || !row.status) {
			if (!row.volunteer && !row.status && row.sheetId && idCount.get(row.sheetId) === 1) group.shift.openSheetIds.push(row.sheetId);
			ctx.place(row.sourceRow, 'shifts', key);
			continue;
		}
		const booking: BookingRecord = {
			key: bookingKeys(row.sheetId ? rowKey(row.sheetId) : bookingKey(pk, key)),
			sourceRow: row.sourceRow,
			personKey: pk,
			shiftKey: key,
			state: row.status,
			signatures: row.signatures,
			withCirculator: row.withCirculator,
			inFieldHands: row.inFieldHands,
			validated: row.validated,
			retriever: row.retriever,
			campaignContact: row.campaignContact,
			notes: row.notes,
			wantsToPetitionNear: row.wantsToPetitionNear,
			wantsBuddy: row.wantsBuddy,
			stackId: row.stackId,
			emailsSent: row.emailsSent,
			attendance: row.attendance,
			...(row.sheetId ? { sheetId: row.sheetId } : {})
		};
		bookings.push(booking);
		ctx.place(row.sourceRow, 'bookings', booking.key);
		if (ACTIVE.has(row.status)) {
			group.active += 1;
			active.push({ row, personKey: pk });
		}
	}

	for (const group of groups.values()) {
		const rowCount = group.rows.filter((r) => r.status !== 'cancelled' && r.status !== 'moved').length;
		group.shift.priority = group.rows.some((r) => r.priority && r.status !== 'cancelled' && r.status !== 'moved');
		const mismatched = group.rows.filter((r) => r.spots !== null && r.spots > rowCount);
		const fromRows = group.rows.find((r) => r.spots !== null)?.spots;
		if (mismatched.length > 0) {
			group.shift.spots = rowCount;
			for (const r of mismatched) ctx.list(r.sourceRow, 'spots-mismatch', 'Spots');
		} else {
			group.shift.spots = fromRows ?? group.peopleWanted ?? DEFAULT_SPOTS;
		}
	}

	// One person on two shifts whose times overlap on one date. Each row is listed once.
	const doubled = new Set<number>();
	for (const [i, a] of active.entries()) {
		for (const b of active.slice(i + 1)) {
			if (a.personKey !== b.personKey || a.row.date !== b.row.date) continue;
			if (a.row.start < shiftEnd(b.row.start, b.row.end) && b.row.start < shiftEnd(a.row.start, a.row.end)) {
				doubled.add(a.row.sourceRow);
				doubled.add(b.row.sourceRow);
			}
		}
	}
	for (const row of [...doubled].sort((x, y) => x - y)) ctx.list(row, 'double-booked', 'Volunteer');

	for (const group of groups.values()) {
		if (group.active > group.shift.spots)
			ctx.list(group.shift.sourceRow, 'over-spots', 'Volunteer');
	}

	return { shifts: [...groups.values()].map((g) => g.shift), bookings };
}
