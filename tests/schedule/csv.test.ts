import { describe, expect, test } from 'vitest';
import { guessField, parseCsv } from '../../src/lib/schedule/csv';

describe('csv', () => {
	test('quotes, commas inside quotes, doubled quotes and blank lines', () => {
		expect(parseCsv('Name,Note\r\n"Example, Avery","said ""hi"""\n\n,\nBlake,x')).toEqual([
			['Name', 'Note'],
			['Example, Avery', 'said "hi"'],
			['Blake', 'x']
		]);
	});

	test('a contributions or donations column is left out before anyone sees it', () => {
		expect(guessField('Contributions 2024')).toBe('skip');
		expect(guessField('Donation amount')).toBe('skip');
		expect(guessField('Email Address')).toBe('email');
		expect(guessField('Mobile')).toBe('phone');
		expect(guessField('Favorite color')).toBe('note');
	});
});
