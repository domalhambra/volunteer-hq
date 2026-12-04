import { describe, expect, test } from 'vitest';
import { bestSpot, callTier, contactFlags, usualOn, type SpotChoice } from '../../src/lib/schedule/fit';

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
	test('a ticked day beats a priority, a priority beats an earlier date, an earlier start breaks a tie', () => {
		const a = spot({ shiftKey: 'usual-soon', date: '2025-12-05' });
		const b = spot({ shiftKey: 'star', date: '2025-12-07', star: true });
		const c = spot({ shiftKey: 'ticked', date: '2025-12-09', ticked: true });
		expect(bestSpot([a, b, c])?.shiftKey).toBe('ticked');
		expect(bestSpot([a, b])?.shiftKey).toBe('star');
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
		expect(callTier({ ...base, reachable: false, usualDays: false, best: spot({ ticked: true }) })).toBe('unreachable');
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
