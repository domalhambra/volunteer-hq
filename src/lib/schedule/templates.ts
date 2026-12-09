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
	| 'volunteer' | 'runner' | 'runs link' | 'schedule' | 'long date' | 'sheets';

export type TemplateKey =
	| 'setup' | 'sheets' | 'booked' | 'reminder' | 'reminder-confirmed' | 'reminder-place' | 'report'
	| 'changed' | 'ask' | 'link' | 'runner' | 'week' | 'welcome';

export const FILL_INS: FillIn[] = [
	'first name', 'shift', 'place', 'date', 'day', 'time', 'start time', 'when',
	'your link', 'yes or no link', 'form link', 'sheets link', 'report link',
	'sheets line', 'with line', 'old shift', 'new shift', 'week',
	'volunteer', 'runner', 'runs link', 'schedule', 'long date', 'sheets'
];

/** Several lines, so not for a subject. */
export const MANY_LINE: FillIn[] = ['shift', 'new shift', 'schedule'];

/** A link the volunteer taps; with no value the email is written in the app's own words. */
export const LINK_FILL_INS: FillIn[] = ['your link', 'yes or no link', 'form link', 'sheets link', 'report link', 'runs link'];

/** `optional`: the workbook may leave the email out (the pipeline restructure deleted its rows); the app's own words are used, and no problem is listed. */
type Email = { name: string; may: FillIn[]; must: FillIn[]; bcc: boolean; optional?: true };

export const EMAILS: Record<TemplateKey, Email> = {
	setup: { name: 'Onboarding form', may: ['first name', 'form link'], must: ['form link'], bcc: false },
	sheets: { name: 'Sheets question', may: ['first name', 'day', 'place', 'date', 'sheets link'], must: ['sheets link'], bcc: false, optional: true },
	booked: { name: "You're booked", may: ['first name', 'shift', 'place', 'date', 'time', 'your link'], must: [], bcc: false },
	reminder: {
		name: 'Reminder, not confirmed yet',
		may: ['first name', 'shift', 'place', 'start time', 'time', 'sheets line', 'with line', 'yes or no link'],
		must: ['yes or no link'], bcc: false
	},
	'reminder-confirmed': {
		name: 'Reminder, already confirmed',
		may: ['first name', 'shift', 'place', 'time', 'sheets line', 'with line', 'your link'], must: [], bcc: false
	},
	'reminder-place': { name: 'Reminder to everyone at one place', may: ['shift', 'place', 'time'], must: [], bcc: true },
	report: { name: 'How did it go?', may: ['first name', 'place', 'when', 'report link'], must: ['report link'], bcc: false },
	changed: {
		name: 'Shift changed',
		may: ['first name', 'place', 'date', 'old shift', 'new shift', 'your link'], must: ['new shift'], bcc: false
	},
	ask: { name: 'A spot opened up', may: ['first name', 'place', 'date', 'long date', 'time', 'yes or no link'], must: ['yes or no link'], bcc: false },
	// "Who is free next week" was dropped by the pipeline restructure (2026-12-08): usual days live on the Volunteer Scheduling Page.
	link: { name: 'Your scheduling link', may: ['first name', 'your link'], must: ['your link'], bcc: false },
	runner: { name: 'Runner: take sheets to someone', may: ['runner', 'volunteer', 'date', 'long date', 'sheets', 'place', 'runs link'], must: ['runs link'], bcc: false },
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
const BRACKETED = /\[[^\]]*\]/;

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

	const held = t.body.split('\n').filter((l) => BRACKETED.test(l)).length;
	if (held) return { tone: 'amber', kind: 'held', held };
	return { tone: 'green', kind: 'ok' };
}

const hasValue = (v: string | null | undefined): v is string => v != null && v !== '';

/**
 * The email with its fill-ins put in, one pass, so a value is never read again.
 * A line whose fill-in has no value goes out whole; a [bracketed] line is held.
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
		const held = BRACKETED.test(raw);
		if (!held && names(raw).some((n) => !hasValue(value(n)))) continue;
		for (const text of fill(raw).split('\n')) parts.push({ text, held });
	}
	const subject = fill(t.subject).replace(/\s+/g, ' ').trim();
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
		reminder: {
			subject: 'Tomorrow at {start time}: {place}. Can you still make it?',
			body:
				"Hi {first name}. You're signed up for tomorrow.\n\n{shift}\n\n{sheets line}\n\n{with line}\n\nCan you still make it?\nTap here to say yes or no: {yes or no link}\n" +
				`Either answer helps. If you cannot come, saying so now gives someone else time to take the spot.\n\nBringing a friend? Just bring them. No need to sign them up.\n\n${sign}`
		},
		'reminder-confirmed': {
			subject: 'See you tomorrow at {place}',
			body: `Hi {first name}. See you tomorrow.\n\n{shift}\n\n{sheets line}\n\n{with line}\n\nPlans changed? Tap here: {your link}\n\nBringing a friend? Just bring them. No need to sign them up.\n\n${sign}`
		},
		'reminder-place': {
			subject: 'Tomorrow: {place}, {time}',
			body: `Hi all. You're signed up for tomorrow.\n\n{shift}\n\nCan you still make it? Reply to this email to say yes or no.\n\nBringing a friend? Just bring them.\n\n${sign}`
		},
		report: {
			subject: 'How did it go at {place}?',
			body:
				'Hi {first name}. Thank you for going to {place} {when}.\n\nHow did it go? The link opens a short 3-question check-in: {report link}\n\n' +
				`We'll ask about how many signatures you got and how the signed sheets get back to us.\n\n${sign}`
		},
		changed: {
			subject: 'Your shift changed: {place}, {date}',
			body: `Hi {first name}. Your shift changed.\n\nYou were down for {old shift}.\n{new shift}\n\nYour shifts, any time: {your link}\n\nQuestions? Reply to this email.\n\n${sign}`
		},
		ask: {
			subject: 'Can you take a spot at {place}?',
			body: `Hi {first name}. A spot opened up at {place}, {long date}, {time}. Could you take it? Yes or no, tap here: {yes or no link}\n\n${sign}`
		},
		link: {
			subject: 'Your shifts, in one place',
			body:
				`Hi {first name}. This is your scheduling link for volunteering with ${group}. It opens your Volunteer Scheduling Page. You can see your shifts, say if you can make it, and pick open spots:\n\n{your link}\n\n` +
				`Keep this link to yourself. No password needed.\n\n${sign}`
		},
		runner: {
			subject: 'Petition sheets to {volunteer}, {date}',
			body: `Hi {runner}. Could you drop off {sheets} petition sheets with {volunteer} on {long date}?\n\n{place}\n\nYour runs are on your Volunteer Scheduling Page, with Done for when it is done: {runs link}\n\n${sign}`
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
