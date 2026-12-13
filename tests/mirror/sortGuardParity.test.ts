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
	id: string;
	name: string;
	email: string;
	phone: string;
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
	id: string;
	circ?: string;
	sheets: string;
	plan: string;
	who: string;
	to: string;
	delivered: string;
};

function toPeopleApp(rows: PersonRow[]) {
	return rows.map((r) => ({
		sheetId: r.id,
		name: r.name,
		email: r.email,
		phone: r.phone,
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
		sheetId: r.id,
		circulator: r.circ ?? '',
		sheets: r.sheets,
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

const PEOPLE_CASES: { name: string; before: PersonRow[]; after: PersonRow[]; expectedHold: boolean }[] = [
	{
		name: '4-step People Status chain in one window: no hold',
		before: ['New', 'Left message', 'Onboarding call scheduled', 'Onboarding call done', 'New', 'New'].map((status, i) =>
			makePerson(i, { status })
		),
		after: ['Left message', 'Onboarding call scheduled', 'Onboarding call done', 'Onboarded', 'New', 'New'].map((status, i) =>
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
		name: '3 non-blank values and 1 blank reshuffled on People: hold',
		before: ['Avery Alvarez', 'Blake Brooks', 'Casey Chen', ''].map((email, i) => makePerson(i, { email })),
		after: ['', 'Avery Alvarez', 'Blake Brooks', 'Casey Chen'].map((email, i) => makePerson(i, { email })),
		expectedHold: true
	},
	{
		name: 'People Name sorted alone with blank Names mixed in: hold',
		before: ['Avery Alvarez', '', 'Blake Brooks', '', 'Casey Chen', '', 'Devon Diaz', ''].map((name, i) =>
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
		before: ['Ann', '', 'Bob', '', 'Cal', ''].map((volunteer, i) => makeShift(i, { volunteer })),
		after: ['', '', '', 'Cal', 'Bob', 'Ann'].map((volunteer, i) => makeShift(i, { volunteer })),
		expectedHold: true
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
			before: ['Ann', '', 'Bob', '', 'Cal', '', 'Dee', ''].map((who, i) => makeSheetLog(i, { who })),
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
		}
	])('Sheet log: $name', ({ before, after, expectedHold }) => {
		expect(checkSheetLog(before, after)).toEqual({
			app: expectedHold,
			emails: expectedHold
		});
	});
});
