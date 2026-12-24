/* eslint-disable @typescript-eslint/no-explicit-any */
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, test } from 'vitest';

/* Shifts one-column sort guard for the workbook email sender and Welcome script. Made-up rows only. */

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

type FakePerson = { id: string; name: string; email: string; status?: string; link?: string };
type FakeShift = {
	id: string;
	date: string;
	start: string;
	end?: string;
	time?: string;
	location: string;
	volunteer: string;
	status: string;
	sent?: string;
	stackId?: string;
};

const VOLS = ['Avery Alvarez', 'Blake Brooks', 'Casey Chen', 'Devon Diaz', 'Ellis Evans', 'Finley Flores'];
const PLACES = ['Made-up Market', 'Sample Library', 'Test Plaza', 'Fourth Place', 'Fifth Place', 'Sixth Place'];
const STATUSES = ['Confirmed with sheets', 'Tentative', 'Confirmed, sheets scheduled', 'Went', 'No-show', ''];

function makePeople(count = 6): FakePerson[] {
	return Array.from({ length: count }, (_, i) => ({
		id: `p-${String(i + 1).padStart(3, '0')}`,
		name: VOLS[i % VOLS.length],
		email: `person${i + 1}@example.org`,
		status: 'Welcome',
		link: `${LINK}-${i + 1}`
	}));
}

function makeShifts(count = 6): FakeShift[] {
	return Array.from({ length: count }, (_, i) => ({
		id: `sh-${String(i + 1).padStart(3, '0')}`,
		date: `2026-12-${12 + (i % 5)}`,
		start: `${9 + (i % 4)}am`,
		end: `${11 + (i % 4)}am`,
		time: `${9 + (i % 4)}am-${11 + (i % 4)}am`,
		location: PLACES[i % PLACES.length],
		volunteer: i === 5 ? '' : VOLS[i % VOLS.length],
		status: STATUSES[i % STATUSES.length],
		sent: ['Confirmation', 'Confirmation, Day-before', 'Day-before', 'Confirmation, Day-before, After-shift', 'After-shift', ''][i % 6],
		stackId: `S-${i + 1}`
	}));
}

function peopleGrid(people: FakePerson[]) {
	return [
		PEOPLE_HEADER,
		...people.map((p) => [p.name, p.status ?? 'Welcome', p.email, '202-555-0100', p.link ?? LINK, 'Welcome', p.id])
	];
}

function shiftsGrid(shifts: FakeShift[], opts: { withStart?: boolean; withoutSent?: boolean; withoutId?: boolean } = {}) {
	const header = SHIFTS_HEADER.filter(
		(h) => !(opts.withStart === false && (h === 'Start' || h === 'End')) && !(opts.withoutSent && h === 'Emails sent') && !(opts.withoutId && h === 'ID')
	);
	return [
		header,
		...shifts.map((s) =>
			header.map((h) => {
				if (h === 'Date') return s.date;
				if (h === 'Start') return s.start;
				if (h === 'End') return s.end ?? '';
				if (h === 'Time') return s.time ?? '';
				if (h === 'Location') return s.location;
				if (h === 'Spots') return '1 of 1';
				if (h === 'Volunteer') return s.volunteer;
				if (h === 'Status') return s.status;
				if (h === 'Emails sent') return s.sent ?? '';
				if (h === 'ID') return s.id;
				if (h === 'Stack ID') return s.stackId ?? '';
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

function makeHarness(o: { people?: unknown[][]; shifts: unknown[][]; sheetLog?: unknown[][]; modes?: Record<string, string>; props?: Record<string, string> }) {
	const tabs: Record<string, { values: unknown[][]; notes?: string[][] }> = {
		'Email templates': { values: templateGrid(o.modes ?? { booked: 'Send' }) },
		People: { values: (o.people ?? peopleGrid(makePeople())).map((r) => r.slice()) },
		Shifts: { values: o.shifts.map((r) => r.slice()) },
		Places: { values: [['Name', 'Address'], ['Made-up Market', '1 Made-up St NW']] },
		'Sheet log': {
			values: o.sheetLog ?? [['ID', 'Sheets', 'Drop-off/pickup scheduled', 'Who delivers', 'Handoff location', 'Delivered on']]
		}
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

describe('Core.js Shifts sort guard (pure functions)', () => {
	test('emailsShiftsFingerprint and welcomeShiftsFingerprint produce byte-identical 7-field hashed maps with no raw values, skipping blank and duplicate IDs', () => {
		const grid = [
			SHIFTS_HEADER,
			['2026-12-12', '10am', '12pm', '', 'Made-up Market', '1 of 1', 'Avery Alvarez', 'Confirmed with sheets', 'Confirmation', 'sh-001', 'S-1'],
			['2026-12-12', '10am', '12pm', '', 'Made-up Market', '1 of 1', 'Blake Brooks', 'Tentative', '', '', ''],
			['2026-12-12', '10am', '12pm', '', 'Made-up Market', '1 of 1', 'Casey Chen', 'Tentative', '', 'dup-1', ''],
			['2026-12-12', '10am', '12pm', '', 'Made-up Market', '1 of 1', 'Devon Diaz', 'Tentative', '', 'dup-1', '']
		];
		const fp = core.emailsShiftsFingerprint(grid);
		expect(Object.keys(fp)).toEqual(['sh-001']);
		expect(fp['sh-001']).not.toContain('avery');
		expect(fp['sh-001']).not.toContain('market');
		expect(fp['sh-001']).not.toContain('confirmed');
		expect(fp['sh-001']).not.toContain('S-1');
		expect(fp['sh-001'].split('.')).toHaveLength(7);

		// Normalization matches across whitespace/case/time formatting, and both scripts match on text dates.
		const normalized = [
			SHIFTS_HEADER,
			['12/12/2026', ' 10:00 AM ', '12pm', '', '  made-up   market ', '1 of 1', ' avery  alvarez ', ' confirmed  with sheets ', ' confirmation ', 'sh-001', ' S-1 ']
		];
		expect(core.emailsShiftsFingerprint(normalized)).toEqual(fp);
		expect(core.emailsShiftsFingerprint(normalized)).toEqual(core.welcomeShiftsFingerprint(normalized));
		const textDates = [
			SHIFTS_HEADER,
			['1/5/2026', '10am', '12pm', '', 'Made-up Market', '1 of 1', 'Avery Alvarez', 'Tentative', '', 'sh-002', ''],
			['2026-1-5', '10am', '12pm', '', 'Made-up Market', '1 of 1', 'Blake Brooks', 'Tentative', '', 'sh-003', '']
		];
		expect(core.emailsShiftsFingerprint(textDates)).toEqual(core.welcomeShiftsFingerprint(textDates));

		// Byte-identical to welcomeShiftsFingerprint and packed under emailsShiftsFp:.
		expect(core.EMAILS_SHIFTS_FP_PREFIX).toBe('emailsShiftsFp:');
		expect(core.WELCOME_SHIFTS_FP_PREFIX).toBe('emailsShiftsFp:');
		expect(core.emailsPackFingerprint(fp, undefined, core.EMAILS_SHIFTS_FP_PREFIX)).toEqual(
			core.welcomePackFingerprint(core.welcomeShiftsFingerprint(grid), undefined, core.WELCOME_SHIFTS_FP_PREFIX)
		);

		// Absent optional columns (Start, Emails sent) match identically between both scripts.
		const noStartOrSent = grid.map((r) => r.filter((_, i) => i !== 1 && i !== 2 && i !== 8));
		expect(core.emailsShiftsFingerprint(noStartOrSent)).toEqual(core.welcomeShiftsFingerprint(noStartOrSent));
	});

	test('emailsCheckShiftsSort and welcomeCheckShiftsSort detect single-column sorts across all 7 fields and pass whole-row sorts, 2 swaps, and pipeline moves', () => {
		const shifts = makeShifts(6);
		const fp1 = core.emailsShiftsFingerprint(shiftsGrid(shifts));

		expect(core.emailsCheckShiftsSort(null, fp1)).toMatchObject({ hold: false, firstRun: true });
		expect(core.welcomeCheckShiftsSort(null, fp1)).toMatchObject({ hold: false, firstRun: true });

		const statusDesc = ['Went', 'Tentative', 'No-show', 'Confirmed, sheets scheduled', 'Confirmed with sheets'];
		const sentDesc = ['Day-before', 'Confirmation, Day-before, After-shift', 'Confirmation, Day-before', 'Confirmation'];
		const locAsc = ['Fourth Place', 'Made-up Market', 'Sample Library', 'Test Plaza'];
		for (const mutate of [
			(s: FakeShift, i: number, all: FakeShift[]) => (i < 4 ? { ...s, volunteer: all[3 - i].volunteer } : s),
			(s: FakeShift, i: number, all: FakeShift[]) => (i < 4 ? { ...s, date: all[3 - i].date } : s),
			(s: FakeShift, i: number, all: FakeShift[]) => (i < 4 ? { ...s, start: all[(i + 3) % 4].start } : s),
			(s: FakeShift, i: number) => (i < 4 ? { ...s, location: locAsc[i] } : s),
			(s: FakeShift, i: number) => (i < 5 ? { ...s, status: statusDesc[i] } : s),
			(s: FakeShift, i: number) => (i < 4 ? { ...s, sent: sentDesc[i] } : s),
			(s: FakeShift, i: number, all: FakeShift[]) => (i < 4 ? { ...s, stackId: all[3 - i].stackId } : s)
		]) {
			const nextFp = core.emailsShiftsFingerprint(shiftsGrid(shifts.map((s, i) => mutate(s, i, shifts))));
			expect(core.emailsCheckShiftsSort(fp1, nextFp)).toMatchObject({ hold: true, changed: 4, anchored: 6 });
			expect(core.welcomeCheckShiftsSort(fp1, nextFp)).toMatchObject({ hold: true, changed: 4, anchored: 6 });
		}

		// Time alone when Start is absent -> HOLD.
		const fpTime1 = core.emailsShiftsFingerprint(shiftsGrid(shifts, { withStart: false }));
		const timeSorted = shifts.map((s, i) => (i < 4 ? { ...s, time: shifts[3 - i].time } : s));
		expect(core.emailsCheckShiftsSort(fpTime1, core.emailsShiftsFingerprint(shiftsGrid(timeSorted, { withStart: false })))).toMatchObject({ hold: true, changed: 4 });

		// 2 swapped rows -> OK.
		const swapped2 = shifts.map((s, i) => (i < 2 ? { ...s, volunteer: shifts[(i + 1) % 2].volunteer } : s));
		expect(core.emailsCheckShiftsSort(fp1, core.emailsShiftsFingerprint(shiftsGrid(swapped2)))).toMatchObject({ hold: false, changed: 2 });

		// Whole-row sort -> OK.
		expect(core.emailsCheckShiftsSort(fp1, core.emailsShiftsFingerprint(shiftsGrid([...shifts].reverse())))).toMatchObject({ hold: false, changed: 0 });

		// Status pipeline updates (3 Tentative -> Confirmed, sheets scheduled, 3 Confirmed, sheets scheduled -> Went) -> OK.
		const pipeBase = makeShifts(6).map((s, i) => ({ ...s, status: i < 3 ? 'Tentative' : 'Confirmed, sheets scheduled' }));
		const pipeNext = pipeBase.map((s, i) => ({ ...s, status: i < 3 ? 'Confirmed, sheets scheduled' : 'Went' }));
		expect(core.emailsCheckShiftsSort(core.emailsShiftsFingerprint(shiftsGrid(pipeBase)), core.emailsShiftsFingerprint(shiftsGrid(pipeNext)))).toMatchObject({ hold: false });

		// Two-value Location column: 8 moved holds; 7 moved and 3-row block swap stay unheld in both scripts.
		const two8Base = makeShifts(8).map((s, i) => ({ ...s, location: i < 4 ? 'Sample Library' : 'Made-up Market' }));
		const two8Next = two8Base.map((s, i) => ({ ...s, location: i < 4 ? 'Made-up Market' : 'Sample Library' }));
		const fpTwo8Base = core.emailsShiftsFingerprint(shiftsGrid(two8Base));
		const fpTwo8Next = core.emailsShiftsFingerprint(shiftsGrid(two8Next));
		expect(core.emailsCheckShiftsSort(fpTwo8Base, fpTwo8Next)).toMatchObject({ hold: true, changed: 8 });
		expect(core.welcomeCheckShiftsSort(fpTwo8Base, fpTwo8Next)).toMatchObject({ hold: true, changed: 8 });

		const two7Base = makeShifts(8).map((s, i) => ({ ...s, location: i < 3 ? 'Sample Library' : i === 3 ? '' : 'Made-up Market' }));
		const two7Next = two7Base.map((s, i) => ({ ...s, location: i < 4 ? 'Made-up Market' : i < 7 ? 'Sample Library' : '' }));
		const fpTwo7Base = core.emailsShiftsFingerprint(shiftsGrid(two7Base));
		const fpTwo7Next = core.emailsShiftsFingerprint(shiftsGrid(two7Next));
		expect(core.emailsCheckShiftsSort(fpTwo7Base, fpTwo7Next)).toMatchObject({ hold: false });
		expect(core.welcomeCheckShiftsSort(fpTwo7Base, fpTwo7Next)).toMatchObject({ hold: false });

		const blockBase = makeShifts(8).map((s, i) => ({ ...s, location: i < 3 ? 'Made-up Market' : 'Sample Library' }));
		const blockNext = blockBase.map((s, i) => ({ ...s, location: i < 3 ? 'Sample Library' : i < 6 ? 'Made-up Market' : 'Sample Library' }));
		const fpBlockBase = core.emailsShiftsFingerprint(shiftsGrid(blockBase));
		const fpBlockNext = core.emailsShiftsFingerprint(shiftsGrid(blockNext));
		expect(core.emailsCheckShiftsSort(fpBlockBase, fpBlockNext)).toMatchObject({ hold: false });
		expect(core.welcomeCheckShiftsSort(fpBlockBase, fpBlockNext)).toMatchObject({ hold: false });
	});
});

describe('Main.js Shifts sort guard (end-to-end)', () => {
	test('one-column sort on Shifts holds confirmation moves and emails, uses its own alert key, and undo resumes', () => {
		const people = makePeople(6);
		const shifts = makeShifts(6);
		shifts[0].sent = '';
		shifts[1].status = 'Tentative';
		shifts[1].stackId = 'S-1';
		shifts[1].sent = '';
		shifts[2].sent = 'Confirmation';
		const h = makeHarness({
			people: peopleGrid(people),
			shifts: shiftsGrid(shifts),
			sheetLog: [['ID', 'Sheets', 'Drop-off/pickup scheduled', 'Who delivers', 'Handoff location', 'Delivered on'], ['S-1', '10', '2026-12-11', 'Kit Runner', 'Gate', '']],
			modes: { booked: 'Send' }
		});

		h.ctx.runEmails();
		expect(h.gmail).toHaveLength(2); // row 2 (Confirmed with sheets) + row 3 (moved from Tentative to Confirmed, sheets scheduled)
		const fpKeys = Object.keys(h.props).filter((k) => k.startsWith('emailsShiftsFp:'));
		expect(fpKeys.length).toBeGreaterThan(0);
		const savedSnapshot = Object.fromEntries(fpKeys.map((k) => [k, h.props[k]]));

		// Add a newly due shift and a new Tentative stack shift, then sort Volunteer descending across first 4 rows.
		const updatedShifts = makeShifts(6);
		updatedShifts[0].sent = 'Confirmation';
		updatedShifts[1].sent = 'Confirmation';
		updatedShifts[2].sent = 'Confirmation';
		updatedShifts[3].status = 'Confirmed with sheets';
		updatedShifts[3].sent = '';
		updatedShifts[4].status = 'Tentative';
		updatedShifts[4].stackId = 'S-1';
		updatedShifts[4].sent = '';
		const sorted = updatedShifts.map((s, i) => (i < 4 ? { ...s, volunteer: updatedShifts[3 - i].volunteer } : s));
		h.tabs.Shifts.values = shiftsGrid(sorted);

		const writesBefore = h.writes.length;
		h.ctx.runEmails();

		// Nothing sent, no confirmation move written, no Emails sent written, stored Shifts fingerprint untouched.
		expect(h.gmail).toHaveLength(2);
		expect(h.writes).toHaveLength(writesBefore);
		for (const k of fpKeys) expect(h.props[k]).toBe(savedSnapshot[k]);

		// Uses its own daily alert key and exact wording, with no cell values.
		expect(h.mailed).toHaveLength(1);
		expect(h.mailed[0].body).toContain(
			'Volunteer emails held: on Shifts, this may be a one-column sort, or several values moved or pasted at once. If it was a sort, undo it with Edit then Undo, or open File, then Version history, and restore the version from before the sort. Sorting again does not fix it. Otherwise, ask Dom to release the hold. Nothing was sent.'
		);
		expect(h.mailed[0].body).toContain('this may be a one-column sort, or several values moved or pasted at once');
		expect(h.mailed[0].body).toContain('If it was a sort, undo it');
		expect(h.mailed[0].body).toContain('Otherwise, ask Dom to release the hold');
		for (const p of people) {
			expect(h.mailed[0].body).not.toContain(p.name);
			expect(h.mailed[0].body).not.toContain(p.email);
		}
		for (const s of shifts) {
			expect(h.mailed[0].body).not.toContain(s.location);
			expect(h.mailed[0].body).not.toContain(s.id);
		}
		expect(h.mailed[0].body).not.toMatch(/[—–]/);
		expect(h.props.emailsShiftsSortHoldMailedOn).toBe(TODAY);

		// A second run on the same day does not re-send the alert; a People sort alert still fires separately if triggered.
		h.ctx.runEmails();
		expect(h.mailed).toHaveLength(1);

		// Undo restores normal operation.
		h.tabs.Shifts.values = shiftsGrid(updatedShifts);
		h.ctx.runEmails();
		expect(h.gmail.length).toBeGreaterThan(2);
	});

	test('Welcome script does not check or hold on Shifts; runEmails holds and acceptShiftsAsIs() unblocks runEmails', () => {
		const people = makePeople(6);
		people[5].status = 'Onboard Call Done, Send Welcome';
		const pHeader = ['Name', 'Status', 'Email', 'Phone', 'Web app link', 'Email Status', 'ID'];
		const pGrid = [
			pHeader,
			...people.map((p, i) => [p.name, i === 5 ? 'Onboard Call Done, Send Welcome' : 'Filled Out Onboard Form', p.email, '202-555-0100', p.link, i === 5 ? '' : 'Welcome Sent', p.id])
		];
		const shifts = makeShifts(6);
		const h = makeHarness({
			people: pGrid,
			shifts: shiftsGrid(shifts),
			modes: { booked: 'Off', welcome: 'Send' },
			props: { 'emailsShiftsFp:99': 'stale-chunk' }
		});

		// welcomeRun_ alone does not check or store Shifts fingerprint.
		h.ctx.welcomeRun_();
		expect(h.gmail).toHaveLength(1); // Welcome email for row 7 sent.
		expect(h.props['emailsShiftsFp:0']).toBeUndefined();
		expect(h.props['emailsShiftsFp:99']).toBe('stale-chunk');

		h.ctx.runEmails();
		expect(h.props['emailsShiftsFp:99']).toBeUndefined();

		// Sort Volunteer descending across first 4 rows on Shifts -> runEmails holds, runWelcome still sends Welcome email.
		const sorted = shifts.map((s, i) => (i < 4 ? { ...s, volunteer: shifts[3 - i].volunteer } : s));
		h.tabs.Shifts.values = shiftsGrid(sorted);

		h.ctx.runEmails();
		expect(h.mailed).toHaveLength(1);
		expect(h.mailed[0].body).toContain('Volunteer emails held: on Shifts, this may be a one-column sort, or several values moved or pasted at once.');

		// Reset People row 7 to due again: runWelcome still sends Welcome despite Shifts sort (piggybacked emails still holds).
		h.tabs.People.values[6][5] = '';
		h.ctx.runWelcome();
		expect(h.gmail).toHaveLength(2);
		expect(h.mailed).toHaveLength(1);
		expect(h.props.welcomeShiftsSortHoldMailedOn).toBeUndefined();

		// acceptShiftsAsIs() updates baseline, cleans stale chunks, logs count only, and unblocks runEmails.
		const logStart = h.logs.length;
		h.props['emailsShiftsFp:99'] = 'stale-chunk';
		h.ctx.acceptShiftsAsIs();
		const acceptLogs = h.logs.slice(logStart).join('\n');
		expect(acceptLogs).toContain('6');
		for (const s of sorted) {
			expect(acceptLogs).not.toContain(s.volunteer || 'MISSING');
			expect(acceptLogs).not.toContain(s.location);
		}
		expect(h.props['emailsShiftsFp:99']).toBeUndefined();
		expect(core.emailsUnpackFingerprint(h.props, core.EMAILS_SHIFTS_FP_PREFIX)).toEqual(core.emailsShiftsFingerprint(h.tabs.Shifts.values));

		const mailsBefore = h.mailed.length;
		h.ctx.runEmails();
		expect(h.mailed).toHaveLength(mailsBefore);
	});

	test('missing Shifts ID column logs a fixed message, alerts once per script, keeps sending, and resets when ID returns', () => {
		const people = makePeople(3);
		const shifts = makeShifts(3);
		shifts[0].status = 'Confirmed with sheets';
		shifts[0].sent = '';
		shifts[2].sent = 'Confirmation';
		const withoutId = shiftsGrid(shifts, { withoutId: true });
		const h = makeHarness({
			people: peopleGrid(people),
			shifts: withoutId,
			modes: { booked: 'Send' }
		});

		h.ctx.runEmails();
		expect(h.gmail).toHaveLength(1);
		expect(h.logs.some((l) => l.includes('Shifts has no ID column; the Shifts sort guard is off.'))).toBe(true);
		expect(h.mailed).toHaveLength(1);
		expect(h.mailed[0].body).toContain('Shifts has no ID column');

		h.ctx.runEmails();
		expect(h.mailed).toHaveLength(1);

		// Restore ID -> clears alert flag; removing again alerts once again.
		h.tabs.Shifts.values = shiftsGrid(shifts);
		h.ctx.runEmails();
		expect(h.mailed).toHaveLength(1);

		h.tabs.Shifts.values = withoutId;
		h.ctx.runEmails();
		expect(h.mailed).toHaveLength(2);
	});

	test('script confirm moves plus Status pipeline steps do not trigger a hold', () => {
		const people = makePeople(6);
		const shifts: FakeShift[] = [
			{ id: 'sh-001', date: '2026-12-12', start: '9am', end: '11am', location: 'Made-up Market', volunteer: people[0].name, status: 'Tentative', sent: '', stackId: 'S-1' },
			{ id: 'sh-002', date: '2026-12-12', start: '10am', end: '12pm', location: 'Made-up Market', volunteer: people[1].name, status: 'Tentative', sent: '', stackId: 'S-2' },
			{ id: 'sh-003', date: '2026-12-12', start: '11am', end: '1pm', location: 'Made-up Market', volunteer: people[2].name, status: 'Tentative', sent: '', stackId: 'S-3' },
			{ id: 'sh-004', date: '2026-12-12', start: '12pm', end: '2pm', location: 'Made-up Market', volunteer: people[3].name, status: 'Confirmed, sheets scheduled', sent: 'Confirmation', stackId: '' },
			{ id: 'sh-005', date: '2026-12-12', start: '1pm', end: '3pm', location: 'Made-up Market', volunteer: people[4].name, status: 'Confirmed with sheets', sent: 'Confirmation', stackId: '' }
		];
		const h = makeHarness({
			people: peopleGrid(people),
			shifts: shiftsGrid(shifts),
			sheetLog: [['ID', 'Sheets', 'Drop-off/pickup scheduled', 'Who delivers', 'Handoff location', 'Delivered on']],
			modes: { booked: 'Send' }
		});
		// First run establishes baseline while rows 2-4 are Tentative (no Sheet log scheduled date yet).
		h.ctx.runEmails();
		expect(h.gmail).toHaveLength(3); // You're booked goes at booking, Tentative too (2026-12-23)

		// Schedule all 3 stacks and advance row 5 to Confirmed with sheets and row 6 to Went in one window.
		h.tabs['Sheet log'].values.push(
			['S-1', '10', '2026-12-11', 'Kit Runner', 'Gate', ''],
			['S-2', '10', '2026-12-11', 'Kit Runner', 'Gate', ''],
			['S-3', '10', '2026-12-11', 'Kit Runner', 'Gate', '']
		);
		for (const s of shifts.slice(0, 3)) s.sent = 'Confirmation';
		shifts[3].status = 'Confirmed with sheets';
		shifts[4].status = 'Went';
		h.tabs.Shifts.values = shiftsGrid(shifts);

		h.ctx.runEmails();
		expect(h.mailed).toEqual([]);
		expect(h.gmail).toHaveLength(3);
	});

	test('stored Shifts fingerprint reflects the run\'s own writes (confirm moves, stale-chip clears, and sent chips), and a repeat run with no edits does not hold or rewrite properties', () => {
		const people = makePeople(6);
		const samHash = core.emailsShortHash_('avery alvarez');
		const shifts: FakeShift[] = [
			{ id: 'sh-001', date: '2026-12-12', start: '9am', end: '11am', location: 'Made-up Market', volunteer: people[0].name, status: 'Tentative', sent: '', stackId: 'S-1' },
			{ id: 'sh-002', date: '2026-12-12', start: '10am', end: '12pm', location: 'Made-up Market', volunteer: people[1].name, status: 'Tentative', sent: '', stackId: 'S-2' },
			{ id: 'sh-003', date: '2026-12-12', start: '11am', end: '1pm', location: 'Made-up Market', volunteer: people[2].name, status: 'Confirmed with sheets', sent: '', stackId: '' },
			{ id: 'sh-004', date: '2026-12-12', start: '12pm', end: '2pm', location: 'Made-up Market', volunteer: people[3].name, status: 'Confirmed with sheets', sent: 'Confirmation', stackId: '' }
		];
		const h = makeHarness({
			people: peopleGrid(people),
			shifts: shiftsGrid(shifts),
			sheetLog: [
				['ID', 'Sheets', 'Drop-off/pickup scheduled', 'Who delivers', 'Handoff location', 'Delivered on'],
				['S-1', '10', '2026-12-11', 'Kit Runner', 'Gate', ''],
				['S-2', '10', '2026-12-11', 'Kit Runner', 'Gate', '']
			],
			modes: { booked: 'Send' }
		});
		h.tabs.Shifts.notes = h.tabs.Shifts.values.map((r) => r.map(() => ''));
		h.tabs.Shifts.notes[4][8] = `Confirmation sent 2026-12-09 09:00 [id:p-001 v:${samHash}]`;

		h.ctx.runEmails();
		expect(h.mailed).toEqual([]);
		expect(h.gmail).toHaveLength(4);
		expect(core.emailsUnpackFingerprint(h.props, core.EMAILS_SHIFTS_FP_PREFIX)).toEqual(
			core.emailsShiftsFingerprint({
				values: h.tabs.Shifts.values,
				display: h.tabs.Shifts.values.map((r) => r.map((c) => (c == null ? '' : String(c))))
			})
		);

		const propWritesBefore = h.propWrites.length;
		const gmailBefore = h.gmail.length;
		h.ctx.runEmails();
		expect(h.mailed).toEqual([]);
		expect(h.gmail).toHaveLength(gmailBefore);
		expect(h.propWrites.slice(propWritesBefore)).toEqual([]);
	});

	test('one-column Volunteer sort landing between first read and end of run still holds on the next run', () => {
		const people = makePeople(6);
		const shifts: FakeShift[] = [
			{ id: 'sh-001', date: '2026-12-12', start: '9am', end: '11am', location: 'Made-up Market', volunteer: people[0].name, status: 'Confirmed with sheets', sent: '' },
			{ id: 'sh-002', date: '2026-12-12', start: '10am', end: '12pm', location: 'Made-up Market', volunteer: people[1].name, status: 'Confirmed with sheets', sent: 'Confirmation' },
			{ id: 'sh-003', date: '2026-12-12', start: '11am', end: '1pm', location: 'Made-up Market', volunteer: people[2].name, status: 'Confirmed with sheets', sent: 'Confirmation' },
			{ id: 'sh-004', date: '2026-12-12', start: '12pm', end: '2pm', location: 'Made-up Market', volunteer: people[3].name, status: 'Confirmed with sheets', sent: 'Confirmation' }
		];
		const h = makeHarness({
			people: peopleGrid(people),
			shifts: shiftsGrid(shifts),
			modes: { booked: 'Send' }
		});

		// Simulate an organizer sorting Shifts.Volunteer alone while runEmails() is sending.
		const origSend = h.ctx.GmailApp.sendEmail;
		let sortedDuringRun = false;
		const volCol = SHIFTS_HEADER.indexOf('Volunteer');
		h.ctx.GmailApp.sendEmail = (to: string, subject: string, body: string) => {
			origSend(to, subject, body);
			if (!sortedDuringRun) {
				sortedDuringRun = true;
				const reversed = shifts.slice(0, 4).map((s) => s.volunteer).reverse();
				for (let i = 0; i < 4; i++) {
					h.tabs.Shifts.values[i + 1][volCol] = reversed[i];
				}
			}
		};

		h.ctx.runEmails();
		expect(sortedDuringRun).toBe(true);
		expect(h.gmail).toHaveLength(1);

		// Add another due shift and run again: the concurrent sort MUST hold on the next run!
		h.tabs.Shifts.values.push(['2026-12-12', '1pm', '3pm', '1pm-3pm', 'Made-up Market', '1 of 1', people[4].name, 'Confirmed with sheets', '', 'sh-005', '']);
		const writesBefore = h.writes.length;
		h.ctx.runEmails();

		expect(h.gmail).toHaveLength(1);
		expect(h.writes).toHaveLength(writesBefore);
		expect(h.mailed).toHaveLength(1);
		expect(h.mailed[0].body).toContain('Volunteer emails held: on Shifts, this may be a one-column sort, or several values moved or pasted at once.');
	});
});
