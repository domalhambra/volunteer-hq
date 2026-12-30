import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import OpenSpots from '../../src/lib/components/OpenSpots.svelte';

// Made-up spots: one free, one at the same time as a held shift.
const spot = (key: string, start: string, end: string, where: string, extra: object = {}) =>
	({ key, date: '2026-12-10', start, end, where, address: null, part: null, ward: null, spots: 3, open: 1, toConfirm: false, ...extra }) as never;
const body = render(OpenSpots as never, {
	props: {
		spots: [spot('s1', '10:00', '12:00', 'Example Market', { ward: 'Ward 2', part: 'Northwest', address: '100 Main St' }), spot('s2', '14:00', '16:00', 'Test Plaza')],
		total: 2,
		held: [{ start: new Date('2026-12-10T14:00:00Z'), end: new Date('2026-12-10T23:00:00Z') }],
		query: { when: '2w', tod: 'any', ward: null },
		action: '?/take'
	} as never
}).body;
const plain = (html: string) => html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('open-spot checkboxes have names a screen reader can read', () => {
	it('each checkbox names its place, day and time, keeps field names, and shows compact counts and place meta', () => {
		const labels = [...body.matchAll(/<input type="checkbox"[^>]*aria-label="([^"]+)"/g)].map((m) => m[1]);
		expect(labels.length).toBe(2);
		for (const l of labels) expect(l).toMatch(/(Example Market|Test Plaza), .+, .+/);
		expect(labels.some((l) => l.startsWith('Take this shift: Example Market'))).toBe(true);
		expect(body).toContain('name="shift" value="s1"');
		expect(plain(body)).toContain('1 open of 3 shifts');
		expect(body).toContain('<span class="sr"> of 3 shifts</span>');
		expect(body).toContain('10 am–noon');
		expect(body).toContain('Not free');
		expect(body).toContain("A shift at the same time as one of yours can't be checked.");
		// Head line right side: ward and part; address on its own quiet line.
		expect(body).toContain('Ward 2 · Northwest');
		expect(body).toMatch(/<p class="quiet place-addr[^"]*">100 Main St<\/p>/);
	});

	it('posts the same form field names with formId, hidden filters, swap and off-filter picks', () => {
		const formBody = render(OpenSpots as never, {
			props: {
				spots: [spot('s1', '09:00', '11:00', 'Example Market'), spot('s2', '13:00', '15:00', 'Example Market')],
				total: 2,
				held: [],
				query: { when: 'week', tod: 'am', ward: 'Ward 4', swap: 'bk-1' },
				wards: ['Ward 4'],
				formId: 'join-form',
				picked: ['s1', 'off-screen-shift'],
				action: '?/join'
			} as never
		}).body;
		expect(formBody).toContain('id="join-form"');
		expect(formBody).toContain('<input type="hidden" name="when" value="week"');
		expect(formBody).toContain('<input type="hidden" name="tod" value="am"');
		expect(formBody).toContain('<input type="hidden" name="ward" value="4"');
		expect(formBody).toContain('<input type="hidden" name="swap" value="bk-1"');
		expect(formBody).toContain('<input type="hidden" name="shift" value="off-screen-shift"');
		expect(formBody).toMatch(/<input type="checkbox"[^>]*name="shift" value="s1"[^>]*checked/);
		expect(formBody).toMatch(/<input type="checkbox"[^>]*name="shift" value="s2"/);
		// One place block holding both times for Example Market.
		expect(formBody.match(/<li class="place-block/g)).toHaveLength(1);
		expect(formBody).toContain('9–11 am');
		expect(formBody).toContain('1–3 pm');
	});
});

// Priority star: a (made-up) set of spots on one day.
const pri = (key: string, start: string, where: string, extra: object) =>
	spot(key, start, '16:00', where, extra);
const renderSpots = (spots: never[]) =>
	render(OpenSpots as never, {
		props: { spots, total: spots.length, held: [], query: { when: '2w', tod: 'any', ward: null }, action: '?/take' } as never
	}).body;
const PRIORITY_HEAD = '★ Priority shifts: please consider these first';

describe('the priority star on the open-spots list', () => {
	const listBody = renderSpots([
		pri('a', '10:00', 'Example Market', {}),
		pri('b', '14:00', 'Test Plaza', { placePriority: true }),
		pri('c', '14:00', 'Sample Library', { placePriority: true }),
		pri('e', '16:00', 'Made-up Courthouse', { shiftPriority: true }),
		pri('e2', '10:00', 'Made-up Courthouse', {}),
		pri('d', '09:00', 'Another Place', {})
	]);
	const text = plain(listBody);
	const blockFor = (html: string, name: string) => html.split('<li class="place-block').slice(1).find((p) => p.includes(`>${name}<`))!;
	const keyFor = (html: string, value: string) => html.split('<label class="key').slice(1).find((p) => p.includes(`value="${value}"`))!;

	it('lists pinned places first, then other priority places, then the rest; one block per place with times earliest first', () => {
		const order = [...listBody.matchAll(/name="shift" value="(\w+)"/g)].map((m) => m[1]);
		// Made-up Courthouse has one pinned (16:00) and one plain (10:00) shift -> one block at top, earliest first (e2, e).
		expect(order).toEqual(['e2', 'e', 'c', 'b', 'd', 'a']);
		expect(listBody.match(/<li class="place-block/g)).toHaveLength(5);
	});
	it('puts no Priority shift badge on rows, marks priority blocks with is-priority, and puts a star only on priority times', () => {
		expect(listBody).not.toContain('priority-badge');
		for (const name of ['Made-up Courthouse', 'Sample Library', 'Test Plaza']) {
			const block = blockFor(listBody, name);
			expect(block).toMatch(/^[^">]*is-priority/);
		}
		// Only priority times (e, c, b) carry the star; the plain time at Made-up Courthouse (e2) has none.
		for (const val of ['e', 'b', 'c']) {
			const key = keyFor(listBody, val);
			expect(key).toMatch(/<span class="time-star[^"]*" aria-hidden="true">★<\/span> /);
			expect(key).toContain('<span class="sr">, priority shift</span>');
		}
		const plainAtPinned = keyFor(listBody, 'e2');
		expect(plainAtPinned).not.toContain('★');
		expect(plainAtPinned).not.toContain('priority shift');
		expect(listBody).not.toContain('role="img" aria-label="Priority"');
	});
	it('an unticked place does not lift or draw a star or is-priority', () => {
		const dBlock = blockFor(listBody, 'Another Place');
		expect(dBlock).not.toMatch(/^[^">]*is-priority/);
		expect(dBlock).not.toContain('★');
	});
	it('a clashing priority spot keeps clash on its key, is-priority on its block, star on its time, and the clash sentence', () => {
		const clashBody = render(OpenSpots as never, {
			props: {
				spots: [pri('p1', '14:00', 'Test Plaza', { placePriority: true })],
				total: 1,
				held: [{ start: new Date('2026-12-10T14:00:00Z'), end: new Date('2026-12-10T16:00:00Z') }],
				query: { when: '2w', tod: 'any', ward: null },
				action: '?/take'
			} as never
		}).body;
		const block = blockFor(clashBody, 'Test Plaza');
		expect(block).toMatch(/^[^">]*is-priority/);
		expect(block).toMatch(/<label class="key[^"]*clash/);
		expect(block).toContain('Not free');
		expect(block).toContain('★');
		expect(block).toContain("A shift at the same time as one of yours can't be checked.");
	});
	it('spots past day 4 inside <details class="later"> also render is-priority place blocks and stars identically', () => {
		const daySpot = (key: string, date: string, where: string, extra: object = {}) =>
			({ key, date, start: '10:00', end: '12:00', where, address: null, part: null, ward: null, open: 1, spots: 2, toConfirm: false, ...extra }) as never;
		const manyBody = renderSpots([
			daySpot('d1', '2026-12-10', 'Example Market'),
			daySpot('d2', '2026-12-11', 'Example Market'),
			daySpot('d3', '2026-12-12', 'Example Market'),
			daySpot('d4', '2026-12-13', 'Example Market'),
			daySpot('d5', '2026-12-14', 'Test Plaza', { placePriority: true })
		]);
		const laterSection = manyBody.split('<details class="later">')[1]!;
		const laterBlock = blockFor(laterSection, 'Test Plaza');
		expect(laterBlock).toMatch(/^[^">]*is-priority/);
		expect(laterBlock).toContain('★');
	});
	it('splits the day in headed groups counting places: pinned, other priority, the rest', () => {
		expect(listBody).not.toContain('priority-legend');
		expect(text).toContain('★ Top priority shifts: please consider these first 1 place');
		expect(text).toContain('★ More priority shifts 2 places');
		expect(text).not.toContain(PRIORITY_HEAD);
		expect(listBody.match(/<li class="grouphead[^"]*\bpri\b/g)).toHaveLength(2);
		expect(text).toContain('Other shifts this day 2 places');
		const priAt = listBody.search(/<li class="grouphead[^"]*\bpri\b/);
		const otherAt = listBody.indexOf('Other shifts this day');
		expect(priAt).toBeGreaterThan(listBody.indexOf('class="dayhead'));
		expect(priAt).toBeLessThan(listBody.indexOf('value="e"'));
		expect(otherAt).toBeGreaterThan(listBody.indexOf('value="b"'));
		expect(otherAt).toBeLessThan(listBody.indexOf('value="d"'));
	});
	it('no ticked spot: no group heading and no star', () => {
		const other = renderSpots([pri('a', '10:00', 'Example Market', {}), pri('d', '09:00', 'Another Place', {})]);
		expect(other).not.toContain('priority shift');
		expect(other).not.toContain('priority-badge');
		expect(other).not.toContain('★');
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
