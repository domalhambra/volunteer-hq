import { describe, expect, test } from 'vitest';
import { canonicalTabs, headerNames, HEADER_ALIASES, locate, NOT_READ, TABS } from '../../src/lib/workbook/shape';
import {
	makeWorkbook,
	withColumnsSwapped,
	withExtraColumn,
	withoutColumns,
	withoutTab,
	withPlaces,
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
		expect([...NOT_READ].sort()).toEqual(['Calendar', 'Calendar data', 'Developer Decoded', 'Form slots', 'Home', 'How to use', 'Needs Attention', 'Petition sheets']);
		expect(Object.values(TABS).map((t) => t.name)).not.toContain('Petition sheets');
		expect(locate(withoutTab(makeWorkbook(), 'Petition sheets')).ok).toBe(true);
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

		test('since the changeover cleanup (D9-36), HEADER_ALIASES holds none of the old D9-36 aliases', () => {
			expect(HEADER_ALIASES).toEqual({
				'Sheet log': {
					'Blank sheets needed': ['Sheets'],
					'Blank sheets handoff date': ['Drop-off/pickup scheduled']
				},
				Places: { 'Info is in Order': ['Ready for Shifts', 'Send volunteers'] }
			});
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
				if (to === 'Drop-off/pickup scheduled') {
					expect(headerNames(tab, to)).toEqual(['Drop-off/pickup scheduled', 'Blank sheets handoff date']);
				} else {
					expect(headerNames(tab, to)).toEqual([to]);
				}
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
	});

	describe('header-row spill errors (PL-6 and SL-6)', () => {
		const SPILL_REF = '#REF! Array result was not expanded because it would overwrite data in K2.';

		test('Places Hours with #REF! keeps locate ok, omits Hours, and records the spill error', () => {
			const wb = withRenamedHeader(withPlaces(), 'Places', 'Hours', SPILL_REF);
			const result = locate(wb);
			expect(result.ok).toBe(true);
			if (!result.ok) return;
			expect(result.columns.places?.['Hours']).toBeUndefined();
			expect(result.spillErrors).toEqual([{ tab: 'Places', row: 1, column: 'Hours' }]);
		});

		test('Places Hours and an unread header both #REF! records Hours and the unread column letter', () => {
			let wb = withRenamedHeader(withPlaces(), 'Places', 'Hours', SPILL_REF);
			wb = withRenamedHeader(wb, 'Places', 'Signatures collected', '#REF!');
			const result = locate(wb);
			expect(result.ok).toBe(true);
			if (!result.ok) return;
			expect(result.columns.places?.['Hours']).toBeUndefined();
			expect(result.spillErrors).toEqual([
				{ tab: 'Places', row: 1, column: 'Hours' },
				{ tab: 'Places', row: 1, column: 'Column M' }
			]);
		});

		test('Places non-spill required header with #REF! still stops locate as missingHeader', () => {
			const wb = withRenamedHeader(withPlaces(), 'Places', 'Name', '#REF!');
			expect(locate(wb)).toEqual({
				ok: false,
				missingHeader: { tab: 'Places', header: 'Name' }
			});
		});

		test('Sheet log Status and Reported on shifts with #REF! records both spill errors', () => {
			let wb = withRenamedHeader(makeWorkbook(), 'Sheet log', 'Status', SPILL_REF);
			wb = withRenamedHeader(wb, 'Sheet log', 'Reported on shifts', '#REF!');
			const result = locate(wb);
			expect(result.ok).toBe(true);
			if (!result.ok) return;
			expect(result.columns.sheetLog['Status']).toBeUndefined();
			expect(result.columns.sheetLog['Reported on shifts']).toBeUndefined();
			expect(result.spillErrors).toEqual([
				{ tab: 'Sheet log', row: 1, column: 'Status' },
				{ tab: 'Sheet log', row: 1, column: 'Reported on shifts' }
			]);
		});

		test('Sheet log without Reported on shifts and with Status #REF! records only Status', () => {
			const wb = withRenamedHeader(
				withoutColumns(makeWorkbook(), 'Sheet log', ['Reported on shifts']),
				'Sheet log',
				'Status',
				'#REF!'
			);
			const result = locate(wb);
			expect(result.ok).toBe(true);
			if (!result.ok) return;
			expect(result.spillErrors).toEqual([{ tab: 'Sheet log', row: 1, column: 'Status' }]);
		});

		test('Sheet log with only Reported on shifts #REF! records only Reported on shifts', () => {
			const wb = withRenamedHeader(makeWorkbook(), 'Sheet log', 'Reported on shifts', SPILL_REF);
			const result = locate(wb);
			expect(result.ok).toBe(true);
			if (!result.ok) return;
			expect(result.spillErrors).toEqual([{ tab: 'Sheet log', row: 1, column: 'Reported on shifts' }]);
		});
	});
});
