import { describe, expect, test } from 'vitest';
import { addPick, picksQuery, readPicks, removePick, type Picks } from '../../src/lib/schedule/picks';

const OPEN = new Set(['a', 'b', 'c']);
const read = (qs: string) => readPicks(new URLSearchParams(qs), OPEN);

describe('picks in the address', () => {
	test('readPicks round-trips picksQuery', () => {
		const p: Picks = {
			shifts: ['a'],
			step: 'check',
			sheets: { have: false, count: 3, how: 'pickup' },
			swap: null,
			day: null
		};
		expect(read(picksQuery(p))).toEqual(p);
	});

	test('round-trips have, swap and day', () => {
		const p: Picks = { shifts: ['c'], step: 'sheets', sheets: { have: true }, swap: 'x1', day: '2025-12-03' };
		const qs = picksQuery(p);
		expect(qs.startsWith('?')).toBe(false);
		expect(read(qs)).toEqual(p);
	});

	test('drops a key not open, extra picks beyond one, and an empty key; keeps first open pick', () => {
		expect(read('pick=b&pick=zzz&pick=&pick=a&pick=b').shifts).toEqual(['b']);
	});

	test('step=check with no shifts is step pick', () => {
		expect(read('step=check').step).toBe('pick');
	});

	test('count=0 or count=abc gives no sheets answer', () => {
		expect(read('pick=a&have=0&n=0&how=pickup').sheets).toBeNull();
		expect(read('pick=a&n=abc&how=pickup').sheets).toBeNull();
	});

	test('removePick of the last shift returns step pick', () => {
		const p = read('pick=a&step=check');
		expect(removePick(p, 'a')).toMatchObject({ shifts: [], step: 'pick' });
	});

	test('addPick replaces the current pick with the new one', () => {
		const p = read('pick=a');
		expect(addPick(p, 'b').shifts).toEqual(['b']);
		expect(addPick(addPick(p, 'b'), 'b').shifts).toEqual(['b']);
	});

	test('empty values are left out of the query', () => {
		expect(picksQuery({ shifts: [], step: 'pick', sheets: null, swap: null, day: null })).toBe('');
	});
});
