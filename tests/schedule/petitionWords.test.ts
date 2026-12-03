import { describe, expect, test } from 'vitest';
import { next7Sentence, paceSentence } from '../../src/lib/schedule/petitionWords';

// The approved mockup's figures (the day-by-day values sum to 1,010).
const next7 = [
	{ date: '2026-12-03', booked: 258, ifFill: 188, open: 8 },
	{ date: '2026-12-04', booked: 141, ifFill: 188, open: 8 },
	{ date: '2026-12-05', booked: 376, ifFill: 352, open: 15 },
	{ date: '2026-12-06', booked: 188, ifFill: 306, open: 13 },
	{ date: '2026-12-07', booked: 0, ifFill: 71, open: 3 },
	{ date: '2026-12-08', booked: 24, ifFill: 70, open: 3 },
	{ date: '2026-12-09', booked: 23, ifFill: 94, open: 4 }
];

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
			{ date: '2026-12-03', booked: 90, ifFill: 10, open: 1 },
			{ date: '2026-12-04', booked: 0, ifFill: 47, open: 2 },
			{ date: '2026-12-05', booked: 0, ifFill: 24, open: 1 }
		];
		expect(next7Sentence({ next7: days, needed: 66 })).toBe(
			'In the next 7 days, booked shifts should bring about 90. Thursday brings at least the 66 a day that keeps you on pace. Friday and Saturday have no one booked yet: filling their open spots would bring about 47 and 24.'
		);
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
			expect(s.trim()).not.toBe('');
		}
		expect(paceSentence(paces[3]!)).toEqual(['The last 14 days brought 12 a day.']);
		expect(paceSentence(paces[4]!)).toHaveLength(1);
	});
});
