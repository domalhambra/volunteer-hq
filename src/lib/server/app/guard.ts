import { error, type Cookies, type RequestEvent } from '@sveltejs/kit';
import { requireMember } from '../auth/google';
import { appEdits, canChange } from './mode';

type Ev = Pick<RequestEvent, 'locals'>;

/** Any signed-in member. */
export const member = (event: Ev) => requireMember(event);

/** An organizer. A viewer gets 403. */
export const organizer = (event: Ev) => requireMember(event, 'organizer');

/**
 * An organizer of a group that has moved over. In mirror and synced modes the
 * workbook is where people, places and runs are changed, so every change answers 403.
 */
export function changer(event: Ev) {
	const found = requireMember(event, 'organizer');
	if (!appEdits(found.org.mode)) error(403, 'Change this in the workbook.');
	return found;
}

/**
 * An organizer of a synced or moved group, for answering a booking (Coming,
 * Can't make it, Said yes, Said no) and logging a call. A synced group's answers
 * go into its workbook; mirror has no changes: 403. Moves and +1 stay on `changer`.
 */
export function answerer(event: Ev) {
	const found = requireMember(event, 'organizer');
	if (!canChange(found.org.mode)) error(403, 'Change this in the workbook.');
	return found;
}

/** The note shown once on the next page: what was saved, and the history line to undo. */
/** A buddy offer after booking (Requested buddy): the line, and Book <first> too or Move <first> here. */
export type BuddyOffer = { words: string; book?: { label: string; person: string; shift: string; back: string }; move?: { label: string; href: string } };
export type Flash = { words: string; undo?: string; next?: { n: number; name: string; words: string; href: string }; buddy?: BuddyOffer };

const FLASH = 'vhq_flash';

export function flash(cookies: Cookies, words: string, undo?: string, next?: Flash['next'] | null, buddy?: BuddyOffer | null) {
	cookies.set(FLASH, JSON.stringify({ words, undo, ...(next ? { next } : {}), ...(buddy ? { buddy } : {}) } satisfies Flash), {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: true,
		maxAge: 60
	});
}

export function takeFlash(cookies: Cookies): Flash | null {
	const raw = cookies.get(FLASH);
	if (!raw) return null;
	cookies.delete(FLASH, { path: '/' });
	try {
		const parsed = JSON.parse(raw) as Flash;
		return typeof parsed.words === 'string' ? parsed : null;
	} catch {
		return null;
	}
}

/** The workbook's address, for "Change this in the workbook". */
export const workbookLink = (id: string | null) =>
	id ? `https://docs.google.com/spreadsheets/d/${encodeURIComponent(id)}/edit` : null;

/**
 * An organizer of a synced or moved group, for a person's scheduling link. The link
 * lives only in the app (never in the workbook), and in a synced group it is how
 * a volunteer books (D13). A mirror group has no volunteer pages: 403.
 */
export function linker(event: Ev) {
	const found = requireMember(event, 'organizer');
	if (!canChange(found.org.mode)) error(403, 'Volunteer links start when changes go into the workbook.');
	return found;
}
