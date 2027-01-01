import { describe, expect, test } from 'vitest';
import { readEmailTemplates } from '../../src/lib/workbook/tabs/emailTemplates';

import { KEYS, bodyOf, subjectOf, templatesGrid } from '../fixtures/emailTemplates';

describe('the Email templates tab', () => {
	test('a full grid reads every email', () => {
		const read = readEmailTemplates(templatesGrid());
		expect(read.map((r) => r.key)).toEqual(KEYS);
		expect(read[0]).toEqual({ key: 'setup', row: 2, subject: subjectOf('setup'), body: bodyOf('setup'), mode: null });
	});

	test('moved rows and a note row between two emails still read them all', () => {
		const grid = templatesGrid();
		const reversed = [grid[0], ...grid.slice(1).reverse()];
		reversed.splice(5, 0, ['Remember', 'This is a note for staff', null as unknown as string]);
		expect(readEmailTemplates(reversed)).toHaveLength(KEYS.length);
	});

	test('column A is matched with trim and capitals ignored', () => {
		const grid = [['  Setup SUBJECT ', '', 'Hi'], ['setup Email', '', 'Body {form link}']];
		expect(readEmailTemplates(grid)).toEqual([{ key: 'setup', row: 1, subject: 'Hi', body: 'Body {form link}', mode: null }]);
	});

	test('a subject line found twice: the first wins', () => {
		const grid = [...templatesGrid(), ['setup subject', '', 'Second']];
		const setup = readEmailTemplates(grid).find((r) => r.key === 'setup')!;
		expect(setup.subject).toBe(subjectOf('setup'));
	});

	test('carriage returns go and each line end is trimmed', () => {
		const grid = [['setup subject', '', 'Hi  '], ['setup email', '', 'One  \r\nTwo\r\n{form link}   ']];
		expect(readEmailTemplates(grid)[0]).toMatchObject({ subject: 'Hi', body: 'One\nTwo\n{form link}' });
	});

	test('a grid missing welcome email reads all but that one', () => {
		const grid = templatesGrid().filter((r) => r[0] !== 'welcome email');
		const read = readEmailTemplates(grid);
		expect(read).toHaveLength(KEYS.length - 1);
		expect(read.some((r) => r.key === 'welcome')).toBe(false);
	});

	test('leftover ask and lost-link rows are not read', () => {
		const grid = [
			...templatesGrid(),
			['ask subject', '', 'Made-up'],
			['ask email', '', 'Made-up {yes or no link}'],
			['lost-link subject', '', 'Made-up'],
			['lost-link email', '', 'Made-up {your link}']
		];
		expect(readEmailTemplates(grid).map((r) => r.key)).toEqual(KEYS);
	});

	test('no grid reads nothing', () => {
		expect(readEmailTemplates(undefined)).toEqual([]);
	});

	test('reads Off, Draft and Send modes strictly, with booked-scheduled falling back to booked mode', () => {
		const grid = [
			...templatesGrid(),
			['welcome mode', '', '  Send  '],
			['booked mode', '', 'DRAFT'],
			['reminder mode', '', 'off'],
			['report mode', '', 'On'],
			['setup mode', '', 'yes']
		];
		const byKey = new Map(readEmailTemplates(grid).map((r) => [r.key, r]));
		expect(byKey.get('welcome')?.mode).toBe('send');
		expect(byKey.get('booked')?.mode).toBe('draft');
		expect(byKey.get('booked-scheduled')?.mode).toBe('draft');
		expect(byKey.get('reminder')?.mode).toBe('off');
		expect(byKey.get('report')?.mode).toBeNull();
		expect(byKey.get('setup')?.mode).toBeNull();
		expect(byKey.get('generic-link')?.mode).toBeNull();
	});

	test('booked-scheduled mode overrides booked mode when non-blank, and falls back when blank', () => {
		const withOwn = [
			...templatesGrid(),
			['booked mode', '', 'Send'],
			['booked-scheduled mode', '', 'Off']
		];
		const byKeyOwn = new Map(readEmailTemplates(withOwn).map((r) => [r.key, r]));
		expect(byKeyOwn.get('booked')?.mode).toBe('send');
		expect(byKeyOwn.get('booked-scheduled')?.mode).toBe('off');

		const withBlank = [
			...templatesGrid(),
			['booked mode', '', 'Draft'],
			['booked-scheduled mode', '', '   ']
		];
		const byKeyBlank = new Map(readEmailTemplates(withBlank).map((r) => [r.key, r]));
		expect(byKeyBlank.get('booked-scheduled')?.mode).toBe('draft');

		const withBadOwn = [
			...templatesGrid(),
			['booked mode', '', 'Send'],
			['booked-scheduled mode', '', 'Maybe']
		];
		const byKeyBad = new Map(readEmailTemplates(withBadOwn).map((r) => [r.key, r]));
		expect(byKeyBad.get('booked-scheduled')?.mode).toBeNull();
	});

	test('a mode line found twice: the first wins', () => {
		const grid = [
			...templatesGrid(),
			['welcome mode', '', 'Draft'],
			['welcome mode', '', 'Send']
		];
		const welcome = readEmailTemplates(grid).find((r) => r.key === 'welcome')!;
		expect(welcome.mode).toBe('draft');
	});
});
