import type { PublicShift } from '../server/app/volunteer';
import { placeLine } from './calendarMonth';
import { zonedInstant } from './dates';

export type CalendarEvent = { uid: string; start: Date; end: Date; title: string; where: string; notes: string[] };
export type CalendarShift = Pick<PublicShift, 'date' | 'start' | 'end' | 'where' | 'address' | 'part' | 'toConfirm'>;

/** A text value the way iCalendar writes it: backslash, comma, semicolon and newline escaped. */
const escape = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** A time as UTC with a Z: 20251205T160000Z. */
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/** The event description shared by the .ics file and the Google Calendar template link. */
export const eventDescription = (notes: string[]): string => [...notes, 'See your confirmation email for what to bring.'].join('\n');

/** Build the calendar event details for one shift in the group's time zone. */
export function shiftCalendarEvent(s: CalendarShift, timeZone: string, uid = ''): CalendarEvent {
	const place = placeLine(s);
	const start = zonedInstant(s.date, s.start, timeZone);
	return {
		uid,
		start,
		// With no end time the event has no end (the file leaves DTEND out; Google uses start/start).
		end: s.end ? zonedInstant(s.date, s.end, timeZone) : start,
		title: `Petition shift: ${place.title}`,
		where: place.confirm ? place.title : [place.title, s.address].filter(Boolean).join(', '),
		notes: place.confirm ? [place.note] : []
	};
}

/** A plain Google Calendar event template link for one booked shift. */
export function googleCalendarUrl(s: CalendarShift, timeZone: string): string {
	const e = shiftCalendarEvent(s, timeZone);
	const params = new URLSearchParams({
		action: 'TEMPLATE',
		text: e.title,
		dates: `${stamp(e.start)}/${stamp(e.end)}`,
		details: eventDescription(e.notes),
		location: e.where
	});
	return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

const encoder = new TextEncoder();

/** Folds a line at 75 octets, never inside a character; each continuation starts with one space. */
function fold(line: string): string {
	const out: string[] = [];
	let cur = '';
	let size = 0;
	for (const ch of line) {
		const n = encoder.encode(ch).length;
		// A continuation line spends one octet on its leading space.
		if (size + n > (out.length ? 74 : 75)) {
			out.push(cur);
			cur = '';
			size = 0;
		}
		cur += ch;
		size += n;
	}
	out.push(cur);
	return out.map((l, i) => (i ? ` ${l}` : l)).join('\r\n');
}

/** One calendar file: an event per booking. The description carries the event's notes and a pointer to the confirmation email. */
export function icsFor(events: CalendarEvent[], now: Date): string {
	const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Volunteer HQ//Shifts//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
	for (const e of events) {
		const description = eventDescription(e.notes);
		lines.push(
			'BEGIN:VEVENT',
			`UID:${e.uid}`,
			`DTSTAMP:${stamp(now)}`,
			`DTSTART:${stamp(e.start)}`,
			...(e.end > e.start ? [`DTEND:${stamp(e.end)}`] : []),
			`SUMMARY:${escape(e.title)}`,
			`LOCATION:${escape(e.where)}`,
			`DESCRIPTION:${escape(description)}`,
			// The reminder the page promises: the day before.
			'BEGIN:VALARM',
			'ACTION:DISPLAY',
			`DESCRIPTION:${escape(e.title)}`,
			'TRIGGER:-P1D',
			'END:VALARM',
			'END:VEVENT'
		);
	}
	lines.push('END:VCALENDAR');
	return lines.map(fold).join('\r\n') + '\r\n';
}
