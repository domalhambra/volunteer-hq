import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import OpenSpots from '../../src/lib/components/OpenSpots.svelte';

// Made-up spots: one free, one at the same time as a held shift.
const spot = (key: string, start: string, end: string, where: string) =>
	({ key, date: '2026-12-10', start, end, where, address: null, part: null, open: 1 }) as never;
const body = render(OpenSpots as never, {
	props: {
		spots: [spot('s1', '10:00', '12:00', 'Example Market'), spot('s2', '14:00', '16:00', 'Test Plaza')],
		total: 2,
		held: [{ start: new Date('2026-12-10T14:00:00Z'), end: new Date('2026-12-10T23:00:00Z') }],
		query: { when: '2w', tod: 'any', ward: null },
		action: '?/take'
	} as never
}).body;

describe('open-spot checkboxes have names a screen reader can read', () => {
	it('each checkbox names its place, day and time, not just its value', () => {
		const labels = [...body.matchAll(/<input type="checkbox"[^>]*aria-label="([^"]+)"/g)].map((m) => m[1]);
		expect(labels.length).toBe(2);
		for (const l of labels) expect(l).toMatch(/(Example Market|Test Plaza), .+, .+/);
		expect(labels.some((l) => l.startsWith('Take this spot: Example Market'))).toBe(true);
	});
});
