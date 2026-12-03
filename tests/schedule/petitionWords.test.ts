import { describe, expect, test } from 'vitest';
import { next7Sentence, paceOutcome, paceSentence } from '../../src/lib/schedule/petitionWords';

// The approved mockup's figures (the day-by-day values sum to 1,010).
const next7raw = [
	{ date: '2026-12-03', booked: 258, ifFill: 188, open: 8 },
	{ date: '2026-12-04', booked: 141, ifFill: 188, open: 8 },
	{ date: '2026-12-05', booked: 376, ifFill: 352, open: 15 },
	{ date: '2026-12-06', booked: 188, ifFill: 306, open: 13 },
	{ date: '2026-12-07', booked: 0, ifFill: 71, open: 3 },
	{ date: '2026-12-08', booked: 24, ifFill: 70, open: 3 },
	{ date: '2026-12-09', booked: 23, ifFill: 94, open: 4 }
];

const next7 = next7raw.map((d) => ({ ...d, people: d.booked > 0 ? Math.max(1, Math.round(d.booked / 23.5)) : 0 }));

describe('paceSentence', () => {
	test('on pace: the mockup copy', () => {
		expect(paceSentence({ reachDate: '2027-01-20', byDate: '2027-02-01', held: 82, needed: 66, perWeek: 460, goal: 5000 })).toEqual([
			'At the pace of the last 14 days you reach 5,000 on January 20. That is 12 days before February 1.',
			'You need 66 a day. The last 14 days brought 82 a day.'
		]);
	});

	test('the held pace reaches the goal after the date: what keeps the effort on pace', () => {
		expect(paceSentence({ reachDate: '2027-02-20', byDate: '2027-02-01', held: 50, needed: 66, perWeek: 460, goal: 5000 })).toEqual([
			'At the pace of the last 14 days you reach 5,000 on February 20. That is 19 days after February 1.',
			'To finish by February 1: 66 a day, about 460 a week.'
		]);
	});
});

describe('next7Sentence', () => {
	test('the mockup copy', () => {
		expect(next7Sentence({ next7, needed: 66 })).toBe(
			'In the next 7 days, booked shifts should bring about 1,010. Thursday to Sunday each bring at least the 66 a day that keeps you on pace. Monday has no one booked yet: filling its 3 open spots would bring about 71.'
		);
	});

	test('a single day, and several empty days', () => {
		const days = [
			{ date: '2026-12-03', booked: 90, ifFill: 10, open: 1, people: 4 },
			{ date: '2026-12-04', booked: 0, ifFill: 47, open: 2, people: 0 },
			{ date: '2026-12-05', booked: 0, ifFill: 24, open: 1, people: 0 }
		];
		expect(next7Sentence({ next7: days, needed: 66 })).toBe(
			'In the next 7 days, booked shifts should bring about 90. Thursday brings at least the 66 a day that keeps you on pace. Friday and Saturday have no one booked yet: filling their open spots would bring about 47 and 24.'
		);
	});
});

describe('next7Sentence with no estimate (perShift 0)', () => {
	const day = (date: string, people: number, open: number) => ({ date, people, open, booked: 0, ifFill: 0 });
	test('a booked day never gets the no-one-booked clause; an empty day gives the open count only', () => {
		const out = next7Sentence({ next7: [day('2026-12-03', 3, 2), day('2026-12-04', 0, 3), day('2026-12-05', 0, 0)], needed: null });
		expect(out).toBe('In the next 7 days, 3 people are booked. Friday has no one booked yet: 3 open spots.');
		expect(out).not.toMatch(/Thursday/);
		expect(out).not.toMatch(/would bring about 0/);
	});
	test('one person booked, and no one booked', () => {
		expect(next7Sentence({ next7: [day('2026-12-03', 1, 0)], needed: null })).toBe('In the next 7 days, 1 person is booked.');
		expect(next7Sentence({ next7: [day('2026-12-03', 0, 0)], needed: null })).toBe('No one is booked in the next 7 days yet.');
	});
	test('several empty days, no estimate', () => {
		const out = next7Sentence({ next7: [day('2026-12-03', 0, 2), day('2026-12-04', 0, 3)], needed: 66 });
		expect(out).toContain('Thursday and Friday have no one booked yet: 2 and 3 open spots.');
	});
	test('everyone booked: no clause at all', () => {
		expect(next7Sentence({ next7: [day('2026-12-03', 2, 2)], needed: null })).not.toMatch(/no one booked/);
	});
});

describe('wording', () => {
	const paces = [
		{ reachDate: '2027-01-20', byDate: '2027-02-01', held: 82, needed: 66, perWeek: 460, goal: 5000 },
		{ reachDate: '2027-03-01', byDate: '2027-02-01', held: 20, needed: 66, perWeek: 460, goal: 5000 },
		{ reachDate: null, byDate: '2027-02-01', held: 0, needed: 66, perWeek: 460, goal: 5000 },
		{ reachDate: null, byDate: null, held: 12, needed: null, perWeek: null, goal: null },
		{ reachDate: null, byDate: null, held: 0, needed: null, perWeek: null, goal: 5000 },
		{ reachDate: '2026-12-03', byDate: '2027-02-01', held: 40, needed: 0, perWeek: 0, goal: 5000 }
	];
	const nexts = [
		{ next7, needed: 66 },
		{ next7, needed: null },
		{ next7: [], needed: 66 },
		{ next7: next7.map((d) => ({ ...d, booked: 0 })), needed: 66 }
	];
	test('no output says behind, late or short, and none is empty or NaN', () => {
		const all = [...paces.flatMap((p) => paceSentence(p)), ...nexts.map((n) => next7Sentence(n))];
		for (const s of all) {
			expect(s).not.toMatch(/behind|late|short/i);
			expect(s).not.toMatch(/NaN|undefined|—/);
			expect(s).not.toMatch(/about 0\b/);
			expect(s.trim()).not.toBe('');
		}
		expect(paceSentence(paces[3]!)).toEqual(['The last 14 days brought 12 a day.']);
		expect(paceSentence(paces[4]!)).toHaveLength(1);
	});
});

describe('paceOutcome', () => {
	test('over: the mockup line', () => {
		expect(paceOutcome({ inHand: 1071, held: 82, daysLeft: 60, goal: 5000, byDate: '2027-02-01' })).toBe('991 over on February 1 if nothing changes.');
	});
	test('under: the number it lands on, with no word of falling short', () => {
		const line = paceOutcome({ inHand: 1071, held: 20, daysLeft: 60, goal: 5000, byDate: '2027-02-01' });
		expect(line).toBe('About 2,271 of 5,000 on February 1 if nothing changes.');
		expect(line).not.toMatch(/behind|late|short/i);
	});
	test('exactly on, and no line without a date or a goal', () => {
		expect(paceOutcome({ inHand: 1000, held: 100, daysLeft: 40, goal: 5000, byDate: '2027-02-01' })).toBe('Right at 5,000 on February 1 if nothing changes.');
		expect(paceOutcome({ inHand: 1000, held: 100, daysLeft: null, goal: 5000, byDate: null })).toBeNull();
		expect(paceOutcome({ inHand: 1000, held: 100, daysLeft: 40, goal: 0, byDate: '2027-02-01' })).toBeNull();
	});

	test('past the date it says so, with what is in hand', () => {
		expect(paceOutcome({ inHand: 900, held: 50, daysLeft: -3, goal: 1000, byDate: '2025-12-05' })).toBe('December 5 has passed. 900 of 1,000 are in hand.');
	});
});
