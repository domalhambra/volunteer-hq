import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, test } from 'vitest';
import { renderTemplate } from '../../src/lib/schedule/templates';

/* The Welcome email script, run in Node. Every row here is made up. */

const CORE = readFileSync('apps-script/welcome/Core.js', 'utf8');
const MAIN = readFileSync('apps-script/welcome/Main.js', 'utf8');

type Columns = { name: number; email: number; onboarded: number; link: number; stamp: number; missing: string[] };
type Core = {
	welcomeMode(text: unknown): 'off' | 'draft' | 'send';
	readTemplateRows(grid: unknown[][]): { subject: string; body: string; mode: string; sendAs: string; from: unknown };
	checkTemplate(subject: string, body: string): { kind: string; fillIn?: string; words: string }[];
	fillWelcome(subject: string, body: string, person: { name?: unknown; link?: unknown }): { subject: string; body: string };
	findColumns(header: unknown[]): Columns;
	dueRows(rows: unknown[][], columns: Columns, from: unknown, formulas?: string[]): string[];
	stampFor(result: string, isoDate: string): string;
	welcomeDay(value: unknown): string | null;
};

function load(extra: Record<string, unknown> = {}, withMain = false): Core & vm.Context {
	const ctx = vm.createContext({ console: { log: () => {} }, ...extra });
	vm.runInContext(CORE, ctx, { filename: 'Core.js' });
	if (withMain) vm.runInContext(MAIN, ctx, { filename: 'Main.js' });
	return ctx as Core & vm.Context;
}

const core = load();

const HEADER = ['Name', 'Phone', 'Email', 'Onboarded', 'Web app link', 'Welcome email sent'];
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
			['welcome from', '', '2026-12-07'],
			['welcome subject', '', 'A second row is ignored']
		];
		const t = core.readTemplateRows(grid);
		expect(t.subject).toBe('Welcome, {first name}');
		expect(t.body).toBe('Hi {first name}.\nYour page: {your link}\n');
		expect(t.mode).toBe('draft');
		expect(t.sendAs).toBe('organizer@example.com');
		expect(t.from).toBe('2026-12-07');
	});

	test('missing rows read as blank, off and no date', () => {
		const t = core.readTemplateRows([['setup subject', '', 'x']]);
		expect(t).toEqual({ subject: '', body: '', mode: 'off', sendAs: '', from: null });
	});

	test('a Date in welcome from is kept as given', () => {
		const d = new Date(2026, 11, 7);
		expect(core.readTemplateRows([['welcome from', '', d]]).from).toBe(d);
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
		expect(out).toEqual({ subject: 'Welcome, Sam', body: `Hi Sam.\n\nYour page: ${LINK}` });
	});

	test('holds out [bracketed] lines and closes the gap they leave', () => {
		const body = '[Lea: add the instructions link here]\nHi {first name}.\n\n[note]\n\nYour page: {your link}\n\n[end note]\n';
		expect(core.fillWelcome('Hi', body, sam).body).toBe(`Hi Sam.\n\nYour page: ${LINK}`);
	});

	test('a blank name is "there"', () => {
		expect(core.fillWelcome('Hi {first name}', '{your link}', { name: '  ', link: LINK }).subject).toBe('Hi there');
	});

	test('matches the app for the same words', () => {
		const cases = [
			{ subject: '  Welcome,   {first name} ', body: 'Hi {first name}.\n[held]\n\n\n{your link}\n\nThanks' },
			{ subject: 'Your page', body: '\n\nHi.\n[a]\n[b]\n\nTap: {your link}\n\n\n' },
			{ subject: 'X', body: 'Hi {first name}, {your link} [not a whole line held]\nNext' }
		];
		for (const t of cases) {
			const app = renderTemplate(t, { 'first name': 'Sam', 'your link': LINK });
			const mine = core.fillWelcome(t.subject, t.body, sam);
			expect(mine).toEqual({ subject: app!.subject, body: app!.body });
		}
	});
});

describe('findColumns', () => {
	test('finds columns by header text, trimmed and case ignored', () => {
		const c = core.findColumns([' name', 'Phone', 'EMAIL', 'Onboarded ', 'Web app link', 'Welcome email sent']);
		expect({ ...c, missing: [...c.missing] }).toEqual({ name: 0, email: 2, onboarded: 3, link: 4, stamp: 5, missing: [] });
	});

	test('reports what is missing', () => {
		const c = core.findColumns(['Name', 'Email', 'Onboarded']);
		expect(c.link).toBe(-1);
		expect(c.stamp).toBe(-1);
		expect([...c.missing]).toEqual(['Web app link', 'Welcome email sent']);
	});
});

describe('welcomeDay', () => {
	test.each([
		['2026-12-07', '2026-12-07'],
		['12/7/2026', '2026-12-07'],
		['12/07/26', '2026-12-07'],
		['Dec 7, 2026', '2026-12-07'],
		['Monday, December 7, 2026', '2026-12-07'],
		['2026-02-30', null],
		['yesterday', null],
		['', null],
		[46000, null],
		[null, null]
	])('%s reads as %s', (given, day) => {
		expect(core.welcomeDay(given)).toBe(day);
	});

	test('a Date from this realm or the script\'s realm', () => {
		expect(core.welcomeDay(new Date(2026, 11, 7))).toBe('2026-12-07');
		expect(core.welcomeDay(vm.runInContext('new Date(2026, 11, 7, 15, 30)', core))).toBe('2026-12-07');
		expect(core.welcomeDay(new Date('nope'))).toBe(null);
	});
});

describe('dueRows', () => {
	const columns = core.findColumns(HEADER);
	const row = (over: Partial<Record<string, unknown>>) => {
		const r: Record<string, unknown> = {
			Name: 'Sam Rivera', Phone: '555-0100', Email: 'sam@example.com',
			Onboarded: '2026-12-08', 'Web app link': LINK, 'Welcome email sent': '', ...over
		};
		return HEADER.map((h) => r[h]);
	};

	test('each rule', () => {
		const rows = [
			row({}), // due
			row({ Onboarded: '2026-12-06' }), // before from
			row({ Onboarded: '2026-12-07' }), // on from
			row({ 'Web app link': ' ' }), // link blank: skip, unstamped
			row({ Email: '' }), // no email
			row({ 'Welcome email sent': 'Sent 2026-12-07' }), // stamped
			row({ 'Welcome email sent': 'leave it' }), // typed to stop it
			row({ Onboarded: '' }), // not onboarded
			row({ Onboarded: 'yes' }), // not a date
			row({ Onboarded: new Date(2026, 11, 9) }), // Date object
			row({ Onboarded: new Date(2026, 11, 1) }), // Date object before from
			row({ Onboarded: '12/9/2026' }), // text date
			row({ Email: '', 'Web app link': '' }) // link blank wins: picked up later
		];
		expect(core.dueRows(rows, columns, '2026-12-07')).toEqual([
			'send', 'skip', 'send', 'skip', 'no-email', 'skip', 'skip', 'skip', 'skip', 'send', 'skip', 'send', 'skip'
		]);
	});

	test('welcome from as a Date works', () => {
		expect(core.dueRows([row({})], columns, new Date(2026, 11, 8))).toEqual(['send']);
		expect(core.dueRows([row({})], columns, new Date(2026, 11, 9))).toEqual(['skip']);
	});

	test('no readable welcome from skips every row', () => {
		expect(core.dueRows([row({}), row({ Email: '' })], columns, null)).toEqual(['skip', 'skip']);
		expect(core.dueRows([row({})], columns, 'soon')).toEqual(['skip']);
	});

	test('a formula in Welcome email sent is skipped', () => {
		expect(core.dueRows([row({}), row({})], columns, '2026-12-07', ['=IF(A2,"","")', ''])).toEqual(['skip', 'send']);
	});
});

describe('stampFor', () => {
	test('the three stamps', () => {
		expect(core.stampFor('sent', '2026-12-08')).toBe('Sent 2026-12-08');
		expect(core.stampFor('drafted', '2026-12-08')).toBe('Drafted 2026-12-08');
		expect(core.stampFor('no-email', '2026-12-08')).toBe('Not sent: no email');
		expect(() => core.stampFor('maybe', '2026-12-08')).toThrow();
	});
});

/* Main.js against fake Google services: what it writes, sends and logs. */
describe('Main.js', () => {
	type Sheet = { name: string; values: unknown[][]; formulas?: string[][] };

	function fakes(opts: {
		templates: unknown[][];
		people: unknown[][];
		me?: string;
		quota?: number;
		sheetZone?: string;
		failOn?: string;
	}) {
		const writes: { row: number; col: number; value: unknown }[] = [];
		const gmail: { kind: string; to: string; subject: string; body: string }[] = [];
		const mailed: { to: string; subject: string; body: string }[] = [];
		const logs: string[] = [];
		const props: Record<string, string> = {};
		let quota = opts.quota ?? 100;
		const sheets: Record<string, Sheet> = {
			'Email templates': { name: 'Email templates', values: opts.templates },
			People: { name: 'People', values: opts.people }
		};
		const sheet = (s: Sheet) => ({
			getName: () => s.name,
			getDataRange: () => ({ getValues: () => s.values.map((r) => [...r]) }),
			getRange: (row: number, col: number, rows?: number) => ({
				setValue: (value: unknown) => {
					writes.push({ row, col, value });
					s.values[row - 1][col - 1] = value;
				},
				getFormulas: () => Array.from({ length: rows ?? 1 }, (_, i) => [s.formulas?.[row - 1 + i]?.[col - 1] ?? ''])
			})
		});
		const ss = {
			getSheetByName: (n: string) => (sheets[n] ? sheet(sheets[n]) : null),
			getSpreadsheetTimeZone: () => opts.sheetZone ?? 'America/New_York',
			getName: () => 'Made-up workbook'
		};
		const globals = {
			console: { log: (s: string) => logs.push(s) },
			LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
			SpreadsheetApp: { getActiveSpreadsheet: () => ss, flush: () => {} },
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
				sendEmail: (to: string, subject: string, body: string) => {
					if (to === opts.failOn) throw new Error(`bad address ${to}`);
					quota--;
					gmail.push({ kind: 'sent', to, subject, body });
				},
				createDraft: (to: string, subject: string, body: string) => gmail.push({ kind: 'draft', to, subject, body })
			},
			PropertiesService: {
				getScriptProperties: () => ({
					getProperty: (k: string) => props[k] ?? null,
					setProperty: (k: string, v: string) => (props[k] = v)
				})
			}
		};
		const ctx = load(globals, true) as Core & vm.Context & { runWelcome(): void; onEditWelcome(e: unknown): void };
		return { ctx, writes, gmail, mailed, logs, sheets };
	}

	const templates = (mode: string, over: Record<string, string> = {}) =>
		Object.entries({
			'welcome subject': 'Welcome, {first name}',
			'welcome email': 'Hi {first name}.\n[Lea: instructions here]\nYour page: {your link}',
			'welcome mode': mode,
			'send as': 'organizer@example.com',
			'welcome from': '2026-12-07',
			...over
		}).map(([k, v]) => [k, '', v]);

	const people = () => [
		HEADER,
		['Sam Rivera', '', 'sam@example.com', '2026-12-08', LINK, ''],
		['Alex Kim', '', '', '2026-12-08', `${LINK}-2`, ''],
		['Jo Park', '', 'jo@example.com', '2026-12-01', `${LINK}-3`, ''],
		['Lee Chen', '', 'lee@example.com', '2026-12-08', '', ''],
		['Max Ortiz', '', 'max@example.com', '2026-12-08', `${LINK}-5`, 'Sent 2026-12-07']
	];

	test('draft mode drafts, stamps only Welcome email sent, and logs no cell value', () => {
		const f = fakes({ templates: templates('Draft'), people: people() });
		f.ctx.runWelcome();
		expect(f.gmail).toEqual([
			{ kind: 'draft', to: 'sam@example.com', subject: 'Welcome, Sam', body: `Hi Sam.\nYour page: ${LINK}` }
		]);
		expect(f.writes).toEqual([
			{ row: 2, col: 6, value: 'Drafted 2026-12-08' },
			{ row: 3, col: 6, value: 'Not sent: no email' }
		]);
		const log = f.logs.join('\n');
		for (const secret of ['Sam', 'Rivera', 'example.com', LINK, 'Alex']) expect(log).not.toContain(secret);
		expect(f.mailed).toEqual([]);
	});

	test('send mode sends, and a second run sends nothing more', () => {
		const f = fakes({ templates: templates('send'), people: people() });
		f.ctx.runWelcome();
		f.ctx.runWelcome();
		expect(f.gmail.map((g) => g.kind)).toEqual(['sent']);
		expect(f.writes[0]).toEqual({ row: 2, col: 6, value: 'Sent 2026-12-08' });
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

	test('a bad template stops every row and is reported without a cell value', () => {
		const f = fakes({ templates: templates('Send', { 'welcome email': 'Hi {first name} at {place}' }), people: people() });
		f.ctx.runWelcome();
		expect([f.gmail, f.writes]).toEqual([[], []]);
		expect(f.mailed).toHaveLength(1);
		expect(f.mailed[0].body).toContain('{place}');
		expect(f.mailed[0].body).toContain('{your link}');
		expect(f.mailed[0].body).not.toContain('Sam');
	});

	test('a missing Welcome email sent column stops the run', () => {
		const p = people().map((r) => r.slice(0, 5));
		const f = fakes({ templates: templates('Send'), people: p });
		f.ctx.runWelcome();
		expect([f.gmail, f.writes]).toEqual([[], []]);
		expect(f.mailed[0].body).toContain('Welcome email sent');
	});

	test('different time zones stop the run', () => {
		const f = fakes({ templates: templates('Send'), people: people(), sheetZone: 'Europe/London' });
		f.ctx.runWelcome();
		expect([f.gmail, f.writes]).toEqual([[], []]);
	});

	test('a refused address leaves that row unstamped, goes on, and logs no address', () => {
		const p = people();
		p.push(['Ana Diaz', '', 'ana@example.com', '2026-12-09', `${LINK}-7`, '']);
		const f = fakes({ templates: templates('Send'), people: p, failOn: 'sam@example.com' });
		f.ctx.runWelcome();
		expect(f.gmail.map((g) => g.to)).toEqual(['ana@example.com']);
		expect(f.writes.map((w) => w.row)).toEqual([3, 7]);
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
});

describe('installTriggers', () => {
	test('removes only its own triggers, then adds the edit and five-minute triggers', () => {
		const deleted: string[] = [];
		const made: string[] = [];
		const trigger = (fn: string) => ({ getHandlerFunction: () => fn });
		const builder = (fn: string) => ({
			forSpreadsheet: () => ({ onEdit: () => ({ create: () => made.push(`${fn} on edit`) }) }),
			timeBased: () => ({ everyMinutes: (n: number) => ({ create: () => made.push(`${fn} every ${n}`) }) })
		});
		const ctx = load(
			{
				ScriptApp: {
					getProjectTriggers: () => [trigger('runWelcome'), trigger('onFormSubmit'), trigger('onEditWelcome')],
					deleteTrigger: (t: { getHandlerFunction(): string }) => deleted.push(t.getHandlerFunction()),
					newTrigger: builder
				},
				SpreadsheetApp: { getActiveSpreadsheet: () => ({}) }
			},
			true
		) as unknown as { installTriggers(): void };
		ctx.installTriggers();
		expect(deleted).toEqual(['runWelcome', 'onEditWelcome']);
		expect(made).toEqual(['onEditWelcome on edit', 'runWelcome every 5']);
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
