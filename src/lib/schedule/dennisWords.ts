/**
 * The lines only Dennis can supply: the "Before your shift" list in the You're
 * booked email and the campaign contact line in the day-before reminder. The
 * Email templates tab holds the words and is the only list: `DEFAULT_BEFORE_SHIFT`
 * is its default (the booked template in `templates.ts`). Neither the Booked
 * screen nor the calendar file shows the list. A line is held out of the email
 * while a [bracketed] placeholder is left in it.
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

const isHeld = (text: string) => /\[[^\]]*\]/.test(text);

/** The list, one line per item: blanks dropped, each trimmed. */
export function beforeShiftLines(words: string | null): Line[] {
	return (words ?? DEFAULT_BEFORE_SHIFT)
		.split(/\r?\n/)
		.map((t) => t.trim())
		.filter(Boolean)
		.map((text) => ({ text, held: isHeld(text) }));
}

/** "Questions on the day: ...", or null when there are no words. */
export function dayContactLine(words: string | null): Line | null {
	const w = (words ?? '').trim();
	if (!w) return null;
	const text = `Questions on the day: ${w}`;
	return { text, held: isHeld(text) };
}

export type DennisWords = { before: Line[]; contact: Line | null };

/** The default list, and no contact line: the app's own words, with nothing set per group. */
export function dennisWords(): DennisWords {
	return { before: beforeShiftLines(null), contact: dayContactLine(null) };
}

export const heldCount = (lines: Line[] | undefined): number => (lines ?? []).filter((l) => l.held).length;
