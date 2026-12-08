import { describe, expect, test } from 'vitest';
import { canonicalTabs, locate, NOT_READ, TABS } from '../../src/lib/workbook/shape';
import {
	makeWorkbook,
	withColumnsSwapped,
	withExtraColumn,
	withoutTab,
	withRenamedHeader,
	withRetiredTabs
} from '../fixtures/workbook';

describe('workbook shape', () => {
	test('finds every header in the made-up workbook', () => {
		const result = locate(makeWorkbook());
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		for (const [key, tab] of Object.entries(TABS)) {
			// The made-up workbook has Locations and Events and no Places, so Places is not located.
			if (key === 'places') {
				expect(result.columns.places).toBeUndefined();
				continue;
			}
			// The Sheet log's optional Status is in the made-up workbook; Locations' Address is not.
			const optional = key === 'sheetLog' ? ['Status'] : [];
			expect(Object.keys(result.columns[key as keyof typeof TABS]!)).toEqual([...tab.headers, ...optional]);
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

	test('the Sheet log is read from row 1; Sheets and Sheet Handoffs are no longer read', () => {
		const workbook = makeWorkbook();
		expect(workbook['Sheets']).toBeUndefined();
		expect(workbook['Sheet Handoffs']).toBeUndefined();
		const result = locate(workbook);
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.columns.sheetLog['ID']).toBe(0);
		expect(result.columns.sheetLog['Status']).toBe(1);
		expect(result.columns.sheetLog['Circulator']).toBe(2);
		expect(result.columns.sheetLog['Notes']).toBe(18);
		expect(Object.values(TABS).map((t) => t.name)).not.toContain('Sheets');
		expect(locate(withoutTab(workbook, 'Sheet log'))).toEqual({ ok: false, missingTab: 'Sheet log' });
	});

	test('the Sheet log needs its ID column; Status is not required', () => {
		expect(locate(withRenamedHeader(makeWorkbook(), 'Sheet log', 'ID', 'Number'))).toEqual({
			ok: false,
			missingHeader: { tab: 'Sheet log', header: 'ID' }
		});
		const result = locate(withRenamedHeader(makeWorkbook(), 'Sheet log', 'Status', 'Stage'));
		expect(result.ok).toBe(true);
		if (result.ok) expect(result.columns.sheetLog['Status']).toBeUndefined();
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
		const { 'Sheet log': log, ...rest } = wb;
		const result = locate({ ...rest, ' sheet  LOG ': log });
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.columns.sheetLog['Circulator']).toBe(2);
	});

	test('canonicalTabs keys each read tab by its app name, an exact title first', () => {
		const wb = makeWorkbook();
		const { 'Sheet log': log, ...rest } = wb;
		const loose = canonicalTabs({ ...rest, 'Sheet Log': log });
		expect(loose['Sheet log']).toBe(log);
		const both = canonicalTabs({ ...wb, 'sheet log': [['Other']] });
		expect(both['Sheet log']).toBe(log);
		const twoLoose = canonicalTabs({ ...rest, 'sheet log': log, 'SHEET LOG': log });
		expect(twoLoose['Sheet log']).toBeUndefined();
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

	test('the old Priorities and signup tabs are ignored whether present or absent', () => {
		const without = makeWorkbook();
		for (const tab of ['Priorities', 'Signups', 'Phone & text signups', 'Form responses (raw)']) {
			expect(without[tab]).toBeUndefined();
		}
		expect(locate(without).ok).toBe(true);
		const withIt = locate(withRetiredTabs(without));
		expect(withIt.ok).toBe(true);
		if (withIt.ok) {
			expect('priorities' in withIt.columns).toBe(false);
			expect('signups' in withIt.columns).toBe(false);
			expect('phoneSignups' in withIt.columns).toBe(false);
			expect('formResponses' in withIt.columns).toBe(false);
		}
	});

	test('locate succeeds even if Priorities has a renamed header', () => {
		const wb = withRetiredTabs(makeWorkbook());
		const grid = wb['Priorities'].map((r) => r.slice());
		grid[3] = grid[3].map((c) => (c === 'Why (note for Dennis)' ? 'Remarks' : c));
		expect(locate({ ...wb, Priorities: grid }).ok).toBe(true);
	});
});
