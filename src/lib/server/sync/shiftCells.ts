/**
 * How the app writes a Shifts row's Date and Time, so the reader reads back the
 * same shift. Writes go in as USER_ENTERED, as if typed.
 */

/**
 * The date as `2026-12-10`. Sheets reads a typed ISO date as a true date in every
 * locale, keeps the column's date format, and stores a serial number, which the
 * reader turns back into the same ISO date. The parity check knows a serial and
 * this text are the same day.
 */
export const dateCell = (iso: string): string => iso;

function half(hhmm: string): string {
	const [h, m] = hhmm.split(':').map(Number);
	const hour = h % 12 === 0 ? 12 : h % 12;
	return `${hour}${m ? `:${String(m).padStart(2, '0')}` : ''}${h < 12 ? 'am' : 'pm'}`;
}

/**
 * The hours in the workbook's own style, `9am–12pm` or `7:30pm–8:30pm`, with am
 * or pm on both ends and an en dash, so Sheets keeps it as text and never turns
 * it into a date.
 */
export const timeCell = (start: string, end: string): string => `${half(start)}–${half(end)}`;
