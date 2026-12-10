import { describe, expect, test } from 'vitest';
import { canonicalTabs, headerNames, HEADER_ALIASES, locate, NOT_READ, TABS } from '../../src/lib/workbook/shape';
import {
	makeWorkbook,
	withColumnsSwapped,
	withExtraColumn,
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
			// The made-up workbook is the live layout after the pipeline restructure
			// (2026-12-08). Locations' Address is not in it.
			const optional: Record<string, string[]> = {
				shifts: ['Emails sent'],
				sheetLog: ['Status', 'Reported on shifts']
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
		expect(result.columns.sheetLog['Notes']).toBe(15);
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

	test('People needs Collect next; Onboarded is not read (pipeline restructure)', () => {
		expect(TABS.people.headers).not.toContain('Onboarded');
		expect(TABS.people.optional).not.toContain('Onboarded');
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
		const workbook = withRenamedHeader(makeWorkbook(), 'People', 'Phone', 'Cell');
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
		const workbook = withRenamedHeader(makeWorkbook(), 'People', 'Phone', '  PHONE ');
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

	describe('the pipeline restructure after phase 4 (2026-12-08): new headers only', () => {
		/** The phase 3 renames: tab, old, new. */
		const RENAMES: [string, string, string][] = [
			['People', 'Best phone', 'Phone'],
			['Shifts', 'With circulator', 'Signatures reported']
		];

		test('since the changeover cleanup (D9-36), HEADER_ALIASES holds no alias', () => {
			expect(HEADER_ALIASES).toEqual({});
			const OLD: [string, string, string][] = [
				['People', 'Wants to petition near', 'Preferred areas to volunteer'],
				['Sheet log', 'Plan to deliver', 'Drop-off/pickup scheduled'],
				['Sheet log', 'Deliver to', 'Handoff location'],
				['Sheet log', 'Due back', 'Collection scheduled'],
				['Sheet log', 'Picked up on', 'Collected on'],
				['Sheet log', 'Who picks up', 'Who collects'],
				['Sheet log', 'Pick up at', 'Collect at']
			];
			for (const [tab, from, to] of [...RENAMES, ...OLD]) {
				expect(headerNames(tab, to)).toEqual([to]);
				expect(headerNames(tab, from)).toEqual([from]);
			}
		});

		test('since the changeover cleanup (D9-36), an old Sheet log or People J name no longer stands in for its header', () => {
			expect(locate(withRenamedHeader(makeWorkbook(), 'People', 'Preferred areas to volunteer', 'Wants to petition near'))).toEqual({
				ok: false,
				missingHeader: { tab: 'People', header: 'Preferred areas to volunteer' }
			});
			expect(locate(withRenamedHeader(makeWorkbook(), 'Sheet log', 'Handoff location', 'Deliver to'))).toEqual({
				ok: false,
				missingHeader: { tab: 'Sheet log', header: 'Handoff location' }
			});
		});

		test('an old name no longer stands in for a required header', () => {
			expect(locate(withRenamedHeader(makeWorkbook(), 'People', 'Phone', 'Best phone'))).toEqual({
				ok: false,
				missingHeader: { tab: 'People', header: 'Phone' }
			});
			expect(locate(withRenamedHeader(makeWorkbook(), 'Shifts', 'Signatures reported', 'With circulator'))).toEqual({
				ok: false,
				missingHeader: { tab: 'Shifts', header: 'Signatures reported' }
			});
		});

		test('an old name is not found for an optional header: Day-before call is not Emails sent (2026-12-09)', () => {
			const result = locate(withRenamedHeader(makeWorkbook(), 'Shifts', 'Emails sent', 'Day-before call'));
			if (!result.ok) throw new Error('locate');
			expect(result.columns.shifts['Emails sent']).toBeUndefined();
			expect(result.columns.shifts['Day-before call']).toBeUndefined();
		});

		test('the deleted columns are not optional headers any more, and a workbook that still has them locates', () => {
			const deleted: Record<string, string[]> = {
				People: ['Requested buddy', 'Onboarded'],
				Shifts: ['Wants to petition near', 'Signatures', 'Campaign contact', 'Retriever', 'In field hands', 'Validated', 'Wants a buddy', 'Sheets plan', 'Return plan', 'Day-before call', 'Caller'],
				'Sheet log': ['Signatures reported', 'Reported on', 'Petition Keeper', 'Keeper received on']
			};
			const optional: Record<string, readonly string[]> = { People: TABS.people.optional, Shifts: TABS.shifts.optional, 'Sheet log': TABS.sheetLog.optional };
			let wb = makeWorkbook();
			for (const [tab, headers] of Object.entries(deleted)) {
				for (const h of headers) {
					expect(optional[tab]).not.toContain(h);
					wb = withExtraColumn(wb, tab, h, 99);
				}
			}
			const result = locate(wb);
			expect(result.ok).toBe(true);
			if (!result.ok) return;
			expect(result.columns.people['Onboarded']).toBeUndefined();
			expect(result.columns.shifts['Retriever']).toBeUndefined();
			expect(result.columns.shifts['Caller']).toBeUndefined();
			expect(result.columns.sheetLog['Petition Keeper']).toBeUndefined();
		});

		test('Buddy, Stack ID and Reported on shifts are optional and found when there', () => {
			const at = makeWorkbook()['Shifts'][0].length;
			let wb = withExtraColumn(makeWorkbook(), 'Shifts', 'Buddy', at);
			wb = withExtraColumn(wb, 'Shifts', 'Stack ID', at + 1);
			const result = locate(wb);
			if (!result.ok) throw new Error('locate');
			expect(result.columns.shifts['Buddy']).toBe(at);
			expect(result.columns.shifts['Stack ID']).toBe(at + 1);
			expect(result.columns.sheetLog['Reported on shifts']).toBe(12);
			const without = locate(withoutColumns(makeWorkbook(), 'Sheet log', ['Reported on shifts']));
			if (!without.ok) throw new Error('locate');
			expect(without.columns.sheetLog['Reported on shifts']).toBeUndefined();
		});

		test('a still-required header (Date) missing fails as before', () => {
			expect(locate(withoutColumns(makeWorkbook(), 'Shifts', ['Date']))).toEqual({
				ok: false,
				missingHeader: { tab: 'Shifts', header: 'Date' }
			});
		});
	});
});
