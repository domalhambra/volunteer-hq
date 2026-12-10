import { describe, expect, test } from 'vitest';
import { readEmailTemplates } from '../../src/lib/workbook/tabs/emailTemplates';

import { KEYS, bodyOf, subjectOf, templatesGrid } from '../fixtures/emailTemplates';

describe('the Email templates tab', () => {
	test('a full grid reads every email (10: the Runner and two reminder emails left 2026-12-09; lost-link replaced ask 2026-12-10)', () => {
		const read = readEmailTemplates(templatesGrid());
		expect(read.map((r) => r.key)).toEqual(KEYS);
		expect(read[0]).toEqual({ key: 'setup', row: 2, subject: subjectOf('setup'), body: bodyOf('setup') });
	});

	test('moved rows and a note row between two emails still read all 10', () => {
		const grid = templatesGrid();
		const reversed = [grid[0], ...grid.slice(1).reverse()];
		reversed.splice(5, 0, ['Remember', 'This is a note for staff', null as unknown as string]);
		expect(readEmailTemplates(reversed)).toHaveLength(10);
	});

	test('column A is matched with trim and capitals ignored', () => {
		const grid = [['  Setup SUBJECT ', '', 'Hi'], ['setup Email', '', 'Body {form link}']];
		expect(readEmailTemplates(grid)).toEqual([{ key: 'setup', row: 1, subject: 'Hi', body: 'Body {form link}' }]);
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

	test('a grid missing lost-link email reads 9', () => {
		const grid = templatesGrid().filter((r) => r[0] !== 'lost-link email');
		const read = readEmailTemplates(grid);
		expect(read).toHaveLength(9);
		expect(read.some((r) => r.key === 'lost-link')).toBe(false);
	});

	test('a leftover ask row (A spot opened up, gone 2026-12-10) is not read', () => {
		const grid = [...templatesGrid(), ['ask subject', '', 'Made-up'], ['ask email', '', 'Made-up {yes or no link}']];
		expect(readEmailTemplates(grid).map((r) => r.key)).toEqual(KEYS);
	});

	test('no grid reads nothing', () => {
		expect(readEmailTemplates(undefined)).toEqual([]);
	});
});
