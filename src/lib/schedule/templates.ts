/**
 * The Email templates tab's words: which emails there are, which fill-ins each
 * may and must use, the check, and the renderer. Pure; no logs of any text.
 */
import { DEFAULT_BEFORE_SHIFT, type Line } from './dennisWords';
import { compose } from './messages';

export type FillIn =
	| 'first name' | 'shift' | 'place' | 'date' | 'day' | 'time' | 'start time' | 'when'
	| 'your link' | 'yes or no link' | 'form link' | 'sheets link' | 'report link'
	| 'sheets line' | 'with line' | 'old shift' | 'new shift' | 'week'
	| 'schedule';

export type TemplateKey =
	| 'setup' | 'sheets' | 'booked' | 'booked-scheduled' | 'reminder' | 'report'
	| 'changed' | 'link' | 'generic-link' | 'week' | 'welcome';

export const FILL_INS: FillIn[] = [
	'first name', 'shift', 'place', 'date', 'day', 'time', 'start time', 'when',
	'your link', 'yes or no link', 'form link', 'sheets link', 'report link',
	'sheets line', 'with line', 'old shift', 'new shift', 'week',
	'schedule'
];

/** Several lines, so not for a subject. */
export const MANY_LINE: FillIn[] = ['shift', 'new shift', 'schedule'];

/** A link the volunteer taps; with no value the email is written in the app's own words. */
export const LINK_FILL_INS: FillIn[] = ['your link', 'yes or no link', 'form link', 'sheets link', 'report link'];

/** `optional`: the workbook may leave the email out (the pipeline restructure deleted its rows); the app's own words are used, and no problem is listed. */
type Email = { name: string; may: FillIn[]; must: FillIn[]; bcc: boolean; optional?: true };

export const EMAILS: Record<TemplateKey, Email> = {
	// Removed from the workbook (Dennis, 2026-12-13 call: no longer part of the process); kept optional for app Messages.
	setup: { name: 'Onboarding form', may: ['first name', 'form link'], must: ['form link'], bcc: false, optional: true },
	sheets: { name: 'Sheets question', may: ['first name', 'day', 'place', 'date', 'sheets link'], must: ['sheets link'], bcc: false, optional: true },
	booked: { name: "You're booked (with sheets)", may: ['first name', 'shift', 'place', 'date', 'time', 'your link'], must: [], bcc: false },
	/** Confirmation for someone who still needs sheets: Tentative (2026-12-23), or a drop-off/pickup is scheduled. */
	'booked-scheduled': {
		name: "You're booked (sheets scheduled)",
		may: ['first name', 'shift', 'place', 'date', 'time', 'sheets line', 'your link'],
		must: [],
		bcc: false,
		optional: true
	},
	// One day-before reminder for every held booking, Tentative or confirmed (2026-12-23).
	reminder: {
		name: 'Day-before reminder',
		may: ['first name', 'shift', 'place', 'start time', 'time', 'sheets line', 'with line', 'yes or no link', 'your link'],
		must: [], bcc: false
	},
	report: { name: 'How did it go?', may: ['first name', 'place', 'date', 'when', 'report link'], must: ['report link'], bcc: false },
	changed: {
		name: 'Shift changed',
		may: ['first name', 'place', 'date', 'old shift', 'new shift', 'your link'], must: ['new shift'], bcc: false,
		// Removed from the workbook with setup (2026-12-13); kept optional for app Messages.
		optional: true
	},
	// Repurposed in the workbook to Generic scheduling link (2026-12-10); kept optional for app Messages.
	link: { name: 'Your scheduling link', may: ['first name', 'your link'], must: ['your link'], bcc: false, optional: true },
	/** Plain copy-paste email with the generic scheduling link (/join/...) for 1:1 replies or blasts (2026-12-10). */
	'generic-link': { name: 'Generic scheduling link', may: ['first name'], must: [], bcc: false, optional: true },
	week: { name: 'The week, for staff', may: ['week', 'schedule'], must: ['schedule'], bcc: false, optional: true },
	/** Sent by the workbook's Welcome email script after the call, never offered in Messages (2026-12-07). */
	welcome: { name: 'Welcome email', may: ['first name', 'your link'], must: ['your link'], bcc: false }
};

export type Template = { subject: string; body: string };

export type Check = {
	tone: 'green' | 'amber' | 'red';
	kind: 'ok' | 'held' | 'blank' | 'unknown' | 'unfit' | 'subject-lines' | 'needs' | 'missing';
	fillIn?: string;
	held?: number;
};

const FILL = /\{([^{}]*)\}/g;
const norm = (s: string) => s.trim().toLowerCase();
const names = (text: string): string[] => [...text.matchAll(FILL)].map((m) => norm(m[1]));
/**
 * A typed link, `[words](address)`: a web address (https:// may be left off), an
 * email address or one link fill-in. The workbook's scripts have the same pattern
 * (`EMAIL_TYPED_LINK_RE_` in `apps-script/welcome/Core.js`); a test compares them.
 */
export const LINK_RE = /\[[ \t]*([^[\]\s][^[\]\n]*)\]\([ \t]*(?:mailto:)?((?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?:[/?#:](?:[^\s<>"{}()[\]]|\([^\s<>"{}()[\]]*\))*)?|[a-z0-9][a-z0-9._%*+-]*@(?:[a-z0-9-]+\.)+[a-z]{2,}|\{[ \t]*(?:your|yes or no|form|sheets|report|runs) link[ \t]*\})[ \t]*\)/gi;
/** True when a line has a [bracketed] note, so it stays out. A typed link is not a note. */
const isHeld = (line: string): boolean => /\[[^\]]*\]/.test(line.replace(LINK_RE, '$1'));

export const usable = (c: Check): boolean => c.tone !== 'red';

/** What the app would do with this email: the first rule that applies. */
export function checkTemplate(key: TemplateKey, t: Template | null): Check {
	if (!t) return { tone: 'red', kind: 'missing' };
	if (!t.subject.trim() || !t.body.trim()) return { tone: 'red', kind: 'blank' };
	const email = EMAILS[key];
	const inSubject = names(t.subject);
	const used = [...inSubject, ...names(t.body)];

	const unknown = used.find((n) => !(FILL_INS as string[]).includes(n));
	if (unknown !== undefined) return { tone: 'red', kind: 'unknown', fillIn: unknown };
	const left = (t.subject + '\n' + t.body).replace(FILL, '');
	const brace = left.match(/[{}]/);
	if (brace) return { tone: 'red', kind: 'unknown', fillIn: brace[0] };

	const unfit = used.find((n) => !email.may.includes(n as FillIn));
	if (unfit !== undefined) return { tone: 'red', kind: 'unfit', fillIn: unfit };
	const many = inSubject.find((n) => MANY_LINE.includes(n as FillIn));
	if (many !== undefined) return { tone: 'red', kind: 'subject-lines', fillIn: many };
	const needs = email.must.find((n) => !used.includes(n));
	if (needs !== undefined) return { tone: 'red', kind: 'needs', fillIn: needs };

	const held = t.body.split('\n').filter(isHeld).length;
	if (held) return { tone: 'amber', kind: 'held', held };
	return { tone: 'green', kind: 'ok' };
}

const hasValue = (v: string | null | undefined): v is string => v != null && v !== '';

const BOLD_RE = /\*\*([^\s*](?:(?:[^*\n]|\*(?!\*))*?[^\s*])??)\*\*/g;
const ITALIC_RE = /(^|[\s(])_([^\s_](?:[^\n]*?[^\s_])??)_(?=$|[\s.,;:!?)])/gm;
const ADDR_RE = /[A-Za-z0-9][A-Za-z0-9._%*+-]*@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;

function hasOpenMarks(prefix: string): { bold: boolean; italic: boolean } {
	if (!prefix) return { bold: false, italic: false };
	const scratch = prefix.replace(/\\[*_]/g, 'xx');
	const remBold = scratch.replace(new RegExp(BOLD_RE.source, 'g'), '');
	const remItalic = scratch.replace(new RegExp(ITALIC_RE.source, 'gm'), '$1');
	return {
		bold: /\*\*(?:[^\s*]|$)/.test(remBold),
		italic: /(?:^|[\s(])_(?:[^\s_]|$)/.test(remItalic)
	};
}

function splitTrailingLinkPunct(url: string, prefix = ''): { url: string; rest: string } {
	const open = hasOpenMarks(prefix);
	let end = url.length;
	while (end > 0) {
		const ch = url.charAt(end - 1);
		if (/[.,;:!?]/.test(ch)) {
			end--;
		} else if (ch === ')') {
			const sub = url.slice(0, end);
			const opens = (sub.match(/\(/g) || []).length;
			const closes = (sub.match(/\)/g) || []).length;
			if (closes > opens) end--;
			else break;
		} else if (open.bold && end >= 2 && url.slice(end - 2, end) === '**') {
			end -= 2;
			open.bold = false;
		} else if (open.italic && ch === '_') {
			end--;
			open.italic = false;
		} else {
			break;
		}
	}
	return { url: url.slice(0, end), rest: url.slice(end) };
}

/**
 * Strips template formatting marks (`**bold**`, word-edge `_italic_`, `\*`, `\_`)
 * while leaving fill-in tokens, web links, email addresses, and snake_case intact.
 * A typed link becomes `words (address)`, or its words only when `addresses` is false.
 */
export function stripMarks(text: string, addresses = true): string {
	const src = String(text ?? '').replace(/\r\n?/g, '\n');
	let openTok = '\uE000';
	let closeTok = '\uE001';
	while (src.includes(openTok) || src.includes(closeTok)) {
		openTok += '\uE000';
		closeTok += '\uE001';
	}
	const saved: string[] = [];
	const stash = (raw: string) => {
		const idx = saved.length;
		saved.push(raw);
		return `${openTok}${idx}${closeTok}`;
	};
	const linkRe = new RegExp(`https?:\\/\\/[^\\s<>"{}${openTok}${closeTok}]+`, 'gi');
	const strip = (part: string): string =>
		part
			.replace(FILL, (raw) => stash(raw))
			.replace(linkRe, (match, offset: number, str: string) => {
				const lineStart = offset > 0 ? str.lastIndexOf('\n', offset - 1) + 1 : 0;
				const { url, rest } = splitTrailingLinkPunct(match, str.slice(lineStart, offset));
				return stash(url) + rest;
			})
			.replace(new RegExp(ADDR_RE.source, 'g'), (match) => stash(match))
			.replace(/\\([*_])/g, (_m, ch: string) => stash(ch))
			.replace(new RegExp(BOLD_RE.source, 'g'), '$1')
			.replace(new RegExp(ITALIC_RE.source, 'gm'), '$1$2');
	const tokRe = new RegExp(`${openTok}(\\d+)${closeTok}`, 'g');
	const restore = (part: string): string => part.replace(tokRe, (_m, idx) => saved[Number(idx)]);
	const bare = (x: string) => x.trim().replace(/^https?:\/\//i, '').replace(/\/$/, '').toLowerCase();
	return restore(
		strip(
			src.replace(LINK_RE, (_m, typed: string, address: string) => {
				const words = restore(strip(typed.trim()));
				if (!addresses) return stash(words);
				return stash(bare(words) === bare(address) ? address : `${words} (${address})`);
			})
		)
	);
}

/**
 * The email with its fill-ins put in, one pass, so a value is never read again.
 * A line whose fill-in has no value goes out whole; a [bracketed] line is held,
 * and a `[words](link)` is not one.
 * Null when a link the email uses has no value: the caller uses its own words.
 */
export function renderTemplate(
	t: Template,
	values: Partial<Record<FillIn, string | null>>
): { subject: string; body: string; lines?: Line[] } | null {
	// Only the values given: `{constructor}` never reads an inherited member.
	const value = (n: string) => (Object.hasOwn(values, n) ? values[n as FillIn] : undefined);
	const used = [...names(t.subject), ...names(t.body)];
	if (used.some((n) => LINK_FILL_INS.includes(n as FillIn) && !hasValue(value(n)))) return null;

	const fill = (text: string) => text.replace(FILL, (_all, name: string) => value(norm(name)) ?? '');

	const parts: Line[] = [];
	for (const raw of t.body.split('\n')) {
		const held = isHeld(raw);
		if (!held && names(raw).some((n) => !hasValue(value(n)))) continue;
		for (const text of fill(stripMarks(raw)).split('\n')) parts.push({ text, held });
	}
	const subject = fill(stripMarks(t.subject, false)).replace(/\s+/g, ' ').trim();
	return { subject, ...compose(parts) };
}

/**
 * The app's own words for each email, written with fill-ins: what the app
 * writes today for a live group. The group's name is written in, since there
 * is no fill-in for it. Where a mirror group's words differ (a reply line in
 * place of a link), the link fill-in has no value there, so the app's own
 * words are used for that email.
 */
export function defaultTemplates(group: string): Record<TemplateKey, Template> {
	const sign = `Thanks,\n${group}`;
	const before = DEFAULT_BEFORE_SHIFT.split('\n').map((l) => `- ${l}`).join('\n');
	return {
		setup: {
			subject: `Please fill in the ${group} Onboarding form`,
			body: `Hi {first name}. Thank you for volunteering with ${group}.\n\nBefore you pick a shift, please fill in the Onboarding form. It takes a few minutes: {form link}\n\n${sign}`
		},
		sheets: {
			subject: 'Petition sheets for {day} at {place}',
			body: `Hi {first name}. Thanks for taking {day} at {place}.\nDo you have petition sheets for it? Tell us here, it is three taps: {sheets link}\n${sign}`
		},
		booked: {
			subject: "You're booked: {place}, {date}",
			body: `Hi {first name}. You're booked. Thank you.\n\n{shift}\n\nBefore your shift:\n${before}\n\nYour shifts, any time: {your link}\n\nYou'll get a reminder the day before.\n\n${sign}`
		},
		'booked-scheduled': {
			subject: "You're booked: {place}, {date}",
			body: `Hi {first name}. You're booked. Thank you.\n\n{shift}\n\nYour petition sheets are scheduled for handoff before your shift.\n{sheets line}\n\nBefore your shift, once you have your sheets:\n${before}\n\nYour shifts, any time: {your link}\n\nYou'll get a reminder the day before.\n\n${sign}`
		},
		reminder: {
			subject: 'See you tomorrow at {place}',
			body: `Hi {first name}. See you tomorrow.\n\n{shift}\n\n{sheets line}\n\n{with line}\n\nPlans changed? Tap here: {your link}\n\nBringing a friend? Just bring them. No need to sign them up.\n\n${sign}`
		},
		report: {
			subject: 'Signed sheets pickup and quick report: {place}, {date}',
			body:
				'Hi {first name},\n\nThank you for petitioning at {place} on {date}.\n\n' +
				'Please take a minute to schedule pickup of your signed sheets and send a short shift report here:\n{report link}\n\n' +
				"We'll ask whether you made it to your shift, about how many signatures you collected, and how we should get your signed sheets back.\n\n" +
				sign
		},
		changed: {
			subject: 'Your shift changed: {place}, {date}',
			body: `Hi {first name}. Your shift changed.\n\nYou were down for {old shift}.\n{new shift}\n\nYour shifts, any time: {your link}\n\nQuestions? Reply to this email.\n\n${sign}`
		},
		link: {
			subject: 'Your shifts, in one place',
			body:
				`Hi {first name}. This is your scheduling link for volunteering with ${group}. It opens your Volunteer Scheduling Page. You can see your shifts, say if you can make it, and pick open spots:\n\n{your link}\n\n` +
				`Keep this link to yourself. No password needed.\n\n${sign}`
		},
		'generic-link': {
			subject: `Sign up for a shift with ${group}`,
			body:
				`Hi there.\n\nUse this link to open your Volunteer Scheduling Page, see open shifts, and sign up for any that work for you.\n\nJust enter the phone number or email you signed up with. No password needed.\n\n${sign}`
		},
		week: { subject: 'Volunteer schedule, {week}', body: `{schedule}\n\nSent from Volunteer HQ for ${group}.` },
		// A starting draft: the workbook's script sends it, and Lea writes her pieces over the [bracketed] lines.
		welcome: {
			subject: `Welcome to ${group}`,
			body:
				`Hi {first name}. Welcome to ${group}, and thank you for the call.\n\n` +
				`This is your scheduling link. It opens your Volunteer Scheduling Page. You can pick shifts, see them, and say if you can make it:\n\n{your link}\n\n` +
				`Keep this link to yourself. No password needed.\n\n` +
				`[How to pick your shifts: add the instructions link here.]\n\n` +
				`[Sign the petition: add the link here, with a line to share on social media.]\n\n` +
				`[Who to contact at the campaign: add names, emails and phone numbers here.]\n\n` +
				`[A welcome note: add it here.]\n\n${sign}`
		}
	};
}
