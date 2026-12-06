import { describe, expect, test } from 'vitest';
import { askersOf, buddyPairs, cleanBuddy, matchBuddy, unmatchedBuddies, BUDDY_MAX } from '../../src/lib/schedule/buddy';
import { readWorkbook } from '../../src/lib/workbook/read';
import { makeWorkbook, withBuddies } from '../fixtures/workbook';

const people = [
	{ key: 'r', name: 'Rowan Example', requestedBuddy: 'sam  sample ' },
	{ key: 's', name: 'Sam Sample', requestedBuddy: null },
	{ key: 't', name: 'Taylor Twin', requestedBuddy: 'Rowan' },
	{ key: 'u', name: 'Taylor Twin', requestedBuddy: 'Taylor Twin' },
	{ key: 'v', name: 'Vale Gone', requestedBuddy: null, archived: true },
	{ key: 'w', name: 'Wren Self', requestedBuddy: 'Wren Self' },
	{ key: 'x', name: 'Xan Archived Ask', requestedBuddy: 'Vale Gone' }
];

describe('Requested buddy matching', () => {
	test('the whole name matches one person, ignoring case and spaces', () => {
		expect(matchBuddy('sam  sample ', 'r', people)).toBe('s');
	});
	test('a first name, two people with the name, the asker, or an archived person is no match', () => {
		expect(matchBuddy('Rowan', 't', people)).toBeNull();
		expect(matchBuddy('Taylor Twin', 'u', people)).toBeNull();
		expect(matchBuddy('Wren Self', 'w', people)).toBeNull();
		expect(matchBuddy('Vale Gone', 'x', people)).toBeNull();
		expect(matchBuddy('', 'r', people)).toBeNull();
	});
	test('pairs, askers and the unmatched', () => {
		expect([...buddyPairs(people)]).toEqual([['r', 's']]);
		expect(askersOf('s', people)).toEqual(['r']);
		expect(askersOf('r', people)).toEqual([]);
		expect(unmatchedBuddies(people)).toEqual(['t', 'u', 'w', 'x']);
	});
	test('typed text is trimmed, spaces folded, and cut', () => {
		expect(cleanBuddy('  a   b ')).toBe('a b');
		expect(cleanBuddy('   ')).toBeNull();
		expect(cleanBuddy('x'.repeat(200))).toHaveLength(BUDDY_MAX);
	});
});

describe('The reader and People "Requested buddy"', () => {
	test('a workbook without the column reads, with no buddy and no problem', () => {
		const r = readWorkbook(makeWorkbook());
		if (!r.ok) throw new Error('read failed');
		expect(r.people.every((p) => p.requestedBuddy === null)).toBe(true);
		expect(r.problems.filter((p) => p.kind === 'unknown-buddy')).toEqual([]);
	});
	test('a matched name is kept; a name that matches no one is a problem on its People row, with no value', () => {
		const r = readWorkbook(withBuddies(makeWorkbook(), { 'Avery Example': 'Blake Sample', 'Casey Placeholder': 'Sammy S.' }));
		if (!r.ok) throw new Error('read failed');
		const by = Object.fromEntries(r.people.map((p) => [p.name, p.requestedBuddy]));
		expect(by['Avery Example']).toBe('Blake Sample');
		expect(by['Casey Placeholder']).toBe('Sammy S.');
		const found = r.problems.filter((p) => p.kind === 'unknown-buddy');
		expect(found).toHaveLength(1);
		expect(found[0]).toEqual({ tab: 'People', row: expect.any(Number), kind: 'unknown-buddy', column: 'Requested buddy' });
		expect(JSON.stringify(found)).not.toContain('Sammy');
	});
});
