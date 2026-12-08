import { describe, expect, test } from 'vitest';
import {
	ask,
	askSheets,
	booked,
	changed,
	howDidItGo,
	placeReminder,
	reminder,
	runnerRequest,
	setupFormAsk,
	theWeek,
	smsLink,
	smsText,
	whoIsFree,
	yourLink,
	type Message
} from '../../src/lib/schedule/messages';
import { dennisWords } from '../../src/lib/schedule/dennisWords';
import { dateWords, shortDateWords } from '../../src/lib/schedule/dates';
import { checkTemplate, defaultTemplates, EMAILS, type Template, type TemplateKey } from '../../src/lib/schedule/templates';

// Made-up facts only.
const GROUP = 'Made-up Neighbors for Testing';
const D = defaultTemplates(GROUP);
const LINK = 'https://app.example.org/v/tok-made-up';
const SHIFT = { where: 'Example Market', address: '100 Example St NW', date: '2025-12-04', start: '09:00', end: '12:00' };
const NO_ADDRESS = { ...SHIFT, where: 'Sample Library', address: null, date: '2025-12-06', start: '13:30', end: '15:00' };
const base = { bookingKey: 'b1', personKey: 'p1', name: 'Avery Example', email: 'avery@example.org', shift: SHIFT, group: GROUP };
/** The default list, as the app's own words carry it once approval is retired. */
const WORDS = dennisWords();

type Build = (link: string | null, template?: Template | null) => Message;

/** Each email, built with a link (live) or without one (mirror). Several shapes per email where today's words branch. */
const CASES: [TemplateKey, string, Build][] = [
	['setup', 'onboarding form', (_l, template) => setupFormAsk({ personKey: 'p1', name: 'Avery Example', email: 'avery@example.org', link: 'https://forms.example.org/made-up', group: GROUP, template })],
	['sheets', 'sheets question', (link, template) => askSheets({ ...base, link, template })],
	['booked', 'with the default list', (link, template) => booked({ ...base, link, words: WORDS, template })],
	['booked', 'no address', (link, template) => booked({ ...base, shift: NO_ADDRESS, link, words: WORDS, template })],
	[
		'reminder',
		'sheets line and partners',
		(link, template) =>
			reminder({ ...base, partners: ['Blake', 'Casey'], confirmed: false, link, sheets: 'Bring your petition sheets and a pen.', template })
	],
	['reminder', 'no sheets line, nobody else', (link, template) => reminder({ ...base, partners: [], confirmed: false, link, template })],
	[
		'reminder-confirmed',
		'sheets line and partners',
		(link, template) => reminder({ ...base, partners: ['Blake'], confirmed: true, link, sheets: 'Pick up your sheets: front desk, Friday.', template })
	],
	['reminder-confirmed', 'nothing extra', (link, template) => reminder({ ...base, shift: NO_ADDRESS, partners: [], confirmed: true, link, template })],
	['reminder-place', 'everyone in Bcc', (_l, template) => placeReminder({ shiftKey: 's1', emails: ['a@example.org', 'b@example.org'], shift: SHIFT, group: GROUP, template })],
	['report', 'the same day', (link, template) => howDidItGo({ ...base, link, today: SHIFT.date, template })],
	['report', 'days later', (link, template) => howDidItGo({ ...base, link, today: '2025-12-07', template })],
	['report', 'weeks later', (link, template) => howDidItGo({ ...base, link, today: '2025-12-29', template })],
	['changed', 'moved', (link, template) => changed({ ...base, from: SHIFT, to: NO_ADDRESS, link, template })],
	['changed', 'called off', (link, template) => changed({ ...base, from: SHIFT, to: null, link, template })],
	[
		'runner',
		'a count, a home address',
		(link, template) =>
			runnerRequest({ runId: 'r1', kind: 'delivery', runner: 'Robin Sample', email: 'robin@example.org', volunteer: 'Sky Example', address: '1 Sample Ct', where: null, date: SHIFT.date, sheets: 20, group: GROUP, link, template })
	],
	[
		'runner',
		'no count, no place',
		(link, template) =>
			runnerRequest({ runId: 'r2', kind: 'delivery', runner: 'Robin', email: null, volunteer: 'Sky', address: null, where: null, date: NO_ADDRESS.date, sheets: null, group: GROUP, link, template })
	],
	[
		'runner',
		'a place and an address',
		(link, template) =>
			runnerRequest({ runId: 'r3', kind: 'delivery', runner: 'Robin Sample', email: null, volunteer: 'Sky Example', address: '1 Sample Ct, Unit 2', where: 'Example Market', date: SHIFT.date, sheets: 1, group: GROUP, link, template })
	],
	['ask', 'nobody else on', (link, template) => ask({ ...base, about: 'ask:b1', partners: [], link, template })],
	['link', 'own page', (_l, template) => yourLink({ personKey: 'p1', name: 'Avery Example', email: 'avery@example.org', link: LINK, group: GROUP, template })],
	[
		'week',
		'with a note',
		(_l, template) =>
			theWeek({
				monday: '2025-12-08',
				from: '2025-12-08',
				to: '2025-12-14',
				emails: ['staff@example.org'],
				sentence: 'Three shifts this week, two still open.',
				extra: 'Made-up note from the organizer.',
				days: [
					{ date: '2025-12-09', lines: ['Example Market, 9 am to noon: Avery, Blake'] },
					{ date: '2025-12-11', lines: ['Sample Library, 1:30 to 3 pm: nobody yet', 'Example Market, 4 to 6 pm: 1 open spot'] }
				],
				group: GROUP,
				template
			})
	],
	[
		'week',
		'no note, no shifts',
		(_l, template) =>
			theWeek({ monday: '2025-12-08', from: '2025-12-08', to: '2025-12-14', emails: [], sentence: 'No shifts this week.', extra: '  ', days: [], group: GROUP, template })
	]
];

const parts = (m: Message) => ({ subject: m.subject, body: m.body, lines: m.lines });

describe('defaultTemplates', () => {
	test('one for every email, each one the check passes', () => {
		expect(Object.keys(D).sort()).toEqual(Object.keys(EMAILS).sort());
		for (const key of Object.keys(EMAILS) as TemplateKey[]) expect(checkTemplate(key, D[key]).tone, key).not.toBe('red');
	});

	test("the group's name is written in from the argument", () => {
		const other = defaultTemplates('Another Made-up Group');
		expect(D.setup.subject).toContain(GROUP);
		expect(other.setup.subject).toContain('Another Made-up Group');
		expect(JSON.stringify(other)).not.toContain(GROUP);
	});
});

describe("a default template writes today's words exactly", () => {
	for (const [key, what, build] of CASES) {
		for (const [mode, link] of [
			['live', LINK],
			['mirror', null]
		] as const) {
			test(`${key}, ${what}, ${mode}`, () => {
				expect(parts(build(link, D[key]))).toEqual(parts(build(link)));
			});
		}
	}

	test('a pickup request keeps the app\'s own words, whatever the template', () => {
		const pickup = (template?: Template | null) =>
			runnerRequest({ runId: 'r1', kind: 'pickup', runner: 'Robin Sample', email: null, volunteer: 'Sky Example', address: '1 Sample Ct', where: null, date: SHIFT.date, sheets: null, group: GROUP, link: LINK, template });
		expect(parts(pickup({ subject: 'Made-up', body: 'Made-up {runs link}' }))).toEqual(parts(pickup()));
	});
});

/**
 * Two emails whose words today no fill-in can say (accepted). Each test pins
 * the one difference, so nothing else changes when the tab is first read.
 */
describe('where the default cannot be today\'s words', () => {
	test('ask with others on the shift: the with-clause has no fill-in', () => {
		const build = (template?: Template | null, link: string | null = LINK) => ask({ ...base, about: 'ask:b1', partners: ['Blake', 'Casey'], link, template });
		const today = build();
		const t = build(D.ask);
		expect(t.subject).toBe(today.subject);
		expect(today.body).toContain(', with Blake and Casey.');
		expect(t.body).toBe(today.body.replace(', with Blake and Casey.', '.'));
		expect(parts(build(D.ask, null))).toEqual(parts(build(null, null)));
	});

	test('free: {week} names Monday to Sunday, where the subject names Monday', () => {
		const build = (template?: Template | null, link: string | null = LINK) =>
			whoIsFree({ monday: '2025-12-08', sunday: '2025-12-14', emails: ['a@example.org'], group: GROUP, link, template });
		const today = build();
		const t = build(D.free);
		expect(t.body).toBe(today.body);
		expect(t.subject).toBe(today.subject.replace('Dec 8', 'Dec 8 to Dec 14'));
		expect(parts(build(D.free, null))).toEqual(parts(build(null, null)));
	});
});

describe('a changed template changes the email', () => {
	const ALL: [TemplateKey, Build][] = [
		...CASES.map(([k, , b]) => [k, b] as [TemplateKey, Build]),
		['free', (link, template) => whoIsFree({ monday: '2025-12-08', sunday: '2025-12-14', emails: [], group: GROUP, link, template })],
	];
	const seen = new Set<TemplateKey>();
	for (const [key, build] of ALL) {
		if (seen.has(key)) continue;
		seen.add(key);
		test(key, () => {
			const t = { subject: `Made-up subject ${key}`, body: `A made-up first line.\n${D[key].body}` };
			const m = build(LINK, t);
			const own = build(LINK);
			expect(m.subject).toBe(`Made-up subject ${key}`);
			// A text carries the app's own words, never the template's.
			expect(m.text).toBe(own.body);
			expect(smsText(m)).toBe(own.body);
			expect(own.text).toBeUndefined();
			expect(smsText(own)).toBe(own.body);
			expect({ ...m, subject: own.subject, body: own.body, lines: own.lines, text: undefined }).toEqual({ ...own, text: undefined });
			if (key === 'week') expect(m.body.split('\n')[2]).toBe('A made-up first line.');
			else expect(m.body.split('\n')[0]).toBe('A made-up first line.');
		});
	}
	// The Welcome email has no builder: the workbook's script sends it, and Messages never offers it.
	test('every email has a case, but the Welcome email', () =>
		expect([...seen].sort()).toEqual(Object.keys(EMAILS).filter((k) => k !== 'welcome').sort()));
});

describe('texts', () => {
	test("a templated ask keeps its text in today's words", () => {
		const build = (template?: Template | null) => ask({ ...base, about: 'ask:b1', partners: ['Blake'], link: LINK, template });
		const today = build();
		const m = build({ subject: 'Made-up subject', body: 'Made-up words for Dennis. {yes or no link}' });
		expect(m.body).toBe(`Made-up words for Dennis. ${LINK}`);
		expect(smsLink('202-555-0101', smsText(m))).toBe(smsLink('202-555-0101', today.body));
	});
});

describe('fill-in values', () => {
	test('{new shift} carries its lead-in, or is the called-off line', () => {
		const t = { subject: 's', body: 'X\n{new shift}\nY {your link}' };
		expect(changed({ ...base, from: SHIFT, to: NO_ADDRESS, link: LINK, template: t }).body).toBe(
			`X\nNow you're at:\n\nSaturday, December 6\n1:30 to 3 pm\nSample Library\nY ${LINK}`
		);
		expect(changed({ ...base, from: SHIFT, to: null, link: LINK, template: t }).body).toBe(
			`X\nThat shift is off for you now. Thank you for being ready to help.\nY ${LINK}`
		);
	});

	test('{when} uses the builder\'s today', () => {
		const t = { subject: 's', body: '{when} {report link}' };
		expect(howDidItGo({ ...base, link: LINK, today: '2025-12-05', template: t }).body).toBe(`on Thursday ${LINK}/report?booking=b1`);
	});

	test('{long date} is the date as a body writes it; {sheets} the count or "some"', () => {
		const t = { subject: '{date}', body: '{long date}; {sheets}; {place} {runs link}' };
		const run = (sheets: number | null, address: string | null) =>
			runnerRequest({ runId: 'r1', kind: 'delivery', runner: 'Robin', email: null, volunteer: 'Sky', address, where: null, date: SHIFT.date, sheets, group: GROUP, link: LINK, template: t });
		expect(run(40, '1 Sample Ct')).toMatchObject({ subject: 'Dec 4', body: `Thursday, December 4; 40; 1 Sample Ct ${LINK}` });
		expect(run(null, null).body).toBe(`Thursday, December 4; some; Ask me for the address. ${LINK}`);
		expect(ask({ ...base, about: 'ask:b1', partners: [], link: LINK, template: { subject: 's', body: '{long date} {yes or no link}' } }).body).toBe(
			`Thursday, December 4 ${LINK}`
		);
	});

	test('ask gets no {with line}', () => {
		const t = { subject: 's', body: 'A\n{with line}\nB {yes or no link}' };
		expect(ask({ ...base, about: 'ask:b1', partners: ['Blake'], link: LINK, template: t }).body).toBe(`A\nB ${LINK}`);
	});

	test("the week puts the organizer's note above the template", () => {
		const t = { subject: '{week}', body: 'Made-up opening.\n{schedule}' };
		const m = theWeek({ monday: '2025-12-08', from: '2025-12-08', to: '2025-12-14', emails: [], sentence: 'One shift.', extra: 'Note.', days: [], group: GROUP, template: t });
		expect(m.subject).toBe('Dec 8 to Dec 14');
		expect(m.body).toBe('Note.\n\nMade-up opening.\nOne shift.');
	});
});
