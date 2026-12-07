import type { Message } from './messages';

export type StepSlug = 'before' | 'confirm' | 'remind' | 'after';

/** The four steps of Messages by step, in the order a volunteer meets them. */
export const STEPS: readonly { slug: StepSlug; name: string; emails: string }[] = [
	{ slug: 'before', name: 'Before Booking: Setup Form and Sheets', emails: 'setup forms and sheets questions' },
	{ slug: 'confirm', name: 'Confirmation: After Booking', emails: 'confirmations' },
	{ slug: 'remind', name: 'Reminder: The Day Before', emails: 'reminders' },
	{ slug: 'after', name: 'After-Shift: How Did It Go?', emails: 'after-shift emails' }
];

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
