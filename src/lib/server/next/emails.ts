import { and, eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { latestGoodRun } from '../mirror/latestRun';
import { canChange } from '../app/mode';
import {
	checkTemplate,
	defaultTemplates,
	EMAILS,
	MANY_LINE,
	type Check,
	type FillIn,
	type TemplateKey
} from '../../schedule/templates';
import { STEPS, type StepId } from '../../next/types';
import { stepOf } from '../../next/steps';
import { stripEmailMarks } from '../../next/emails/model';
import type {
	EmailDetailData,
	EmailHistoryData,
	EmailHistoryRow,
	EmailMode,
	EmailStepBox,
	EmailSummary,
	EmailsPageData,
	FillInChoice
} from '../../next/emails/types';
import { EMAIL_TEMPLATES_TAB } from '../sync/outbox';
import { refusal } from './gate';
import { emailSentenceName, isTemplateKey, latestHeldTemplateNotice } from './saves/emails';
import { loadNextState, type Group } from './state';
import { shiftWhenWords } from './words';

const STEP_DOES: Record<Exclude<StepId, 'resting'>, string> = {
	new: 'You call, email or text for the first time.',
	talked: 'You follow up by phone, email or text until a shift is booked.',
	needs_sheets: 'A runner delivers the blank sheets, or the volunteer picks up the blank sheets from you.',
	ready: 'The volunteer collects signatures at the shift.',
	waiting_report: 'The volunteer sends the Signature Report, or you call for the signature count.',
	sheets_coming: 'A runner picks up the completed sheets, or the volunteer hands the completed sheets to you.',
	being_counted: 'You count the signatures on the completed sheets.',
	done_ask_again: 'You rebook the volunteer. Booking again leads back to step 3 or step 4.'
};

export const EMAILS_STEP_INTRO =
	'The app sends no email. The spreadsheet’s own scripts send each email from the campaign’s Gmail using the words on the Email templates tab. Edit the words below; mode switches stay in the spreadsheet.';

type EmailMeta = {
	key: TemplateKey;
	name: string;
	from: readonly Exclude<StepId, 'resting'>[] | null;
	to: readonly Exclude<StepId, 'resting'>[] | null;
	at: readonly Exclude<StepId, 'resting'>[] | null;
	sentWhen: string;
	notSentWhen: string | null;
	spreadsheetDetail: string | null;
	whoGetsIt: string;
	about: string;
	modeKey: string | null;
	isBlast?: true;
	inStepRail?: true;
};

const EMAIL_META: Record<TemplateKey, EmailMeta> = {
	welcome: {
		key: 'welcome',
		name: 'Welcome Email',
		from: ['new'],
		to: ['talked'],
		at: ['talked'],
		sentWhen: 'After you mark a volunteer ready for the Welcome email.',
		notSentWhen: 'The volunteer already got a Welcome email, or has no email address.',
		spreadsheetDetail:
			'Sent when People Status is set to Onboard Call Done, Send Welcome or Not Called, Send Welcome (with Ready for Individual Email ticked when present). Draft Personal Welcome saves a Gmail draft instead. Skipped if Email Status already reads Welcome Sent, Personal Email in Draft, or Personal Welcome Sent.',
		whoGetsIt: 'Volunteers with an email address and a scheduling link who are marked ready for the Welcome email.',
		about: 'Sends the Volunteer Scheduling Page link so the volunteer can pick shifts.',
		modeKey: 'welcome mode',
		inStepRail: true
	},
	'booked-scheduled': {
		key: 'booked-scheduled',
		name: 'You’re Booked (Sheets Scheduled)',
		from: ['talked'],
		to: ['needs_sheets'],
		at: null,
		sentWhen:
			'Within five minutes after a volunteer is booked, if a runner is bringing the blank sheets or the volunteer still needs them.',
		notSentWhen: 'A confirmation email already went out for the shift, or the shift has already started.',
		spreadsheetDetail:
			'Runs for bookings whose Shifts Status is Tentative or Confirmed, sheets scheduled, until Shifts Emails sent marks Confirmation.',
		whoGetsIt: 'Volunteers who booked a shift and still need blank sheets or have a blank sheets hand-off scheduled.',
		about: 'Confirms the shift time, the location, and the blank sheets plan.',
		modeKey: 'booked mode',
		inStepRail: true
	},
	booked: {
		key: 'booked',
		name: 'You’re Booked (With Sheets)',
		from: ['talked'],
		to: ['ready'],
		at: null,
		sentWhen: 'Within five minutes after a volunteer is booked, if the volunteer already has blank sheets.',
		notSentWhen: 'A confirmation email already went out for the shift, or the shift has already started.',
		spreadsheetDetail:
			'Runs for bookings whose Shifts Status is Confirmed with sheets, until Shifts Emails sent marks Confirmation.',
		whoGetsIt: 'Volunteers who booked a shift and already have blank sheets in hand.',
		about: 'Confirms the shift time, the location, before-shift checklist, and Volunteer Scheduling Page link.',
		modeKey: 'booked mode',
		inStepRail: true
	},
	reminder: {
		key: 'reminder',
		name: 'Day-Before Reminder',
		from: null,
		to: null,
		at: ['needs_sheets', 'ready'],
		sentWhen: 'The evening before a booked shift, starting at 5 pm unless changed in the spreadsheet.',
		notSentWhen: 'The volunteer booked less than 24 hours before the shift starts, or already got a reminder.',
		spreadsheetDetail:
			'Uses the reminder time on Email templates and stops once Shifts Emails sent marks Day-before.',
		whoGetsIt: 'Every volunteer holding a shift the next day.',
		about: 'Reminds the volunteer of the shift time, the location, blank sheets details, and Volunteer Scheduling Page link.',
		modeKey: 'reminder mode',
		inStepRail: true
	},
	report: {
		key: 'report',
		name: 'How Did It Go?',
		from: ['ready'],
		to: ['waiting_report'],
		at: null,
		sentWhen:
			'Once a booked shift ends, and each morning from 9 am on days 2 through 5 until the Signature Report arrives.',
		notSentWhen: 'The volunteer already sent a Signature Report, or was marked as not going.',
		spreadsheetDetail:
			'Uses start plus 3 hours if End is blank; stops once Shifts Status reads Went or No-show, or Shifts Emails sent marks After-shift.',
		whoGetsIt: 'Every volunteer whose shift ended without a Signature Report on file.',
		about: 'Links to the Volunteer Scheduling Page for the Signature Report and returning completed sheets.',
		modeKey: 'report mode',
		inStepRail: true
	},
	'generic-link': {
		key: 'generic-link',
		name: 'Email Blast',
		from: null,
		to: null,
		at: null,
		sentWhen: 'When you send a group email from the spreadsheet.',
		notSentWhen: 'The volunteer is currently uninterested or has no email address.',
		spreadsheetDetail:
			'Tick Ready for Email Blast on People, then tick Send Email Blast on Email templates.',
		whoGetsIt: 'Volunteers ticked for an Email Blast who are not currently uninterested.',
		about: 'One group email sent from the campaign’s Gmail in the spreadsheet.',
		modeKey: null,
		isBlast: true
	},
	setup: {
		key: 'setup',
		name: 'Onboarding Form',
		from: null,
		to: null,
		at: null,
		sentWhen: 'Offered in Messages for 7 days after a volunteer first appears with no Onboarding form on file.',
		notSentWhen: 'An Onboarding form is already on file.',
		spreadsheetDetail: null,
		whoGetsIt: 'New volunteers without an Onboarding form on file.',
		about: 'Sends the Onboarding form link.',
		modeKey: null
	},
	sheets: {
		key: 'sheets',
		name: 'Sheets Question',
		from: null,
		to: null,
		at: null,
		sentWhen: 'Offered in Messages during the last 3 days before a shift when blank sheets are still unknown.',
		notSentWhen: 'The volunteer already answered the sheets question or has blank sheets.',
		spreadsheetDetail: null,
		whoGetsIt: 'Volunteers with a coming shift and no sheets answer yet.',
		about: 'Asks whether the volunteer has blank sheets.',
		modeKey: null
	},
	changed: {
		key: 'changed',
		name: 'Shift Changed',
		from: null,
		to: null,
		at: null,
		sentWhen: 'Offered in Messages when an organizer moves a booking to another shift.',
		notSentWhen: null,
		spreadsheetDetail: null,
		whoGetsIt: 'A volunteer whose booked shift was moved.',
		about: 'Tells the volunteer the new shift time and location.',
		modeKey: null
	},
	link: {
		key: 'link',
		name: 'Your Scheduling Link',
		from: null,
		to: null,
		at: null,
		sentWhen: 'Offered in Messages when sending one volunteer a scheduling link by hand.',
		notSentWhen: null,
		spreadsheetDetail: null,
		whoGetsIt: 'One volunteer chosen by the organizer.',
		about: 'Sends the volunteer’s Volunteer Scheduling Page link.',
		modeKey: null
	},
	week: {
		key: 'week',
		name: 'The Week, For Staff',
		from: null,
		to: null,
		at: null,
		sentWhen: 'Written on demand from the Schedule page for staff recipients.',
		notSentWhen: null,
		spreadsheetDetail: null,
		whoGetsIt: 'Staff members listed on the weekly email.',
		about: 'Lists the coming week’s shifts and volunteers.',
		modeKey: null
	}
};

const STEP_EMAIL_ORDER: readonly TemplateKey[] = ['welcome', 'booked-scheduled', 'booked', 'reminder', 'report'];
const OTHER_EMAIL_ORDER: readonly TemplateKey[] = ['setup', 'sheets', 'changed', 'link', 'week'];

const FILL_IN_LABELS: Record<FillIn, { label: string; example: string }> = {
	'first name': { label: 'First name', example: 'Jordan' },
	shift: {
		label: 'Shift details (multi-line)',
		example: 'Saturday, Jan 16\n1 to 3 pm\nElm Street Library\n100 Example St NW'
	},
	place: { label: 'Location', example: 'Elm Street Library' },
	date: { label: 'Shift date', example: 'Saturday, Jan 16' },
	day: { label: 'Day of the week', example: 'Saturday' },
	time: { label: 'Shift time', example: '1 to 3 pm' },
	'start time': { label: 'Start time', example: '1 pm' },
	when: { label: 'Shift day phrase', example: 'on Saturday' },
	'your link': { label: 'Volunteer Scheduling Page link', example: 'https://volunteer.example.org/v/jordan' },
	'yes or no link': { label: 'Yes or no link', example: 'https://volunteer.example.org/v/jordan' },
	'form link': { label: 'Onboarding form link', example: 'https://forms.example.org/onboarding' },
	'sheets link': { label: 'Sheets question link', example: 'https://volunteer.example.org/v/jordan/sheets' },
	'report link': { label: 'Signature Report link', example: 'https://volunteer.example.org/v/jordan/report' },
	'sheets line': {
		label: 'Blank sheets plan',
		example: 'Pick up blank sheets at the campaign office on Friday, Jan 15.'
	},
	'with line': { label: 'Who else is on the shift', example: 'Robin is also booked for the shift.' },
	'old shift': { label: 'Previous shift', example: 'Elm Street Library, Saturday, Jan 16, 1 to 3 pm' },
	'new shift': {
		label: 'New shift details (multi-line)',
		example: 'Now booked for:\n\nSaturday, Jan 16\n3 to 5 pm\nElm Street Library\n100 Example St NW'
	},
	week: { label: 'Week range', example: 'Monday, Jan 18 to Sunday, Jan 24' },
	schedule: {
		label: 'Week schedule (multi-line)',
		example: 'Monday, Jan 18\n  Elm Street Library, 1 to 3 pm: Jordan, Robin'
	}
};

const EXAMPLE_VOLUNTEER = { name: 'Jordan Rivera', email: 'jordan@example.org' };

function parseModeValue(raw: unknown): EmailMode | null {
	const v = String(raw ?? '').trim().toLowerCase();
	if (v === 'send') return 'send';
	if (v === 'draft') return 'draft';
	if (v === 'off') return 'off';
	return null;
}

/**
 * Reads `Email templates` mode rows if present in the latest good `import_row`
 * snapshot. Never writes or alters any mode row.
 */
async function readStoredModes(db: Db, orgId: string): Promise<Map<string, EmailMode>> {
	const out = new Map<string, EmailMode>();
	const latest = await latestGoodRun(db, orgId);
	if (!latest) return out;
	const rows = await forOrg(db, orgId).select(
		schema.import_row,
		and(eq(schema.import_row.run_id, latest.id), eq(schema.import_row.tab, EMAIL_TEMPLATES_TAB))
	);
	for (const r of rows) {
		const k = String(r.cells?.[0] ?? '').trim().toLowerCase();
		if (!k.endsWith(' mode')) continue;
		const parsed = parseModeValue(r.cells?.[2]);
		if (parsed) out.set(k, parsed);
	}
	return out;
}

function modeDetails(meta: EmailMeta, modes: Map<string, EmailMode>): { mode: EmailMode; modeLabel: string; modeNote: string } {
	if (meta.isBlast) {
		return {
			mode: 'unknown',
			modeLabel: 'Started From Spreadsheet',
			modeNote: 'Sending starts from the spreadsheet using Ready for Email Blast on People and Send Email Blast on Email templates.'
		};
	}
	if (!meta.modeKey) {
		return {
			mode: 'unknown',
			modeLabel: 'By Hand in Messages',
			modeNote: 'Not sent by a spreadsheet script. Offered in Messages or Schedule.'
		};
	}
	const specific = modes.get(`${meta.key} mode`);
	const shared = modes.get(meta.modeKey);
	const mode: EmailMode = specific ?? shared ?? 'unknown';
	if (mode === 'send') {
		return {
			mode: 'send',
			modeLabel: 'Switched On in Spreadsheet',
			modeNote: 'Switched on (Send) in the spreadsheet. Mode switches are changed only in the spreadsheet.'
		};
	}
	if (mode === 'draft') {
		return {
			mode: 'draft',
			modeLabel: 'Drafts Only in Spreadsheet',
			modeNote: 'Set to Draft in the spreadsheet: the script saves Gmail drafts instead of sending.'
		};
	}
	if (mode === 'off') {
		return {
			mode: 'off',
			modeLabel: 'Switched Off in Spreadsheet',
			modeNote: 'Switched off in the spreadsheet. No automatic email goes out until switched on in the spreadsheet.'
		};
	}
	return {
		mode: 'unknown',
		modeLabel: 'Spreadsheet Script',
		modeNote: 'Whether the email goes out is set on the Email templates tab.'
	};
}

function checkSummaryWords(key: TemplateKey, check: Check): string | null {
	if (check.tone === 'green') return null;
	const name = emailSentenceName(key);
	if (check.kind === 'held') {
		const n = check.held ?? 1;
		return `${n === 1 ? '1 bracketed organizer note stays' : `${n} bracketed organizer notes stay`} out of the sent email until replaced.`;
	}
	if (check.kind === 'needs') return `“${name}” is missing {${check.fillIn}}.`;
	if (check.kind === 'unknown') return `“${name}” has an unknown detail: {${check.fillIn}}.`;
	if (check.kind === 'unfit') return `“${name}” uses {${check.fillIn}}, which does not fit “${name}”.`;
	if (check.kind === 'subject-lines') return `“${name}” puts multi-line {${check.fillIn}} in the subject.`;
	if (check.kind === 'blank') return `“${name}” has a blank subject or body.`;
	return `“${name}” needs a look before sending.`;
}

function classifyPeopleEmailChip(rawChip: string): { emailKey: string; emailName: string; tone: 'ok' | 'draft' | 'error' } | null {
	const chip = rawChip.trim();
	if (!chip) return null;
	const low = chip.toLowerCase();
	if (low === 'welcome sent' || low === 'personal welcome sent' || /^sent\s+\d{4}-\d{2}-\d{2}$/.test(low)) {
		return { emailKey: 'welcome', emailName: 'Welcome Email', tone: 'ok' };
	}
	if (low === 'personal email in draft' || /^drafted\s+\d{4}-\d{2}-\d{2}$/.test(low)) {
		return { emailKey: 'welcome', emailName: 'Welcome Email', tone: 'draft' };
	}
	if (low.startsWith('email error:')) {
		return { emailKey: 'welcome', emailName: 'Welcome Email', tone: 'error' };
	}
	if (low === 'email blast sent' || low === 'welcome blast sent') {
		return { emailKey: 'generic-link', emailName: 'Email Blast', tone: 'ok' };
	}
	if (low.startsWith('blast error:')) {
		return { emailKey: 'generic-link', emailName: 'Email Blast', tone: 'error' };
	}
	if (low === '1 onboarding form') return { emailKey: 'setup', emailName: 'Onboarding Form', tone: 'ok' };
	if (low === '4 booked') return { emailKey: 'booked', emailName: 'You’re Booked', tone: 'ok' };
	if (low === '6 reminder') return { emailKey: 'reminder', emailName: 'Day-Before Reminder', tone: 'ok' };
	if (low === '8 how did it go') return { emailKey: 'report', emailName: 'How Did It Go?', tone: 'ok' };
	if (low === 'shift changed') return { emailKey: 'changed', emailName: 'Shift Changed', tone: 'ok' };
	if (low === 'scheduling link') return { emailKey: 'link', emailName: 'Your Scheduling Link', tone: 'ok' };
	return { emailKey: 'other', emailName: chip, tone: 'ok' };
}

function classifyShiftEmailChip(rawChip: string): { emailKey: string; emailName: string; href: string } | null {
	const low = rawChip.trim().toLowerCase();
	if (!low || low === 'no report') return null;
	if (low === 'confirmation') return { emailKey: 'booked', emailName: 'You’re Booked', href: '/next/emails/booked' };
	if (low === 'day-before') return { emailKey: 'reminder', emailName: 'Day-Before Reminder', href: '/next/emails/reminder' };
	if (low === 'after-shift') return { emailKey: 'report', emailName: 'How Did It Go?', href: '/next/emails/report' };
	return null;
}

/**
 * Builds every recorded email row from People `Email Status` (`person.welcome_sent`)
 * and Shifts `Emails sent` (`booking.emails_sent`), one row per email and volunteer.
 */
async function loadEmailHistoryRows(db: Db, org: Group): Promise<EmailHistoryRow[]> {
	const scoped = forOrg(db, org.id);
	const [peopleRows, bookingRows, shiftRows, placeRows, eventRows] = await Promise.all([
		scoped.select(schema.person, eq(schema.person.archived, false)),
		scoped.select(schema.booking),
		scoped.select(schema.shift),
		scoped.select(schema.place),
		scoped.select(schema.event)
	]);

	const personByKey = new Map(peopleRows.map((p) => [p.source_key, p]));
	const shiftByKey = new Map(shiftRows.map((s) => [s.source_key, s]));
	const placeByKey = new Map(placeRows.map((p) => [p.source_key, p]));
	const eventByKey = new Map(eventRows.map((e) => [e.source_key, e]));

	const rows: EmailHistoryRow[] = [];

	// 1. People Email Status chips
	for (const p of peopleRows) {
		if (!p.welcome_sent || !p.welcome_sent.trim()) continue;
		const name = p.name?.trim() || 'Someone';
		const href = `/next/people/${encodeURIComponent(p.source_key)}`;
		const chips = p.welcome_sent
			.split(',')
			.map((c) => c.trim())
			.filter(Boolean);
		chips.forEach((chip, idx) => {
			const info = classifyPeopleEmailChip(chip);
			if (!info) return;
			rows.push({
				id: `p:${p.source_key}:${idx}:${chip.toLowerCase()}`,
				personKey: p.source_key,
				personName: name,
				personHref: href,
				personEmail: p.email ?? null,
				emailKey: info.emailKey,
				emailName: info.emailName,
				emailHref: isTemplateKey(info.emailKey) ? `/next/emails/${encodeURIComponent(info.emailKey)}` : null,
				about: '',
				record: chip,
				tone: info.tone,
				source: 'People',
				sortDate: p.last_contact ?? ''
			});
		});
	}

	// 2. Shifts Emails sent chips (including cancelled bookings that received an email first)
	for (const b of bookingRows) {
		if (!b.emails_sent || !b.emails_sent.trim()) continue;
		const p = personByKey.get(b.person_key);
		if (!p) continue;
		const sh = shiftByKey.get(b.shift_key);
		const placeName = sh?.place_key
			? (placeByKey.get(sh.place_key)?.name ?? 'Location')
			: sh?.event_key
				? (eventByKey.get(sh.event_key)?.event ?? 'Event')
				: 'Location';
		const baseAbout = sh ? `${shiftWhenWords(sh.date, sh.start_time, sh.end_time)}, ${placeName}` : placeName;
		const about = b.state === 'cancelled' ? `${baseAbout} (cancelled)` : baseAbout;
		const name = p.name?.trim() || 'Someone';
		const href = `/next/people/${encodeURIComponent(p.source_key)}`;
		const chips = b.emails_sent
			.split(',')
			.map((c) => c.trim())
			.filter(Boolean);
		chips.forEach((chip, idx) => {
			const info = classifyShiftEmailChip(chip);
			if (!info) return;
			rows.push({
				id: `b:${b.source_key}:${idx}:${chip.toLowerCase()}`,
				personKey: p.source_key,
				personName: name,
				personHref: href,
				personEmail: p.email ?? null,
				emailKey: info.emailKey,
				emailName: info.emailName,
				emailHref: info.href,
				about,
				record: chip,
				tone: 'ok',
				source: 'Shifts',
				sortDate: sh?.date ?? ''
			});
		});
	}

	rows.sort(
		(a, b) =>
			b.sortDate.localeCompare(a.sortDate) ||
			a.personName.localeCompare(b.personName) ||
			a.emailName.localeCompare(b.emailName) ||
			a.id.localeCompare(b.id)
	);
	return rows;
}

function buildEmailSummary(
	key: TemplateKey,
	dbMap: Map<string, typeof schema.email_template.$inferSelect>,
	defaults: Record<TemplateKey, { subject: string; body: string }>,
	modes: Map<string, EmailMode>,
	history: readonly EmailHistoryRow[]
): EmailSummary {
	const meta = EMAIL_META[key];
	const row = dbMap.get(key);
	const subject = row ? row.subject : defaults[key].subject;
	const body = row ? row.body : defaults[key].body;
	const check = checkTemplate(key, { subject, body });
	const modeInfo = modeDetails(meta, modes);

	const sentCount = history.filter((h) => {
		if (h.tone !== 'ok') return false;
		if (key === 'booked' || key === 'booked-scheduled') return h.emailKey === 'booked';
		return h.emailKey === key;
	}).length;

	return {
		key,
		name: meta.name,
		sentenceName: emailSentenceName(key),
		from: meta.from,
		to: meta.to,
		at: meta.at,
		sentWhen: meta.sentWhen,
		notSentWhen: meta.notSentWhen,
		spreadsheetDetail: meta.spreadsheetDetail,
		whoGetsIt: meta.whoGetsIt,
		about: meta.about,
		mode: modeInfo.mode,
		modeLabel: modeInfo.modeLabel,
		modeNote: modeInfo.modeNote,
		subjectPreview: stripEmailMarks(subject),
		subject,
		body,
		check,
		checkNote: checkSummaryWords(key, check),
		inWorkbook: Boolean(row),
		sentCount,
		isBlast: Boolean(meta.isBlast),
		optional: Boolean(EMAILS[key].optional)
	};
}

function buildStepBoxes(emails: readonly EmailSummary[], stepCounts: Record<StepId, number>): EmailStepBox[] {
	const rawBoxes: { steps: Exclude<StepId, 'resting'>[] }[] = [];
	for (const s of STEPS) {
		const id = s.id as Exclude<StepId, 'resting'>;
		const prev = rawBoxes[rawBoxes.length - 1];
		const shares =
			prev &&
			emails.some((e) => !e.from && e.at && prev.steps.includes(e.at[0]) && e.at.includes(id));
		if (shares) prev.steps.push(id);
		else rawBoxes.push({ steps: [id] });
	}
	return rawBoxes.map(({ steps }) => ({
		steps: steps.map((id) => {
			const info = stepOf(id)!;
			return {
				id,
				n: info.n,
				heading: info.heading,
				count: stepCounts[id] ?? 0,
				does: STEP_DOES[id]
			};
		}),
		inside: emails.filter((e) => !e.from && e.at && steps.includes(e.at[0])),
		after: emails.filter((e) => e.from && steps.includes(e.from[0]))
	}));
}

function buildPieceBoxes(email: EmailSummary, stepCounts: Record<StepId, number>): EmailStepBox[] {
	if (!email.from && !email.at) return [];
	const toStepEntry = (id: Exclude<StepId, 'resting'>) => {
		const info = stepOf(id)!;
		return {
			id,
			n: info.n,
			heading: info.heading,
			count: stepCounts[id] ?? 0,
			does: STEP_DOES[id]
		};
	};
	if (!email.from && email.at) {
		return [{ steps: email.at.map(toStepEntry), inside: [email], after: [] }];
	}
	return [
		{ steps: (email.from ?? []).map(toStepEntry), inside: [], after: [email] },
		{ steps: (email.to ?? []).map(toStepEntry), inside: [], after: [] }
	];
}

export async function emailsPage(db: Db, org: Group): Promise<EmailsPageData> {
	const [state, templateRows, modes, history] = await Promise.all([
		loadNextState(db, org),
		forOrg(db, org.id).select(schema.email_template),
		readStoredModes(db, org.id),
		loadEmailHistoryRows(db, org)
	]);

	const stepCounts = Object.fromEntries([...STEPS.map((s) => [s.id, 0]), ['resting', 0]]) as Record<StepId, number>;
	for (const pv of state.people) stepCounts[pv.step] = (stepCounts[pv.step] ?? 0) + 1;

	const dbMap = new Map(templateRows.map((r) => [r.source_key, r]));
	const defaults = defaultTemplates(org.name);

	const stepEmails = STEP_EMAIL_ORDER.map((k) => buildEmailSummary(k, dbMap, defaults, modes, history));
	const blast = buildEmailSummary('generic-link', dbMap, defaults, modes, history);
	const otherTemplates = OTHER_EMAIL_ORDER.filter((k) => dbMap.has(k)).map((k) =>
		buildEmailSummary(k, dbMap, defaults, modes, history)
	);

	return {
		historyCount: history.length,
		blast,
		boxes: buildStepBoxes(stepEmails, stepCounts),
		otherTemplates,
		stepCounts,
		intro: EMAILS_STEP_INTRO
	};
}

export async function emailDetailPage(db: Db, org: Group, rawKey: string): Promise<EmailDetailData | null> {
	if (!isTemplateKey(rawKey)) return null;
	const key: TemplateKey = rawKey;
	const [state, templateRows, modes, history, heldNotice] = await Promise.all([
		loadNextState(db, org),
		forOrg(db, org.id).select(schema.email_template),
		readStoredModes(db, org.id),
		loadEmailHistoryRows(db, org),
		latestHeldTemplateNotice(db, org.id, key)
	]);

	const stepCounts = Object.fromEntries([...STEPS.map((s) => [s.id, 0]), ['resting', 0]]) as Record<StepId, number>;
	for (const pv of state.people) stepCounts[pv.step] = (stepCounts[pv.step] ?? 0) + 1;

	const dbMap = new Map(templateRows.map((r) => [r.source_key, r]));
	const defaults = defaultTemplates(org.name);
	const email = buildEmailSummary(key, dbMap, defaults, modes, history);

	const spec = EMAILS[key];
	const fillIns: FillInChoice[] = spec.may.map((f) => ({
		key: f,
		label: FILL_IN_LABELS[f].label,
		required: spec.must.includes(f),
		bodyOnly: MANY_LINE.includes(f),
		example: FILL_IN_LABELS[f].example
	}));
	const exampleValues: Record<string, string> = {};
	for (const f of Object.keys(FILL_IN_LABELS) as FillIn[]) {
		exampleValues[f] = FILL_IN_LABELS[f].example;
	}

	const fromAddr = org.contact_email?.trim() || 'campaign@example.org';
	const fromLine = `From: ${org.name} (${fromAddr})`;

	let saveRefusal: string | null = null;
	if (!canChange(org.mode)) {
		saveRefusal = 'Read-only mode: edit the Email templates tab in the spreadsheet to change these words.';
	} else {
		saveRefusal = refusal('may');
	}
	if (!saveRefusal && !email.inWorkbook && org.mode === 'synced') {
		saveRefusal = `“${email.name}” has no rows on the Email templates tab in the spreadsheet yet.`;
	}

	const matchKey = key === 'booked-scheduled' ? 'booked' : key;
	const recentSent = history.filter((h) => h.emailKey === matchKey).slice(0, 25);

	return {
		email,
		pieceBoxes: buildPieceBoxes(email, stepCounts),
		fillIns,
		exampleValues,
		exampleVolunteer: EXAMPLE_VOLUNTEER,
		groupName: org.name,
		fromLine,
		saveRefusal,
		heldNotice,
		recentSent
	};
}

export async function emailHistoryPage(
	db: Db,
	org: Group,
	params?: { email?: string | null; q?: string | null }
): Promise<EmailHistoryData> {
	const allRows = await loadEmailHistoryRows(db, org);
	const initialEmail = (params?.email ?? '').trim();
	const initialQuery = (params?.q ?? '').trim();

	const seen = new Map<string, string>();
	// Stable option order matching the main emails first
	const baseOptions: [string, string][] = [
		['welcome', 'Welcome Email'],
		['booked', 'You’re Booked'],
		['reminder', 'Day-Before Reminder'],
		['report', 'How Did It Go?'],
		['generic-link', 'Email Blast']
	];
	for (const [k, name] of baseOptions) {
		if (allRows.some((r) => r.emailKey === k)) seen.set(k, name);
	}
	for (const r of allRows) {
		if (!seen.has(r.emailKey)) seen.set(r.emailKey, r.emailName);
	}
	const emailOptions = [...seen.entries()].map(([key, name]) => ({ key, name }));

	return {
		rows: allRows,
		total: allRows.length,
		emailOptions,
		initialEmail,
		initialQuery
	};
}
