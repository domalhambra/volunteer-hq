/* eslint-disable @typescript-eslint/no-explicit-any */
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, test } from 'vitest';

/* People one-column sort guard for the workbook email sender. Made-up rows only. */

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
const PEOPLE_HEADER = ['Name', 'Status', 'Email', 'Web app link', 'ID'];
const SHIFTS_HEADER = ['Date', 'Start', 'End', 'Time', 'Location', 'Spots', 'Volunteer', 'Status', 'Emails sent', 'ID', 'Stack ID'];

type FakePerson = { id: string; name: string; email: string };

function twentyPeople(count = 20): FakePerson[] {
	const firsts = ['Avery', 'Blake', 'Casey', 'Devon', 'Ellis', 'Finley', 'Gale', 'Harper', 'Indigo', 'Jordan', 'Kai', 'Logan', 'Morgan', 'Noel', 'Oakley', 'Parker', 'Quinn', 'Rowan', 'Sage', 'Taylor'];
	const lasts = ['Alvarez', 'Brooks', 'Chen', 'Diaz', 'Evans', 'Flores', 'Grant', 'Hayes', 'Ibarra', 'Jones', 'Kim', 'Lopez', 'Mills', 'Nguyen', 'Ortiz', 'Park', 'Quinn', 'Rivera', 'Singh', 'Torres'];
	return Array.from({ length: count }, (_, i) => {
		const n = i + 1;
		return {
			id: `p-${String(n).padStart(3, '0')}`,
			name: `${firsts[i % firsts.length]} ${lasts[i % lasts.length]}${n > 20 ? ` ${n}` : ''}`,
			email: `person${n}@example.org`
		};
	});
}

function peopleGrid(people: FakePerson[]) {
	return [PEOPLE_HEADER, ...people.map((p, i) => [p.name, 'Onboarding call done', p.email, `${LINK}-${i + 1}`, p.id])];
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

function makeHarness(o: { people: unknown[][]; shifts: unknown[][]; modes?: Record<string, string>; props?: Record<string, string> }) {
	const tabs: Record<string, { values: unknown[][]; notes?: string[][] }> = {
		'Email templates': { values: templateGrid(o.modes ?? { booked: 'Send' }) },
		People: { values: o.people.map((r) => r.slice()) },
		Shifts: { values: [SHIFTS_HEADER, ...o.shifts.map((r) => r.slice())] },
		Places: { values: [['Name', 'Address'], ['Made-up Market', '1 Made-up St NW']] },
		'Sheet log': { values: [['ID', 'Sheets', 'Drop-off/pickup scheduled', 'Who delivers', 'Handoff location', 'Delivered on']] }
	};
	const notesOf = (t: { values: unknown[][]; notes?: string[][] }) => {
		if (!t.notes) t.notes = [];
		while (t.notes.length < t.values.length) {
			t.notes.push(t.values[t.notes.length].map(() => ''));
		}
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
	const sheetFor = (name: string) => {
		const t = tabs[name];
		if (!t) return null;
		return {
			getName: () => name,
			getDataRange: () => ({
				getValues: () => t.values.map((r) => r.slice()),
				getDisplayValues: () => t.values.map((r) => r.map((c) => (c == null ? '' : String(c)))),
				getNotes: () => notesOf(t).map((r) => r.slice())
			}),
			getRange: (row: number, col: number) => ({
				getFormula: () => '',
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
						props[k] = v;
					},
					getProperties: () => ({ ...props }),
					getKeys: () => Object.keys(props),
					deleteProperty: (k: string) => {
						delete props[k];
					}
				})
			}
		},
		true
	);
	return { ctx, tabs, writes, gmail, mailed, logs, props };
}

describe('Core.js People sort guard (pure functions)', () => {
	test('emailsPeopleFingerprint builds compact hashed map with no raw names or emails, skipping blank and duplicate IDs', () => {
		const grid = [
			PEOPLE_HEADER,
			['Avery Alvarez', 'Onboarding call done', 'Avery@Example.ORG ', LINK, 'p-001'],
			['Blake Brooks', 'Onboarding call done', 'blake@example.org', LINK, ''],
			['Casey Chen', 'Onboarding call done', 'casey@example.org', LINK, 'dup-1'],
			['Devon Diaz', 'Onboarding call done', 'devon@example.org', LINK, 'dup-1']
		];
		const fp = core.emailsPeopleFingerprint(core.emailsReadPeople(grid));
		expect(Object.keys(fp)).toEqual(['p-001']);
		expect(fp['p-001']).not.toContain('avery');
		expect(fp['p-001']).not.toContain('example.org');
		// Normalized name and email give the exact same fingerprint.
		const normalized = [
			PEOPLE_HEADER,
			['  avery   alvarez ', 'Onboarding call done', 'avery@example.org', LINK, 'p-001']
		];
		expect(core.emailsPeopleFingerprint(core.emailsReadPeople(normalized))).toEqual(fp);
	});

	test('emailsPackFingerprint and emailsUnpackFingerprint split across keys under the chunk limit and round-trip', () => {
		const fp = core.emailsPeopleFingerprint(core.emailsReadPeople(peopleGrid(twentyPeople(20))));
		const packed = core.emailsPackFingerprint(fp, 120);
		const keys = Object.keys(packed);
		expect(keys.length).toBeGreaterThan(1);
		for (const k of keys) expect(packed[k].length).toBeLessThanOrEqual(120);
		expect(core.emailsUnpackFingerprint(packed)).toEqual(fp);
		expect(core.emailsUnpackFingerprint({ emailsBaselineDone: '2026-12-09' })).toBeNull();
	});

	test('emailsCheckPeopleSort detects one-column sort and passes first run, one rename, <10%, email change, and whole-row sort', () => {
		const people = twentyPeople(20);
		const fp1 = core.emailsPeopleFingerprint(core.emailsReadPeople(peopleGrid(people)));

		// First run (no stored fingerprint).
		expect(core.emailsCheckPeopleSort(null, fp1)).toMatchObject({ hold: false, firstRun: true });

		// 5 of 20 names rotated while IDs and emails stayed put -> HOLD.
		const rotated = people.map((p, i) => (i < 5 ? { ...p, name: people[(i + 1) % 5].name } : p));
		const fpRotated = core.emailsPeopleFingerprint(core.emailsReadPeople(peopleGrid(rotated)));
		expect(core.emailsCheckPeopleSort(fp1, fpRotated)).toMatchObject({ hold: true, changed: 5, anchored: 20 });

		// 1 person renamed -> OK.
		const oneRename = people.map((p, i) => (i === 0 ? { ...p, name: 'Avery Alvarez-Smith' } : p));
		const fpOne = core.emailsPeopleFingerprint(core.emailsReadPeople(peopleGrid(oneRename)));
		expect(core.emailsCheckPeopleSort(fp1, fpOne)).toMatchObject({ hold: false, changed: 1, anchored: 20 });

		// 2 people renamed -> OK.
		const twoRenames = people.map((p, i) => (i < 2 ? { ...p, name: `${p.name} Jr` } : p));
		const fpTwo = core.emailsPeopleFingerprint(core.emailsReadPeople(peopleGrid(twoRenames)));
		expect(core.emailsCheckPeopleSort(fp1, fpTwo)).toMatchObject({ hold: false, changed: 2, anchored: 20 });

		// Whole-row sort (ID, name, email move together) -> OK, 0 changed.
		const wholeSorted = [...people].reverse();
		const fpWhole = core.emailsPeopleFingerprint(core.emailsReadPeople(peopleGrid(wholeSorted)));
		expect(core.emailsCheckPeopleSort(fp1, fpWhole)).toMatchObject({ hold: false, changed: 0, anchored: 20 });

		// 5 people changed email while keeping names -> NOT anchored by unchanged email -> OK.
		const emailsChanged = people.map((p, i) => (i < 5 ? { ...p, email: `new${i}@example.org` } : p));
		const fpEmail = core.emailsPeopleFingerprint(core.emailsReadPeople(peopleGrid(emailsChanged)));
		expect(core.emailsCheckPeopleSort(fp1, fpEmail)).toMatchObject({ hold: false, changed: 0, anchored: 15 });
	});
});

describe('Main.js People sort guard (end-to-end)', () => {
	const bookedShift = (volunteer: string) => [
		'2026-12-12', '10am', '12pm', '', 'Made-up Market', '1 of 1', volunteer, 'Confirmed with sheets', '', 's-1', ''
	];

	test('first run stores fingerprint and sends normally; one-column sort holds everything, alerts with exact words, keeps stored fingerprint; undo resumes', () => {
		const people = twentyPeople(20);
		const h = makeHarness({
			people: peopleGrid(people),
			shifts: [bookedShift(people[0].name)],
			modes: { booked: 'Send' }
		});

		// First run: no stored fingerprint -> sends normally and stores fingerprint.
		h.ctx.runEmails();
		expect(h.gmail).toHaveLength(1);
		expect(h.gmail[0].to).toBe('person1@example.org');
		expect(h.mailed).toEqual([]);
		const fpKeys = Object.keys(h.props).filter((k) => k.startsWith('emailsPeopleFp:'));
		expect(fpKeys.length).toBeGreaterThan(0);
		const savedFpSnapshot = Object.fromEntries(fpKeys.map((k) => [k, h.props[k]]));

		// Add a second shift for person 2, then simulate a one-column sort of the first 5 names.
		h.tabs.Shifts.values.push(bookedShift(people[1].name));
		const rotated = people.map((p, i) => (i < 5 ? { ...p, name: people[(i + 1) % 5].name } : p));
		h.tabs.People.values = peopleGrid(rotated);

		const writesBefore = h.writes.length;
		h.ctx.runEmails();

		// Nothing sent or drafted, nothing written to Shifts Emails sent.
		expect(h.gmail).toHaveLength(1);
		expect(h.writes).toHaveLength(writesBefore);

		// Existing failure-alert path fired with exact words.
		expect(h.mailed).toHaveLength(1);
		expect(h.mailed[0].body).toContain(
			'Volunteer emails held: People names look sorted on their own (names moved but IDs and emails stayed). Undo the sort, or sort whole rows only. Nothing was sent.'
		);

		// Stored fingerprint was NOT updated while signal held.
		for (const k of fpKeys) expect(h.props[k]).toBe(savedFpSnapshot[k]);

		// Logs hold no volunteer name or email.
		const allLogs = h.logs.join('\n');
		for (const p of people) {
			expect(allLogs).not.toContain(p.name);
			expect(allLogs).not.toContain(p.email);
		}

		// Undo the sort -> next run resumes and sends the held shift email to the right person.
		h.tabs.People.values = peopleGrid(people);
		h.ctx.runEmails();
		expect(h.gmail).toHaveLength(2);
		expect(h.gmail[1].to).toBe('person2@example.org');
	});

	test('one genuine rename or a whole-row sort sends normally and refreshes the fingerprint', () => {
		const people = twentyPeople(20);
		const h = makeHarness({
			people: peopleGrid(people),
			shifts: [bookedShift(people[0].name)],
			modes: { booked: 'Send' }
		});
		h.ctx.runEmails();
		expect(h.gmail).toHaveLength(1);

		// Whole-row sort + rename 1 person -> still sends cleanly.
		const renamed = people.map((p, i) => (i === 1 ? { ...p, name: 'Blake Brooks-Lee' } : p));
		h.tabs.People.values = peopleGrid([...renamed].reverse());
		h.tabs.Shifts.values.push(bookedShift('Blake Brooks-Lee'));
		h.ctx.runEmails();

		expect(h.gmail).toHaveLength(2);
		expect(h.gmail[1].to).toBe('person2@example.org');
		expect(h.mailed).toEqual([]);

		// Fingerprint was refreshed with the renamed person.
		const updatedFp = core.emailsUnpackFingerprint(h.props);
		const expectedFp = core.emailsPeopleFingerprint(core.emailsReadPeople(peopleGrid(renamed)));
		expect(updatedFp).toEqual(expectedFp);
	});

	test('stale extra fingerprint chunks are removed when People shrinks', () => {
		const people = twentyPeople(20);
		const h = makeHarness({
			people: peopleGrid(people),
			shifts: [],
			props: { 'emailsPeopleFp:0': '{}', 'emailsPeopleFp:1': '{"stale":"abc123.def456"}' }
		});
		h.ctx.runEmails();
		expect(h.props['emailsPeopleFp:0']).toBeDefined();
		expect(h.props['emailsPeopleFp:1']).toBeUndefined();
	});
});
