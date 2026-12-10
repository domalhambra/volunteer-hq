import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { elements, listItems } from '../helpers/html';
import SpotPicker, { type PickerSpot } from '../../src/lib/components/SpotPicker.svelte';
import { partOfTown } from '../../src/lib/server/app/volunteer';
import type { Ward } from '../../src/lib/schedule/wards';

// Made-up spots. Thursday and Saturday have spots; Friday has none.
const spot = (key: string, date: string, where: string, ward: Ward | null, over: Partial<PickerSpot> = {}): PickerSpot => ({
	key,
	date,
	start: '10:00',
	end: '12:00',
	where,
	address: null,
	part: null,
	ward,
	open: 1,
	...over
});
const SPOTS = [
	spot('s3', '2026-12-05', 'Sample Library', 'Ward 8', { start: '09:00', end: '11:00' }),
	spot('s1', '2026-12-03', 'Example Market', 'Ward 1', { open: 2 }),
	spot('s2', '2026-12-03', 'Test Plaza', 'Ward 5', { start: '16:00', end: '18:00' }),
	spot('s4', '2026-12-05', 'Example Street Fair', null)
];
const take = createRawSnippet((s: () => PickerSpot) => ({ render: () => `<button data-take="${s().key}">Take</button>` }));
const html = (spots: PickerSpot[]) => render(SpotPicker as never, { props: { spots, name: 't', take } as never }).body;

/** A radio group's choices, by its accessible name: each label's words, its value and whether it is chosen. */
const choices = (body: string, group: string) => {
	const g = elements(body, 'div').find((d) => d.attrs.role === 'radiogroup' && d.attrs['aria-label'] === group);
	if (!g) throw new Error(`No ${group} group`);
	return elements(g.html, 'label').map((l) => {
		const [input] = elements(l.html, 'input');
		return { text: l.text, value: input.attrs.value, checked: 'checked' in input.attrs };
	});
};

describe('the open-spot picker', () => {
	it('the day strip has a chip only for days with open spots, in date order, the first chosen', () => {
		const chips = choices(html(SPOTS), 'Pick a day');
		expect(chips.map((c) => [c.value, c.checked])).toEqual([
			['2026-12-03', true],
			['2026-12-05', false]
		]);
		// Thursday's chip counts its open spots: 2 + 1.
		expect(chips[0].text).toBe('Thu 3 3 open');
	});

	it('both views show every spot, each with its own control, and the list starts chosen', () => {
		const body = html(SPOTS);
		for (const key of ['s1', 's2', 's3', 's4']) expect(body.match(new RegExp(`data-take="${key}"`, 'g'))).toHaveLength(2);
		expect(choices(body, 'Show open spots').map((c) => [c.text, c.checked])).toEqual([
			['List', true],
			['By day', false]
		]);
		expect(body).toContain('Thursday, December 3');
		expect(body.indexOf('Example Market')).toBeLessThan(body.indexOf('Test Plaza'));
	});

	it('the ward filter lists the wards present, in Ward 1 to 8 order; a spot with no ward shows under All only', () => {
		const body = html(SPOTS);
		expect(choices(body, 'Ward').map((c) => [c.text, c.value])).toEqual([
			['All', ''],
			['Ward 1', '1'],
			['Ward 5', '5'],
			['Ward 8', '8']
		]);
		const items = listItems(body);
		expect(items.find((t) => t.startsWith('Sample Library'))).toContain('· Ward 8');
		expect(items.find((t) => t.startsWith('Example Street Fair'))).not.toContain('Ward');
		expect(body).not.toContain('Part of town');
	});

	it('one ward only: no filter', () => {
		expect(html([SPOTS[1], SPOTS[2]].map((s) => ({ ...s, ward: 'Ward 1' as Ward })))).not.toContain('aria-label="Ward"');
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
