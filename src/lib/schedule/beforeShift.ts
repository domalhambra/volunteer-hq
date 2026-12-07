/**
 * Before your shift: the one list (spec 4.6). The Booked screen and the calendar
 * file read it here, so they use the same words. It is a draft: the four lines
 * only Dennis can write carry `dennis: true` and stay out of the live app until
 * he approves them (then flip the flag, or drop it).
 */
export const BEFORE_SHIFT: { text: string; dennis: boolean }[] = [
	{ text: 'Your petition sheets, printed on 8½ × 14 paper. Printed, not photocopied.', dennis: false },
	{ text: 'A black pen.', dennis: false },
	{ text: 'Two clipboards, with the campaign QR code on the back.', dennis: false },
	{ text: 'Palm cards and stickers to hand out.', dennis: false },
	{ text: "How to collect signatures: Dennis's instructions", dennis: true },
	{ text: 'The circulator affidavit: how to fill it in, from Dennis', dennis: true },
	{ text: 'Not registered to vote in DC? DC Board of Elections online registration link', dennis: true },
	{ text: 'Questions on the day: campaign contact name and number', dennis: true }
];

/** The lines the live app shows: only those Dennis does not still have to write. */
export const shownBefore = (): string[] => BEFORE_SHIFT.filter((l) => !l.dennis).map((l) => l.text);
