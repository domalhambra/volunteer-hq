import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { buildPrioritySource, type PrioritySource } from '../../schedule/priorities';

/** Builds a `PrioritySource` from already-loaded mirrored Places and Events. */
export function prioritySourceFrom(
	places: readonly { name: string; priority: boolean }[],
	events: readonly { event: string | null; priority: boolean }[]
): PrioritySource {
	const flagged = [
		...places.filter((p) => p.priority).map((p) => p.name),
		...events.filter((e) => e.priority && e.event).map((e) => e.event!)
	];
	return buildPrioritySource(flagged);
}

/** Loads a group's Places and Events flagged Priority (◆). */
export async function loadPrioritySource(db: Db, orgId: string): Promise<PrioritySource> {
	const scoped = forOrg(db, orgId);
	const [places, events] = await Promise.all([
		scoped.select(schema.place, eq(schema.place.priority, true)),
		scoped.select(schema.event, eq(schema.event.priority, true))
	]);
	return prioritySourceFrom(places, events);
}
