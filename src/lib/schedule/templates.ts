/**
 * The Email templates tab's words: which emails there are, which fill-ins each
 * may and must use, the check, and the renderer. Pure; no logs of any text.
 */
import type { Line } from './dennisWords';
import { compose } from './messages';

export type FillIn =
	| 'first name' | 'shift' | 'place' | 'date' | 'day' | 'time' | 'start time' | 'when'
	| 'your link' | 'yes or no link' | 'form link' | 'sheets link' | 'report link'
	| 'sheets line' | 'with line' | 'old shift' | 'new shift' | 'week' | 'free link'
	| 'volunteer' | 'runner' | 'runs link' | 'schedule';

export type TemplateKey =
	| 'setup' | 'sheets' | 'booked' | 'reminder' | 'reminder-confirmed' | 'reminder-place' | 'report'
	| 'changed' | 'ask' | 'free' | 'link' | 'runner' | 'week';

export const FILL_INS: FillIn[] = [
	'first name', 'shift', 'place', 'date', 'day', 'time', 'start time', 'when',
	'your link', 'yes or no link', 'form link', 'sheets link', 'report link',
	'sheets line', 'with line', 'old shift', 'new shift', 'week', 'free link',
	'volunteer', 'runner', 'runs link', 'schedule'
];

/** Several lines, so not for a subject. */
export const MANY_LINE: FillIn[] = ['shift', 'new shift', 'schedule'];

/** A link the volunteer taps; with no value the email is written in the app's own words. */
export const LINK_FILL_INS: FillIn[] = ['your link', 'yes or no link', 'form link', 'sheets link', 'report link', 'free link', 'runs link'];

type Email = { name: string; may: FillIn[]; must: FillIn[]; bcc: boolean };

export const EMAILS: Record<TemplateKey, Email> = {
	setup: { name: 'Onboarding form', may: ['first name', 'form link'], must: ['form link'], bcc: false },
	sheets: { name: 'Sheets question', may: ['first name', 'day', 'place', 'date', 'sheets link'], must: ['sheets link'], bcc: false },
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
	ask: { name: 'A spot opened up', may: ['first name', 'place', 'date', 'time', 'yes or no link'], must: ['yes or no link'], bcc: false },
	free: { name: 'Who is free next week', may: ['week', 'free link'], must: ['free link'], bcc: true },
	link: { name: 'Their own page', may: ['first name', 'your link'], must: ['your link'], bcc: false },
	runner: { name: 'Runner: take sheets to someone', may: ['runner', 'volunteer', 'date', 'place', 'runs link'], must: ['runs link'], bcc: false },
	week: { name: 'The week, for staff', may: ['week', 'schedule'], must: ['schedule'], bcc: false }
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
	const used = [...names(t.subject), ...names(t.body)];
	if (used.some((n) => LINK_FILL_INS.includes(n as FillIn) && !hasValue(values[n as FillIn]))) return null;

	const fill = (text: string) =>
		text.replace(FILL, (_all, name: string) => values[norm(name) as FillIn] ?? '');

	const parts: Line[] = [];
	for (const raw of t.body.split('\n')) {
		const held = BRACKETED.test(raw);
		if (!held && names(raw).some((n) => !hasValue(values[n as FillIn]))) continue;
		for (const text of fill(raw).split('\n')) parts.push({ text, held });
	}
	const subject = fill(t.subject).replace(/\s+/g, ' ').trim();
	return { subject, ...compose(parts) };
}
