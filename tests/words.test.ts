import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, test } from 'vitest';
import {
	lastMatchedWords,
	parseReadError,
	problemWords,
	readErrorWords
} from '../src/lib/words';
import type { ProblemKind } from '../src/lib/workbook/tabs/common';

const PROBLEM_KINDS: Record<ProblemKind, true> = {
	'date-as-text': true,
	'date-unreadable': true,
	'time-unreadable': true,
	'short-phone': true,
	'bad-email': true,
	'no-name': true,
	'no-date': true,
	'unknown-person': true,
	'unknown-place': true,
	'unknown-stack': true,
	'same-name-twice': true,
	'same-id-twice': true,
	'no-id': true,
	'no-id-column': true,
	'double-booked': true,
	'over-spots': true,
	'spots-mismatch': true,
	'unknown-status': true,
	'week-not-monday': true,
	'event-other-day': true,
	'unknown-type': true,
	'unknown-buddy': true,
	'unknown-buddy-word': true,
	'template-blank': true,
	'template-unknown': true,
	'template-unfit': true,
	'template-subject-lines': true,
	'template-needs': true,
	'template-missing': true,
	'formula-spill': true
};

describe('problemWords', () => {
	test('every ProblemKind returns a non-empty sentence with no em dash', () => {
		const fallback = problemWords({ tab: 'People', row: 5, kind: 'brand-new' as ProblemKind });
		for (const kind of Object.keys(PROBLEM_KINDS) as ProblemKind[]) {
			const words = problemWords({ tab: 'People', row: 5, kind });
			expect(words.trim().length, kind).toBeGreaterThan(0);
			expect(words, kind).not.toContain('—');
			expect(words, kind).not.toBe(fallback);
		}
	});

	test('no-id-column on Shifts names Shifts, not People', () => {
		expect(problemWords({ tab: 'Shifts', row: 1, kind: 'no-id-column', column: 'ID' })).toBe(
			'This tab has no ID column, so the Shifts sort guard is off. Add the ID column back.'
		);
	});

	test('same-name-twice on Places names Places, not People', () => {
		expect(problemWords({ tab: 'Places', row: 8, kind: 'same-name-twice', column: 'Name' })).toBe(
			'Another row on the Places tab has the same name, days and times. Delete the extra row, or fix its days or times.'
		);
	});

	test('a made-up kind still gets words', () => {
		const words = problemWords({ tab: 'Shifts', row: 5, kind: 'brand-new' as ProblemKind });
		expect(words.length).toBeGreaterThan(0);
	});
});

describe('readErrorWords', () => {
	test('every fetch failure kind', () => {
		expect(readErrorWords('not-shared')).toBe(
			'The app cannot open the workbook. Share it with the address below, as a viewer.'
		);
		expect(readErrorWords('not-found')).toBe('The app cannot find that workbook. Check the link.');
		expect(readErrorWords('google-error')).toBe(
			'Google did not answer. The app will try again in a few minutes.'
		);
		expect(readErrorWords('timeout')).toBe(
			'Google did not answer. The app will try again in a few minutes.'
		);
	});

	test('a missing service account key has its own words, with no promise to try again', () => {
		expect(readErrorWords('not-configured')).toBe('The app is not set up to read workbooks yet.');
	});

	test('a missing tab and a missing header name what is missing', () => {
		expect(readErrorWords('missing-tab', 'Events')).toBe(
			'The app could not find the tab named Events.'
		);
		expect(readErrorWords('missing-header', 'Events, Status')).toBe(
			'On the Events tab, the app could not find the column named Status.'
		);
	});

	test('a suspected sort or bulk-move hold has plain-language guidance without cell values', () => {
		const cases: [string, string][] = [
			['people-sorted', 'People'],
			['shifts-sorted', 'Shifts'],
			['sheet-log-sorted', 'Sheet log']
		];
		for (const [kind, tab] of cases) {
			const words = readErrorWords(kind, '5 of 20');
			expect(words).toBe(
				`On ${tab}, this may be a one-column sort, or several values moved or pasted at once. If it was a sort, undo it with Edit then Undo, or open File, then Version history, and restore the version from before the sort. Sorting again does not fix it. Otherwise, ask Dom to release the hold. The app is holding its changes.`
			);
			expect(words).toContain('this may be a one-column sort, or several values moved or pasted at once');
			expect(words).toContain('If it was a sort, undo it');
			expect(words).toContain('Otherwise, ask Dom to release the hold');
			expect(words).not.toContain('5 of 20');
			expect(words).not.toMatch(/[—–]/);
			expect(words).not.toMatch(/\b(he|him|his|she|her|hers)\b/i);
		}
	});

	test('all three sort-guard alert texts stay word-for-word identical across app and scripts', () => {
		const ctx = vm.createContext({ console: { log: () => {} } }) as {
			emailsSortHoldWords_(tab: string): string;
			welcomeSortHoldWords_(tab: string): string;
		};
		vm.runInContext(readFileSync('apps-script/emails/Core.js', 'utf8'), ctx);
		vm.runInContext(readFileSync('apps-script/welcome/Core.js', 'utf8'), ctx);

		for (const [kind, tab] of [
			['people-sorted', 'People'],
			['shifts-sorted', 'Shifts'],
			['sheet-log-sorted', 'Sheet log']
		] as const) {
			const appBody = readErrorWords(kind).replace(`On ${tab}, `, '').replace(/ The app is holding its changes\.$/, '');
			const emailsBody = ctx
				.emailsSortHoldWords_(tab)
				.replace(`Volunteer emails held: on ${tab}, `, '')
				.replace(/ Nothing was sent\.$/, '');
			const welcomeBody = ctx
				.welcomeSortHoldWords_(tab)
				.replace(`Welcome emails held: on ${tab}, `, '')
				.replace(/ Nothing was sent\.$/, '');
			expect(emailsBody).toBe(appBody);
			expect(welcomeBody).toBe(appBody);
		}
	});

	test('anything else gets the fallback', () => {
		const fallback = 'The app could not read the workbook. It will try again in a few minutes.';
		for (const kind of ['store-failed', 'crashed', 'read-failed', 'who-knows']) {
			expect(readErrorWords(kind)).toBe(fallback);
		}
	});

	test('a missing tab with no name still gets words', () => {
		expect(readErrorWords('missing-tab').length).toBeGreaterThan(0);
		expect(readErrorWords('missing-header').length).toBeGreaterThan(0);
	});
});

describe('parseReadError', () => {
	test('splits the stored text into a kind and a detail', () => {
		expect(parseReadError('not-shared')).toEqual({ kind: 'not-shared' });
		expect(parseReadError('missing-header: Events, Status')).toEqual({
			kind: 'missing-header',
			detail: 'Events, Status'
		});
	});
});

describe('lastMatchedWords', () => {
	test('says when, in the group time zone', () => {
		const at = new Date('2025-12-03T19:05:00Z');
		expect(lastMatchedWords(at, 'America/New_York')).toBe(
			'Last matched your workbook at 2:05pm on Wednesday, December 3'
		);
		expect(lastMatchedWords(at, 'America/Los_Angeles')).toBe(
			'Last matched your workbook at 11:05am on Wednesday, December 3'
		);
	});

	test('before any good read', () => {
		expect(lastMatchedWords(null, 'America/New_York')).toBe(
			'The app has not read your workbook yet.'
		);
	});

	test('a bad time zone does not crash', () => {
		expect(lastMatchedWords(new Date('2025-12-03T19:05:00Z'), 'Nowhere/Land')).toContain(
			'Last matched your workbook at'
		);
	});
});
