/**
 * Who a volunteer calls, texts or emails (C5 and B2, Dennis, 2026-12-12).
 * Groups read their own contact from Settings (question 5); this constant is
 * the fallback when Settings has none. Pure.
 */
export type Contact = {
	name: string;
	/** Name shown in the footer when set (Dennis, 2026-12-13 call). */
	fullName?: string | null;
	/** Title shown beside fullName in the footer (Dennis, 2026-12-13 call). */
	title?: string | null;
	email: string | null;
	phone: string | null;
	/** For `tel:` and `sms:` links. */
	dial: string | null;
};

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
} as const satisfies Contact;

/**
 * The campaign's website, only for a group whose contact has an address there:
 * no other group's volunteers see this campaign's name.
 */
export function campaignSite(contact: Contact): string | null {
	const domain = CONTACT.email.split('@')[1];
	return contact.email?.trim().toLowerCase().endsWith(`@${domain.toLowerCase()}`) ? `https://${domain}` : null;
}

function dialOf(phone: string): string | null {
	const digits = phone.replace(/\D/g, '');
	if (!digits) return null;
	// A country code only for a number that is plainly a US one; any other length is dialled as typed.
	return `${digits.length === 10 ? '+1' : digits.length === 11 && digits.startsWith('1') ? '+' : ''}${digits}`;
}

function sameName(a: string, b: string): boolean {
	return a.trim().replace(/\s+/g, ' ').toLowerCase() === b.trim().replace(/\s+/g, ' ').toLowerCase();
}

/** The group's Settings contact, falling back to `CONTACT` only when Settings has none. */
export function groupContact(
	org: { contact_name?: string | null; contact_phone?: string | null; contact_email?: string | null } | null | undefined
): Contact {
	const name = (org?.contact_name ?? '').trim();
	const rawPhone = (org?.contact_phone ?? '').trim();
	const email = (org?.contact_email ?? '').trim();
	if (!name && !rawPhone && !email) return CONTACT;
	const dial = rawPhone ? dialOf(rawPhone) : null;
	const matchesDefault = name !== '' && (sameName(name, CONTACT.name) || sameName(name, CONTACT.fullName));
	return {
		name: name || 'your organizer',
		fullName: matchesDefault ? CONTACT.fullName : name || null,
		title: matchesDefault ? CONTACT.title : null,
		email: email || null,
		phone: dial ? rawPhone : null,
		dial
	};
}

/** "Call or text Dennis at 202-905-1153" (or email/ask when no phone is set). */
export function callOrText(contact: Contact = CONTACT): string {
	if (contact.phone) return `Call or text ${contact.name} at ${contact.phone}`;
	if (contact.email) return `Email ${contact.name} at ${contact.email}`;
	return `Ask ${contact.name}`;
}

/** "Call or text Dennis" (or email/ask when no phone is set). */
export function reachAction(contact: Contact = CONTACT): string {
	if (contact.phone) return `Call or text ${contact.name}`;
	if (contact.email) return `Email ${contact.name}`;
	return `Ask ${contact.name}`;
}

/** "Call or text Dennis at 202-905-1153". */
export const CALL_OR_TEXT = callOrText(CONTACT);
