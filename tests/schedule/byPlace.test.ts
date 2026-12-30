import { describe, expect, test } from 'vitest';
import { byPlace } from '../../src/lib/schedule/byPlace';
import type { ShiftView } from '../../src/lib/server/app/schedule';

const shift = (key: string, place: string, start: string, spots: number, open: number, over: Partial<ShiftView['where']> = {}): ShiftView => ({
	key,
	date: '2025-12-05',
	start,
	end: '12:00',
	spots,
	priority: false,
	open,
	where: { kind: 'place', key: `place:${place}`, name: place, address: null, private: false, offered: true, priority: false, quadrant: 'SW', ...over },
	people: [],
	gone: []
});

describe('byPlace', () => {
	test('groups a day by place, in the order of each place first start, slots by start', () => {
		const out = byPlace([
			shift('s1', 'Late Library', '13:00', 4, 1),
			shift('s2', 'Fixture Park', '10:00', 6, 3),
			shift('s3', 'Late Library', '09:00', 2, 0),
			shift('s4', 'Fixture Park', '12:00', 6, 2)
		]);
		expect(out.map((p) => p.name)).toEqual(['Late Library', 'Fixture Park']);
		expect(out[1].slots.map((s) => s.key)).toEqual(['s2', 's4']);
		expect(out[0].slots.map((s) => s.key)).toEqual(['s3', 's1']);
	});

	test('counts filled against spots across the slots', () => {
		const [park] = byPlace([shift('s2', 'Fixture Park', '10:00', 6, 3), shift('s4', 'Fixture Park', '12:00', 6, 2)]);
		expect([park.placeKey, park.area, park.filled, park.spots]).toEqual(['place:Fixture Park', 'SW', 7, 12]);
	});

	test('an event has no area', () => {
		const [ev] = byPlace([shift('s5', 'Open House', '10:00', 3, 3, { kind: 'event', quadrant: undefined })]);
		expect(ev.area).toBeNull();
	});
});
