import type { Message } from './messages';

export type StepSlug = 'before' | 'confirm' | 'remind' | 'after';

/** The four steps of Messages by step, in the order a volunteer meets them. */
export const STEPS: readonly { slug: StepSlug; name: string; emails: string }[] = [
	{ slug: 'before', name: 'Before Booking: Send Onboarding Form, Ask About Sheets', emails: 'onboarding forms and sheets questions' },
	{ slug: 'confirm', name: 'Confirmation: After Booking', emails: 'confirmations' },
	{ slug: 'remind', name: 'Reminder: The Day Before', emails: 'reminders' },
	{ slug: 'after', name: 'After-Shift: How Did It Go?', emails: 'after-shift emails' }
];

/** What each kind of email is called on Messages: "Reminder", "You're booked". */
export const KIND_WORDS: Record<string, string> = {
	reminder: 'Reminder',
	booked: "You're booked",
	changed: 'Shift changed',
	report: 'How did it go',
	sheets: 'Ask about sheets',
	setup: 'Onboarding form'
};

/** The step a message belongs to, or null for a kind that is in no step. */
export function stepOf(kind: Message['kind']): StepSlug | null {
	switch (kind) {
		case 'setup':
		case 'sheets':
			return 'before';
		case 'booked':
		case 'changed':
			return 'confirm';
		case 'reminder':
			return 'remind';
		case 'report':
			return 'after';
		default:
			return null;
	}
}

export const isStep = (s: string): s is StepSlug => STEPS.some((step) => step.slug === s);

/** "Rowan and Finley", "Rowan, Finley and Sky": the people one email together goes to. */
export function togetherNames(names: string[]): string {
	if (names.length <= 1) return names.join('');
	return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** The step a sent or dismissed `about` belongs to, from its prefix; the per-place reminder is a reminder. */
export function stepOfAbout(about: string): StepSlug | null {
	const prefix = about.split(':')[0];
	if (prefix === 'reminder-place') return 'remind';
	return stepOf(prefix as Message['kind']);
}
