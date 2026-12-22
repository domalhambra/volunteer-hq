import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { render } from 'svelte/server';
import { and, eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { weekPlan } from '../../src/lib/server/app/week';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { eventFor } from '../helpers/event';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));

import * as week from '../../src/routes/(app)/week/+page.server';
import weekPage from '../../src/routes/(app)/week/+page.svelte';

type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;
const MONDAY = '2025-12-01';
const DEVON = 'email:devon@example.org';
const text = (body: string) => body.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<!--[^>]*-->/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2025-12-02T15:00:00Z'));
	db = await testDb();
	held.db = db;
	orgId = await seededGroup(db);
});

afterEach(() => vi.useRealTimers());

describe('each priority with its days, times and counts', () => {
	test('days and times in words, and the three counts', async () => {
		await db.update(schema.shift).set({ priority: true }).where(eq(schema.shift.org_id, orgId));
		const plan = await weekPlan(db, orgId, MONDAY, 'America/New_York');
		const by = Object.fromEntries(plan.slots.map((s) => [s.name, { days: s.days, counts: s.counts }]));
		expect(by['Example Market']).toEqual({ days: 'Thu, 9 am to noon', counts: '1 booked, 1 tentative, 0 open' });
		expect(by['Test Plaza']).toEqual({ days: 'Fri, 11 am to 2 pm', counts: '0 booked, 0 tentative, 3 open' });
		expect(by['Example Street Fair'].days).toBe('Sat, 10 am to 1 pm and 7 to 8 pm');
	});

	test('days that share a time are named together', async () => {
		const [place] = await db.select().from(schema.place);
		await db.insert(schema.shift).values([
			{ org_id: orgId, source_key: 'fixture:mon', source_row: 90, place_key: place.source_key, date: '2025-12-01', start_time: '17:00', end_time: '19:00', spots: 1 },
			{ org_id: orgId, source_key: 'fixture:wed', source_row: 91, place_key: place.source_key, date: '2025-12-03', start_time: '17:00', end_time: '19:00', spots: 1 }
		]);
		await db.update(schema.place).set({ priority: true }).where(eq(schema.place.id, place.id));
		const plan = await weekPlan(db, orgId, MONDAY, 'America/New_York');
		const slot = plan.slots.find((s) => s.key === place.source_key)!;
		expect(slot.days).toContain('Mon, Wed, 5 to 7 pm');
	});

	test('asked who is free this week, with no answer since', async () => {
		await db.insert(schema.availability).values({ org_id: orgId, source_key: 'app:availability:devon', source_row: 0, person_key: DEVON, week_of: MONDAY, asked_on: '2025-12-01' });
		const plan = await weekPlan(db, orgId, MONDAY, 'America/New_York');
		expect(plan.askedNoAnswer).toEqual([{ key: DEVON, name: 'Devon Testwell', askedOn: '2025-12-01' }]);
	});

	test('someone who answered is not in the list', async () => {
		const plan = await weekPlan(db, orgId, MONDAY, 'America/New_York');
		expect(plan.askedNoAnswer.map((a) => a.key)).not.toContain('email:blake@example.org');
	});
});

describe('the week page', () => {
	const pageText = async () => text(render(weekPage as never, { props: { data: await week.load(await eventFor(db, orgId, { path: `/week?week=${MONDAY}` })), form: null } as never }).body);

	test('a free person shows the area alone, with no "Will go to"', async () => {
		await db.delete(schema.booking);
		await db.update(schema.availability).set({ areas_theyd_go_to: 'NW' });
		const t = await pageText();
		expect(t).toContain('Free this week and not placed yet');
		expect(t).not.toContain('Will go to');
		expect(t).toMatch(/Avery Example NW · Asked/);
		expect(t).toContain('Free Thu and Fri mornings');
	});

	test('nobody asked at all: nobody is waiting on an answer', async () => {
		await db.update(schema.availability).set({ asked_on: null });
		expect(await pageText()).toContain('Nobody is waiting on an answer this week.');
	});

	test('asked, and everyone answered: says so', async () => {
		const t = await pageText();
		expect(t).toContain('Everyone you asked this week has answered.');
		expect(t).not.toContain('Nobody is waiting on an answer this week.');
	});

	test('shows the days, the counts, dates in words and who has not answered', async () => {
		await db.update(schema.shift).set({ priority: true }).where(and(eq(schema.shift.org_id, orgId), eq(schema.shift.place_key, 'place:example market')));
		await db.insert(schema.availability).values({ org_id: orgId, source_key: 'app:availability:devon', source_row: 0, person_key: DEVON, week_of: MONDAY, asked_on: '2025-12-01' });
		const data = await week.load(await eventFor(db, orgId, { path: `/week?week=${MONDAY}` }));
		const t = text(render(weekPage as never, { props: { data, form: null } as never }).body);
		expect(t).toContain('Thu, 9 am to noon');
		expect(t).toContain('1 booked, 1 tentative, 0 open');
		expect(t).toContain('Asked, no answer yet');
		expect(t).toContain('Devon Testwell');
		expect(t).toContain('Asked Monday, December 1');
		expect(t).not.toMatch(/\d{4}-\d{2}-\d{2}/);
	});
});

describe('Shifts Priority and Places Priority on week plan', () => {
	test('ranks ★ spots before ◆ Places and ignores the weekly Priorities tab', async () => {
		// Weekly Priorities rows alone do not make an unstarred place a priority.
		await db.update(schema.shift).set({ priority: false });
		await db.update(schema.place).set({ priority: false });
		await db.insert(schema.priority).values({ org_id: orgId, source_key: 'fixture:legacy-only', source_row: 1, week_of: MONDAY, place_or_event_1: 'Sample Library', place_or_event_1_key: 'place:sample library' });
		expect((await weekPlan(db, orgId, MONDAY, 'America/New_York')).slots).toEqual([]);

		await db.update(schema.shift).set({ priority: true }).where(and(eq(schema.shift.org_id, orgId), eq(schema.shift.place_key, 'place:test plaza')));
		await db.update(schema.place).set({ priority: true }).where(eq(schema.place.source_key, 'place:example market'));
		const plan = await weekPlan(db, orgId, MONDAY, 'America/New_York');
		expect(plan.slots.map((s) => [s.name, s.priority])).toEqual([
			['Test Plaza', 'star'],
			['Example Market', 'place']
		]);
		const data = await week.load(await eventFor(db, orgId, { path: `/week?week=${MONDAY}` }));
		const rendered = text(render(weekPage as never, { props: { data, form: null } as never }).body);
		expect(rendered).toContain('★ Test Plaza');
		expect(rendered).toContain('◆ Example Market');
		expect(rendered).toContain('Priorities come from the Priority column on Shifts (★) and the Priority column on Places (◆) in the workbook.');
	});
});

describe('a week with two Priorities rows', () => {
	test('the week page shows the row with places in it, not the blank one', async () => {
		await db.insert(schema.priority).values([
			{ org_id: orgId, source_key: 'fixture:blank-week-2', source_row: 1, week_of: MONDAY },
			{ org_id: orgId, source_key: 'fixture:filled-week', source_row: 2, week_of: MONDAY, place_or_event_1: 'Example Market', place_or_event_1_key: 'place:example market' }
		]);
		const { weekRow } = await import('../../src/lib/server/app/week');
		const shown = weekRow(await db.select().from(schema.priority).where(eq(schema.priority.week_of, MONDAY)));
		expect(shown?.source_key).toBe('fixture:filled-week');
	});
});
