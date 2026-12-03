/**
 * The app's own records for the crowd preview (`VHQ_DEV=crowd`): what the
 * workbook has no place for. Contact history, notes, reminders (some overdue),
 * labels, sheet runners, sheet runs, the petition goal and checks, and the
 * week's recipients. Everything is made up. Dates are fixed around the made-up
 * today, 2026-12-03, so the preview looks the same on every start.
 */
import { eq } from 'drizzle-orm';
import type { Db } from './db/client';
import * as schema from './db/schema';
import { AREAS, GOOD_TO_KNOW } from './app/people';
import { CONTACT_KINDS } from './app/personEdit';

const TODAY = '2026-12-03';
const addDays = (iso: string, n: number) =>
	new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const at = (days: number, hour = 15) => new Date(Date.parse(`${addDays(TODAY, days)}T${String(hour).padStart(2, '0')}:00:00Z`));

/** The same small seeded source the fixture uses, so the records are the same each start. */
function random(seed: number) {
	let a = seed;
	const next = () => {
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
	return {
		int: (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1)),
		pick: <T>(list: readonly T[]) => list[Math.floor(next() * list.length)],
		chance: (p: number) => next() < p
	};
}

const NOTES = [
	'Made up: prefers texts after 5pm.',
	'Made up: brought two friends last time.',
	'Made up: asked about a ride to Fixture Park.',
	'Made up: a long note to test wrapping on the person page. Has done eleven shifts, likes the market crowd, would rather not do evening shifts in winter, and asked to be paired with someone new.'
];

export async function seedCrowdRecords(db: Db, orgId: string) {
	const r = random(31);
	const people = await db.select().from(schema.person).where(eq(schema.person.org_id, orgId));
	const crowd = people.filter((p) => p.email?.toLowerCase().startsWith('crowd') || p.source_key.startsWith('phone:') || p.name === 'Prince');
	const by = 'organizer@example.org';

	// Labels, and people wearing them.
	const labels = await db
		.insert(schema.label)
		.values([
			...GOOD_TO_KNOW.map((name) => ({ org_id: orgId, kind: 'good-to-know' as const, name })),
			...AREAS.map((name) => ({ org_id: orgId, kind: 'area' as const, name })),
			...['Students', 'Neighbors association', 'Faith group'].map((name) => ({ org_id: orgId, kind: 'group' as const, name }))
		])
		.returning();
	const links = crowd.flatMap((p) =>
		labels.filter(() => r.chance(0.08)).map((l) => ({ org_id: orgId, person_key: p.source_key, label_id: l.id }))
	);
	if (links.length) await db.insert(schema.person_label).values(links);

	// About a dozen sheet runners, each covering their own part of town.
	const runners = crowd.filter((p) => p.home_quadrant).slice(0, 12);
	for (const p of runners) {
		await db.update(schema.person).set({ can_run_sheets: true }).where(eq(schema.person.id, p.id));
		const area = labels.find((l) => l.kind === 'area' && l.name.toLowerCase().startsWith({ NW: 'northw', NE: 'northe', SE: 'southe', SW: 'southw' }[p.home_quadrant!] ?? '-'));
		if (area) await db.insert(schema.person_label).values({ org_id: orgId, person_key: p.source_key, label_id: area.id });
	}

	// Two people archived, so lists that hide them can be checked.
	for (const p of crowd.slice(-2)) await db.update(schema.person).set({ archived: true }).where(eq(schema.person.id, p.id));

	// Contact history, notes and reminders.
	const kinds = Object.keys(CONTACT_KINDS) as (keyof typeof CONTACT_KINDS)[];
	const contacts = crowd.flatMap((p) =>
		Array.from({ length: r.chance(0.5) ? r.int(1, 6) : 0 }, () => ({
			org_id: orgId,
			person_key: p.source_key,
			at: at(-r.int(0, 60), r.int(13, 23)),
			kind: r.pick(kinds),
			by
		}))
	);
	if (contacts.length) await db.insert(schema.contact).values(contacts);
	const notes = crowd
		.filter(() => r.chance(0.2))
		.map((p) => ({ org_id: orgId, person_key: p.source_key, at: at(-r.int(0, 30)), by, text: r.pick(NOTES) }));
	if (notes.length) await db.insert(schema.note).values(notes);
	const followUps = crowd
		.filter(() => r.chance(0.12))
		.map((p) => ({
			org_id: orgId,
			person_key: p.source_key,
			due: addDays(TODAY, r.int(-7, 10)),
			text: r.pick(['Call about the weekend', 'Ask if sheets are full', 'Check back after the holidays']),
			done_at: r.chance(0.2) ? at(-1) : null
		}));
	if (followUps.length) await db.insert(schema.follow_up).values(followUps);

	// Petition: a goal, checks so far, and sheet runs planned and done.
	await db.insert(schema.goal).values({ org_id: orgId, signatures: 5000, by_date: '2027-02-01' });
	await db.insert(schema.signature_batch).values(
		[-28, -21, -14, -7, -2].map((d) => {
			const checked = r.int(150, 400);
			return { org_id: orgId, date: addDays(TODAY, d), checked, good: Math.round(checked * (0.7 + r.int(0, 20) / 100)) };
		})
	);
	const holders = await db.select().from(schema.sheet_request).where(eq(schema.sheet_request.org_id, orgId));
	const runs = holders.slice(0, 14).map((h, i) => {
		const runner = runners[i % runners.length];
		const done = i % 3 === 0;
		return {
			org_id: orgId,
			kind: (i % 2 ? 'pickup' : 'delivery') as 'pickup' | 'delivery',
			person_key: h.person_key,
			runner: runner?.name ?? 'Someone',
			runner_key: runner?.source_key ?? null,
			date: addDays(TODAY, done ? -r.int(1, 10) : r.int(-2, 6)),
			where_text: r.pick(['Home', 'Front desk', 'Sample Farmers Market', null]),
			sheets: r.int(2, 10),
			signatures: i % 2 && done ? r.int(10, 120) : null,
			done_at: done ? at(-1) : null,
			runner_knows: r.chance(0.5)
		};
	});
	if (runs.length) await db.insert(schema.sheet_run).values(runs);

	// Who gets "The week".
	await db.insert(schema.week_recipient).values(
		['Lead Example', 'Field Sample', 'Data Mockett', 'Comms Testa', 'Board Fixture'].map((name, i) => ({
			org_id: orgId,
			name,
			email: `week${i + 1}@example.org`
		}))
	);
}
