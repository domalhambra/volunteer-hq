import { describe, expect, test } from 'vitest';
import {
	inLastHour,
	LAST_HOUR_MINUTES,
	LATE_SHEETS,
	LATE_SHEETS_BOOKED,
	lateSheets,
	lateSheetsBooked,
	minutesUntil,
	startsInWords
} from '../../src/lib/schedule/lastHour';
import { CALL_OR_TEXT, callOrText, CONTACT, groupContact } from '../../src/lib/schedule/contact';

// B2 and C1 (2026-12-12): a shift starting within 60 minutes takes no sheets request online.
// 2026-12-12 15:00 UTC is 10 am in Washington.
const zone = 'America/New_York';
const at = (iso: string) => new Date(iso);

describe('inLastHour', () => {
	test('counts whole minutes, rounded up', () => {
		expect(minutesUntil('2026-12-12', '10:00', zone, at('2026-12-12T14:20:00Z'))).toBe(40);
		expect(minutesUntil('2026-12-12', '10:00', zone, at('2026-12-12T14:20:30Z'))).toBe(40);
	});
	test('inside the hour gives the minutes left; the hour itself counts', () => {
		expect(inLastHour('2026-12-12', '10:00', zone, at('2026-12-12T14:20:00Z'))).toBe(40);
		expect(inLastHour('2026-12-12', '10:00', zone, at('2026-12-12T14:00:00Z'))).toBe(LAST_HOUR_MINUTES);
	});
	test('more than an hour away, or started, is not the last hour', () => {
		expect(inLastHour('2026-12-12', '10:00', zone, at('2026-12-12T13:59:00Z'))).toBeNull();
		expect(inLastHour('2026-12-12', '10:00', zone, at('2026-12-12T15:00:00Z'))).toBeNull();
		expect(inLastHour('2026-12-12', '10:00', zone, at('2026-12-12T15:05:00Z'))).toBeNull();
	});
	test('one minute is singular', () => {
		expect(startsInWords(1)).toBe('Starts in 1 minute');
		expect(startsInWords(40)).toBe('Starts in 40 minutes');
	});
});

describe('who to call (C5)', () => {
	test('the number and address Dennis gave', () => {
		expect(CONTACT).toEqual({ name: 'Dennis', fullName: 'Dennis Jaffe', title: 'Volunteer Coordinator', email: 'Dennis@JainForDC.com', phone: '202-905-1153', dial: '+12029051153' });
		expect(CALL_OR_TEXT).toBe('Call or text Dennis at 202-905-1153');
	});
	test('the refusals point to the phone, with no em dash', () => {
		for (const w of [LATE_SHEETS, LATE_SHEETS_BOOKED]) {
			expect(w).toContain('202-905-1153');
			expect(w).not.toContain('—');
		}
	});
	test('groupContact uses Settings contact when set and falls back only when Settings has none', () => {
		const madeUp = groupContact({ contact_name: 'Sam Example', contact_phone: '202-555-0142', contact_email: 'sam@example.com' });
		expect(madeUp).toEqual({ name: 'Sam Example', fullName: 'Sam Example', title: null, email: 'sam@example.com', phone: '202-555-0142', dial: '+12025550142' });
		expect(callOrText(madeUp)).toBe('Call or text Sam Example at 202-555-0142');
		for (const w of [lateSheets(madeUp), lateSheetsBooked(madeUp)]) {
			expect(w).toContain('Sam Example');
			expect(w).toContain('202-555-0142');
			expect(w).not.toContain('Dennis');
			expect(w).not.toContain('202-905-1153');
			expect(w).not.toContain('—');
		}

		// Email-only Settings contact does not leak fallback phone or name.
		const emailOnly = groupContact({ contact_name: null, contact_phone: null, contact_email: 'desk@example.com' });
		expect(emailOnly).toEqual({ name: 'your organizer', fullName: null, title: null, email: 'desk@example.com', phone: null, dial: null });
		expect(callOrText(emailOnly)).toBe('Email your organizer at desk@example.com');
		expect(lateSheets(emailOnly)).not.toContain('Dennis');
		expect(lateSheets(emailOnly)).not.toContain('202-905-1153');

		// None set in Settings returns the fallback constant.
		expect(groupContact(null)).toEqual(CONTACT);
		expect(groupContact({ contact_name: '  ', contact_phone: '', contact_email: null })).toEqual(CONTACT);
		expect(lateSheets()).toBe(LATE_SHEETS);
		expect(lateSheetsBooked()).toBe(LATE_SHEETS_BOOKED);
	});

	test('groupContact keeps the default fullName and title when Settings names the default contact, and drops the title for any other name', () => {
		const byFirst = groupContact({ contact_name: `  ${CONTACT.name.toLowerCase()}  `, contact_phone: '202-555-0100', contact_email: 'coord@example.com' });
		expect(byFirst).toEqual({
			name: CONTACT.name.toLowerCase(),
			fullName: CONTACT.fullName,
			title: CONTACT.title,
			email: 'coord@example.com',
			phone: '202-555-0100',
			dial: '+12025550100'
		});

		const messyFull = `  ${CONTACT.fullName.toUpperCase().replace(' ', '   ')} `;
		const byFull = groupContact({ contact_name: messyFull, contact_phone: null, contact_email: 'coord@example.com' });
		expect(byFull).toEqual({
			name: messyFull.trim(),
			fullName: CONTACT.fullName,
			title: CONTACT.title,
			email: 'coord@example.com',
			phone: null,
			dial: null
		});

		const other = groupContact({ contact_name: 'Audit Organizer', contact_phone: '202-555-0199', contact_email: 'audit@example.com' });
		expect(other).toEqual({
			name: 'Audit Organizer',
			fullName: 'Audit Organizer',
			title: null,
			email: 'audit@example.com',
			phone: '202-555-0199',
			dial: '+12025550199'
		});
	});
});
