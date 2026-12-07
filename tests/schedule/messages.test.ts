import { describe, expect, test } from 'vitest';
import { ask, askSheets, booked, changed, gmailLink, howDidItGo, placeReminder, reminder, runnerRequest, reminderSheetsLine, setupFormAsk, theWeek, whoIsFree, yourLink } from '../../src/lib/schedule/messages';
import { dayContactLine, dennisWords } from '../../src/lib/schedule/dennisWords';
import type { PlanLike } from '../../src/lib/schedule/sheets';

const SHIFT = { where: 'Example Market', address: '100 Example St NW', date: '2025-12-04', start: '09:00', end: '12:00' };
const base = { bookingKey: 'b1', personKey: 'p1', name: 'Avery Example', email: 'avery@example.org', shift: SHIFT, group: 'Made-up Group' };

describe('messages', () => {
	test('a reminder in mirror mode asks for a reply and carries no link', () => {
		const m = reminder({ ...base, partners: ['Blake'], confirmed: false });
		expect(m.subject).toBe('Tomorrow at 9 am: Example Market. Can you still make it?');
		expect(m.body).toContain("Hi Avery. You're signed up for tomorrow.");
		expect(m.body).toContain('Thursday, December 4\n9 am to noon\nExample Market\n100 Example St NW');
		expect(m.body).toContain("You'll be with Blake.");
		expect(m.body).toContain('Reply to this email to say yes or no.');
		expect(m.body).not.toMatch(/https?:/);
		expect(m).toMatchObject({ to: ['avery@example.org'], bcc: false, about: 'reminder:b1' });
	});

	test('after the move a reminder carries the person link; a confirmed person gets See you tomorrow', () => {
		const m = reminder({ ...base, partners: [], confirmed: false, link: 'https://example.org/v/abc' });
		expect(m.body).toContain('Tap here to say yes or no: https://example.org/v/abc');
		const c = reminder({ ...base, partners: [], confirmed: true });
		expect(c.subject).toBe('See you tomorrow at Example Market');
		expect(c.body).toContain('See you tomorrow.');
		expect(c.body).not.toContain('Can you still make it?');
	});

	test('a message to many puts the addresses in Bcc and carries no personal link', () => {
		const m = placeReminder({ shiftKey: 's1', emails: ['a@example.org', 'b@example.org'], shift: SHIFT, group: 'G' });
		expect(m.bcc).toBe(true);
		expect(gmailLink(m)).toContain('bcc=a%40example.org%2Cb%40example.org');
		expect(gmailLink(m)).not.toContain('to=');
		const free = whoIsFree({ monday: '2025-12-08', sunday: '2025-12-14', emails: ['a@example.org'], group: 'G' });
		expect(free.bcc).toBe(true);
		expect(free.body).toContain('Reply with the days');
	});

	test('booked, changed, ask and your link', () => {
		expect(booked({ ...base }).subject).toBe("You're booked: Example Market, Dec 4");
		expect(changed({ ...base, from: SHIFT, to: null }).body).toContain('That shift is off for you now.');
		const a = ask({ ...base, about: 'ask:x', partners: ['Blake'], link: 'https://example.org/a/xyz' });
		expect(a.body).toContain('A spot opened up at Example Market, Thursday, December 4, 9 am to noon, with Blake. Could you take it? Yes or no, tap here: https://example.org/a/xyz');
		expect(yourLink({ personKey: 'p1', name: 'Avery', email: null, link: 'https://example.org/v/abcdefgh', group: 'G' }).to).toEqual([]);
	});

	test('the week lists days and lines, with the extra line first', () => {
		const w = theWeek({
			monday: '2025-12-01',
			from: '2025-12-04',
			to: '2025-12-10',
			emails: ['staff@example.org'],
			sentence: '1 shift is filled.',
			extra: 'Saturday needs people.',
			days: [{ date: '2025-12-04', lines: ['Example Market, 9 am to noon: Avery E., 1 open spot'] }],
			group: 'G'
		});
		expect(w.body.startsWith('Saturday needs people.\n\n1 shift is filled.')).toBe(true);
		expect(w.body).toContain('Thursday, December 4\n  Example Market, 9 am to noon: Avery E., 1 open spot');
	});

	test('no message has an em dash', () => {
		const all = [
			reminder({ ...base, partners: ['A', 'B', 'C'], confirmed: false, link: 'x' }),
			booked({ ...base, link: 'x' }),
			changed({ ...base, from: SHIFT, to: SHIFT }),
			whoIsFree({ monday: '2025-12-08', sunday: '2025-12-14', emails: [], group: 'G', link: 'x' })
		];
		for (const m of all) expect(m.subject + m.body).not.toContain('—');
	});

	describe("the reminder's sheets line", () => {
		const plan = (o: Partial<PlanLike>): PlanLike => ({ has: null, sheets: null, deliver_to: null, want_by: null, pickup_at: null, giver_day: null, return_how: null, return_where: null, ...o });
		const ANSWER = 'https://example.org/v/abc/sheets?booking=b1';

		test('says how sheets reach the volunteer', () => {
			expect(reminderSheetsLine(plan({ has: 'have' }), null, null)).toBe('Bring your petition sheets and a pen.');
			expect(reminderSheetsLine(plan({ has: 'print' }), null, null)).toBe('Bring the sheets you printed.');
			// PF18: the day is the plan's giver_day; no record holds a time of day.
			expect(reminderSheetsLine(plan({ has: 'pickup', pickup_at: 'Office front desk', giver_day: '2025-12-05' }), null, null)).toBe('Pick up your sheets: Office front desk, Friday.');
			expect(reminderSheetsLine(plan({ has: 'pickup' }), null, null)).toBe('Pick up your sheets: your organizer will text you where.');
			expect(reminderSheetsLine(plan({ has: 'dropoff', sheets: 40, deliver_to: '12 Sample St NE' }), { runner: 'Avery Sample', date: '2025-12-04', sheets: 40 }, null)).toBe('Avery drops off 40 sheets at 12 Sample St NE on Thursday.');
			expect(reminderSheetsLine(plan({ has: 'dropoff', deliver_to: '12 Sample St NE' }), null, null)).toBe('We drop off sheets at 12 Sample St NE before your shift.');
			expect(reminderSheetsLine(plan({ has: 'dropoff', deliver_to: '12 Sample St NE' }), { runner: null, date: '2025-12-04', sheets: null }, null)).toBe('We drop off sheets at 12 Sample St NE before your shift.');
		});

		test('with no answer it asks, with the link only when there is one', () => {
			expect(reminderSheetsLine(null, null, ANSWER)).toBe(`Do you have petition sheets? Tell us here: ${ANSWER}`);
			expect(reminderSheetsLine(plan({ has: 'unsure' }), null, ANSWER)).toBe(`Do you have petition sheets? Tell us here: ${ANSWER}`);
			expect(reminderSheetsLine(null, null, null)).toBe('Do you have petition sheets? Reply and tell us.');
		});

		test('the reminder puts the line after the shift block, and none when not given', () => {
			const m = reminder({ ...base, partners: ['Blake'], confirmed: true, sheets: 'Bring the sheets you printed.' });
			const lines = m.body.split('\n');
			expect(lines.indexOf('Bring the sheets you printed.')).toBe(lines.indexOf('100 Example St NW') + 2);
			expect(lines[lines.indexOf('100 Example St NW') + 1]).toBe('');
			expect(reminder({ ...base, partners: [], confirmed: true, sheets: null }).body).not.toContain('sheets');
		});

		test('the place reminder carries no sheets line', () => {
			const m = placeReminder({ shiftKey: 's1', emails: ['a@example.org', 'b@example.org'], shift: SHIFT, group: 'G' });
			expect(m.body).not.toMatch(/sheets/i);
		});
	});
});

describe('the report, sheets and Onboarding form messages', () => {
	const link = 'https://example.org/v/abc';

	test("the report message carries the volunteer's report link", () => {
		const m = howDidItGo({ ...base, link });
		expect(m).toMatchObject({ about: 'report:b1', kind: 'report', to: ['avery@example.org'], bcc: false, personKey: 'p1', toName: 'Avery' });
		expect(m.subject).toBe('How did it go at Example Market?');
		expect(m.body).toContain('Hi Avery. Thank you for going to Example Market today.');
		expect(m.body).toContain(`How did it go? Your signature collection report takes a minute. Tell us here: ${link}/report?booking=b1`);
		expect(m.body).toContain("We'll ask about how many signatures you got and how the signed sheets get back to us.");
		expect(m.body.endsWith('Thanks,\nMade-up Group')).toBe(true);
	});

	test('the report ask says today only for today\'s shift; otherwise the shift\'s day (B16)', () => {
		expect(howDidItGo({ ...base, link, today: '2025-12-04' }).body).toContain('Thank you for going to Example Market today.');
		expect(howDidItGo({ ...base, link, today: '2025-12-05' }).body).toContain('Thank you for going to Example Market on Thursday.');
		expect(howDidItGo({ ...base, link, today: '2025-12-07' }).body).toContain('Thank you for going to Example Market on Thursday.');
		expect(howDidItGo({ ...base, link, today: '2025-12-12' }).body).toContain('Thank you for going to Example Market on Dec 4.');
		expect(howDidItGo({ ...base, link, today: '2025-12-07' }).body).not.toContain('today');
	});

	test('in mirror the report message asks for a reply and carries no link', () => {
		const m = howDidItGo({ ...base, link: null });
		expect(m.body).toContain('How did it go? Reply with about how many signatures you got, and where we can pick up the signed sheets.');
		expect(m.body).not.toMatch(/https?:/);
	});

	test('Ask about sheets links the sheets question for that booking', () => {
		const m = askSheets({ ...base, name: 'Robin Sample', link });
		expect(m).toMatchObject({ about: 'sheets:b1', kind: 'sheets', bcc: false, toName: 'Robin' });
		expect(m.body).toContain('Hi Robin. Thanks for taking Thursday at Example Market.');
		expect(m.body).toContain(`Do you have petition sheets for it? Tell us here, it is three taps: ${link}/sheets?booking=b1`);
		expect(m.body.endsWith('Thanks,\nMade-up Group')).toBe(true);
	});

	test("the Onboarding form message carries the group's Onboarding form link", () => {
		const m = setupFormAsk({ personKey: 'p1', name: 'Avery Example', email: 'avery@example.org', link: 'https://example.org/setup', group: 'Made-up Group' });
		expect(m).toMatchObject({ about: 'setup:p1', kind: 'setup', to: ['avery@example.org'], bcc: false, toName: 'Avery' });
		expect(m.body).toContain('https://example.org/setup');
	});
});

describe('the runner message (G22)', () => {
	test("the runner message carries the runner's own link", () => {
		const m = runnerRequest({ runId: 'r1', kind: 'delivery', runner: 'Alex Sample', email: 'alex@example.org', volunteer: 'Rowan Example', address: '14 Sample St NE', where: null, date: '2025-12-10', sheets: 40, group: 'Made-up Group', link: 'https://example.org/v/own-token' });
		expect(m.body).toContain('Your runs are on your own page, with Done for when it is done: https://example.org/v/own-token');
		expect(m.body).not.toContain('/r/');
	});

	test('B5: the address shows once when the run is at the volunteer\'s home', () => {
		const run = { runId: 'r1', kind: 'delivery' as const, runner: 'Alex Sample', email: null, volunteer: 'Rowan Example', date: '2025-12-10', sheets: 40, group: 'Made-up Group' };
		const same = runnerRequest({ ...run, address: '14 Sample St NE', where: '14 Sample St NE' });
		expect(same.body.split('14 Sample St NE').length - 1).toBe(1);
		// The run's words past the address stay; the address is not said again.
		const more = runnerRequest({ ...run, address: '14 Sample St NE', where: '14 sample st ne, after 5 pm' });
		expect(more.body).toContain('14 sample st ne, after 5 pm');
		expect(more.body).not.toContain('\n14 Sample St NE\n');
		// A home address with its unit keeps the unit.
		const unit = runnerRequest({ ...run, address: '14 Sample St NE, Apt 2', where: '14 Sample St NE' });
		expect(unit.body).toContain('14 Sample St NE, Apt 2');
		expect(unit.body.split('14 Sample St NE').length - 1).toBe(1);
		// A different place keeps both.
		const other = runnerRequest({ ...run, address: '14 Sample St NE', where: 'Front desk, Sample Library' });
		expect(other.body).toContain('Front desk, Sample Library\n14 Sample St NE');
	});
});

describe("Dennis's lines in the emails", () => {
	const org = (o: Partial<Parameters<typeof dennisWords>[0]>) =>
		dennisWords({ before_shift_words: null, before_shift_ready: false, day_contact_words: null, day_contact_ready: false, ...o });

	test('ready words and a ready contact are in the body, with no held lines', () => {
		const words = org({
			before_shift_words: 'Your petition sheets, printed on 8½ × 14 paper. Printed, not photocopied.\nA black pen.',
			before_shift_ready: true,
			day_contact_words: 'Sam Example, 555-0100',
			day_contact_ready: true
		});
		const m = booked({ ...base, words });
		expect(m.body).toContain('Before your shift:\n- Your petition sheets, printed on 8½ × 14 paper. Printed, not photocopied.');
		expect(m.body).toContain('Questions on the day: Sam Example, 555-0100');
		expect(m.lines).toBeUndefined();
	});

	test('default bracketed words are held out of the body', () => {
		const m = booked({ ...base, words: org({ before_shift_ready: true }) });
		expect(m.body).not.toContain('[');
		expect(m.body).toContain('- A black pen.');
		expect(m.lines?.filter((l) => l.held)).toHaveLength(3);
		expect(m.lines?.map((l) => l.text)).toContain('- How to collect signatures: [Dennis\'s instructions]');
	});

	test('with nothing ready there is no heading and no double blank line', () => {
		const m = booked({ ...base, words: org({}) });
		expect(m.body).not.toContain('Before your shift:');
		expect(m.body).not.toMatch(/\n\n\n/);
		expect(m.lines?.filter((l) => l.held).length).toBeGreaterThan(0);
	});

	test('the contact line comes before Bringing a friend?', () => {
		const contact = dayContactLine('Sam Example, 555-0100', true);
		const r = reminder({ ...base, partners: [], confirmed: true, contact });
		expect(r.body.indexOf('Questions on the day: Sam Example, 555-0100')).toBeGreaterThan(-1);
		expect(r.body.indexOf('Questions on the day')).toBeLessThan(r.body.indexOf('Bringing a friend?'));
		const p = placeReminder({ shiftKey: 's1', emails: ['a@example.org'], shift: SHIFT, group: 'G', contact });
		expect(p.body.indexOf('Questions on the day')).toBeLessThan(p.body.indexOf('Bringing a friend?'));
		const held = reminder({ ...base, partners: [], confirmed: true, contact: dayContactLine('[name]', true) });
		expect(held.body).not.toContain('Questions on the day');
		expect(held.lines?.filter((l) => l.held)).toHaveLength(1);
		expect(held.body).not.toMatch(/\n\n\n/);
	});

	test('Open in Gmail carries none of the held text', () => {
		const m = booked({ ...base, words: org({ before_shift_ready: true }) });
		const url = decodeURIComponent(gmailLink(m).replace(/\+/g, ' '));
		expect(url).not.toContain('Dennis');
		expect(url).not.toContain('affidavit');
	});
});
