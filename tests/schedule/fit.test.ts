import { wardsIn } from '../../src/lib/schedule/wards';
import { describe, expect, test } from 'vitest';
import { bestSpot, callTier, contactFlags, areaMatch, fitScore, timeOfDay, timesFit, usualOn, TIERS, type FitPerson, type SpotChoice, type Tier } from '../../src/lib/schedule/fit';

describe('usual days', () => {
	test('a weekday named in Usual days matches, in any case', () => {
		expect(usualOn('Sat, Sun', 5)).toBe(true);
		expect(usualOn('sat, sun', 6)).toBe(true);
		expect(usualOn('Sat, Sun', 0)).toBe(false);
	});
	test('"Every day" matches every day', () => {
		for (let d = 0; d < 7; d++) expect(usualOn('Every day', d)).toBe(true);
	});
	test('a full day name matches too, and blank matches nothing', () => {
		expect(usualOn('Thursdays after work', 3)).toBe(true);
		expect(usualOn('', 3)).toBe(false);
		expect(usualOn(null, 3)).toBe(false);
	});
});

describe('contact flags', () => {
	test('ten digits, or eleven starting with 1, is a good phone', () => {
		expect(contactFlags('202-555-0100', 'a@example.org')).toEqual({ phoneMissing: false, phoneCheck: false, emailMissing: false });
		expect(contactFlags('1 (202) 555-0100', null).phoneCheck).toBe(false);
	});
	test('a short or long phone is flagged to check, a blank one as missing', () => {
		expect(contactFlags('914555012', 'a@example.org').phoneCheck).toBe(true);
		expect(contactFlags('', 'a@example.org')).toEqual({ phoneMissing: true, phoneCheck: false, emailMissing: false });
		expect(contactFlags(null, '  ').emailMissing).toBe(true);
	});
});

const spot = (o: Partial<SpotChoice>): SpotChoice => ({ shiftKey: 'k', date: '2025-12-06', start: '09:00', ticked: false, usual: true, star: false, ...o });

describe('best spot', () => {
	test('a ticked day beats ★, ★ beats ◆, ◆ beats an earlier date, an earlier start breaks a tie', () => {
		const a = spot({ shiftKey: 'usual-soon', date: '2025-12-05' });
		const d = spot({ shiftKey: 'diamond', date: '2025-12-08', star: true, priority: 'place' });
		const b = spot({ shiftKey: 'star', date: '2025-12-09', star: true, priority: 'star' });
		const c = spot({ shiftKey: 'ticked', date: '2025-12-10', ticked: true });
		expect(bestSpot([a, d, b, c])?.shiftKey).toBe('ticked');
		expect(bestSpot([a, d, b])?.shiftKey).toBe('star');
		expect(bestSpot([a, d])?.shiftKey).toBe('diamond');
		expect(bestSpot([spot({ shiftKey: 'late', start: '13:00' }), spot({ shiftKey: 'early', start: '09:00' })])?.shiftKey).toBe('early');
		expect(bestSpot([])).toBeNull();
	});
});

describe('call tier', () => {
	const base = { booked: false, saidNo: false, reachable: true, knowsDays: true };
	test('ticked, then priority on usual days, then usual days', () => {
		expect(callTier({ ...base, best: spot({ ticked: true }) })).toBe('ticked');
		expect(callTier({ ...base, best: spot({ star: true }) })).toBe('priority');
		expect(callTier({ ...base, best: spot({}) })).toBe('usual');
	});
	test('no contact and no usual days drops below the usual-days group, not below ask', () => {
		const rank = (t: Tier) => TIERS.indexOf(t);
		const unreachable = callTier({ ...base, reachable: false, usualDays: false, best: spot({ ticked: true }) });
		expect(rank(unreachable)).toBeGreaterThan(rank(callTier({ ...base, best: spot({}) })));
		expect(rank(unreachable)).toBeLessThan(rank(callTier({ ...base, knowsDays: false, best: null })));
	});
	test('no fitting spot: ask which days, or ask about other days', () => {
		expect(callTier({ ...base, knowsDays: false, best: null })).toBe('ask');
		expect(callTier({ ...base, best: null })).toBe('other-days');
	});
	test('booked and said no come last', () => {
		expect(callTier({ ...base, booked: true, best: spot({ ticked: true }) })).toBe('booked');
		expect(callTier({ ...base, saidNo: true, best: spot({}) })).toBe('said-no');
	});
});

describe('time of day', () => {
	test('before noon, noon to before 5 pm, 5 pm on', () => {
		expect(timeOfDay('08:00')).toBe('Mornings');
		expect(timeOfDay('11:59')).toBe('Mornings');
		expect(timeOfDay('12:00')).toBe('Afternoons');
		expect(timeOfDay('16:59')).toBe('Afternoons');
		expect(timeOfDay('17:00')).toBe('Evenings');
	});

	test.each([
		['Mornings', '08:00', true],
		['Mornings', '12:00', false],
		['Afternoons', '12:00', true],
		['Afternoons', '17:00', false],
		['Evenings', '17:00', true],
		['Mornings, evenings', '18:00', true],
		['Any time', '06:00', true],
		['Weekends', '19:00', true],
		['', '10:00', true],
		['after work', '10:00', true],
		['Morning', '09:30', true],
		['Morning', '11:59', true],
		['Morning', '12:00', false],
		['Afternoon', '11:59', false],
		['Afternoon', '12:00', true],
		['Afternoon', '16:59', true],
		['Afternoon', '17:00', false],
		['Evening', '16:59', false],
		['Evening', '17:00', true],
		['Morning, 2pm–6pm', '09:30', true],
		['Morning, 2pm–6pm', '15:00', true],
		['Morning, 2pm–6pm', '13:00', false],
		['Midday', '12:00', true],
		['Morning, Midday', '13:00', false]
	])('timesFit(%s, %s) is %s', (times, start, want) => expect(timesFit(times, start)).toBe(want));
});

describe('fit tiers', () => {
	const SAT = '2025-12-06';
	const person = (over: Partial<FitPerson> = {}): FitPerson => ({
		key: 'p',
		isNew: false,
		freeDays: ['sat'],
		freeTimes: 'Afternoons',
		areas: [],
		usualDays: [],
		cantHelpSince: null,
		...over
	});
	const shift = (start: string) => ({ key: 's', date: SAT, start, end: '10:00', area: null });
	const NOW = new Date('2025-12-04T15:00:00Z');

	test('free Saturday afternoons is not a strong fit for a Saturday 8 am spot, but could work', () => {
		expect(fitScore(person(), shift('08:00'), NOW).tier).toBe('could');
		expect(fitScore(person(), shift('13:00'), NOW).tier).toBe('strong');
	});

	test('a usual day alone could work; a part of town or New alone is everyone else', () => {
		expect(fitScore(person({ freeDays: [], usualDays: ['Sat'] }), shift('08:00'), NOW).tier).toBe('could');
		expect(fitScore(person({ freeDays: [], areas: ['SE'] }), { ...shift('08:00'), area: 'SE' }, NOW).tier).toBe('other');
		expect(fitScore(person({ freeDays: [], isNew: true }), shift('08:00'), NOW).tier).toBe('other');
	});

	test("Can't help now in the last 14 days moves a person to everyone else, last", () => {
		const recent = fitScore(person({ freeTimes: '', cantHelpSince: new Date('2025-11-21T15:00:00Z') }), shift('08:00'), NOW);
		expect(recent).toMatchObject({ tier: 'other', recentNo: true });
		const old = fitScore(person({ freeTimes: '', cantHelpSince: new Date('2025-11-19T15:00:00Z') }), shift('08:00'), NOW);
		expect(old).toMatchObject({ tier: 'strong', recentNo: false });
	});
});

describe('part of town: ward first, quadrant fallback', () => {
	const person = (text: string, areas: string[] = []) => ({ areas, wards: wardsIn(text) });
	test('ward match wins over a quadrant mismatch', () => {
		expect(areaMatch(person('Ward 6', ['NW']), { area: 'SE', ward: 'Ward 6' })).toBe('Ward 6');
	});
	test('ward miss is no match even when quadrants agree', () => {
		expect(areaMatch(person('Ward 2', ['NW']), { area: 'NW', ward: 'Ward 6' })).toBeNull();
	});
	test('a place with a blank Area falls back to quadrant', () => {
		expect(areaMatch(person('Ward 2', ['NW']), { area: 'Northwest', ward: null })).toBe('Northwest');
		expect(areaMatch(person('Ward 2', ['NE']), { area: 'NW', ward: null })).toBeNull();
	});
	test('a person with only neighborhood text falls back to quadrant', () => {
		expect(areaMatch(person('Downtown & Core; Southwest Waterfront', ['nw']), { area: 'NW', ward: 'Ward 6' })).toBe('NW');
		expect(areaMatch(person('Downtown & Core', ['SE']), { area: 'NW', ward: 'Ward 6' })).toBeNull();
	});
	test('"Ward 2; Ward 6" and "Ward 2, Ward 6" both work', () => {
		for (const t of ['Ward 2; Ward 6', 'Ward 2, Ward 6']) {
			expect(areaMatch(person(t), { area: null, ward: 'Ward 6' })).toBe('Ward 6');
			expect(areaMatch(person(t), { area: null, ward: 'Ward 2' })).toBe('Ward 2');
			expect(areaMatch(person(t), { area: null, ward: 'Ward 3' })).toBeNull();
		}
	});
	test('a ward match ranks a person above one with no match, and below a usual day', () => {
		const p: FitPerson = { key: 'p', isNew: false, freeDays: [], freeTimes: '', areas: [], wards: ['Ward 6'], usualDays: [], cantHelpSince: null };
		const at = (ward: string) => ({ key: 's', date: '2026-12-12', start: '10:00', end: '12:00', area: null, ward });
		const r = fitScore(p, at('Ward 6'));
		expect(r.reasons).toEqual(['Ward 6']);
		expect(r.score).toBeGreaterThan(fitScore(p, at('Ward 3')).score);
		// 2026-12-12 is a Saturday.
		expect(r.score).toBeLessThan(fitScore({ ...p, wards: [], usualDays: ['Sat'] }, at('Ward 6')).score);
	});
});
