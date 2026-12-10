import { describe, expect, test } from 'vitest';
import { onSubmit, release } from '../src/lib/submitOnce';

const button = () => {
	const attrs = new Map<string, string>();
	return {
		tagName: 'BUTTON',
		type: 'submit',
		disabled: false,
		getAttribute: (n: string) => attrs.get(n) ?? null,
		setAttribute: (n: string, v: string) => void attrs.set(n, v),
		removeAttribute: (n: string) => void attrs.delete(n)
	};
};
const form = (method: string | null, buttons: ReturnType<typeof button>[]) => ({
	tagName: 'FORM',
	dataset: {} as Record<string, string | undefined>,
	elements: buttons,
	getAttribute: (n: string) => (n === 'method' ? method : null)
});
const submit = (target: unknown) => {
	const e = { defaultPrevented: false, target, submitter: null, preventDefault: () => (e.defaultPrevented = true) };
	return e;
};
const now = (fn: () => void) => fn();

describe('one press per form (A7)', () => {
	test('the first press goes through and disables the buttons; a second is stopped', () => {
		const b = button();
		const f = form('POST', [b]);
		const first = submit(f);
		onSubmit(first, now);
		expect(first.defaultPrevented).toBe(false);
		expect(b.disabled).toBe(true);
		expect(b.getAttribute('aria-busy')).toBe('true');
		const second = submit(f);
		onSubmit(second, now);
		expect(second.defaultPrevented).toBe(true);
	});

	test('buttons are disabled after the press is read, not before', () => {
		const b = button();
		const queued: (() => void)[] = [];
		onSubmit(submit(form('post', [b])), (fn) => queued.push(fn));
		expect(b.disabled).toBe(false);
		queued.forEach((fn) => fn());
		expect(b.disabled).toBe(true);
	});

	test('a GET form (a filter) is left alone', () => {
		const b = button();
		const f = form(null, [b]);
		onSubmit(submit(f), now);
		const again = submit(f);
		onSubmit(again, now);
		expect(again.defaultPrevented).toBe(false);
		expect(b.disabled).toBe(false);
	});

	test('a page shown again makes its forms live again', () => {
		const b = button();
		const f = form('POST', [b]);
		onSubmit(submit(f), now);
		release({ querySelectorAll: () => [f] });
		expect(b.disabled).toBe(false);
		const again = submit(f);
		onSubmit(again, now);
		expect(again.defaultPrevented).toBe(false);
	});
});
