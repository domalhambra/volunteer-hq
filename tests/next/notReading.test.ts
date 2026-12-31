import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { lastMatchedWords, parseReadError, readErrorWords } from '../../src/lib/words';

describe('a failed read is said on every new page', () => {
	test('the layout shows why and since when', () => {
		const page = readFileSync('src/routes/(next)/+layout.svelte', 'utf8');
		expect(page).toContain('role="alert"');
		expect(page).toContain('data.notReading.why');
		expect(page).toContain('data.notReading.since');
		const stored = parseReadError('store-failed');
		expect(readErrorWords(stored.kind, stored.detail).length).toBeGreaterThan(10);
		expect(lastMatchedWords(new Date('2026-12-31T16:47:16Z'), 'America/New_York')).toContain('11:47am');
	});
});
