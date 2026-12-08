import { describe, expect, test } from 'vitest';
import { icsFor } from '../../src/lib/schedule/ics';
import { BEFORE_SHIFT, shownBefore } from '../../src/lib/schedule/beforeShift';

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
		for (const l of shownBefore()) expect(out).not.toContain(l.replace(/,/g, '\\,').replace(/;/g, '\\;'));
		for (const l of BEFORE_SHIFT.filter((x) => x.dennis)) expect(out).not.toContain(l.text.replace(/,/g, '\\,'));
	});
});

describe('Before your shift', () => {
	test('eight lines, four of them waiting for Dennis, and shownBefore holds only the other four', () => {
		expect(BEFORE_SHIFT).toHaveLength(8);
		expect(BEFORE_SHIFT.filter((l) => l.dennis)).toHaveLength(4);
		expect(shownBefore()).toEqual(BEFORE_SHIFT.filter((l) => !l.dennis).map((l) => l.text));
		expect(shownBefore()).toContain('A black pen.');
	});
	test('no em dash', () => {
		for (const l of BEFORE_SHIFT) expect(l.text).not.toContain('\u2014');
	});
});
