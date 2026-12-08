import { describe, expect, test } from 'vitest';
import { render } from 'svelte/server';
import DayRow from '../../src/lib/components/DayRow.svelte';
import { placeAnchor } from '../../src/lib/schedule/placeAnchor';
import { byPlace } from '../../src/lib/schedule/byPlace';

const person = (over: Record<string, unknown>) => ({
	bookingKey: 'b1', personKey: 'email:avery@example.org', name: 'Avery Example', short: 'Avery E.', state: 'booked', plusOne: false, askedAt: null,
	attendance: null, afterDone: false, signatures: null, shiftDate: '2025-12-05', isNew: false, source: 'workbook', ...over
});
const shift = (key: string, start: string, spots: number, people: unknown[]) => ({
	key, date: '2025-12-05', start, end: '12:00', spots, open: Math.max(0, spots - people.length),
	where: { kind: 'place', key: 'place:fixture park', name: 'Fixture Park', address: null, private: false, quadrant: 'SW' }, people, gone: []
});
type Mode = 'mirror' | 'synced' | 'moved';
const flags: Record<Mode, { moved: boolean; canAnswer: boolean }> = {
	mirror: { moved: false, canAnswer: false },
	synced: { moved: false, canAnswer: true },
	moved: { moved: true, canAnswer: true }
};
const card = (shifts: unknown[], mode: Mode = 'moved', organizer = true) => {
	const [place] = byPlace(shifts as never);
	return render(DayRow as never, { props: { place, organizer, ...flags[mode], today: '2025-12-04', zone: 'UTC' } as never }).body;
};
const morning = [shift('s1', '10:00', 6, [person({ state: 'confirmed' }), person({ bookingKey: 'b2', personKey: 'p2', name: 'Kai M', short: 'Kai M.', state: 'pencilled' })])];
const keysOf = (body: string) => [...body.matchAll(/<(?:a|button|summary)[^>]*class="key[^"]*"[^>]*>([\s\S]*?)<\/(?:a|button|summary)>/g)].map((m) => m[1].replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim());

describe('placeAnchor', () => {
	test('is a safe id: lowercase, other characters as hyphens', () => {
		expect(placeAnchor('place:Fixture Park')).toBe('place-place-fixture-park');
		expect(placeAnchor(' Café & Co. ')).toBe('place-caf-co');
		expect(placeAnchor('place:fixture park')).toMatch(/^[a-z][a-z0-9-]*$/);
	});
});

describe('a place on the day', () => {
	test('one card per place, with its id, area and "7 of 12 filled"', () => {
		const body = card([shift('s1', '10:00', 6, new Array(3).fill(0).map((_, i) => person({ bookingKey: `b${i}`, personKey: `p${i}` }))), shift('s2', '12:00', 6, new Array(4).fill(0).map((_, i) => person({ bookingKey: `c${i}`, personKey: `q${i}` })))]);
		expect(body).toContain('id="place-place-fixture-park"');
		expect(body).toContain('Fixture Park');
		expect(body).toContain('SW · 7 of 12 filled');
	});

	test('each slot shows its open count and Put someone here, or Full', () => {
		const body = card([shift('s1', '10:00', 6, [person({})]), shift('s2', '12:00', 1, [person({ bookingKey: 'b9', personKey: 'p9' })])]);
		expect(body).toContain('1 of 6');
		expect(body).toContain('5 open');
		expect(body).toContain('1 of 1');
		expect(body).toContain('Full');
		expect(keysOf(body).filter((k) => k === 'Put someone here')).toHaveLength(1);
		expect(body).toContain('href="/book?shift=s1&amp;from=%2Fschedule%3Fday%3D2025-12-05" data-job');
	});

	test('Wants a buddy shows as "wants a buddy" unless a buddy is matched (2026-12-07 call)', () => {
		expect(card([shift('s1', '10:00', 6, [person({ wantsBuddy: true })])])).toContain('wants a buddy');
		expect(card([shift('s1', '10:00', 6, [person({ wantsBuddy: false })])])).not.toContain('wants a buddy');
		const matched = card([shift('s1', '10:00', 6, [person({ wantsBuddy: true, buddy: 'Sam' })])]);
		expect(matched).toContain('with Sam');
		expect(matched).not.toContain('wants a buddy');
	});

	test("a person's actions sit in one Change menu, named for the person", () => {
		const body = card(morning);
		expect(body.match(/<details class="menu[ "]/g)).toHaveLength(2);
		expect(keysOf(body).filter((k) => k.startsWith('Change'))).toEqual(['Change Avery Example', 'Change Kai M']);
		// Outside the menu there are no answer buttons.
		expect(body.replace(/<details[\s\S]*?<\/details>/g, '')).not.toMatch(/can't make it|said yes|said no/);
	});

	test('moved: the menu holds the answers, Move and +1; a booked person also has Coming', () => {
		const body = card([shift('s1', '10:00', 6, [person({ state: 'booked', shiftDate: '2025-12-20' })])]);
		expect(keysOf(body)).toEqual(expect.arrayContaining(['Avery is coming', "Avery can't make it", 'Move to another shift', 'Bringing +1']));
		expect(card(morning)).toMatch(/Kai said yes[\s\S]*Kai said no/);
	});

	test('synced: Can\'t make it, Said yes, Said no and Put someone here show; Coming, Move and +1 do not', () => {
		const booked = card([shift('s1', '10:00', 6, [person({ state: 'booked', shiftDate: '2025-12-20' })])], 'synced');
		expect(keysOf(booked)).toContain("Avery can't make it");
		expect(keysOf(booked)).toContain('Put someone here');
		expect(booked).not.toContain('is coming');
		expect(booked).not.toContain('Move to another shift');
		expect(booked).not.toContain('+1');
		const pencilled = card(morning, 'synced');
		expect(pencilled).toContain('Kai said yes');
		expect(pencilled).toContain('Kai said no');
		expect(pencilled).not.toContain('is coming');
	});

	test('mirror shows no Change menu, no answers and no Put someone here', () => {
		const body = card(morning, 'mirror');
		expect(body).not.toMatch(/class="menu[ "]/);
		expect(body).not.toContain('Change');
		expect(body).not.toContain('Put someone here');
		expect(body).not.toMatch(/<form/);
		expect(body).toContain('Confirmed');
	});

	test('No reply is a key reading No reply · Call that opens the call page', () => {
		const body = card([shift('s1', '10:00', 6, [person({ state: 'booked' })])]);
		expect(body).toMatch(/<a class="key key-action reach[ "][^>]*href="\/people\/email%3Aavery%40example\.org\/call\?from=[^"]*" data-job[^>]*>/);
		expect(keysOf(body)).toContain('No reply · Call or text Avery Example');
		expect(body).not.toContain('Check in');
	});

	test('the other status words are words, not keys', () => {
		const body = card([shift('s1', '10:00', 6, [person({ state: 'booked', shiftDate: '2025-12-20' }), person({ bookingKey: 'b2', personKey: 'p2', state: 'pencilled' }), person({ bookingKey: 'b3', personKey: 'p3', state: 'pencilled', source: 'signup', isNew: true })])]);
		expect(body).toMatch(/class="tag[ "][^>]*>Booked/);
		expect(body).toMatch(/class="tag[ "][^>]*>Tentative/);
		expect(body).toMatch(/class="tag new[ "][^>]*>New/);
		expect(body).not.toContain('Pencilled');
	});

	test('a viewer sees short names, no links, no keys', () => {
		const body = card(morning, 'moved', false);
		expect(body).toContain('Avery E.');
		expect(body).not.toContain('/people/');
		expect(body).not.toMatch(/class="menu[ "]/);
		expect(body).not.toContain('Put someone here');
	});
});
