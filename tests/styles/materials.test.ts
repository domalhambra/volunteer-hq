import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync('src/lib/styles/materials.css', 'utf8');

// Every rule, with its selector list split on commas (no selector here holds a comma inside parentheses).
const all = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
	sels: m[1].replace(/\/\*[\s\S]*?\*\//g, '').split(',').map((x) => x.trim()),
	body: m[2]
}));
// The bodies of every rule that lists exactly this selector.
const bodyOf = (selector: string) => all.filter((r) => r.sels.includes(selector)).map((r) => r.body).join(' ');
const has = (selector: string) => all.some((r) => r.sels.includes(selector));

describe('every control looks pressable (change 38)', () => {
	it('.key-row and .key-quiet are raised metal and sink when pressed', () => {
		for (const k of ['.key-row', '.key-quiet']) {
			const rest = bodyOf(k);
			expect(rest, k).toContain('var(--metal)');
			expect(rest, k).toContain('background-image');
			expect(rest, k).toContain('var(--bevel-hi-control)');
			expect(rest, k).toContain('var(--drop-control)');
			expect(bodyOf(`${k}:active`), k).toContain('var(--inset-key)');
		}
	});

	const SUM = 'details > summary:not(.key)';

	it('a details summary that is not a key has an edge and a chevron', () => {
		expect(bodyOf(SUM)).toMatch(/border:\s*1px solid var\(--control-edge\)/);
		expect(bodyOf(SUM + '::after')).toContain('border-right');
		expect(bodyOf('details[open] > summary:not(.key)::after')).toContain('rotate');
		expect(bodyOf(SUM)).toContain('var(--metal)');
		expect(bodyOf('details[open] > summary:not(.key)')).toContain('var(--inset-key)');
	});

	it('a link chip or cell with a state class is raised and sinks when pressed', () => {
		for (const sel of ['a.tag[class*="state-"]', 'a.cell[class*="state-"]']) {
			expect(bodyOf(sel), sel).toContain('var(--bevel-hi-control)');
			expect(bodyOf(sel), sel).toContain('var(--drop-control)');
			expect(bodyOf(sel + ':active'), sel).toContain('var(--inset-key)');
		}
	});

	it('the summary strip links are raised and sink when pressed', () => {
		expect(bodyOf('nav.strip > a')).toContain('var(--bevel-hi-control)');
		expect(bodyOf('nav.strip > a:active')).toContain('var(--inset-key)');
	});

	it('status words stay flat: only links with a state class are raised', () => {
		const raised = all.filter((r) => r.body.includes('var(--drop-control)')).flatMap((r) => r.sels);
		expect(raised.filter((x) => /span/.test(x))).toEqual([]);
		expect(raised.filter((x) => /\.tag/.test(x) && !/^a\.tag/.test(x))).toEqual([]);
	});

	it('a summary that is a key sinks while its menu is open (it is raised through .key-row)', () => {
		expect(bodyOf('details[open] > summary.key')).toContain('var(--inset-key)');
	});

	it('the summary strip wraps on a phone', () => {
		// The rules inside every phone-width media block, read the same way as the rest.
		const phone = [...css.matchAll(/@media \(max-width: 767px\) \{([\s\S]*?)\n\}/g)].flatMap((m) =>
			[...m[1].matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((r) => ({ sels: r[1].split(',').map((x) => x.trim()), body: r[2] }))
		);
		const strip = phone.filter((r) => r.sels.includes('nav.strip')).map((r) => r.body).join(' ');
		expect(strip).toMatch(/flex-wrap:\s*wrap/);
	});

	it('every raised rule of change 38 has its flat fallback (canon rule 7)', () => {
		const fallback = css.match(/@media \(prefers-contrast: more\)[^{]*\{([\s\S]*?)\n\}/)![1];
		for (const sel of ['details > summary:not(.key)', 'details > summary.key', 'a.tag[class*="state-"]', 'a.cell[class*="state-"]', 'nav.strip', 'nav.strip > a']) expect(fallback, sel).toContain(sel);
		expect(fallback).toContain('box-shadow: none !important');
		// An open menu key shows it is open without the sunk fill.
		expect(fallback).toMatch(/details\[open\] > summary\.key[^{]*\{[^}]*outline: 2px solid/);
	});

	it('a link in a heading is underlined', () => {
		expect(has('h3 a:not(.key)')).toBe(true);
		expect(bodyOf('h2 a:not(.key)')).toContain('text-decoration: underline');
	});
});
