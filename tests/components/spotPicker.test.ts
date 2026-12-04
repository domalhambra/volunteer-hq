import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import SpotPicker, { type PickerSpot } from '../../src/lib/components/SpotPicker.svelte';
import { partOfTown } from '../../src/lib/server/app/volunteer';

// Made-up spots. Thursday and Saturday have spots; Friday has none.
const spot = (key: string, date: string, where: string, part: string | null, over: Partial<PickerSpot> = {}): PickerSpot => ({
	key,
	date,
	start: '10:00',
	end: '12:00',
	where,
	address: null,
	part,
	open: 1,
	...over
});
const SPOTS = [
	spot('s3', '2026-12-05', 'Sample Library', 'Southeast', { start: '09:00', end: '11:00' }),
	spot('s1', '2026-12-03', 'Example Market', 'Northwest', { open: 2 }),
	spot('s2', '2026-12-03', 'Test Plaza', 'Northeast', { start: '16:00', end: '18:00' }),
	spot('s4', '2026-12-05', 'Example Street Fair', null)
];
const take = createRawSnippet((s: () => PickerSpot) => ({ render: () => `<button data-take="${s().key}">Take</button>` }));
const html = (spots: PickerSpot[]) => render(SpotPicker as never, { props: { spots, name: 't', take } as never }).body;

describe('the open-spot picker', () => {
	it('the day strip has a chip only for days with open spots, in date order, the first chosen', () => {
		const body = html(SPOTS);
		const chips = [...body.matchAll(/name="t-day" value="([\d-]+)"/g)].map((m) => m[1]);
		expect(chips).toEqual(['2026-12-03', '2026-12-05']);
		expect(body).toMatch(/class="pick-day-0[^"]*"[^>]*checked/);
		expect(body).not.toMatch(/class="pick-day-1[^"]*"[^>]*checked/);
		// Thursday's chip counts its open spots: 2 + 1.
		expect(body).toContain('3 open');
	});

	it('both views show every spot, each with its own control, and the list starts chosen', () => {
		const body = html(SPOTS);
		for (const key of ['s1', 's2', 's3', 's4']) expect(body.match(new RegExp(`data-take="${key}"`, 'g'))).toHaveLength(2);
		expect(body).toMatch(/class="view-list[^"]*"[^>]*checked/);
		expect(body).toContain('Thursday, December 3');
		expect(body.indexOf('Example Market')).toBeLessThan(body.indexOf('Test Plaza'));
	});

	it('the part-of-town filter lists the parts present, in a fixed order; a spot with no part shows under All only', () => {
		const body = html(SPOTS);
		const parts = [...body.matchAll(/name="t-part" value="([^"]*)"/g)].map((m) => m[1]);
		expect(parts).toEqual(['', 'Northwest', 'Northeast', 'Southeast']);
		expect(body).toMatch(/class="slot paper part-none/);
	});

	it('one part of town only: no filter', () => {
		expect(html([SPOTS[1], SPOTS[2]].map((s) => ({ ...s, part: 'Northwest' })))).not.toContain('Part of town');
	});

	it('no spots: one plain line, no switches', () => {
		const body = html([]);
		expect(body).toContain('No open spots in the next two weeks.');
		expect(body).not.toContain('By day');
	});

	it("a place's Quadrant becomes the part-of-town word however it is typed", () => {
		expect(['NW', 'nw', 'Northwest', ' northwest ', 'NE', 'Southeast', 'SW'].map(partOfTown)).toEqual(['Northwest', 'Northwest', 'Northwest', 'Northwest', 'Northeast', 'Southeast', 'Southwest']);
		expect([null, '', 'Downtown'].map(partOfTown)).toEqual([null, null, null]);
	});
});
