import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { render } from 'svelte/server';
import * as schema from '../../src/lib/server/db/schema';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { makeWorkbook } from '../fixtures/workbook';
import { eventFor, outcome } from '../helpers/event';
import { moveOver } from '../../src/lib/server/app/settings';
import { personToken } from '../../src/lib/server/app/tokens';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));
import * as own from '../../src/routes/(public)/v/[token]/+page.server';
import ownPage from '../../src/routes/(public)/v/[token]/+page.svelte';
import * as more from '../../src/routes/(public)/v/[token]/more/+page.server';
import morePage from '../../src/routes/(public)/v/[token]/more/+page.svelte';

type Db = Awaited<ReturnType<typeof testDb>>;
const DEVON = 'email:devon@example.org';
const PLAZA_FRI = 'shift:place:test plaza:2025-12-05:11:00-14:00';
const MARKET_NEXT = 'shift:place:example market:2025-12-11:09:00-12:00';
const text = (body: string) => body.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<!--[^>]*-->/g, '').replace(/<[^>]*>/g, ' ').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ');
const primaries = (body: string) => (body.match(/class="key key-primary"/g) ?? []).length;

let db: Db;
let orgId: string;

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2025-12-02T15:00:00Z'));
	vi.spyOn(console, 'error').mockImplementation(() => {});
	db = await testDb();
	held.db = db;
	orgId = await seededGroup(db, makeWorkbook());
	await moveOver(db, orgId, new Date());
	await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
});
afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

const ev = (token: string, path: string, form?: Record<string, string | string[]>) => eventFor(db, orgId, { params: { token }, path, form, signedOut: true });
const ownBody = async (token: string) => {
	const data = await own.load((await ev(token, `/v/${token}`)) as never);
	return render(ownPage as never, { props: { data, form: null } as never }).body;
};
const book = async (token: string, form: Record<string, string | string[]>) => outcome(async () => own.actions.book((await ev(token, `/v/${token}`, form)) as never));
const moreBody = async (token: string, form: unknown = null) => {
	const data = await more.load((await ev(token, `/v/${token}/more`)) as never);
	return render(morePage as never, { props: { data, form } as never }).body;
};
const send = async (token: string, form: Record<string, string>) => outcome(async () => more.actions.send((await ev(token, `/v/${token}/more`, form)) as never));
const locationOf = (r: { thrown?: unknown }) => new URL((r.thrown as { location: string }).location, 'http://x');
const cards = (body: string) => body.split('<li').filter((c) => c.includes('class="state'));

describe('I need more sheets: the link under Your shifts (4.1 item 4)', () => {
	test('shows with the petition on and a coming booking', async () => {
		const token = await personToken(db, orgId, DEVON);
		expect(text(await ownBody(token))).not.toContain('I need more sheets');
		await book(token, { pick: [PLAZA_FRI], have: '1' });
		const body = await ownBody(token);
		expect(body).toContain(`href="/v/${token}/more"`);
		expect(text(body)).toContain('I need more sheets');
		await db.update(schema.org).set({ petition_on: false }).where(eq(schema.org.id, orgId));
		expect(text(await ownBody(token))).not.toContain('I need more sheets');
	});
});

describe('I need more sheets: the page (4.5)', () => {
	test('the count and how questions in the spec 11 words, 4 in grey, Send the one primary key', async () => {
		const token = await personToken(db, orgId, DEVON);
		const body = await moreBody(token);
		const t = text(body);
		expect(t).toContain('More sheets');
		expect(t).toContain('Each sheet has 10 signature rows. How many sheets would you like?');
		expect(t).toContain('Most people use 3 to 5 sheets a shift.');
		expect(t).toContain('I can pick them up');
		expect(t).toContain("We'll figure out who you can get them from.");
		expect(t).toContain('I will need them dropped off');
		expect(t).toContain("You'll hear from us soon to schedule pickup or drop-off.");
		expect(t).not.toMatch(/\btext\b/i);
		expect(body).toMatch(/<input[^>]*name="n"[^>]*placeholder="4"[^>]*required/);
		expect(body).not.toMatch(/<input[^>]*name="n"[^>]*value="[45]"/);
		expect(primaries(body)).toBe(1);
		expect(t).toContain('Send');
	});

	test('the petition off is no page', async () => {
		await db.update(schema.org).set({ petition_on: false }).where(eq(schema.org.id, orgId));
		const token = await personToken(db, orgId, DEVON);
		await expect(more.load((await ev(token, `/v/${token}/more`)) as never)).rejects.toMatchObject({ status: 404 });
	});

	test('Send with no count, or no way, says what is missing and saves nothing', async () => {
		const token = await personToken(db, orgId, DEVON);
		const none = await send(token, { how: 'pickup' });
		expect(none.returned).toMatchObject({ status: 400, data: { error: 'Type how many sheets you would like.' } });
		const noWay = await send(token, { n: '4' });
		expect(noWay.returned).toMatchObject({ status: 400, data: { error: 'Pick how you want to get them.', typed: { n: '4', how: '' } } });
		expect(await db.select().from(schema.sheet_ask)).toEqual([]);
		// The answer typed shows again with the error.
		const body = await moreBody(token, (noWay.returned as { data: unknown }).data);
		expect(body).toMatch(/name="n"[^>]*value="4"/);
		expect(text(body)).toContain('Pick how you want to get them.');
	});

	test('Send saves the ask and goes back to the page with the thanks; every coming booking reads on the way', async () => {
		const token = await personToken(db, orgId, DEVON);
		await book(token, { pick: [PLAZA_FRI], have: '1' });
		await book(token, { pick: [MARKET_NEXT], have: '1' });
		expect(text(await ownBody(token)).match(/Booked, sheets in hand/g)).toHaveLength(2);
		const r = await send(token, { n: '5', how: 'dropoff' });
		const to = locationOf(r);
		expect(to.pathname).toBe(`/v/${token}`);
		expect(to.searchParams.get('done')).toBe("Sheet drop-off requested (5 sheets). We'll reach out soon to set a drop-off time.");
		const [row] = await db.select().from(schema.sheet_ask);
		expect(row).toMatchObject({ person_key: DEVON, count: 5, how: 'dropoff' });
		const t = text(await ownBody(token));
		expect(t.match(/Tentative: we'll call about sheets/g)).toHaveLength(2);
		expect(t).not.toContain('sheets in hand');
	});

	test('the thanks names only the shifts without sheets in hand', async () => {
		const token = await personToken(db, orgId, DEVON);
		await book(token, { pick: [PLAZA_FRI], n: '3', how: 'pickup' });
		await book(token, { pick: [MARKET_NEXT], have: '1' });
		const r = await send(token, { n: '5', how: 'pickup' });
		expect(locationOf(r).searchParams.get('done')).toBe("Sheet pickup requested (5 sheets). We'll reach out soon to set a pickup time and place. Your shift will stay tentative until pickup is scheduled.");
	});

	test('a delivery done after the ask turns them back to in hand; one done before it does not', async () => {
		const token = await personToken(db, orgId, DEVON);
		await book(token, { pick: [PLAZA_FRI], n: '3', how: 'pickup' });
		await book(token, { pick: [MARKET_NEXT], n: '3', how: 'pickup' });
		// A delivery done the day before the ask.
		await db.insert(schema.sheet_run).values({ org_id: orgId, kind: 'delivery', person_key: DEVON, runner: 'Rowan Sample', date: '2025-12-01', sheets: 3, done_at: new Date('2025-12-01T18:00:00Z') });
		expect(text(await ownBody(token)).match(/Booked, sheets in hand/g)).toHaveLength(2);
		await send(token, { n: '2', how: 'pickup' });
		expect(text(await ownBody(token)).match(/Tentative: we'll call about sheets/g)).toHaveLength(2);
		// The next day the new sheets come.
		vi.setSystemTime(new Date('2025-12-03T15:00:00Z'));
		await db.insert(schema.sheet_run).values({ org_id: orgId, kind: 'delivery', person_key: DEVON, runner: 'Rowan Sample', date: '2025-12-03', sheets: 2, done_at: new Date() });
		const t = text(await ownBody(token));
		expect(t.match(/Booked, sheets in hand/g)).toHaveLength(2);
		expect(t).not.toContain("we'll call about sheets");
	});

	test('a "Blank sheets delivered" handoff dated the day of the ask answers it, later the same day or earlier (final review I3)', async () => {
		const token = await personToken(db, orgId, DEVON);
		await book(token, { pick: [PLAZA_FRI], n: '3', how: 'pickup' });
		await book(token, { pick: [MARKET_NEXT], n: '3', how: 'pickup' });
		await send(token, { n: '2', how: 'pickup' });
		expect(text(await ownBody(token)).match(/Tentative: we'll call about sheets/g)).toHaveLength(2);
		// The same day (2 Dec), logged after the ask: answered, the tag is in hand.
		await db.insert(schema.handoff).values({ org_id: orgId, source_key: 'h-same-day', source_row: 2, person_key: DEVON, date: '2025-12-02', what_happened: 'Blank sheets delivered', sheets: 2 });
		const t = text(await ownBody(token));
		expect(t).not.toContain("we'll call about sheets");
		expect(t.match(/Booked, sheets in hand/g)).toHaveLength(2);
		expect((await db.select().from(schema.sheet_ask))[0].closed_at).toBeNull();
	});

	test('a handoff dated before the ask\'s day does not answer it, and the card never says in hand under on the way (final review I3, M2)', async () => {
		vi.setSystemTime(new Date('2025-12-01T15:00:00Z'));
		const token = await personToken(db, orgId, DEVON);
		await book(token, { pick: [PLAZA_FRI], n: '3', how: 'pickup' });
		await db.insert(schema.handoff).values({ org_id: orgId, source_key: 'h-before', source_row: 2, person_key: DEVON, date: '2025-12-01', what_happened: 'Blank sheets delivered', sheets: 3 });
		expect(text(await ownBody(token))).toContain('3 in hand');
		vi.setSystemTime(new Date('2025-12-02T15:00:00Z'));
		await send(token, { n: '2', how: 'pickup' });
		await db.insert(schema.handoff).values({ org_id: orgId, source_key: 'h-ahead', source_row: 3, person_key: DEVON, date: '2025-12-04', what_happened: 'Blank sheets delivered', sheets: 2 });
		const t = text(await ownBody(token));
		expect(t).toContain("Tentative: we'll call about sheets");
		expect(t).not.toContain('in hand');
		// The handoff dated ahead counts once its day comes.
		vi.setSystemTime(new Date('2025-12-04T15:00:00Z'));
		expect(text(await ownBody(token))).toContain('Booked, sheets in hand');
	});

	test('a moved drop-off ask stays on the way once its run has a runner, until the run is done (fix round 2, N1)', async () => {
		const token = await personToken(db, orgId, DEVON);
		await book(token, { pick: [PLAZA_FRI], have: '1' });
		await book(token, { pick: [MARKET_NEXT], have: '1' });
		await send(token, { n: '2', how: 'dropoff' });
		const [ask] = await db.select().from(schema.sheet_ask);
		expect(ask.run_id).not.toBeNull();
		await db.update(schema.sheet_run).set({ runner: 'Rowan Sample', runner_key: 'email:rowan@example.org' }).where(eq(schema.sheet_run.id, ask.run_id!));
		let t = text(await ownBody(token));
		expect(t.match(/Tentative: we'll call about sheets/g)).toHaveLength(2);
		expect(t).not.toContain('in hand');
		vi.setSystemTime(new Date('2025-12-03T15:00:00Z'));
		await db.update(schema.sheet_run).set({ done_at: new Date() }).where(eq(schema.sheet_run.id, ask.run_id!));
		t = text(await ownBody(token));
		expect(t.match(/Booked, sheets in hand/g)).toHaveLength(2);
		expect(t).not.toContain("we'll call about sheets");
	});

	test('with no coming shift the thanks leaves out the line about shifts', async () => {
		const token = await personToken(db, orgId, DEVON);
		const r = await send(token, { n: '1', how: 'pickup' });
		expect(locationOf(r).searchParams.get('done')).toBe("Sheet pickup requested (1 sheet). We'll reach out soon to set a pickup time and place.");
		const rendered = render(ownPage as never, { props: { data: await own.load((await ev(token, `/v/${token}${locationOf(r).search}`)) as never), form: null } as never }).body;
		expect(rendered).toMatch(/class="notice-sheets[^"]*"[^>]*role="status">Sheet pickup requested \(1 sheet\)/);
		const plain = render(ownPage as never, { props: { data: await own.load((await ev(token, `/v/${token}?done=${encodeURIComponent('Saved your usual days.')}`)) as never), form: null } as never }).body;
		expect(plain).toMatch(/class="paper card[^"]*"[^>]*role="status">Saved your usual days\./);
	});
});
