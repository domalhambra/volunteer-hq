import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

// SvelteKit 3 dropped data-sveltekit-noscroll: it is ignored, and the page jumps to the top.
// The name that keeps scroll (and focus) is data-sveltekit-reset="false" (2026-12-12).
// It also skips the jump to a #anchor, so never put it on or around a "Pick this shift" link.

function filesUnder(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		return statSync(path).isDirectory() ? filesUnder(path) : /\.(ts|svelte|js)$/.test(name) ? [path] : [];
	});
}

describe('scroll-keeping links', () => {
	test('src/ uses no data-sveltekit-noscroll', () => {
		const found = filesUnder('src').filter((f) => readFileSync(f, 'utf8').includes('data-sveltekit-noscroll'));
		expect(found).toEqual([]);
	});

	test('the volunteer page keeps scroll on the calendar, the filters and the day sheet', () => {
		const page = readFileSync('src/routes/(public)/v/[token]/+page.svelte', 'utf8');
		expect(page).toMatch(/<div class="filters" data-sveltekit-reset="false">/);
		expect(page).toMatch(/<div class="cal-col" data-sveltekit-reset="false">/);
		const sheet = readFileSync('src/lib/components/DaySheet.svelte', 'utf8');
		expect(sheet.match(/data-sveltekit-reset="false"/g)?.length).toBe(2);
	});

	test('no Pick this shift link sits inside a scroll-keeping container', () => {
		const page = readFileSync('src/routes/(public)/v/[token]/+page.svelte', 'utf8');
		const panel = page.slice(page.indexOf('{#snippet dayPanel'), page.indexOf('{/snippet}', page.indexOf('{#snippet dayPanel')));
		expect(panel.length).toBeGreaterThan(0);
		expect(panel).not.toMatch(/<(section|div|ul|li)[^>]*data-sveltekit-reset="false"/);
	});

	test('the own-time box never sits inside a scroll-keeping container', () => {
		const page = readFileSync('src/routes/(public)/v/[token]/+page.svelte', 'utf8');
		const calStart = page.indexOf('<div class="cal-col" data-sveltekit-reset="false">');
		expect(calStart).toBeGreaterThan(-1);
		const calClose = page.indexOf('</div>', calStart);
		const calBlock = page.slice(calStart, calClose);
		expect(calBlock).not.toContain('ownTimeBand');
		expect(calBlock).not.toContain('own-time');
		const ownBandStart = page.indexOf('{#snippet ownTimeBand');
		const ownBand = page.slice(ownBandStart, page.indexOf('{/snippet}', ownBandStart));
		expect(ownBand).not.toContain('data-sveltekit-reset="false"');
	});
});
