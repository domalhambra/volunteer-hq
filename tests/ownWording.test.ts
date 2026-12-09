import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

// Dom, Dec 8: the volunteer's page is the Volunteer Scheduling Page, its address the
// scheduling link. "Own" meaning the page or link is gone from src/ and the handbook.
// "Their own sheets", "print their own" and the like keep their words.

/** The old phrases: someone's own page or own link. */
const OLD = /\b(your|their|the|a|an|live|[a-z]+'s)\s+own\s+(\*\s+)?(page|link)s?\b/gi;

/**
 * Left on purpose: the Pipeline page's words wait for Dom (open question 9 of the
 * pipeline restructure list), and a page's own links are its own URLs, not a volunteer's.
 */
const KEPT: { file: string; text: string }[] = [
	{ file: 'src/lib/server/app/pipeline.ts', text: 'their own link' },
	{ file: 'src/routes/(app)/pipeline/+page.server.ts', text: "page's own links" }
];

function filesUnder(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		return statSync(path).isDirectory() ? filesUnder(path) : /\.(ts|svelte|js)$/.test(name) ? [path] : [];
	});
}

function oldPhrases(file: string): string[] {
	const text = readFileSync(file, 'utf8');
	return [...text.matchAll(OLD)].map((m) => m[0]).filter((found) => !KEPT.some((k) => k.file === file && found.toLowerCase() === k.text));
}

describe('"own" wording (2026-12-08)', () => {
	test('no file in src/ says someone\'s own page or own link', () => {
		const found = filesUnder('src').flatMap((f) => oldPhrases(f).map((p) => `${f}: ${p}`));
		expect(found).toEqual([]);
	});

	test('the handbook says Volunteer Scheduling Page and scheduling link', () => {
		expect(oldPhrases('docs/handbook.md')).toEqual([]);
		expect(readFileSync('docs/handbook.md', 'utf8')).toMatch(/Volunteer Scheduling Page/);
	});

	test('the check finds the old words', () => {
		expect('This is your own page.'.match(OLD)).toEqual(['your own page']);
		expect("Avery's own link".match(OLD)).toEqual(["Avery's own link"]);
		expect('They print their own sheets.'.match(OLD)).toBeNull();
	});
});
