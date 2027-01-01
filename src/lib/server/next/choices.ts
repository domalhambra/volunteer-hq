import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { todayIn } from '../../schedule/dates';
import type { Choices } from '../../next/saves';
import { now } from './clock';

/** The runners, team and drop spots a form can offer. */
export async function choices(db: Db, org: typeof schema.org.$inferSelect): Promise<Choices> {
	const scoped = forOrg(db, org.id);
	const [people, team] = await Promise.all([
		scoped.select(schema.person, eq(schema.person.can_run_sheets, true)),
		scoped.select(schema.member, eq(schema.member.role, 'organizer'))
	]);
	return {
		runners: people
			.filter((p) => !p.archived && p.name)
			.map((p) => ({ key: p.source_key, name: p.name! }))
			.sort((a, b) => a.name.localeCompare(b.name)),
		team: team.map((m) => ({ email: m.email, name: m.name ?? m.email })),
		spots: (org.drop_spots ?? []).map((s) => s.name),
		today: todayIn(org.time_zone, now())
	};
}
