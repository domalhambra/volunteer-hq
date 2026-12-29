/* eslint-disable @typescript-eslint/no-explicit-any */
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, test } from 'vitest';
import { checkTemplate, defaultTemplates, renderTemplate, type FillIn, type TemplateKey } from '../../src/lib/schedule/templates';
import { dateWords, shortDateWords, timeWords, weekdayWords } from '../../src/lib/schedule/dates';

/* The workbook email sender, run in Node. Every row here is made up. */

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
function templateGrid(modes: Record<string, string> = {}, over: Record<string, unknown> = {}) {
	const rows: Record<string, unknown> = {
		'booked subject': "You're booked: {place}, {date}",
		'booked email': "Hi {first name}. You're booked.\n\n{shift}\n\n[Lea: the before-your-shift list goes here]\n\nYour shifts, any time: {your link}",
		'booked-scheduled subject': "You're booked: {place}, {date}",
		'booked-scheduled email': "Hi {first name}. You're booked.\n\n{shift}\n\nYour sheets are scheduled.\n{sheets line}\n\nYour shifts, any time: {your link}",
		'reminder subject': 'See you tomorrow at {place}',
		'reminder email': 'Hi {first name}. See you tomorrow.\n\n{shift}\n\n{sheets line}\n\n{with line}\n\nPlans changed? Tap here: {your link}',
		'report subject': 'Signed sheets pickup and quick report: {place}, {date}',
		'report email':
			'Hi {first name},\n\nThank you for petitioning at {place} on {date}.\n\n' +
			'Please take a minute to schedule pickup of your signed sheets and send a short shift report here:\n{report link}\n\n' +
			"We'll ask whether you made it to your shift, about how many signatures you collected, and how we should get your signed sheets back.\n\n" +
			'Thanks,\nMade-up Group',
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
	return [['', 'Email templates', ''], ...Object.entries(rows).map(([k, v]) => [k, '', v])];
}

const ALL_DRAFT = { booked: 'Draft', reminder: 'Draft', report: 'Draft' };

const peopleGrid = () => [
	PEOPLE_HEADER,
	['Sam Rivera', 'Onboarding call done', 'sam@example.com', LINK, 'Welcome', 'p-1'],
	['Alex Kim', 'Onboarding call done', 'alex@example.com', `${LINK}-2`, '', 'p-2'],
	['Jo Park', 'Onboarding call done', '', `${LINK}-3`, '', 'p-3'],
	['Lee Chen', 'Onboarding call done', 'lee@example.com', '', '', 'p-4'],
	['Max Ortiz', 'Onboarding call done', 'max@example.com', `${LINK}-5`, '', 'p-5']
];

function plan(o: { shifts: unknown[][]; now: { date: string; minutes: number }; modes?: Record<string, string>; over?: Record<string, string>; baseline?: boolean; sendAsOk?: boolean; fromAddressOk?: boolean; people?: unknown[][]; stacks?: unknown; header?: string[]; shiftNotes?: string[][] }) {
	const grid = [o.header ?? SHIFTS_HEADER, ...o.shifts];
	return core.emailsPlan({
		templates: core.emailsReadTemplates(templateGrid(o.modes ?? ALL_DRAFT, o.over)),
		shifts: core.emailsReadShifts({ values: grid, display: grid.map((r) => r.map(String)), notes: o.shiftNotes }),
		people: core.emailsReadPeople(o.people ?? peopleGrid()),
		addresses: { 'made-up market': '1 Made-up St NW' },
		stacks: o.stacks ?? {},
		now: o.now,
		sendAsOk: o.sendAsOk ?? true,
		fromAddressOk: o.fromAddressOk ?? true,
		baseline: o.baseline ?? false
	});
}

describe('words match the app', () => {
	test.each([
		['2026-12-04', 'Friday, December 4th'],
		['2026-01-01', 'Thursday, January 1st'],
		['2027-02-28', 'Sunday, February 28th'],
		['2026-03-08', 'Sunday, March 8th']
	])('%s', (iso, fullDate) => {
		expect(core.emailsDateWords(iso)).toBe(fullDate);
		expect(core.emailsShortDateWords(iso)).toBe(shortDateWords(iso));
		expect(core.emailsWeekdayWords(iso)).toBe(weekdayWords(iso));
	});
	test.each([
		['2026-12-01', 'December 1st'],
		['2026-12-02', 'December 2nd'],
		['2026-12-03', 'December 3rd'],
		['2026-12-04', 'December 4th'],
		['2026-12-10', 'December 10th'],
		['2026-12-11', 'December 11th'],
		['2026-12-12', 'December 12th'],
		['2026-12-13', 'December 13th'],
		['2026-12-21', 'December 21st'],
		['2026-12-22', 'December 22nd'],
		['2026-12-23', 'December 23rd'],
		['2026-12-31', 'December 31st']
	])('%s ordinal month and day is %s', (iso, expected) => {
		expect(core.emailsMonthOrdinalWords(iso)).toBe(expected);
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
	test('each email has its own mode row, booked-scheduled inherits booked mode, and a missing or unknown mode is Off', () => {
		const t = core.emailsReadTemplates(templateGrid({ booked: 'Send', report: 'sending' }));
		expect(t.emails.booked.mode).toBe('send');
		expect(t.emails['booked-scheduled'].mode).toBe('send');
		expect(t.emails.report.mode).toBe('off');
		expect(t.emails.reminder.mode).toBe('off');
		expect(t.sendAs).toBe('organizer@example.com');
		expect(t.fromAddress).toBe('');
		expect(t.fromName).toBe('');
		expect(core.emailsReadTemplates(templateGrid({}, { 'from address': '  volunteers@example.com  ' })).fromAddress).toBe('volunteers@example.com');
		expect(core.emailsReadTemplates(templateGrid({}, { 'from name': '  Volunteer for Ankit  ' })).fromName).toBe('Volunteer for Ankit');
		expect(core.emailsReadTemplates(templateGrid({}, { 'from name': '   ' })).fromName).toBe('');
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
		['report', 'Pickup: {place}, {date}', 'Hi {first name} on {date} {report link}'],
		['booked-scheduled', 'Booked: {place}', 'Hi {first name}. {shift}\n{sheets line}\n[a note]'],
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
		expect({ subject: ours.subject, body: ours.body }).toEqual({ subject: app.subject, body: app.body });
		expect(ours.html).toContain('<p>Hi Sam.</p>');
		expect(ours.body).not.toContain('Lea');
		expect(ours.body).not.toContain('[');
	});

	test('a link fill-in with no value holds the email back, as the app does', () => {
		expect(core.emailsRender('Hi', 'Page: {your link}', { 'your link': '' })).toBeNull();
		expect(renderTemplate({ subject: 'Hi', body: 'Page: {your link}' }, { 'your link': '' })).toBeNull();
		expect(core.emailsRender('Hi', 'No link here', { 'your link': '' })).toEqual({
			subject: 'Hi',
			body: 'No link here',
			html: '<p>No link here</p>'
		});
	});

	test('every default template renders the same plain text as before and html is present for every email', () => {
		const defaults = defaultTemplates('Made-up Group');
		const values: Partial<Record<FillIn, string | null>> = {
			'first name': 'Jordan',
			shift: 'Saturday, December 12th\n1 to 3 pm\nFixture Park\n100 Example St NW',
			place: 'Fixture Park',
			date: 'December 12th',
			day: 'Saturday',
			time: '1 to 3 pm',
			'start time': '1 pm',
			when: 'on Saturday',
			'your link': LINK,
			'yes or no link': LINK,
			'form link': `${LINK}/form`,
			'sheets link': `${LINK}/sheets`,
			'report link': `${LINK}/report`,
			'sheets line': 'Kit drops off 5 sheets at the gate on Friday.',
			'with line': "You'll be with Alex.",
			'old shift': 'Fixture Park, December 12th, 1 to 3 pm',
			'new shift': "Now you're at:\n\nSunday, December 13th\n1 to 3 pm\nFixture Park",
			week: 'Dec 12 to Dec 18',
			schedule: 'Saturday, December 12th\n  1 to 3 pm Fixture Park'
		};
		for (const [key, tpl] of Object.entries(defaults)) {
			const app = renderTemplate(tpl, values)!;
			const rendered =
				key === 'welcome'
					? core.fillWelcome(tpl.subject, tpl.body, { name: 'Jordan Lee', link: LINK })
					: core.emailsRender(tpl.subject, tpl.body, values);
			expect(rendered, key).not.toBeNull();
			expect(rendered.subject, key).toBe(app.subject);
			expect(rendered.body, key).toBe(app.body);
			expect(typeof rendered.html, key).toBe('string');
			expect(rendered.html.length, key).toBeGreaterThan(0);
		}
	});

	test('app and script strip the same marks', () => {
		const tpl = {
			subject: '**Important**: _{place}_ 5 \\* 3',
			body: 'Hi **{first name}**.\n\n- Bring _water_\n- Check snake_case and \\_keep\\_\n- Visit https://forms.gle/a_b_c\n\nWrite first_last@example.com.'
		};
		const values: Partial<Record<FillIn, string | null>> = {
			'first name': 'A*B <Co> & Sons',
			place: 'Fixture Park',
			'your link': LINK
		};
		const app = renderTemplate(tpl, values)!;
		const script = core.emailsRender(tpl.subject, tpl.body, values);
		expect(app.subject).toBe(script.subject);
		expect(app.body).toBe(script.body);
		expect(script.html).toContain('<strong>A*B &lt;Co&gt; &amp; Sons</strong>');
		expect(script.html).toContain('<ul><li>Bring <em>water</em></li>');
		expect(script.html).toContain('<a href="https://forms.gle/a_b_c">https://forms.gle/a_b_c</a>');
		expect(script.html).toContain('first_last@example.com');
	});
});

describe('status words', () => {
	test('held: a name plus Tentative or either confirmed value; plain Confirmed is not held (D9-36)', () => {
		for (const status of ['tentative', 'confirmed, sheets scheduled', 'confirmed with sheets']) {
			expect(core.emailsHeld_(shift({ status }))).toBe(true);
		}
		for (const status of ['confirmed', 'asked', 'went', 'no-show', 'cancelled', 'rescheduled', ''])
			expect(core.emailsHeld_(shift({ status }))).toBe(false);
		expect(core.emailsHeld_(shift({ volunteer: '' }))).toBe(false);
	});

	test('confirmed: held and one of the two confirmed values (D9-36)', () => {
		for (const status of ['confirmed, sheets scheduled', 'confirmed with sheets'])
			expect(core.emailsConfirmed_(shift({ status }))).toBe(true);
		for (const status of ['confirmed', 'tentative', 'went', 'asked']) expect(core.emailsConfirmed_(shift({ status }))).toBe(false);
		expect(core.emailsConfirmed_(shift({ status: 'confirmed with sheets', volunteer: '' }))).toBe(false);
	});

	test('a status cell is read trimmed, case ignored, inner spaces made one', () => {
		const grid = [SHIFTS_HEADER, shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Sam Rivera', '  CONFIRMED,  sheets   Scheduled ')];
		const [s] = core.emailsReadShifts({ values: grid, display: grid.map((r) => r.map(String)) });
		expect(core.emailsConfirmed_(s)).toBe(true);
	});
});

describe('when each email is due', () => {
	test("You're booked: every held spot whose shift has not started, Tentative too (2026-12-23)", () => {
		const n = now(TODAY, '09:00');
		const c = { status: 'confirmed with sheets' };
		expect(core.emailsBookedDue(shift(c), n)).toBe(true);
		expect(core.emailsBookedDue(shift({ status: 'confirmed, sheets scheduled' }), n)).toBe(true);
		expect(core.emailsBookedDue(shift({ status: 'tentative' }), n)).toBe(true);
		expect(core.emailsBookedDue(shift({ status: 'tentative', date: TODAY, start: '08:00' }), n)).toBe(false);
		expect(core.emailsBookedDue(shift({ status: 'tentative', volunteer: '' }), n)).toBe(false);
		expect(core.emailsBookedDue(shift({ status: 'confirmed' }), n)).toBe(false);
		expect(core.emailsBookedDue(shift({ ...c, date: TODAY, start: '10:00' }), n)).toBe(true);
		expect(core.emailsBookedDue(shift({ ...c, date: TODAY, start: '08:00' }), n)).toBe(false);
		expect(core.emailsBookedDue(shift({ ...c, date: '2026-12-09' }), n)).toBe(false);
		for (const status of ['asked', 'cancelled', 'rescheduled', 'went', 'no-show', ''])
			expect(core.emailsBookedDue(shift({ status }), n)).toBe(false);
		expect(core.emailsBookedDue(shift({ ...c, volunteer: '' }), n)).toBe(false);
	});

	test('which words: Confirmed with sheets gets booked; Tentative and sheets scheduled still need sheets', () => {
		expect(core.emailsBookedKey_(shift({ status: 'confirmed with sheets' }))).toBe('booked');
		expect(core.emailsBookedKey_(shift({ status: 'confirmed, sheets scheduled' }))).toBe('booked-scheduled');
		expect(core.emailsBookedKey_(shift({ status: 'tentative' }))).toBe('booked-scheduled');
	});

	test('the reminder: every held spot, Tentative too (2026-12-23), the day before, from the reminder time to midnight', () => {
		const s = shift({ date: '2026-12-11', status: 'confirmed with sheets' });
		expect(core.emailsReminderDue(s, now(TODAY, '16:59'), 17 * 60)).toBe(false);
		expect(core.emailsReminderDue(s, now(TODAY, '17:00'), 17 * 60)).toBe(true);
		expect(core.emailsReminderDue(s, now(TODAY, '23:59'), 17 * 60)).toBe(true);
		for (const status of ['confirmed, sheets scheduled', 'confirmed with sheets'])
			expect(core.emailsReminderDue({ ...s, status }, now(TODAY, '18:00'), 17 * 60)).toBe(true);
		expect(core.emailsReminderDue({ ...s, status: 'tentative' }, now(TODAY, '18:00'), 17 * 60)).toBe(true);
		expect(core.emailsReminderDue(s, now('2026-12-11', '08:00'), 17 * 60)).toBe(false);
		expect(core.emailsReminderDue(shift({ date: '2026-12-12', status: 'confirmed with sheets' }), now(TODAY, '18:00'), 17 * 60)).toBe(false);
		expect(core.emailsReminderDue({ ...s, status: 'went' }, now(TODAY, '18:00'), 17 * 60)).toBe(false);
	});

	test('How did it go?: when the shift ends (or start + 3h), then from report time on days 2 to 5, while not Went or No-show', () => {
		const s = shift({ date: TODAY, start: '09:00', end: '15:00', status: 'confirmed with sheets' });
		const at9 = 9 * 60;
		expect(core.emailsReportDue(s, now(TODAY, '14:59'), at9)).toBe(false);
		expect(core.emailsReportDue(s, now(TODAY, '15:00'), at9)).toBe(true);
		const noEnd = shift({ date: TODAY, start: '10:00', end: '', status: 'confirmed with sheets' });
		expect(core.emailsReportDue(noEnd, now(TODAY, '12:59'), at9)).toBe(false);
		expect(core.emailsReportDue(noEnd, now(TODAY, '13:00'), at9)).toBe(true);
		const yesterday = shift({ date: '2026-12-09', start: '09:00', end: '15:00', status: 'confirmed with sheets' });
		expect(core.emailsReportDue(yesterday, now(TODAY, '08:59'), at9)).toBe(false);
		expect(core.emailsReportDue(yesterday, now(TODAY, '09:00'), at9)).toBe(true);
		// Days 2 to 5, on a shift after the fresh start (B16, test below), so only the window decides.
		const later = shift({ date: '2026-12-11', start: '09:00', end: '15:00', status: 'confirmed with sheets' });
		expect(core.emailsReportDue(later, now('2026-12-13', '06:00'), at9)).toBe(true);
		expect(core.emailsReportDue(later, now('2026-12-16', '23:00'), at9)).toBe(true);
		expect(core.emailsReportDue(later, now('2026-12-17', '09:00'), at9)).toBe(false);
		const next = now('2026-12-12', '10:00');
		expect(core.emailsReportDue({ ...later, status: 'went' }, next, at9)).toBe(false);
		expect(core.emailsReportDue({ ...later, status: 'no-show' }, next, at9)).toBe(false);
		expect(core.emailsReportDue({ ...later, status: 'cancelled' }, next, at9)).toBe(false);
		expect(core.emailsReportDue({ ...later, status: 'confirmed with sheets' }, next, at9)).toBe(true);
		expect(core.emailsReportDue({ ...later, status: 'confirmed, sheets scheduled' }, next, at9)).toBe(true);
	});

	test('How did it go?: Tentative spots get it too (2026-12-23), but never an open spot, Went, No-show or Cancelled', () => {
		const at9 = 9 * 60;
		const past = shift({ date: '2026-12-11', start: '09:00', end: '15:00', status: 'tentative' });
		expect(core.emailsReportDue(past, now('2026-12-11', '14:59'), at9)).toBe(false);
		expect(core.emailsReportDue(past, now('2026-12-11', '15:00'), at9)).toBe(true);
		expect(core.emailsReportDue(past, now('2026-12-16', '10:00'), at9)).toBe(true);
		expect(core.emailsReportDue(past, now('2026-12-17', '10:00'), at9)).toBe(false);
		expect(core.emailsReportDue({ ...past, volunteer: '' }, now('2026-12-12', '10:00'), at9)).toBe(false);
		for (const status of ['went', 'no-show', 'cancelled', 'rescheduled'])
			expect(core.emailsReportDue({ ...past, status }, now('2026-12-12', '10:00'), at9)).toBe(false);
	});

	test('How did it go?: never for a shift dated before 11 December 2026, once that day has come (B16)', () => {
		const at9 = 9 * 60;
		expect(core.EMAILS_REPORTS_FROM).toBe('2026-12-11');
		const dec10 = shift({ date: '2026-12-10', start: '09:00', end: '12:00', status: 'confirmed with sheets' });
		// The evening of the 10th, before the fresh start: it still goes, as it did then.
		expect(core.emailsReportDue(dec10, now('2026-12-10', '18:00'), at9)).toBe(true);
		// From the 11th, within the 5 days that would have allowed it: never.
		expect(core.emailsReportDue(dec10, now('2026-12-11', '09:00'), at9)).toBe(false);
		expect(core.emailsReportDue(shift({ date: '2026-12-07', status: 'confirmed with sheets' }), now('2026-12-12', '10:00'), at9)).toBe(false);
		// The 11th itself and after: as before.
		const dec11 = shift({ date: '2026-12-11', start: '09:00', end: '12:00', status: 'confirmed with sheets' });
		expect(core.emailsReportDue(dec11, now('2026-12-11', '12:00'), at9)).toBe(true);
		expect(core.emailsReportDue(dec11, now('2026-12-12', '09:00'), at9)).toBe(true);
	});
});

describe('the merged reminder', () => {
	test('reminder-confirmed is gone from the kinds and the run; booked-scheduled runs with booked', () => {
		expect(Object.keys(core.EMAILS_KINDS)).not.toContain('reminder-confirmed');
		expect([...core.EMAILS_AUTO]).toEqual(['booked', 'booked-scheduled', 'reminder', 'report']);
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
		const r = (sent: string) => [shiftRow('2026-12-11', '7pm', '9pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, '', sent)];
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
		const row = ['2026-12-11', '7pm', '9pm', '', 'Made-up Market', '1 of 1', 'Alex Kim', WITH_SHEETS, '', ''];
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

	test('a Sheet log row with Sheets 0 never moves its shift, even with a date and a deliverer still filled', () => {
		const zero = core.emailsReadStacks({
			values: [
				['ID', 'Sheets', 'Drop-off/pickup scheduled', 'Who delivers', 'Handoff location', 'Delivered on'],
				['S-1', '0', '2026-12-11', 'Kit Runner', 'the market gate', ''],
				['S-2', ' 00 ', '2026-12-11', '', '', '']
			]
		});
		const rows = [
			shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Sam Rivera', 'Tentative', 'S-1'),
			shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', 'Tentative', 'S-2')
		];
		expect(core.emailsConfirmMoves(read(rows), zero, now(TODAY, '09:00'))).toEqual([]);
	});

	test('sheet log with the new header names reads the same as the old', () => {
		const rows = [
			shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Sam Rivera', 'Tentative', 'S-1'),
			shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', 'Tentative', 'S-2')
		];
		const body = [
			['S-1', '20', '2026-12-11', 'Kit Runner', 'the market gate', ''],
			['S-2', '0', '2026-12-11', '', '', '']
		];
		const tail = ['Who delivers', 'Handoff location', 'Delivered on'];
		const oldNames = core.emailsReadStacks({ values: [['ID', 'Sheets', 'Drop-off/pickup scheduled', ...tail], ...body] });
		const newNames = core.emailsReadStacks({ values: [['ID', 'Blank sheets needed', 'Blank sheets handoff date', ...tail], ...body] });
		const mixed = core.emailsReadStacks({ values: [['ID', 'Blank sheets needed', 'Drop-off/pickup scheduled', ...tail], ...body] });
		expect(newNames).toEqual(oldNames);
		expect(mixed).toEqual(oldNames);
		expect(core.emailsConfirmMoves(read(rows), newNames, now(TODAY, '09:00'))).toEqual([2]);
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
		const r = rows();
		r[1] = shiftRow('2026-12-11', '7pm', '9pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS);
		const p = plan({ shifts: r, now: now(TODAY, '18:00'), modes: { booked: 'Send', reminder: 'Send', report: 'Send' }, baseline: true, sendAsOk: false });
		expect(p.steps.map((s: any) => [s.key, s.chip, s.shiftRow, s.act, s.outcome])).toEqual([
			['booked-scheduled', 'Confirmation', 2, 'mark', 'not sent, baseline'],
			['booked', 'Confirmation', 3, 'mark', 'not sent, baseline'],
			['reminder', 'Day-before', 3, 'mark', 'not sent, baseline'],
			['booked-scheduled', 'Confirmation', 4, 'mark', 'not sent, baseline'],
			['reminder', 'Day-before', 4, 'mark', 'not sent, baseline'],
			['report', 'After-shift', 5, 'mark', 'not sent, baseline']
		]);
	});

	test('in Draft, each due email is planned with its words; Tentative gets the reminder too (2026-12-23)', () => {
		const r = rows();
		r[1][SENT_COL - 1] = 'Confirmation';
		const p = plan({ shifts: r, now: now(TODAY, '18:00') });
		const byKey = Object.fromEntries(p.steps.map((s: any) => [`${s.key}:${s.shiftRow}`, s]));
		expect(Object.keys(byKey)).toEqual(['booked-scheduled:2', 'reminder:3', 'booked-scheduled:4', 'reminder:4', 'report:5']);
		// Row 4 is Tentative and booked in this run, so its reminder is only marked: You're booked already says it.
		expect([byKey['reminder:4'].act, byKey['reminder:4'].outcome]).toEqual(['mark', 'not sent, booked late']);
		expect(byKey['reminder:3'].mail).toMatchObject({
			to: 'alex@example.com',
			subject: 'See you tomorrow at Made-up Market',
			body: `Hi Alex. See you tomorrow.\n\nFriday, December 11th\n10 am to noon\nMade-up Market\n1 Made-up St NW\n\nYou'll be with Max.\n\nPlans changed? Tap here: ${LINK}-2`
		});
		expect(byKey['reminder:3'].mail.html).toContain('<p>Hi Alex. See you tomorrow.</p>');
		expect(byKey['report:5'].mail).toMatchObject({
			to: 'sam@example.com',
			subject: 'Signed sheets pickup and quick report: Made-up Market, Wednesday, December 9th',
			body:
				'Hi Sam,\n\nThank you for petitioning at Made-up Market on Wednesday, December 9th.\n\n' +
				`Please take a minute to schedule pickup of your signed sheets and send a short shift report here:\n${LINK}\n\n` +
				"We'll ask whether you made it to your shift, about how many signatures you collected, and how we should get your signed sheets back.\n\n" +
				'Thanks,\nMade-up Group'
		});
		expect(byKey['report:5'].mail.html).toContain('<p>Thanks,<br>Made-up Group</p>');
	});

	test('Confirmed, sheets scheduled sends booked-scheduled with sheets line, and Confirmation chip stops re-sending on Confirmed with sheets', () => {
		const r = [shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Sam Rivera', SCHEDULED, 'S-7')];
		const stacks = core.emailsReadStacks({
			values: [
				['ID', 'Sheets', 'Drop-off/pickup scheduled', 'Who delivers', 'Handoff location', 'Delivered on'],
				['S-7', '10', '2026-12-11', 'Volunteer picks up', 'Library steps', '']
			]
		});
		const p = plan({ shifts: r, now: now(TODAY, '09:00'), stacks });
		expect(p.steps.map((s: any) => [s.key, s.chip, s.act])).toEqual([['booked-scheduled', 'Confirmation', 'email']]);
		expect(p.steps[0].mail.body).toContain('Your sheets are scheduled.');
		expect(p.steps[0].mail.body).toContain('Your sheet pickup is scheduled for Friday at Library steps.');
		// Once Confirmation is stamped, switching Status to Confirmed with sheets never sends a second confirmation.
		const after = [shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Sam Rivera', WITH_SHEETS, 'S-7', 'Confirmation')];
		expect(plan({ shifts: after, now: now(TODAY, '09:00'), stacks }).steps).toEqual([]);
	});

	test("You're booked leaves out [bracketed] lines", () => {
		const p = plan({ shifts: confirmedLater(), now: now(TODAY, '09:00') });
		expect(p.steps[0].mail).toMatchObject({
			to: 'sam@example.com',
			subject: "You're booked: Made-up Market, December 12th",
			body: `Hi Sam. You're booked.\n\nSaturday, December 12th\n10 am to noon\nMade-up Market\n1 Made-up St NW\n\nYour shifts, any time: ${LINK}`
		});
		expect(p.steps[0].mail.html).toContain('<p>Hi Sam. You\'re booked.</p>');
	});

	test("a Tentative booking gets You're booked for someone who needs sheets, once, with no handoff date (2026-12-23)", () => {
		const row = (status: string, sent = '') => [shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Sam Rivera', status, 'S-7', sent)];
		const stacks = (date: string) =>
			core.emailsReadStacks({
				values: [
					['ID', 'Sheets', 'Drop-off/pickup scheduled', 'Who delivers', 'Handoff location', 'Delivered on'],
					['S-7', '10', date, '', '', '']
				]
			});
		const p = plan({ shifts: row('Tentative'), now: now(TODAY, '09:00'), stacks: stacks('') });
		expect(p.steps.map((s: any) => [s.key, s.chip, s.act])).toEqual([['booked-scheduled', 'Confirmation', 'email']]);
		expect(p.steps[0].mail.to).toBe('sam@example.com');
		expect(p.steps[0].mail.body).not.toMatch(/\{|undefined|null/);
		// The handoff date later moves the row on, and sheets in hand after that: the chip is there, so nothing more goes.
		for (const status of [SCHEDULED, WITH_SHEETS])
			expect(plan({ shifts: row(status, 'Confirmation'), now: now(TODAY, '09:00'), stacks: stacks('2026-12-11') }).steps).toEqual([]);
	});

	test("a confirmed booking that arrives inside the reminder window (>24h out) gets You're booked, and its reminder is only marked", () => {
		const sevenPm = [shiftRow('2026-12-11', '7pm', '9pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS)];
		const p = plan({ shifts: sevenPm, now: now(TODAY, '18:00') });
		expect(p.steps.map((s: any) => [s.key, s.act, s.outcome])).toEqual([
			['booked', 'email', undefined],
			['reminder', 'mark', 'not sent, booked']
		]);
		// When You're booked does not go (here its mode is Off), the reminder goes when >24h out.
		const off = plan({ shifts: sevenPm, now: now(TODAY, '18:00'), modes: { reminder: 'Draft' } });
		expect(off.steps.map((s: any) => [s.key, s.act, s.outcome])).toEqual([
			['booked', 'mark', 'not sent, Off'],
			['reminder', 'email', undefined]
		]);
	});

	test('a Tentative shift booked days ahead gets the reminder, once', () => {
		const noteGrid = [Array(SHIFTS_HEADER.length).fill(''), Array.from({ length: SHIFTS_HEADER.length }, (_, i) => (i === SENT_COL - 1 ? 'Confirmation sent 2026-12-08 11:20' : ''))];
		const row = (sent: string) => [shiftRow('2026-12-11', '10am', '12pm', 'Made-up Market', 'Alex Kim', 'Tentative', '', sent)];
		const p = plan({ shifts: row('Confirmation'), now: now(TODAY, '18:00'), shiftNotes: noteGrid });
		expect(p.steps.map((s: any) => [s.key, s.act, s.mail?.to])).toEqual([['reminder', 'email', 'alex@example.com']]);
		expect(p.steps[0].mail.body).not.toMatch(/\{|undefined|null/);
		expect(plan({ shifts: row('Confirmation'), now: now(TODAY, '16:59'), shiftNotes: noteGrid }).steps).toEqual([]);
		expect(plan({ shifts: row('Confirmation, Day-before'), now: now(TODAY, '18:00'), shiftNotes: noteGrid }).steps).toEqual([]);
	});

	test('a booking made less than 24 hours before the shift start gets no day-before reminder, recorded as booked late', () => {
		const noteGrid = (note: string) => [Array(SHIFTS_HEADER.length).fill(''), Array.from({ length: SHIFTS_HEADER.length }, (_, i) => (i === SENT_COL - 1 ? note : ''))];
		const booked = (start: string, end: string) => [shiftRow('2026-12-11', start, end, 'Made-up Market', 'Alex Kim', WITH_SHEETS, '', 'Confirmation')];
		const acts = (p: any) => p.steps.map((s: any) => [s.key, s.act, s.outcome]);
		// Booked days ahead, with a time on the note: the reminder goes.
		expect(acts(plan({ shifts: booked('10am', '12pm'), now: now(TODAY, '18:00'), shiftNotes: noteGrid('Confirmation sent 2026-12-08 11:20') }))).toEqual([['reminder', 'email', undefined]]);
		// Booked at 9:00 the day before for an 8 am shift (23 hours): marked, not sent.
		const late = plan({ shifts: booked('8am', '10am'), now: now(TODAY, '18:00'), shiftNotes: noteGrid('Confirmation sent 2026-12-10 09:00') });
		expect(acts(late)).toEqual([['reminder', 'mark', 'not sent, booked late']]);
		expect(late.problems).toEqual([]);
		// Booked at 9:00 the day before for a 10 am shift (25 hours): the reminder goes.
		expect(acts(plan({ shifts: booked('10am', '12pm'), now: now(TODAY, '18:00'), shiftNotes: noteGrid('Confirmation sent 2026-12-10 09:00') }))).toEqual([['reminder', 'email', undefined]]);
		// A note line with a date only (written before times were kept): the time is unknown, so the reminder goes.
		expect(acts(plan({ shifts: booked('8am', '10am'), now: now(TODAY, '18:00'), shiftNotes: noteGrid('Confirmation sent 2026-12-10') }))).toEqual([['reminder', 'email', undefined]]);
		// No note line at all: unknown, so the reminder goes.
		expect(acts(plan({ shifts: booked('10am', '12pm'), now: now(TODAY, '18:00'), shiftNotes: noteGrid('') }))).toEqual([['reminder', 'email', undefined]]);
		// The last Confirmation line wins.
		expect(acts(plan({ shifts: booked('8am', '10am'), now: now(TODAY, '18:00'), shiftNotes: noteGrid('Confirmation sent 2026-12-01 10:00\nConfirmation drafted 2026-12-10 12:00') }))).toEqual([['reminder', 'mark', 'not sent, booked late']]);
		// First confirmed in this run, 16 hours out: You're booked goes and the reminder is marked booked late.
		const sixteenHours = [shiftRow('2026-12-11', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS)];
		expect(acts(plan({ shifts: sixteenHours, now: now(TODAY, '18:00') }))).toEqual([
			['booked', 'email', undefined],
			['reminder', 'mark', 'not sent, booked late']
		]);
		expect(acts(plan({ shifts: sixteenHours, now: now(TODAY, '18:00'), modes: { reminder: 'Draft' } }))).toEqual([
			['booked', 'mark', 'not sent, Off'],
			['reminder', 'mark', 'not sent, booked late']
		]);
		// A baseline run still marks it baseline.
		expect(acts(plan({ shifts: booked('8am', '10am'), now: now(TODAY, '18:00'), shiftNotes: noteGrid('Confirmation sent 2026-12-10 09:00'), baseline: true }))).toEqual([['reminder', 'mark', 'not sent, baseline']]);
	});

	test('the Confirmation note line keeps the time; other lines keep the date only', () => {
		expect(core.emailsNoteStamp('booked', now(TODAY, '09:05'))).toBe('2026-12-10 09:05');
		expect(core.emailsNoteStamp('booked-scheduled', now(TODAY, '14:30'))).toBe('2026-12-10 14:30');
		expect(core.emailsNoteStamp('reminder', now(TODAY, '18:00'))).toBe('2026-12-10');
		expect(core.emailsNoteStamp('report', now(TODAY, '18:00'))).toBe('2026-12-10');
		expect(core.emailsShiftNoteFor('booked', 'sent', '2026-12-10 09:05')).toBe('Confirmation sent 2026-12-10 09:05');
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

	test('nobody without a real web app link gets a shift email, even when its words use no link', () => {
		const people = [...peopleGrid(), ['Pat Soon', '', 'pat@example.com', 'link coming soon', '']];
		const r = ['Lee Chen', 'Pat Soon'].map((v) => shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', v, WITH_SHEETS));
		const p = plan({ shifts: r, now: now(TODAY, '09:00'), people, over: { 'booked email': 'Hi {first name}. {shift}' } });
		expect(p.steps.map((s: any) => [s.shiftRow, s.act, s.why])).toEqual([
			[2, 'hold', 'no-link'],
			[3, 'hold', 'no-link']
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
		const p = plan({ shifts: [shiftRow('2026-12-11', '10am', '12pm', 'Made-up Market', 'Max Ortiz', WITH_SHEETS, '', 'Confirmation')], now: now(TODAY, '18:00'), over: { 'reminder time': 'evening' } });
		expect(p.steps).toEqual([]);
		expect(p.problems.map((x: any) => x.kind)).toEqual(['reminder-time']);
	});

	test('a bad report time holds How did it go? and is reported', () => {
		const p = plan({ shifts: rows().slice(3, 4), now: now(TODAY, '18:00'), over: { 'report time': 'morning' } });
		expect(p.steps).toEqual([]);
		expect(p.problems.map((x: any) => x.kind)).toEqual(['report-time']);
	});

	test.each([
		['the new headers', ['ID', 'Sheets', 'Drop-off/pickup scheduled', 'Who delivers', 'Handoff location', 'Delivered on']]
	])('the sheets line comes from the Sheet log row the Stack ID names, under %s', (_name, header) => {
		const r = [shiftRow('2026-12-11', '10am', '12pm', 'Made-up Market', 'Max Ortiz', SCHEDULED, 'S-7', 'Confirmation')];
		const stacks = core.emailsReadStacks({ values: [header, ['S-7', '20', '2026-12-10', 'Kit Runner', 'the market gate', '']] });
		const p = plan({ shifts: r, now: now(TODAY, '18:00'), stacks });
		expect(p.steps[0].mail.body).toContain('Kit drops off 20 sheets at the market gate on Thursday.');
		stacks['S-7'].delivered = '2026-12-10';
		const after = plan({ shifts: r, now: now(TODAY, '18:00'), stacks });
		expect(after.steps[0].mail.body).not.toContain('drops off');
	});

	test('a Sheet log row with Sheets 0 gives no sheets line, though Who delivers is kept for telling the giver', () => {
		const header = ['ID', 'Sheets', 'Drop-off/pickup scheduled', 'Who delivers', 'Handoff location', 'Delivered on'];
		const stacks = core.emailsReadStacks({ values: [header, ['S-7', '0', '2026-12-10', 'Kit Runner', 'the market gate', '']] });
		const shift = { stackId: 'S-7' };
		expect(core.emailsSheetsLine(shift, stacks)).toBeNull();
		stacks['S-7'].who = 'Volunteer picks up';
		expect(core.emailsSheetsLine(shift, stacks)).toBeNull();
		stacks['S-7'].who = '';
		expect(core.emailsSheetsLine(shift, stacks)).toBeNull();
	});
});

describe('retired menu emails', () => {
	test('A spot opened up, Your scheduling link, and Lost link are gone', () => {
		expect(Object.keys(core.EMAILS_KINDS)).not.toContain('ask');
		expect(Object.keys(core.EMAILS_KINDS)).not.toContain('link');
		expect(Object.keys(core.EMAILS_KINDS)).not.toContain('lost-link');
		expect(core.emailsAskPlan).toBeUndefined();
		expect(core.emailsLinkPlan).toBeUndefined();
		expect(core.emailsLostLinkPlan).toBeUndefined();
		expect(core.emailsLostLinkHtml).toBeUndefined();
		expect(core.EMAILS_FILL_INS).not.toContain('long date');
	});

	test('a tab without lost-link rows reads without error', () => {
		const t = core.emailsReadTemplates(templateGrid(ALL_DRAFT));
		expect(t.emails['lost-link']).toBeUndefined();
		expect(t.emails.report.found).toBe(true);
	});
});

/* Main.js against fake Google services. */
describe('Main.js', () => {
	type Tab = { values: unknown[][]; display?: string[][]; notes?: string[][]; formulas?: string[][]; backgrounds?: string[][] };

	function fakes(o: {
		templates: unknown[][];
		templateDisplay?: string[][];
		shifts: unknown[][];
		shiftsHeader?: string[];
		people?: unknown[][];
		sheetLog?: unknown[][];
		now?: string;
		me?: string;
		aliases?: string[];
		sheetZone?: string;
		props?: Record<string, string>;
		baselineDone?: boolean;
		active?: { tab: string; row: number; rows?: number };
		prompt?: string;
		yes?: boolean;
		failOn?: string;
		failWriteOnRow?: number;
		failWrite?: (tab: string, row: number, col: number) => boolean;
		failOnFlush?: boolean;
		failSearch?: boolean;
		nowMs?: number;
		quota?: number;
		gmailMessages?: { to: string; subject: string; dateMs: number; isDraft: boolean }[];
		onBeforeRead?: (tab: string, row: number, col: number, rows: number, cols: number) => void;
		onBeforeSend?: (kind: string, to: string, subject: string) => void;
		onAfterSend?: (kind: string, to: string, subject: string) => void;
		dropTabs?: string[];
		withWelcomeMain?: boolean;
		spreadsheetId?: string;
		liveId?: string;
		auditSettings?: unknown[][];
	}) {
		const tabs: Record<string, Tab> = {
			'Email templates': { values: o.templates, display: o.templateDisplay },
			Shifts: { values: [o.shiftsHeader ?? SHIFTS_HEADER, ...o.shifts] },
			People: { values: o.people ?? peopleGrid() },
			Places: { values: [['Name', 'Address'], ['Made-up Market', '1 Made-up St NW']] }
		};
		if (o.sheetLog) tabs['Sheet log'] = { values: o.sheetLog };
		if (o.auditSettings) tabs['Audit settings'] = { values: o.auditSettings };
		for (const name of o.dropTabs ?? []) delete tabs[name];
		const writes: { tab: string; row: number; col: number; value: unknown }[] = [];
		const noteWrites: { tab: string; row: number; col: number; note: string }[] = [];
		const gmail: { kind: string; to: string; subject: string; body: string; options?: { from?: string; name?: string; htmlBody?: string } }[] = [];
		const gmailMessages: { to: string; subject: string; dateMs: number; isDraft: boolean }[] = [...(o.gmailMessages ?? [])];
		const gmailSearches: { query: string; start: number; max: number }[] = [];
		const mailed: { to: string; subject: string; body: string }[] = [];
		const logs: string[] = [];
		const alerts: string[] = [];
		const dialogs: { title: string; html: string }[] = [];
		const events: string[] = [];
		const propOps: { op: string; key?: string }[] = [];
		const geocoded: string[] = [];
		let currentNowMs = o.nowMs ?? Date.parse('2026-12-10T14:00:00Z');
		let currentNow = o.now ?? `${TODAY} 09:00`;
		let quota = o.quota ?? 100;
		let failSearch = o.failSearch ?? false;
		let failWrite = o.failWrite;
		let failOnFlush = o.failOnFlush ?? false;
		let onBeforeRead = o.onBeforeRead;
		let onBeforeSend = o.onBeforeSend;
		let onAfterSend = o.onAfterSend;
		const props: Record<string, string> =
			o.baselineDone === false
				? { liveSpreadsheetId: o.liveId ?? 'made-up-live-id', ...(o.props ?? {}) }
				: { liveSpreadsheetId: o.liveId ?? 'made-up-live-id', emailsBaselineDone: '2026-12-09', ...(o.props ?? {}) };
		let lockHeld = false;
		let lockCalls = 0;
		let lockBlocked = 0;
		const notesOf = (t: Tab) => (t.notes ??= t.values.map((r) => r.map(() => '')));
		const bgsOf = (t: Tab) => (t.backgrounds ??= t.values.map((r) => r.map(() => '#ffffff')));
		const sheet = (name: string) => {
			const t = tabs[name];
			return {
				getName: () => name,
				getLastRow: () => t.values.length,
				getLastColumn: () => Math.max(0, ...t.values.map((r) => r.length)),
				hideSheet: () => {},
				getDataRange: () => ({
					getValues: () => t.values.map((r) => [...r]),
					getDisplayValues: () => (t.display ?? t.values.map((r) => r.map((c) => String(c ?? '')))).map((r) => [...r]),
					getNotes: () => notesOf(t).map((r) => [...r]),
					getBackgrounds: () => bgsOf(t).map((r) => [...r])
				}),
				getRange: (row: number, col: number, rows = 1, cols = 1) => ({
					getValue: () => t.values[row - 1]?.[col - 1] ?? '',
					getValues: () => {
						if (onBeforeRead) onBeforeRead(name, row, col, rows, cols);
						return Array.from({ length: rows }, (_, i) => Array.from({ length: cols }, (__, j) => t.values[row - 1 + i]?.[col - 1 + j] ?? ''));
					},
					getDisplayValues: () => {
						if (onBeforeRead) onBeforeRead(name, row, col, rows, cols);
						return Array.from({ length: rows }, (_, i) =>
							Array.from({ length: cols }, (__, j) => {
								const r = row - 1 + i;
								const c = col - 1 + j;
								if (t.display && t.display[r] && t.display[r][c] !== undefined) return t.display[r][c];
								const v = t.values[r]?.[c];
								return v == null ? '' : String(v);
							})
						);
					},
					setValue: (value: unknown) => {
						if (name !== 'People' && name !== 'Shifts' && name !== 'Email templates') throw new Error('writes only People, Shifts, and Email templates');
						if ((o.failWriteOnRow && name === 'Shifts' && row === o.failWriteOnRow) || (failWrite && failWrite(name, row, col))) {
							throw new RangeError('rejected cell value Secret Value XYZ');
						}
						writes.push({ tab: name, row, col, value });
						events.push(`write ${name} ${row},${col}`);
						t.values[row - 1][col - 1] = value;
					},
					setValues: (value: unknown[][]) => {
						value.forEach((r, i) => {
							t.values[row - 1 + i] = [...r];
						});
					},
					clearContent: () => {
						for (let i = 0; i < rows; i++) if (t.values[row - 1 + i]) t.values[row - 1 + i] = Array(cols).fill('');
						while (t.values.length && t.values[t.values.length - 1].every((c) => c === '')) t.values.pop();
					},
					getBackground: () => bgsOf(t)[row - 1]?.[col - 1] ?? '#ffffff',
					setBackground: (color: string | null) => {
						if (name !== 'People') throw new Error('background writes only People');
						bgsOf(t)[row - 1][col - 1] = color ?? '#ffffff';
					},
					getFormula: () => t.formulas?.[row - 1]?.[col - 1] ?? '',
					getFormulas: () => Array.from({ length: rows }, (_, i) => [t.formulas?.[row - 1 + i]?.[col - 1] ?? '']),
					getNote: () => notesOf(t)[row - 1]?.[col - 1] ?? '',
					setNote: (note: string) => {
						if ((o.failWriteOnRow && name === 'Shifts' && row === o.failWriteOnRow) || (failWrite && failWrite(name, row, col))) {
							throw new RangeError('rejected note value Secret Value XYZ');
						}
						noteWrites.push({ tab: name, row, col, note });
						notesOf(t)[row - 1][col - 1] = note;
					}
				})
			};
		};
		const ss = {
			getId: () => o.spreadsheetId ?? 'made-up-live-id',
			getSheetByName: (n: string) => (tabs[n] ? sheet(n) : null),
			insertSheet: (n: string) => {
				tabs[n] = { values: [] };
				return sheet(n);
			},
			getSpreadsheetTimeZone: () => o.sheetZone ?? 'America/New_York',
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
		const geocoder: any = {
			setBounds: () => geocoder,
			setRegion: () => geocoder,
			geocode: (address: string) => {
				geocoded.push(address);
				return { status: 'ZERO_RESULTS', results: [] };
			}
		};
		const globals = {
			console: { log: (s: string) => logs.push(s) },
			LockService: {
				getScriptLock: () => ({
					tryLock: () => {
						lockCalls++;
						if (lockHeld) {
							lockBlocked++;
							return false;
						}
						lockHeld = true;
						return true;
					},
					releaseLock: () => {
						lockHeld = false;
					}
				})
			},
			SpreadsheetApp: {
				getActiveSpreadsheet: () => ss,
				flush: () => {
					events.push('flush');
					if (failOnFlush) throw new Error('flush failed with secret row data');
				},
				getUi: () => ui
			},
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
			Utilities: {
				formatDate: (_d?: unknown, _tz?: unknown, fmt?: string) =>
					fmt === 'yyyy-MM-dd HH:mm' ? currentNow : currentNow.slice(0, 10),
				DigestAlgorithm: { SHA_256: 'SHA_256' },
				Charset: { UTF_8: 'UTF_8' },
				computeDigest: () => [1, 2, 3, 4]
			},
			Maps: { newGeocoder: () => geocoder },
			MailApp: {
				getRemainingDailyQuota: () => quota,
				sendEmail: (to: string, subject: string, body: string) => mailed.push({ to, subject, body })
			},
			GmailApp: {
				getAliases: () => o.aliases ?? [],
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
					if (to === o.failOn) throw new Error(`bad address ${to}`);
					quota--;
					gmail.push(options !== undefined ? { kind: 'sent', to, subject, body, options } : { kind: 'sent', to, subject, body });
					gmailMessages.push({ to, subject, dateMs: currentNowMs, isDraft: false });
					if (onAfterSend) onAfterSend('sent', to, subject);
				},
				createDraft: (to: string, subject: string, body: string, options?: { from?: string; name?: string; htmlBody?: string }) => {
					if (onBeforeSend) onBeforeSend('draft', to, subject);
					if (to === o.failOn) throw new Error(`bad address ${to}`);
					gmail.push(options !== undefined ? { kind: 'draft', to, subject, body, options } : { kind: 'draft', to, subject, body });
					gmailMessages.push({ to, subject, dateMs: currentNowMs, isDraft: true });
					if (onAfterSend) onAfterSend('draft', to, subject);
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
						events.push(`property ${k}`);
						props[k] = v;
					},
					setProperties: (map: Record<string, string>) => {
						propOps.push({ op: 'setProperties' });
						for (const [k, v] of Object.entries(map)) {
							events.push(`property ${k}`);
							props[k] = v;
						}
					},
					getProperties: () => {
						propOps.push({ op: 'getProperties' });
						return { ...props };
					},
					getKeys: () => Object.keys(props),
					deleteProperty: (k: string) => {
						propOps.push({ op: 'deleteProperty', key: k });
						delete props[k];
					}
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
		const ctx = load(globals, true, o.withWelcomeMain ?? true);
		vm.runInContext('Date', ctx).now = () => currentNowMs;
		const sentCell = (row: number) => tabs.Shifts.values[row - 1][SENT_COL - 1];
		const sentNote = (row: number) => notesOf(tabs.Shifts)[row - 1][SENT_COL - 1];
		const lockStats = () => ({ lockCalls, lockBlocked, lockHeld });
		const editEvent = (tabName: string, row: number, col: number, value?: unknown) => ({
			...(value !== undefined ? { value } : {}),
			range: {
				getSheet: () => (tabs[tabName] ? sheet(tabName) : null),
				getRow: () => row,
				getLastRow: () => row,
				getColumn: () => col,
				getLastColumn: () => col,
				getValue: () => tabs[tabName]?.values[row - 1]?.[col - 1] ?? '',
				setValue: (v: unknown) => sheet(tabName).getRange(row, col).setValue(v)
			}
		});
		return {
			ctx,
			tabs,
			writes,
			noteWrites,
			gmail,
			gmailMessages,
			gmailSearches,
			mailed,
			logs,
			alerts,
			dialogs,
			events,
			props,
			propOps,
			geocoded,
			sentCell,
			sentNote,
			lockStats,
			editEvent,
			setNowMs: (ms: number) => {
				currentNowMs = ms;
			},
			advanceMs: (ms: number) => {
				currentNowMs += ms;
			},
			setNow: (stamp: string) => {
				currentNow = stamp;
			},
			setQuota: (n: number) => {
				quota = n;
			},
			setFailSearch: (v: boolean) => {
				failSearch = v;
			},
			setFailWrite: (fn?: (tab: string, row: number, col: number) => boolean) => {
				failWrite = fn;
			},
			setFailOnFlush: (v: boolean) => {
				failOnFlush = v;
			},
			setOnBeforeRead: (fn?: (tab: string, row: number, col: number, rows: number, cols: number) => void) => {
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

	const booked = (status = WITH_SHEETS) => [shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', status)];
	const SECRETS = ['Alex', 'Kim', 'Sam', 'Rivera', 'example.com', LINK, 'Made-up Market'];

	test('Draft drafts once, adds the Confirmation chip and note on Shifts, writes nothing to People, and logs no cell value', () => {
		const f = fakes({ templates: templateGrid({ booked: 'Draft' }), shifts: booked() });
		f.ctx.runEmails();
		f.ctx.runEmails();
		expect(f.gmail).toHaveLength(1);
		expect(f.gmail[0]).toMatchObject({ kind: 'draft', to: 'alex@example.com', subject: "You're booked: Made-up Market, December 12th" });
		expect(f.gmail[0].body).not.toContain('[');
		expect(f.writes).toEqual([{ tab: 'Shifts', row: 2, col: SENT_COL, value: 'Confirmation' }]);
		expect(f.noteWrites).toEqual([{ tab: 'Shifts', row: 2, col: SENT_COL, note: 'Confirmation drafted 2026-12-10 09:00 [id:p-2 v:44bcc2]' }]);
		expect(f.props).toMatchObject({ liveSpreadsheetId: 'made-up-live-id', emailsBaselineDone: '2026-12-09' });
		expect(f.props['emailsPeopleFp:0']).toBeDefined();
		const log = f.logs.join('\n');
		for (const s of SECRETS) expect(log).not.toContain(s);
		expect(f.mailed).toEqual([]);
	});

	test('the Shifts chip keeps other chips and the note keeps earlier lines; People Email Status keeps Welcome only (2026-12-10)', () => {
		const people = peopleGrid();
		people[1][4] = 'Welcome';
		const r = [shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Sam Rivera', 'Confirmed with sheets', '', 'After-shift')];
		const f = fakes({ templates: templateGrid({ booked: 'Send' }), shifts: r, people });
		f.tabs.People.notes = people.map(() => ['', '', '', '', '']);
		f.tabs.People.notes[1][4] = 'Welcome sent 2026-12-01';
		f.tabs.Shifts.notes = f.tabs.Shifts.values.map((row) => row.map(() => ''));
		f.tabs.Shifts.notes[1][SENT_COL - 1] = 'After-shift not sent, Off 2026-12-01';
		f.ctx.runEmails();
		expect(f.gmail.map((g) => g.kind)).toEqual(['sent']);
		expect(f.sentCell(2)).toBe('After-shift, Confirmation');
		expect(f.sentNote(2)).toBe('After-shift not sent, Off 2026-12-01\nConfirmation sent 2026-12-10 09:00 [id:p-1 v:2d422b]');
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
		expect(f.sentNote(2)).toBe('Confirmation not sent, Off 2026-12-10 09:00 [id:p-2 v:44bcc2]');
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

	test('deliver passes htmlBody, from, and name when from name is set (blank leaves name out); invalid alias stops without leaking', () => {
		const blank = fakes({ templates: templateGrid({ booked: 'Send' }, { 'from address': '', 'from name': '' }), shifts: booked() });
		blank.ctx.runEmails();
		expect(blank.gmail).toHaveLength(1);
		expect(blank.gmail[0].options?.htmlBody).toContain('<p>Hi Alex.');
		expect('from' in (blank.gmail[0].options ?? {})).toBe(false);
		expect('name' in (blank.gmail[0].options ?? {})).toBe(false);

		const aliasSend = fakes({
			templates: templateGrid({ booked: 'Send' }, { 'from address': 'volunteers@example.com', 'from name': 'Volunteer for Ankit' }),
			shifts: booked(),
			aliases: ['volunteers@example.com']
		});
		aliasSend.ctx.runEmails();
		expect(aliasSend.gmail).toHaveLength(1);
		expect(aliasSend.gmail[0].options).toMatchObject({
			from: 'volunteers@example.com',
			name: 'Volunteer for Ankit'
		});
		expect(aliasSend.gmail[0].options?.htmlBody).toContain('<p>Hi Alex.');
		expect(aliasSend.mailed).toEqual([]);

		const aliasDraft = fakes({
			templates: templateGrid({ booked: 'Draft' }, { 'from address': 'volunteers@example.com', 'from name': 'Volunteer for Ankit' }),
			shifts: booked(),
			aliases: ['volunteers@example.com']
		});
		aliasDraft.ctx.runEmails();
		expect(aliasDraft.gmail).toHaveLength(1);
		expect(aliasDraft.gmail[0]).toMatchObject({
			kind: 'draft',
			options: { from: 'volunteers@example.com', name: 'Volunteer for Ankit' }
		});
		expect(aliasDraft.gmail[0].options?.htmlBody).toContain('<p>Hi Alex.');

		const primary = fakes({
			templates: templateGrid({ booked: 'Send' }, { 'from address': 'organizer@example.com' }),
			shifts: booked(),
			aliases: []
		});
		primary.ctx.runEmails();
		expect(primary.gmail).toHaveLength(1);
		expect(primary.gmail[0].options?.from).toBe('organizer@example.com');
		expect('name' in (primary.gmail[0].options ?? {})).toBe(false);
		expect(primary.gmail[0].options?.htmlBody).toContain('<p>Hi Alex.');

		const bad = fakes({
			templates: templateGrid({ booked: 'Send' }, { 'from address': 'secret-bad@example.com' }),
			shifts: booked(),
			aliases: ['volunteers@example.com']
		});
		bad.ctx.runEmails();
		expect([bad.gmail, bad.writes]).toEqual([[], []]);
		expect(bad.mailed).toHaveLength(1);
		expect(bad.mailed[0].body).toContain('from address');
		expect(bad.mailed[0].body).not.toContain('secret-bad@example.com');
		expect(bad.logs.join('\n')).not.toContain('secret-bad@example.com');

		// With modes Off, invalid from address still marks "not sent, Off" and sends nothing.
		const offBad = fakes({
			templates: templateGrid({}, { 'from address': 'secret-bad@example.com' }),
			shifts: booked(),
			aliases: []
		});
		offBad.ctx.runEmails();
		expect(offBad.gmail).toEqual([]);
		expect(offBad.sentNote(2)).toBe('Confirmation not sent, Off 2026-12-10 09:00 [id:p-2 v:44bcc2]');
		expect(offBad.mailed).toEqual([]);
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

	test('A whole date in a time-formatted reminder time cell is still flagged, not read as midnight', () => {
		const loadWith = (cell: unknown, shown: string) => {
			const templates = templateGrid({ reminder: 'Draft' }, { 'reminder time': cell });
			const templateDisplay = templateGrid({ reminder: 'Draft' }, { 'reminder time': shown }).map((r) => r.map((c) => String(c ?? '')));
			const f = fakes({ templates, templateDisplay, shifts: [] });
			return f.ctx.emailsLoad_(f.ctx.SpreadsheetApp.getActiveSpreadsheet()).templates;
		};
		const dateOnly = loadWith(new Date(2026, 11, 14), '12:00:00 AM');
		expect(dateOnly.reminderTimeBad).toBe(true);

		const dateAndTime = loadWith(new Date(2026, 11, 14, 17, 0, 0), '12/14/2026 17:00:00');
		expect(dateAndTime.reminderTimeBad).toBe(true);

		const narrowSpace = loadWith(new Date(1899, 11, 30, 17, 0, 0), '5:00\u202fPM');
		expect(narrowSpace.reminderTimeBad).toBe(false);
		expect(narrowSpace.reminderMinutes).toBe(17 * 60);
	});

	test('Date cells in reminder time and report time parse cleanly via display values (EM-5 to EM-8)', () => {
		const reminderDate = new Date(1899, 11, 30, 17, 0, 0);
		const reportDate = new Date(1899, 11, 30, 9, 0, 0);
		const templates = templateGrid(
			{ reminder: 'Draft', report: 'Draft' },
			{ 'reminder time': reminderDate, 'report time': reportDate }
		);
		const templateDisplay = templateGrid(
			{ reminder: 'Draft', report: 'Draft' },
			{ 'reminder time': '5:00 PM', 'report time': '9:00 AM' }
		).map((r) => r.map((c) => String(c ?? '')));

		const loaded = fakes({ templates, templateDisplay, shifts: [] });
		const data = loaded.ctx.emailsLoad_(loaded.ctx.SpreadsheetApp.getActiveSpreadsheet());
		expect(data.templates.reminderTimeBad).toBe(false);
		expect(data.templates.reminderMinutes).toBe(17 * 60);
		expect(data.templates.reportTimeBad).toBe(false);
		expect(data.templates.reportMinutes).toBe(9 * 60);

		for (const mode of ['Draft', 'Send'] as const) {
			const expectedKind = mode === 'Draft' ? 'draft' : 'sent';
			const expectedNote = mode === 'Draft' ? 'drafted' : 'sent';
			const t = templateGrid(
				{ reminder: mode, report: mode },
				{ 'reminder time': reminderDate, 'report time': reportDate }
			);
			const td = templateGrid(
				{ reminder: mode, report: mode },
				{ 'reminder time': '5:00 PM', 'report time': '9:00 AM' }
			).map((r) => r.map((c) => String(c ?? '')));

			// EM-5 / EM-6: before vs after reminder time (Confirmation already recorded)
			const remShift = () => [shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, '', 'Confirmation')];
			const beforeRem = fakes({ templates: t, templateDisplay: td, shifts: remShift(), now: '2026-12-11 16:59' });
			beforeRem.ctx.runEmails();
			expect([beforeRem.gmail, beforeRem.mailed, beforeRem.writes]).toEqual([[], [], []]);

			const afterRem = fakes({ templates: t, templateDisplay: td, shifts: remShift(), now: '2026-12-11 17:00' });
			afterRem.ctx.runEmails();
			expect(afterRem.mailed).toEqual([]);
			expect(afterRem.gmail.map((g) => g.kind)).toEqual([expectedKind]);
			expect(afterRem.sentCell(2)).toBe('Confirmation, Day-before');
			expect(afterRem.sentNote(2)).toBe(`Day-before ${expectedNote} 2026-12-11 [id:p-2 v:44bcc2]`);

			// EM-7 / EM-8: before vs after report time on date+1 (shift >= EMAILS_REPORTS_FROM)
			const repShift = () => [shiftRow('2026-12-11', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS)];
			const beforeRep = fakes({ templates: t, templateDisplay: td, shifts: repShift(), now: '2026-12-12 08:59' });
			beforeRep.ctx.runEmails();
			expect([beforeRep.gmail, beforeRep.mailed, beforeRep.writes]).toEqual([[], [], []]);

			const afterRep = fakes({ templates: t, templateDisplay: td, shifts: repShift(), now: '2026-12-12 09:00' });
			afterRep.ctx.runEmails();
			expect(afterRep.mailed).toEqual([]);
			expect(afterRep.gmail.map((g) => g.kind)).toEqual([expectedKind]);
			expect(afterRep.sentCell(2)).toBe('After-shift');
			expect(afterRep.sentNote(2)).toBe(`After-shift ${expectedNote} 2026-12-12 [id:p-2 v:44bcc2]`);
		}
	});

	test('a reminder is only marked "not sent, booked" when You\'re booked went in the same run (>24h out)', () => {
		const r = () => [shiftRow('2026-12-11', '7pm', '9pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS)];
		const ok = fakes({ templates: templateGrid({ booked: 'Draft', reminder: 'Draft' }), shifts: r(), now: `${TODAY} 18:00` });
		ok.ctx.runEmails();
		expect(ok.gmail).toHaveLength(1);
		expect(ok.sentCell(2)).toBe('Confirmation, Day-before');
		expect(ok.sentNote(2)).toBe('Confirmation drafted 2026-12-10 18:00 [id:p-2 v:44bcc2]\nDay-before not sent, booked 2026-12-10 [id:p-2 v:44bcc2]');
		const refused = fakes({ templates: templateGrid({ booked: 'Draft', reminder: 'Draft' }), shifts: r(), now: `${TODAY} 18:00`, failOn: 'alex@example.com' });
		refused.ctx.runEmails();
		expect(refused.sentCell(2)).toBe('');
	});

	test('a <24h reminder is held when You\'re booked is held at send time (not-allowed, Gmail error), while booked mode Off still marks "not sent, booked late" (EM-15)', () => {
		const lateShift = (status = WITH_SHEETS) => [shiftRow('2026-12-11', '8am', '10am', 'Made-up Market', 'Alex Kim', status)];
		const copyOpts = { spreadsheetId: 'copy-id', liveId: '', auditSettings: [['Allowed recipient'], ['sam@example.com']] };

		// Held by recipient guard (EM-15) for both booked and booked-scheduled.
		for (const status of [WITH_SHEETS, SCHEDULED]) {
			const heldCopy = fakes({
				templates: templateGrid({ booked: 'Draft', reminder: 'Draft' }),
				shifts: lateShift(status),
				now: `${TODAY} 18:00`,
				...copyOpts
			});
			heldCopy.ctx.runEmails();
			expect([heldCopy.gmail, heldCopy.writes, heldCopy.noteWrites]).toEqual([[], [], []]);
			expect(heldCopy.sentCell(2)).toBe('');
			expect(heldCopy.sentNote(2)).toBe('');
			expect(heldCopy.logs.some((l) => l.includes('recipient not allowed on this copy') && l.includes('Shifts rows 2'))).toBe(true);
			expect(heldCopy.logs.some((l) => l.includes("You're booked did not go") && l.includes('Shifts rows 2'))).toBe(true);
		}

		// Held by Gmail error.
		const refused = fakes({
			templates: templateGrid({ booked: 'Draft', reminder: 'Draft' }),
			shifts: lateShift(),
			now: `${TODAY} 18:00`,
			failOn: 'alex@example.com'
		});
		refused.ctx.runEmails();
		expect([refused.gmail, refused.writes, refused.noteWrites]).toEqual([[], [], []]);
		expect(refused.sentCell(2)).toBe('');

		// Held by daily quota exhaustion.
		const noQuota = fakes({
			templates: templateGrid({ booked: 'Send', reminder: 'Send' }),
			shifts: lateShift(),
			now: `${TODAY} 18:00`
		});
		noQuota.ctx.MailApp.getRemainingDailyQuota = () => 0;
		noQuota.ctx.runEmails();
		expect([noQuota.gmail, noQuota.writes, noQuota.noteWrites]).toEqual([[], [], []]);
		expect(noQuota.sentCell(2)).toBe('');

		// Allowed recipient on copy sends booked and marks reminder "not sent, booked late".
		const allowedCopy = fakes({
			templates: templateGrid({ booked: 'Draft', reminder: 'Draft' }),
			shifts: lateShift(),
			now: `${TODAY} 18:00`,
			spreadsheetId: 'copy-id',
			liveId: '',
			auditSettings: [['Allowed recipient'], ['alex@example.com']]
		});
		allowedCopy.ctx.runEmails();
		expect(allowedCopy.gmail).toHaveLength(1);
		expect(allowedCopy.sentCell(2)).toBe('Confirmation, Day-before');
		expect(allowedCopy.sentNote(2)).toBe('Confirmation drafted 2026-12-10 18:00 [id:p-2 v:44bcc2]\nDay-before not sent, booked late 2026-12-10 [id:p-2 v:44bcc2]');

		// booked mode = Off still marks "not sent, Off" and "not sent, booked late".
		const bookedOff = fakes({
			templates: templateGrid({ booked: 'Off', reminder: 'Draft' }),
			shifts: lateShift(),
			now: `${TODAY} 18:00`,
			...copyOpts
		});
		bookedOff.ctx.runEmails();
		expect(bookedOff.gmail).toEqual([]);
		expect(bookedOff.sentCell(2)).toBe('Confirmation, Day-before');
		expect(bookedOff.sentNote(2)).toBe('Confirmation not sent, Off 2026-12-10 18:00 [id:p-2 v:44bcc2]\nDay-before not sent, booked late 2026-12-10 [id:p-2 v:44bcc2]');
	});

	test('Main.js reads the Confirmation note time: a late booking is marked booked late; a date-only line still gets its reminder', () => {
		const r = () => [shiftRow('2026-12-11', '8am', '10am', 'Made-up Market', 'Alex Kim', WITH_SHEETS, '', 'Confirmation')];
		const late = fakes({ templates: templateGrid({ booked: 'Draft', reminder: 'Draft' }), shifts: r(), now: `${TODAY} 18:00` });
		late.tabs.Shifts.notes = late.tabs.Shifts.values.map((row) => row.map(() => ''));
		late.tabs.Shifts.notes[1][SENT_COL - 1] = 'Confirmation drafted 2026-12-10 09:00';
		late.ctx.runEmails();
		expect(late.gmail).toEqual([]);
		expect(late.mailed).toEqual([]);
		expect(late.sentCell(2)).toBe('Confirmation, Day-before');
		expect(late.sentNote(2)).toBe('Confirmation drafted 2026-12-10 09:00\nDay-before not sent, booked late 2026-12-10 [id:p-2 v:44bcc2]');
		const dateOnly = fakes({ templates: templateGrid({ booked: 'Draft', reminder: 'Draft' }), shifts: r(), now: `${TODAY} 18:00` });
		dateOnly.tabs.Shifts.notes = dateOnly.tabs.Shifts.values.map((row) => row.map(() => ''));
		dateOnly.tabs.Shifts.notes[1][SENT_COL - 1] = 'Confirmation drafted 2026-12-10';
		dateOnly.ctx.runEmails();
		expect(dateOnly.gmail).toHaveLength(1);
		expect(dateOnly.sentCell(2)).toBe('Confirmation, Day-before');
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
			expect(f.gmail.map((g) => g.to)).toEqual(['alex@example.com', 'max@example.com']);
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
			expect(f.gmail).toHaveLength(2);
		});

		test('with every mode Off it still moves, and records the confirmation "not sent, Off"', () => {
			const f = fakes({ templates: templateGrid({}), shifts: r(), sheetLog: sheetLog() });
			f.ctx.runEmails();
			expect(f.tabs.Shifts.values[1][STATUS_COL - 1]).toBe(SCHEDULED);
			expect(f.sentNote(2)).toBe('Confirmation not sent, Off 2026-12-10 09:00 [id:p-2 v:44bcc2]');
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

		test('text dates 12/17/2026 and 2026-12-17 work in Shifts and Sheet log; ambiguous 12/4 is ignored (Row 4)', () => {
			const textShifts = [
				shiftRow('12/17/2026', '10am', '12pm', 'Made-up Market', 'Alex Kim', 'Tentative', 'S-1'),
				shiftRow('12/4', '10am', '12pm', 'Made-up Market', 'Max Ortiz', 'Tentative', 'S-1')
			];
			const f = fakes({ templates: templateGrid({ booked: 'Draft' }), shifts: textShifts, sheetLog: sheetLog('12/17/2026') });
			f.ctx.runEmails();
			expect(f.tabs.Shifts.values[1][STATUS_COL - 1]).toBe(SCHEDULED);
			expect(f.tabs.Shifts.values[2][STATUS_COL - 1]).toBe('Tentative');
			expect(f.gmail.map((g) => g.to)).toEqual(['alex@example.com']);
		});
	});

	test('installEmailTriggers: the baseline records every due email "not sent, baseline" before any trigger, emails nobody, then sets only its own triggers', () => {
		const r = [...booked(), shiftRow('2026-12-09', '10am', '12pm', 'Made-up Market', 'Sam Rivera', SCHEDULED)];
		const f = fakes({ templates: templateGrid({ booked: 'Send', report: 'Send' }), shifts: r, baselineDone: false });
		f.ctx.installEmailTriggers();
		expect([f.gmail, f.mailed]).toEqual([[], []]);
		expect(f.writes.filter((w) => w.tab === 'People')).toEqual([]);
		expect(f.props.emailsBaselineDone).toBe(TODAY);
		expect([f.sentNote(2), f.sentNote(3)]).toEqual(['Confirmation not sent, baseline 2026-12-10 09:00 [id:p-2 v:44bcc2]', 'After-shift not sent, baseline 2026-12-10 [id:p-1 v:2d422b]']);
		expect(f.events).toEqual([
			`write Shifts 2,${SENT_COL}`,
			`write Shifts 3,${SENT_COL}`,
			'flush',
			'property emailsPeopleFp:0',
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
		const f = fakes({ templates: templateGrid({}), shifts: [], shiftsHeader: header, baselineDone: false });
		expect(() => f.ctx.installEmailTriggers()).toThrow(/Emails sent/);
		expect(f.events).toEqual([]);
	});

	test('emailsRunLocked_(false) auto-baselines on the first tick, flushes before committing, and skips emailsRun_(false) and address check', () => {
		const people = peopleGrid().map((row, idx) => (idx === 0 ? [...row, 'Home address'] : [...row, '100 Example St NW']));
		const sheetLog = [
			['ID', 'Sheets', 'Drop-off/pickup scheduled', 'Who delivers', 'Handoff location', 'Delivered on'],
			['S-1', '20', '2026-12-11', 'Kit Runner', 'the market gate', '']
		];
		const r = [
			shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Sam Rivera', 'Tentative', 'S-1'),
			shiftRow('2026-12-09', '10am', '12pm', 'Made-up Market', 'Alex Kim', SCHEDULED)
		];
		const f = fakes({
			templates: templateGrid({ booked: 'Send', report: 'Send' }),
			shifts: r,
			people,
			sheetLog,
			me: 'someone@example.org',
			props: { addressCheckOn: 'yes' },
			baselineDone: false
		});
		f.ctx.runEmails();
		expect([f.gmail, f.mailed, f.geocoded]).toEqual([[], [], []]);
		expect(f.tabs.Shifts.values[1][STATUS_COL - 1]).toBe(SCHEDULED);
		expect(f.sentNote(2)).toBe('Confirmation not sent, baseline 2026-12-10 09:00 [id:p-1 v:2d422b]');
		expect(f.sentNote(3)).toBe('After-shift not sent, baseline 2026-12-10 [id:p-2 v:44bcc2]');
		expect(f.props.emailsBaselineDone).toBe(TODAY);
		expect(f.events.lastIndexOf('flush')).toBeGreaterThan(f.events.indexOf(`write Shifts 3,${SENT_COL}`));
		expect(f.events.lastIndexOf('flush')).toBeLessThan(f.events.indexOf('property emailsBaselineDone'));

		// Next tick sends nothing for baselined rows and DOES run the address check.
		f.ctx.runEmails();
		expect(f.gmail).toEqual([]);
		expect(f.geocoded).toEqual(['100 example st nw']);
	});

	test('failed baseline leaves emailsBaselineDone unset, reports safely, skips emailsRun_(false), and retries cleanly', () => {
		const noCol = fakes({
			templates: templateGrid({ booked: 'Send' }),
			shifts: [],
			shiftsHeader: SHIFTS_HEADER.filter((h) => h !== 'Emails sent'),
			baselineDone: false
		});
		noCol.ctx.runEmails();
		expect(noCol.props.emailsBaselineDone).toBeUndefined();
		expect(noCol.mailed).toHaveLength(1);
		expect(noCol.mailed[0].body).toContain('Emails sent');
		expect(noCol.gmail).toEqual([]);

		const noTab = fakes({ templates: templateGrid({}), shifts: booked(), dropTabs: ['Shifts'], baselineDone: false });
		noTab.ctx.runEmails();
		expect(noTab.props.emailsBaselineDone).toBeUndefined();
		expect(noTab.mailed[0].body).toContain('The Shifts tab is missing.');

		const badTz = fakes({ templates: templateGrid({}), shifts: booked(), sheetZone: 'Europe/London', baselineDone: false });
		badTz.ctx.runEmails();
		expect(badTz.props.emailsBaselineDone).toBeUndefined();
		expect(badTz.mailed[0].body).toContain('different time zones');
		expect(badTz.writes).toEqual([]);

		const three = [
			shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Sam Rivera', WITH_SHEETS),
			shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS),
			shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Max Ortiz', WITH_SHEETS)
		];
		const midFail = fakes({
			templates: templateGrid({ booked: 'Send' }),
			shifts: three,
			failWriteOnRow: 3,
			baselineDone: false
		});
		midFail.ctx.runEmails();
		expect(midFail.props.emailsBaselineDone).toBeUndefined();
		expect(midFail.gmail).toEqual([]);
		expect(midFail.mailed).toHaveLength(1);
		expect(midFail.mailed[0].body).toContain('RangeError');
		expect(midFail.mailed[0].body).not.toContain('Secret');
		expect(midFail.sentCell(2)).toBe('Confirmation');
		expect(midFail.sentCell(3)).toBe('');

		const flushFail = fakes({
			templates: templateGrid({ booked: 'Send' }),
			shifts: booked(),
			failOnFlush: true,
			baselineDone: false
		});
		flushFail.ctx.runEmails();
		expect(flushFail.props.emailsBaselineDone).toBeUndefined();
		expect(flushFail.mailed[0].body).toContain('Error');
		expect(flushFail.mailed[0].body).not.toContain('secret row data');

		const retry = fakes({
			templates: templateGrid({ booked: 'Send' }),
			shifts: midFail.tabs.Shifts.values.slice(1),
			baselineDone: false
		});
		retry.ctx.runEmails();
		expect(retry.props.emailsBaselineDone).toBe(TODAY);
		expect(retry.gmail).toEqual([]);
		expect(retry.writes.map((w) => w.row)).toEqual([3, 4]);
	});

	test('onEditEmails passes fromEdit=true and skips the address check even when addressCheckOn is yes', () => {
		const people = peopleGrid().map((row, idx) => (idx === 0 ? [...row, 'Home address'] : [...row, '100 Example St NW']));
		const f = fakes({
			templates: templateGrid({ booked: 'Draft' }),
			shifts: booked(),
			people,
			props: { addressCheckOn: 'yes' }
		});
		f.ctx.onEditEmails({ range: { getSheet: () => ({ getName: () => 'Shifts' }) } });
		expect(f.gmail).toHaveLength(1);
		expect(f.geocoded).toEqual([]);
	});

	describe('piggybacking shift emails on Welcome triggers (combined project)', () => {
		const welcomePeopleGrid = () => [
			PEOPLE_HEADER,
			['Sam Rivera', 'Onboard Call Done, Send Welcome', 'sam@example.com', LINK, 'Welcome Sent', 'p-1'],
			['Alex Kim', 'Onboard Call Done, Send Welcome', 'alex@example.com', `${LINK}-2`, '', 'p-2'],
			['Jo Park', 'Onboard Call Done, Send Welcome', '', `${LINK}-3`, '', 'p-3'],
			['Lee Chen', 'Onboard Call Done, Send Welcome', 'lee@example.com', '', '', 'p-4'],
			['Max Ortiz', 'Onboard Call Done, Send Welcome', 'max@example.com', `${LINK}-5`, '', 'p-5']
		];

		test('runWelcome runs Welcome then shift emails under one non-reentrant ScriptLock', () => {
			const people = welcomePeopleGrid();
			const f = fakes({
				templates: templateGrid({ welcome: 'Draft', booked: 'Draft' }),
				shifts: [shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Sam Rivera', WITH_SHEETS)],
				people,
				withWelcomeMain: true
			});
			f.ctx.runWelcome();
			expect(f.lockStats()).toEqual({ lockCalls: 1, lockBlocked: 0, lockHeld: false });
			expect(f.gmail.map((g) => g.to).sort()).toEqual(['alex@example.com', 'max@example.com', 'sam@example.com']);
			expect(f.tabs.People.values[2][4]).toBe('Welcome Sent');
			expect(f.sentCell(2)).toBe('Confirmation');
		});

		test('runWelcome with welcome mode Off still auto-baselines and runs shift emails', () => {
			const f = fakes({
				templates: templateGrid({ welcome: 'Off', booked: 'Send' }),
				shifts: booked(),
				baselineDone: false,
				withWelcomeMain: true
			});
			f.ctx.runWelcome();
			expect(f.props.emailsBaselineDone).toBe(TODAY);
			expect(f.sentNote(2)).toBe('Confirmation not sent, baseline 2026-12-10 09:00 [id:p-2 v:44bcc2]');
			expect(f.gmail).toEqual([]);

			f.tabs.Shifts.values.push(shiftRow('2026-12-12', '1pm', '3pm', 'Made-up Market', 'Sam Rivera', WITH_SHEETS));
			f.ctx.runWelcome();
			expect(f.gmail.map((g) => g.to)).toEqual(['sam@example.com']);
			expect(f.sentCell(3)).toBe('Confirmation');
		});

		test('a failure in Welcome notifies welcomeFail_ and still runs shift emails', () => {
			const f = fakes({
				templates: templateGrid({ welcome: 'Draft', booked: 'Draft' }),
				shifts: booked(),
				withWelcomeMain: true
			});
			const origGetSheet = f.ctx.SpreadsheetApp.getActiveSpreadsheet().getSheetByName;
			let reads = 0;
			f.ctx.SpreadsheetApp.getActiveSpreadsheet().getSheetByName = (n: string) => {
				const s = origGetSheet(n);
				if (!s || n !== 'Email templates') return s;
				return {
					...s,
					getDataRange: () => ({
						getValues: () => {
							reads++;
							if (reads === 1) throw new TypeError('welcome crash');
							return f.tabs['Email templates'].values.map((r) => [...r]);
						},
						getDisplayValues: () => f.tabs['Email templates'].values.map((r) => r.map((c) => String(c ?? '')))
					})
				};
			};
			f.ctx.runWelcome();
			expect(f.mailed).toHaveLength(1);
			expect(f.mailed[0].subject).toContain('Welcome email script');
			expect(f.gmail.map((g) => g.to)).toEqual(['alex@example.com']);
		});

		test('a failure in Emails notifies emailsFail_ (never welcomeFail_) and does not abort runWelcome', () => {
			const f = fakes({
				templates: templateGrid({ welcome: 'Draft', booked: 'Draft' }),
				shifts: booked(),
				people: welcomePeopleGrid(),
				dropTabs: ['Shifts'],
				withWelcomeMain: true
			});
			expect(() => f.ctx.runWelcome()).not.toThrow();
			expect(f.gmail.map((g) => g.to)).toEqual(['alex@example.com', 'max@example.com']);
			expect(f.mailed).toHaveLength(1);
			expect(f.mailed[0].subject).toBe('Volunteer HQ: the volunteer email script needs a look');
			expect(f.props.welcomeFailureMailedOn).toBeUndefined();
			expect(f.props.emailsFailureMailedOn).toBe(TODAY);

			const g = fakes({
				templates: templateGrid({ welcome: 'Off', booked: 'Draft' }),
				shifts: booked(),
				withWelcomeMain: true
			});
			g.ctx.emailsRunLocked_ = () => {
				throw new RangeError('unexpected emails crash');
			};
			expect(() => g.ctx.runWelcome()).not.toThrow();
			expect(g.mailed).toHaveLength(1);
			expect(g.mailed[0].subject).toBe('Volunteer HQ: the volunteer email script needs a look');
			expect(g.mailed[0].body).toContain('RangeError');
			expect(g.props.welcomeFailureMailedOn).toBeUndefined();
		});

		test('onEditWelcome ends by handing the edit and its own start time to vhqFinishStoppedEdit_, whatever path it took', () => {
			const f = fakes({ templates: templateGrid({ welcome: 'Off', booked: 'Off' }), shifts: booked(), withWelcomeMain: true });
			const calls: { e: unknown; startedMs: number; locks: number }[] = [];
			f.ctx.vhqFinishStoppedEdit_ = (e: unknown, startedMs: number) => calls.push({ e, startedMs, locks: f.lockStats().lockCalls });
			const edits = [...['People', 'Shifts', 'Places', 'Home'].map((name) => ({ range: { getSheet: () => ({ getName: () => name }) } })), {}, undefined];
			edits.forEach((e) => f.ctx.onEditWelcome(e));
			expect(calls.map((c) => c.e)).toEqual(edits);
			expect(calls.every((c) => typeof c.startedMs === 'number')).toBe(true);
			// Its own passes ran first: one lock for People, one for Shifts.
			expect(calls.map((c) => c.locks)).toEqual([1, 2, 2, 2, 2, 2]);

			const failing = fakes({ templates: templateGrid({ welcome: 'Off', booked: 'Off' }), shifts: booked(), withWelcomeMain: true });
			let finished = 0;
			failing.ctx.vhqFinishStoppedEdit_ = () => finished++;
			failing.ctx.welcomeOnEdit_ = () => {
				throw new RangeError('made up');
			};
			expect(() => failing.ctx.onEditWelcome({})).toThrow('made up');
			expect(finished).toBe(1);
		});

		test('onEditWelcome dispatches strictly by tab: People -> Welcome only, Shifts/Sheet log -> Emails without address check, others -> no lock', () => {
			const peopleWithAddress = () => welcomePeopleGrid().map((row, idx) => (idx === 0 ? [...row, 'Home address'] : [...row, '100 Example St NW']));
			const onPeople = fakes({
				templates: templateGrid({ welcome: 'Draft', booked: 'Draft' }),
				shifts: [shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Sam Rivera', WITH_SHEETS)],
				people: peopleWithAddress(),
				props: { addressCheckOn: 'yes' },
				withWelcomeMain: true
			});
			onPeople.ctx.onEditWelcome({ range: { getSheet: () => ({ getName: () => 'People' }) } });
			expect(onPeople.gmail.map((g) => g.to)).toEqual(['alex@example.com', 'max@example.com']);
			expect(onPeople.writes.filter((w) => w.tab === 'Shifts')).toEqual([]);
			expect(onPeople.geocoded).toEqual([]);
			expect(onPeople.lockStats().lockCalls).toBe(1);

			const onShifts = fakes({
				templates: templateGrid({ welcome: 'Draft', booked: 'Draft' }),
				shifts: [shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Sam Rivera', WITH_SHEETS)],
				people: peopleWithAddress(),
				props: { addressCheckOn: 'yes' },
				withWelcomeMain: true
			});
			onShifts.ctx.onEditWelcome({ range: { getSheet: () => ({ getName: () => 'Shifts' }) } });
			expect(onShifts.gmail.map((g) => g.to)).toEqual(['sam@example.com']);
			expect(onShifts.tabs.People.values[2][4]).toBe('');
			expect(onShifts.geocoded).toEqual([]);
			expect(onShifts.lockStats().lockCalls).toBe(1);

			const sheetLog = [
				['ID', 'Sheets', 'Drop-off/pickup scheduled', 'Who delivers', 'Handoff location', 'Delivered on'],
				['S-1', '20', '2026-12-11', 'Kit Runner', 'the market gate', '']
			];
			const onSheetLog = fakes({
				templates: templateGrid({ welcome: 'Draft', booked: 'Draft' }),
				shifts: [shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Sam Rivera', 'Tentative', 'S-1')],
				people: peopleWithAddress(),
				sheetLog,
				props: { addressCheckOn: 'yes' },
				withWelcomeMain: true
			});
			onSheetLog.ctx.onEditWelcome({ range: { getSheet: () => ({ getName: () => 'Sheet log' }) } });
			expect(onSheetLog.tabs.Shifts.values[1][STATUS_COL - 1]).toBe(SCHEDULED);
			expect(onSheetLog.gmail.map((g) => g.to)).toEqual(['sam@example.com']);
			expect(onSheetLog.tabs.People.values[2][4]).toBe('');
			expect(onSheetLog.geocoded).toEqual([]);

			const onOther = fakes({
				templates: templateGrid({ welcome: 'Draft', booked: 'Draft' }),
				shifts: booked(),
				withWelcomeMain: true
			});
			onOther.ctx.onEditWelcome(undefined);
			onOther.ctx.onEditWelcome({});
			onOther.ctx.onEditWelcome({ range: { getSheet: () => ({ getName: () => 'Places' }) } });
			onOther.ctx.onEditWelcome({ range: { getSheet: () => ({ getName: () => 'Home' }) } });
			expect(onOther.lockStats().lockCalls).toBe(0);
			expect(onOther.gmail).toEqual([]);
		});

		const editCols = (f: ReturnType<typeof fakes>, tab: string, row: number, first: number, last = first) => {
			const e = f.editEvent(tab, row, first);
			e.range.getLastColumn = () => last;
			return e;
		};

		test('a Shifts edit starts the emails pass only when it touches a column the emails read', () => {
			const header = [...SHIFTS_HEADER, 'Notes', 'Priority'];
			const notes = header.indexOf('Notes') + 1;
			const make = () =>
				fakes({
					templates: templateGrid({ booked: 'Draft' }),
					shiftsHeader: header,
					shifts: [[...shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS), 'x', false]]
				});
			const onNotes = make();
			onNotes.ctx.onEditWelcome(editCols(onNotes, 'Shifts', 2, notes, notes + 1));
			expect(onNotes.lockStats().lockCalls).toBe(0);
			expect(onNotes.gmail).toEqual([]);
			// Nothing is lost: the timed run still sends it.
			onNotes.ctx.runWelcome();
			expect(onNotes.gmail.map((g) => g.to)).toEqual(['alex@example.com']);

			for (const h of ['Date', 'Start', 'End', 'Location', 'Volunteer', 'Status', 'Stack ID', 'Emails sent', 'ID']) {
				const col = header.indexOf(h) + 1;
				if (!col) continue;
				const f = make();
				f.ctx.onEditWelcome(editCols(f, 'Shifts', 2, col));
				expect([h, f.lockStats().lockCalls]).toEqual([h, 1]);
			}
			const wide = make();
			wide.ctx.onEditWelcome(editCols(wide, 'Shifts', 2, 1, header.length));
			expect(wide.gmail).toHaveLength(1);
			const headerRow = make();
			headerRow.ctx.onEditWelcome(editCols(headerRow, 'Shifts', 1, notes));
			expect(headerRow.lockStats().lockCalls).toBe(1);
		});

		test('a Sheet log edit starts the emails pass only when it touches a column the emails read', () => {
			const head = ['ID', 'Circulator', 'Sheets', 'Drop-off/pickup scheduled', 'Who delivers', 'Handoff location', 'Delivered on', 'Notes'];
			const make = () =>
				fakes({
					templates: templateGrid({ booked: 'Draft' }),
					shifts: [shiftRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Sam Rivera', 'Tentative', 'S-1')],
					sheetLog: [head, ['S-1', 'Sam Rivera', '20', '2026-12-11', 'Kit Runner', 'the market gate', '', '']]
				});
			const onNotes = make();
			onNotes.ctx.onEditWelcome(editCols(onNotes, 'Sheet log', 2, head.length));
			expect(onNotes.lockStats().lockCalls).toBe(0);
			for (let col = 1; col < head.length; col++) {
				const f = make();
				f.ctx.onEditWelcome(editCols(f, 'Sheet log', 2, col));
				expect([head[col - 1], f.lockStats().lockCalls]).toEqual([head[col - 1], 1]);
			}
		});

		test('emailsEditTouches runs the pass whenever it cannot be sure', () => {
			const touches = core.emailsEditTouches;
			const shifts = ['Date', 'Start', 'End', 'Location', 'Volunteer', 'Status', 'Notes', 'ID'];
			expect(touches('Shifts', shifts, 2, 7, 7)).toBe(false);
			expect(touches('Shifts', shifts, 2, 8, 8)).toBe(true);
			expect(touches('Shifts', shifts, 1, 7, 7)).toBe(true);
			expect(touches('Shifts', shifts.map((h) => (h === 'Status' ? 'State' : h)), 2, 7, 7)).toBe(true);
			expect(touches('Shifts', [], 2, 7, 7)).toBe(true);
			expect(touches('Some other tab', shifts, 2, 7, 7)).toBe(true);
			expect(touches('Sheet log', ['ID', 'Blank sheets needed', 'Notes'], 5, 3, 3)).toBe(false);
			expect(touches('Sheet log', ['ID', 'Blank sheets needed', 'Notes'], 5, 2, 3)).toBe(true);
			expect(touches('Sheet log', ['Blank sheets needed', 'Notes'], 5, 2, 2)).toBe(true);
		});

		test('the filter check runs every time, except in a run that has already taken 2 minutes', () => {
			const run = (emailsMs: number) => {
				const f = fakes({ templates: templateGrid({ booked: 'Draft' }), shifts: booked() });
				let now = 1_000_000;
				let checks = 0;
				f.ctx.Date = class extends Date {
					static now() {
						return now;
					}
				} as DateConstructor;
				f.ctx.emailsRunLocked_ = () => {
					now += emailsMs;
				};
				f.ctx.vhqCheckFilterGaps_ = () => {
					checks++;
				};
				f.ctx.runWelcome();
				return { checks, log: f.logs.join('\n') };
			};
			expect(run(30_000).checks).toBe(1);
			expect(run(119_000).checks).toBe(1);
			const slow = run(121_000);
			expect(slow.checks).toBe(0);
			expect(slow.log).toContain('skipped filter check after 121000ms');
		});
	});

	describe('recipient guard', () => {
		test('on a copy, recipient not listed holds You\'re booked without Gmail call or chip and logs the row', () => {
			const f = fakes({
				templates: templateGrid({ booked: 'Send' }),
				shifts: booked(),
				spreadsheetId: 'copy-id',
				liveId: '',
				auditSettings: [['Allowed recipient'], ['sam@example.com']]
			});
			f.ctx.runEmails();
			expect(f.gmail).toEqual([]);
			expect(f.sentCell(2)).toBe('');
			expect(f.writes).toEqual([]);
			expect(f.logs.some((l) => l.includes('recipient not allowed on this copy') && l.includes('Shifts rows 2'))).toBe(true);
			expect(f.logs.join('\n')).not.toContain('alex@example.com');
		});

		test('on a copy, listed recipient is sent and chipped', () => {
			const f = fakes({
				templates: templateGrid({ booked: 'Send' }),
				shifts: booked(),
				spreadsheetId: 'copy-id',
				liveId: '',
				auditSettings: [['Allowed recipient'], ['alex@example.com']]
			});
			f.ctx.runEmails();
			expect(f.gmail.map((g) => [g.kind, g.to])).toEqual([['sent', 'alex@example.com']]);
			expect(f.sentCell(2)).toBe('Confirmation');
		});

		test('on live, sends without an Audit settings tab', () => {
			const f = fakes({
				templates: templateGrid({ booked: 'Send' }),
				shifts: booked()
			});
			f.ctx.runEmails();
			expect(f.gmail.map((g) => [g.kind, g.to])).toEqual([['sent', 'alex@example.com']]);
			expect(f.sentCell(2)).toBe('Confirmation');
		});

		test('fails closed when EmailsMain is loaded without WelcomeMain', () => {
			const f = fakes({
				templates: templateGrid({ booked: 'Send' }),
				shifts: booked(),
				withWelcomeMain: false
			});
			f.ctx.runEmails();
			expect(f.gmail).toEqual([]);
			expect(f.sentCell(2)).toBe('');
			expect(f.logs.some((l) => l.includes('recipient not allowed on this copy') && l.includes('Shifts rows 2'))).toBe(true);
		});

		test('emailsFail_ on a copy whose running account is not listed mails nothing and leaves emailsFailureMailedOn unset', () => {
			const f = fakes({
				templates: templateGrid({ booked: 'Send' }),
				shifts: [],
				spreadsheetId: 'copy-id',
				liveId: '',
				me: 'runner@example.com',
				auditSettings: [['Allowed recipient'], ['alex@example.com']]
			});
			f.ctx.emailsFail_('Something went wrong.');
			expect(f.mailed).toEqual([]);
			expect(f.props.emailsFailureMailedOn).toBeUndefined();
		});

		test('a heading row moved down on Shifts sends one alert that names the row, and no shift email', () => {
			const f = fakes({ templates: templateGrid({ booked: 'Send' }), shifts: booked() });
			const grid = f.tabs.Shifts.values;
			grid.push(grid.shift()!);
			f.ctx.runEmails();
			expect(f.gmail).toEqual([]);
			expect(f.mailed).toHaveLength(1);
			expect(f.mailed[0].body).toContain(`The heading row on Shifts has moved. It is in row ${grid.length} and it has to be in row 1.`);
		});

		describe('alertCopyTo gets a copy of each alert', () => {
			const COPY = 'copy@example.com';
			const kinds = [
				['emailsFail_', (c: any) => c.emailsFail_('Something went wrong.')],
				['emailsAlertOnce_', (c: any) => c.emailsAlertOnce_(c.PropertiesService.getScriptProperties(), 'madeUpKey', 'Words.')],
				['welcomeFail_', (c: any) => c.welcomeFail_('Something went wrong.')],
				['welcomeAlertOnce_', (c: any) => c.welcomeAlertOnce_(c.PropertiesService.getScriptProperties(), 'madeUpKey', 'Words.')]
			] as const;

			test.each(kinds)('%s mails the account and the copy in one email, once', (_name, alert) => {
				const f = fakes({ templates: templateGrid({}), shifts: [], me: 'runner@example.com', props: { alertCopyTo: ` ${COPY} ` } });
				alert(f.ctx);
				alert(f.ctx);
				expect(f.mailed.map((m) => m.to)).toEqual([`runner@example.com,${COPY}`]);
				expect(f.logs.join('\n')).not.toContain(COPY);
			});

			test.each(kinds)('%s on a copy of the workbook leaves out a copy address that is not listed', (_name, alert) => {
				const f = fakes({
					templates: templateGrid({}),
					shifts: [],
					spreadsheetId: 'copy-id',
					liveId: '',
					me: 'runner@example.com',
					props: { alertCopyTo: COPY },
					auditSettings: [['Allowed recipient'], ['runner@example.com']]
				});
				alert(f.ctx);
				expect(f.mailed.map((m) => m.to)).toEqual(['runner@example.com']);
			});
		});

		test('emailsDeliver_ refuses to send when recipient is not allowed by the gate', () => {
			const f = fakes({ templates: templateGrid({ booked: 'Send' }), shifts: [] });
			const gate = { spreadsheetId: 'copy-id', liveId: '', allowed: ['sam@example.com'], hasTab: true };
			expect(() =>
				f.ctx.emailsDeliver_('send', { to: 'alex@example.com', subject: 'Hi', body: 'Body' }, gate)
			).toThrow('not allowed');
			expect(f.gmail).toEqual([]);
		});
	});

	describe('Test draft tick box', () => {
		function testDraftGrid(over: Record<string, unknown> = {}) {
			const base = templateGrid({ booked: 'Off', welcome: 'Off' }, over);
			return base.map((row, idx) =>
				idx === 0
					? ['Key', 'What it is', 'Words', 'Preview', 'Fill-ins', 'Test draft']
					: [row[0], row[1], row[2], '', '', false]
			);
		}
		const rowOf = (grid: unknown[][], key: string) => grid.findIndex((r) => String(r[0]).trim().toLowerCase() === key) + 1;
		const TEST_COL = 6;

		test('EMAILS_EXAMPLE_VALUES has an entry for every fill-in in EMAILS_KINDS and WELCOME_FILL_INS, with full https:// links', () => {
			expect(core.EMAILS_EXAMPLE_VALUES).toBeDefined();
			for (const kind of Object.values(core.EMAILS_KINDS) as { may: string[]; must: string[] }[]) {
				for (const f of [...kind.may, ...kind.must]) {
					expect(typeof core.EMAILS_EXAMPLE_VALUES[f], f).toBe('string');
					expect(core.EMAILS_EXAMPLE_VALUES[f].length, f).toBeGreaterThan(0);
				}
			}
			for (const f of core.WELCOME_FILL_INS as string[]) {
				expect(typeof core.EMAILS_EXAMPLE_VALUES[f], f).toBe('string');
				expect(core.EMAILS_EXAMPLE_VALUES[f].length, f).toBeGreaterThan(0);
			}
			for (const f of core.EMAILS_LINK_FILL_INS as string[]) {
				expect(core.EMAILS_EXAMPLE_VALUES[f], f).toMatch(/^https:\/\//);
			}
		});

		test('ticking Test draft on a subject row makes one draft and clears the box', () => {
			const grid = testDraftGrid({
				'booked subject': "You're booked: **{place}**, {date}",
				'booked email': 'Hi **{first name}**.\n\n- Bring _water_\n- {shift}\n\nLink: {your link}',
				'from address': 'volunteers@example.com',
				'from name': 'Volunteer for Ankit'
			});
			const bookedRow = rowOf(grid, 'booked subject');
			const f = fakes({
				templates: grid,
				shifts: [],
				me: 'organizer@example.com',
				aliases: ['volunteers@example.com']
			});
			f.tabs['Email templates'].values[bookedRow - 1][TEST_COL - 1] = true;
			expect(f.ctx.emailsTestDraftEdit_(f.editEvent('Email templates', bookedRow, TEST_COL, 'TRUE'))).toBe(true);
			// Calling a second time (e.g. a second installed edit trigger) sees the box already cleared and drafts nothing more.
			f.ctx.onEditWelcome(f.editEvent('Email templates', bookedRow, TEST_COL, 'TRUE'));
			expect(f.gmail).toHaveLength(1);
			expect(f.gmail[0]).toMatchObject({
				kind: 'draft',
				to: 'organizer@example.com',
				subject: "Test: You're booked: Fixture Park, Sat Dec 12",
				options: {
					from: 'volunteers@example.com',
					name: 'Volunteer for Ankit'
				}
			});
			expect(f.gmail[0].body).toContain('Hi Jordan.');
			expect(f.gmail[0].body).toContain('- Bring water');
			expect(f.gmail[0].options?.htmlBody).toContain('<p>Hi <strong>Jordan</strong>.</p>');
			expect(f.gmail[0].options?.htmlBody).toContain('<ul><li>Bring <em>water</em></li>');
			expect(f.gmail[0].options?.htmlBody).toContain(
				'<a href="https://volunteer.ankitdc.org/v/example">https://volunteer.ankitdc.org/v/example</a>'
			);
			expect(f.tabs['Email templates'].values[bookedRow - 1][TEST_COL - 1]).toBe(false);

			// Also works for Welcome via onEditWelcome.
			const welcomeRow = rowOf(grid, 'welcome subject');
			f.tabs['Email templates'].values[welcomeRow - 1][TEST_COL - 1] = true;
			f.ctx.onEditWelcome(f.editEvent('Email templates', welcomeRow, TEST_COL, 'TRUE'));
			expect(f.gmail).toHaveLength(2);
			expect(f.gmail[1]).toMatchObject({
				kind: 'draft',
				to: 'organizer@example.com',
				subject: 'Test: Welcome, Jordan'
			});
			expect(f.gmail[1].body).toContain(core.EMAILS_EXAMPLE_VALUES['your link']);
			expect(f.tabs['Email templates'].values[welcomeRow - 1][TEST_COL - 1]).toBe(false);
		});

		test('unticking does nothing', () => {
			const grid = testDraftGrid();
			const bookedRow = rowOf(grid, 'booked subject');
			const f = fakes({ templates: grid, shifts: [] });
			f.tabs['Email templates'].values[bookedRow - 1][TEST_COL - 1] = false;
			expect(f.ctx.emailsTestDraftEdit_(f.editEvent('Email templates', bookedRow, TEST_COL, 'FALSE'))).toBe(false);
			f.ctx.onEditEmails(f.editEvent('Email templates', bookedRow, TEST_COL, 'FALSE'));
			expect([f.gmail, f.writes]).toEqual([[], []]);
		});

		test('ticking on a body row does nothing', () => {
			const grid = testDraftGrid();
			const bodyRow = rowOf(grid, 'booked email');
			const f = fakes({ templates: grid, shifts: [] });
			f.tabs['Email templates'].values[bodyRow - 1][TEST_COL - 1] = true;
			expect(f.ctx.emailsTestDraftEdit_(f.editEvent('Email templates', bodyRow, TEST_COL, 'TRUE'))).toBe(false);
			f.ctx.onEditEmails(f.editEvent('Email templates', bodyRow, TEST_COL, 'TRUE'));
			expect([f.gmail, f.writes]).toEqual([[], []]);
			expect(f.tabs['Email templates'].values[bodyRow - 1][TEST_COL - 1]).toBe(true);
		});

		test('a recipient the gate refuses gets no draft', () => {
			const grid = testDraftGrid();
			const bookedRow = rowOf(grid, 'booked subject');
			const f = fakes({
				templates: grid,
				shifts: [],
				spreadsheetId: 'copy-id',
				liveId: '',
				me: 'runner@example.com',
				auditSettings: [['Allowed recipient'], ['alex@example.com']]
			});
			f.tabs['Email templates'].values[bookedRow - 1][TEST_COL - 1] = true;
			expect(f.ctx.emailsTestDraftEdit_(f.editEvent('Email templates', bookedRow, TEST_COL, 'TRUE'))).toBe(false);
			expect(f.gmail).toEqual([]);
		});

		test('other tabs and non-Test-draft columns are untouched', () => {
			const grid = testDraftGrid();
			const bookedRow = rowOf(grid, 'booked subject');
			const f = fakes({ templates: grid, shifts: [] });
			expect(f.ctx.emailsTestDraftEdit_(f.editEvent('People', 2, 1, 'TRUE'))).toBe(false);
			expect(f.ctx.emailsTestDraftEdit_(f.editEvent('Email templates', bookedRow, 3, 'TRUE'))).toBe(false);
			expect(f.ctx.emailsTestDraftEdit_(undefined)).toBe(false);
			expect([f.gmail, f.writes]).toEqual([[], []]);
		});

		test('bad from address drafts without from, clears box, notes the check cell, and reports without logging the address', () => {
			const grid = testDraftGrid({
				'booked subject': "You're booked: {place}",
				'booked email': 'Hi {first name}. {your link}',
				'from address': 'bad-alias@example.com',
				'from name': 'Volunteer for Ankit'
			});
			const bookedRow = rowOf(grid, 'booked subject');
			const f = fakes({
				templates: grid,
				shifts: [],
				me: 'organizer@example.com',
				aliases: ['volunteers@example.com']
			});
			f.tabs['Email templates'].values[bookedRow - 1][TEST_COL - 1] = true;
			expect(f.ctx.emailsTestDraftEdit_(f.editEvent('Email templates', bookedRow, TEST_COL, 'TRUE'))).toBe(true);
			expect(f.gmail).toHaveLength(1);
			expect(f.gmail[0].options?.from).toBeUndefined();
			expect(f.gmail[0].options?.name).toBe('Volunteer for Ankit');
			expect(f.tabs['Email templates'].values[bookedRow - 1][TEST_COL - 1]).toBe(false);
			const cellNote = f.tabs['Email templates'].notes?.[bookedRow - 1]?.[TEST_COL - 1] ?? '';
			expect(cellNote.length).toBeGreaterThan(0);
			expect(cellNote).not.toContain('bad-alias@example.com');
			expect(f.mailed).toHaveLength(1);
			expect(f.mailed[0].body).not.toContain('bad-alias@example.com');
			expect(f.logs.join('\n')).not.toContain('bad-alias@example.com');

			// Subsequent clean tick clears the previous note on the check cell.
			const fromRow = rowOf(grid, 'from address');
			f.tabs['Email templates'].values[fromRow - 1][2] = 'volunteers@example.com';
			f.tabs['Email templates'].values[bookedRow - 1][TEST_COL - 1] = true;
			expect(f.ctx.emailsTestDraftEdit_(f.editEvent('Email templates', bookedRow, TEST_COL, 'TRUE'))).toBe(true);
			expect(f.gmail).toHaveLength(2);
			expect(f.gmail[1].options?.from).toBe('volunteers@example.com');
			expect(f.tabs['Email templates'].notes?.[bookedRow - 1]?.[TEST_COL - 1]).toBe('');
		});

		test('when busy, Test draft uses a short edit-safe lock wait, leaves the box ticked, and notes the cell', () => {
			const grid = testDraftGrid();
			const bookedRow = rowOf(grid, 'booked subject');
			const f = fakes({ templates: grid, shifts: [] });
			const waits: number[] = [];
			f.ctx.LockService = {
				getScriptLock: () => ({
					tryLock: (ms: number) => {
						waits.push(ms);
						return false;
					},
					releaseLock: () => {}
				})
			};
			f.tabs['Email templates'].values[bookedRow - 1][TEST_COL - 1] = true;
			expect(f.ctx.emailsTestDraftEdit_(f.editEvent('Email templates', bookedRow, TEST_COL, 'TRUE'))).toBe(false);
			expect(waits).toHaveLength(1);
			expect(waits[0]).toBeLessThanOrEqual(5000);
			expect(f.gmail).toEqual([]);
			expect(f.tabs['Email templates'].values[bookedRow - 1][TEST_COL - 1]).toBe(true);
			const cellNote = f.tabs['Email templates'].notes?.[bookedRow - 1]?.[TEST_COL - 1] ?? '';
			expect(cellNote.length).toBeGreaterThan(0);
		});
	});

	describe('unreported shifts follow-up (Task 3a)', () => {
		const FU_PEOPLE_HEADER = [...PEOPLE_HEADER, 'Follow up on'];
		const FU_COL = FU_PEOPLE_HEADER.length; // 1-based column 7
		const fuPeopleGrid = (followUps: string[] = []) => [
			FU_PEOPLE_HEADER,
			['Sam Rivera', 'Onboarding call done', 'sam@example.com', LINK, 'Welcome', 'p-1', followUps[0] ?? ''],
			['Alex Kim', 'Onboarding call done', 'alex@example.com', `${LINK}-2`, '', 'p-2', followUps[1] ?? ''],
			['Max Ortiz', 'Onboarding call done', 'max@example.com', `${LINK}-5`, '', 'p-5', followUps[2] ?? '']
		];
		const stepsFor = (o: {
			shifts: unknown[][];
			shiftNotes?: string[];
			people?: unknown[][];
			backgrounds?: string[][];
			now: { date: string; minutes: number };
		}) => {
			const shiftGrid = [SHIFTS_HEADER, ...o.shifts];
			const shifts = core.emailsReadShifts({
				values: shiftGrid,
				display: shiftGrid.map((r) => r.map(String)),
				notes: o.shiftNotes ? [SHIFTS_HEADER.map(() => ''), ...o.shiftNotes.map((note) => SHIFTS_HEADER.map((_, idx) => (idx === SENT_COL - 1 ? note : '')))] : undefined
			});
			const people = core.emailsReadPeople(o.people ?? fuPeopleGrid(), o.backgrounds);
			return core.emailsNoReportSteps({ today: o.now.date, shifts }, people, o.now);
		};

		test('EMAILS_KINDS has noReport with shiftChip No report and no template', () => {
			expect(core.EMAILS_KINDS.noReport.shiftChip).toBe('No report');
			expect(core.EMAILS_KINDS.noReport.noTemplate).toBe(true);
		});

		test('confirmed shift ended 2 days ago flags a blank follow-up', () => {
			const steps = stepsFor({
				shifts: [
					shiftRow('2026-12-13', '10am', '12pm', 'Made-up Market', 'Sam Rivera', WITH_SHEETS, '', 'Confirmation'),
					shiftRow('2026-12-13', '1pm', '3pm', 'Made-up Market', 'Alex Kim', SCHEDULED, '', 'Confirmation')
				],
				now: now('2026-12-15', '15:00')
			});
			expect(steps).toEqual([
				{ act: 'flag', shiftRow: 2, personRow: 2, date: '2026-12-15' },
				{ act: 'flag', shiftRow: 3, personRow: 3, date: '2026-12-15' }
			]);
		});

		test('ended 1 day ago (or 2 calendar days ago before end time) does nothing', () => {
			expect(
				stepsFor({
					shifts: [shiftRow('2026-12-14', '10am', '12pm', 'Made-up Market', 'Sam Rivera', WITH_SHEETS, '', 'Confirmation')],
					now: now('2026-12-15', '15:00')
				})
			).toEqual([]);
			expect(
				stepsFor({
					shifts: [shiftRow('2026-12-13', '10am', '12pm', 'Made-up Market', 'Sam Rivera', WITH_SHEETS, '', 'Confirmation')],
					now: now('2026-12-15', '11:59')
				})
			).toEqual([]);
		});

		test('Tentative, Went, No-show or Cancelled does nothing', () => {
			expect(
				stepsFor({
					shifts: [
						shiftRow('2026-12-13', '10am', '12pm', 'Made-up Market', 'Sam Rivera', 'Tentative'),
						shiftRow('2026-12-13', '10am', '12pm', 'Made-up Market', 'Alex Kim', 'Went'),
						shiftRow('2026-12-13', '10am', '12pm', 'Made-up Market', 'Max Ortiz', 'No-show'),
						shiftRow('2026-12-13', '10am', '12pm', 'Made-up Market', 'Sam Rivera', 'Cancelled')
					],
					now: now('2026-12-15', '15:00')
				})
			).toEqual([]);
		});

		test('existing date untouched (chip added, no flag)', () => {
			const steps = stepsFor({
				shifts: [shiftRow('2026-12-13', '10am', '12pm', 'Made-up Market', 'Sam Rivera', WITH_SHEETS, '', 'Confirmation')],
				people: fuPeopleGrid(['2026-12-18']),
				now: now('2026-12-15', '15:00')
			});
			expect(steps).toEqual([{ act: 'chip', shiftRow: 2, personRow: 2, date: '2026-12-15' }]);
		});

		test('cleared flag stays cleared (chip present, blank cell, no flag)', () => {
			const steps = stepsFor({
				shifts: [shiftRow('2026-12-13', '10am', '12pm', 'Made-up Market', 'Sam Rivera', WITH_SHEETS, '', 'Confirmation, No report')],
				people: fuPeopleGrid(['']),
				now: now('2026-12-16', '15:00')
			});
			expect(steps).toEqual([]);
		});

		test('report in clears a pink untouched date', () => {
			const people = fuPeopleGrid(['2026-12-15']);
			const backgrounds = people.map((r, i) => r.map((_, c) => (i === 1 && c === FU_COL - 1 ? '#f3d6ea' : '#ffffff')));
			expect(
				stepsFor({
					shifts: [shiftRow('2026-12-13', '10am', '12pm', 'Made-up Market', 'Sam Rivera', 'Went', '', 'Confirmation, No report')],
					shiftNotes: ['Confirmation sent 2026-12-11 09:00 [id:p-1]\nNo report flagged 2026-12-15 [id:p-1]'],
					people,
					backgrounds,
					now: now('2026-12-16', '10:00')
				})
			).toEqual([{ act: 'unflag', shiftRow: 2, personRow: 2, date: '2026-12-15' }]);
			expect(
				stepsFor({
					shifts: [shiftRow('2026-12-13', '10am', '12pm', 'Made-up Market', 'Sam Rivera', 'No-show', '', 'Confirmation, No report')],
					shiftNotes: ['No report flagged 2026-12-15 [id:p-1]'],
					people,
					backgrounds,
					now: now('2026-12-16', '10:00')
				})
			).toEqual([{ act: 'unflag', shiftRow: 2, personRow: 2, date: '2026-12-15' }]);
		});

		test('report in leaves a date Dennis changed', () => {
			const people = fuPeopleGrid(['2026-12-18']);
			const pinkBgs = people.map((r, i) => r.map((_, c) => (i === 1 && c === FU_COL - 1 ? '#f3d6ea' : '#ffffff')));
			expect(
				stepsFor({
					shifts: [shiftRow('2026-12-13', '10am', '12pm', 'Made-up Market', 'Sam Rivera', 'Went', '', 'Confirmation, No report')],
					shiftNotes: ['No report flagged 2026-12-15 [id:p-1]'],
					people,
					backgrounds: pinkBgs,
					now: now('2026-12-16', '10:00')
				})
			).toEqual([]);

			const sameDateClearedPink = fuPeopleGrid(['2026-12-15']);
			const whiteBgs = sameDateClearedPink.map((r) => r.map(() => '#ffffff'));
			expect(
				stepsFor({
					shifts: [shiftRow('2026-12-13', '10am', '12pm', 'Made-up Market', 'Sam Rivera', 'Went', '', 'Confirmation, No report')],
					shiftNotes: ['No report flagged 2026-12-15 [id:p-1]'],
					people: sameDateClearedPink,
					backgrounds: whiteBgs,
					now: now('2026-12-16', '10:00')
				})
			).toEqual([]);
		});

		test('before the reports start date does nothing', () => {
			expect(
				stepsFor({
					shifts: [shiftRow('2026-12-10', '10am', '12pm', 'Made-up Market', 'Sam Rivera', WITH_SHEETS, '', 'Confirmation')],
					now: now('2026-12-15', '15:00')
				})
			).toEqual([]);
		});

		test('runs with every email mode Off, carries out flag/unflag, and edit on Follow up on clears pink', () => {
			const f = fakes({
				templates: templateGrid({ welcome: 'Off', booked: 'Off', reminder: 'Off', report: 'Off' }),
				shifts: [
					shiftRow('2026-12-13', '10am', '12pm', 'Made-up Market', 'Sam Rivera', WITH_SHEETS, '', 'Confirmation, After-shift'),
					shiftRow('2026-12-13', '1pm', '3pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, '', 'Confirmation, After-shift')
				],
				people: fuPeopleGrid(['', '2026-12-20']),
				now: '2026-12-15 15:00',
				withWelcomeMain: true
			});
			f.ctx.runEmails();
			expect(f.gmail).toEqual([]);
			// Sam had blank Follow up on -> flagged with today's date, painted pink, No report chip + flagged note.
			expect(f.tabs.People.values[1][FU_COL - 1]).toBe('2026-12-15');
			expect(f.tabs.People.backgrounds![1][FU_COL - 1]).toBe('#f3d6ea');
			expect(f.sentCell(2)).toContain('No report');
			expect(f.sentNote(2)).toContain('No report flagged 2026-12-15');
			// Alex already had a Follow up on date -> left untouched, No report chip added.
			expect(f.tabs.People.values[2][FU_COL - 1]).toBe('2026-12-20');
			expect(f.tabs.People.backgrounds![2][FU_COL - 1]).toBe('#ffffff');
			expect(f.sentCell(3)).toContain('No report');
			expect(f.sentNote(3)).toContain('No report not flagged 2026-12-15');

			// Second run: even if Sam's Follow up on is cleared, the No report chip keeps it cleared.
			f.tabs.People.values[1][FU_COL - 1] = '';
			f.tabs.People.backgrounds![1][FU_COL - 1] = '#ffffff';
			f.ctx.runEmails();
			expect(f.tabs.People.values[1][FU_COL - 1]).toBe('');

			// Re-flag Sam by restoring date+pink and switching shift to Went -> next timed run unflags Sam.
			f.tabs.People.values[1][FU_COL - 1] = '2026-12-15';
			f.tabs.People.backgrounds![1][FU_COL - 1] = '#f3d6ea';
			f.tabs.Shifts.values[1][STATUS_COL - 1] = 'Went';
			f.ctx.runEmails();
			expect(f.tabs.People.values[1][FU_COL - 1]).toBe('');
			expect(f.tabs.People.backgrounds![1][FU_COL - 1]).toBe('#ffffff');

			// Re-set Alex's shift to Went after painting pink manually -> Alex's date stays because note was not flagged.
			f.tabs.People.backgrounds![2][FU_COL - 1] = '#f3d6ea';
			f.tabs.Shifts.values[2][STATUS_COL - 1] = 'Went';
			f.ctx.runEmails();
			expect(f.tabs.People.values[2][FU_COL - 1]).toBe('2026-12-20');

			// Editing a Follow up on cell on People clears the pink (via both onEditWelcome and onEditEmails).
			f.ctx.onEditWelcome(f.editEvent('People', 3, FU_COL));
			expect(f.tabs.People.backgrounds![2][FU_COL - 1]).toBe('#ffffff');
			f.tabs.People.backgrounds![2][FU_COL - 1] = '#f3d6ea';
			f.ctx.onEditEmails(f.editEvent('People', 3, FU_COL));
			expect(f.tabs.People.backgrounds![2][FU_COL - 1]).toBe('#ffffff');

			const log = f.logs.join('\n');
			for (const s of SECRETS) expect(log).not.toContain(s);
		});

		test('no Follow up on header: no steps and one logged problem', () => {
			const steps = stepsFor({
				shifts: [shiftRow('2026-12-13', '10am', '12pm', 'Made-up Market', 'Sam Rivera', WITH_SHEETS, '', 'Confirmation')],
				people: peopleGrid(),
				now: now('2026-12-15', '15:00')
			});
			expect(steps).toEqual([]);

			const f = fakes({
				templates: templateGrid({ booked: 'Off', reminder: 'Off', report: 'Off' }),
				shifts: [shiftRow('2026-12-13', '10am', '12pm', 'Made-up Market', 'Sam Rivera', WITH_SHEETS, '', 'Confirmation')],
				people: peopleGrid(),
				now: '2026-12-15 15:00'
			});
			f.ctx.runEmails();
			expect(f.logs.filter((l) => l.includes('Follow up on'))).toHaveLength(1);
			expect(f.mailed).toEqual([]);
		});

		test('flag writes Shifts No report chip before People Follow up on date and pink', () => {
			const f = fakes({
				templates: templateGrid({ booked: 'Off', reminder: 'Off', report: 'Off' }),
				shifts: [shiftRow('2026-12-13', '10am', '12pm', 'Made-up Market', 'Sam Rivera', WITH_SHEETS, '', 'Confirmation, After-shift')],
				people: fuPeopleGrid(['']),
				now: '2026-12-15 15:00'
			});
			f.ctx.runEmails();
			expect(f.events).toEqual([
				`write Shifts 2,${SENT_COL}`,
				`write People 2,${FU_COL}`,
				'flush',
				'property emailsPeopleFp:0'
			]);
		});

		test('flag and unflag re-read People ID (or Name without ID) and Follow up on cell right before writing', () => {
			// Concurrent edit fills Follow up on while Shifts chip is written -> People write skipped.
			const fFilled = fakes({
				templates: templateGrid({ booked: 'Off', reminder: 'Off', report: 'Off' }),
				shifts: [shiftRow('2026-12-13', '10am', '12pm', 'Made-up Market', 'Sam Rivera', WITH_SHEETS, '', 'Confirmation')],
				people: fuPeopleGrid(['']),
				now: '2026-12-15 15:00'
			});
			const ss1 = fFilled.ctx.SpreadsheetApp.getActiveSpreadsheet();
			const origGetSheet1 = ss1.getSheetByName;
			ss1.getSheetByName = (name: string) => {
				const sh = origGetSheet1(name);
				if (name !== 'Shifts' || !sh) return sh;
				const origGetRange = sh.getRange;
				return {
					...sh,
					getRange: (row: number, col: number, r?: number, c?: number) => {
						const rng = origGetRange(row, col, r, c);
						return {
							...rng,
							setNote: (note: string) => {
								rng.setNote(note);
								// Simulate organizer typing a date on People right after Shifts write.
								fFilled.tabs.People.values[1][FU_COL - 1] = '2026-12-22';
							}
						};
					}
				};
			};
			fFilled.ctx.runEmails();
			expect(fFilled.sentCell(2)).toContain('No report');
			expect(fFilled.tabs.People.values[1][FU_COL - 1]).toBe('2026-12-22');
			expect(fFilled.tabs.People.backgrounds![1][FU_COL - 1]).toBe('#ffffff');

			// Concurrent row move (ID changed on row 2) -> People write skipped.
			const fMovedId = fakes({
				templates: templateGrid({ booked: 'Off', reminder: 'Off', report: 'Off' }),
				shifts: [shiftRow('2026-12-13', '10am', '12pm', 'Made-up Market', 'Sam Rivera', WITH_SHEETS, '', 'Confirmation')],
				people: fuPeopleGrid(['']),
				now: '2026-12-15 15:00'
			});
			const ss2 = fMovedId.ctx.SpreadsheetApp.getActiveSpreadsheet();
			const origGetSheet2 = ss2.getSheetByName;
			ss2.getSheetByName = (name: string) => {
				const sh = origGetSheet2(name);
				if (name !== 'Shifts' || !sh) return sh;
				const origGetRange = sh.getRange;
				return {
					...sh,
					getRange: (row: number, col: number, r?: number, c?: number) => {
						const rng = origGetRange(row, col, r, c);
						return {
							...rng,
							setNote: (note: string) => {
								rng.setNote(note);
								fMovedId.tabs.People.values[1][5] = 'p-999';
							}
						};
					}
				};
			};
			fMovedId.ctx.runEmails();
			expect(fMovedId.sentCell(2)).toContain('No report');
			expect(fMovedId.tabs.People.values[1][FU_COL - 1]).toBe('');

			// Without ID column, Name is re-read before unflagging: if Name changed, unflag skips.
			const noIdHeader = FU_PEOPLE_HEADER.filter((h) => h !== 'ID');
			const noIdFuCol = noIdHeader.length;
			const noIdPeople = [
				noIdHeader,
				['Sam Rivera', 'Onboarding call done', 'sam@example.com', LINK, 'Welcome', '2026-12-15']
			];
			const fNoId = fakes({
				templates: templateGrid({ booked: 'Off', reminder: 'Off', report: 'Off' }),
				shifts: [shiftRow('2026-12-13', '10am', '12pm', 'Made-up Market', 'Sam Rivera', 'Went', '', 'Confirmation, No report')],
				people: noIdPeople,
				now: '2026-12-16 10:00'
			});
			fNoId.tabs.Shifts.notes = [SHIFTS_HEADER.map(() => ''), SHIFTS_HEADER.map((_, idx) => (idx === SENT_COL - 1 ? 'No report flagged 2026-12-15' : ''))];
			fNoId.tabs.People.backgrounds = [noIdHeader.map(() => '#ffffff'), noIdHeader.map((_, idx) => (idx === noIdFuCol - 1 ? '#F3D6EA' : '#ffffff'))];
			const ss3 = fNoId.ctx.SpreadsheetApp.getActiveSpreadsheet();
			const origGetSheet3 = ss3.getSheetByName;
			let nameReads = 0;
			ss3.getSheetByName = (name: string) => {
				const sh = origGetSheet3(name);
				if (name !== 'People' || !sh) return sh;
				const origGetRange = sh.getRange;
				return {
					...sh,
					getRange: (row: number, col: number, r?: number, c?: number) => {
						const rng = origGetRange(row, col, r, c);
						if (row === 2 && col === 1) {
							return {
								...rng,
								getValue: () => {
									nameReads++;
									return nameReads >= 1 ? 'Other Person' : rng.getValue();
								}
							};
						}
						return rng;
					}
				};
			};
			fNoId.ctx.runEmails();
			expect(nameReads).toBeGreaterThanOrEqual(1);
			expect(fNoId.tabs.People.values[1][noIdFuCol - 1]).toBe('2026-12-15');
			expect(fNoId.tabs.People.backgrounds![1][noIdFuCol - 1]).toBe('#F3D6EA');

			// Unflag re-reads Follow up on cell: if background is no longer pink, unflag skips.
			const fNotPink = fakes({
				templates: templateGrid({ booked: 'Off', reminder: 'Off', report: 'Off' }),
				shifts: [shiftRow('2026-12-13', '10am', '12pm', 'Made-up Market', 'Sam Rivera', 'Went', '', 'Confirmation, No report')],
				people: fuPeopleGrid(['2026-12-15']),
				now: '2026-12-16 10:00'
			});
			fNotPink.tabs.Shifts.notes = [SHIFTS_HEADER.map(() => ''), SHIFTS_HEADER.map((_, idx) => (idx === SENT_COL - 1 ? 'No report flagged 2026-12-15 [id:p-1]' : ''))];
			fNotPink.tabs.People.backgrounds = [FU_PEOPLE_HEADER.map(() => '#ffffff'), ...fuPeopleGrid(['2026-12-15']).slice(1).map((r, idx) => r.map((_, c) => (idx === 0 && c === FU_COL - 1 ? '#F3D6EA' : '#ffffff')))];
			const ss4 = fNotPink.ctx.SpreadsheetApp.getActiveSpreadsheet();
			const origGetSheet4 = ss4.getSheetByName;
			ss4.getSheetByName = (name: string) => {
				const sh = origGetSheet4(name);
				if (name !== 'People' || !sh) return sh;
				const origGetRange = sh.getRange;
				return {
					...sh,
					getRange: (row: number, col: number, r?: number, c?: number) => {
						const rng = origGetRange(row, col, r, c);
						if (row === 2 && col === FU_COL) {
							return {
								...rng,
								getBackground: () => '#ffffff'
							};
						}
						return rng;
					}
				};
			};
			fNotPink.ctx.runEmails();
			expect(fNotPink.tabs.People.values[1][FU_COL - 1]).toBe('2026-12-15');
		});

		test('pink colour comparison is case-insensitive (#F3D6EA matches #f3d6ea)', () => {
			const people = fuPeopleGrid(['2026-12-15']);
			const upperPinkBgs = people.map((r, i) => r.map((_, c) => (i === 1 && c === FU_COL - 1 ? '#F3D6EA' : '#ffffff')));
			expect(
				stepsFor({
					shifts: [shiftRow('2026-12-13', '10am', '12pm', 'Made-up Market', 'Sam Rivera', 'Went', '', 'Confirmation, No report')],
					shiftNotes: ['No report flagged 2026-12-15 [id:p-1]'],
					people,
					backgrounds: upperPinkBgs,
					now: now('2026-12-16', '10:00')
				})
			).toEqual([{ act: 'unflag', shiftRow: 2, personRow: 2, date: '2026-12-15' }]);

			const f = fakes({
				templates: templateGrid({ booked: 'Off', reminder: 'Off', report: 'Off' }),
				shifts: [],
				people: fuPeopleGrid(['2026-12-15']),
				now: '2026-12-16 10:00'
			});
			f.tabs.People.backgrounds = upperPinkBgs;
			expect(f.ctx.onEditEmails(f.editEvent('People', 2, FU_COL))).toBeUndefined();
			expect(f.tabs.People.backgrounds![1][FU_COL - 1]).toBe('#ffffff');
		});

		test('one failing No report step logs only the error kind and lets later steps succeed', () => {
			const f = fakes({
				templates: templateGrid({ booked: 'Off', reminder: 'Off', report: 'Off' }),
				shifts: [
					shiftRow('2026-12-13', '10am', '12pm', 'Made-up Market', 'Sam Rivera', WITH_SHEETS, '', 'Confirmation, After-shift'),
					shiftRow('2026-12-13', '1pm', '3pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, '', 'Confirmation, After-shift')
				],
				people: fuPeopleGrid(['', '']),
				failWriteOnRow: 2,
				now: '2026-12-15 15:00'
			});
			f.ctx.runEmails();
			// Row 2 threw RangeError('rejected cell value Secret Value XYZ') on Shifts write:
			// People row 2 was NOT flagged, error kind was logged without cell value, and row 3 succeeded.
			expect(f.tabs.People.values[1][FU_COL - 1]).toBe('');
			expect(f.tabs.People.values[2][FU_COL - 1]).toBe('2026-12-15');
			expect(f.tabs.People.backgrounds![2][FU_COL - 1]).toBe('#f3d6ea');
			expect(f.sentCell(3)).toContain('No report');
			const log = f.logs.join('\n');
			expect(log).toContain('RangeError');
			expect(log).toContain('Shifts row 2');
			expect(log).not.toContain('Secret Value XYZ');
			for (const s of SECRETS) expect(log).not.toContain(s);
		});
	});

	describe('no duplicate sends and live row verification', () => {
		const idRow = (date: string, start: string, end: string, place: string, volunteer: string, status: string, id = 'sh-1', stack = '', sent = '') => [
			date, start, end, '', place, '1 of 1', volunteer, status, sent, id, stack
		];

		test('1. normal send writes the sending record before send, keeps exact cell writes/notes, and deletes it after flush', () => {
			let seenRecordDuringSend: string | undefined;
			const f = fakes({
				templates: templateGrid({ booked: 'Send' }),
				shifts: [idRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'sh-1')],
				onBeforeSend: () => {
					seenRecordDuringSend = f.props['emailsSending:sh-1:booked'];
				}
			});
			f.ctx.runEmails();
			expect(seenRecordDuringSend).toBeDefined();
			const parsed = JSON.parse(seenRecordDuringSend!);
			expect(parsed).toEqual({
				at: Date.parse('2026-12-10T14:00:00Z'),
				mode: 'send',
				person: 'p-2',
				stamp: '2026-12-10 09:00'
			});
			expect('outcome' in parsed).toBe(false);
			expect(f.props['emailsSending:sh-1:booked']).toBeUndefined();
			expect(f.writes).toEqual([{ tab: 'Shifts', row: 2, col: SENT_COL, value: 'Confirmation' }]);
			expect(f.noteWrites).toEqual([
				{ tab: 'Shifts', row: 2, col: SENT_COL, note: 'Confirmation sent 2026-12-10 09:00 [id:p-2 v:44bcc2]' }
			]);
			expect(f.propOps.filter((o) => o.op === 'setProperty' && o.key === 'emailsSending:sh-1:booked')).toHaveLength(1);
			expect(f.propOps.filter((o) => o.op === 'deleteProperty' && o.key === 'emailsSending:sh-1:booked')).toHaveLength(1);
			expect(f.gmailSearches).toEqual([]);
		});

		test('a chip that could not be written, then a Status change to the other template: still one email (2026-12-23)', () => {
			for (const from of ['Tentative', SCHEDULED]) {
				let broken = true;
				const f = fakes({
					templates: templateGrid({ booked: 'Send' }),
					shifts: [idRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', from, 'sh-1')],
					failWrite: (tab) => tab === 'Shifts' && broken
				});
				f.ctx.runEmails();
				expect(f.gmail).toHaveLength(1);
				broken = false;
				f.tabs.Shifts.values[1][STATUS_COL - 1] = WITH_SHEETS;
				f.ctx.runEmails();
				f.ctx.runEmails();
				expect(f.gmail).toHaveLength(1);
				expect(f.sentCell(2)).toBe('Confirmation');
				expect(f.props['emailsSending:sh-1:booked']).toBeUndefined();
			}
		});

		test('2. chip write fails five runs in a row, then works: one email total, exact chip/note, new alert wording, no record left', () => {
			let failCount = 5;
			const f = fakes({
				templates: templateGrid({ booked: 'Send' }),
				shifts: [idRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'sh-1')],
				failWrite: (tab) => tab === 'Shifts' && failCount > 0
			});
			for (let run = 0; run < 5; run++) {
				f.ctx.runEmails();
				failCount--;
				f.advanceMs(5 * 60 * 1000);
			}
			expect(f.gmail).toHaveLength(1);
			expect(f.writes).toEqual([]);
			expect(f.props['emailsSending:sh-1:booked']).toBeDefined();
			expect(JSON.parse(f.props['emailsSending:sh-1:booked']).outcome).toBe('sent');
			expect(f.mailed).toHaveLength(1);
			expect(f.mailed[0].body).toContain(
				'Emails went for Shifts rows 2, but their Emails sent cells could not be written. The script tries again on its next run and does not send them twice.'
			);

			// Sixth run succeeds (even with quota 0) and writes original stamp.
			f.setNow('2026-12-10 09:25');
			f.setQuota(0);
			f.ctx.runEmails();
			expect(f.gmail).toHaveLength(1);
			expect(f.writes).toEqual([{ tab: 'Shifts', row: 2, col: SENT_COL, value: 'Confirmation' }]);
			expect(f.noteWrites).toEqual([
				{ tab: 'Shifts', row: 2, col: SENT_COL, note: 'Confirmation sent 2026-12-10 09:00 [id:p-2 v:44bcc2]' }
			]);
			expect(f.props['emailsSending:sh-1:booked']).toBeUndefined();
			expect(f.logs.some((l) => l.includes('1 finished from an earlier run'))).toBe(true);
		});

		test('3. run dies right after send: Gmail has the message, so the next run writes the chip, sets bookedRows, and sends nothing', () => {
			const f = fakes({
				templates: templateGrid({ booked: 'Send', reminder: 'Send' }),
				shifts: [idRow('2026-12-11', '7pm', '9pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'sh-1')],
				now: '2026-12-10 18:00',
				onAfterSend: () => {
					throw new Error('simulated 6-minute kill');
				}
			});
			f.ctx.runEmails();
			expect(f.gmail).toHaveLength(1);
			expect(f.writes).toEqual([]);
			expect(f.props['emailsSending:sh-1:booked']).toBeDefined();
			expect(JSON.parse(f.props['emailsSending:sh-1:booked']).outcome).toBeUndefined();

			f.setOnAfterSend(undefined);
			f.setQuota(0);
			f.advanceMs(5 * 60 * 1000);
			f.ctx.runEmails();
			expect(f.gmail).toHaveLength(1);
			expect(f.gmailSearches).toHaveLength(1);
			expect(f.gmailSearches[0].query).toMatch(/^in:sent to:alex@example\.com after:\d+$/);
			// booked finished from earlier run AND set bookedRows[2] so reminder marks "not sent, booked".
			expect(f.sentCell(2)).toBe('Confirmation, Day-before');
			expect(f.sentNote(2)).toBe(
				'Confirmation sent 2026-12-10 18:00 [id:p-2 v:44bcc2]\nDay-before not sent, booked 2026-12-10 [id:p-2 v:44bcc2]'
			);
			expect(f.props['emailsSending:sh-1:booked']).toBeUndefined();
			expect(f.logs.some((l) => l.includes('1 finished from an earlier run'))).toBe(true);
		});

		test('4. run dies before send: Gmail has nothing; waits under 3 minutes, sends once at 3+ minutes keeping first at', () => {
			const startMs = Date.parse('2026-12-10T14:00:00Z');
			const f = fakes({
				templates: templateGrid({ booked: 'Send' }),
				shifts: [idRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'sh-1')],
				nowMs: startMs,
				props: {
					'emailsSending:sh-1:booked': JSON.stringify({
						at: startMs,
						mode: 'send',
						person: 'p-2',
						stamp: '2026-12-10 09:00'
					})
				}
			});
			f.advanceMs(3 * 60 * 1000 - 1000);
			f.ctx.runEmails();
			expect(f.gmail).toEqual([]);
			expect(f.writes).toEqual([]);
			expect(f.props['emailsSending:sh-1:booked']).toBeDefined();

			let seenAtDuringRetry: number | undefined;
			f.setOnBeforeSend(() => {
				seenAtDuringRetry = JSON.parse(f.props['emailsSending:sh-1:booked']).at;
			});
			f.advanceMs(1000);
			f.ctx.runEmails();
			expect(seenAtDuringRetry).toBe(startMs);
			expect(f.gmail).toHaveLength(1);
			expect(f.sentCell(2)).toBe('Confirmation');
			expect(f.props['emailsSending:sh-1:booked']).toBeUndefined();
		});

		test('5. Gmail search throws: nothing sent, record kept, recovers on a later run', () => {
			const startMs = Date.parse('2026-12-10T14:00:00Z');
			const f = fakes({
				templates: templateGrid({ booked: 'Send' }),
				shifts: [idRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'sh-1')],
				nowMs: startMs + 5 * 60 * 1000,
				failSearch: true,
				props: {
					'emailsSending:sh-1:booked': JSON.stringify({
						at: startMs,
						mode: 'send',
						person: 'p-2',
						stamp: '2026-12-10 09:00'
					})
				},
				gmailMessages: [
					{
						to: 'Alex Kim <alex@example.com>',
						subject: "you're  booked: made-up market, december 12th",
						dateMs: startMs,
						isDraft: false
					}
				]
			});
			f.ctx.runEmails();
			expect(f.gmail).toEqual([]);
			expect(f.writes).toEqual([]);
			expect(f.props['emailsSending:sh-1:booked']).toBeDefined();
			expect(f.mailed).toEqual([]);

			f.setFailSearch(false);
			f.ctx.runEmails();
			expect(f.gmail).toEqual([]);
			expect(f.sentCell(2)).toBe('Confirmation');
			expect(f.props['emailsSending:sh-1:booked']).toBeUndefined();
		});

		test('6. tab sorted during the run before send: email goes once to the right person and chip lands on their moved row', () => {
			let sorted = false;
			const f = fakes({
				templates: templateGrid({ booked: 'Send' }),
				shifts: [
					idRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'sh-1'),
					idRow('2026-12-12', '1pm', '3pm', 'Made-up Market', 'Sam Rivera', 'Went', 'sh-2'),
					idRow('2026-12-12', '3pm', '5pm', 'Made-up Market', 'Max Ortiz', 'Went', 'sh-3')
				],
				onBeforeRead: (tab, row, _col, rows, cols) => {
					if (!sorted && tab === 'Shifts' && row === 2 && rows === 1 && cols > 1) {
						sorted = true;
						const header = f.tabs.Shifts.values[0];
						const body = f.tabs.Shifts.values.slice(1).reverse();
						f.tabs.Shifts.values = [header, ...body];
					}
				}
			});
			f.ctx.runEmails();
			expect(sorted).toBe(true);
			expect(f.gmail).toHaveLength(1);
			expect(f.gmail[0].to).toBe('alex@example.com');
			expect(f.writes).toEqual([{ tab: 'Shifts', row: 4, col: SENT_COL, value: 'Confirmation' }]);
			expect(f.sentCell(2)).toBe('');
			expect(f.sentCell(3)).toBe('');
			expect(f.sentCell(4)).toBe('Confirmation');
		});

		test('7. booking removed during the run: no email, no chip; next run plans afresh', () => {
			let mutated = false;
			const f = fakes({
				templates: templateGrid({ booked: 'Send' }),
				shifts: [idRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'sh-1')],
				onBeforeRead: (tab, row, _col, rows, cols) => {
					if (!mutated && tab === 'Shifts' && row === 2 && rows === 1 && cols > 1) {
						mutated = true;
						f.tabs.Shifts.values[1][6] = '';
						f.tabs.Shifts.values[1][7] = '';
					}
				}
			});
			f.ctx.runEmails();
			expect(mutated).toBe(true);
			expect(f.gmail).toEqual([]);
			expect(f.writes).toEqual([]);
			expect(f.props['emailsSending:sh-1:booked']).toBeUndefined();
			expect(f.logs).toContain('Volunteer emails: Shifts row 2 changed during the run; left for the next run.');

			f.ctx.runEmails();
			expect(f.gmail).toEqual([]);
			expect(f.writes).toEqual([]);
		});

		test('8. a record for another person on the same shift is ignored and removed', () => {
			const startMs = Date.parse('2026-12-10T14:00:00Z');
			const f = fakes({
				templates: templateGrid({ booked: 'Send' }),
				shifts: [idRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'sh-1')],
				nowMs: startMs,
				props: {
					'emailsSending:sh-1:booked': JSON.stringify({
						at: startMs,
						mode: 'send',
						person: 'p-1',
						outcome: 'sent',
						stamp: '2026-12-10 09:00'
					})
				}
			});
			f.ctx.runEmails();
			expect(f.gmail).toHaveLength(1);
			expect(f.gmail[0].to).toBe('alex@example.com');
			expect(f.sentCell(2)).toBe('Confirmation');
			expect(f.sentNote(2)).toContain('[id:p-2');
			expect(f.props['emailsSending:sh-1:booked']).toBeUndefined();
		});

		test('9. old records with nothing due are removed after 7 days, not before', () => {
			const dayMs = 24 * 60 * 60 * 1000;
			const startMs = Date.parse('2026-12-10T14:00:00Z');
			const f = fakes({
				templates: templateGrid({ booked: 'Send' }),
				shifts: [
					idRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'sh-1'),
					idRow('2026-12-12', '1pm', '3pm', 'Made-up Market', 'Sam Rivera', WITH_SHEETS, 'sh-2')
				],
				nowMs: startMs + 7 * dayMs - 60 * 1000,
				props: {
					'emailsSending:sh-old:booked': JSON.stringify({
						at: startMs,
						mode: 'send',
						person: 'p-5',
						outcome: 'sent',
						stamp: '2026-12-10 09:00'
					})
				}
			});
			f.ctx.runEmails();
			expect(f.props['emailsSending:sh-old:booked']).toBeDefined();

			// Add another due shift and advance past 7 days: old record is removed.
			f.tabs.Shifts.values.push(idRow('2026-12-12', '3pm', '5pm', 'Made-up Market', 'Max Ortiz', WITH_SHEETS, 'sh-3'));
			f.advanceMs(2 * 60 * 1000);
			f.ctx.runEmails();
			expect(f.props['emailsSending:sh-old:booked']).toBeUndefined();
		});

		test('10. no name, address, link or subject in any property or log line', () => {
			const capturedProps: string[] = [];
			const startMs = Date.parse('2026-12-10T14:00:00Z');
			const f = fakes({
				templates: templateGrid({ booked: 'Send' }),
				shifts: [
					idRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'sh-1'),
					idRow('2026-12-12', '1pm', '3pm', 'Made-up Market', 'Sam Rivera', WITH_SHEETS, 'sh-2')
				],
				nowMs: startMs,
				failSearch: true,
				props: {
					'emailsSending:sh-2:booked': JSON.stringify({
						at: startMs - 5 * 60 * 1000,
						mode: 'send',
						person: 'p-1',
						stamp: '2026-12-10 09:00'
					})
				},
				onBeforeSend: () => {
					capturedProps.push(JSON.stringify(f.props));
				}
			});
			f.ctx.runEmails();
			capturedProps.push(JSON.stringify(f.props));
			const allPropsText = capturedProps.join('\n');
			const allLogsText = f.logs.join('\n');
			for (const s of [...SECRETS, "You're booked", 'December 12th']) {
				expect(allPropsText).not.toContain(s);
				expect(allLogsText).not.toContain(s);
			}
		});

		test('11. a row with no ID sends as today without writing a sending record', () => {
			let sendingPropsDuringSend: string[] = [];
			const f = fakes({
				templates: templateGrid({ booked: 'Send' }),
				shifts: [idRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, '')],
				onBeforeSend: () => {
					sendingPropsDuringSend = Object.keys(f.props).filter((k) => k.startsWith('emailsSending:'));
				}
			});
			f.ctx.runEmails();
			expect(sendingPropsDuringSend).toEqual([]);
			expect(f.gmail).toHaveLength(1);
			expect(f.sentCell(2)).toBe('Confirmation');
		});

		test('12. draft mode finds the draft in drafts and ignores sent messages', () => {
			const startMs = Date.parse('2026-12-10T14:00:00Z');
			const f = fakes({
				templates: templateGrid({ booked: 'Draft' }),
				shifts: [idRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'sh-1')],
				nowMs: startMs + 5 * 60 * 1000,
				props: {
					'emailsSending:sh-1:booked': JSON.stringify({
						at: startMs,
						mode: 'draft',
						person: 'p-2',
						stamp: '2026-12-10 09:00'
					})
				},
				gmailMessages: [
					{
						to: 'alex@example.com',
						subject: "You're booked: Made-up Market, December 12th",
						dateMs: startMs,
						isDraft: true
					}
				]
			});
			f.ctx.runEmails();
			expect(f.gmail).toEqual([]);
			expect(f.gmailSearches).toHaveLength(1);
			expect(f.gmailSearches[0].query).toMatch(/^in:drafts to:alex@example\.com after:\d+$/);
			expect(f.sentCell(2)).toBe('Confirmation');
			expect(f.sentNote(2)).toBe('Confirmation drafted 2026-12-10 09:00 [id:p-2 v:44bcc2]');
			expect(f.props['emailsSending:sh-1:booked']).toBeUndefined();
		});

		test('sort during the run before a mark step writes to the moved row and nothing to the wrong row', () => {
			let sorted = false;
			const f = fakes({
				templates: templateGrid({ booked: 'Off' }),
				shifts: [
					idRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'sh-1'),
					idRow('2026-12-12', '1pm', '3pm', 'Made-up Market', 'Sam Rivera', 'Went', 'sh-2')
				],
				onBeforeRead: (tab, row, _col, rows, cols) => {
					if (!sorted && tab === 'Shifts' && row === 2 && rows === 1 && cols > 1) {
						sorted = true;
						const header = f.tabs.Shifts.values[0];
						f.tabs.Shifts.values = [header, f.tabs.Shifts.values[2], f.tabs.Shifts.values[1]];
					}
				}
			});
			f.ctx.runEmails();
			expect(sorted).toBe(true);
			expect(f.writes).toEqual([{ tab: 'Shifts', row: 3, col: SENT_COL, value: 'Confirmation' }]);
			expect(f.sentCell(2)).toBe('');
			expect(f.sentCell(3)).toBe('Confirmation');
		});

		test('sort during the run before No report flag and chip steps writes to the moved row and nothing to the wrong row', () => {
			const fuHeader = [...PEOPLE_HEADER, 'Follow up on'];
			const fuPeople = [
				fuHeader,
				['Sam Rivera', 'Onboarding call done', 'sam@example.com', LINK, 'Welcome', 'p-1', ''],
				['Alex Kim', 'Onboarding call done', 'alex@example.com', `${LINK}-2`, '', 'p-2', '2026-12-20']
			];
			let sorted = false;
			const f = fakes({
				templates: templateGrid({ booked: 'Off', reminder: 'Off', report: 'Off' }),
				shifts: [
					idRow('2026-12-13', '10am', '12pm', 'Made-up Market', 'Sam Rivera', WITH_SHEETS, 'sh-1', '', 'Confirmation, After-shift'),
					idRow('2026-12-13', '1pm', '3pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'sh-2', '', 'Confirmation, After-shift'),
					idRow('2026-12-13', '3pm', '5pm', 'Made-up Market', 'Sam Rivera', 'Went', 'sh-3', '', '')
				],
				people: fuPeople,
				now: '2026-12-15 15:00',
				onBeforeRead: (tab, row, _col, rows, cols) => {
					if (!sorted && tab === 'Shifts' && row === 2 && rows === 1 && cols > 1) {
						sorted = true;
						const header = f.tabs.Shifts.values[0];
						const body = f.tabs.Shifts.values.slice(1).reverse();
						f.tabs.Shifts.values = [header, ...body];
					}
				}
			});
			f.ctx.runEmails();
			expect(sorted).toBe(true);
			// sh-3 is now row 2 (Went, untouched), sh-2 is row 3 (Alex, chip), sh-1 is row 4 (Sam, flag).
			expect(f.sentCell(2)).toBe('');
			expect(f.sentCell(3)).toBe('Confirmation, After-shift, No report');
			expect(f.sentCell(4)).toBe('Confirmation, After-shift, No report');
			expect(f.tabs.People.values[1][fuHeader.length - 1]).toBe('2026-12-15');
			expect(f.tabs.People.values[2][fuHeader.length - 1]).toBe('2026-12-20');
		});

		test('two steps for one row in one run (booked mark + reminder email, and booked email + reminder mark) both record correctly', () => {
			// Case A: booked Off (mark) + reminder Send (email) on the same row.
			const a = fakes({
				templates: templateGrid({ booked: 'Off', reminder: 'Send' }),
				shifts: [idRow('2026-12-11', '7pm', '9pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'sh-1')],
				now: '2026-12-10 18:00'
			});
			a.ctx.runEmails();
			expect(a.gmail).toHaveLength(1);
			expect(a.sentCell(2)).toBe('Confirmation, Day-before');
			expect(a.sentNote(2)).toBe(
				'Confirmation not sent, Off 2026-12-10 18:00 [id:p-2 v:44bcc2]\nDay-before sent 2026-12-10 [id:p-2 v:44bcc2]'
			);
			expect(a.props['emailsSending:sh-1:reminder']).toBeUndefined();

			// Case B: booked Send (email) + reminder mark (not sent, booked) on the same row, even after a sort before the run's first write.
			let sorted = false;
			const b = fakes({
				templates: templateGrid({ booked: 'Send', reminder: 'Send' }),
				shifts: [
					idRow('2026-12-11', '7pm', '9pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'sh-1'),
					idRow('2026-12-12', '1pm', '3pm', 'Made-up Market', 'Sam Rivera', 'Went', 'sh-2')
				],
				now: '2026-12-10 18:00',
				onBeforeRead: (tab, row, _col, rows, cols) => {
					if (!sorted && tab === 'Shifts' && row === 2 && rows === 1 && cols > 1) {
						sorted = true;
						const header = b.tabs.Shifts.values[0];
						b.tabs.Shifts.values = [header, b.tabs.Shifts.values[2], b.tabs.Shifts.values[1]];
					}
				}
			});
			b.ctx.runEmails();
			expect(sorted).toBe(true);
			expect(b.gmail).toHaveLength(1);
			expect(b.sentCell(2)).toBe('');
			expect(b.sentCell(3)).toBe('Confirmation, Day-before');
			expect(b.sentNote(3)).toBe(
				'Confirmation sent 2026-12-10 18:00 [id:p-2 v:44bcc2]\nDay-before not sent, booked 2026-12-10 [id:p-2 v:44bcc2]'
			);
			expect(b.props['emailsSending:sh-1:booked']).toBeUndefined();
		});

		test('reads the sending records once on a timed run, and on an edit only when an email is due', () => {
			const count = (status: string, how: 'timed' | 'edit') => {
				const f = fakes({
					templates: templateGrid({ booked: 'Send' }),
					shifts: [
						idRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', status, 'sh-1'),
						idRow('2026-12-12', '1pm', '3pm', 'Made-up Market', 'Sam Rivera', status, 'sh-2')
					]
				});
				let loads = 0;
				const real = f.ctx.welcomeLoadSending_;
				f.ctx.welcomeLoadSending_ = (...args: unknown[]) => {
					loads++;
					return real(...args);
				};
				f.ctx.emailsRunLocked_(how === 'edit', null);
				return loads;
			};
			expect(count('Tentative', 'timed')).toBe(1);
			expect(count(WITH_SHEETS, 'timed')).toBe(1);
			expect(count('Tentative', 'edit')).toBe(1);
			expect(count('Went', 'edit')).toBe(0);
			expect(count(WITH_SHEETS, 'edit')).toBe(1);
		});

		test('clearing the chip sends again, even when an earlier run stopped before it deleted its record', () => {
			const startMs = Date.parse('2026-12-10T14:00:00Z');
			for (const outcome of [undefined, 'sent']) {
				const row = idRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'sh-1');
				row[SENT_COL - 1] = 'Confirmation';
				const f = fakes({
					templates: templateGrid({ booked: 'Send' }),
					shifts: [row],
					nowMs: startMs,
					gmailMessages: [{ to: 'alex@example.com', subject: "You're booked: Made-up Market, December 12th", dateMs: startMs - 60_000, isDraft: false }],
					props: { 'emailsSending:sh-1:booked': JSON.stringify({ at: startMs - 60_000, mode: 'send', person: 'p-2', stamp: '2026-12-10 08:59', outcome }) }
				});
				f.ctx.runEmails();
				expect(f.gmail).toEqual([]);
				expect(f.props['emailsSending:sh-1:booked']).toBeUndefined();
				f.tabs.Shifts.values[1][SENT_COL - 1] = '';
				f.ctx.runEmails();
				expect(f.gmail.map((g) => g.to)).toEqual(['alex@example.com']);
				expect(f.sentCell(2)).toBe('Confirmation');
			}
		});

		test('Shifts sorted while the email is on its way: the chip lands on its own shift, and nothing goes twice', () => {
			const f = fakes({
				templates: templateGrid({ booked: 'Send' }),
				shifts: [
					idRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'sh-1'),
					idRow('2026-12-20', '1pm', '3pm', 'Made-up Market', '', '', 'sh-2')
				],
				onBeforeSend: () => {
					const v = f.tabs.Shifts.values;
					[v[1], v[2]] = [v[2], v[1]];
				}
			});
			f.ctx.runEmails();
			f.setOnBeforeSend(undefined);
			f.advanceMs(5 * 60 * 1000);
			f.ctx.runEmails();
			expect(f.gmail.map((g) => g.to)).toEqual(['alex@example.com']);
			expect([f.sentCell(2), f.sentCell(3)]).toEqual(['', 'Confirmation']);
			expect(f.props['emailsSending:sh-1:booked']).toBeUndefined();
		});

		test('a shift edited while its email is on its way: no alert, no second email, and the next run adds the chip', () => {
			const f = fakes({
				templates: templateGrid({ booked: 'Send' }),
				shifts: [idRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'sh-1')],
				onBeforeSend: () => {
					f.tabs.Shifts.values[1][2] = '1pm';
				}
			});
			f.ctx.runEmails();
			expect(f.sentCell(2)).toBe('');
			expect(JSON.parse(f.props['emailsSending:sh-1:booked']).outcome).toBe('sent');
			f.setOnBeforeSend(undefined);
			f.ctx.runEmails();
			expect(f.gmail).toHaveLength(1);
			expect(f.mailed).toEqual([]);
			expect(f.sentCell(2)).toBe('Confirmation');
			expect(f.props['emailsSending:sh-1:booked']).toBeUndefined();
		});

		test('a property store error before a send leaves that email for the next run, with no alert and the others unharmed', () => {
			const f = fakes({
				templates: templateGrid({ booked: 'Send' }),
				shifts: [
					idRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'sh-1'),
					idRow('2026-12-12', '1pm', '3pm', 'Made-up Market', 'Sam Rivera', WITH_SHEETS, 'sh-2')
				]
			});
			const store = f.ctx.PropertiesService.getScriptProperties();
			let failing = true;
			f.ctx.PropertiesService.getScriptProperties = () => ({
				...store,
				setProperty: (k: string, v: string) => {
					if (failing && k === 'emailsSending:sh-1:booked') throw new Error('store error');
					store.setProperty(k, v);
				}
			});
			f.ctx.runEmails();
			expect(f.gmail.map((g) => g.to)).toEqual(['sam@example.com']);
			expect(f.sentCell(2)).toBe('');
			expect(f.mailed).toEqual([]);
			failing = false;
			f.ctx.runEmails();
			expect(f.gmail.map((g) => g.to)).toEqual(['sam@example.com', 'alex@example.com']);
		});

		test('a property store error after a send sends no alert and no second email, and the record goes on the next run', () => {
			const f = fakes({
				templates: templateGrid({ booked: 'Send' }),
				shifts: [idRow('2026-12-12', '10am', '12pm', 'Made-up Market', 'Alex Kim', WITH_SHEETS, 'sh-1')]
			});
			const store = f.ctx.PropertiesService.getScriptProperties();
			let failing = true;
			f.ctx.PropertiesService.getScriptProperties = () => ({
				...store,
				deleteProperty: (k: string) => {
					if (failing) throw new Error('store error');
					store.deleteProperty(k);
				}
			});
			f.ctx.runEmails();
			expect(f.sentCell(2)).toBe('Confirmation');
			expect(f.mailed).toEqual([]);
			expect(f.props['emailsSending:sh-1:booked']).toBeDefined();
			failing = false;
			f.ctx.runEmails();
			expect(f.gmail).toHaveLength(1);
			expect(f.props['emailsSending:sh-1:booked']).toBeUndefined();
		});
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
		expect(Object.keys(mine).every((k) => /^(emails|EMAILS_|onEditEmails|runEmails|installEmailTriggers|acceptPeopleAsIs|acceptShiftsAsIs|acceptSheetLogAsIs)/.test(k))).toBe(true);
		const coreOnly = vm.createContext({});
		vm.runInContext(WELCOME_CORE, coreOnly);
		const coreKeys = new Set(Object.keys(coreOnly));
		const addedInWelcomeMain = Object.keys(ctx).filter((k) => !coreKeys.has(k));
		expect(
			addedInWelcomeMain.every((k) => /^(welcome|WELCOME_|runWelcome|onEditWelcome|installTriggers|migrateEmailStatus|emailStatusMigrationContext_|logMigrationPlan_)/.test(k))
		).toBe(true);
	});

	test('the manifest keeps Eastern time and has no menu or broad spreadsheet scope', () => {
		const m = JSON.parse(readFileSync('apps-script/emails/appsscript.json', 'utf8'));
		expect(m.timeZone).toBe('America/New_York');
		expect(m.oauthScopes).not.toContain('https://www.googleapis.com/auth/script.container.ui');
		expect(m.oauthScopes).not.toContain('https://www.googleapis.com/auth/spreadsheets');
	});
});

