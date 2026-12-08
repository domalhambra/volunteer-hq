/**
 * Stable keys for the rows the reader places. A key is built from what the row
 * says, so the same workbook gives the same keys on every read.
 */

/** Trimmed, lowercased, inner runs of spaces made one. */
export const norm = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ');

/** `email:<lowercased email>`, else `phone:<digits>`, else `name:<norm(name)>`. */
export function personKey(p: {
	email?: string | null;
	phone?: string | null;
	name?: string | null;
}) {
	const email = p.email?.trim().toLowerCase();
	if (email) return `email:${email}`;
	const digits = p.phone?.replace(/\D/g, '');
	if (digits) return `phone:${digits}`;
	return `name:${norm(p.name ?? '')}`;
}

export const placeKey = (name: string) => `place:${norm(name)}`;

export const eventKey = (date: string, name: string) => `event:${date}:${norm(name)}`;

export const shiftKey = (placeOrEventKey: string, date: string, start: string, end: string) =>
	`shift:${placeOrEventKey}:${date}:${start}-${end}`;

export const bookingKey = (personKey: string, shiftKey: string) =>
	`booking:${personKey}|${shiftKey}`;

/**
 * Hands out keys unique within one table. The first row keeps its key; a later
 * row that would collide gets `#2`, then `#3`, appended.
 */
export function keyring() {
	const used = new Set<string>();
	return (key: string) => {
		let unique = key;
		for (let n = 2; used.has(unique); n++) unique = `${key}#${n}`;
		used.add(unique);
		return unique;
	};
}

/** A booking's key when its Shifts row has an ID: the row, not what it says, so editing the row keeps the booking. */
export const rowKey = (id: string) => `row:${id}`;

/**
 * The key a volunteer's page should use now. A page opened before the app stamped
 * the Shifts row's ID carries the old `booking:<person>|<shift>` key; the read
 * since moved the booking to `row:<ID>` (second fifteen-volunteer run,
 * 2026-12-08). An unknown `booking:` key of this person's follows to their one
 * live booking on the same shift. Anything else comes back as it was, so a
 * caller's own check still refuses it.
 */
export function followBookingKey(key: string, personKey: string, mine: { key: string; shiftKey: string; live: boolean }[]): string {
	if (mine.some((m) => m.key === key)) return key;
	const before = bookingKey(personKey, '');
	if (!key.startsWith(before)) return key;
	const same = mine.filter((m) => m.live && m.shiftKey === key.slice(before.length));
	return same.length === 1 ? same[0].key : key;
}
