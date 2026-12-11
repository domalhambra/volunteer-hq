import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { beforeAll, describe, expect, test } from 'vitest';

/* Structure snapshot and drift compare, run in Node. */

type TabStructure = {
	name: string;
	index: number;
	hidden: boolean;
	headers: string[];
	formulas: Record<string, string>;
	validation: Record<string, string>;
};
type Structure = {
	tabs: TabStructure[];
	protections: { range: string; warningOnly: boolean }[];
	conditional: { tab: string; ranges: string; rule: string }[];
	named: Record<string, string>;
	formTitle: string;
	form: { title: string; type: string }[];
};
type DriftResult = { liveOnly: string[]; copyOnly: string[] };
type DriftApi = {
	DRIFT_IGNORE_TABS: string[];
	DRIFT_IGNORE_KEYS: string[];
	flattenStructure(s: Structure): Record<string, string>;
	compareStructure(live: Structure, copy: Structure, ignoreTabs: string[], ignoreKeys: string[]): DriftResult;
	driftReport(result: DriftResult): string;
};

function load(): DriftApi & vm.Context {
	const code = readFileSync('apps-script/audit-builder/Drift.js', 'utf8');
	const ctx = vm.createContext({ console: { log: () => {} } });
	vm.runInContext(code, ctx, { filename: 'Drift.js' });
	return ctx as DriftApi & vm.Context;
}

function baseStructure(): Structure {
	const peopleHeaders = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'Web app link'];
	return {
		tabs: [
			{
				name: 'People',
				index: 0,
				hidden: false,
				headers: peopleHeaders,
				formulas: { K2: '=HYPERLINK("x", "y")' },
				validation: { D: 'VALUE_IN_LIST:New,Active' }
			},
			{
				name: 'Shifts',
				index: 1,
				hidden: false,
				headers: ['Date', 'Start', 'End', 'Time', 'Location'],
				formulas: { D2: '=ARRAYFORMULA(B2:B&C2:C)' },
				validation: { E: 'VALUE_IN_RANGE:Places!A2:A' }
			},
			{
				name: 'Home',
				index: 2,
				hidden: false,
				headers: ['Summary'],
				formulas: { B4: '=SUM(C1:C10)' },
				validation: {}
			}
		],
		protections: [{ range: 'People!A1:Z1', warningOnly: true }],
		conditional: [
			{ tab: 'People', ranges: 'A2:Z', rule: 'CUSTOM_FORMULA:=A2="Done"' },
			{ tab: 'People', ranges: 'A2:Z', rule: 'CUSTOM_FORMULA:=B2=""' }
		],
		named: { Lists: 'Home data!A1:B10' },
		formTitle: 'Onboarding form',
		form: [
			{ title: 'Full Name', type: 'TEXT' },
			{ title: 'Email', type: 'TEXT' },
			{ title: 'Days', type: 'CHECKBOX' }
		]
	};
}

describe('audit builder Drift.js', () => {
	let drift: DriftApi;

	beforeAll(() => {
		drift = load();
	});

	test('identical structures give two empty lists', () => {
		const live = baseStructure();
		const copy = baseStructure();
		const res = drift.compareStructure(live, copy, drift.DRIFT_IGNORE_TABS, drift.DRIFT_IGNORE_KEYS);
		expect({ liveOnly: [...res.liveOnly], copyOnly: [...res.copyOnly] }).toEqual({
			liveOnly: [],
			copyOnly: []
		});
	});

	test('a header renamed on live puts header People!K1 in both lists', () => {
		const live = baseStructure();
		const copy = baseStructure();
		live.tabs[0].headers[10] = 'Scheduling link';
		const res = drift.compareStructure(live, copy, drift.DRIFT_IGNORE_TABS, drift.DRIFT_IGNORE_KEYS);
		expect([...res.liveOnly]).toEqual(['header People!K1']);
		expect([...res.copyOnly]).toEqual(['header People!K1']);
	});

	test('a tab added on live gives liveOnly of [tab Pickups]', () => {
		const live = baseStructure();
		const copy = baseStructure();
		live.tabs.push({
			name: 'Pickups',
			index: 3,
			hidden: false,
			headers: [],
			formulas: {},
			validation: {}
		});
		const res = drift.compareStructure(live, copy, drift.DRIFT_IGNORE_TABS, drift.DRIFT_IGNORE_KEYS);
		expect([...res.liveOnly]).toEqual(['tab Pickups']);
		expect([...res.copyOnly]).toEqual([]);
	});

	test('a validation rule only on the copy goes in copyOnly', () => {
		const live = baseStructure();
		const copy = baseStructure();
		copy.tabs[0].validation.E = 'VALUE_IN_LIST:Welcome,skip';
		const res = drift.compareStructure(live, copy, drift.DRIFT_IGNORE_TABS, drift.DRIFT_IGNORE_KEYS);
		expect([...res.liveOnly]).toEqual([]);
		expect([...res.copyOnly]).toEqual(['validation People!E']);
	});

	test('ignores Audit settings, Address check, and form title', () => {
		const live = baseStructure();
		const copy = baseStructure();
		copy.formTitle = 'Onboarding form (audit)';
		copy.tabs.push({
			name: 'Audit settings',
			index: 3,
			hidden: true,
			headers: ['Allowed recipient'],
			formulas: {},
			validation: {}
		});
		copy.tabs.push({
			name: 'Address check',
			index: 4,
			hidden: true,
			headers: ['Hash', 'Verdict'],
			formulas: { A2: '=A1' },
			validation: { B: 'TEXT' }
		});
		copy.protections.push({ range: 'Audit settings!A1:A10', warningOnly: false });
		copy.conditional.push({ tab: 'Address check', ranges: 'A2:B', rule: 'NOT_BLANK' });

		const res = drift.compareStructure(live, copy, drift.DRIFT_IGNORE_TABS, drift.DRIFT_IGNORE_KEYS);
		expect({ liveOnly: [...res.liveOnly], copyOnly: [...res.copyOnly] }).toEqual({
			liveOnly: [],
			copyOnly: []
		});
	});

	test('two conditional rules on one range produce two distinct keys', () => {
		const flat = drift.flattenStructure(baseStructure());
		expect(flat['conditional People#1 A2:Z']).toBe('CUSTOM_FORMULA:=A2="Done"');
		expect(flat['conditional People#2 A2:Z']).toBe('CUSTOM_FORMULA:=B2=""');
		expect(flat['protection People!A1:Z1']).toBe('warningOnly=true');
		expect(flat['formula Home!B4']).toBe('=SUM(C1:C10)');
		expect(flat['validation Shifts!E']).toBe('VALUE_IN_RANGE:Places!A2:A');
		expect(flat['named Lists']).toBe('Home data!A1:B10');
		expect(flat['form item 3']).toBe('CHECKBOX:Days');
	});

	test('driftReport never contains header text or formulas from the input', () => {
		const live = baseStructure();
		const copy = baseStructure();
		live.tabs[0].headers[10] = 'SecretHeaderText';
		live.tabs[2].formulas.B4 = '=SUM(SecretRange!A1:A9)';
		const res = drift.compareStructure(live, copy, drift.DRIFT_IGNORE_TABS, drift.DRIFT_IGNORE_KEYS);
		const report = drift.driftReport(res);
		expect(report).toContain('header People!K1');
		expect(report).toContain('formula Home!B4');
		expect(report).not.toContain('SecretHeaderText');
		expect(report).not.toContain('Web app link');
		expect(report).not.toContain('SecretRange');
		expect(report).not.toContain('=SUM');
	});
});
