import { describe, expect, test } from 'vitest';
import { canonicalTabs, headerNames, HEADER_ALIASES, locate, NOT_READ, TABS } from '../../src/lib/workbook/shape';
import {
	makeWorkbook,
	withColumnsSwapped,
	DROPPED,
	RENAMES,
	withExtraColumn,
	withNewHeaders,
	withNewLayout,
	withoutColumns,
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
			// The made-up workbook is the live layout before the pipeline restructure:
			// its columns that phase 4 drops are found as optional, the renamed ones
			// under their new names. Locations' Address is not in it.
			const optional: Record<string, string[]> = {
				people: ['Onboarded'],
				shifts: ['Wants to petition near', 'Day-before call', 'Signatures', 'Campaign contact', 'Retriever', 'Caller', 'In field hands', 'Validated'],
				sheetLog: ['Status', 'Signatures reported', 'Reported on', 'Petition Keeper', 'Keeper received on']
			};
			expect(Object.keys(result.columns[key as keyof typeof TABS]!)).toEqual([...tab.headers, ...(optional[key] ?? [])]);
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

	test('People needs Collect next; Onboarded is optional (pipeline restructure)', () => {
		expect(TABS.people.headers).not.toContain('Onboarded');
		expect(TABS.people.optional).toContain('Onboarded');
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
			missingHeader: { tab: 'People', header: 'Phone' }
		});
	});

	test('a moved column is found by its text', () => {
		const workbook = withColumnsSwapped(makeWorkbook(), 'People', 'Name', 'Email');
		const result = locate(workbook);
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.columns.people['Name']).toBe(2);
		expect(result.columns.people['Email']).toBe(0);
		expect(result.columns.people['Phone']).toBe(1);
	});

	test('an added column breaks nothing', () => {
		const result = locate(withExtraColumn(makeWorkbook(), 'People', 'My extra', 1));
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.columns.people['Name']).toBe(0);
		expect(result.columns.people['Phone']).toBe(2);
	});

	test('header text is matched without case or outer spaces', () => {
		const workbook = withRenamedHeader(makeWorkbook(), 'People', 'Best phone', '  best PHONE ');
		const result = locate(workbook);
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.columns.people['Phone']).toBe(1);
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

	describe('the pipeline restructure (2026-12-08): old and new headers', () => {
		test('every rename is in HEADER_ALIASES', () => {
			for (const [tab, from, to] of RENAMES) expect(HEADER_ALIASES[tab][to]).toContain(from);
		});

		test('a People tab headed "Phone" and one headed "Best phone" both locate, under Phone', () => {
			const old = locate(makeWorkbook());
			const now = locate(withNewHeaders());
			expect(old.ok && now.ok).toBe(true);
			if (!old.ok || !now.ok) return;
			expect(old.columns.people['Phone']).toBe(1);
			expect(now.columns.people['Phone']).toBe(1);
		});

		test('each renamed column is found under its new name, before and after the rename', () => {
			const old = locate(makeWorkbook());
			const now = locate(withNewHeaders());
			if (!old.ok || !now.ok) throw new Error('locate');
			for (const [tab, , to] of RENAMES) {
				const key = tab === 'People' ? 'people' : 'shifts';
				expect(old.columns[key][to]).toBeDefined();
				expect(now.columns[key][to]).toBe(old.columns[key][to]);
			}
		});

		test('headerNames gives a header and its other names, the given one first', () => {
			expect(headerNames('Shifts', 'Signatures reported')).toEqual(['Signatures reported', 'With circulator']);
			expect(headerNames('Shifts', 'With circulator')).toEqual(['With circulator', 'Signatures reported']);
			expect(headerNames('Shifts', 'Caller')).toEqual(['Caller', 'Deliverer']);
			expect(headerNames('Shifts', 'Confirmed')).toEqual(['Confirmed', 'Day-before call']);
			expect(headerNames('People', 'Best phone')).toEqual(['Best phone', 'Phone']);
			// Aliases are per tab: the Sheet log's own Signatures reported has none.
			expect(headerNames('Sheet log', 'Signatures reported')).toEqual(['Signatures reported']);
			expect(headerNames('Shifts', 'Notes')).toEqual(['Notes']);
		});

		test('each column phase 4 drops can be missing, one at a time and all together', () => {
			for (const [tab, headers] of Object.entries(DROPPED)) {
				for (const header of headers) expect(locate(withoutColumns(makeWorkbook(), tab, [header])).ok).toBe(true);
			}
			const result = locate(withNewLayout());
			expect(result.ok).toBe(true);
			if (!result.ok) return;
			expect(result.columns.people['Onboarded']).toBeUndefined();
			expect(result.columns.shifts['Retriever']).toBeUndefined();
			expect(result.columns.sheetLog['Petition Keeper']).toBeUndefined();
		});

		test('Buddy, Stack ID and Reported on shifts are optional and found when there', () => {
			let wb = withExtraColumn(makeWorkbook(), 'Shifts', 'Buddy', 16);
			wb = withExtraColumn(wb, 'Shifts', 'Stack ID', 17);
			wb = withExtraColumn(wb, 'Sheet log', 'Reported on shifts', 19);
			const result = locate(wb);
			if (!result.ok) throw new Error('locate');
			expect(result.columns.shifts['Buddy']).toBe(16);
			expect(result.columns.shifts['Stack ID']).toBe(17);
			expect(result.columns.sheetLog['Reported on shifts']).toBe(19);
		});

		test('a still-required header (Date) missing fails as before', () => {
			expect(locate(withoutColumns(withNewLayout(), 'Shifts', ['Date']))).toEqual({
				ok: false,
				missingHeader: { tab: 'Shifts', header: 'Date' }
			});
		});
	});
});
