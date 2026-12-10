/* eslint-disable @typescript-eslint/no-explicit-any */
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, test } from 'vitest';
import { checkTemplate, renderTemplate, type FillIn, type TemplateKey } from '../../src/lib/schedule/templates';
import { dateWords, shortDateWords, timeWords, weekdayWords } from '../../src/lib/schedule/dates';

/* The workbook email sender, run in Node. Every row here is made up. */

const WELCOME_CORE = readFileSync('apps-script/welcome/Core.js', 'utf8');
const WELCOME_MAIN = readFileSync('apps-script/welcome/Main.js', 'utf8');
const CORE = readFileSync('apps-script/emails/Core.js', 'utf8');
const MAIN = readFileSync('apps-script/emails/Main.js', 'utf8');

function load(extra: Record<string, unknown> = {}, withMain = false): any {
	const ctx = vm.createContext({ console: { log: () => {} }, ...extra });
	vm.runInContext(WELCOME_CORE, ctx, { filename: 'WelcomeCore.js' });
	vm.runInContext(CORE, ctx, { filename: 'EmailsCore.js' });
	if (withMain) vm.runInContext(MAIN, ctx, { filename: 'EmailsMain.js' });
	return ctx;
}

const core = load();

const LINK = 'https://example.com/v/made-up-token';
const TODAY = '2026-12-10';

const SHIFTS_HEADER = ['Date', 'Start', 'End', 'Time', 'Location', 'Spots', 'Volunteer', 'Status', 'Emails sent', 'ID', 'Stack ID'];
const PEOPLE_HEADER = ['Name', 'Status', 'Email', 'Web app link', 'Email Status'];
/** 1-based columns of SHIFTS_HEADER. */
const STATUS_COL = 8;
const SENT_COL = 9;

const SCHEDULED = 'Confirmed, sheets scheduled';
const WITH_SHEETS = 'Confirmed with sheets';

const shiftRow = (date: string, start: string, end: string, place: string, volunteer: string, status: string, stack = '', sent = '') => [
	date, start, end, '', place, '1 of 1', volunteer, status, sent, '', stack
];

function shift(o: Partial<{ row: number; date: string; start: string; end: string; location: string; volunteer: string; status: string; stackId: string; sent: string[] | null }> = {}) {
	return { row: 2, date: '2026-12-12', start: '10:00', end: '12:00', location: 'Made-up Market', volunteer: 'Sam Rivera', status: 'tentative', stackId: '', sent: [], ...o };
}

const now = (date: string, hhmm: string) => {
	const [h, m] = hhmm.split(':').map(Number);
	return { date, minutes: h * 60 + m };
};

/** Email templates rows: the app's default-like words, with a [bracketed] note in each. */
function templateGrid(modes: Record<string, string> = {}, over: Record<string, string> = {}) {
	const rows: Record<string, string> = {
		'booked subject': "You're booked: {place}, {date}",
		'booked email': "Hi {first name}. You're booked.\n\n{shift}\n\n[Lea: the before-your-shift list goes here]\n\nYour shifts, any time: {your link}",
		'reminder subject': 'See you tomorrow at {place}',
		'reminder email': 'Hi {first name}. See you tomorrow.\n\n{shift}\n\n{sheets line}\n\n{with line}\n\nPlans changed? Tap here: {your link}',
		'report subject': 'How did it go at {place}?',
		'report email': 'Hi {first name}. Thank you for going to {place} {when}.\n\nHow did it go? {report link}',
		'link subject': 'Your shifts, in one place',
		'link email': 'Hi {first name}. Your page: {your link}\n[Lea: a line about keeping it private]',
		'lost-link subject': 'Your scheduling link',
		'lost-link email': 'Hi {first name}. Here is your link again: {your link}\n[Lea: a line about keeping it private]',
		'welcome subject': 'Welcome, {first name}',
		'welcome email': 'Hi. {your link}',
		'welcome mode': 'Off',
		'send as': 'organizer@example.com',
		...Object.fromEntries(Object.entries(modes).map(([k, v]) => [`${k} mode`, v])),
		...over
	};
	return [['', 'Email templates', ''], ...Object.entries(rows).map(([k, v]) => [k, '', v])];
}

const ALL_DRAFT = { booked: 'Draft', reminder: 'Draft', report: 'Draft', link: 'Draft' };

const peopleGrid = () => [
	PEOPLE_HEADER,
	['Sam Rivera', 'Onboarding call done', 'sam@example.com', LINK, 'Welcome'],
	['Alex Kim', 'Onboarding call done', 'alex@example.com', `${LINK}-2`, ''],
	['Jo Park', 'Onboarding call done', '', `${LINK}-3`, ''],
	['Lee Chen', 'Onboarding call done', 'lee@example.com', '', ''],
	['Max Ortiz', 'Onboarding call done', 'max@example.com', `${LINK}-5`, '']
];

function plan(o: { shifts: unknown[][]; now: { date: string; minutes: number }; modes?: Record<string, string>; over?: Record<string, string>; baseline?: boolean; sendAsOk?: boolean; people?: unknown[][]; stacks?: unknown; header?: string[] }) {
	const grid = [o.header ?? SHIFTS_HEADER, ...o.shifts];
	return core.emailsPlan({
		templates: core.emailsReadTemplates(templateGrid(o.modes ?? ALL_DRAFT, o.over)),
		shifts: core.emailsReadShifts({ values: grid, display: grid.map((r) => r.map(String)) }),
		people: core.emailsReadPeople(o.people ?? peopleGrid()),
		addresses: { 'made-up market': '1 Made-up St NW' },
		stacks: o.stacks ?? {},
		now: o.now,
		sendAsOk: o.sendAsOk ?? true,
		baseline: o.baseline ?? false
	});
}

describe('words match the app', () => {
	test.each(['2026-12-04', '2026-01-01', '2027-02-28', '2026-03-08'])('%s', (iso) => {
		expect(core.emailsDateWords(iso)).toBe(dateWords(iso));
		expect(core.emailsShortDateWords(iso)).toBe(shortDateWords(iso));
		expect(core.emailsWeekdayWords(iso)).toBe(weekdayWords(iso));
	});
	test.each([
		['10:00', '12:00'],
		['16:00', '18:00'],
		['09:00', '13:00'],
		['09:45', ''],
		['12:00', '14:30'],
		['00:00', '01:00']
	])('%s to %s', (a, b) => {
		expect(core.emailsTimeWords(a, b)).toBe(timeWords(a, b));
	});
});

describe('emailsClock and emailsTimeRange', () => {
	test.each([
		['9am', '09:00'],
		['9:30 pm', '21:30'],
		['noon', '12:00'],
		['14:00', '14:00'],
		['2:00:00 PM', '14:00'],
		['10', '10:00'],
		['4', '16:00'],
		['', null],
		['soon', null],
		['13pm', null]
	])('%s is %s', (cell, clock) => {
		expect(core.emailsClock(cell)).toBe(clock);
	});
	test.each([
		['10am–12pm', { start: '10:00', end: '12:00' }],
		['4-6pm', { start: '16:00', end: '18:00' }],
		['11-1pm', { start: '11:00', end: '13:00' }],
		['2pm', { start: '14:00', end: '' }],
		['later', null]
	])('%s', (cell, range) => {
		expect(core.emailsTimeRange(cell)).toEqual(range);
	});
});

describe('the template rows', () => {
	test('each email has its own mode row, and a missing or unknown mode is Off', () => {
		const t = core.emailsReadTemplates(templateGrid({ booked: 'Send', report: 'sending' }));
		expect(t.emails.booked.mode).toBe('send');
		expect(t.emails.report.mode).toBe('off');
		expect(t.emails.reminder.mode).toBe('off');
		expect(t.emails.link.mode).toBe('off');
		expect(t.sendAs).toBe('organizer@example.com');
	});

	test('the reminder time is 5 pm when blank, read when typed, and flagged when not a time', () => {
		expect(core.emailsReadTemplates(templateGrid()).reminderMinutes).toBe(17 * 60);
		expect(core.emailsReadTemplates(templateGrid({}, { 'reminder time': '6:30 pm' })).reminderMinutes).toBe(18 * 60 + 30);
		const bad = core.emailsReadTemplates(templateGrid({}, { 'reminder time': 'evening' }));
		expect(bad.reminderTimeBad).toBe(true);
	});

	test('the report time is 9 am when blank, read when typed, and flagged when not a time', () => {
		expect(core.emailsReadTemplates(templateGrid()).reportMinutes).toBe(9 * 60);
		expect(core.emailsReadTemplates(templateGrid({}, { 'report time': '10:30 am' })).reportMinutes).toBe(10 * 60 + 30);
		expect(core.emailsReadTemplates(templateGrid({}, { 'report time': 'morning' })).reportTimeBad).toBe(true);
	});

	const cases: [TemplateKey, string, string][] = [
		['booked', 'Booked: {place}', 'Hi {first name}. {shift}'],
		['booked', 'Booked {shift}', 'Hi'],
		['booked', 'Booked', 'Hi {frist name}'],
		['booked', 'Booked', 'Hi {when}'],
		['booked', 'Booked', 'Hi } there'],
		['reminder', 'Tomorrow', 'Hi {first name} {yes or no link}'],
		['reminder', 'Tomorrow', 'Hi {first name} {report link}'],
		['report', '', 'Hi'],
		['report', 'How', 'Hi {report link}'],
		['link', 'Link', 'Hi {your link}\n[a note]'],
		['lost-link', 'Link', 'Hi {first name} {your link}'],
		['lost-link', 'Link', 'Hi {first name}'],
		['lost-link', 'Link {shift}', 'Hi {your link}'],
		['booked', 'Booked', 'On {long date}']
	];
	test.each(cases)('%s check matches the app: %s / %s', (key, subject, body) => {
		const app = checkTemplate(key, { subject, body });
		const ours = core.emailsCheckTemplate(key, { subject, body, found: true, mode: 'draft' });
		if (app.tone === 'red') expect(ours?.kind).toBe(app.kind);
		else expect(ours).toBeNull();
	});

	test('a missing row is a problem', () => {
		const t = core.emailsReadTemplates([['booked subject', '', 'Hi']]);
		expect(core.emailsCheckTemplate('booked', t.emails.booked).kind).toBe('missing');
	});

	test('rendering matches the app, [bracketed] lines left out, a line with no value dropped', () => {
		const subject = 'Tomorrow at {start time}: {place}';
		const body = 'Hi {first name}.\n\n[Lea: a note]\n\n{shift}\n\n{with line}\n\n{sheets line}\n\nPlans changed? {your link}';
		const values: Partial<Record<FillIn, string | null>> = {
			'first name': 'Sam',
			'start time': '10 am',
			place: 'Made-up Market',
			shift: 'Saturday, December 12\n10 am to noon\nMade-up Market',
			'with line': null,
			'sheets line': 'Kit drops off sheets.',
			'your link': LINK
		};
		const app = renderTemplate({ subject, body }, values)!;
		const ours = core.emailsRender(subject, body, values);
		expect(ours).toEqual({ subject: app.subject, body: app.body });
		expect(ours.body).not.toContain('Lea');
		expect(ours.body).not.toContain('[');
	});

	test('a link fill-in with no value holds the email back, as the app does', () => {
		expect(core.emailsRender('Hi', 'Page: {your link}', { 'your link': '' })).toBeNull();
		expect(renderTemplate({ subject: 'Hi', body: 'Page: {your link}' }, { 'your link': '' })).toBeNull();
		expect(core.emailsRender('Hi', 'No link here', { 'your link': '' })).toEqual({ subject: 'Hi', body: 'No link here' });
	});
});

describe('status words', () => {
	test('held: a name plus Tentative, either confirmed value, or legacy Confirmed', () => {
		for (const status of ['tentative', 'confirmed, sheets scheduled', 'confirmed with sheets', 'confirmed']) {
			expect(core.emailsHeld_(shift({ status }))).toBe(true);
		}
		for (const status of ['asked', 'went', 'no-show', 'cancelled', 'rescheduled', ''])
			expect(core.emailsHeld_(shift({ status }))).toBe(false);
		expect(core.emailsHeld_(shift({ volunteer: '' }))).toBe(false);
	});

	test('confirmed: held and one of the confirmed values, legacy Confirmed included', () => {
		for (const status of ['confirmed, sheets scheduled', 'confirmed with sheets', 'confirmed'])
			expect(core.emailsConfirmed_(shift({ status }))).toBe(true);
		for (const status of ['tentative', 'went', 'asked']) expect(core.emailsConfirmed_(shift({ status }))).toBe(false);
		expect(core.emailsConfirmed_(shift({ status: 'confirmed with sheets', volunteer: '' }))).toBe(false);
	});

	test('a status cell is read trimmed, case ignored, inner spaces made one', () => {
		const grid = [SHIFTS_HEADER, shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Sam Rivera', '  CONFIRMED,  sheets   Scheduled ')];
		const [s] = core.emailsReadShifts({ values: grid, display: grid.map((r) => r.map(String)) });
		expect(core.emailsConfirmed_(s)).toBe(true);
	});
});

describe('when each email is due', () => {
	test("You're booked: a confirmed spot whose shift has not started; Tentative gets none", () => {
		const n = now(TODAY, '09:00');
		const c = { status: 'confirmed with sheets' };
		expect(core.emailsBookedDue(shift(c), n)).toBe(true);
		expect(core.emailsBookedDue(shift({ status: 'confirmed, sheets scheduled' }), n)).toBe(true);
		expect(core.emailsBookedDue(shift({ status: 'confirmed' }), n)).toBe(true);
		expect(core.emailsBookedDue(shift({ ...c, date: TODAY, start: '10:00' }), n)).toBe(true);
		expect(core.emailsBookedDue(shift({ ...c, date: TODAY, start: '08:00' }), n)).toBe(false);
		expect(core.emailsBookedDue(shift({ ...c, date: '2026-12-09' }), n)).toBe(false);
		for (const status of ['tentative', 'asked', 'cancelled', 'rescheduled', 'went', 'no-show', ''])
			expect(core.emailsBookedDue(shift({ status }), n)).toBe(false);
		expect(core.emailsBookedDue(shift({ ...c, volunteer: '' }), n)).toBe(false);
	});

	test('the reminder: every held spot, the day before, from the reminder time to midnight', () => {
		const s = shift({ date: '2026-12-11' });
		expect(core.emailsReminderDue(s, now(TODAY, '16:59'), 17 * 60)).toBe(false);
		expect(core.emailsReminderDue(s, now(TODAY, '17:00'), 17 * 60)).toBe(true);
		expect(core.emailsReminderDue(s, now(TODAY, '23:59'), 17 * 60)).toBe(true);
		for (const status of ['confirmed, sheets scheduled', 'confirmed with sheets', 'confirmed'])
			expect(core.emailsReminderDue({ ...s, status }, now(TODAY, '18:00'), 17 * 60)).toBe(true);
		expect(core.emailsReminderDue(s, now('2026-12-11', '08:00'), 17 * 60)).toBe(false);
		expect(core.emailsReminderDue(shift({ date: '2026-12-12' }), now(TODAY, '18:00'), 17 * 60)).toBe(false);
		expect(core.emailsReminderDue({ ...s, status: 'went' }, now(TODAY, '18:00'), 17 * 60)).toBe(false);
	});

	test('How did it go?: from the report time the morning after, through day 5, while not Went or No-show', () => {
		const s = shift({ date: TODAY, start: '10:00', end: '12:00' });
		const at9 = 9 * 60;
		// Not the same day: the volunteer's page shows the report only from the day after.
		expect(core.emailsReportDue(s, now(TODAY, '23:00'), at9)).toBe(false);
		expect(core.emailsReportDue(s, now('2026-12-11', '08:59'), at9)).toBe(false);
		expect(core.emailsReportDue(s, now('2026-12-11', '09:00'), at9)).toBe(true);
		expect(core.emailsReportDue(s, now('2026-12-12', '06:00'), at9)).toBe(true);
		expect(core.emailsReportDue(s, now('2026-12-15', '23:00'), at9)).toBe(true);
		expect(core.emailsReportDue(s, now('2026-12-16', '09:00'), at9)).toBe(false);
		const next = now('2026-12-11', '10:00');
		expect(core.emailsReportDue({ ...s, status: 'went' }, next, at9)).toBe(false);
		expect(core.emailsReportDue({ ...s, status: 'no-show' }, next, at9)).toBe(false);
		expect(core.emailsReportDue({ ...s, status: 'cancelled' }, next, at9)).toBe(false);
		expect(core.emailsReportDue({ ...s, status: 'confirmed with sheets' }, next, at9)).toBe(true);
		expect(core.emailsReportDue({ ...s, status: 'confirmed, sheets scheduled' }, next, at9)).toBe(true);
	});
});

describe('the merged reminder', () => {
	test('reminder-confirmed is gone from the kinds and the run', () => {
		expect(Object.keys(core.EMAILS_KINDS)).not.toContain('reminder-confirmed');
		expect([...core.EMAILS_AUTO]).toEqual(['booked', 'reminder', 'report']);
	});

	test('it allows the union of the two old fill-in lists, and yes or no link is not required', () => {
		expect([...core.EMAILS_KINDS.reminder.may].sort()).toEqual(
			['first name', 'shift', 'place', 'start time', 'time', 'sheets line', 'with line', 'yes or no link', 'your link'].sort()
		);
		expect([...core.EMAILS_KINDS.reminder.must]).toEqual([]);
		const confirmedWords = { subject: 'See you tomorrow at {place}', body: 'Hi {first name}. {shift}\n{with line}\nPlans changed? {your link}', found: true, mode: 'draft' };
		expect(core.emailsCheckTemplate('reminder', confirmedWords)).toBeNull();
		expect(core.emailsCheckTemplate('reminder', { ...confirmedWords, body: 'Hi {first name}. Yes or no: {yes or no link}' })).toBeNull();
		expect(core.emailsCheckTemplate('reminder', { ...confirmedWords, body: 'Hi {report link}' }).kind).toBe('unfit');
	});

	test('{your link} and {yes or no link} both fill with the Web app link', () => {
		const v = core.emailsValues('reminder', { name: 'Sam Rivera', link: LINK }, shift({ date: '2026-12-11' }), { today: TODAY, shifts: [], stacks: {} });
		expect(v['your link']).toBe(LINK);
		expect(v['yes or no link']).toBe(LINK);
	});
});

describe('the no-repeat record: chips in Shifts Emails sent', () => {
	test('each Shifts email has its chip', () => {
		expect(core.EMAILS_KINDS.booked.shiftChip).toBe('Confirmation');
		expect(core.EMAILS_KINDS.reminder.shiftChip).toBe('Day-before');
		expect(core.EMAILS_KINDS.report.shiftChip).toBe('After-shift');
		expect(core.emailsShiftNoteFor('booked', 'sent', TODAY)).toBe('Confirmation sent 2026-12-10');
		expect(core.emailsShiftNoteFor('reminder', 'drafted', TODAY)).toBe('Day-before drafted 2026-12-10');
		expect(core.emailsShiftNoteFor('report', 'not sent, Off', TODAY)).toBe('After-shift not sent, Off 2026-12-10');
	});

	test('the Emails sent cell is read as chips; no column reads as null', () => {
		const grid = [SHIFTS_HEADER, shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Sam Rivera', WITH_SHEETS, '', 'Confirmation,  day-before ')];
		const [s] = core.emailsReadShifts({ values: grid, display: grid.map((r) => r.map(String)) });
		expect(s.sent).toEqual(['confirmation', 'day-before']);
		const bare = [SHIFTS_HEADER.filter((h) => h !== 'Emails sent'), ['2026-12-12', '10am', '12pm', '', 'Made-up Market', '1 of 1', 'Sam Rivera', WITH_SHEETS, '', '']];
		expect(core.emailsReadShifts({ values: bare, display: bare.map((r) => r.map(String)) })[0].sent).toBeNull();
	});

	test("an email whose chip is in the row's cell is not due; the others still are", () => {
		const r = (sent: string) => [shiftRow('2026-12-11', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, '', sent)];
		const at = now(TODAY, '18:00');
		expect(plan({ shifts: r(''), now: at }).steps.map((s: any) => s.key)).toEqual(['booked', 'reminder']);
		expect(plan({ shifts: r('Confirmation'), now: at }).steps.map((s: any) => [s.key, s.act])).toEqual([['reminder', 'email']]);
		expect(plan({ shifts: r('Confirmation, Day-before'), now: at }).steps).toEqual([]);
		// A chip added by hand blocks, case ignored.
		expect(plan({ shifts: r('day-before, CONFIRMATION'), now: at }).steps).toEqual([]);
	});

	test('a cleared chip makes the email due again while it is still in its window', () => {
		const r = (sent: string, date = '2026-12-09') => [shiftRow(date, '10am', '12pm', 'Made-up Market', 'Sam Rivera', SCHEDULED, '', sent)];
		expect(plan({ shifts: r('After-shift'), now: now(TODAY, '10:00') }).steps).toEqual([]);
		expect(plan({ shifts: r(''), now: now(TODAY, '10:00') }).steps.map((s: any) => [s.key, s.act])).toEqual([['report', 'email']]);
		// Out of its window, a cleared chip sends nothing.
		expect(plan({ shifts: r('', '2026-12-01'), now: now(TODAY, '10:00') }).steps).toEqual([]);
	});

	test('the chip follows the row: another volunteer typed over chips is blocked until they are cleared', () => {
		const rows = [shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, '', 'Confirmation')];
		expect(plan({ shifts: rows, now: now(TODAY, '09:00') }).steps).toEqual([]);
		rows[0][8] = '';
		expect(plan({ shifts: rows, now: now(TODAY, '09:00') }).steps.map((s: any) => s.mail?.to)).toEqual(['alex@example.com']);
	});

	test('without an Emails sent column every Shifts email is held and a problem is listed, even when Off', () => {
		const header = SHIFTS_HEADER.filter((h) => h !== 'Emails sent');
		const row = ['2026-12-11', '10am', '12pm', '', 'Made-up Market', '1 of 1', 'Alex Kim', WITH_SHEETS, '', ''];
		for (const modes of [ALL_DRAFT, {}] as Record<string, string>[]) {
			const p = plan({ shifts: [row], now: now(TODAY, '18:00'), header, modes });
			expect(p.steps.map((s: any) => [s.key, s.act, s.why])).toEqual([
				['booked', 'hold', 'no-record'],
				['reminder', 'hold', 'no-record']
			]);
			expect(p.problems.map((x: any) => x.kind)).toEqual(['no-record']);
		}
	});

	test('the Script Properties record is gone', () => {
		for (const name of ['emailsToken', 'emailsHash', 'emailsBucket', 'emailsDoneSet', 'emailsAddToken', 'emailsStaleBuckets', 'EMAILS_DONE_PREFIX', 'EMAILS_KEEP_DAYS'])
			expect(core[name]).toBeUndefined();
		expect(CORE + MAIN).not.toMatch(/emailsDone|emailsToken/);
	});
});

describe('the confirmation move', () => {
	const read = (rows: unknown[][]) => {
		const grid = [SHIFTS_HEADER, ...rows];
		return core.emailsReadShifts({ values: grid, display: grid.map((r) => r.map(String)) });
	};
	const stacks = () =>
		core.emailsReadStacks({
			values: [
				['ID', 'Sheets', 'Drop-off/pickup scheduled', 'Who delivers', 'Handoff location', 'Delivered on'],
				['S-1', '20', '2026-12-11', 'Kit Runner', 'the market gate', ''],
				['S-2', '20', '', '', '', '']
			]
		});

	test('moves Tentative rows not yet started whose Stack ID names a Sheet log row with a scheduled date', () => {
		const rows = [
			shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Sam Rivera', 'Tentative', 'S-1'), // 2: moves
			shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', 'Tentative', 'S-2'), // 3: no date
			shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Max Ortiz', 'Tentative', ''), // 4: no Stack ID
			shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Lee Chen', 'Tentative', 'S-9'), // 5: no such row
			shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Jo Park', WITH_SHEETS, 'S-1'), // 6: not Tentative
			shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Kit Runner', 'Went', 'S-1'), // 7: not Tentative
			shiftRow(TODAY, '8am', '10am', 'Made-up Market', 'Sam Rivera', 'Tentative', 'S-1'), // 8: started
			shiftRow(TODAY, '10am', '12pm', 'Made-up Market', 'Alex Kim', ' tentative ', 'S-1'), // 9: later today, moves
			shiftRow('2026-12-09', '10am', '12pm', 'Made-up Market', 'Max Ortiz', 'Tentative', 'S-1') // 10: past
		];
		expect(core.emailsConfirmMoves(read(rows), stacks(), now(TODAY, '09:00'))).toEqual([2, 9]);
	});

	test('is idempotent: a moved row does not move again', () => {
		const rows = [shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Sam Rivera', 'Tentative', 'S-1')];
		expect(core.emailsConfirmMoves(read(rows), stacks(), now(TODAY, '09:00'))).toEqual([2]);
		rows[0][STATUS_COL - 1] = SCHEDULED;
		expect(core.emailsConfirmMoves(read(rows), stacks(), now(TODAY, '09:00'))).toEqual([]);
	});

	test('reads the old header Plan to deliver too', () => {
		const old = core.emailsReadStacks({ values: [['ID', 'Plan to deliver'], ['S-1', '2026-12-11']] });
		const rows = [shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Sam Rivera', 'Tentative', 'S-1')];
		expect(core.emailsConfirmMoves(read(rows), old, now(TODAY, '09:00'))).toEqual([2]);
	});
});

describe('emailsPlan', () => {
	const rows = () => [
		shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Sam Rivera', 'Tentative'),
		shiftRow('2026-12-11', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS),
		shiftRow('2026-12-11', '10am', '12pm', 'Made-up Market', 'Max Ortiz', 'Tentative'),
		shiftRow('2026-12-09', '10am', '12pm', 'Made-up Market', 'Sam Rivera', SCHEDULED),
		shiftRow('2026-12-09', '1pm', '3pm', 'Made-up Market', 'Alex Kim', 'Went'),
		shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', '', '')
	];
	const confirmedLater = () => [shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Sam Rivera', WITH_SHEETS)];

	test('mode Off sends nothing: every due email is marked "not sent, Off"', () => {
		const p = plan({ shifts: rows(), now: now(TODAY, '18:00'), modes: {} });
		expect(p.steps.length).toBeGreaterThan(0);
		expect(p.steps.every((s: any) => s.act === 'mark' && s.outcome === 'not sent, Off' && !s.mail)).toBe(true);
		expect(p.problems).toEqual([]);
	});

	test('the baseline marks everything due "not sent, baseline", whatever the modes, and emails nobody', () => {
		const p = plan({ shifts: rows(), now: now(TODAY, '18:00'), modes: { booked: 'Send', reminder: 'Send', report: 'Send' }, baseline: true, sendAsOk: false });
		expect(p.steps.map((s: any) => [s.key, s.chip, s.shiftRow, s.act, s.outcome])).toEqual([
			['booked', 'Confirmation', 3, 'mark', 'not sent, baseline'],
			['reminder', 'Day-before', 3, 'mark', 'not sent, baseline'],
			['reminder', 'Day-before', 4, 'mark', 'not sent, baseline'],
			['report', 'After-shift', 5, 'mark', 'not sent, baseline']
		]);
	});

	test('in Draft, each due email is planned with its words; Tentative gets the reminder too', () => {
		const r = rows();
		r[1][SENT_COL - 1] = 'Confirmation';
		const p = plan({ shifts: r, now: now(TODAY, '18:00') });
		const byKey = Object.fromEntries(p.steps.map((s: any) => [`${s.key}:${s.shiftRow}`, s]));
		expect(Object.keys(byKey)).toEqual(['reminder:3', 'reminder:4', 'report:5']);
		expect(byKey['reminder:3'].mail).toEqual({
			to: 'alex@example.com',
			subject: 'See you tomorrow at Made-up Market',
			body: `Hi Alex. See you tomorrow.\n\nFriday, December 11\n10 am to noon\nMade-up Market\n1 Made-up St NW\n\nYou'll be with Max.\n\nPlans changed? Tap here: ${LINK}-2`
		});
		expect(byKey['reminder:4'].mail.body).toContain(`Plans changed? Tap here: ${LINK}-5`);
		expect(byKey['reminder:4'].mail.body).not.toContain('Can you still make it');
		expect(byKey['reminder:4'].mail.body).toContain("You'll be with Alex.");
		expect(byKey['report:5'].mail).toEqual({
			to: 'sam@example.com',
			subject: 'How did it go at Made-up Market?',
			body: `Hi Sam. Thank you for going to Made-up Market on Wednesday.\n\nHow did it go? ${LINK}`
		});
	});

	test("You're booked leaves out [bracketed] lines", () => {
		const p = plan({ shifts: confirmedLater(), now: now(TODAY, '09:00') });
		expect(p.steps[0].mail).toEqual({
			to: 'sam@example.com',
			subject: "You're booked: Made-up Market, Dec 12",
			body: `Hi Sam. You're booked.\n\nSaturday, December 12\n10 am to noon\nMade-up Market\n1 Made-up St NW\n\nYour shifts, any time: ${LINK}`
		});
	});

	test("a Tentative booking gets no You're booked", () => {
		expect(plan({ shifts: rows().slice(0, 1), now: now(TODAY, '09:00') }).steps).toEqual([]);
	});

	test("a confirmed booking that arrives inside the reminder window gets You're booked, and its reminder is only marked", () => {
		const p = plan({ shifts: rows().slice(1, 2), now: now(TODAY, '18:00') });
		expect(p.steps.map((s: any) => [s.key, s.act, s.outcome])).toEqual([
			['booked', 'email', undefined],
			['reminder', 'mark', 'not sent, booked']
		]);
		// When You're booked does not go (here its mode is Off), the reminder goes.
		const off = plan({ shifts: rows().slice(1, 2), now: now(TODAY, '18:00'), modes: { reminder: 'Draft' } });
		expect(off.steps.map((s: any) => [s.key, s.act, s.outcome])).toEqual([
			['booked', 'mark', 'not sent, Off'],
			['reminder', 'email', undefined]
		]);
	});

	test('a missing link, a missing email, an unknown or doubled name hold the email back', () => {
		const people = [...peopleGrid(), ['Dee Twin', '', 'd1@example.com', `${LINK}-8`, ''], ['Dee Twin', '', 'd2@example.com', `${LINK}-9`, '']];
		const r = ['Lee Chen', 'Jo Park', 'Nobody Here', 'Dee Twin'].map((v) => shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', v, WITH_SHEETS));
		const p = plan({ shifts: r, now: now(TODAY, '09:00'), people });
		expect(p.steps.map((s: any) => [s.shiftRow, s.act, s.why])).toEqual([
			[2, 'hold', 'no-link'],
			[3, 'hold', 'no-email'],
			[4, 'hold', 'no-person'],
			[5, 'hold', 'two-people']
		]);
	});

	test('a template the app would not use holds that email and is reported; the others go on', () => {
		const p = plan({ shifts: confirmedLater(), now: now(TODAY, '09:00'), over: { 'booked email': 'Hi {first name} {sheets link}' } });
		expect(p.steps.map((s: any) => [s.act, s.why])).toEqual([['hold', 'template']]);
		expect(p.problems.map((x: any) => x.kind)).toEqual(['unfit']);
		expect(p.problems[0].words).not.toContain('Sam');
	});

	test('the wrong account holds every email whose mode is on', () => {
		const p = plan({ shifts: confirmedLater(), now: now(TODAY, '09:00'), sendAsOk: false });
		expect(p.steps.map((s: any) => [s.act, s.why])).toEqual([['hold', 'send-as']]);
	});

	test('a bad reminder time holds reminders and is reported', () => {
		const p = plan({ shifts: rows().slice(2, 3), now: now(TODAY, '18:00'), over: { 'reminder time': 'evening' } });
		expect(p.steps).toEqual([]);
		expect(p.problems.map((x: any) => x.kind)).toEqual(['reminder-time']);
	});

	test('a bad report time holds How did it go? and is reported', () => {
		const p = plan({ shifts: rows().slice(3, 4), now: now(TODAY, '18:00'), over: { 'report time': 'morning' } });
		expect(p.steps).toEqual([]);
		expect(p.problems.map((x: any) => x.kind)).toEqual(['report-time']);
	});

	test.each([
		['the new headers', ['ID', 'Sheets', 'Drop-off/pickup scheduled', 'Who delivers', 'Handoff location', 'Delivered on']],
		['the old headers', ['ID', 'Sheets', 'Plan to deliver', 'Who delivers', 'Deliver to', 'Delivered on']]
	])('the sheets line comes from the Sheet log row the Stack ID names, under %s', (_name, header) => {
		const r = [shiftRow('2026-12-11', '10am', '12pm', 'Made-up Market', 'Max Ortiz', 'Tentative', 'S-7')];
		const stacks = core.emailsReadStacks({ values: [header, ['S-7', '20', '2026-12-10', 'Kit Runner', 'the market gate', '']] });
		const p = plan({ shifts: r, now: now(TODAY, '18:00'), stacks });
		expect(p.steps[0].mail.body).toContain('Kit drops off 20 sheets at the market gate on Thursday.');
		stacks['S-7'].delivered = '2026-12-10';
		const after = plan({ shifts: r, now: now(TODAY, '18:00'), stacks });
		expect(after.steps[0].mail.body).not.toContain('drops off');
	});
});

describe('the menu emails', () => {
	const input = (over: Record<string, unknown> = {}) => ({
		templates: core.emailsReadTemplates(templateGrid(ALL_DRAFT)),
		people: core.emailsReadPeople(peopleGrid()),
		sendAsOk: true,
		now: now(TODAY, '09:00'),
		...over
	});

	test('A spot opened up is gone (2026-12-10)', () => {
		expect(Object.keys(core.EMAILS_KINDS)).not.toContain('ask');
		expect(core.emailsAskPlan).toBeUndefined();
		expect(core.EMAILS_FILL_INS).not.toContain('long date');
	});

	test('the lost-link email is filled for the selected People row, brackets left out, whatever its mode', () => {
		for (const modes of [{}, { 'lost-link': 'Send' }, { 'lost-link': 'Draft' }] as Record<string, string>[]) {
			const p = core.emailsLostLinkPlan(input({ templates: core.emailsReadTemplates(templateGrid(modes)), row: 3 }));
			expect(p).toEqual({ mail: { to: 'alex@example.com', subject: 'Your scheduling link', body: `Hi Alex. Here is your link again: ${LINK}-2` } });
		}
		// No email address: still filled, with no To.
		expect(core.emailsLostLinkPlan(input({ row: 4 })).mail.to).toBe('');
	});

	test('the lost-link email needs a Web app link, a row with a name, and usable rows on Email templates', () => {
		expect(core.emailsLostLinkPlan(input({ row: 5 })).error).toContain('no Web app link');
		expect(core.emailsLostLinkPlan(input({ row: 1 })).error).toContain('Select one People row');
		expect(core.emailsLostLinkPlan(input({ row: 40 })).error).toContain('Select one People row');
		const broken = core.emailsReadTemplates(templateGrid({}, { 'lost-link email': 'Hi {first name}' }));
		expect(core.emailsLostLinkPlan(input({ templates: broken, row: 3 })).error).toBe('Lost link is missing {your link}.');
		const missing = core.emailsReadTemplates(templateGrid({}).filter((r) => !String(r[0]).startsWith('lost-link')));
		expect(core.emailsLostLinkPlan(input({ templates: missing, row: 3 })).error).toContain('missing on Email templates');
	});

	test('the lost-link dialog escapes every value and says nothing was sent', () => {
		const html = core.emailsLostLinkHtml({ to: 'a@example.com', subject: 'Hi <b>"x"</b>', body: 'Line & <script>alert(1)</script>' });
		expect(html).toContain('Nothing was sent.');
		expect(html).toContain('value="a@example.com"');
		expect(html).toContain('value="Hi &lt;b&gt;&quot;x&quot;&lt;/b&gt;"');
		expect(html).toContain('Line &amp; &lt;script&gt;alert(1)&lt;/script&gt;</textarea>');
		expect(html).not.toContain('<b>');
		expect(core.emailsLostLinkHtml({ to: '', subject: 's', body: 'b' })).toContain('People has no email address for this person.');
	});

	test('Your scheduling link goes to each selected People row with a link, brackets left out', () => {
		const p = core.emailsLinkPlan(input({ rows: [1, 2, 3, 5] }));
		expect(p.emails.map((e: any) => e.mail)).toEqual([
			{ to: 'sam@example.com', subject: 'Your shifts, in one place', body: `Hi Sam. Your page: ${LINK}` },
			{ to: 'alex@example.com', subject: 'Your shifts, in one place', body: `Hi Alex. Your page: ${LINK}-2` }
		]);
		expect(p.skipped).toEqual([{ name: 'Lee Chen', why: 'no-link' }]);
		expect(core.emailsLinkPlan(input({ rows: [3], templates: core.emailsReadTemplates(templateGrid({})) })).error).toContain('Off');
	});
});

/* Main.js against fake Google services. */
describe('Main.js', () => {
	type Tab = { values: unknown[][]; notes?: string[][]; formulas?: string[][] };

	function fakes(o: {
		templates: unknown[][];
		shifts: unknown[][];
		shiftsHeader?: string[];
		people?: unknown[][];
		sheetLog?: unknown[][];
		now?: string;
		me?: string;
		props?: Record<string, string>;
		active?: { tab: string; row: number; rows?: number };
		prompt?: string;
		yes?: boolean;
		failOn?: string;
	}) {
		const tabs: Record<string, Tab> = {
			'Email templates': { values: o.templates },
			Shifts: { values: [o.shiftsHeader ?? SHIFTS_HEADER, ...o.shifts] },
			People: { values: o.people ?? peopleGrid() },
			Places: { values: [['Name', 'Address'], ['Made-up Market', '1 Made-up St NW']] }
		};
		if (o.sheetLog) tabs['Sheet log'] = { values: o.sheetLog };
		const writes: { tab: string; row: number; col: number; value: unknown }[] = [];
		const noteWrites: { tab: string; row: number; col: number; note: string }[] = [];
		const gmail: { kind: string; to: string; subject: string; body: string }[] = [];
		const mailed: { to: string; subject: string; body: string }[] = [];
		const logs: string[] = [];
		const alerts: string[] = [];
		const dialogs: { title: string; html: string }[] = [];
		const events: string[] = [];
		const props: Record<string, string> = { ...(o.props ?? {}) };
		const notesOf = (t: Tab) => (t.notes ??= t.values.map((r) => r.map(() => '')));
		const sheet = (name: string) => {
			const t = tabs[name];
			return {
				getName: () => name,
				getDataRange: () => ({
					getValues: () => t.values.map((r) => [...r]),
					getDisplayValues: () => t.values.map((r) => r.map((c) => String(c ?? '')))
				}),
				getRange: (row: number, col: number) => ({
					getValue: () => t.values[row - 1]?.[col - 1] ?? '',
					setValue: (value: unknown) => {
						if (name !== 'People' && name !== 'Shifts') throw new Error('writes only People and Shifts');
						writes.push({ tab: name, row, col, value });
						events.push(`write ${name} ${row},${col}`);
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
			getSheetByName: (n: string) => (tabs[n] ? sheet(n) : null),
			getSpreadsheetTimeZone: () => 'America/New_York',
			getName: () => 'Made-up workbook',
			getActiveRange: () =>
				o.active
					? {
							getSheet: () => sheet(o.active!.tab),
							getRow: () => o.active!.row,
							getLastRow: () => o.active!.row + (o.active!.rows ?? 1) - 1,
							getNumRows: () => o.active!.rows ?? 1
						}
					: null
		};
		const ui = {
			ButtonSet: { OK: 'ok', OK_CANCEL: 'okc', YES_NO: 'yn' },
			Button: { OK: 'OK', YES: 'YES', NO: 'NO' },
			alert: (_title: string, words: string, set: string) => {
				alerts.push(words);
				return set === 'yn' ? (o.yes === false ? 'NO' : 'YES') : 'OK';
			},
			prompt: () => ({ getSelectedButton: () => 'OK', getResponseText: () => o.prompt ?? '' }),
			showModalDialog: (out: { html: string }, title: string) => dialogs.push({ title, html: out.html })
		};
		const trigger = (fn: string) => ({ getHandlerFunction: () => fn });
		const globals = {
			console: { log: (s: string) => logs.push(s) },
			LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
			SpreadsheetApp: { getActiveSpreadsheet: () => ss, flush: () => {}, getUi: () => ui },
			HtmlService: {
				createHtmlOutput: (html: string) => {
					const out = { html, setWidth: () => out, setHeight: () => out };
					return out;
				}
			},
			Session: {
				getEffectiveUser: () => ({ getEmail: () => o.me ?? 'Organizer@Example.com' }),
				getScriptTimeZone: () => 'America/New_York'
			},
			Utilities: { formatDate: () => o.now ?? `${TODAY} 09:00` },
			MailApp: { getRemainingDailyQuota: () => 100, sendEmail: (to: string, subject: string, body: string) => mailed.push({ to, subject, body }) },
			GmailApp: {
				sendEmail: (to: string, subject: string, body: string) => {
					if (to === o.failOn) throw new Error(`bad address ${to}`);
					gmail.push({ kind: 'sent', to, subject, body });
				},
				createDraft: (to: string, subject: string, body: string) => {
					if (to === o.failOn) throw new Error(`bad address ${to}`);
					gmail.push({ kind: 'draft', to, subject, body });
				}
			},
			PropertiesService: {
				getScriptProperties: () => ({
					getProperty: (k: string) => props[k] ?? null,
					setProperty: (k: string, v: string) => {
						events.push(`property ${k}`);
						props[k] = v;
					},
					getProperties: () => ({ ...props }),
					getKeys: () => Object.keys(props),
					deleteProperty: (k: string) => delete props[k]
				})
			},
			ScriptApp: {
				getProjectTriggers: () => [trigger('runEmails'), trigger('onOpen'), trigger('runWelcome'), trigger('onEditEmails')],
				deleteTrigger: (t: { getHandlerFunction(): string }) => events.push(`delete ${t.getHandlerFunction()}`),
				newTrigger: (fn: string) => ({
					forSpreadsheet: () => ({ onEdit: () => ({ create: () => events.push(`${fn} on edit`) }) }),
					timeBased: () => ({ everyMinutes: (n: number) => ({ create: () => events.push(`${fn} every ${n}`) }) })
				})
			}
		};
		const ctx = load(globals, true);
		const sentCell = (row: number) => tabs.Shifts.values[row - 1][SENT_COL - 1];
		const sentNote = (row: number) => notesOf(tabs.Shifts)[row - 1][SENT_COL - 1];
		return { ctx, tabs, writes, noteWrites, gmail, mailed, logs, alerts, dialogs, events, props, sentCell, sentNote };
	}

	const booked = (status = WITH_SHEETS) => [shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', status)];
	const SECRETS = ['Alex', 'Kim', 'Sam', 'Rivera', 'example.com', LINK, 'Made-up Market'];

	test('Draft drafts once, adds the Confirmation chip and note on Shifts, writes nothing to People, and logs no cell value', () => {
		const f = fakes({ templates: templateGrid({ booked: 'Draft' }), shifts: booked() });
		f.ctx.runEmails();
		f.ctx.runEmails();
		expect(f.gmail).toHaveLength(1);
		expect(f.gmail[0]).toMatchObject({ kind: 'draft', to: 'alex@example.com', subject: "You're booked: Made-up Market, Dec 12" });
		expect(f.gmail[0].body).not.toContain('[');
		expect(f.writes).toEqual([{ tab: 'Shifts', row: 2, col: SENT_COL, value: 'Confirmation' }]);
		expect(f.noteWrites).toEqual([{ tab: 'Shifts', row: 2, col: SENT_COL, note: 'Confirmation drafted 2026-12-10' }]);
		expect(f.props).toEqual({});
		const log = f.logs.join('\n');
		for (const s of SECRETS) expect(log).not.toContain(s);
		expect(f.mailed).toEqual([]);
	});

	test('the Shifts chip keeps other chips and the note keeps earlier lines; People Email Status keeps Welcome only (2026-12-10)', () => {
		const people = peopleGrid();
		people[1][4] = 'Welcome';
		const r = [shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Sam Rivera', 'Confirmed', '', 'After-shift')];
		const f = fakes({ templates: templateGrid({ booked: 'Send' }), shifts: r, people });
		f.tabs.People.notes = people.map(() => ['', '', '', '', '']);
		f.tabs.People.notes[1][4] = 'Welcome sent 2026-12-01';
		f.tabs.Shifts.notes = f.tabs.Shifts.values.map((row) => row.map(() => ''));
		f.tabs.Shifts.notes[1][SENT_COL - 1] = 'After-shift not sent, Off 2026-12-01';
		f.ctx.runEmails();
		expect(f.gmail.map((g) => g.kind)).toEqual(['sent']);
		expect(f.sentCell(2)).toBe('After-shift, Confirmation');
		expect(f.sentNote(2)).toBe('After-shift not sent, Off 2026-12-01\nConfirmation sent 2026-12-10');
		expect(f.tabs.People.values[1][4]).toBe('Welcome');
		expect(f.tabs.People.notes[1][4]).toBe('Welcome sent 2026-12-01');
		expect(f.writes.filter((w) => w.tab === 'People')).toEqual([]);
		expect(f.noteWrites.filter((w) => w.tab === 'People')).toEqual([]);
	});

	test('People needs no Email Status column: the shift emails never read or write it (2026-12-10)', () => {
		const people = peopleGrid().map((r) => r.slice(0, 4));
		expect(core.emailsPeopleColumns(people[0]).missing).toEqual([]);
		const f = fakes({ templates: templateGrid({ booked: 'Draft' }), shifts: booked(), people });
		f.ctx.runEmails();
		expect(f.gmail).toHaveLength(1);
		expect(f.writes.map((w) => w.tab)).toEqual(['Shifts']);
	});

	test('a cleared chip sends again on the next run; a chip added by hand blocks', () => {
		const f = fakes({ templates: templateGrid({ booked: 'Draft' }), shifts: booked() });
		f.ctx.runEmails();
		f.tabs.Shifts.values[1][SENT_COL - 1] = '';
		f.ctx.runEmails();
		expect(f.gmail).toHaveLength(2);
		const hand = fakes({ templates: templateGrid({ booked: 'Draft' }), shifts: [shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, '', 'Confirmation')] });
		hand.ctx.runEmails();
		expect([hand.gmail, hand.writes]).toEqual([[], []]);
	});

	test('mode Off sends and drafts nothing, writes no People chip, and records the Shifts chip "not sent, Off"', () => {
		const f = fakes({ templates: templateGrid({}), shifts: booked() });
		f.ctx.runEmails();
		expect([f.gmail, f.mailed]).toEqual([[], []]);
		expect(f.writes.filter((w) => w.tab === 'People')).toEqual([]);
		expect(f.sentCell(2)).toBe('Confirmation');
		expect(f.sentNote(2)).toBe('Confirmation not sent, Off 2026-12-10');
		// Switching it on later does not email what was due while it was Off.
		f.tabs['Email templates'].values = templateGrid({ booked: 'Send' });
		f.ctx.runEmails();
		expect(f.gmail).toEqual([]);
		// Clearing the chip after switching it on sends it.
		f.tabs.Shifts.values[1][SENT_COL - 1] = '';
		f.ctx.runEmails();
		expect(f.gmail.map((g) => g.kind)).toEqual(['sent']);
	});

	test('a missing link holds the email back: no email, no chip, and it goes once the link is there', () => {
		const people = peopleGrid();
		people[2][3] = '';
		const f = fakes({ templates: templateGrid({ booked: 'Draft' }), shifts: booked(), people });
		f.ctx.runEmails();
		expect([f.gmail, f.writes]).toEqual([[], []]);
		expect(f.logs.join('\n')).toContain('Shifts rows 2');
		f.tabs.People.values[2][3] = `${LINK}-2`;
		f.ctx.runEmails();
		expect(f.gmail).toHaveLength(1);
	});

	test('without an Emails sent column nothing is sent or recorded, and it is reported', () => {
		const header = SHIFTS_HEADER.filter((h) => h !== 'Emails sent');
		const row = ['2026-12-12', '10am', '12pm', '', 'Made-up Market', '1 of 1', 'Alex Kim', WITH_SHEETS, '', ''];
		for (const modes of [{ booked: 'Send' }, {}] as Record<string, string>[]) {
			const f = fakes({ templates: templateGrid(modes), shifts: [row], shiftsHeader: header });
			f.ctx.runEmails();
			expect([f.gmail, f.writes]).toEqual([[], []]);
			expect(f.mailed).toHaveLength(1);
			expect(f.mailed[0].body).toContain('no Emails sent column');
		}
	});

	test('an Emails sent cell holding a formula holds the email', () => {
		const f = fakes({ templates: templateGrid({ booked: 'Draft' }), shifts: booked() });
		f.tabs.Shifts.formulas = f.tabs.Shifts.values.map((r) => r.map(() => ''));
		f.tabs.Shifts.formulas[1][SENT_COL - 1] = '=X1';
		f.ctx.runEmails();
		expect([f.gmail, f.writes]).toEqual([[], []]);
	});

	test('the wrong account emails nothing and reports once a day', () => {
		const f = fakes({ templates: templateGrid({ booked: 'Send' }), shifts: booked(), me: 'someone@example.org' });
		f.ctx.runEmails();
		f.ctx.runEmails();
		expect([f.gmail, f.writes]).toEqual([[], []]);
		expect(f.mailed).toHaveLength(1);
		expect(f.mailed[0].to).toBe('someone@example.org');
	});

	test('a refused address is not recorded, goes on, and is reported by row', () => {
		const r = [...booked(), shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Max Ortiz', WITH_SHEETS)];
		const f = fakes({ templates: templateGrid({ booked: 'Send' }), shifts: r, failOn: 'alex@example.com' });
		f.ctx.runEmails();
		expect(f.gmail.map((g) => g.to)).toEqual(['max@example.com']);
		expect([f.sentCell(2), f.sentCell(3)]).toEqual(['', 'Confirmation']);
		expect(f.mailed[0].body).toContain('Shifts rows 2');
		expect(f.logs.join('\n')).not.toContain('example.com');
	});

	test('a reminder is only marked "not sent, booked" when You\'re booked went in the same run', () => {
		const r = () => [shiftRow('2026-12-11', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS)];
		const ok = fakes({ templates: templateGrid({ booked: 'Draft', reminder: 'Draft' }), shifts: r(), now: `${TODAY} 18:00` });
		ok.ctx.runEmails();
		expect(ok.gmail).toHaveLength(1);
		expect(ok.sentCell(2)).toBe('Confirmation, Day-before');
		expect(ok.sentNote(2)).toBe('Confirmation drafted 2026-12-10\nDay-before not sent, booked 2026-12-10');
		const refused = fakes({ templates: templateGrid({ booked: 'Draft', reminder: 'Draft' }), shifts: r(), now: `${TODAY} 18:00`, failOn: 'alex@example.com' });
		refused.ctx.runEmails();
		expect(refused.sentCell(2)).toBe('');
	});

	test('the edit trigger acts on Shifts and the Sheet log only', () => {
		const f = fakes({ templates: templateGrid({ booked: 'Draft' }), shifts: booked() });
		f.ctx.onEditEmails({ range: { getSheet: () => ({ getName: () => 'People' }) } });
		expect(f.gmail).toEqual([]);
		f.ctx.onEditEmails({ range: { getSheet: () => ({ getName: () => 'Shifts' }) } });
		expect(f.gmail).toHaveLength(1);
		const g = fakes({ templates: templateGrid({ booked: 'Draft' }), shifts: booked() });
		g.ctx.onEditEmails({ range: { getSheet: () => ({ getName: () => 'Sheet log' }) } });
		expect(g.gmail).toHaveLength(1);
	});

	describe('the confirmation move', () => {
		const sheetLog = (date = '2026-12-11') => [
			['ID', 'Sheets', 'Drop-off/pickup scheduled', 'Who delivers', 'Handoff location', 'Delivered on'],
			['S-1', '20', date, 'Kit Runner', 'the market gate', '']
		];
		const r = () => [
			shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', 'Tentative', 'S-1'),
			shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Max Ortiz', 'Tentative', '')
		];

		test('runEmails moves the row first, so its confirmation goes in the same run; a row with no Stack ID stays', () => {
			const f = fakes({ templates: templateGrid({ booked: 'Draft' }), shifts: r(), sheetLog: sheetLog() });
			f.ctx.runEmails();
			expect(f.tabs.Shifts.values[1][STATUS_COL - 1]).toBe(SCHEDULED);
			expect(f.tabs.Shifts.values[2][STATUS_COL - 1]).toBe('Tentative');
			expect(f.events.indexOf(`write Shifts 2,${STATUS_COL}`)).toBeLessThan(f.events.indexOf(`write Shifts 2,${SENT_COL}`));
			expect(f.gmail.map((g) => g.to)).toEqual(['alex@example.com']);
			expect(f.sentCell(2)).toBe('Confirmation');
			for (const s of SECRETS) expect(f.logs.join('\n')).not.toContain(s);
			// Idempotent: a second run writes no Status.
			const before = f.writes.length;
			f.ctx.runEmails();
			expect(f.writes.slice(before)).toEqual([]);
		});

		test('onEditEmails on the Sheet log moves the row and sends the confirmation', () => {
			const f = fakes({ templates: templateGrid({ booked: 'Draft' }), shifts: r(), sheetLog: sheetLog() });
			f.ctx.onEditEmails({ range: { getSheet: () => ({ getName: () => 'Sheet log' }) } });
			expect(f.tabs.Shifts.values[1][STATUS_COL - 1]).toBe(SCHEDULED);
			expect(f.gmail).toHaveLength(1);
		});

		test('with every mode Off it still moves, and records the confirmation "not sent, Off"', () => {
			const f = fakes({ templates: templateGrid({}), shifts: r(), sheetLog: sheetLog() });
			f.ctx.runEmails();
			expect(f.tabs.Shifts.values[1][STATUS_COL - 1]).toBe(SCHEDULED);
			expect(f.sentNote(2)).toBe('Confirmation not sent, Off 2026-12-10');
		});

		test('no scheduled date, no move; a Status holding a formula is not written', () => {
			const none = fakes({ templates: templateGrid({}), shifts: r(), sheetLog: sheetLog('') });
			expect(none.ctx.emailsApplyConfirmMoves_(none.ctx.SpreadsheetApp.getActiveSpreadsheet())).toBe(0);
			const formula = fakes({ templates: templateGrid({}), shifts: r(), sheetLog: sheetLog() });
			formula.tabs.Shifts.formulas = formula.tabs.Shifts.values.map((x) => x.map(() => ''));
			formula.tabs.Shifts.formulas[1][STATUS_COL - 1] = '=X1';
			expect(formula.ctx.emailsApplyConfirmMoves_(formula.ctx.SpreadsheetApp.getActiveSpreadsheet())).toBe(0);
			expect(formula.writes).toEqual([]);
		});
	});

	test('installEmailTriggers: the baseline records every due email "not sent, baseline" before any trigger, emails nobody, then sets only its own triggers', () => {
		const r = [...booked(), shiftRow('2026-12-09', '10am', '12pm', 'Made-up Market', 'Sam Rivera', SCHEDULED)];
		const f = fakes({ templates: templateGrid({ booked: 'Send', report: 'Send' }), shifts: r });
		f.ctx.installEmailTriggers();
		expect([f.gmail, f.mailed]).toEqual([[], []]);
		expect(f.writes.filter((w) => w.tab === 'People')).toEqual([]);
		expect(f.props.emailsBaselineDone).toBe(TODAY);
		expect([f.sentNote(2), f.sentNote(3)]).toEqual(['Confirmation not sent, baseline 2026-12-10', 'After-shift not sent, baseline 2026-12-10']);
		expect(f.events).toEqual([
			`write Shifts 2,${SENT_COL}`,
			`write Shifts 3,${SENT_COL}`,
			'property emailsBaselineDone',
			'delete runEmails',
			'delete onEditEmails',
			'onEditEmails on edit',
			'runEmails every 5'
		]);
		// The first run after it sends nothing for what the baseline recorded.
		f.ctx.runEmails();
		expect(f.gmail).toEqual([]);
		// Installing again skips the baseline.
		f.events.length = 0;
		f.ctx.installEmailTriggers();
		expect(f.events.filter((e) => e.startsWith('write') || e.startsWith('property'))).toEqual([]);
	});

	test('installEmailTriggers stops before any trigger when Shifts has no Emails sent column', () => {
		const header = SHIFTS_HEADER.filter((h) => h !== 'Emails sent');
		const f = fakes({ templates: templateGrid({}), shifts: [], shiftsHeader: header });
		expect(() => f.ctx.installEmailTriggers()).toThrow(/Emails sent/);
		expect(f.events).toEqual([]);
	});

	test('the menu: Your scheduling link on selected People rows', () => {
		const f = fakes({ templates: templateGrid({ link: 'Send' }), shifts: [], active: { tab: 'People', row: 2, rows: 3 } });
		f.ctx.emailsLinkSelected();
		expect(f.gmail.map((g) => [g.kind, g.to])).toEqual([
			['sent', 'sam@example.com'],
			['sent', 'alex@example.com']
		]);
		expect(f.gmail[0].body).toBe(`Hi Sam. Your page: ${LINK}`);
		// People Email Status records Welcome only (2026-12-10): the menu email writes nothing there.
		expect(f.tabs.People.values[1][4]).toBe('Welcome');
		expect([f.writes, f.noteWrites]).toEqual([[], []]);
		expect(f.alerts.join('\n')).toContain('Jo Park: no email address on People');
	});

	test('the menu: the scheduling link needs a People selection', () => {
		const f = fakes({ templates: templateGrid({ link: 'Send' }), shifts: [], active: { tab: 'Shifts', row: 2 } });
		f.ctx.emailsLinkSelected();
		expect([f.gmail, f.writes]).toEqual([[], []]);
		expect(f.alerts[0]).toContain('People');
	});

	test('the menu: Copy lost-link email shows it to copy, and sends, drafts and writes nothing, whatever its mode', () => {
		for (const modes of [{}, { 'lost-link': 'Send' }] as Record<string, string>[]) {
			const f = fakes({ templates: templateGrid(modes), shifts: [], active: { tab: 'People', row: 3 } });
			f.ctx.emailsLostLinkSelected();
			expect([f.gmail, f.mailed, f.writes, f.noteWrites]).toEqual([[], [], [], []]);
			expect(f.dialogs).toHaveLength(1);
			expect(f.dialogs[0].title).toBe('Lost link email');
			expect(f.dialogs[0].html).toContain('value="alex@example.com"');
			expect(f.dialogs[0].html).toContain('value="Your scheduling link"');
			expect(f.dialogs[0].html).toContain(`Hi Alex. Here is your link again: ${LINK}-2</textarea>`);
			for (const x of SECRETS) expect(f.logs.join('\n')).not.toContain(x);
		}
	});

	test('the menu: Copy lost-link email wants one People row, and says why when it cannot fill it', () => {
		const shiftsTab = fakes({ templates: templateGrid({}), shifts: [], active: { tab: 'Shifts', row: 3 } });
		shiftsTab.ctx.emailsLostLinkSelected();
		const two = fakes({ templates: templateGrid({}), shifts: [], active: { tab: 'People', row: 2, rows: 2 } });
		two.ctx.emailsLostLinkSelected();
		const noLink = fakes({ templates: templateGrid({}), shifts: [], active: { tab: 'People', row: 5 } });
		noLink.ctx.emailsLostLinkSelected();
		for (const f of [shiftsTab, two, noLink]) {
			expect([f.dialogs, f.gmail, f.writes]).toEqual([[], [], []]);
			expect(f.alerts).toHaveLength(1);
		}
		expect(shiftsTab.alerts[0]).toBe('First select one row on People.');
		expect(two.alerts[0]).toBe('First select one row on People.');
		expect(noLink.alerts[0]).toContain('no Web app link');
	});

	test('emailsMenuItems_ adds a separator, the scheduling link and Copy lost-link email; no A spot opened up', () => {
		const calls: string[] = [];
		const labels: string[] = [];
		const menu: any = {
			addSeparator: () => (calls.push('---'), menu),
			addItem: (label: string, fn: string) => (calls.push(fn), labels.push(label), menu)
		};
		f0().ctx.emailsMenuItems_(menu);
		expect(calls).toEqual(['---', 'emailsLinkSelected', 'emailsLostLinkSelected']);
		expect(labels[1]).toBe('Copy lost-link email for this person');
		function f0() {
			return fakes({ templates: templateGrid({}), shifts: [] });
		}
	});
});

describe('one Apps Script project', () => {
	test('the email sender redefines no name the Welcome script defines', () => {
		const ctx = vm.createContext({});
		vm.runInContext(WELCOME_CORE, ctx);
		vm.runInContext(WELCOME_MAIN, ctx);
		const welcome = new Set(Object.keys(ctx));
		const mine = vm.createContext({});
		vm.runInContext(CORE, mine);
		vm.runInContext(MAIN, mine);
		const clash = Object.keys(mine).filter((k) => welcome.has(k));
		expect(clash).toEqual([]);
		expect(Object.keys(mine).every((k) => /^(emails|EMAILS_|onEditEmails|runEmails|installEmailTriggers)/.test(k))).toBe(true);
	});

	test('the manifest keeps Eastern time and adds the menu scope', () => {
		const m = JSON.parse(readFileSync('apps-script/emails/appsscript.json', 'utf8'));
		expect(m.timeZone).toBe('America/New_York');
		expect(m.oauthScopes).toContain('https://www.googleapis.com/auth/script.container.ui');
		expect(m.oauthScopes).not.toContain('https://www.googleapis.com/auth/spreadsheets');
	});
});
