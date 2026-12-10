import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { render } from 'svelte/server';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { attrsOf, elements } from '../helpers/html';

/** The values of the checked radios of one name. */
const checked = (body: string, name: string) =>
	elements(body, 'input')
		.filter((i) => i.attrs.type === 'radio' && i.attrs.name === name && 'checked' in i.attrs)
		.map((i) => i.attrs.value);
/** The spoken names of every element drawn as a picture. */
const images = (body: string) =>
	[...body.matchAll(/<[a-z]+\b[^>]*>/g)]
		.map((m) => attrsOf(m[0]))
		.filter((a) => a.role === 'img')
		.map((a) => a['aria-label']);
import { eventFor, outcome } from '../helpers/event';
import { runnerChoices } from '../../src/lib/server/app/planForm';
import { dateAgainstShift, type PlanShift } from '../../src/lib/schedule/planWords';
import { recommend } from '../../src/lib/server/app/runner';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));

import * as planRoute from '../../src/routes/(app)/petition/plan/+page.server';
import planPage from '../../src/routes/(app)/petition/plan/+page.svelte';
import * as collectorRoute from '../../src/routes/(app)/petition/collector/+page.server';
import collectorPage from '../../src/routes/(app)/petition/collector/+page.svelte';
import * as messagesRoute from '../../src/routes/(app)/messages/+page.server';
import * as updatesRoute from '../../src/routes/(app)/updates/+page.server';

// Made-up people only. Casey Placeholder (NE, 300 Example St NE) is in the made-up workbook.
type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;
const NOW = new Date('2025-12-02T15:00:00Z');
const TODAY = '2025-12-02';
const CASEY = 'email:casey@example.org';
const ALEX = 'email:alex@example.org';
const MORGAN = 'email:morgan@example.org';
const JORDAN = 'email:jordan@example.org';
const SAM = 'email:sam@example.org';
const PAT = 'email:pat@example.org';
const scoped = () => forOrg(db, orgId);
const text = (html: string) => html.replace(/<!--[^>]*-->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(NOW);
	db = await testDb();
	held.db = db;
	orgId = await seededGroup(db);
	await db.update(schema.org).set({ mode: 'moved', petition_on: true }).where(eq(schema.org.id, orgId));
	for (const p of [
		{ source_key: SAM, source_row: 0, name: 'Sam Across', home_quadrant: 'SW', can_run_sheets: true },
		{ source_key: MORGAN, source_row: 0, name: 'Morgan Fixture', home_quadrant: 'SE', can_run_sheets: true },
		{ source_key: JORDAN, source_row: 0, name: 'Jordan Stub', home_quadrant: 'Northwest', can_run_sheets: true },
		{ source_key: ALEX, source_row: 0, name: 'Alex Sample', home_quadrant: 'NE', can_run_sheets: true },
		{ source_key: PAT, source_row: 0, name: 'Pat Nowhere', can_run_sheets: true }
	])
		await scoped().insert(schema.person, p);
	// Alex has 60 blank sheets on the record and one run this week; Morgan 25 and none.
	for (const [key, name, sheets] of [
		[ALEX, 'Alex Sample', 60],
		[MORGAN, 'Morgan Fixture', 25]
	] as const)
		await scoped().insert(schema.handoff, { source_key: `app:stock-${key}`, source_row: 0, person_key: key, date: '2025-12-01', what_happened: 'Blank sheets delivered', volunteer: name, handed_by_or_to: 'Dana', sheets, runner_key: key });
	await scoped().insert(schema.sheet_run, { kind: 'delivery', person_key: 'email:avery@example.org', runner: 'Alex Sample', runner_key: ALEX, date: '2025-12-03', sheets: 10 });
	// Next week's run is not this week's.
	await scoped().insert(schema.sheet_run, { kind: 'delivery', person_key: 'email:avery@example.org', runner: 'Morgan Fixture', runner_key: MORGAN, date: '2025-12-09', sheets: 10 });
});
afterEach(() => vi.useRealTimers());

describe('Who goes? (G5, thread f82a5a6b)', () => {
	test('runners only, nearest first, each with part of town, sheets in hand and runs this week', async () => {
		const { runners, map } = await runnerChoices(db, orgId, CASEY, TODAY);
		expect(runners.map((r) => [r.name, r.part, r.near])).toEqual([
			['Alex Sample', 'NE', 'same'],
			['Jordan Stub', 'NW', 'next'],
			['Morgan Fixture', 'SE', 'next'],
			['Pat Nowhere', null, 'across'],
			['Sam Across', 'SW', 'across']
		]);
		expect(runners.find((r) => r.key === ALEX)).toMatchObject({ blank: 60, runs: 1 });
		expect(runners.find((r) => r.key === MORGAN)).toMatchObject({ blank: 25, runs: 0 });
		expect(runners.find((r) => r.key === JORDAN)).toMatchObject({ blank: 0, runs: 0 });
		// Casey is not a runner, and is never offered to herself.
		expect(runners.some((r) => r.key === CASEY)).toBe(false);
		expect(map.home).toBe('NE');
		expect(map.parts.map((p) => [p.part, p.here, p.letters.map((l) => l.letter).join('')])).toEqual([
			['NW', false, 'J'],
			['NE', true, 'A'],
			['SW', false, 'S'],
			['SE', false, 'M']
		]);
		expect(map.label).toBe(
			'Map of the four parts of town. Casey is in NE, with Alex Sample. Jordan Stub is in NW. Sam Across is in SW. Morgan Fixture is in SE. 1 runner has no part of town on file.'
		);
	});

	test('the plan form draws the map and a row per runner, nearest first', async () => {
		const data = await planRoute.load(await eventFor(db, orgId, { path: `/petition/plan?kind=delivery&person=${encodeURIComponent(CASEY)}` }));
		const body = render(planPage as never, { props: { data, form: null } as never }).body;
		expect((data as { map: { label: string } }).map.label).toMatch(/^Map of the four parts of town\. Casey is in NE, with Alex Sample\./);
		expect(images(body)).toContain((data as { map: { label: string } }).map.label);
		const words = text(body);
		expect(words).toContain('People marked "Can deliver and pick up petition sheets" on their page. Nearest to Casey first.');
		expect(words).toContain('Alex Sample NE · same part of town Has 60 blank sheets · 1 run this week');
		expect(words).toContain('Morgan Fixture SE · next part over Has 25 blank sheets · no runs this week');
		expect(words).toContain('Jordan Stub NW · next part over No sheets in hand · no runs this week');
		expect(words).toContain('Pat Nowhere No part of town on file No sheets in hand · no runs this week');
		expect(words.indexOf('Alex Sample NE')).toBeLessThan(words.indexOf('Jordan Stub NW'));
		expect(words.indexOf('Morgan Fixture SE')).toBeLessThan(words.indexOf('Sam Across SW'));
		// The nearest runner is chosen to start with; the rows stay plain radios with one name.
		expect(checked(body, 'runner')).toEqual([ALEX]);
		expect(body).not.toContain('covers that part of town');
	});

	test('a runner short for the run says how many more (G12)', async () => {
		const data = await planRoute.load(await eventFor(db, orgId, { path: `/petition/plan?kind=delivery&person=${encodeURIComponent(CASEY)}` }));
		const body = render(planPage as never, { props: { data: { ...data, sheets: 40 }, form: null } as never }).body;
		expect(text(body)).toContain('Has 25 blank sheets, would need 15 more · no runs this week');
		expect(text(body)).toContain('Has 60 blank sheets · 1 run this week');
	});
});

describe('When? (thread 6be99818)', () => {
	test('a note with the shift, and each day says how it sits against the shift', async () => {
		const data = (await planRoute.load(await eventFor(db, orgId, { path: `/petition/plan?kind=delivery&person=${encodeURIComponent(CASEY)}` }))) as { shift: PlanShift | null };
		// Casey's next shift: Thursday's 7:30 pm at Sample Library.
		expect(data.shift).toMatchObject({ date: '2025-12-04', day: 'Thu Dec 4', time: '7:30 pm', place: 'Sample Library' });
		const words = text(render(planPage as never, { props: { data, form: null } as never }).body);
		expect(words).toContain("Casey's shift: Thu Dec 4, 7:30 pm · Sample Library.");
		expect(words).toContain('Today, Tue Dec 2 2 days before the shift');
		expect(words).toContain('Tomorrow, Wed Dec 3 the day before the shift');
		expect(words).toContain('Thu Dec 4 the day of the shift');
	});

	test('the day asked for, and a later day, are named', () => {
		const shift: PlanShift = { day: 'Sat Dec 12', date: '2025-12-12', time: '10 am', place: 'Fixture Park', askedBy: '2025-12-10' };
		expect(dateAgainstShift('2025-12-09', shift, 'Rowan')).toBe('3 days before the shift');
		expect(dateAgainstShift('2025-12-10', shift, 'Rowan')).toBe('2 days before the shift · the day Rowan asked for');
		expect(dateAgainstShift('2025-12-11', shift, 'Rowan')).toBe('the day before the shift · later than Rowan asked');
		expect(dateAgainstShift('2025-12-14', shift, 'Rowan')).toBe('2 days after the shift · later than Rowan asked');
		expect(dateAgainstShift('2025-12-10', null, 'Rowan')).toBeNull();
	});

	test('with no shift ahead, the days are plain and no note shows', async () => {
		vi.setSystemTime(new Date('2025-12-20T15:00:00Z'));
		const data = (await planRoute.load(await eventFor(db, orgId, { path: `/petition/plan?kind=delivery&person=${encodeURIComponent(CASEY)}` }))) as { shift: PlanShift | null };
		expect(data.shift).toBeNull();
		const words = text(render(planPage as never, { props: { data, form: null } as never }).body);
		expect(words).not.toContain("Casey's shift");
		expect(words).toContain('Today, Sat Dec 20');
	});
});

describe('Recommend someone else reaches the plan forms (G18, thread 7e9db8ca)', () => {
	const openRun = async (kind: 'delivery' | 'pickup', date = '2025-12-03') =>
		(await scoped().insert(schema.sheet_run, { kind, person_key: CASEY, runner: null, date, sheets: kind === 'delivery' ? 20 : null }))[0];

	test('Choose a runner lists the recommended runner first, "recommended by Alex"', async () => {
		const run = await openRun('delivery');
		expect(await recommend(db, orgId, ALEX, run.id, { personKey: SAM }, 'Lives close')).toMatchObject({ ok: true });
		const { runners } = await runnerChoices(db, orgId, CASEY, TODAY, run.id);
		expect(runners[0]).toMatchObject({ key: SAM, recommendedBy: 'Alex' });
		const data = await planRoute.load(await eventFor(db, orgId, { path: `/petition/plan?fill=${run.id}` }));
		const body = render(planPage as never, { props: { data, form: null } as never }).body;
		const words = text(body);
		expect(words).toContain('Sam Across recommended by Alex SW · across town');
		expect(words.indexOf('Sam Across')).toBeLessThan(words.indexOf('Alex Sample NE'));
		expect(checked(body, 'runner')).toEqual([SAM]);
	});

	test('Choose who picks up lists the recommended runner first, "recommended by Alex"', async () => {
		const [b] = (await scoped().select(schema.booking, eq(schema.booking.person_key, CASEY))).filter((x) => schema.HOLDS_SPOT.includes(x.state));
		// After the shift: an open pickup with no runner, as a report that said pickup makes (C4).
		vi.setSystemTime(new Date('2025-12-05T15:00:00Z'));
		const run = await openRun('pickup', '2025-12-05');
		expect(await recommend(db, orgId, ALEX, run.id, { personKey: MORGAN }, null)).toMatchObject({ ok: true });
		const data = await collectorRoute.load(await eventFor(db, orgId, { path: `/petition/collector?booking=${encodeURIComponent(b.source_key)}` }));
		const body = render(collectorPage as never, { props: { data, form: null } as never }).body;
		const words = text(body);
		expect(words).toContain('Morgan Fixture recommended by Alex');
		expect(words.indexOf('Morgan Fixture')).toBeLessThan(words.indexOf('Alex Sample'));
		expect(checked(body, 'who')).toEqual([`runner:${MORGAN}`]);
	});
});

describe('Choose who picks up uses the plan form\'s runner list (M12, W10)', () => {
	const pickupFor = async () => {
		const [b] = (await scoped().select(schema.booking, eq(schema.booking.person_key, CASEY))).filter((x) => schema.HOLDS_SPOT.includes(x.state));
		vi.setSystemTime(new Date('2025-12-05T15:00:00Z'));
		await scoped().insert(schema.sheet_run, { kind: 'pickup', person_key: CASEY, runner: null, date: '2025-12-05', sheets: null });
		return b;
	};

	test('runners only, each once, nearest first, with part of town, sheets in hand, runs this week and the map', async () => {
		const b = await pickupFor();
		// An organizer and a viewer account are never offered as runners.
		await db.insert(schema.member).values([
			{ org_id: orgId, email: 'dana.organizer@example.org', role: 'organizer', name: 'Dana Organizer' },
			{ org_id: orgId, email: 'vic.viewer@example.org', role: 'viewer', name: 'Alex Sample' }
		]);
		const data = await collectorRoute.load(await eventFor(db, orgId, { path: `/petition/collector?booking=${encodeURIComponent(b.source_key)}` }));
		const body = render(collectorPage as never, { props: { data, form: null } as never }).body;
		const words = text(body);
		expect(words).toContain('Alex Sample NE · same part of town Has 60 blank sheets');
		expect(words).toContain('Morgan Fixture SE · next part over Has 25 blank sheets · no runs this week');
		expect(words.indexOf('Alex Sample NE')).toBeLessThan(words.indexOf('Jordan Stub NW'));
		expect(words.indexOf('Morgan Fixture SE')).toBeLessThan(words.indexOf('Sam Across SW'));
		expect(body).not.toContain('member:');
		expect(words).not.toContain('Dana Organizer');
		expect(words.split('Alex Sample').length - 1).toBe(1);
		expect(body).toMatch(new RegExp(`<input type="radio" name="who" value="runner:${ALEX}" checked`));
		expect(body).not.toContain('covers that part of town');
	});

	test('the pickup line names the day in date words, never an ISO date (B9)', async () => {
		const b = await pickupFor();
		await scoped().insert(schema.shift_report, { booking_key: b.source_key, person_key: b.person_key, shift_key: b.shift_key, went: 'yes', signatures: 30, return_how: 'pickup', return_where: '18 Sample St NE', return_when: '2025-12-07', answered_by: 'volunteer' });
		const data = await collectorRoute.load(await eventFor(db, orgId, { path: `/petition/collector?booking=${encodeURIComponent(b.source_key)}` }));
		const words = text(render(collectorPage as never, { props: { data, form: null } as never }).body);
		expect(words).toContain('Pick up at 18 Sample St NE, on Sun Dec 7.');
		expect(words).not.toMatch(/\d{4}-\d{2}-\d{2}/);
	});

	test('the saved choice still names a runner', async () => {
		const b = await pickupFor();
		const ev = await eventFor(db, orgId, { path: '/petition/collector', form: { booking: b.source_key, job: 'pickup', who: `runner:${ALEX}`, where: '1 Example St', day: '2025-12-06', from: '/pipeline?stop=5' } });
		const saved = await outcome(() => collectorRoute.actions.default(ev));
		expect(saved.thrown).toMatchObject({ status: 303, location: '/pipeline?stop=5' });
	});
});

describe('Recommend someone else reaches Updates (G18, thread 7e9db8ca)', () => {
	test('the item is dated when it was sent, so it shows above older rows with its three keys', async () => {
		// Older open runs with no runner, each its own Sheets to arrange row, so the group runs past what it shows.
		for (const d of ['2025-11-20', '2025-11-21', '2025-11-22', '2025-11-23', '2025-11-24'])
			await scoped().insert(schema.sheet_run, { kind: 'delivery', person_key: CASEY, runner: null, date: d, sheets: 5, flag: 'dropped' });
		const [run] = await scoped().insert(schema.sheet_run, { kind: 'delivery', person_key: CASEY, runner: null, date: '2025-12-03', sheets: 20 });
		expect(await recommend(db, orgId, ALEX, run.id, { personKey: MORGAN }, null)).toMatchObject({ ok: true });
		const [me] = await db.insert(schema.member).values({ org_id: orgId, email: 'dana.organizer@example.org', role: 'organizer', name: 'Dana Organizer' }).returning();
		const data = (await updatesRoute.load(await eventFor(db, orgId, { path: '/updates', memberId: me.id }))) as { groups: { kind: string; rows: { id: string; actions: { label: string }[] }[] }[] };
		const shown = data.groups.flatMap((g) => g.rows);
		const item = shown.find((r) => r.id.startsWith('run-suggested:'));
		expect(item?.actions.map((a) => a.label)).toEqual(['Make Morgan the runner', 'Call Morgan', 'Not now']);
	});
});

describe('after "No. Save and write the message", I sent it names the move (P4)', () => {
	const flashOf = (ev: unknown) => JSON.parse((ev as { cookies: { get: (k: string) => string } }).cookies.get('vhq_flash')) as { words: string; next?: { n: number; words: string; href: string } };

	test('the words page carries the stop before the save, and I sent it shows the move line', async () => {
		const run = (await scoped().insert(schema.sheet_run, { kind: 'delivery', person_key: CASEY, runner: null, date: '2025-12-03', sheets: 20 }))[0];
		const ev = await eventFor(db, orgId, {
			path: `/petition/plan?fill=${run.id}`,
			form: { kind: 'delivery', person: CASEY, runner: ALEX, date: '2025-12-03', sheets: '20', how: 'write', runId: run.id, from: '/pipeline?stop=2' }
		});
		const saved = await outcome(() => planRoute.actions.default(ev));
		expect(saved.thrown?.status, JSON.stringify(saved)).toBe(303);
		const to = new URL(saved.thrown!.location!, 'http://localhost');
		expect(to.pathname).toBe('/petition/plan');
		const before = to.searchParams.get('before');
		expect(before).toMatch(/^\d$/);
		// Casey already holds sheets from the made-up Sheet log, so the line says where she is.
		const planned = flashOf(ev).next;
		expect(planned?.words).toMatch(/^Casey (moved to|is still at) \d /);

		// The words page hands the stop on to I sent it.
		const data = await planRoute.load(await eventFor(db, orgId, { path: `${to.pathname}${to.search}` }));
		const body = render(planPage as never, { props: { data, form: null } as never }).body;
		expect(body).toContain(`name="before" value="${before}"`);

		const sent = await eventFor(db, orgId, { path: '/messages', form: { about: `runner:${run.id}`, kind: 'runner', person: ALEX, back: '/pipeline?stop=2', before: before! } });
		const done = await outcome(() => messagesRoute.actions.sent(sent));
		expect(done.thrown).toMatchObject({ status: 303, location: '/pipeline?stop=2' });
		const note = flashOf(sent);
		expect(note.words).toBe('Marked sent. It is written on the person’s contact history.');
		expect(note.next).toEqual(planned);
	});

	test('I sent it from anywhere else says only that it was marked sent', async () => {
		const run = (await scoped().insert(schema.sheet_run, { kind: 'delivery', person_key: CASEY, runner: 'Alex Sample', runner_key: ALEX, date: '2025-12-03', sheets: 20 }))[0];
		for (const before of [undefined, 'x', '9']) {
			const sent = await eventFor(db, orgId, { path: '/messages', form: { about: `runner:${run.id}`, kind: 'runner', person: ALEX, back: '/messages', ...(before ? { before } : {}) } });
			await outcome(() => messagesRoute.actions.sent(sent));
			expect(flashOf(sent).next).toBeUndefined();
		}
	});
});
