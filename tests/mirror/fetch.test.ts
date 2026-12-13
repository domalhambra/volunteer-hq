import { afterEach, describe, expect, test, vi } from 'vitest';

const jwtOptions: unknown[] = [];
let mintTokenImpl: () => Promise<{ token?: string | null }> = async () => ({ token: 'minted-token' });
let mintExpiryDate: number | undefined;
vi.mock('google-auth-library', () => ({
	JWT: class {
		credentials: { expiry_date?: number } = {};
		constructor(options: unknown) {
			jwtOptions.push(options);
		}
		async getAccessToken() {
			const res = await mintTokenImpl();
			if (mintExpiryDate !== undefined) this.credentials.expiry_date = mintExpiryDate;
			return res;
		}
	}
}));

import {
	fetchWorkbook,
	googleToken,
	SCOPE,
	serviceAccountEmail,
	ServiceAccountConfigError,
	sheetIdFromLink,
	tokenFor
} from '../../src/lib/server/mirror/fetch';
import { PRIORITY_DATA, TABS, tabsToRead } from '../../src/lib/workbook/shape';
import { makeWorkbook, withoutTab, withPlaces, withRetiredTabs } from '../fixtures/workbook';
import { fakeGoogle, failingGoogle, SHEET_ID, token, type Call } from './google';

const KEY = JSON.stringify({ client_email: 'reader@made-up.iam.example.com', private_key: 'not-a-key' });

afterEach(() => {
	vi.unstubAllEnvs();
	vi.useRealTimers();
	jwtOptions.length = 0;
	mintTokenImpl = async () => ({ token: 'minted-token' });
	mintExpiryDate = undefined;
});

describe('sheetIdFromLink', () => {
	test('sheetIdFromLink reads an edit link, a link with a gid, and a bare id', () => {
		expect(sheetIdFromLink(`https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit`)).toBe(SHEET_ID);
		expect(
			sheetIdFromLink(`https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit?gid=123#gid=123`)
		).toBe(SHEET_ID);
		expect(sheetIdFromLink(`  ${SHEET_ID}  `)).toBe(SHEET_ID);
		expect(sheetIdFromLink(`https://docs.google.com/spreadsheets/u/1/d/${SHEET_ID}/edit`)).toBe(SHEET_ID);
		expect(sheetIdFromLink(`docs.google.com/spreadsheets/d/${SHEET_ID}/edit`)).toBe(SHEET_ID);
		expect(sheetIdFromLink(`http://docs.google.com/spreadsheets/d/${SHEET_ID}`)).toBe(SHEET_ID);
		expect(sheetIdFromLink('https://example.com/not-a-sheet')).toBeNull();
		expect(sheetIdFromLink(`https://example.com/spreadsheets/d/${SHEET_ID}/edit`)).toBeNull();
		expect(sheetIdFromLink('hello world')).toBeNull();
		expect(sheetIdFromLink('')).toBeNull();
	});
});

describe('service account', () => {
	test('the email comes from the key', () => {
		vi.stubEnv('GOOGLE_SERVICE_ACCOUNT_JSON', KEY);
		expect(serviceAccountEmail()).toBe('reader@made-up.iam.example.com');
	});

	test('a missing or malformed key throws a named error that holds no part of the value', () => {
		vi.stubEnv('GOOGLE_SERVICE_ACCOUNT_JSON', '');
		expect(() => serviceAccountEmail()).toThrow(ServiceAccountConfigError);
		const secret = 'secret-private-material';
		vi.stubEnv('GOOGLE_SERVICE_ACCOUNT_JSON', `{"private_key": "${secret}", oops`);
		try {
			serviceAccountEmail();
			expect.unreachable();
		} catch (error) {
			expect(error).toBeInstanceOf(ServiceAccountConfigError);
			expect(String((error as Error).message)).not.toContain(secret);
		}
		vi.stubEnv('GOOGLE_SERVICE_ACCOUNT_JSON', JSON.stringify({ client_email: 'a@b.c' }));
		expect(() => serviceAccountEmail()).toThrow(ServiceAccountConfigError);
	});
});

describe('fetchWorkbook', () => {
	test('the request asks for unformatted values, serial dates, and the read-only scope', async () => {
		vi.stubEnv('GOOGLE_SERVICE_ACCOUNT_JSON', KEY);
		expect(await googleToken()).toBe('minted-token');
		expect(jwtOptions).toHaveLength(1);
		expect(jwtOptions[0]).toMatchObject({
			email: 'reader@made-up.iam.example.com',
			scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly']
		});

		const calls: Call[] = [];
		const wb = makeWorkbook();
		const result = await fetchWorkbook(SHEET_ID, fakeGoogle(wb, calls), { token });
		// The made-up workbook has Locations and Events (no Places) and Priority data.
		const names = [...tabsToRead(wb).map((key) => TABS[key].name), PRIORITY_DATA.name];
		const read = Object.fromEntries(names.map((name) => [name, wb[name]]));
		expect(result).toEqual({ ok: true, workbook: read });

		expect(calls).toHaveLength(2);
		const [titles, batch] = calls.map((c) => new URL(c.url));
		expect(titles.pathname).toBe(`/v4/spreadsheets/${SHEET_ID}`);
		expect(titles.searchParams.get('fields')).toBe('sheets.properties.title');
		expect(batch.pathname).toBe(`/v4/spreadsheets/${SHEET_ID}/values:batchGet`);
		expect(batch.searchParams.get('valueRenderOption')).toBe('UNFORMATTED_VALUE');
		expect(batch.searchParams.get('dateTimeRenderOption')).toBe('SERIAL_NUMBER');
		expect(batch.searchParams.getAll('ranges')).toEqual(names.map((name) => `'${name}'`));
		for (const call of calls) {
			expect((call.init?.headers as Record<string, string>).authorization).toBe('Bearer test-token');
			expect(call.init?.method ?? 'GET').toBe('GET');
		}
	});

	test('with a Places tab, Locations and Events are not fetched, even when they are still there', async () => {
		const calls: Call[] = [];
		const wb = { ...makeWorkbook(), Places: withPlaces()['Places'] };
		const result = await fetchWorkbook(SHEET_ID, fakeGoogle(wb, calls), { token });
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(Object.keys(result.workbook)).toContain('Places');
		expect(Object.keys(result.workbook)).not.toContain('Locations');
		expect(Object.keys(result.workbook)).not.toContain('Events');
		const ranges = new URL(calls[1].url).searchParams.getAll('ranges');
		expect(ranges).toContain("'Places'");
		expect(ranges).not.toContain("'Locations'");
	});

	test('retired Priorities and signup tabs are neither required nor fetched', async () => {
		const plainCalls: Call[] = [];
		const plain = await fetchWorkbook(SHEET_ID, fakeGoogle(makeWorkbook(), plainCalls), { token });
		expect(plain.ok).toBe(true);

		const oldCalls: Call[] = [];
		const withOld = await fetchWorkbook(SHEET_ID, fakeGoogle(withRetiredTabs(makeWorkbook()), oldCalls), { token });
		expect(withOld).toEqual(plain);
		const ranges = new URL(oldCalls[1].url).searchParams.getAll('ranges');
		for (const tab of ['Priorities', 'Signups', 'Phone & text signups', 'Form responses (raw)']) {
			expect(ranges).not.toContain(`'${tab}'`);
		}
	});

	test('an absent tab is left out, and is the only tab left out', async () => {
		const calls: Call[] = [];
		const result = await fetchWorkbook(
			SHEET_ID,
			fakeGoogle(withoutTab(makeWorkbook(), 'Shifts'), calls),
			{ token }
		);
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.workbook).not.toHaveProperty('Shifts');
		expect(result.workbook).toHaveProperty('People');
		const ranges = new URL(calls[1].url).searchParams.getAll('ranges');
		expect(ranges).not.toContain("'Shifts'");
	});

	test('a tab whose title differs only in capitals and spaces is read under the app name', async () => {
		const wb = makeWorkbook();
		const renamed = { ...withoutTab(wb, 'Sheet log'), ' sheet  LOG ': wb['Sheet log'] };
		const calls: Call[] = [];
		const result = await fetchWorkbook(SHEET_ID, fakeGoogle(renamed, calls), { token });
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.workbook['Sheet log']).toEqual(wb['Sheet log']);
		expect(result.workbook).not.toHaveProperty(' sheet  LOG ');
		const ranges = new URL(calls[1].url).searchParams.getAll('ranges');
		expect(ranges).toContain("' sheet  LOG '");
		expect(ranges).not.toContain("'Sheet log'");
	});

	test('an exact title wins over another that matches only loosely', async () => {
		const wb = makeWorkbook();
		const both = { ...wb, 'PEOPLE ': [['not the people tab']] };
		const calls: Call[] = [];
		const result = await fetchWorkbook(SHEET_ID, fakeGoogle(both, calls), { token });
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.workbook.People).toEqual(wb.People);
		const ranges = new URL(calls[1].url).searchParams.getAll('ranges');
		expect(ranges).not.toContain("'PEOPLE '");
	});

	test('two loose matches and no exact one leave the tab out', async () => {
		const wb = makeWorkbook();
		const twice = { ...withoutTab(wb, 'People'), people: wb.People, 'PEOPLE ': wb.People };
		const result = await fetchWorkbook(SHEET_ID, fakeGoogle(twice), { token });
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.workbook).not.toHaveProperty('People');
	});

	test('403 is not-shared; 404 is not-found; 500 is google-error; a hang is timeout', async () => {
		const kind = async (fetchFn: typeof fetch, timeoutMs?: number) =>
			fetchWorkbook(SHEET_ID, fetchFn, { token, timeoutMs });
		expect(await kind(failingGoogle(403, 'x'))).toEqual({ ok: false, kind: 'not-shared' });
		expect(await kind(failingGoogle(404, 'x'))).toEqual({ ok: false, kind: 'not-found' });
		expect(await kind(failingGoogle(500, 'x'))).toEqual({ ok: false, kind: 'google-error' });
		expect(await kind(failingGoogle(429, 'x'))).toEqual({ ok: false, kind: 'google-error' });

		const hang = ((_url: string, init?: RequestInit) =>
			new Promise((_, reject) =>
				init?.signal?.addEventListener('abort', () => reject(init.signal?.reason))
			)) as unknown as typeof fetch;
		expect(await kind(hang, 20)).toEqual({ ok: false, kind: 'timeout' });
		const refuses = (async () => {
			throw new TypeError('network down');
		}) as unknown as typeof fetch;
		expect(await kind(refuses)).toEqual({ ok: false, kind: 'google-error' });
	});

	test('a 403 on the second call is not-shared too', async () => {
		let n = 0;
		const base = fakeGoogle(makeWorkbook());
		const second = ((url: string, init?: RequestInit) =>
			++n === 2 ? Promise.resolve(new Response('{}', { status: 403 })) : base(url, init)) as typeof fetch;
		expect(await fetchWorkbook(SHEET_ID, second, { token })).toEqual({
			ok: false,
			kind: 'not-shared'
		});
	});

	test('on a 401 with a cached token, fetchWorkbook cancels the 401 body, drops the token, fetches a fresh token once, and retries once; a second 401 returns google-error', async () => {
		vi.stubEnv('GOOGLE_SERVICE_ACCOUNT_JSON', KEY);
		let n = 0;
		mintTokenImpl = async () => ({ token: `fresh-${++n}` });
		const cached = tokenFor([SCOPE, 'https://example.com/retry-fetch']);
		expect(await cached()).toBe('fresh-1');

		const seenAuth: string[] = [];
		let cancelled = 0;
		const base = fakeGoogle(makeWorkbook());
		const retryOnceFetch = ((url: string, init?: RequestInit) => {
			const auth = (init?.headers as Record<string, string>)?.authorization ?? '';
			seenAuth.push(auth);
			if (auth === 'Bearer fresh-1') {
				return Promise.resolve({
					status: 401,
					body: {
						cancel: async () => {
							cancelled++;
						}
					}
				} as unknown as Response);
			}
			return base(url, init);
		}) as typeof fetch;
		const ok = await fetchWorkbook(SHEET_ID, retryOnceFetch, { token: cached });
		expect(ok.ok).toBe(true);
		expect(n).toBe(2);
		expect(cancelled).toBe(1);
		expect(seenAuth[0]).toBe('Bearer fresh-1');
		expect(seenAuth.slice(1)).toEqual(['Bearer fresh-2', 'Bearer fresh-2']);

		// A fake 401 Response without a body does not throw, and a second 401 stops after one retry.
		let callsOnDouble401 = 0;
		const always401 = ((_url: string, init?: RequestInit) => {
			callsOnDouble401++;
			return Promise.resolve({ status: 401 } as unknown as Response);
		}) as typeof fetch;
		const failed = await fetchWorkbook(SHEET_ID, always401, { token: cached });
		expect(failed).toEqual({ ok: false, kind: 'google-error' });
		expect(callsOnDouble401).toBe(2);
		expect(n).toBe(3);
	});
});

describe('tokenFor caching', () => {
	test('reuses one token for two calls in a row and for two concurrent calls on the same scope set', async () => {
		vi.stubEnv('GOOGLE_SERVICE_ACCOUNT_JSON', KEY);
		let mints = 0;
		mintTokenImpl = async () => {
			const id = ++mints;
			await new Promise((r) => setTimeout(r, 10));
			return { token: `tok-${id}` };
		};
		const a = tokenFor(['https://example.com/s1', 'https://example.com/s2']);
		const b = tokenFor(['https://example.com/s2', 'https://example.com/s1']);

		const [c1, c2] = await Promise.all([a(), b()]);
		expect(c1).toBe('tok-1');
		expect(c2).toBe('tok-1');
		expect(mints).toBe(1);

		expect(await a()).toBe('tok-1');
		expect(mints).toBe(1);
	});

	test('fetches again within 5 minutes of expiry', async () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date('2026-12-13T12:00:00Z'));
		vi.stubEnv('GOOGLE_SERVICE_ACCOUNT_JSON', KEY);
		let mints = 0;
		mintTokenImpl = async () => {
			const id = ++mints;
			mintExpiryDate = Date.now() + 60 * 60_000;
			return { token: `tok-${id}` };
		};
		const get = tokenFor(['https://example.com/expiry']);

		expect(await get()).toBe('tok-1');
		expect(mints).toBe(1);

		vi.advanceTimersByTime(54 * 60_000);
		expect(await get()).toBe('tok-1');
		expect(mints).toBe(1);

		vi.advanceTimersByTime(60_000);
		expect(await get()).toBe('tok-2');
		expect(mints).toBe(2);
	});

	test('does not cache a failed fetch', async () => {
		vi.stubEnv('GOOGLE_SERVICE_ACCOUNT_JSON', KEY);
		let attempt = 0;
		mintTokenImpl = async () => {
			attempt++;
			if (attempt === 1) throw new Error('token endpoint down');
			return { token: 'recovered-token' };
		};
		const get = tokenFor(['https://example.com/fail']);
		await expect(get()).rejects.toThrow();
		expect(await get()).toBe('recovered-token');
		expect(attempt).toBe(2);
	});

	test('a rotated service account key never reuses the old token', async () => {
		const email = 'rotator@made-up.iam.example.com';
		vi.stubEnv('GOOGLE_SERVICE_ACCOUNT_JSON', JSON.stringify({ client_email: email, private_key: 'key-1' }));
		let mints = 0;
		mintTokenImpl = async () => ({ token: `tok-${++mints}` });
		const get = tokenFor(['https://example.com/key-rotation']);

		expect(await get()).toBe('tok-1');
		expect(mints).toBe(1);

		vi.stubEnv('GOOGLE_SERVICE_ACCOUNT_JSON', JSON.stringify({ client_email: email, private_key: 'key-2' }));
		expect(await get()).toBe('tok-2');
		expect(mints).toBe(2);
	});
});
