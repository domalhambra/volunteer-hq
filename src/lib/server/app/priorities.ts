import { eq, gte } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { buildPrioritySource, type PrioritySource } from '../../schedule/priorities';

/** Builds a `PrioritySource` from already-loaded mirrored tables. */
export function prioritySourceFrom(
	today: string,
	stars: readonly { place: string; date: string }[],
	places: readonly { name: string; priority: boolean }[],
	events: readonly { event: string | null; priority: boolean }[]
): PrioritySource {
	const flagged = [
		...places.filter((p) => p.priority).map((p) => p.name),
		...events.filter((e) => e.priority && e.event).map((e) => e.event!)
	];
	return buildPrioritySource(today, stars, flagged);
}

/** Loads a group's active priority stars (>= `today`) and Places/Events flagged Priority. */
export async function loadPrioritySource(db: Db, orgId: string, today: string): Promise<PrioritySource> {
	const scoped = forOrg(db, orgId);
	const [stars, places, events] = await Promise.all([
		scoped.select(schema.priority_star, gte(schema.priority_star.date, today)),
		scoped.select(schema.place, eq(schema.place.priority, true)),
		scoped.select(schema.event, eq(schema.event.priority, true))
	]);
	return prioritySourceFrom(today, stars, places, events);
}
