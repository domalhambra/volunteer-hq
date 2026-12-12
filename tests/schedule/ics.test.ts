import { describe, expect, test } from 'vitest';
import { googleCalendarUrl, icsFor, shiftCalendarEvent } from '../../src/lib/schedule/ics';
import { DEFAULT_BEFORE_SHIFT, DEFAULT_DAY_CONTACT } from '../../src/lib/schedule/dennisWords';

const NOW = new Date('2025-12-02T15:00:00Z');
const one = {
	uid: 'booking:a@volunteer-hq',
	start: new Date('2025-12-05T16:00:00Z'),
	end: new Date('2025-12-05T19:00:00Z'),
	title: 'Petition shift at Test Plaza',
	where: 'Test Plaza, 1 Example St NW',
	notes: []
};

describe('the calendar file', () => {
	test('starts with BEGIN:VCALENDAR, ends with END:VCALENDAR, and has one VEVENT per event', () => {
		const out = icsFor([one, { ...one, uid: 'booking:b@volunteer-hq' }], NOW);
		expect(out.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
		expect(out.endsWith('END:VCALENDAR\r\n')).toBe(true);
		expect(out.match(/BEGIN:VEVENT/g)).toHaveLength(2);
		expect(out.match(/END:VEVENT/g)).toHaveLength(2);
		expect(out).toContain('VERSION:2.0');
		expect(out).toContain('PRODID:');
	});

	test('every line ends CRLF and none is over 75 octets', () => {
		const out = icsFor([{ ...one, title: 'A long title, '.repeat(20), where: 'Ünïcödé place '.repeat(12) }], NOW);
		expect(out.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
		for (const line of out.split('\r\n').slice(0, -1)) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
		// A folded line continues with one space.
		expect(out).toMatch(/\r\n [^\r\n]/);
	});

	test('a folded line unfolds to the original text', () => {
		const title = 'Petition shift, '.repeat(12).trim();
		const out = icsFor([{ ...one, title }], NOW);
		const unfolded = out.replace(/\r\n /g, '');
		expect(unfolded).toContain(`SUMMARY:${title.replace(/,/g, '\\,')}`);
	});

	test('commas, semicolons, backslashes and newlines are escaped', () => {
		const out = icsFor([{ ...one, title: 'a, b; c \\ d', where: 'one\ntwo', notes: ['line\nbreak, here; there'] }], NOW).replace(/\r\n /g, '');
		expect(out).toContain('SUMMARY:a\\, b\\; c \\\\ d');
		expect(out).not.toContain('b; c');
		// A backslash in the input is escaped first, so the escapes added for the semicolon stay single.
		expect(icsFor([{ ...one, title: 'x\\;y' }], NOW)).toContain('SUMMARY:x\\\\\\;y');
		expect(out).toContain('LOCATION:one\\ntwo');
		expect(out).toContain('line\\nbreak\\, here\\; there');
	});

	test('times are UTC with a Z, and the stamp is now', () => {
		const out = icsFor([one], NOW);
		expect(out).toContain('DTSTART:20251205T160000Z');
		expect(out).toContain('DTEND:20251205T190000Z');
		expect(out).toContain('DTSTAMP:20251202T150000Z');
		expect(out).toContain('UID:booking:a@volunteer-hq');
	});

	test('an event with no end has no DTEND', () => {
		const out = icsFor([{ ...one, end: one.start }], NOW);
		expect(out).not.toContain('DTEND');
	});

	test('the description points to the confirmation email for what to bring, instead of the Before your shift list', () => {
		const out = icsFor([{ ...one, notes: ['Place to be confirmed.'] }], NOW).replace(/\r\n /g, '');
		expect(out).toContain('Place to be confirmed.');
		expect(out).toContain('See your confirmation email for what to bring.');
		expect(out).not.toContain('Before your shift');
		// The Email templates list is the only Before your shift list; the file carries none of it.
		for (const l of [...DEFAULT_BEFORE_SHIFT.split('\n'), DEFAULT_DAY_CONTACT]) expect(out).not.toContain(l.replace(/,/g, '\\,').replace(/;/g, '\\;'));
	});
});

describe('Google Calendar event URL', () => {
	const baseShift = {
		date: '2025-12-05',
		start: '11:00',
		end: '14:00',
		where: 'Test Plaza',
		address: '1 Example St NW',
		part: 'Northwest',
		toConfirm: false
	};

	test('builds the template URL with the same title, location, description and UTC times as the .ics', () => {
		const raw = googleCalendarUrl(baseShift, 'America/New_York');
		const url = new URL(raw);
		expect(url.origin + url.pathname).toBe('https://calendar.google.com/calendar/render');
		expect(url.searchParams.get('action')).toBe('TEMPLATE');
		expect(url.searchParams.get('text')).toBe('Petition shift: Test Plaza');
		expect(url.searchParams.get('dates')).toBe('20251205T160000Z/20251205T190000Z');
		expect(url.searchParams.get('location')).toBe('Test Plaza, 1 Example St NW');
		expect(url.searchParams.get('details')).toBe('See your confirmation email for what to bring.');
	});

	test('encodes special characters in the place name and address without iCalendar backslash escaping', () => {
		const raw = googleCalendarUrl(
			{ ...baseShift, where: 'Ben & Jerry, 14th + U; "Main" #1', address: '1400 U St NW & 14th' },
			'America/New_York'
		);
		const url = new URL(raw);
		expect(url.searchParams.get('text')).toBe('Petition shift: Ben & Jerry, 14th + U; "Main" #1');
		expect(url.searchParams.get('location')).toBe('Ben & Jerry, 14th + U; "Main" #1, 1400 U St NW & 14th');
		expect(raw).not.toContain('\\,');
		expect(raw).not.toContain('\\;');
	});

	test('converts local times to UTC across a daylight-saving change', () => {
		// 2026-03-08 is spring forward in America/New_York (EST UTC-5 -> EDT UTC-4).
		const beforeDst = new URL(googleCalendarUrl({ ...baseShift, date: '2026-03-07', start: '09:00', end: '12:00' }, 'America/New_York'));
		expect(beforeDst.searchParams.get('dates')).toBe('20260307T140000Z/20260307T170000Z');
		const afterDst = new URL(googleCalendarUrl({ ...baseShift, date: '2026-03-09', start: '09:00', end: '12:00' }, 'America/New_York'));
		expect(afterDst.searchParams.get('dates')).toBe('20260309T130000Z/20260309T160000Z');
	});

	test('with no end time uses the start time as end, matching the .ics rule', () => {
		const noEnd = { ...baseShift, end: '' };
		const url = new URL(googleCalendarUrl(noEnd, 'America/New_York'));
		expect(url.searchParams.get('dates')).toBe('20251205T160000Z/20251205T160000Z');
		const ev = shiftCalendarEvent(noEnd, 'America/New_York', 'b1@volunteer-hq.shifts');
		expect(ev.end.getTime()).toBe(ev.start.getTime());
		expect(icsFor([ev], NOW)).not.toContain('DTEND');
	});

	test('a place to be confirmed uses the confirmed title and puts the part note in details', () => {
		const url = new URL(googleCalendarUrl({ ...baseShift, toConfirm: true }, 'America/New_York'));
		expect(url.searchParams.get('text')).toBe('Petition shift: Place to be confirmed');
		expect(url.searchParams.get('location')).toBe('Place to be confirmed');
		expect(url.searchParams.get('details')).toBe('Northwest. We message you the place the day before.\nSee your confirmation email for what to bring.');
	});
});
