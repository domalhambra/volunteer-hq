/* eslint-disable @typescript-eslint/no-explicit-any */
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, test } from 'vitest';

/* Audit backlog rows 5 and 6: email script config errors. Made-up rows only. */

const WELCOME_CORE = readFileSync('apps-script/welcome/Core.js', 'utf8');
const WELCOME_MAIN = readFileSync('apps-script/welcome/Main.js', 'utf8');
const CORE = readFileSync('apps-script/emails/Core.js', 'utf8');
const MAIN = readFileSync('apps-script/emails/Main.js', 'utf8');

function load(extra: Record<string, unknown> = {}, withMain = false, withWelcomeMain = withMain): any {
	const ctx = vm.createContext({ console: { log: () => {} }, ...extra });
	vm.runInContext(WELCOME_CORE, ctx, { filename: 'WelcomeCore.js' });
	if (withWelcomeMain) vm.runInContext(WELCOME_MAIN, ctx, { filename: 'WelcomeMain.js' });
	vm.runInContext(CORE, ctx, { filename: 'EmailsCore.js' });
	if (withMain) vm.runInContext(MAIN, ctx, { filename: 'EmailsMain.js' });
	return ctx;
}

const core = load();

const LINK = 'https://example.com/v/made-up-token';
const TODAY = '2026-12-10';
const SHIFTS_HEADER = ['Date', 'Start', 'End', 'Time', 'Location', 'Spots', 'Volunteer', 'Status', 'Emails sent', 'ID', 'Stack ID'];
const PEOPLE_HEADER = ['Name', 'Status', 'Email', 'Web app link', 'Email Status', 'ID'];
const SENT_COL = 9;
const SCHEDULED = 'Confirmed, sheets scheduled';
const WITH_SHEETS = 'Confirmed with sheets';

const shiftRow = (date: string, start: string, end: string, place: string, volunteer: string, status: string, stack = '', sent = '') => [
	date, start, end, '', place, '1 of 1', volunteer, status, sent, '', stack
];

const now = (date: string, hhmm: string) => {
	const [h, m] = hhmm.split(':').map(Number);
	return { date, minutes: h * 60 + m };
};

function peopleGrid() {
	return [
		PEOPLE_HEADER,
		['Sam Rivera', 'Onboarding call done', 'sam@example.com', LINK, 'Welcome', 'p-1'],
		['Alex Kim', 'Onboarding call done', 'alex@example.com', `${LINK}-2`, '', 'p-2']
	];
}

function templateGrid(modes: Record<string, string | undefined> = {}, over: Record<string, string | undefined> = {}) {
	const rows: Record<string, string | undefined> = {
		'booked subject': "You're booked: {place}, {date}",
		'booked email': "Hi {first name}. You're booked.\n\n{shift}\n\nYour shifts, any time: {your link}",
		'booked-scheduled subject': "You're booked: {place}, {date}",
		'booked-scheduled email': "Hi {first name}. You're booked.\n\n{shift}\n\n{sheets line}\n\nYour shifts, any time: {your link}",
		'reminder subject': 'See you tomorrow at {place}',
		'reminder email': 'Hi {first name}. See you tomorrow.\n\n{shift}\n\nPlans changed? Tap here: {your link}',
		'report subject': 'Signed sheets pickup and quick report: {place}, {date}',
		'report email': 'Hi {first name}, report here: {report link}',
		'welcome subject': 'Welcome, {first name}',
		'welcome email': 'Hi. {your link}',
		'welcome mode': 'Off',
		'booked mode': 'Off',
		'reminder mode': 'Off',
		'report mode': 'Off',
		'send as': 'organizer@example.com',
		...Object.fromEntries(Object.entries(modes).map(([k, v]) => [`${k} mode`, v])),
		...over
	};
	return [
		['', 'Email templates', ''],
		...Object.entries(rows)
			.filter(([, v]) => v !== undefined)
			.map(([k, v]) => [k, '', v])
	];
}

function plan(o: {
	shifts: unknown[][];
	now: { date: string; minutes: number };
	modes?: Record<string, string | undefined>;
	over?: Record<string, string | undefined>;
	baseline?: boolean;
	sendAsOk?: boolean;
	fromAddressOk?: boolean;
	stacks?: unknown;
	shiftNotes?: string[][];
}) {
	const grid = [SHIFTS_HEADER, ...o.shifts];
	return core.emailsPlan({
		templates: core.emailsReadTemplates(templateGrid(o.modes, o.over)),
		shifts: core.emailsReadShifts({ values: grid, display: grid.map((r) => r.map(String)), notes: o.shiftNotes }),
		people: core.emailsReadPeople(peopleGrid()),
		addresses: { 'made-up market': '1 Made-up St NW' },
		stacks: o.stacks ?? {},
		now: o.now,
		sendAsOk: o.sendAsOk ?? true,
		fromAddressOk: o.fromAddressOk ?? true,
		baseline: o.baseline ?? false
	});
}

function fakes(o: {
	templates: unknown[][];
	shifts: unknown[][];
	sheetLog?: unknown[][];
	now?: string;
	me?: string;
	aliases?: string[];
	props?: Record<string, string>;
	spreadsheetId?: string;
	liveId?: string;
	auditSettings?: unknown[][];
}) {
	type Tab = { values: unknown[][]; notes?: string[][]; formulas?: string[][] };
	const tabs: Record<string, Tab> = {
		'Email templates': { values: o.templates },
		Shifts: { values: [SHIFTS_HEADER, ...o.shifts] },
		People: { values: peopleGrid() },
		Places: { values: [['Name', 'Address'], ['Made-up Market', '1 Made-up St NW']] }
	};
	if (o.sheetLog) tabs['Sheet log'] = { values: o.sheetLog };
	if (o.auditSettings) tabs['Audit settings'] = { values: o.auditSettings };
	const writes: { tab: string; row: number; col: number; value: unknown }[] = [];
	const noteWrites: { tab: string; row: number; col: number; note: string }[] = [];
	const gmail: { kind: string; to: string; subject: string; body: string; options?: { from?: string } }[] = [];
	const mailed: { to: string; subject: string; body: string }[] = [];
	const logs: string[] = [];
	const props: Record<string, string> = {
		liveSpreadsheetId: o.liveId ?? 'made-up-live-id',
		emailsBaselineDone: '2026-12-09',
		...(o.props ?? {})
	};
	const notesOf = (t: Tab) => (t.notes ??= t.values.map((r) => r.map(() => '')));
	const sheet = (name: string) => {
		const t = tabs[name];
		return {
			getName: () => name,
			getLastRow: () => t.values.length,
			hideSheet: () => {},
			getDataRange: () => ({
				getValues: () => t.values.map((r) => [...r]),
				getDisplayValues: () => t.values.map((r) => r.map((c) => String(c ?? ''))),
				getNotes: () => notesOf(t).map((r) => [...r])
			}),
			getRange: (row: number, col: number, rows = 1, cols = 1) => ({
				getValues: () => Array.from({ length: rows }, (_, i) => Array.from({ length: cols }, (_c, j) => t.values[row - 1 + i]?.[col - 1 + j] ?? '')),
				getDisplayValues: () => Array.from({ length: rows }, (_, i) => Array.from({ length: cols }, (_c, j) => String(t.values[row - 1 + i]?.[col - 1 + j] ?? ''))),
				getValue: () => t.values[row - 1]?.[col - 1] ?? '',
				setValue: (value: unknown) => {
					writes.push({ tab: name, row, col, value });
					t.values[row - 1][col - 1] = value;
				},
				getFormula: () => t.formulas?.[row - 1]?.[col - 1] ?? '',
				getNote: () => notesOf(t)[row - 1]?.[col - 1] ?? '',
				setNote: (note: string) => {
					noteWrites.push({ tab: name, row, col, note });
					notesOf(t)[row - 1][col - 1] = note;
				}
			})
		};
	};
	const ss = {
		getId: () => o.spreadsheetId ?? 'made-up-live-id',
		getSheetByName: (n: string) => (tabs[n] ? sheet(n) : null),
		getSpreadsheetTimeZone: () => 'America/New_York',
		getName: () => 'Made-up workbook'
	};
	const globals = {
		console: { log: (s: string) => logs.push(s) },
		LockService: {
			getScriptLock: () => ({
				tryLock: () => true,
				releaseLock: () => {}
			})
		},
		SpreadsheetApp: {
			getActiveSpreadsheet: () => ss,
			flush: () => {}
		},
		Session: {
			getEffectiveUser: () => ({ getEmail: () => o.me ?? 'Organizer@Example.com' }),
			getScriptTimeZone: () => 'America/New_York'
		},
		Utilities: {
			formatDate: (_d?: unknown, _tz?: unknown, fmt?: string) =>
				fmt === 'yyyy-MM-dd HH:mm' ? (o.now ?? `${TODAY} 09:00`) : TODAY
		},
		MailApp: {
			getRemainingDailyQuota: () => 100,
			sendEmail: (to: string, subject: string, body: string) => mailed.push({ to, subject, body })
		},
		GmailApp: {
			getAliases: () => o.aliases ?? [],
			sendEmail: (to: string, subject: string, body: string, options?: { from?: string }) => {
				gmail.push(options !== undefined ? { kind: 'sent', to, subject, body, options } : { kind: 'sent', to, subject, body });
			},
			createDraft: (to: string, subject: string, body: string, options?: { from?: string }) => {
				gmail.push(options !== undefined ? { kind: 'draft', to, subject, body, options } : { kind: 'draft', to, subject, body });
			}
		},
		PropertiesService: {
			getScriptProperties: () => ({
				getProperty: (k: string) => props[k] ?? null,
				setProperty: (k: string, v: string) => {
					props[k] = v;
				},
				setProperties: (map: Record<string, string>) => {
					Object.assign(props, map);
				},
				getProperties: () => ({ ...props }),
				deleteProperty: (k: string) => delete props[k]
			})
		}
	};
	const ctx = load(globals, true, true);
	const sentCell = (row: number) => tabs.Shifts.values[row - 1][SENT_COL - 1];
	const sentNote = (row: number) => notesOf(tabs.Shifts)[row - 1][SENT_COL - 1];
	return { ctx, tabs, writes, noteWrites, gmail, mailed, logs, props, sentCell, sentNote };
}

describe('row 5: missing mode row is a config error (cases E-1, E-2)', () => {
	test('missing booked mode row (deleted or renamed key) holds booked kinds, writes no chip, reports problem, and lets other kinds run', () => {
		const shifts = [
			shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Sam Rivera', WITH_SHEETS),
			shiftRow('2026-12-12', '1pm', '3pm', 'Made-up Market', 'Alex Kim', SCHEDULED),
			shiftRow('2026-12-09', '10am', '12pm', 'Made-up Market', 'Sam Rivera', SCHEDULED)
		];
		// Deleted row (E-2) and renamed column A key (E-1)
		for (const over of [{}, { 'booked-mode': 'Send' }]) {
			const t = core.emailsReadTemplates(templateGrid({ booked: undefined, report: 'Draft' }, over));
			expect(t.emails.booked.modeFound).toBe(false);
			expect(t.emails['booked-scheduled'].modeFound).toBe(false);
			expect(t.emails.report.modeFound).toBe(true);

			const p = plan({ shifts, now: now(TODAY, '10:00'), modes: { booked: undefined, report: 'Draft' }, over });
			expect(p.steps.map((s: any) => [s.key, s.shiftRow, s.act, s.why])).toEqual([
				['booked', 2, 'hold', 'missing-mode'],
				['booked-scheduled', 3, 'hold', 'missing-mode'],
				['report', 4, 'email', undefined]
			]);
			expect(p.problems.map((x: any) => x.kind)).toEqual(['missing-mode', 'missing-mode']);
			expect(p.problems.every((x: any) => !x.words.includes('Sam') && !x.words.includes('Alex'))).toBe(true);
		}
		expect(core.EMAILS_WHY_WORDS['missing-mode']).toBeTruthy();
	});

	test('missing reminder mode row holds due reminders (including late bookings) without stamping a chip', () => {
		const shifts = [
			shiftRow('2026-12-11', '8am', '10am', 'Made-up Market', 'Alex Kim', WITH_SHEETS, '', 'Confirmation')
		];
		const noteGrid = [
			Array(SHIFTS_HEADER.length).fill(''),
			Array.from({ length: SHIFTS_HEADER.length }, (_, i) => (i === SENT_COL - 1 ? 'Confirmation sent 2026-12-10 09:00' : ''))
		];
		const p = plan({
			shifts,
			now: now(TODAY, '18:00'),
			modes: { booked: 'Draft', reminder: undefined, report: 'Off' },
			shiftNotes: noteGrid
		});
		expect(p.steps.map((s: any) => [s.key, s.act, s.why])).toEqual([['reminder', 'hold', 'missing-mode']]);
		expect(p.problems.map((x: any) => x.kind)).toEqual(['missing-mode']);
	});

	test('missing report mode row holds due reports without stamping a chip', () => {
		const shifts = [shiftRow('2026-12-09', '10am', '12pm', 'Made-up Market', 'Sam Rivera', SCHEDULED)];
		const p = plan({
			shifts,
			now: now(TODAY, '10:00'),
			modes: { booked: 'Off', reminder: 'Off', report: undefined }
		});
		expect(p.steps.map((s: any) => [s.key, s.act, s.why])).toEqual([['report', 'hold', 'missing-mode']]);
		expect(p.problems.map((x: any) => x.kind)).toEqual(['missing-mode']);
	});

	test('explicit booked-scheduled mode still works when booked mode is missing', () => {
		const shifts = [
			shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Sam Rivera', WITH_SHEETS),
			shiftRow('2026-12-12', '1pm', '3pm', 'Made-up Market', 'Alex Kim', SCHEDULED)
		];
		const p = plan({
			shifts,
			now: now(TODAY, '09:00'),
			modes: { booked: undefined, 'booked-scheduled': 'Draft' }
		});
		expect(p.steps.map((s: any) => [s.key, s.act, s.why])).toEqual([
			['booked', 'hold', 'missing-mode'],
			['booked-scheduled', 'email', undefined]
		]);
		expect(p.problems.map((x: any) => x.kind)).toEqual(['missing-mode']);
	});

	test('missing booked mode row holds the same-run reminder (booked-failed) instead of stamping booked late', () => {
		const shifts = [shiftRow('2026-12-11', '8am', '10am', 'Made-up Market', 'Alex Kim', WITH_SHEETS)];
		const p = plan({
			shifts,
			now: now(TODAY, '18:00'),
			modes: { booked: undefined, reminder: 'Draft', report: 'Off' }
		});
		expect(p.steps.map((s: any) => [s.key, s.act, s.why, s.outcome])).toEqual([
			['booked', 'hold', 'missing-mode', undefined],
			['reminder', 'hold', 'booked-failed', undefined]
		]);
	});

	test('any held confirmation (here bad send-as) holds the same-run reminder too', () => {
		const shifts = [shiftRow('2026-12-11', '8am', '10am', 'Made-up Market', 'Alex Kim', WITH_SHEETS)];
		const p = plan({
			shifts,
			now: now(TODAY, '18:00'),
			modes: { booked: 'Draft', reminder: 'Draft', report: 'Off' },
			sendAsOk: false
		});
		expect(p.steps.map((s: any) => [s.key, s.act, s.why, s.outcome])).toEqual([
			['booked', 'hold', 'send-as', undefined],
			['reminder', 'hold', 'booked-failed', undefined]
		]);
	});

	test('baseline still marks not sent, baseline without missing-mode problems', () => {
		const shifts = [shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Sam Rivera', WITH_SHEETS)];
		const p = plan({ shifts, now: now(TODAY, '09:00'), modes: { booked: undefined }, baseline: true });
		expect(p.steps.map((s: any) => [s.key, s.act, s.outcome])).toEqual([['booked', 'mark', 'not sent, baseline']]);
		expect(p.problems).toEqual([]);
	});

	test('Main.js: missing mode row writes no chip, lets other kinds run, and alerts via emailsFail_ at most once a day', () => {
		const shifts = [
			shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS),
			shiftRow('2026-12-09', '10am', '12pm', 'Made-up Market', 'Sam Rivera', SCHEDULED)
		];
		const f = fakes({
			templates: templateGrid({ booked: undefined, report: 'Draft' }),
			shifts,
			now: `${TODAY} 10:00`
		});
		f.ctx.runEmails();
		f.ctx.runEmails();
		expect(f.gmail.map((g) => g.to)).toEqual(['sam@example.com']);
		expect(f.sentCell(2)).toBe('');
		expect(f.sentNote(2)).toBe('');
		expect(f.sentCell(3)).toBe('After-shift');
		expect(f.mailed).toHaveLength(1);
		expect(f.mailed[0].body).toContain('mode row is missing');
		expect(f.props.emailsFailureMailedOn).toBe(TODAY);
		const log = f.logs.join('\n');
		expect(log).toContain('Shifts rows 2');
		expect(log).not.toContain('Alex');
		expect(log).not.toContain('alex@example.com');
	});

	test('Main.js: recipient guard still blocks emailsFail_ on a copy when a mode row is missing', () => {
		const shifts = [shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS)];
		const f = fakes({
			templates: templateGrid({ booked: undefined }),
			shifts,
			spreadsheetId: 'copy-id',
			liveId: '',
			me: 'organizer@example.com',
			auditSettings: [['Allowed recipient'], ['sam@example.com']]
		});
		f.ctx.runEmails();
		expect(f.sentCell(2)).toBe('');
		expect(f.writes).toEqual([]);
		expect(f.mailed).toEqual([]);
		expect(f.props.emailsFailureMailedOn).toBeUndefined();
	});
});

describe('row 6: marks stamp regardless of send-as/from-address, and blank booked-scheduled fallback (EM-3, EM-4, EM-11, EM-14)', () => {
	test('emailsPlan stamps not sent, Off and booked late marks even when sendAsOk is false; only drafts and sends are held', () => {
		const shifts = [
			shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Sam Rivera', WITH_SHEETS),
			shiftRow('2026-12-11', '8am', '10am', 'Made-up Market', 'Alex Kim', WITH_SHEETS, '', 'Confirmation'),
			shiftRow('2026-12-09', '10am', '12pm', 'Made-up Market', 'Sam Rivera', SCHEDULED)
		];
		const noteGrid = [
			Array(SHIFTS_HEADER.length).fill(''),
			Array(SHIFTS_HEADER.length).fill(''),
			Array.from({ length: SHIFTS_HEADER.length }, (_, i) => (i === SENT_COL - 1 ? 'Confirmation sent 2026-12-10 09:00' : '')),
			Array(SHIFTS_HEADER.length).fill('')
		];
		const p = plan({
			shifts,
			now: now(TODAY, '18:00'),
			modes: { booked: 'Draft', reminder: 'Draft', report: 'Off' },
			sendAsOk: false,
			shiftNotes: noteGrid
		});
		expect(p.steps.map((s: any) => [s.key, s.shiftRow, s.act, s.why ?? s.outcome])).toEqual([
			['booked', 2, 'hold', 'send-as'],
			['reminder', 3, 'mark', 'not sent, booked late'],
			['report', 4, 'mark', 'not sent, Off']
		]);
	});

	test('emailsPlan stamps not sent, Off even when fromAddressOk is false; only drafts and sends are held', () => {
		const shifts = [
			shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Sam Rivera', WITH_SHEETS),
			shiftRow('2026-12-09', '10am', '12pm', 'Made-up Market', 'Sam Rivera', SCHEDULED)
		];
		const p = plan({
			shifts,
			now: now(TODAY, '10:00'),
			modes: { booked: 'Send', reminder: 'Off', report: 'Off' },
			fromAddressOk: false
		});
		expect(p.steps.map((s: any) => [s.key, s.shiftRow, s.act, s.why ?? s.outcome])).toEqual([
			['booked', 2, 'hold', 'from-address'],
			['report', 3, 'mark', 'not sent, Off']
		]);
		expect(p.problems.map((x: any) => x.kind)).toEqual(['from-address']);
	});

	test('Main.js: bad send-as while any mode is on still writes Off chips, holds the send, and alerts once', () => {
		const shifts = [
			shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS),
			shiftRow('2026-12-09', '10am', '12pm', 'Made-up Market', 'Sam Rivera', SCHEDULED)
		];
		const f = fakes({
			templates: templateGrid({ booked: 'Send', reminder: 'Off', report: 'Off' }),
			shifts,
			now: `${TODAY} 10:00`,
			me: 'wrong-account@example.org'
		});
		f.ctx.runEmails();
		expect(f.gmail).toEqual([]);
		expect(f.sentCell(2)).toBe('');
		expect(f.sentCell(3)).toBe('After-shift');
		expect(f.sentNote(3)).toContain('After-shift not sent, Off');
		expect(f.mailed).toHaveLength(1);
		expect(f.mailed[0].body).toContain('send as');
	});

	test('Main.js: bad from address while any mode is on still writes Off chips, holds the draft, and alerts once without leaking the address', () => {
		const shifts = [
			shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS),
			shiftRow('2026-12-09', '10am', '12pm', 'Made-up Market', 'Sam Rivera', SCHEDULED)
		];
		const f = fakes({
			templates: templateGrid({ booked: 'Draft', reminder: 'Off', report: 'Off' }, { 'from address': 'bad-alias@example.com' }),
			shifts,
			now: `${TODAY} 10:00`,
			aliases: []
		});
		f.ctx.runEmails();
		expect(f.gmail).toEqual([]);
		expect(f.sentCell(2)).toBe('');
		expect(f.sentCell(3)).toBe('After-shift');
		expect(f.sentNote(3)).toContain('After-shift not sent, Off');
		expect(f.mailed).toHaveLength(1);
		expect(f.mailed[0].body).toContain('from address');
		expect(f.mailed[0].body).not.toContain('bad-alias@example.com');
	});

	test('blank booked-scheduled mode row falls back to booked mode (Draft, Send, Off, and missing)', () => {
		const draft = core.emailsReadTemplates(templateGrid({ booked: 'Draft', 'booked-scheduled': '' }));
		expect(draft.emails['booked-scheduled'].mode).toBe('draft');
		expect(draft.emails['booked-scheduled'].modeFound).toBe(true);

		const spaces = core.emailsReadTemplates(templateGrid({ booked: 'Send', 'booked-scheduled': '   ' }));
		expect(spaces.emails['booked-scheduled'].mode).toBe('send');
		expect(spaces.emails['booked-scheduled'].modeFound).toBe(true);

		const off = core.emailsReadTemplates(templateGrid({ booked: 'Off', 'booked-scheduled': '' }));
		expect(off.emails['booked-scheduled'].mode).toBe('off');
		expect(off.emails['booked-scheduled'].modeFound).toBe(true);

		const explicitOff = core.emailsReadTemplates(templateGrid({ booked: 'Send', 'booked-scheduled': 'Off' }));
		expect(explicitOff.emails['booked-scheduled'].mode).toBe('off');
		expect(explicitOff.emails['booked-scheduled'].modeFound).toBe(true);

		const missingBase = core.emailsReadTemplates(templateGrid({ booked: undefined, 'booked-scheduled': '' }));
		expect(missingBase.emails['booked-scheduled'].modeFound).toBe(false);
	});

	test('Main.js: blank booked-scheduled mode drafts/sends Confirmed, sheets scheduled using booked mode', () => {
		const shifts = [shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Sam Rivera', SCHEDULED, 'S-1')];
		const sheetLog = [
			['ID', 'Sheets', 'Drop-off/pickup scheduled', 'Who delivers', 'Handoff location', 'Delivered on'],
			['S-1', '10', '2026-12-11', 'Volunteer picks up', 'Library steps', '']
		];
		const fDraft = fakes({
			templates: templateGrid({ booked: 'Draft', 'booked-scheduled': '' }),
			shifts,
			sheetLog
		});
		fDraft.ctx.runEmails();
		expect(fDraft.gmail).toHaveLength(1);
		expect(fDraft.gmail[0].kind).toBe('draft');
		expect(fDraft.gmail[0].body).toContain('Your sheet pickup is scheduled for Friday at Library steps.');
		expect(fDraft.sentCell(2)).toBe('Confirmation');

		const fSend = fakes({
			templates: templateGrid({ booked: 'Send', 'booked-scheduled': '   ' }),
			shifts: [shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Sam Rivera', SCHEDULED, 'S-1')],
			sheetLog
		});
		fSend.ctx.runEmails();
		expect(fSend.gmail).toHaveLength(1);
		expect(fSend.gmail[0].kind).toBe('sent');
		expect(fSend.sentCell(2)).toBe('Confirmation');
	});
});

describe('report email date shows the weekday', () => {
	test('report email {date} includes the weekday while booked and booked-scheduled {date} stay month and ordinal day', () => {
		const shifts = [
			shiftRow('2026-12-10', '10am', '12pm', 'Made-up Market', 'Sam Rivera', WITH_SHEETS),
			shiftRow('2026-12-10', '4pm', '6pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS),
			shiftRow('2026-12-10', '4pm', '6pm', 'Made-up Market', 'Sam Rivera', SCHEDULED)
		];
		const p = plan({
			shifts,
			now: now('2026-12-10', '13:00'),
			modes: { booked: 'Draft', reminder: 'Off', report: 'Draft' }
		});
		const byKey = Object.fromEntries(p.steps.map((s: any) => [`${s.key}:${s.shiftRow}`, s]));
		expect(byKey['report:2'].mail.subject).toBe('Signed sheets pickup and quick report: Made-up Market, Thursday, December 10th');
		expect(byKey['booked:3'].mail.subject).toBe("You're booked: Made-up Market, December 10th");
		expect(byKey['booked-scheduled:4'].mail.subject).toBe("You're booked: Made-up Market, December 10th");

		const person = { name: 'Sam Rivera', link: LINK };
		const thursdayShift = { row: 2, date: '2026-12-10', start: '10:00', end: '12:00', location: 'Made-up Market', volunteer: 'Sam Rivera', status: 'confirmed with sheets', stackId: '', sent: [] };
		const ctx = { today: '2026-12-10', shifts: [], addresses: {}, stacks: {} };
		expect(core.emailsValues('report', person, thursdayShift, ctx).date).toBe('Thursday, December 10th');
		expect(core.emailsValues('booked', person, thursdayShift, ctx).date).toBe('December 10th');
		expect(core.emailsValues('booked-scheduled', person, thursdayShift, ctx).date).toBe('December 10th');
	});
});

describe('the live configuration', () => {
	test('all four modes Send, no booked-scheduled mode row, blank from address, good send-as: each due email sends once with its usual chip', () => {
		const modes = { welcome: 'Send', booked: 'Send', reminder: 'Send', report: 'Send', 'booked-scheduled': undefined };
		const over = { 'from address': '' };
		const t = core.emailsReadTemplates(templateGrid(modes, over));
		expect(t.fromAddress).toBeFalsy();
		expect(t.emails['booked-scheduled'].mode).toBe('send');
		expect(t.emails['booked-scheduled'].modeFound).toBe(true);
		const shifts = [
			shiftRow('2026-12-14', '10am', '12pm', 'Made-up Market', 'Sam Rivera', SCHEDULED),
			shiftRow('2026-12-11', '4pm', '6pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, '', 'Confirmation'),
			shiftRow('2026-12-09', '10am', '12pm', 'Made-up Market', 'Sam Rivera', SCHEDULED, '', 'Confirmation')
		];
		const p = plan({ shifts, now: now(TODAY, '18:00'), modes, over, sendAsOk: true, fromAddressOk: true });
		expect(p.problems).toEqual([]);
		expect(p.steps.map((s: any) => [s.key, s.shiftRow, s.act, s.chip, t.emails[s.key].mode])).toEqual([
			['booked-scheduled', 2, 'email', 'Confirmation', 'send'],
			['reminder', 3, 'email', 'Day-before', 'send'],
			['report', 4, 'email', 'After-shift', 'send']
		]);
		const report = p.steps.find((s: any) => s.key === 'report');
		expect(report.mail.subject).toBe('Signed sheets pickup and quick report: Made-up Market, Wednesday, December 9th');

		const f = fakes({ templates: templateGrid(modes, over), shifts: shifts.map((r) => [...r]), now: `${TODAY} 18:00` });
		f.ctx.runEmails();
		f.ctx.runEmails();
		expect(f.gmail.map((g) => [g.kind, g.to])).toEqual([
			['sent', 'sam@example.com'],
			['sent', 'alex@example.com'],
			['sent', 'sam@example.com']
		]);
		expect(f.mailed).toEqual([]);
		expect(f.sentCell(2)).toBe('Confirmation');
		expect(f.sentCell(3)).toBe('Confirmation, Day-before');
		expect(f.sentCell(4)).toBe('Confirmation, After-shift');
	});
});
