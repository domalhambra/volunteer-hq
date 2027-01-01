import type { Check, FillIn, TemplateKey } from '../../schedule/templates';
import type { StepId } from '../types';

/** Mode row on the Email templates tab, when readable. */
export type EmailMode = 'send' | 'draft' | 'off' | 'unknown';

/** One fill-in choice shown in the editor's "Add a Detail" list. */
export type FillInChoice = {
	key: FillIn;
	label: string;
	required: boolean;
	bodyOnly: boolean;
	example: string;
};

/** One email on the Emails page or its editor page. */
export type EmailSummary = {
	key: TemplateKey;
	name: string;
	/** "Welcome email", "You’re booked (with sheets)", etc. used inside the pre-save warning sentence. */
	sentenceName: string;
	/** Which step(s) this email moves from (arrow between steps), or null when sent while at a step. */
	from: readonly Exclude<StepId, 'resting'>[] | null;
	/** Which step(s) this email moves to when `from` is set. */
	to: readonly Exclude<StepId, 'resting'>[] | null;
	/** Which step(s) this email goes out at when `from` is null (or additionally). */
	at: readonly Exclude<StepId, 'resting'>[] | null;
	/** What starts this email in plain organizer words. */
	sentWhen: string;
	/** When the script holds this email back, or null. */
	notSentWhen: string | null;
	/** Optional spreadsheet column/status details shown only inside the opened card. */
	spreadsheetDetail: string | null;
	/** Who receives this email. */
	whoGetsIt: string;
	/** Short plain-language summary of what the email does. */
	about: string;
	/** Mode from the spreadsheet, if readable; never changed from the app. */
	mode: EmailMode;
	/** Plain-language mode badge text. */
	modeLabel: string;
	/** Mode detail sentence shown when expanded. */
	modeNote: string;
	/** Current subject (marks stripped for list preview). */
	subjectPreview: string;
	/** Current raw subject marks. */
	subject: string;
	/** Current raw body marks. */
	body: string;
	/** Template check result from `checkTemplate`. */
	check: Check;
	/** Plain-language check warning when amber or red, else null. */
	checkNote: string | null;
	/** True when this email has a row in `email_template` (vs app default fallback). */
	inWorkbook: boolean;
	/** How many recorded sends exist for this email in People Email Status / Shifts Emails sent. */
	sentCount: number;
	/** Whether this email is the Email Blast (`generic-link`). */
	isBlast: boolean;
	/** Whether this email is one of the optional/retired workbook templates. */
	optional: boolean;
};

/** One box on the Emails-at-Each-Step vertical rail. */
export type EmailStepBox = {
	steps: {
		id: Exclude<StepId, 'resting'>;
		n: number;
		heading: string;
		count: number;
		does: string;
	}[];
	inside: EmailSummary[];
	after: EmailSummary[];
};

/** Data for `/next/emails`. */
export type EmailsPageData = {
	historyCount: number;
	blast: EmailSummary;
	boxes: EmailStepBox[];
	otherTemplates: EmailSummary[];
	stepCounts: Record<StepId, number>;
	intro: string;
};

/** Data for `/next/emails/[key]`. */
export type EmailDetailData = {
	email: EmailSummary;
	pieceBoxes: EmailStepBox[];
	fillIns: FillInChoice[];
	exampleValues: Record<string, string>;
	exampleVolunteer: { name: string; email: string };
	groupName: string;
	fromLine: string;
	/** Non-null when editing is blocked (read-only mirror mode or emails switch off). */
	saveRefusal: string | null;
	/** Non-null when a previous write for this email was held (e.g., words changed in the spreadsheet). */
	heldNotice: string | null;
	/** Recent sent records for this email, from People Email Status or Shifts Emails sent. */
	recentSent: EmailHistoryRow[];
};

/** One row in Email History (`/next/emails/history`). */
export type EmailHistoryRow = {
	id: string;
	personKey: string;
	personName: string;
	personHref: string;
	personEmail: string | null;
	/** Filter key: 'welcome', 'booked', 'reminder', 'report', 'generic-link', or 'other'. */
	emailKey: string;
	emailName: string;
	emailHref: string | null;
	/** Shift label when from Shifts Emails sent, or empty for People Email Status. */
	about: string;
	/** Exact status/chip text recorded in the workbook (e.g. "Welcome Sent", "Confirmation"). */
	record: string;
	/** 'ok' for sent chips, 'draft' for Gmail draft, 'error' for Email/Blast Error chips. */
	tone: 'ok' | 'draft' | 'error';
	/** Source tab name: 'People' or 'Shifts'. */
	source: 'People' | 'Shifts';
	/** Sort key: shift date ISO when on Shifts, else signup date or empty. */
	sortDate: string;
};

/** Sortable columns in Email History (`/next/emails/history`). */
export type EmailHistorySort = 'name' | 'email' | 'about' | 'record' | 'source';

/** Data for `/next/emails/history`. */
export type EmailHistoryData = {
	rows: EmailHistoryRow[];
	total: number;
	emailOptions: { key: string; name: string }[];
	initialEmail: string;
	initialQuery: string;
	initialSort?: EmailHistorySort;
	initialDir?: 'asc' | 'desc';
	initialAll?: boolean;
};
