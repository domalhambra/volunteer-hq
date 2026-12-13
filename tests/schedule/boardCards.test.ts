import { describe, expect, test } from 'vitest';
import { cardDay, cardWords, columnOf, lastCallWords, loadLabel, stopOfCard, whenWords, type WordFacts } from '../../src/lib/schedule/boardCards';

const base: WordFacts = { kind: 'drop', column: 'need', blank: false, who: 'Casey', sheets: 4, day: '2026-12-15', runner: null, reason: null };

describe('which stop a card sits at (spec 8.2)', () => {
	test('a drop-off with no runner is 2, with a runner 3', () => {
		expect(stopOfCard({ kind: 'drop', column: 'need', runner: null, blank: false })).toBe(2);
		expect(stopOfCard({ kind: 'drop', column: 'prog', runner: 'Rowan', blank: false })).toBe(3);
		expect(stopOfCard({ kind: 'drop', column: 'need', runner: 'Rowan', blank: false })).toBe(3);
	});
	test('delivered, or blank sheets to fetch from a dropped shift, is 4', () => {
		expect(stopOfCard({ kind: 'drop', column: 'done', runner: 'Dennis', blank: false })).toBe(4);
		expect(stopOfCard({ kind: 'shift', column: 'need', runner: null, blank: false })).toBe(4);
		expect(stopOfCard({ kind: 'pick', column: 'need', runner: null, blank: true })).toBe(4);
		expect(stopOfCard({ kind: 'pick', column: 'prog', runner: 'Lea', blank: true })).toBe(4);
	});
	test('a report owed or signed sheets with no collector is 5', () => {
		expect(stopOfCard({ kind: 'report', column: 'need', runner: null, blank: false })).toBe(5);
		expect(stopOfCard({ kind: 'pick', column: 'need', runner: null, blank: false })).toBe(5);
	});
	test('a pick-up with a runner is 6, picked up 7', () => {
		expect(stopOfCard({ kind: 'pick', column: 'prog', runner: 'Stuart', blank: false })).toBe(6);
		expect(stopOfCard({ kind: 'pick', column: 'done', runner: 'Stuart', blank: false })).toBe(7);
	});
	test('blank sheets to collect wait at 2; "I\'ll bring them to you" is a planned return at 6', () => {
		expect(stopOfCard({ kind: 'collect', column: 'need', runner: null, blank: false })).toBe(2);
		expect(stopOfCard({ kind: 'bring', column: 'prog', runner: null, blank: false })).toBe(6);
	});
});

describe('which column (spec 8.2)', () => {
	test('a runner with no when and where for 2 days needs someone; 1 day is in progress', () => {
		expect(columnOf({ kind: 'drop', done: false, runner: 'Rowan', stuckDays: 2 })).toBe('need');
		expect(columnOf({ kind: 'drop', done: false, runner: 'Rowan', stuckDays: 1 })).toBe('prog');
		expect(columnOf({ kind: 'drop', done: false, runner: 'Rowan', stuckDays: null })).toBe('prog');
		expect(columnOf({ kind: 'drop', done: false, runner: null, stuckDays: null })).toBe('need');
	});
	test('a bring card is in progress; done is done; a shift and a report need someone', () => {
		expect(columnOf({ kind: 'bring', done: false, runner: null, stuckDays: null })).toBe('prog');
		expect(columnOf({ kind: 'pick', done: true, runner: 'Lea', stuckDays: null })).toBe('done');
		expect(columnOf({ kind: 'shift', done: false, runner: null, stuckDays: null })).toBe('need');
		expect(columnOf({ kind: 'report', done: false, runner: null, stuckDays: null })).toBe('need');
	});
	test('a delivery the volunteer says never came needs someone, though done', () => {
		expect(columnOf({ kind: 'drop', done: true, runner: 'Rowan', stuckDays: null, disputed: true })).toBe('need');
	});
});

describe("a card's words (spec 8.2)", () => {
	test('titles match the spec', () => {
		expect(cardWords(base).title).toBe('4 blank sheets to Casey');
		expect(cardWords({ ...base, kind: 'pick', who: 'Sam' }).title).toBe('About 4 signed sheets from Sam');
		expect(cardWords({ ...base, kind: 'shift', who: 'Morgan', day: '2026-12-16' }).title).toBe("Morgan can't make the Wednesday, Dec 16th shift");
		expect(cardWords({ ...base, kind: 'report', who: 'Taylor', day: '2026-12-12' }).title).toBe("Taylor hasn't said how the Saturday, Dec 12th shift went");
		expect(cardWords({ ...base, kind: 'bring', column: 'prog', who: 'Sam', sheets: 3 }).title).toBe('Sam is bringing about 3 signed sheets');
		expect(cardWords({ ...base, kind: 'pick', blank: true, who: 'Morgan', sheets: 6 }).title).toBe('6 blank sheets back from Morgan');
		expect(cardWords({ ...base, sheets: 1 }).title).toBe('1 blank sheet to Casey');
	});
	test('a done line names the runner and the day', () => {
		expect(cardWords({ ...base, column: 'done', who: 'Theo', runner: 'Dennis', doneOn: '2026-12-11' }).title).toBe('Dennis dropped 4 blank sheets with Theo, Fri 11 Dec.');
		expect(cardWords({ ...base, kind: 'pick', column: 'done', who: 'Maya', runner: 'Lea', sheets: 5, doneOn: '2026-12-12' }).title).toBe('Lea picked up 5 signed sheets from Maya, Sat 12 Dec.');
	});
	test('a run with no when and where for 2 days says how long', () => {
		const w = cardWords({ ...base, who: 'Kai', runner: 'Rowan', reason: { kind: 'stuck', days: 2 } });
		expect(w.why).toBe("Rowan has had this run 2 days, and Rowan and Kai haven't picked when and where yet.");
		expect(cardWords({ ...base, who: 'Kai', runner: 'Rowan', reason: { kind: 'stuck', days: 3 } }).why).toContain('has had this run 3 days');
	});
	test('the reason lines', () => {
		expect(cardWords({ ...base, reason: { kind: 'gaveBack', was: 'Stuart' } }).why).toBe("Stuart can't do it and gave it back.");
		expect(cardWords({ ...base, kind: 'shift', who: 'Morgan', reason: { kind: 'shift', held: 6 } }).why).toBe('The spot is open again on the calendar. Morgan still has 6 blank sheets.');
		expect(cardWords({ ...base, kind: 'collect', who: 'Avery', reason: { kind: 'asked', on: '2026-12-13', today: '2026-12-13', from: 'followUp', pickup: true } }).why).toBe(
			'Avery asked today, in the after-shift follow-up. Picks them up from someone.'
		);
		expect(cardWords({ ...base, kind: 'pick', who: 'Sam', reason: { kind: 'signedPickup' } }).why).toBe('Sam asked to have the signed sheets picked up.');
		expect(cardWords({ ...base, kind: 'report', who: 'Taylor', reason: { kind: 'report' } }).why).toBe("So we don't know how many signatures, or how the signed sheets get back.");
	});
	test('only a Needs someone card has a reason line', () => {
		expect(cardWords({ ...base, column: 'prog', runner: 'Rowan', reason: { kind: 'gaveBack', was: 'Stuart' } }).why).toBeNull();
	});
	test('no em dash, and "message", never "text"', () => {
		const lines = [
			lastCallWords({ by: 'Rowan', kind: 'texted', who: 'Sam', on: '2026-12-12' }),
			lastCallWords({ by: 'Lea', kind: 'left-message', who: 'Kai', on: '2026-12-11' }),
			cardWords({ ...base, reason: { kind: 'stuck', days: 3 } }).why!
		];
		expect(lines[0]).toBe('Rowan messaged Sam, Sat 12 Dec.');
		expect(lines[1]).toBe('Lea called Kai, Fri 11 Dec: left a message.');
		for (const l of lines) {
			expect(l).not.toMatch(/\btext/i);
			expect(l).not.toContain(String.fromCharCode(0x2014));
		}
	});
	test('the top line, the day and the load', () => {
		expect(whenWords('drop', 'Casey', '2026-12-15')).toBe("Before Casey's shift, Tue 15 Dec");
		expect(whenWords('pick', 'Sam', '2026-12-11')).toBe("From Sam's shift, Fri 11 Dec");
		// I2: a run whose person has no shift on record never names a shift.
		expect(whenWords('drop', 'Avery', '2026-12-08', false)).toBe('Run set for Tue 8 Dec');
		expect(whenWords('pick', 'Avery', '2026-12-08', false)).not.toContain('shift');
		expect(cardDay('2026-12-11')).toBe('Fri 11 Dec');
		expect(loadLabel('Lea', 2)).toBe('Lea · 2 runs');
		expect(loadLabel('Lea', 1)).toBe('Lea · 1 run');
	});
});
