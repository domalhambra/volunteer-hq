/* eslint-disable @typescript-eslint/no-explicit-any */
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, test } from 'vitest';

/* Audit backlog row 30: reassigned shift clears old volunteer's chips using People ID notes. Made-up rows only. */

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
const SAM_V = core.emailsShortHash_('sam rivera');
const SAM_TAG = `[id:p-1 v:${SAM_V}]`;

const LINK = 'https://example.com/v/made-up-token';
const TODAY = '2026-12-10';
const PEOPLE_HEADER = ['Name', 'Status', 'Email', 'Phone', 'Web app link', 'Email Status', 'ID'];
const SHIFTS_HEADER = ['Date', 'Start', 'End', 'Time', 'Location', 'Spots', 'Volunteer', 'Status', 'Emails sent', 'ID', 'Stack ID'];
const VOLUNTEER_COL = 7;
const SENT_COL = 9;
const WITH_SHEETS = 'Confirmed with sheets';

const shiftRow = (
	date: string,
	start: string,
	end: string,
	place: string,
	volunteer: string,
	status: string,
	sent = '',
	id = 'sh-1',
	stack = ''
) => [date, start, end, '', place, '1 of 1', volunteer, status, sent, id, stack];

function peopleGrid() {
	return [
		PEOPLE_HEADER,
		['Sam Rivera', 'Onboarding call done', 'sam@example.com', '202-555-0101', `${LINK}-1`, 'Welcome', 'p-1'],
		['Alex Kim', 'Onboarding call done', 'alex@example.com', '202-555-0102', `${LINK}-2`, 'Welcome', 'p-2'],
		['Casey Chen', 'Onboarding call done', 'casey@example.com', '202-555-0103', `${LINK}-3`, 'Welcome', 'p-3'],
		['Devon Diaz', 'Onboarding call done', 'devon@example.com', '202-555-0104', `${LINK}-4`, 'Welcome', 'p-4']
	];
}

function templateGrid(modes: Record<string, string> = {}) {
	const rows: Record<string, string> = {
		'booked subject': "You're booked: {place}, {date}",
		'booked email': "Hi {first name}. You're booked.\n\n{shift}\n\nYour shifts: {your link}",
		'booked-scheduled subject': "You're booked: {place}, {date}",
		'booked-scheduled email': "Hi {first name}. You're booked.\n\n{shift}\n\n{sheets line}\n\nYour shifts: {your link}",
		'reminder subject': 'See you tomorrow at {place}',
		'reminder email': 'Hi {first name}. See you tomorrow.\n\n{shift}\n\n{your link}',
		'report subject': 'How did it go: {place}, {date}',
		'report email': 'Hi {first name}, report here: {report link}',
		'welcome subject': 'Welcome, {first name}',
		'welcome email': 'Hi. {your link}',
		'welcome mode': 'Off',
		'booked mode': 'Off',
		'reminder mode': 'Off',
		'report mode': 'Off',
		'send as': 'organizer@example.com',
		...Object.fromEntries(Object.entries(modes).map(([k, v]) => [`${k} mode`, v]))
	};
	return [['', 'Email templates', ''], ...Object.entries(rows).map(([k, v]) => [k, '', v])];
}

function makeHarness(o: {
	shifts: unknown[][];
	shiftNotes?: string[];
	people?: unknown[][];
	modes?: Record<string, string>;
	now?: string;
	props?: Record<string, string>;
	spreadsheetId?: string;
	liveId?: string;
	auditSettings?: unknown[][];
	shiftsHeader?: string[];
}) {
	const header = o.shiftsHeader ?? SHIFTS_HEADER;
	const shiftsValues = [header, ...o.shifts];
	const shiftsNotes = shiftsValues.map((_, i) =>
		header.map((__, colIdx) => (i > 0 && colIdx === SENT_COL - 1 ? (o.shiftNotes?.[i - 1] ?? '') : ''))
	);
	type Tab = { values: unknown[][]; notes?: string[][]; formulas?: string[][] };
	const tabs: Record<string, Tab> = {
		'Email templates': { values: templateGrid(o.modes ?? { booked: 'Send', reminder: 'Send', report: 'Send' }) },
		People: { values: (o.people ?? peopleGrid()).map((r) => [...r]) },
		Shifts: { values: shiftsValues, notes: shiftsNotes },
		Places: { values: [['Name', 'Address'], ['Made-up Market', '1 Made-up St NW']] },
		'Sheet log': { values: [['ID', 'Sheets', 'Drop-off/pickup scheduled', 'Who delivers', 'Handoff location', 'Delivered on']] }
	};
	if (o.auditSettings) tabs['Audit settings'] = { values: o.auditSettings };
	const notesOf = (t: Tab) => (t.notes ??= t.values.map((r) => r.map(() => '')));
	const writes: { tab: string; row: number; col: number; value: unknown }[] = [];
	const noteWrites: { tab: string; row: number; col: number; note: string }[] = [];
	const gmail: { kind: string; to: string; subject: string; body: string }[] = [];
	const mailed: { to: string; subject: string; body: string }[] = [];
	const logs: string[] = [];
	const props: Record<string, string> = {
		liveSpreadsheetId: o.liveId ?? 'made-up-live-id',
		emailsBaselineDone: '2026-12-09',
		...(o.props ?? {})
	};
	const sheet = (name: string) => {
		const t = tabs[name];
		if (!t) return null;
		return {
			getName: () => name,
			getLastRow: () => t.values.length,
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
		getName: () => 'Made-up workbook',
		getSpreadsheetTimeZone: () => 'America/New_York',
		getSheetByName: (n: string) => sheet(n)
	};
	const nowStamp = o.now ?? `${TODAY} 09:00`;
	const ctx = load(
		{
			console: { log: (s: string) => logs.push(String(s)) },
			LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
			SpreadsheetApp: { getActiveSpreadsheet: () => ss, flush: () => {} },
			Session: {
				getEffectiveUser: () => ({ getEmail: () => 'organizer@example.com' }),
				getScriptTimeZone: () => 'America/New_York'
			},
			Utilities: {
				formatDate: (_d?: unknown, _tz?: unknown, fmt?: string) => (fmt === 'yyyy-MM-dd HH:mm' ? nowStamp : nowStamp.slice(0, 10)),
				DigestAlgorithm: { SHA_256: 'SHA_256' },
				Charset: { UTF_8: 'UTF_8' },
				computeDigest: () => [1, 2, 3, 4]
			},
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
						props[k] = v;
					},
					setProperties: (map: Record<string, string>) => {
						Object.assign(props, map);
					},
					getProperties: () => ({ ...props }),
					deleteProperty: (k: string) => delete props[k]
				})
			}
		},
		true,
		true
	);
	const editEvent = (tabName: string, row: number, col: number) => ({
		range: {
			getSheet: () => sheet(tabName),
			getRow: () => row,
			getLastRow: () => row,
			getColumn: () => col,
			getLastColumn: () => col
		}
	});
	const sentCell = (row: number) => tabs.Shifts.values[row - 1][SENT_COL - 1];
	const sentNote = (row: number) => notesOf(tabs.Shifts)[row - 1][SENT_COL - 1];
	return { ctx, tabs, writes, noteWrites, gmail, mailed, logs, props, sentCell, sentNote, editEvent };
}

const SECRETS = ['Sam', 'Rivera', 'Alex', 'Kim', 'Casey', 'Chen', 'Devon', 'Diaz', 'example.com', '555', LINK, 'Made-up Market', 'p-1', 'p-2', 'p-3', 'p-4'];

describe('audit row 30: reassigned shift emails belong to the recipient', () => {
	test('chip note records People ID and Volunteer hash (never name, email or phone), and emailsConfirmedAt_ still parses it', () => {
		expect(core.emailsShiftNoteFor('booked', 'sent', '2026-12-10 09:00', 'p-1')).toBe('Confirmation sent 2026-12-10 09:00 [id:p-1]');
		expect(core.emailsShiftNoteFor('booked', 'sent', '2026-12-10 09:00', 'p-1', 'Sam Rivera')).toBe(
			`Confirmation sent 2026-12-10 09:00 ${SAM_TAG}`
		);
		expect(core.emailsConfirmedAt_(`Confirmation sent 2026-12-10 09:00 ${SAM_TAG}`)).toEqual({ date: '2026-12-10', minutes: 540 });
		expect(core.emailsConfirmedAt_('Confirmation drafted 2026-12-10')).toEqual({ date: '2026-12-10', minutes: null });

		const h = makeHarness({
			shifts: [shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Sam Rivera', WITH_SHEETS)],
			now: '2026-12-10 09:00'
		});
		h.ctx.runEmails();
		expect(h.gmail).toHaveLength(1);
		expect(h.sentCell(2)).toBe('Confirmation');
		expect(h.sentNote(2)).toBe(`Confirmation sent 2026-12-10 09:00 ${SAM_TAG}`);
		expect(h.sentNote(2)).not.toContain('Sam');
		expect(h.sentNote(2)).not.toContain('example.com');
		expect(h.sentNote(2)).not.toContain('555');
		const log = h.logs.join('\n');
		for (const s of SECRETS) expect(log).not.toContain(s);
	});

	test('reassigning a booked row with Confirmation and Day-before chips sends the new volunteer a confirmation and no stale reminder', () => {
		// Reassigned on the morning of the shift (before 10am start): Confirmation is due, Day-before is not due.
		const h = makeHarness({
			shifts: [shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation, Day-before', 'sh-1')],
			shiftNotes: [`Confirmation sent 2026-12-10 09:00 ${SAM_TAG}\nDay-before sent 2026-12-11 ${SAM_TAG}`],
			now: '2026-12-12 08:00'
		});
		h.ctx.runEmails();
		expect(h.gmail).toHaveLength(1);
		expect(h.gmail[0]).toMatchObject({ kind: 'sent', to: 'alex@example.com', subject: "You're booked: Made-up Market, December 12th" });
		expect(h.sentCell(2)).toBe('Confirmation');
		expect(h.sentNote(2)).toBe(`Confirmation sent 2026-12-12 08:00 [id:p-2 v:${core.emailsShortHash_('alex kim')}]`);
		const log = h.logs.join('\n');
		for (const s of SECRETS) expect(log).not.toContain(s);
	});

	test('reassigning preserves organizer notes and pre-change unattributed chips, clearing only mismatched chips', () => {
		const h = makeHarness({
			shifts: [shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation, Day-before', 'sh-1')],
			shiftNotes: [`Organizer note: gate key\nConfirmation sent 2026-12-10 09:00\nDay-before sent 2026-12-11 ${SAM_TAG}`],
			now: '2026-12-12 08:00'
		});
		h.ctx.runEmails();
		// Confirmation had no recorded recipient -> kept as is (never re-sent). Day-before had SAM_TAG -> cleared, not due today.
		expect(h.gmail).toEqual([]);
		expect(h.sentCell(2)).toBe('Confirmation');
		expect(h.sentNote(2)).toBe('Organizer note: gate key\nConfirmation sent 2026-12-10 09:00');
	});

	test('old untagged notes and notes without a Volunteer hash are never cleared by the timed path', () => {
		const h = makeHarness({
			shifts: [
				shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation, Day-before', 'sh-1'),
				shiftRow('2026-12-12', '1pm', '3pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation', 'sh-2')
			],
			shiftNotes: [
				'Confirmation sent 2026-12-10 09:00\nDay-before sent 2026-12-11',
				'Confirmation sent 2026-12-10 09:00 [id:p-1]'
			],
			now: '2026-12-12 08:00'
		});
		h.ctx.runEmails();
		expect([h.gmail, h.writes, h.noteWrites]).toEqual([[], [], []]);
		expect(h.sentCell(2)).toBe('Confirmation, Day-before');
		expect(h.sentCell(3)).toBe('Confirmation');
	});

	test('renaming the original of two same-named people on People does not move or clear chips', () => {
		// Original Sam Rivera (p-1) got Confirmation, then a newcomer Sam Rivera (p-5) joined,
		// and the organizer renamed p-1 to "Sam Rivera-Jones" on People while Shifts still reads "Sam Rivera".
		const people = [
			PEOPLE_HEADER,
			['Sam Rivera-Jones', 'Onboarding call done', 'sam@example.com', '202-555-0101', `${LINK}-1`, 'Welcome', 'p-1'],
			['Sam Rivera', 'Onboarding call done', 'sam.new@example.com', '202-555-0105', `${LINK}-5`, 'Welcome', 'p-5']
		];
		const h = makeHarness({
			people,
			shifts: [shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Sam Rivera', WITH_SHEETS, 'Confirmation, Day-before', 'sh-1')],
			shiftNotes: [`Confirmation sent 2026-12-10 09:00 ${SAM_TAG}\nDay-before sent 2026-12-11 ${SAM_TAG}`],
			now: '2026-12-12 08:00'
		});
		h.ctx.runEmails();
		expect([h.gmail, h.writes, h.noteWrites]).toEqual([[], [], []]);
		expect(h.sentCell(2)).toBe('Confirmation, Day-before');
	});

	test('a dedupe merge on People that keeps a different People ID for the same name does not re-send', () => {
		// Sam Rivera originally had p-1; after a dedupe merge, the surviving row for Sam Rivera is p-9.
		const people = [
			PEOPLE_HEADER,
			['Sam Rivera', 'Onboarding call done', 'sam@example.com', '202-555-0101', `${LINK}-9`, 'Welcome', 'p-9']
		];
		const h = makeHarness({
			people,
			shifts: [shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Sam Rivera', WITH_SHEETS, 'Confirmation', 'sh-1')],
			shiftNotes: [`Confirmation sent 2026-12-10 09:00 ${SAM_TAG}`],
			now: '2026-12-12 08:00'
		});
		h.ctx.runEmails();
		expect([h.gmail, h.writes, h.noteWrites]).toEqual([[], [], []]);
		expect(h.sentCell(2)).toBe('Confirmation');
	});

	test('onEditEmails and onEditWelcome on Shifts.Volunteer with chips run the check for that row only', () => {
		// Both row 2 and row 3 have stale p-1 chips; editing row 3 checks row 3 only.
		for (const trigger of ['onEditEmails', 'onEditWelcome'] as const) {
			const h = makeHarness({
				shifts: [
					shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation, Day-before', 'sh-1'),
					shiftRow('2026-12-12', '1pm', '3pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation, Day-before', 'sh-2')
				],
				shiftNotes: [
					`Confirmation sent 2026-12-10 09:00 ${SAM_TAG}\nDay-before sent 2026-12-11 ${SAM_TAG}`,
					`Confirmation sent 2026-12-10 09:00 ${SAM_TAG}\nDay-before sent 2026-12-11 ${SAM_TAG}`
				],
				now: '2026-12-12 08:00'
			});
			h.ctx[trigger](h.editEvent('Shifts', 3, VOLUNTEER_COL));
			expect(h.gmail).toHaveLength(1);
			expect(h.gmail[0].subject).toBe("You're booked: Made-up Market, December 12th");
			expect(h.gmail[0].body).toContain('1 to 3 pm');
			expect(h.sentCell(3)).toBe('Confirmation');
			expect(h.sentNote(3)).toBe(`Confirmation sent 2026-12-12 08:00 [id:p-2 v:${core.emailsShortHash_('alex kim')}]`);
			// Row 2 was not edited, so its chips and note stay untouched.
			expect(h.sentCell(2)).toBe('Confirmation, Day-before');
			expect(h.sentNote(2)).toBe(`Confirmation sent 2026-12-10 09:00 ${SAM_TAG}\nDay-before sent 2026-12-11 ${SAM_TAG}`);
			const log = h.logs.join('\n');
			for (const s of SECRETS) expect(log).not.toContain(s);
		}
	});

	test('People and Shifts sort guards still hold all sends and clear no chips', () => {
		// People sort guard
		const pPeople = peopleGrid();
		const pBaseline = makeHarness({
			shifts: [shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation, Day-before', 'sh-1')],
			shiftNotes: ['Confirmation sent 2026-12-10 09:00 [id:p-1]\nDay-before sent 2026-12-11 [id:p-1]'],
			people: pPeople,
			modes: { booked: 'Off', reminder: 'Off', report: 'Off' }
		});
		pBaseline.ctx.runEmails(); // stores People & Shifts fingerprints
		const sortedPeople = [
			pPeople[0],
			[pPeople[2][0], ...pPeople[1].slice(1)],
			[pPeople[3][0], ...pPeople[2].slice(1)],
			[pPeople[4][0], ...pPeople[3].slice(1)],
			[pPeople[1][0], ...pPeople[4].slice(1)]
		];
		const peopleHeld = makeHarness({
			shifts: [shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation, Day-before', 'sh-1')],
			shiftNotes: ['Confirmation sent 2026-12-10 09:00 [id:p-1]\nDay-before sent 2026-12-11 [id:p-1]'],
			people: sortedPeople,
			props: pBaseline.props,
			now: '2026-12-12 08:00'
		});
		peopleHeld.ctx.runEmails();
		expect([peopleHeld.gmail, peopleHeld.writes, peopleHeld.noteWrites]).toEqual([[], [], []]);
		expect(peopleHeld.sentCell(2)).toBe('Confirmation, Day-before');

		// Shifts sort guard
		const baseShifts = [
			shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Sam Rivera', WITH_SHEETS, 'Confirmation, Day-before', 'sh-1'),
			shiftRow('2026-12-12', '1pm', '3pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation', 'sh-2'),
			shiftRow('2026-12-12', '3pm', '5pm', 'Made-up Market', 'Casey Chen', WITH_SHEETS, 'Confirmation', 'sh-3'),
			shiftRow('2026-12-12', '5pm', '7pm', 'Made-up Market', 'Devon Diaz', WITH_SHEETS, 'Confirmation', 'sh-4')
		];
		const sBaseline = makeHarness({
			shifts: baseShifts,
			shiftNotes: [
				'Confirmation sent 2026-12-10 09:00 [id:p-1]\nDay-before sent 2026-12-11 [id:p-1]',
				'Confirmation sent 2026-12-10 09:00 [id:p-2]',
				'Confirmation sent 2026-12-10 09:00 [id:p-3]',
				'Confirmation sent 2026-12-10 09:00 [id:p-4]'
			],
			modes: { booked: 'Off', reminder: 'Off', report: 'Off' }
		});
		sBaseline.ctx.runEmails();
		const sortedShifts = baseShifts.map((r, i) => {
			const next = [...r];
			next[VOLUNTEER_COL - 1] = baseShifts[(i + 1) % 4][VOLUNTEER_COL - 1];
			return next;
		});
		const shiftsHeld = makeHarness({
			shifts: sortedShifts,
			shiftNotes: [
				'Confirmation sent 2026-12-10 09:00 [id:p-1]\nDay-before sent 2026-12-11 [id:p-1]',
				'Confirmation sent 2026-12-10 09:00 [id:p-2]',
				'Confirmation sent 2026-12-10 09:00 [id:p-3]',
				'Confirmation sent 2026-12-10 09:00 [id:p-4]'
			],
			props: sBaseline.props,
			now: '2026-12-12 08:00'
		});
		shiftsHeld.ctx.runEmails();
		expect([shiftsHeld.gmail, shiftsHeld.writes, shiftsHeld.noteWrites]).toEqual([[], [], []]);
		expect(shiftsHeld.sentCell(2)).toBe('Confirmation, Day-before');
	});

	test('Off mode sends nothing and records the new volunteer People ID', () => {
		const h = makeHarness({
			shifts: [shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation, Day-before', 'sh-1')],
			shiftNotes: [`Confirmation sent 2026-12-10 09:00 ${SAM_TAG}\nDay-before sent 2026-12-11 ${SAM_TAG}`],
			modes: { booked: 'Off', reminder: 'Off', report: 'Off' },
			now: '2026-12-12 08:00'
		});
		h.ctx.runEmails();
		expect(h.gmail).toEqual([]);
		expect(h.sentCell(2)).toBe('Confirmation');
		expect(h.sentNote(2)).toBe(`Confirmation not sent, Off 2026-12-12 08:00 [id:p-2 v:${core.emailsShortHash_('alex kim')}]`);
		const log = h.logs.join('\n');
		for (const s of SECRETS) expect(log).not.toContain(s);
	});

	test('recipient guard stays intact: disallowed new volunteer gets no email, allowed new volunteer gets Confirmation', () => {
		const blocked = makeHarness({
			shifts: [shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation, Day-before', 'sh-1')],
			shiftNotes: [`Confirmation sent 2026-12-10 09:00 ${SAM_TAG}\nDay-before sent 2026-12-11 ${SAM_TAG}`],
			spreadsheetId: 'copy-id',
			liveId: '',
			auditSettings: [['Allowed recipient'], ['sam@example.com']],
			now: '2026-12-12 08:00'
		});
		blocked.ctx.runEmails();
		expect(blocked.gmail).toEqual([]);
		expect(blocked.sentCell(2)).toBe('');
		const blockedLog = blocked.logs.join('\n');
		for (const s of SECRETS) expect(blockedLog).not.toContain(s);

		const allowed = makeHarness({
			shifts: [shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation, Day-before', 'sh-1')],
			shiftNotes: [`Confirmation sent 2026-12-10 09:00 ${SAM_TAG}\nDay-before sent 2026-12-11 ${SAM_TAG}`],
			spreadsheetId: 'copy-id',
			liveId: '',
			auditSettings: [['Allowed recipient'], ['alex@example.com']],
			now: '2026-12-12 08:00'
		});
		allowed.ctx.runEmails();
		expect(allowed.gmail).toHaveLength(1);
		expect(allowed.gmail[0].to).toBe('alex@example.com');
		expect(allowed.sentCell(2)).toBe('Confirmation');
		expect(allowed.sentNote(2)).toBe(`Confirmation sent 2026-12-12 08:00 [id:p-2 v:${core.emailsShortHash_('alex kim')}]`);
	});

	test('reassigning on the evening before sends Confirmation and marks Day-before booked late without double-sending', () => {
		const h = makeHarness({
			shifts: [shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', 'Confirmed, sheets scheduled', 'Confirmation, Day-before', 'sh-1', 'S-1')],
			shiftNotes: [`Confirmation sent 2026-12-10 09:00 ${SAM_TAG}\nDay-before sent 2026-12-11 ${SAM_TAG}`],
			now: '2026-12-11 18:00'
		});
		h.tabs['Sheet log'].values.push(['S-1', '10', '2026-12-11', 'Kit Runner', 'Gate', '']);
		h.ctx.runEmails();
		expect(h.gmail).toHaveLength(1);
		expect(h.gmail[0].to).toBe('alex@example.com');
		expect(h.gmail[0].body).toContain('Kit drops off 10 sheets at Gate on Friday.');
		expect(h.sentCell(2)).toBe('Confirmation, Day-before');
		expect(h.sentNote(2)).toBe(
			`Confirmation sent 2026-12-11 18:00 [id:p-2 v:${core.emailsShortHash_('alex kim')}]\nDay-before not sent, booked late 2026-12-11 [id:p-2 v:${core.emailsShortHash_('alex kim')}]`
		);
	});

	test('an Emails sent cell holding a formula is never cleared or written, and After-shift clears for a new volunteer', () => {
		const formula = makeHarness({
			shifts: [shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation', 'sh-1')],
			shiftNotes: [`Confirmation sent 2026-12-10 09:00 ${SAM_TAG}`],
			now: '2026-12-12 08:00'
		});
		formula.tabs.Shifts.formulas = formula.tabs.Shifts.values.map((r) => r.map(() => ''));
		formula.tabs.Shifts.formulas[1][SENT_COL - 1] = '=X1';
		formula.ctx.runEmails();
		expect([formula.gmail, formula.writes, formula.noteWrites]).toEqual([[], [], []]);

		const report = makeHarness({
			shifts: [shiftRow('2026-12-11', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'After-shift', 'sh-2')],
			shiftNotes: [`After-shift sent 2026-12-11 ${SAM_TAG}`],
			now: '2026-12-12 10:00'
		});
		// The timed run leaves a past shift alone; a single Volunteer edit clears it.
		report.ctx.runEmails();
		expect([report.gmail, report.writes, report.noteWrites]).toEqual([[], [], []]);
		report.ctx.onEditEmails(report.editEvent('Shifts', 2, VOLUNTEER_COL));
		expect(report.gmail).toHaveLength(1);
		expect(report.gmail[0].to).toBe('alex@example.com');
		expect(report.sentCell(2)).toBe('After-shift');
		expect(report.sentNote(2)).toBe(`After-shift sent 2026-12-12 [id:p-2 v:${core.emailsShortHash_('alex kim')}]`);
	});

	test('reassigning a past shift with a No report chip clears No report so the new volunteer is flagged', () => {
		const note = `Confirmation sent 2026-12-11 09:00 ${SAM_TAG}\nNo report flagged 2026-12-14 ${SAM_TAG}`;
		expect(core.emailsChipRecipients(note)['no report']).toEqual({ id: 'p-1', volHash: SAM_V });

		const peopleWithFu = [
			[...PEOPLE_HEADER, 'Follow up on'],
			...peopleGrid().slice(1).map((r) => [...r, ''])
		];
		const stale = core.emailsStaleChipsForRow(
			'Confirmation, No report',
			note,
			'Alex Kim',
			core.emailsReadPeople(peopleWithFu)
		);
		expect(stale).toEqual({
			clear: true,
			settled: false,
			cell: '',
			note: '',
			cleared: ['confirmation', 'no report']
		});

		const h = makeHarness({
			people: peopleWithFu,
			shifts: [shiftRow('2026-12-11', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation, No report', 'sh-1')],
			shiftNotes: [note],
			modes: { booked: 'Off', reminder: 'Off', report: 'Off' },
			now: '2026-12-17 15:00'
		});
		// Single Volunteer edit clears stale Confirmation and No report chips/notes.
		h.ctx.onEditEmails(h.editEvent('Shifts', 2, VOLUNTEER_COL));
		expect(h.sentCell(2)).toBe('');
		expect(h.sentNote(2)).toBe('');
		// Next timed run flags Alex Kim (and stamps No report for Alex).
		h.ctx.runEmails();
		expect(h.tabs.People.values[2][PEOPLE_HEADER.length]).toBe('2026-12-17');
		expect(h.sentCell(2)).toBe('No report');
		expect(h.sentNote(2)).toBe(`No report flagged 2026-12-17 [id:p-2 v:${core.emailsShortHash_('alex kim')}]`);
	});

	test('a timed run that finds three or more future reassigned rows clears no chips, sends one daily alert naming rows, and sends no volunteer emails', () => {
		const note = `Confirmation sent 2026-12-10 09:00 ${SAM_TAG}`;
		const h = makeHarness({
			shifts: [
				shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation', 'sh-1'),
				shiftRow('2026-12-12', '1pm', '3pm', 'Made-up Market', 'Casey Chen', WITH_SHEETS, 'Confirmation', 'sh-2'),
				shiftRow('2026-12-12', '4pm', '6pm', 'Made-up Market', 'Devon Diaz', WITH_SHEETS, 'Confirmation', 'sh-3')
			],
			shiftNotes: [note, note, note],
			props: { emailsFailureMailedOn: '2026-12-12' },
			now: '2026-12-12 08:00'
		});
		h.ctx.runEmails();
		expect([h.gmail, h.writes, h.noteWrites]).toEqual([[], [], []]);
		expect(h.logs.join('\n')).toContain('3');
		expect(h.mailed).toHaveLength(1);
		expect(h.mailed[0].to).toBe('organizer@example.com');
		expect(h.mailed[0].body).toContain('Shifts rows 2, 3, 4');
		expect(h.mailed[0].body).not.toMatch(/[—–]/);
		for (const s of SECRETS) expect(h.mailed[0].body).not.toContain(s);
		for (const s of SECRETS) expect(h.logs.join('\n')).not.toContain(s);

		// A second run on the same day does not send another alert.
		h.ctx.runEmails();
		expect(h.mailed).toHaveLength(1);

		// An edit to one row's Volunteer still clears that row alone.
		h.ctx.onEditEmails(h.editEvent('Shifts', 2, VOLUNTEER_COL));
		expect(h.gmail.map((m) => m.to)).toEqual(['alex@example.com']);
		expect([h.sentCell(3), h.sentCell(4)]).toEqual(['Confirmation', 'Confirmation']);
	});

	test('past mismatched shifts do not count toward the 3-row cap, and 3 future rows alongside past rows alert naming future and held past rows', () => {
		const note = `Confirmation sent 2026-12-10 09:00 ${SAM_TAG}`;
		const underCap = makeHarness({
			shifts: [
				shiftRow('2026-12-08', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation', 'sh-1'),
				shiftRow('2026-12-09', '10am', '12pm', 'Made-up Market', 'Casey Chen', WITH_SHEETS, 'Confirmation', 'sh-2'),
				shiftRow('2026-12-12', '7am', '9am', 'Made-up Market', 'Devon Diaz', WITH_SHEETS, 'Confirmation', 'sh-3'),
				shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation', 'sh-4'),
				shiftRow('2026-12-12', '1pm', '3pm', 'Made-up Market', 'Casey Chen', WITH_SHEETS, 'Confirmation', 'sh-5')
			],
			shiftNotes: [note, note, note, note, note],
			now: '2026-12-12 08:00'
		});
		underCap.ctx.runEmails();
		expect(underCap.mailed).toHaveLength(1);
		expect(underCap.mailed[0].body).toContain('Past Shifts rows 3, 4');
		expect(underCap.mailed[0].body).not.toContain('2');
		expect(underCap.mailed[0].body).not.toMatch(/[—–]/);
		for (const s of SECRETS) expect(underCap.mailed[0].body).not.toContain(s);
		expect(underCap.gmail.map((m) => m.to)).toEqual(['alex@example.com', 'casey@example.com']);
		// The timed path leaves past shifts alone: only a single Volunteer edit clears one.
		expect([underCap.sentCell(2), underCap.sentCell(3)]).toEqual(['Confirmation', 'Confirmation']);
		expect([underCap.sentNote(2), underCap.sentNote(3)]).toEqual([note, note]);

		const overCap = makeHarness({
			shifts: [
				shiftRow('2026-12-09', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation', 'sh-1'),
				shiftRow('2026-12-12', '7am', '9am', 'Made-up Market', 'Casey Chen', WITH_SHEETS, 'Confirmation', 'sh-2'),
				shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation', 'sh-3'),
				shiftRow('2026-12-12', '1pm', '3pm', 'Made-up Market', 'Casey Chen', WITH_SHEETS, 'Confirmation', 'sh-4'),
				shiftRow('2026-12-12', '4pm', '6pm', 'Made-up Market', 'Devon Diaz', WITH_SHEETS, 'Confirmation', 'sh-5')
			],
			shiftNotes: [note, note, note, note, note],
			now: '2026-12-12 08:00'
		});
		overCap.ctx.runEmails();
		expect([overCap.gmail, overCap.writes, overCap.noteWrites]).toEqual([[], [], []]);
		expect(overCap.mailed).toHaveLength(1);
		expect(overCap.mailed[0].body).toContain('Shifts rows 4, 5, 6');
		expect(overCap.mailed[0].body).toContain('Past Shifts rows 2, 3');
		expect(overCap.mailed[0].body).not.toMatch(/[—–]/);
		for (const s of SECRETS) expect(overCap.mailed[0].body).not.toContain(s);

		overCap.ctx.runEmails();
		expect(overCap.mailed).toHaveLength(1);
	});

	test('when the 3-row stale-chip cap trips at reminder time, mismatched rows are held in the plan (no Day-before sent), unaffected rows still send, and the alert fires once a day', () => {
		const note = `Confirmation sent 2026-12-10 09:00 ${SAM_TAG}`;
		const h = makeHarness({
			shifts: [
				shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation', 'sh-1'),
				shiftRow('2026-12-12', '1pm', '3pm', 'Made-up Market', 'Casey Chen', WITH_SHEETS, 'Confirmation', 'sh-2'),
				shiftRow('2026-12-12', '4pm', '6pm', 'Made-up Market', 'Devon Diaz', WITH_SHEETS, 'Confirmation', 'sh-3'),
				shiftRow('2026-12-12', '6pm', '8pm', 'Made-up Market', 'Sam Rivera', WITH_SHEETS, 'Confirmation', 'sh-4')
			],
			shiftNotes: [note, note, note, note],
			props: { emailsFailureMailedOn: '2026-12-11' },
			now: '2026-12-11 17:00'
		});
		h.ctx.runEmails();
		// Only Sam Rivera (row 5, matching SAM_TAG) gets the Day-before reminder; mismatched rows 2, 3, 4 are held.
		expect(h.gmail.map((m) => m.to)).toEqual(['sam@example.com']);
		expect([h.sentCell(2), h.sentCell(3), h.sentCell(4)]).toEqual(['Confirmation', 'Confirmation', 'Confirmation']);
		expect(h.mailed).toHaveLength(1);
		expect(h.mailed[0].body).toContain('Shifts rows 2, 3, 4');
		expect(h.logs.join('\n')).toContain('Shifts rows 2, 3, 4');
		for (const s of SECRETS) {
			expect(h.mailed[0].body).not.toContain(s);
			expect(h.logs.join('\n')).not.toContain(s);
		}

		// Second run the same day does not re-send the alert or email the mismatched rows.
		h.ctx.runEmails();
		expect(h.gmail).toHaveLength(1);
		expect(h.mailed).toHaveLength(1);
	});

	test('with no Shifts ID column the Shifts sort guard is off, so no chips are cleared', () => {
		const header = SHIFTS_HEADER.map((h) => (h === 'ID' ? 'Not the ID' : h));
		const h = makeHarness({
			shiftsHeader: header,
			shifts: [shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation', 'sh-1')],
			shiftNotes: ['Confirmation sent 2026-12-10 09:00 [id:p-1]'],
			now: '2026-12-12 08:00'
		});
		h.ctx.runEmails();
		h.ctx.onEditEmails(h.editEvent('Shifts', 2, VOLUNTEER_COL));
		expect(h.gmail).toEqual([]);
		expect(h.sentCell(2)).toBe('Confirmation');
		expect(h.sentNote(2)).toBe('Confirmation sent 2026-12-10 09:00 [id:p-1]');
	});

	test('typing a name into a blank row (onEditEmails or onEditWelcome) does not lift the 3-row stale-chip hold', () => {
		const note = `Confirmation sent 2026-12-10 09:00 ${SAM_TAG}`;
		for (const trigger of ['onEditEmails', 'onEditWelcome'] as const) {
			const h = makeHarness({
				shifts: [
					shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation', 'sh-1'),
					shiftRow('2026-12-12', '1pm', '3pm', 'Made-up Market', 'Casey Chen', WITH_SHEETS, 'Confirmation', 'sh-2'),
					shiftRow('2026-12-12', '4pm', '6pm', 'Made-up Market', 'Devon Diaz', WITH_SHEETS, 'Confirmation', 'sh-3'),
					shiftRow('2026-12-12', '7pm', '9pm', 'Made-up Market', '', WITH_SHEETS, '', 'sh-4')
				],
				shiftNotes: [note, note, note, ''],
				props: { emailsFailureMailedOn: '2026-12-11' },
				now: '2026-12-11 17:00'
			});
			h.ctx.runEmails();
			expect(h.gmail).toEqual([]);
			expect(h.mailed).toHaveLength(1);

			// Organizer types a volunteer into blank row 5; only row 5 is emailed, rows 2-4 stay held.
			h.tabs.Shifts.values[4][VOLUNTEER_COL - 1] = 'Sam Rivera';
			h.ctx[trigger](h.editEvent('Shifts', 5, VOLUNTEER_COL));

			expect(h.gmail.map((m: any) => [m.to, m.subject])).toEqual([
				['sam@example.com', "You're booked: Made-up Market, December 12th"]
			]);
			expect(h.sentCell(5)).toBe('Confirmation, Day-before');
			expect(h.sentNote(5)).toBe(
				`Confirmation sent 2026-12-11 17:00 ${SAM_TAG}\nDay-before not sent, booked 2026-12-11 ${SAM_TAG}`
			);
			expect([h.sentCell(2), h.sentCell(3), h.sentCell(4)]).toEqual(['Confirmation', 'Confirmation', 'Confirmation']);
			expect([h.sentNote(2), h.sentNote(3), h.sentNote(4)]).toEqual([note, note, note]);
			for (const s of SECRETS) expect(h.logs.join('\n')).not.toContain(s);
		}
	});

	test('editing stale rows one at a time clears only the edited row, while latched rows stay held across timed runs until each is edited or released', () => {
		const note = `Confirmation sent 2026-12-10 09:00 ${SAM_TAG}`;
		const h = makeHarness({
			shifts: [
				shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation', 'sh-1'),
				shiftRow('2026-12-12', '1pm', '3pm', 'Made-up Market', 'Casey Chen', WITH_SHEETS, 'Confirmation', 'sh-2'),
				shiftRow('2026-12-12', '4pm', '6pm', 'Made-up Market', 'Devon Diaz', WITH_SHEETS, 'Confirmation', 'sh-3'),
				shiftRow('2026-12-12', '7pm', '9pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation', 'sh-4')
			],
			shiftNotes: [note, note, note, note],
			props: { emailsFailureMailedOn: '2026-12-11' },
			now: '2026-12-11 17:00'
		});
		h.ctx.runEmails();
		expect(h.gmail).toEqual([]);

		// Edit row 2: 3 remain -> rows 3, 4, 5 stay held (no Day-before sent).
		h.ctx.onEditEmails(h.editEvent('Shifts', 2, VOLUNTEER_COL));
		expect(h.gmail.map((m: any) => [m.to, m.subject])).toEqual([
			['alex@example.com', "You're booked: Made-up Market, December 12th"]
		]);
		expect([h.sentCell(3), h.sentCell(4), h.sentCell(5)]).toEqual(['Confirmation', 'Confirmation', 'Confirmation']);

		// Edit row 3: rows 4, 5 were not cleared on this single-row edit, so they stay held until cleared.
		h.ctx.onEditEmails(h.editEvent('Shifts', 3, VOLUNTEER_COL));
		expect(h.gmail.map((m: any) => [m.to, m.subject])).toEqual([
			['alex@example.com', "You're booked: Made-up Market, December 12th"],
			['casey@example.com', "You're booked: Made-up Market, December 12th"]
		]);
		expect([h.sentCell(4), h.sentCell(5)]).toEqual(['Confirmation', 'Confirmation']);

		// Next timed run sees only 2 remaining (< 3), yet both remain latched so neither clears or sends.
		h.ctx.runEmails();
		expect(h.gmail).toHaveLength(2);
		expect([h.sentCell(4), h.sentCell(5)]).toEqual(['Confirmation', 'Confirmation']);
		expect(JSON.parse(h.props.emailsStaleHeldIds)).toEqual(['sh-3', 'sh-4']);

		// Editing rows 4 and 5 individually clears each and drops the latch when empty.
		h.ctx.onEditEmails(h.editEvent('Shifts', 4, VOLUNTEER_COL));
		h.ctx.onEditEmails(h.editEvent('Shifts', 5, VOLUNTEER_COL));
		expect(h.gmail.map((m: any) => [m.to, m.subject])).toEqual([
			['alex@example.com', "You're booked: Made-up Market, December 12th"],
			['casey@example.com', "You're booked: Made-up Market, December 12th"],
			['devon@example.com', "You're booked: Made-up Market, December 12th"],
			['alex@example.com', "You're booked: Made-up Market, December 12th"]
		]);
		expect(h.props.emailsStaleHeldIds).toBeUndefined();
	});

	test('when the stale-chip cap trips alongside a mismatched past row inside the report window, no How did it go? is planned and the past row is named in the alert', () => {
		const note = `Confirmation sent 2026-12-10 09:00 ${SAM_TAG}`;
		const h = makeHarness({
			shifts: [
				shiftRow('2026-12-11', '9am', '11am', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation', 'sh-0'),
				shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation', 'sh-1'),
				shiftRow('2026-12-12', '1pm', '3pm', 'Made-up Market', 'Casey Chen', WITH_SHEETS, 'Confirmation', 'sh-2'),
				shiftRow('2026-12-12', '4pm', '6pm', 'Made-up Market', 'Devon Diaz', WITH_SHEETS, 'Confirmation', 'sh-3')
			],
			shiftNotes: [note, note, note, note],
			props: { emailsFailureMailedOn: '2026-12-11' },
			now: '2026-12-11 17:00'
		});
		h.ctx.runEmails();
		expect([h.gmail, h.writes, h.noteWrites]).toEqual([[], [], []]);
		expect(h.mailed).toHaveLength(1);
		expect(h.mailed[0].body).toContain('Shifts rows 3, 4, 5');
		expect(h.mailed[0].body).toContain('Past Shifts row 2');
		expect(h.mailed[0].body).not.toMatch(/[—–]/);
		for (const s of SECRETS) expect(h.mailed[0].body).not.toContain(s);
	});

	test('under the cap on a timed run, a mismatched past row inside the report window stays held until a single Volunteer edit clears it', () => {
		const note = `Confirmation sent 2026-12-10 09:00 ${SAM_TAG}`;
		const h = makeHarness({
			shifts: [
				shiftRow('2026-12-11', '9am', '11am', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation', 'sh-0'),
				shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Casey Chen', WITH_SHEETS, 'Confirmation', 'sh-1')
			],
			shiftNotes: [note, note],
			now: '2026-12-11 17:00'
		});
		h.ctx.runEmails();
		expect(h.mailed).toHaveLength(1);
		expect(h.mailed[0].body).toContain('Past Shifts row 2');
		expect(h.mailed[0].body).not.toMatch(/[—–]/);
		for (const s of SECRETS) expect(h.mailed[0].body).not.toContain(s);
		expect(h.gmail.map((m: any) => [m.to, m.subject])).toEqual([
			['casey@example.com', "You're booked: Made-up Market, December 12th"]
		]);
		expect(h.sentCell(2)).toBe('Confirmation');
		expect(h.sentNote(2)).toBe(note);

		// A single Volunteer edit on the past row clears it and sends How did it go? to Alex Kim.
		h.ctx.onEditEmails(h.editEvent('Shifts', 2, VOLUNTEER_COL));
		expect(h.gmail.map((m: any) => [m.to, m.subject])).toEqual([
			['casey@example.com', "You're booked: Made-up Market, December 12th"],
			['alex@example.com', 'How did it go: Made-up Market, Friday, December 11th']
		]);
		expect(h.sentCell(2)).toBe('After-shift');
	});

	test('review scenario: fixing one of 3 cap-held rows by hand does not release the other two on the next timed run', () => {
		const tag = (n: string, id: string) => `Confirmation sent 2026-12-10 09:00 [id:${id} v:${core.emailsShortHash_(n)}]`;
		const h = makeHarness({
			shifts: [
				shiftRow('2026-12-13', '10am', '12pm', 'Made-up Market', 'Casey Chen', WITH_SHEETS, 'Confirmation', 'sh-101'),
				shiftRow('2026-12-13', '1pm', '3pm', 'Made-up Market', 'Devon Diaz', WITH_SHEETS, 'Confirmation', 'sh-102'),
				shiftRow('2026-12-13', '4pm', '6pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation', 'sh-103')
			],
			shiftNotes: [tag('alex kim', 'p-2'), tag('casey chen', 'p-3'), tag('devon diaz', 'p-4')],
			props: { emailsFailureMailedOn: '2026-12-11' },
			now: '2026-12-11 09:00'
		});
		h.ctx.runEmails();
		expect(h.gmail).toEqual([]);
		expect(h.mailed).toHaveLength(1);
		expect(JSON.parse(h.props.emailsStaleHeldIds)).toEqual(['sh-101', 'sh-102', 'sh-103']);

		// Organizer fixes row 2 by hand (puts Alex Kim back via onEditEmails) -> drops only sh-101.
		h.tabs.Shifts.values[1][VOLUNTEER_COL - 1] = 'Alex Kim';
		h.ctx.onEditEmails(h.editEvent('Shifts', 2, VOLUNTEER_COL));
		expect(h.gmail).toEqual([]);
		expect(JSON.parse(h.props.emailsStaleHeldIds)).toEqual(['sh-102', 'sh-103']);

		// Next timed run sees 2 mismatched rows (< 3), yet clears neither and sends nothing to them.
		h.ctx.runEmails();
		expect([h.gmail, h.writes, h.noteWrites]).toEqual([[], [], []]);
		expect([h.sentCell(3), h.sentCell(4)]).toEqual(['Confirmation', 'Confirmation']);
		expect(JSON.parse(h.props.emailsStaleHeldIds)).toEqual(['sh-102', 'sh-103']);

		// Also verify fixing by hand via clearing Emails sent (without Volunteer edit) drops only that ID.
		h.tabs.Shifts.values[2][SENT_COL - 1] = '';
		h.tabs.Shifts.notes![2][SENT_COL - 1] = '';
		h.ctx.runEmails();
		expect(h.gmail.map((m: any) => m.to)).toEqual(['devon@example.com']); // cleared row 3 now sends normally
		expect(h.sentCell(4)).toBe('Confirmation');
		expect(JSON.parse(h.props.emailsStaleHeldIds)).toEqual(['sh-103']);
	});

	test('latch survives a timed run where count is 1, even if row numbers shift, and stores IDs only', () => {
		const note = `Confirmation sent 2026-12-10 09:00 ${SAM_TAG}`;
		const h = makeHarness({
			shifts: [
				shiftRow('2026-12-13', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation', 'sh-201'),
				shiftRow('2026-12-13', '1pm', '3pm', 'Made-up Market', 'Casey Chen', WITH_SHEETS, 'Confirmation', 'sh-202'),
				shiftRow('2026-12-13', '4pm', '6pm', 'Made-up Market', 'Devon Diaz', WITH_SHEETS, 'Confirmation', 'sh-203')
			],
			shiftNotes: [note, note, note],
			props: { emailsFailureMailedOn: '2026-12-11' },
			now: '2026-12-11 09:00'
		});
		h.ctx.runEmails();
		const propVal = h.props.emailsStaleHeldIds;
		expect(JSON.parse(propVal)).toEqual(['sh-201', 'sh-202', 'sh-203']);
		for (const s of SECRETS) expect(propVal).not.toContain(s);
		expect(propVal).not.toMatch(/\b[234]\b/); // holds Shifts IDs, not row numbers

		// Fix two rows by hand (restore Sam Rivera on rows 2 and 3), leaving count = 1 (sh-203),
		// and insert an open row above so sh-203 shifts from row 4 to row 5.
		h.tabs.Shifts.values[1][VOLUNTEER_COL - 1] = 'Sam Rivera';
		h.tabs.Shifts.values[2][VOLUNTEER_COL - 1] = 'Sam Rivera';
		h.tabs.Shifts.values.splice(1, 0, shiftRow('2026-12-13', '8am', '10am', 'Made-up Market', '', '', '', 'sh-200'));
		h.tabs.Shifts.notes!.splice(1, 0, h.tabs.Shifts.notes![0].map(() => ''));

		h.ctx.runEmails();
		expect(h.gmail).toEqual([]);
		expect(h.sentCell(5)).toBe('Confirmation');
		expect(JSON.parse(h.props.emailsStaleHeldIds)).toEqual(['sh-203']);
	});

	test('one-row Volunteer edit (onEditEmails and onEditWelcome) clears only its own row and drops only its own ID', () => {
		const note = `Confirmation sent 2026-12-10 09:00 ${SAM_TAG}`;
		for (const trigger of ['onEditEmails', 'onEditWelcome'] as const) {
			const h = makeHarness({
				shifts: [
					shiftRow('2026-12-13', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation', 'sh-301'),
					shiftRow('2026-12-13', '1pm', '3pm', 'Made-up Market', 'Casey Chen', WITH_SHEETS, 'Confirmation', 'sh-302'),
					shiftRow('2026-12-13', '4pm', '6pm', 'Made-up Market', 'Devon Diaz', WITH_SHEETS, 'Confirmation', 'sh-303')
				],
				shiftNotes: [note, note, note],
				props: { emailsFailureMailedOn: '2026-12-11' },
				now: '2026-12-11 09:00'
			});
			h.ctx.runEmails();
			expect(JSON.parse(h.props.emailsStaleHeldIds)).toEqual(['sh-301', 'sh-302', 'sh-303']);

			h.ctx[trigger](h.editEvent('Shifts', 3, VOLUNTEER_COL));
			expect(h.gmail.map((m: any) => m.to)).toEqual(['casey@example.com']);
			expect(h.sentCell(2)).toBe('Confirmation');
			expect(h.sentCell(3)).toBe('Confirmation');
			expect(h.sentNote(3)).toContain(`[id:p-3 v:${core.emailsShortHash_('casey chen')}]`);
			expect(h.sentCell(4)).toBe('Confirmation');
			expect(JSON.parse(h.props.emailsStaleHeldIds)).toEqual(['sh-301', 'sh-303']);

			// Subsequent timed run still holds sh-301 and sh-303.
			h.ctx.runEmails();
			expect(h.gmail).toHaveLength(1);
			expect(JSON.parse(h.props.emailsStaleHeldIds)).toEqual(['sh-301', 'sh-303']);
		}
	});

	test('acceptShiftsAsIs drops the stale-chip latch so remaining unlatched rows under the cap clear on the next timed run', () => {
		const note = `Confirmation sent 2026-12-10 09:00 ${SAM_TAG}`;
		const h = makeHarness({
			shifts: [
				shiftRow('2026-12-13', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation', 'sh-401'),
				shiftRow('2026-12-13', '1pm', '3pm', 'Made-up Market', 'Casey Chen', WITH_SHEETS, 'Confirmation', 'sh-402'),
				shiftRow('2026-12-13', '4pm', '6pm', 'Made-up Market', 'Devon Diaz', WITH_SHEETS, 'Confirmation', 'sh-403')
			],
			shiftNotes: [note, note, note],
			props: { emailsFailureMailedOn: '2026-12-11' },
			now: '2026-12-11 09:00'
		});
		h.ctx.runEmails();
		expect(JSON.parse(h.props.emailsStaleHeldIds)).toEqual(['sh-401', 'sh-402', 'sh-403']);

		// Fix 1 row by hand, then Dom runs acceptShiftsAsIs().
		h.tabs.Shifts.values[1][VOLUNTEER_COL - 1] = 'Sam Rivera';
		h.ctx.acceptShiftsAsIs();
		expect(h.props.emailsStaleHeldIds).toBeUndefined();

		// Next timed run sees 2 unlatched rows (< 3) and clears & emails them.
		h.ctx.runEmails();
		expect(h.gmail.map((m: any) => m.to)).toEqual(['casey@example.com', 'devon@example.com']);
		expect(h.props.emailsStaleHeldIds).toBeUndefined();
	});

	test('fresh mismatch under the cap with no latch (and alongside a single latched row) still clears as before', () => {
		const note = `Confirmation sent 2026-12-10 09:00 ${SAM_TAG}`;
		const noLatch = makeHarness({
			shifts: [
				shiftRow('2026-12-13', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation', 'sh-501'),
				shiftRow('2026-12-13', '1pm', '3pm', 'Made-up Market', 'Casey Chen', WITH_SHEETS, 'Confirmation', 'sh-502')
			],
			shiftNotes: [note, note],
			now: '2026-12-11 09:00'
		});
		noLatch.ctx.runEmails();
		expect(noLatch.gmail.map((m: any) => m.to)).toEqual(['alex@example.com', 'casey@example.com']);
		expect(noLatch.props.emailsStaleHeldIds).toBeUndefined();

		// With 1 latched row (sh-501) and 1 fresh unlatched mismatch (sh-503), only sh-503 clears.
		const withOneLatch = makeHarness({
			shifts: [
				shiftRow('2026-12-13', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation', 'sh-501'),
				shiftRow('2026-12-13', '1pm', '3pm', 'Made-up Market', 'Casey Chen', WITH_SHEETS, 'Confirmation', 'sh-503')
			],
			shiftNotes: [note, note],
			props: { emailsStaleHeldIds: JSON.stringify(['sh-501']), emailsFailureMailedOn: '2026-12-11' },
			now: '2026-12-11 09:00'
		});
		withOneLatch.ctx.runEmails();
		expect(withOneLatch.gmail.map((m: any) => m.to)).toEqual(['casey@example.com']);
		expect(withOneLatch.sentNote(2)).toBe(note);
		expect(JSON.parse(withOneLatch.props.emailsStaleHeldIds)).toEqual(['sh-501']);
		expect(withOneLatch.mailed).toHaveLength(1);
		expect(withOneLatch.mailed[0].body).toContain('Shifts row 2');
		for (const s of SECRETS) expect(withOneLatch.mailed[0].body).not.toContain(s);
	});

	test('on a later day, a latched past row left after fixing future rows still alerts once a day naming its row number', () => {
		const note = `Confirmation sent 2026-12-10 09:00 ${SAM_TAG}`;
		const h = makeHarness({
			shifts: [
				shiftRow('2026-12-11', '9am', '11am', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation', 'sh-600'),
				shiftRow('2026-12-13', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation', 'sh-601'),
				shiftRow('2026-12-13', '1pm', '3pm', 'Made-up Market', 'Casey Chen', WITH_SHEETS, 'Confirmation', 'sh-602'),
				shiftRow('2026-12-13', '4pm', '6pm', 'Made-up Market', 'Devon Diaz', WITH_SHEETS, 'Confirmation', 'sh-603')
			],
			shiftNotes: [note, note, note, note],
			props: { emailsFailureMailedOn: '2026-12-11', emailsStaleChipsAlertedOn: '2026-12-10' },
			now: '2026-12-11 17:00'
		});
		h.ctx.runEmails();
		expect(h.mailed).toHaveLength(1);
		expect(h.mailed[0].body).toContain('Shifts rows 3, 4, 5');
		expect(h.mailed[0].body).toContain('Past Shifts row 2');

		// Fix the 3 future rows by hand, leaving only latched past row sh-600, then run on the next day.
		h.tabs.Shifts.values[2][VOLUNTEER_COL - 1] = 'Sam Rivera';
		h.tabs.Shifts.values[3][VOLUNTEER_COL - 1] = 'Sam Rivera';
		h.tabs.Shifts.values[4][VOLUNTEER_COL - 1] = 'Sam Rivera';
		h.ctx.Utilities.formatDate = (_d?: unknown, _tz?: unknown, fmt?: string) =>
			fmt === 'yyyy-MM-dd HH:mm' ? '2026-12-12 09:00' : '2026-12-12';
		h.ctx.runEmails();
		expect(h.gmail).toEqual([]);
		expect(h.mailed).toHaveLength(2);
		expect(h.mailed[1].body).toContain('Past Shifts row 2');
		expect(h.mailed[1].body).not.toMatch(/[—–]/);
		for (const s of SECRETS) expect(h.mailed[1].body).not.toContain(s);
		expect(JSON.parse(h.props.emailsStaleHeldIds)).toEqual(['sh-600']);
	});

	test('latched row stays held when its Volunteer is renamed on People (or duplicated or missing ID) and renamed back, sending nothing to the wrong volunteer', () => {
		const note = `Confirmation sent 2026-12-10 09:00 ${SAM_TAG}`;
		const h = makeHarness({
			shifts: [
				shiftRow('2026-12-13', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation', 'sh-701'),
				shiftRow('2026-12-13', '1pm', '3pm', 'Made-up Market', 'Casey Chen', WITH_SHEETS, 'Confirmation', 'sh-702'),
				shiftRow('2026-12-13', '4pm', '6pm', 'Made-up Market', 'Devon Diaz', WITH_SHEETS, 'Confirmation', 'sh-703')
			],
			shiftNotes: [note, note, note],
			props: { emailsFailureMailedOn: '2026-12-11' },
			now: '2026-12-11 09:00'
		});
		h.ctx.runEmails();
		expect(JSON.parse(h.props.emailsStaleHeldIds)).toEqual(['sh-701', 'sh-702', 'sh-703']);

		// Fix 2 rows by hand so only sh-701 (Alex Kim) remains latched.
		h.tabs.Shifts.values[2][VOLUNTEER_COL - 1] = 'Sam Rivera';
		h.tabs.Shifts.values[3][VOLUNTEER_COL - 1] = 'Sam Rivera';

		// Rename Alex Kim (p-2) on People to Jordan Taylor -> sh-701's Volunteer is now not on People.
		h.tabs.People.values[2][0] = 'Jordan Taylor';
		h.ctx.runEmails();
		expect(h.gmail).toEqual([]);
		expect(h.sentCell(2)).toBe('Confirmation');
		expect(JSON.parse(h.props.emailsStaleHeldIds)).toEqual(['sh-701']);

		// Rename back to Alex Kim on People: sh-701 MUST stay latched and send nothing to Alex Kim.
		h.tabs.People.values[2][0] = 'Alex Kim';
		h.ctx.runEmails();
		expect(h.gmail).toEqual([]);
		expect(h.sentCell(2)).toBe('Confirmation');
		expect(JSON.parse(h.props.emailsStaleHeldIds)).toEqual(['sh-701']);

		// Duplicate Alex Kim on People (two-people) -> keeps holding and keeps latch.
		h.tabs.People.values.push(['Alex Kim', 'Onboarding call done', 'alex2@example.com', '202-555-0109', `${LINK}-9`, 'Welcome', 'p-9']);
		h.ctx.runEmails();
		expect(h.gmail).toEqual([]);
		expect(JSON.parse(h.props.emailsStaleHeldIds)).toEqual(['sh-701']);
		h.tabs.People.values.pop();

		// Blank p-2's People ID -> keeps holding and keeps latch.
		h.tabs.People.values[2][6] = '';
		h.ctx.runEmails();
		expect(h.gmail).toEqual([]);
		expect(JSON.parse(h.props.emailsStaleHeldIds)).toEqual(['sh-701']);
		h.tabs.People.values[2][6] = 'p-2';

		// Still held until settled (e.g., via single-row Volunteer edit).
		h.ctx.runEmails();
		expect(h.gmail).toEqual([]);
		expect(JSON.parse(h.props.emailsStaleHeldIds)).toEqual(['sh-701']);

		h.ctx.onEditEmails(h.editEvent('Shifts', 2, VOLUNTEER_COL));
		expect(h.gmail.map((m: any) => m.to)).toEqual(['alex@example.com']);
		expect(h.props.emailsStaleHeldIds).toBeUndefined();
		for (const s of [...SECRETS, 'Jordan', 'Taylor']) {
			expect(h.logs.join('\n')).not.toContain(s);
			for (const mail of h.mailed) expect(mail.body).not.toContain(s);
		}
	});

	test('latched rows keep holding when their Volunteer cells are blanked, and pasting the same names back sends nothing', () => {
		const note = `Confirmation sent 2026-12-10 09:00 ${SAM_TAG}`;
		const h = makeHarness({
			shifts: [
				shiftRow('2026-12-13', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation', 'sh-801'),
				shiftRow('2026-12-13', '1pm', '3pm', 'Made-up Market', 'Casey Chen', WITH_SHEETS, 'Confirmation', 'sh-802'),
				shiftRow('2026-12-13', '4pm', '6pm', 'Made-up Market', 'Devon Diaz', WITH_SHEETS, 'Confirmation', 'sh-803')
			],
			shiftNotes: [note, note, note],
			props: { emailsFailureMailedOn: '2026-12-11' },
			now: '2026-12-11 09:00'
		});
		h.ctx.runEmails();
		expect(JSON.parse(h.props.emailsStaleHeldIds)).toEqual(['sh-801', 'sh-802', 'sh-803']);

		// Blank all three Volunteer cells (does not trip Shifts sort guard), then run timed pass.
		h.tabs.Shifts.values[1][VOLUNTEER_COL - 1] = '';
		h.tabs.Shifts.values[2][VOLUNTEER_COL - 1] = '';
		h.tabs.Shifts.values[3][VOLUNTEER_COL - 1] = '';
		h.ctx.runEmails();
		expect([h.gmail, h.writes, h.noteWrites]).toEqual([[], [], []]);
		expect(JSON.parse(h.props.emailsStaleHeldIds)).toEqual(['sh-801', 'sh-802', 'sh-803']);

		// Even a single-row Volunteer edit to blank or an unknown name keeps the ID latched.
		h.tabs.Shifts.values[1][VOLUNTEER_COL - 1] = 'Jordan Taylor';
		h.ctx.onEditEmails(h.editEvent('Shifts', 2, VOLUNTEER_COL));
		expect([h.gmail, h.writes, h.noteWrites]).toEqual([[], [], []]);
		expect(JSON.parse(h.props.emailsStaleHeldIds)).toEqual(['sh-801', 'sh-802', 'sh-803']);

		// Paste 2 names back (< 3 cap) -> both stay latched and nothing clears or sends.
		h.tabs.Shifts.values[1][VOLUNTEER_COL - 1] = 'Alex Kim';
		h.tabs.Shifts.values[2][VOLUNTEER_COL - 1] = 'Casey Chen';
		h.ctx.runEmails();
		expect([h.gmail, h.writes, h.noteWrites]).toEqual([[], [], []]);
		expect([h.sentCell(2), h.sentCell(3), h.sentCell(4)]).toEqual(['Confirmation', 'Confirmation', 'Confirmation']);
		expect(JSON.parse(h.props.emailsStaleHeldIds)).toEqual(['sh-801', 'sh-802', 'sh-803']);

		// Paste the 3rd name back -> all three remain latched and unsent.
		h.tabs.Shifts.values[3][VOLUNTEER_COL - 1] = 'Devon Diaz';
		h.ctx.runEmails();
		expect([h.gmail, h.writes, h.noteWrites]).toEqual([[], [], []]);
		expect(JSON.parse(h.props.emailsStaleHeldIds)).toEqual(['sh-801', 'sh-802', 'sh-803']);
	});

	test('each settle path (a) missing row keeps ID latched without holding others until acceptShiftsAsIs, (b) cleared Emails sent with filled Volunteer or clean note settles, and (c) matching Volunteer without mismatched chip/note settles', () => {
		const note = `Confirmation sent 2026-12-10 09:00 ${SAM_TAG}`;

		// Unit checks on emailsStaleChipsForRow for blank Emails sent cells.
		expect(core.emailsStaleChipsForRow('', note, '', peopleGrid()).settled).toBe(false);
		expect(core.emailsStaleChipsForRow('', '', '', peopleGrid()).settled).toBe(true);
		expect(core.emailsStaleChipsForRow('', 'Organizer note: gate key\nConfirmation sent 2026-12-10 09:00', '', peopleGrid()).settled).toBe(true);
		expect(core.emailsStaleChipsForRow('', note, 'Casey Chen', peopleGrid()).settled).toBe(true);

		// Path (a): missing row keeps its ID in emailsStaleHeldIds, holds nothing while gone, and acceptShiftsAsIs prunes it.
		const pathA = makeHarness({
			shifts: [
				shiftRow('2026-12-13', '10am', '12pm', 'Made-up Market', '', WITH_SHEETS, 'Confirmation', 'sh-901'),
				shiftRow('2026-12-13', '1pm', '3pm', 'Made-up Market', 'Casey Chen', WITH_SHEETS, 'Confirmation', '')
			],
			shiftNotes: [note, note],
			props: { emailsStaleHeldIds: JSON.stringify(['sh-901']), emailsFailureMailedOn: '2026-12-11' },
			now: '2026-12-11 09:00'
		});
		pathA.tabs.Shifts.values.splice(1, 1);
		pathA.tabs.Shifts.notes!.splice(1, 1);
		pathA.ctx.runEmails();
		// Row sh-901 is gone so it holds nothing: the blank-ID row clears and emails Casey Chen, while sh-901 stays latched.
		expect(pathA.gmail.map((m: any) => m.to)).toEqual(['casey@example.com']);
		expect(JSON.parse(pathA.props.emailsStaleHeldIds)).toEqual(['sh-901']);
		pathA.ctx.acceptShiftsAsIs();
		expect(pathA.props.emailsStaleHeldIds).toBeUndefined();

		// Path (b): Emails sent cleared with non-blank Volunteer (even with note kept) OR with note cleared settles;
		// blank Volunteer + blank Emails sent + note for another volunteer stays latched.
		const pathBStays = makeHarness({
			shifts: [
				shiftRow('2026-12-13', '10am', '12pm', 'Made-up Market', '', WITH_SHEETS, '', 'sh-903')
			],
			shiftNotes: [note],
			props: { emailsStaleHeldIds: JSON.stringify(['sh-903']), emailsFailureMailedOn: '2026-12-11' },
			now: '2026-12-11 09:00'
		});
		pathBStays.ctx.runEmails();
		expect(pathBStays.gmail).toEqual([]);
		expect(JSON.parse(pathBStays.props.emailsStaleHeldIds)).toEqual(['sh-903']);

		const pathBCleanNote = makeHarness({
			shifts: [
				shiftRow('2026-12-13', '10am', '12pm', 'Made-up Market', '', WITH_SHEETS, '', 'sh-903')
			],
			shiftNotes: [''],
			props: { emailsStaleHeldIds: JSON.stringify(['sh-903']), emailsFailureMailedOn: '2026-12-11' },
			now: '2026-12-11 09:00'
		});
		pathBCleanNote.ctx.runEmails();
		expect(pathBCleanNote.gmail).toEqual([]);
		expect(pathBCleanNote.props.emailsStaleHeldIds).toBeUndefined();

		const pathBFilledVol = makeHarness({
			shifts: [
				shiftRow('2026-12-13', '10am', '12pm', 'Made-up Market', 'Casey Chen', WITH_SHEETS, '', 'sh-903b')
			],
			shiftNotes: [note],
			props: { emailsStaleHeldIds: JSON.stringify(['sh-903b']), emailsFailureMailedOn: '2026-12-11' },
			now: '2026-12-11 09:00'
		});
		pathBFilledVol.ctx.runEmails();
		expect(pathBFilledVol.gmail.map((m: any) => m.to)).toEqual(['casey@example.com']);
		expect(pathBFilledVol.props.emailsStaleHeldIds).toBeUndefined();

		// Path (c): Volunteer matches People AND no chip/note on the row is for a different volunteer.
		const pathC = makeHarness({
			shifts: [
				shiftRow('2026-12-13', '10am', '12pm', 'Made-up Market', 'Sam Rivera', WITH_SHEETS, 'Confirmation', 'sh-904'),
				shiftRow('2026-12-13', '1pm', '3pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation', 'sh-905'),
				shiftRow('2026-12-13', '4pm', '6pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation', 'sh-906')
			],
			shiftNotes: [
				note,
				'Confirmation sent 2026-12-10 09:00',
				'Confirmation sent 2026-12-10 09:00 [id:p-1]'
			],
			props: { emailsStaleHeldIds: JSON.stringify(['sh-904', 'sh-905', 'sh-906']), emailsFailureMailedOn: '2026-12-11' },
			now: '2026-12-11 09:00'
		});
		pathC.ctx.runEmails();
		expect(pathC.gmail).toEqual([]);
		// sh-904 matches Sam Rivera (p-1); sh-905 matches Alex Kim with unattributed note -> both settle.
		// sh-906 has a legacy [id:p-1] tag for a different volunteer -> keeps holding.
		expect(JSON.parse(pathC.props.emailsStaleHeldIds)).toEqual(['sh-906']);
	});

	test('while the latch holds any ID, timed runs clear no mismatched row with a blank Shifts ID and hold it instead', () => {
		const note = `Confirmation sent 2026-12-10 09:00 ${SAM_TAG}`;
		const h = makeHarness({
			shifts: [
				shiftRow('2026-12-13', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation', 'sh-1001'),
				shiftRow('2026-12-13', '1pm', '3pm', 'Made-up Market', 'Casey Chen', WITH_SHEETS, 'Confirmation', '')
			],
			shiftNotes: [note, note],
			props: { emailsStaleHeldIds: JSON.stringify(['sh-1001']), emailsFailureMailedOn: '2026-12-11' },
			now: '2026-12-11 09:00'
		});
		h.ctx.runEmails();
		expect([h.gmail, h.writes, h.noteWrites]).toEqual([[], [], []]);
		expect([h.sentCell(2), h.sentCell(3)]).toEqual(['Confirmation', 'Confirmation']);
		expect(JSON.parse(h.props.emailsStaleHeldIds)).toEqual(['sh-1001']);
		expect(h.mailed).toHaveLength(1);
		expect(h.mailed[0].body).toContain('Shifts rows 2, 3');
		for (const s of SECRETS) expect(h.mailed[0].body).not.toContain(s);

		// A single-row Volunteer edit on the blank-ID row still clears only that row.
		h.ctx.onEditEmails(h.editEvent('Shifts', 3, VOLUNTEER_COL));
		expect(h.gmail.map((m: any) => m.to)).toEqual(['casey@example.com']);
		expect(h.sentCell(2)).toBe('Confirmation');
		expect(JSON.parse(h.props.emailsStaleHeldIds)).toEqual(['sh-1001']);

		// Re-test from a cap trip with 2 ID rows + 1 blank-ID row: once all latched IDs settle, the blank-ID row clears.
		const fromCap = makeHarness({
			shifts: [
				shiftRow('2026-12-13', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation', 'sh-1011'),
				shiftRow('2026-12-13', '1pm', '3pm', 'Made-up Market', 'Casey Chen', WITH_SHEETS, 'Confirmation', 'sh-1012'),
				shiftRow('2026-12-13', '4pm', '6pm', 'Made-up Market', 'Devon Diaz', WITH_SHEETS, 'Confirmation', '')
			],
			shiftNotes: [note, note, note],
			props: { emailsFailureMailedOn: '2026-12-11' },
			now: '2026-12-11 09:00'
		});
		fromCap.ctx.runEmails();
		expect(fromCap.gmail).toEqual([]);
		expect(JSON.parse(fromCap.props.emailsStaleHeldIds)).toEqual(['sh-1011', 'sh-1012']);

		// Fix sh-1011 by hand, leaving sh-1012 latched: blank-ID row 4 stays held on timed run.
		fromCap.tabs.Shifts.values[1][VOLUNTEER_COL - 1] = 'Sam Rivera';
		fromCap.ctx.runEmails();
		expect(fromCap.gmail).toEqual([]);
		expect(fromCap.sentCell(4)).toBe('Confirmation');
		expect(JSON.parse(fromCap.props.emailsStaleHeldIds)).toEqual(['sh-1012']);

		// Fix sh-1012 by hand too (latch empty): next timed run clears the 1 remaining blank-ID row.
		fromCap.tabs.Shifts.values[2][VOLUNTEER_COL - 1] = 'Sam Rivera';
		fromCap.ctx.runEmails();
		expect(fromCap.gmail.map((m: any) => m.to)).toEqual(['devon@example.com']);
		expect(fromCap.props.emailsStaleHeldIds).toBeUndefined();
	});

	test('held past rows alert under the cap on days 0 through 3, and stop alerting after 3 days while staying held inside the 5-day report window', () => {
		const note = `Confirmation sent 2026-12-10 09:00 ${SAM_TAG}`;
		let nowStamp = '2026-12-12 13:00';
		const h = makeHarness({
			shifts: [
				shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation', 'sh-1101')
			],
			shiftNotes: [note],
			now: nowStamp
		});
		h.ctx.Utilities.formatDate = (_d?: unknown, _tz?: unknown, fmt?: string) =>
			fmt === 'yyyy-MM-dd HH:mm' ? nowStamp : nowStamp.slice(0, 10);

		// Day 0 (2026-12-12): held from report email, named in daily alert.
		h.ctx.runEmails();
		expect(h.gmail).toEqual([]);
		expect(h.mailed).toHaveLength(1);
		expect(h.mailed[0].body).toContain('Past Shifts row 2');

		// Day 3 (2026-12-15): still within 3 days, still held, named in that day's alert.
		nowStamp = '2026-12-15 10:00';
		h.ctx.runEmails();
		expect(h.gmail).toEqual([]);
		expect(h.mailed).toHaveLength(2);
		expect(h.mailed[1].body).toContain('Past Shifts row 2');

		// Day 4 (2026-12-16): more than 3 days ago, still inside EMAILS_REPORT_DAYS (5) -> stays held, no alert.
		nowStamp = '2026-12-16 10:00';
		h.ctx.runEmails();
		expect(h.gmail).toEqual([]);
		expect(h.sentCell(2)).toBe('Confirmation');
		expect(h.mailed).toHaveLength(2);

		// Day 5 (2026-12-17): still held, still no alert, until a single Volunteer edit clears it.
		nowStamp = '2026-12-17 10:00';
		h.ctx.runEmails();
		expect(h.gmail).toEqual([]);
		expect(h.mailed).toHaveLength(2);

		h.ctx.onEditEmails(h.editEvent('Shifts', 2, VOLUNTEER_COL));
		expect(h.gmail.map((m: any) => [m.to, m.subject])).toEqual([
			['alex@example.com', 'How did it go: Made-up Market, Saturday, December 12th']
		]);
		expect(h.sentCell(2)).toBe('After-shift');
	});

	test('a latched past row stops alerting once its shift date is more than 3 days ago while staying latched and held', () => {
		const note = `Confirmation sent 2026-12-10 09:00 ${SAM_TAG}`;
		let nowStamp = '2026-12-15 10:00';
		const h = makeHarness({
			shifts: [
				shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation', 'sh-1201')
			],
			shiftNotes: [note],
			props: { emailsStaleHeldIds: JSON.stringify(['sh-1201']) },
			now: nowStamp
		});
		h.ctx.Utilities.formatDate = (_d?: unknown, _tz?: unknown, fmt?: string) =>
			fmt === 'yyyy-MM-dd HH:mm' ? nowStamp : nowStamp.slice(0, 10);

		// Day 3 (2026-12-15): latched past row alerts and stays held.
		h.ctx.runEmails();
		expect(h.gmail).toEqual([]);
		expect(h.mailed).toHaveLength(1);
		expect(h.mailed[0].body).toContain('Past Shifts row 2');
		expect(JSON.parse(h.props.emailsStaleHeldIds)).toEqual(['sh-1201']);

		// Day 4 (2026-12-16): stops alerting, stays held (no How did it go? sent) and stays latched.
		nowStamp = '2026-12-16 10:00';
		h.ctx.runEmails();
		expect(h.gmail).toEqual([]);
		expect(h.sentCell(2)).toBe('Confirmation');
		expect(h.mailed).toHaveLength(1);
		expect(JSON.parse(h.props.emailsStaleHeldIds)).toEqual(['sh-1201']);
	});

	test('probe 1: whole-row blanking (including Shifts ID) of 2 of 3 latched rows then timed run then restore keeps both latched and sends nothing', () => {
		const note = `Confirmation sent 2026-12-10 09:00 ${SAM_TAG}`;
		const h = makeHarness({
			shifts: [
				shiftRow('2026-12-13', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation', 'sh-1301'),
				shiftRow('2026-12-13', '1pm', '3pm', 'Made-up Market', 'Casey Chen', WITH_SHEETS, 'Confirmation', 'sh-1302'),
				shiftRow('2026-12-13', '4pm', '6pm', 'Made-up Market', 'Devon Diaz', WITH_SHEETS, 'Confirmation', 'sh-1303')
			],
			shiftNotes: [note, note, note],
			props: { emailsFailureMailedOn: '2026-12-11' },
			now: '2026-12-11 09:00'
		});
		h.ctx.runEmails();
		expect(JSON.parse(h.props.emailsStaleHeldIds)).toEqual(['sh-1301', 'sh-1302', 'sh-1303']);

		// Fix row 2 by hand (restore Sam Rivera), then blank rows 3 and 4 completely including their IDs.
		h.tabs.Shifts.values[1][VOLUNTEER_COL - 1] = 'Sam Rivera';
		const savedRow3 = [...h.tabs.Shifts.values[2]];
		const savedRow4 = [...h.tabs.Shifts.values[3]];
		h.tabs.Shifts.values[2] = h.tabs.Shifts.values[2].map(() => '');
		h.tabs.Shifts.values[3] = h.tabs.Shifts.values[3].map(() => '');
		h.tabs.Shifts.notes![2][SENT_COL - 1] = '';
		h.ctx.runEmails();
		expect(h.gmail).toEqual([]);
		expect(JSON.parse(h.props.emailsStaleHeldIds)).toEqual(['sh-1302', 'sh-1303']);

		// Restore both blanked rows (Undo or Version history) and run timed pass again.
		h.tabs.Shifts.values[2] = savedRow3;
		h.tabs.Shifts.values[3] = savedRow4;
		h.tabs.Shifts.notes![2][SENT_COL - 1] = note;
		h.ctx.runEmails();
		expect([h.gmail, h.writes, h.noteWrites]).toEqual([[], [], []]);
		expect([h.sentCell(3), h.sentCell(4)]).toEqual(['Confirmation', 'Confirmation']);
		expect(JSON.parse(h.props.emailsStaleHeldIds)).toEqual(['sh-1302', 'sh-1303']);

		// Truly settling both releases them cleanly.
		h.ctx.onEditEmails(h.editEvent('Shifts', 3, VOLUNTEER_COL));
		h.ctx.onEditEmails(h.editEvent('Shifts', 4, VOLUNTEER_COL));
		expect(h.gmail.map((m: any) => m.to)).toEqual(['casey@example.com', 'devon@example.com']);
		expect(h.props.emailsStaleHeldIds).toBeUndefined();
	});

	test('probe 2: blanking Volunteer and Emails sent (notes kept) on 2 of 3 latched rows then timed run then restore keeps both latched and sends nothing', () => {
		const note = `Confirmation sent 2026-12-10 09:00 ${SAM_TAG}`;
		const h = makeHarness({
			shifts: [
				shiftRow('2026-12-13', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation', 'sh-1401'),
				shiftRow('2026-12-13', '1pm', '3pm', 'Made-up Market', 'Casey Chen', WITH_SHEETS, 'Confirmation', 'sh-1402'),
				shiftRow('2026-12-13', '4pm', '6pm', 'Made-up Market', 'Devon Diaz', WITH_SHEETS, 'Confirmation', 'sh-1403')
			],
			shiftNotes: [note, note, note],
			props: { emailsFailureMailedOn: '2026-12-11' },
			now: '2026-12-11 09:00'
		});
		h.ctx.runEmails();
		expect(JSON.parse(h.props.emailsStaleHeldIds)).toEqual(['sh-1401', 'sh-1402', 'sh-1403']);

		// Fix row 2 by hand, then Delete Volunteer and Emails sent on rows 3 and 4 (notes stay intact).
		h.tabs.Shifts.values[1][VOLUNTEER_COL - 1] = 'Sam Rivera';
		h.tabs.Shifts.values[2][VOLUNTEER_COL - 1] = '';
		h.tabs.Shifts.values[2][SENT_COL - 1] = '';
		h.tabs.Shifts.values[3][VOLUNTEER_COL - 1] = '';
		h.tabs.Shifts.values[3][SENT_COL - 1] = '';
		h.ctx.runEmails();
		expect([h.gmail, h.writes, h.noteWrites]).toEqual([[], [], []]);
		expect(JSON.parse(h.props.emailsStaleHeldIds)).toEqual(['sh-1402', 'sh-1403']);

		// Restore Volunteer and Emails sent via Undo / Version history and run timed pass again.
		h.tabs.Shifts.values[2][VOLUNTEER_COL - 1] = 'Casey Chen';
		h.tabs.Shifts.values[2][SENT_COL - 1] = 'Confirmation';
		h.tabs.Shifts.values[3][VOLUNTEER_COL - 1] = 'Devon Diaz';
		h.tabs.Shifts.values[3][SENT_COL - 1] = 'Confirmation';
		h.ctx.runEmails();
		expect([h.gmail, h.writes, h.noteWrites]).toEqual([[], [], []]);
		expect([h.sentCell(3), h.sentCell(4)]).toEqual(['Confirmation', 'Confirmation']);
		expect(JSON.parse(h.props.emailsStaleHeldIds)).toEqual(['sh-1402', 'sh-1403']);

		// Settling by clearing Emails sent while Volunteer is filled releases and emails that volunteer.
		h.tabs.Shifts.values[2][SENT_COL - 1] = '';
		h.ctx.runEmails();
		expect(h.gmail.map((m: any) => m.to)).toEqual(['casey@example.com']);
		expect(JSON.parse(h.props.emailsStaleHeldIds)).toEqual(['sh-1403']);
	});

	test('a latched row whose spot was opened on purpose (Volunteer and Emails sent blank, note kept) is named in the alert with how to release it', () => {
		const note = `Confirmation sent 2026-12-10 09:00 ${SAM_TAG}`;
		const h = makeHarness({
			shifts: [
				shiftRow('2026-12-13', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation', 'sh-1501'),
				shiftRow('2026-12-13', '1pm', '3pm', 'Made-up Market', 'Casey Chen', WITH_SHEETS, 'Confirmation', 'sh-1502'),
				shiftRow('2026-12-13', '4pm', '6pm', 'Made-up Market', 'Devon Diaz', WITH_SHEETS, 'Confirmation', 'sh-1503')
			],
			shiftNotes: [note, note, note],
			props: { emailsFailureMailedOn: '2026-12-11', emailsStaleChipsAlertedOn: '2026-12-10' },
			now: '2026-12-11 09:00'
		});
		h.ctx.runEmails();
		expect(h.mailed).toHaveLength(1);
		expect(h.mailed[0].body).not.toContain('empty Emails sent');

		// Fix rows 2 and 3 by hand; open row 4 on purpose by blanking Volunteer and Emails sent (the note stays).
		h.tabs.Shifts.values[1][VOLUNTEER_COL - 1] = 'Sam Rivera';
		h.tabs.Shifts.values[2][VOLUNTEER_COL - 1] = 'Sam Rivera';
		h.tabs.Shifts.values[3][VOLUNTEER_COL - 1] = '';
		h.tabs.Shifts.values[3][SENT_COL - 1] = '';
		h.ctx.Utilities.formatDate = (_d?: unknown, _tz?: unknown, fmt?: string) =>
			fmt === 'yyyy-MM-dd HH:mm' ? '2026-12-12 09:00' : '2026-12-12';
		h.ctx.runEmails();
		expect(h.gmail).toEqual([]);
		expect(JSON.parse(h.props.emailsStaleHeldIds)).toEqual(['sh-1503']);
		expect(h.mailed).toHaveLength(2);
		const body = h.mailed[1].body;
		expect(body).toContain('Shifts row 4 has an empty Emails sent cell');
		expect(body).toContain('Delete note');
		expect(body).toContain('ask Dom');
		expect(body).not.toMatch(/[—–]/);
		for (const s of SECRETS) expect(body).not.toContain(s);
		expect(body).not.toContain('Devon');
	});

	test('a past latched ID drops once outside the 5-day report window so blank-ID rows stop holding', () => {
		const note = `Confirmation sent 2026-12-10 09:00 ${SAM_TAG}`;
		let nowStamp = '2026-12-17 10:00'; // Day 5 after 2026-12-12: still inside 5-day report window.
		const h = makeHarness({
			shifts: [
				shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation', 'sh-1501'),
				shiftRow('2026-12-20', '10am', '12pm', 'Made-up Market', 'Casey Chen', WITH_SHEETS, 'Confirmation', '')
			],
			shiftNotes: [note, note],
			props: { emailsStaleHeldIds: JSON.stringify(['sh-1501']), emailsFailureMailedOn: '2026-12-17' },
			now: nowStamp
		});
		h.ctx.Utilities.formatDate = (_d?: unknown, _tz?: unknown, fmt?: string) =>
			fmt === 'yyyy-MM-dd HH:mm' ? nowStamp : nowStamp.slice(0, 10);

		h.ctx.runEmails();
		expect(h.gmail).toEqual([]);
		expect(JSON.parse(h.props.emailsStaleHeldIds)).toEqual(['sh-1501']);

		// Day 6 (2026-12-18): outside the 5-day report window -> sh-1501 drops, and blank-ID row 3 clears and sends.
		nowStamp = '2026-12-18 10:00';
		h.ctx.runEmails();
		expect(h.props.emailsStaleHeldIds).toBeUndefined();
		expect(h.gmail.map((m: any) => m.to)).toEqual(['casey@example.com']);
	});

	test('when a fresh row with no Shifts ID is held because of the latch, the alert names the latched row(s) causing it (row numbers only)', () => {
		const note = `Confirmation sent 2026-12-10 09:00 ${SAM_TAG}`;
		// Day-4 past latched row (row 2) normally sends no alert on its own, yet must be named when holding blank-ID row 3.
		const h = makeHarness({
			shifts: [
				shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation', 'sh-1601'),
				shiftRow('2026-12-20', '10am', '12pm', 'Made-up Market', 'Casey Chen', WITH_SHEETS, 'Confirmation', '')
			],
			shiftNotes: [note, note],
			props: { emailsStaleHeldIds: JSON.stringify(['sh-1601']), emailsFailureMailedOn: '2026-12-16' },
			now: '2026-12-16 10:00'
		});
		h.ctx.runEmails();
		expect(h.gmail).toEqual([]);
		expect(h.mailed).toHaveLength(1);
		expect(h.mailed[0].body).toContain('row 3');
		expect(h.mailed[0].body).toContain('row 2');
		expect(h.mailed[0].body).not.toContain('sh-1601');
		expect(h.mailed[0].body).not.toMatch(/[—–]/);
		for (const s of SECRETS) expect(h.mailed[0].body).not.toContain(s);
		for (const s of SECRETS) expect(h.logs.join('\n')).not.toContain(s);

		// Also verify multiple latched rows (past day-4 rows 2 and 4) holding a blank-ID future row (row 3) under the cap name rows 2, 4.
		const multi = makeHarness({
			shifts: [
				shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation', 'sh-1602'),
				shiftRow('2026-12-20', '1pm', '3pm', 'Made-up Market', 'Casey Chen', WITH_SHEETS, 'Confirmation', ''),
				shiftRow('2026-12-12', '4pm', '6pm', 'Made-up Market', 'Devon Diaz', WITH_SHEETS, 'Confirmation', 'sh-1603')
			],
			shiftNotes: [note, note, note],
			props: { emailsStaleHeldIds: JSON.stringify(['sh-1602', 'sh-1603']), emailsFailureMailedOn: '2026-12-16' },
			now: '2026-12-16 10:00'
		});
		multi.ctx.runEmails();
		expect(multi.gmail).toEqual([]);
		expect(multi.mailed).toHaveLength(1);
		expect(multi.mailed[0].body).toContain('row 3');
		expect(multi.mailed[0].body).toContain('rows 2, 4');
		expect(multi.mailed[0].body).not.toContain('sh-1602');
		expect(multi.mailed[0].body).not.toContain('sh-1603');
		expect(multi.mailed[0].body).not.toMatch(/[—–]/);
		for (const s of SECRETS) expect(multi.mailed[0].body).not.toContain(s);

		// Verify 1 future latched row (row 2) holding a blank-ID row (row 3) explicitly states row 3 has no ID while row 2 stays held.
		const futureCause = makeHarness({
			shifts: [
				shiftRow('2026-12-20', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'Confirmation', 'sh-1604'),
				shiftRow('2026-12-20', '1pm', '3pm', 'Made-up Market', 'Casey Chen', WITH_SHEETS, 'Confirmation', '')
			],
			shiftNotes: [note, note],
			props: { emailsStaleHeldIds: JSON.stringify(['sh-1604']), emailsFailureMailedOn: '2026-12-16' },
			now: '2026-12-16 10:00'
		});
		futureCause.ctx.runEmails();
		expect(futureCause.gmail).toEqual([]);
		expect(futureCause.mailed).toHaveLength(1);
		expect(futureCause.mailed[0].body).toContain('Shifts rows 2, 3');
		expect(futureCause.mailed[0].body).toContain('row 3 has no ID');
		expect(futureCause.mailed[0].body).toContain('row 2 stays held');
		expect(futureCause.mailed[0].body).not.toContain('sh-1604');
		expect(futureCause.mailed[0].body).not.toMatch(/[—–]/);
		for (const s of SECRETS) expect(futureCause.mailed[0].body).not.toContain(s);

		// Verify a latched row missing its date/start (keeping ID and note) also gets named when holding a blank-ID row.
		const undatedCause = makeHarness({
			shifts: [
				['', '', '', '', 'Made-up Market', '1 of 1', '', WITH_SHEETS, '', 'sh-1605', ''],
				shiftRow('2026-12-20', '1pm', '3pm', 'Made-up Market', 'Casey Chen', WITH_SHEETS, 'Confirmation', '')
			],
			shiftNotes: [note, note],
			props: { emailsStaleHeldIds: JSON.stringify(['sh-1605']), emailsFailureMailedOn: '2026-12-16' },
			now: '2026-12-16 10:00'
		});
		undatedCause.ctx.runEmails();
		expect(undatedCause.gmail).toEqual([]);
		expect(undatedCause.mailed).toHaveLength(1);
		expect(undatedCause.mailed[0].body).toContain('row 3 has no ID');
		expect(undatedCause.mailed[0].body).toContain('row 2 stays held');
		expect(undatedCause.mailed[0].body).not.toContain('sh-1605');
		expect(undatedCause.mailed[0].body).not.toMatch(/[—–]/);
		for (const s of SECRETS) expect(undatedCause.mailed[0].body).not.toContain(s);
	});
});
