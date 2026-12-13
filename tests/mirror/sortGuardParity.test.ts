/* eslint-disable @typescript-eslint/no-explicit-any */
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, test } from 'vitest';
import {
	detectPeopleSort,
	detectShiftsSort,
	type IncomingPersonIdentity,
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

function toPeopleApp(rows: PersonRow[]): IncomingPersonIdentity[] {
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
		before: ['Avery Alvarez', 'Blake Brooks', 'Casey Chen', 'Devon Diaz', 'Ellis Evans'].map((name, i) =>
			makePerson(i, { name })
		),
		after: ['Devon Diaz', 'Avery Alvarez', 'Blake Brooks', 'Casey Chen', 'Ellis Evans'].map((name, i) =>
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
		name: '2 non-blank values and 2 blanks reshuffled on People: no hold',
		before: ['a@example.com', 'b@example.com', '', ''].map((email, i) => makePerson(i, { email })),
		after: ['', '', 'a@example.com', 'b@example.com'].map((email, i) => makePerson(i, { email })),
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
});
