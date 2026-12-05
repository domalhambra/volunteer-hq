import { readFileSync } from 'node:fs';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import Button from '../../src/lib/components/Button.svelte';
import SwitchBank from '../../src/lib/components/SwitchBank.svelte';
import Menu from '../../src/lib/components/Menu.svelte';
import Stepper from '../../src/lib/components/Stepper.svelte';
import { createRawSnippet } from 'svelte';
import { sourceFiles } from '../helpers/sources';

const text = (t: string) => createRawSnippet(() => ({ render: () => `<span>${t}</span>` }));

describe('Button', () => {
	it('renders a link when it has an href', () => {
		const { body } = render(Button, {
			props: { variant: 'primary', href: '/x', children: text('Go') }
		});
		expect(body).toContain('<a class="key key-primary"');
		expect(body).toContain('href="/x"');
	});

	it('renders a submit button without an href', () => {
		const { body } = render(Button, { props: { variant: 'action', children: text('Go') } });
		expect(body).toContain('<button type="submit"');
		expect(body).toContain('key key-action');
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
		expect(body).toMatch(/<details class="menu">\s*<summary class="key key-row">After a call<\/summary>/);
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

describe('materials', () => {
	const css = readFileSync('src/lib/styles/materials.css', 'utf8');
	const rule = (sel: string) => css.match(new RegExp(`\\n${sel.replace(/[.]/g, '\\.')} \\{([^}]*)\\}`))?.[1] ?? '';
	it('gives a bare .card the paper fill and edge', () => {
		expect(rule('.card')).toMatch(/background: var\(--paper\)/);
		expect(rule('.card')).toMatch(/border: 1px solid var\(--paper-edge\)/);
	});
	it('lets .card.row keep its row layout', () => {
		expect(rule('.card.row')).toContain('flex-direction: row');
	});
	it('does not mute the attention note in the status line', () => {
		expect(css).toContain('.status p:not(.attention)');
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

	it('no file under src/ other than tokens.css contains a hex color', () => {
		const offenders = sourceFiles('src').filter((f) => !f.endsWith('styles/tokens.css') && /#[0-9a-fA-F]{3,8}\b/.test(readFileSync(f, 'utf8')));
		expect(offenders).toEqual([]);
	});
});
