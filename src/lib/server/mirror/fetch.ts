import { JWT } from 'google-auth-library';
import { PRIORITY_DATA, TABS, type Cell, type Grid, type Workbook } from '../../workbook/shape';
import { norm } from '../../workbook/keys';
import { HOME_DATA } from '../../workbook/tabs/homeData';
import { EMAIL_TEMPLATES } from '../../workbook/tabs/emailTemplates';

/** The Google scope every mirror-mode read asks for. Writes use `WRITE_SCOPES` (sync/sheets.ts). */
export const SCOPE = 'https://www.googleapis.com/auth/spreadsheets.readonly';

const API = 'https://sheets.googleapis.com/v4/spreadsheets';
/** The scheduled read's fetch timeout. */
const TIMEOUT_MS = 20_000;
/**
 * The fetch timeout for a read a person waits on (Connect, Check the workbook
 * now). It leaves room to store the read inside Netlify's 10-second limit for
 * a page request.
 */
export const INTERACTIVE_TIMEOUT_MS = 8_000;

export type FetchFailure = 'not-shared' | 'not-found' | 'google-error' | 'timeout';
export type FetchResult =
	| { ok: true; workbook: Workbook }
	| { ok: false; kind: FetchFailure };

/** Returns a Google access token for the read-only scope. */
export type TokenProvider = () => Promise<string>;
export type FetchOptions = { token?: TokenProvider; timeoutMs?: number };

/**
 * `GOOGLE_SERVICE_ACCOUNT_JSON` is missing or is not a service account key.
 * The message is fixed; no part of the value is ever included.
 */
export class ServiceAccountConfigError extends Error {
	constructor() {
		super('GOOGLE_SERVICE_ACCOUNT_JSON is missing or is not a service account key');
		this.name = 'ServiceAccountConfigError';
	}
}

/** Reads the key from the environment when called, never at import time. */
function serviceAccount(): { client_email: string; private_key: string } {
	const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
	if (!raw) throw new ServiceAccountConfigError();
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		throw new ServiceAccountConfigError();
	}
	const { client_email, private_key } = (parsed ?? {}) as Record<string, unknown>;
	if (typeof client_email !== 'string' || typeof private_key !== 'string') {
		throw new ServiceAccountConfigError();
	}
	return { client_email, private_key };
}

/** The address a group shares its workbook with. */
export function serviceAccountEmail(): string {
	return serviceAccount().client_email;
}

/** The address to share with, or null when the app has no service account key yet. */
export function serviceAccountEmailOrNull(): string | null {
	try {
		return serviceAccountEmail();
	} catch (e) {
		if (e instanceof ServiceAccountConfigError) return null;
		throw e;
	}
}

const REFRESH_BEFORE_MS = 5 * 60_000;
const DEFAULT_TOKEN_TTL_MS = 60 * 60_000;

type CachedToken = {
	email: string;
	key: string;
	token: string;
	expiresAt: number;
};

const tokenCache = new Map<string, CachedToken>();
const inFlightTokens = new Map<string, { email: string; key: string; promise: Promise<string> }>();
const tokenInvalidators = new WeakMap<TokenProvider, (failedBearer: string) => void>();

/**
 * Drops a cached token created by `tokenFor` when Google rejects it with 401.
 * Returns true if `provider` came from `tokenFor` (so the caller may fetch a
 * fresh token and retry once), or false for a caller-supplied `TokenProvider`.
 */
export function dropCachedToken(provider: TokenProvider, failedBearer: string): boolean {
	const drop = tokenInvalidators.get(provider);
	if (!drop) return false;
	drop(failedBearer);
	return true;
}

/** A token path for the service account, asking for the given scopes only. */
export const tokenFor = (scopes: string[]): TokenProvider => {
	const scopeList = [...new Set(scopes)].sort();
	const scopeKey = scopeList.join('\0');
	const provider: TokenProvider = async () => {
		const { client_email, private_key } = serviceAccount();
		const now = Date.now();
		const cached = tokenCache.get(scopeKey);
		if (
			cached &&
			cached.email === client_email &&
			cached.key === private_key &&
			now < cached.expiresAt - REFRESH_BEFORE_MS
		) {
			return cached.token;
		}
		const pending = inFlightTokens.get(scopeKey);
		if (pending && pending.email === client_email && pending.key === private_key) {
			return pending.promise;
		}
		const promise = (async () => {
			const client = new JWT({ email: client_email, key: private_key, scopes: scopeList });
			const { token } = await client.getAccessToken();
			if (!token) throw new Error('no token');
			const rawExpiry = (client as { credentials?: { expiry_date?: unknown } }).credentials?.expiry_date;
			const expiresAt =
				typeof rawExpiry === 'number' && Number.isFinite(rawExpiry) ? rawExpiry : Date.now() + DEFAULT_TOKEN_TTL_MS;
			tokenCache.set(scopeKey, { email: client_email, key: private_key, token, expiresAt });
			return token;
		})();
		inFlightTokens.set(scopeKey, { email: client_email, key: private_key, promise });
		try {
			return await promise;
		} finally {
			if (inFlightTokens.get(scopeKey)?.promise === promise) inFlightTokens.delete(scopeKey);
		}
	};
	tokenInvalidators.set(provider, (failedBearer) => {
		const cached = tokenCache.get(scopeKey);
		if (cached && cached.token === failedBearer) tokenCache.delete(scopeKey);
	});
	return provider;
};

/** The production token path for reads: the service account, asking for `SCOPE` only. */
export const googleToken: TokenProvider = tokenFor([SCOPE]);

/** The sheet id from a full Google Sheets link, or from a bare id. Null for anything else. */
export function sheetIdFromLink(text: string): string | null {
	const trimmed = text.trim();
	// The scheme is optional, and a multi-account link has `/u/<n>` before `/d/`.
	const fromLink =
		/^(?:https?:\/\/)?docs\.google\.com\/spreadsheets\/(?:u\/\d+\/)?d\/([A-Za-z0-9_-]+)/.exec(trimmed);
	if (fromLink) return fromLink[1];
	return /^[A-Za-z0-9_-]{20,}$/.test(trimmed) ? trimmed : null;
}

const cellOf = (value: unknown): Cell =>
	typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
		? value
		: null;

/**
 * Fetches every tab the app reads, as grids of cells. Two calls: the tab titles
 * first, because `values:batchGet` fails whole when one range names an absent
 * tab, then one batchGet for the tabs that are there. An absent tab is left out
 * of the workbook, and `readWorkbook` names it. One timeout covers the whole
 * fetch: 20 seconds unless `timeoutMs` says otherwise. Nothing is logged here.
 */
export async function fetchWorkbook(
	sheetId: string,
	fetchFn: typeof fetch = fetch,
	{ token = googleToken, timeoutMs = TIMEOUT_MS }: FetchOptions = {}
): Promise<FetchResult> {
	const signal = AbortSignal.timeout(timeoutMs);
	/** Rejects when the timeout fires, whatever the promise is waiting on. */
	const within = <T>(promise: Promise<T>) =>
		new Promise<T>((resolve, reject) => {
			const stop = () => reject(signal.reason);
			if (signal.aborted) return stop();
			signal.addEventListener('abort', stop, { once: true });
			promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop));
		});

	try {
		let bearer: string;
		try {
			bearer = await within(token());
		} catch (error) {
			if (error instanceof ServiceAccountConfigError) throw error;
			if (signal.aborted) return { ok: false, kind: 'timeout' };
			return { ok: false, kind: 'google-error' };
		}
		const call = async (url: string) => {
			const res = await within(fetchFn(url, { signal, headers: { authorization: `Bearer ${bearer}` } }));
			if (res.status === 401 && dropCachedToken(token, bearer)) {
				await res.body?.cancel().catch(() => {});
				bearer = await within(token());
				return within(fetchFn(url, { signal, headers: { authorization: `Bearer ${bearer}` } }));
			}
			return res;
		};
		const failure = (status: number): FetchFailure | null =>
			status === 403 ? 'not-shared' : status === 404 ? 'not-found' : status >= 200 && status < 300 ? null : 'google-error';
		const id = encodeURIComponent(sheetId);

		const titles = await call(`${API}/${id}?fields=sheets.properties.title`);
		const titlesFailure = failure(titles.status);
		if (titlesFailure) return { ok: false, kind: titlesFailure };
		const meta = (await within(titles.json())) as {
			sheets?: { properties?: { title?: unknown } }[];
		};
		const sheetTitles = (meta.sheets ?? [])
			.map((s) => s.properties?.title)
			.filter((t): t is string => typeof t === 'string');
		// Each app tab name to the workbook's own title: an exact title first, else the
		// one title equal under `norm` (capitals and spaces). Two loose matches and no
		// exact one leave the tab out, so `readWorkbook` names it.
		const wanted: { name: string; title: string }[] = [];
		for (const { name } of Object.values(TABS)) {
			if (sheetTitles.includes(name)) {
				wanted.push({ name, title: name });
				continue;
			}
			const loose = sheetTitles.filter((t) => norm(t) === norm(name));
			if (loose.length === 1) wanted.push({ name, title: loose[0] });
		}
		// The optional Home data tab (typed counts and Home's Settings), when the workbook has one.
		const home = sheetTitles.find((t) => norm(t) === norm(HOME_DATA.name));
		if (home) wanted.push({ name: HOME_DATA.name, title: home });
		// The optional Email templates tab (the words of each email), when the workbook has one.
		const emails = sheetTitles.find((t) => norm(t) === norm(EMAIL_TEMPLATES.name));
		if (emails) wanted.push({ name: EMAIL_TEMPLATES.name, title: emails });
		// The optional Priority data tab (starred Place + Date spots), when the workbook has one.
		const priorityData = sheetTitles.find((t) => norm(t) === norm(PRIORITY_DATA.name));
		if (priorityData) wanted.push({ name: PRIORITY_DATA.name, title: priorityData });
		// With a Places tab, Locations and Events are not read, so they are not fetched.
		if (wanted.some((w) => w.name === TABS.places.name)) {
			const old: string[] = [TABS.locations.name, TABS.events.name];
			wanted.splice(0, wanted.length, ...wanted.filter((w) => !old.includes(w.name)));
		}
		if (wanted.length === 0) return { ok: true, workbook: {} };

		const query = [
			...wanted.map(
				({ title }) => `ranges=${encodeURIComponent(`'${title.replaceAll("'", "''")}'`)}`
			),
			'valueRenderOption=UNFORMATTED_VALUE',
			'dateTimeRenderOption=SERIAL_NUMBER'
		].join('&');
		const values = await call(`${API}/${id}/values:batchGet?${query}`);
		const valuesFailure = failure(values.status);
		if (valuesFailure) return { ok: false, kind: valuesFailure };
		const body = (await within(values.json())) as { valueRanges?: { values?: unknown[][] }[] };
		const ranges = body.valueRanges ?? [];
		if (ranges.length !== wanted.length) return { ok: false, kind: 'google-error' };

		const workbook: Workbook = {};
		wanted.forEach(({ name }, i) => {
			const grid: Grid = (ranges[i].values ?? []).map((row) =>
				Array.isArray(row) ? row.map(cellOf) : []
			);
			workbook[name] = grid;
		});
		return { ok: true, workbook };
	} catch (error) {
		if (error instanceof ServiceAccountConfigError) throw error;
		return { ok: false, kind: signal.aborted ? 'timeout' : 'google-error' };
	}
}
