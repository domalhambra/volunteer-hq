/**
 * The app's own records for the crowd preview (`VHQ_DEV=crowd`): what the
 * workbook has no place for. Contact history, notes, reminders (some overdue),
 * labels, sheet runners, sheet runs, the petition goal and checks, and the
 * week's recipients. Everything is made up. Dates are fixed around the made-up
 * today, 2026-12-03, so the preview looks the same on every start; the cases for
 * the Pipeline's final check (`seedFinalCheckCases`) count from the real today.
 */
import { eq } from 'drizzle-orm';
import type { Db } from './db/client';
import * as schema from './db/schema';
import { AREAS, GOOD_TO_KNOW } from './app/people';
import { CONTACT_KINDS } from './app/personEdit';
import { returnDefault } from '../schedule/sheets';
import { todayIn, zonedInstant } from '../schedule/dates';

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

	await seedFinalCheckCases(db, orgId);
}

/**
 * The made-up cases for the Pipeline's final check (parity.md, "Made-up cases
 * for the final check"): one or more people for each case the first checks
 * could not see. Written the way the app writes them (a sheets answer, a run,
 * a report, a receipt), with dates from the real today in the group's zone, so
 * each case stays where it is on any day. Ids and links are fixed, so the
 * addresses in parity.md keep working.
 */
export const CASES = {
	runnerLink: 'preview-link-for-a-made-up-runner-000000',
	/** Its own series, so it never meets the numbered links `seed()` in `dev.ts` gives. */
	notComeLink: 'preview-link-for-a-made-up-late-dropoff-000000',
	/** Fenn's drop-off, Corin named: its message is at `/petition/plan?run=<id>`. */
	dropOffRun: '00000000-0000-4000-8000-00000000ca01',
	pickupRun: '00000000-0000-4000-8000-00000000ca02',
	laterRun: '00000000-0000-4000-8000-00000000ca03',
	notComeRun: '00000000-0000-4000-8000-00000000ca04'
} as const;

export async function seedFinalCheckCases(db: Db, orgId: string, now: Date = new Date()) {
	const [group] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
	const zone = group.time_zone;
	const today = todayIn(zone, now);
	const day = (n: number) => addDays(today, n);
	const instant = (n: number, time: string) => zonedInstant(day(n), time, zone);
	const by = 'organizer@example.org';
	const [place] = (await db.select().from(schema.place).where(eq(schema.place.org_id, orgId))).filter((p) => !p.archived);
	let row = 9000;

	type Who = { key: string; name: string; phone?: string | null; email?: string | null; quadrant?: string | null; home?: string | null; isNew?: boolean; runs?: boolean };
	const person = async (w: Who) => {
		await db.insert(schema.person).values({
			org_id: orgId,
			source_key: w.key,
			source_row: row++,
			name: w.name,
			phone: w.phone ?? null,
			email: w.email ?? null,
			status: w.isNew ? 'New' : 'Active',
			home_quadrant: w.quadrant ?? null,
			home_address: w.home ?? null,
			is_new: w.isNew ?? false,
			can_run_sheets: w.runs ?? false,
			setup_on_file: true
		});
		return w;
	};
	const email = (slug: string) => ({ key: `email:${slug}@example.org`, email: `${slug}@example.org` });

	/** A shift of its own at the first place, one spot, so a case never shares a spot with the crowd or shows as open. */
	const booking = async (p: Who, n: number, state: 'booked' | 'confirmed', extra: Partial<typeof schema.booking.$inferInsert> = {}) => {
		const shiftKey = `case:shift:${p.key}:${n}`;
		await db.insert(schema.shift).values({ org_id: orgId, source_key: shiftKey, source_row: row++, place_key: place.source_key, date: day(n), start_time: '10:00', end_time: '13:00', spots: 1 });
		const key = `case:booking:${p.key}:${n}`;
		await db.insert(schema.booking).values({
			org_id: orgId,
			source_key: key,
			source_row: row++,
			person_key: p.key,
			shift_key: shiftKey,
			state,
			source: 'organizer',
			asked_at: instant(Math.min(n, 0) - 6, '18:00'),
			answered_at: state === 'confirmed' ? instant(Math.min(n, 0) - 4, '18:00') : null,
			...extra
		});
		return { key, shiftKey, n };
	};

	/** The sheets answer (`saveSheetPlan`): a stack, a plan with the way back by default, and for a drop-off the waiting-list request. */
	const answer = async (
		p: Who,
		b: { key: string; shiftKey: string; n: number },
		has: 'have' | 'dropoff',
		sheets: number,
		answeredBy: string,
		giver: Partial<typeof schema.sheet_plan.$inferInsert> = {}
	) => {
		const answeredAt = instant(-2, '19:00');
		const [stack] = await db.insert(schema.sheet_stack).values({ org_id: orgId, person_key: p.key, sheets, opened_at: answeredAt }).returning();
		const deliverTo = has === 'dropoff' ? p.home! : null;
		const way = returnDefault({ has, deliver_to: deliverTo, pickup_at: null });
		await db.insert(schema.sheet_plan).values({
			org_id: orgId,
			booking_key: b.key,
			person_key: p.key,
			shift_key: b.shiftKey,
			has,
			sheets,
			deliver_to: deliverTo,
			want_by: has === 'dropoff' ? day(b.n) : null,
			return_how: way.how,
			return_where: way.where,
			answered_at: answeredAt,
			answered_by: answeredBy,
			stack_id: stack.id,
			...giver
		});
		if (has === 'dropoff') {
			await db.insert(schema.sheet_request).values({
				org_id: orgId,
				source_key: `app:plan:${p.key}`,
				source_row: 0,
				person_key: p.key,
				date_asked: day(-2),
				volunteer: p.name,
				home_address: deliverTo,
				sheets_needed: sheets,
				delivered: false
			});
		}
	};
	const signedUp = (p: Who, n: number) =>
		db.insert(schema.signup_answer).values({
			org_id: orgId,
			source_key: `case:signup:${p.key}`,
			source_row: row++,
			tab: 'Signups',
			person_key: p.key,
			name: p.name,
			email: p.email ?? null,
			phone: p.phone ?? null,
			submitted_on: day(n),
			answers: [{ question: 'What times can you do?', answer: 'Weekends' }]
		});

	// Stop 1: three new sign-ups nobody has called; two lack what the call needs, so the To fix box shows.
	await signedUp(await person({ key: 'name:marlo casewell', name: 'Marlo Casewell', quadrant: 'NE', isNew: true }), -1);
	await signedUp(await person({ ...email('tove.casewell'), name: 'Tove Casewell', phone: '202-555-0141', isNew: true }), -4);
	await signedUp(await person({ ...email('ines.casewell'), name: 'Ines Casewell', phone: '202-555-0142', quadrant: 'SW', isNew: true }), 0);

	// Two runners. Corin has several runs ahead and a link; Dell has the one that did not come.
	const corin = await person({ ...email('corin.casewell'), name: 'Corin Casewell', phone: '202-555-0143', quadrant: 'NW', home: '30 Sample Pl NW', runs: true });
	const dell = await person({ ...email('dell.casewell'), name: 'Dell Casewell', phone: '202-555-0144', quadrant: 'SE', home: '31 Sample Pl SE', runs: true });
	await db.insert(schema.token).values({ org_id: orgId, token: CASES.runnerLink, kind: 'person', person_key: corin.key, created_at: now });
	// Corin's stock (a runner's own row, C3): enough for both drop-offs ahead.
	await db.insert(schema.handoff).values({
		org_id: orgId,
		source_key: `app:case:handoff:${corin.key}`,
		source_row: 0,
		person_key: corin.key,
		runner_key: corin.key,
		date: day(-3),
		what_happened: 'Blank sheets delivered',
		volunteer: corin.name,
		handed_by_or_to: 'Lead Example',
		sheets: 60
	});
	const run = (id: string, kind: 'delivery' | 'pickup', p: Who, runner: Who, n: number, sheets: number | null, knows: boolean, signatures: number | null = null) =>
		db.insert(schema.sheet_run).values({ id, org_id: orgId, kind, person_key: p.key, runner: runner.name, runner_key: runner.key, date: day(n), where_text: p.home ?? null, sheets, signatures, runner_knows: knows });
	const runnerGiver = (runner: Who, n: number) => ({ giver_kind: 'runner' as const, giver: runner.key, giver_day: day(n), assigned_at: instant(-1, '17:00'), assigned_by: by });

	// Stop 2: says they have 20 sheets, so the row's key is "Yes, Hollis has 20".
	const hollis = await person({ ...email('hollis.casewell'), name: 'Hollis Casewell', phone: '202-555-0145', quadrant: 'NE', home: '12 Sample St NE' });
	await answer(hollis, await booking(hollis, 6, 'booked'), 'have', 20, `volunteer:${hollis.key}`);

	// Stop 3: has their own sheets on the record (what "Yes, has 20" writes): giver own, and Blank sheets delivered.
	const pell = await person({ ...email('pell.casewell'), name: 'Pell Casewell', phone: '202-555-0146', quadrant: 'SE', home: '13 Sample St SE' });
	await answer(pell, await booking(pell, 5, 'booked'), 'have', 15, `volunteer:${pell.key}`, { giver_kind: 'own', assigned_at: instant(-1, '17:00'), assigned_by: by });
	await db.insert(schema.handoff).values({
		org_id: orgId,
		source_key: `app:case:handoff:${pell.key}`,
		source_row: 0,
		person_key: pell.key,
		date: day(-1),
		what_happened: 'Blank sheets delivered',
		volunteer: pell.name,
		handed_by_or_to: 'Already had them',
		sheets: 15
	});

	// Stop 3: asked for a drop-off; Corin is named and does not know yet, so the message can be written.
	const fenn = await person({ ...email('fenn.casewell'), name: 'Fenn Casewell', phone: '202-555-0147', quadrant: 'NW', home: '14 Sample St NW' });
	await answer(fenn, await booking(fenn, 3, 'booked'), 'dropoff', 30, `volunteer:${fenn.key}`, runnerGiver(corin, 1));
	await run(CASES.dropOffRun, 'delivery', fenn, corin, 1, 30, false);

	// Corin's later delivery, so the runner link has a third run after the next one due.
	const sol = await person({ ...email('sol.casewell'), name: 'Sol Casewell', phone: '202-555-0148', quadrant: 'NW', home: '15 Sample St NW' });
	await answer(sol, await booking(sol, 7, 'booked'), 'dropoff', 25, `volunteer:${sol.key}`, runnerGiver(corin, 5));
	await run(CASES.laterRun, 'delivery', sol, corin, 5, 25, true);

	// Stop 3, late: Dell's delivery was due yesterday and is not done, so Bryn's link offers "They haven't come".
	const bryn = await person({ ...email('bryn.casewell'), name: 'Bryn Casewell', phone: '202-555-0149', quadrant: 'SE', home: '16 Sample St SE' });
	await answer(bryn, await booking(bryn, 2, 'booked'), 'dropoff', 20, `volunteer:${bryn.key}`, runnerGiver(dell, -1));
	await run(CASES.notComeRun, 'delivery', bryn, dell, -1, 20, true);
	await db.insert(schema.token).values({ org_id: orgId, token: CASES.notComeLink, kind: 'person', person_key: bryn.key, created_at: now });

	// The report (`shift_report`) for a past shift: went, signatures, and how the sheets come back.
	const report = (p: Who, b: { key: string; shiftKey: string; n: number }, r: Partial<typeof schema.shift_report.$inferInsert>) =>
		db.insert(schema.shift_report).values({
			org_id: orgId,
			booking_key: b.key,
			person_key: p.key,
			shift_key: b.shiftKey,
			went: 'yes',
			started_at: instant(b.n, '17:00'),
			finished_at: instant(b.n, '17:10'),
			answered_by: `volunteer:${p.key}`,
			...r
		});

	// Stop 6: a pickup with Corin named, so the collector badge shows.
	const gale = await person({ ...email('gale.casewell'), name: 'Gale Casewell', phone: '202-555-0150', quadrant: 'NW', home: '17 Sample St NW' });
	const galeShift = await booking(gale, -2, 'confirmed', { attendance: 'showed' });
	await report(gale, galeShift, { signatures: 45, sheets: 6, go_back: 'yes', return_how: 'pickup', return_where: gale.home, return_when: day(2) });
	await run(CASES.pickupRun, 'pickup', gale, corin, 2, 6, true, 45);

	// Stop 5: the same pickup with nobody named, so the red "?" shows (stop 6 needs a named collector, S10).
	const hale = await person({ ...email('hale.casewell'), name: 'Hale Casewell', phone: '202-555-0151', quadrant: 'NE', home: '18 Sample St NE' });
	const haleShift = await booking(hale, -1, 'confirmed', { attendance: 'showed' });
	await report(hale, haleShift, { signatures: 30, sheets: 4, go_back: 'maybe', return_how: 'pickup', return_where: hale.home, return_when: day(1) });

	// Stop 7: signatures back five days ago and nothing ahead, so Ivo could be booked again.
	const ivo = await person({ ...email('ivo.casewell'), name: 'Ivo Casewell', phone: '202-555-0152', quadrant: 'SW', home: '19 Sample St SW' });
	const ivoShift = await booking(ivo, -6, 'confirmed', { attendance: 'showed', retriever: 'Lead Example', in_field_hands: 38 });
	await report(ivo, ivoShift, { signatures: 38, sheets: 5, go_back: 'yes', return_how: 'pickup', return_where: ivo.home, return_when: day(-5) });
	await db.insert(schema.handoff).values({
		org_id: orgId,
		source_key: `app:case:handoff:${ivo.key}:out`,
		source_row: 0,
		person_key: ivo.key,
		date: day(-8),
		what_happened: 'Blank sheets delivered',
		volunteer: ivo.name,
		handed_by_or_to: 'Lead Example',
		sheets: 5
	});
	await db.insert(schema.handoff).values({
		org_id: orgId,
		source_key: `app:case:handoff:${ivo.key}`,
		source_row: 0,
		person_key: ivo.key,
		date: day(-5),
		what_happened: 'Filled sheets dropped off',
		volunteer: ivo.name,
		handed_by_or_to: 'Lead Example',
		sheets: 5,
		signatures: 38
	});
}
