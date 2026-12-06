import { describe, expect, test } from 'vitest';
import { carriedBadges, handoffBadge, needBadge, ownBadge } from '../../src/lib/schedule/sheetBadge';

describe('the sheet badge at stop 2 (P9, threads 0e488c85 and e4dae98e)', () => {
	test('each answer says what the count is for, never that the person holds it', () => {
		expect(needBadge('dropoff', 40)).toEqual({ n: 40, unit: 'sheets', what: 'needed, we drop them off', tone: 'need' });
		expect(needBadge('pickup', 30)).toEqual({ n: 30, unit: 'sheets', what: 'needed, they pick them up', tone: 'need' });
		expect(needBadge('print', 25)).toEqual({ n: 25, unit: 'sheets', what: 'needed, they print their own', tone: 'need' });
		expect(needBadge('unsure', 10)).toEqual({ n: 10, unit: 'sheets', what: 'needed, way not chosen yet', tone: 'need' });
		expect(needBadge(null, 10)).toEqual({ n: 10, unit: 'sheets', what: 'needed, way not chosen yet', tone: 'need' });
		// "Yes, I have sheets": their guess, in limonite (99fd770d).
		expect(needBadge('have', 20)).toEqual({ n: 20, unit: 'blank sheets', what: 'their guess, not on the record', tone: 'said' });
	});

	test('one sheet reads singular; no count, or none, gives no badge', () => {
		expect(needBadge('dropoff', 1)).toMatchObject({ n: 1, unit: 'sheet' });
		expect(needBadge('have', 1)).toMatchObject({ unit: 'blank sheet' });
		expect(needBadge('dropoff', null)).toBeNull();
		expect(needBadge('dropoff', 0)).toBeNull();
	});

	test('no word says late, behind or short', () => {
		for (const has of ['dropoff', 'pickup', 'print', 'unsure', 'have', null] as const)
			expect(JSON.stringify(needBadge(has, 5))).not.toMatch(/late|behind|short/i);
	});
});

describe('the sheet badge at stop 3 (M7, M8)', () => {
	test('the count and the day the handoff is set for', () => {
		expect(handoffBadge(30, { way: 'drop', when: 'Tue Dec 8' })).toEqual({ n: 30, unit: 'sheets', what: 'drop Tue Dec 8', tone: 'need' });
		expect(handoffBadge(30, { way: 'pickup', when: 'Fri Dec 11' })).toEqual({ n: 30, unit: 'sheets', what: 'pickup Fri Dec 11', tone: 'need' });
		expect(handoffBadge(25, { way: 'handover', when: '11 am' })).toEqual({ n: 25, unit: 'sheets', what: 'handed over at 11 am', tone: 'need' });
		expect(handoffBadge(1, null)).toEqual({ n: 1, unit: 'sheet', what: 'assigned', tone: 'need' });
		expect(handoffBadge(null, null)).toBeNull();
	});

	test('own sheets: blank sheets on the record, with the green edge', () => {
		expect(ownBadge(20)).toEqual({ n: 20, unit: 'blank sheets', what: 'on the record', tone: 'own' });
		expect(ownBadge(0)).toBeNull();
	});

	test('no word says late, behind or short', () => {
		for (const way of ['drop', 'pickup', 'handover'] as const) expect(JSON.stringify(handoffBadge(5, { way, when: 'Mon' }))).not.toMatch(/late|behind|short/i);
		expect(JSON.stringify(ownBadge(5))).not.toMatch(/late|behind|short/i);
	});
});

describe("What you're carrying (P10)", () => {
	test('blank sheets on the record, then each signed stack with whose and when', () => {
		expect(carriedBadges(60, [{ sheets: 10, from: 'Blake', since: 'Mon' }])).toEqual([
			{ n: 60, unit: 'blank sheets', what: 'on the record', tone: 'need' },
			{ n: 10, unit: 'signed sheets', what: 'from Blake, picked up Mon', tone: 'signed' }
		]);
		expect(carriedBadges(1, [{ sheets: 1, from: 'Blake', since: 'Mon' }]).map((b) => b.unit)).toEqual(['blank sheet', 'signed sheet']);
	});

	test('a stock the record cannot count shows no blank badge; zero shows 0', () => {
		expect(carriedBadges(null, [])).toEqual([]);
		expect(carriedBadges(0, [])).toEqual([{ n: 0, unit: 'blank sheets', what: 'on the record', tone: 'need' }]);
	});
});
