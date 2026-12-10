import { readFileSync } from 'node:fs';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import Button from '../../src/lib/components/Button.svelte';
import SwitchBank from '../../src/lib/components/SwitchBank.svelte';
import Menu from '../../src/lib/components/Menu.svelte';
import Stepper from '../../src/lib/components/Stepper.svelte';
import { createRawSnippet } from 'svelte';
import { sourceFiles } from '../helpers/sources';
import { controls, elements } from '../helpers/html';

const text = (t: string) => createRawSnippet(() => ({ render: () => `<span>${t}</span>` }));

describe('Button', () => {
	it('renders a link when it has an href', () => {
		const { body } = render(Button, {
			props: { variant: 'primary', href: '/x', children: text('Go') }
		});
		const [link] = controls(body);
		expect(link).toMatchObject({ tag: 'a', text: 'Go', attrs: { href: '/x' } });
		expect(link.attrs.class.split(' ')).toContain('key-primary');
	});

	it('renders a submit button without an href', () => {
		const { body } = render(Button, { props: { variant: 'action', children: text('Go') } });
		const [button] = controls(body);
		expect(button).toMatchObject({ tag: 'button', text: 'Go', attrs: { type: 'submit' } });
		expect(button.attrs.class.split(' ')).toContain('key-action');
	});

	it('passes name, value and formaction to the button', () => {
		const { body } = render(Button, {
			props: { variant: 'row', name: 'n', value: 'v', formaction: '?/do', children: text('Go') }
		});
		expect(body).toContain('name="n"');
		expect(body).toContain('value="v"');
		expect(body).toContain('formaction="?/do"');
	});
});

describe('Menu', () => {
	it('is a details element with a one-line summary', () => {
		const { body } = render(Menu, { props: { label: 'After a call', children: text('x') } });
		const [menu] = elements(body, 'details');
		expect(menu).toBeDefined();
		expect(elements(menu.html, 'summary').map((e) => e.text)).toEqual(['After a call']);
	});
});

describe('SwitchBank', () => {
	it('marks exactly one key current and prints its count', () => {
		const { body } = render(SwitchBank, {
			props: {
				label: 'Which people',
				items: [
					{ href: '/a', label: 'To contact', count: 79, current: true },
					{ href: '/b', label: 'New', count: '29' }
				]
			}
		});
		expect(body).toContain('aria-label="Which people"');
		expect(body.match(/aria-current="page"/g)).toHaveLength(1);
		expect(body).toMatch(/To contact\s*(?:<!--[^>]*-->)?<span class="count">79<\/span>/);
		expect(body).toMatch(/New\s*(?:<!--[^>]*-->)?<span class="count">29<\/span>/);
	});
});

describe('Stepper', () => {
	it('has an Earlier and a Later link', () => {
		const { body } = render(Stepper, {
			props: { label: 'Move through the weeks', earlier: '/e', later: '/l' }
		});
		expect(body).toContain('aria-label="Move through the weeks"');
		expect(body).toMatch(/href="\/e"[^>]*>\s*Earlier/);
		expect(body).toMatch(/href="\/l"[^>]*>\s*Later/);
	});
});

describe('tokens', () => {
	const css = readFileSync('src/lib/styles/tokens.css', 'utf8');
	it.each([
		'--fs-body: 18px',
		'--control-min: 36px',
		'--control-h: 40px',
		'--page-max: 1200px'
	])('holds %s', (decl) => {
		expect(css).toContain(decl);
	});

	it('no rgba outside tokens.css restates a palette color: only black and white alpha shadows', () => {
		const offenders = sourceFiles('src')
			.filter((f) => !f.endsWith('styles/tokens.css'))
			.flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/g)].map((m) => `${f}: ${m[0]}`))
			.filter((s) => !/\(\s*0\s*,\s*0\s*,\s*0$|\(\s*255\s*,\s*255\s*,\s*255$/.test(s));
		expect(offenders).toEqual([]);
	});
});
