/**
 * The local preview: `VHQ_DEV=seeded npm run dev`, or `VHQ_DEV=crowd` for the
 * same group with 200 more made-up people (`tests/fixtures/crowd.ts`) and the
 * app's own records around them. Runs only under `vite dev`
 * (the hook checks `dev`, which is false in every build). It puts the made-up
 * workbook in an in-memory Postgres, with its dates moved 52 weeks later so the
 * made-up Thursday is 2026-12-03, and signs every request in as a made-up
 * organizer, or as a viewer with `?as=viewer`; `?dev-move` moves the group over.
 * `/v/preview-link-for-a-made-up-volunteer-000000` is a made-up volunteer's own page, once the group has moved over;
 * `...-000001` is another's, with a follow-up waiting; `...-000002` is a made-up runner's, with Sheet runs (spec 7).
 * No real data is involved.
 */
import { PGlite } from '@electric-sql/pglite';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { eq } from 'drizzle-orm';
import { makeWorkbook } from '../../../tests/fixtures/workbook';
import { withCrowd } from '../../../tests/fixtures/crowd';
import { seedCrowdRecords } from './devCrowd';
import { readWorkbook } from '../workbook/read';
import { setDb, type Db } from './db/client';
import * as schema from './db/schema';
import { applyRead } from './mirror/store';
import { moveOver } from './app/settings';
import { addDays, todayIn } from '../schedule/dates';

let ready: Promise<{ db: Db; orgId: string }> | undefined;

async function seed() {
	const db = drizzle(new PGlite(), { schema }) as unknown as Db;
	await migrate(db as never, { migrationsFolder: 'drizzle' });
	const [group] = await db
		.insert(schema.org)
		.values({ name: 'Made-up Group', time_zone: 'America/New_York', workbook_id: 'made-up', petition_on: true, slug: 'made-up' })
		.returning();
	const crowd = process.env.VHQ_DEV === 'crowd';
	const result = readWorkbook(crowd ? withCrowd(makeWorkbook()) : makeWorkbook());
	if (!result.ok) throw new Error('the made-up workbook did not read');
	await applyRead(db, group.id, result, new Date('2025-12-01T12:00:00Z'));
	for (const [table, column] of [
		['shift', 'date'],
		['event', 'date'],
		['availability', 'week_of'],
		['priority', 'week_of'],
		['handoff', 'date'],
		['person', 'last_contact'],
		['sheet_request', 'date_asked'],
		['sheet_request', 'next_pickup']
	]) {
		await db.execute(sql.raw(`update "${table}" set "${column}" = "${column}" + 364 where "${column}" is not null`));
	}
	await db.update(schema.org).set({ last_matched_at: new Date() }).where(eq(schema.org.id, group.id));
	for (const [email, role] of [
		['organizer@example.org', 'organizer'],
		['viewer@example.org', 'viewer']
	] as const) {
		await db.insert(schema.member).values({ org_id: group.id, email, role });
	}
	// A made-up volunteer's own link, to look at the open-spot picker: /v/preview-link-for-a-made-up-volunteer-000000 (needs ?dev-move once).
	await db.insert(schema.token).values({ org_id: group.id, token: 'preview-link-for-a-made-up-volunteer-000000', kind: 'person', person_key: 'email:avery@example.org', created_at: new Date() });
	// A second made-up volunteer, whose past shifts still wait for the after-shift follow-up (spec 6): /v/preview-link-for-a-made-up-volunteer-000001.
	await db.insert(schema.token).values({ org_id: group.id, token: 'preview-link-for-a-made-up-volunteer-000001', kind: 'person', person_key: 'email:casey@example.org', created_at: new Date() });
	await seedRunner(db, group.id);
	if (crowd) await seedCrowdRecords(db, group.id);
	setDb(db);
	return { db, orgId: group.id };
}

/**
 * A made-up runner for Sheet runs (spec 7): Blake Sample, marked Runner, with a
 * stock and signed sheets on the record and three runs the made-up organizer
 * gave, from tomorrow on: /v/preview-link-for-a-made-up-volunteer-000002 (needs ?dev-move once).
 */
async function seedRunner(db: Db, orgId: string) {
	const BLAKE = 'email:blake@example.org';
	const by = 'organizer@example.org';
	await db.update(schema.member).set({ name: 'Morgan Organizer' }).where(eq(schema.member.email, by));
	await db.update(schema.person).set({ can_run_sheets: true }).where(eq(schema.person.source_key, BLAKE));
	await db.insert(schema.token).values({ org_id: orgId, token: 'preview-link-for-a-made-up-volunteer-000002', kind: 'person', person_key: BLAKE, created_at: new Date() });
	const today = todayIn('America/New_York');
	await db.insert(schema.handoff).values([
		{ org_id: orgId, source_key: 'app:dev-stock', source_row: 0, person_key: BLAKE, date: today, what_happened: 'Blank sheets delivered', volunteer: 'Blake Sample', sheets: 30, runner_key: BLAKE },
		{ org_id: orgId, source_key: 'app:dev-signed', source_row: 0, person_key: 'email:devon@example.org', date: today, what_happened: 'Signed sheets with runner', volunteer: 'Devon Testwell', sheets: 3, runner_key: BLAKE }
	]);
	const run = (kind: 'delivery' | 'pickup', person: string, days: number, sheets: number | null, whenWhere: string | null = null) => ({
		org_id: orgId,
		kind,
		person_key: person,
		runner: 'Blake Sample',
		runner_key: BLAKE,
		date: addDays(today, days),
		sheets,
		assigned_by: by,
		when_where: whenWhere,
		when_where_by: whenWhere ? `volunteer:${BLAKE}` : null,
		when_where_at: whenWhere ? new Date() : null
	});
	await db.insert(schema.sheet_run).values([
		run('delivery', 'email:avery@example.org', 1, 5, "Tue 9 am, at Avery's door"),
		run('pickup', 'email:casey@example.org', 3, null),
		run('delivery', 'email:devon@example.org', 3, 4)
	]);
}

/** The signed-in member and group for a preview request. */
export async function devLocals(url: URL) {
	ready ??= seed();
	const { db, orgId } = await ready;
	// `?dev-move` moves the made-up group over, since the preview cannot read Google.
	if (url.searchParams.has('dev-move')) await moveOver(db, orgId);
	const role = url.searchParams.get('as') === 'viewer' ? 'viewer' : 'organizer';
	const [m] = await db.select().from(schema.member).where(eq(schema.member.role, role));
	const [o] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
	return { member: m, org: o, operator: null };
}
