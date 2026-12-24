/* eslint-disable @typescript-eslint/no-explicit-any */
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, test } from 'vitest';

/* Sheet log one-column sort guard for the workbook email sender. Made-up rows only. */

const WELCOME_CORE = readFileSync('apps-script/welcome/Core.js', 'utf8');
const WELCOME_MAIN = readFileSync('apps-script/welcome/Main.js', 'utf8');
const CORE = readFileSync('apps-script/emails/Core.js', 'utf8');
const MAIN = readFileSync('apps-script/emails/Main.js', 'utf8');

function load(extra: Record<string, unknown> = {}, withMain = false): any {
	const ctx = vm.createContext({ console: { log: () => {} }, ...extra });
	vm.runInContext(WELCOME_CORE, ctx, { filename: 'WelcomeCore.js' });
	if (withMain) vm.runInContext(WELCOME_MAIN, ctx, { filename: 'WelcomeMain.js' });
	vm.runInContext(CORE, ctx, { filename: 'EmailsCore.js' });
	if (withMain) vm.runInContext(MAIN, ctx, { filename: 'EmailsMain.js' });
	return ctx;
}

const core = load();

const TODAY = '2026-12-10';
const LINK = 'https://example.com/v/made-up-token';
const PEOPLE_HEADER = ['Name', 'Status', 'Email', 'Phone', 'Web app link', 'Email Status', 'ID'];
const SHIFTS_HEADER = ['Date', 'Start', 'End', 'Time', 'Location', 'Spots', 'Volunteer', 'Status', 'Emails sent', 'ID', 'Stack ID'];
const SHEET_LOG_HEADER = ['ID', 'Circulator', 'Sheets', 'Drop-off/pickup scheduled', 'Who delivers', 'Handoff location', 'Delivered on'];

type FakePerson = { id: string; name: string; email: string; link?: string };
type FakeShift = {
	id: string;
	date: string;
	start: string;
	end?: string;
	location: string;
	volunteer: string;
	status: string;
	sent?: string;
	stackId?: string;
};
type FakeSheetLog = {
	id: string;
	circulator: string;
	sheets: string;
	plan: string;
	who: string;
	to: string;
	delivered: string;
};

const VOLS = ['Avery Alvarez', 'Blake Brooks', 'Casey Chen', 'Devon Diaz', 'Ellis Evans', 'Finley Flores'];

function makePeople(count = 6): FakePerson[] {
	return Array.from({ length: count }, (_, i) => ({
		id: `p-${String(i + 1).padStart(3, '0')}`,
		name: VOLS[i % VOLS.length],
		email: `person${i + 1}@example.org`,
		link: `${LINK}-${i + 1}`
	}));
}

function peopleGrid(people: FakePerson[]) {
	return [
		PEOPLE_HEADER,
		...people.map((p) => [p.name, 'Active', p.email, '202-555-0100', p.link ?? LINK, 'Welcome', p.id])
	];
}

function shiftsGrid(shifts: FakeShift[]) {
	return [
		SHIFTS_HEADER,
		...shifts.map((s) => [
			s.date,
			s.start,
			s.end ?? '11am',
			`${s.start}-${s.end ?? '11am'}`,
			s.location,
			'1 of 1',
			s.volunteer,
			s.status,
			s.sent ?? '',
			s.id,
			s.stackId ?? ''
		])
	];
}

function makeSheetLogs(count = 5): FakeSheetLog[] {
	const circs = ['Avery Alvarez', 'Blake Brooks', 'Casey Chen', 'Devon Diaz', 'Ellis Evans'];
	const whos = ['Kit Runner', 'Lee Runner', 'Morgan Runner', 'Noel Runner', 'Oakley Runner'];
	const places = ['100 Elm St NW', '200 Oak Ave NE', '300 Pine Rd SE', '400 Birch Ln SW', '500 Cedar Ct NW'];
	return Array.from({ length: count }, (_, i) => ({
		id: `S-${i + 1}`,
		circulator: circs[i % circs.length],
		sheets: String(4 + i),
		plan: `2026-12-${11 + i}`,
		who: whos[i % whos.length],
		to: places[i % places.length],
		delivered: i === 4 ? '2026-12-10' : ''
	}));
}

function sheetLogGrid(rows: FakeSheetLog[], opts: { withoutId?: boolean } = {}) {
	const header = opts.withoutId ? SHEET_LOG_HEADER.filter((h) => h !== 'ID') : SHEET_LOG_HEADER;
	return [
		header,
		...rows.map((r) =>
			header.map((h) => {
				if (h === 'ID') return r.id;
				if (h === 'Circulator') return r.circulator;
				if (h === 'Sheets') return r.sheets;
				if (h === 'Drop-off/pickup scheduled') return r.plan;
				if (h === 'Who delivers') return r.who;
				if (h === 'Handoff location') return r.to;
				if (h === 'Delivered on') return r.delivered;
				return '';
			})
		)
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

function makeHarness(o: { people?: unknown[][]; shifts: unknown[][]; sheetLog: unknown[][]; modes?: Record<string, string>; props?: Record<string, string> }) {
	const tabs: Record<string, { values: unknown[][]; notes?: string[][] }> = {
		'Email templates': { values: templateGrid(o.modes ?? { booked: 'Send' }) },
		People: { values: (o.people ?? peopleGrid(makePeople())).map((r) => r.slice()) },
		Shifts: { values: o.shifts.map((r) => r.slice()) },
		Places: { values: [['Name', 'Address'], ['Made-up Market', '1 Made-up St NW']] },
		'Sheet log': { values: o.sheetLog.map((r) => r.slice()) }
	};
	const notesOf = (t: { values: unknown[][]; notes?: string[][] }) => {
		if (!t.notes) t.notes = [];
		while (t.notes.length < t.values.length) t.notes.push(t.values[t.notes.length].map(() => ''));
		return t.notes;
	};
	const writes: { tab: string; row: number; col: number; value: unknown }[] = [];
	const gmail: { kind: string; to: string; subject: string; body: string }[] = [];
	const mailed: { to: string; subject: string; body: string }[] = [];
	const logs: string[] = [];
	const props: Record<string, string> = {
		liveSpreadsheetId: 'made-up-live-id',
		emailsBaselineDone: '2026-12-09',
		...(o.props ?? {})
	};
	const propWrites: { method: 'setProperty' | 'setProperties' | 'deleteProperty'; keys: string[] }[] = [];
	const sheetFor = (name: string) => {
		const t = tabs[name];
		if (!t) return null;
		return {
			getName: () => name,
			getLastRow: () => t.values.length,
			getDataRange: () => ({
				getValues: () => t.values.map((r) => r.slice()),
				getDisplayValues: () => t.values.map((r) => r.map((c) => (c == null ? '' : String(c)))),
				getNotes: () => notesOf(t).map((r) => r.slice())
			}),
			getRange: (row: number, col: number, rows = 1, cols = 1) => ({
				getValues: () => Array.from({ length: rows }, (_, i) => Array.from({ length: cols }, (_c, j) => t.values[row - 1 + i]?.[col - 1 + j] ?? '')),
				getDisplayValues: () => Array.from({ length: rows }, (_, i) => Array.from({ length: cols }, (_c, j) => String(t.values[row - 1 + i]?.[col - 1 + j] ?? ''))),
				getFormula: () => '',
				getFormulas: () => Array.from({ length: rows }, () => ['']),
				getValue: () => t.values[row - 1][col - 1],
				setValue: (v: unknown) => {
					t.values[row - 1][col - 1] = v;
					writes.push({ tab: name, row, col, value: v });
				},
				getNote: () => notesOf(t)[row - 1][col - 1],
				setNote: (note: string) => {
					notesOf(t)[row - 1][col - 1] = note;
				}
			})
		};
	};
	const ss = {
		getId: () => 'made-up-live-id',
		getName: () => 'Volunteer HQ (made-up)',
		getSpreadsheetTimeZone: () => 'America/New_York',
		getSheetByName: (name: string) => sheetFor(name)
	};
	const ctx = load(
		{
			console: { log: (...a: unknown[]) => logs.push(a.join(' ')) },
			SpreadsheetApp: { getActiveSpreadsheet: () => ss, flush: () => {} },
			Session: {
				getScriptTimeZone: () => 'America/New_York',
				getEffectiveUser: () => ({ getEmail: () => 'organizer@example.com' })
			},
			LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
			Utilities: {
				formatDate: (_d?: unknown, _tz?: unknown, fmt?: string) => (fmt === 'yyyy-MM-dd HH:mm' ? `${TODAY} 09:00` : TODAY),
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
						propWrites.push({ method: 'setProperty', keys: [k] });
						props[k] = v;
					},
					setProperties: (map: Record<string, string>) => {
						propWrites.push({ method: 'setProperties', keys: Object.keys(map) });
						Object.assign(props, map);
					},
					getProperties: () => ({ ...props }),
					getKeys: () => Object.keys(props),
					deleteProperty: (k: string) => {
						propWrites.push({ method: 'deleteProperty', keys: [k] });
						delete props[k];
					}
				})
			}
		},
		true
	);
	return { ctx, tabs, writes, gmail, mailed, logs, props, propWrites };
}

describe('Core.js Sheet log sort guard (pure functions)', () => {
	test('emailsSheetLogFingerprint builds compact 6-field hashed map with no raw values and skips blank/duplicate IDs', () => {
		const grid = [
			SHEET_LOG_HEADER,
			['S-1', 'Avery Alvarez', '10', '2026-12-11', 'Kit Runner', '100 Elm St NW', '2026-12-12'],
			['', 'Blake Brooks', '5', '2026-12-12', 'Lee Runner', '200 Oak Ave NE', ''],
			['dup-1', 'Casey Chen', '5', '2026-12-12', 'Lee Runner', '200 Oak Ave NE', ''],
			['dup-1', 'Devon Diaz', '8', '2026-12-13', 'Morgan Runner', '300 Pine Rd SE', '']
		];
		const fp = core.emailsSheetLogFingerprint(grid);
		expect(Object.keys(fp)).toEqual(['S-1']);
		expect(fp['S-1']).not.toContain('avery');
		expect(fp['S-1']).not.toContain('kit');
		expect(fp['S-1']).not.toContain('elm');
		expect(fp['S-1']).not.toContain('2026');
		expect(fp['S-1'].split('.')).toHaveLength(6);

		const normalized = [
			SHEET_LOG_HEADER,
			['S-1', ' avery  alvarez ', ' 10 ', '12/11/2026', '  kit   runner ', ' 100  elm st  nw ', '12/12/2026']
		];
		expect(core.emailsSheetLogFingerprint(normalized)).toEqual(fp);
		expect(core.EMAILS_SHEET_LOG_FP_PREFIX).toBe('emailsSheetLogFp:');
	});

	test('emailsCheckSheetLogSort detects single-column sorts on C, D, E, F, G, and Delivered on, and passes whole-row sorts and 2 swaps', () => {
		const rows = makeSheetLogs(5);
		rows[4].delivered = '2026-12-15';
		rows[3].delivered = '2026-12-14';
		rows[2].delivered = '2026-12-13';
		rows[1].delivered = '2026-12-12';
		rows[0].delivered = '2026-12-11';
		const fp1 = core.emailsSheetLogFingerprint(sheetLogGrid(rows));
		expect(core.emailsCheckSheetLogSort(null, fp1)).toMatchObject({ hold: false, firstRun: true });

		for (const mutate of [
			(r: FakeSheetLog, i: number, all: FakeSheetLog[]) => (i < 4 ? { ...r, circulator: all[3 - i].circulator } : r),
			(r: FakeSheetLog, i: number, all: FakeSheetLog[]) => (i < 4 ? { ...r, sheets: all[3 - i].sheets } : r),
			(r: FakeSheetLog, i: number, all: FakeSheetLog[]) => (i < 4 ? { ...r, plan: all[3 - i].plan } : r),
			(r: FakeSheetLog, i: number, all: FakeSheetLog[]) => (i < 4 ? { ...r, who: all[3 - i].who } : r),
			(r: FakeSheetLog, i: number, all: FakeSheetLog[]) => (i < 4 ? { ...r, to: all[3 - i].to } : r),
			(r: FakeSheetLog, i: number, all: FakeSheetLog[]) => (i < 4 ? { ...r, delivered: all[3 - i].delivered } : r)
		]) {
			const nextFp = core.emailsSheetLogFingerprint(sheetLogGrid(rows.map((r, i) => mutate(r, i, rows))));
			expect(core.emailsCheckSheetLogSort(fp1, nextFp)).toMatchObject({ hold: true, changed: 4, anchored: 5 });
		}

		// 2 swapped rows -> OK.
		const swapped2 = rows.map((r, i) => (i < 2 ? { ...r, to: rows[1 - i].to } : r));
		expect(core.emailsCheckSheetLogSort(fp1, core.emailsSheetLogFingerprint(sheetLogGrid(swapped2)))).toMatchObject({ hold: false, changed: 2 });

		// Whole-row sort -> OK.
		expect(core.emailsCheckSheetLogSort(fp1, core.emailsSheetLogFingerprint(sheetLogGrid([...rows].reverse())))).toMatchObject({ hold: false, changed: 0 });

		// Two-value Who delivers column: 8 moved holds; 7 moved and 3-row block swap stay unheld.
		const two8Base = makeSheetLogs(8).map((r, i) => ({ ...r, who: i < 4 ? 'Lee Runner' : 'Kit Runner' }));
		const two8Next = two8Base.map((r, i) => ({ ...r, who: i < 4 ? 'Kit Runner' : 'Lee Runner' }));
		expect(core.emailsCheckSheetLogSort(core.emailsSheetLogFingerprint(sheetLogGrid(two8Base)), core.emailsSheetLogFingerprint(sheetLogGrid(two8Next)))).toMatchObject({ hold: true, changed: 8 });

		const two7Base = makeSheetLogs(8).map((r, i) => ({ ...r, who: i < 3 ? 'Lee Runner' : i === 3 ? '' : 'Kit Runner' }));
		const two7Next = two7Base.map((r, i) => ({ ...r, who: i < 4 ? 'Kit Runner' : i < 7 ? 'Lee Runner' : '' }));
		expect(core.emailsCheckSheetLogSort(core.emailsSheetLogFingerprint(sheetLogGrid(two7Base)), core.emailsSheetLogFingerprint(sheetLogGrid(two7Next)))).toMatchObject({ hold: false });

		const blockBase = makeSheetLogs(8).map((r, i) => ({ ...r, who: i < 3 ? 'Kit Runner' : 'Lee Runner' }));
		const blockNext = blockBase.map((r, i) => ({ ...r, who: i < 3 ? 'Lee Runner' : i < 6 ? 'Kit Runner' : 'Lee Runner' }));
		expect(core.emailsCheckSheetLogSort(core.emailsSheetLogFingerprint(sheetLogGrid(blockBase)), core.emailsSheetLogFingerprint(sheetLogGrid(blockNext)))).toMatchObject({ hold: false });
	});
});

describe('Main.js Sheet log sort guard (end-to-end)', () => {
	test('G-only sort (Handoff location) holds and sends nothing, alerts once with exact words, and undo resumes', () => {
		const people = makePeople(6);
		const logs = makeSheetLogs(5);
		const shifts: FakeShift[] = [
			{ id: 'sh-001', date: '2026-12-12', start: '9am', location: 'Made-up Market', volunteer: people[0].name, status: 'Confirmed, sheets scheduled', sent: '', stackId: 'S-1' }
		];
		const h = makeHarness({
			people: peopleGrid(people),
			shifts: shiftsGrid(shifts),
			sheetLog: sheetLogGrid(logs),
			modes: { booked: 'Send' }
		});

		h.ctx.runEmails();
		expect(h.gmail).toHaveLength(1);
		expect(h.gmail[0].body).toContain('100 Elm St NW');
		const fpKeys = Object.keys(h.props).filter((k) => k.startsWith('emailsSheetLogFp:'));
		expect(fpKeys.length).toBeGreaterThan(0);
		const savedSnapshot = Object.fromEntries(fpKeys.map((k) => [k, h.props[k]]));

		// Add a newly due shift for S-2, then sort Handoff location (G) alone descending across first 4 rows.
		h.tabs.Shifts.values.push(['2026-12-12', '10am', '12pm', '10am-12pm', 'Made-up Market', '1 of 1', people[1].name, 'Confirmed, sheets scheduled', '', 'sh-002', 'S-2']);
		const sortedG = logs.map((r, i) => (i < 4 ? { ...r, to: logs[3 - i].to } : r));
		h.tabs['Sheet log'].values = sheetLogGrid(sortedG);

		const writesBefore = h.writes.length;
		h.ctx.runEmails();

		expect(h.gmail).toHaveLength(1);
		expect(h.writes).toHaveLength(writesBefore);
		for (const k of fpKeys) expect(h.props[k]).toBe(savedSnapshot[k]);

		expect(h.mailed).toHaveLength(1);
		expect(h.mailed[0].body).toContain(
			'Volunteer emails held: on Sheet log, this may be a one-column sort, or several values moved or pasted at once. If it was a sort, undo it with Edit then Undo, or open File, then Version history, and restore the version from before the sort. Sorting again does not fix it. Otherwise, ask Dom to release the hold. Nothing was sent.'
		);
		expect(h.mailed[0].body).toContain('this may be a one-column sort, or several values moved or pasted at once');
		expect(h.mailed[0].body).toContain('If it was a sort, undo it');
		expect(h.mailed[0].body).toContain('Otherwise, ask Dom to release the hold');
		for (const r of logs) {
			expect(h.mailed[0].body).not.toContain(r.circulator);
			expect(h.mailed[0].body).not.toContain(r.who);
			expect(h.mailed[0].body).not.toContain(r.to);
		}
		expect(h.mailed[0].body).not.toMatch(/[—–]/);
		expect(h.props.emailsSheetLogSortHoldMailedOn).toBe(TODAY);

		// Repeat same day -> no second alert.
		h.ctx.runEmails();
		expect(h.mailed).toHaveLength(1);

		// Undo resumes and sends to S-2's real location.
		h.tabs['Sheet log'].values = sheetLogGrid(logs);
		h.ctx.runEmails();
		expect(h.gmail).toHaveLength(2);
		expect(h.gmail[1].body).toContain('200 Oak Ave NE');
	});

	test('E-only sort (Drop-off/pickup scheduled) holds and moves nothing to Confirmed, and acceptSheetLogAsIs() unblocks', () => {
		const people = makePeople(6);
		const logs = makeSheetLogs(5);
		logs[0].plan = '2026-12-13';
		logs[1].plan = '';
		logs[2].plan = '2026-12-14';
		logs[3].plan = '2026-12-12';
		logs[4].plan = '2026-12-11';
		const shifts: FakeShift[] = [
			{ id: 'sh-001', date: '2026-12-12', start: '9am', location: 'Made-up Market', volunteer: people[0].name, status: 'Confirmed, sheets scheduled', sent: '', stackId: 'S-1' },
			{ id: 'sh-002', date: '2026-12-12', start: '10am', location: 'Made-up Market', volunteer: people[1].name, status: 'Tentative', sent: '', stackId: 'S-2' }
		];
		const h = makeHarness({
			people: peopleGrid(people),
			shifts: shiftsGrid(shifts),
			sheetLog: sheetLogGrid(logs),
			modes: { booked: 'Send' },
			props: { 'emailsSheetLogFp:99': 'stale-chunk' }
		});

		h.ctx.runEmails();
		expect(h.gmail).toHaveLength(2); // both booked, Tentative too (2026-12-23)
		expect(h.tabs.Shifts.values[2][7]).toBe('Tentative');
		expect(h.props['emailsSheetLogFp:99']).toBeUndefined();

		// Sort E (Drop-off/pickup scheduled) alone ascending blanks-last so S-2 gets a date.
		const sortedPlans = ['2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14', ''];
		const sortedE = logs.map((r, i) => ({ ...r, plan: sortedPlans[i] }));
		h.tabs['Sheet log'].values = sheetLogGrid(sortedE);

		// Confirm move returns 0, runEmails holds and moves nothing to Confirmed.
		expect(h.ctx.emailsApplyConfirmMoves_(h.ctx.SpreadsheetApp.getActiveSpreadsheet())).toBe(0);
		h.ctx.runEmails();
		expect(h.tabs.Shifts.values[2][7]).toBe('Tentative');
		expect(h.gmail).toHaveLength(2);
		expect(h.mailed).toHaveLength(1);
		expect(h.mailed[0].body).toContain('on Sheet log, this may be a one-column sort, or several values moved or pasted at once.');

		// acceptSheetLogAsIs updates baseline, logs count only, cleans stale chunks, and unblocks.
		const logStart = h.logs.length;
		h.props['emailsSheetLogFp:99'] = 'stale-chunk';
		h.ctx.acceptSheetLogAsIs();
		const acceptLogs = h.logs.slice(logStart).join('\n');
		expect(acceptLogs).toContain('5');
		for (const r of sortedE) {
			expect(acceptLogs).not.toContain(r.who);
			expect(acceptLogs).not.toContain(r.to);
		}
		expect(h.props['emailsSheetLogFp:99']).toBeUndefined();
		expect(core.emailsUnpackFingerprint(h.props, core.EMAILS_SHEET_LOG_FP_PREFIX)).toEqual(
			core.emailsSheetLogFingerprint(h.tabs['Sheet log'].values)
		);

		const mailsBefore = h.mailed.length;
		h.ctx.runEmails();
		expect(h.mailed).toHaveLength(mailsBefore);
		expect(h.tabs.Shifts.values[2][7]).toBe('Confirmed, sheets scheduled');
		expect(h.gmail).toHaveLength(2);
	});

	test('ordinary Sheet log edits do not hold and move/send normally', () => {
		const people = makePeople(6);
		const logs = makeSheetLogs(4);
		logs[0].plan = '';
		logs[1].plan = '';
		logs[2].plan = '';
		const shifts: FakeShift[] = [
			{ id: 'sh-001', date: '2026-12-12', start: '9am', location: 'Made-up Market', volunteer: people[0].name, status: 'Tentative', sent: '', stackId: 'S-1' },
			{ id: 'sh-002', date: '2026-12-12', start: '10am', location: 'Made-up Market', volunteer: people[1].name, status: 'Tentative', sent: '', stackId: 'S-2' },
			{ id: 'sh-003', date: '2026-12-12', start: '11am', location: 'Made-up Market', volunteer: people[2].name, status: 'Tentative', sent: '', stackId: 'S-3' }
		];
		const h = makeHarness({
			people: peopleGrid(people),
			shifts: shiftsGrid(shifts),
			sheetLog: sheetLogGrid(logs),
			modes: { booked: 'Send' }
		});
		h.ctx.runEmails();
		expect(h.gmail).toHaveLength(3); // You're booked goes at booking (2026-12-23), not again with the date

		// Organizer schedules dates on all 3 rows, sets Who delivers, marks row 4 delivered, and adds row 5.
		logs[0].plan = '2026-12-11';
		logs[1].plan = '2026-12-11';
		logs[2].plan = '2026-12-11';
		logs[0].who = 'Sam Runner';
		logs[3].delivered = '2026-12-10';
		logs.push({ id: 'S-5', circulator: 'Finley Flores', sheets: '6', plan: '2026-12-12', who: 'Kit Runner', to: '600 Pine St NW', delivered: '' });
		h.tabs['Sheet log'].values = sheetLogGrid(logs);

		h.ctx.runEmails();
		expect(h.mailed).toEqual([]);
		expect(h.gmail).toHaveLength(3);
	});

	test('missing Sheet log ID column alerts once, keeps sending, and resets when ID returns', () => {
		const people = makePeople(3);
		const logs = makeSheetLogs(3);
		const shifts: FakeShift[] = [
			{ id: 'sh-001', date: '2026-12-12', start: '9am', location: 'Made-up Market', volunteer: people[0].name, status: 'Confirmed with sheets', sent: '' }
		];
		const withoutId = sheetLogGrid(logs, { withoutId: true });
		const h = makeHarness({
			people: peopleGrid(people),
			shifts: shiftsGrid(shifts),
			sheetLog: withoutId,
			modes: { booked: 'Send' }
		});

		h.ctx.runEmails();
		expect(h.gmail).toHaveLength(1);
		expect(h.logs.some((l) => l.includes('Sheet log has no ID column; the Sheet log sort guard is off.'))).toBe(true);
		expect(h.mailed).toHaveLength(1);
		expect(h.mailed[0].body).toContain('Sheet log has no ID column');

		h.ctx.runEmails();
		expect(h.mailed).toHaveLength(1);

		h.tabs['Sheet log'].values = sheetLogGrid(logs);
		h.ctx.runEmails();
		expect(h.mailed).toHaveLength(1);

		h.tabs['Sheet log'].values = withoutId;
		h.ctx.runEmails();
		expect(h.mailed).toHaveLength(2);
	});
});
