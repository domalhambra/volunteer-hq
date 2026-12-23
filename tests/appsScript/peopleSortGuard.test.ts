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
const PEOPLE_HEADER = ['Name', 'Status', 'Email', 'Phone', 'Web app link', 'ID'];
const SHIFTS_HEADER = ['Date', 'Start', 'End', 'Time', 'Location', 'Spots', 'Volunteer', 'Status', 'Emails sent', 'ID', 'Stack ID'];

type FakePerson = { id: string; name: string; email: string; phone?: string; status?: string; link?: string };

function twentyPeople(count = 20): FakePerson[] {
	const firsts = ['Avery', 'Blake', 'Casey', 'Devon', 'Ellis', 'Finley', 'Gale', 'Harper', 'Indigo', 'Jordan', 'Kai', 'Logan', 'Morgan', 'Noel', 'Oakley', 'Parker', 'Quinn', 'Rowan', 'Sage', 'Taylor'];
	const lasts = ['Alvarez', 'Brooks', 'Chen', 'Diaz', 'Evans', 'Flores', 'Grant', 'Hayes', 'Ibarra', 'Jones', 'Kim', 'Lopez', 'Mills', 'Nguyen', 'Ortiz', 'Park', 'Quinn', 'Rivera', 'Singh', 'Torres'];
	const statuses = ['Currently Uninterested', 'Filled Out Onboard Form', "Onboard Call Done, Don't Welcome", 'Onboard Call Done, Send Welcome', ''];
	return Array.from({ length: count }, (_, i) => {
		const n = i + 1;
		return {
			id: `p-${String(n).padStart(3, '0')}`,
			name: `${firsts[i % firsts.length]} ${lasts[i % lasts.length]}${n > 20 ? ` ${n}` : ''}`,
			email: `person${n}@example.org`,
			phone: `202-555-${String(1000 + n)}`,
			status: statuses[i % statuses.length],
			link: `${LINK}-${n}`
		};
	});
}

function peopleGrid(people: FakePerson[]) {
	return [
		PEOPLE_HEADER,
		...people.map((p, i) => [p.name, p.status ?? 'Onboard Call Done, Send Welcome', p.email, p.phone ?? '', p.link ?? `${LINK}-${i + 1}`, p.id])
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

function makeHarness(o: { people: unknown[][]; shifts: unknown[][]; modes?: Record<string, string>; templates?: unknown[][]; props?: Record<string, string> }) {
	const tabs: Record<string, { values: unknown[][]; notes?: string[][] }> = {
		'Email templates': { values: o.templates ? o.templates.map((r) => r.slice()) : templateGrid(o.modes ?? { booked: 'Send' }) },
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

describe('Core.js People sort guard (pure functions)', () => {
	test('emailsPeopleFingerprint builds compact hashed map with no raw values, skipping blank and duplicate IDs, and matches welcomePeopleFingerprint byte-for-byte', () => {
		const grid = [
			PEOPLE_HEADER,
			['Avery Alvarez', 'Onboard Call Done, Send Welcome', 'Avery@Example.ORG ', '(202) 555-0101', LINK, 'p-001'],
			['Blake Brooks', 'Onboard Call Done, Send Welcome', 'blake@example.org', '202-555-0102', LINK, ''],
			['Casey Chen', 'Onboard Call Done, Send Welcome', 'casey@example.org', '202-555-0103', LINK, 'dup-1'],
			['Devon Diaz', 'Onboard Call Done, Send Welcome', 'devon@example.org', '202-555-0104', LINK, 'dup-1']
		];
		const fp = core.emailsPeopleFingerprint(core.emailsReadPeople(grid));
		expect(Object.keys(fp)).toEqual(['p-001']);
		expect(fp['p-001']).not.toContain('avery');
		expect(fp['p-001']).not.toContain('example.org');
		expect(fp['p-001']).not.toContain('555');
		expect(fp['p-001']).not.toContain('made-up-token');
		// Normalized name, email, phone (leading 1), and status give the exact same fingerprint.
		const normalized = [
			PEOPLE_HEADER,
			['  avery   alvarez ', '  onboard  call done,   send welcome ', 'avery@example.org', '1-202-555-0101', ` ${LINK} `, 'p-001']
		];
		expect(core.emailsPeopleFingerprint(core.emailsReadPeople(normalized))).toEqual(fp);
		// Changing any of the 5 fields changes the fingerprint (and Web app link is case-sensitive).
		expect(core.emailsPeopleFingerprint([PEOPLE_HEADER, ['Avery Alvarez', 'Currently Uninterested', 'avery@example.org', '202-555-0101', LINK, 'p-001']])).not.toEqual(fp);
		expect(core.emailsPeopleFingerprint([PEOPLE_HEADER, ['Avery Alvarez', 'Onboard Call Done, Send Welcome', 'avery@example.org', '202-555-0199', LINK, 'p-001']])).not.toEqual(fp);
		expect(core.emailsPeopleFingerprint([PEOPLE_HEADER, ['Avery Alvarez', 'Onboard Call Done, Send Welcome', 'avery@example.org', '202-555-0101', `${LINK}-X`, 'p-001']])).not.toEqual(fp);
		// Byte-identical to Welcome fingerprint and packed chunks (including when optional columns are absent).
		expect(core.emailsPackFingerprint(fp)).toEqual(core.welcomePackFingerprint(core.welcomePeopleFingerprint(grid)));
		const noPhone = grid.map((r) => r.filter((_, i) => i !== 3));
		expect(core.emailsPackFingerprint(core.emailsPeopleFingerprint(noPhone))).toEqual(
			core.welcomePackFingerprint(core.welcomePeopleFingerprint(noPhone))
		);
	});

	test('emailsPackFingerprint and emailsUnpackFingerprint split across keys under the chunk limit and round-trip', () => {
		const fp = core.emailsPeopleFingerprint(core.emailsReadPeople(peopleGrid(twentyPeople(20))));
		const packed = core.emailsPackFingerprint(fp, 120);
		const keys = Object.keys(packed);
		expect(keys.length).toBeGreaterThan(1);
		for (const k of keys) expect(packed[k].length).toBeLessThanOrEqual(120);
		const unpacked = core.emailsUnpackFingerprint(packed);
		expect(unpacked).toEqual(fp);
		expect((unpacked as { _order?: string[] })._order).toEqual((fp as { _order?: string[] })._order);
		expect(core.emailsUnpackFingerprint({ emailsBaselineDone: '2026-12-09' })).toBeNull();
	});

	test('emailsCheckPeopleSort detects single-column, sub-range, and block sorts across all 5 fields and passes renames, 2 swaps, and whole-row sorts', () => {
		const people = twentyPeople(20);
		const fp1 = core.emailsPeopleFingerprint(core.emailsReadPeople(peopleGrid(people)));

		// First run (no stored fingerprint).
		expect(core.emailsCheckPeopleSort(null, fp1)).toMatchObject({ hold: false, firstRun: true });

		// 4 of 20 names sorted descending -> HOLD.
		const sorted4 = people.map((p, i) => (i < 4 ? { ...p, name: people[3 - i].name } : p));
		expect(core.emailsCheckPeopleSort(fp1, core.emailsPeopleFingerprint(peopleGrid(sorted4)))).toMatchObject({ hold: true, changed: 4, anchored: 20 });

		// Email alone sorted descending -> HOLD.
		const emailSorted = people.map((p, i) => (i < 4 ? { ...p, email: people[3 - i].email } : p));
		expect(core.emailsCheckPeopleSort(fp1, core.emailsPeopleFingerprint(peopleGrid(emailSorted)))).toMatchObject({ hold: true, changed: 4 });

		// Phone alone sorted descending -> HOLD.
		const phoneSorted = people.map((p, i) => (i < 4 ? { ...p, phone: people[3 - i].phone } : p));
		expect(core.emailsCheckPeopleSort(fp1, core.emailsPeopleFingerprint(peopleGrid(phoneSorted)))).toMatchObject({ hold: true, changed: 4 });

		// Web app link alone sorted descending -> HOLD.
		const linkSorted = people.map((p, i) => (i < 4 ? { ...p, link: people[3 - i].link } : p));
		expect(core.emailsCheckPeopleSort(fp1, core.emailsPeopleFingerprint(peopleGrid(linkSorted)))).toMatchObject({ hold: true, changed: 4 });

		// Status alone sorted descending across first 4 rows -> HOLD.
		const statusDesc = ['Onboard Call Done, Send Welcome', "Onboard Call Done, Don't Welcome", 'Filled Out Onboard Form', 'Currently Uninterested'];
		const statusSorted = people.map((p, i) => (i < 4 ? { ...p, status: statusDesc[i] } : p));
		expect(core.emailsCheckPeopleSort(fp1, core.emailsPeopleFingerprint(peopleGrid(statusSorted)))).toMatchObject({ hold: true, changed: 4 });

		// 3-column block without ID sorted descending -> HOLD.
		const blockSorted = people.map((p, i) =>
			i < 4 ? { ...p, name: people[3 - i].name, email: people[3 - i].email, phone: people[3 - i].phone } : p
		);
		expect(core.emailsCheckPeopleSort(fp1, core.emailsPeopleFingerprint(peopleGrid(blockSorted)))).toMatchObject({ hold: true, changed: 4 });

		// 4-row sub-range in 500 rows sorted ascending -> HOLD (no minShare).
		const people500 = twentyPeople(500);
		const unsorted500 = people500.map((p, i) => (i < 4 ? { ...p, name: people500[(i + 1) % 4].name } : p));
		const fp500 = core.emailsPeopleFingerprint(peopleGrid(unsorted500));
		expect(core.emailsCheckPeopleSort(fp500, core.emailsPeopleFingerprint(peopleGrid(people500)))).toMatchObject({ hold: true, changed: 4, anchored: 500 });

		// 3 genuine renames (new values) -> OK.
		const threeRenames = people.map((p, i) => (i < 3 ? { ...p, name: `${p.name} Jr` } : p));
		expect(core.emailsCheckPeopleSort(fp1, core.emailsPeopleFingerprint(peopleGrid(threeRenames)))).toMatchObject({ hold: false, changed: 0, anchored: 20 });

		// 2 swapped rows (under minRows) -> OK.
		const twoSwapped = people.map((p, i) => (i < 2 ? { ...p, name: people[(i + 1) % 2].name } : p));
		expect(core.emailsCheckPeopleSort(fp1, core.emailsPeopleFingerprint(peopleGrid(twoSwapped)))).toMatchObject({ hold: false, changed: 2, anchored: 20 });

		// Whole-row sort (ID, name, email, phone, link, status move together) -> OK, 0 changed.
		const wholeSorted = [...people].reverse();
		expect(core.emailsCheckPeopleSort(fp1, core.emailsPeopleFingerprint(peopleGrid(wholeSorted)))).toMatchObject({ hold: false, changed: 0, anchored: 20 });

		// Pipeline status updates in one run: 3 blank -> Filled Out Onboard Form, 3 Filled Out Onboard Form -> Send Welcome -> OK.
		const pipeline = people.map((p, i) =>
			i === 4 || i === 9 || i === 14
				? { ...p, status: 'Filled Out Onboard Form' }
				: i === 1 || i === 6 || i === 11
					? { ...p, status: 'Onboard Call Done, Send Welcome' }
					: p
		);
		expect(core.emailsCheckPeopleSort(fp1, core.emailsPeopleFingerprint(peopleGrid(pipeline)))).toMatchObject({ hold: false });

		// 5 people changed email to brand new addresses -> OK.
		const emailsChanged = people.map((p, i) => (i < 5 ? { ...p, email: `new${i}@example.org` } : p));
		expect(core.emailsCheckPeopleSort(fp1, core.emailsPeopleFingerprint(peopleGrid(emailsChanged)))).toMatchObject({ hold: false, changed: 0, anchored: 20 });

		// Two-value Status column: 8 moved holds; 7 moved and 3-row block swap stay unheld.
		const twoValBase = people.slice(0, 8).map((p, i) => ({ ...p, status: i < 4 ? 'New' : 'Active' }));
		const fpTwo8 = core.emailsPeopleFingerprint(peopleGrid(twoValBase));
		const twoValMoved8 = twoValBase.map((p, i) => ({ ...p, status: i < 4 ? 'Active' : 'New' }));
		expect(core.emailsCheckPeopleSort(fpTwo8, core.emailsPeopleFingerprint(peopleGrid(twoValMoved8)))).toMatchObject({ hold: true, changed: 8 });

		const twoValBase7 = people.slice(0, 8).map((p, i) => ({ ...p, status: i < 3 ? 'New' : i === 3 ? '' : 'Active' }));
		const fpTwo7 = core.emailsPeopleFingerprint(peopleGrid(twoValBase7));
		const twoValMoved7 = twoValBase7.map((p, i) => ({ ...p, status: i < 4 ? 'Active' : i < 7 ? 'New' : '' }));
		expect(core.emailsCheckPeopleSort(fpTwo7, core.emailsPeopleFingerprint(peopleGrid(twoValMoved7)))).toMatchObject({ hold: false });

		const blockSwapBase = people.slice(0, 8).map((p, i) => ({ ...p, status: i < 3 ? 'Active' : 'New' }));
		const fpBlock = core.emailsPeopleFingerprint(peopleGrid(blockSwapBase));
		const blockSwapped = blockSwapBase.map((p, i) => ({ ...p, status: i < 3 ? 'New' : i < 6 ? 'Active' : 'New' }));
		expect(core.emailsCheckPeopleSort(fpBlock, core.emailsPeopleFingerprint(peopleGrid(blockSwapped)))).toMatchObject({ hold: false });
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

		// Add a second shift for person 2, then simulate a one-column sort of the first 4 names descending.
		h.tabs.Shifts.values.push(bookedShift(people[1].name));
		const sorted = people.map((p, i) => (i < 4 ? { ...p, name: people[3 - i].name } : p));
		h.tabs.People.values = peopleGrid(sorted);

		const writesBefore = h.writes.length;
		h.ctx.runEmails();

		// Nothing sent or drafted, nothing written to Shifts Emails sent.
		expect(h.gmail).toHaveLength(1);
		expect(h.writes).toHaveLength(writesBefore);

		// Existing failure-alert path fired with exact words and no cell values.
		expect(h.mailed).toHaveLength(1);
		expect(h.mailed[0].body).toContain(
			'Volunteer emails held: on People, this may be a one-column sort, or several values moved or pasted at once. If it was a sort, undo it with Edit then Undo, or open File, then Version history, and restore the version from before the sort. Sorting again does not fix it. Otherwise, ask Dom to release the hold. Nothing was sent.'
		);
		expect(h.mailed[0].body).toContain('this may be a one-column sort, or several values moved or pasted at once');
		expect(h.mailed[0].body).toContain('If it was a sort, undo it');
		expect(h.mailed[0].body).toContain('Otherwise, ask Dom to release the hold');
		for (const p of people) {
			expect(h.mailed[0].body).not.toContain(p.name);
			expect(h.mailed[0].body).not.toContain(p.email);
			expect(h.mailed[0].body).not.toContain(p.phone ?? '');
			expect(h.mailed[0].body).not.toContain(p.link ?? '');
		}
		expect(h.mailed[0].body).not.toMatch(/[—–]/);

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

	test('missing People ID column logs a fixed message, sends the alert once, keeps sending shift emails, and resets once ID returns', () => {
		const people = twentyPeople(3);
		const withoutId = peopleGrid(people).map((r) => r.slice(0, -1));
		const h = makeHarness({
			people: withoutId,
			shifts: [bookedShift(people[0].name), bookedShift(people[1].name)],
			modes: { booked: 'Send' }
		});

		// First run: sends email, logs fixed message, alerts once.
		h.ctx.runEmails();
		expect(h.gmail).toHaveLength(2);
		expect(h.logs.some((l) => l.includes('People has no ID column; the People sort guard is off.'))).toBe(true);
		expect(h.mailed).toHaveLength(1);
		expect(h.mailed[0].body).toContain('People has no ID column');

		// Second run: still sends shift emails, still logs, does NOT send a second alert.
		h.tabs.Shifts.values.push(bookedShift(people[2].name));
		h.ctx.runEmails();
		expect(h.gmail).toHaveLength(3);
		expect(h.mailed).toHaveLength(1);

		// Restore ID column -> clears alerted state; removing again alerts once again.
		h.tabs.People.values = peopleGrid(people);
		h.ctx.runEmails();
		expect(h.mailed).toHaveLength(1);

		h.tabs.People.values = withoutId;
		h.ctx.runEmails();
		expect(h.mailed).toHaveLength(2);
	});

	test('sort hold uses its own daily alert key even if another failure already emailed today', () => {
		const people = twentyPeople(20);
		const h = makeHarness({
			people: peopleGrid(people),
			shifts: [],
			props: { emailsFailureMailedOn: TODAY }
		});
		h.ctx.runEmails();
		expect(h.mailed).toEqual([]);

		// Trigger sort hold on the same day another failure already alerted.
		const sorted = people.map((p, i) => (i < 4 ? { ...p, name: people[3 - i].name } : p));
		h.tabs.People.values = peopleGrid(sorted);
		h.ctx.runEmails();
		expect(h.mailed).toHaveLength(1);
		expect(h.mailed[0].body).toContain('Volunteer emails held: on People, this may be a one-column sort, or several values moved or pasted at once.');

		// A second sort hold on the same day does not send another alert.
		h.ctx.runEmails();
		expect(h.mailed).toHaveLength(1);
	});

	test('fingerprint writes use one setProperties call, skip when unchanged, and delete stale chunks in the same pass', () => {
		const people = twentyPeople(20);
		const h = makeHarness({
			people: peopleGrid(people),
			shifts: [],
			props: { 'emailsPeopleFp:0': '{}', 'emailsPeopleFp:1': '{"stale":"a.b.c.d.e"}' }
		});
		h.ctx.runEmails();
		const fpSetProps = h.propWrites.filter((w) => w.method === 'setProperties');
		const fpSetSingle = h.propWrites.filter((w) => w.method === 'setProperty' && w.keys.some((k) => k.startsWith('emailsPeopleFp:')));
		expect(fpSetProps).toHaveLength(1);
		expect(fpSetSingle).toEqual([]);
		expect(h.props['emailsPeopleFp:1']).toBeUndefined();

		// Second run with unchanged People skips writing fingerprint completely.
		const writesBefore = h.propWrites.length;
		h.ctx.runEmails();
		expect(h.propWrites.slice(writesBefore)).toEqual([]);
	});

	test('acceptPeopleAsIs() stores the current People fingerprint, cleans stale chunks, logs count only, and unblocks runEmails() and runWelcome()', () => {
		const people = twentyPeople(20);
		const pHeader = ['Name', 'Status', 'Email', 'Phone', 'Web app link', 'Email Status', 'ID'];
		const pGrid = (list: FakePerson[]) => [
			pHeader,
			...list.map((p, i) => [p.name, p.status ?? 'Onboard Call Done, Send Welcome', p.email, p.phone ?? '', p.link ?? `${LINK}-${i + 1}`, 'Welcome Sent', p.id])
		];
		const h = makeHarness({
			people: pGrid(people),
			shifts: [],
			modes: { booked: 'Off', welcome: 'Send' },
			props: { 'emailsPeopleFp:99': 'stale-chunk' }
		});
		h.ctx.runEmails();
		expect(h.props['emailsPeopleFp:99']).toBeUndefined();

		// Sort first 4 names descending -> both runEmails and runWelcome hold with their own alerts.
		const sorted = people.map((p, i) => (i < 4 ? { ...p, name: people[3 - i].name } : p));
		h.tabs.People.values = pGrid(sorted);
		h.ctx.runEmails();
		expect(h.mailed).toHaveLength(1);
		expect(h.mailed[0].body).toContain('Volunteer emails held:');
		h.ctx.runWelcome();
		expect(h.mailed).toHaveLength(2);
		expect(h.mailed[1].body).toContain('Welcome emails held:');

		// Organizer runs acceptPeopleAsIs() from the Emails script: baseline updates, logs count only, stale chunk gone, both scripts pass.
		const logStart = h.logs.length;
		const writeStart = h.propWrites.length;
		h.props['emailsPeopleFp:99'] = 'stale-chunk';
		h.ctx.acceptPeopleAsIs();
		const acceptLogs = h.logs.slice(logStart).join('\n');
		expect(acceptLogs).toContain('20');
		for (const p of sorted) {
			expect(acceptLogs).not.toContain(p.name);
			expect(acceptLogs).not.toContain(p.email);
			expect(acceptLogs).not.toContain(p.phone ?? '');
			expect(acceptLogs).not.toContain(p.link ?? '');
		}
		expect(h.propWrites.slice(writeStart).some((w) => w.method === 'setProperties')).toBe(true);
		expect(h.props['emailsPeopleFp:99']).toBeUndefined();
		expect(core.emailsUnpackFingerprint(h.props)).toEqual(core.emailsPeopleFingerprint(h.tabs.People.values));

		const mailCountAfterAccept = h.mailed.length;
		const logAfter = h.logs.length;
		h.ctx.runEmails();
		h.ctx.runWelcome();
		expect(h.mailed).toHaveLength(mailCountAfterAccept);
		expect(h.logs.slice(logAfter).join('\n')).not.toContain('People sort guard');
		expect(h.logs.slice(logAfter).join('\n')).toContain('Volunteer emails:');
	});
});
