import { describe, expect, test } from 'vitest';
import { canonicalTabs, locate, NOT_READ, TABS } from '../../src/lib/workbook/shape';
import {
	makeWorkbook,
	withColumnsSwapped,
	withExtraColumn,
	withoutTab,
	withRenamedHeader
} from '../fixtures/workbook';

describe('workbook shape', () => {
	test('finds every header in the made-up workbook', () => {
		const result = locate(makeWorkbook());
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		for (const [key, tab] of Object.entries(TABS)) {
			expect(Object.keys(result.columns[key as keyof typeof TABS])).toEqual([...tab.headers]);
		}
		expect(result.columns.people['Name']).toBe(0);
		expect(result.columns.shifts['Volunteer']).toBe(4);
	});

	test('the tabs that are not read are ignored', () => {
		const workbook = makeWorkbook();
		for (const name of NOT_READ) expect(workbook[name]).toBeDefined();
		expect(locate(workbook).ok).toBe(true);
	});

	test('Petition sheets is retired: not read, and Home and Developer Decoded are not read either', () => {
		expect([...NOT_READ]).toEqual(['How to use', 'Home', 'Developer Decoded', 'Calendar', 'Problems', 'Form slots', 'Calendar data', 'Petition sheets']);
		expect(Object.values(TABS).map((t) => t.name)).not.toContain('Petition sheets');
		expect(locate(withoutTab(makeWorkbook(), 'Petition sheets')).ok).toBe(true);
	});

	test('Sheets headers are read from row 17, below the dashboard', () => {
		const workbook = makeWorkbook();
		const result = locate(workbook);
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.columns.sheets['Circulator']).toBe(1);
		expect(result.columns.sheets['Notes']).toBe(23);
		expect(locate(withoutTab(workbook, 'Sheets'))).toEqual({ ok: false, missingTab: 'Sheets' });
	});

	test('People needs Onboarded and Collect next', () => {
		expect(TABS.people.headers).toContain('Onboarded');
		expect(TABS.people.headers).toContain('Collect next');
		expect(locate(withRenamedHeader(makeWorkbook(), 'People', 'Collect next', 'Later'))).toEqual({
			ok: false,
			missingHeader: { tab: 'People', header: 'Collect next' }
		});
	});

	test('a missing tab is named', () => {
		expect(locate(withoutTab(makeWorkbook(), 'Shifts'))).toEqual({
			ok: false,
			missingTab: 'Shifts'
		});
	});

	test('a tab title is matched without case or outer spaces', () => {
		const wb = makeWorkbook();
		const { 'Sheet Handoffs': log, ...rest } = wb;
		const result = locate({ ...rest, ' sheet  handoffs ': log });
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.columns.handoffs['What happened']).toBe(1);
	});

	test('canonicalTabs keys each read tab by its app name, an exact title first', () => {
		const wb = makeWorkbook();
		const { 'Sheet Handoffs': log, ...rest } = wb;
		const loose = canonicalTabs({ ...rest, 'Sheet handoffs': log });
		expect(loose['Sheet Handoffs']).toBe(log);
		const both = canonicalTabs({ ...wb, 'sheet handoffs': [['Other']] });
		expect(both['Sheet Handoffs']).toBe(log);
		const twoLoose = canonicalTabs({ ...rest, 'sheet handoffs': log, 'SHEET HANDOFFS': log });
		expect(twoLoose['Sheet Handoffs']).toBeUndefined();
	});

	test('a renamed header is named with its tab', () => {
		const workbook = withRenamedHeader(makeWorkbook(), 'People', 'Best phone', 'Cell');
		expect(locate(workbook)).toEqual({
			ok: false,
			missingHeader: { tab: 'People', header: 'Best phone' }
		});
	});

	test('a moved column is found by its text', () => {
		const workbook = withColumnsSwapped(makeWorkbook(), 'People', 'Name', 'Email');
		const result = locate(workbook);
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.columns.people['Name']).toBe(2);
		expect(result.columns.people['Email']).toBe(0);
		expect(result.columns.people['Best phone']).toBe(1);
	});

	test('an added column breaks nothing', () => {
		const result = locate(withExtraColumn(makeWorkbook(), 'People', 'My extra', 1));
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.columns.people['Name']).toBe(0);
		expect(result.columns.people['Best phone']).toBe(2);
	});

	test('header text is matched without case or outer spaces', () => {
		const workbook = withRenamedHeader(makeWorkbook(), 'People', 'Best phone', '  best PHONE ');
		const result = locate(workbook);
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.columns.people['Best phone']).toBe(1);
	});

	test('Priorities headers are read from row 4', () => {
		const workbook = makeWorkbook();
		expect(workbook['Priorities'][0][0]).toBe('Weekly priorities');
		const result = locate(workbook);
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.columns.priorities['Place or event 3']).toBe(3);
		expect(
			locate(withRenamedHeader(workbook, 'Priorities', 'Notes', 'Remarks'))
		).toEqual({ ok: false, missingHeader: { tab: 'Priorities', header: 'Notes' } });
	});

	test('the signup tabs need only name, email and phone', () => {
		const result = locate(makeWorkbook());
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(Object.keys(result.columns.signups)).toEqual([
			'Full Name',
			'Email',
			'Phone Number -- Only digits please'
		]);
		expect(result.columns.signups['Full Name']).toBe(2);
		expect(result.columns.formResponses['Full Name']).toBe(1);
	});
});
