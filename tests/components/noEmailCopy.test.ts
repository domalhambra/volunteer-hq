import { render } from 'svelte/server';
import { describe, expect, test, vi } from 'vitest';
import MessageCard from '../../src/lib/components/MessageCard.svelte';
import StepRow from '../../src/lib/components/StepRow.svelte';
import type { Message } from '../../src/lib/schedule/messages';

vi.mock('../../src/lib/components/CopyButton.svelte', async () => ({ default: (await import('../helpers/CopyProbe.svelte')).default }));

const TYPED = 'Typed on the tab.';
const OWN = 'The app words.';
const base: Message = {
	about: 'reminder:made-up',
	kind: 'reminder',
	to: [],
	bcc: false,
	subject: 'See you tomorrow',
	body: TYPED,
	text: OWN,
	toName: 'Blake'
};
const withEmail: Message = { ...base, to: ['blake@example.org'] };
const due = { words: 'Today', soon: true } as never;
const copied = (html: string) => html.match(/data-copy="Message" data-text="([^"]*)"/)?.[1];
const card = (message: Message) => copied(render(MessageCard, { props: { message, title: 'To Blake' } }).body);
const row = (message: Message) => copied(render(StepRow, { props: { message, due, what: 'A shift', note: null, phone: null, back: '' } }).body);

describe('copying a message for a person with no email', () => {
	test('the card copies the app\'s own words, and the template when there is an address', () => {
		expect(card(base)).toBe(OWN);
		expect(card(withEmail)).toBe(TYPED);
	});

	test('the Show all row copies the app\'s own words, and the template when there is an address', () => {
		expect(row(base)).toBe(OWN);
		expect(row(withEmail)).toBe(TYPED);
	});
});
