import type { Cookies } from '@sveltejs/kit';

/**
 * The drop-off note a volunteer types on the booking's Sheets step (N7): a gate code, an apartment
 * number, a different address. Typed personal details never go in the address (live test, 2026-12-11),
 * so the Sheets step posts the note and it rides from there to Check and book in a short-lived cookie
 * scoped to the volunteer's Volunteer Scheduling Page and tied to the picked shift. Book posts it back in the form body
 * and forgets it. Never log its value.
 */

const KEY = 'vhq_dropoff';
/** Long enough to sit on Check and book a while; Book or a pickup answer clears it sooner. */
const MAX_AGE = 6 * 3_600;
export const MAX_NOTE = 500;

const options = (token: string) => ({ path: `/v/${token}`, httpOnly: true, sameSite: 'lax' as const, secure: true });

/** The note as typed: trimmed, cut to 500 characters, null when blank. */
export function cleanNote(raw: FormDataEntryValue | null): string | null {
	return typeof raw === 'string' ? raw.trim().slice(0, MAX_NOTE) || null : null;
}

/** Keeps the note for this link and shift, or clears any kept note when there is none. */
export function keepDropOffNote(cookies: Cookies, token: string, shift: string | null, note: string | null) {
	if (!shift || !note) return forgetDropOffNote(cookies, token);
	cookies.set(KEY, JSON.stringify({ shift, note }), { ...options(token), maxAge: MAX_AGE });
}

/** The note kept for this shift, or null (none kept, or kept for another shift). */
export function keptDropOffNote(cookies: Cookies, shift: string | null): string | null {
	const raw = cookies.get(KEY);
	if (!raw || !shift) return null;
	try {
		const kept = JSON.parse(raw) as { shift?: unknown; note?: unknown };
		return kept.shift === shift && typeof kept.note === 'string' ? kept.note.slice(0, MAX_NOTE) || null : null;
	} catch {
		return null;
	}
}

export function forgetDropOffNote(cookies: Cookies, token: string) {
	cookies.delete(KEY, options(token));
}
