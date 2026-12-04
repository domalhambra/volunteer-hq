import { describe, expect, test } from 'vitest';
import { render } from 'svelte/server';
import DayRow from '../../src/lib/components/DayRow.svelte';

const person = (over: Record<string, unknown>) => ({
	bookingKey: 'b1', personKey: 'p1', name: 'Avery Example', short: 'Avery E.', state: 'booked', plusOne: false, askedAt: null,
	attendance: null, afterDone: false, signatures: null, shiftDate: '2025-12-05', isNew: false, source: 'workbook', ...over
});
const shift = (people: unknown[]) => ({
	key: 's1', date: '2025-12-05', start: '09:00', end: '12:00', spots: 2, open: 1,
	where: { kind: 'place', key: 'place:x', name: 'Example Market', address: null, private: false }, people, gone: []
});
const row = (people: unknown[], organizer = true) =>
	render(DayRow as never, { props: { shift: shift(people), organizer, moved: false, today: '2025-12-04', zone: 'UTC' } as never }).body;

describe('the Check in mark', () => {
	test('a booked person within 2 days gets a red Check in, in words', () => {
		expect(row([person({})])).toContain('<span class="pill act">Check in</span>');
	});
	test('not once confirmed, not further out, not for a viewer', () => {
		expect(row([person({ state: 'confirmed' })])).not.toContain('Check in');
		expect(row([person({ shiftDate: '2025-12-09' })])).not.toContain('Check in');
		expect(row([person({})], false)).not.toContain('Check in');
	});
});
