import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { HANDOFF_KINDS } from '../../src/lib/server/app/petition';
import { initialsOf, runnerRows } from '../../src/lib/server/app/runners';

type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;
// Monday: the week runs Dec 8 to Dec 14.
const NOW = new Date('2025-12-08T15:00:00Z');
const ALEX = 'email:alex@example.org';
const MORGAN = 'email:morgan@example.org';
const SHAY = 'email:shay@example.org';
const CORIN = 'email:corin@example.org';
const GONE = 'email:gone@example.org';
const ROWAN = 'email:rowan@example.org';
const FINLEY = 'email:finley@example.org';
const DANA = 'dana@example.org';
const scoped = () => forOrg(db, orgId);
const group = async () => (await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0];
const rows = async () => runnerRows(db, await group(), NOW);
const row = async (key: string) => (await rows()).find((r) => r.key === key)!;

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(NOW);
	db = await testDb();
	orgId = await seededGroup(db);
	await db
		.update(schema.org)
		.set({ mode: 'moved', petition_on: true, drop_spots: [{ name: 'Campaign office', taker: DANA }] })
		.where(eq(schema.org.id, orgId));
	await scoped().insert(schema.member, { email: DANA, role: 'organizer', name: 'Dana Organizer' });
	for (const p of [
		{ source_key: ALEX, source_row: 0, name: 'Alex Sample', home_quadrant: 'NE', can_run_sheets: true },
		{ source_key: MORGAN, source_row: 0, name: 'Morgan Fixture', home_quadrant: 'SE', can_run_sheets: true },
		{ source_key: SHAY, source_row: 0, name: 'Shay Mockup', home_quadrant: 'SW', can_run_sheets: true },
		{ source_key: CORIN, source_row: 0, name: 'Corin Placeholder', home_quadrant: 'NW', can_run_sheets: true },
		{ source_key: GONE, source_row: 0, name: 'Gone Runner', can_run_sheets: true, archived: true },
		{ source_key: ROWAN, source_row: 0, name: 'Rowan Example', home_quadrant: 'NE' },
		{ source_key: FINLEY, source_row: 0, name: 'Finley Mock', home_quadrant: 'NE' }
	])
		await scoped().insert(schema.person, p);
});
afterEach(() => vi.useRealTimers());

const stock = (runner: string, sheets: number) =>
	scoped().insert(schema.handoff, {
		source_key: `app:stock-${runner}-${sheets}`,
		source_row: 0,
		person_key: runner,
		date: '2025-12-01',
		what_happened: 'Blank sheets delivered',
		volunteer: 'Runner',
		handed_by_or_to: 'Dana Organizer',
		sheets,
		runner_key: runner
	});
const signedFrom = (runner: string, person: string, date: string, sheets: number) =>
	scoped().insert(schema.handoff, {
		source_key: `app:signed-${runner}-${person}-${date}`,
		source_row: 0,
		person_key: person,
		date,
		what_happened: HANDOFF_KINDS['with-runner'],
		volunteer: 'Volunteer',
		handed_by_or_to: 'Runner',
		sheets,
		runner_key: runner
	});
const run = (runner: string, person: string, kind: 'delivery' | 'pickup', date: string, extra: Partial<typeof schema.sheet_run.$inferInsert> = {}) =>
	scoped().insert(schema.sheet_run, { kind, person_key: person, runner: 'Runner', runner_key: runner, date, sheets: 40, ...extra });

describe('the Runners tab (S20)', () => {
	test('lists every runner who is not archived, with initials and part of town', async () => {
		const all = await rows();
		expect(all.map((r) => r.key).sort()).toEqual([ALEX, CORIN, MORGAN, SHAY].sort());
		expect(await row(ALEX)).toMatchObject({ initials: 'AS', first: 'Alex', part: expect.any(String) });
		expect(initialsOf('  ')).toBe('?');
	});

	test('a signed hand-in past the keeper date is red and asks the runner to hand them in', async () => {
		await stock(SHAY, 15);
		await signedFrom(SHAY, FINLEY, '2025-11-20', 12);
		const r = await row(SHAY);
		expect(r.blank).toBe(15);
		expect(r.signed).toEqual([{ from: 'Finley', sheets: 12, since: '2025-11-20', due: '2025-11-30', late: true }]);
		expect(r.late).toEqual(['Late: Dana wanted the 12 signed from Finley by Sun Nov 30']);
		expect(r.action).toEqual({ label: 'Ask Shay to hand in 12 signed', href: `/people/${encodeURIComponent(SHAY)}` });
		expect(r.rank).toBe(0);
	});

	test("a runner's own correction on Sheet runs shows on the tab (spec 7, signedTotal)", async () => {
		await signedFrom(SHAY, FINLEY, '2025-12-05', 12);
		expect((await row(SHAY)).signedCounted).toBeNull();
		const { setCarrying } = await import('../../src/lib/server/app/runner');
		expect(await setCarrying(db, orgId, SHAY, 0, 9)).toMatchObject({ ok: true });
		const r = await row(SHAY);
		expect(r.signedCounted).toBe(9);
		// The stacks stay, for the late lines; the count the runner typed is the one shown.
		expect(r.signed.map((s) => s.sheets)).toEqual([12]);
	});

	test('a late run is red and names the volunteer; this week counts open and done', async () => {
		await stock(MORGAN, 30);
		await run(MORGAN, ROWAN, 'delivery', '2025-12-05');
		await run(MORGAN, FINLEY, 'pickup', '2025-12-12');
		await run(MORGAN, FINLEY, 'delivery', '2025-12-08', { done_at: NOW });
		await run(MORGAN, FINLEY, 'pickup', '2025-12-20');
		const r = await row(MORGAN);
		expect(r).toMatchObject({ open: 2, done: 1, late: ['Late: drop to Rowan was due Fri Dec 5'], rank: 0 });
		expect(r.action?.label).toBe("Ask Morgan about Rowan's drop");
	});

	test("a drop the volunteer says never came asks the runner about it, after anything late", async () => {
		await stock(ALEX, 60);
		await run(ALEX, ROWAN, 'delivery', '2025-12-10', { flag: 'not_come' });
		await signedFrom(ALEX, FINLEY, '2025-12-07', 10);
		const r = await row(ALEX);
		expect(r.late).toEqual([]);
		expect(r.notes).toEqual(["Rowan says the 40 sheets haven't come.", 'Signed from Finley due to Dana by Wed Dec 17.']);
		expect(r).toMatchObject({ rank: 1, open: 1, action: { label: "Ask Alex about Rowan's drop" } });
	});

	test('an idle runner out of blank sheets gets Plan a run; one with sheets, or a run done this week, gets no key', async () => {
		await stock(ALEX, 60);
		expect((await row(CORIN)).action).toEqual({ label: 'Plan a run for Corin', href: '/petition/sheets#arrange-h' });
		expect(await row(CORIN)).toMatchObject({ blank: 0, stocked: false });
		expect(await row(ALEX)).toMatchObject({ action: null, stocked: true });
		await run(SHAY, ROWAN, 'delivery', '2025-12-08', { done_at: NOW });
		expect((await row(SHAY)).action).toBeNull();
	});

	test('a runner who is also the volunteer reads their own', async () => {
		await run(MORGAN, MORGAN, 'pickup', '2025-12-05');
		expect((await row(MORGAN)).action?.label).toBe('Ask Morgan about their own pickup');
	});

	test('late rows sort first, then the never-came, then by name', async () => {
		await run(MORGAN, ROWAN, 'delivery', '2025-12-05');
		await run(ALEX, ROWAN, 'delivery', '2025-12-10', { flag: 'not_come' });
		expect((await rows()).map((r) => r.first)).toEqual(['Morgan', 'Alex', 'Corin', 'Shay']);
	});

	test('a cancelled run is not counted', async () => {
		await run(MORGAN, ROWAN, 'delivery', '2025-12-05', { flag: 'cancelled' });
		expect(await row(MORGAN)).toMatchObject({ open: 0, late: [] });
	});
});
