import type { Cookies } from '@sveltejs/kit';

/**
 * The drop-off note a volunteer types on the booking's Sheets step (N7): a gate code, a unit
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

/** The note or address as typed: trimmed, cut to 500 characters, null when blank. */
export function cleanNote(raw: FormDataEntryValue | null): string | null {
	return typeof raw === 'string' ? raw.trim().slice(0, MAX_NOTE) || null : null;
}

export type DropOffDetails = {
	deliverTo?: string | null;
	note: string | null;
};

/** Keeps the drop-off details for this link and shift, or clears them when there are none. */
export function keepDropOffNote(cookies: Cookies, token: string, shift: string | null, details: DropOffDetails | string | null) {
	const d: DropOffDetails | null = typeof details === 'string' ? { note: details } : details;
	if (!shift || !d || (d.deliverTo === undefined && !d.note) || (d.deliverTo === null && !d.note && !('deliverTo' in d))) {
		return forgetDropOffNote(cookies, token);
	}
	if (d.deliverTo === undefined && !d.note) return forgetDropOffNote(cookies, token);
	const payload: { shift: string; deliverTo?: string | null; note: string | null } = { shift, note: d.note };
	if ('deliverTo' in d && d.deliverTo !== undefined) payload.deliverTo = d.deliverTo;
	cookies.set(KEY, JSON.stringify(payload), { ...options(token), maxAge: MAX_AGE });
}

/** The kept drop-off details for this shift, or null (none kept, or kept for another shift). */
export function keptDropOff(cookies: Cookies, shift: string | null): { hasDeliverTo: boolean; deliverTo: string | null; note: string | null } | null {
	const raw = cookies.get(KEY);
	if (!raw || !shift) return null;
	try {
		const kept = JSON.parse(raw) as { shift?: unknown; deliverTo?: unknown; note?: unknown };
		if (kept.shift !== shift) return null;
		const hasDeliverTo = 'deliverTo' in kept;
		const deliverTo = typeof kept.deliverTo === 'string' ? kept.deliverTo.slice(0, MAX_NOTE) || null : null;
		const note = typeof kept.note === 'string' ? kept.note.slice(0, MAX_NOTE) || null : null;
		if (!hasDeliverTo && !note) return null;
		return { hasDeliverTo, deliverTo, note };
	} catch {
		return null;
	}
}

/** The note kept for this shift, or null (none kept, or kept for another shift). */
export function keptDropOffNote(cookies: Cookies, shift: string | null): string | null {
	return keptDropOff(cookies, shift)?.note ?? null;
}

export function forgetDropOffNote(cookies: Cookies, token: string) {
	cookies.delete(KEY, options(token));
}
