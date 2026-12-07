/**
 * Which bookings and people a read sees for the first time, so the app can
 * stamp `booking.booked_seen_at` and `person.first_seen_at`. A stamp is what
 * puts a You're booked or a Onboarding form email on the Messages tab, so a table
 * that was empty before the read (a first read, or a reconnect) stamps nothing:
 * otherwise every booking and person already there would be offered an email.
 */

/** The booking states that count as booked for You're booked. */
export const BOOKED = ['booked', 'confirmed'] as const;

const isBooked = (state: string | undefined) => state !== undefined && (BOOKED as readonly string[]).includes(state);

/**
 * The keys booked or confirmed now that were absent, or not booked, before.
 * `before` maps each key to its state before the read; null means the table was empty.
 */
export function newlyBooked(before: Map<string, string> | null, after: { key: string; state: string }[]): string[] {
	if (before === null) return [];
	return after.filter((b) => isBooked(b.state) && !isBooked(before.get(b.key))).map((b) => b.key);
}

/** The keys absent before. `before` null means the table was empty. */
export function newlyAdded(before: Set<string> | null, after: string[]): string[] {
	if (before === null) return [];
	return after.filter((key) => !before.has(key));
}
