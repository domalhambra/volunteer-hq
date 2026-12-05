import type * as schema from '../db/schema';

/**
 * How the app writes a Shifts row's Date, Start and End, so the reader reads back
 * the same shift. The date goes in as typed (USER_ENTERED); Start and End go in
 * RAW, as text (`sheets.ts`). Time and Spots are formulas the workbook fills down
 * each row, and are never written.
 */

/**
 * The date as `2026-12-10`. Sheets reads a typed ISO date as a true date in every
 * locale, keeps the column's date format, and stores a serial number, which the
 * reader turns back into the same ISO date. The parity check knows a serial and
 * this text are the same day.
 */
export const dateCell = (iso: string): string => iso;

/**
 * A Start or End cell in the style typed on Shifts: `7:30pm`, `8pm`, `12pm`.
 * Written RAW, so Sheets keeps it as text and never reads it as a time; the Time
 * formula joins Start and End.
 */
export function clockCell(hhmm: string): string {
	const [h, m] = hhmm.split(':').map(Number);
	const hour = h % 12 === 0 ? 12 : h % 12;
	return `${hour}${m ? `:${String(m).padStart(2, '0')}` : ''}${h < 12 ? 'am' : 'pm'}`;
}

type Booking = typeof schema.booking.$inferSelect;

/** A booking's row ID on Shifts: the one the read kept, else the one its key names. */
export const rowIdOf = (b: Pick<Booking, 'sheet_id' | 'source_key'>): string | null =>
	b.sheet_id ?? /^row:([^#]+)$/.exec(b.source_key)?.[1] ?? null;
