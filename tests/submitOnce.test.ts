import { describe, expect, test } from 'vitest';
import { onSubmit, release, SAVING } from '../src/lib/submitOnce';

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
const submit = (target: unknown, submitter: ReturnType<typeof button> | null = null) => {
	const e = { defaultPrevented: false, target, submitter, preventDefault: () => (e.defaultPrevented = true) };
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

	test('the pressed button says Saving and the page is told; the other buttons only go quiet (Dennis, 2026-12-12)', () => {
		const yes = button();
		const no = button();
		const f = form('post', [yes, no]);
		const calls: boolean[] = [];
		onSubmit(submit(f, no), now, (on) => calls.push(on));
		expect(no.getAttribute('data-saving')).toBe(SAVING);
		expect(yes.getAttribute('data-saving')).toBeNull();
		expect(yes.disabled).toBe(true);
		expect(calls).toEqual([true]);
	});

	test('Enter on a one-button form marks that button', () => {
		const b = button();
		onSubmit(submit(form('post', [b])), now);
		expect(b.getAttribute('data-saving')).toBe(SAVING);
	});

	test('Saving waits for the press to be read, like the disabling', () => {
		const b = button();
		const queued: (() => void)[] = [];
		const calls: boolean[] = [];
		onSubmit(submit(form('post', [b]), b), (fn) => queued.push(fn), (on) => calls.push(on));
		expect(b.getAttribute('data-saving')).toBeNull();
		expect(calls).toEqual([]);
		queued.forEach((fn) => fn());
		expect(b.getAttribute('data-saving')).toBe(SAVING);
	});

	test('a GET form shows no Saving', () => {
		const b = button();
		const calls: boolean[] = [];
		onSubmit(submit(form('get', [b]), b), now, (on) => calls.push(on));
		expect(b.getAttribute('data-saving')).toBeNull();
		expect(calls).toEqual([]);
	});

	test('a page shown again clears Saving and tells the page', () => {
		const b = button();
		const f = form('POST', [b]);
		onSubmit(submit(f, b), now);
		const calls: boolean[] = [];
		release({ querySelectorAll: () => [f] }, (on) => calls.push(on));
		expect(b.getAttribute('data-saving')).toBeNull();
		expect(b.getAttribute('aria-busy')).toBeNull();
		expect(calls).toEqual([false]);
	});
});
