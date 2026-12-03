import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { render } from 'svelte/server';
import * as schema from '../../src/lib/server/db/schema';
import { HANDOFF_KINDS, finishRun, inHandOn, logHandoff, petitionNeeds, petitionState, planRun, recordCheck } from '../../src/lib/server/app/petition';
import { next7Sentence } from '../../src/lib/schedule/petitionWords';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { eventFor, outcome } from '../helpers/event';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));

import * as handoffRoute from '../../src/routes/(app)/petition/handoff/+page.server';
import handoffPage from '../../src/routes/(app)/petition/handoff/+page.svelte';
import * as planRoute from '../../src/routes/(app)/petition/plan/+page.server';
import planPage from '../../src/routes/(app)/petition/plan/+page.svelte';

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

	test('a request with no delivery planned needs you, until a delivery is planned', async () => {
		let items = await petitionNeeds(db, await group(), NOW);
		expect(items.some((i) => i.id.startsWith('petition-deliver:'))).toBe(true);
		const casey = 'email:casey@example.org';
		await planRun(db, orgId, 'o', { kind: 'delivery', personKey: casey, runner: 'Blake Sample', runnerKey: null, date: '2025-12-09', where: null, sheets: 5, runnerKnows: true });
		items = await petitionNeeds(db, await group(), NOW);
		expect(items.some((i) => i.words.startsWith('Casey P. asked'))).toBe(false);
	});

	test('a pickup marked done logs a handoff and adds to turned in', async () => {
		const run = await planRun(db, orgId, 'o', { kind: 'pickup', personKey: 'email:casey@example.org', runner: 'Blake Sample', runnerKey: null, date: '2025-12-09', where: null, sheets: 5, runnerKnows: true });
		await finishRun(db, orgId, 'o', run!.id, { sheets: 5, signatures: 40, where: null }, '2025-12-09');
		const s = await petitionState(db, await group(), NOW);
		expect(s.numbers.turnedIn).toBe(71);
		expect(s.holders.find((h) => h.key === 'email:casey@example.org')).toBeUndefined();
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
			'dropped-off': 'Dropped off',
			'picked-up': 'Picked up',
			'dropped-at-office': 'Dropped at the office',
			'left-at-drop-spot': 'Left at a drop spot',
			'turned-in': 'Turned in to the Board'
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

	test('the table ignores case and spaces at the ends, as a typed cell may have them', async () => {
		expect(await only('  picked UP ', 4, 30)).toEqual({ out: 6, turnedIn: 30, inHand: 30 });
	});

	test('inHandOn uses the same table', () => {
		const rows = [
			{ date: '2025-12-01', what_happened: 'Left at a drop spot', signatures: 10 },
			{ date: '2025-12-01', what_happened: 'Turned in to the Board', signatures: 99 },
			{ date: '2025-12-01', what_happened: 'Gave back', signatures: 99 }
		];
		expect(inHandOn([], rows, '2025-12-02')).toBe(10);
	});

	test('logHandoff writes each kind with its words', async () => {
		for (const [kind, words] of Object.entries(HANDOFF_KINDS)) {
			const done = await logHandoff(db, orgId, 'o', { personKey: AVERY, date: '2025-12-05', kind: kind as keyof typeof HANDOFF_KINDS, other: '', sheets: 2, signatures: null, where: null });
			expect(done?.words).toBe(`Saved. Handoff logged for Avery E.: ${words}, 2 sheets.`);
		}
		const rows = (await db.select().from(schema.handoff)).filter((h) => h.source_key.startsWith('app:'));
		expect(rows.map((r) => r.what_happened).sort()).toEqual(Object.values(HANDOFF_KINDS).sort());
	});
});

describe('the Log a handoff page', () => {
	const AVERY = 'email:avery@example.org';
	const text = (body: string) => body.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<!--[^>]*-->/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

	beforeEach(async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(NOW);
		await db.update(schema.sheet_request).set({ signatures_on_hand: 70 }).where(eq(schema.sheet_request.person_key, AVERY));
	});
	afterEach(() => vi.useRealTimers());

	const page = async (path: string, form: unknown = null) =>
		render(handoffPage as never, { props: { data: await handoffRoute.load(await eventFor(db, orgId, { path })), form } as never }).body;

	test('the chosen person: what they hold', async () => {
		const data = (await handoffRoute.load(await eventFor(db, orgId, { path: `/petition/handoff?person=${encodeURIComponent(AVERY)}` }))) as { holds: string };
		expect(data.holds).toBe('Has 6 sheets out, about 70 signatures');
		expect(text(await page(`/petition/handoff?person=${encodeURIComponent(AVERY)}`))).toContain('Avery Example. Has 6 sheets out, about 70 signatures.');
	});

	test('someone who holds no sheets, and someone with no estimate', async () => {
		const blake = (await handoffRoute.load(await eventFor(db, orgId, { path: '/petition/handoff?person=email%3Ablake%40example.org' }))) as { holds: string };
		expect(blake.holds).toBe('Has no sheets out');
		const casey = (await handoffRoute.load(await eventFor(db, orgId, { path: '/petition/handoff?person=email%3Acasey%40example.org' }))) as { holds: string };
		expect(casey.holds).toBe('Has 5 sheets out');
	});

	test('a searchable picker: an input with a datalist of names, whose values are the keys', async () => {
		const body = await page('/petition/handoff');
		expect(body).toMatch(/<input[^>]*name="person"[^>]*list="people-names"|<input[^>]*list="people-names"[^>]*name="person"/);
		expect(body).toMatch(/<datalist id="people-names">/);
		expect(body).toContain(`<option value="${AVERY}">Avery Example</option>`);
	});

	test('all five kinds are offered', async () => {
		const body = text(await page('/petition/handoff'));
		for (const words of Object.values(HANDOFF_KINDS)) expect(body).toContain(words);
	});

	test('Check the handoff gives a summary sentence before Save, and Save writes it', async () => {
		const form = { person: AVERY, what: 'left-at-drop-spot', date: '2025-12-05', sheets: '4', signatures: '31', where: 'Example Library desk', other: '' };
		const review = (await handoffRoute.actions.review(await eventFor(db, orgId, { path: '/petition/handoff', form }))) as { review: { sentence: string } };
		expect(review.review.sentence).toBe('Avery E.: Left at a drop spot, 4 sheets and 31 signatures, on Friday, December 5, at Example Library desk.');
		const body = text(await page('/petition/handoff', review));
		expect(body).toContain(review.review.sentence);
		expect(body.indexOf(review.review.sentence)).toBeLessThan(body.indexOf('Save the handoff'));
		// One primary in each state: Check the handoff, then Save the handoff.
		expect((await page('/petition/handoff', review)).match(/class="key key-primary"/g)).toHaveLength(1);
		expect((await page('/petition/handoff')).match(/class="key key-primary"/g)).toHaveLength(1);
		expect(await db.select().from(schema.handoff).then((r) => r.filter((h) => h.source_key.startsWith('app:')))).toEqual([]);
		const saved = await outcome(async () => handoffRoute.actions.default(await eventFor(db, orgId, { path: '/petition/handoff', form })));
		expect(saved.thrown).toMatchObject({ status: 303 });
		const [row] = (await db.select().from(schema.handoff)).filter((h) => h.source_key.startsWith('app:'));
		expect(row).toMatchObject({ what_happened: 'Left at a drop spot', sheets: 4, signatures: 31, where_text: 'Example Library desk' });
	});

	test('a typed full name finds the person when the key was not picked', async () => {
		const form = { person: 'avery example', what: 'picked-up', date: '2025-12-05', sheets: '1' };
		const review = (await handoffRoute.actions.review(await eventFor(db, orgId, { path: '/petition/handoff', form }))) as { review: { person: string } };
		expect(review.review.person).toBe(AVERY);
	});
});

describe('Plan a run', () => {
	const CASEY = 'email:casey@example.org';
	beforeEach(async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2025-12-04T15:00:00Z'));
		// Casey asked on Tuesday, December 2.
		await db.update(schema.sheet_request).set({ date_asked: '2025-12-02' }).where(eq(schema.sheet_request.person_key, CASEY));
	});
	afterEach(() => vi.useRealTimers());

	test('a delivery shows the request and prefills its sheets', async () => {
		const data = (await planRoute.load(await eventFor(db, orgId, { path: `/petition/plan?kind=delivery&person=${encodeURIComponent(CASEY)}` }))) as { asked: string | null; sheets: number | null };
		expect(data.asked).toBe('Asked for 5 sheets on Tuesday');
		expect(data.sheets).toBe(5);
		const body = render(planPage as never, { props: { data, form: null } as never }).body;
		expect(body).toContain('Asked for 5 sheets on Tuesday.');
		expect(body).toMatch(/<input id="sheets"[^>]*value="5"/);
	});

	test('with no request: no line, nothing prefilled', async () => {
		await db.delete(schema.sheet_request).where(eq(schema.sheet_request.person_key, CASEY));
		const data = (await planRoute.load(await eventFor(db, orgId, { path: `/petition/plan?kind=delivery&person=${encodeURIComponent(CASEY)}` }))) as { asked: string | null; sheets: number | null };
		expect(data.asked).toBeNull();
		expect(data.sheets).toBeNull();
	});
});
