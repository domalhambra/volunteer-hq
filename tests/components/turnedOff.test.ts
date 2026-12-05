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
	it('with only an email, Email is the one primary key and the line does not mention Text', () => {
		const body = html({ ...base, phone: null, email });
		expect(primaries(body)).toEqual(['Email Sam']);
		expect(text(body)).not.toMatch(/Text/);
		expect(text(body)).toContain('Email starts a message for you, asking for a new link.');
	});

	it('with only a phone, Call is primary and Text is offered', () => {
		const body = html({ ...base, phone, email: null });
		expect(primaries(body)).toEqual(['Call Sam']);
		expect(body).toContain('Text Sam');
		expect(text(body)).toContain('Text starts a message for you, asking for a new link.');
	});

	it('with both, Call is primary and the line names Text and Email', () => {
		const body = html({ ...base, phone, email });
		expect(primaries(body)).toEqual(['Call Sam']);
		expect(text(body)).toContain('Text and Email start a message for you, asking for a new link.');
	});
});
