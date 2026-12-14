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

const KINDS: Record<ProblemKind, string> = {
	'date-as-text': 'The date is typed as words. Pick it from the calendar in that cell.',
	'date-unreadable': 'The app could not read the date. Pick it from the calendar in that cell.',
	'time-unreadable': 'The app could not read the time. Write it like 2-4pm.',
	'short-phone': 'The phone number is too short.',
	'bad-email': 'This email does not look right. Put one valid email in that cell, or clear it.',
	'no-name': 'This row has no name.',
	'no-date': 'This row has no date.',
	'unknown-person': 'This name is not on the People tab.',
	'unknown-place': 'This place is not on the Places tab.',
	'unknown-stack': 'This Stack ID is not on the Sheet log tab.',
	'same-name-twice': 'Two people on the People tab have this name.',
	'same-id-twice': 'Another row has the same hidden ID, often from copying a whole row. Clear the ID on the copy; the app gives it a new one.',
	'no-id': 'This row has no ID. The app used the row number for now, so add the ID back.',
	'no-id-column': 'This tab has no ID column, so the People sort guard is off. Add the ID column back.',
	'double-booked': 'This person is in two places at the same time.',
	'over-spots': 'More people are booked than this shift has spots.',
	'spots-mismatch': "Spots does not match this shift's rows. Put the Spots formula back in that cell.",
	'unknown-status': 'The app does not know this status.',
	'week-not-monday': 'The week does not start on a Monday. The app used the Monday of that week.',
	'event-other-day': 'This event is on a different day. Change the date, or the event on the Places tab.',
	'unknown-type': 'The Type is not Location or Event. Pick one in that cell.',
	'unknown-buddy': 'The requested buddy is not a name on the People tab, or two people have it. Type the full name as People has it.',
	'unknown-buddy-word': 'The app does not know this Buddy word. Pick Wants Buddy or No Buddy Wanted, or clear the cell.',
	'template-blank': 'The subject or the words of this email are blank. The app uses its own words for it until both are filled in.',
	'template-unknown': 'This email uses a fill-in the app does not know, or a stray curly bracket. The app uses its own words for it until that is fixed.',
	'template-unfit': 'This email uses a fill-in that does not belong in it. The app uses its own words for it until the fill-in is taken out.',
	'template-subject-lines': 'The subject uses a fill-in that holds several lines. The app uses its own words for this email until it is moved to the body.',
	'template-needs': 'This email is missing a fill-in it cannot go without, such as the link a volunteer taps. The app uses its own words for it until the link is back.',
	'template-missing': 'This email has no subject line or no email line on the Email templates tab. The app uses its own words for it until both rows are there.',
	'formula-spill': 'Someone typed into a cell this column fills on its own. Clear that cell, and the column fills again.'
};

describe('problemWords', () => {
	test.each(Object.entries(KINDS))('%s has its words', (kind, words) => {
		expect(problemWords({ tab: 'People', row: 5, kind: kind as ProblemKind })).toBe(words);
	});

	test('no-id-column on Shifts names Shifts, not People', () => {
		expect(problemWords({ tab: 'Shifts', row: 1, kind: 'no-id-column', column: 'ID' })).toBe(
			'This tab has no ID column, so the Shifts sort guard is off. Add the ID column back.'
		);
	});

	test('same-name-twice on Places names Places, not People', () => {
		expect(problemWords({ tab: 'Places', row: 8, kind: 'same-name-twice', column: 'Name' })).toBe(
			'Two places on the Places tab have this name.'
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
