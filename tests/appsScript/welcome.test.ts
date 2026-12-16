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
	addEmailChip(cellText: unknown, chip: unknown): string;
	addEmailNote(noteText: unknown, entry: unknown): string;
	dueRows(rows: unknown[][], columns: Columns, formulas?: string[]): string[];
	baselineRows(rows: unknown[][], columns: Columns, formulas?: string[]): boolean[];
	welcomeChipFor(result: string): string;
	welcomeNoteFor(result: string, isoDate: string): string;
	migrateStamp(cellValue: unknown, noteValue: unknown, formulaValue?: unknown): MigrationRow;
	planEmailStatusMigration(
		headerRow: unknown[],
		rows: unknown[][],
		stampCol: number,
		formulas?: string[],
		notes?: string[]
	): MigrationPlan;
	WELCOME_BASELINE_STAMP: string;
	EMAIL_STATUS_CHIPS: string[];
	AUDIT_SETTINGS_TAB: string;
	LIVE_ID_KEY: string;
	readAllowedRecipients(grid: unknown[][]): string[];
	mailAllowed(gate: { spreadsheetId: string; liveId: string; allowed: string[] }, to: unknown): boolean;
	WELCOME_SORT_HOLD_WORDS: string;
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
const DONE = 'Onboarding call done';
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
		['Onboarding call done with link and email', {}, 'send'],
		['Status with odd spaces and case', { Status: '  onboarding  call done ' }, 'send'],
		['other email chips only still trigger Welcome', { 'Email Status': '1 Onboarding form, 4 Booked' }, 'send'],
		['Status Not called', { Status: 'Not called' }, 'skip'],
		['Status Maybe', { Status: 'Maybe' }, 'skip'],
		['Status blank', { Status: '' }, 'skip'],
		['Status missing', { Status: undefined }, 'skip'],
		['chip Welcome', { 'Email Status': 'Welcome' }, 'skip'],
		['chips including Welcome', { 'Email Status': '4 Booked, Welcome' }, 'skip'],
		['chip Already onboarded', { 'Email Status': 'Already onboarded' }, 'skip'],
		['chips including Already onboarded', { 'Email Status': 'Already onboarded, 4 Booked' }, 'skip'],
		['chip Not sent: no email', { 'Email Status': 'Not sent: no email' }, 'skip'],
		['chip skip', { 'Email Status': 'skip' }, 'skip'],
		['old stamp Sent', { 'Email Status': 'Sent 2026-12-07' }, 'skip'],
		['old stamp Drafted', { 'Email Status': 'Drafted 2026-12-07' }, 'skip'],
		['stamp typed to stop it', { 'Email Status': 'leave it' }, 'skip'],
		['link blank', { 'Web app link': ' ' }, 'skip'],
		['email blank', { Email: '' }, 'no-email'],
		['link and email blank: link wins, picked up later', { Email: '', 'Web app link': '' }, 'skip']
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

	test('marks Onboarding call done rows open for Welcome, link and email or not', () => {
		const rows = [
			row({}),
			row({ 'Web app link': '' }),
			row({ Email: '' }),
			row({ Status: ' ONBOARDING call  done' }),
			row({ 'Email Status': '4 Booked' })
		];
		expect([...core.baselineRows(rows, columns)]).toEqual([true, true, true, true, true]);
	});

	test('does not mark Welcome, Already onboarded, skip, old stamps, free text, a formula or another Status', () => {
		const rows = [
			row({ 'Email Status': 'Welcome' }),
			row({ 'Email Status': 'Sent 2026-12-07' }),
			row({ 'Email Status': 'Already onboarded' }),
			row({ 'Email Status': 'skip' }),
			row({ 'Email Status': 'leave it' }),
			row({}),
			row({ Status: 'Not called' }),
			row({ Status: 'Maybe' }),
			row({ Status: '' })
		];
		const formulas = ['', '', '', '', '', '=A7', '', '', ''];
		expect([...core.baselineRows(rows, columns, formulas)]).toEqual([false, false, false, false, false, false, false, false, false]);
	});

	test('the baseline stamp', () => {
		expect(core.WELCOME_BASELINE_STAMP).toBe('Already onboarded');
	});
});

describe('welcomeChipFor and welcomeNoteFor', () => {
	test('the three results', () => {
		expect(core.welcomeChipFor('sent')).toBe('Welcome');
		expect(core.welcomeChipFor('drafted')).toBe('Welcome');
		expect(core.welcomeChipFor('no-email')).toBe('Not sent: no email');
		expect(() => core.welcomeChipFor('maybe')).toThrow();

		expect(core.welcomeNoteFor('sent', '2026-12-08')).toBe('Welcome sent 2026-12-08');
		expect(core.welcomeNoteFor('drafted', '2026-12-08')).toBe('Welcome drafted 2026-12-08');
		expect(core.welcomeNoteFor('no-email', '2026-12-08')).toBe('');
		expect(() => core.welcomeNoteFor('maybe', '2026-12-08')).toThrow();
	});
});

describe('migrateStamp and planEmailStatusMigration', () => {
	test('migrates Sent YYYY-MM-DD to Welcome chip + Welcome sent note', () => {
		expect({ ...core.migrateStamp('Sent 2026-12-07', '') }).toEqual({
			kind: 'sent',
			value: 'Welcome',
			note: 'Welcome sent 2026-12-07',
			changedValue: true,
			changedNote: true
		});
	});

	test('migrates Drafted YYYY-MM-DD to Welcome chip + Welcome drafted note, keeping existing notes', () => {
		expect({ ...core.migrateStamp(' drafted  2026-12-08 ', 'Organizer note') }).toEqual({
			kind: 'drafted',
			value: 'Welcome',
			note: 'Organizer note\nWelcome drafted 2026-12-08',
			changedValue: true,
			changedNote: true
		});
	});

	test('carries over Not sent: no email, Already onboarded, and skip', () => {
		expect({ ...core.migrateStamp('Not sent: no email', '') }).toEqual({
			kind: 'no-email',
			value: 'Not sent: no email',
			note: '',
			changedValue: false,
			changedNote: false
		});
		expect({ ...core.migrateStamp('Already onboarded', '') }).toEqual({
			kind: 'already-onboarded',
			value: 'Already onboarded',
			note: '',
			changedValue: false,
			changedNote: false
		});
		expect({ ...core.migrateStamp('skip', '') }).toEqual({
			kind: 'skip',
			value: 'skip',
			note: '',
			changedValue: false,
			changedNote: false
		});
		expect({ ...core.migrateStamp(' SKIP ', '') }).toEqual({
			kind: 'skip',
			value: 'skip',
			note: '',
			changedValue: true,
			changedNote: false
		});
	});

	test('leaves blank, already-chips, formula, and other values unchanged', () => {
		expect({ ...core.migrateStamp('', '') }).toMatchObject({ kind: 'blank', changedValue: false, changedNote: false });
		expect({ ...core.migrateStamp('4 Booked, Welcome', 'Welcome sent 2026-12-08') }).toMatchObject({
			kind: 'already-chips',
			value: '4 Booked, Welcome',
			changedValue: false,
			changedNote: false
		});
		expect({ ...core.migrateStamp('Sent 2026-12-07', '', '=IF(A2,"","")') }).toMatchObject({
			kind: 'formula',
			changedValue: false,
			changedNote: false
		});
		expect({ ...core.migrateStamp('leave it', '') }).toMatchObject({
			kind: 'other',
			value: 'leave it',
			changedValue: false,
			changedNote: false
		});
	});

	test('plans migration across all kinds and reports counts and other row numbers', () => {
		const rows = [
			['Sent 2026-12-07'],
			['Drafted 2026-12-08'],
			['Not sent: no email'],
			['Already onboarded'],
			['skip'],
			['4 Booked, Welcome'],
			[''],
			['ignored'],
			['leave it']
		];
		const formulas = ['', '', '', '', '', '', '', '=A9', ''];
		const notes = ['', 'Called Monday', '', '', '', 'Welcome sent 2026-12-01', '', '', ''];
		const plan = core.planEmailStatusMigration(['Welcome email sent'], rows, 0, formulas, notes);
		expect(plan.headerNeedsRename).toBe(true);
		expect({ ...plan.counts }).toEqual({
			total: 9,
			sent: 1,
			drafted: 1,
			noEmail: 1,
			alreadyOnboarded: 1,
			skip: 1,
			alreadyChips: 1,
			blank: 1,
			formula: 1,
			other: 1
		});
		expect([...plan.otherRows]).toEqual([10]);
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
		spreadsheetId?: string;
		liveId?: string;
	}) {
		const writes: { row: number; col: number; value: unknown }[] = [];
		const noteWrites: { row: number; col: number; note: string }[] = [];
		const validations: { row: number; col: number; rows: number; values: string[]; showDropdown: boolean; allowInvalid: boolean }[] = [];
		const gmail: { kind: string; to: string; subject: string; body: string; options?: { from?: string; name?: string; htmlBody?: string } }[] = [];
		const mailed: { to: string; subject: string; body: string }[] = [];
		const logs: string[] = [];
		const props: Record<string, string> = { liveSpreadsheetId: opts.liveId ?? 'made-up-live-id' };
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
			getMaxRows: () => s.maxRows ?? s.values.length,
			getDataRange: () => ({ getValues: () => s.values.map((r) => [...r]) }),
			getRange: (row: number, col: number, rows?: number) => ({
				getValue: () => s.values[row - 1]?.[col - 1] ?? '',
				setValue: (value: unknown) => {
					writes.push({ row, col, value });
					s.values[row - 1][col - 1] = value;
				},
				getNote: () => ensureNotes(s)[row - 1]?.[col - 1] ?? '',
				setNote: (note: string) => {
					noteWrites.push({ row, col, note });
					ensureNotes(s)[row - 1][col - 1] = note;
				},
				getFormulas: () => Array.from({ length: rows ?? 1 }, (_, i) => [s.formulas?.[row - 1 + i]?.[col - 1] ?? '']),
				getNotes: () => Array.from({ length: rows ?? 1 }, (_, i) => [ensureNotes(s)[row - 1 + i]?.[col - 1] ?? '']),
				setDataValidation: (rule: { values: string[]; showDropdown: boolean; allowInvalid: boolean }) => {
					validations.push({ row, col, rows: rows ?? 1, ...rule });
				}
			})
		});
		const ss = {
			getId: () => opts.spreadsheetId ?? 'made-up-live-id',
			getSheetByName: (n: string) => (sheets[n] ? sheet(sheets[n]) : null),
			getSpreadsheetTimeZone: () => opts.sheetZone ?? 'America/New_York',
			getName: () => 'Made-up workbook'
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
				flush: () => {},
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
			Utilities: { formatDate: () => '2026-12-08' },
			MailApp: {
				getRemainingDailyQuota: () => quota,
				sendEmail: (to: string, subject: string, body: string) => mailed.push({ to, subject, body })
			},
			GmailApp: {
				getAliases: () => opts.aliases ?? [],
				sendEmail: (to: string, subject: string, body: string, options?: { from?: string; name?: string; htmlBody?: string }) => {
					if (to === opts.failOn) throw new Error(`bad address ${to}`);
					quota--;
					gmail.push(options !== undefined ? { kind: 'sent', to, subject, body, options } : { kind: 'sent', to, subject, body });
				},
				createDraft: (to: string, subject: string, body: string, options?: { from?: string; name?: string; htmlBody?: string }) =>
					gmail.push(options !== undefined ? { kind: 'draft', to, subject, body, options } : { kind: 'draft', to, subject, body })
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
		return { ctx, writes, noteWrites, validations, gmail, mailed, logs, sheets, props, lockCalls: () => lockCalls };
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
			row(['Jo Park', '', 'jo@example.com', 'Left message', `${LINK}-3`, ''], 'p-3'),
			row(['Lee Chen', '', 'lee@example.com', DONE, '', ''], 'p-4'),
			row(['Max Ortiz', '', 'max@example.com', DONE, `${LINK}-5`, 'Welcome'], 'p-5'),
			row(['Kim Test', '', 'kim@example.com', DONE, `${LINK}-6`, 'Already onboarded'], 'p-6')
		];
	};

	test('draft mode drafts, writes Welcome chip and dated note, and logs no cell value', () => {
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
			{ row: 2, col: 6, value: 'Welcome' },
			{ row: 3, col: 6, value: 'Not sent: no email' }
		]);
		expect(f.noteWrites).toEqual([{ row: 2, col: 6, note: 'Welcome drafted 2026-12-08' }]);
		const log = f.logs.join('\n');
		for (const secret of ['Sam', 'Rivera', 'example.com', LINK, 'Alex']) expect(log).not.toContain(secret);
		expect(f.mailed).toEqual([]);
	});

	test('keeps existing non-Welcome chips and existing cell notes when writing Welcome', () => {
		const p = people(HEADER_OLD);
		p[1][5] = '1 Onboarding form, 4 Booked';
		const notes = p.map(() => ['', '', '', '', '', '']);
		notes[1][5] = '4 Booked sent 2026-12-07';
		const f = fakes({ templates: templates('Send'), people: p, notes });
		f.ctx.runWelcome();
		expect(f.writes[0]).toEqual({ row: 2, col: 6, value: '1 Onboarding form, 4 Booked, Welcome' });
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
		expect(f.writes[0]).toEqual({ row: 2, col: 6, value: 'Welcome' });
		expect(f.noteWrites[0]).toEqual({ row: 2, col: 6, note: 'Welcome sent 2026-12-08' });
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
		expect(f.writes.map((w) => w.row)).toEqual([3, 8]);
		expect(f.logs.join('\n')).not.toContain('example.com');
		expect(f.mailed[0].body).toContain('rows 2');
	});

	test('the edit trigger acts only on People', () => {
		const f = fakes({ templates: templates('Draft'), people: people() });
		f.ctx.onEditWelcome({ range: { getSheet: () => ({ getName: () => 'Shifts' }) } });
		expect(f.gmail).toEqual([]);
		f.ctx.onEditWelcome({ range: { getSheet: () => ({ getName: () => 'People' }) } });
		expect(f.gmail).toHaveLength(1);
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
	});

	test('migrateEmailStatusDryRun writes nothing and logs only counts and unrecognized row numbers', () => {
		const p = [
			HEADER_OLD,
			['Sam Rivera', '', 'sam@example.com', DONE, LINK, 'Sent 2026-12-07'],
			['Alex Kim', '', 'alex@example.com', DONE, `${LINK}-2`, 'Drafted 2026-12-08'],
			['Jo Park', '', '', DONE, `${LINK}-3`, 'Not sent: no email'],
			['Lee Chen', '', 'lee@example.com', DONE, `${LINK}-4`, 'Already onboarded'],
			['Max Ortiz', '', 'max@example.com', DONE, `${LINK}-5`, 'skip'],
			['Kim Test', '', 'kim@example.com', DONE, `${LINK}-6`, ''],
			['Pat Doe', '', 'pat@example.com', DONE, `${LINK}-7`, 'leave it']
		];
		const f = fakes({ templates: templates('Off'), people: p });
		f.ctx.migrateEmailStatusDryRun();
		expect(f.writes).toEqual([]);
		expect(f.noteWrites).toEqual([]);
		expect(f.validations).toEqual([]);
		expect(f.gmail).toEqual([]);
		const log = f.logs.join('\n');
		expect(log).toContain('will become "Email Status"');
		expect(log).toContain('7 rows checked (1 sent, 1 drafted, 1 no-email, 1 already-onboarded, 1 skip, 0 already-chips, 1 blank, 0 formula, 1 other)');
		expect(log).toContain('rows with unrecognized text (left as-is): 8');
		for (const secret of ['Sam', 'Rivera', 'example.com', LINK, 'leave it']) expect(log).not.toContain(secret);
	});

	test('migrateEmailStatus renames header, converts stamps to chips + notes, sets validation, and is idempotent', () => {
		const p = [
			HEADER_OLD,
			['Sam Rivera', '', 'sam@example.com', DONE, LINK, 'Sent 2026-12-07'],
			['Alex Kim', '', 'alex@example.com', DONE, `${LINK}-2`, 'Drafted 2026-12-08'],
			['Jo Park', '', '', DONE, `${LINK}-3`, 'Not sent: no email'],
			['Lee Chen', '', 'lee@example.com', DONE, `${LINK}-4`, 'Already onboarded'],
			['Max Ortiz', '', 'max@example.com', DONE, `${LINK}-5`, 'skip'],
			['Kim Test', '', 'kim@example.com', DONE, `${LINK}-6`, ''],
			['Pat Doe', '', 'pat@example.com', DONE, `${LINK}-7`, 'Sent 2026-12-01'],
			['Ray Fox', '', 'ray@example.com', DONE, `${LINK}-8`, 'leave it']
		];
		const formulas = p.map(() => ['', '', '', '', '', '']);
		formulas[7][5] = '=IF(A8,"","")';
		const notes = p.map(() => ['', '', '', '', '', '']);
		notes[2][5] = 'Called Tuesday';
		const f = fakes({ templates: templates('Off'), people: p, formulas, notes, maxRows: 50 });

		f.ctx.migrateEmailStatus();

		expect(f.sheets.People.values[0][5]).toBe('Email Status');
		expect(f.sheets.People.values[1][5]).toBe('Welcome');
		expect(f.sheets.People.notes![1][5]).toBe('Welcome sent 2026-12-07');
		expect(f.sheets.People.values[2][5]).toBe('Welcome');
		expect(f.sheets.People.notes![2][5]).toBe('Called Tuesday\nWelcome drafted 2026-12-08');
		expect(f.sheets.People.values[3][5]).toBe('Not sent: no email');
		expect(f.sheets.People.values[4][5]).toBe('Already onboarded');
		expect(f.sheets.People.values[5][5]).toBe('skip');
		expect(f.sheets.People.values[6][5]).toBe('');
		expect(f.sheets.People.values[7][5]).toBe('Sent 2026-12-01'); // formula untouched
		expect(f.sheets.People.values[8][5]).toBe('leave it'); // unrecognized text untouched

		expect(f.validations).toEqual([
			{
				row: 2,
				col: 6,
				rows: 49,
				values: [...core.EMAIL_STATUS_CHIPS],
				showDropdown: true,
				allowInvalid: true
			}
		]);

		const log = f.logs.join('\n');
		expect(log).toContain('renamed to "Email Status"');
		expect(log).toContain('rows with unrecognized text (left as-is): 9');
		for (const secret of ['Sam', 'Rivera', 'example.com', LINK, 'leave it', 'Called Tuesday']) {
			expect(log).not.toContain(secret);
		}

		// Second run changes no values or notes.
		const prevWrites = f.writes.length;
		const prevNotes = f.noteWrites.length;
		f.ctx.migrateEmailStatus();
		expect(f.writes.length).toBe(prevWrites);
		expect(f.noteWrites.length).toBe(prevNotes);
	});

	describe('recipient guard', () => {
		const oneDue = () => [[...HEADER, 'ID'], ['Sam Rivera', '', 'sam@example.com', DONE, LINK, '', 'p-1']];

		test('on live, sends the email and writes the Welcome chip', () => {
			const f = fakes({ templates: templates('Send'), people: oneDue() });
			f.ctx.runWelcome();
			expect(f.gmail.map((g) => [g.kind, g.to])).toEqual([['sent', 'sam@example.com']]);
			expect(f.writes).toEqual([{ row: 2, col: 6, value: 'Welcome' }]);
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
			expect(f.writes).toEqual([{ row: 2, col: 6, value: 'Welcome' }]);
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

	test('first marks rows already at Onboarding call done, before any trigger, preserving other chips and emailing nobody', () => {
		const rows = [
			HEADER,
			['Test Volunteer', '', 'test@example.com', DONE, LINK, ''],
			['Test Two', '', '', DONE, '', '4 Booked'],
			['Test Three', '', 'three@example.com', 'Not called', LINK, ''],
			['Test Four', '', 'four@example.com', DONE, LINK, 'Welcome'],
			['Test Five', '', 'five@example.com', DONE, LINK, ''],
			['Test Six', '', 'six@example.com', DONE, LINK, '']
		];
		const formulas = ['', '', '', '', '', '=A7'];
		const r = install({ people: rows, formulas });
		expect(r.writes).toEqual([
			{ row: 2, col: 6, values: [['Already onboarded'], ['4 Booked, Already onboarded']] },
			{ row: 6, col: 6, values: [['Already onboarded']] }
		]);
		expect(r.events.indexOf('baseline write')).toBeLessThan(r.events.indexOf('runWelcome every 5'));
		expect(r.events.lastIndexOf('baseline write')).toBeLessThan(r.events.indexOf('onEditWelcome on edit'));
		expect(r.gmail).toEqual([]);
		expect(r.props.welcomeBaselineDone).toBe('2026-12-08');
		const log = r.logs.join('\n');
		expect(log).toContain('3');
		for (const secret of ['Test', 'example.com', LINK]) expect(log).not.toContain(secret);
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
		const statuses = ['New', 'Left message', 'Already handled', 'Active', 'Paused'];
		return Array.from({ length: count }, (_, i) => {
			const n = i + 1;
			return {
				id: `p-${String(n).padStart(3, '0')}`,
				name: `${firsts[i % firsts.length]} ${lasts[i % lasts.length]}${n > 20 ? ` ${n}` : ''}`,
				phone: `202-555-${String(1000 + n)}`,
				email: `person${n}@example.org`,
				status: statuses[i % statuses.length],
				link: `${LINK}-${n}`,
				stamp: 'Already onboarded'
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
		const normalized = [SORT_HEADER, ['  avery   alvarez ', '1-202-555-0101', 'avery@example.org', ' onboarding   call done ', ` ${LINK} `, '', 'p-001']];
		expect(core.welcomePeopleFingerprint(normalized)).toEqual(fp);
		expect(core.welcomePeopleFingerprint([SORT_HEADER, ['Avery Alvarez', '202-555-0199', 'avery@example.org', DONE, LINK, '', 'p-001']])).not.toEqual(fp);
		expect(core.welcomePeopleFingerprint([SORT_HEADER, ['Avery Alvarez', '202-555-0101', 'avery@example.org', 'Active', LINK, '', 'p-001']])).not.toEqual(fp);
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

		const statusOrder = ['Active', 'Already handled', 'Left message', 'New'];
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

		// Pipeline status updates: 3 New -> Left message, 3 Left message -> Already handled -> no hold.
		const pipeline = people.map((p, i) =>
			i === 0 || i === 5 || i === 10 ? { ...p, status: 'Left message' } : i === 1 || i === 6 || i === 11 ? { ...p, status: 'Already handled' } : p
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
			getDataRange: () => ({ getValues: () => grid.map((r) => [...r]) }),
			getRange: (row: number, col: number, rows?: number) => ({
				getValue: () => grid[row - 1]?.[col - 1] ?? '',
				setValue: (value: unknown) => {
					writes.push({ row, col, value });
					grid[row - 1][col - 1] = String(value);
				},
				getNote: () => notes[row - 1]?.[col - 1] ?? '',
				setNote: (note: string) => {
					notes[row - 1][col - 1] = note;
				},
				getFormulas: () => Array.from({ length: rows ?? 1 }, () => ['']),
				getNotes: () => Array.from({ length: rows ?? 1 }, (_, i) => [notes[row - 1 + i]?.[col - 1] ?? ''])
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

		// Mark person 2 due (person 1 already got Welcome on the first run), then sort the first 4 names descending on their own.
		people[0] = { ...people[0], stamp: 'Welcome' };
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
		people[1] = { ...people[1], stamp: 'Welcome' };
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
			getDataRange: () => ({ getValues: () => currentGrid.map((r) => [...r]) }),
			getRange: (row: number, col: number, rows?: number) => ({
				getValue: () => currentGrid[row - 1]?.[col - 1] ?? '',
				setValue: (value: unknown) => {
					currentGrid[row - 1][col - 1] = String(value);
				},
				getNote: () => notes[row - 1]?.[col - 1] ?? '',
				setNote: (note: string) => {
					notes[row - 1][col - 1] = note;
				},
				getFormulas: () => Array.from({ length: rows ?? 1 }, () => ['']),
				getNotes: () => Array.from({ length: rows ?? 1 }, (_, i) => [notes[row - 1 + i]?.[col - 1] ?? ''])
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
		people[0] = { ...people[0], stamp: 'Welcome' };
		people[1] = { ...people[1], stamp: 'Welcome' };
		people[2] = { ...people[2], status: DONE, stamp: '' };
		currentGrid = gridFor(people).map((r) => r.slice(0, -1));
		ctx.runWelcome();
		expect(gmail).toHaveLength(3);
		expect(mailed).toHaveLength(1);

		// Restore ID -> clears alerted property; removing again alerts once again.
		people[2] = { ...people[2], stamp: 'Welcome' };
		currentGrid = gridFor(people).map((r) => [...r]);
		ctx.runWelcome();
		expect(mailed).toHaveLength(1);

		currentGrid = currentGrid.map((r) => r.slice(0, -1));
		ctx.runWelcome();
		expect(mailed).toHaveLength(2);
	});
});
