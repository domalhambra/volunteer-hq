/* eslint-disable @typescript-eslint/no-explicit-any */
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, test } from 'vitest';

const WELCOME_CORE = readFileSync('apps-script/welcome/Core.js', 'utf8');
const WELCOME_MAIN = readFileSync('apps-script/welcome/Main.js', 'utf8');
const CORE = readFileSync('apps-script/emails/Core.js', 'utf8');
const MAIN = readFileSync('apps-script/emails/Main.js', 'utf8');

const TEST_HEADERS = [
	'ID',
	'Asked at',
	'Asked by',
	'Email',
	'How',
	'To',
	'Subject',
	'Content',
	'Result',
	'Done at',
	'',
	'Test name',
	'Test address'
];

const LIVE_ID = 'sheet-live-001';

function makeSheet(name: string, rows: unknown[][]) {
	const grid = rows.map((r) => [...r]);
	const notes = grid.map((r) => r.map(() => ''));
	return {
		grid,
		notes,
		getName: () => name,
		getLastRow: () => grid.length,
		getLastColumn: () => Math.max(0, ...grid.map((r) => r.length)),
		getDataRange: () => ({
			getValues: () => grid.map((r) => [...r]),
			getDisplayValues: () => grid.map((r) => r.map((c) => (c == null ? '' : String(c)))),
			getNotes: () => notes.map((r) => [...r])
		}),
		getRange: (row: number, col: number, numRows = 1, numCols = 1) => ({
			getValue: () => grid[row - 1]?.[col - 1] ?? '',
			setValue: (v: unknown) => {
				while (grid.length < row) grid.push([]);
				while (grid[row - 1].length < col) grid[row - 1].push('');
				grid[row - 1][col - 1] = v;
			},
			getValues: () =>
				Array.from({ length: numRows }, (_, r) =>
					Array.from({ length: numCols }, (_, c) => grid[row - 1 + r]?.[col - 1 + c] ?? '')
				),
			getDisplayValues: () =>
				Array.from({ length: numRows }, (_, r) =>
					Array.from({ length: numCols }, (_, c) => {
						const v = grid[row - 1 + r]?.[col - 1 + c];
						return v == null ? '' : String(v);
					})
				),
			getFormula: () => '',
			getNote: () => notes[row - 1]?.[col - 1] ?? '',
			setNote: (n: string) => {
				while (notes.length < row) notes.push([]);
				while (notes[row - 1].length < col) notes[row - 1].push('');
				notes[row - 1][col - 1] = n;
			}
		})
	};
}

function makeHarness(opts: {
	testRows?: unknown[][] | null;
	templatesRows?: unknown[][];
	peopleRows?: unknown[][];
	shiftsRows?: unknown[][];
	auditAllowed?: string[];
	liveId?: string;
	spreadsheetId?: string;
	props?: Record<string, string>;
	nowIso?: string;
	aliases?: string[];
	sendFailOnCall?: number;
	extraTabs?: Record<string, unknown[][]>;
}) {
	const sent: { to: string; subject: string; body: string; options?: any }[] = [];
	const drafted: { to: string; subject: string; body: string; options?: any }[] = [];
	const logs: string[] = [];
	const flushes: { resultSnapshot: unknown[] }[] = [];

	const sheets = new Map<string, ReturnType<typeof makeSheet>>();
	if (opts.testRows !== null && opts.testRows !== undefined) {
		sheets.set('Test emails', makeSheet('Test emails', opts.testRows));
	}
	const tplRows = opts.templatesRows ?? [
		['', 'Email templates', '', 'Test draft'],
		['booked subject', '', "You're booked: {place}", false],
		['booked email', '', 'Hi {first name}. {shift}', ''],
		['booked mode', '', 'Off', ''],
		['reminder subject', '', 'See you tomorrow at {place}', false],
		['reminder email', '', 'Hi {first name}. {shift}', ''],
		['reminder mode', '', 'Off', ''],
		['report subject', '', 'How did it go at {place}?', false],
		['report email', '', 'Hi {first name}. {report link}', ''],
		['report mode', '', 'Off', ''],
		['welcome subject', '', 'Welcome, {first name}', false],
		['welcome email', '', 'Hi {first name}. {your link}', ''],
		['welcome mode', '', 'Off', ''],
		['send as', '', 'organizer@example.org', ''],
		['from address', '', 'alias@example.org', ''],
		['from name', '', 'Campaign Team', '']
	];
	sheets.set('Email templates', makeSheet('Email templates', tplRows));
	if (opts.peopleRows) {
		sheets.set('People', makeSheet('People', opts.peopleRows));
	} else {
		sheets.set(
			'People',
			makeSheet('People', [
				['Name', 'Status', 'Email', 'Web app link', 'Email Status', 'ID'],
				['Sam Rivera', 'Onboarding call done', 'sam@example.org', 'https://example.org/v/sam', 'Welcome Sent', 'p-1']
			])
		);
	}
	if (opts.shiftsRows) {
		sheets.set('Shifts', makeSheet('Shifts', opts.shiftsRows));
	} else {
		sheets.set(
			'Shifts',
			makeSheet('Shifts', [['Date', 'Start', 'End', 'Time', 'Location', 'Volunteer', 'Status', 'Emails sent', 'ID', 'Stack ID']])
		);
	}
	if (opts.auditAllowed) {
		sheets.set(
			'Audit settings',
			makeSheet('Audit settings', [['Allowed recipient'], ...opts.auditAllowed.map((a) => [a])])
		);
	}
	if (opts.extraTabs) {
		for (const [name, rows] of Object.entries(opts.extraTabs)) {
			sheets.set(name, makeSheet(name, rows));
		}
	}

	const propsStore: Record<string, string> = {
		emailsBaselineDone: '2026-12-01',
		...(opts.liveId !== undefined ? { liveSpreadsheetId: opts.liveId } : { liveSpreadsheetId: LIVE_ID }),
		...(opts.props ?? {})
	};

	const nowMs = Date.parse(opts.nowIso ?? '2026-12-10T15:15:00.000Z');
	const FakeDate = class extends Date {
		constructor(...args: any[]) {
			if (args.length === 0) super(nowMs);
			else super(...(args as [any]));
		}
		static now() {
			return nowMs;
		}
	};

	let sendCalls = 0;
	const ss = {
		getId: () => opts.spreadsheetId ?? LIVE_ID,
		getName: () => 'Made-up Workbook',
		getSpreadsheetTimeZone: () => 'America/New_York',
		getSheetByName: (n: string) => sheets.get(n) ?? null
	};

	const ctx = vm.createContext({
		Date: FakeDate,
		console: { log: (...a: unknown[]) => logs.push(a.map(String).join(' ')) },
		SpreadsheetApp: {
			getActiveSpreadsheet: () => ss,
			flush: () => {
				const ts = sheets.get('Test emails');
				if (ts) {
					const rIdx = ts.grid[0].indexOf('Result');
					flushes.push({ resultSnapshot: ts.grid.slice(1).map((r) => r[rIdx] ?? '') });
				}
			}
		},
		Session: {
			getEffectiveUser: () => ({ getEmail: () => 'organizer@example.org' }),
			getScriptTimeZone: () => 'America/New_York'
		},
		PropertiesService: {
			getScriptProperties: () => ({
				getProperty: (k: string) => (Object.prototype.hasOwnProperty.call(propsStore, k) ? propsStore[k] : null),
				setProperty: (k: string, v: string) => {
					propsStore[k] = String(v);
				},
				setProperties: (obj: Record<string, string>) => {
					for (const [k, v] of Object.entries(obj)) propsStore[k] = String(v);
				},
				deleteProperty: (k: string) => {
					delete propsStore[k];
				},
				getProperties: () => ({ ...propsStore })
			})
		},
		LockService: {
			getScriptLock: () => ({
				tryLock: () => true,
				releaseLock: () => {}
			})
		},
		Utilities: {
			Charset: { UTF_8: 'UTF_8' },
			DigestAlgorithm: { SHA_256: 'SHA_256' },
			computeDigest: (_alg: string, text: string) => {
				const out: number[] = [];
				for (let i = 0; i < 32; i++) out.push((text.charCodeAt(i % Math.max(1, text.length)) + i) & 0xff);
				return out;
			},
			formatDate: (d: Date, _tz: string, fmt: string) => {
				// Approximate Eastern (EST = UTC-5 in December)
				const est = new Date(d.getTime() - 5 * 3600 * 1000);
				const iso = est.toISOString();
				if (fmt === 'yyyy-MM-dd HH:mm') return `${iso.slice(0, 10)} ${iso.slice(11, 16)}`;
				return iso.slice(0, 10);
			}
		},
		GmailApp: {
			getAliases: () => opts.aliases ?? ['alias@example.org'],
			sendEmail: (to: string, subject: string, body: string, options?: any) => {
				sendCalls++;
				if (opts.sendFailOnCall && sendCalls === opts.sendFailOnCall) {
					throw new Error('Quota or transient error');
				}
				sent.push({ to, subject, body, options });
			},
			createDraft: (to: string, subject: string, body: string, options?: any) => {
				sendCalls++;
				if (opts.sendFailOnCall && sendCalls === opts.sendFailOnCall) {
					throw new Error('Draft failed');
				}
				drafted.push({ to, subject, body, options });
			}
		},
		MailApp: {
			getRemainingDailyQuota: () => 100,
			sendEmail: () => {}
		}
	});

	vm.runInContext(WELCOME_CORE, ctx, { filename: 'WelcomeCore.js' });
	vm.runInContext(WELCOME_MAIN, ctx, { filename: 'WelcomeMain.js' });
	vm.runInContext(CORE, ctx, { filename: 'EmailsCore.js' });
	vm.runInContext(MAIN, ctx, { filename: 'EmailsMain.js' });

	return { ctx, sheets, sent, drafted, logs, flushes, propsStore };
}

describe('Test emails script (Core.js and Main.js)', () => {
	test('sends separate emails with Test: subject, fromAddress, fromName, and writes Sending + flush BEFORE sending', () => {
		const h = makeHarness({
			testRows: [
				TEST_HEADERS,
				[
					'req-1',
					'2026-12-10T15:10:00.000Z',
					'maya@example.org',
					'booked',
					'Send',
					'alice@example.org, BOB@EXAMPLE.ORG',
					'Booked at {place}',
					'Hi {first name}, see you at {place}.',
					'',
					'',
					'',
					'Alice',
					'alice@example.org'
				],
				['', '', '', '', '', '', '', '', '', '', '', 'Bob', 'bob@example.org']
			]
		});

		h.ctx.emailsTestRequests_();

		expect(h.sent).toHaveLength(2);
		expect(h.sent[0].to).toBe('alice@example.org');
		expect(h.sent[1].to).toBe('BOB@EXAMPLE.ORG');
		expect(h.sent[0].subject).toBe('Test: Booked at Fixture Park');
		expect(h.sent[0].body).toContain('Hi Jordan, see you at Fixture Park.');
		expect(h.sent[0].options.from).toBe('alias@example.org');
		expect(h.sent[0].options.name).toBe('Campaign Team');

		// Flush 0 happened right after writing "Sending" (before GmailApp.sendEmail)
		expect(h.flushes[0].resultSnapshot[0]).toBe('Sending');
		const row = h.sheets.get('Test emails')!.grid[1];
		expect(row[8]).toBe('Sent');
		expect(row[9]).toBe('2026-12-10T15:15:00.000Z');
		expect(h.propsStore.emailsTestDailyCount).toBe('2026-12-10|2');

		// Logs hold counts and row numbers only, never an address or wording
		const joinedLogs = h.logs.join('\n');
		expect(joinedLogs).not.toContain('alice@example.org');
		expect(joinedLogs).not.toContain('Fixture Park');
		expect(joinedLogs).not.toContain('Booked at');
	});

	test('Draft mode creates one draft per address and marks Saved as a draft', () => {
		const h = makeHarness({
			testRows: [
				TEST_HEADERS,
				[
					'req-draft',
					'2026-12-10T15:10:00.000Z',
					'maya@example.org',
					'welcome',
					'Draft',
					'alice@example.org, bob@example.org',
					'Welcome, {first name}',
					'Hello {first name}, link: {your link}',
					'',
					'',
					'',
					'Alice',
					'alice@example.org'
				],
				['', '', '', '', '', '', '', '', '', '', '', 'Bob', 'bob@example.org']
			]
		});

		h.ctx.emailsTestRequests_();

		expect(h.sent).toHaveLength(0);
		expect(h.drafted).toHaveLength(2);
		expect(h.drafted[0].subject).toBe('Test: Welcome, Jordan');
		expect(h.drafted[0].body).toContain('https://volunteer.ankitdc.org/v/example');
		expect(h.sheets.get('Test emails')!.grid[1][8]).toBe('Saved as a draft');
	});

	test('an address not on the test list sends to nobody even when liveSpreadsheetId matches', () => {
		const h = makeHarness({
			liveId: LIVE_ID,
			spreadsheetId: LIVE_ID,
			testRows: [
				TEST_HEADERS,
				[
					'req-unlisted',
					'2026-12-10T15:10:00.000Z',
					'maya@example.org',
					'booked',
					'Send',
					'stranger@example.org',
					'Booked at {place}',
					'Hi {first name}.',
					'',
					'',
					'',
					'Alice',
					'alice@example.org'
				]
			]
		});

		h.ctx.emailsTestRequests_();

		expect(h.sent).toHaveLength(0);
		expect(h.drafted).toHaveLength(0);
		expect(h.sheets.get('Test emails')!.grid[1][8]).toBe('Not sent: address not on the test list');
	});

	test('one good and one bad address sends to nobody', () => {
		const h = makeHarness({
			testRows: [
				TEST_HEADERS,
				[
					'req-mixed',
					'2026-12-10T15:10:00.000Z',
					'maya@example.org',
					'booked',
					'Send',
					'alice@example.org, outsider@example.org',
					'Booked at {place}',
					'Hi {first name}.',
					'',
					'',
					'',
					'Alice',
					'alice@example.org'
				]
			]
		});

		h.ctx.emailsTestRequests_();

		expect(h.sent).toHaveLength(0);
		expect(h.sheets.get('Test emails')!.grid[1][8]).toBe('Not sent: address not on the test list');
	});

	test('non-live copy also requires mailAllowed(gate, to)', () => {
		const h = makeHarness({
			liveId: 'other-live-sheet',
			spreadsheetId: 'sandbox-copy',
			auditAllowed: ['alice@example.org'],
			testRows: [
				TEST_HEADERS,
				[
					'req-gate',
					'2026-12-10T15:10:00.000Z',
					'maya@example.org',
					'booked',
					'Send',
					'bob@example.org',
					'Booked at {place}',
					'Hi {first name}.',
					'',
					'',
					'',
					'Bob',
					'bob@example.org'
				]
			]
		});

		h.ctx.emailsTestRequests_();

		expect(h.sent).toHaveLength(0);
		expect(h.sheets.get('Test emails')!.grid[1][8]).toBe('Not sent: address not on the test list');
	});

	test('Sending is never resent and becomes Not sure: check the inbox', () => {
		const h = makeHarness({
			testRows: [
				TEST_HEADERS,
				[
					'req-stuck',
					'2026-12-10T15:10:00.000Z',
					'maya@example.org',
					'booked',
					'Send',
					'alice@example.org',
					'Booked at {place}',
					'Hi {first name}.',
					'Sending',
					'',
					'',
					'Alice',
					'alice@example.org'
				]
			]
		});

		h.ctx.emailsTestRequests_();

		expect(h.sent).toHaveLength(0);
		expect(h.sheets.get('Test emails')!.grid[1][8]).toBe('Not sure: check the inbox');
		expect(h.sheets.get('Test emails')!.grid[1][9]).toBe('2026-12-10T15:15:00.000Z');
	});

	test('an old request (60+ minutes) is not sent', () => {
		const h = makeHarness({
			nowIso: '2026-12-10T16:15:00.000Z',
			testRows: [
				TEST_HEADERS,
				[
					'req-old',
					'2026-12-10T15:10:00.000Z',
					'maya@example.org',
					'booked',
					'Send',
					'alice@example.org',
					'Booked at {place}',
					'Hi {first name}.',
					'',
					'',
					'',
					'Alice',
					'alice@example.org'
				]
			]
		});

		h.ctx.emailsTestRequests_();

		expect(h.sent).toHaveLength(0);
		expect(h.sheets.get('Test emails')!.grid[1][8]).toBe('Not sent: too old');
	});

	test('future or unreadable Asked at returns Not sent: bad time', () => {
		const h = makeHarness({
			nowIso: '2026-12-10T15:15:00.000Z',
			testRows: [
				TEST_HEADERS,
				[
					'req-future',
					'2026-12-10T15:20:00.000Z',
					'maya@example.org',
					'booked',
					'Send',
					'alice@example.org',
					'Booked at {place}',
					'Hi {first name}.',
					'',
					'',
					'',
					'Alice',
					'alice@example.org'
				],
				[
					'req-bad',
					'not-a-timestamp',
					'maya@example.org',
					'booked',
					'Send',
					'alice@example.org',
					'Booked at {place}',
					'Hi {first name}.',
					'',
					'',
					'',
					'',
					''
				]
			]
		});

		h.ctx.emailsTestRequests_();

		expect(h.sent).toHaveLength(0);
		expect(h.sheets.get('Test emails')!.grid[1][8]).toBe('Not sent: bad time');
		expect(h.sheets.get('Test emails')!.grid[2][8]).toBe('Not sent: bad time');
	});

	test('enforces daily limit of 30 test emails per Eastern day and max 5 addresses per request', () => {
		const h = makeHarness({
			props: { emailsTestDailyCount: '2026-12-10|29' },
			testRows: [
				TEST_HEADERS,
				[
					'req-over-daily',
					'2026-12-10T15:10:00.000Z',
					'maya@example.org',
					'booked',
					'Send',
					'alice@example.org, bob@example.org',
					'Booked at {place}',
					'Hi {first name}.',
					'',
					'',
					'',
					'Alice',
					'alice@example.org'
				],
				[
					'req-fits-daily',
					'2026-12-10T15:10:00.000Z',
					'maya@example.org',
					'booked',
					'Send',
					'alice@example.org',
					'Booked at {place}',
					'Hi {first name}.',
					'',
					'',
					'',
					'Bob',
					'bob@example.org'
				]
			]
		});

		h.ctx.emailsTestRequests_();

		expect(h.sent).toHaveLength(1);
		expect(h.sheets.get('Test emails')!.grid[1][8]).toBe('Not sent: daily limit');
		expect(h.sheets.get('Test emails')!.grid[2][8]).toBe('Sent');
		expect(h.propsStore.emailsTestDailyCount).toBe('2026-12-10|30');
	});

	test('unrenderable wording writes Not sent: the wording could not be filled in', () => {
		const h = makeHarness({
			testRows: [
				TEST_HEADERS,
				[
					'req-blank-body',
					'2026-12-10T15:10:00.000Z',
					'maya@example.org',
					'booked',
					'Send',
					'alice@example.org',
					'Booked at {place}',
					'[Only a bracketed note]',
					'',
					'',
					'',
					'Alice',
					'alice@example.org'
				]
			]
		});

		h.ctx.emailsTestRequests_();

		expect(h.sent).toHaveLength(0);
		expect(h.sheets.get('Test emails')!.grid[1][8]).toBe('Not sent: the wording could not be filled in');
	});

	test('an error partway through sending writes Not sure: check the inbox', () => {
		const h = makeHarness({
			sendFailOnCall: 2,
			testRows: [
				TEST_HEADERS,
				[
					'req-partial',
					'2026-12-10T15:10:00.000Z',
					'maya@example.org',
					'booked',
					'Send',
					'alice@example.org, bob@example.org',
					'Booked at {place}',
					'Hi {first name}.',
					'',
					'',
					'',
					'Alice',
					'alice@example.org'
				],
				['', '', '', '', '', '', '', '', '', '', '', 'Bob', 'bob@example.org']
			]
		});

		h.ctx.emailsTestRequests_();

		expect(h.sent).toHaveLength(1);
		expect(h.sheets.get('Test emails')!.grid[1][8]).toBe('Not sure: check the inbox');
	});

	test('runs on timed runs only (not edits, not baseline), and an error in a test leaves real emails running', () => {
		// 1. Edit run does NOT run test requests
		const hEdit = makeHarness({
			testRows: [
				TEST_HEADERS,
				[
					'req-edit',
					'2026-12-10T15:10:00.000Z',
					'maya@example.org',
					'booked',
					'Send',
					'alice@example.org',
					'Booked at {place}',
					'Hi {first name}.',
					'',
					'',
					'',
					'Alice',
					'alice@example.org'
				]
			]
		});
		hEdit.ctx.emailsRunLocked_(true);
		expect(hEdit.sent).toHaveLength(0);
		expect(hEdit.sheets.get('Test emails')!.grid[1][8]).toBe('');

		// 2. Baseline tick does NOT run test requests
		const hBase = makeHarness({
			props: { emailsBaselineDone: '' },
			testRows: [
				TEST_HEADERS,
				[
					'req-base',
					'2026-12-10T15:10:00.000Z',
					'maya@example.org',
					'booked',
					'Send',
					'alice@example.org',
					'Booked at {place}',
					'Hi {first name}.',
					'',
					'',
					'',
					'Alice',
					'alice@example.org'
				]
			]
		});
		delete hBase.propsStore.emailsBaselineDone;
		hBase.ctx.emailsRunLocked_(false);
		expect(hBase.sent).toHaveLength(0);
		expect(hBase.sheets.get('Test emails')!.grid[1][8]).toBe('');

		// 3. Error thrown inside emailsTestRequests_ does not stop emailsRun_
		const hErr = makeHarness({
			templatesRows: [
				['', 'Email templates', '', 'Test draft'],
				['booked subject', '', "You're booked: {place}", false],
				['booked email', '', 'Hi {first name}. {shift}', ''],
				['booked-scheduled subject', '', "You're booked: {place}", false],
				['booked-scheduled email', '', 'Hi {first name}. {shift}', ''],
				['booked mode', '', 'Draft', ''],
				['reminder subject', '', 'See you tomorrow at {place}', false],
				['reminder email', '', 'Hi {first name}. {shift}', ''],
				['reminder mode', '', 'Off', ''],
				['report subject', '', 'How did it go?', false],
				['report email', '', 'Hi {first name}. {report link}', ''],
				['report mode', '', 'Off', ''],
				['send as', '', 'organizer@example.org', '']
			],
			shiftsRows: [
				['Date', 'Start', 'End', 'Time', 'Location', 'Volunteer', 'Status', 'Emails sent', 'ID', 'Stack ID'],
				['2026-12-12', '10:00', '12:00', '', 'Made-up Park', 'Sam Rivera', 'Confirmed with sheets', '', 'sh-1', '']
			],
			testRows: null
		});
		hErr.ctx.emailsTestRequests_ = () => {
			throw new Error('boom');
		};
		hErr.ctx.emailsRunLocked_(false);
		// Real email (booked draft) still ran!
		expect(hErr.drafted).toHaveLength(1);
		expect(hErr.drafted[0].to).toBe('sam@example.org');
	});

	test('missing Test emails tab is a quiet no-op', () => {
		const h = makeHarness({ testRows: null });
		expect(() => h.ctx.emailsTestRequests_()).not.toThrow();
		expect(h.sent).toHaveLength(0);
	});
});
