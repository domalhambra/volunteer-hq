import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { sourceFiles } from '../helpers/sources';

const pages = sourceFiles('src').filter((f) => f.endsWith('.svelte'));
const read = (f: string) => readFileSync(f, 'utf8');
const style = (f: string) => (read(f).match(/<style>[\s\S]*?<\/style>/g) ?? []).join('');

describe('every page is on the tokens and the materials', () => {
	it('finds the pages', () => expect(pages.length).toBeGreaterThan(40));

	it.each(['ghost', 'dark', 'amberline', 'grid', 'button', 'wide', 'link', 'small', 'primary', 'secondary'])(
		'no page uses the old class "%s"',
		(cls) => {
			const hits = pages.filter((f) => {
				const src = read(f).replace(/<style>[\s\S]*?<\/style>/g, '');
				return new RegExp(`class="[^"]*\\b${cls}\\b|class:${cls}\\b`).test(src);
			});
			expect(hits).toEqual([]);
		}
	);

	it('no list row wears the old "who" class (it is only the inline name and marks now)', () => {
		expect(pages.filter((f) => /<li[^>]*class="[^"]*\bwho\b/.test(read(f)))).toEqual([]);
	});

	it('the layouts keep none of the old globals, and the app layout none that materials.css defines', () => {
		const OLD = ['.ghost', '.dark', '.amberline', '.grid', '.button', '.small', 'button.link', 'main.wide'];
		const MATERIALS = ['.who', '.pill', '.plus', '.choice', 'fieldset', 'legend', 'ul.plain', 'pre.copy', "input[type='email']"];
		for (const f of ['src/routes/(app)/+layout.svelte', 'src/routes/+layout.svelte', 'src/routes/(public)/+layout.svelte'])
			for (const g of OLD) expect(read(f), `${f} ${g}`).not.toContain(`:global(${g}`);
		for (const g of MATERIALS) expect(read('src/routes/(app)/+layout.svelte'), g).not.toContain(`:global(${g}`);
	});

	it('no file under src/ but tokens.css holds a hex color', () => {
		const offenders = sourceFiles('src').filter((f) => !f.endsWith('styles/tokens.css') && /#[0-9a-fA-F]{3,8}\b/.test(read(f)));
		expect(offenders).toEqual([]);
	});

	it('no page style block holds a fixed font, padding, margin or gap size', () => {
		for (const f of pages) {
			expect(style(f), f).not.toMatch(/font-size:\s*[\d.]+(rem|px)/);
			expect(style(f), f).not.toMatch(/(padding|margin|gap)[^;]*[\d.]+(rem|px)/);
		}
	});

	it('no page style block redefines a shared class from materials.css', () => {
		for (const f of pages) expect(style(f), f).not.toMatch(/(^|[\s,}])\.(stack|bar|card|paper|plate|well|window|pill)\s*[{,.:\s]/);
	});

	// These pages hold a primary in each of several states that never show together; the
	// rendered pages are checked state by state in tests/routes/app.test.ts, connect.test.ts, join.test.ts and ownLink.test.ts.
	const ONE_PER_STATE = [
		'src/routes/(app)/people/[key]/+page.svelte',
		'src/routes/(app)/book/+page.svelte',
		'src/routes/(app)/import/+page.svelte',
		'src/routes/home/connect/+page.svelte',
		'src/routes/(app)/petition/handoff/+page.svelte',
		'src/routes/(public)/join/[slug]/+page.svelte',
		'src/routes/(public)/v/[token]/+page.svelte',
		'src/routes/(public)/v/[token]/sheets/+page.svelte',
		'src/routes/(public)/v/[token]/report/+page.svelte',
		// One step of Messages: Open in Gmail, Text, Copy the message or the next step, one per state.
		'src/routes/(app)/messages/[step=step]/+page.svelte'
	];
	it('a page has at most one primary button', () => {
		for (const f of pages.filter((p) => !ONE_PER_STATE.includes(p))) expect((read(f).match(/variant="primary"/g) ?? []).length, f).toBeLessThanOrEqual(1);
	});

	it('every page body sits in the page frame', () => {
		const bare = pages.filter((f) => /<main(?![^>]*\bwrap\b)/.test(read(f)));
		expect(bare).toEqual([]);
	});

	it('no interface text holds an em dash', () => {
		const hits = pages.filter((f) => read(f).replace(/<style>[\s\S]*?<\/style>/g, '').includes('—'));
		expect(hits).toEqual([]);
	});

	it('no inline style sets a fixed rem size', () => {
		const hits = pages.filter((f) => /style="[^"]*\d(rem|px)/.test(read(f)));
		expect(hits).toEqual([]);
	});
});
