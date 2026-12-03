import { describe, expect, test } from 'vitest';
import type { PersonOnShift, ShiftView } from '../../src/lib/server/app/schedule';
import { needsYou, notNowUntil } from '../../src/lib/schedule/needs';

const ZONE = 'America/New_York';

function person(over: Partial<PersonOnShift>): PersonOnShift {
	return {
		bookingKey: 'b1',
		personKey: 'email:avery@example.org',
		name: 'Avery Example',
		short: 'Avery E.',
		state: 'booked',
		plusOne: false,
		askedAt: null,
		attendance: null,
		afterDone: false,
		signatures: null,
		shiftDate: '2025-12-04',
		isNew: false,
		source: 'workbook',
		...over
	};
}

function shift(over: Partial<ShiftView>): ShiftView {
	return {
		key: 's1',
		date: '2025-12-04',
		start: '09:00',
		end: '12:00',
		spots: 2,
		where: { kind: 'place', key: 'place:example market', name: 'Example Market', address: null, private: false },
		people: [],
		gone: [],
		open: 2,
		...over
	};
}

const run = (shifts: ShiftView[], now: string, mode: 'mirror' | 'moved' = 'mirror', snoozed = new Set<string>()) =>
	needsYou({ shifts, now: new Date(now), zone: ZONE, mode, snoozed });

describe('needs you', () => {
	test('a pencil-in under 24 hours away needs you; one further away does not', () => {
		const s = shift({ people: [person({ state: 'pencilled' })], open: 1 });
		expect(run([s], '2025-12-03T15:00:00Z')[0].words).toBe(
			'Avery E. is pencilled in at Example Market tomorrow, 9 am to noon, and has not said yes.'
		);
		expect(run([s], '2025-12-02T12:00:00Z')).toEqual([]);
	});

	test('a pencil-in asked 24 hours ago needs you even when the shift is days away', () => {
		const s = shift({
			people: [person({ state: 'pencilled', askedAt: new Date('2025-12-01T12:00:00Z') })]
		});
		expect(run([s], '2025-12-02T13:00:00Z')).toHaveLength(1);
		expect(run([s], '2025-12-02T11:00:00Z')).toHaveLength(0);
	});

	test('a booked person needs you from 9 pm the day before', () => {
		const s = shift({ people: [person({ state: 'booked' })] });
		// 9 pm New York on the 3rd is 02:00 UTC on the 4th.
		expect(run([s], '2025-12-04T01:59:00Z')).toEqual([]);
		expect(run([s], '2025-12-04T02:01:00Z')[0].id).toBe('unanswered:b1');
		expect(run([shift({ people: [person({ state: 'confirmed' })] })], '2025-12-04T02:01:00Z')).toEqual([]);
	});

	test('a cancellation that opened a spot in the next 7 days needs you', () => {
		const s = shift({ gone: [person({ state: 'cancelled' })], open: 2 });
		const [item] = run([s], '2025-12-02T12:00:00Z');
		expect(item.words).toBe("Avery E. can't make it to Example Market on Thursday, 9 am to noon. That spot is open again.");
		expect(item.actions[0]).toEqual({ label: 'Find someone for this spot', href: '/refill?shift=s1' });
		const full = shift({ gone: [person({ state: 'cancelled' })], people: [person({ bookingKey: 'b2' }), person({ bookingKey: 'b3' })], open: 0 });
		expect(run([full], '2025-12-02T12:00:00Z')).toEqual([]);
	});

	test('a shift that ended with no record needs you only after the move', () => {
		const s = shift({ people: [person({ state: 'confirmed' })] });
		expect(run([s], '2025-12-05T12:00:00Z', 'mirror')).toEqual([]);
		expect(run([s], '2025-12-05T12:00:00Z', 'moved')[0].id).toBe('after:s1');
		const done = shift({ people: [person({ state: 'confirmed', afterDone: true })] });
		expect(run([done], '2025-12-05T12:00:00Z', 'moved')).toEqual([]);
	});

	test('mirror mode offers no change; moved mode offers the answers', () => {
		const s = shift({ people: [person({ state: 'pencilled' })] });
		const mirror = run([s], '2025-12-03T15:00:00Z', 'mirror')[0];
		expect(mirror.actions.every((a) => 'href' in a)).toBe(true);
		const moved = run([s], '2025-12-03T15:00:00Z', 'moved')[0];
		expect(moved.actions.map((a) => a.label)).toEqual(['Avery said yes', 'Avery said no']);
	});

	test('nearest shift first, and Not now hides an item', () => {
		const later = shift({ key: 's2', date: '2025-12-05', gone: [person({ state: 'cancelled' })] });
		const sooner = shift({ key: 's1', gone: [person({ state: 'cancelled' })] });
		const items = run([later, sooner], '2025-12-02T12:00:00Z');
		expect(items.map((i) => i.id)).toEqual(['opened:s1', 'opened:s2']);
		expect(run([later, sooner], '2025-12-02T12:00:00Z', 'mirror', new Set(['opened:s1'])).map((i) => i.id)).toEqual(['opened:s2']);
	});

	test('Not now lasts until the next day starts in the group zone', () => {
		expect(notNowUntil(new Date('2025-12-03T23:00:00Z'), ZONE).toISOString()).toBe('2025-12-04T05:00:00.000Z');
	});
});
