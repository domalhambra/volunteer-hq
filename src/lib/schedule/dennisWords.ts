/**
 * The lines only Dennis can supply: the "Before your shift" list in the You're
 * booked email and the campaign contact line in the reminder. Each is held out
 * of the email until Dennis approves it, or while a [bracketed] placeholder is left.
 */
export type Line = { text: string; held: boolean };

export const DEFAULT_BEFORE_SHIFT = [
	'Your petition sheets, printed on 8½ × 14 paper. Printed, not photocopied.',
	'A black pen.',
	'Two clipboards, with the campaign QR code on the back.',
	'Palm cards and stickers to hand out.',
	"How to collect signatures: [Dennis's instructions]",
	'The circulator affidavit: [how to fill it in, from Dennis]',
	'Not registered to vote in DC? [DC Board of Elections online registration link]'
].join('\n');

export const DEFAULT_DAY_CONTACT = '[campaign contact name and number]';

const isHeld = (text: string, ready: boolean) => !ready || /\[[^\]]*\]/.test(text);

/** The list, one line per item: blanks dropped, each trimmed. */
export function beforeShiftLines(words: string | null, ready: boolean): Line[] {
	return (words ?? DEFAULT_BEFORE_SHIFT)
		.split(/\r?\n/)
		.map((t) => t.trim())
		.filter(Boolean)
		.map((text) => ({ text, held: isHeld(text, ready) }));
}

/** "Questions on the day: ...", or null when there are no words. */
export function dayContactLine(words: string | null, ready: boolean): Line | null {
	const w = (words ?? '').trim();
	if (!w) return null;
	const text = `Questions on the day: ${w}`;
	return { text, held: isHeld(text, ready) };
}

export type DennisWords = { before: Line[]; contact: Line | null };

export function dennisWords(org: {
	before_shift_words: string | null;
	before_shift_ready: boolean;
	day_contact_words: string | null;
	day_contact_ready: boolean;
}): DennisWords {
	return {
		before: beforeShiftLines(org.before_shift_words, org.before_shift_ready),
		contact: dayContactLine(org.day_contact_words, org.day_contact_ready)
	};
}

export const heldCount = (lines: Line[] | undefined): number => (lines ?? []).filter((l) => l.held).length;
