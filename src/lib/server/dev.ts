/**
 * The local preview: `VHQ_DEV=seeded npm run dev`, or `VHQ_DEV=crowd` for the
 * same group with 200 more made-up people (`tests/fixtures/crowd.ts`) and the
 * app's own records around them. Runs only under `vite dev`
 * (the hook checks `dev`, which is false in every build). It puts the made-up
 * workbook in an in-memory Postgres, with its dates moved 52 weeks later so the
 * made-up Thursday is 2026-12-03, and signs every request in as a made-up
 * organizer, or as a viewer with `?as=viewer`; `?dev-move` moves the group over.
 * The made-up links, each a Volunteer Scheduling Page once the group has moved over:
 * - `/v/preview-link-for-a-made-up-volunteer-000000`: Avery, a made-up volunteer (every mode).
 * - `/v/preview-link-for-a-made-up-volunteer-000001`: Casey, with a follow-up waiting (every mode).
 * - `/v/preview-link-for-a-made-up-volunteer-000002`: Blake, a made-up runner with Sheet runs, spec 7 (every mode).
 * - `/v/preview-link-for-a-made-up-volunteer-000003` and `...-000004`: Devon and Rowan (`parity` only).
 * - `/v/preview-link-for-a-made-up-runner-000000` and `/v/preview-link-for-a-made-up-late-dropoff-000000`:
 *   Corin, a runner, and Bryn, whose drop-off has not come (`crowd` only; `CASES` in `devCrowd.ts`).
 * Every token is unique across modes: a repeat fails the first request.
 * `VHQ_DEV=parity` is `seeded` plus the states a parity check needs (`seedParity`).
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
import { seedNewLook } from './devNewLook';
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
	if (process.env.VHQ_DEV === 'newlook') {
		const { orgId } = await seedNewLook(db);
		// A made-up contact, so the preview never falls back to the app's own.
		await db
			.update(schema.org)
			.set({ contact_name: 'Maya Ellison', contact_phone: '(303) 555-0100', contact_email: 'maya@example.org' })
			.where(eq(schema.org.id, orgId));
		// The workbook's own goal, as Home's Settings would give it: the same as the mockup's.
		await db.insert(schema.home_setting).values({
			org_id: orgId,
			source_key: 'home:settings',
			source_row: 2,
			goal: 2500,
			deadline: '2027-02-12',
			weekly_goal: 400,
			campaign_start: '2026-12-28',
			campaign_end: '2027-02-12',
			overdue_days: 7
		});
		setDb(db);
		return { db, orgId };
	}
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
	// A made-up volunteer's scheduling link, to look at the open-spot picker: /v/preview-link-for-a-made-up-volunteer-000000 (needs ?dev-move once).
	await db.insert(schema.token).values({ org_id: group.id, token: 'preview-link-for-a-made-up-volunteer-000000', kind: 'person', person_key: 'email:avery@example.org', created_at: new Date() });
	// A second made-up volunteer, whose past shifts still wait for the after-shift follow-up (spec 6): /v/preview-link-for-a-made-up-volunteer-000001.
	await db.insert(schema.token).values({ org_id: group.id, token: 'preview-link-for-a-made-up-volunteer-000001', kind: 'person', person_key: 'email:casey@example.org', created_at: new Date() });
	await seedRunner(db, group.id);
	if (crowd) await seedCrowdRecords(db, group.id);
	if (process.env.VHQ_DEV === 'parity') {
		await seedParity(db, group.id);
		await seedRound2(db, group.id);
	}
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

/**
 * The states the parity check of the calendar mockup needs (final review I4),
 * all made up: Avery (`...-000000`) has two shifts ahead with blank sheets in
 * hand, so Your shifts reads "Booked, sheets in hand" and offers I need more
 * sheets; Devon (`...-000003`) has a shift ahead with a drop-off still to
 * come, so it reads "We will contact you to make sure you have sheets."; Blake has had the run to
 * Devon for 3 days with no when and where (a stuck run); and Casey dropped a
 * shift ahead and still holds 6 blank sheets (a dropped shift with sheets).
 */
async function seedParity(db: Db, orgId: string) {
	const zone = 'America/New_York';
	const today = todayIn(zone);
	const AVERY = 'email:avery@example.org';
	const DEVON = 'email:devon@example.org';
	const CASEY = 'email:casey@example.org';
	const BLAKE = 'email:blake@example.org';
	const by = 'organizer@example.org';
	const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000);
	const shift = (key: string, days: number, start = '11:00', end = '14:00') => ({ org_id: orgId, source_key: key, source_row: 0, place_key: 'place:test plaza', date: addDays(today, days), start_time: start, end_time: end, spots: 3 });
	await db.insert(schema.shift).values([shift('app:dev-p-a1', 2), shift('app:dev-p-a2', 5, '09:00', '12:00'), shift('app:dev-p-d1', 3, '15:00', '17:00'), shift('app:dev-p-c1', 4)]);
	const booking = (key: string, person: string, shiftKey: string, state: 'booked' | 'cancelled' = 'booked') => ({ org_id: orgId, source_key: key, source_row: 0, person_key: person, shift_key: shiftKey, state, source: 'organizer' as const });
	await db.insert(schema.booking).values([
		booking('app:dev-pb-a1', AVERY, 'app:dev-p-a1'),
		booking('app:dev-pb-a2', AVERY, 'app:dev-p-a2'),
		booking('app:dev-pb-d1', DEVON, 'app:dev-p-d1'),
		booking('app:dev-pb-c1', CASEY, 'app:dev-p-c1', 'cancelled')
	]);
	const plan = (bookingKey: string, person: string, shiftKey: string, has: 'pickup' | 'dropoff', sheets: number) => ({
		org_id: orgId,
		booking_key: bookingKey,
		person_key: person,
		shift_key: shiftKey,
		has,
		sheets,
		answered_at: daysAgo(2),
		answered_by: `volunteer:${person}`
	});
	await db.insert(schema.sheet_plan).values([
		plan('app:dev-pb-a1', AVERY, 'app:dev-p-a1', 'pickup', 3),
		plan('app:dev-pb-a2', AVERY, 'app:dev-p-a2', 'pickup', 3),
		plan('app:dev-pb-d1', DEVON, 'app:dev-p-d1', 'dropoff', 4)
	]);
	await db.insert(schema.handoff).values([
		{ org_id: orgId, source_key: 'app:dev-p-avery', source_row: 0, person_key: AVERY, date: addDays(today, -1), what_happened: 'Blank sheets delivered', volunteer: 'Avery Example', sheets: 3 },
		{ org_id: orgId, source_key: 'app:dev-p-casey', source_row: 0, person_key: CASEY, date: addDays(today, -2), what_happened: 'Blank sheets delivered', volunteer: 'Casey Placeholder', sheets: 6 }
	]);
	await db.insert(schema.token).values({ org_id: orgId, token: 'preview-link-for-a-made-up-volunteer-000003', kind: 'person', person_key: DEVON, created_at: new Date() });
	// A second runner, and the organizer on People as a runner, so a card can be given to someone else or taken (spec 8.2).
	await db.insert(schema.person).values([
		{ org_id: orgId, source_key: 'email:rowan@example.org', source_row: 0, name: 'Rowan Example', email: 'rowan@example.org', home_quadrant: 'NE', can_run_sheets: true },
		{ org_id: orgId, source_key: 'email:organizer@example.org', source_row: 0, name: 'Morgan Organizer', email: by, home_quadrant: 'NW', can_run_sheets: true }
	]);
	// Blake was given the run to Devon 3 days ago and has set no when and where: the board's stuck run.
	const [toDevon] = (await db.select().from(schema.sheet_run).where(eq(schema.sheet_run.person_key, DEVON))).filter((r) => r.kind === 'delivery');
	if (toDevon) {
		await db.update(schema.sheet_run).set({ booking_key: 'app:dev-pb-d1', date: addDays(today, 3) }).where(eq(schema.sheet_run.id, toDevon.id));
		await db.insert(schema.change).values({
			org_id: orgId,
			at: daysAgo(3),
			by,
			words: 'Blake Sample takes 4 blank sheets to Devon.',
			table_name: 'sheet_run',
			record_key: toDevon.id,
			before: { runner: null, runner_key: null },
			after: { runner: 'Blake Sample', runner_key: BLAKE }
		});
	}
}

/**
 * The states Dennis's round 2 needs a look at (2026-12-12), all made up and timed
 * from when the preview starts: an open shift at Test Plaza that starts in about
 * 40 minutes (the two ways to book, B2), a shift of Avery's that started 30
 * minutes ago (`/v/...-000000/sheets?booking=app:dev-r2-pb-started` goes back
 * with the notice, B1), a later shift of Avery's on own sheets, and Rowan
 * (`...-000004`), with no sheets and an address on file, to book pickup and
 * drop-off and see the cards (B7).
 */
async function seedRound2(db: Db, orgId: string) {
	const zone = 'America/New_York';
	const AVERY = 'email:avery@example.org';
	const parts = (at: Date) => {
		const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(at).map((x) => [x.type, x.value]));
		return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
	};
	const endOf = (time: string) => {
		const [h, m] = time.split(':').map(Number);
		return h + 2 >= 24 ? '23:59' : `${String(h + 2).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
	};
	const soon = parts(new Date(Date.now() + 40 * 60_000));
	const started = parts(new Date(Date.now() - 30 * 60_000));
	const today = todayIn(zone);
	const shift = (key: string, date: string, start: string, end: string) => ({ org_id: orgId, source_key: key, source_row: 0, place_key: 'place:test plaza', date, start_time: start, end_time: end, spots: 3 });
	await db.insert(schema.shift).values([
		shift('app:dev-r2-soon', soon.date, soon.time, endOf(soon.time)),
		shift('app:dev-r2-started', started.date, started.time, endOf(started.time)),
		shift('app:dev-r2-own', addDays(today, 6), '13:00', '15:00')
	]);
	await db.insert(schema.booking).values([
		{ org_id: orgId, source_key: 'app:dev-r2-pb-started', source_row: 0, person_key: AVERY, shift_key: 'app:dev-r2-started', state: 'booked', source: 'organizer' },
		{ org_id: orgId, source_key: 'app:dev-r2-pb-own', source_row: 0, person_key: AVERY, shift_key: 'app:dev-r2-own', state: 'booked', source: 'organizer' }
	]);
	await db.insert(schema.sheet_plan).values([
		{ org_id: orgId, booking_key: 'app:dev-r2-pb-own', person_key: AVERY, shift_key: 'app:dev-r2-own', has: 'have', answered_at: new Date(), answered_by: `volunteer:${AVERY}` }
	]);
	await db.update(schema.person).set({ home_address: '1234 Example St, Washington, DC', unit: '800', zip: '20002', home_quadrant: 'NE' }).where(eq(schema.person.source_key, 'email:rowan@example.org'));
	await db.insert(schema.token).values({ org_id: orgId, token: 'preview-link-for-a-made-up-volunteer-000004', kind: 'person', person_key: 'email:rowan@example.org', created_at: new Date() });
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
