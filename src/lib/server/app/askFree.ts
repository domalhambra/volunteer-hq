import { and, eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { HOLDS_SPOT } from '../db/schema';
import { forOrg } from '../db/scope';
import { addDays } from '../../schedule/dates';

export type FreeWho = 'noshift' | 'recent' | 'all';

/** Who to ask about next week, and their addresses. People with no email are counted apart. */
export async function freeAskList(db: Db, orgId: string, today: string, monday: string, who: FreeWho) {
	const scoped = forOrg(db, orgId);
	const [people, bookings, shifts] = await Promise.all([
		scoped.select(schema.person, eq(schema.person.archived, false)),
		scoped.select(schema.booking),
		scoped.select(schema.shift)
	]);
	const dateOf = new Map(shifts.map((s) => [s.source_key, s.date]));
	const since = addDays(today, -30);
	const sunday = addDays(monday, 6);
	const recent = new Set(
		bookings.filter((b) => (dateOf.get(b.shift_key) ?? '') >= since).map((b) => b.person_key)
	);
	const placedNext = new Set(
		bookings
			.filter((b) => HOLDS_SPOT.includes(b.state))
			.filter((b) => {
				const d = dateOf.get(b.shift_key) ?? '';
				return d >= monday && d <= sunday;
			})
			.map((b) => b.person_key)
	);
	const chosen = people.filter((p) => {
		if (who === 'all') return true;
		const active = recent.has(p.source_key) || p.is_new;
		return who === 'recent' ? active : active && !placedNext.has(p.source_key);
	});
	return {
		withEmail: chosen.filter((p) => p.email).map((p) => ({ key: p.source_key, email: p.email!, name: p.name })),
		noEmail: chosen.filter((p) => !p.email).map((p) => ({ key: p.source_key, name: p.name ?? 'No name', phone: p.phone }))
	};
}

/** After the move, "Yes, I sent it" writes the date asked on each person's week. */
export async function recordAsked(db: Db, orgId: string, monday: string, today: string, keys: string[]) {
	const scoped = forOrg(db, orgId);
	for (const key of keys) {
		const [row] = await scoped.select(
			schema.availability,
			and(eq(schema.availability.person_key, key), eq(schema.availability.week_of, monday))
		);
		if (row) await scoped.update(schema.availability, { asked_on: today }, eq(schema.availability.id, row.id));
		else
			await scoped.insert(schema.availability, {
				source_key: `app:availability:${key}:${monday}`,
				source_row: 0,
				person_key: key,
				week_of: monday,
				asked_on: today
			});
	}
}
