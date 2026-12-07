import { render } from 'svelte/server';
import { describe, expect, test } from 'vitest';
import MessageCard from '../../src/lib/components/MessageCard.svelte';
import MessagesPage from '../../src/routes/(app)/messages/+page.svelte';
import type { Message } from '../../src/lib/schedule/messages';

const msg: Message = {
	about: 'reminder:made-up',
	kind: 'reminder',
	to: ['blake@example.org'],
	bcc: false,
	subject: 'See you tomorrow at Example Street Fair',
	body: 'Hi Blake. See you tomorrow.\n\nSaturday, December 5\n10 am to 1 pm\n\nThanks,\nMade-up Group',
	toName: 'Blake'
};
const html = (props: Record<string, unknown>) => render(MessageCard, { props: { message: msg, title: 'To Blake', ...props } }).body;
const text = (b: string) => b.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<!--[^>]*-->/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

describe('a message card', () => {
	test('shows the first line and folds the rest', () => {
		const b = html({});
		const fold = b.match(/<details[^>]*>([\s\S]*?)<\/details>/)![1];
		expect(fold).toContain('Show full message');
		expect(fold).toMatch(/<summary class="key key-row\b/);
		expect(fold).toContain('10 am to 1 pm');
		const outside = b.replace(/<details[\s\S]*?<\/details>/, '');
		expect(outside).toContain('Hi Blake. See you tomorrow.');
		expect(outside).not.toContain('10 am to 1 pm');
		expect(b).not.toMatch(/<details[^>]*\bopen\b/);
	});

	test('Open in Gmail and I sent it share the To line', () => {
		const b = html({});
		const head = b.match(/<div class="[^"]*\bto-line\b[^"]*">([\s\S]*?)<\/div>/)![1];
		expect(head).toContain('To Blake');
		expect(head).toContain('Open in Gmail');
		expect(head).toContain('I sent it');
		expect(head).toContain('href="https://mail.google.com');
	});

	test('a quiet line names the address and subject, and three copy keys follow', () => {
		const t = text(html({}));
		expect(t).toContain('blake@example.org');
		expect(t).toContain('Subject: See you tomorrow at Example Street Fair');
		for (const k of ['Copy the message', 'Copy the subject', 'Copy the address']) expect(t).toContain(k);
	});

	test('a Bcc card folds the same way and says to use Bcc', () => {
		const b = html({ message: { ...msg, to: ['a@example.org', 'b@example.org'], bcc: true } });
		expect(b).toContain('Show full message');
		expect(text(b)).toContain('Bcc');
	});

	test('with no address there is no address copy key', () => {
		const b = html({ message: { ...msg, to: [] } });
		expect(text(b)).toContain('No email address on file');
		expect(text(b)).not.toContain('Copy the address');
	});

	test('a sent message is a quiet line only', () => {
		const b = html({ sent: 'December 5' });
		expect(text(b)).toContain('You marked this sent on December 5');
		expect(b).not.toContain('Open in Gmail');
	});

	test('held lines show gold in the full message with a tag, and only there', () => {
		const message: Message = {
			...msg,
			body: 'Hi Blake.\n\nThanks,\nMade-up Group',
			lines: [
				{ text: 'Hi Blake.', held: false },
				{ text: '- Held one', held: true },
				{ text: '- Held two', held: true },
				{ text: '- Held three', held: true },
				{ text: 'Thanks,', held: false }
			]
		};
		const b = html({ message });
		const fold = b.match(/<details[^>]*>([\s\S]*?)<\/details>/)![1];
		expect(text(fold)).toContain('3 lines wait for Dennis');
		expect(text(fold)).toContain('Left out of the email until he fills them in.');
		for (const l of ['- Held one', '- Held two', '- Held three']) expect(fold).toMatch(new RegExp(`<span class="held[^"]*">${l}</span>`));
		// Copy the message is fed message.body, which leaves held lines out; the held text sits only in the fold.
		expect(b.replace(/<details[\s\S]*?<\/details>/, '')).not.toContain('Held one');
	});

	test('dismiss stays when dismissable', () => {
		expect(html({ dismissable: true })).toContain('Dismiss');
	});
});

describe('the Messages page tools', () => {
	test("read \"Write the week's email\" and \"Write an ask-who-is-free email\"", () => {
		const data = { waiting: 0, days: [], others: [], reports: [], one: null, sent: {}, text: null, moved: true };
		const t = text(render(MessagesPage, { props: { data } as never }).body);
		expect(t).toContain("Write the week's email");
		expect(t).toContain('Write an ask-who-is-free email');
		expect(t).not.toContain('Email the week');
		expect(t).not.toContain('Ask who is free');
	});
});

describe('the Messages page, tentative people', () => {
	test('the reminder note says Tentative, not pencilled', () => {
		const shift = { key: 'k', where: { name: 'Example Park' }, start: '10:00', end: '12:00', people: [{ state: 'pencilled' }] };
		const data = { waiting: 0, days: [{ date: '2026-12-05', title: 'Saturday, December 5', groups: [{ shift, each: [], together: null }] }], others: [], reports: [], one: null, sent: {}, text: null, moved: true };
		const t = text(render(MessagesPage, { props: { data } as never }).body);
		expect(t).toContain('Tentative people get no reminder until they say yes.');
		expect(t).not.toContain('Pencilled');
	});
});
