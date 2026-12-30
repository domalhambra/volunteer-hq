import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import OpenSpots from '../../src/lib/components/OpenSpots.svelte';

// Made-up spots: one free, one at the same time as a held shift.
const spot = (key: string, start: string, end: string, where: string) =>
	({ key, date: '2026-12-10', start, end, where, address: null, part: null, spots: 3, open: 1 }) as never;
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
		expect(labels.some((l) => l.startsWith('Take this shift: Example Market'))).toBe(true);
		expect(body).toContain('1 of 3 shifts open');
	});
});

// Priority star: a (made-up) set of spots on one day.
const pri = (key: string, start: string, where: string, extra: object) =>
	({ ...(spot(key, start, '16:00', where) as object), ...extra }) as never;
const renderSpots = (spots: never[]) =>
	render(OpenSpots as never, {
		props: { spots, total: spots.length, held: [], query: { when: '2w', tod: 'any', part: null }, action: '?/take' } as never
	}).body;
const PINNED_HEAD = '★ Top priority shifts: please consider these first';
const MORE_HEAD = '★ More priority shifts';

describe('the priority star on the open-spots list', () => {
	const body = renderSpots([
		pri('a', '10:00', 'Example Market', {}),
		pri('b', '14:00', 'Test Plaza', { placePriority: true }),
		pri('c', '14:00', 'Sample Library', { placePriority: true }),
		pri('e', '16:00', 'Made-up Courthouse', { shiftPriority: true }),
		pri('d', '09:00', 'Another Place', {})
	]);
	const text = body.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
	const rowFor = (html: string, value: string) => html.split('<li ').find((p) => p.includes(`value="${value}"`))!;

	it('lists Shifts priority first, then Places priority, then the rest by start and place', () => {
		const order = [...body.matchAll(/name="shift" value="(\w)"/g)].map((m) => m[1]);
		expect(order).toEqual(['e', 'c', 'b', 'd', 'a']);
	});
	it('renders the solid Priority shift badge before <strong> on each priority row with is-priority', () => {
		expect(body.match(/<span class="priority-badge[^"]*"><span aria-hidden="true">★<\/span> Priority shift<\/span>/g)).toHaveLength(3);
		for (const val of ['e', 'b', 'c']) {
			const row = rowFor(body, val);
			expect(row).toMatch(/class="[^"]*is-priority/);
			const badgeAt = row.search(/<span class="priority-badge[^"]*">/);
			const strongAt = row.indexOf('<strong');
			expect(badgeAt).toBeGreaterThan(-1);
			expect(badgeAt).toBeLessThan(strongAt);
			expect(row).not.toMatch(/<strong[^>]*>[^<]*<span class="priority-badge/);
		}
		expect(body).not.toContain('role="img" aria-label="Priority"');
	});
	it('an unticked spot does not lift or draw a badge or is-priority', () => {
		const dRow = rowFor(body, 'd');
		expect(dRow).not.toContain('★');
		expect(dRow).not.toContain('priority-badge');
		expect(dRow).not.toContain('is-priority');
	});
	it('a clashing priority spot gets both clash and is-priority and retains priority-badge', () => {
		const clashBody = render(OpenSpots as never, {
			props: {
				spots: [pri('p1', '14:00', 'Test Plaza', { placePriority: true })],
				total: 1,
				held: [{ start: new Date('2026-12-10T14:00:00Z'), end: new Date('2026-12-10T16:00:00Z') }],
				query: { when: '2w', tod: 'any', part: null },
				action: '?/take'
			} as never
		}).body;
		const row = clashBody.split('<li ').find((p) => p.includes('Test Plaza'))!;
		expect(row).toMatch(/class="[^"]*clash/);
		expect(row).toMatch(/class="[^"]*is-priority/);
		expect(row).toContain('priority-badge');
	});
	it('spots past day 4 inside <details class="later"> also render is-priority and priority-badge identically', () => {
		const daySpot = (key: string, date: string, where: string, extra: object = {}) =>
			({ key, date, start: '10:00', end: '12:00', where, address: null, part: null, open: 1, ...extra }) as never;
		const manyBody = renderSpots([
			daySpot('d1', '2026-12-10', 'Example Market'),
			daySpot('d2', '2026-12-11', 'Example Market'),
			daySpot('d3', '2026-12-12', 'Example Market'),
			daySpot('d4', '2026-12-13', 'Example Market'),
			daySpot('d5', '2026-12-14', 'Test Plaza', { placePriority: true })
		]);
		const laterSection = manyBody.split('<details class="later">')[1]!;
		const laterRow = laterSection.split('<li ').find((p) => p.includes('value="d5"'))!;
		expect(laterRow).toMatch(/class="[^"]*is-priority/);
		expect(laterRow).toContain('priority-badge');
	});
	it('splits the day in headed groups, pinned first, then the other priority shifts, and drops the old legend line (2026-12-30)', () => {
		expect(body).not.toContain('priority-legend');
		expect(text).not.toContain('Priority shift: please consider these first.');
		expect(text).toContain(`${PINNED_HEAD} 1 shift`);
		expect(text).toContain(`${MORE_HEAD} 2 shifts`);
		expect(body.match(/<li class="grouphead[^"]*\bpri\b/g)).toHaveLength(2);
		expect(text).toContain('Other shifts this day 2 shifts');
		const priAt = body.search(/<li class="grouphead[^"]*\bpri\b/);
		const otherAt = body.indexOf('Other shifts this day');
		expect(priAt).toBeGreaterThan(body.indexOf('class="dayhead'));
		expect(priAt).toBeLessThan(body.indexOf('value="e"'));
		expect(otherAt).toBeGreaterThan(body.indexOf('value="b"'));
		expect(otherAt).toBeLessThan(body.indexOf('value="d"'));
	});
	it('no ticked spot: no legend and no badge', () => {
		const other = renderSpots([pri('a', '10:00', 'Example Market', {}), pri('d', '09:00', 'Another Place', {})]);
		expect(other).not.toContain('Priority shift');
		expect(other).not.toContain('priority-badge');
		expect(other).not.toContain('aria-label="Priority"');
		// A day with no priority shift keeps its date alone: no group headings.
		expect(other).not.toContain('grouphead');
	});
	it('shows the empty-ward line when a ward is picked and every shown shift is in another ward, and omits it when one is in that ward', () => {
		const otherWard = render(OpenSpots as never, {
			props: {
				spots: [pri('e', '09:00', 'Made-up Courthouse', { ward: 'Ward 2', shiftPriority: true })],
				total: 1,
				held: [],
				query: { when: '2w', tod: 'any', ward: 'Ward 7' },
				wards: ['Ward 2', 'Ward 7'],
				action: '?/take'
			} as never
		}).body;
		expect(otherWard).toContain('No open shift in Ward 7 matches your filters. These priority shifts are in other wards.');

		const withSameWard = render(OpenSpots as never, {
			props: {
				spots: [
					pri('e', '09:00', 'Made-up Courthouse', { ward: 'Ward 2', shiftPriority: true }),
					pri('f', '10:00', 'Example Market', { ward: 'Ward 7' })
				],
				total: 2,
				held: [],
				query: { when: '2w', tod: 'any', ward: 'Ward 7' },
				wards: ['Ward 2', 'Ward 7'],
				action: '?/take'
			} as never
		}).body;
		expect(withSameWard).not.toContain('No open shift in Ward 7 matches your filters right now.');
	});
});
