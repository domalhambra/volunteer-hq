import { describe, expect, test } from 'vitest';
import { inLastHour, LAST_HOUR_MINUTES, LATE_SHEETS, LATE_SHEETS_BOOKED, minutesUntil, startsInWords } from '../../src/lib/schedule/lastHour';
import { CALL_OR_TEXT, CONTACT } from '../../src/lib/schedule/contact';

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
});
