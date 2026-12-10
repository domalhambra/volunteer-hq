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

const SHIFTS_HEADER = ['Date', 'Start', 'End', 'Time', 'Location', 'Spots', 'Volunteer', 'Status', 'ID', 'Stack ID'];
const PEOPLE_HEADER = ['Name', 'Status', 'Email', 'Web app link', 'Email Status'];

const shiftRow = (date: string, start: string, end: string, place: string, volunteer: string, status: string, stack = '') => [
	date, start, end, '', place, '1 of 1', volunteer, status, '', stack
];

function shift(o: Partial<{ row: number; date: string; start: string; end: string; location: string; volunteer: string; status: string; stackId: string }> = {}) {
	return { row: 2, date: '2026-12-12', start: '10:00', end: '12:00', location: 'Made-up Market', volunteer: 'Sam Rivera', status: 'tentative', stackId: '', ...o };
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
		'reminder subject': 'Tomorrow at {start time}: {place}. Can you still make it?',
		'reminder email': "Hi {first name}. You're signed up for tomorrow.\n\n{shift}\n\n{sheets line}\n\n{with line}\n\nTap here to say yes or no: {yes or no link}",
		'reminder-confirmed subject': 'See you tomorrow at {place}',
		'reminder-confirmed email': 'Hi {first name}. See you tomorrow.\n\n{shift}\n\n{with line}\n\nPlans changed? Tap here: {your link}',
		'report subject': 'How did it go at {place}?',
		'report email': 'Hi {first name}. Thank you for going to {place} {when}.\n\nHow did it go? {report link}',
		'ask subject': 'Can you take a spot at {place}?',
		'ask email': 'Hi {first name}. A spot opened up at {place}, {long date}, {time}. Yes or no: {yes or no link}',
		'link subject': 'Your shifts, in one place',
		'link email': 'Hi {first name}. Your page: {your link}\n[Lea: a line about keeping it private]',
		'welcome subject': 'Welcome, {first name}',
		'welcome email': 'Hi. {your link}',
		'welcome mode': 'Off',
		'send as': 'organizer@example.com',
		...Object.fromEntries(Object.entries(modes).map(([k, v]) => [`${k} mode`, v])),
		...over
	};
	return [['', 'Email templates', ''], ...Object.entries(rows).map(([k, v]) => [k, '', v])];
}

const ALL_DRAFT = { booked: 'Draft', reminder: 'Draft', 'reminder-confirmed': 'Draft', report: 'Draft', ask: 'Draft', link: 'Draft' };

const peopleGrid = () => [
	PEOPLE_HEADER,
	['Sam Rivera', 'Onboarding call done', 'sam@example.com', LINK, 'Welcome'],
	['Alex Kim', 'Onboarding call done', 'alex@example.com', `${LINK}-2`, ''],
	['Jo Park', 'Onboarding call done', '', `${LINK}-3`, ''],
	['Lee Chen', 'Onboarding call done', 'lee@example.com', '', ''],
	['Max Ortiz', 'Onboarding call done', 'max@example.com', `${LINK}-5`, '']
];

function plan(o: { shifts: unknown[][]; now: { date: string; minutes: number }; modes?: Record<string, string>; over?: Record<string, string>; done?: Record<string, boolean>; baseline?: boolean; sendAsOk?: boolean; people?: unknown[][]; stacks?: unknown }) {
	const grid = [SHIFTS_HEADER, ...o.shifts];
	return core.emailsPlan({
		templates: core.emailsReadTemplates(templateGrid(o.modes ?? ALL_DRAFT, o.over)),
		shifts: core.emailsReadShifts({ values: grid, display: grid.map((r) => r.map(String)) }),
		people: core.emailsReadPeople(o.people ?? peopleGrid()),
		addresses: { 'made-up market': '1 Made-up St NW' },
		stacks: o.stacks ?? {},
		done: o.done ?? {},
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
		['reminder', 'Tomorrow', 'Hi {first name}'],
		['report', '', 'Hi'],
		['report', 'How', 'Hi {report link}'],
		['ask', 'Spot', 'Hi {with line} {yes or no link}'],
		['link', 'Link', 'Hi {your link}\n[a note]']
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
		const body = 'Hi {first name}.\n\n[Lea: a note]\n\n{shift}\n\n{with line}\n\n{sheets line}\n\nTap: {yes or no link}';
		const values: Partial<Record<FillIn, string | null>> = {
			'first name': 'Sam',
			'start time': '10 am',
			place: 'Made-up Market',
			shift: 'Saturday, December 12\n10 am to noon\nMade-up Market',
			'with line': null,
			'sheets line': 'Kit drops off sheets.',
			'yes or no link': LINK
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

describe('when each email is due', () => {
	test("You're booked: a Tentative or Confirmed spot whose shift has not started", () => {
		const n = now(TODAY, '09:00');
		expect(core.emailsBookedDue(shift(), n)).toBe(true);
		expect(core.emailsBookedDue(shift({ status: 'confirmed' }), n)).toBe(true);
		expect(core.emailsBookedDue(shift({ date: TODAY, start: '10:00' }), n)).toBe(true);
		expect(core.emailsBookedDue(shift({ date: TODAY, start: '08:00' }), n)).toBe(false);
		expect(core.emailsBookedDue(shift({ date: '2026-12-09' }), n)).toBe(false);
		for (const status of ['asked', 'cancelled', 'rescheduled', 'went', 'no-show', ''])
			expect(core.emailsBookedDue(shift({ status }), n)).toBe(false);
		expect(core.emailsBookedDue(shift({ volunteer: '' }), n)).toBe(false);
	});

	test('the reminder: the day before, from the reminder time to midnight, by Status', () => {
		const s = shift({ date: '2026-12-11' });
		expect(core.emailsReminderDue(s, now(TODAY, '16:59'), 17 * 60)).toBeNull();
		expect(core.emailsReminderDue(s, now(TODAY, '17:00'), 17 * 60)).toBe('reminder');
		expect(core.emailsReminderDue(s, now(TODAY, '23:59'), 17 * 60)).toBe('reminder');
		expect(core.emailsReminderDue({ ...s, status: 'confirmed' }, now(TODAY, '18:00'), 17 * 60)).toBe('reminder-confirmed');
		expect(core.emailsReminderDue(s, now('2026-12-11', '08:00'), 17 * 60)).toBeNull();
		expect(core.emailsReminderDue(shift({ date: '2026-12-12' }), now(TODAY, '18:00'), 17 * 60)).toBeNull();
		expect(core.emailsReminderDue({ ...s, status: 'asked' }, now(TODAY, '18:00'), 17 * 60)).toBeNull();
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
		expect(core.emailsReportDue({ ...s, status: 'confirmed' }, next, at9)).toBe(true);
	});
});

describe('the no-repeat record', () => {
	test('a token is the same for the same person on the same shift, on any row, and holds no name', () => {
		const a = core.emailsToken('b', shift({ row: 2 }));
		expect(core.emailsToken('b', shift({ row: 9, volunteer: ' sam  RIVERA ' }))).toBe(a);
		expect(core.emailsToken('b', shift({ volunteer: 'Alex Kim' }))).not.toBe(a);
		expect(core.emailsToken('r', shift())).not.toBe(a);
		expect(core.emailsToken('b', shift({ start: '14:00' }))).not.toBe(a);
		expect(a).not.toMatch(/sam|rivera|market/i);
	});

	test('tokens are stored per shift date and read back from Script Properties', () => {
		const v = core.emailsAddToken(core.emailsAddToken('', 'b.x'), 'b.x');
		expect(v).toBe('b.x');
		const done = core.emailsDoneSet({ 'emailsDone:2026-12-12': 'b.x,r.y', emailsBaselineDone: '2026-12-01', other: 'z' });
		expect(done).toEqual({ 'b.x': true, 'r.y': true });
	});

	test('records for shift dates over 14 days old are stale', () => {
		expect(core.emailsStaleBuckets(['emailsDone:2026-11-25', 'emailsDone:2026-11-26', 'emailsDone:2026-12-12', 'welcomeBaselineDone'], TODAY)).toEqual([
			'emailsDone:2026-11-25'
		]);
	});

	test('a step whose token is recorded is never planned again', () => {
		const rows = [shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Sam Rivera', 'Tentative')];
		const first = plan({ shifts: rows, now: now(TODAY, '09:00') });
		expect(first.steps.map((s: any) => [s.key, s.act])).toEqual([['booked', 'email']]);
		const done = { [first.steps[0].token]: true };
		expect(plan({ shifts: rows, now: now(TODAY, '09:00'), done }).steps).toEqual([]);
	});

	test('another volunteer typed into the same row gets their own email', () => {
		const rows = [shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Sam Rivera', 'Tentative')];
		const first = plan({ shifts: rows, now: now(TODAY, '09:00') });
		const done = { [first.steps[0].token]: true };
		rows[0][6] = 'Alex Kim';
		const again = plan({ shifts: rows, now: now(TODAY, '09:00'), done });
		expect(again.steps.map((s: any) => [s.key, s.act, s.mail?.to])).toEqual([['booked', 'email', 'alex@example.com']]);
	});
});

describe('emailsPlan', () => {
	const rows = () => [
		shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Sam Rivera', 'Tentative'),
		shiftRow('2026-12-11', '10am', '12pm', 'Made-up Market', 'Alex Kim', 'Confirmed'),
		shiftRow('2026-12-11', '10am', '12pm', 'Made-up Market', 'Max Ortiz', 'Tentative'),
		shiftRow('2026-12-09', '10am', '12pm', 'Made-up Market', 'Sam Rivera', 'Confirmed'),
		shiftRow('2026-12-09', '1pm', '3pm', 'Made-up Market', 'Alex Kim', 'Went'),
		shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', '', '')
	];

	test('mode Off sends nothing: every due email is recorded without an email', () => {
		const p = plan({ shifts: rows(), now: now(TODAY, '18:00'), modes: {} });
		expect(p.steps.length).toBeGreaterThan(0);
		expect(p.steps.every((s: any) => s.act === 'mark' && !s.mail)).toBe(true);
		expect(p.problems).toEqual([]);
	});

	test('the baseline records everything due, whatever the modes, and emails nobody', () => {
		const p = plan({ shifts: rows(), now: now(TODAY, '18:00'), modes: { booked: 'Send', reminder: 'Send', 'reminder-confirmed': 'Send', report: 'Send' }, baseline: true, sendAsOk: false });
		expect(p.steps.map((s: any) => [s.key, s.shiftRow, s.act])).toEqual([
			['booked', 2, 'mark'],
			['booked', 3, 'mark'],
			['reminder-confirmed', 3, 'mark'],
			['booked', 4, 'mark'],
			['reminder', 4, 'mark'],
			['report', 5, 'mark']
		]);
	});

	test('in Draft, each due email is planned with its words', () => {
		const done: Record<string, boolean> = {};
		for (const r of [2, 3, 4]) {
			const g = rows()[r - 2];
			done[core.emailsToken('b', shift({ date: g[0] as string, start: '10:00', end: '12:00', volunteer: g[6] as string }))] = true;
		}
		const p = plan({ shifts: rows(), now: now(TODAY, '18:00'), done });
		const byKey = Object.fromEntries(p.steps.map((s: any) => [`${s.key}:${s.shiftRow}`, s]));
		expect(Object.keys(byKey)).toEqual(['reminder-confirmed:3', 'reminder:4', 'report:5']);
		expect(byKey['reminder-confirmed:3'].mail).toEqual({
			to: 'alex@example.com',
			subject: 'See you tomorrow at Made-up Market',
			body: `Hi Alex. See you tomorrow.\n\nFriday, December 11\n10 am to noon\nMade-up Market\n1 Made-up St NW\n\nYou'll be with Max.\n\nPlans changed? Tap here: ${LINK}-2`
		});
		expect(byKey['reminder:4'].mail.body).toContain(`Tap here to say yes or no: ${LINK}-5`);
		expect(byKey['reminder:4'].mail.body).toContain("You'll be with Alex.");
		expect(byKey['report:5'].mail).toEqual({
			to: 'sam@example.com',
			subject: 'How did it go at Made-up Market?',
			body: `Hi Sam. Thank you for going to Made-up Market on Wednesday.\n\nHow did it go? ${LINK}`
		});
	});

	test("You're booked leaves out [bracketed] lines", () => {
		const p = plan({ shifts: rows().slice(0, 1), now: now(TODAY, '09:00') });
		expect(p.steps[0].mail).toEqual({
			to: 'sam@example.com',
			subject: "You're booked: Made-up Market, Dec 12",
			body: `Hi Sam. You're booked.\n\nSaturday, December 12\n10 am to noon\nMade-up Market\n1 Made-up St NW\n\nYour shifts, any time: ${LINK}`
		});
	});

	test('a booking that arrives inside the reminder window gets You\'re booked, and its reminder is only recorded', () => {
		const p = plan({ shifts: rows().slice(1, 2), now: now(TODAY, '18:00') });
		expect(p.steps.map((s: any) => [s.key, s.act])).toEqual([
			['booked', 'email'],
			['reminder-confirmed', 'mark']
		]);
	});

	test('a missing link, a missing email, an unknown or doubled name hold the email back', () => {
		const people = [...peopleGrid(), ['Dee Twin', '', 'd1@example.com', `${LINK}-8`, ''], ['Dee Twin', '', 'd2@example.com', `${LINK}-9`, '']];
		const r = ['Lee Chen', 'Jo Park', 'Nobody Here', 'Dee Twin'].map((v) => shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', v, 'Tentative'));
		const p = plan({ shifts: r, now: now(TODAY, '09:00'), people });
		expect(p.steps.map((s: any) => [s.shiftRow, s.act, s.why])).toEqual([
			[2, 'hold', 'no-link'],
			[3, 'hold', 'no-email'],
			[4, 'hold', 'no-person'],
			[5, 'hold', 'two-people']
		]);
	});

	test('a template the app would not use holds that email and is reported; the others go on', () => {
		const p = plan({ shifts: rows().slice(0, 1), now: now(TODAY, '09:00'), over: { 'booked email': 'Hi {first name} {sheets link}' } });
		expect(p.steps.map((s: any) => [s.act, s.why])).toEqual([['hold', 'template']]);
		expect(p.problems.map((x: any) => x.kind)).toEqual(['unfit']);
		expect(p.problems[0].words).not.toContain('Sam');
	});

	test('the wrong account holds every email whose mode is on', () => {
		const p = plan({ shifts: rows().slice(0, 1), now: now(TODAY, '09:00'), sendAsOk: false });
		expect(p.steps.map((s: any) => [s.act, s.why])).toEqual([['hold', 'send-as']]);
	});

	test('a bad reminder time holds reminders and is reported', () => {
		const p = plan({ shifts: rows().slice(2, 3), now: now(TODAY, '18:00'), over: { 'reminder time': 'evening' }, done: { [core.emailsToken('b', shift({ date: '2026-12-11', volunteer: 'Max Ortiz' }))]: true } });
		expect(p.steps).toEqual([]);
		expect(p.problems.map((x: any) => x.kind)).toEqual(['reminder-time']);
	});

	test('a bad report time holds How did it go? and is reported', () => {
		const p = plan({ shifts: rows().slice(3, 4), now: now(TODAY, '18:00'), over: { 'report time': 'morning' } });
		expect(p.steps).toEqual([]);
		expect(p.problems.map((x: any) => x.kind)).toEqual(['report-time']);
	});

	test('the sheets line comes from the Sheet log row the Stack ID names', () => {
		const r = [shiftRow('2026-12-11', '10am', '12pm', 'Made-up Market', 'Max Ortiz', 'Tentative', 'S-7')];
		const stacks = core.emailsReadStacks({
			values: [
				['ID', 'Sheets', 'Plan to deliver', 'Who delivers', 'Deliver to', 'Delivered on'],
				['S-7', '20', '2026-12-10', 'Kit Runner', 'the market gate', '']
			]
		});
		const done = { [core.emailsToken('b', shift({ date: '2026-12-11', volunteer: 'Max Ortiz' }))]: true };
		const p = plan({ shifts: r, now: now(TODAY, '18:00'), stacks, done });
		expect(p.steps[0].mail.body).toContain('Kit drops off 20 sheets at the market gate on Thursday.');
		stacks['S-7'].delivered = '2026-12-10';
		const after = plan({ shifts: r, now: now(TODAY, '18:00'), stacks, done });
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

	test('A spot opened up goes to each typed name, for an open spot', () => {
		const p = core.emailsAskPlan(input({ shift: shift({ volunteer: '', status: '' }), names: 'alex kim, Jo Park, Nobody' }));
		expect(p.emails.map((e: any) => e.mail)).toEqual([
			{
				to: 'alex@example.com',
				subject: 'Can you take a spot at Made-up Market?',
				body: `Hi Alex. A spot opened up at Made-up Market, Saturday, December 12, 10 am to noon. Yes or no: ${LINK}-2`
			}
		]);
		expect(p.skipped).toEqual([
			{ name: 'Jo Park', why: 'no-email' },
			{ name: 'Nobody', why: 'no-person' }
		]);
	});

	test('A spot opened up refuses a booked row, a started shift and mode Off', () => {
		expect(core.emailsAskPlan(input({ shift: shift(), names: 'Alex Kim' })).error).toContain('has a volunteer');
		expect(core.emailsAskPlan(input({ shift: shift({ volunteer: '', date: '2026-12-09' }), names: 'Alex Kim' })).error).toContain('started');
		const off = input({ templates: core.emailsReadTemplates(templateGrid({})), shift: shift({ volunteer: '' }), names: 'Alex Kim' });
		expect(core.emailsAskPlan(off).error).toContain('Off');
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
		people?: unknown[][];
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
			Shifts: { values: [SHIFTS_HEADER, ...o.shifts] },
			People: { values: o.people ?? peopleGrid() },
			Places: { values: [['Name', 'Address'], ['Made-up Market', '1 Made-up St NW']] }
		};
		const writes: { row: number; col: number; value: unknown }[] = [];
		const noteWrites: { row: number; col: number; note: string }[] = [];
		const gmail: { kind: string; to: string; subject: string; body: string }[] = [];
		const mailed: { to: string; subject: string; body: string }[] = [];
		const logs: string[] = [];
		const alerts: string[] = [];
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
						if (name !== 'People') throw new Error('writes only People');
						writes.push({ row, col, value });
						t.values[row - 1][col - 1] = value;
					},
					getFormula: () => t.formulas?.[row - 1]?.[col - 1] ?? '',
					getNote: () => notesOf(t)[row - 1]?.[col - 1] ?? '',
					setNote: (note: string) => {
						noteWrites.push({ row, col, note });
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
			prompt: () => ({ getSelectedButton: () => 'OK', getResponseText: () => o.prompt ?? '' })
		};
		const trigger = (fn: string) => ({ getHandlerFunction: () => fn });
		const globals = {
			console: { log: (s: string) => logs.push(s) },
			LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
			SpreadsheetApp: { getActiveSpreadsheet: () => ss, flush: () => {}, getUi: () => ui },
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
						events.push(`record ${k}`);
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
		return { ctx, tabs, writes, noteWrites, gmail, mailed, logs, alerts, events, props };
	}

	const booked = () => [shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', 'Tentative')];
	const SECRETS = ['Alex', 'Kim', 'Sam', 'Rivera', 'example.com', LINK, 'Made-up Market'];

	test('Draft drafts once, adds the chip and a dated note, records it, and logs no cell value', () => {
		const f = fakes({ templates: templateGrid({ booked: 'Draft' }), shifts: booked() });
		f.ctx.runEmails();
		f.ctx.runEmails();
		expect(f.gmail).toHaveLength(1);
		expect(f.gmail[0]).toMatchObject({ kind: 'draft', to: 'alex@example.com', subject: "You're booked: Made-up Market, Dec 12" });
		expect(f.gmail[0].body).not.toContain('[');
		expect(f.writes).toEqual([{ row: 3, col: 5, value: '4 Booked' }]);
		expect(f.noteWrites).toEqual([{ row: 3, col: 5, note: '4 Booked drafted 2026-12-10' }]);
		expect(Object.keys(f.props)).toEqual(['emailsDone:2026-12-12']);
		const log = f.logs.join('\n');
		for (const s of SECRETS) expect(log).not.toContain(s);
		expect(f.mailed).toEqual([]);
	});

	test('the chip keeps the Welcome chip and the note keeps earlier lines', () => {
		const people = peopleGrid();
		people[1][4] = 'Welcome';
		const r = [shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Sam Rivera', 'Confirmed')];
		const f = fakes({ templates: templateGrid({ booked: 'Send' }), shifts: r, people });
		f.tabs.People.notes = people.map(() => ['', '', '', '', '']);
		f.tabs.People.notes[1][4] = 'Welcome sent 2026-12-01';
		f.ctx.runEmails();
		expect(f.gmail.map((g) => g.kind)).toEqual(['sent']);
		expect(f.tabs.People.values[1][4]).toBe('Welcome, 4 Booked');
		expect(f.tabs.People.notes[1][4]).toBe('Welcome sent 2026-12-01\n4 Booked sent 2026-12-10');
	});

	test('mode Off sends and drafts nothing, writes no chip, and records what was due', () => {
		const f = fakes({ templates: templateGrid({}), shifts: booked() });
		f.ctx.runEmails();
		expect([f.gmail, f.writes, f.noteWrites, f.mailed]).toEqual([[], [], [], []]);
		expect(f.props['emailsDone:2026-12-12']).toMatch(/^b\./);
		// Switching it on later does not email what was due while it was Off.
		f.tabs['Email templates'].values = templateGrid({ booked: 'Send' });
		f.ctx.runEmails();
		expect(f.gmail).toEqual([]);
	});

	test('a missing link holds the email back: no email, no chip, no record, and it goes once the link is there', () => {
		const people = peopleGrid();
		people[2][3] = '';
		const f = fakes({ templates: templateGrid({ booked: 'Draft' }), shifts: booked(), people });
		f.ctx.runEmails();
		expect([f.gmail, f.writes]).toEqual([[], []]);
		expect(f.props).toEqual({});
		expect(f.logs.join('\n')).toContain('Shifts rows 2');
		f.tabs.People.values[2][3] = `${LINK}-2`;
		f.ctx.runEmails();
		expect(f.gmail).toHaveLength(1);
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
		const r = [...booked(), shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Max Ortiz', 'Tentative')];
		const f = fakes({ templates: templateGrid({ booked: 'Send' }), shifts: r, failOn: 'alex@example.com' });
		f.ctx.runEmails();
		expect(f.gmail.map((g) => g.to)).toEqual(['max@example.com']);
		expect(f.props['emailsDone:2026-12-12'].split(',')).toHaveLength(1);
		expect(f.mailed[0].body).toContain('Shifts rows 2');
		expect(f.logs.join('\n')).not.toContain('example.com');
	});

	test('the edit trigger acts only on Shifts', () => {
		const f = fakes({ templates: templateGrid({ booked: 'Draft' }), shifts: booked() });
		f.ctx.onEditEmails({ range: { getSheet: () => ({ getName: () => 'People' }) } });
		expect(f.gmail).toEqual([]);
		f.ctx.onEditEmails({ range: { getSheet: () => ({ getName: () => 'Shifts' }) } });
		expect(f.gmail).toHaveLength(1);
	});

	test('records for old shift dates are dropped', () => {
		const f = fakes({ templates: templateGrid({}), shifts: [], props: { 'emailsDone:2026-11-01': 'b.x', 'emailsDone:2026-12-01': 'b.y', welcomeBaselineDone: '2026-12-01' } });
		f.ctx.runEmails();
		expect(Object.keys(f.props).sort()).toEqual(['emailsDone:2026-12-01', 'welcomeBaselineDone']);
	});

	test('installEmailTriggers: the baseline records every due email before any trigger, emails nobody, then sets only its own triggers', () => {
		const r = [...booked(), shiftRow('2026-12-09', '10am', '12pm', 'Made-up Market', 'Sam Rivera', 'Confirmed')];
		const f = fakes({ templates: templateGrid({ booked: 'Send', report: 'Send' }), shifts: r });
		f.ctx.installEmailTriggers();
		expect([f.gmail, f.writes, f.mailed]).toEqual([[], [], []]);
		expect(f.props.emailsBaselineDone).toBe(TODAY);
		expect(f.events).toEqual([
			'record emailsDone:2026-12-12',
			'record emailsDone:2026-12-09',
			'record emailsBaselineDone',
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
		expect(f.events.filter((e) => e.startsWith('record'))).toEqual([]);
	});

	test('the menu: A spot opened up on a selected open Shifts row', () => {
		const r = [shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', '', '')];
		const f = fakes({ templates: templateGrid({ ask: 'Draft' }), shifts: r, active: { tab: 'Shifts', row: 2 }, prompt: 'Alex Kim, Max Ortiz' });
		f.ctx.emailsAskSelected();
		expect(f.gmail.map((g) => [g.kind, g.to])).toEqual([
			['draft', 'alex@example.com'],
			['draft', 'max@example.com']
		]);
		expect(f.tabs.People.values[2][4]).toBe('Spot opened');
		expect(f.tabs.People.values[5][4]).toBe('Spot opened');
		for (const s of SECRETS) expect(f.logs.join('\n')).not.toContain(s);
	});

	test('the menu: nothing goes when the organizer says no, or the mode is Off, or the selection is on another tab', () => {
		const r = [shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', '', '')];
		const no = fakes({ templates: templateGrid({ ask: 'Draft' }), shifts: r, active: { tab: 'Shifts', row: 2 }, prompt: 'Alex Kim', yes: false });
		no.ctx.emailsAskSelected();
		const off = fakes({ templates: templateGrid({}), shifts: r, active: { tab: 'Shifts', row: 2 }, prompt: 'Alex Kim' });
		off.ctx.emailsAskSelected();
		const wrong = fakes({ templates: templateGrid({ ask: 'Draft' }), shifts: r, active: { tab: 'People', row: 2 }, prompt: 'Alex Kim' });
		wrong.ctx.emailsAskSelected();
		for (const f of [no, off, wrong]) expect([f.gmail, f.writes]).toEqual([[], []]);
		expect(off.alerts[0]).toContain('Off');
	});

	test('the menu: Your scheduling link on selected People rows', () => {
		const f = fakes({ templates: templateGrid({ link: 'Send' }), shifts: [], active: { tab: 'People', row: 2, rows: 3 } });
		f.ctx.emailsLinkSelected();
		expect(f.gmail.map((g) => [g.kind, g.to])).toEqual([
			['sent', 'sam@example.com'],
			['sent', 'alex@example.com']
		]);
		expect(f.gmail[0].body).toBe(`Hi Sam. Your page: ${LINK}`);
		expect(f.tabs.People.values[1][4]).toBe('Welcome, Scheduling link');
		expect(f.alerts.join('\n')).toContain('Jo Park: no email address on People');
	});

	test('emailsMenuItems_ adds a separator and the two items', () => {
		const calls: string[] = [];
		const menu: any = {
			addSeparator: () => (calls.push('---'), menu),
			addItem: (_label: string, fn: string) => (calls.push(fn), menu)
		};
		f0().ctx.emailsMenuItems_(menu);
		expect(calls).toEqual(['---', 'emailsAskSelected', 'emailsLinkSelected']);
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
