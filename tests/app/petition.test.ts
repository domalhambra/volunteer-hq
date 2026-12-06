import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { render } from 'svelte/server';
import * as schema from '../../src/lib/server/db/schema';
import { HANDOFF_KINDS, cancelRun, finishRun, inHandOn, keeperReceived, logHandoff, openRun, petitionNeeds, petitionState, planRun, receiveSigned, recordCheck } from '../../src/lib/server/app/petition';
import { collectList, homeNumbers, stillOut } from '../../src/lib/server/app/homeNumbers';
import { needsFor } from '../../src/lib/server/app/needs';
import type { NeedAction } from '../../src/lib/schedule/needs';
import { saveReport, saveWayBack } from '../../src/lib/server/app/report';
import { handoffEffect, sheetsOutFrom } from '../../src/lib/schedule/handoffs';
import { sheetLogLines } from '../../src/lib/server/app/exportBook';
import { next7Sentence } from '../../src/lib/schedule/petitionWords';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { makeWorkbook } from '../fixtures/workbook';
import { readWorkbook } from '../../src/lib/workbook/read';
import type { Cell } from '../../src/lib/workbook/shape';
import { eventFor, outcome } from '../helpers/event';
import { confirmOwn, saveSheetPlan } from '../../src/lib/server/app/sheetPlan';
import { describeShiftByKey } from '../../src/lib/server/app/schedule';
import { undo } from '../../src/lib/server/app/history';
import { forOrg } from '../../src/lib/server/db/scope';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));

import * as handoffRoute from '../../src/routes/(app)/petition/handoff/+page.server';
import handoffPage from '../../src/routes/(app)/petition/handoff/+page.svelte';
import * as planRoute from '../../src/routes/(app)/petition/plan/+page.server';
import planPage from '../../src/routes/(app)/petition/plan/+page.svelte';
import * as sheetsRoute from '../../src/routes/(app)/petition/sheets/+page.server';
import sheetsPage from '../../src/routes/(app)/petition/sheets/+page.svelte';
import * as giverRoute from '../../src/routes/(app)/petition/giver/+page.server';
import * as personRoute from '../../src/routes/(app)/people/[key]/+page.server';
import personPage from '../../src/routes/(app)/people/[key]/+page.svelte';

type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;
const NOW = new Date('2025-12-08T15:00:00Z');
const group = async () => (await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0];

beforeEach(async () => {
	db = await testDb();
	held.db = db;
	orgId = await seededGroup(db);
	await db.update(schema.org).set({ mode: 'moved', petition_on: true }).where(eq(schema.org.id, orgId));
});

describe('petition', () => {
	test('in hand is validated plus turned in and not yet checked; estimates stay apart', async () => {
		let s = await petitionState(db, await group(), NOW);
		// The made-up handoffs: one pickup with 31 signatures.
		expect(s.numbers.turnedIn).toBe(31);
		expect(s.numbers.inHand).toBe(31);
		expect(s.numbers.estimate).toBe(20);
		await recordCheck(db, orgId, 'o', { date: '2025-12-08', checked: 20, good: 18 });
		s = await petitionState(db, await group(), NOW);
		expect(s.numbers.inHand).toBe(18 + 11);
	});

	test('who holds sheets: drop-offs less pick-ups', async () => {
		const s = await petitionState(db, await group(), NOW);
		const avery = s.holders.find((h) => h.key === 'email:avery@example.org');
		expect(avery?.sheetsOut).toBe(6);
		const casey = s.holders.find((h) => h.key === 'email:casey@example.org');
		expect(casey?.sheetsOut).toBe(5);
	});

	test('a holder ZIP comes from People, since the Sheet log holds none', async () => {
		const s = await petitionState(db, await group(), NOW);
		expect(s.holders.find((h) => h.key === 'email:avery@example.org')?.zip).toBe('20001');
	});

	test('a request with no delivery planned needs you, until a delivery is planned', async () => {
		let items = await petitionNeeds(db, await group(), NOW);
		expect(items.some((i) => i.id.startsWith('petition-deliver:'))).toBe(true);
		expect(items.some((i) => i.words.startsWith('Blake S. asked'))).toBe(true);
		const blake = 'email:blake@example.org';
		await planRun(db, orgId, 'o', { kind: 'delivery', personKey: blake, runner: 'Avery Example', runnerKey: null, date: '2025-12-09', where: null, sheets: 8, runnerKnows: true });
		items = await petitionNeeds(db, await group(), NOW);
		expect(items.some((i) => i.words.startsWith('Blake S. asked'))).toBe(false);
	});

	test('a delivery with no runner reads "No runner yet", and still needs you', async () => {
		const blake = 'email:blake@example.org';
		await db.insert(schema.sheet_run).values({ org_id: orgId, kind: 'delivery', person_key: blake, runner: null, date: '2025-12-10', sheets: 8 });
		const s = await petitionState(db, await group(), NOW);
		const w = s.waiting.find((x) => x.personKey === blake);
		expect(w?.delivery).toMatchObject({ date: '2025-12-10', runner: 'No runner yet', open: true });
		const items = await petitionNeeds(db, await group(), NOW);
		const item = items.find((i) => i.id === `petition-runner:${w!.delivery!.id}`);
		expect(item?.words).toBe('Blake S. needs petition sheets by Dec 10. The delivery has no runner yet.');
		expect(items.some((i) => i.words.startsWith('Blake S. asked'))).toBe(false);
	});

	test("a report's count is read when the booking's own cell is blank (R7)", async () => {
		const before = await petitionState(db, await group(), NOW);
		// Casey's Thursday booking has no Signatures cell; a report of 34 counts there.
		const casey = (await forOrg(db, orgId).select(schema.booking)).find((b) => b.person_key === 'email:casey@example.org' && b.signatures === null)!;
		const report = { booking_key: casey.source_key, person_key: casey.person_key, shift_key: casey.shift_key, went: 'yes' as const, answered_by: 'volunteer:x' };
		await forOrg(db, orgId).insert(schema.shift_report, { ...report, signatures: 34 });
		let s = await petitionState(db, await group(), NOW);
		expect(s.numbers.collected).toBe(before.numbers.collected + 34);
		expect(s.byPlace.reduce((n, p) => n + p.shifts, 0)).toBe(before.byPlace.reduce((n, p) => n + p.shifts, 0) + 1);
		// A booking's own cell wins over its report.
		const avery = (await forOrg(db, orgId).select(schema.booking)).find((b) => b.signatures === 12)!;
		await forOrg(db, orgId).insert(schema.shift_report, { ...report, booking_key: avery.source_key, shift_key: avery.shift_key, signatures: 99 });
		s = await petitionState(db, await group(), NOW);
		expect(s.numbers.collected).toBe(before.numbers.collected + 34);
	});

	test('a pickup marked done logs the sheets with the runner, and turns nothing in yet (C1)', async () => {
		const run = await planRun(db, orgId, 'o', { kind: 'pickup', personKey: 'email:casey@example.org', runner: 'Blake Sample', runnerKey: 'email:blake@example.org', date: '2025-12-09', where: null, sheets: 5, runnerKnows: true });
		if (!run?.ok) throw new Error('the run was not planned');
		await finishRun(db, orgId, 'o', run.id, { sheets: 5, signatures: 40, where: null }, '2025-12-09');
		const s = await petitionState(db, await group(), NOW);
		expect(s.numbers.turnedIn).toBe(31);
		expect(s.holders.find((h) => h.key === 'email:casey@example.org')?.sheetsOut).toBe(5);
		const logged = (await db.select().from(schema.handoff)).filter((h) => h.source_key.startsWith('app:') && h.date === '2025-12-09');
		expect(logged.map((h) => [h.what_happened, h.runner_key])).toEqual([['Signed sheets with runner', 'email:blake@example.org']]);
	});

	test('a delivery marked done logs the workbook words for sheets out, with the runner', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2025-12-10T15:00:00Z'));
		try {
			const run = await planRun(db, orgId, 'o', { kind: 'delivery', personKey: 'email:blake@example.org', runner: 'Avery Example', runnerKey: 'email:avery@example.org', date: '2025-12-10', where: null, sheets: 8, runnerKnows: true });
			if (!run?.ok) throw new Error('the run was not planned');
			const done = await finishRun(db, orgId, 'o', run.id, { sheets: 8, signatures: null, where: null }, '2025-12-10');
			const logged = (await db.select().from(schema.handoff)).filter((h) => h.source_key.startsWith('app:') && h.date === '2025-12-10');
			expect(logged.map((h) => [h.what_happened, h.runner_key, h.sheets])).toEqual([['Blank sheets delivered', 'email:avery@example.org', 8]]);
			const [closed] = await forOrg(db, orgId).select(schema.sheet_run, eq(schema.sheet_run.id, run.id));
			expect(closed.done_at).not.toBeNull();
			// One Undo takes the whole Done back.
			expect(await undo(db, orgId, done!.change!, 'o')).toMatchObject({ ok: true });
			expect((await db.select().from(schema.handoff)).filter((h) => h.source_key.startsWith('app:'))).toEqual([]);
		} finally {
			vi.useRealTimers();
		}
	});

	test('after the due date the days left are zero or negative, not one, and the headline in hand skips future rows', async () => {
		await db.delete(schema.goal).where(eq(schema.goal.org_id, orgId));
		await db.insert(schema.goal).values({ org_id: orgId, signatures: 1000, by_date: '2025-12-08' });
		expect((await petitionState(db, await group(), NOW)).pace.daysLeft).toBe(0);
		await db.update(schema.goal).set({ by_date: '2025-12-05' }).where(eq(schema.goal.org_id, orgId));
		const late = await petitionState(db, await group(), NOW);
		expect(late.pace.daysLeft).toBe(-3);
		expect(late.pace.needed).not.toBeNaN();
		expect(late.pace.perWeek).not.toBeNaN();
		const before = late.numbers.inHand;
		await db.insert(schema.handoff).values({ org_id: orgId, source_key: 'app:future', source_row: 0, person_key: 'email:casey@example.org', date: '2025-12-20', what_happened: 'Picked up', sheets: 1, signatures: 500 });
		const after = await petitionState(db, await group(), NOW);
		expect(after.numbers.inHand).toBe(before);
		expect(after.history.at(-1)?.inHand).toBe(before);
	});

	test('inHandOn is zero before any row, and counts only rows on or before the date', () => {
		const batches = [{ date: '2025-12-05', checked: 20, good: 18 }];
		const handoffs = [
			{ date: '2025-12-01', what_happened: 'Picked up', signatures: 30 },
			{ date: '2025-12-07', what_happened: 'Picked up', signatures: 10 },
			{ date: '2025-12-02', what_happened: 'Dropped off', signatures: null }
		];
		expect(inHandOn(batches, handoffs, '2025-11-30')).toBe(0);
		expect(inHandOn(batches, handoffs, '2025-12-04')).toBe(30);
		expect(inHandOn(batches, handoffs, '2025-12-05')).toBe(18 + 10);
		expect(inHandOn(batches, handoffs, '2025-12-08')).toBe(18 + 20);
	});

	test('with no goal, no checks, no handoffs: nulls, an empty history, and no NaN', async () => {
		await db.delete(schema.handoff).where(eq(schema.handoff.org_id, orgId));
		await db.delete(schema.signature_batch).where(eq(schema.signature_batch.org_id, orgId));
		await db.delete(schema.goal).where(eq(schema.goal.org_id, orgId));
		const s = await petitionState(db, await group(), NOW);
		expect(s.validRate).toBeNull();
		expect(s.estimateValid).toBeNull();
		expect(s.pace.onPaceToday).toBeNull();
		expect(s.pace.reachDate).toBeNull();
		expect(s.pace.perWeek).toBeNull();
		expect(s.history).toEqual([]);
		expect(s.next7).toHaveLength(7);
		const bad: string[] = [];
		const walk = (v: unknown, path: string) => {
			if (typeof v === 'number' && !Number.isFinite(v)) bad.push(path);
			else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`);
		};
		walk(s, 's');
		expect(bad).toEqual([]);
	});

	test('pace, history, next 7 days and valid rate from a goal and a check', async () => {
		await db.insert(schema.goal).values({ org_id: orgId, signatures: 1000, by_date: '2026-02-01' });
		await recordCheck(db, orgId, 'o', { date: '2025-12-08', checked: 20, good: 15 });
		const s = await petitionState(db, await group(), NOW);
		expect(s.validRate).toBeCloseTo(0.75);
		expect(s.estimateValid).toBe(Math.round((20 * 0.75) / 100) * 100);
		expect(s.pace.onPaceToday).toBeGreaterThanOrEqual(0);
		expect(s.pace.perWeek).not.toBeNull();
		expect(s.pace.perWeek! % 10).toBe(0);
		expect(s.history.at(-1)).toEqual({ date: s.today, inHand: s.numbers.inHand });
		expect(s.history.every((h, i, a) => i === 0 || h.date > a[i - 1].date)).toBe(true);
		expect(s.next7.map((d) => d.date)[0]).toBe(s.today);
		expect(s.heldOver10).toBe(s.holders.filter((h) => (h.daysHeld ?? 0) > 10).length);
	});

	test('pace numbers from a fixture with known figures', async () => {
		await db.delete(schema.handoff).where(eq(schema.handoff.org_id, orgId));
		await db.delete(schema.signature_batch).where(eq(schema.signature_batch.org_id, orgId));
		await db.delete(schema.goal).where(eq(schema.goal.org_id, orgId));
		await db.insert(schema.goal).values({ org_id: orgId, signatures: 1000, by_date: '2026-01-07' });
		await db.insert(schema.handoff).values({
			org_id: orgId,
			source_key: 'fixture:1',
			source_row: 1,
			person_key: 'email:avery@example.org',
			date: '2025-11-28',
			what_happened: 'Picked up',
			signatures: 140
		});
		const s = await petitionState(db, await group(), NOW);
		// 140 in hand; 140 in the last 14 days is 10 a day; 860 left at 10 a day is 86 days from December 8.
		expect(s.numbers.inHand).toBe(140);
		expect(s.pace.held).toBe(10);
		expect(s.pace.reachDate).toBe('2026-03-04');
		// 860 over 30 days, times 7, to the nearest 10.
		expect(s.pace.perWeek).toBe(200);
		// 1,000 x 10 days elapsed of 40 from the first row to the date.
		expect(s.pace.onPaceToday).toBe(250);
		expect(s.history.at(-1)).toEqual({ date: '2025-12-08', inHand: 140 });
		expect(s.history[0]).toEqual({ date: '2025-11-30', inHand: 140 });
	});

	const sentenceOf = (s: { next7: Parameters<typeof next7Sentence>[0]['next7'] }) => next7Sentence({ next7: s.next7, needed: null });

	test('with no counted bookings, next7 still counts the people booked', async () => {
		await db.update(schema.booking).set({ signatures: null }).where(eq(schema.booking.org_id, orgId));
		const [place] = await db.select().from(schema.place).where(eq(schema.place.org_id, orgId));
		await db.insert(schema.shift).values([
			{ org_id: orgId, source_key: 'fixture:s1', source_row: 1, place_key: place.source_key, date: '2025-12-09', start_time: '10:00', end_time: '12:00', spots: 3 },
			{ org_id: orgId, source_key: 'fixture:s2', source_row: 2, place_key: place.source_key, date: '2025-12-10', start_time: '10:00', end_time: '12:00', spots: 2 }
		]);
		await db.insert(schema.booking).values({
			org_id: orgId,
			source_key: 'fixture:b1',
			source_row: 1,
			person_key: 'email:avery@example.org',
			shift_key: 'fixture:s1',
			state: 'booked',
			signatures: null
		});
		const s = await petitionState(db, await group(), NOW);
		expect(s.perShift).toBe(0);
		for (const d of s.next7) {
			expect(d.booked).toBe(0);
			expect(d.ifFill).toBe(0);
		}
		expect(s.next7.find((d) => d.date === '2025-12-09')).toMatchObject({ people: 1, open: 2, booked: 0 });
		expect(s.next7.find((d) => d.date === '2025-12-10')).toMatchObject({ people: 0, open: 2 });
		expect(sentenceOf(s)).toContain('Wednesday has no one booked yet: 2 open spots.');
		const sentence = sentenceOf(s);
		for (const d of s.next7.filter((d) => d.people > 0)) {
			const name = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long' }).format(new Date(`${d.date}T00:00:00Z`));
			expect(sentence).not.toContain(`${name} has no one booked`);
		}
		expect(sentence).not.toMatch(/about 0\b/);
		expect(sentence).toContain('1 person is booked.');
	});
});

describe('the sheets screens, from the Sheet log', () => {
	// Serial dates: 45981 is Thursday 2025-11-20; 45995 Thursday 2025-12-04; 45997 Saturday 2025-12-06.
	const log = (rows: Record<string, Cell>[]) => {
		const wb = makeWorkbook();
		const head = wb['Sheet log'][0];
		return makeWorkbook({ 'Sheet log': [head, ...rows.map((r) => head.map((h) => r[String(h)] ?? null))] });
	};
	const wb = log([
		{ ID: 'S0010', Circulator: 'Blake Sample', Sheets: 8, 'Who delivers': 'Volunteer picks up' },
		{ ID: 'S0011', Circulator: 'Avery Example', Sheets: 6, 'Delivered on': 45995, 'Who delivers': 'Blake Sample', 'Signatures reported': 20, 'Reported on': 45995 },
		{ ID: 'S0012', Circulator: 'Casey Placeholder', Sheets: 5, 'Delivered on': 45981, 'Who delivers': 'Avery Example' },
		{ ID: 'S0013', Circulator: 'Avery Example', Sheets: 4, 'Delivered on': 45981, 'Picked up on': 45997, 'Who picks up': 'Blake Sample', 'Signatures reported': 30, 'Signatures counted': 28 },
		{ Circulator: 'Devon Testwell', Sheets: 2, 'Delivered on': 45995 }
	]);

	beforeEach(async () => {
		db = await testDb();
		held.db = db;
		orgId = await seededGroup(db, wb);
		await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
	});

	test('a request waits to go out; an out stack is held; an overdue stack needs a pickup; a stack back counts as turned in', async () => {
		const s = await petitionState(db, await group(), NOW);
		// The request: Sheets and no Delivered on.
		expect(s.waiting.map((w) => [w.key, w.personKey, w.sheets, w.whoDelivers])).toEqual([['sheetlog:S0010', 'email:blake@example.org', 8, 'Volunteer picks up']]);
		// Out: six sheets since December 4, due back a week later, with the reported estimate.
		const avery = s.holders.find((h) => h.key === 'email:avery@example.org')!;
		expect(avery).toMatchObject({ sheetsOut: 6, since: '2025-12-04', daysHeld: 4, estimate: 20, estimateAsOf: '2025-12-04', nextPickup: '2025-12-11' });
		expect(avery.delivered).toEqual({ by: 'Blake Sample', date: '2025-12-04' });
		// Back: the stack that came back is in what came back, and its counted signatures are turned in.
		expect(avery.back).toEqual({ sheets: 4, signatures: 28 });
		expect(s.numbers.turnedIn).toBe(28);
		expect(s.numbers.estimate).toBe(20);
		// Overdue: out since November 20 with no Due back, so due November 27; held over 10 days.
		const casey = s.holders.find((h) => h.key === 'email:casey@example.org')!;
		expect(casey).toMatchObject({ sheetsOut: 5, daysHeld: 18, nextPickup: '2025-11-27' });
		expect(s.heldOver10).toBe(1);
		const needs = await petitionNeeds(db, await group(), NOW);
		expect(needs.map((n) => n.id)).toEqual(['petition-deliver:sheetlog:S0010', 'petition-held:email:casey@example.org:2025-11-20']);
	});

	test('a row with no ID still shows on the screens, and is on the Problems list', async () => {
		const s = await petitionState(db, await group(), NOW);
		expect(s.holders.find((h) => h.key === 'email:devon@example.org')?.sheetsOut).toBe(2);
		const problems = await db.select().from(schema.problem).where(eq(schema.problem.org_id, orgId));
		expect(problems.map((p) => [p.tab, p.row_number, p.kind, p.column_name])).toEqual([['Sheet log', 6, 'no-id', 'ID']]);
	});

	test('the reader writes only handoff words the app knows', () => {
		const result = readWorkbook(wb);
		if (!result.ok) throw new Error('did not read');
		for (const h of result.handoffs) expect(Object.values(HANDOFF_KINDS) as string[]).toContain(h.whatHappened);
	});
});

describe('the five handoff kinds', () => {
	const AVERY = 'email:avery@example.org';
	const only = async (what: string, sheets: number | null, signatures: number | null) => {
		await db.delete(schema.handoff).where(eq(schema.handoff.org_id, orgId));
		await db.delete(schema.signature_batch).where(eq(schema.signature_batch.org_id, orgId));
		const row = (n: number, w: string, sh: number | null, sig: number | null) => ({
			org_id: orgId, source_key: `fixture:k${n}`, source_row: n, person_key: AVERY, date: '2025-12-02', what_happened: w, sheets: sh, signatures: sig
		});
		// Ten sheets out first, so a kind that brings sheets back shows in sheets out.
		await db.insert(schema.handoff).values([row(1, 'Dropped off', 10, null), row(2, what, sheets, signatures)]);
		const s = await petitionState(db, await group(), NOW);
		return { out: s.holders.find((h) => h.key === AVERY)?.sheetsOut ?? 0, turnedIn: s.numbers.turnedIn, inHand: s.numbers.inHand };
	};

	test('the kinds and their words', () => {
		expect(HANDOFF_KINDS).toEqual({
			'dropped-off': 'Blank sheets delivered',
			'picked-up': 'Filled sheets picked up',
			'dropped-at-office': 'Filled sheets dropped off',
			'left-at-drop-spot': 'Sheets left at a drop spot',
			'turned-in': 'Turned in to campaign',
			'passed-on': 'Sheets passed to someone else',
			'with-runner': 'Signed sheets with runner',
			'own-from-stock': 'Own shift, from stock'
		});
	});

	test('Dropped off puts sheets out and counts no signatures', async () => {
		expect(await only('Dropped off', 3, 9)).toEqual({ out: 13, turnedIn: 0, inHand: 0 });
	});

	test.each(['Picked up', 'Dropped at the office', 'Left at a drop spot'])('%s brings sheets back and turns signatures in', async (what) => {
		expect(await only(what, 4, 30)).toEqual({ out: 6, turnedIn: 30, inHand: 30 });
	});

	test('Turned in to the Board is a record only: no count changes', async () => {
		expect(await only('Turned in to the Board', 4, 30)).toEqual({ out: 10, turnedIn: 0, inHand: 0 });
	});

	test('other words count as neither, even ones the old matching took', async () => {
		for (const what of ['Gave back', 'Collected', 'Left with neighbor', 'Delivered', 'Sheets back']) expect(await only(what, 4, 30), what).toEqual({ out: 10, turnedIn: 0, inHand: 0 });
	});

	// The workbook's own handoff words, which the reader writes for each Sheet log step.
	test('Blank sheets delivered, from the workbook, puts sheets out and counts no signatures', async () => {
		expect(await only('Blank sheets delivered', 3, 9)).toEqual({ out: 13, turnedIn: 0, inHand: 0 });
	});

	test.each(['Filled sheets picked up', 'Filled sheets dropped off', 'Sheets left at a drop spot'])(
		'%s, from the workbook, brings sheets back and turns signatures in',
		async (what) => {
			expect(await only(what, 4, 30)).toEqual({ out: 6, turnedIn: 30, inHand: 30 });
		}
	);

	test('Turned in to campaign, from the workbook, is a record only: no count changes', async () => {
		expect(await only('Turned in to campaign', 4, 30)).toEqual({ out: 10, turnedIn: 0, inHand: 0 });
	});

	test('the old app words still count as before', async () => {
		expect(await only('Dropped off', 3, 9)).toEqual({ out: 13, turnedIn: 0, inHand: 0 });
		for (const what of ['Picked up', 'Dropped at the office', 'Left at a drop spot']) expect(await only(what, 4, 30), what).toEqual({ out: 6, turnedIn: 30, inHand: 30 });
	});

	test('a holder from the workbook words shows with the sheets still out and the day they went out', async () => {
		await db.delete(schema.handoff).where(eq(schema.handoff.org_id, orgId));
		const row = (n: number, date: string, w: string, sh: number, sig: number | null) => ({
			org_id: orgId, source_key: `fixture:w${n}`, source_row: n, person_key: AVERY, date, what_happened: w, sheets: sh, signatures: sig
		});
		await db.insert(schema.handoff).values([
			row(1, '2025-11-20', 'Blank sheets delivered', 12, null),
			row(2, '2025-11-25', 'Filled sheets picked up', 5, 80)
		]);
		const h = (await petitionState(db, await group(), NOW)).holders.find((x) => x.key === AVERY);
		expect(h?.sheetsOut).toBe(7);
		expect(h?.since).toBe('2025-11-20');
		expect(h?.back).toEqual({ sheets: 5, signatures: 80 });
	});

	test('the table ignores case and spaces at the ends, as a typed cell may have them', async () => {
		expect(await only('  picked UP ', 4, 30)).toEqual({ out: 6, turnedIn: 30, inHand: 30 });
	});

	test('inHandOn uses the same table', () => {
		const rows = [
			{ date: '2025-12-01', what_happened: 'Left at a drop spot', signatures: 10 },
			{ date: '2025-12-01', what_happened: 'Turned in to the Board', signatures: 99 },
			{ date: '2025-12-01', what_happened: 'Turned in to campaign', signatures: 99 },
			{ date: '2025-12-01', what_happened: 'Gave back', signatures: 99 }
		];
		expect(inHandOn([], rows, '2025-12-02')).toBe(10);
	});

	test('logHandoff writes each kind with its words', async () => {
		// Passed-on names a second person and writes two rows: its own test below.
		for (const [kind, words] of Object.entries(HANDOFF_KINDS).filter(([k]) => k !== 'passed-on')) {
			const done = await logHandoff(db, orgId, 'o', { personKey: AVERY, date: '2025-12-05', kind: kind as keyof typeof HANDOFF_KINDS, other: '', sheets: 2, signatures: null, where: null });
			expect(done?.words).toBe(`Saved. Handoff logged for Avery E.: ${words}, 2 sheets.`);
		}
		const rows = (await db.select().from(schema.handoff)).filter((h) => h.source_key.startsWith('app:'));
		expect(rows.map((r) => r.what_happened).sort()).toEqual(Object.values(HANDOFF_KINDS).filter((w) => w !== HANDOFF_KINDS['passed-on']).sort());
	});
});

describe('the Log a handoff page', () => {
	const AVERY = 'email:avery@example.org';
	const text = (body: string) => body.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<!--[^>]*-->/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
	/** Every key prefix the app makes: a person's, and the app's own records. */
	const KEY = /\b(email|phone|name|app):/;
	/** What a person can see or pick: option values, the values of fields that are not hidden, and the text. */
	const seen = (body: string) => [
		...[...body.matchAll(/<option[^>]*value="([^"]*)"/g)].map((m) => m[1]),
		...[...body.matchAll(/<input(?![^>]*type="hidden")[^>]*value="([^"]*)"/g)].map((m) => m[1]),
		text(body)
	];

	beforeEach(async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(NOW);
		// Avery's stack still out (S0002) reports 70; the stack that is back carries none.
		await db.update(schema.sheet_request).set({ signatures_on_hand: 70 }).where(eq(schema.sheet_request.source_key, 'sheetlog:S0002'));
	});
	afterEach(() => vi.useRealTimers());

	const loadAt = async (path: string) => handoffRoute.load(await eventFor(db, orgId, { path }));
	const page = async (path: string, form: unknown = null) => render(handoffPage as never, { props: { data: await loadAt(path), form } as never }).body;
	const act = async (name: 'review' | 'edit' | 'save', form: Record<string, string>) =>
		outcome(async () => handoffRoute.actions[name](await eventFor(db, orgId, { path: '/petition/handoff', form })));
	const full = { person: 'Avery Example', what: 'left-at-drop-spot', date: '2025-12-05', sheets: '4', signatures: '31', where: 'Example Library desk', other: 'Blake Sample' };

	test('a link with the key: the name as text, what they hold, and Change person', async () => {
		const body = await page(`/petition/handoff?person=${encodeURIComponent(AVERY)}`);
		expect(text(body)).toContain('Whose sheets: Avery Example . Has 6 sheets out, about 70 signatures.');
		expect(text(body)).toContain('Change person');
		expect(body).toContain(`<input type="hidden" name="personKey" value="${AVERY}"`);
		expect(body).not.toMatch(/list="people-names"/);
		for (const x of seen(body)) expect(x).not.toMatch(KEY);
	});

	test('someone who holds no sheets, and someone with no estimate', async () => {
		const blake = (await loadAt('/petition/handoff?person=email%3Ablake%40example.org')) as { start: { holds: string } };
		expect(blake.start.holds).toBe('Has no sheets out');
		const casey = (await loadAt('/petition/handoff?person=email%3Acasey%40example.org')) as { start: { holds: string } };
		expect(casey.start.holds).toBe('Has 5 sheets out');
	});

	test('one picker, by name: no option value or visible field holds a key', async () => {
		const body = await page('/petition/handoff');
		expect(body.match(/list="people-names"/g)).toHaveLength(1);
		expect(body.match(/Whose sheets\?/g)).toHaveLength(1);
		expect(body).toContain('<option value="Avery Example">');
		for (const x of seen(body)) expect(x).not.toMatch(KEY);
	});

	test('the handoff form opens with the kind chosen', async () => {
		for (const kind of ['picked-up', 'dropped-off', 'passed-on']) {
			const r = (await loadAt(`/petition/handoff?person=${encodeURIComponent(AVERY)}&kind=${kind}`)) as { start: { what: string; personKey: string } };
			expect(r.start.what).toBe(kind);
			expect(r.start.personKey).toBe(AVERY);
		}
		const body = await page(`/petition/handoff?person=${encodeURIComponent(AVERY)}&kind=picked-up`);
		expect(body).toMatch(/name="what" value="picked-up" checked/);
	});

	test('an unknown kind is ignored', async () => {
		for (const kind of ['wipe', 'constructor', '']) {
			const r = (await loadAt(`/petition/handoff?person=${encodeURIComponent(AVERY)}&kind=${kind}`)) as { start: { what: string } };
			expect(r.start.what).toBe('');
		}
		expect(await page('/petition/handoff?kind=wipe')).not.toMatch(/name="what"[^>]*checked/);
	});

	test('passed-on moves sheets from one holder to another and keeps sheets out the same', async () => {
		const out = async () => {
			const s = await petitionState(db, await group(), NOW);
			return { avery: s.holders.find((h) => h.key === AVERY)?.sheetsOut, casey: s.holders.find((h) => h.key === 'email:casey@example.org')?.sheetsOut, all: s.holders.reduce((n, h) => n + h.sheetsOut, 0), turnedIn: s.numbers.turnedIn };
		};
		const before = await out();
		const [casey] = await db.select().from(schema.person).where(eq(schema.person.source_key, 'email:casey@example.org'));
		const form = { person: 'Avery Example', personKey: AVERY, what: 'passed-on', date: '2025-12-05', sheets: '2', other: casey.name ?? '' };
		const review = (await act('review', form)).returned as { review: { sentence: string } };
		expect(review.review.sentence).toBe(`Avery E.: Sheets passed to someone else, 2 sheets, on Friday, December 5, with ${casey.name}.`);
		expect((await act('save', form)).thrown).toMatchObject({ status: 303 });
		const after = await out();
		expect(after.avery).toBe(before.avery! - 2);
		expect(after.casey).toBe(before.casey! + 2);
		expect(after.all).toBe(before.all);
		// Signatures do not count as turned in: the sheets only changed hands.
		expect(after.turnedIn).toBe(before.turnedIn);
	});

	test('a kind that is an inherited property name is refused and nothing is written', async () => {
		const mine = async () => (await db.select().from(schema.handoff)).filter((h) => h.source_key.startsWith('app:')).length;
		const before = await mine();
		for (const what of ['constructor', 'toString', '__proto__']) {
			const r = await act('save', { ...full, personKey: AVERY, what });
			expect(r.returned).toMatchObject({ status: 400, data: { error: 'Pick what happened.' } });
		}
		expect(await mine()).toBe(before);
	});

	test('a pass larger than the giver holds is refused and nothing is written; the whole stack is fine', async () => {
		const mine = async () => (await db.select().from(schema.handoff)).filter((h) => h.source_key.startsWith('app:')).length;
		const before = await mine();
		const form = { person: 'Avery Example', personKey: AVERY, what: 'passed-on', date: '2025-12-05', sheets: '7', other: 'Casey Placeholder' };
		for (const name of ['review', 'save'] as const) {
			const r = await act(name, form);
			expect(r.returned).toMatchObject({ status: 400, data: { error: 'Avery Example has 6 sheets. Pass 6 or fewer.' } });
		}
		expect(await mine()).toBe(before);
		expect((await act('save', { ...form, sheets: '6' })).thrown).toMatchObject({ status: 303 });
		expect(await mine()).toBe(before + 2);
	});

	test('a pass with signatures entered stores them on the giver row', async () => {
		const [casey] = await db.select().from(schema.person).where(eq(schema.person.source_key, 'email:casey@example.org'));
		const form = { person: 'Avery Example', personKey: AVERY, what: 'passed-on', date: '2025-12-05', sheets: '2', signatures: '12', other: casey.name ?? '' };
		expect((await act('save', form)).thrown).toMatchObject({ status: 303 });
		const rows = (await db.select().from(schema.handoff)).filter((h) => h.source_key.startsWith('app:'));
		expect(rows.find((r) => r.person_key === AVERY)).toMatchObject({ what_happened: HANDOFF_KINDS['passed-on'], signatures: 12 });
		expect(rows.find((r) => r.person_key === 'email:casey@example.org')?.signatures).toBeNull();
	});

	test('the exported Sheet log gives each person the same sheets out after a pass, and notes who it came from', async () => {
		const outPer = async () => {
			const lines = sheetLogLines(await db.select().from(schema.sheet_request), await db.select().from(schema.handoff));
			const per = new Map<string, number>();
			for (const l of lines) per.set(l.personKey, (per.get(l.personKey) ?? 0) + (l.deliveredOn ? (l.sheets ?? 0) : 0) - (l.pickedUpOn ? (l.sheets ?? 0) : 0));
			return per;
		};
		const before = await outPer();
		const [casey] = await db.select().from(schema.person).where(eq(schema.person.source_key, 'email:casey@example.org'));
		const done = await logHandoff(db, orgId, 'o', { personKey: AVERY, date: '2025-12-05', kind: 'passed-on', other: '', sheets: 2, signatures: 12, where: null, toKey: 'email:casey@example.org' });
		expect(done).not.toBeNull();
		const after = await outPer();
		expect(after.get(AVERY)).toBe(before.get(AVERY)! - 2);
		expect(after.get('email:casey@example.org')).toBe((before.get('email:casey@example.org') ?? 0) + 2);
		const lines = sheetLogLines(await db.select().from(schema.sheet_request), await db.select().from(schema.handoff));
		expect(lines.find((l) => l.personKey === 'email:casey@example.org' && l.deliveredOn === '2025-12-05')?.notes).toBe('Passed from Avery Example');
		// The pass sends no signatures to the workbook as turned in.
		expect(lines.filter((l) => l.personKey === AVERY && l.whoPicksUp === casey.name).map((l) => l.signaturesCounted)).toEqual([null]);
	});

	test('passed-on needs a holder to pass to, from the list, and a count', async () => {
		const form = { person: 'Avery Example', personKey: AVERY, what: 'passed-on', date: '2025-12-05', sheets: '2', other: 'Nobody Known' };
		for (const bad of [{ other: '' }, { other: 'Nobody Known' }, { other: 'Avery Example' }, { sheets: '' }, { sheets: '0' }]) {
			const r = (await act('save', { ...form, ...bad })).returned as { status: number };
			expect(r.status, JSON.stringify(bad)).toBe(400);
		}
		expect((await db.select().from(schema.handoff)).filter((h) => h.source_key.startsWith('app:'))).toEqual([]);
	});

	test('every kind is offered but the runner\'s own, none chosen for you', async () => {
		const body = await page('/petition/handoff');
		const runnerOnly: string[] = [HANDOFF_KINDS['with-runner'], HANDOFF_KINDS['own-from-stock']];
		for (const words of Object.values(HANDOFF_KINDS)) {
			if (runnerOnly.includes(words)) expect(text(body)).not.toContain(words);
			else expect(text(body)).toContain(words);
		}
		expect(body).not.toMatch(/name="what"[^>]*checked/);
		// A link naming a runner's kind chooses nothing.
		expect(await page('/petition/handoff?kind=with-runner')).not.toMatch(/name="what"[^>]*checked/);
	});

	test('Check gives the summary before Save, with the name as text; Save writes it', async () => {
		const review = await act('review', full);
		const r = review.returned as { review: { sentence: string }; values: { personKey: string } };
		expect(r.review.sentence).toBe('Avery E.: Sheets left at a drop spot, 4 sheets and 31 signatures, on Friday, December 5, with Blake Sample, at Example Library desk.');
		expect(r.values.personKey).toBe(AVERY);
		const body = await page('/petition/handoff', r);
		expect(text(body)).toContain('Avery Example. Has 6 sheets out, about 70 signatures.');
		expect(text(body).indexOf(r.review.sentence)).toBeLessThan(text(body).indexOf('Save the handoff'));
		expect(body.match(/class="key key-primary"/g)).toHaveLength(1);
		expect((await page('/petition/handoff')).match(/class="key key-primary"/g)).toHaveLength(1);
		for (const x of seen(body)) expect(x).not.toMatch(KEY);
		expect((await db.select().from(schema.handoff)).filter((h) => h.source_key.startsWith('app:'))).toEqual([]);
		// Save posts what the review page carries: the hidden key and the fields.
		const saved = await act('save', { ...full, personKey: AVERY, person: 'Avery Example' });
		expect(saved.thrown).toMatchObject({ status: 303 });
		const [row] = (await db.select().from(schema.handoff)).filter((h) => h.source_key.startsWith('app:'));
		expect(row).toMatchObject({ person_key: AVERY, what_happened: 'Sheets left at a drop spot', sheets: 4, signatures: 31, where_text: 'Example Library desk' });
	});

	test('a duplicate name is told apart, and resolves to the person meant', async () => {
		await db.insert(schema.person).values({ org_id: orgId, source_key: 'email:avery.two@example.org', source_row: 99, name: 'Avery Example', email: 'avery.two@example.org' });
		const body = await page('/petition/handoff');
		expect(body).toContain('<option value="Avery Example (avery@example.org)">');
		expect(body).toContain('<option value="Avery Example (avery.two@example.org)">');
		for (const x of seen(body)) expect(x).not.toMatch(KEY);
		const r = (await act('review', { ...full, person: 'Avery Example (avery.two@example.org)' })).returned as { values: { personKey: string } };
		expect(r.values.personKey).toBe('email:avery.two@example.org');
		// The bare name is two people now, so it does not resolve.
		const bare = (await act('review', full)).returned as { status: number; data: { error: string } };
		expect(bare.data.error).toBe('No one by that name. Pick a name from the list.');
	});

	test('an unknown name: the error, and every other field kept', async () => {
		const r = (await act('review', { ...full, person: 'Nobody Known' })).returned as { status: number; data: { error: string; values: Record<string, string> } };
		expect(r.status).toBe(400);
		expect(r.data.error).toBe('No one by that name. Pick a name from the list.');
		const body = await page('/petition/handoff', r.data);
		expect(text(body)).toContain('No one by that name. Pick a name from the list.');
		expect(body).toMatch(/<input id="person"[^>]*value="Nobody Known"/);
		expect(body).toMatch(/name="what" value="left-at-drop-spot" checked/);
		for (const [id, value] of [['date', '2025-12-05'], ['sheets', '4'], ['signatures', '31'], ['where', 'Example Library desk'], ['other', 'Blake Sample']])
			expect(body, id).toMatch(new RegExp(`<input id="${id}"[^>]*value="${value}"`));
		expect((await act('save', { ...full, person: 'Nobody Known' })).returned).toMatchObject({ status: 400 });
	});

	test('what happened, missing or unknown: Pick what happened.', async () => {
		for (const what of ['', 'Gave back']) {
			const r = (await act('review', { ...full, what })).returned as { data: { error: string; values: { sheets: string } } };
			expect(r.data.error).toBe('Pick what happened.');
			expect(r.data.values.sheets).toBe('4');
			expect((await act('save', { ...full, personKey: AVERY, what })).returned).toMatchObject({ status: 400 });
		}
		expect((await db.select().from(schema.handoff)).filter((h) => h.source_key.startsWith('app:'))).toEqual([]);
	});

	test('in every state the first submit button is the primary, so Enter runs Check or Save', async () => {
		const firstSubmit = (body: string) => {
			const forms = [...body.matchAll(/<form[^>]*method="POST"[^>]*>([\s\S]*?)<\/form>/g)].map((m) => m[1]);
			expect(forms).toHaveLength(1);
			return forms[0].match(/<button(?![^>]*type="button")[^>]*>[\s\S]*?<\/button>/)?.[0] ?? '';
		};
		const review = (await act('review', full)).returned;
		const unknown = (await act('review', { ...full, person: 'Nobody Known' })).returned as { data: unknown };
		const states: [string, string, string][] = [
			['empty', await page('/petition/handoff'), 'Check the handoff'],
			['person found', await page(`/petition/handoff?person=${encodeURIComponent(AVERY)}`), 'Check the handoff'],
			['unknown name', await page('/petition/handoff', unknown.data), 'Check the handoff'],
			['review', await page('/petition/handoff', review), 'Save the handoff']
		];
		for (const [name, body, words] of states) {
			const first = firstSubmit(body);
			expect(first, name).toContain('class="key key-primary"');
			expect(first, name).toContain(words);
		}
		// Change person is still offered once a person is found.
		expect(states[1][1]).toContain('Change person');
	});

	test('Change person keeps the other fields and brings the picker back', async () => {
		const r = (await act('edit', { ...full, personKey: AVERY, change: 'person' })).returned as { values: Record<string, string> };
		expect(r.values.personKey).toBe('');
		const body = await page('/petition/handoff', r);
		expect(body).toMatch(/list="people-names"/);
		expect(body).toMatch(/<input id="sheets"[^>]*value="4"/);
	});
});

describe('Plan a run', () => {
	// Blake's Sheet log row is a request waiting to go out.
	const BLAKE = 'email:blake@example.org';
	beforeEach(async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2025-12-04T15:00:00Z'));
		// Blake asked on Tuesday, December 2.
		await db.update(schema.sheet_request).set({ date_asked: '2025-12-02' }).where(eq(schema.sheet_request.person_key, BLAKE));
	});
	afterEach(() => vi.useRealTimers());

	test('a delivery shows the request and prefills its sheets', async () => {
		const data = (await planRoute.load(await eventFor(db, orgId, { path: `/petition/plan?kind=delivery&person=${encodeURIComponent(BLAKE)}` }))) as { asked: string | null; sheets: number | null };
		// A Sheet log request keeps its own words; Blake's shift today follows them.
		expect(data.asked).toBe('Asked for 8 sheets on Tuesday. Shift Thu Dec 4');
		expect(data.sheets).toBe(8);
		const body = render(planPage as never, { props: { data, form: null } as never }).body;
		expect(body).toContain('Asked for 8 sheets on Tuesday. Shift Thu Dec 4.');
		expect(body).toMatch(/<input id="sheets"[^>]*value="8"/);
	});

	test('with no request: no line, nothing prefilled', async () => {
		await db.delete(schema.sheet_request).where(eq(schema.sheet_request.person_key, BLAKE));
		const data = (await planRoute.load(await eventFor(db, orgId, { path: `/petition/plan?kind=delivery&person=${encodeURIComponent(BLAKE)}` }))) as { asked: string | null; sheets: number | null };
		expect(data.asked).toBeNull();
		expect(data.sheets).toBeNull();
	});
});

describe('a drop-off planned from its open run (G8, PF13)', () => {
	const CASEY = 'email:casey@example.org';
	const ALEX = 'email:alex@example.org';
	const DROP = { has: 'dropoff' as const, sheets: 40, deliverTo: '12 Sample St NE', wantBy: '2025-12-10', pickupAt: null };

	async function openRun() {
		await forOrg(db, orgId).insert(schema.person, { source_key: ALEX, source_row: 0, name: 'Alex Sample', can_run_sheets: true });
		const bookings = (await forOrg(db, orgId).select(schema.booking, eq(schema.booking.person_key, CASEY))).filter((b) => schema.HOLDS_SPOT.includes(b.state));
		const r = await saveSheetPlan(db, orgId, 'o', bookings.map((b) => b.source_key), DROP, { now: NOW });
		expect(r.ok).toBe(true);
		const [run] = await forOrg(db, orgId).select(schema.sheet_run, eq(schema.sheet_run.person_key, CASEY));
		return run;
	}

	test('moved: planning the drop-off fills the open run', async () => {
		const run = await openRun();
		const r = await outcome(async () =>
			planRoute.actions.default(
				await eventFor(db, orgId, {
					path: `/petition/plan?fill=${run.id}`,
					form: { kind: 'delivery', person: CASEY, runner: ALEX, date: '2025-12-11', sheets: '40', how: 'knows', runId: run.id }
				})
			)
		);
		expect(r.thrown).toMatchObject({ status: 303 });
		const runs = await forOrg(db, orgId).select(schema.sheet_run, eq(schema.sheet_run.person_key, CASEY));
		expect(runs).toHaveLength(1);
		expect(runs[0]).toMatchObject({ id: run.id, runner: 'Alex Sample', runner_key: ALEX, date: '2025-12-11' });
		const plans = await forOrg(db, orgId).select(schema.sheet_plan, eq(schema.sheet_plan.person_key, CASEY));
		expect(plans.length).toBe(2);
		expect(plans.map((p) => [p.giver_kind, p.giver, p.giver_day])).toEqual([
			['runner', ALEX, '2025-12-11'],
			['runner', ALEX, '2025-12-11']
		]);
	});

	test('one Undo empties the run and clears the giver', async () => {
		const run = await openRun();
		const done = await planRun(db, orgId, 'o', { kind: 'delivery', personKey: CASEY, runner: 'Alex Sample', runnerKey: ALEX, date: '2025-12-11', where: null, sheets: 40, runnerKnows: false, runId: run.id });
		if (!done?.ok) throw new Error('the run was not planned');
		expect(done.id).toBe(run.id);
		expect(await undo(db, orgId, done.change, 'o')).toMatchObject({ ok: true });
		const [back] = await forOrg(db, orgId).select(schema.sheet_run, eq(schema.sheet_run.id, run.id));
		expect(back).toMatchObject({ runner: null, runner_key: null, date: '2025-12-10' });
		const plans = await forOrg(db, orgId).select(schema.sheet_plan, eq(schema.sheet_plan.person_key, CASEY));
		expect(plans.every((p) => p.giver_kind === null && p.assigned_at === null)).toBe(true);
	});

	test('a run that is not the person\'s open run is refused', async () => {
		const run = await openRun();
		await forOrg(db, orgId).update(schema.sheet_run, { runner: 'Blake Sample' }, eq(schema.sheet_run.id, run.id));
		expect(await planRun(db, orgId, 'o', { kind: 'delivery', personKey: CASEY, runner: 'Alex Sample', runnerKey: ALEX, date: '2025-12-11', where: null, sheets: 40, runnerKnows: false, runId: run.id })).toBeNull();
		expect(await planRun(db, orgId, 'o', { kind: 'delivery', personKey: 'email:blake@example.org', runner: 'Alex Sample', runnerKey: ALEX, date: '2025-12-11', where: null, sheets: 40, runnerKnows: false, runId: run.id })).toBeNull();
	});
});

describe('sheets to distribute, the delivery gate, and Updates (8.3, 8.4, S2, G20)', () => {
	// NOW is Monday, December 8, 10 am in New York.
	const ROBIN = 'email:robin@example.org';
	const BLAKE = 'email:blake@example.org';
	const MARKET = 'place:example market';
	// The routes read the clock: hold it at NOW.
	beforeEach(() => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(NOW);
	});
	afterEach(() => vi.useRealTimers());

	async function addRobin(over: Partial<typeof schema.person.$inferInsert> = {}) {
		await forOrg(db, orgId).insert(schema.person, { source_key: ROBIN, source_row: 0, name: 'Robin Example', phone: '202-555-0199', ...over });
	}

	/** A booking on a morning shift at Example Market, the shift made when it is not there yet. */
	async function booking(personKey: string, date: string, state: 'pencilled' | 'booked' | 'confirmed' = 'booked') {
		const shiftKey = `shift:${MARKET}:${date}:09:00-12:00`;
		const scoped = forOrg(db, orgId);
		if ((await scoped.select(schema.shift, eq(schema.shift.source_key, shiftKey))).length === 0)
			await scoped.insert(schema.shift, { source_key: shiftKey, source_row: 0, date, start_time: '09:00', end_time: '12:00', spots: 3, place_key: MARKET });
		const key = `booking:${personKey}:${date}`;
		await scoped.insert(schema.booking, { source_key: key, source_row: 0, person_key: personKey, shift_key: shiftKey, state });
		return key;
	}

	test('sheets to distribute lists the next 7 days, pencilled included, soonest first, red within 3', async () => {
		await addRobin();
		const fri = await booking(ROBIN, '2025-12-12', 'pencilled');
		const tue = await booking(ROBIN, '2025-12-09');
		const mon = await booking(ROBIN, '2025-12-15', 'confirmed');
		await booking(ROBIN, '2025-12-16');
		// Blake's Wednesday shift has a giver named, so it is arranged.
		const wed = await booking(BLAKE, '2025-12-10');
		await saveSheetPlan(db, orgId, 'o', [wed], { has: 'pickup', sheets: 10, deliverTo: null, wantBy: null, pickupAt: 'Office front desk' }, { now: NOW });
		await forOrg(db, orgId).update(schema.sheet_plan, { giver_kind: 'member', giver: 'dana@example.org', assigned_at: NOW }, eq(schema.sheet_plan.booking_key, wed));

		const s = await petitionState(db, await group(), NOW);
		expect(s.toArrange.map((r) => [r.bookingKey, r.late])).toEqual([
			[tue, true],
			[fri, false],
			[mon, false]
		]);
		expect(s.toArrange[0]).toMatchObject({ personKey: ROBIN, name: 'Robin Example', shift: 'Tuesday at Example Market', tag: { words: 'Shift soon, no sheets', tone: 'act' }, returnLine: null, gaps: [] });
		expect(s.toArrange[1].tag).toEqual({ words: 'No sheets assigned', tone: 'ask' });
	});

	test('planning a delivery with no address is refused and says what is missing', async () => {
		await addRobin();
		const r = await planRun(db, orgId, 'o', { kind: 'delivery', personKey: ROBIN, runner: 'Alex Sample', runnerKey: null, date: '2025-12-10', where: null, sheets: 20, runnerKnows: true });
		expect(r).toEqual({ ok: false, why: 'Not yet: Robin has no address on file. Add it, or ask Robin.' });
		expect(await forOrg(db, orgId).select(schema.sheet_run, eq(schema.sheet_run.person_key, ROBIN))).toEqual([]);
		// The count comes first, then the phone or email.
		const none = await planRun(db, orgId, 'o', { kind: 'delivery', personKey: ROBIN, runner: 'Alex Sample', runnerKey: null, date: '2025-12-10', where: '12 Sample St NE', sheets: null, runnerKnows: true });
		expect(none).toEqual({ ok: false, why: 'Not yet: Robin has no sheet count. Add it, or ask Robin.' });
		await forOrg(db, orgId).update(schema.person, { phone: null }, eq(schema.person.source_key, ROBIN));
		const reach = await planRun(db, orgId, 'o', { kind: 'delivery', personKey: ROBIN, runner: 'Alex Sample', runnerKey: null, date: '2025-12-10', where: '12 Sample St NE', sheets: 20, runnerKnows: true });
		expect(reach).toEqual({ ok: false, why: 'Not yet: Robin has no phone or email on file. Add it, or ask Robin.' });
		// A pickup is never gated.
		expect(await planRun(db, orgId, 'o', { kind: 'pickup', personKey: ROBIN, runner: 'Alex Sample', runnerKey: null, date: '2025-12-10', where: null, sheets: null, runnerKnows: true })).toMatchObject({ ok: true });
	});

	test('the plan form shows the refusal', async () => {
		await addRobin();
		const r = await outcome(async () =>
			planRoute.actions.default(await eventFor(db, orgId, { form: { kind: 'delivery', person: ROBIN, other: 'Alex Sample', date: '2025-12-10', sheets: '20', how: 'knows' } }))
		);
		expect(r.returned).toMatchObject({ status: 400, data: { error: 'Not yet: Robin has no address on file. Add it, or ask Robin.' } });
	});

	test('logging a handoff with no address is saved and flagged on the person page', async () => {
		await addRobin();
		const done = await logHandoff(db, orgId, 'o', { personKey: ROBIN, date: '2025-12-08', kind: 'dropped-off', other: 'Alex Sample', sheets: 10, signatures: null, where: null });
		expect(done).toMatchObject({ words: 'Saved. Handoff logged for Robin E.: Blank sheets delivered, 10 sheets.' });
		expect(await forOrg(db, orgId).select(schema.handoff, eq(schema.handoff.person_key, ROBIN))).toHaveLength(1);
		const path = `/people/${encodeURIComponent(ROBIN)}`;
		const data = await personRoute.load(await eventFor(db, orgId, { path, params: { key: ROBIN } }));
		expect(data).toMatchObject({ gaveWithGap: 'Gave sheets with no address on file' });
		const body = render(personPage as never, { props: { data, form: null } as never }).body;
		expect(body).toContain('Gave sheets with no address on file');
		// With the address on file, the flag goes.
		await forOrg(db, orgId).update(schema.person, { home_address: '12 Sample St NE' }, eq(schema.person.source_key, ROBIN));
		expect(await personRoute.load(await eventFor(db, orgId, { path, params: { key: ROBIN } }))).toMatchObject({ gaveWithGap: null });
	});

	test('a missing return plan does not block a delivery', async () => {
		await addRobin({ home_address: '12 Sample St NE' });
		const tue = await booking(ROBIN, '2025-12-09');
		await saveSheetPlan(db, orgId, 'o', [tue], { has: 'dropoff', sheets: 20, deliverTo: '12 Sample St NE', wantBy: null, pickupAt: null }, { now: NOW });
		await forOrg(db, orgId).update(schema.sheet_plan, { return_how: null, return_where: null }, eq(schema.sheet_plan.booking_key, tue));
		const s = await petitionState(db, await group(), NOW);
		expect(s.toArrange[0]).toMatchObject({ bookingKey: tue, returnLine: null, gaps: [] });
		const sheetsBody = async () =>
			render(sheetsPage as never, { props: { data: await sheetsRoute.load(await eventFor(db, orgId, { path: '/petition/sheets' })), form: null } as never }).body;
		expect(await sheetsBody()).toContain('No return plan yet');
		const [run] = await forOrg(db, orgId).select(schema.sheet_run, eq(schema.sheet_run.person_key, ROBIN));
		const done = await planRun(db, orgId, 'o', { kind: 'delivery', personKey: ROBIN, runner: 'Alex Sample', runnerKey: null, date: '2025-12-09', where: null, sheets: 20, runnerKnows: true, runId: run.id });
		expect(done).toMatchObject({ ok: true, id: run.id });
		// The delivery shows it in amber.
		expect(await sheetsBody()).toMatch(/Alex Sample, Tue, Dec 9[\s\S]*?No return plan yet/);
	});

	test('sheets-none replaces petition-deliver for a person with a booking', async () => {
		// Blake asked for sheets (the Sheet log's waiting row); a moved group plans it in the app.
		let items = await petitionNeeds(db, await group(), NOW);
		expect(items.some((i) => i.id.startsWith('petition-deliver:') && i.who === 'Blake S.')).toBe(true);
		const wed = await booking(BLAKE, '2025-12-10');
		items = await petitionNeeds(db, await group(), NOW);
		expect(items.some((i) => i.id.startsWith('petition-deliver:'))).toBe(false);
		const none = items.find((i) => i.id === `sheets-none:${wed}`);
		expect(none).toMatchObject({ kind: 'sheets', words: 'Blake has no sheets assigned for Wednesday at Example Market.', late: true });
		expect(none!.actions.map((a) => a.label)).toEqual(['Ask Blake about sheets', 'Answer for Blake']);
		expect(none!.actions[0]).toMatchObject({ href: `/messages?only=${encodeURIComponent(`sheets:${wed}`)}&from=%2Fupdates` });
		expect(none!.actions[1]).toMatchObject({ href: `/people/${encodeURIComponent(BLAKE)}/sheets?booking=${encodeURIComponent(wed)}&from=%2Fupdates` });
	});

	test('synced: a waiting Sheet log request with Who delivers filled is planned', async () => {
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		const blakeAsked = (items: { id: string; who?: string }[]) => items.some((i) => i.id.startsWith('petition-deliver:') && i.who === 'Blake S.');
		// Blake's waiting row names Who delivers.
		expect(blakeAsked(await petitionNeeds(db, await group(), NOW))).toBe(false);
		// With Who delivers empty, its Plan to deliver (read from the Sheet log) still plans it.
		await db.update(schema.sheet_request).set({ who_delivers: null }).where(eq(schema.sheet_request.person_key, BLAKE));
		expect(blakeAsked(await petitionNeeds(db, await group(), NOW))).toBe(false);
		// A waiting request with neither still needs you.
		await addRobin();
		await forOrg(db, orgId).insert(schema.sheet_request, { source_key: 'app:robin', source_row: 0, person_key: ROBIN, volunteer: 'Robin Example', delivered: false, sheets_needed: 10 });
		expect((await petitionNeeds(db, await group(), NOW)).some((i) => i.id === 'petition-deliver:app:robin')).toBe(true);
		// A moved group does not read the Sheet log's words as a plan.
		await db.update(schema.org).set({ mode: 'moved' }).where(eq(schema.org.id, orgId));
		await db.update(schema.sheet_request).set({ who_delivers: 'Alex Sample' }).where(eq(schema.sheet_request.person_key, BLAKE));
		expect(blakeAsked(await petitionNeeds(db, await group(), NOW))).toBe(true);
	});

	test('a Has sheets claim with none on record is an Updates item, never a handoff', async () => {
		await addRobin({ home_address: '12 Sample St NE' });
		const tue = await booking(ROBIN, '2025-12-09');
		const fri = await booking(ROBIN, '2025-12-12');
		await saveSheetPlan(db, orgId, 'o', [tue, fri], { has: 'have', sheets: 20, deliverTo: null, wantBy: null, pickupAt: null }, { now: NOW });
		const items = (await petitionNeeds(db, await group(), NOW)).filter((i) => i.kind === 'sheets');
		expect(items.map((i) => i.id)).toEqual([`sheets-unlogged:${ROBIN}`]);
		expect(items[0].words).toBe('Robin says they have about 20 sheets. None are on the record.');
		expect(items[0].actions.map((a) => a.label)).toEqual(['Yes, Robin has 20', "See Robin's details"]);
		expect(items[0].actions[0]).toMatchObject({ post: '/petition/giver?/own', fields: { person: ROBIN, count: '20', from: '/updates' } });
		expect(await forOrg(db, orgId).select(schema.handoff, eq(schema.handoff.person_key, ROBIN))).toEqual([]);
		// Only the organizer's press puts the sheets on the record (5.4, P1).
		const r = await outcome(async () => giverRoute.actions.own(await eventFor(db, orgId, { form: { person: ROBIN, count: '20', from: '/updates', back: '/updates' } })));
		expect(r.thrown).toMatchObject({ status: 303, location: '/updates' });
		expect(await forOrg(db, orgId).select(schema.handoff, eq(schema.handoff.person_key, ROBIN))).toHaveLength(1);
		expect((await petitionNeeds(db, await group(), NOW)).filter((i) => i.kind === 'sheets')).toEqual([]);
	});
});

describe('Task 8 fix round 1', () => {
	const ROBIN = 'email:robin@example.org';
	const ALEX = 'email:alex@example.org';
	const MARKET = 'place:example market';
	// The routes read the clock: hold it at NOW.
	beforeEach(() => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(NOW);
	});
	afterEach(() => vi.useRealTimers());

	const addRobin = () => forOrg(db, orgId).insert(schema.person, { source_key: ROBIN, source_row: 0, name: 'Robin Example', phone: '202-555-0199', home_address: '12 Sample St NE' });
	async function booking(personKey: string, date: string) {
		const shiftKey = `shift:${MARKET}:${date}:09:00-12:00`;
		const scoped = forOrg(db, orgId);
		if ((await scoped.select(schema.shift, eq(schema.shift.source_key, shiftKey))).length === 0)
			await scoped.insert(schema.shift, { source_key: shiftKey, source_row: 0, date, start_time: '09:00', end_time: '12:00', spots: 3, place_key: MARKET });
		const key = `booking:${personKey}:${date}`;
		await scoped.insert(schema.booking, { source_key: key, source_row: 0, person_key: personKey, shift_key: shiftKey, state: 'booked' });
		return key;
	}
	const drop = { has: 'dropoff' as const, sheets: 20, deliverTo: '12 Sample St NE', wantBy: null, pickupAt: null };

	test('G20: a moved drop-off with an open run is one item, sheets-none, not petition-runner too', async () => {
		await addRobin();
		const tue = await booking(ROBIN, '2025-12-09');
		await saveSheetPlan(db, orgId, 'o', [tue], drop, { now: NOW });
		const items = (await petitionNeeds(db, await group(), NOW)).filter((i) => i.who === 'Robin' || i.who === 'Robin E.');
		expect(items.map((i) => i.id)).toEqual([`sheets-none:${tue}`]);
	});

	test('5.4: Yes, Robin prints their own is offered with no count, once, and saves', async () => {
		await db.update(schema.org).set({ print_own: true }).where(eq(schema.org.id, orgId));
		await addRobin();
		const tue = await booking(ROBIN, '2025-12-09');
		await saveSheetPlan(db, orgId, 'o', [tue], { has: 'print', sheets: null, deliverTo: null, wantBy: null, pickupAt: null }, { now: NOW });
		const item = (await petitionNeeds(db, await group(), NOW)).find((i) => i.id === `sheets-none:${tue}`);
		expect(item!.actions.map((a) => a.label)).toEqual(['Yes, Robin prints their own', 'Answer for Robin']);
		expect(item!.actions[0]).toMatchObject({ post: '/petition/giver?/own', fields: { person: ROBIN, count: '' } });
		const r = await outcome(async () => giverRoute.actions.own(await eventFor(db, orgId, { form: { person: ROBIN, count: '', from: '/updates' } })));
		expect(r.thrown).toMatchObject({ status: 303, location: '/updates' });
		const [plan] = await forOrg(db, orgId).select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, tue));
		expect(plan.giver_kind).toBe('own');
		expect(await forOrg(db, orgId).select(schema.handoff, eq(schema.handoff.person_key, ROBIN))).toEqual([]);
	});

	test('5.4: a Has sheets answer still needs a count', async () => {
		await addRobin();
		const tue = await booking(ROBIN, '2025-12-09');
		await saveSheetPlan(db, orgId, 'o', [tue], { has: 'have', sheets: 20, deliverTo: null, wantBy: null, pickupAt: null }, { now: NOW });
		expect(await confirmOwn(db, orgId, 'o', ROBIN, null, { now: NOW })).toEqual({ ok: false, why: 'Type a number of sheets.' });
		expect(await confirmOwn(db, orgId, 'o', ROBIN, 0, { now: NOW })).toEqual({ ok: false, why: 'Type a number of sheets.' });
	});

	test('the schedule tag and Sheets to distribute agree for the same booking', async () => {
		await addRobin();
		const tue = await booking(ROBIN, '2025-12-09');
		await saveSheetPlan(db, orgId, 'o', [tue], drop, { now: NOW });
		// An empty drop-off address falls back to the address on People on both sides.
		await forOrg(db, orgId).update(schema.sheet_plan, { deliver_to: '' }, eq(schema.sheet_plan.booking_key, tue));
		// Blake's Sheet log row names Who delivers, but a moved group no longer reads it (S14).
		const blake = await booking('email:blake@example.org', '2025-12-09');
		const s = await petitionState(db, await group(), NOW);
		const shift = await describeShiftByKey(db, orgId, `shift:${MARKET}:2025-12-09:09:00-12:00`, 'America/New_York');
		for (const key of [tue, blake]) {
			const row = s.toArrange.find((r) => r.bookingKey === key);
			const tag = shift!.people.find((p) => p.bookingKey === key)?.sheet;
			expect(row, key).toBeDefined();
			expect(tag, key).toEqual(row!.tag);
		}
		expect(s.toArrange.find((r) => r.bookingKey === tue)?.tag.words).toBe('Needs a drop-off');
	});

	test('no return plan reads this booking\'s plan, not the person\'s others', async () => {
		await addRobin();
		const tue = await booking(ROBIN, '2025-12-09');
		const fri = await booking(ROBIN, '2025-12-12');
		await saveSheetPlan(db, orgId, 'o', [tue], { ...drop, wantBy: '2025-12-09' }, { now: NOW });
		await saveSheetPlan(db, orgId, 'o', [fri], { ...drop, wantBy: '2025-12-12' }, { now: NOW });
		// One open delivery per person: it serves the first shift on or after its day, Tuesday.
		const [run] = await forOrg(db, orgId).select(schema.sheet_run, eq(schema.sheet_run.person_key, ROBIN));
		await forOrg(db, orgId).update(schema.sheet_run, { date: '2025-12-09' }, eq(schema.sheet_run.id, run.id));
		const amber = async () => (await petitionState(db, await group(), NOW)).noReturnRuns.includes(run.id);
		await forOrg(db, orgId).update(schema.sheet_plan, { return_how: null }, eq(schema.sheet_plan.booking_key, fri));
		expect(await amber()).toBe(false);
		await forOrg(db, orgId).update(schema.sheet_plan, { return_how: null }, eq(schema.sheet_plan.booking_key, tue));
		expect(await amber()).toBe(true);
	});

	test('synced: the giver page offers no runner for a pickup, and refuses one', async () => {
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		await addRobin();
		await forOrg(db, orgId).insert(schema.person, { source_key: ALEX, source_row: 0, name: 'Alex Sample', can_run_sheets: true });
		const tue = await booking(ROBIN, '2025-12-09');
		await saveSheetPlan(db, orgId, 'o', [tue], { has: 'pickup', sheets: 20, deliverTo: null, wantBy: null, pickupAt: 'Office front desk' }, { now: NOW });
		const path = `/petition/giver?booking=${encodeURIComponent(tue)}`;
		expect(await giverRoute.load(await eventFor(db, orgId, { path }))).toMatchObject({ title: 'Sheets are ready for Robin', runners: [] });
		const r = await outcome(async () => giverRoute.actions.default(await eventFor(db, orgId, { path, form: { booking: tue, giver: `runner:${ALEX}`, day: '2025-12-09' } })));
		expect(r.returned).toMatchObject({ status: 400, data: { error: 'Choose a drop spot or a member.' } });
		// A drop-off still offers the runner.
		await saveSheetPlan(db, orgId, 'o', [tue], drop, { now: NOW });
		expect(await giverRoute.load(await eventFor(db, orgId, { path }))).toMatchObject({ runners: [{ key: ALEX }] });
	});
});

describe('a run off the plan (cancelled or replaced) is not open', () => {
	const ROBIN = 'email:robin@example.org';
	beforeEach(() => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(NOW);
	});
	afterEach(() => vi.useRealTimers());

	test.each(['cancelled', 'replaced'] as const)('a %s run cannot be marked done or cancelled, and is not listed', async (flag) => {
		await forOrg(db, orgId).insert(schema.person, { source_key: ROBIN, source_row: 0, name: 'Robin Example' });
		const made = await planRun(db, orgId, 'o', { kind: 'pickup', personKey: ROBIN, runner: 'Alex Sample', runnerKey: null, date: '2025-12-09', where: null, sheets: 5, runnerKnows: true });
		if (!made?.ok) throw new Error('not planned');
		await forOrg(db, orgId).update(schema.sheet_run, { flag }, eq(schema.sheet_run.id, made.id));
		expect(await finishRun(db, orgId, 'o', made.id, { sheets: 5, signatures: 12, where: null }, '2025-12-09')).toBeNull();
		expect(await cancelRun(db, orgId, 'o', made.id)).toBeNull();
		const [run] = await forOrg(db, orgId).select(schema.sheet_run, eq(schema.sheet_run.id, made.id));
		expect(run.done_at).toBeNull();
		expect(await forOrg(db, orgId).select(schema.handoff, eq(schema.handoff.person_key, ROBIN))).toEqual([]);
		expect((await petitionState(db, await group(), NOW)).runs.map((r) => r.id)).not.toContain(made.id);
	});
});

describe('receipts in a moved group (C1, C2)', () => {
	const FINLEY = 'email:finley@example.org';
	const ROWAN = 'email:rowan@example.org';
	const ALEX = 'email:alex@example.org';
	const DANA = 'dana@example.org';
	const PLACE = 'app:place-sfm';
	const SAT = '2025-12-06';
	const SHIFT = 'app:shift-sat';
	const FIN_SAT = 'app:booking-finley-sat';
	const ROW_SAT = 'app:booking-rowan-sat';
	const scoped = () => forOrg(db, orgId);
	const bookingRow = async (key: string) => (await scoped().select(schema.booking, eq(schema.booking.source_key, key)))[0];
	const handoffsOf = async (personKey: string) =>
		(await scoped().select(schema.handoff, eq(schema.handoff.person_key, personKey))).filter((h) => h.source_key.startsWith('app:'));
	const stackOf = async (bookingKey: string) => {
		const [plan] = await scoped().select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, bookingKey));
		return (await scoped().select(schema.sheet_stack, eq(schema.sheet_stack.id, plan.stack_id!)))[0];
	};

	beforeEach(() => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(NOW);
	});
	afterEach(() => vi.useRealTimers());

	/** Finley Mock and Rowan Example on Saturday at Sample Farmers Market, each holding 10 sheets, each reporting `signatures` with a pickup way back. */
	async function reported(signatures = 34) {
		await db.insert(schema.member).values({ org_id: orgId, email: DANA, role: 'organizer', name: 'Dana Organizer' });
		for (const p of [
			{ source_key: FINLEY, source_row: 0, name: 'Finley Mock', home_address: '12 Sample St NE', phone: '202-555-0101' },
			{ source_key: ROWAN, source_row: 0, name: 'Rowan Example', home_address: '14 Sample St NE', phone: '202-555-0102' },
			{ source_key: ALEX, source_row: 0, name: 'Alex Sample', can_run_sheets: true }
		])
			await scoped().insert(schema.person, p);
		await scoped().insert(schema.place, { source_key: PLACE, source_row: 0, name: 'Sample Farmers Market' });
		await scoped().insert(schema.shift, { source_key: SHIFT, source_row: 0, place_key: PLACE, date: SAT, start_time: '10:00', end_time: '12:00', spots: 3 });
		for (const [key, person] of [
			[FIN_SAT, FINLEY],
			[ROW_SAT, ROWAN]
		] as const) {
			await scoped().insert(schema.booking, { source_key: key, source_row: 0, person_key: person, shift_key: SHIFT, state: 'booked' });
			const plan = await saveSheetPlan(db, orgId, DANA, [key], { has: 'have', sheets: 10, deliverTo: null, wantBy: null, pickupAt: null }, { now: NOW });
			if (!plan.ok) throw new Error(plan.why);
			await logHandoff(db, orgId, DANA, { personKey: person, date: '2025-12-05', kind: 'dropped-off', other: '', sheets: 10, signatures: null, where: null });
			const by = `volunteer:${person}`;
			await saveReport(db, orgId, by, key, 'went', { went: 'yes' }, { now: NOW });
			await saveReport(db, orgId, by, key, 'count', { signatures }, { now: NOW });
			const way = await saveWayBack(db, orgId, by, key, { how: 'pickup', where: null, when: 'after 5 pm', whoKey: null, laterBooking: null }, { now: NOW });
			if (!way.ok) throw new Error(way.why);
		}
	}

	/** A fresh group, built as `reported` builds it. */
	async function rebuilt() {
		db = await testDb();
		held.db = db;
		orgId = await seededGroup(db);
		await db.update(schema.org).set({ mode: 'moved', petition_on: true }).where(eq(schema.org.id, orgId));
		await reported();
	}

	/** The runner Alex takes the person's open pickup run and marks it done. */
	async function runnerPicksUp(person: string) {
		const open = (await scoped().select(schema.sheet_run, eq(schema.sheet_run.person_key, person))).find((r) => r.kind === 'pickup' && !r.runner)!;
		const made = await planRun(db, orgId, DANA, { kind: 'pickup', personKey: person, runner: 'Alex Sample', runnerKey: ALEX, date: '2025-12-08', where: null, sheets: 10, runnerKnows: true, runId: open.id });
		if (!made?.ok) throw new Error('the pickup was not planned');
		const done = await finishRun(db, orgId, `runner:${ALEX}`, made.id, { sheets: 10, signatures: 34, where: null }, '2025-12-08');
		if (!done) throw new Error('the pickup was not marked done');
	}

	/** What the ledgers say: Home's stages, the turned-in tally, and the person's sheets out. */
	const ledgers = async (person: string) => {
		const s = await petitionState(db, await group(), NOW);
		const home = await homeNumbers(db, await group(), NOW);
		return { stages: home.stages, total: home.total, turnedIn: s.numbers.turnedIn, out: s.holders.find((h) => h.key === person)?.sheetsOut ?? 0 };
	};
	const stillOutKeys = async () => (await stillOut(db, orgId, '2025-12-08', 10)).shifts.map((s) => s.bookingKey);

	test('Got them moves the count to In field hands and keeps the total', async () => {
		await reported();
		const before = await homeNumbers(db, await group(), NOW);
		expect(await stillOutKeys()).toContain(FIN_SAT);
		expect(await receiveSigned(db, orgId, DANA, [FIN_SAT], null)).toMatchObject({ ok: true, words: "Saved. Got Finley M.'s 34 signatures." });
		expect(await bookingRow(FIN_SAT)).toMatchObject({ retriever: 'Dana Organizer', with_circulator: null, in_field_hands: 34 });
		const after = await homeNumbers(db, await group(), NOW);
		expect(after.total).toBe(before.total);
		expect(after.stages.inFieldHands - before.stages.inFieldHands).toBe(34);
		expect(await stillOutKeys()).not.toContain(FIN_SAT);
		const back = (await handoffsOf(FINLEY)).filter((r) => r.what_happened !== 'Blank sheets delivered');
		expect(back).toHaveLength(1);
		expect(back[0]).toMatchObject({ what_happened: 'Filled sheets dropped off', sheets: 10, signatures: 34, handed_by_or_to: 'Dana Organizer', date: '2025-12-08', runner_key: null });
		// The open pickup is off the plan: nobody goes to get sheets the campaign has.
		expect((await scoped().select(schema.sheet_run, eq(schema.sheet_run.person_key, FINLEY))).filter(openRun)).toEqual([]);
		// The organizer's count is the receipt: it goes into In field hands and onto the handoff; the volunteer's report stays as given.
		const total = (await homeNumbers(db, await group(), NOW)).total;
		expect(await receiveSigned(db, orgId, DANA, [ROW_SAT], 30)).toMatchObject({ ok: true, words: "Saved. Got Rowan E.'s 30 signatures." });
		expect((await handoffsOf(ROWAN)).find((r) => r.what_happened === 'Filled sheets dropped off')?.signatures).toBe(30);
		expect(await bookingRow(ROW_SAT)).toMatchObject({ in_field_hands: 30, with_circulator: null, signatures: 34 });
		expect((await homeNumbers(db, await group(), NOW)).total).toBe(total - 4);
		// Not twice.
		expect(await receiveSigned(db, orgId, DANA, [FIN_SAT], null)).toBeNull();
	});

	test("a runner's Done on a pickup is custody to the runner, not a receipt", async () => {
		await reported();
		const before = await ledgers(FINLEY);
		await runnerPicksUp(FINLEY);
		const [h] = (await handoffsOf(FINLEY)).filter((r) => r.date === '2025-12-08');
		expect(h).toMatchObject({ what_happened: 'Signed sheets with runner', runner_key: ALEX, handed_by_or_to: 'Alex Sample', sheets: 10, signatures: 34 });
		expect(await bookingRow(FIN_SAT)).toMatchObject({ retriever: null, with_circulator: 34, in_field_hands: null });
		expect(await stillOutKeys()).toContain(FIN_SAT);
		expect(await ledgers(FINLEY)).toEqual(before);
		expect((await stackOf(FIN_SAT)).closed_at).toBeNull();
	});

	test('Got them from Alex sets the Retriever and moves every grouped count', async () => {
		await reported();
		await runnerPicksUp(FINLEY);
		await runnerPicksUp(ROWAN);
		const before = await homeNumbers(db, await group(), NOW);
		const got = await keeperReceived(db, orgId, DANA, ALEX, [
			{ bookingKey: FIN_SAT, sheets: null },
			{ bookingKey: ROW_SAT, sheets: 8 }
		]);
		expect(got?.words).toBe('Saved. Got 68 signatures from Alex S.');
		for (const key of [FIN_SAT, ROW_SAT]) expect(await bookingRow(key)).toMatchObject({ retriever: 'Dana Organizer', with_circulator: null, in_field_hands: 34 });
		expect((await homeNumbers(db, await group(), NOW)).total).toBe(before.total);
		const turned = [...(await handoffsOf(FINLEY)), ...(await handoffsOf(ROWAN))].filter((h) => h.what_happened === 'Filled sheets turned in');
		expect(turned.map((h) => [h.person_key, h.sheets, h.signatures, h.runner_key, h.handed_by_or_to])).toEqual([
			[FINLEY, 10, 34, ALEX, 'Alex Sample'],
			[ROWAN, 8, 34, ALEX, 'Alex Sample']
		]);
		expect(await stillOutKeys()).toEqual([]);
		// Not twice.
		expect(await keeperReceived(db, orgId, DANA, ALEX, [{ bookingKey: FIN_SAT, sheets: null }])).toBeNull();
	});

	test('Got them from Alex takes the count on the runner\'s Done when With circulator is blank', async () => {
		await reported();
		await runnerPicksUp(FINLEY);
		await scoped().update(schema.booking, { with_circulator: null }, eq(schema.booking.source_key, FIN_SAT));
		expect(await keeperReceived(db, orgId, DANA, ALEX, [{ bookingKey: FIN_SAT, sheets: null }])).toMatchObject({ ok: true, words: 'Saved. Got 34 signatures from Alex S.' });
		expect(await bookingRow(FIN_SAT)).toMatchObject({ in_field_hands: 34, with_circulator: null });
		expect((await handoffsOf(FINLEY)).find((h) => h.what_happened === 'Filled sheets turned in')?.signatures).toBe(34);
	});

	test('a receipt calls off a pickup, taken or not (red team 4)', async () => {
		await reported();
		// Rowan's pickup has a runner, not done yet: the receipt calls it off too, and Alex's link says the sheets are in.
		const open = (await scoped().select(schema.sheet_run, eq(schema.sheet_run.person_key, ROWAN))).find((r) => r.kind === 'pickup')!;
		await planRun(db, orgId, DANA, { kind: 'pickup', personKey: ROWAN, runner: 'Alex Sample', runnerKey: ALEX, date: '2025-12-09', where: null, sheets: 10, runnerKnows: true, runId: open.id });
		await receiveSigned(db, orgId, DANA, [FIN_SAT, ROW_SAT], null);
		const runs = await scoped().select(schema.sheet_run);
		expect(runs.find((r) => r.person_key === FINLEY)?.flag).toBe('cancelled');
		expect(runs.find((r) => r.person_key === ROWAN)).toMatchObject({ flag: 'cancelled', runner: 'Alex Sample' });
	});

	test('Got them from someone who holds nothing of that person is refused', async () => {
		await reported();
		expect(await keeperReceived(db, orgId, DANA, ALEX, [{ bookingKey: FIN_SAT, sheets: null }])).toBeNull();
		await runnerPicksUp(FINLEY);
		expect(await keeperReceived(db, orgId, DANA, 'email:someone@example.org', [{ bookingKey: FIN_SAT, sheets: null }])).toBeNull();
		expect((await bookingRow(FIN_SAT)).retriever).toBeNull();
	});

	test('Got them and Got them from Alex give equal totals', async () => {
		await reported();
		await receiveSigned(db, orgId, DANA, [FIN_SAT], null);
		const direct = await ledgers(FINLEY);
		await rebuilt();
		await runnerPicksUp(FINLEY);
		await keeperReceived(db, orgId, DANA, ALEX, [{ bookingKey: FIN_SAT, sheets: null }]);
		expect(await ledgers(FINLEY)).toEqual(direct);
		expect(direct.out).toBe(0);
		// The seeded 31, and Finley's 34.
		expect(direct.turnedIn).toBe(31 + 34);
	}, 40_000);

	/** Presses a receipt key as the browser posts it: its fields and a back path. */
	async function press(key: NeedAction, back: string) {
		if (!('post' in key)) throw new Error(`${key.label} is a link`);
		const action = key.post.split('?/')[1] as 'received' | 'keeper';
		const ev = await eventFor(db, orgId, { path: key.post, form: { ...key.fields, back } });
		const r = await outcome(() => sheetsRoute.actions[action](ev as never));
		const flash = (ev as unknown as { cookies: { store: Map<string, string> } }).cookies.store.get('vhq_flash');
		return { r, flash: flash ? (JSON.parse(flash) as { words: string; undo?: string }) : null };
	}
	const collectOn = async (today: string, viewer: string | null = null) => collectList(await stillOut(db, orgId, today, 10), 'moved', today, 'America/New_York', viewer);

	test("the collect list's Got them is the organizer's receipt, and comes back with its Undo", async () => {
		await reported();
		await db.update(schema.org).set({ drop_spots: [{ name: 'Office front desk', taker: DANA }] }).where(eq(schema.org.id, orgId));
		await scoped().update(schema.shift_report, { return_how: 'dropoff', return_where: 'Office front desk', return_when: null }, eq(schema.shift_report.booking_key, FIN_SAT));
		const key = (await collectOn('2025-12-08')).dropoffs.find((e) => e.rows[0].bookingKey === FIN_SAT)!.keys[0];
		expect(key).toEqual({ label: 'Got them', post: '/petition/sheets?/received', fields: { bookings: JSON.stringify([FIN_SAT]) } });
		const { r, flash } = await press(key, '/petition/sheets#still-out');
		expect(r.thrown).toMatchObject({ status: 303, location: '/petition/sheets#still-out' });
		expect(flash).toMatchObject({ words: "Saved. Got Finley M.'s 34 signatures." });
		expect(flash?.undo).toBeTruthy();
		expect(await bookingRow(FIN_SAT)).toMatchObject({ with_circulator: null, in_field_hands: 34 });
		expect((await bookingRow(FIN_SAT)).retriever).toBeTruthy();
		const back = (await handoffsOf(FINLEY)).filter((h) => h.what_happened === 'Filled sheets dropped off');
		expect(back).toHaveLength(1);
		expect(back[0]).toMatchObject({ signatures: 34, where_text: 'Office front desk', runner_key: null });
		expect(await stillOutKeys()).not.toContain(FIN_SAT);
		// Pressed again, the sheets are already in: refused in words.
		expect((await press(key, '/petition/sheets')).r.returned).toMatchObject({ status: 400 });
		// A back path off the site falls back to Who has sheets; a synced group types its Retriever (403).
		const rowan = (await collectOn('2025-12-08')).collect.find((e) => e.rows[0].bookingKey === ROW_SAT)!;
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		expect((await press({ label: 'Got them', post: '/petition/sheets?/received', fields: { bookings: JSON.stringify([ROW_SAT]) } }, '/updates')).r.thrown).toMatchObject({ status: 403 });
		await db.update(schema.org).set({ mode: 'moved' }).where(eq(schema.org.id, orgId));
		expect(rowan.keys.map((k) => k.label)).toEqual(['Choose who picks up']);
		expect((await press({ label: 'Got them', post: '/petition/sheets?/received', fields: { bookings: JSON.stringify([ROW_SAT]) } }, '//example.org')).r.thrown).toMatchObject({ status: 303, location: '/petition/sheets' });
	});

	test("Got them from Alex, on the collect list and on the keeper's Updates, is the keeper's receipt with the runner's key", async () => {
		await reported();
		// The signed-in member of the test events is the keeper here.
		const KEEPER = 'someone@example.org';
		await db.insert(schema.member).values({ org_id: orgId, email: KEEPER, role: 'organizer', name: 'Sam Keeper' });
		await db.update(schema.org).set({ drop_spots: [{ name: 'Office front desk', taker: KEEPER }] }).where(eq(schema.org.id, orgId));
		await runnerPicksUp(FINLEY);
		expect((await stillOut(db, orgId, '2025-12-08', 10)).shifts.find((o) => o.bookingKey === FIN_SAT)).toMatchObject({ withRunner: 'with Alex', runnerKey: ALEX });
		const key = (await collectOn('2025-12-08', KEEPER)).collect.find((e) => e.rows[0].bookingKey === FIN_SAT)!.keys[0];
		expect(key).toEqual({ label: 'Got them from Alex', post: '/petition/sheets?/keeper', fields: { runner: ALEX, bookings: JSON.stringify([FIN_SAT]) } });
		// Another organizer sees the organizer's Got them (C1), and cannot press the keeper's receipt.
		expect((await collectOn('2025-12-08', DANA)).collect.find((e) => e.rows[0].bookingKey === FIN_SAT)!.keys[0]).toEqual({
			label: 'Got them',
			post: '/petition/sheets?/received',
			fields: { bookings: JSON.stringify([FIN_SAT]) }
		});
		await db.update(schema.org).set({ drop_spots: [{ name: 'Office front desk', taker: DANA }] }).where(eq(schema.org.id, orgId));
		expect((await press(key, '/updates')).r.returned).toMatchObject({ status: 400, data: { error: 'Only the Petition Keeper presses Got them from the runner. Use Got them.' } });
		expect(await handoffsOf(FINLEY)).not.toContainEqual(expect.objectContaining({ what_happened: 'Filled sheets turned in' }));
		await db.update(schema.org).set({ drop_spots: [{ name: 'Office front desk', taker: KEEPER }] }).where(eq(schema.org.id, orgId));
		const coming = (await needsFor(db, await group(), NOW, KEEPER)).items.find((i) => i.id === `coming:${FIN_SAT}`)!;
		expect(coming.actions).toEqual([key]);
		const { r, flash } = await press(coming.actions[0], '/updates');
		expect(r.thrown).toMatchObject({ status: 303, location: '/updates' });
		expect(flash).toMatchObject({ words: 'Saved. Got 34 signatures from Alex S.' });
		expect(flash?.undo).toBeTruthy();
		const turned = (await handoffsOf(FINLEY)).filter((h) => h.what_happened === 'Filled sheets turned in');
		expect(turned).toHaveLength(1);
		expect(turned[0]).toMatchObject({ runner_key: ALEX, handed_by_or_to: 'Alex Sample', signatures: 34, sheets: 10 });
		expect(await bookingRow(FIN_SAT)).toMatchObject({ with_circulator: null, in_field_hands: 34 });
		expect(await stillOutKeys()).not.toContain(FIN_SAT);
		expect((await needsFor(db, await group(), NOW, KEEPER)).items.some((i) => i.id === `coming:${FIN_SAT}`)).toBe(false);
		// A runner who holds nothing of that person: refused.
		expect((await press({ ...key, fields: { runner: ALEX, bookings: JSON.stringify([ROW_SAT]) } } as NeedAction, '/updates')).r.returned).toMatchObject({ status: 400 });
	});

	test('Signed sheets with runner moves nothing on the ledgers', () => {
		expect(handoffEffect('Signed sheets with runner')).toBeNull();
		expect(handoffEffect('Filled sheets turned in')).toBe('back');
		expect(handoffEffect('Own shift, from stock')).toBe('out');
		expect(HANDOFF_KINDS['with-runner']).toBe('Signed sheets with runner');
		expect(HANDOFF_KINDS['own-from-stock']).toBe('Own shift, from stock');
		expect(sheetsOutFrom([{ what_happened: 'Blank sheets delivered', sheets: 10 }, { what_happened: 'Signed sheets with runner', sheets: 10 }])).toBe(10);
		expect(inHandOn([], [{ date: '2025-12-01', what_happened: 'Signed sheets with runner', signatures: 34 }], '2025-12-08')).toBe(0);
		expect(inHandOn([], [{ date: '2025-12-01', what_happened: 'Filled sheets turned in', signatures: 34 }], '2025-12-08')).toBe(34);
	});

	test("the two ledgers: a runner's delivery and own shift count for the volunteer, and a receipt brings them back (PF11)", async () => {
		await reported();
		// Dana puts 60 blank sheets in Alex's stock: a stock row, never Alex's own sheets out.
		await scoped().insert(schema.handoff, { source_key: 'app:alex-stock', source_row: 0, person_key: ALEX, date: '2025-12-05', what_happened: 'Blank sheets delivered', sheets: 60, runner_key: ALEX });
		expect((await ledgers(ALEX)).out).toBe(0);
		// Alex works Saturday too, with 15 sheets from stock: those are Alex's own.
		const ALEX_SAT = 'app:booking-alex-sat';
		await scoped().insert(schema.booking, { source_key: ALEX_SAT, source_row: 0, person_key: ALEX, shift_key: SHIFT, state: 'booked', with_circulator: 20 });
		await scoped().insert(schema.handoff, { source_key: 'app:alex-own', source_row: 0, person_key: ALEX, date: '2025-12-05', what_happened: 'Own shift, from stock', sheets: 15, runner_key: ALEX });
		expect((await ledgers(ALEX)).out).toBe(15);
		// The organizer's receipt brings back Alex's own 15, not the stock.
		await receiveSigned(db, orgId, DANA, [ALEX_SAT], null);
		expect((await handoffsOf(ALEX)).find((h) => h.what_happened === 'Filled sheets dropped off')).toMatchObject({ sheets: 15, signatures: 20 });
		expect((await ledgers(ALEX)).out).toBe(0);
		expect(sheetsOutFrom(await handoffsOf(ALEX))).toBe(0);
	});

	test('a receipt closes the stack; the next booking starts a new one', async () => {
		await reported();
		const first = await stackOf(FIN_SAT);
		expect(first.closed_at).toBeNull();
		await receiveSigned(db, orgId, DANA, [FIN_SAT], null);
		expect((await stackOf(FIN_SAT)).closed_at).toEqual(NOW);
		const next = 'app:shift-next';
		await scoped().insert(schema.shift, { source_key: next, source_row: 0, place_key: PLACE, date: '2025-12-13', start_time: '10:00', end_time: '12:00', spots: 3 });
		await scoped().insert(schema.booking, { source_key: 'app:booking-finley-next', source_row: 0, person_key: FINLEY, shift_key: next, state: 'booked' });
		const plan = await saveSheetPlan(db, orgId, DANA, ['app:booking-finley-next'], { has: 'have', sheets: 10, deliverTo: null, wantBy: null, pickupAt: null }, { now: NOW });
		if (!plan.ok) throw new Error(plan.why);
		const fresh = await stackOf('app:booking-finley-next');
		expect(fresh.id).not.toBe(first.id);
		expect(fresh.closed_at).toBeNull();
		// The keeper's receipt closes the stack too.
		await runnerPicksUp(ROWAN);
		await keeperReceived(db, orgId, DANA, ALEX, [{ bookingKey: ROW_SAT, sheets: null }]);
		expect((await stackOf(ROW_SAT)).closed_at).toEqual(NOW);
	});

	test('Undo of Got them from Alex reverses every booking it moved', async () => {
		await reported();
		await runnerPicksUp(FINLEY);
		await runnerPicksUp(ROWAN);
		const before = await ledgers(FINLEY);
		const got = await keeperReceived(db, orgId, DANA, ALEX, [
			{ bookingKey: FIN_SAT, sheets: null },
			{ bookingKey: ROW_SAT, sheets: null }
		]);
		expect(await undo(db, orgId, got!.change, DANA)).toMatchObject({ ok: true });
		for (const key of [FIN_SAT, ROW_SAT]) {
			expect(await bookingRow(key)).toMatchObject({ retriever: null, with_circulator: 34, in_field_hands: null });
			expect((await stackOf(key)).closed_at).toBeNull();
		}
		const turned = [...(await handoffsOf(FINLEY)), ...(await handoffsOf(ROWAN))].filter((h) => h.what_happened === 'Filled sheets turned in');
		expect(turned).toEqual([]);
		expect(await ledgers(FINLEY)).toEqual(before);
		// The organizer's Got them is one batch too.
		// One count for two people is refused: each is counted on their own.
		expect(await receiveSigned(db, orgId, DANA, [FIN_SAT, ROW_SAT], 60)).toEqual({ ok: false, why: 'Count each person on their own.' });
		const mine = await receiveSigned(db, orgId, DANA, [FIN_SAT, ROW_SAT], null);
		if (!mine?.ok) throw new Error('not received');
		expect(mine.words).toBe('Saved. Got 68 signatures from 2 people.');
		expect(await undo(db, orgId, mine.change, DANA)).toMatchObject({ ok: true });
		for (const key of [FIN_SAT, ROW_SAT]) expect(await bookingRow(key)).toMatchObject({ retriever: null, with_circulator: 34 });
	});

	test('only an organizer, a runner or a keeper writes a handoff or a Retriever', async () => {
		await reported();
		// The volunteer's own steps (sheets answer, report, way back) wrote no handoff and no Retriever (P1).
		const volunteerLines = (await scoped().select(schema.change)).filter((c) => c.by.startsWith('volunteer:'));
		expect(volunteerLines.filter((c) => c.table_name === 'handoff' || c.table_name === 'booking')).toEqual([]);
		const notGiven = async () => (await handoffsOf(FINLEY)).filter((h) => h.what_happened !== 'Blank sheets delivered');
		expect(await notGiven()).toEqual([]);
		expect(await bookingRow(FIN_SAT)).toMatchObject({ retriever: null, in_field_hands: null });
		const asVolunteer = await saveSheetPlan(db, orgId, `volunteer:${FINLEY}`, [FIN_SAT], { has: 'dropoff', sheets: 10, deliverTo: '12 Sample St NE', wantBy: null, pickupAt: null }, { now: NOW });
		expect(asVolunteer.ok).toBe(true);
		expect(await notGiven()).toEqual([]);
		// A volunteer or a runner cannot press a receipt.
		for (const by of [`volunteer:${FINLEY}`, `runner:${ALEX}`]) {
			expect(await receiveSigned(db, orgId, by, [FIN_SAT], null)).toBeNull();
			expect(await keeperReceived(db, orgId, by, ALEX, [{ bookingKey: FIN_SAT, sheets: null }])).toBeNull();
		}
		expect((await bookingRow(FIN_SAT)).retriever).toBeNull();
		// Synced and mirror groups type the Retriever in the workbook.
		for (const mode of ['synced', 'mirror'] as const) {
			await db.update(schema.org).set({ mode }).where(eq(schema.org.id, orgId));
			expect(await receiveSigned(db, orgId, DANA, [FIN_SAT], null)).toBeNull();
		}
		expect(await bookingRow(FIN_SAT)).toMatchObject({ retriever: null, in_field_hands: null });
		expect(await notGiven()).toEqual([]);
	});
});

describe('the plan form: who goes and when (G5, G18)', () => {
	// Wednesday, December 10, 10 am in New York. Rowan's shift is Saturday, December 13.
	const ROWAN = 'email:rowan@example.org';
	const ALEX = 'email:alex@example.org';
	const MORGAN = 'email:morgan@example.org';
	const JORDAN = 'email:jordan@example.org';
	const PARK = 'place:fixture park';
	const SHIFT = `shift:${PARK}:2025-12-13:10:00-12:00`;
	beforeEach(async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2025-12-10T15:00:00Z'));
		const scoped = forOrg(db, orgId);
		await scoped.insert(schema.person, { source_key: ROWAN, source_row: 0, name: 'Rowan Example', phone: '202-555-0101', home_address: '12 Sample St NE', home_quadrant: 'NE' });
		await scoped.insert(schema.person, { source_key: ALEX, source_row: 0, name: 'Alex Sample', home_quadrant: 'NE', can_run_sheets: true });
		await scoped.insert(schema.person, { source_key: MORGAN, source_row: 0, name: 'Morgan Fixture', home_quadrant: 'Southeast', can_run_sheets: true });
		await scoped.insert(schema.person, { source_key: JORDAN, source_row: 0, name: 'Jordan Stub', home_quadrant: 'NW', can_run_sheets: true });
		await scoped.insert(schema.place, { source_key: PARK, source_row: 0, name: 'Fixture Park' });
		await scoped.insert(schema.shift, { source_key: SHIFT, source_row: 0, date: '2025-12-13', start_time: '10:00', end_time: '12:00', spots: 3, place_key: PARK });
		await scoped.insert(schema.booking, { source_key: 'booking:rowan', source_row: 0, person_key: ROWAN, shift_key: SHIFT, state: 'booked' });
		// Blank sheets on the runner ledger: Alex 60, Morgan 25, Jordan none.
		const stock = (key: string, sheets: number) =>
			scoped.insert(schema.handoff, { source_key: `app:stock:${key}`, source_row: 0, person_key: key, runner_key: key, date: '2025-12-08', what_happened: HANDOFF_KINDS['dropped-off'], sheets });
		await stock(ALEX, 60);
		await stock(MORGAN, 25);
		// Runs this week: Alex 1, Morgan 3 (one called off, which does not count), Jordan one last week.
		const run = (key: string, name: string, date: string, flag: string | null = null) =>
			scoped.insert(schema.sheet_run, { kind: 'delivery', person_key: 'email:blake@example.org', runner: name, runner_key: key, date, flag: flag as never });
		await run(ALEX, 'Alex Sample', '2025-12-09');
		for (const d of ['2025-12-08', '2025-12-11', '2025-12-14']) await run(MORGAN, 'Morgan Fixture', d);
		await run(MORGAN, 'Morgan Fixture', '2025-12-12', 'cancelled');
		await run(JORDAN, 'Jordan Stub', '2025-12-05');
		// Rowan answered on sign-up, Monday: a drop-off of 40 sheets by Thursday.
		await scoped.insert(schema.signup_answer, { source_key: 'su-rowan', source_row: 0, tab: 'Signups', person_key: ROWAN, submitted_on: '2025-12-08', answers: [] });
		const r = await saveSheetPlan(db, orgId, `volunteer:${ROWAN}`, ['booking:rowan'], { has: 'dropoff', sheets: 40, deliverTo: '12 Sample St NE', wantBy: '2025-12-11', pickupAt: null }, { now: new Date('2025-12-08T15:00:00Z') });
		expect(r.ok).toBe(true);
	});
	afterEach(() => vi.useRealTimers());

	const openRunOf = async () => (await forOrg(db, orgId).select(schema.sheet_run, eq(schema.sheet_run.person_key, ROWAN)))[0];
	type Plan = {
		asked: string | null;
		runners: { key: string; name: string; area: string | null; load: string; recommendedBy: string[] }[];
		map: { label: string; quads: { part: string; here: boolean; dots: { initial: string }[] }[] } | null;
		shift: { stop: { n: number } | null; when: string; where: string | null; by: string | null } | null;
		dates: { iso: string; label: string; relation: string | null }[];
		date: string;
	};
	const load = async (path: string) => (await planRoute.load(await eventFor(db, orgId, { path }))) as unknown as Plan;

	test('runners nearest first, each with part of town, sheets in hand and runs this week', async () => {
		const run = await openRunOf();
		const data = await load(`/petition/plan?fill=${run.id}`);
		expect(data.runners.map((r) => [r.name, r.area, r.load])).toEqual([
			['Alex Sample', 'NE · same part of town', 'Has 60 blank sheets · 1 run this week'],
			['Jordan Stub', 'NW · next part over', 'No sheets in hand · no runs this week'],
			['Morgan Fixture', 'SE · next part over', 'Has 25 blank sheets · 3 runs this week']
		]);
		expect(data.map?.label).toBe('Map of the four parts of town. Rowan is in NE, with Alex. Jordan is in NW. Morgan is in SE. Nobody is in SW, across town.');
		expect(data.map?.quads.map((q) => [q.part, q.here, q.dots.map((d) => d.initial).join('')])).toEqual([
			['NW', false, 'J'],
			['NE', true, 'A'],
			['SW', false, ''],
			['SE', false, 'M']
		]);
		const body = render(planPage as never, { props: { data, form: null } as never }).body;
		expect(body).toContain('People marked "Can deliver and pick up petition sheets" on their page. Nearest to Rowan first.');
		expect(body).toMatch(/<div class="quad[^"]*" role="img" aria-label="Map of the four parts of town\. Rowan is in NE/);
		expect(body).toMatch(new RegExp(`<input type="radio" name="runner" value="${ALEX}" checked`));
		expect(body).toContain('Someone else (write a name)');
	});

	test('an answer given on their own link says so, as the Pipeline does', async () => {
		await db.delete(schema.signup_answer);
		const run = await openRunOf();
		const data = await load(`/petition/plan?fill=${run.id}`);
		expect(data.asked).toBe('Asked for 40 sheets on their own link, Mon Dec 8. Shift Sat Dec 13, so by Thursday');
	});

	test('the heading line, the shift note and each day against the shift', async () => {
		const run = await openRunOf();
		const data = await load(`/petition/plan?fill=${run.id}`);
		expect(data.asked).toBe('Asked for 40 sheets on sign-up, Mon Dec 8. Shift Sat Dec 13, so by Thursday');
		expect(data.shift).toMatchObject({ stop: { n: 2 }, when: 'Sat Dec 13, 10 am', where: 'Fixture Park', by: 'Thursday' });
		expect(data.date).toBe('2025-12-11');
		expect(data.dates.map((d) => [d.label, d.relation])).toEqual([
			['Today, Wed Dec 10', '3 days before the shift'],
			['Tomorrow, Thu Dec 11', '2 days before · the day Rowan asked for'],
			['Fri Dec 12', 'the day before · later than Rowan asked']
		]);
		const body = render(planPage as never, { props: { data, form: null } as never }).body;
		expect(body).toContain('Asked for 40 sheets on sign-up, Mon Dec 8. Shift Sat Dec 13, so by Thursday.');
		expect(body).toMatch(/aria-label="Stop 2, Volunteer assigned"/);
		expect(body).toContain("Rowan's shift: <strong>Sat Dec 13, 10 am</strong> · Fixture Park. Rowan asked for the sheets by Thursday.");
		expect(body).toMatch(/<input type="radio" name="date" value="2025-12-11" checked/);
	});

	test('a recommended runner comes first, checked, marked with who recommended them', async () => {
		const run = await openRunOf();
		await forOrg(db, orgId).insert(schema.run_suggestion, { run_id: run.id, by: JORDAN, person_key: MORGAN, created_at: new Date() });
		const data = await load(`/petition/plan?fill=${run.id}`);
		expect(data.runners.map((r) => [r.name, r.recommendedBy])).toEqual([
			['Morgan Fixture', ['Jordan']],
			['Alex Sample', []],
			['Jordan Stub', []]
		]);
		const body = render(planPage as never, { props: { data, form: null } as never }).body;
		expect(body).toMatch(new RegExp(`<input type="radio" name="runner" value="${MORGAN}" checked`));
		expect(body).toContain('recommended by Jordan');
		// A closed recommendation no longer moves anyone.
		await forOrg(db, orgId).update(schema.run_suggestion, { closed_at: new Date() }, eq(schema.run_suggestion.run_id, run.id));
		expect((await load(`/petition/plan?fill=${run.id}`)).runners[0].name).toBe('Alex Sample');
	});

	test('with no part of town for the volunteer: name order, no relation words', async () => {
		await forOrg(db, orgId).update(schema.person, { home_quadrant: null }, eq(schema.person.source_key, ROWAN));
		const data = await load(`/petition/plan?kind=delivery&person=${encodeURIComponent(ROWAN)}`);
		expect(data.runners.map((r) => [r.name, r.area])).toEqual([
			['Alex Sample', 'NE'],
			['Jordan Stub', 'NW'],
			['Morgan Fixture', 'SE']
		]);
		expect(data.map?.label).toBe('Map of the four parts of town. Rowan has no part of town on file. Alex is in NE. Jordan is in NW. Morgan is in SE. Nobody is in SW.');
		const body = render(planPage as never, { props: { data, form: null } as never }).body;
		expect(body).toContain('People marked "Can deliver and pick up petition sheets" on their page.</p>');
		expect(body).not.toContain('Nearest to');
	});

	test('a pickup relates the days to the shift that happened', async () => {
		vi.setSystemTime(new Date('2025-12-15T15:00:00Z'));
		const data = await load(`/petition/plan?kind=pickup&person=${encodeURIComponent(ROWAN)}`);
		expect(data.asked).toBeNull();
		expect(data.shift).toMatchObject({ when: 'Sat Dec 13, 10 am', where: 'Fixture Park', by: null });
		expect(data.dates.map((d) => [d.label, d.relation])).toEqual([
			['Today, Mon Dec 15', '2 days after the shift'],
			['Tomorrow, Tue Dec 16', '3 days after the shift'],
			['Wed Dec 17', '4 days after the shift']
		]);
	});
});
