/**
 * Direct Sheets API access for the hidden `Test emails` tab.
 *
 * Unlike regular workbook edits, test email requests go straight to the sheet
 * (never through `sheet_write`) so a queue retry can never send a test late.
 * Every write uses `valueInputOption: 'RAW'` so values starting with `=`, `+`,
 * `-`, or `@` are stored as plain text, never as formulas.
 *
 * Requests (columns ID..Done at) and the allowed test address list (columns
 * Test name, Test address) share rows independently: appending a request writes
 * only the request columns at the first row whose ID is blank, and replacing
 * the list writes only Test name and Test address.
 */
import { norm } from '../../workbook/keys';
import {
	columnLetter,
	quoteTab,
	SHEETS_API,
	SheetFailure,
	sheetSession,
	type SheetOptions
} from './sheets';

export const TEST_EMAILS_TAB = 'Test emails';
export const MAX_TEST_ADDRESSES = 20;
export const MAX_TEST_RECIPIENTS = 5;

const PLAIN_EMAIL_RE = /^[^\s@,;<>"'()\\]+@(?:[^\s@,;<>"'()\\.]+\.)+[^\s@,;<>"'()\\.]{2,}$/;

export const isPlainEmailAddress = (raw: string): boolean => PLAIN_EMAIL_RE.test(raw.trim());

export type TestAddress = {
	name: string;
	address: string;
};

export type TestEmailRequest = {
	id: string;
	askedAt: string;
	askedBy: string;
	email: string;
	how: string;
	to: string;
	subject: string;
	content: string;
	result: string;
	doneAt: string;
};

export type TestEmailReadResult =
	| { ok: true; list: TestAddress[]; request?: TestEmailRequest | null }
	| { ok: false; why: 'no-tab' | 'no-column' | 'refused' | 'google-error' | 'timeout' };

export type TestEmailWriteResult =
	| { ok: true }
	| { ok: false; why: 'no-tab' | 'no-column' | 'formula' | 'refused' | 'not-listed' | 'google-error' | 'timeout' };

export type AppendTestEmailInput = {
	id: string;
	askedAt: string;
	askedBy: string;
	email: string;
	how: 'Send' | 'Draft';
	to: readonly string[];
	subject: string;
	content: string;
};

const HEADERS = {
	id: 'ID',
	askedAt: 'Asked at',
	askedBy: 'Asked by',
	email: 'Email',
	how: 'How',
	to: 'To',
	subject: 'Subject',
	content: 'Content',
	result: 'Result',
	doneAt: 'Done at',
	testName: 'Test name',
	testAddress: 'Test address'
} as const;

type ColKey = keyof typeof HEADERS;
type Columns = Record<ColKey, number>;

const text = (v: unknown) => String(v ?? '').trim();
const isFormula = (v: unknown) => typeof v === 'string' && v.trim().startsWith('=');

function locateColumns(headerRow: unknown[]): Columns {
	const heads = headerRow.map((h) => norm(String(h ?? '')));
	const out = {} as Columns;
	for (const key of Object.keys(HEADERS) as ColKey[]) {
		out[key] = heads.indexOf(norm(HEADERS[key]));
	}
	return out;
}

function readListFromGrid(grid: unknown[][], cols: Columns): TestAddress[] {
	if (cols.testAddress < 0) return [];
	const list: TestAddress[] = [];
	for (let r = 1; r < grid.length && list.length < MAX_TEST_ADDRESSES; r++) {
		const row = grid[r] ?? [];
		const address = text(row[cols.testAddress]);
		if (!address) continue;
		const name = cols.testName >= 0 ? text(row[cols.testName]) : '';
		list.push({ name, address });
	}
	return list;
}

function mapFailure(error: unknown): 'no-tab' | 'google-error' | 'timeout' {
	if (error instanceof SheetFailure) {
		if (error.why === 'no-tab') return 'no-tab';
		if (error.why === 'timeout') return 'timeout';
		return 'google-error';
	}
	throw error;
}

/**
 * Validates and cleans a list of test addresses. Returns `{ ok: true, list }`
 * or `{ ok: false, why }` with plain-language words.
 */
export function validateTestAddressList(
	raw: readonly { name: string; address: string }[]
): { ok: true; list: TestAddress[] } | { ok: false; why: string } {
	const cleaned: TestAddress[] = [];
	const seen = new Set<string>();
	for (const entry of raw) {
		const name = entry.name.trim().slice(0, 120);
		const address = entry.address.trim();
		if (!name && !address) continue;
		if (!address || !isPlainEmailAddress(address)) {
			return { ok: false, why: 'Not saved. Enter a valid email address on every row.' };
		}
		const lower = address.toLowerCase();
		if (seen.has(lower)) {
			return { ok: false, why: `Not saved. ${address} is listed more than once. Remove the duplicate address.` };
		}
		seen.add(lower);
		cleaned.push({ name, address });
	}
	if (cleaned.length > MAX_TEST_ADDRESSES) {
		return { ok: false, why: `Not saved. List at most ${MAX_TEST_ADDRESSES} test addresses.` };
	}
	return { ok: true, list: cleaned };
}

/**
 * Reads the `Test emails` tab in one Google Sheets API call: returns the test
 * address list and, when `requestId` is given, the matching request row.
 */
export async function readTestEmailsTab(
	workbookId: string,
	opts: SheetOptions & { tab?: string; requestId?: string } = {}
): Promise<TestEmailReadResult> {
	const tab = opts.tab ?? TEST_EMAILS_TAB;
	if (norm(tab) !== norm(TEST_EMAILS_TAB)) return { ok: false, why: 'refused' };

	const g = sheetSession({ ...opts, detectMissingTab: true });
	const sheet = encodeURIComponent(workbookId);
	try {
		const body = await g.get(
			`${SHEETS_API}/${sheet}/values/${encodeURIComponent(quoteTab(TEST_EMAILS_TAB))}?valueRenderOption=UNFORMATTED_VALUE`
		);
		const grid = (body.values ?? []) as unknown[][];
		if (grid.length === 0) return { ok: false, why: 'no-column' };
		const cols = locateColumns(grid[0] ?? []);
		if (cols.testAddress < 0) return { ok: false, why: 'no-column' };

		const list = readListFromGrid(grid, cols);
		if (!opts.requestId) return { ok: true, list };

		if (cols.id < 0 || cols.result < 0 || cols.doneAt < 0) {
			return { ok: false, why: 'no-column' };
		}
		const targetId = opts.requestId.trim();
		let found: TestEmailRequest | null = null;
		for (let r = 1; r < grid.length; r++) {
			const row = grid[r] ?? [];
			if (text(row[cols.id]) !== targetId) continue;
			found = {
				id: targetId,
				askedAt: cols.askedAt >= 0 ? text(row[cols.askedAt]) : '',
				askedBy: cols.askedBy >= 0 ? text(row[cols.askedBy]) : '',
				email: cols.email >= 0 ? text(row[cols.email]) : '',
				how: cols.how >= 0 ? text(row[cols.how]) : '',
				to: cols.to >= 0 ? text(row[cols.to]) : '',
				subject: cols.subject >= 0 ? String(row[cols.subject] ?? '') : '',
				content: cols.content >= 0 ? String(row[cols.content] ?? '') : '',
				result: text(row[cols.result]),
				doneAt: text(row[cols.doneAt])
			};
			break;
		}
		return { ok: true, list, request: found };
	} catch (error) {
		return { ok: false, why: mapFailure(error) };
	}
}

/**
 * Appends one test email request directly to the `Test emails` tab:
 * - Writes only the request columns at the first row whose ID is blank (row 2 down).
 * - Never disturbs `Test name` or `Test address`.
 * - Uses `valueInputOption: 'RAW'` so leading `=`, `+`, `-`, `@` stay plain text.
 * - If the write's answer is lost (`timeout` or `google-error`), checks the ID
 *   column before reporting failure so a landed request is not reported as failed.
 */
export async function appendTestEmailRequest(
	workbookId: string,
	req: AppendTestEmailInput,
	opts: SheetOptions & { tab?: string } = {}
): Promise<TestEmailWriteResult> {
	const tab = opts.tab ?? TEST_EMAILS_TAB;
	if (norm(tab) !== norm(TEST_EMAILS_TAB)) return { ok: false, why: 'refused' };

	const g = sheetSession({ ...opts, detectMissingTab: true });
	const sheet = encodeURIComponent(workbookId);
	let idCol = -1;
	try {
		const body = await g.get(
			`${SHEETS_API}/${sheet}/values/${encodeURIComponent(quoteTab(TEST_EMAILS_TAB))}?valueRenderOption=FORMULA`
		);
		const grid = (body.values ?? []) as unknown[][];
		if (grid.length === 0) return { ok: false, why: 'no-column' };
		const cols = locateColumns(grid[0] ?? []);
		const required: ColKey[] = ['id', 'askedAt', 'askedBy', 'email', 'how', 'to', 'subject', 'content', 'result', 'doneAt', 'testAddress'];
		if (required.some((k) => cols[k] < 0)) return { ok: false, why: 'no-column' };
		idCol = cols.id;

		// Verify every recipient is on the Test address list in this same single read.
		const allowedSet = new Set(readListFromGrid(grid, cols).map((item) => item.address.toLowerCase()));
		if (
			req.to.length === 0 ||
			req.to.length > MAX_TEST_RECIPIENTS ||
			req.to.some((addr) => !isPlainEmailAddress(addr) || !allowedSet.has(addr.trim().toLowerCase()))
		) {
			return { ok: false, why: 'not-listed' };
		}

		// Already landed on an earlier attempt?
		for (let r = 1; r < grid.length; r++) {
			if (text(grid[r]?.[cols.id]) === req.id) return { ok: true };
		}

		// First row from row 2 down whose ID is blank (never disturbing Test name / Test address).
		let targetIdx = grid.length;
		for (let r = 1; r < grid.length; r++) {
			if (text(grid[r]?.[cols.id]) === '') {
				targetIdx = r;
				break;
			}
		}
		if (targetIdx < 1) targetIdx = 1;
		const rowNumber = targetIdx + 1;
		const existingRow = grid[targetIdx] ?? [];

		const writes: { col: number; value: string }[] = [
			{ col: cols.id, value: req.id },
			{ col: cols.askedAt, value: req.askedAt },
			{ col: cols.askedBy, value: req.askedBy },
			{ col: cols.email, value: req.email },
			{ col: cols.how, value: req.how },
			{ col: cols.to, value: req.to.join(', ') },
			{ col: cols.subject, value: req.subject },
			{ col: cols.content, value: req.content },
			{ col: cols.result, value: '' },
			{ col: cols.doneAt, value: '' }
		];

		if (writes.some(({ col }) => isFormula(existingRow[col]))) {
			return { ok: false, why: 'formula' };
		}

		const data = writes.map(({ col, value }) => ({
			range: `${quoteTab(TEST_EMAILS_TAB)}!${columnLetter(col)}${rowNumber}`,
			values: [[value]]
		}));

		try {
			await g.post(`${SHEETS_API}/${sheet}/values:batchUpdate`, {
				valueInputOption: 'RAW',
				data
			});
			return { ok: true };
		} catch (writeErr) {
			const why = mapFailure(writeErr);
			if (why === 'timeout' || why === 'google-error') {
				// Answer may have been lost after Google wrote the row: look for our ID once.
				try {
					const check = sheetSession({ ...opts, detectMissingTab: true });
					const idRange = `${quoteTab(TEST_EMAILS_TAB)}!${columnLetter(idCol)}:${columnLetter(idCol)}`;
					const idBody = await check.get(
						`${SHEETS_API}/${sheet}/values/${encodeURIComponent(idRange)}?valueRenderOption=UNFORMATTED_VALUE`
					);
					const idRows = (idBody.values ?? []) as unknown[][];
					if (idRows.slice(1).some((r) => text(r?.[0]) === req.id)) return { ok: true };
				} catch {
					// Fall through to report the original write failure.
				}
			}
			return { ok: false, why };
		}
	} catch (error) {
		return { ok: false, why: mapFailure(error) };
	}
}

/**
 * Replaces the `Test name` and `Test address` columns (row 2 down, at most 20)
 * on the `Test emails` tab without touching any request column. Uses `RAW`.
 */
export async function replaceTestAddressList(
	workbookId: string,
	list: readonly TestAddress[],
	opts: SheetOptions & { tab?: string } = {}
): Promise<TestEmailWriteResult> {
	const tab = opts.tab ?? TEST_EMAILS_TAB;
	if (norm(tab) !== norm(TEST_EMAILS_TAB)) return { ok: false, why: 'refused' };

	const checked = validateTestAddressList(list);
	if (!checked.ok) return { ok: false, why: 'refused' };

	const g = sheetSession({ ...opts, detectMissingTab: true });
	const sheet = encodeURIComponent(workbookId);
	try {
		const body = await g.get(
			`${SHEETS_API}/${sheet}/values/${encodeURIComponent(quoteTab(TEST_EMAILS_TAB))}?valueRenderOption=FORMULA`
		);
		const grid = (body.values ?? []) as unknown[][];
		if (grid.length === 0) return { ok: false, why: 'no-column' };
		const cols = locateColumns(grid[0] ?? []);
		if (cols.testName < 0 || cols.testAddress < 0) return { ok: false, why: 'no-column' };

		let lastExisting = 0; // 0-based row index; 0 means header only
		for (let r = 1; r < grid.length; r++) {
			const row = grid[r] ?? [];
			if (text(row[cols.testName]) !== '' || text(row[cols.testAddress]) !== '') {
				lastExisting = r;
			}
		}

		const totalRows = Math.max(lastExisting, checked.list.length);
		if (totalRows === 0) return { ok: true };

		for (let i = 0; i < totalRows; i++) {
			const row = grid[i + 1] ?? [];
			if (isFormula(row[cols.testName]) || isFormula(row[cols.testAddress])) {
				return { ok: false, why: 'formula' };
			}
		}

		const nameValues = Array.from({ length: totalRows }, (_, i) => [checked.list[i]?.name ?? '']);
		const addrValues = Array.from({ length: totalRows }, (_, i) => [checked.list[i]?.address ?? '']);

		const endRow = totalRows + 1;
		await g.post(`${SHEETS_API}/${sheet}/values:batchUpdate`, {
			valueInputOption: 'RAW',
			data: [
				{
					range: `${quoteTab(TEST_EMAILS_TAB)}!${columnLetter(cols.testName)}2:${columnLetter(cols.testName)}${endRow}`,
					values: nameValues
				},
				{
					range: `${quoteTab(TEST_EMAILS_TAB)}!${columnLetter(cols.testAddress)}2:${columnLetter(cols.testAddress)}${endRow}`,
					values: addrValues
				}
			]
		});
		return { ok: true };
	} catch (error) {
		return { ok: false, why: mapFailure(error) };
	}
}
