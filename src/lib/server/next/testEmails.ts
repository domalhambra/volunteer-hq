/**
 * Server helpers for "Send a Test" on `/next/emails/[key]` and the
 * `Test Addresses` section on `/next/settings`.
 *
 * The app never sends email itself: it appends a request row directly to the
 * hidden `Test emails` tab, where the workbook's timed Apps Script validates
 * and delivers it.
 */
import { randomUUID } from 'node:crypto';
import { checkEmail } from '../../next/emails/check';
import { usable, type TemplateKey } from '../../schedule/templates';
import type * as schema from '../db/schema';
import type { SheetOptions } from '../sync/sheets';
import {
	appendTestEmailRequest,
	isPlainEmailAddress,
	MAX_TEST_RECIPIENTS,
	readTestEmailsTab,
	replaceTestAddressList,
	validateTestAddressList,
	type TestAddress
} from '../sync/testEmails';
import { isTemplateKey, templateCheckWords } from './saves/emails';

const PAGE_WAIT_MS = 3000;
export const MISSING_TAB_WORDS = 'Test emails are not set up in this spreadsheet yet.';

type OrgRef = Pick<typeof schema.org.$inferSelect, 'workbook_id' | 'time_zone'>;

export type TestEmailClientState =
	| { ok: true; list: TestAddress[]; missingTab?: false }
	| { ok: false; missingTab: boolean; why: string };

export type TestEmailStatusResult =
	| {
			ok: true;
			list: TestAddress[];
			request: {
				id: string;
				result: string;
				doneAt: string;
				statusLine: string;
			} | null;
	  }
	| { ok: false; missingTab: boolean; why: string };

export type TestEmailSubmitResult =
	| { ok: true; id: string; askedAt: string; timeWords: string; message: string }
	| { ok: false; missingTab?: boolean; why: string };

export type SaveTestAddressesResult =
	| { ok: true; words: string; list: TestAddress[] }
	| { ok: false; missingTab?: boolean; why: string };

const cleanLines = (raw: string) =>
	String(raw ?? '')
		.replace(/\r/g, '')
		.split('\n')
		.map((l) => l.trimEnd())
		.join('\n');

const cleanSubject = (raw: string) => cleanLines(raw).replace(/\n+/g, ' ').trim();

/** Formats an instant as a plain clock time in the group's zone, e.g. "3:10 pm". */
export function formatClockInZone(instant: Date | string, timeZone: string): string {
	const d = typeof instant === 'string' ? new Date(instant) : instant;
	if (Number.isNaN(d.getTime())) return '';
	try {
		const parts = new Intl.DateTimeFormat('en-US', {
			timeZone: timeZone || 'America/New_York',
			hour: 'numeric',
			minute: '2-digit',
			hour12: true
		}).formatToParts(d);
		const hour = parts.find((p) => p.type === 'hour')?.value ?? '';
		const minute = parts.find((p) => p.type === 'minute')?.value ?? '';
		const dayPeriod = (parts.find((p) => p.type === 'dayPeriod')?.value ?? '').toLowerCase();
		if (!hour || !minute || !dayPeriod) return '';
		return `${hour}:${minute} ${dayPeriod}`;
	} catch {
		return '';
	}
}

/** Turns a script Result + Done at into a plain-language status line with the time. */
export function formatTestResultLine(result: string, doneAt: string, timeZone: string): string {
	const trimmed = result.trim();
	if (!trimmed || trimmed.toLowerCase() === 'sending') return '';
	const time = doneAt ? formatClockInZone(doneAt, timeZone) : '';
	if (trimmed === 'Sent') {
		return time ? `Sent at ${time}.` : 'Sent.';
	}
	if (trimmed === 'Saved as a draft') {
		return time ? `Saved as a draft at ${time}.` : 'Saved as a draft.';
	}
	if (trimmed === 'Not sure: check the inbox') {
		return time ? `Not sure at ${time}: check the inbox.` : 'Not sure: check the inbox.';
	}
	return time ? `${trimmed} (${time}).` : `${trimmed}.`;
}

function hasLiveWorkbook(org: OrgRef, sheetOpts?: SheetOptions): string | null {
	const id = org.workbook_id?.trim() ?? '';
	if (!id) return null;
	// Never hit Google Sheets for the local made-up preview unless a test injects `fetch`.
	if (id === 'made-up-newlook' && !sheetOpts?.fetch) return null;
	return id;
}

/** Reads the Test emails tab: list and optional single request status by ID. */
export async function loadTestEmailStatus(
	org: OrgRef,
	opts: { requestId?: string; sheetOpts?: SheetOptions } = {}
): Promise<TestEmailStatusResult> {
	const workbookId = hasLiveWorkbook(org, opts.sheetOpts);
	if (!workbookId) {
		return { ok: false, missingTab: true, why: MISSING_TAB_WORDS };
	}
	const read = await readTestEmailsTab(workbookId, {
		...opts.sheetOpts,
		requestId: opts.requestId
	});
	if (!read.ok) {
		if (read.why === 'no-tab') {
			return { ok: false, missingTab: true, why: MISSING_TAB_WORDS };
		}
		if (read.why === 'no-column') {
			return {
				ok: false,
				missingTab: false,
				why: 'The Test emails tab is missing a required heading.'
			};
		}
		return {
			ok: false,
			missingTab: false,
			why: 'Could not read the Test emails tab from the spreadsheet.'
		};
	}
	const req = read.request
		? {
				id: read.request.id,
				result: read.request.result,
				doneAt: read.request.doneAt,
				statusLine: formatTestResultLine(read.request.result, read.request.doneAt, org.time_zone)
			}
		: null;
	return { ok: true, list: read.list, request: req };
}

/** Loads the initial Test emails state for page SSR (list or missing-tab note). */
export async function loadTestEmailState(
	org: OrgRef,
	sheetOpts?: SheetOptions
): Promise<TestEmailClientState> {
	// The page never waits long for Google: the panel asks again when it is opened.
	let timer: ReturnType<typeof setTimeout> | undefined;
	const slow = new Promise<TestEmailStatusResult>((done) => {
		timer = setTimeout(
			() => done({ ok: false, missingTab: false, why: 'Could not read the Test emails tab from the spreadsheet.' }),
			PAGE_WAIT_MS
		);
	});
	const status = await Promise.race([loadTestEmailStatus(org, { sheetOpts }), slow]);
	clearTimeout(timer);
	if (!status.ok) return status;
	return { ok: true, list: status.list };
}

/** Validates and appends one test email request directly to the Test emails tab. */
export async function submitTestEmailRequest(
	org: OrgRef,
	askedBy: string,
	input: {
		email: string;
		subject: string;
		body: string;
		how: string;
		to: readonly string[];
	},
	opts: { now?: Date; id?: string; sheetOpts?: SheetOptions } = {}
): Promise<TestEmailSubmitResult> {
	const keyRaw = String(input.email ?? '').trim();
	if (!isTemplateKey(keyRaw)) {
		return { ok: false, why: 'Choose a known email before sending a test.' };
	}
	const key: TemplateKey = keyRaw;

	const howRaw = String(input.how ?? '').trim().toLowerCase();
	const how: 'Send' | 'Draft' | null =
		howRaw === 'send' ? 'Send' : howRaw === 'draft' ? 'Draft' : null;
	if (!how) {
		return { ok: false, why: 'Choose Send or Save as a Draft.' };
	}

	const recipients = Array.from(
		new Set(
			input.to
				.map((a) => String(a ?? '').trim())
				.filter(Boolean)
		)
	);
	if (recipients.length === 0) {
		return { ok: false, why: 'Choose at least one person.' };
	}
	if (recipients.length > MAX_TEST_RECIPIENTS) {
		return { ok: false, why: `Choose at most ${MAX_TEST_RECIPIENTS} people for one test.` };
	}
	if (recipients.some((a) => !isPlainEmailAddress(a))) {
		return { ok: false, why: 'Not sent. Every recipient must be on the Test Addresses list.' };
	}

	const subject = cleanSubject(input.subject);
	const body = cleanLines(input.body);
	const check = checkEmail(key, { subject, body });
	if (!usable(check)) {
		return { ok: false, why: templateCheckWords(key, check).replace(/^Not saved\./, 'Not sent.') };
	}

	const workbookId = hasLiveWorkbook(org, opts.sheetOpts);
	if (!workbookId) {
		return { ok: false, missingTab: true, why: MISSING_TAB_WORDS };
	}

	const now = opts.now ?? new Date();
	const id = opts.id ?? randomUUID();
	const askedAt = now.toISOString();

	const write = await appendTestEmailRequest(
		workbookId,
		{
			id,
			askedAt,
			askedBy: askedBy.trim(),
			email: key,
			how,
			to: recipients,
			subject,
			content: body
		},
		opts.sheetOpts
	);

	if (!write.ok) {
		if (write.why === 'no-tab') return { ok: false, missingTab: true, why: MISSING_TAB_WORDS };
		if (write.why === 'not-listed') {
			return { ok: false, why: 'Not sent. Every recipient must be on the Test Addresses list.' };
		}
		if (write.why === 'formula') {
			return { ok: false, why: 'Not sent. A cell on the Test emails tab holds a formula.' };
		}
		if (write.why === 'no-column') {
			return { ok: false, why: 'Not sent. The Test emails tab is missing a required heading.' };
		}
		return {
			ok: false,
			why: 'Could not reach the spreadsheet. Check the connection, then try again.'
		};
	}

	const timeWords = formatClockInZone(now, org.time_zone);
	const message = timeWords
		? `Asked at ${timeWords}. The test usually arrives within five minutes.`
		: 'Asked just now. The test usually arrives within five minutes.';

	return { ok: true, id, askedAt, timeWords, message };
}

/** Validates and replaces the Test name / Test address list on the Test emails tab. */
export async function saveTestAddressList(
	org: OrgRef,
	rawList: readonly { name: string; address: string }[],
	opts: { sheetOpts?: SheetOptions } = {}
): Promise<SaveTestAddressesResult> {
	const checked = validateTestAddressList(rawList);
	if (!checked.ok) return { ok: false, why: checked.why };

	const workbookId = hasLiveWorkbook(org, opts.sheetOpts);
	if (!workbookId) {
		return { ok: false, missingTab: true, why: MISSING_TAB_WORDS };
	}

	const write = await replaceTestAddressList(workbookId, checked.list, opts.sheetOpts);
	if (!write.ok) {
		if (write.why === 'no-tab') return { ok: false, missingTab: true, why: MISSING_TAB_WORDS };
		if (write.why === 'formula') {
			return { ok: false, why: 'Not saved. A cell in the Test address columns holds a formula.' };
		}
		if (write.why === 'no-column') {
			return { ok: false, why: 'Not saved. The Test emails tab is missing Test name or Test address.' };
		}
		return {
			ok: false,
			why: 'Not saved. Could not reach the spreadsheet. Check the connection, then try again.'
		};
	}

	const n = checked.list.length;
	const words =
		n === 0
			? 'Saved. Cleared all test addresses.'
			: n === 1
				? 'Saved 1 test address.'
				: `Saved ${n} test addresses.`;

	return { ok: true, words, list: checked.list };
}
