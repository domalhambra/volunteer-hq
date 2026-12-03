import { describe, expect, test } from 'vitest';
import { safeBack } from '../../src/lib/server/safeBack';

const FALLBACK = '/schedule';

describe('safeBack', () => {
	test.each([
		['//evil.org'],
		['/\\evil.org'],
		['/\\/evil.org'],
		['\\\\evil.org'],
		['https://evil.org'],
		['javascript:alert(1)'],
		[' /x'],
		['/\t/evil.org'],
		['/ok\\path'],
		[''],
		[null],
		[undefined],
		[42]
	])('%j falls back', (raw) => {
		expect(safeBack(raw, FALLBACK)).toBe(FALLBACK);
	});

	test('an encoded backslash stays a path on this origin', () => {
		const out = safeBack('/%5Cevil.org', FALLBACK);
		expect(new URL(out, 'http://x.invalid').origin).toBe('http://x.invalid');
	});

	test.each([['/updates'], ['/people?group=3&q=a b'], ['/schedule?zoom=1&day=2026-12-04']])('%s passes through unchanged', (raw) => {
		expect(safeBack(raw, FALLBACK)).toBe(raw);
	});
});
