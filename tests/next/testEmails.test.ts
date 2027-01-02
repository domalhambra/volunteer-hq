import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'svelte/server';

vi.mock('$app/state', () => ({
	page: {
		url: new URL('http://localhost/next/emails/booked'),
		data: {},
		state: {}
	}
}));

import {
	appendTestEmailRequest,
	readTestEmailsTab,
	replaceTestAddressList,
	TEST_EMAILS_TAB,
	validateTestAddressList
} from '../../src/lib/server/sync/testEmails';
import {
	formatClockInZone,
	formatTestResultLine,
	loadTestEmailStatus,
	MISSING_TAB_WORDS,
	saveTestAddressList,
	submitTestEmailRequest
} from '../../src/lib/server/next/testEmails';
import { GET as testGet, POST as testPost } from '../../src/routes/(next)/next/emails/test/+server';
import { actions as settingsActions } from '../../src/routes/(next)/next/settings/+page.server';
import EmailEditor from '../../src/lib/next/emails/EmailEditor.svelte';
import TestAddressesSection from '../../src/lib/next/settings/TestAddressesSection.svelte';
import { defaultTemplates } from '../../src/lib/schedule/templates';
import { checkEmail } from '../../src/lib/next/emails/check';
import type { EmailSummary } from '../../src/lib/next/emails/types';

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

const fakeToken = async () => 'fake-token';

function jsonResponse(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'content-type': 'application/json' }
	});
}

function makeFakeSheetsFetch(initialGrid: unknown[][] | null, opts: { failBatchUpdate?: boolean; landBeforeFail?: boolean } = {}) {
	const grid = initialGrid ? initialGrid.map((r) => [...r]) : null;
	const calls: { method: string; url: string; body?: any }[] = [];

	const fetchFn: typeof fetch = async (input, init) => {
		const url = String(input);
		const method = (init?.method ?? 'GET').toUpperCase();
		const body = init?.body ? JSON.parse(String(init.body)) : undefined;
		calls.push({ method, url, body });

		if (!grid) {
			return jsonResponse({ error: { status: 'INVALID_ARGUMENT', message: "Unable to parse range: 'Test emails'" } }, 400);
		}

		if (method === 'GET' && url.includes('/values/')) {
			// Single column range like 'Test emails'!A:A
			const m = /!([A-Z]+):([A-Z]+)/.exec(decodeURIComponent(url));
			if (m && m[1] === m[2]) {
				const colIdx = m[1].charCodeAt(0) - 65;
				return jsonResponse({ values: grid.map((r) => [r[colIdx] ?? '']) });
			}
			return jsonResponse({ values: grid.map((r) => [...r]) });
		}

		if (method === 'POST' && url.includes('/values:batchUpdate')) {
			const applyWrites = () => {
				for (const item of body.data as { range: string; values: string[][] }[]) {
					const rangePart = item.range.split('!')[1];
					const [startCell] = rangePart.split(':');
					const cm = /^([A-Z]+)(\d+)$/.exec(startCell)!;
					const colIdx = cm[1].charCodeAt(0) - 65;
					const startRow = Number(cm[2]) - 1;
					item.values.forEach((rowVals, rOff) => {
						const r = startRow + rOff;
						while (grid.length <= r) grid.push([]);
						rowVals.forEach((val, cOff) => {
							while (grid[r].length <= colIdx + cOff) grid[r].push('');
							grid[r][colIdx + cOff] = val;
						});
					});
				}
			};
			if (opts.failBatchUpdate) {
				if (opts.landBeforeFail) applyWrites();
				return jsonResponse({ error: { message: 'Temporary error' } }, 503);
			}
			applyWrites();
			return jsonResponse({ totalUpdatedCells: body.data.length });
		}

		return jsonResponse({ error: { message: 'Unexpected call' } }, 500);
	};

	return { fetchFn, grid, calls };
}

describe('sync/testEmails.ts direct Sheets API contract', () => {
	it('refuses any tab other than Test emails', async () => {
		const { fetchFn } = makeFakeSheetsFetch([TEST_HEADERS]);
		const r1 = await readTestEmailsTab('wb-1', { tab: 'People', fetch: fetchFn, token: fakeToken });
		expect(r1).toEqual({ ok: false, why: 'refused' });
		const r2 = await appendTestEmailRequest(
			'wb-1',
			{
				id: 'id-1',
				askedAt: '2026-12-10T15:10:00.000Z',
				askedBy: 'maya@example.org',
				email: 'booked',
				how: 'Send',
				to: ['alice@example.org'],
				subject: 'Hello',
				content: 'World'
			},
			{ tab: 'Shifts', fetch: fetchFn, token: fakeToken }
		);
		expect(r2).toEqual({ ok: false, why: 'refused' });
		const r3 = await replaceTestAddressList('wb-1', [], { tab: 'Email templates', fetch: fetchFn, token: fakeToken });
		expect(r3).toEqual({ ok: false, why: 'refused' });
	});

	it('appends a request at the first blank ID row using RAW without disturbing Test name/Test address, including a subject starting with =', async () => {
		const fake = makeFakeSheetsFetch([
			TEST_HEADERS,
			['old-id', '2026-12-10T14:00:00.000Z', 'maya@example.org', 'booked', 'Send', 'alice@example.org', 'Old', 'Old body', 'Sent', '2026-12-10T14:02:00.000Z', '', 'Alice', 'alice@example.org'],
			['', '', '', '', '', '', '', '', '', '', '', 'Bob', 'bob@example.org']
		]);

		const res = await appendTestEmailRequest(
			'wb-1',
			{
				id: 'req-formula',
				askedAt: '2026-12-10T15:10:00.000Z',
				askedBy: 'maya@example.org',
				email: 'booked',
				how: 'Send',
				to: ['alice@example.org', 'bob@example.org'],
				subject: '=SUM(A1:A5) Shift at {place}',
				content: '+Hi {first name}'
			},
			{ fetch: fake.fetchFn, token: fakeToken }
		);

		expect(res).toEqual({ ok: true });
		// Only 1 read and 1 write!
		expect(fake.calls.filter((c) => c.method === 'GET')).toHaveLength(1);
		const post = fake.calls.find((c) => c.method === 'POST')!;
		expect(post.body.valueInputOption).toBe('RAW');

		// Landed on row 3 (index 2, the first blank ID row)
		expect(fake.grid![2][0]).toBe('req-formula');
		expect(fake.grid![2][6]).toBe('=SUM(A1:A5) Shift at {place}');
		expect(fake.grid![2][7]).toBe('+Hi {first name}');
		// Bob's list row on row 3 was NOT disturbed!
		expect(fake.grid![2][11]).toBe('Bob');
		expect(fake.grid![2][12]).toBe('bob@example.org');
	});

	it('refuses unlisted recipients in the same single read without writing', async () => {
		const fake = makeFakeSheetsFetch([
			TEST_HEADERS,
			['', '', '', '', '', '', '', '', '', '', '', 'Alice', 'alice@example.org']
		]);

		const res = await appendTestEmailRequest(
			'wb-1',
			{
				id: 'req-bad',
				askedAt: '2026-12-10T15:10:00.000Z',
				askedBy: 'maya@example.org',
				email: 'booked',
				how: 'Send',
				to: ['alice@example.org', 'outsider@example.org'],
				subject: 'Hello',
				content: 'Body'
			},
			{ fetch: fake.fetchFn, token: fakeToken }
		);

		expect(res).toEqual({ ok: false, why: 'not-listed' });
		expect(fake.calls.filter((c) => c.method === 'GET')).toHaveLength(1);
		expect(fake.calls.filter((c) => c.method === 'POST')).toHaveLength(0);
	});

	it('checks for the ID when the append answer is lost before reporting failure', async () => {
		const landed = makeFakeSheetsFetch(
			[TEST_HEADERS, ['', '', '', '', '', '', '', '', '', '', '', 'Alice', 'alice@example.org']],
			{ failBatchUpdate: true, landBeforeFail: true }
		);
		const okRes = await appendTestEmailRequest(
			'wb-1',
			{
				id: 'req-landed',
				askedAt: '2026-12-10T15:10:00.000Z',
				askedBy: 'maya@example.org',
				email: 'booked',
				how: 'Send',
				to: ['alice@example.org'],
				subject: 'Hello',
				content: 'Body'
			},
			{ fetch: landed.fetchFn, token: fakeToken }
		);
		expect(okRes).toEqual({ ok: true });

		const notLanded = makeFakeSheetsFetch(
			[TEST_HEADERS, ['', '', '', '', '', '', '', '', '', '', '', 'Alice', 'alice@example.org']],
			{ failBatchUpdate: true, landBeforeFail: false }
		);
		const failRes = await appendTestEmailRequest(
			'wb-1',
			{
				id: 'req-lost',
				askedAt: '2026-12-10T15:10:00.000Z',
				askedBy: 'maya@example.org',
				email: 'booked',
				how: 'Send',
				to: ['alice@example.org'],
				subject: 'Hello',
				content: 'Body'
			},
			{ fetch: notLanded.fetchFn, token: fakeToken }
		);
		expect(failRes).toEqual({ ok: false, why: 'google-error' });
	});

	it('reports no-tab when Test emails tab is missing', async () => {
		const fake = makeFakeSheetsFetch(null);
		const res = await readTestEmailsTab('wb-1', { fetch: fake.fetchFn, token: fakeToken });
		expect(res).toEqual({ ok: false, why: 'no-tab' });
	});

	it('replaces the Test address list using RAW without touching request columns, and clears removed rows', async () => {
		const fake = makeFakeSheetsFetch([
			TEST_HEADERS,
			['req-1', '2026-12-10T14:00:00.000Z', 'maya@example.org', 'booked', 'Send', 'alice@example.org', 'S', 'B', 'Sent', '2026-12-10T14:01:00.000Z', '', 'Alice', 'alice@example.org'],
			['', '', '', '', '', '', '', '', '', '', '', 'Bob', 'bob@example.org']
		]);

		const res = await replaceTestAddressList(
			'wb-1',
			[{ name: '=Alice', address: 'alice@example.org' }],
			{ fetch: fake.fetchFn, token: fakeToken }
		);

		expect(res).toEqual({ ok: true });
		const post = fake.calls.find((c) => c.method === 'POST')!;
		expect(post.body.valueInputOption).toBe('RAW');
		// Request column untouched
		expect(fake.grid![1][0]).toBe('req-1');
		// Row 2 updated, row 3 cleared
		expect(fake.grid![1][11]).toBe('=Alice');
		expect(fake.grid![1][12]).toBe('alice@example.org');
		expect(fake.grid![2][11]).toBe('');
		expect(fake.grid![2][12]).toBe('');
	});

	it('validates duplicates, bad addresses, and >20 limit', () => {
		expect(validateTestAddressList([{ name: 'A', address: 'not-an-email' }]).ok).toBe(false);
		expect(
			validateTestAddressList([
				{ name: 'A', address: 'alice@example.org' },
				{ name: 'B', address: 'ALICE@example.org' }
			]).ok
		).toBe(false);
		const twentyOne = Array.from({ length: 21 }, (_, i) => ({
			name: `Person ${i}`,
			address: `person${i}@example.org`
		}));
		expect(validateTestAddressList(twentyOne).ok).toBe(false);
		expect(validateTestAddressList(twentyOne.slice(0, 20)).ok).toBe(true);
	});
});

describe('server helpers and route access rules (/next/emails/test and /next/settings)', () => {
	const prevNext = process.env.VHQ_NEXT;
	const prevEmails = process.env.VHQ_NEXT_EMAILS;
	const prevDev = process.env.VHQ_DEV;

	beforeEach(() => {
		process.env.VHQ_NEXT = 'on';
		delete process.env.VHQ_NEXT_EMAILS;
		delete process.env.VHQ_DEV;
	});

	afterEach(() => {
		if (prevNext === undefined) delete process.env.VHQ_NEXT;
		else process.env.VHQ_NEXT = prevNext;
		if (prevEmails === undefined) delete process.env.VHQ_NEXT_EMAILS;
		else process.env.VHQ_NEXT_EMAILS = prevEmails;
		if (prevDev === undefined) delete process.env.VHQ_DEV;
		else process.env.VHQ_DEV = prevDev;
	});

	it('returns 404 when VHQ_NEXT is off', async () => {
		delete process.env.VHQ_NEXT;
		const event: any = {
			url: new URL('http://localhost/next/emails/test'),
			locals: {
				member: { id: 'm1', email: 'maya@example.org', role: 'organizer' },
				org: { id: 'o1', workbook_id: 'wb-1', time_zone: 'America/New_York' }
			}
		};
		await expect(testGet(event)).rejects.toMatchObject({ status: 404 });
	});

	it('refuses a viewer with 403 on GET and POST /next/emails/test and Settings testAddresses', async () => {
		const viewerLocals = {
			member: { id: 'm2', email: 'viewer@example.org', role: 'viewer' },
			org: { id: 'o1', workbook_id: 'wb-1', time_zone: 'America/New_York' }
		};
		await expect(
			testGet({ url: new URL('http://localhost/next/emails/test'), locals: viewerLocals } as any)
		).rejects.toMatchObject({ status: 403 });

		await expect(
			testPost({
				url: new URL('http://localhost/next/emails/test'),
				locals: viewerLocals,
				request: new Request('http://localhost/next/emails/test', {
					method: 'POST',
					headers: { 'content-type': 'application/json' },
					body: JSON.stringify({})
				})
			} as any)
		).rejects.toMatchObject({ status: 403 });

		await expect(
			settingsActions.testAddresses({
				locals: viewerLocals,
				request: new Request('http://localhost/next/settings?/testAddresses', {
					method: 'POST',
					body: new FormData()
				})
			} as any)
		).rejects.toMatchObject({ status: 403 });
	});

	it('allows a test even when VHQ_NEXT_EMAILS is off, and validates key/wording/how/recipients', async () => {
		const org = { workbook_id: 'wb-1', time_zone: 'America/New_York' };
		const fake = makeFakeSheetsFetch([
			TEST_HEADERS,
			['', '', '', '', '', '', '', '', '', '', '', 'Alice', 'alice@example.org']
		]);

		// Empty selection
		const none = await submitTestEmailRequest(
			org,
			'maya@example.org',
			{ email: 'booked', subject: 'Hi', body: 'Hello {first name}', how: 'Send', to: [] },
			{ sheetOpts: { fetch: fake.fetchFn, token: fakeToken } }
		);
		expect(none).toEqual({ ok: false, why: 'Choose at least one person.' });

		// Unknown key
		const badKey = await submitTestEmailRequest(
			org,
			'maya@example.org',
			{ email: 'nope', subject: 'Hi', body: 'Hello', how: 'Send', to: ['alice@example.org'] },
			{ sheetOpts: { fetch: fake.fetchFn, token: fakeToken } }
		);
		expect(badKey.ok).toBe(false);

		// Wording fails checkEmail (unknown fill-in)
		const badWords = await submitTestEmailRequest(
			org,
			'maya@example.org',
			{ email: 'booked', subject: 'Hi', body: 'Hello {bogus}', how: 'Send', to: ['alice@example.org'] },
			{ sheetOpts: { fetch: fake.fetchFn, token: fakeToken } }
		);
		expect(badWords.ok).toBe(false);

		// Bad how
		const badHow = await submitTestEmailRequest(
			org,
			'maya@example.org',
			{ email: 'booked', subject: 'Hi', body: 'Hello {first name}', how: 'Fax', to: ['alice@example.org'] },
			{ sheetOpts: { fetch: fake.fetchFn, token: fakeToken } }
		);
		expect(badHow.ok).toBe(false);

		// Valid request with VHQ_NEXT_EMAILS unset
		const ok = await submitTestEmailRequest(
			org,
			'maya@example.org',
			{
				email: 'booked',
				subject: 'Booked at {place}',
				body: 'Hi {first name}, see you at {place}.',
				how: 'Send',
				to: ['alice@example.org']
			},
			{
				now: new Date('2026-12-10T20:10:00.000Z'), // 3:10 pm EST
				id: 'req-123',
				sheetOpts: { fetch: fake.fetchFn, token: fakeToken }
			}
		);
		expect(ok).toEqual({
			ok: true,
			id: 'req-123',
			askedAt: '2026-12-10T20:10:00.000Z',
			timeWords: '3:10 pm',
			message: 'Asked at 3:10 pm. The test usually arrives within five minutes.'
		});
	});

	it('formats status lines and missing tab message cleanly', async () => {
		expect(formatClockInZone('2026-12-10T20:10:00.000Z', 'America/New_York')).toBe('3:10 pm');
		expect(formatTestResultLine('Sent', '2026-12-10T20:12:00.000Z', 'America/New_York')).toBe('Sent at 3:12 pm.');
		expect(formatTestResultLine('Saved as a draft', '2026-12-10T20:12:00.000Z', 'America/New_York')).toBe(
			'Saved as a draft at 3:12 pm.'
		);
		expect(formatTestResultLine('Sending', '', 'America/New_York')).toBe('');

		const fakeMissing = makeFakeSheetsFetch(null);
		const status = await loadTestEmailStatus(
			{ workbook_id: 'wb-1', time_zone: 'America/New_York' },
			{ sheetOpts: { fetch: fakeMissing.fetchFn, token: fakeToken } }
		);
		expect(status).toEqual({ ok: false, missingTab: true, why: MISSING_TAB_WORDS });

		const saveRes = await saveTestAddressList(
			{ workbook_id: 'wb-1', time_zone: 'America/New_York' },
			[{ name: 'Alice', address: 'alice@example.org' }],
			{ sheetOpts: { fetch: fakeMissing.fetchFn, token: fakeToken } }
		);
		expect(saveRes).toEqual({ ok: false, missingTab: true, why: MISSING_TAB_WORDS });
	});
});

describe('SSR UI for Send a Test and Settings Test Addresses', () => {
	const defaults = defaultTemplates('Made-up Campaign');
	const bookedSummary: EmailSummary = {
		key: 'booked',
		name: 'You’re Booked (With Sheets)',
		sentenceName: 'You’re booked (with sheets)',
		from: ['talked'],
		to: ['ready'],
		at: null,
		sentWhen: 'Within five minutes.',
		notSentWhen: null,
		spreadsheetDetail: null,
		whoGetsIt: 'Booked volunteers.',
		about: 'Confirms the shift.',
		mode: 'off',
		modeLabel: 'Switched Off',
		modeNote: 'Changed on Email templates.',
		subjectPreview: defaults.booked.subject,
		subject: defaults.booked.subject,
		body: defaults.booked.body,
		check: checkEmail('booked', defaults.booked),
		checkNote: null,
		inWorkbook: true,
		sentCount: 0,
		isBlast: false,
		optional: false
	};

	it('renders Send a Test beside Save the Email with missing tab, empty list, and populated list states', () => {
		const missingHtml = render(EmailEditor as never, {
			props: {
				email: bookedSummary,
				fillIns: [],
				exampleValues: { 'first name': 'Jordan', place: 'Elm Street Library' },
				exampleVolunteer: { name: 'Jordan Rivera', email: 'jordan@example.org' },
				fromLine: 'From: Made-up Campaign',
				testEmails: { ok: false, missingTab: true, why: MISSING_TAB_WORDS }
			} as never
		}).body;
		expect(missingHtml).toContain('Send a Test');
		expect(missingHtml).toContain('Test emails are not set up in this spreadsheet yet.');

		const emptyHtml = render(EmailEditor as never, {
			props: {
				email: bookedSummary,
				fillIns: [],
				exampleValues: { 'first name': 'Jordan', place: 'Elm Street Library' },
				exampleVolunteer: { name: 'Jordan Rivera', email: 'jordan@example.org' },
				fromLine: 'From: Made-up Campaign',
				testEmails: { ok: true, list: [] }
			} as never
		}).body;
		expect(emptyHtml).toContain('No test addresses yet.');
		expect(emptyHtml).toContain('/next/settings#test-addresses');

		const listHtml = render(EmailEditor as never, {
			props: {
				email: bookedSummary,
				fillIns: [],
				exampleValues: { 'first name': 'Jordan', place: 'Elm Street Library' },
				exampleVolunteer: { name: 'Jordan Rivera', email: 'jordan@example.org' },
				fromLine: 'From: Made-up Campaign',
				testEmails: { ok: true, list: [{ name: 'Alice', address: 'alice@example.org' }] }
			} as never
		}).body;
		expect(listHtml).toContain('alice@example.org');
		expect(listHtml).toContain('Save as a Draft');
		expect(listHtml).toContain('formaction="/next/emails/test"');

		// Viewer (testEmails: null) does not get Send a Test
		const viewerHtml = render(EmailEditor as never, {
			props: {
				email: bookedSummary,
				fillIns: [],
				exampleValues: { 'first name': 'Jordan', place: 'Elm Street Library' },
				exampleVolunteer: { name: 'Jordan Rivera', email: 'jordan@example.org' },
				fromLine: 'From: Made-up Campaign',
				testEmails: null
			} as never
		}).body;
		expect(viewerHtml).not.toContain('Send a Test');
	});

	it('renders Settings Test Addresses section with explanation and no-JS form', () => {
		const html = render(TestAddressesSection as never, {
			props: {
				state: { ok: true, list: [{ name: 'Alice', address: 'alice@example.org' }] }
			} as never
		}).body;
		expect(html).toContain('Test Addresses');
		expect(html).toContain('Test emails can only go to these addresses.');
		expect(html).toContain('alice@example.org');
		expect(html).toContain('action="/next/settings?/testAddresses"');
		expect(html).toContain('Save Test Addresses');
	});
});
