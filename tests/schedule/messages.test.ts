import { describe, expect, test } from 'vitest';
import { ask, booked, changed, gmailLink, placeReminder, reminder, theWeek, whoIsFree, yourLink } from '../../src/lib/schedule/messages';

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
});
