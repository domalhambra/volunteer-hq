/**
 * Who a volunteer calls, texts or emails (C5 and B2, Dennis, 2026-12-12). Dennis
 * confirmed the number may be public. One place for the words, so the footer,
 * the last-hour card and the refusals never disagree. Pure.
 */
export const CONTACT = {
	name: 'Dennis',
	/** Name and title in the footer (Dennis, 2026-12-13 call). */
	fullName: 'Dennis Jaffe',
	title: 'Volunteer Coordinator',
	email: 'Dennis@JainForDC.com',
	/** As a volunteer reads it. */
	phone: '202-905-1153',
	/** For `tel:` and `sms:` links. */
	dial: '+12029051153'
} as const;

/** "Call or text Dennis at 202-905-1153". */
export const CALL_OR_TEXT = `Call or text ${CONTACT.name} at ${CONTACT.phone}`;
