import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import TurnedOff from '../../src/lib/components/TurnedOff.svelte';

const base = { group: 'Made-up Group', who: 'Sam', signup: '/join/made-up', free: null };
const phone = { words: '(202) 555-0101', tel: 'tel:+12025550101', sms: 'sms:+12025550101' };
const email = { address: 'sam@example.org', mailto: 'mailto:sam%40example.org' };
const html = (off: object) => render(TurnedOff, { props: { off } as never }).body;
const text = (s: string) => s.replace(/<!--.*?-->/g, '').replace(/<[^>]*>/g, '');
const primaries = (body: string) => [...body.matchAll(/<a class="key key-primary"[^>]*>(.*?)<\/a>/g)].map((m) => text(m[1]));

describe('the turned-off link page', () => {
	it('with only an email, Email is the one primary key and the line does not mention Message', () => {
		const body = html({ ...base, phone: null, email });
		expect(primaries(body)).toEqual(['Email Sam']);
		expect(text(body)).not.toMatch(/Text|Message [A-Z]/);
		expect(text(body)).toContain('Email starts a message for you, asking for a new link.');
	});

	it('with only a phone, Call is primary and Message is offered (never Text)', () => {
		const body = html({ ...base, phone, email: null });
		expect(primaries(body)).toEqual(['Call Sam']);
		expect(body).toContain('Message Sam');
		expect(text(body)).not.toMatch(/\bText\b/);
		expect(text(body)).toContain('Message starts one for you, asking for a new link.');
	});

	it('with both, Call is primary and the line names Message and Email', () => {
		const body = html({ ...base, phone, email });
		expect(primaries(body)).toEqual(['Call Sam']);
		expect(text(body)).toContain('Message and Email start a message for you, asking for a new link.');
	});

	it('the sign-up link button opens the finder and says so (spec 5)', () => {
		const body = html({ ...base, phone, email });
		const t = text(body);
		expect(t).toContain('Or find your page now');
		expect(t).toContain("You don't need the old link. Type the phone number or email you gave us, and you go straight to your own page to book shifts.");
		expect(body).toMatch(/<a class="key key-action" href="\/join\/made-up"[^>]*>(<!---->)?Find your page/);
		expect(t).not.toMatch(/See open spots|sign up|Pick an open spot/);
		expect(t).not.toContain('—');
	});

	it('with no contact, Find your page is the one primary key; When are you free sits beside it', () => {
		const body = html({ ...base, phone: null, email: null, free: '/free/made-up' });
		expect(primaries(body)).toEqual(['Find your page']);
		expect(text(body)).toContain('Or tell us when you are free and we will match you.');
		expect(body).toContain('Tell us when you are free');
	});

	it('with only When are you free, the panel is about that', () => {
		const t = text(html({ ...base, signup: null, phone, email: null, free: '/free/made-up' }));
		expect(t).toContain('Or tell us when you are free');
		expect(t).not.toContain('Find your page');
	});
});
