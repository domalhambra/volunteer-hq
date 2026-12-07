import { describe, expect, test } from 'vitest';
import { overlapsHeld, parseSpotQuery, spotFilter } from '../../src/lib/schedule/spotFilter';
import type { OpenSpot } from '../../src/lib/server/app/volunteer';

const TODAY = '2025-12-02';
const spot = (key: string, date: string, start: string, end: string, part: string | null = null): OpenSpot => ({
	key,
	toConfirm: false,
	date,
	start,
	end,
	where: `Place ${key}`,
	address: null,
	part,
	open: 1,
	filled: 0,
	spots: 1
});
const keys = (r: { shown: OpenSpot[] }) => r.shown.map((s) => s.key);
const ANY = { when: '2w', tod: 'any', part: null } as const;

describe('spotFilter', () => {
	test('time of day splits at noon and 5 pm', () => {
		const spots = [spot('am', TODAY, '11:30', '12:30'), spot('pm', TODAY, '12:00', '13:00'), spot('eve', TODAY, '17:00', '18:00')];
		expect(keys(spotFilter(spots, { ...ANY, tod: 'am' }, TODAY))).toEqual(['am']);
		expect(keys(spotFilter(spots, { ...ANY, tod: 'pm' }, TODAY))).toEqual(['pm']);
		expect(keys(spotFilter(spots, { ...ANY, tod: 'eve' }, TODAY))).toEqual(['eve']);
		expect(keys(spotFilter(spots, ANY, TODAY))).toEqual(['am', 'pm', 'eve']);
	});

	test('when=3d shows today and the next two days only', () => {
		const spots = [spot('d0', '2025-12-02', '09:00', '10:00'), spot('d2', '2025-12-04', '09:00', '10:00'), spot('d3', '2025-12-05', '09:00', '10:00'), spot('d6', '2025-12-08', '09:00', '10:00'), spot('d13', '2025-12-15', '09:00', '10:00')];
		const r = spotFilter(spots, { ...ANY, when: '3d' }, TODAY);
		expect(keys(r)).toEqual(['d0', 'd2']);
		expect(r.total).toBe(5);
		expect(keys(spotFilter(spots, { ...ANY, when: 'week' }, TODAY))).toEqual(['d0', 'd2', 'd3', 'd6']);
		expect(keys(spotFilter(spots, { ...ANY, when: '2w' }, TODAY))).toHaveLength(5);
	});

	test('the part of town narrows, and null means all', () => {
		const spots = [spot('a', TODAY, '09:00', '10:00', 'Northwest'), spot('b', TODAY, '09:00', '10:00', 'Southeast'), spot('c', TODAY, '09:00', '10:00')];
		expect(keys(spotFilter(spots, { ...ANY, part: 'Southeast' }, TODAY))).toEqual(['b']);
		expect(keys(spotFilter(spots, ANY, TODAY))).toEqual(['a', 'b', 'c']);
	});

	test('an unknown when or tod falls back to the default', () => {
		const params = (q: string) => parseSpotQuery(new URLSearchParams(q));
		expect(params('when=zzz&tod=zzz')).toEqual({ when: '3d', tod: 'any', part: null });
		expect(params('')).toEqual({ when: '3d', tod: 'any', part: null });
		expect(params('when=week&tod=eve&part=Northeast')).toEqual({ when: 'week', tod: 'eve', part: 'Northeast' });
		const spots = [spot('d0', TODAY, '09:00', '10:00'), spot('d5', '2025-12-07', '09:00', '10:00')];
		expect(keys(spotFilter(spots, { when: 'zzz', tod: 'zzz', part: null } as never, TODAY))).toEqual(['d0']);
	});
});

describe('overlapsHeld', () => {
	const at = (h: number) => new Date(Date.UTC(2025, 11, 5, h));
	const held = [{ start: at(8), end: at(10) }];
	test('is true for a spot that starts before a held shift ends', () => {
		expect(overlapsHeld(spot('x', '2025-12-05', '09:00', '11:00'), held)).toBe(true);
	});
	test('is false for a spot that starts when the held shift ends, or on another day', () => {
		expect(overlapsHeld(spot('x', '2025-12-05', '10:00', '12:00'), held)).toBe(false);
		expect(overlapsHeld(spot('x', '2025-12-06', '09:00', '11:00'), held)).toBe(false);
	});
});
