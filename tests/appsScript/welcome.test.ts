import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, test } from 'vitest';
import { renderTemplate } from '../../src/lib/schedule/templates';

/* The Welcome email script, run in Node. Every row here is made up. */

const CORE = readFileSync('apps-script/welcome/Core.js', 'utf8');
const MAIN = readFileSync('apps-script/welcome/Main.js', 'utf8');

type Columns = { name: number; email: number; status: number; link: number; stamp: number; missing: string[] };
type MigrationRow = { kind: string; value: string; note: string; changedValue: boolean; changedNote: boolean };
type MigrationPlan = {
	headerNeedsRename: boolean;
	counts: {
		total: number;
		sent: number;
		drafted: number;
		noEmail: number;
		alreadyOnboarded: number;
		skip: number;
		alreadyChips: number;
		blank: number;
		formula: number;
		other: number;
	};
	rows: MigrationRow[];
	otherRows: number[];
};
type Core = {
	welcomeMode(text: unknown): 'off' | 'draft' | 'send';
	readTemplateRows(grid: unknown[][]): { subject: string; body: string; mode: string; sendAs: string; fromAddress: string; fromName: string };
	welcomeFromOk(fromAddress: unknown, me: unknown, aliases: unknown[]): boolean;
	checkTemplate(subject: string, body: string): { kind: string; fillIn?: string; words: string }[];
	fillWelcome(subject: string, body: string, person: { name?: unknown; link?: unknown }): { subject: string; body: string; html: string };
	findColumns(header: unknown[]): Columns;
	removeEmailChip(cellText: unknown, chip: unknown): string;
	addEmailChip(cellText: unknown, chip: unknown): string;
	addEmailNote(noteText: unknown, entry: unknown): string;
	dueRows(rows: unknown[][], columns: Columns, formulas?: string[], asked?: boolean[], readyCol?: number): string[];
	baselineRows(rows: unknown[][], columns?: Columns, formulas?: string[]): boolean[];
	welcomeChipFor(result: string): string;
	welcomeNoteFor(result: string, isoDate: string): string;
	welcomeEditTouches(headerRow: unknown[], firstCol: number, lastCol: number, readyRequired?: boolean): boolean;
	WELCOME_READY_HEADER: string;
	WELCOME_UNTICKED_TOAST: string;
	welcomeReadyColumn(headerRow: unknown[]): number;
	welcomeIsTicked(value: unknown): boolean;
	welcomeRefusalReason(cells: unknown[], columns: Columns, readyCol: number): string;
	welcomeRefusalToast(reasons: string[]): string;
	welcomeCompareCols(columns: Columns, idCol: number, readyCol?: number): number[];
	welcomePlanErrorCell(
		cellValue: unknown,
		noteValue: unknown,
		result: string,
		isoDate: string
	): { value: string; note: string; changedValue: boolean; changedNote: boolean };
	welcomePlanSentCell(
		cellValue: unknown,
		noteValue: unknown,
		outcome: string,
		isoDate: string
	): { value: string; note: string; changedValue: boolean; changedNote: boolean };
	migrateStamp(cellValue: unknown, noteValue: unknown, formulaValue?: unknown): MigrationRow;
	planEmailStatusMigration(
		headerRow: unknown[],
		rows: unknown[][],
		stampCol: number,
		formulas?: string[],
		notes?: string[]
	): MigrationPlan;
	WELCOME_CHIP: string;
	WELCOME_ERROR_NO_EMAIL_CHIP: string;
	WELCOME_ERROR_NO_LINK_CHIP: string;
	EMAIL_STATUS_CHIPS: string[];
	AUDIT_SETTINGS_TAB: string;
	LIVE_ID_KEY: string;
	readAllowedRecipients(grid: unknown[][]): string[];
	mailAllowed(gate: { spreadsheetId: string; liveId: string; allowed: string[] }, to: unknown): boolean;
	headingAlertWords(tabName: string, missing: string[], values: unknown[][], waits: string): string;
	alertRecipients(gate: { spreadsheetId: string; liveId: string; allowed: string[]; alertCopyTo?: unknown }, me: string): string;
	WELCOME_SORT_HOLD_WORDS: string;
	WELCOME_SHIFTS_SORT_HOLD_WORDS: string;
	WELCOME_PEOPLE_FP_PREFIX: string;
	welcomePeopleFingerprint(grid: unknown[][]): Record<string, string>;
	welcomePackFingerprint(fp: Record<string, string>, maxBytes?: number): Record<string, string>;
	welcomeUnpackFingerprint(props: Record<string, string>): Record<string, string> | null;
	welcomeCheckPeopleSort(
		storedFp: Record<string, string> | null,
		currentFp: Record<string, string>
	): { hold: boolean; firstRun: boolean; changed: number; anchored: number };
};

function load(extra: Record<string, unknown> = {}, withMain = false): Core & vm.Context {
	const ctx = vm.createContext({ console: { log: () => {} }, ...extra });
	vm.runInContext(CORE, ctx, { filename: 'Core.js' });
	if (withMain) vm.runInContext(MAIN, ctx, { filename: 'Main.js' });
	return ctx as Core & vm.Context;
}

const core = load();

const HEADER = ['Name', 'Phone', 'Email', 'Status', 'Web app link', 'Email Status'];
const HEADER_OLD = ['Name', 'Phone', 'Email', 'Status', 'Web app link', 'Welcome email sent'];
const DONE = 'Onboard Call Done, Send Welcome';
const NO_CALL = 'Not Called, Send Welcome';
const PERSONAL = 'Not Called, Draft Personal Welcome';
const PERSONAL_DONE = 'Onboard Call Done, Draft Personal Welcome';
const DONT_WELCOME = "Onboard Call Done, Don't Welcome";
const FORM = 'Filled Out Onboard Form';
const UNINTERESTED = 'Currently Uninterested';
const LINK = 'https://example.com/v/made-up-token';

describe('welcomeMode', () => {
	test.each([
		['Draft', 'draft'],
		['  SEND ', 'send'],
		['send', 'send'],
		['Off', 'off'],
		['', 'off'],
		['Sending', 'off'],
		[undefined, 'off'],
		[null, 'off'],
		[3, 'off']
	])('%s is %s', (given, mode) => {
		expect(core.welcomeMode(given)).toBe(mode);
	});
});

describe('readTemplateRows', () => {
	test('finds rows by column A, reads column C, ignores the rest', () => {
		const grid = [
			['Key', 'What it is', 'Words'],
			['setup subject', '', 'Please fill in the form'],
			['Welcome Subject ', '', 'Welcome, {first name}'],
			['welcome email', '', 'Hi {first name}.\r\nYour page: {your link}   \n'],
			['welcome mode', '', 'Draft'],
			['send as', '', ' organizer@example.com '],
			['welcome note', '', 'An unknown key is ignored'],
			['welcome subject', '', 'A second row is ignored']
		];
		const t = core.readTemplateRows(grid);
		expect(t.subject).toBe('Welcome, {first name}');
		expect(t.body).toBe('Hi {first name}.\nYour page: {your link}\n');
		expect(t.mode).toBe('draft');
		expect(t.sendAs).toBe('organizer@example.com');
		expect(t.fromAddress).toBe('');
		expect(t.fromName).toBe('');
		expect('from' in t).toBe(false);
	});

	test('missing rows read as blank and off', () => {
		const t = core.readTemplateRows([['setup subject', '', 'x']]);
		expect({ ...t }).toEqual({ subject: '', body: '', mode: 'off', sendAs: '', fromAddress: '', fromName: '' });
	});

	test('reads from name trimmed and blank when absent', () => {
		expect(core.readTemplateRows([['from name', '', '  Volunteer for Ankit  ']]).fromName).toBe('Volunteer for Ankit');
		expect(core.readTemplateRows([['from name', '', '   ']]).fromName).toBe('');
	});

	test('reads from address trimmed and checks alias or running account', () => {
		const t = core.readTemplateRows([['from address', '', '  volunteers@example.com  ']]);
		expect(t.fromAddress).toBe('volunteers@example.com');
		expect(core.welcomeFromOk('', 'organizer@example.com', [])).toBe(true);
		expect(core.welcomeFromOk('Organizer@Example.com', 'organizer@example.com', [])).toBe(true);
		expect(core.welcomeFromOk('volunteers@example.com', 'organizer@example.com', ['Volunteers@Example.com'])).toBe(true);
		expect(core.welcomeFromOk('other@example.com', 'organizer@example.com', ['volunteers@example.com'])).toBe(false);
	});
});

describe('checkTemplate', () => {
	test('first name and your link are fine', () => {
		expect(core.checkTemplate('Welcome, {First Name}', 'Hi {first name}. {your link}')).toEqual([]);
	});

	test('an unknown fill-in is reported', () => {
		const p = core.checkTemplate('Welcome to {place}', 'Hi. {your link} on {date}');
		expect(p.map((x) => [x.kind, x.fillIn])).toEqual([
			['unknown', 'place'],
			['unknown', 'date']
		]);
	});

	test('a fill-in the app knows but the Welcome email cannot use is unknown here', () => {
		expect(core.checkTemplate('Hi', '{your link} {form link}').map((x) => x.fillIn)).toEqual(['form link']);
	});

	test('missing your link is reported', () => {
		const p = core.checkTemplate('Welcome', 'Hi {first name}.');
		expect(p).toHaveLength(1);
		expect(p[0].kind).toBe('needs');
		expect(p[0].fillIn).toBe('your link');
	});

	test('your link in the subject counts', () => {
		expect(core.checkTemplate('{your link}', 'Hi')).toEqual([]);
	});

	test('a stray curly bracket is reported', () => {
		expect(core.checkTemplate('Hi', '{your link} and {first name')[0].kind).toBe('unknown');
	});

	test('a blank subject or body is reported', () => {
		expect(core.checkTemplate(' ', '{your link}')[0].kind).toBe('blank');
		expect(core.checkTemplate('Hi', '')[0].kind).toBe('blank');
	});
});

describe('fillWelcome', () => {
	const sam = { name: 'Sam Rivera', link: LINK };

	test('fills first name and your link', () => {
		const out = core.fillWelcome('Welcome, {first name}', 'Hi {First Name}.\n\nYour page: {your link}', sam);
		expect(out).toEqual({
			subject: 'Welcome, Sam',
			body: `Hi Sam.\n\nYour page: ${LINK}`,
			html: `<p>Hi Sam.</p>\n<p>Your page: <a href="${LINK}">${LINK}</a></p>`
		});
	});

	test('holds out [bracketed] lines and closes the gap they leave', () => {
		const body = '[Lea: add the instructions link here]\nHi {first name}.\n\n[note]\n\nYour page: {your link}\n\n[end note]\n';
		expect(core.fillWelcome('Hi', body, sam).body).toBe(`Hi Sam.\n\nYour page: ${LINK}`);
	});

	test('a blank name is "there"', () => {
		expect(core.fillWelcome('Hi {first name}', '{your link}', { name: '  ', link: LINK }).subject).toBe('Hi there');
	});

	test('matches the app for the same words and marks', () => {
		const cases = [
			{ subject: '  Welcome,   {first name} ', body: 'Hi {first name}.\n[held]\n\n\n{your link}\n\nThanks' },
			{ subject: 'Your page', body: '\n\nHi.\n[a]\n[b]\n\nTap: {your link}\n\n\n' },
			{ subject: 'X', body: 'Hi {first name}, {your link} [not a whole line held]\nNext' },
			{ subject: '**Welcome**, _{first name}_', body: 'Hi **{first name}**.\n\n- _First_ step\n- Second: {your link}\n\n5 \\* 3' }
		];
		for (const t of cases) {
			const app = renderTemplate(t, { 'first name': 'Sam', 'your link': LINK });
			const mine = core.fillWelcome(t.subject, t.body, sam);
			expect({ subject: mine.subject, body: mine.body }).toEqual({ subject: app!.subject, body: app!.body });
			expect(mine.html).toBeTruthy();
		}
	});
});

describe('findColumns', () => {
	test('finds columns by header text, trimmed and case ignored', () => {
		const c = core.findColumns([' name', 'Phone', 'EMAIL', 'Status ', 'Web app link', 'Email Status']);
		expect({ ...c, missing: [...c.missing] }).toEqual({ name: 0, email: 2, status: 3, link: 4, stamp: 5, missing: [] });
	});

	test('accepts the old Welcome email sent header as well', () => {
		const c = core.findColumns(['Name', 'Email', 'Status', 'Web app link', 'welcome email sent ']);
		expect({ ...c, missing: [...c.missing] }).toEqual({ name: 0, email: 1, status: 2, link: 3, stamp: 4, missing: [] });
	});

	test('prefers Email Status if both headers are present', () => {
		const c = core.findColumns(['Name', 'Email', 'Status', 'Web app link', 'Welcome email sent', 'Email Status']);
		expect(c.stamp).toBe(5);
	});

	test('reports what is missing', () => {
		const c = core.findColumns(['Name', 'Email', 'Status']);
		expect(c.link).toBe(-1);
		expect(c.stamp).toBe(-1);
		expect([...c.missing]).toEqual(['Web app link', 'Email Status']);
	});

	test('reports Status missing when it is absent', () => {
		const c = core.findColumns(['Name', 'Email', 'Onboarded', 'Web app link', 'Email Status']);
		expect(c.status).toBe(-1);
		expect([...c.missing]).toEqual(['Status']);
	});
});

describe('addEmailChip', () => {
	test('adds a chip to a blank cell', () => {
		expect(core.addEmailChip('', 'Welcome')).toBe('Welcome');
		expect(core.addEmailChip(null, 'Welcome')).toBe('Welcome');
		expect(core.addEmailChip('   ', '4 Booked')).toBe('4 Booked');
	});

	test('keeps existing chips and their order when adding a new chip', () => {
		expect(core.addEmailChip('4 Booked, 1 Onboarding form', 'Welcome')).toBe('4 Booked, 1 Onboarding form, Welcome');
		expect(core.addEmailChip('  4 Booked ,  6 Reminder  ', '8 How did it go')).toBe('4 Booked, 6 Reminder, 8 How did it go');
	});

	test('adds a chip at most once (case-insensitive) and keeps existing order', () => {
		expect(core.addEmailChip('Welcome', 'Welcome')).toBe('Welcome');
		expect(core.addEmailChip('4 Booked, Welcome, 6 Reminder', 'Welcome')).toBe('4 Booked, Welcome, 6 Reminder');
		expect(core.addEmailChip('4 Booked, welcome', 'Welcome')).toBe('4 Booked, welcome');
	});

	test('keeps non-chip text already typed in the cell', () => {
		expect(core.addEmailChip('leave it, 4 Booked', '6 Reminder')).toBe('leave it, 4 Booked, 6 Reminder');
	});

	test('ignores a blank chip argument', () => {
		expect(core.addEmailChip('4 Booked', '')).toBe('4 Booked');
	});

	test('preserves error chips alongside other chips and removes targeted chips cleanly', () => {
		const both = core.addEmailChip('Email Error: No Email Address', 'Email Error: Needs Web App Link');
		expect(both).toBe('Email Error: No Email Address, Email Error: Needs Web App Link');
		expect(core.addEmailChip(both, 'Email Error: No Email Address')).toBe(both);
		const withBooked = core.addEmailChip(both, '4 Booked');
		expect(withBooked).toBe('Email Error: No Email Address, Email Error: Needs Web App Link, 4 Booked');
		expect(core.removeEmailChip(withBooked, 'Email Error: No Email Address')).toBe('Email Error: Needs Web App Link, 4 Booked');
		expect(core.removeEmailChip('4 Booked, email error: no email address', 'Email Error: No Email Address')).toBe('4 Booked');
	});
});

describe('addEmailNote', () => {
	test('starts a note when blank and appends new dated entries in order', () => {
		expect(core.addEmailNote('', 'Welcome drafted 2026-12-09')).toBe('Welcome drafted 2026-12-09');
		expect(core.addEmailNote(null, 'Welcome sent 2026-12-09')).toBe('Welcome sent 2026-12-09');
		expect(core.addEmailNote('4 Booked sent 2026-12-08', 'Welcome sent 2026-12-09')).toBe(
			'4 Booked sent 2026-12-08\nWelcome sent 2026-12-09'
		);
	});

	test('preserves existing human notes, normalizes CRLF, and avoids duplicates', () => {
		expect(core.addEmailNote('Called Tuesday\r\n\r\n', 'Welcome drafted 2026-12-09')).toBe(
			'Called Tuesday\nWelcome drafted 2026-12-09'
		);
		expect(core.addEmailNote('Welcome sent 2026-12-09\n4 Booked sent 2026-12-10', 'Welcome sent 2026-12-09')).toBe(
			'Welcome sent 2026-12-09\n4 Booked sent 2026-12-10'
		);
	});
});

describe('dueRows', () => {
	const columns = core.findColumns(HEADER);
	const row = (over: Partial<Record<string, unknown>>) => {
		const r: Record<string, unknown> = {
			Name: 'Test Volunteer', Phone: '555-0100', Email: 'test@example.com',
			Status: DONE, 'Web app link': LINK, 'Email Status': '', ...over
		};
		return HEADER.map((h) => r[h]);
	};

	test.each([
		['Onboard Call Done, Send Welcome with link and email', {}, 'send'],
		['Status with odd spaces and case', { Status: '  onboard  call done,   send welcome ' }, 'send'],
		['Not Called, Send Welcome with link and email', { Status: NO_CALL }, 'send'],
		['Not Called with odd spaces and case', { Status: ' not  called,  SEND welcome ' }, 'send'],
		['Not Called with email blank', { Status: NO_CALL, Email: '' }, 'missing-email'],
		['Not Called with link blank', { Status: NO_CALL, 'Web app link': '' }, 'missing-link'],
		['Not Called already welcomed', { Status: NO_CALL, 'Email Status': 'Welcome Sent' }, 'skip'],
		['called after a no-call Welcome gets no second one', { Status: DONE, 'Email Status': 'Welcome Sent' }, 'skip'],
		['Not Called after a Welcome Blast still gets the Welcome', { Status: NO_CALL, 'Email Status': 'Welcome Blast Sent' }, 'send'],
		['called after a Welcome Blast still gets the Welcome', { Status: DONE, 'Email Status': 'Welcome Blast Sent' }, 'send'],
		['Not Called, Draft Personal Welcome with link and email', { Status: PERSONAL }, 'send'],
		['Onboard Call Done, Draft Personal Welcome with link and email', { Status: PERSONAL_DONE }, 'send'],
		['Draft Personal Welcome with neither beginning', { Status: 'Draft Personal Welcome' }, 'skip'],
		['Draft Personal Welcome already sent', { Status: PERSONAL, 'Email Status': 'Personal Welcome Sent' }, 'skip'],
		['Draft Personal Welcome with odd spaces and case', { Status: ' not called,  draft PERSONAL welcome ' }, 'send'],
		['Draft Personal Welcome with email blank', { Status: PERSONAL, Email: '' }, 'missing-email'],
		['Draft Personal Welcome with link blank', { Status: PERSONAL, 'Web app link': '' }, 'missing-link'],
		['Draft Personal Welcome after a Welcome Blast', { Status: PERSONAL, 'Email Status': 'Welcome Blast Sent' }, 'send'],
		['Draft Personal Welcome already drafted', { Status: PERSONAL, 'Email Status': 'Personal Email in Draft' }, 'skip'],
		['Draft Personal Welcome already welcomed', { Status: PERSONAL, 'Email Status': 'Welcome Sent' }, 'skip'],
		['called after a personal draft gets no second email', { Status: DONE, 'Email Status': 'Welcome Blast Sent, Personal Email in Draft' }, 'skip'],
		['Not Called without Send Welcome', { Status: 'Not Called' }, 'skip'],
		['other email chips only still trigger Welcome', { 'Email Status': '1 Onboarding form, 4 Booked' }, 'send'],
		['error chip Email Error: No Email Address still triggers once email is filled', { 'Email Status': 'Email Error: No Email Address' }, 'send'],
		['error chip Email Error: Needs Web App Link with 4 Booked still triggers once link is filled', { 'Email Status': '4 Booked, Email Error: Needs Web App Link' }, 'send'],
		["Status Onboard Call Done, Don't Welcome", { Status: DONT_WELCOME }, 'skip'],
		['Status Filled Out Onboard Form', { Status: FORM }, 'skip'],
		['Status Currently Uninterested', { Status: UNINTERESTED }, 'skip'],
		['retired Status Onboarding call done is skipped', { Status: 'Onboarding call done' }, 'skip'],
		['Status blank', { Status: '' }, 'skip'],
		['Status missing', { Status: undefined }, 'skip'],
		['chip Welcome Sent', { 'Email Status': 'Welcome Sent' }, 'skip'],
		['chips including Welcome Sent', { 'Email Status': '4 Booked, Welcome Sent' }, 'skip'],
		['legacy chip Welcome (D5)', { 'Email Status': 'Welcome' }, 'skip'],
		['legacy chip No Welcome (D5)', { 'Email Status': 'No Welcome' }, 'skip'],
		['legacy chips including No Welcome (D5)', { 'Email Status': '4 Booked, No Welcome' }, 'skip'],
		['legacy chip Already onboarded (D5)', { 'Email Status': 'Already onboarded' }, 'skip'],
		['legacy chips including Already onboarded (D5)', { 'Email Status': 'Already onboarded, 4 Booked' }, 'skip'],
		['legacy chip Not sent: no email (D5)', { 'Email Status': 'Not sent: no email' }, 'skip'],
		['legacy chip skip (D5)', { 'Email Status': 'skip' }, 'skip'],
		['old stamp Sent', { 'Email Status': 'Sent 2026-12-07' }, 'skip'],
		['old stamp Drafted', { 'Email Status': 'Drafted 2026-12-07' }, 'skip'],
		['stamp typed to stop it', { 'Email Status': 'leave it' }, 'skip'],
		['link blank', { 'Web app link': ' ' }, 'missing-link'],
		['link not a web address', { 'Web app link': 'link coming soon' }, 'missing-link'],
		['email blank', { Email: '' }, 'missing-email'],
		['link and email blank', { Email: '', 'Web app link': '' }, 'missing-both']
	])('%s', (_name, over, want) => {
		expect(core.dueRows([row(over)], columns)).toEqual([want]);
	});

	test('a formula in Email Status is skipped', () => {
		expect(core.dueRows([row({}), row({})], columns, ['=IF(A2,"","")', ''])).toEqual(['skip', 'send']);
	});
});

describe('baselineRows', () => {
	const columns = core.findColumns(HEADER);
	const row = (over: Partial<Record<string, unknown>>) => {
		const r: Record<string, unknown> = {
			Name: 'Test Volunteer', Phone: '', Email: 'test@example.com',
			Status: DONE, 'Web app link': LINK, 'Email Status': '', ...over
		};
		return HEADER.map((h) => r[h]);
	};

	test('is retired and returns false for every row', () => {
		const rows = [row({}), row({ 'Web app link': '' }), row({ Email: '' }), row({ Status: FORM })];
		expect([...core.baselineRows(rows, columns)]).toEqual([false, false, false, false]);
	});
});

describe('welcomeChipFor, welcomeNoteFor, welcomePlanErrorCell, and welcomePlanSentCell', () => {
	test('chip and note mapping', () => {
		expect(core.welcomeChipFor('sent')).toBe('Welcome Sent');
		expect(core.welcomeChipFor('drafted')).toBe('Welcome Sent');
		expect(core.welcomeChipFor('missing-email')).toBe('Email Error: No Email Address');
		expect(core.welcomeChipFor('missing-link')).toBe('Email Error: Needs Web App Link');
		expect(() => core.welcomeChipFor('maybe')).toThrow();

		expect(core.welcomeNoteFor('sent', '2026-12-08')).toBe('Welcome sent 2026-12-08');
		expect(core.welcomeNoteFor('drafted', '2026-12-08')).toBe('Welcome drafted 2026-12-08');
		expect(core.welcomeNoteFor('missing-email', '2026-12-08')).toBe('Welcome not sent 2026-12-08: no email address');
		expect(core.welcomeNoteFor('missing-link', '2026-12-08')).toBe('Welcome not sent 2026-12-08: needs Web app link');
		expect(() => core.welcomeNoteFor('maybe', '2026-12-08')).toThrow();
	});

	test('welcomePlanErrorCell writes error chips/notes, drops resolved error chips, and avoids duplicate notes', () => {
		expect({ ...core.welcomePlanErrorCell('', '', 'missing-email', '2026-12-18') }).toEqual({
			value: 'Email Error: No Email Address',
			note: 'Welcome not sent 2026-12-18: no email address',
			changedValue: true,
			changedNote: true
		});
		expect({ ...core.welcomePlanErrorCell('4 Booked', '', 'missing-link', '2026-12-18') }).toEqual({
			value: '4 Booked, Email Error: Needs Web App Link',
			note: 'Welcome not sent 2026-12-18: needs Web app link',
			changedValue: true,
			changedNote: true
		});
		expect({ ...core.welcomePlanErrorCell('', '', 'missing-both', '2026-12-18') }).toEqual({
			value: 'Email Error: No Email Address, Email Error: Needs Web App Link',
			note: 'Welcome not sent 2026-12-18: no email address\nWelcome not sent 2026-12-18: needs Web app link',
			changedValue: true,
			changedNote: true
		});
		// Repeat run on same error writes nothing new.
		expect({
			...core.welcomePlanErrorCell('Email Error: No Email Address', 'Welcome not sent 2026-12-18: no email address', 'missing-email', '2026-12-19')
		}).toEqual({
			value: 'Email Error: No Email Address',
			note: 'Welcome not sent 2026-12-18: no email address',
			changedValue: false,
			changedNote: false
		});
		// Partial fix (email filled, link still blank) removes No Email Address and keeps Needs Web App Link.
		expect({
			...core.welcomePlanErrorCell(
				'Email Error: No Email Address, Email Error: Needs Web App Link',
				'Welcome not sent 2026-12-18: no email address\nWelcome not sent 2026-12-18: needs Web app link',
				'missing-link',
				'2026-12-19'
			)
		}).toEqual({
			value: 'Email Error: Needs Web App Link',
			note: 'Welcome not sent 2026-12-18: no email address\nWelcome not sent 2026-12-18: needs Web app link',
			changedValue: true,
			changedNote: false
		});
	});

	test('welcomePlanSentCell removes error chips, keeps non-Welcome chips, and adds Welcome Sent + note', () => {
		expect({
			...core.welcomePlanSentCell(
				'4 Booked, Email Error: No Email Address, Email Error: Needs Web App Link',
				'Welcome not sent 2026-12-18: no email address',
				'sent',
				'2026-12-18'
			)
		}).toEqual({
			value: '4 Booked, Welcome Sent',
			note: 'Welcome not sent 2026-12-18: no email address\nWelcome sent 2026-12-18',
			changedValue: true,
			changedNote: true
		});
	});
});

describe('welcomeEditTouches', () => {
	const HEADERS = ['Name', 'Priority', 'Status', 'Email Status', 'Last contact', 'Interaction notes', 'Next step', 'Phone', 'Email', 'Notes', 'ID', 'Web app link'];
	const col = (h: string) => HEADERS.indexOf(h) + 1;

	test('is true only for columns the Welcome pass reads', () => {
		for (const h of ['Name', 'Status', 'Email Status', 'Email', 'ID', 'Web app link']) {
			expect(core.welcomeEditTouches(HEADERS, col(h), col(h))).toBe(true);
		}
		for (const h of ['Priority', 'Last contact', 'Interaction notes', 'Next step', 'Phone', 'Notes']) {
			expect(core.welcomeEditTouches(HEADERS, col(h), col(h))).toBe(false);
		}
	});

	test('counts a paste across several columns when any one is read, and returns true when a column is missing', () => {
		expect(core.welcomeEditTouches(HEADERS, col('Last contact'), col('Next step'))).toBe(false);
		expect(core.welcomeEditTouches(HEADERS, col('Priority'), col('Status'))).toBe(true);
		expect(core.welcomeEditTouches(HEADERS.filter((h) => h !== 'Web app link'), 7, 7)).toBe(true);
	});
});

describe('migrateStamp and planEmailStatusMigration (retired)', () => {
	test('migrateStamp is a no-op stub returning kind retired', () => {
		expect({ ...core.migrateStamp('Sent 2026-12-07', 'Existing note') }).toEqual({
			kind: 'retired',
			value: 'Sent 2026-12-07',
			note: 'Existing note',
			changedValue: false,
			changedNote: false
		});
	});

	test('planEmailStatusMigration returns zero counts and empty otherRows', () => {
		const plan = core.planEmailStatusMigration(['Welcome email sent'], [['Sent 2026-12-07'], ['']], 0, ['', ''], ['', '']);
		expect(plan.headerNeedsRename).toBe(true);
		expect({ ...plan.counts }).toEqual({
			total: 2,
			sent: 0,
			drafted: 0,
			noEmail: 0,
			alreadyOnboarded: 0,
			skip: 0,
			alreadyChips: 0,
			blank: 0,
			formula: 0,
			other: 0
		});
		expect([...plan.otherRows]).toEqual([]);
	});
});

/* Main.js against fake Google services: what it writes, sends, validates and logs. */
describe('Main.js', () => {
	type Sheet = { name: string; values: unknown[][]; formulas?: string[][]; notes?: string[][]; maxRows?: number };

	function fakes(opts: {
		templates: unknown[][];
		people: unknown[][];
		auditSettings?: unknown[][];
		formulas?: string[][];
		notes?: string[][];
		maxRows?: number;
		me?: string;
		aliases?: string[];
		quota?: number;
		sheetZone?: string;
		failOn?: string;
		failWriteOnRow?: number;
		failWrite?: (row: number, col: number) => boolean;
		failOnFlush?: boolean;
		failSearch?: boolean;
		props?: Record<string, string>;
		nowMs?: number;
		today?: string;
		gmailMessages?: { to: string; subject: string; dateMs: number; isDraft: boolean }[];
		onBeforeRead?: (row: number, col: number, rows: number, cols: number) => void;
		onBeforeSend?: (kind: string, to: string, subject: string) => void;
		onAfterSend?: (kind: string, to: string, subject: string) => void;
		spreadsheetId?: string;
		liveId?: string;
	}) {
		const writes: { row: number; col: number; value: unknown }[] = [];
		const noteWrites: { row: number; col: number; note: string }[] = [];
		const validations: { row: number; col: number; rows: number; values: string[]; showDropdown: boolean; allowInvalid: boolean }[] = [];
		const gmail: { kind: string; to: string; subject: string; body: string; options?: { from?: string; name?: string; htmlBody?: string } }[] = [];
		const gmailMessages: { to: string; subject: string; dateMs: number; isDraft: boolean; id?: string }[] = [...(opts.gmailMessages ?? [])];
		const gmailSearches: { query: string; start: number; max: number }[] = [];
		const mailed: { to: string; subject: string; body: string }[] = [];
		const toasts: { message: string; title?: string; seconds?: number }[] = [];
		const logs: string[] = [];
		const propOps: { op: string; key?: string }[] = [];
		const props: Record<string, string> = { liveSpreadsheetId: opts.liveId ?? 'made-up-live-id', ...(opts.props ?? {}) };
		let currentNowMs = opts.nowMs ?? Date.parse('2026-12-08T14:00:00Z');
		let currentToday = opts.today ?? '2026-12-08';
		let failSearch = opts.failSearch ?? false;
		let failWrite = opts.failWrite;
		let failOnFlush = opts.failOnFlush ?? false;
		let onBeforeRead = opts.onBeforeRead;
		let onBeforeSend = opts.onBeforeSend;
		let onAfterSend = opts.onAfterSend;
		let lockCalls = 0;
		let quota = opts.quota ?? 100;
		const sheets: Record<string, Sheet> = {
			'Email templates': { name: 'Email templates', values: opts.templates },
			People: {
				name: 'People',
				values: opts.people,
				formulas: opts.formulas,
				notes: opts.notes,
				maxRows: opts.maxRows ?? opts.people.length
			}
		};
		if (opts.auditSettings) {
			sheets['Audit settings'] = { name: 'Audit settings', values: opts.auditSettings };
		}
		const ensureNotes = (s: Sheet) => {
			if (!s.notes) s.notes = s.values.map((r) => r.map(() => ''));
			return s.notes;
		};
		const sheet = (s: Sheet) => ({
			getName: () => s.name,
			getLastRow: () => s.values.length,
			getMaxRows: () => s.maxRows ?? s.values.length,
			getLastColumn: () => Math.max(0, ...s.values.map((r) => r.length)),
			getDataRange: () => ({ getValues: () => s.values.map((r) => [...r]) }),
			getRange: (row: number, col: number, rows = 1, cols = 1) => ({
				getValue: () => s.values[row - 1]?.[col - 1] ?? '',
				getValues: () => {
					if (s.name === 'People' && onBeforeRead) onBeforeRead(row, col, rows, cols);
					return Array.from({ length: rows }, (_, dr) =>
						Array.from({ length: cols }, (_, dc) => s.values[row - 1 + dr]?.[col - 1 + dc] ?? '')
					);
				},
				setValue: (value: unknown) => {
					if ((opts.failWriteOnRow && row === opts.failWriteOnRow) || (failWrite && failWrite(row, col))) {
						throw new RangeError('rejected cell value Secret Value XYZ');
					}
					writes.push({ row, col, value });
					s.values[row - 1][col - 1] = value;
				},
				getNote: () => ensureNotes(s)[row - 1]?.[col - 1] ?? '',
				setNote: (note: string) => {
					if ((opts.failWriteOnRow && row === opts.failWriteOnRow) || (failWrite && failWrite(row, col))) {
						throw new RangeError('rejected note value Secret Value XYZ');
					}
					noteWrites.push({ row, col, note });
					ensureNotes(s)[row - 1][col - 1] = note;
				},
				getFormulas: () => Array.from({ length: rows }, (_, i) => [s.formulas?.[row - 1 + i]?.[col - 1] ?? '']),
				getNotes: () => Array.from({ length: rows }, (_, i) => [ensureNotes(s)[row - 1 + i]?.[col - 1] ?? '']),
				setDataValidation: (rule: { values: string[]; showDropdown: boolean; allowInvalid: boolean }) => {
					validations.push({ row, col, rows, ...rule });
				}
			})
		});
		const ss = {
			getId: () => opts.spreadsheetId ?? 'made-up-live-id',
			getSheetByName: (n: string) => (sheets[n] ? sheet(sheets[n]) : null),
			getSpreadsheetTimeZone: () => opts.sheetZone ?? 'America/New_York',
			getName: () => 'Made-up workbook',
			toast: (message: string, title?: string, seconds?: number) => {
				toasts.push({ message, title, seconds });
			}
		};
		const globals = {
			console: { log: (s: string) => logs.push(s) },
			LockService: {
				getScriptLock: () => ({
					tryLock: () => {
						lockCalls++;
						return true;
					},
					releaseLock: () => {}
				})
			},
			SpreadsheetApp: {
				getActiveSpreadsheet: () => ss,
				flush: () => {
					if (failOnFlush) throw new Error('flush failed with secret row data');
				},
				newDataValidation: () => {
					let values: string[] = [];
					let showDropdown = false;
					let allowInvalid = false;
					const builder = {
						requireValueInList: (v: string[], show: boolean) => {
							values = [...v];
							showDropdown = show;
							return builder;
						},
						setAllowInvalid: (allow: boolean) => {
							allowInvalid = allow;
							return builder;
						},
						build: () => ({ values, showDropdown, allowInvalid })
					};
					return builder;
				}
			},
			Session: {
				getEffectiveUser: () => ({ getEmail: () => opts.me ?? 'Organizer@Example.com' }),
				getScriptTimeZone: () => 'America/New_York'
			},
			Utilities: { formatDate: () => currentToday },
			MailApp: {
				getRemainingDailyQuota: () => quota,
				sendEmail: (to: string, subject: string, body: string) => mailed.push({ to, subject, body })
			},
			GmailApp: {
				getAliases: () => opts.aliases ?? [],
				search: (query: string, start = 0, max = 20) => {
					gmailSearches.push({ query, start, max });
					if (failSearch) throw new Error(`search failed for ${query}`);
					const wantDraft = /\bin:drafts\b/i.test(query);
					const wantSent = /\bin:sent\b/i.test(query);
					const toMatch = /\bto:(\S+)/i.exec(query);
					const afterMatch = /\bafter:(\d+)/i.exec(query);
					const afterMs = afterMatch ? Number(afterMatch[1]) * 1000 : 0;
					const matched = gmailMessages.filter((m) => {
						if (wantDraft && !m.isDraft) return false;
						if (wantSent && m.isDraft) return false;
						if (toMatch && !m.to.toLowerCase().includes(toMatch[1].toLowerCase())) return false;
						if (afterMatch && m.dateMs < afterMs) return false;
						return true;
					});
					return matched.slice(start, start + max).map((m) => ({
						getMessages: () => [
							{
								getTo: () => m.to,
								getSubject: () => m.subject,
								getDate: () => new Date(m.dateMs),
								isDraft: () => m.isDraft
							}
						]
					}));
				},
				sendEmail: (to: string, subject: string, body: string, options?: { from?: string; name?: string; htmlBody?: string }) => {
					if (onBeforeSend) onBeforeSend('sent', to, subject);
					if (to === opts.failOn) throw new Error(`bad address ${to}`);
					quota--;
					gmail.push(options !== undefined ? { kind: 'sent', to, subject, body, options } : { kind: 'sent', to, subject, body });
					gmailMessages.push({ to, subject, dateMs: currentNowMs, isDraft: false });
					if (onAfterSend) onAfterSend('sent', to, subject);
				},
				createDraft: (to: string, subject: string, body: string, options?: { from?: string; name?: string; htmlBody?: string }) => {
					if (onBeforeSend) onBeforeSend('draft', to, subject);
					if (to === opts.failOn) throw new Error(`bad address ${to}`);
					gmail.push(options !== undefined ? { kind: 'draft', to, subject, body, options } : { kind: 'draft', to, subject, body });
					const id = `d${gmailMessages.length + 1}`;
					gmailMessages.push({ to, subject, dateMs: currentNowMs, isDraft: true, id });
					if (onAfterSend) onAfterSend('draft', to, subject);
					return { getId: () => id, getMessage: () => ({ getThread: () => ({ getId: () => `t-${id}` }) }) };
				},
				getDrafts: () => {
					if (failSearch) throw new Error('drafts failed');
					return gmailMessages.filter((m) => m.isDraft).map((m) => ({ getId: () => m.id }));
				},
				getThreadById: (tid: string) => {
					const found = gmailMessages.filter((m) => `t-${m.id}` === tid);
					return found.length === 0 ? null : {
						getMessages: () => found.map((m) => ({ getTo: () => m.to, getSubject: () => m.subject, getDate: () => new Date(m.dateMs), isDraft: () => m.isDraft }))
					};
				}
			},
			PropertiesService: {
				getScriptProperties: () => ({
					getProperty: (k: string) => {
						propOps.push({ op: 'getProperty', key: k });
						return props[k] ?? null;
					},
					setProperty: (k: string, v: string) => {
						propOps.push({ op: 'setProperty', key: k });
						props[k] = v;
					},
					setProperties: (map: Record<string, string>) => {
						propOps.push({ op: 'setProperties' });
						for (const [k, v] of Object.entries(map)) props[k] = v;
					},
					getProperties: () => {
						propOps.push({ op: 'getProperties' });
						return { ...props };
					},
					deleteProperty: (k: string) => {
						propOps.push({ op: 'deleteProperty', key: k });
						delete props[k];
					}
				})
			}
		};
		const ctx = load(globals, true) as Core &
			vm.Context & {
				runWelcome(): void;
				onEditWelcome(e: unknown): void;
				migrateEmailStatusDryRun(): void;
				migrateEmailStatus(): void;
				welcomeMailGate_(): { spreadsheetId: string; liveId: string; allowed: string[]; hasTab: boolean };
				welcomeFail_(words: string): void;
			};
		vm.runInContext('Date', ctx).now = () => currentNowMs;
		return {
			ctx,
			writes,
			noteWrites,
			validations,
			gmail,
			gmailMessages,
			gmailSearches,
			mailed,
			toasts,
			logs,
			sheets,
			props,
			propOps,
			lockCalls: () => lockCalls,
			setNowMs: (ms: number) => {
				currentNowMs = ms;
			},
			advanceMs: (ms: number) => {
				currentNowMs += ms;
			},
			setToday: (iso: string) => {
				currentToday = iso;
			},
			setQuota: (n: number) => {
				quota = n;
			},
			setFailSearch: (v: boolean) => {
				failSearch = v;
			},
			setFailWrite: (fn?: (row: number, col: number) => boolean) => {
				failWrite = fn;
			},
			setFailOnFlush: (v: boolean) => {
				failOnFlush = v;
			},
			setOnBeforeRead: (fn?: (row: number, col: number, rows: number, cols: number) => void) => {
				onBeforeRead = fn;
			},
			setOnBeforeSend: (fn?: (kind: string, to: string, subject: string) => void) => {
				onBeforeSend = fn;
			},
			setOnAfterSend: (fn?: (kind: string, to: string, subject: string) => void) => {
				onAfterSend = fn;
			}
		};
	}

	const templates = (mode: string, over: Record<string, string> = {}) =>
		Object.entries({
			'welcome subject': 'Welcome, {first name}',
			'welcome email': 'Hi {first name}.\n[Lea: instructions here]\nYour page: {your link}',
			'welcome mode': mode,
			'send as': 'organizer@example.com',
			...over
		}).map(([k, v]) => [k, '', v]);

	const people = (header = HEADER) => {
		const withId = header === HEADER ? [...header, 'ID'] : header;
		const row = (cells: unknown[], id: string) => (withId.length > cells.length ? [...cells, id] : cells);
		return [
			withId,
			row(['Sam Rivera', '', 'sam@example.com', DONE, LINK, ''], 'p-1'),
			row(['Alex Kim', '', '', DONE, `${LINK}-2`, ''], 'p-2'),
			row(['Jo Park', '', 'jo@example.com', UNINTERESTED, `${LINK}-3`, ''], 'p-3'),
			row(['Lee Chen', '', 'lee@example.com', DONE, '', ''], 'p-4'),
			row(['Max Ortiz', '', 'max@example.com', DONE, `${LINK}-5`, 'Welcome'], 'p-5'),
			row(['Kim Test', '', 'kim@example.com', DONE, `${LINK}-6`, 'Already onboarded'], 'p-6')
		];
	};

	test('draft mode drafts, writes Welcome Sent and error chips with dated notes, and logs no cell value', () => {
		const f = fakes({ templates: templates('Draft'), people: people() });
		f.ctx.runWelcome();
		expect(f.gmail).toEqual([
			{
				kind: 'draft',
				to: 'sam@example.com',
				subject: 'Welcome, Sam',
				body: `Hi Sam.\nYour page: ${LINK}`,
				options: { htmlBody: `<p>Hi Sam.<br>Your page: <a href="${LINK}">${LINK}</a></p>` }
			}
		]);
		expect(f.writes).toEqual([
			{ row: 2, col: 6, value: 'Welcome Sent' },
			{ row: 3, col: 6, value: 'Email Error: No Email Address' },
			{ row: 5, col: 6, value: 'Email Error: Needs Web App Link' }
		]);
		expect(f.noteWrites).toEqual([
			{ row: 2, col: 6, note: 'Welcome drafted 2026-12-08' },
			{ row: 3, col: 6, note: 'Welcome not sent 2026-12-08: no email address' },
			{ row: 5, col: 6, note: 'Welcome not sent 2026-12-08: needs Web app link' }
		]);
		const log = f.logs.join('\n');
		for (const secret of ['Sam', 'Rivera', 'example.com', LINK, 'Alex', 'Lee']) expect(log).not.toContain(secret);
		expect(f.mailed).toEqual([]);
	});

	test('keeps existing non-Welcome chips and existing cell notes when writing Welcome Sent', () => {
		const p = people(HEADER_OLD);
		p[1][5] = '1 Onboarding form, 4 Booked';
		const notes = p.map(() => ['', '', '', '', '', '']);
		notes[1][5] = '4 Booked sent 2026-12-07';
		const f = fakes({ templates: templates('Send'), people: p, notes });
		f.ctx.runWelcome();
		expect(f.writes[0]).toEqual({ row: 2, col: 6, value: '1 Onboarding form, 4 Booked, Welcome Sent' });
		expect(f.noteWrites[0]).toEqual({
			row: 2,
			col: 6,
			note: '4 Booked sent 2026-12-07\nWelcome sent 2026-12-08'
		});
	});

	test('send mode sends, and a second run sends nothing more', () => {
		const f = fakes({ templates: templates('send'), people: people() });
		f.ctx.runWelcome();
		f.ctx.runWelcome();
		expect(f.gmail.map((g) => g.kind)).toEqual(['sent']);
		expect(f.writes[0]).toEqual({ row: 2, col: 6, value: 'Welcome Sent' });
		expect(f.noteWrites[0]).toEqual({ row: 2, col: 6, note: 'Welcome sent 2026-12-08' });
	});

	test('error chips clear and Welcome sends once missing email or link is filled', () => {
		const p = [
			[...HEADER, 'ID'],
			['Test Ana', '', '', DONE, `${LINK}-1`, '', 'p-1'],
			['Test Ben', '', 'ben@example.com', DONE, '', '4 Booked', 'p-2'],
			['Test Cy', '', '', DONE, '', '', 'p-3']
		];
		const f = fakes({ templates: templates('Draft'), people: p });
		f.ctx.runWelcome();
		expect(f.gmail).toEqual([]);
		expect(f.sheets.People.values[1][5]).toBe('Email Error: No Email Address');
		expect(f.sheets.People.values[2][5]).toBe('4 Booked, Email Error: Needs Web App Link');
		expect(f.sheets.People.values[3][5]).toBe('Email Error: No Email Address, Email Error: Needs Web App Link');

		// Repeat run while still missing writes nothing extra.
		const writesAfterFirst = f.writes.length;
		const notesAfterFirst = f.noteWrites.length;
		f.ctx.runWelcome();
		expect(f.writes.length).toBe(writesAfterFirst);
		expect(f.noteWrites.length).toBe(notesAfterFirst);

		// Partial fix on Cy (email filled, link still blank): drops No Email Address chip, keeps Needs Web App Link.
		f.sheets.People.values[3][2] = 'cy@example.com';
		f.ctx.runWelcome();
		expect(f.gmail).toEqual([]);
		expect(f.sheets.People.values[3][5]).toBe('Email Error: Needs Web App Link');

		// Fill remaining fields: next run drafts for all three, removes error chips, keeps 4 Booked, writes Welcome Sent.
		f.sheets.People.values[1][2] = 'ana@example.com';
		f.sheets.People.values[2][4] = `${LINK}-2`;
		f.sheets.People.values[3][4] = `${LINK}-3`;
		f.ctx.runWelcome();
		expect(f.gmail.map((g) => g.to)).toEqual(['ana@example.com', 'ben@example.com', 'cy@example.com']);
		expect(f.sheets.People.values[1][5]).toBe('Welcome Sent');
		expect(f.sheets.People.values[2][5]).toBe('4 Booked, Welcome Sent');
		expect(f.sheets.People.values[3][5]).toBe('Welcome Sent');
	});

	test('never sends past Don\'t Welcome, Filled Out Onboard Form, retired Status, or legacy Email Status stop words (D5)', () => {
		const p = [
			[...HEADER, 'ID'],
			['Test 1', '', 't1@example.com', DONT_WELCOME, `${LINK}-1`, '', 'p-1'],
			['Test 2', '', 't2@example.com', FORM, `${LINK}-2`, '', 'p-2'],
			['Test 3', '', 't3@example.com', 'Onboarding call done', `${LINK}-3`, '', 'p-3'],
			['Test 4', '', 't4@example.com', DONE, `${LINK}-4`, 'No Welcome', 'p-4'],
			['Test 5', '', 't5@example.com', DONE, `${LINK}-5`, '4 Booked, No Welcome', 'p-5'],
			['Test 6', '', 't6@example.com', DONE, `${LINK}-6`, 'Not sent: no email', 'p-6'],
			['Test 7', '', 't7@example.com', DONE, `${LINK}-7`, 'skip', 'p-7']
		];
		const f = fakes({ templates: templates('Draft'), people: p });
		f.ctx.runWelcome();
		expect(f.gmail).toEqual([]);
		expect(f.writes).toEqual([]);
	});

	test('send mode stops at a quota of zero', () => {
		const f = fakes({ templates: templates('Send'), people: people(), quota: 0 });
		f.ctx.runWelcome();
		expect([f.gmail, f.writes]).toEqual([[], []]);
	});

	test('mode off does nothing', () => {
		const f = fakes({ templates: templates('Off'), people: people() });
		f.ctx.runWelcome();
		expect([f.gmail, f.writes, f.mailed]).toEqual([[], [], []]);
	});

	test('the wrong account does nothing but report, once a day', () => {
		const f = fakes({ templates: templates('Send'), people: people(), me: 'someone@example.org' });
		f.ctx.runWelcome();
		f.ctx.runWelcome();
		expect([f.gmail, f.writes]).toEqual([[], []]);
		expect(f.mailed).toHaveLength(1);
		expect(f.mailed[0].to).toBe('someone@example.org');
	});

	test('a blank send as does nothing', () => {
		const f = fakes({ templates: templates('Send', { 'send as': '' }), people: people() });
		f.ctx.runWelcome();
		expect([f.gmail, f.writes]).toEqual([[], []]);
	});

	test('deliver passes htmlBody, from, and name when from name is set (blank leaves name out)', () => {
		const expectedHtml = `<p>Hi Sam.<br>Your page: <a href="${LINK}">${LINK}</a></p>`;
		const blank = fakes({ templates: templates('Send', { 'from address': '', 'from name': '' }), people: people() });
		blank.ctx.runWelcome();
		expect(blank.gmail).toHaveLength(1);
		expect(blank.gmail[0].options).toEqual({ htmlBody: expectedHtml });

		const aliasSend = fakes({
			templates: templates('Send', { 'from address': 'volunteers@example.com', 'from name': 'Volunteer for Ankit' }),
			people: people(),
			aliases: ['volunteers@example.com']
		});
		aliasSend.ctx.runWelcome();
		expect(aliasSend.gmail).toHaveLength(1);
		expect(aliasSend.gmail[0].options).toEqual({
			htmlBody: expectedHtml,
			from: 'volunteers@example.com',
			name: 'Volunteer for Ankit'
		});
		expect(aliasSend.mailed).toEqual([]);

		const aliasDraft = fakes({
			templates: templates('Draft', { 'from address': 'volunteers@example.com', 'from name': 'Volunteer for Ankit' }),
			people: people(),
			aliases: ['volunteers@example.com']
		});
		aliasDraft.ctx.runWelcome();
		expect(aliasDraft.gmail).toHaveLength(1);
		expect(aliasDraft.gmail[0]).toMatchObject({
			kind: 'draft',
			options: { htmlBody: expectedHtml, from: 'volunteers@example.com', name: 'Volunteer for Ankit' }
		});

		const primary = fakes({
			templates: templates('Send', { 'from address': 'organizer@example.com' }),
			people: people(),
			aliases: []
		});
		primary.ctx.runWelcome();
		expect(primary.gmail).toHaveLength(1);
		expect(primary.gmail[0].options).toEqual({ htmlBody: expectedHtml, from: 'organizer@example.com' });

		const bad = fakes({
			templates: templates('Send', { 'from address': 'secret-bad@example.com' }),
			people: people(),
			aliases: ['volunteers@example.com']
		});
		bad.ctx.runWelcome();
		expect([bad.gmail, bad.writes]).toEqual([[], []]);
		expect(bad.mailed).toHaveLength(1);
		expect(bad.mailed[0].body).toContain('from address');
		expect(bad.mailed[0].body).not.toContain('secret-bad@example.com');
	});

	test('a bad template stops every row and is reported without a cell value', () => {
		const f = fakes({ templates: templates('Send', { 'welcome email': 'Hi {first name} at {place}' }), people: people() });
		f.ctx.runWelcome();
		expect([f.gmail, f.writes]).toEqual([[], []]);
		expect(f.mailed).toHaveLength(1);
		expect(f.mailed[0].body).toContain('{place}');
		expect(f.mailed[0].body).toContain('{your link}');
		expect(f.mailed[0].body).not.toContain('Sam');
	});

	test('a missing Email Status column stops the run', () => {
		const p = people().map((r) => r.slice(0, 5));
		const f = fakes({ templates: templates('Send'), people: p });
		f.ctx.runWelcome();
		expect([f.gmail, f.writes]).toEqual([[], []]);
		expect(f.mailed[0].body).toContain('Email Status');
	});

	test('different time zones stop the run', () => {
		const f = fakes({ templates: templates('Send'), people: people(), sheetZone: 'Europe/London' });
		f.ctx.runWelcome();
		expect([f.gmail, f.writes]).toEqual([[], []]);
	});

	test('a refused address leaves that row unstamped, goes on, and logs no address', () => {
		const p = people();
		p.push(['Ana Diaz', '', 'ana@example.com', DONE, `${LINK}-8`, '']);
		const f = fakes({ templates: templates('Send'), people: p, failOn: 'sam@example.com' });
		f.ctx.runWelcome();
		expect(f.gmail.map((g) => g.to)).toEqual(['ana@example.com']);
		expect(f.writes.map((w) => w.row)).toEqual([3, 5, 8]);
		expect(f.logs.join('\n')).not.toContain('example.com');
		expect(f.mailed[0].body).toContain('rows 2');
	});

	test('the edit trigger acts only on People and skips non-Welcome columns', () => {
		const pHeader = ['Name', 'Priority', 'Status', 'Email Status', 'Next step', 'Phone', 'Email', 'Web app link', 'ID'];
		const pRows = [
			pHeader,
			['Sam Rivera', '', DONE, '', 'Call back', '2025550101', 'sam@example.com', LINK, 'p-1']
		];
		const f = fakes({ templates: templates('Draft'), people: pRows });
		const colOf = (h: string) => pHeader.indexOf(h) + 1;
		const editAt = (tab: string, row: number, col: number, nr = 1, nc = 1) => ({
			range: {
				getSheet: () => ({
					getName: () => tab,
					getLastColumn: () => f.sheets.People.values[0].length,
					getRange: (r: number, c: number, rows = 1, cols = 1) =>
						f.ctx.SpreadsheetApp.getActiveSpreadsheet().getSheetByName(tab).getRange(r, c, rows, cols)
				}),
				getRow: () => row,
				getLastRow: () => row + nr - 1,
				getColumn: () => col,
				getLastColumn: () => col + nc - 1
			}
		});
		f.ctx.onEditWelcome({ range: { getSheet: () => ({ getName: () => 'Shifts' }) } });
		expect(f.gmail).toEqual([]);
		expect(f.lockCalls()).toBe(0);
		f.ctx.onEditWelcome(editAt('People', 2, colOf('Next step')));
		expect(f.gmail).toEqual([]);
		expect(f.lockCalls()).toBe(0);
		f.ctx.onEditWelcome(editAt('People', 2, colOf('Status')));
		expect(f.gmail).toHaveLength(1);
		expect(f.lockCalls()).toBe(1);
	});

	test('onEditWelcome skips Email Error: No Email Address on Status edit pass while writing it on link edit or timed run', () => {
		const pHeader = ['Name', 'Phone', 'Email', 'Status', 'Web app link', 'Email Status', 'ID'];
		const pRows = [
			pHeader,
			['Test Ana', '2025550101', '', DONE, `${LINK}-1`, '', 'p-1'],
			['Test Ben', '2025550102', 'ben@example.com', DONE, '', '', 'p-2'],
			['Test Cy', '2025550103', 'cy@example.com', DONE, `${LINK}-3`, '', 'p-3'],
			['Test Dee', '2025550104', '', DONE, `${LINK}-4`, '', 'p-4']
		];
		const f = fakes({ templates: templates('Draft'), people: pRows });
		const peopleSheet = f.ctx.SpreadsheetApp.getActiveSpreadsheet().getSheetByName('People');
		const editRange = (r: number, c: number, nr = 1, nc = 1) => ({
			range: {
				getSheet: () => peopleSheet,
				getRow: () => r,
				getLastRow: () => r + nr - 1,
				getColumn: () => c,
				getLastColumn: () => c + nc - 1
			}
		});

		f.ctx.onEditWelcome(editRange(2, 4, 3, 1));
		expect(f.gmail.map((g) => g.to)).toEqual(['cy@example.com']);
		expect(f.sheets.People.values[1][5]).toBe(''); // edited blank-email row skipped on Status edit pass
		expect(f.sheets.People.values[2][5]).toBe('Email Error: Needs Web App Link');
		expect(f.sheets.People.values[3][5]).toBe('Welcome Sent');
		expect(f.sheets.People.values[4][5]).toBe('Email Error: No Email Address'); // unedited row still flagged

		// Edit on Web app link column (col 5) for row 2 writes No Email Address:
		f.ctx.onEditWelcome(editRange(2, 5, 1, 1));
		expect(f.sheets.People.values[1][5]).toBe('Email Error: No Email Address');

		// Clear row 2 Email Status and verify timed run writes it:
		f.sheets.People.values[1][5] = '';
		f.ctx.runWelcome();
		expect(f.sheets.People.values[1][5]).toBe('Email Error: No Email Address');
	});

	test('standalone WelcomeMain.js without EmailsMain.js succeeds on runWelcome and ignores Shifts, Sheet log, Places, and missing e without acquiring ScriptLock', () => {
		const f = fakes({ templates: templates('Draft'), people: people() });
		expect(() => f.ctx.onEditWelcome(undefined)).not.toThrow();
		expect(() => f.ctx.onEditWelcome({ range: { getSheet: () => ({ getName: () => 'Shifts' }) } })).not.toThrow();
		expect(() => f.ctx.onEditWelcome({ range: { getSheet: () => ({ getName: () => 'Sheet log' }) } })).not.toThrow();
		expect(() => f.ctx.onEditWelcome({ range: { getSheet: () => ({ getName: () => 'Places' }) } })).not.toThrow();
		expect(f.lockCalls()).toBe(0);
		expect(() => f.ctx.runWelcome()).not.toThrow();
		expect(f.lockCalls()).toBe(1);
		expect(f.gmail).toHaveLength(1);
		expect(
			f.logs.some((l) => /^timing runWelcome welcome=\d+ emails=\d+ sweep=\d+ filter=\d+ total=\d+$/.test(l))
		).toBe(true);
	});

	test('runWelcome calls spotsSweepTicked_ and vhqCheckFilterGaps_ inside the lock in order and logs timings', () => {
		const f = fakes({ templates: templates('Off'), people: people() });
		const order: string[] = [];
		f.ctx.emailsRunLocked_ = () => {
			order.push('emails');
		};
		f.ctx.spotsSweepTicked_ = () => {
			order.push('sweep');
			return 0;
		};
		f.ctx.vhqCheckFilterGaps_ = () => {
			order.push('filter');
		};
		f.ctx.runWelcome();
		expect(order).toEqual(['emails', 'sweep', 'filter']);
		expect(f.lockCalls()).toBe(1);
		expect(
			f.logs.some((l) => /^timing runWelcome welcome=\d+ emails=\d+ sweep=\d+ filter=\d+ total=\d+$/.test(l))
		).toBe(true);
	});

	test('runWelcome skips spotsSweepTicked_ and the filter check with a log line after 4 minutes', () => {
		const f = fakes({ templates: templates('Off'), people: people() });
		let now = 1_000_000;
		f.ctx.Date = { now: () => now };
		let sweepCalled = false;
		let filterCalled = false;
		f.ctx.emailsRunLocked_ = () => {
			now += 4 * 60 * 1000 + 500;
		};
		f.ctx.spotsSweepTicked_ = () => {
			sweepCalled = true;
		};
		f.ctx.vhqCheckFilterGaps_ = () => {
			filterCalled = true;
		};
		f.ctx.runWelcome();
		expect(sweepCalled).toBe(false);
		expect(filterCalled).toBe(false);
		expect(f.logs.some((l) => l.includes('skipped Display Shifts sweep'))).toBe(true);
		expect(f.logs.some((l) => l.includes('skipped filter check after 240500ms'))).toBe(true);
	});

	test('runWelcome catches vhqCheckFilterGaps_ errors by kind only', () => {
		const f = fakes({ templates: templates('Off'), people: people() });
		f.ctx.emailsRunLocked_ = () => {};
		f.ctx.vhqCheckFilterGaps_ = () => {
			const e = new Error('SecretFilterCellValue');
			e.name = 'TypeError';
			throw e;
		};
		expect(() => f.ctx.runWelcome()).not.toThrow();
		expect(f.logs.some((l) => l.includes('runWelcome filter check error: TypeError.'))).toBe(true);
		expect(f.logs.join('\n')).not.toContain('SecretFilterCellValue');
		expect(
			f.logs.some((l) => /^timing runWelcome welcome=\d+ emails=\d+ sweep=0 filter=\d+ total=\d+$/.test(l))
		).toBe(true);
	});

	test('onEditWelcome logs lock and pass timing lines for Welcome and emails passes', () => {
		const f = fakes({ templates: templates('Off'), people: people() });
		f.ctx.EMAILS_TABS = { shifts: 'Shifts', sheetLog: 'Sheet log' };
		f.ctx.emailsRunLocked_ = () => {};
		const colOf = (h: string) => f.sheets.People.values[0].indexOf(h) + 1;
		f.ctx.onEditWelcome({
			range: {
				getSheet: () => ({
					getName: () => 'People',
					getLastColumn: () => f.sheets.People.values[0].length,
					getRange: (r: number, c: number, rows = 1, cols = 1) =>
						f.ctx.SpreadsheetApp.getActiveSpreadsheet().getSheetByName('People').getRange(r, c, rows, cols)
				}),
				getRow: () => 2,
				getLastRow: () => 2,
				getColumn: () => colOf('Status'),
				getLastColumn: () => colOf('Status')
			}
		});
		expect(f.logs.some((l) => /^timing onEditWelcome pass=welcome lock=\d+ run=\d+$/.test(l))).toBe(true);

		f.ctx.onEditWelcome({
			range: {
				getSheet: () => ({ getName: () => 'Shifts' }),
				getRow: () => 2,
				getLastRow: () => 2,
				getColumn: () => 1,
				getLastColumn: () => 1
			}
		});
		expect(f.logs.some((l) => /^timing onEditWelcome pass=emails lock=\d+ run=\d+$/.test(l))).toBe(true);
	});

	test('migrateEmailStatusDryRun and migrateEmailStatus are retired no-ops', () => {
		const f = fakes({ templates: templates('Off'), people: people(HEADER_OLD) });
		f.ctx.migrateEmailStatusDryRun();
		f.ctx.migrateEmailStatus();
		expect(f.writes).toEqual([]);
		expect(f.noteWrites).toEqual([]);
		expect(f.validations).toEqual([]);
		expect(f.gmail).toEqual([]);
		expect(f.logs.join('\n')).toContain('retired');
	});

	describe('recipient guard', () => {
		const oneDue = () => [[...HEADER, 'ID'], ['Sam Rivera', '', 'sam@example.com', DONE, LINK, '', 'p-1']];

		describe('Draft Personal Welcome, called or not (Dom, 2026-12-27)', () => {
			const two = () => [
				[...HEADER, 'ID'],
				['Sam Rivera', '', 'sam@example.com', PERSONAL, LINK, 'Welcome Blast Sent', 'p-1'],
				['Alex Kim', '', 'alex@example.com', NO_CALL, `${LINK}-2`, '', 'p-2']
			];

			test('drafts for that person while everyone else\'s email sends, and says so in Email Status', () => {
				const f = fakes({ templates: templates('Send'), people: two() });
				f.ctx.runWelcome();
				expect(f.gmail.map((g) => [g.kind, g.to])).toEqual([['draft', 'sam@example.com'], ['sent', 'alex@example.com']]);
				expect(f.writes).toEqual([
					{ row: 2, col: 6, value: 'Welcome Blast Sent, Personal Email in Draft' },
					{ row: 3, col: 6, value: 'Welcome Sent' }
				]);
				f.ctx.runWelcome();
				f.sheets.People.values[1][3] = DONE;
				f.ctx.runWelcome();
				expect(f.gmail).toHaveLength(2);
			});

			const drafted = () => {
				const f = fakes({ templates: templates('Send'), people: two().slice(0, 2) });
				f.ctx.runWelcome();
				return { f, label: () => f.sheets.People.values[1][5], mail: f.gmailMessages };
			};

			test('the draft waits: the label stays, and nothing more is drafted', () => {
				const { f, label } = drafted();
				f.ctx.runWelcome();
				expect(label()).toBe('Welcome Blast Sent, Personal Email in Draft');
				expect(f.gmail).toHaveLength(1);
			});

			test('once the draft is sent, even with a new subject, the label says Personal Welcome Sent', () => {
				const { f, label, mail } = drafted();
				Object.assign(mail[0], { isDraft: false, subject: 'So glad you wrote' });
				f.ctx.runWelcome();
				expect(label()).toBe('Welcome Blast Sent, Personal Welcome Sent');
				expect(Object.keys(f.props).filter((k) => k.startsWith('welcomePersonalDraft:'))).toEqual([]);
				f.sheets.People.values[1][3] = DONE;
				f.ctx.runWelcome();
				expect(f.gmail).toHaveLength(1);
			});

			test('a deleted draft keeps its label, says so in the note, and is not drafted again until the label is cleared', () => {
				const { f, label, mail } = drafted();
				mail.length = 0;
				f.ctx.runWelcome();
				f.ctx.runWelcome();
				expect(label()).toBe('Welcome Blast Sent, Personal Email in Draft');
				expect(f.noteWrites.filter((n) => n.note.includes('no longer in Gmail Drafts'))).toHaveLength(1);
				expect(f.gmail).toHaveLength(1);
				f.sheets.People.values[1][5] = '';
				f.ctx.runWelcome();
				expect(f.gmail).toHaveLength(2);
			});

			test('another email to that person does not count as the draft being sent', () => {
				const { f, label, mail } = drafted();
				mail.push({ to: 'sam@example.com', subject: "You're booked", dateMs: Date.parse('2026-12-08T15:00:00Z'), isDraft: false });
				f.ctx.runWelcome();
				mail.shift();
				f.ctx.runWelcome();
				expect(label()).toBe('Welcome Blast Sent, Personal Email in Draft');
			});

			test('when Gmail does not answer, nothing changes, and no log line holds a name or address', () => {
				const { f, label } = drafted();
				f.setFailSearch(true);
				f.ctx.runWelcome();
				expect(label()).toBe('Welcome Blast Sent, Personal Email in Draft');
				expect(f.logs.join('\n')).not.toMatch(/Sam|sam@/);
				expect(JSON.stringify(f.props)).not.toMatch(/Sam|sam@/);
			});

			test('a used-up send quota does not hold back a draft', () => {
				const f = fakes({ templates: templates('Send'), people: two(), quota: 0 });
				f.ctx.runWelcome();
				expect(f.gmail.map((g) => [g.kind, g.to])).toEqual([['draft', 'sam@example.com']]);
			});

			test('Off still makes nothing', () => {
				const f = fakes({ templates: templates('Off'), people: two() });
				f.ctx.runWelcome();
				expect(f.gmail).toEqual([]);
				expect(f.writes).toEqual([]);
			});

			describe('changing Status to a Draft choice makes a new draft (Dom, 2026-12-28)', () => {
				const person = (status: string, label: string, over: { email?: string; link?: string } = {}) =>
					fakes({ templates: templates('Send'), people: [[...HEADER, 'ID'], ['Sam Rivera', '', over.email ?? 'sam@example.com', status, over.link ?? LINK, label, 'p-1']] });
				type Fake = ReturnType<typeof person>;
				const tab = (f: Fake) =>
					(f.ctx.SpreadsheetApp as { getActiveSpreadsheet(): { getSheetByName(n: string): unknown } }).getActiveSpreadsheet().getSheetByName('People');
				const pick = (f: Fake, value: string, oldValue?: string) => {
					f.sheets.People.values[1][3] = value;
					const range = { getSheet: () => tab(f), getRow: () => 2, getLastRow: () => 2, getColumn: () => 4, getLastColumn: () => 4 };
					f.ctx.onEditWelcome({ range, value, oldValue });
				};
				const label = (f: Fake) => f.sheets.People.values[1][5];
				const asks = (f: Fake) => Object.keys(f.props).filter((k) => k.startsWith('welcomeRedraft:'));

				test.each([
					[DONE, PERSONAL_DONE, 'Welcome Sent'],
					[DONT_WELCOME, PERSONAL_DONE, 'Welcome Sent'],
					[NO_CALL, PERSONAL, 'Welcome Sent'],
					[DONE, PERSONAL_DONE, 'Personal Welcome Sent'],
					[undefined, PERSONAL, 'Welcome Sent']
				])('from %s to %s for someone with %s: one draft, never sent by the script', (from, to, was) => {
					const f = person(from ?? '', was);
					pick(f, to, from);
					expect(f.gmail.map((g) => [g.kind, g.to])).toEqual([['draft', 'sam@example.com']]);
					expect(label(f)).toBe(`${was}, Personal Email in Draft`);
					expect(asks(f)).toEqual([]);
					f.ctx.runWelcome();
					f.ctx.runWelcome();
					expect(f.gmail).toHaveLength(1);
				});

				test('back to Send Welcome sends nothing, whether or not the draft was sent', () => {
					const f = person(DONE, 'Welcome Sent');
					pick(f, PERSONAL_DONE, DONE);
					pick(f, DONE, PERSONAL_DONE);
					f.ctx.runWelcome();
					Object.assign(f.gmailMessages[0], { isDraft: false });
					f.ctx.runWelcome();
					expect(label(f)).toBe('Welcome Sent, Personal Welcome Sent');
					pick(f, DONE, DONT_WELCOME);
					f.ctx.runWelcome();
					expect(f.gmail).toHaveLength(1);
				});

				test('Send Welcome picked before the draft could be made: no draft, no email, and the request is forgotten', () => {
					const f = person(DONE, 'Welcome Sent');
					f.props['welcomeRedraft:p-1'] = '1';
					f.ctx.runWelcome();
					expect(f.gmail).toEqual([]);
					expect(asks(f)).toEqual([]);
				});

				test('between the two Draft choices, no new draft', () => {
					const f = person(PERSONAL, 'Personal Welcome Sent');
					pick(f, PERSONAL_DONE, PERSONAL);
					expect(f.gmail).toEqual([]);
				});

				test('while the last draft still waits, no second one; once it was sent, a new one', () => {
					const f = person(DONE, 'Welcome Sent');
					pick(f, PERSONAL_DONE, DONE);
					pick(f, DONT_WELCOME, PERSONAL_DONE);
					pick(f, PERSONAL_DONE, DONT_WELCOME);
					expect(f.gmail).toHaveLength(1);
					expect(asks(f)).toEqual([]);
					Object.assign(f.gmailMessages[0], { isDraft: false });
					pick(f, DONT_WELCOME, PERSONAL_DONE);
					pick(f, PERSONAL_DONE, DONT_WELCOME);
					expect(f.gmail).toHaveLength(2);
					expect(label(f)).toBe('Welcome Sent, Personal Welcome Sent, Personal Email in Draft');
				});

				test('after the last draft was deleted, a new one, and the note no longer says it is gone', () => {
					const f = person(DONE, 'Welcome Sent');
					pick(f, PERSONAL_DONE, DONE);
					f.gmailMessages.length = 0;
					f.ctx.runWelcome();
					expect(f.noteWrites.at(-1)?.note).toContain('no longer in Gmail Drafts');
					pick(f, DONE, PERSONAL_DONE);
					pick(f, PERSONAL_DONE, DONE);
					expect(f.gmail).toHaveLength(2);
					expect(f.noteWrites.at(-1)?.note).not.toContain('no longer in Gmail Drafts');
				});

				test('Gmail failing keeps the request, and the next run makes the draft', () => {
					const f = person(DONE, 'Welcome Sent, Personal Email in Draft');
					f.props['welcomePersonalDraft:p-1'] = JSON.stringify({ at: 1, draft: 'gone', thread: 't-gone' });
					f.setFailSearch(true);
					pick(f, PERSONAL_DONE, DONE);
					expect(f.gmail).toEqual([]);
					expect(asks(f)).toHaveLength(1);
					f.setFailSearch(false);
					f.ctx.runWelcome();
					expect(f.gmail).toHaveLength(1);
				});

				test('without a Web app link: the error label, then the draft once it is filled', () => {
					const f = person(DONE, 'Welcome Sent', { link: '' });
					pick(f, PERSONAL_DONE, DONE);
					expect(f.gmail).toEqual([]);
					expect(label(f)).toBe('Welcome Sent, Email Error: Needs Web App Link');
					f.sheets.People.values[1][4] = LINK;
					f.ctx.runWelcome();
					expect(f.gmail.map((g) => g.kind)).toEqual(['draft']);
					expect(label(f)).toBe('Welcome Sent, Personal Email in Draft');
				});

				test('a paste over several people asks for nothing', () => {
					const f = person(PERSONAL_DONE, 'Welcome Sent');
					const range = { getSheet: () => tab(f), getRow: () => 2, getLastRow: () => 3, getColumn: () => 4, getLastColumn: () => 4 };
					f.ctx.onEditWelcome({ range });
					f.ctx.runWelcome();
					expect(f.gmail).toEqual([]);
				});

				test('no log line and no stored value holds a name or address', () => {
					const f = person(DONE, 'Welcome Sent');
					pick(f, PERSONAL_DONE, DONE);
					expect(f.logs.join('\n') + JSON.stringify(f.props)).not.toMatch(/Sam|sam@/);
				});
			});

			test('a run that stopped after the draft was made finishes the label and drafts nothing more', () => {
				const at = Date.parse('2026-12-08T13:50:00Z');
				const f = fakes({
					templates: templates('Send'),
					people: two().slice(0, 2),
					props: { 'welcomeSending:p-1': JSON.stringify({ at, mode: 'draft', stamp: '2026-12-08', outcome: 'drafted' }) }
				});
				f.ctx.runWelcome();
				expect(f.gmail).toEqual([]);
				expect(f.writes).toEqual([{ row: 2, col: 6, value: 'Welcome Blast Sent, Personal Email in Draft' }]);
			});
		});

		test('on live, sends the email and writes the Welcome Sent chip', () => {
			const f = fakes({ templates: templates('Send'), people: oneDue() });
			f.ctx.runWelcome();
			expect(f.gmail.map((g) => [g.kind, g.to])).toEqual([['sent', 'sam@example.com']]);
			expect(f.writes).toEqual([{ row: 2, col: 6, value: 'Welcome Sent' }]);
		});

		test('on a copy with the address on Audit settings, sends the email', () => {
			const f = fakes({
				templates: templates('Send'),
				people: oneDue(),
				spreadsheetId: 'copy-id',
				liveId: '',
				auditSettings: [['Allowed recipient'], ['sam@example.com']]
			});
			f.ctx.runWelcome();
			expect(f.gmail.map((g) => [g.kind, g.to])).toEqual([['sent', 'sam@example.com']]);
			expect(f.writes).toEqual([{ row: 2, col: 6, value: 'Welcome Sent' }]);
		});

		test('on a copy without the address, holds mail, skips Email Status write, and logs row without address', () => {
			const f = fakes({
				templates: templates('Send'),
				people: oneDue(),
				spreadsheetId: 'copy-id',
				liveId: '',
				auditSettings: [['Allowed recipient'], ['other@example.com']]
			});
			f.ctx.runWelcome();
			expect(f.gmail).toEqual([]);
			expect(f.writes).toEqual([]);
			expect(f.noteWrites).toEqual([]);
			expect(f.logs.some((l) => l.includes('row 2') && l.includes('recipient not allowed on this copy'))).toBe(true);
			expect(f.logs.join('\n')).not.toContain('sam@example.com');
		});

		test('on a copy with no Audit settings tab, holds mail and logs that the tab is missing', () => {
			const f = fakes({
				templates: templates('Send'),
				people: oneDue(),
				spreadsheetId: 'copy-id',
				liveId: ''
			});
			f.ctx.runWelcome();
			expect(f.gmail).toEqual([]);
			expect(f.writes).toEqual([]);
			expect(f.logs.some((l) => l.includes('no Audit settings tab'))).toBe(true);
		});

		test('in Draft mode on a copy without the address, creates no draft', () => {
			const f = fakes({
				templates: templates('Draft'),
				people: oneDue(),
				spreadsheetId: 'copy-id',
				liveId: '',
				auditSettings: [['Allowed recipient'], ['other@example.com']]
			});
			f.ctx.runWelcome();
			expect(f.gmail).toEqual([]);
			expect(f.writes).toEqual([]);
		});

		test('welcomeFail_ on a copy whose running account is not listed mails nothing and leaves welcomeFailureMailedOn unset', () => {
			const f = fakes({
				templates: templates('Send'),
				people: oneDue(),
				spreadsheetId: 'copy-id',
				liveId: '',
				me: 'runner@example.com',
				auditSettings: [['Allowed recipient'], ['sam@example.com']]
			});
			f.ctx.welcomeFail_('Something went wrong.');
			expect(f.mailed).toEqual([]);
			expect(f.props.welcomeFailureMailedOn).toBeUndefined();
		});

		test('welcomeFail_ on a copy when the running account is listed mails once', () => {
			const f = fakes({
				templates: templates('Send'),
				people: oneDue(),
				spreadsheetId: 'copy-id',
				liveId: '',
				me: 'runner@example.com',
				auditSettings: [['Allowed recipient'], ['runner@example.com']]
			});
			f.ctx.welcomeFail_('Something went wrong.');
			f.ctx.welcomeFail_('Something went wrong.');
			expect(f.mailed).toHaveLength(1);
			expect(f.mailed[0].to).toBe('runner@example.com');
			expect(f.props.welcomeFailureMailedOn).toBe('2026-12-08');
		});
	});

	describe('no duplicate sends and live row verification', () => {
		const oneDue = (id = 'p-1') => [
			[...HEADER, 'ID'],
			['Sam Rivera', '', 'sam@example.com', DONE, LINK, '', id]
		];
		const SECRETS = ['Sam', 'Rivera', 'Alex', 'Kim', 'sam@example.com', 'alex@example.com', LINK, 'Welcome, Sam', 'Welcome, Alex'];

		test('1. normal send writes the sending record before send, keeps exact cell writes/notes, and removes the record after flush', () => {
			let seenRecordDuringSend: string | undefined;
			const f = fakes({
				templates: templates('Send'),
				people: oneDue(),
				onBeforeSend: () => {
					seenRecordDuringSend = f.props['welcomeSending:p-1'];
				}
			});
			f.ctx.runWelcome();
			expect(seenRecordDuringSend).toBeDefined();
			const parsed = JSON.parse(seenRecordDuringSend!);
			expect(parsed).toEqual({ at: Date.parse('2026-12-08T14:00:00Z'), mode: 'send', stamp: '2026-12-08' });
			expect('outcome' in parsed).toBe(false);
			expect(f.props['welcomeSending:p-1']).toBeUndefined();
			expect(f.writes).toEqual([{ row: 2, col: 6, value: 'Welcome Sent' }]);
			expect(f.noteWrites).toEqual([{ row: 2, col: 6, note: 'Welcome sent 2026-12-08' }]);
			expect(f.propOps.filter((o) => o.op === 'setProperty' && o.key === 'welcomeSending:p-1')).toHaveLength(1);
			expect(f.propOps.filter((o) => o.op === 'deleteProperty' && o.key === 'welcomeSending:p-1')).toHaveLength(1);
			expect(f.gmailSearches).toEqual([]);
		});

		test('2. chip write fails five runs in a row, then works: one email total, exact chip/note, new alert wording, no record left', () => {
			let failCount = 5;
			const f = fakes({
				templates: templates('Send'),
				people: oneDue(),
				failWrite: () => failCount > 0
			});
			for (let run = 0; run < 5; run++) {
				f.ctx.runWelcome();
				failCount--;
				f.advanceMs(5 * 60 * 1000);
			}
			expect(f.gmail).toHaveLength(1);
			expect(f.writes).toEqual([]);
			expect(f.props['welcomeSending:p-1']).toBeDefined();
			expect(JSON.parse(f.props['welcomeSending:p-1']).outcome).toBe('sent');
			expect(f.mailed).toHaveLength(1);
			expect(f.mailed[0].body).toContain(
				'The Welcome email went for People rows 2, but Email Status could not be written. The script tries again on its next run and does not send them twice.'
			);
			expect(f.mailed[0].body).not.toContain('Gmail refused');

			// Sixth run succeeds (even with quota 0, since finishing an earlier run needs no mail quota) and uses original stamp.
			f.setToday('2026-12-09');
			f.setQuota(0);
			f.ctx.runWelcome();
			expect(f.gmail).toHaveLength(1);
			expect(f.writes).toEqual([{ row: 2, col: 6, value: 'Welcome Sent' }]);
			expect(f.noteWrites).toEqual([{ row: 2, col: 6, note: 'Welcome sent 2026-12-08' }]);
			expect(f.props['welcomeSending:p-1']).toBeUndefined();
			expect(f.logs.some((l) => l.includes('1 finished from an earlier run'))).toBe(true);
		});

		test('3. run dies right after send: Gmail has the message, so the next run writes the chip and sends nothing', () => {
			const f = fakes({
				templates: templates('Send'),
				people: oneDue(),
				onAfterSend: () => {
					throw new Error('simulated 6-minute kill');
				}
			});
			// Simulate uncatchable kill by throwing after send (record stays without outcome, message is in Gmail).
			f.ctx.runWelcome();
			expect(f.gmail).toHaveLength(1);
			expect(f.writes).toEqual([]);
			expect(f.props['welcomeSending:p-1']).toBeDefined();
			expect(JSON.parse(f.props['welcomeSending:p-1']).outcome).toBeUndefined();

			f.setOnAfterSend(undefined);
			f.setQuota(0);
			f.advanceMs(5 * 60 * 1000);
			f.ctx.runWelcome();
			expect(f.gmail).toHaveLength(1);
			expect(f.gmailSearches).toHaveLength(1);
			expect(f.gmailSearches[0].query).toMatch(/^in:sent to:sam@example\.com after:\d+$/);
			expect(f.writes).toEqual([{ row: 2, col: 6, value: 'Welcome Sent' }]);
			expect(f.noteWrites).toEqual([{ row: 2, col: 6, note: 'Welcome sent 2026-12-08' }]);
			expect(f.props['welcomeSending:p-1']).toBeUndefined();
			expect(f.logs.some((l) => l.includes('1 finished from an earlier run'))).toBe(true);
		});

		test('4. run dies before send: Gmail has nothing; waits under 3 minutes, sends once at 3+ minutes keeping first at', () => {
			const startMs = Date.parse('2026-12-08T14:00:00Z');
			const f = fakes({
				templates: templates('Send'),
				people: oneDue(),
				nowMs: startMs,
				props: {
					'welcomeSending:p-1': JSON.stringify({ at: startMs, mode: 'send', stamp: '2026-12-08' })
				}
			});
			// At 2m59s: Gmail has nothing -> wait, do not send, keep record.
			f.advanceMs(3 * 60 * 1000 - 1000);
			f.ctx.runWelcome();
			expect(f.gmail).toEqual([]);
			expect(f.writes).toEqual([]);
			expect(f.props['welcomeSending:p-1']).toBeDefined();

			// At 3m00s: sends once, keeping original `at` in the sending record before send.
			let seenAtDuringRetry: number | undefined;
			f.setOnBeforeSend(() => {
				seenAtDuringRetry = JSON.parse(f.props['welcomeSending:p-1']).at;
			});
			f.advanceMs(1000);
			f.ctx.runWelcome();
			expect(seenAtDuringRetry).toBe(startMs);
			expect(f.gmail).toHaveLength(1);
			expect(f.writes).toEqual([{ row: 2, col: 6, value: 'Welcome Sent' }]);
			expect(f.props['welcomeSending:p-1']).toBeUndefined();
		});

		test('5. Gmail search throws: nothing sent, record kept, recovers on a later run', () => {
			const startMs = Date.parse('2026-12-08T14:00:00Z');
			const f = fakes({
				templates: templates('Send'),
				people: oneDue(),
				nowMs: startMs + 5 * 60 * 1000,
				failSearch: true,
				props: {
					'welcomeSending:p-1': JSON.stringify({ at: startMs, mode: 'send', stamp: '2026-12-08' })
				},
				gmailMessages: [{ to: 'Sam Rivera <sam@example.com>', subject: 'Welcome,  sam', dateMs: startMs, isDraft: false }]
			});
			f.ctx.runWelcome();
			expect(f.gmail).toEqual([]);
			expect(f.writes).toEqual([]);
			expect(f.props['welcomeSending:p-1']).toBeDefined();
			expect(f.mailed).toEqual([]);

			// Next run Gmail search works -> finds the message, writes chip, sends nothing.
			f.setFailSearch(false);
			f.ctx.runWelcome();
			expect(f.gmail).toEqual([]);
			expect(f.writes).toEqual([{ row: 2, col: 6, value: 'Welcome Sent' }]);
			expect(f.props['welcomeSending:p-1']).toBeUndefined();
		});

		test('6. tab sorted during the run before send: email goes once to the right person and chip lands on their moved row', () => {
			const p = [
				[...HEADER, 'ID'],
				['Sam Rivera', '', 'sam@example.com', DONE, LINK, '', 'p-1'],
				['Alex Kim', '', 'alex@example.com', UNINTERESTED, `${LINK}-2`, '', 'p-2'],
				['Jo Park', '', 'jo@example.com', FORM, `${LINK}-3`, '', 'p-3']
			];
			let sorted = false;
			const f = fakes({
				templates: templates('Send'),
				people: p,
				onBeforeRead: (row, _col, rows, cols) => {
					// Sort whole rows right before the live row check reads row 2 (full row width).
					if (!sorted && row === 2 && rows === 1 && cols > 1) {
						sorted = true;
						const header = f.sheets.People.values[0];
						const body = f.sheets.People.values.slice(1).reverse();
						f.sheets.People.values = [header, ...body];
					}
				}
			});
			f.ctx.runWelcome();
			expect(sorted).toBe(true);
			expect(f.gmail).toHaveLength(1);
			expect(f.gmail[0].to).toBe('sam@example.com');
			// Sam moved from row 2 to row 4; only row 4 gets Welcome Sent.
			expect(f.writes).toEqual([{ row: 4, col: 6, value: 'Welcome Sent' }]);
			expect(f.sheets.People.values[1][5]).toBe('');
			expect(f.sheets.People.values[2][5]).toBe('');
			expect(f.sheets.People.values[3][5]).toBe('Welcome Sent');
		});

		test('7. person Status changed during the run: no email, no chip; next run plans afresh', () => {
			let mutated = false;
			const f = fakes({
				templates: templates('Send'),
				people: oneDue(),
				onBeforeRead: (row, _col, rows, cols) => {
					if (!mutated && row === 2 && rows === 1 && cols > 1) {
						mutated = true;
						f.sheets.People.values[1][3] = DONT_WELCOME;
					}
				}
			});
			f.ctx.runWelcome();
			expect(mutated).toBe(true);
			expect(f.gmail).toEqual([]);
			expect(f.writes).toEqual([]);
			expect(f.props['welcomeSending:p-1']).toBeUndefined();
			expect(f.logs.some((l) => l.includes('People row 2 changed during the run'))).toBe(true);

			// Next run sees Don't Welcome and sends nothing.
			f.ctx.runWelcome();
			expect(f.gmail).toEqual([]);
			expect(f.writes).toEqual([]);
		});

		test('8. a sending record for another People ID is ignored and does not block the due person', () => {
			const startMs = Date.parse('2026-12-08T14:00:00Z');
			const f = fakes({
				templates: templates('Send'),
				people: oneDue('p-1'),
				nowMs: startMs,
				props: {
					'welcomeSending:p-other': JSON.stringify({ at: startMs, mode: 'send', outcome: 'sent', stamp: '2026-12-08' })
				}
			});
			f.ctx.runWelcome();
			expect(f.gmail).toHaveLength(1);
			expect(f.gmail[0].to).toBe('sam@example.com');
			expect(f.writes).toEqual([{ row: 2, col: 6, value: 'Welcome Sent' }]);
			expect(f.props['welcomeSending:p-1']).toBeUndefined();
			expect(f.props['welcomeSending:p-other']).toBeDefined();
		});

		test('9. old records with nothing due for them are removed after 7 days, not before', () => {
			const dayMs = 24 * 60 * 60 * 1000;
			const startMs = Date.parse('2026-12-08T14:00:00Z');
			const f = fakes({
				templates: templates('Send'),
				people: [
					[...HEADER, 'ID'],
					['Sam Rivera', '', 'sam@example.com', DONE, LINK, '', 'p-1'],
					['Alex Kim', '', 'alex@example.com', DONE, `${LINK}-2`, '', 'p-2']
				],
				nowMs: startMs + 7 * dayMs - 60 * 1000,
				props: {
					'welcomeSending:p-old': JSON.stringify({ at: startMs, mode: 'send', outcome: 'sent', stamp: '2026-12-08' })
				}
			});
			// At 6d 23h 59m: still kept.
			f.ctx.runWelcome();
			expect(f.props['welcomeSending:p-old']).toBeDefined();

			// Make p-2 due again and advance past 7 days: p-old is removed in the single getProperties pass.
			f.sheets.People.values[2][5] = '';
			f.advanceMs(2 * 60 * 1000);
			f.ctx.runWelcome();
			expect(f.props['welcomeSending:p-old']).toBeUndefined();
		});

		test('10. no name, address, link or subject in any property or log line across normal, error, search-fail and row-changed paths', () => {
			const capturedProps: string[] = [];
			const startMs = Date.parse('2026-12-08T14:00:00Z');
			const f = fakes({
				templates: templates('Send'),
				people: [
					[...HEADER, 'ID'],
					['Sam Rivera', '', 'sam@example.com', DONE, LINK, '', 'p-1'],
					['Alex Kim', '', 'alex@example.com', DONE, `${LINK}-2`, '', 'p-2']
				],
				nowMs: startMs,
				failSearch: true,
				props: {
					'welcomeSending:p-2': JSON.stringify({ at: startMs - 5 * 60 * 1000, mode: 'send', stamp: '2026-12-08' })
				},
				onBeforeSend: () => {
					capturedProps.push(JSON.stringify(f.props));
				}
			});
			f.ctx.runWelcome();
			capturedProps.push(JSON.stringify(f.props));
			const allPropsText = capturedProps.join('\n');
			const allLogsText = f.logs.join('\n');
			for (const secret of SECRETS) {
				expect(allPropsText).not.toContain(secret);
				expect(allLogsText).not.toContain(secret);
			}
		});

		test('11. a row with no ID sends as today without writing a sending record', () => {
			const f = fakes({
				templates: templates('Send'),
				people: oneDue('')
			});
			let sendingPropsDuringSend: string[] = [];
			f.setOnBeforeSend(() => {
				sendingPropsDuringSend = Object.keys(f.props).filter((k) => k.startsWith('welcomeSending:'));
			});
			f.ctx.runWelcome();
			expect(sendingPropsDuringSend).toEqual([]);
			expect(f.gmail).toHaveLength(1);
			expect(f.writes).toEqual([{ row: 2, col: 6, value: 'Welcome Sent' }]);
		});

		test('12. draft mode finds the draft in drafts and ignores sent messages', () => {
			const startMs = Date.parse('2026-12-08T14:00:00Z');
			const f = fakes({
				templates: templates('Draft'),
				people: oneDue(),
				nowMs: startMs + 5 * 60 * 1000,
				props: {
					'welcomeSending:p-1': JSON.stringify({ at: startMs, mode: 'draft', stamp: '2026-12-08' })
				},
				gmailMessages: [{ to: 'sam@example.com', subject: 'Welcome, Sam', dateMs: startMs, isDraft: true }]
			});
			f.ctx.runWelcome();
			expect(f.gmail).toEqual([]);
			expect(f.gmailSearches).toHaveLength(1);
			expect(f.gmailSearches[0].query).toMatch(/^in:drafts to:sam@example\.com after:\d+$/);
			expect(f.writes).toEqual([{ row: 2, col: 6, value: 'Welcome Sent' }]);
			expect(f.noteWrites).toEqual([{ row: 2, col: 6, note: 'Welcome drafted 2026-12-08' }]);
			expect(f.props['welcomeSending:p-1']).toBeUndefined();
		});

		test('a sort during the run before an error chip writes nothing to the wrong row; the next run writes it to the right one', () => {
			const p = [
				[...HEADER, 'ID'],
				['Sam Rivera', '', '', DONE, LINK, '', 'p-1'],
				['Alex Kim', '', 'alex@example.com', UNINTERESTED, `${LINK}-2`, '', 'p-2']
			];
			let sorted = false;
			const f = fakes({
				templates: templates('Send'),
				people: p,
				onBeforeRead: (row, _col, rows, cols) => {
					if (!sorted && row === 2 && rows === 1 && cols > 1) {
						sorted = true;
						const header = f.sheets.People.values[0];
						f.sheets.People.values = [header, f.sheets.People.values[2], f.sheets.People.values[1]];
					}
				}
			});
			f.ctx.runWelcome();
			expect(sorted).toBe(true);
			expect(f.writes).toEqual([]);
			f.ctx.runWelcome();
			expect(f.gmail).toEqual([]);
			expect(f.writes).toEqual([{ row: 3, col: 6, value: 'Email Error: No Email Address' }]);
			expect(f.sheets.People.values[1][5]).toBe('');
			expect(f.sheets.People.values[2][5]).toBe('Email Error: No Email Address');
		});

		test('People sorted while the email is on its way: Email Status lands on the right person, and nothing goes twice', () => {
			const f = fakes({
				templates: templates('Send'),
				people: [
					[...HEADER, 'ID'],
					['Sam Rivera', '', 'sam@example.com', DONE, LINK, '', 'p-1'],
					['Alex Kim', '', 'alex@example.com', UNINTERESTED, `${LINK}-2`, '', 'p-2']
				],
				onBeforeSend: () => {
					const v = f.sheets.People.values;
					[v[1], v[2]] = [v[2], v[1]];
				}
			});
			f.ctx.runWelcome();
			f.setOnBeforeSend(undefined);
			f.advanceMs(5 * 60 * 1000);
			f.ctx.runWelcome();
			expect(f.gmail).toHaveLength(1);
			expect(f.sheets.People.values.slice(1).map((r) => [r[6], r[5]])).toEqual([['p-2', ''], ['p-1', 'Welcome Sent']]);
			expect(f.props['welcomeSending:p-1']).toBeUndefined();
		});

		test('an error chip that is already there costs no extra read of its row', () => {
			let wideReads = 0;
			const f = fakes({
				templates: templates('Send'),
				people: [[...HEADER, 'ID'], ['Sam Rivera', '', '', DONE, LINK, '', 'p-1']],
				onBeforeRead: (_row, _col, rows, cols) => {
					if (rows === 1 && cols > 1) wideReads++;
				}
			});
			f.ctx.runWelcome();
			expect(f.sheets.People.values[1][5]).toBe('Email Error: No Email Address');
			expect(wideReads).toBe(1);
			f.ctx.runWelcome();
			expect(wideReads).toBe(1);
		});

		test('clearing Email Status sends again, even when an earlier run stopped before it deleted its record', () => {
			const startMs = Date.parse('2026-12-08T14:00:00Z');
			const f = fakes({
				templates: templates('Send'),
				people: [[...HEADER, 'ID'], ['Sam Rivera', '', 'sam@example.com', DONE, LINK, 'Welcome Sent', 'p-1']],
				nowMs: startMs,
				props: { 'welcomeSending:p-1': JSON.stringify({ at: startMs - 60_000, mode: 'send', stamp: '2026-12-08', outcome: 'sent' }) }
			});
			f.ctx.runWelcome();
			expect(f.gmail).toEqual([]);
			expect(f.props['welcomeSending:p-1']).toBeUndefined();
			f.sheets.People.values[1][5] = '';
			f.ctx.runWelcome();
			expect(f.gmail).toHaveLength(1);
			expect(f.sheets.People.values[1][5]).toBe('Welcome Sent');
		});

		test('a property store error before a send leaves it for the next run with no alert; one after a send sends nothing twice', () => {
			const f = fakes({
				templates: templates('Send'),
				people: [[...HEADER, 'ID'], ['Sam Rivera', '', 'sam@example.com', DONE, LINK, '', 'p-1']]
			});
			const store = f.ctx.PropertiesService.getScriptProperties();
			let failing = 'set';
			f.ctx.PropertiesService.getScriptProperties = () => ({
				...store,
				setProperty: (k: string, v: string) => {
					if (failing === 'set' && k.startsWith('welcomeSending:')) throw new Error('store error');
					store.setProperty(k, v);
				},
				deleteProperty: (k: string) => {
					if (failing === 'delete' && k.startsWith('welcomeSending:')) throw new Error('store error');
					store.deleteProperty(k);
				}
			});
			f.ctx.runWelcome();
			expect([f.gmail, f.mailed]).toEqual([[], []]);
			failing = 'delete';
			f.ctx.runWelcome();
			expect(f.gmail).toHaveLength(1);
			expect(f.mailed).toEqual([]);
			expect(f.sheets.People.values[1][5]).toBe('Welcome Sent');
			failing = '';
			f.ctx.runWelcome();
			expect(f.gmail).toHaveLength(1);
			expect(f.props['welcomeSending:p-1']).toBeUndefined();
		});

		test('welcomeMailMessageMatches checks draft/sent flag, 1-minute date window, case-insensitive recipient, and collapsed-whitespace subject', () => {
			const since = Date.parse('2026-12-08T14:00:00Z');
			const base = { to: 'Sam Rivera <SAM@Example.com>', subject: '  welcome,   sam ', dateMs: since - 60000, isDraft: false };
			expect(fakes({ templates: templates('Off'), people: oneDue() }).ctx.welcomeMailMessageMatches(base, 'send', 'sam@example.com', 'Welcome, Sam', since)).toBe(true);
			const ctx = load();
			expect(ctx.welcomeMailMessageMatches({ ...base, isDraft: true }, 'send', 'sam@example.com', 'Welcome, Sam', since)).toBe(false);
			expect(ctx.welcomeMailMessageMatches({ ...base, isDraft: true }, 'draft', 'sam@example.com', 'Welcome, Sam', since)).toBe(true);
			expect(ctx.welcomeMailMessageMatches({ ...base, isDraft: false }, 'draft', 'sam@example.com', 'Welcome, Sam', since)).toBe(false);
			expect(ctx.welcomeMailMessageMatches({ ...base, dateMs: since - 60001 }, 'send', 'sam@example.com', 'Welcome, Sam', since)).toBe(false);
			expect(ctx.welcomeMailMessageMatches({ ...base, to: 'notsam@example.com' }, 'send', 'sam@example.com', 'Welcome, Sam', since)).toBe(false);
			expect(ctx.welcomeMailMessageMatches({ ...base, subject: 'Other subject' }, 'send', 'sam@example.com', 'Welcome, Sam', since)).toBe(false);
		});
	});

	describe('Ready for Individual Email checkbox', () => {
		const READY_HEADER = [
			'Name',
			'Phone',
			'Email',
			'Status',
			'Web app link',
			'Email Status',
			'Ready for Email Blast',
			'Ready for Individual Email',
			'ID'
		];
		const READY_COL = READY_HEADER.indexOf('Ready for Individual Email') + 1;
		const STATUS_COL = READY_HEADER.indexOf('Status') + 1;
		const EMAIL_COL = READY_HEADER.indexOf('Email') + 1;
		const LINK_COL = READY_HEADER.indexOf('Web app link') + 1;
		const STAMP_COL = READY_HEADER.indexOf('Email Status') + 1;
		const BLAST_COL = READY_HEADER.indexOf('Ready for Email Blast') + 1;

		type ReadyRow = {
			name?: string;
			phone?: string;
			email?: string;
			status?: string;
			link?: string;
			stamp?: string;
			blast?: unknown;
			ready?: unknown;
			id?: string;
		};

		const readyRow = (r: ReadyRow = {}) => [
			r.name ?? 'Sam Rivera',
			r.phone ?? '202-555-0101',
			r.email !== undefined ? r.email : 'sam@example.com',
			r.status !== undefined ? r.status : DONE,
			r.link !== undefined ? r.link : LINK,
			r.stamp !== undefined ? r.stamp : '',
			r.blast ?? false,
			r.ready !== undefined ? r.ready : false,
			r.id !== undefined ? r.id : 'p-1'
		];

		const editCell = (
			f: ReturnType<typeof fakes>,
			row: number,
			col: number,
			opts: { lastRow?: number; lastCol?: number; value?: unknown; oldValue?: unknown } = {}
		) => {
			const peopleSheet = f.ctx.SpreadsheetApp.getActiveSpreadsheet().getSheetByName('People');
			return {
				range: {
					getSheet: () => peopleSheet,
					getRow: () => row,
					getLastRow: () => opts.lastRow ?? row,
					getColumn: () => col,
					getLastColumn: () => opts.lastCol ?? col
				},
				...(opts.value !== undefined ? { value: opts.value } : {}),
				...(opts.oldValue !== undefined ? { oldValue: opts.oldValue } : {})
			};
		};

		const checkPlainPopup = (msg: string, secrets: string[]) => {
			expect(msg).not.toMatch(/[—–]/);
			expect(msg).not.toMatch(/\b(he|him|his|she|her|hers)\b/i);
			for (const s of secrets) expect(msg).not.toContain(s);
		};

		test('column missing and never seen: edit and timed run work as today without remembering the column', () => {
			const pEdit = [
				[...HEADER, 'ID'],
				['Sam Rivera', '', 'sam@example.com', DONE, LINK, '', 'p-1']
			];
			const fEdit = fakes({ templates: templates('Send'), people: pEdit });
			fEdit.ctx.onEditWelcome(editCell(fEdit, 2, 4, { value: DONE, oldValue: FORM }));
			expect(fEdit.gmail.map((g) => g.to)).toEqual(['sam@example.com']);
			expect(fEdit.sheets.People.values[1][5]).toBe('Welcome Sent');
			expect(fEdit.toasts).toEqual([]);
			expect(fEdit.props.welcomeReadyColSeen).toBeUndefined();

			const pTimed = [
				[...HEADER, 'ID'],
				['Alex Kim', '', 'alex@example.com', NO_CALL, `${LINK}-2`, '', 'p-2']
			];
			const fTimed = fakes({ templates: templates('Send'), people: pTimed });
			fTimed.ctx.runWelcome();
			expect(fTimed.gmail.map((g) => g.to)).toEqual(['alex@example.com']);
			expect(fTimed.sheets.People.values[1][5]).toBe('Welcome Sent');
			expect(fTimed.toasts).toEqual([]);
			expect(fTimed.props.welcomeReadyColSeen).toBeUndefined();
		});

		test('existing person with a Send Welcome status, unsent and unticked, on the first run after the column appears: nothing is sent, Email Status says why, and column is remembered', () => {
			const f = fakes({
				templates: templates('Send'),
				people: [
					READY_HEADER,
					readyRow({ name: 'Sam Rivera', email: 'sam@example.com', status: DONE, ready: false, id: 'p-1' }),
					readyRow({ name: 'Alex Kim', email: 'alex@example.com', status: NO_CALL, ready: false, id: 'p-2' }),
					readyRow({ name: 'Jo Park', email: '', status: DONE, link: '', ready: false, id: 'p-3' })
				]
			});
			f.ctx.runWelcome();
			expect(f.gmail).toEqual([]);
			for (const r of [1, 2, 3]) expect(f.sheets.People.values[r][STAMP_COL - 1]).toBe('Email Error: Not Ready for Individual Email');
			expect(f.writes).toHaveLength(3);
			f.ctx.runWelcome();
			expect(f.writes).toHaveLength(3);
			expect(f.toasts).toEqual([]);
			expect(f.props.welcomeReadyColSeen).toBeTruthy();
		});

		test('column present: Send Welcome Status alone sends nothing on edit or timed run, and hand Status edit shows the Not sent yet pop-up', () => {
			for (const status of [DONE, NO_CALL]) {
				const f = fakes({
					templates: templates('Send'),
					people: [READY_HEADER, readyRow({ status, ready: false })]
				});
				f.ctx.onEditWelcome(editCell(f, 2, STATUS_COL, { value: status, oldValue: FORM }));
				expect(f.gmail).toEqual([]);
				expect(f.writes).toHaveLength(1);
				expect(f.sheets.People.values[1][STAMP_COL - 1]).toBe('Email Error: Not Ready for Individual Email');
				expect(f.toasts).toHaveLength(1);
				expect(f.toasts[0].message).toBe('Not sent yet. Tick Ready for Individual Email to send it.');
				checkPlainPopup(f.toasts[0].message, ['Sam', 'Rivera', 'sam@example.com', LINK]);

				f.ctx.runWelcome();
				expect(f.gmail).toEqual([]);
				expect(f.writes).toHaveLength(1);
				expect(f.sheets.People.values[1][STAMP_COL - 1]).toBe('Email Error: Not Ready for Individual Email');
				expect(f.toasts).toHaveLength(1);
			}
		});

		test('the Not Ready error comes off when the box is ticked or the Status changes, and leaves other labels alone', () => {
			const NOT_READY = 'Email Error: Not Ready for Individual Email';
			const start = () => {
				const f = fakes({ templates: templates('Send'), people: [READY_HEADER, readyRow({ status: DONE, ready: false, stamp: '1 Onboarding form' })] });
				f.ctx.runWelcome();
				expect(f.sheets.People.values[1][STAMP_COL - 1]).toBe('1 Onboarding form, ' + NOT_READY);
				return f;
			};
			const ticked = start();
			ticked.sheets.People.values[1][READY_COL - 1] = true;
			ticked.ctx.runWelcome();
			expect(ticked.gmail).toHaveLength(1);
			expect(ticked.sheets.People.values[1][STAMP_COL - 1]).toContain('Welcome Sent');
			expect(ticked.sheets.People.values[1][STAMP_COL - 1]).not.toContain(NOT_READY);

			const changed = start();
			changed.sheets.People.values[1][STATUS_COL - 1] = UNINTERESTED;
			changed.ctx.runWelcome();
			expect(changed.gmail).toEqual([]);
			expect(changed.sheets.People.values[1][STAMP_COL - 1]).toBe('1 Onboarding form');

			const noEmail = start();
			noEmail.sheets.People.values[1][READY_COL - 1] = true;
			noEmail.sheets.People.values[1][READY_HEADER.indexOf('Email')] = '';
			noEmail.ctx.runWelcome();
			expect(noEmail.gmail).toEqual([]);
			expect(noEmail.sheets.People.values[1][STAMP_COL - 1]).toBe('1 Onboarding form, Email Error: No Email Address');
		});

		test('someone already emailed never gets the Not Ready error', () => {
			for (const stamp of ['Welcome Sent', 'Personal Email in Draft', 'Already onboarded']) {
				const f = fakes({ templates: templates('Send'), people: [READY_HEADER, readyRow({ status: DONE, ready: false, stamp })] });
				f.ctx.runWelcome();
				expect(f.sheets.People.values[1][STAMP_COL - 1]).toBe(stamp);
				expect(f.gmail).toEqual([]);
			}
		});

		test('Status changed by hand to Send Welcome shows no Not sent yet pop-up when already Welcome Sent, when box is ticked, or when Status is not Send Welcome', () => {
			const fSent = fakes({
				templates: templates('Send'),
				people: [READY_HEADER, readyRow({ status: DONE, stamp: 'Welcome Sent', ready: false })]
			});
			fSent.ctx.onEditWelcome(editCell(fSent, 2, STATUS_COL, { value: DONE, oldValue: NO_CALL }));
			expect(fSent.gmail).toEqual([]);
			expect(fSent.toasts).toEqual([]);

			const fDont = fakes({
				templates: templates('Send'),
				people: [READY_HEADER, readyRow({ status: DONT_WELCOME, ready: false })]
			});
			fDont.ctx.onEditWelcome(editCell(fDont, 2, STATUS_COL, { value: DONT_WELCOME, oldValue: FORM }));
			expect(fDont.toasts).toEqual([]);
		});

		test('order does not matter: Status then tick sends and unticks, from edit and from timed run', () => {
			// Edit path: Status first (not sent, pop-up), then tick (sends and unticks).
			const fEdit = fakes({
				templates: templates('Send'),
				people: [READY_HEADER, readyRow({ status: FORM, ready: false })]
			});
			fEdit.sheets.People.values[1][STATUS_COL - 1] = NO_CALL;
			fEdit.ctx.onEditWelcome(editCell(fEdit, 2, STATUS_COL, { value: NO_CALL, oldValue: FORM }));
			expect(fEdit.gmail).toEqual([]);
			expect(fEdit.toasts.map((t) => t.message)).toEqual(['Not sent yet. Tick Ready for Individual Email to send it.']);

			fEdit.sheets.People.values[1][READY_COL - 1] = true;
			fEdit.ctx.onEditWelcome(editCell(fEdit, 2, READY_COL, { value: 'TRUE', oldValue: 'FALSE' }));
			expect(fEdit.gmail.map((g) => [g.kind, g.to])).toEqual([['sent', 'sam@example.com']]);
			expect(fEdit.sheets.People.values[1][STAMP_COL - 1]).toBe('Welcome Sent');
			expect(fEdit.sheets.People.values[1][READY_COL - 1]).toBe(false);
			expect(fEdit.toasts).toHaveLength(1);

			// Timed run path: Status set then box ticked, caught by 5-minute run.
			const fTimed = fakes({
				templates: templates('Send'),
				people: [READY_HEADER, readyRow({ status: DONE, ready: true })]
			});
			fTimed.ctx.runWelcome();
			expect(fTimed.gmail.map((g) => [g.kind, g.to])).toEqual([['sent', 'sam@example.com']]);
			expect(fTimed.sheets.People.values[1][STAMP_COL - 1]).toBe('Welcome Sent');
			expect(fTimed.sheets.People.values[1][READY_COL - 1]).toBe(false);
		});

		test('order does not matter: tick already there then Status set to Send Welcome sends and unticks, from edit and from timed run', () => {
			// Edit path: box already ticked (e.g. ticked while mode was Off), then mode turned Send and Status edited.
			const fEdit = fakes({
				templates: templates('Off'),
				people: [READY_HEADER, readyRow({ status: FORM, ready: true })]
			});
			fEdit.ctx.onEditWelcome(editCell(fEdit, 2, READY_COL, { value: 'TRUE', oldValue: 'FALSE' }));
			expect(fEdit.gmail).toEqual([]);
			expect(fEdit.sheets.People.values[1][READY_COL - 1]).toBe(true);

			// Switch mode to Send and change Status by hand while tick is already there.
			fEdit.sheets['Email templates'].values[2][2] = 'Send';
			fEdit.sheets.People.values[1][STATUS_COL - 1] = DONE;
			fEdit.ctx.onEditWelcome(editCell(fEdit, 2, STATUS_COL, { value: DONE, oldValue: FORM }));
			expect(fEdit.gmail.map((g) => [g.kind, g.to])).toEqual([['sent', 'sam@example.com']]);
			expect(fEdit.sheets.People.values[1][STAMP_COL - 1]).toBe('Welcome Sent');
			expect(fEdit.sheets.People.values[1][READY_COL - 1]).toBe(false);
			expect(fEdit.toasts).toEqual([]);

			// Timed run path: tick already there and Status changed before the 5-minute run.
			const fTimed = fakes({
				templates: templates('Send'),
				people: [READY_HEADER, readyRow({ status: NO_CALL, ready: true })]
			});
			fTimed.ctx.runWelcome();
			expect(fTimed.gmail.map((g) => [g.kind, g.to])).toEqual([['sent', 'sam@example.com']]);
			expect(fTimed.sheets.People.values[1][STAMP_COL - 1]).toBe('Welcome Sent');
			expect(fTimed.sheets.People.values[1][READY_COL - 1]).toBe(false);
		});

		test('column disappears or is renamed after being seen: sends nothing, alerts once a day naming the heading, never falls back to Status alone', () => {
			const f = fakes({
				templates: templates('Send'),
				people: [READY_HEADER, readyRow({ status: DONE, ready: false })]
			});
			// Run 1 sees the column and remembers it.
			f.ctx.runWelcome();
			expect(f.gmail).toEqual([]);
			expect(f.props.welcomeReadyColSeen).toBeTruthy();

			// Column is renamed -> timed run sends nothing and alerts naming the heading.
			f.sheets.People.values[0] = [...READY_HEADER];
			f.sheets.People.values[0][READY_COL - 1] = 'Ready for Welcome';
			f.ctx.runWelcome();
			expect(f.gmail).toEqual([]);
			expect(f.mailed).toHaveLength(1);
			expect(f.mailed[0].body).toContain('Ready for Individual Email');
			expect(f.mailed[0].body).not.toMatch(/[—–]/);

			// Second run same day does not resend the alert, and edit trigger also sends nothing.
			f.ctx.runWelcome();
			f.ctx.onEditWelcome(editCell(f, 2, STATUS_COL, { value: DONE, oldValue: FORM }));
			expect(f.gmail).toEqual([]);
			expect(f.mailed).toHaveLength(1);

			// Column deleted completely -> still sends nothing (never falls back to Status alone).
			f.sheets.People.values = [
				[...HEADER, 'ID'],
				['Sam Rivera', '', 'sam@example.com', DONE, LINK, '', 'p-1']
			];
			f.setToday('2026-12-09');
			f.ctx.runWelcome();
			expect(f.gmail).toEqual([]);
			expect(f.mailed).toHaveLength(2);
			expect(f.mailed[1].body).toContain('Ready for Individual Email');

			// Edit to any column when column is missing after being seen still triggers the missing-column check.
			f.setToday('2026-12-10');
			f.ctx.onEditWelcome(editCell(f, 2, 2));
			expect(f.gmail).toEqual([]);
			expect(f.mailed).toHaveLength(3);
			expect(f.mailed[2].body).toContain('Ready for Individual Email');

			// Restoring the column resumes normal ticked-only behavior.
			f.sheets.People.values = [READY_HEADER, readyRow({ status: DONE, ready: true })];
			f.ctx.runWelcome();
			expect(f.gmail).toHaveLength(1);
			expect(f.sheets.People.values[1][READY_COL - 1]).toBe(false);
		});

		test('Draft Personal Welcome choices do not use the box and keep working as today, including asking for a new draft', () => {
			for (const personalStatus of [PERSONAL, PERSONAL_DONE]) {
				const f = fakes({
					templates: templates('Send'),
					people: [READY_HEADER, readyRow({ status: personalStatus, ready: false })]
				});
				f.ctx.runWelcome();
				expect(f.gmail.map((g) => [g.kind, g.to])).toEqual([['draft', 'sam@example.com']]);
				expect(f.sheets.People.values[1][STAMP_COL - 1]).toBe('Personal Email in Draft');
				expect(f.sheets.People.values[1][READY_COL - 1]).toBe(false);
			}

			// Missing link on an unticked Draft Personal Welcome row still writes the error chip as today.
			const fMissing = fakes({
				templates: templates('Send'),
				people: [READY_HEADER, readyRow({ status: PERSONAL, link: '', ready: false })]
			});
			fMissing.ctx.runWelcome();
			expect(fMissing.gmail).toEqual([]);
			expect(fMissing.sheets.People.values[1][STAMP_COL - 1]).toBe('Email Error: Needs Web App Link');

			// Ticking the box on an un-drafted Draft Personal Welcome row unticks with refusal pop-up and still creates the draft.
			const fTicked = fakes({
				templates: templates('Send'),
				people: [READY_HEADER, readyRow({ status: PERSONAL, ready: true })]
			});
			fTicked.ctx.onEditWelcome(editCell(fTicked, 2, READY_COL, { value: 'TRUE', oldValue: 'FALSE' }));
			expect(fTicked.gmail.map((g) => [g.kind, g.to])).toEqual([['draft', 'sam@example.com']]);
			expect(fTicked.sheets.People.values[1][STAMP_COL - 1]).toBe('Personal Email in Draft');
			expect(fTicked.sheets.People.values[1][READY_COL - 1]).toBe(false);
			expect(fTicked.toasts).toHaveLength(1);
			expect(fTicked.toasts[0].message).toMatch(/Draft Personal Welcome/i);

			// Asking for a new personal draft on hand Status edit works while box is unticked.
			const fRedraft = fakes({
				templates: templates('Send'),
				people: [READY_HEADER, readyRow({ status: DONE, stamp: 'Welcome Sent', ready: false })]
			});
			fRedraft.sheets.People.values[1][STATUS_COL - 1] = PERSONAL_DONE;
			fRedraft.ctx.onEditWelcome(editCell(fRedraft, 2, STATUS_COL, { value: PERSONAL_DONE, oldValue: DONE }));
			expect(fRedraft.gmail.map((g) => [g.kind, g.to])).toEqual([['draft', 'sam@example.com']]);
			expect(fRedraft.sheets.People.values[1][STAMP_COL - 1]).toBe('Welcome Sent, Personal Email in Draft');
			expect(fRedraft.toasts).toEqual([]);
		});

		test('box works like a button: refusals untick and show pop-up on edit, untick on timed run, and unticked rows are never refused', () => {
			const cases: [string, ReadyRow, RegExp][] = [
				['Status not a Send Welcome choice (Form)', { status: FORM, ready: true }, /Send Welcome/i],
				["Status not a Send Welcome choice (Don't Welcome)", { status: DONT_WELCOME, ready: true }, /Send Welcome/i],
				['Status not a Send Welcome choice (blank)', { status: '', ready: true }, /Send Welcome/i],
				['Status is Draft Personal Welcome', { status: PERSONAL, stamp: 'Personal Email in Draft', ready: true }, /Draft Personal Welcome/i],
				['already has Welcome Sent', { status: DONE, stamp: 'Welcome Sent', ready: true }, /already has a Welcome email/i],
				['already has Personal Welcome Sent', { status: NO_CALL, stamp: 'Personal Welcome Sent', ready: true }, /already has a Welcome email/i],
				['already has a personal draft waiting', { status: DONE, stamp: 'Personal Email in Draft', ready: true }, /draft/i]
			];
			for (const [_label, rowOver, pattern] of cases) {
				// Edit path: unticks and shows pop-up with why and what to do.
				const fEdit = fakes({
					templates: templates('Send'),
					people: [
						READY_HEADER,
						readyRow(rowOver),
						readyRow({ name: 'Alex Kim', email: 'alex@example.com', status: FORM, ready: false, id: 'p-2' }),
						readyRow({ name: 'Jo Park', email: 'jo@example.com', status: DONE, stamp: 'Welcome Sent', ready: false, id: 'p-3' })
					]
				});
				fEdit.ctx.onEditWelcome(editCell(fEdit, 2, READY_COL, { value: 'TRUE', oldValue: 'FALSE' }));
				expect(fEdit.gmail).toEqual([]);
				expect(fEdit.sheets.People.values[1][READY_COL - 1]).toBe(false);
				expect(fEdit.toasts).toHaveLength(1);
				expect(fEdit.toasts[0].message).toMatch(pattern);
				checkPlainPopup(fEdit.toasts[0].message, ['Sam', 'Rivera', 'sam@example.com', 'Alex', 'alex@example.com', LINK]);

				// Timed run path: unticks and sends nothing.
				const fTimed = fakes({
					templates: templates('Send'),
					people: [READY_HEADER, readyRow(rowOver)]
				});
				fTimed.ctx.runWelcome();
				expect(fTimed.gmail).toEqual([]);
				expect(fTimed.sheets.People.values[1][READY_COL - 1]).toBe(false);
			}
		});

		test('missing email or scheduling link: unticked rows get only the Not Ready error; ticked rows get error chips and stay ticked, then send automatically once filled', () => {
			const f = fakes({
				templates: templates('Send'),
				people: [
					READY_HEADER,
					readyRow({ name: 'Test Ana', email: '', status: DONE, link: `${LINK}-1`, ready: false, id: 'p-1' }),
					readyRow({ name: 'Test Ben', email: 'ben@example.com', status: NO_CALL, link: '', ready: false, id: 'p-2' }),
					readyRow({ name: 'Test Cy', email: '', status: DONE, link: `${LINK}-3`, ready: true, id: 'p-3' }),
					readyRow({ name: 'Test Dee', email: 'dee@example.com', status: NO_CALL, link: '', ready: true, id: 'p-4' })
				]
			});
			// Tick edit on row 4 (missing email) and row 5 (missing link): writes error chips immediately, leaves boxes ticked, no refusal pop-up.
			f.ctx.onEditWelcome(editCell(f, 4, READY_COL, { lastRow: 5 }));
			expect(f.gmail).toEqual([]);
			expect(f.toasts).toEqual([]);
			expect(f.sheets.People.values[1][STAMP_COL - 1]).toBe('Email Error: Not Ready for Individual Email');
			expect(f.sheets.People.values[2][STAMP_COL - 1]).toBe('Email Error: Not Ready for Individual Email');
			expect(f.sheets.People.values[3][STAMP_COL - 1]).toBe('Email Error: No Email Address');
			expect(f.sheets.People.values[3][READY_COL - 1]).toBe(true);
			expect(f.sheets.People.values[4][STAMP_COL - 1]).toBe('Email Error: Needs Web App Link');
			expect(f.sheets.People.values[4][READY_COL - 1]).toBe(true);

			// Timed run also leaves unticked rows with only the Not Ready error and keeps ticked rows ticked.
			f.ctx.runWelcome();
			expect(f.gmail).toEqual([]);
			expect(f.sheets.People.values[1][STAMP_COL - 1]).toBe('Email Error: Not Ready for Individual Email');
			expect(f.sheets.People.values[2][STAMP_COL - 1]).toBe('Email Error: Not Ready for Individual Email');
			expect(f.sheets.People.values[3][READY_COL - 1]).toBe(true);
			expect(f.sheets.People.values[4][READY_COL - 1]).toBe(true);

			// Fill missing email on Cy and missing link on Dee -> sends automatically, clears error chips, writes Welcome Sent, and unticks both!
			f.sheets.People.values[3][EMAIL_COL - 1] = 'cy@example.com';
			f.ctx.onEditWelcome(editCell(f, 4, EMAIL_COL));
			expect(f.gmail.map((g) => g.to)).toEqual(['cy@example.com']);
			expect(f.sheets.People.values[3][STAMP_COL - 1]).toBe('Welcome Sent');
			expect(f.sheets.People.values[3][READY_COL - 1]).toBe(false);

			f.sheets.People.values[4][LINK_COL - 1] = `${LINK}-4`;
			f.ctx.runWelcome();
			expect(f.gmail.map((g) => g.to)).toEqual(['cy@example.com', 'dee@example.com']);
			expect(f.sheets.People.values[4][STAMP_COL - 1]).toBe('Welcome Sent');
			expect(f.sheets.People.values[4][READY_COL - 1]).toBe(false);
		});

		test('send succeeds but untick throws: second run sends no second email and unticks cleanly, with no cell value logged', () => {
			let failUntick = true;
			const f = fakes({
				templates: templates('Send'),
				people: [READY_HEADER, readyRow({ status: DONE, ready: true })],
				failWrite: (_row, col) => failUntick && col === READY_COL
			});
			f.ctx.runWelcome();
			expect(f.gmail).toHaveLength(1);
			expect(f.sheets.People.values[1][STAMP_COL - 1]).toBe('Welcome Sent');
			expect(f.sheets.People.values[1][READY_COL - 1]).toBe(true);
			expect(f.props['welcomeSending:p-1']).toBeUndefined();
			expect(f.logs.join('\n')).not.toMatch(/Sam|Rivera|sam@|Secret Value/);

			// Second run after untick starts working again: sends nothing more and unticks the box.
			failUntick = false;
			f.ctx.runWelcome();
			expect(f.gmail).toHaveLength(1);
			expect(f.sheets.People.values[1][READY_COL - 1]).toBe(false);
		});

		test('send succeeds but Email Status write fails: second run finishes Welcome Sent and unticks without sending a second email', () => {
			let failStamp = true;
			const f = fakes({
				templates: templates('Send'),
				people: [READY_HEADER, readyRow({ status: DONE, ready: true })],
				failWrite: (_row, col) => failStamp && col === STAMP_COL
			});
			f.ctx.runWelcome();
			expect(f.gmail).toHaveLength(1);
			expect(f.sheets.People.values[1][STAMP_COL - 1]).toBe('');
			expect(f.sheets.People.values[1][READY_COL - 1]).toBe(true);
			expect(f.props['welcomeSending:p-1']).toBeDefined();

			failStamp = false;
			f.advanceMs(5 * 60 * 1000);
			f.ctx.runWelcome();
			expect(f.gmail).toHaveLength(1);
			expect(f.sheets.People.values[1][STAMP_COL - 1]).toBe('Welcome Sent');
			expect(f.sheets.People.values[1][READY_COL - 1]).toBe(false);
			expect(f.props['welcomeSending:p-1']).toBeUndefined();
		});

		test('box unticked between planning and sending: does not send', () => {
			let unticked = false;
			const f = fakes({
				templates: templates('Send'),
				people: [READY_HEADER, readyRow({ status: DONE, ready: true })],
				onBeforeRead: (row, _col, rows, cols) => {
					if (!unticked && row === 2 && rows === 1 && cols > 1) {
						unticked = true;
						f.sheets.People.values[1][READY_COL - 1] = false;
					}
				}
			});
			f.ctx.runWelcome();
			expect(unticked).toBe(true);
			expect(f.gmail).toEqual([]);
			expect(f.writes).toEqual([]);
		});

		test('box unticked while the email goes: the person still gets Welcome Sent, and a later tick sends no second email', () => {
			const f = fakes({
				templates: templates('Send'),
				people: [READY_HEADER, readyRow({ status: DONE, ready: true })],
				onBeforeRead: () => {
					if (f.gmail.length === 1) f.sheets.People.values[1][READY_COL - 1] = false;
				}
			});
			f.ctx.runWelcome();
			expect(f.gmail).toHaveLength(1);
			expect(f.sheets.People.values[1][STAMP_COL - 1]).toBe('Welcome Sent');
			expect(f.props['welcomeSending:p-1']).toBeUndefined();
		});

		test('a run stopped mid-send, then the box unticked and ticked again: Gmail is asked first, so no second email', () => {
			let failStamp = true;
			const f = fakes({
				templates: templates('Send'),
				people: [READY_HEADER, readyRow({ status: DONE, ready: true })],
				failWrite: (_row, col) => failStamp && col === STAMP_COL
			});
			f.ctx.runWelcome();
			expect(f.gmail).toHaveLength(1);
			failStamp = false;
			f.sheets.People.values[1][READY_COL - 1] = false;
			f.advanceMs(10 * 60 * 1000);
			f.ctx.runWelcome();
			f.ctx.runWelcome();
			expect(f.gmail).toHaveLength(1);
			f.sheets.People.values[1][READY_COL - 1] = true;
			f.ctx.runWelcome();
			expect(f.gmail).toHaveLength(1);
			expect(f.sheets.People.values[1][STAMP_COL - 1]).toBe('Welcome Sent');
		});

		test('row moving between planning and sending: duplicate or missing ID sends nothing; unique ID sort stamps and unticks the moved row', () => {
			// Duplicate ID + row moved between planning and sending -> does not send.
			let movedDup = false;
			const fDup = fakes({
				templates: templates('Send'),
				people: [
					READY_HEADER,
					readyRow({ name: 'Sam Rivera', email: 'sam@example.com', status: DONE, ready: true, id: 'dup-1' }),
					readyRow({ name: 'Alex Kim', email: 'alex@example.com', status: UNINTERESTED, ready: false, id: 'dup-1' })
				],
				onBeforeRead: (row, _col, rows, cols) => {
					if (!movedDup && row === 2 && rows === 1 && cols > 1) {
						movedDup = true;
						const v = fDup.sheets.People.values;
						[v[1], v[2]] = [v[2], v[1]];
					}
				}
			});
			fDup.ctx.runWelcome();
			expect(movedDup).toBe(true);
			expect(fDup.gmail).toEqual([]);
			expect(fDup.writes).toEqual([]);

			// No ID + row moved between planning and sending -> does not send.
			let movedNoId = false;
			const fNoId = fakes({
				templates: templates('Send'),
				people: [
					READY_HEADER,
					readyRow({ name: 'Sam Rivera', email: 'sam@example.com', status: DONE, ready: true, id: '' }),
					readyRow({ name: 'Alex Kim', email: 'alex@example.com', status: UNINTERESTED, ready: false, id: '' })
				],
				onBeforeRead: (row, _col, rows, cols) => {
					if (!movedNoId && row === 2 && rows === 1 && cols > 1) {
						movedNoId = true;
						const v = fNoId.sheets.People.values;
						[v[1], v[2]] = [v[2], v[1]];
					}
				}
			});
			fNoId.ctx.runWelcome();
			expect(movedNoId).toBe(true);
			expect(fNoId.gmail).toEqual([]);
			expect(fNoId.writes).toEqual([]);

			// Unique ID + whole-row sort while email is on its way -> Welcome Sent AND untick land on the moved row, never the old row.
			const fSorted = fakes({
				templates: templates('Send'),
				people: [
					READY_HEADER,
					readyRow({ name: 'Sam Rivera', email: 'sam@example.com', status: DONE, ready: true, id: 'p-1' }),
					readyRow({ name: 'Alex Kim', email: 'alex@example.com', status: UNINTERESTED, ready: false, id: 'p-2' })
				],
				onBeforeSend: () => {
					const v = fSorted.sheets.People.values;
					[v[1], v[2]] = [v[2], v[1]];
				}
			});
			fSorted.ctx.runWelcome();
			expect(fSorted.gmail).toHaveLength(1);
			expect(fSorted.sheets.People.values[1][STAMP_COL - 1]).toBe('');
			expect(fSorted.sheets.People.values[1][READY_COL - 1]).toBe(false);
			expect(fSorted.sheets.People.values[2][STAMP_COL - 1]).toBe('Welcome Sent');
			expect(fSorted.sheets.People.values[2][READY_COL - 1]).toBe(false);
		});

		test('edit to Ready for Individual Email starts the Welcome pass and ignores non-Welcome columns like Ready for Email Blast', () => {
			const f = fakes({
				templates: templates('Send'),
				people: [READY_HEADER, readyRow({ status: DONE, ready: true })]
			});
			f.ctx.onEditWelcome(editCell(f, 2, BLAST_COL));
			expect(f.gmail).toEqual([]);
			expect(f.lockCalls()).toBe(0);

			f.ctx.onEditWelcome(editCell(f, 2, READY_COL, { value: 'TRUE', oldValue: 'FALSE' }));
			expect(f.gmail).toHaveLength(1);
			expect(f.lockCalls()).toBe(1);
			expect(f.sheets.People.values[1][READY_COL - 1]).toBe(false);
		});

		test('tick on a filtered or sorted sheet acts on the right person', () => {
			const f = fakes({
				templates: templates('Send'),
				people: [
					READY_HEADER,
					readyRow({ name: 'Avery One', email: 'avery@example.com', status: DONE, ready: false, id: 'p-1' }),
					readyRow({ name: 'Blake Two', email: 'blake@example.com', status: FORM, ready: false, id: 'p-2' }),
					readyRow({ name: 'Casey Three', email: 'casey@example.com', status: NO_CALL, ready: false, id: 'p-3' }),
					readyRow({ name: 'Devon Four', email: 'devon@example.com', status: DONE, ready: true, id: 'p-4' })
				]
			});
			// Row 5 (Devon Four) is ticked while earlier rows are hidden/filtered or sorted above it.
			f.ctx.onEditWelcome(editCell(f, 5, READY_COL, { value: 'TRUE', oldValue: 'FALSE' }));
			expect(f.gmail.map((g) => g.to)).toEqual(['devon@example.com']);
			expect(f.sheets.People.values[1][STAMP_COL - 1]).toBe('Email Error: Not Ready for Individual Email');
			expect(f.sheets.People.values[3][STAMP_COL - 1]).toBe('Email Error: Not Ready for Individual Email');
			expect(f.sheets.People.values[4][STAMP_COL - 1]).toBe('Welcome Sent');
			expect(f.sheets.People.values[4][READY_COL - 1]).toBe(false);
		});

		test('ticks arrive as true or text TRUE from a paste; anything else is not ticked', () => {
			const f = fakes({
				templates: templates('Send'),
				people: [
					READY_HEADER,
					readyRow({ name: 'Sam One', email: 'sam@example.com', status: DONE, ready: true, id: 'p-1' }),
					readyRow({ name: 'Alex Two', email: 'alex@example.com', status: NO_CALL, ready: 'TRUE', id: 'p-2' }),
					readyRow({ name: 'Jo Three', email: 'jo@example.com', status: DONE, ready: 'FALSE', id: 'p-3' }),
					readyRow({ name: 'Lee Four', email: 'lee@example.com', status: DONE, ready: 'yes', id: 'p-4' }),
					readyRow({ name: 'Max Five', email: 'max@example.com', status: DONE, ready: 1, id: 'p-5' }),
					readyRow({ name: 'Kim Six', email: 'kim@example.com', status: FORM, ready: 'yes', id: 'p-6' })
				]
			});
			f.ctx.onEditWelcome(editCell(f, 2, READY_COL, { lastRow: 7 }));
			expect(f.gmail.map((g) => g.to)).toEqual(['sam@example.com', 'alex@example.com']);
			expect(f.sheets.People.values[1][READY_COL - 1]).toBe(false);
			expect(f.sheets.People.values[2][READY_COL - 1]).toBe(false);
			expect(f.sheets.People.values[3][STAMP_COL - 1]).toBe('Email Error: Not Ready for Individual Email');
			expect(f.sheets.People.values[4][STAMP_COL - 1]).toBe('Email Error: Not Ready for Individual Email');
			expect(f.sheets.People.values[5][STAMP_COL - 1]).toBe('Email Error: Not Ready for Individual Email');
			// Non-tick value on wrong-status row is not treated as a tick and not refused.
			expect(f.sheets.People.values[6][READY_COL - 1]).toBe('yes');
			expect(f.toasts).toEqual([]);
		});

		test('pasting several ticks at once judges each row by itself and shows one pop-up summing refusals by count', () => {
			const f = fakes({
				templates: templates('Send'),
				people: [
					READY_HEADER,
					readyRow({ name: 'Sam Send', email: 'sam@example.com', status: DONE, ready: true, id: 'p-1' }),
					readyRow({ name: 'Alex Form', email: 'alex@example.com', status: FORM, ready: 'TRUE', id: 'p-2' }),
					readyRow({ name: 'Jo Unint', email: 'jo@example.com', status: UNINTERESTED, ready: true, id: 'p-3' }),
					readyRow({ name: 'Lee Sent', email: 'lee@example.com', status: DONE, stamp: 'Welcome Sent', ready: true, id: 'p-4' }),
					readyRow({ name: 'Max Draft', email: 'max@example.com', status: NO_CALL, stamp: 'Personal Email in Draft', ready: true, id: 'p-5' }),
					readyRow({ name: 'Kim NoLink', email: 'kim@example.com', status: DONE, link: '', ready: true, id: 'p-6' })
				]
			});
			f.ctx.onEditWelcome(editCell(f, 2, READY_COL, { lastRow: 7 }));
			expect(f.gmail.map((g) => g.to)).toEqual(['sam@example.com']);
			expect(f.sheets.People.values[1][STAMP_COL - 1]).toBe('Welcome Sent');
			expect(f.sheets.People.values[1][READY_COL - 1]).toBe(false);
			// Refused rows are all unticked.
			expect(f.sheets.People.values[2][READY_COL - 1]).toBe(false);
			expect(f.sheets.People.values[3][READY_COL - 1]).toBe(false);
			expect(f.sheets.People.values[4][READY_COL - 1]).toBe(false);
			expect(f.sheets.People.values[5][READY_COL - 1]).toBe(false);
			// Missing-link row gets error chip and stays ticked.
			expect(f.sheets.People.values[6][STAMP_COL - 1]).toBe('Email Error: Needs Web App Link');
			expect(f.sheets.People.values[6][READY_COL - 1]).toBe(true);
			// One pop-up sums up all 4 refusals by count, with no names, emails, links, em dashes or gendered pronouns.
			expect(f.toasts).toHaveLength(1);
			expect(f.toasts[0].message).toContain('4 not sent');
			expect(f.toasts[0].message).toContain('2');
			expect(f.toasts[0].message).toContain('1');
			checkPlainPopup(f.toasts[0].message, ['Sam', 'Alex', 'Jo', 'Lee', 'Max', 'Kim', 'example.com', LINK]);
		});

		test('Welcome mode Off: nothing is sent, ticks stay as they are, and no pop-ups show on edit or timed run', () => {
			const f = fakes({
				templates: templates('Off'),
				people: [
					READY_HEADER,
					readyRow({ name: 'Sam One', email: 'sam@example.com', status: DONE, ready: true, id: 'p-1' }),
					readyRow({ name: 'Alex Two', email: 'alex@example.com', status: FORM, ready: true, id: 'p-2' }),
					readyRow({ name: 'Jo Three', email: 'jo@example.com', status: DONE, ready: false, id: 'p-3' })
				]
			});
			f.ctx.onEditWelcome(editCell(f, 2, READY_COL, { lastRow: 3 }));
			f.ctx.onEditWelcome(editCell(f, 4, STATUS_COL, { value: DONE, oldValue: FORM }));
			f.ctx.runWelcome();
			expect(f.gmail).toEqual([]);
			expect(f.writes).toEqual([]);
			expect(f.toasts).toEqual([]);
			expect(f.sheets.People.values[1][READY_COL - 1]).toBe(true);
			expect(f.sheets.People.values[2][READY_COL - 1]).toBe(true);
			expect(f.sheets.People.values[3][READY_COL - 1]).toBe(false);
		});

		test('Draft mode with column present: ticked Send Welcome row drafts and unticks', () => {
			const f = fakes({
				templates: templates('Draft'),
				people: [READY_HEADER, readyRow({ status: DONE, ready: true })]
			});
			f.ctx.onEditWelcome(editCell(f, 2, READY_COL, { value: 'TRUE', oldValue: 'FALSE' }));
			expect(f.gmail.map((g) => [g.kind, g.to])).toEqual([['draft', 'sam@example.com']]);
			expect(f.sheets.People.values[1][STAMP_COL - 1]).toBe('Welcome Sent');
			expect(f.sheets.People.values[1][READY_COL - 1]).toBe(false);
		});

		test('Core helpers: welcomeReadyColumn, welcomeIsTicked, welcomeEditTouches, dueRows, welcomeRefusalReason, welcomeRefusalToast, welcomeCompareCols', () => {
			expect(core.WELCOME_READY_HEADER).toBe('Ready for Individual Email');
			expect(core.WELCOME_UNTICKED_TOAST).toBe('Not sent yet. Tick Ready for Individual Email to send it.');
			expect(core.welcomeReadyColumn(HEADER)).toBe(-1);
			expect(core.welcomeReadyColumn(['Name', '  ready for individual email '])).toBe(1);

			expect(core.welcomeIsTicked(true)).toBe(true);
			expect(core.welcomeIsTicked('TRUE')).toBe(true);
			expect(core.welcomeIsTicked(' true ')).toBe(true);
			for (const notTicked of [false, 'FALSE', 'false', '', ' ', null, undefined, 1, '1', 'yes', 'x']) {
				expect(core.welcomeIsTicked(notTicked)).toBe(false);
			}

			expect(core.welcomeEditTouches(READY_HEADER, READY_COL, READY_COL)).toBe(true);
			expect(core.welcomeEditTouches(READY_HEADER, BLAST_COL, BLAST_COL)).toBe(false);
			expect(core.welcomeEditTouches(HEADER, 2, 2, false)).toBe(false);
			expect(core.welcomeEditTouches(HEADER, 2, 2, true)).toBe(true);

			const cols = core.findColumns(READY_HEADER);
			const rIdx = core.welcomeReadyColumn(READY_HEADER);
			expect(core.welcomeCompareCols(cols, 8, -1)).not.toContain(rIdx);
			expect(core.welcomeCompareCols(cols, 8, rIdx)).toContain(rIdx);

			expect(core.dueRows([readyRow({ status: DONE, ready: false })], cols, undefined, undefined, rIdx)).toEqual(['skip']);
			expect(core.dueRows([readyRow({ status: DONE, ready: true })], cols, undefined, undefined, rIdx)).toEqual(['send']);
			expect(core.dueRows([readyRow({ status: NO_CALL, ready: 'TRUE' })], cols, undefined, undefined, rIdx)).toEqual(['send']);
			expect(core.dueRows([readyRow({ status: DONE, email: '', ready: false })], cols, undefined, undefined, rIdx)).toEqual(['skip']);
			expect(core.dueRows([readyRow({ status: DONE, email: '', ready: true })], cols, undefined, undefined, rIdx)).toEqual(['missing-email']);
			expect(core.dueRows([readyRow({ status: PERSONAL, ready: false })], cols, undefined, undefined, rIdx)).toEqual(['send']);

			expect(core.welcomeRefusalReason(readyRow({ status: FORM, ready: false }), cols, rIdx)).toBe('');
			expect(core.welcomeRefusalReason(readyRow({ status: FORM, ready: true }), cols, rIdx)).toBe('wrong-status');
			expect(core.welcomeRefusalReason(readyRow({ status: PERSONAL, ready: true }), cols, rIdx)).toBe('draft-choice');
			expect(core.welcomeRefusalReason(readyRow({ status: DONE, stamp: 'Welcome Sent', ready: true }), cols, rIdx)).toBe('already-sent');
			expect(core.welcomeRefusalReason(readyRow({ status: DONE, stamp: 'Personal Welcome Sent', ready: true }), cols, rIdx)).toBe('already-sent');
			expect(core.welcomeRefusalReason(readyRow({ status: DONE, stamp: 'Personal Email in Draft', ready: true }), cols, rIdx)).toBe('draft-waiting');
			expect(core.welcomeRefusalReason(readyRow({ status: DONE, stamp: 'Email Blast Sent', ready: true }), cols, rIdx)).toBe('');
			expect(core.welcomeRefusalReason(readyRow({ status: DONE, email: '', ready: true }), cols, rIdx)).toBe('');

			expect(core.welcomeRefusalToast([])).toBe('');
			for (const single of ['wrong-status', 'draft-choice', 'already-sent', 'draft-waiting']) {
				const msg = core.welcomeRefusalToast([single]);
				expect(msg.length).toBeGreaterThan(10);
				checkPlainPopup(msg, ['Sam', 'example.com']);
				const multiSame = core.welcomeRefusalToast([single, single]);
				expect(multiSame).toContain('2 not sent');
				checkPlainPopup(multiSame, ['Sam', 'example.com']);
			}
		});
	});
});

describe('installTriggers', () => {
	function install(opts: { people?: unknown[][]; formulas?: string[]; props?: Record<string, string> } = {}) {
		const events: string[] = [];
		const writes: { row: number; col: number; values: unknown[][] }[] = [];
		const logs: string[] = [];
		const gmail: string[] = [];
		const props: Record<string, string> = { ...(opts.props ?? {}) };
		const values = opts.people ?? [HEADER];
		const trigger = (fn: string) => ({ getHandlerFunction: () => fn });
		const builder = (fn: string) => ({
			forSpreadsheet: () => ({ onEdit: () => ({ create: () => events.push(`${fn} on edit`) }) }),
			timeBased: () => ({ everyMinutes: (n: number) => ({ create: () => events.push(`${fn} every ${n}`) }) })
		});
		const people = {
			getName: () => 'People',
			getDataRange: () => ({ getValues: () => values.map((r) => [...r]) }),
			getRange: (row: number, col: number, rows = 1) => ({
				getFormulas: () => Array.from({ length: rows }, (_, i) => [opts.formulas?.[row - 2 + i] ?? '']),
				setValues: (v: unknown[][]) => {
					events.push('baseline write');
					writes.push({ row, col, values: v });
				},
				setValue: () => {
					throw new Error('setValue is not used by the baseline');
				}
			})
		};
		const ctx = load(
			{
				console: { log: (t: string) => logs.push(t) },
				ScriptApp: {
					getProjectTriggers: () => [trigger('runWelcome'), trigger('onFormSubmit'), trigger('onEditWelcome')],
					deleteTrigger: (t: { getHandlerFunction(): string }) => events.push(`delete ${t.getHandlerFunction()}`),
					newTrigger: builder
				},
				SpreadsheetApp: {
					getActiveSpreadsheet: () => ({ getSheetByName: (n: string) => (n === 'People' ? people : null) }),
					flush: () => {}
				},
				Session: { getScriptTimeZone: () => 'America/New_York' },
				Utilities: { formatDate: () => '2026-12-08' },
				PropertiesService: {
					getScriptProperties: () => ({
						getProperty: (k: string) => props[k] ?? null,
						setProperty: (k: string, v: string) => (props[k] = v)
					})
				},
				GmailApp: { sendEmail: () => gmail.push('sent'), createDraft: () => gmail.push('draft') },
				MailApp: { sendEmail: () => gmail.push('mail') }
			},
			true
		) as unknown as { installTriggers(): void };
		ctx.installTriggers();
		return { events, writes, logs, gmail, props };
	}

	test('removes only its own triggers, then adds the edit and five-minute triggers', () => {
		const r = install();
		expect(r.events).toEqual([
			'delete runWelcome',
			'delete onEditWelcome',
			'onEditWelcome on edit',
			'runWelcome every 5'
		]);
	});

	test('baseline is retired: installTriggers marks welcomeBaselineDone without writing People or emailing anyone', () => {
		const rows = [
			HEADER,
			['Test Volunteer', '', 'test@example.com', DONE, LINK, ''],
			['Test Two', '', '', DONE, '', '4 Booked']
		];
		const r = install({ people: rows });
		expect(r.writes).toEqual([]);
		expect(r.gmail).toEqual([]);
		expect(r.props.welcomeBaselineDone).toBe('2026-12-08');
		expect(r.logs.join('\n')).toContain('retired');
	});

	test('skips the baseline once welcomeBaselineDone is set', () => {
		const rows = [HEADER, ['Test Volunteer', '', 'test@example.com', DONE, LINK, '']];
		const r = install({ people: rows, props: { welcomeBaselineDone: '2026-12-01' } });
		expect(r.writes).toEqual([]);
		expect(r.props.welcomeBaselineDone).toBe('2026-12-01');
		expect(r.events).toContain('runWelcome every 5');
	});
});

describe('the recipient guard rule', () => {
	test('allows any address on the live workbook when liveId matches spreadsheetId', () => {
		expect(core.mailAllowed({ spreadsheetId: 'id-1', liveId: 'id-1', allowed: [] }, 'a@example.com')).toBe(true);
	});

	test('on a copy, allows only listed addresses (trimmed, lowercased) and rejects empty or mixed lists', () => {
		const gate = { spreadsheetId: 'id-2', liveId: '', allowed: ['dom@hey.example'] };
		expect(core.mailAllowed(gate, ' Dom@HEY.example ')).toBe(true);
		expect(core.mailAllowed(gate, 'a@example.com')).toBe(false);
		expect(core.mailAllowed(gate, 'dom@hey.example, a@example.com')).toBe(false);
		expect(core.mailAllowed(gate, '')).toBe(false);
		expect(core.mailAllowed(gate, null)).toBe(false);
	});

	test('on a copy with no Audit settings tab or blank liveId, every address is refused', () => {
		expect(core.mailAllowed({ spreadsheetId: 'id-2', liveId: '', allowed: [] }, 'dom@hey.example')).toBe(false);
		expect(core.mailAllowed({ spreadsheetId: '', liveId: '  ', allowed: [] }, 'dom@hey.example')).toBe(false);
	});

	test('alertRecipients adds one plain copy address, and otherwise leaves the account on its own', () => {
		const to = (alertCopyTo: unknown) =>
			core.alertRecipients({ spreadsheetId: 'id-1', liveId: 'id-1', allowed: [], alertCopyTo }, 'Runner@example.com');
		expect(to(' Copy@example.com ')).toBe('Runner@example.com,copy@example.com');
		for (const none of [undefined, '', '  ', 'copy', 'a@example.com,b@example.com', 'runner@example.com']) {
			expect(to(none)).toBe('Runner@example.com');
		}
	});

	test('headingAlertWords names the row a moved heading row is in, and gives Undo as the only fix', () => {
		const rows = [['2026-12-12', '10am'], ['2026-12-13', '11am'], [' date ', 'START'], ['2026-12-14', '9am']];
		const words = core.headingAlertWords('Shifts', ['Date', 'Start'], rows, 'shift emails');
		expect(words).toContain('The heading row on Shifts has moved. It is in row 3 and it has to be in row 1.');
		expect(words).toContain('no shift emails go out');
		expect(words).toContain('Undo');
		expect(words).toContain('Do not drag rows');
		expect(words).not.toContain('2026-12-12');
	});

	test('headingAlertWords names a heading that is gone, and never guesses a row from one word', () => {
		const one = core.headingAlertWords('People', ['Status'], [['Name'], ['Status']], 'Welcome emails');
		expect(one).toContain('Row 1 of People is missing this heading: Status.');
		expect(one).toContain('no Welcome emails go out');
		expect(one).not.toContain('has moved');
		const two = core.headingAlertWords('Shifts', ['Date', 'Start'], [['Location'], ['Date']], 'shift emails');
		expect(two).toContain('Row 1 of Shifts is missing these headings: Date, Start.');
	});

	test('readAllowedRecipients reads column A from row 2 down and keeps only email-shaped values', () => {
		expect([
			...core.readAllowedRecipients([
				['Allowed recipient'],
				['  Dom@HEY.example '],
				['ask Dom'],
				[''],
				['x@example.com']
			])
		]).toEqual(['dom@hey.example', 'x@example.com']);
		expect([...core.readAllowedRecipients([['Allowed recipient']])]).toEqual([]);
		expect([...core.readAllowedRecipients([])]).toEqual([]);
	});

	test('exposes the Audit settings tab name and liveSpreadsheetId property key', () => {
		expect(core.AUDIT_SETTINGS_TAB).toBe('Audit settings');
		expect(core.LIVE_ID_KEY).toBe('liveSpreadsheetId');
	});
});

describe('appsscript.json', () => {
	test('Eastern time and only the scopes the script needs', () => {
		const m = JSON.parse(readFileSync('apps-script/welcome/appsscript.json', 'utf8'));
		expect(m.timeZone).toBe('America/New_York');
		expect(m.oauthScopes).not.toContain('https://www.googleapis.com/auth/spreadsheets');
		expect(m.oauthScopes).toContain('https://www.googleapis.com/auth/spreadsheets.currentonly');
	});
});

describe('People one-column sort guard', () => {
	const SORT_HEADER = ['Name', 'Phone', 'Email', 'Status', 'Web app link', 'Email Status', 'ID'];
	type FakePerson = { id: string; name: string; phone?: string; email: string; status?: string; link?: string; stamp?: string };

	function twentyPeople(count = 20): FakePerson[] {
		const firsts = [
			'Avery', 'Blake', 'Casey', 'Devon', 'Ellis', 'Finley', 'Gale', 'Harper', 'Indigo', 'Jordan',
			'Kai', 'Logan', 'Morgan', 'Noel', 'Oakley', 'Parker', 'Quinn', 'Rowan', 'Sage', 'Taylor'
		];
		const lasts = [
			'Alvarez', 'Brooks', 'Chen', 'Diaz', 'Evans', 'Flores', 'Grant', 'Hayes', 'Ibarra', 'Jones',
			'Kim', 'Lopez', 'Mills', 'Nguyen', 'Ortiz', 'Park', 'Quinn', 'Rivera', 'Singh', 'Torres'
		];
		const statuses = [DONE, UNINTERESTED, FORM, DONT_WELCOME, ''];
		return Array.from({ length: count }, (_, i) => {
			const n = i + 1;
			return {
				id: `p-${String(n).padStart(3, '0')}`,
				name: `${firsts[i % firsts.length]} ${lasts[i % lasts.length]}${n > 20 ? ` ${n}` : ''}`,
				phone: `202-555-${String(1000 + n)}`,
				email: `person${n}@example.org`,
				status: statuses[i % statuses.length],
				link: `${LINK}-${n}`,
				stamp: 'Welcome Sent'
			};
		});
	}

	function gridFor(people: FakePerson[]) {
		return [
			SORT_HEADER,
			...people.map((p, i) => [p.name, p.phone ?? '', p.email, p.status ?? 'Already handled', p.link ?? `${LINK}-${i + 1}`, p.stamp ?? '', p.id])
		];
	}

	test('welcomePeopleFingerprint hashes 5 normalized fields per unique ID and skips blank/duplicate IDs', () => {
		const grid = [
			SORT_HEADER,
			['Avery Alvarez', '(202) 555-0101', 'Avery@Example.ORG ', DONE, LINK, '', 'p-001'],
			['Blake Brooks', '202-555-0102', 'blake@example.org', DONE, LINK, '', ''],
			['Casey Chen', '202-555-0103', 'casey@example.org', DONE, LINK, '', 'dup-1'],
			['Devon Diaz', '202-555-0104', 'devon@example.org', DONE, LINK, '', 'dup-1']
		];
		const fp = core.welcomePeopleFingerprint(grid);
		expect(Object.keys(fp)).toEqual(['p-001']);
		expect(fp['p-001']).not.toContain('avery');
		expect(fp['p-001']).not.toContain('example.org');
		expect(fp['p-001']).not.toContain('555');
		expect(fp['p-001']).not.toContain('made-up-token');
		const normalized = [SORT_HEADER, ['  avery   alvarez ', '1-202-555-0101', 'avery@example.org', '  onboard  call done,   send welcome ', ` ${LINK} `, '', 'p-001']];
		expect(core.welcomePeopleFingerprint(normalized)).toEqual(fp);
		expect(core.welcomePeopleFingerprint([SORT_HEADER, ['Avery Alvarez', '202-555-0199', 'avery@example.org', DONE, LINK, '', 'p-001']])).not.toEqual(fp);
		expect(core.welcomePeopleFingerprint([SORT_HEADER, ['Avery Alvarez', '202-555-0101', 'avery@example.org', UNINTERESTED, LINK, '', 'p-001']])).not.toEqual(fp);
		expect(core.welcomePeopleFingerprint([SORT_HEADER, ['Avery Alvarez', '202-555-0101', 'avery@example.org', DONE, `${LINK}-X`, '', 'p-001']])).not.toEqual(fp);
	});

	test('welcomePackFingerprint and welcomeUnpackFingerprint round-trip across chunks', () => {
		const fp = core.welcomePeopleFingerprint(gridFor(twentyPeople(20)));
		const packed = core.welcomePackFingerprint(fp, 120);
		const keys = Object.keys(packed);
		expect(keys.length).toBeGreaterThan(1);
		for (const k of keys) expect(packed[k].length).toBeLessThanOrEqual(120);
		expect(core.welcomeUnpackFingerprint(packed)).toEqual(fp);
		expect(core.welcomeUnpackFingerprint({ welcomeBaselineDone: '2026-12-08' })).toBeNull();
	});

	test('welcomeCheckPeopleSort detects single-column, sub-range, and block sorts across all 5 fields and passes renames, 2 swaps, and whole-row sorts', () => {
		const people = twentyPeople(20);
		const fp1 = core.welcomePeopleFingerprint(gridFor(people));
		expect(core.welcomeCheckPeopleSort(null, fp1)).toMatchObject({ hold: false, firstRun: true });

		const sorted4 = people.map((p, i) => (i < 4 ? { ...p, name: people[3 - i].name } : p));
		expect(core.welcomeCheckPeopleSort(fp1, core.welcomePeopleFingerprint(gridFor(sorted4)))).toMatchObject({
			hold: true,
			changed: 4,
			anchored: 20
		});

		const emailSorted = people.map((p, i) => (i < 4 ? { ...p, email: people[3 - i].email } : p));
		expect(core.welcomeCheckPeopleSort(fp1, core.welcomePeopleFingerprint(gridFor(emailSorted)))).toMatchObject({ hold: true, changed: 4 });

		const linkSorted = people.map((p, i) => (i < 4 ? { ...p, link: people[3 - i].link } : p));
		expect(core.welcomeCheckPeopleSort(fp1, core.welcomePeopleFingerprint(gridFor(linkSorted)))).toMatchObject({ hold: true, changed: 4 });

		const statusOrder = [UNINTERESTED, FORM, DONT_WELCOME, DONE];
		const statusSorted = people.map((p, i) => (i < 4 ? { ...p, status: statusOrder[i] } : p));
		expect(core.welcomeCheckPeopleSort(fp1, core.welcomePeopleFingerprint(gridFor(statusSorted)))).toMatchObject({ hold: true, changed: 4 });

		const blockSorted = people.map((p, i) =>
			i < 4 ? { ...p, name: people[3 - i].name, phone: people[3 - i].phone, email: people[3 - i].email } : p
		);
		expect(core.welcomeCheckPeopleSort(fp1, core.welcomePeopleFingerprint(gridFor(blockSorted)))).toMatchObject({ hold: true, changed: 4 });

		const people500 = twentyPeople(500);
		const unsorted500 = people500.map((p, i) => (i < 4 ? { ...p, name: people500[(i + 1) % 4].name } : p));
		const fp500 = core.welcomePeopleFingerprint(gridFor(unsorted500));
		expect(core.welcomeCheckPeopleSort(fp500, core.welcomePeopleFingerprint(gridFor(people500)))).toMatchObject({
			hold: true,
			changed: 4,
			anchored: 500
		});

		const threeRenames = people.map((p, i) => (i < 3 ? { ...p, name: `${p.name} Jr` } : p));
		expect(core.welcomeCheckPeopleSort(fp1, core.welcomePeopleFingerprint(gridFor(threeRenames)))).toMatchObject({
			hold: false,
			changed: 0,
			anchored: 20
		});

		// Pipeline status updates: 3 blank -> Filled Out Onboard Form, 3 Filled Out Onboard Form -> Send Welcome -> no hold.
		const pipeline = people.map((p, i) =>
			i === 4 || i === 9 || i === 14 ? { ...p, status: FORM } : i === 2 || i === 7 || i === 12 ? { ...p, status: DONE } : p
		);
		expect(core.welcomeCheckPeopleSort(fp1, core.welcomePeopleFingerprint(gridFor(pipeline)))).toMatchObject({ hold: false });

		const twoSwapped = people.map((p, i) => (i < 2 ? { ...p, name: people[(i + 1) % 2].name } : p));
		expect(core.welcomeCheckPeopleSort(fp1, core.welcomePeopleFingerprint(gridFor(twoSwapped)))).toMatchObject({
			hold: false,
			changed: 2,
			anchored: 20
		});

		const wholeSorted = [...people].reverse();
		expect(core.welcomeCheckPeopleSort(fp1, core.welcomePeopleFingerprint(gridFor(wholeSorted)))).toMatchObject({
			hold: false,
			changed: 0,
			anchored: 20
		});

		const emailsChanged = people.map((p, i) => (i < 5 ? { ...p, email: `new${i}@example.org` } : p));
		expect(core.welcomeCheckPeopleSort(fp1, core.welcomePeopleFingerprint(gridFor(emailsChanged)))).toMatchObject({
			hold: false,
			changed: 0,
			anchored: 20
		});

		// Two-value Status column: 8 moved holds; 7 moved and 3-row block swap stay unheld.
		const two8Base = people.slice(0, 8).map((p, i) => ({ ...p, status: i < 4 ? 'New' : 'Active' }));
		const two8Next = two8Base.map((p, i) => ({ ...p, status: i < 4 ? 'Active' : 'New' }));
		expect(
			core.welcomeCheckPeopleSort(core.welcomePeopleFingerprint(gridFor(two8Base)), core.welcomePeopleFingerprint(gridFor(two8Next)))
		).toMatchObject({ hold: true, changed: 8 });

		const two7Base = people.slice(0, 8).map((p, i) => ({ ...p, status: i < 3 ? 'New' : i === 3 ? '' : 'Active' }));
		const two7Next = two7Base.map((p, i) => ({ ...p, status: i < 4 ? 'Active' : i < 7 ? 'New' : '' }));
		expect(
			core.welcomeCheckPeopleSort(core.welcomePeopleFingerprint(gridFor(two7Base)), core.welcomePeopleFingerprint(gridFor(two7Next)))
		).toMatchObject({ hold: false });

		const blockBase = people.slice(0, 8).map((p, i) => ({ ...p, status: i < 3 ? 'Active' : 'New' }));
		const blockNext = blockBase.map((p, i) => ({ ...p, status: i < 3 ? 'New' : i < 6 ? 'Active' : 'New' }));
		expect(
			core.welcomeCheckPeopleSort(core.welcomePeopleFingerprint(gridFor(blockBase)), core.welcomePeopleFingerprint(gridFor(blockNext)))
		).toMatchObject({ hold: false });
	});

	test('runWelcome stores fingerprint, holds Welcome emails on one-column sort with plain alert words, and resumes on undo', () => {
		const people = twentyPeople(20);
		people[0] = { ...people[0], status: DONE, stamp: '' };
		const templates = [
			['welcome subject', '', 'Welcome, {first name}'],
			['welcome email', '', 'Hi {first name}.\nYour page: {your link}'],
			['welcome mode', '', 'Send'],
			['send as', '', 'organizer@example.com']
		];
		const props: Record<string, string> = {
			liveSpreadsheetId: 'made-up-live-id',
			welcomeFailureMailedOn: '2026-12-08',
			[core.WELCOME_PEOPLE_FP_PREFIX + '99']: 'stale-chunk'
		};
		let setPropertiesCalls = 0;
		const setPropertyCalls: string[] = [];
		const writes: { row: number; col: number; value: unknown }[] = [];
		const gmail: { kind: string; to: string; subject: string; body: string }[] = [];
		const mailed: { to: string; subject: string; body: string }[] = [];
		const logs: string[] = [];
		const grid = gridFor(people);
		const notes = grid.map((r) => r.map(() => ''));
		const peopleSheet = {
			getName: () => 'People',
			getMaxRows: () => grid.length,
			getLastRow: () => grid.length,
			getDataRange: () => ({ getValues: () => grid.map((r) => [...r]) }),
			getRange: (row: number, col: number, rows = 1, cols = 1) => ({
				getValues: () => Array.from({ length: rows }, (_, i) => Array.from({ length: cols }, (_c, j) => grid[row - 1 + i]?.[col - 1 + j] ?? '')),
				getValue: () => grid[row - 1]?.[col - 1] ?? '',
				setValue: (value: unknown) => {
					writes.push({ row, col, value });
					grid[row - 1][col - 1] = String(value);
				},
				getNote: () => notes[row - 1]?.[col - 1] ?? '',
				setNote: (note: string) => {
					notes[row - 1][col - 1] = note;
				},
				getFormulas: () => Array.from({ length: rows }, () => ['']),
				getNotes: () => Array.from({ length: rows }, (_, i) => [notes[row - 1 + i]?.[col - 1] ?? ''])
			})
		};
		const templatesSheet = {
			getName: () => 'Email templates',
			getDataRange: () => ({ getValues: () => templates.map((r) => [...r]) })
		};
		const ss = {
			getId: () => 'made-up-live-id',
			getName: () => 'Made-up workbook',
			getSpreadsheetTimeZone: () => 'America/New_York',
			getSheetByName: (n: string) => (n === 'People' ? peopleSheet : n === 'Email templates' ? templatesSheet : null)
		};
		const ctx = load(
			{
				console: { log: (s: string) => logs.push(s) },
				LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
				SpreadsheetApp: { getActiveSpreadsheet: () => ss, flush: () => {} },
				Session: {
					getEffectiveUser: () => ({ getEmail: () => 'organizer@example.com' }),
					getScriptTimeZone: () => 'America/New_York'
				},
				Utilities: { formatDate: () => '2026-12-08' },
				MailApp: {
					getRemainingDailyQuota: () => 100,
					sendEmail: (to: string, subject: string, body: string) => mailed.push({ to, subject, body })
				},
				GmailApp: {
					getAliases: () => [],
					sendEmail: (to: string, subject: string, body: string) => gmail.push({ kind: 'sent', to, subject, body }),
					createDraft: (to: string, subject: string, body: string) => gmail.push({ kind: 'draft', to, subject, body })
				},
				PropertiesService: {
					getScriptProperties: () => ({
						getProperty: (k: string) => props[k] ?? null,
						setProperty: (k: string, v: string) => {
							setPropertyCalls.push(k);
							props[k] = v;
						},
						setProperties: (map: Record<string, string>) => {
							setPropertiesCalls++;
							for (const [k, v] of Object.entries(map)) props[k] = v;
						},
						getProperties: () => ({ ...props }),
						deleteProperty: (k: string) => {
							delete props[k];
						}
					})
				}
			},
			true
		) as Core & vm.Context & { runWelcome(): void; onEditWelcome(e: unknown): void };

		// First run sends normally and stores the People fingerprint in one setProperties call, cleaning stale chunks.
		ctx.runWelcome();
		expect(gmail).toHaveLength(1);
		expect(gmail[0].to).toBe('person1@example.org');
		expect(mailed).toEqual([]);
		expect(setPropertiesCalls).toBe(1);
		expect(setPropertyCalls.some((k) => k.startsWith(core.WELCOME_PEOPLE_FP_PREFIX))).toBe(false);
		expect(props[core.WELCOME_PEOPLE_FP_PREFIX + '99']).toBeUndefined();
		const fpKeys = Object.keys(props).filter((k) => k.startsWith(core.WELCOME_PEOPLE_FP_PREFIX));
		expect(fpKeys.length).toBeGreaterThan(0);
		const savedFp = Object.fromEntries(fpKeys.map((k) => [k, props[k]]));

		// A no-op repeat run skips rewriting unchanged fingerprint chunks.
		ctx.runWelcome();
		expect(setPropertiesCalls).toBe(1);

		// Mark person 2 due (person 1 already got Welcome Sent on the first run), then sort the first 4 names descending on their own.
		people[0] = { ...people[0], stamp: 'Welcome Sent' };
		people[1] = { ...people[1], status: DONE, stamp: '' };
		const sorted = people.map((p, i) => (i < 4 ? { ...p, name: people[3 - i].name } : p));
		grid.splice(0, grid.length, ...gridFor(sorted));
		const writesBefore = writes.length;

		// Even though welcomeFailureMailedOn already recorded a failure today, the sort hold uses its own daily key and alerts once.
		ctx.runWelcome();
		expect(gmail).toHaveLength(1);
		expect(writes).toHaveLength(writesBefore);
		expect(mailed).toHaveLength(1);
		expect(mailed[0].body).toContain(
			'Welcome emails held: on People, this may be a one-column sort, or several values moved or pasted at once. If it was a sort, undo it with Edit then Undo, or open File, then Version history, and restore the version from before the sort. Sorting again does not fix it. Otherwise, ask Dom to release the hold. Nothing was sent.'
		);
		expect(mailed[0].body).toContain('this may be a one-column sort, or several values moved or pasted at once');
		expect(mailed[0].body).toContain('If it was a sort, undo it');
		expect(mailed[0].body).toContain('Otherwise, ask Dom to release the hold');
		expect(core.WELCOME_SHIFTS_SORT_HOLD_WORDS).toBe(
			'Welcome emails held: on Shifts, this may be a one-column sort, or several values moved or pasted at once. If it was a sort, undo it with Edit then Undo, or open File, then Version history, and restore the version from before the sort. Sorting again does not fix it. Otherwise, ask Dom to release the hold. Nothing was sent.'
		);
		expect(mailed[0].body).not.toMatch(/[—–]/);
		for (const k of fpKeys) expect(props[k]).toBe(savedFp[k]);
		const logText = logs.join('\n');
		for (const p of people) {
			expect(mailed[0].body).not.toContain(p.name);
			expect(mailed[0].body).not.toContain(p.email);
			expect(mailed[0].body).not.toContain(p.phone ?? '');
			expect(mailed[0].body).not.toContain(p.link ?? '');
			expect(logText).not.toContain(p.name);
			expect(logText).not.toContain(p.email);
		}

		// Edit trigger on People also holds while sorted, and does not resend the same day's sort alert.
		ctx.onEditWelcome({ range: { getSheet: () => ({ getName: () => 'People' }) } });
		expect(gmail).toHaveLength(1);
		expect(mailed).toHaveLength(1);

		// Undo the sort -> next run resumes and sends person 2's Welcome email with person 2's own name.
		grid.splice(0, grid.length, ...gridFor(people));
		ctx.runWelcome();
		expect(gmail).toHaveLength(2);
		expect(gmail[1].to).toBe('person2@example.org');
		expect(gmail[1].subject).toBe('Welcome, Blake');

		// Whole-row sort + one genuine rename -> sends normally and refreshes the stored fingerprint.
		people[1] = { ...people[1], stamp: 'Welcome Sent' };
		const renamed = people.map((p, i) => (i === 2 ? { ...p, name: 'Casey Chen-Wu', status: DONE, stamp: '' } : p));
		grid.splice(0, grid.length, ...gridFor([...renamed].reverse()));
		ctx.runWelcome();
		expect(gmail).toHaveLength(3);
		expect(gmail[2].to).toBe('person3@example.org');
		expect(gmail[2].subject).toBe('Welcome, Casey');
		expect(core.welcomeUnpackFingerprint(props)).toEqual(core.welcomePeopleFingerprint(gridFor(renamed)));
	});

	test('missing People ID column logs a fixed message, sends the alert once, keeps sending Welcome emails, and resets once ID returns', () => {
		const people = twentyPeople(3);
		people[0] = { ...people[0], status: DONE, stamp: '' };
		people[1] = { ...people[1], status: DONE, stamp: '' };
		const templates = [
			['welcome subject', '', 'Welcome, {first name}'],
			['welcome email', '', 'Hi {first name}.\nYour page: {your link}'],
			['welcome mode', '', 'Send'],
			['send as', '', 'organizer@example.com']
		];
		const props: Record<string, string> = {
			liveSpreadsheetId: 'made-up-live-id',
			welcomeFailureMailedOn: '2026-12-08',
			[core.WELCOME_PEOPLE_FP_PREFIX + '99']: 'stale-chunk'
		};
		let setPropertiesCalls = 0;
		const setPropertyCalls: string[] = [];
		const gmail: { kind: string; to: string }[] = [];
		const mailed: { to: string; subject: string; body: string }[] = [];
		const logs: string[] = [];
		const withIdGrid = gridFor(people);
		const withoutIdGrid = withIdGrid.map((r) => r.slice(0, -1));
		let currentGrid = withoutIdGrid.map((r) => [...r]);
		const notes = currentGrid.map((r) => r.map(() => ''));
		const peopleSheet = {
			getName: () => 'People',
			getMaxRows: () => currentGrid.length,
			getLastRow: () => currentGrid.length,
			getDataRange: () => ({ getValues: () => currentGrid.map((r) => [...r]) }),
			getRange: (row: number, col: number, rows = 1, cols = 1) => ({
				getValues: () => Array.from({ length: rows }, (_, i) => Array.from({ length: cols }, (_c, j) => currentGrid[row - 1 + i]?.[col - 1 + j] ?? '')),
				getValue: () => currentGrid[row - 1]?.[col - 1] ?? '',
				setValue: (value: unknown) => {
					currentGrid[row - 1][col - 1] = String(value);
				},
				getNote: () => notes[row - 1]?.[col - 1] ?? '',
				setNote: (note: string) => {
					notes[row - 1][col - 1] = note;
				},
				getFormulas: () => Array.from({ length: rows }, () => ['']),
				getNotes: () => Array.from({ length: rows }, (_, i) => [notes[row - 1 + i]?.[col - 1] ?? ''])
			})
		};
		const templatesSheet = {
			getName: () => 'Email templates',
			getDataRange: () => ({ getValues: () => templates.map((r) => [...r]) })
		};
		const ss = {
			getId: () => 'made-up-live-id',
			getName: () => 'Made-up workbook',
			getSpreadsheetTimeZone: () => 'America/New_York',
			getSheetByName: (n: string) => (n === 'People' ? peopleSheet : n === 'Email templates' ? templatesSheet : null)
		};
		const ctx = load(
			{
				console: { log: (s: string) => logs.push(s) },
				LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
				SpreadsheetApp: { getActiveSpreadsheet: () => ss, flush: () => {} },
				Session: {
					getEffectiveUser: () => ({ getEmail: () => 'organizer@example.com' }),
					getScriptTimeZone: () => 'America/New_York'
				},
				Utilities: { formatDate: () => '2026-12-08' },
				MailApp: {
					getRemainingDailyQuota: () => 100,
					sendEmail: (to: string, subject: string, body: string) => mailed.push({ to, subject, body })
				},
				GmailApp: {
					getAliases: () => [],
					sendEmail: (to: string) => gmail.push({ kind: 'sent', to }),
					createDraft: (to: string) => gmail.push({ kind: 'draft', to })
				},
				PropertiesService: {
					getScriptProperties: () => ({
						getProperty: (k: string) => props[k] ?? null,
						setProperty: (k: string, v: string) => (props[k] = v),
						setProperties: (map: Record<string, string>) => {
							for (const [k, v] of Object.entries(map)) props[k] = v;
						},
						getProperties: () => ({ ...props }),
						deleteProperty: (k: string) => {
							delete props[k];
						}
					})
				}
			},
			true
		) as Core & vm.Context & { runWelcome(): void };

		// First run without ID: sends Welcome emails, logs fixed message, alerts once.
		ctx.runWelcome();
		expect(gmail).toHaveLength(2);
		expect(logs.some((l) => l.includes('People has no ID column; the People sort guard is off.'))).toBe(true);
		expect(mailed).toHaveLength(1);
		expect(mailed[0].body).toContain('People has no ID column');

		// Second run without ID: still sends, does NOT send a second alert.
		people[0] = { ...people[0], stamp: 'Welcome Sent' };
		people[1] = { ...people[1], stamp: 'Welcome Sent' };
		people[2] = { ...people[2], status: DONE, stamp: '' };
		currentGrid = gridFor(people).map((r) => r.slice(0, -1));
		ctx.runWelcome();
		expect(gmail).toHaveLength(3);
		expect(mailed).toHaveLength(1);

		// Restore ID -> clears alerted property; removing again alerts once again.
		people[2] = { ...people[2], stamp: 'Welcome Sent' };
		currentGrid = gridFor(people).map((r) => [...r]);
		ctx.runWelcome();
		expect(mailed).toHaveLength(1);

		currentGrid = currentGrid.map((r) => r.slice(0, -1));
		ctx.runWelcome();
		expect(mailed).toHaveLength(2);
	});
});
