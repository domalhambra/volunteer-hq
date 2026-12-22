import { describe, expect, test } from 'vitest';
import { emptyWardLine, narrowParams, narrowsNothing, overlapsHeld, parseSpotNarrow, parseSpotQuery, parseWard, spotFilter, spotMatches, wardChoices } from '../../src/lib/schedule/spotFilter';
import type { Ward } from '../../src/lib/schedule/wards';
import type { OpenSpot } from '../../src/lib/server/app/volunteer';

const TODAY = '2025-12-02';
const spot = (key: string, date: string, start: string, end: string, ward: Ward | null = null, placePriority = false): OpenSpot => ({
	key,
	toConfirm: false,
	date,
	start,
	end,
	where: `Place ${key}`,
	address: null,
	part: null,
	ward,
	open: 1,
	filled: 0,
	spots: 1,
	placePriority
});
const keys = (r: { shown: OpenSpot[] }) => r.shown.map((s) => s.key);
const ANY = { when: '2w', tod: 'any', ward: null } as const;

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

	test('the ward narrows, null means all, and a spot with no ward shows under All only', () => {
		const spots = [spot('a', TODAY, '09:00', '10:00', 'Ward 1'), spot('b', TODAY, '09:00', '10:00', 'Ward 6'), spot('c', TODAY, '09:00', '10:00')];
		expect(keys(spotFilter(spots, { ...ANY, ward: 'Ward 6' }, TODAY))).toEqual(['b']);
		expect(keys(spotFilter(spots, { ...ANY, ward: 'Ward 3' }, TODAY))).toEqual([]);
		expect(keys(spotFilter(spots, ANY, TODAY))).toEqual(['a', 'b', 'c']);
	});

	test('the ward combines with when and time of day', () => {
		const spots = [spot('w6am', TODAY, '09:00', '10:00', 'Ward 6'), spot('w6pm', TODAY, '13:00', '14:00', 'Ward 6'), spot('w6later', '2025-12-10', '09:00', '10:00', 'Ward 6'), spot('w2am', TODAY, '09:00', '10:00', 'Ward 2')];
		expect(keys(spotFilter(spots, { when: '3d', tod: 'am', ward: 'Ward 6' }, TODAY))).toEqual(['w6am']);
		expect(keys(spotFilter(spots, { when: '2w', tod: 'am', ward: 'Ward 6' }, TODAY))).toEqual(['w6am', 'w6later']);
	});

	test('an unknown when or tod falls back to the default', () => {
		const params = (q: string) => parseSpotQuery(new URLSearchParams(q));
		expect(params('when=zzz&tod=zzz')).toEqual({ when: '3d', tod: 'any', ward: null });
		expect(params('')).toEqual({ when: '3d', tod: 'any', ward: null });
		expect(params('when=week&tod=eve&ward=6')).toEqual({ when: 'week', tod: 'eve', ward: 'Ward 6' });
		// The old part= is no filter now.
		expect(params('part=Northeast')).toEqual({ when: '3d', tod: 'any', ward: null });
		const spots = [spot('d0', TODAY, '09:00', '10:00'), spot('d5', '2025-12-07', '09:00', '10:00')];
		expect(keys(spotFilter(spots, { when: 'zzz', tod: 'zzz', ward: null } as never, TODAY))).toEqual(['d0']);
	});
});

describe('the ward in the address', () => {
	test('reads 6 or "Ward 6"; anything else is All', () => {
		expect(['6', 'Ward 6', ' ward 6 ', '1', '8'].map(parseWard)).toEqual(['Ward 6', 'Ward 6', 'Ward 6', 'Ward 1', 'Ward 8']);
		expect(['', '0', '9', '66', 'Northeast', null].map(parseWard)).toEqual([null, null, null, null, null, null]);
	});
});

describe('the volunteer page filters: time, ward, priority', () => {
	// 2025-12-02 is a Tuesday; 2025-12-06 a Saturday; 2025-12-07 a Sunday.
	const spots = [
		spot('tue-am-6', '2025-12-02', '09:00', '10:00', 'Ward 6', true),
		spot('sat-pm-6', '2025-12-06', '13:00', '14:00', 'Ward 6', false),
		spot('sun-eve-2', '2025-12-07', '18:00', '19:00', 'Ward 2', true),
		spot('tue-pm-none', '2025-12-02', '14:00', '15:00')
	];
	const pass = (q: string) => spots.filter((s) => spotMatches(s, parseSpotNarrow(new URLSearchParams(q)))).map((s) => s.key);

	test('each filter narrows, they combine, and old days= params are ignored', () => {
		expect(pass('')).toEqual(['tue-am-6', 'sat-pm-6', 'sun-eve-2', 'tue-pm-none']);
		expect(pass('days=we')).toEqual(['tue-am-6', 'sat-pm-6', 'sun-eve-2', 'tue-pm-none']);
		expect(pass('days=wk')).toEqual(['tue-am-6', 'sat-pm-6', 'sun-eve-2', 'tue-pm-none']);
		expect(pass('tod=pm')).toEqual(['sat-pm-6', 'tue-pm-none']);
		expect(pass('ward=6')).toEqual(['tue-am-6', 'sat-pm-6']);
		expect(pass('pri=1')).toEqual(['tue-am-6', 'sun-eve-2']);
		expect(pass('ward=6&pri=1')).toEqual(['tue-am-6']);
		expect(pass('tod=pm&ward=2')).toEqual([]);
		expect(pass('tod=pm&pri=1')).toEqual([]);
	});

	test('unknown values and old days= are no filter, and the defaults stay out of the address', () => {
		expect(parseSpotNarrow(new URLSearchParams('days=we&tod=zzz&ward=zzz&pri=0'))).toEqual({ tod: 'any', ward: null, pri: false });
		expect(narrowsNothing({ tod: 'any', ward: null, pri: false })).toBe(true);
		expect(narrowsNothing({ tod: 'any', ward: null, pri: true })).toBe(false);
		expect(narrowParams({ tod: 'any', ward: null, pri: false })).toEqual([]);
		expect(narrowParams({ tod: 'eve', ward: 'Ward 7', pri: true })).toEqual([['tod', 'eve'], ['ward', '7'], ['pri', '1']]);
	});

	test('the Ward keys are the wards with an open spot, in Ward 1 to 8 order, plus the chosen one', () => {
		const list = [{ ward: 'Ward 8' as Ward, open: 1 }, { ward: 'Ward 2' as Ward, open: 2 }, { ward: 'Ward 5' as Ward, open: 0 }, { ward: null, open: 3 }, { ward: 'Ward 2' as Ward, open: 1 }];
		expect(wardChoices(list)).toEqual(['Ward 2', 'Ward 8']);
		expect(wardChoices(list, 'Ward 5')).toEqual(['Ward 2', 'Ward 5', 'Ward 8']);
		expect(wardChoices([])).toEqual([]);
	});

	test('Shifts Priority crosses wards when open, never when full, still obeys time of day, and both kinds pass pri', () => {
		const w2Open = { ...spot('w2-open', TODAY, '09:00', '11:00', 'Ward 2'), shiftPriority: true, open: 1 };
		const w2Full = { ...spot('w2-full', TODAY, '09:00', '11:00', 'Ward 2'), shiftPriority: true, open: 0 };
		const w2Place = { ...spot('w2-place', TODAY, '09:00', '11:00', 'Ward 2'), placePriority: true, open: 1 };
		expect(spotMatches(w2Open, { ward: 'Ward 7' })).toBe(true);
		expect(spotMatches(w2Full, { ward: 'Ward 7' })).toBe(false);
		expect(spotMatches(w2Place, { ward: 'Ward 7' })).toBe(false);
		expect(spotMatches(w2Open, { tod: 'eve' })).toBe(false);
		expect(spotMatches(w2Open, { ward: 'Ward 7', tod: 'eve' })).toBe(false);
		expect(spotMatches(w2Open, { pri: true })).toBe(true);
		expect(spotMatches(w2Place, { pri: true })).toBe(true);
		expect(spotMatches(spot('plain', TODAY, '09:00', '11:00', 'Ward 7'), { pri: true })).toBe(false);
	});

	test('emptyWardLine names the picked ward only when shown shifts exist and none is in that ward', () => {
		const w2 = spot('w2', TODAY, '09:00', '11:00', 'Ward 2');
		const w7 = spot('w7', TODAY, '10:00', '12:00', 'Ward 7');
		expect(emptyWardLine('Ward 7', [w2])).toBe('No open shift in Ward 7 matches your filters. These priority shifts are in other wards.');
		expect(emptyWardLine('Ward 7', [w2, w7])).toBeNull();
		expect(emptyWardLine('Ward 7', [])).toBeNull();
		expect(emptyWardLine(null, [w2])).toBeNull();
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
