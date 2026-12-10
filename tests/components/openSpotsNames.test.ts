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
		query: { when: '2w', tod: 'any', part: null },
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

// Priority star: a (made-up) set of spots on one day.
const pri = (key: string, start: string, where: string, extra: object) =>
	({ ...(spot(key, start, '16:00', where) as object), ...extra }) as never;
const renderSpots = (spots: never[]) =>
	render(OpenSpots as never, {
		props: { spots, total: spots.length, held: [], query: { when: '2w', tod: 'any', part: null }, action: '?/take' } as never
	}).body;
const LEGEND = '★ Priority shift: please consider these first.';

describe('the priority star on the open-spots list', () => {
	const body = renderSpots([
		pri('a', '10:00', 'Example Market', {}),
		pri('b', '14:00', 'Test Plaza', { placePriority: true }),
		pri('c', '14:00', 'Sample Library', { placePriority: true }),
		pri('d', '09:00', 'Another Place', { priority: 'star' })
	]);
	const text = body.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
	it('lists ticked places first, then by start and place', () => {
		const order = [...body.matchAll(/name="shift" value="(\w)"/g)].map((m) => m[1]);
		expect(order).toEqual(['c', 'b', 'd', 'a']);
	});
	it('stars each ticked-place spot, with Priority as its name', () => {
		expect(body.match(/role="img" aria-label="Priority"[^>]*>★</g)).toHaveLength(2);
	});
	it('a Priority data star alone does not lift a spot or draw a star', () => {
		const dRow = body.split('<li').find((p) => p.includes('value="d"'))!;
		expect(dRow).not.toContain('★');
	});
	it('shows the legend once, above the list', () => {
		expect(text.split(LEGEND).length).toBe(2);
		expect(body.indexOf('priority-legend')).toBeLessThan(body.indexOf('class="spots'));
	});
	it('no ticked spot: no legend and no star', () => {
		const other = renderSpots([pri('a', '10:00', 'Example Market', {}), pri('d', '09:00', 'Another Place', { priority: 'star' })]);
		expect(other).not.toContain('Priority shift');
		expect(other).not.toContain('aria-label="Priority"');
	});
});
