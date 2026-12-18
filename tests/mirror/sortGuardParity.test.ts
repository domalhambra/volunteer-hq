/* eslint-disable @typescript-eslint/no-explicit-any */
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, test } from 'vitest';
import {
	detectPeopleSort,
	detectSheetLogSort,
	detectShiftsSort,
	type SheetLogIdentity,
	type ShiftIdentity
} from '../../src/lib/server/mirror/peopleSortGuard';

/* Shared parity suite: the app guard and both Apps Script guards must agree on every case. Made-up rows only. */

const WELCOME_CORE = readFileSync('apps-script/welcome/Core.js', 'utf8');
const EMAILS_CORE = readFileSync('apps-script/emails/Core.js', 'utf8');

function loadScripts(): any {
	const ctx = vm.createContext({ console: { log: () => {} } });
	vm.runInContext(WELCOME_CORE, ctx, { filename: 'WelcomeCore.js' });
	vm.runInContext(EMAILS_CORE, ctx, { filename: 'EmailsCore.js' });
	return ctx;
}

const scripts = loadScripts();

const PEOPLE_HEADER = ['ID', 'Name', 'Email', 'Phone', 'Web app link', 'Status'];
const SHIFTS_HEADER = ['ID', 'Date', 'Start', 'Location', 'Volunteer', 'Status', 'Stack ID', 'Emails sent'];
const SHEET_LOG_HEADER = ['ID', 'Circulator', 'Sheets', 'Drop-off/pickup scheduled', 'Who delivers', 'Handoff location', 'Delivered on'];

type PersonRow = {
	id: string | number;
	name: string;
	email: string;
	phone: string | number;
	link: string;
	status: string;
};

type ShiftRow = {
	id: string;
	date: string;
	start: string;
	location: string;
	volunteer: string;
	status: string;
	stackId?: string;
	sent?: string;
};

type SheetLogRow = {
	id: string | number;
	circ?: string;
	sheets: string | number;
	plan: string;
	who: string;
	to: string;
	delivered: string;
};

function toPeopleApp(rows: PersonRow[]) {
	return rows.map((r) => ({
		sheetId: String(r.id),
		sheetIdRaw: r.id,
		name: r.name,
		email: r.email,
		phone: String(r.phone ?? ''),
		phoneRaw: r.phone,
		webAppLink: r.link,
		status: r.status
	}));
}

function toPeopleGrid(rows: PersonRow[]) {
	return [PEOPLE_HEADER, ...rows.map((r) => [r.id, r.name, r.email, r.phone, r.link, r.status])];
}

function toShiftsApp(rows: ShiftRow[]): ShiftIdentity[] {
	return rows.map((r) => ({
		sheetId: r.id,
		date: r.date,
		time: r.start,
		location: r.location,
		volunteer: r.volunteer,
		status: r.status,
		stackId: r.stackId ?? '',
		emailsSent: r.sent ?? ''
	}));
}

function toShiftsGrid(rows: ShiftRow[]) {
	const values = [
		SHIFTS_HEADER,
		...rows.map((r) => [r.id, r.date, r.start, r.location, r.volunteer, r.status, r.stackId ?? '', r.sent ?? ''])
	];
	return { values, display: values };
}

function toSheetLogApp(rows: SheetLogRow[]): SheetLogIdentity[] {
	return rows.map((r) => ({
		sheetId: String(r.id),
		sheetIdRaw: r.id,
		circulator: r.circ ?? '',
		sheets: String(r.sheets ?? ''),
		sheetsRaw: r.sheets,
		planToDeliver: r.plan,
		deliveryInstructions: undefined,
		collectionScheduled: undefined,
		whoCollects: undefined,
		collectAt: undefined,
		collectedOn: undefined,
		notes: undefined,
		forShift: undefined,
		whoDelivers: r.who,
		handoffLocation: r.to,
		deliveredOn: r.delivered
	}));
}

function toSheetLogGrid(rows: SheetLogRow[]) {
	const values = [SHEET_LOG_HEADER, ...rows.map((r) => [r.id, r.circ ?? '', r.sheets, r.plan, r.who, r.to, r.delivered])];
	return { values, display: values };
}

function checkAllPeople(before: PersonRow[], after: PersonRow[]) {
	const app = detectPeopleSort(toPeopleApp(before), toPeopleApp(after));
	const emails = scripts.emailsCheckPeopleSort(
		scripts.emailsPeopleFingerprint(toPeopleGrid(before)),
		scripts.emailsPeopleFingerprint(toPeopleGrid(after))
	);
	const welcome = scripts.welcomeCheckPeopleSort(
		scripts.welcomePeopleFingerprint(toPeopleGrid(before)),
		scripts.welcomePeopleFingerprint(toPeopleGrid(after))
	);
	return { app: app.suspected, emails: emails.hold, welcome: welcome.hold };
}

function checkAllShifts(before: ShiftRow[], after: ShiftRow[]) {
	const app = detectShiftsSort(toShiftsApp(before), toShiftsApp(after));
	const emails = scripts.emailsCheckShiftsSort(
		scripts.emailsShiftsFingerprint(toShiftsGrid(before)),
		scripts.emailsShiftsFingerprint(toShiftsGrid(after))
	);
	const welcome = scripts.welcomeCheckShiftsSort(
		scripts.welcomeShiftsFingerprint(toShiftsGrid(before)),
		scripts.welcomeShiftsFingerprint(toShiftsGrid(after))
	);
	return { app: app.suspected, emails: emails.hold, welcome: welcome.hold };
}

function checkSheetLog(before: SheetLogRow[], after: SheetLogRow[]) {
	const app = detectSheetLogSort(toSheetLogApp(before), toSheetLogApp(after));
	const emails = scripts.emailsCheckSheetLogSort(
		scripts.emailsSheetLogFingerprint(toSheetLogGrid(before)),
		scripts.emailsSheetLogFingerprint(toSheetLogGrid(after))
	);
	return { app: app.suspected, emails: emails.hold };
}

const makePerson = (i: number, overrides: Partial<PersonRow> = {}): PersonRow => ({
	id: `p-${i}`,
	name: `Person ${i}`,
	email: `person${i}@example.com`,
	phone: `202-555-${String(100 + i).padStart(4, '0')}`,
	link: `https://example.com/v/${i}`,
	status: 'New',
	...overrides
});

const makeShift = (i: number, overrides: Partial<ShiftRow> = {}): ShiftRow => ({
	id: `s-${i}`,
	date: '2026-12-20',
	start: '10:00 AM',
	location: 'Park',
	volunteer: `Volunteer ${i}`,
	status: 'Confirmed with sheets',
	sent: '',
	...overrides
});

const makeSheetLog = (i: number, overrides: Partial<SheetLogRow> = {}): SheetLogRow => ({
	id: `sl-${i}`,
	circ: `Circulator ${i}`,
	sheets: String(4 + i),
	plan: `2026-12-${String(11 + i).padStart(2, '0')}`,
	who: `Runner ${i}`,
	to: `Place ${i}`,
	delivered: '',
	...overrides
});

const SHEET_COLLATOR = new Intl.Collator('en', { sensitivity: 'base' });

function sheetsSort<T extends string | number>(vals: readonly T[], desc = false): T[] {
	const blanks = vals.filter((v) => String(v ?? '').trim() === '');
	const nonBlanks = vals.filter((v) => String(v ?? '').trim() !== '');
	nonBlanks.sort((a, b) => {
		const aNum = typeof a === 'number';
		const bNum = typeof b === 'number';
		if (aNum && bNum) return a - b;
		if (aNum) return -1;
		if (bNum) return 1;
		return SHEET_COLLATOR.compare(String(a), String(b));
	});
	if (desc) nonBlanks.reverse();
	return [...nonBlanks, ...blanks];
}

function sortCol<T extends Record<string, any>>(rows: T[], key: keyof T, desc = false, from = 0, to = rows.length): T[] {
	const sorted = sheetsSort(rows.slice(from, to).map((r) => r[key]), desc);
	return rows.map((r, i) => (i >= from && i < to ? { ...r, [key]: sorted[i - from] } : r));
}

const tok = (s: string) => `https://vhq.example/v/${s}`;

function harnessPeople(names: string[]): PersonRow[] {
	return names.map((name, i) => ({
		id: `p${[4, 1, 6, 0, 3, 7, 2, 5][i % 8]}x`,
		name,
		status: ['Filled Out Onboard Form', 'Onboard Call Done, Send Welcome', 'Currently Uninterested', ''][i % 4],
		email: `${name.toLowerCase().replace(/[^a-z]/g, '') || `x${i}`}@example.org`,
		phone: `202-555-01${String(10 + [5, 2, 7, 0, 3, 6, 1, 4][i % 8])}`,
		link: tok(`t${[3, 6, 1, 4, 0, 7, 2, 5][i % 8]}`)
	}));
}

const HARNESS_PLAIN_PEOPLE = harnessPeople([
	'Morgan Lee',
	'Avery Alvarez',
	'Devon Diaz',
	'Blake Brooks',
	'Casey Chen',
	'Finley Flores',
	'Ellis Evans',
	'Harper Hill'
]);

const HARNESS_SHIFTS_BASE: ShiftRow[] = ['Ann Ames', 'Cal Cole', '', 'Bob Burr', 'Eve Egan', '', 'Dee Dunn', 'Fay Fox'].map(
	(volunteer, i) => ({
		id: `s${i}x`,
		date: `2026-12-${String(13 + Math.floor(i / 3)).padStart(2, '0')}`,
		start: ['9:00 AM', '10:00 AM', '1:00 PM'][i % 3],
		location: ['Made-up Market', 'Sample Library', 'Test Plaza'][i % 3],
		volunteer,
		status: volunteer ? 'Confirmed' : '',
		sent: volunteer ? 'Confirmation' : ''
	})
);

const HARNESS_SHEET_LOG_BASE: SheetLogRow[] = [12, 4, 8, 20, 6, 10].map((sheets, i) => ({
	id: `l${[2, 5, 0, 4, 1, 3][i]}x`,
	circ: ['Zed', 'Amy', 'Kim', 'Bo', 'Lu', 'Cy'][i],
	sheets,
	plan: `2026-12-${14 + [3, 0, 5, 1, 4, 2][i]}`,
	who: ['Runner Q', 'Runner A', 'Runner M', 'Runner C', 'Runner Z', 'Runner B'][i],
	to: ['Test Plaza', 'Made-up Market', 'Sample Library', 'Fourth Place', 'Fifth Place', 'Sixth Place'][i],
	delivered: ''
}));

const PEOPLE_CASES: { name: string; before: PersonRow[]; after: PersonRow[]; expectedHold: boolean }[] = [
	{
		name: '4-step People Status chain in one window: no hold',
		before: ['', 'Filled Out Onboard Form', 'Onboard Call Done, Send Welcome', 'Currently Uninterested', '', ''].map((status, i) =>
			makePerson(i, { status })
		),
		after: ['Filled Out Onboard Form', 'Onboard Call Done, Send Welcome', "Onboard Call Done, Don't Welcome", 'Filled Out Onboard Form', '', ''].map((status, i) =>
			makePerson(i, { status })
		),
		expectedHold: false
	},
	{
		name: 'People Email column sorted alone when half blank: hold',
		before: Array.from({ length: 20 }, (_, i) =>
			makePerson(i, { email: i % 2 ? '' : `v${String.fromCharCode(122 - i)}@example.com` })
		),
		after: (() => {
			const emails = Array.from({ length: 20 }, (_, i) => (i % 2 ? '' : `v${String.fromCharCode(122 - i)}@example.com`));
			const sorted = emails.filter(Boolean).sort().concat(emails.filter((e) => !e));
			return sorted.map((email, i) => makePerson(i, { email }));
		})(),
		expectedHold: true
	},
	{
		name: 'People Email column sorted alone when 1 in 5 blank: hold',
		before: Array.from({ length: 20 }, (_, i) =>
			makePerson(i, { email: i % 5 === 4 ? '' : `v${String.fromCharCode(122 - i)}@example.com` })
		),
		after: (() => {
			const emails = Array.from({ length: 20 }, (_, i) => (i % 5 === 4 ? '' : `v${String.fromCharCode(122 - i)}@example.com`));
			const sorted = emails.filter(Boolean).sort().concat(emails.filter((e) => !e));
			return sorted.map((email, i) => makePerson(i, { email }));
		})(),
		expectedHold: true
	},
	{
		name: 'real People Name sort: hold',
		before: ['Devon Diaz', 'Avery Alvarez', 'Blake Brooks', 'Casey Chen', 'Ellis Evans'].map((name, i) =>
			makePerson(i, { name })
		),
		after: ['Avery Alvarez', 'Blake Brooks', 'Casey Chen', 'Devon Diaz', 'Ellis Evans'].map((name, i) =>
			makePerson(i, { name })
		),
		expectedHold: true
	},
	{
		name: '4 non-blank values and 1 blank reshuffled on People: hold',
		before: ['Avery Alvarez', 'Blake Brooks', 'Casey Chen', 'Devon Diaz', ''].map((email, i) => makePerson(i, { email })),
		after: ['', 'Avery Alvarez', 'Blake Brooks', 'Casey Chen', 'Devon Diaz'].map((email, i) => makePerson(i, { email })),
		expectedHold: true
	},
	{
		name: '3 non-blank values and 1 blank reshuffled on People (below 4 non-blanks): no hold',
		before: ['Avery Alvarez', 'Blake Brooks', 'Casey Chen', ''].map((email, i) => makePerson(i, { email })),
		after: ['', 'Avery Alvarez', 'Blake Brooks', 'Casey Chen'].map((email, i) => makePerson(i, { email })),
		expectedHold: false
	},
	{
		name: '3 non-blanks sorted alone across 3 rows (below 4 non-blanks): no hold',
		before: ['Devon Diaz', 'Avery Alvarez', 'Blake Brooks', 'Ellis Evans'].map((name, i) => makePerson(i, { name })),
		after: ['Avery Alvarez', 'Blake Brooks', 'Devon Diaz', 'Ellis Evans'].map((name, i) => makePerson(i, { name })),
		expectedHold: false
	},
	{
		name: '6 rows with only 2 distinct Status values reshuffled (below 8 moved): no hold',
		before: ['Active', 'New', 'Active', 'New', 'Active', 'New'].map((status, i) => makePerson(i, { status })),
		after: ['Active', 'Active', 'Active', 'New', 'New', 'New'].map((status, i) => makePerson(i, { status })),
		expectedHold: false
	},
	{
		name: 'People Status 2-value column with 8 moved values: hold',
		before: ['New', 'New', 'New', 'New', 'Active', 'Active', 'Active', 'Active'].map((status, i) => makePerson(i, { status })),
		after: ['Active', 'Active', 'Active', 'Active', 'New', 'New', 'New', 'New'].map((status, i) => makePerson(i, { status })),
		expectedHold: true
	},
	{
		name: 'People Status 2-value column with 7 moved non-blank values and 1 blank: no hold',
		before: ['New', 'New', 'New', '', 'Active', 'Active', 'Active', 'Active'].map((status, i) => makePerson(i, { status })),
		after: ['Active', 'Active', 'Active', 'Active', 'New', 'New', 'New', ''].map((status, i) => makePerson(i, { status })),
		expectedHold: false
	},
	{
		name: 'People Status 2-value column 3-row block swap (6 moved values): no hold',
		before: ['Active', 'Active', 'Active', 'New', 'New', 'New'].map((status, i) => makePerson(i, { status })),
		after: ['New', 'New', 'New', 'Active', 'Active', 'Active'].map((status, i) => makePerson(i, { status })),
		expectedHold: false
	},
	{
		name: '4-row Name sort with only 2 distinct values: no hold',
		before: ['Bob', 'Ann', 'Bob', 'Ann', 'Cal', 'Dee'].map((name, i) => makePerson(i, { name })),
		after: ['Ann', 'Ann', 'Bob', 'Bob', 'Cal', 'Dee'].map((name, i) => makePerson(i, { name })),
		expectedHold: false
	},
	{
		name: 'Name A-Z plain (harness): hold',
		before: HARNESS_PLAIN_PEOPLE,
		after: sortCol(HARNESS_PLAIN_PEOPLE, 'name'),
		expectedHold: true
	},
	{
		name: 'Name Z-A plain (harness): hold',
		before: HARNESS_PLAIN_PEOPLE,
		after: sortCol(HARNESS_PLAIN_PEOPLE, 'name', true),
		expectedHold: true
	},
	{
		name: 'Name A-Z partial rows 2-6 when only 3 non-blanks move (harness gap): no hold',
		before: HARNESS_PLAIN_PEOPLE,
		after: sortCol(HARNESS_PLAIN_PEOPLE, 'name', false, 2, 6),
		expectedHold: false
	},
	{
		name: 'Name A-Z partial rows 2-7 when 4 non-blanks move: hold',
		before: HARNESS_PLAIN_PEOPLE,
		after: sortCol(HARNESS_PLAIN_PEOPLE, 'name', false, 2, 7),
		expectedHold: true
	},
	{
		name: 'Name A-Z mixed case (harness): hold',
		before: harnessPeople(['morgan lee', 'Avery Alvarez', 'devon diaz', 'Blake Brooks', 'casey chen', 'Finley Flores']),
		after: sortCol(harnessPeople(['morgan lee', 'Avery Alvarez', 'devon diaz', 'Blake Brooks', 'casey chen', 'Finley Flores']), 'name'),
		expectedHold: true
	},
	{
		name: 'Name A-Z 4-row mixed case: hold',
		before: harnessPeople(['morgan lee', 'devon diaz', 'Avery Alvarez', 'Blake Brooks']),
		after: sortCol(harnessPeople(['morgan lee', 'devon diaz', 'Avery Alvarez', 'Blake Brooks']), 'name'),
		expectedHold: true
	},
	{
		name: 'Name A-Z with accents Jose, Emile, Zoe (harness): hold',
		before: harnessPeople(['Morgan Lee', 'José Ruiz', 'Avery Alvarez', 'Émile Roy', 'Devon Diaz', 'Blake Brooks', 'Zoë Park', 'Casey Chen']),
		after: sortCol(harnessPeople(['Morgan Lee', 'José Ruiz', 'Avery Alvarez', 'Émile Roy', 'Devon Diaz', 'Blake Brooks', 'Zoë Park', 'Casey Chen']), 'name'),
		expectedHold: true
	},
	{
		name: 'Name A-Z 4-row accents Jose, Emile, Zoe: hold',
		before: harnessPeople(['Zoë Park', 'Morgan Lee', 'José Ruiz', 'Émile Roy']),
		after: sortCol(harnessPeople(['Zoë Park', 'Morgan Lee', 'José Ruiz', 'Émile Roy']), 'name'),
		expectedHold: true
	},
	{
		name: 'Name A-Z one accent among 8 (harness): hold',
		before: harnessPeople(['Morgan Lee', 'Avery Alvarez', 'Devon Diaz', 'Blake Brooks', 'Casey Chen', 'Finley Flores', 'Ellis Evans', 'Éva Kim']),
		after: sortCol(harnessPeople(['Morgan Lee', 'Avery Alvarez', 'Devon Diaz', 'Blake Brooks', 'Casey Chen', 'Finley Flores', 'Ellis Evans', 'Éva Kim']), 'name'),
		expectedHold: true
	},
	{
		name: 'Name A-Z 4-row leading-space name (harness): hold',
		before: harnessPeople(['Morgan Lee', ' Zed Young', 'Avery Alvarez', 'Devon Diaz', 'Blake Brooks']),
		after: harnessPeople(['Morgan Lee', ' Zed Young', 'Avery Alvarez', 'Devon Diaz', 'Blake Brooks']).map((r, i) => ({
			...r,
			name: [' Zed Young', 'Avery Alvarez', 'Blake Brooks', 'Devon Diaz', 'Morgan Lee'][i]
		})),
		expectedHold: true
	},
	{
		name: 'Name A-Z with blanks last (harness): hold',
		before: harnessPeople(['Morgan Lee', '', 'Avery Alvarez', '', 'Devon Diaz', 'Blake Brooks']),
		after: sortCol(harnessPeople(['Morgan Lee', '', 'Avery Alvarez', '', 'Devon Diaz', 'Blake Brooks']), 'name'),
		expectedHold: true
	},
	{
		name: 'Name Z-A with blanks last when only 3 non-blanks move (harness gap): no hold',
		before: harnessPeople(['Morgan Lee', '', 'Avery Alvarez', '', 'Devon Diaz', 'Blake Brooks']),
		after: sortCol(harnessPeople(['Morgan Lee', '', 'Avery Alvarez', '', 'Devon Diaz', 'Blake Brooks']), 'name', true),
		expectedHold: false
	},
	{
		name: 'Name Z-A with blanks last when 4 non-blanks move: hold',
		before: harnessPeople(['Avery Alvarez', '', 'Morgan Lee', '', 'Devon Diaz', 'Blake Brooks']),
		after: sortCol(harnessPeople(['Avery Alvarez', '', 'Morgan Lee', '', 'Devon Diaz', 'Blake Brooks']), 'name', true),
		expectedHold: true
	},
	{
		name: 'Email A-Z (harness): hold',
		before: HARNESS_PLAIN_PEOPLE,
		after: sortCol(HARNESS_PLAIN_PEOPLE, 'email'),
		expectedHold: true
	},
	{
		name: 'Email A-Z with underscore and digits (harness): hold',
		before: HARNESS_PLAIN_PEOPLE.map((p, i) => ({
			...p,
			email: ['a_b@example.com', 'a1@example.com', 'a.c@example.com', 'Zed@example.com', 'b2@example.com', 'a9@example.com', 'c@example.com', 'aa@example.com'][i]
		})),
		after: sortCol(
			HARNESS_PLAIN_PEOPLE.map((p, i) => ({
				...p,
				email: ['a_b@example.com', 'a1@example.com', 'a.c@example.com', 'Zed@example.com', 'b2@example.com', 'a9@example.com', 'c@example.com', 'aa@example.com'][i]
			})),
			'email'
		),
		expectedHold: true
	},
	{
		name: 'Web app link A-Z base64url mixed case tokens (harness): hold',
		before: HARNESS_PLAIN_PEOPLE.map((p, i) => ({
			...p,
			link: tok(['aB3x', 'Zq1-', 'abC_', 'Ab9z', 'q_Q1', 'QQ0a', 'mN-2', 'Mn7c'][i])
		})),
		after: sortCol(
			HARNESS_PLAIN_PEOPLE.map((p, i) => ({
				...p,
				link: tok(['aB3x', 'Zq1-', 'abC_', 'Ab9z', 'q_Q1', 'QQ0a', 'mN-2', 'Mn7c'][i])
			})),
			'link'
		),
		expectedHold: true
	},
	{
		name: 'Web app link A-Z 4-row base64url mixed case tokens: hold',
		before: HARNESS_PLAIN_PEOPLE.slice(0, 4).map((p, i) => ({
			...p,
			link: tok(['Zq1-', 'abC_', 'Ab9z', 'aB3x'][i])
		})),
		after: sortCol(
			HARNESS_PLAIN_PEOPLE.slice(0, 4).map((p, i) => ({
				...p,
				link: tok(['Zq1-', 'abC_', 'Ab9z', 'aB3x'][i])
			})),
			'link'
		),
		expectedHold: true
	},
	{
		name: 'Phone A-Z mixed formats (harness): hold',
		before: HARNESS_PLAIN_PEOPLE.map((p, i) => ({
			...p,
			phone: ['(202) 555-0199', '202-555-0101', '202.555.0150', '(202) 555-0105', '2025550177', '202-555-0123', '+1 202 555 0111', '202 555 0188'][i]
		})),
		after: sortCol(
			HARNESS_PLAIN_PEOPLE.map((p, i) => ({
				...p,
				phone: ['(202) 555-0199', '202-555-0101', '202.555.0150', '(202) 555-0105', '2025550177', '202-555-0123', '+1 202 555 0111', '202 555 0188'][i]
			})),
			'phone'
		),
		expectedHold: true
	},
	{
		name: 'Phone A-Z 4-row mixed formats: hold',
		before: HARNESS_PLAIN_PEOPLE.slice(0, 4).map((p, i) => ({
			...p,
			phone: ['(202) 555-0199', '202-555-0101', '202.555.0150', '(202) 555-0105'][i]
		})),
		after: sortCol(
			HARNESS_PLAIN_PEOPLE.slice(0, 4).map((p, i) => ({
				...p,
				phone: ['(202) 555-0199', '202-555-0101', '202.555.0150', '(202) 555-0105'][i]
			})),
			'phone'
		),
		expectedHold: true
	},
	{
		name: 'Phone A-Z stored as numbers (harness): hold',
		before: HARNESS_PLAIN_PEOPLE.map((p, i) => ({
			...p,
			phone: [2025550199, 2025550101, 2025550150, 2025550105, 2025550177, 2025550123, 2025550111, 2025550188][i]
		})),
		after: sortCol(
			HARNESS_PLAIN_PEOPLE.map((p, i) => ({
				...p,
				phone: [2025550199, 2025550101, 2025550150, 2025550105, 2025550177, 2025550123, 2025550111, 2025550188][i]
			})),
			'phone'
		),
		expectedHold: true
	},
	{
		name: 'Phone A-Z 4-row stored as numbers: hold',
		before: HARNESS_PLAIN_PEOPLE.slice(0, 4).map((p, i) => ({
			...p,
			phone: [2025550199, 2025550150, 2025550101, 2025550105][i]
		})),
		after: sortCol(
			HARNESS_PLAIN_PEOPLE.slice(0, 4).map((p, i) => ({
				...p,
				phone: [2025550199, 2025550150, 2025550101, 2025550105][i]
			})),
			'phone'
		),
		expectedHold: true
	},
	{
		name: 'Block A:C incl ID sorted by Name, Email/Phone/Link left (harness 8-row): hold',
		before: HARNESS_PLAIN_PEOPLE,
		after: (() => {
			const order = HARNESS_PLAIN_PEOPLE.map((_, i) => i).sort((a, b) =>
				SHEET_COLLATOR.compare(HARNESS_PLAIN_PEOPLE[a].name, HARNESS_PLAIN_PEOPLE[b].name)
			);
			return HARNESS_PLAIN_PEOPLE.map((p, i) => ({
				...p,
				id: HARNESS_PLAIN_PEOPLE[order[i]].id,
				name: HARNESS_PLAIN_PEOPLE[order[i]].name,
				status: HARNESS_PLAIN_PEOPLE[order[i]].status
			}));
		})(),
		expectedHold: true
	},
	{
		name: 'Block A:C incl ID 4-row sorted by Name, Email/Phone/Link left: hold',
		before: [HARNESS_PLAIN_PEOPLE[0], HARNESS_PLAIN_PEOPLE[2], HARNESS_PLAIN_PEOPLE[1], HARNESS_PLAIN_PEOPLE[3]],
		after: (() => {
			const sub = [HARNESS_PLAIN_PEOPLE[0], HARNESS_PLAIN_PEOPLE[2], HARNESS_PLAIN_PEOPLE[1], HARNESS_PLAIN_PEOPLE[3]];
			const order = sub.map((_, i) => i).sort((a, b) => SHEET_COLLATOR.compare(sub[a].name, sub[b].name));
			return sub.map((p, i) => ({
				...p,
				id: sub[order[i]].id,
				name: sub[order[i]].name,
				status: sub[order[i]].status
			}));
		})(),
		expectedHold: true
	},
	{
		name: 'ID column alone sorted (harness 8-row): hold',
		before: HARNESS_PLAIN_PEOPLE,
		after: (() => {
			const ids = sheetsSort(HARNESS_PLAIN_PEOPLE.map((q) => q.id));
			return HARNESS_PLAIN_PEOPLE.map((p, i) => ({ ...p, id: ids[i] }));
		})(),
		expectedHold: true
	},
	{
		name: 'ID column alone 4-row sorted: hold',
		before: [HARNESS_PLAIN_PEOPLE[0], HARNESS_PLAIN_PEOPLE[2], HARNESS_PLAIN_PEOPLE[1], HARNESS_PLAIN_PEOPLE[3]],
		after: (() => {
			const sub = [HARNESS_PLAIN_PEOPLE[0], HARNESS_PLAIN_PEOPLE[2], HARNESS_PLAIN_PEOPLE[1], HARNESS_PLAIN_PEOPLE[3]];
			const ids = sheetsSort(sub.map((q) => q.id));
			return sub.map((p, i) => ({ ...p, id: ids[i] }));
		})(),
		expectedHold: true
	},
	{
		name: 'numeric IDs 1, 2, 10, 20 sorted alone without Object.keys bug: hold',
		before: [10, 20, 2, 1].map((id, i) => makePerson(i, { id, name: ['Devon', 'Blake', 'Morgan', 'Avery'][i] })),
		after: [1, 2, 10, 20].map((id, i) => makePerson(i, { id, name: ['Devon', 'Blake', 'Morgan', 'Avery'][i] })),
		expectedHold: true
	},
	{
		name: 'text-number IDs "10", "20", "2", "1" sorted as text ("1", "10", "2", "20"): hold',
		before: ['2', '1', '20', '10'].map((id, i) => makePerson(i, { id, name: ['Devon', 'Blake', 'Morgan', 'Avery'][i] })),
		after: ['1', '10', '2', '20'].map((id, i) => makePerson(i, { id, name: ['Devon', 'Blake', 'Morgan', 'Avery'][i] })),
		expectedHold: true
	},
	{
		name: 'text-number IDs "10", "20", "2", "1" in numeric order ("1", "2", "10", "20") is not Sheets text sort: no hold',
		before: ['2', '1', '20', '10'].map((id, i) => makePerson(i, { id, name: ['Devon', 'Blake', 'Morgan', 'Avery'][i] })),
		after: ['1', '2', '10', '20'].map((id, i) => makePerson(i, { id, name: ['Devon', 'Blake', 'Morgan', 'Avery'][i] })),
		expectedHold: false
	},
	{
		name: 'Web app link 4-row punctuation order (underscore before hyphen, collator): hold',
		before: ['m-cc', 'q1zz', 'a-bb', 'a_bb'].map((t, i) => makePerson(i, { link: tok(t) })),
		after: ['a_bb', 'a-bb', 'm-cc', 'q1zz'].map((t, i) => makePerson(i, { link: tok(t) })),
		expectedHold: true
	},
	{
		name: 'Web app link 4-row punctuation order descending: hold',
		before: ['m-cc', 'a_bb', 'q1zz', 'a-bb'].map((t, i) => makePerson(i, { link: tok(t) })),
		after: ['q1zz', 'm-cc', 'a-bb', 'a_bb'].map((t, i) => makePerson(i, { link: tok(t) })),
		expectedHold: true
	},
	{
		name: 'Name 4-row punctuation order (underscore before hyphen, collator): hold',
		before: ['m-cc', 'q1zz', 'a-bb', 'a_bb'].map((name, i) => makePerson(i, { name })),
		after: ['a_bb', 'a-bb', 'm-cc', 'q1zz'].map((name, i) => makePerson(i, { name })),
		expectedHold: true
	},
	{
		name: 'Name 4-row with accent-tied pair and punctuation (Jose/José, a_b/a-b): hold',
		before: ['Jose', 'José', 'a-b', 'a_b'].map((name, i) => makePerson(i, { name })),
		after: ['a_b', 'a-b', 'José', 'Jose'].map((name, i) => makePerson(i, { name })),
		expectedHold: true
	},
	{
		name: 'Phone 4-row numbers stored as text sorted as text (12, 30, 4, 9): hold',
		before: ['30', '4', '9', '12'].map((phone, i) => makePerson(i, { phone })),
		after: ['12', '30', '4', '9'].map((phone, i) => makePerson(i, { phone })),
		expectedHold: true
	},
	{
		name: 'Phone 4-row numbers stored as text in numeric order (4, 9, 12, 30) is not Sheets text sort: no hold',
		before: ['30', '4', '9', '12'].map((phone, i) => makePerson(i, { phone })),
		after: ['4', '9', '12', '30'].map((phone, i) => makePerson(i, { phone })),
		expectedHold: false
	},
	{
		name: 'Phone 4-row actual numbers sorted numerically (4, 9, 12, 30): hold',
		before: [30, 4, 9, 12].map((phone, i) => makePerson(i, { phone })),
		after: [4, 9, 12, 30].map((phone, i) => makePerson(i, { phone })),
		expectedHold: true
	},
	{
		name: 'Block B:C without ID sorted by Name (harness): hold',
		before: HARNESS_PLAIN_PEOPLE,
		after: (() => {
			const order = HARNESS_PLAIN_PEOPLE.map((_, i) => i).sort((a, b) =>
				SHEET_COLLATOR.compare(HARNESS_PLAIN_PEOPLE[a].name, HARNESS_PLAIN_PEOPLE[b].name)
			);
			return HARNESS_PLAIN_PEOPLE.map((p, i) => ({
				...p,
				name: HARNESS_PLAIN_PEOPLE[order[i]].name,
				status: HARNESS_PLAIN_PEOPLE[order[i]].status
			}));
		})(),
		expectedHold: true
	},
	{
		name: 'Name A-Z with filter on visible rows [0,2,4,6,7] (harness): hold',
		before: HARNESS_PLAIN_PEOPLE,
		after: (() => {
			const vis = [0, 2, 4, 6, 7];
			const visSorted = sheetsSort(vis.map((i) => HARNESS_PLAIN_PEOPLE[i].name));
			return HARNESS_PLAIN_PEOPLE.map((p, i) => (vis.includes(i) ? { ...p, name: visSorted[vis.indexOf(i)] } : p));
		})(),
		expectedHold: true
	},
	{
		name: '4-row non-sorted Name swap with untouched sequential IDs and untouched sorted Email: no hold',
		before: [
			makePerson(0, { id: 'p-1', name: 'Devon', email: 'a@example.com' }),
			makePerson(1, { id: 'p-2', name: 'Avery', email: 'b@example.com' }),
			makePerson(2, { id: 'p-3', name: 'Ellis', email: 'c@example.com' }),
			makePerson(3, { id: 'p-4', name: 'Blake', email: 'd@example.com' })
		],
		after: [
			makePerson(0, { id: 'p-1', name: 'Avery', email: 'a@example.com' }),
			makePerson(1, { id: 'p-2', name: 'Ellis', email: 'b@example.com' }),
			makePerson(2, { id: 'p-3', name: 'Devon', email: 'c@example.com' }),
			makePerson(3, { id: 'p-4', name: 'Blake', email: 'd@example.com' })
		],
		expectedHold: false
	},
	{
		name: '4-row Status reshuffle where ID rotated randomly while untouched Name stayed sorted: no hold',
		before: [
			makePerson(0, { id: 'p-2', name: 'Avery', email: 'e0@example.com' }),
			makePerson(1, { id: 'p-4', name: 'Blake', email: 'e1@example.com' }),
			makePerson(2, { id: 'p-1', name: 'Casey', email: 'e2@example.com' }),
			makePerson(3, { id: 'p-3', name: 'Devon', email: 'e3@example.com' })
		],
		after: [
			makePerson(0, { id: 'p-3', name: 'Avery', email: 'e0@example.com' }),
			makePerson(1, { id: 'p-1', name: 'Blake', email: 'e1@example.com' }),
			makePerson(2, { id: 'p-4', name: 'Casey', email: 'e2@example.com' }),
			makePerson(3, { id: 'p-2', name: 'Devon', email: 'e3@example.com' })
		],
		expectedHold: false
	},
	{
		name: 'People Name sorted alone with blank Names mixed in: hold',
		before: ['Blake Brooks', '', 'Avery Alvarez', '', 'Casey Chen', '', 'Devon Diaz', ''].map((name, i) =>
			makePerson(i, { name })
		),
		after: ['Avery Alvarez', 'Blake Brooks', 'Casey Chen', 'Devon Diaz', '', '', '', ''].map((name, i) =>
			makePerson(i, { name })
		),
		expectedHold: true
	},
	{
		name: '2 non-blank values and 2 blanks reshuffled on People: no hold',
		before: ['a@example.com', 'b@example.com', '', ''].map((email, i) => makePerson(i, { email })),
		after: ['', '', 'a@example.com', 'b@example.com'].map((email, i) => makePerson(i, { email })),
		expectedHold: false
	},
	{
		name: 'two separate 2-person Name swaps on People: no hold',
		before: ['Avery Alvarez', 'Blake Brooks', 'Casey Chen', 'Devon Diaz', 'Ellis Evans'].map((name, i) =>
			makePerson(i, { name })
		),
		after: ['Blake Brooks', 'Avery Alvarez', 'Devon Diaz', 'Casey Chen', 'Ellis Evans'].map((name, i) =>
			makePerson(i, { name })
		),
		expectedHold: false
	},
	{
		name: 'three Status values moved to blank rows on People: no hold',
		before: ['New', 'Active', 'New', '', '', ''].map((status, i) => makePerson(i, { status })),
		after: ['', '', '', 'New', 'Active', 'New'].map((status, i) => makePerson(i, { status })),
		expectedHold: false
	},
	{
		name: 'one move plus one swap on People Status: no hold',
		before: ['New', 'Paused', 'Active', '', 'New'].map((status, i) => makePerson(i, { status })),
		after: ['', 'Active', 'Paused', 'New', 'New'].map((status, i) => makePerson(i, { status })),
		expectedHold: false
	}
];

const SHIFTS_CASES: { name: string; before: ShiftRow[]; after: ShiftRow[]; expectedHold: boolean }[] = [
	{
		name: '4 rows each moving one Status step in one window: no hold',
		before: [
			makeShift(0, { volunteer: '', status: '' }),
			makeShift(1, { volunteer: 'Ann', status: 'Tentative' }),
			makeShift(2, { volunteer: 'Bob', status: 'Confirmed, sheets scheduled' }),
			makeShift(3, { volunteer: 'Cal', status: 'Confirmed with sheets' }),
			makeShift(4, { volunteer: 'Dee', status: 'Confirmed with sheets' }),
			makeShift(5, { volunteer: 'Eve', status: 'Tentative' })
		],
		after: [
			makeShift(0, { volunteer: 'Fay', status: 'Tentative' }),
			makeShift(1, { volunteer: 'Ann', status: 'Confirmed, sheets scheduled' }),
			makeShift(2, { volunteer: 'Bob', status: 'Confirmed with sheets' }),
			makeShift(3, { volunteer: 'Cal', status: 'Went' }),
			makeShift(4, { volunteer: 'Dee', status: 'Confirmed with sheets' }),
			makeShift(5, { volunteer: 'Eve', status: 'Tentative' })
		],
		expectedHold: false
	},
	{
		name: 'script confirm moves on 4 Tentative rows: no hold',
		before: Array.from({ length: 5 }, (_, i) =>
			makeShift(i, { status: i < 4 ? 'Tentative' : 'Confirmed, sheets scheduled' })
		),
		after: Array.from({ length: 5 }, (_, i) =>
			makeShift(i, { status: 'Confirmed, sheets scheduled' })
		),
		expectedHold: false
	},
	{
		name: 'Shifts Volunteer column sorted alone with alternating blanks: hold',
		before: (() => {
			const names = ['Ann', 'Bob', 'Cal', 'Dee', 'Eve', 'Fay', 'Gus', 'Hal', 'Ivy', 'Jo'];
			const vols: string[] = [];
			for (const n of names) vols.push(n, '');
			return vols.map((v, i) => makeShift(i, { volunteer: v, status: v ? 'Confirmed with sheets' : '', sent: v ? 'Confirmation' : '' }));
		})(),
		after: (() => {
			const names = ['Ann', 'Bob', 'Cal', 'Dee', 'Eve', 'Fay', 'Gus', 'Hal', 'Ivy', 'Jo'];
			const vols: string[] = [];
			for (const n of names) vols.push(n, '');
			const sortedVols = [...names].sort().concat(Array(10).fill(''));
			return vols.map((origV, i) =>
				makeShift(i, {
					volunteer: sortedVols[i],
					status: origV ? 'Confirmed with sheets' : '',
					sent: origV ? 'Confirmation' : ''
				})
			);
		})(),
		expectedHold: true
	},
	{
		name: 'real Shifts Volunteer sort (all rows filled, reversed): hold',
		before: ['Ann', 'Bob', 'Cal', 'Dee', 'Eve', 'Fay', 'Gus', 'Hal', 'Ivy', 'Jo'].map((v, i) =>
			makeShift(i, { volunteer: v, sent: 'Confirmation' })
		),
		after: ['Ann', 'Bob', 'Cal', 'Dee', 'Eve', 'Fay', 'Gus', 'Hal', 'Ivy', 'Jo']
			.slice()
			.reverse()
			.map((v, i) => makeShift(i, { volunteer: v, sent: 'Confirmation' })),
		expectedHold: true
	},
	{
		name: 'Shifts Volunteer sorted descending with blanks first: hold',
		before: ['Ann', '', 'Bob', '', 'Cal', '', 'Dee', ''].map((volunteer, i) => makeShift(i, { volunteer })),
		after: ['', '', '', '', 'Dee', 'Cal', 'Bob', 'Ann'].map((volunteer, i) => makeShift(i, { volunteer })),
		expectedHold: true
	},
	{
		name: 'Shifts Volunteer A-Z (harness): hold',
		before: HARNESS_SHIFTS_BASE,
		after: sortCol(HARNESS_SHIFTS_BASE, 'volunteer'),
		expectedHold: true
	},
	{
		name: 'Shifts Volunteer Z-A blanks last (harness): hold',
		before: HARNESS_SHIFTS_BASE,
		after: sortCol(HARNESS_SHIFTS_BASE, 'volunteer', true),
		expectedHold: true
	},
	{
		name: 'Shifts Volunteer A-Z with one accent Angel Vega (harness): hold',
		before: HARNESS_SHIFTS_BASE.map((s, i) => (i === 7 ? { ...s, volunteer: 'Ángel Vega' } : s)),
		after: sortCol(
			HARNESS_SHIFTS_BASE.map((s, i) => (i === 7 ? { ...s, volunteer: 'Ángel Vega' } : s)),
			'volunteer'
		),
		expectedHold: true
	},
	{
		name: 'Shifts Volunteer A-Z 4-row with Angel Vega: hold',
		before: ['Dee Dunn', 'Cal Cole', 'Ángel Vega', 'Bob Burr'].map((volunteer, i) => makeShift(i, { volunteer })),
		after: ['Ángel Vega', 'Bob Burr', 'Cal Cole', 'Dee Dunn'].map((volunteer, i) => makeShift(i, { volunteer })),
		expectedHold: true
	},
	{
		name: 'Shifts Start A-Z with display 9:00 AM / 10:00 AM / 1:00 PM (harness): hold',
		before: HARNESS_SHIFTS_BASE,
		after: sortCol(HARNESS_SHIFTS_BASE, 'start'),
		expectedHold: true
	},
	{
		name: 'Shifts Date as text M/D/YYYY text sort (harness): hold',
		before: HARNESS_SHIFTS_BASE.map((s, i) => ({
			...s,
			date: ['12/9/2026', '12/10/2026', '12/11/2026', '12/9/2026', '12/12/2026', '12/13/2026', '12/20/2026', '12/3/2026'][i]
		})),
		after: sortCol(
			HARNESS_SHIFTS_BASE.map((s, i) => ({
				...s,
				date: ['12/9/2026', '12/10/2026', '12/11/2026', '12/9/2026', '12/12/2026', '12/13/2026', '12/20/2026', '12/3/2026'][i]
			})),
			'date'
		),
		expectedHold: true
	},
	{
		name: 'Shifts Date 4-row text M/D/YYYY text sort: hold',
		before: ['12/9/2026', '12/10/2026', '12/11/2026', '12/3/2026'].map((date, i) => makeShift(i, { date })),
		after: ['12/10/2026', '12/11/2026', '12/3/2026', '12/9/2026'].map((date, i) => makeShift(i, { date })),
		expectedHold: true
	},
	{
		name: 'Shifts Location A-Z (harness): hold',
		before: HARNESS_SHIFTS_BASE,
		after: sortCol(HARNESS_SHIFTS_BASE, 'location'),
		expectedHold: true
	},
	{
		name: 'block of 3 names cut to 3 open rows of another day, order kept (harness): no hold',
		before: ['Ann Ames', 'Cal Cole', 'Bob Burr', '', '', ''].map((volunteer, i) => makeShift(i, { volunteer })),
		after: ['', '', '', 'Ann Ames', 'Cal Cole', 'Bob Burr'].map((volunteer, i) => makeShift(i, { volunteer })),
		expectedHold: false
	},
	{
		name: 'swapping two 3-row blocks Location with untouched sorted Date (harness): no hold',
		before: [0, 1, 2, 3, 4, 5].map((i) =>
			makeShift(i, { date: `2026-12-${11 + i}`, location: i < 3 ? 'Place A' : 'Place B' })
		),
		after: [0, 1, 2, 3, 4, 5].map((i) =>
			makeShift(i, { date: `2026-12-${11 + i}`, location: i < 3 ? 'Place B' : 'Place A' })
		),
		expectedHold: false
	},
	{
		name: 'swapping two 3-row blocks Date: no hold',
		before: [0, 1, 2, 3, 4, 5].map((i) => makeShift(i, { date: i < 3 ? '2026-12-12' : '2026-12-13' })),
		after: [0, 1, 2, 3, 4, 5].map((i) => makeShift(i, { date: i < 3 ? '2026-12-13' : '2026-12-12' })),
		expectedHold: false
	},
	{
		name: 'two separate 2-person Volunteer swaps: no hold',
		before: ['Ann', 'Bob', 'Cal', 'Dee', 'Eve'].map((volunteer, i) => makeShift(i, { volunteer })),
		after: ['Bob', 'Ann', 'Dee', 'Cal', 'Eve'].map((volunteer, i) => makeShift(i, { volunteer })),
		expectedHold: false
	},
	{
		name: 'three volunteers moved to open rows: no hold',
		before: ['Ann', 'Cal', 'Bob', '', '', ''].map((volunteer, i) => makeShift(i, { volunteer })),
		after: ['', '', '', 'Ann', 'Cal', 'Bob'].map((volunteer, i) => makeShift(i, { volunteer })),
		expectedHold: false
	},
	{
		name: 'one move plus one swap on Volunteer: no hold',
		before: ['Ann', 'Cal', 'Bob', '', 'Dee'].map((volunteer, i) => makeShift(i, { volunteer })),
		after: ['', 'Bob', 'Cal', 'Ann', 'Dee'].map((volunteer, i) => makeShift(i, { volunteer })),
		expectedHold: false
	},
	{
		name: 'two separate 2-row Status swaps on Shifts: no hold',
		before: ['Tentative', 'Went', 'Tentative', 'Went', 'Confirmed with sheets'].map((status, i) =>
			makeShift(i, { status })
		),
		after: ['Went', 'Tentative', 'Went', 'Tentative', 'Confirmed with sheets'].map((status, i) =>
			makeShift(i, { status })
		),
		expectedHold: false
	},
	{
		name: 'three Status values moved to open rows on Shifts: no hold',
		before: ['Tentative', 'Confirmed with sheets', 'Tentative', '', '', ''].map((status, i) =>
			makeShift(i, { status })
		),
		after: ['', '', '', 'Tentative', 'Confirmed with sheets', 'Tentative'].map((status, i) =>
			makeShift(i, { status })
		),
		expectedHold: false
	},
	{
		name: 'one move plus one swap on Shifts Status: no hold',
		before: ['Tentative', 'Went', 'Confirmed with sheets', '', 'Tentative'].map((status, i) =>
			makeShift(i, { status })
		),
		after: ['', 'Confirmed with sheets', 'Went', 'Tentative', 'Tentative'].map((status, i) =>
			makeShift(i, { status })
		),
		expectedHold: false
	},
	{
		name: 'Shifts Stack ID sorted alone: hold',
		before: ['S-4', 'S-3', 'S-2', 'S-1'].map((stackId, i) => makeShift(i, { stackId })),
		after: ['S-1', 'S-2', 'S-3', 'S-4'].map((stackId, i) => makeShift(i, { stackId })),
		expectedHold: true
	},
	{
		name: 'Shifts Volunteer 4-row punctuation order (underscore before hyphen): hold',
		before: ['m-cc', 'q1zz', 'a-bb', 'a_bb'].map((volunteer, i) => makeShift(i, { volunteer })),
		after: ['a_bb', 'a-bb', 'm-cc', 'q1zz'].map((volunteer, i) => makeShift(i, { volunteer })),
		expectedHold: true
	},
	{
		name: 'Shifts Stack ID 4-row numbers stored as text sorted as text (12, 30, 4, 9): hold',
		before: ['30', '4', '9', '12'].map((stackId, i) => makeShift(i, { stackId })),
		after: ['12', '30', '4', '9'].map((stackId, i) => makeShift(i, { stackId })),
		expectedHold: true
	},
	{
		name: 'Shifts Location 2-value column sorted A-Z with 8 moved values: hold',
		before: ['Place B', 'Place B', 'Place B', 'Place B', 'Place A', 'Place A', 'Place A', 'Place A'].map((location, i) =>
			makeShift(i, { location })
		),
		after: ['Place A', 'Place A', 'Place A', 'Place A', 'Place B', 'Place B', 'Place B', 'Place B'].map((location, i) =>
			makeShift(i, { location })
		),
		expectedHold: true
	},
	{
		name: 'Shifts Start 2-value column sorted with 7 moved non-blank values and 1 blank: no hold',
		before: ['1:00 PM', '1:00 PM', '1:00 PM', '', '9:00 AM', '9:00 AM', '9:00 AM', '9:00 AM'].map((start, i) =>
			makeShift(i, { start })
		),
		after: ['9:00 AM', '9:00 AM', '9:00 AM', '9:00 AM', '1:00 PM', '1:00 PM', '1:00 PM', ''].map((start, i) =>
			makeShift(i, { start })
		),
		expectedHold: false
	},
	{
		name: 'Shifts Location 2-value column 2-row block swap (4 moved values): no hold',
		before: ['Place A', 'Place A', 'Place B', 'Place B', 'Place A'].map((location, i) => makeShift(i, { location })),
		after: ['Place B', 'Place B', 'Place A', 'Place A', 'Place A'].map((location, i) => makeShift(i, { location })),
		expectedHold: false
	}
];

describe('sort guard parity across app, emails script, and welcome script', () => {
	test.each(PEOPLE_CASES)('People: $name', ({ before, after, expectedHold }) => {
		expect(checkAllPeople(before, after)).toEqual({
			app: expectedHold,
			emails: expectedHold,
			welcome: expectedHold
		});
	});

	test.each(SHIFTS_CASES)('Shifts: $name', ({ before, after, expectedHold }) => {
		expect(checkAllShifts(before, after)).toEqual({
			app: expectedHold,
			emails: expectedHold,
			welcome: expectedHold
		});
	});

	test.each([
		{
			name: 'Handoff location (G) sorted alone descending: hold',
			before: ['100 Elm St', '200 Oak Ave', '300 Pine Rd', '400 Birch Ln'].map((to, i) => makeSheetLog(i, { to })),
			after: ['400 Birch Ln', '300 Pine Rd', '200 Oak Ave', '100 Elm St'].map((to, i) => makeSheetLog(i, { to })),
			expectedHold: true
		},
		{
			name: 'Who delivers (F) sorted alone with alternating blanks: hold',
			before: ['Bob', '', 'Ann', '', 'Cal', '', 'Dee', ''].map((who, i) => makeSheetLog(i, { who })),
			after: ['Ann', 'Bob', 'Cal', 'Dee', '', '', '', ''].map((who, i) => makeSheetLog(i, { who })),
			expectedHold: true
		},
		{
			name: 'ordinary Sheet log edits (new runner and delivered dates): no hold',
			before: [0, 1, 2, 3].map((i) => makeSheetLog(i, { who: '', delivered: '' })),
			after: [0, 1, 2, 3].map((i) => makeSheetLog(i, { who: `New Runner ${i}`, delivered: `2026-12-1${i}` })),
			expectedHold: false
		},
		{
			name: 'Drop-off/pickup scheduled (E) sorted alone descending: hold',
			before: ['2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14'].map((plan, i) => makeSheetLog(i, { plan })),
			after: ['2026-12-14', '2026-12-13', '2026-12-12', '2026-12-11'].map((plan, i) => makeSheetLog(i, { plan })),
			expectedHold: true
		},
		{
			name: 'Circulator sorted alone descending: hold',
			before: ['Amy', 'Bo', 'Cy', 'Dee'].map((circ, i) => makeSheetLog(i, { circ })),
			after: ['Dee', 'Cy', 'Bo', 'Amy'].map((circ, i) => makeSheetLog(i, { circ })),
			expectedHold: true
		},
		{
			name: 'Sheet log Sheets numbers past 10 sorted A-Z (harness 6-row): hold',
			before: HARNESS_SHEET_LOG_BASE,
			after: sortCol(HARNESS_SHEET_LOG_BASE, 'sheets'),
			expectedHold: true
		},
		{
			name: 'Sheet log Sheets numbers past 10 4-row sorted A-Z: hold',
			before: [12, 20, 4, 8].map((sheets, i) => makeSheetLog(i, { sheets })),
			after: [4, 8, 12, 20].map((sheets, i) => makeSheetLog(i, { sheets })),
			expectedHold: true
		},
		{
			name: 'Sheet log Sheets 4-row numbers stored as text sorted as text (12, 30, 4, 9): hold',
			before: ['30', '4', '9', '12'].map((sheets, i) => makeSheetLog(i, { sheets })),
			after: ['12', '30', '4', '9'].map((sheets, i) => makeSheetLog(i, { sheets })),
			expectedHold: true
		},
		{
			name: 'Sheet log Sheets 4-row numbers stored as text sorted descending (9, 4, 30, 12): hold',
			before: ['12', '30', '4', '9'].map((sheets, i) => makeSheetLog(i, { sheets })),
			after: ['9', '4', '30', '12'].map((sheets, i) => makeSheetLog(i, { sheets })),
			expectedHold: true
		},
		{
			name: 'Sheet log Sheets 4-row numbers stored as text in numeric order (4, 9, 12, 30) is not Sheets text sort: no hold',
			before: ['30', '4', '9', '12'].map((sheets, i) => makeSheetLog(i, { sheets })),
			after: ['4', '9', '12', '30'].map((sheets, i) => makeSheetLog(i, { sheets })),
			expectedHold: false
		},
		{
			name: 'Sheet log Circulator 4-row punctuation order (underscore before hyphen): hold',
			before: ['m-cc', 'q1zz', 'a-bb', 'a_bb'].map((circ, i) => makeSheetLog(i, { circ })),
			after: ['a_bb', 'a-bb', 'm-cc', 'q1zz'].map((circ, i) => makeSheetLog(i, { circ })),
			expectedHold: true
		},
		{
			name: 'Sheet log Who delivers A-Z (harness): hold',
			before: HARNESS_SHEET_LOG_BASE,
			after: sortCol(HARNESS_SHEET_LOG_BASE, 'who'),
			expectedHold: true
		},
		{
			name: 'Sheet log Handoff location A-Z (harness): hold',
			before: HARNESS_SHEET_LOG_BASE,
			after: sortCol(HARNESS_SHEET_LOG_BASE, 'to'),
			expectedHold: true
		},
		{
			name: 'Sheet log block A:D incl ID sorted by Circulator, E-I left (harness 6-row): hold',
			before: HARNESS_SHEET_LOG_BASE,
			after: (() => {
				const order = HARNESS_SHEET_LOG_BASE.map((_, i) => i).sort((a, b) =>
					SHEET_COLLATOR.compare(HARNESS_SHEET_LOG_BASE[a].circ ?? '', HARNESS_SHEET_LOG_BASE[b].circ ?? '')
				);
				return HARNESS_SHEET_LOG_BASE.map((r, i) => ({
					...r,
					id: HARNESS_SHEET_LOG_BASE[order[i]].id,
					circ: HARNESS_SHEET_LOG_BASE[order[i]].circ,
					sheets: HARNESS_SHEET_LOG_BASE[order[i]].sheets
				}));
			})(),
			expectedHold: true
		},
		{
			name: 'Sheet log block A:D incl ID 4-row sorted by Circulator, E-I left: hold',
			before: [HARNESS_SHEET_LOG_BASE[0], HARNESS_SHEET_LOG_BASE[2], HARNESS_SHEET_LOG_BASE[1], HARNESS_SHEET_LOG_BASE[3]],
			after: (() => {
				const sub = [HARNESS_SHEET_LOG_BASE[0], HARNESS_SHEET_LOG_BASE[2], HARNESS_SHEET_LOG_BASE[1], HARNESS_SHEET_LOG_BASE[3]];
				const order = sub.map((_, i) => i).sort((a, b) => SHEET_COLLATOR.compare(sub[a].circ ?? '', sub[b].circ ?? ''));
				return sub.map((r, i) => ({
					...r,
					id: sub[order[i]].id,
					circ: sub[order[i]].circ,
					sheets: sub[order[i]].sheets
				}));
			})(),
			expectedHold: true
		},
		{
			name: 'Sheet log Who delivers 2-value column sorted with 8 moved values: hold',
			before: ['Runner B', 'Runner B', 'Runner B', 'Runner B', 'Runner A', 'Runner A', 'Runner A', 'Runner A'].map(
				(who, i) => makeSheetLog(i, { who })
			),
			after: ['Runner A', 'Runner A', 'Runner A', 'Runner A', 'Runner B', 'Runner B', 'Runner B', 'Runner B'].map(
				(who, i) => makeSheetLog(i, { who })
			),
			expectedHold: true
		},
		{
			name: 'Sheet log Who delivers 2-value column sorted with 7 moved non-blank values and 1 blank: no hold',
			before: ['Runner B', 'Runner B', 'Runner B', '', 'Runner A', 'Runner A', 'Runner A', 'Runner A'].map(
				(who, i) => makeSheetLog(i, { who })
			),
			after: ['Runner A', 'Runner A', 'Runner A', 'Runner A', 'Runner B', 'Runner B', 'Runner B', ''].map(
				(who, i) => makeSheetLog(i, { who })
			),
			expectedHold: false
		},
		{
			name: 'Sheet log Who delivers 2-value column 3-row block swap (6 moved values): no hold',
			before: ['Runner A', 'Runner A', 'Runner A', 'Runner B', 'Runner B', 'Runner B'].map((who, i) =>
				makeSheetLog(i, { who })
			),
			after: ['Runner B', 'Runner B', 'Runner B', 'Runner A', 'Runner A', 'Runner A'].map((who, i) =>
				makeSheetLog(i, { who })
			),
			expectedHold: false
		}
	])('Sheet log: $name', ({ before, after, expectedHold }) => {
		expect(checkSheetLog(before, after)).toEqual({
			app: expectedHold,
			emails: expectedHold
		});
	});

	test('normal Shifts work never false-holds across fixed random seeds (swap+move, 3 moves, 3-row cut, 3-row block swaps)', () => {
		function mulberry32(seed: number) {
			let a = seed >>> 0;
			return () => {
				a |= 0;
				a = (a + 0x6d2b79f5) | 0;
				let t = Math.imul(a ^ (a >>> 15), 1 | a);
				t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
				return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
			};
		}
		const SEEDS = Array.from({ length: 200 }, (_, i) => 1001 + i * 7919);
		const pool = Array.from(
			{ length: 60 },
			(_, i) => `Vol ${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))} ${i}`
		);
		const makeBase = (rand: () => number): ShiftRow[] =>
			Array.from({ length: 40 }, (_, i) => ({
				id: `s${i}x`,
				date: `2026-12-${String(13 + Math.floor(i / 8)).padStart(2, '0')}`,
				start: '10:00',
				location: `Place ${i % 5}`,
				volunteer: rand() < 0.6 ? pool[Math.floor(rand() * pool.length)] : '',
				status: '',
				sent: ''
			}));

		const counts = {
			swapPlusMove: { holds: 0, total: 0 },
			threeMoves: { holds: 0, total: 0 },
			threeBlockCut: { holds: 0, total: 0 },
			twoBlockLocationSwap: { holds: 0, total: 0 },
			twoBlockDateSwap: { holds: 0, total: 0 }
		};

		for (const seed of SEEDS) {
			const rand = mulberry32(seed);
			const rnd = (n: number) => Math.floor(rand() * n);

			// 1. 1 swap + 1 move to open row
			{
				const before = makeBase(rand);
				const after = before.map((x) => ({ ...x }));
				const filled = after.map((x, i) => (x.volunteer ? i : -1)).filter((i) => i >= 0);
				const open = after.map((x, i) => (!x.volunteer ? i : -1)).filter((i) => i >= 0);
				const a = filled[rnd(filled.length)];
				const b = filled[rnd(filled.length)];
				const c = filled[rnd(filled.length)];
				if (a !== b && b !== c && a !== c && open.length > 0) {
					[after[a].volunteer, after[b].volunteer] = [after[b].volunteer, after[a].volunteer];
					const o = open[rnd(open.length)];
					after[o].volunteer = after[c].volunteer;
					after[c].volunteer = '';
					counts.swapPlusMove.total++;
					const r = checkAllShifts(before, after);
					if (r.app || r.emails || r.welcome) counts.swapPlusMove.holds++;
				}
			}

			// 2. 3 random moves to open rows
			{
				const before = makeBase(rand);
				const after = before.map((x) => ({ ...x }));
				for (let k = 0; k < 3; k++) {
					const filled = after.map((x, i) => (x.volunteer ? i : -1)).filter((i) => i >= 0);
					const open = after.map((x, i) => (!x.volunteer ? i : -1)).filter((i) => i >= 0);
					const f = filled[rnd(filled.length)];
					const o = open[rnd(open.length)];
					after[o].volunteer = after[f].volunteer;
					after[f].volunteer = '';
				}
				counts.threeMoves.total++;
				const r = checkAllShifts(before, after);
				if (r.app || r.emails || r.welcome) counts.threeMoves.holds++;
			}

			// 3. Block of 3 names cut to 3 open rows of another day (order kept)
			{
				const before = makeBase(rand);
				for (let i = 0; i < 8; i++) before[i].volunteer = pool[rnd(pool.length)];
				for (let i = 8; i < 16; i++) before[i].volunteer = '';
				const after = before.map((x) => ({ ...x }));
				for (let k = 0; k < 3; k++) {
					after[10 + k].volunteer = before[k].volunteer;
					after[k].volunteer = '';
				}
				counts.threeBlockCut.total++;
				const r = checkAllShifts(before, after);
				if (r.app || r.emails || r.welcome) counts.threeBlockCut.holds++;
			}

			// 4. Swap Location for two 3-row blocks
			{
				const before = makeBase(rand);
				for (let i = 0; i < 3; i++) {
					before[i].location = 'Place A';
					before[i + 3].location = 'Place B';
				}
				const after = before.map((x) => ({ ...x }));
				for (let i = 0; i < 3; i++) {
					after[i].location = 'Place B';
					after[i + 3].location = 'Place A';
				}
				counts.twoBlockLocationSwap.total++;
				const r = checkAllShifts(before, after);
				if (r.app || r.emails || r.welcome) counts.twoBlockLocationSwap.holds++;
			}

			// 5. Swap Date for two 3-row blocks
			{
				const before = makeBase(rand);
				for (let i = 0; i < 3; i++) {
					before[i].date = '2026-12-12';
					before[i + 3].date = '2026-12-13';
				}
				const after = before.map((x) => ({ ...x }));
				for (let i = 0; i < 3; i++) {
					after[i].date = '2026-12-13';
					after[i + 3].date = '2026-12-12';
				}
				counts.twoBlockDateSwap.total++;
				const r = checkAllShifts(before, after);
				if (r.app || r.emails || r.welcome) counts.twoBlockDateSwap.holds++;
			}
		}

		expect(counts.swapPlusMove.total).toBeGreaterThan(100);
		expect(counts.swapPlusMove.holds).toBe(0);
		expect(counts.threeMoves.holds).toBe(0);
		expect(counts.threeBlockCut.holds).toBe(0);
		expect(counts.twoBlockLocationSwap.holds).toBe(0);
		expect(counts.twoBlockDateSwap.holds).toBe(0);
	});
});
