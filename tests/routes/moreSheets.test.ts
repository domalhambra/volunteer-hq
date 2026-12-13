import { and, eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { render } from 'svelte/server';
import * as schema from '../../src/lib/server/db/schema';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { makeWorkbook, withExtraColumn } from '../fixtures/workbook';
import { eventFor, outcome } from '../helpers/event';
import { moveOver } from '../../src/lib/server/app/settings';
import { personToken } from '../../src/lib/server/app/tokens';
import { syncedCompute, syncedWorkbook } from '../helpers/syncedWorkbook';
import { sheetsHolding, shown } from '../helpers/fakeSheets';
import { FOR_SHIFT_HEADER } from '../../src/lib/workbook/shape';
import { drainWrites } from '../../src/lib/server/sync/outbox';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));
import * as own from '../../src/routes/(public)/v/[token]/+page.server';
import ownPage from '../../src/routes/(public)/v/[token]/+page.svelte';
import * as more from '../../src/routes/(public)/v/[token]/more/+page.server';
import morePage from '../../src/routes/(public)/v/[token]/more/+page.svelte';
import * as report from '../../src/routes/(public)/v/[token]/report/+page.server';
import reportPage from '../../src/routes/(public)/v/[token]/report/+page.svelte';
import * as sheetsRoute from '../../src/routes/(public)/v/[token]/sheets/+page.server';

type Db = Awaited<ReturnType<typeof testDb>>;
const DEVON = 'email:devon@example.org';
const BLAKE = 'email:blake@example.org';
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
const bookingOf = async (personKey: string, shiftKey: string) =>
	(await db.select().from(schema.booking).where(and(eq(schema.booking.person_key, personKey), eq(schema.booking.shift_key, shiftKey))))[0];
const moreUrl = (token: string, key: string) => `/v/${token}/more?shift=${encodeURIComponent(key)}`;
const moreBody = async (token: string, key: string, form: unknown = null) => {
	const data = await more.load((await ev(token, moreUrl(token, key))) as never);
	return render(morePage as never, { props: { data, form } as never }).body;
};
const send = async (token: string, key: string, form: Record<string, string>) =>
	outcome(async () => more.actions.send((await ev(token, moreUrl(token, key), form)) as never));
const locationOf = (r: { thrown?: unknown }) => new URL((r.thrown as { location: string }).location, 'http://x');

describe('D2a: I need more sheets for this shift moves onto each eligible shift card', () => {
	test('no general button under Your shifts; card shows button only after delivery and until shift end', async () => {
		const token = await personToken(db, orgId, DEVON);
		expect(text(await ownBody(token))).not.toContain('I need more sheets');

		// Booked needing pickup, not yet delivered -> no button on card or below Your shifts.
		await book(token, { pick: [PLAZA_FRI], n: '3', how: 'pickup' });
		const friKey = (await bookingOf(DEVON, PLAZA_FRI)).source_key;
		let body = await ownBody(token);
		expect(text(body)).not.toContain('I need more sheets');
		expect(body).not.toContain(`/v/${token}/more`);

		// Once delivery is done, the shift card shows "I need more sheets for this shift".
		await db.insert(schema.sheet_run).values({ org_id: orgId, kind: 'delivery', person_key: DEVON, runner: 'Rowan Sample', date: '2025-12-03', sheets: 3, done_at: new Date('2025-12-03T15:00:00Z') });
		body = await ownBody(token);
		expect(text(body)).toContain('I need more sheets for this shift');
		expect(body).toContain(`href="/v/${token}/more?shift=${encodeURIComponent(friKey)}"`);

		// During the shift (12 pm EST = 17:00Z, shift is 11 am to 2 pm EST), the button still shows.
		vi.setSystemTime(new Date('2025-12-05T17:00:00Z'));
		body = await ownBody(token);
		expect(text(body)).toContain('I need more sheets for this shift');

		// At shift end (2 pm EST = 19:00Z), the shift leaves Your shifts and the button is gone.
		vi.setSystemTime(new Date('2025-12-05T19:00:00Z'));
		body = await ownBody(token);
		expect(text(body)).not.toContain('I need more sheets for this shift');

		// Petition off hides it too.
		vi.setSystemTime(new Date('2025-12-04T15:00:00Z'));
		await db.update(schema.org).set({ petition_on: false }).where(eq(schema.org.id, orgId));
		expect(text(await ownBody(token))).not.toContain('I need more sheets');
	});

	test('uses reportEndInstant (start + 3 hours) when end_time is blank', async () => {
		const token = await personToken(db, orgId, DEVON);
		await db.update(schema.shift).set({ end_time: '' }).where(eq(schema.shift.source_key, PLAZA_FRI));
		await book(token, { pick: [PLAZA_FRI], have: '1' });
		const friKey = (await bookingOf(DEVON, PLAZA_FRI)).source_key;

		// 1:59 pm EST (18:59Z) -> before start + 3h (14:00 EST / 19:00Z) -> shows.
		vi.setSystemTime(new Date('2025-12-05T18:59:00Z'));
		expect(text(await ownBody(token))).toContain('I need more sheets for this shift');
		expect(await more.load((await ev(token, moreUrl(token, friKey))) as never)).toMatchObject({ shiftKey: friKey });

		// 2:00 pm EST (19:00Z) -> ended -> gone from card; /more sends their own started booking back with the notice (B1, 2026-12-12).
		vi.setSystemTime(new Date('2025-12-05T19:00:00Z'));
		expect(text(await ownBody(token))).not.toContain('I need more sheets for this shift');
		await expect(more.load((await ev(token, moreUrl(token, friKey))) as never)).rejects.toMatchObject({
			status: 303,
			location: `/v/${token}?done=${encodeURIComponent("Oops! This shift has already started, so it can't be changed here. Please book another shift.")}`
		});
	});

	test('before delivery in a synced group, Change on the shift updates the same Sheet log row', async () => {
		vi.spyOn(console, 'log').mockImplementation(() => {});
		let wb = syncedWorkbook();
		wb = withExtraColumn(wb, 'Sheet log', FOR_SHIFT_HEADER, wb['Sheet log'][0].length);
		db = await testDb();
		held.db = db;
		orgId = await seededGroup(db, shown(wb, syncedCompute));
		await db.update(schema.org).set({ mode: 'synced', petition_on: true }).where(eq(schema.org.id, orgId));
		const g = sheetsHolding(wb, syncedCompute);
		const token = await personToken(db, orgId, DEVON);

		// Book Test Plaza 7-8 am with 3 sheets pickup.
		const PLAZA_EARLY = 'shift:place:test plaza:2025-12-05:07:00-08:00';
		await book(token, { pick: [PLAZA_EARLY], n: '3', how: 'pickup' });
		await drainWrites(db, orgId, new Date(), g.writer, () => new Date());
		const b = await bookingOf(DEVON, PLAZA_EARLY);
		const [planBefore] = await db.select().from(schema.sheet_plan).where(eq(schema.sheet_plan.booking_key, b.source_key));
		const [stackBefore] = await db.select().from(schema.sheet_stack).where(eq(schema.sheet_stack.id, planBefore.stack_id!));
		expect(stackBefore.sheet_log_id).toBeTruthy();

		// Before delivery: no "I need more sheets for this shift" button.
		expect(text(await ownBody(token))).not.toContain('I need more sheets for this shift');

		// Change via /sheets updates the same Sheet log row!
		const res = await outcome(async () =>
			sheetsRoute.actions.need((await ev(token, `/v/${token}/sheets?booking=${encodeURIComponent(b.source_key)}`, { n: '6', how: 'dropoff', instructions: 'Front porch' })) as never)
		);
		expect(res.thrown).toMatchObject({ status: 303 });
		await drainWrites(db, orgId, new Date(), g.writer, () => new Date());
		const [stackAfter] = await db.select().from(schema.sheet_stack).where(eq(schema.sheet_stack.id, planBefore.stack_id!));
		expect(stackAfter.sheet_log_id).toBe(stackBefore.sheet_log_id);
		const grid = g.wb['Sheet log'];
		const h = grid[0] as string[];
		const row = grid.find((r) => r[h.indexOf('ID')] === stackBefore.sheet_log_id)!;
		expect(String(row[h.indexOf('Sheets')])).toBe('6');
	});
});

describe('D2b, D2c, N7: the per-shift request page (/v/<token>/more?shift=...)', () => {
	test('with no shift query value, redirects back to the Volunteer Scheduling Page', async () => {
		const token = await personToken(db, orgId, DEVON);
		const r = await outcome(async () => more.load((await ev(token, `/v/${token}/more`)) as never));
		expect(r.thrown).toMatchObject({ status: 303, location: `/v/${token}` });
	});

	test('returns 404 when petition off, mirror, unknown shift, other person shift, cancelled, before delivery, or after end (GET and POST)', async () => {
		const token = await personToken(db, orgId, DEVON);
		await book(token, { pick: [PLAZA_FRI], n: '3', how: 'pickup' });
		const friKey = (await bookingOf(DEVON, PLAZA_FRI)).source_key;
		const blakeKey = (await bookingOf(BLAKE, 'shift:place:example market:2025-12-04:09:00-12:00')).source_key;

		// Before delivery -> 404 on GET and POST
		await expect(more.load((await ev(token, moreUrl(token, friKey))) as never)).rejects.toMatchObject({ status: 404 });
		await expect(more.actions.send((await ev(token, moreUrl(token, friKey), { n: '3', how: 'pickup' })) as never)).rejects.toMatchObject({ status: 404 });

		// Other person's booking -> 404
		await expect(more.load((await ev(token, moreUrl(token, blakeKey))) as never)).rejects.toMatchObject({ status: 404 });
		await expect(more.actions.send((await ev(token, moreUrl(token, blakeKey), { n: '3', how: 'pickup' })) as never)).rejects.toMatchObject({ status: 404 });

		// Missing / unknown shift -> 404 on GET and POST
		await expect(more.load((await ev(token, moreUrl(token, 'row:nope'))) as never)).rejects.toMatchObject({ status: 404 });
		await expect(more.actions.send((await ev(token, `/v/${token}/more`, { n: '3', how: 'pickup' })) as never)).rejects.toMatchObject({ status: 404 });

		// Deliver sheets, then cancel -> 404
		await db.insert(schema.sheet_run).values({ org_id: orgId, kind: 'delivery', person_key: DEVON, runner: 'Rowan Sample', date: '2025-12-02', sheets: 3, done_at: new Date() });
		await db.update(schema.booking).set({ state: 'cancelled' }).where(eq(schema.booking.source_key, friKey));
		await expect(more.load((await ev(token, moreUrl(token, friKey))) as never)).rejects.toMatchObject({ status: 404 });
		await expect(more.actions.send((await ev(token, moreUrl(token, friKey), { n: '3', how: 'pickup' })) as never)).rejects.toMatchObject({ status: 404 });

		// Un-cancel, then petition off -> 404
		await db.update(schema.booking).set({ state: 'booked' }).where(eq(schema.booking.source_key, friKey));
		await db.update(schema.org).set({ petition_on: false }).where(eq(schema.org.id, orgId));
		await expect(more.load((await ev(token, moreUrl(token, friKey))) as never)).rejects.toMatchObject({ status: 404 });

		// Mirror -> 404
		await db.update(schema.org).set({ petition_on: true, mode: 'mirror' }).where(eq(schema.org.id, orgId));
		await expect(more.load((await ev(token, moreUrl(token, friKey))) as never)).rejects.toMatchObject({ status: 404 });
	});

	test('D2b & N7: heading, subline, address on file, missing address line, optional box, and same-day notice', async () => {
		const token = await personToken(db, orgId, DEVON);
		await book(token, { pick: [PLAZA_FRI], have: '1' });
		const friKey = (await bookingOf(DEVON, PLAZA_FRI)).source_key;

		// With address on file (and future day -> no same-day notice)
		await db.update(schema.person).set({ home_address: '12 Sample St NE', unit: 'Apt 2' }).where(eq(schema.person.source_key, DEVON));
		let body = await moreBody(token, friKey);
		let t = text(body);
		expect(t).toContain('More sheets for your shift');
		expect(t).toContain('For Test Plaza on Friday, December 5th, 11 am to 2 pm.');
		expect(t).not.toContain('Your shift is today, so timing is tight.');
		expect(t).toContain('Address we have on file: 12 Sample St NE, Apt 2');
		expect(t).toContain('If this address changed, let us know in the box below.');
		expect(t).toContain('Anything we should know to drop them off? (you can skip this)');
		expect(body).toContain('placeholder="Gate code, apartment number, where to leave them, or a different drop-off address"');
		expect(body).toMatch(/<input[^>]*name="n"[^>]*required/);
		expect(body).not.toMatch(/<input[^>]*name="n"[^>]*placeholder=/);
		expect(primaries(body)).toBe(1);

		// With no address on file
		await db.update(schema.person).set({ home_address: null, unit: null }).where(eq(schema.person.source_key, DEVON));
		t = text(await moreBody(token, friKey));
		expect(t).toContain("We don't have an address on file for you yet. Type your drop-off address below, or we'll ask for it when we call to schedule drop-off.");

		// Same-day notice shows on shift's own day
		vi.setSystemTime(new Date('2025-12-05T15:00:00Z'));
		t = text(await moreBody(token, friKey));
		expect(t).toContain("Your shift is today, so timing is tight. We'll do our best to get extra sheets to you in time, and we'll let you know right away if we can't.");
	});

	test('Send with no count, or no way, says what is missing and keeps typed values', async () => {
		const token = await personToken(db, orgId, DEVON);
		await book(token, { pick: [PLAZA_FRI], have: '1' });
		const friKey = (await bookingOf(DEVON, PLAZA_FRI)).source_key;

		const none = await send(token, friKey, { how: 'pickup' });
		expect(none.returned).toMatchObject({ status: 400, data: { countError: 'How many sheets? Type a number.' } });
		const noWay = await send(token, friKey, { n: '4', instructions: 'Side gate' });
		expect(noWay.returned).toMatchObject({ status: 400, data: { error: 'Pick how you want to get them.', typed: { n: '4', how: '', instructions: 'Side gate' } } });
		expect(await db.select().from(schema.sheet_ask)).toEqual([]);

		const body = await moreBody(token, friKey, (noWay.returned as { data: unknown }).data);
		expect(body).toMatch(/name="n"[^>]*value="4"/);
		expect(body).toContain('Side gate');
		expect(text(body)).toContain('Pick how you want to get them.');
	});

	test('D2c: Send saves the ask tied to the chosen shift and shows exact thanks lines (future and same-day)', async () => {
		const token = await personToken(db, orgId, DEVON);
		await book(token, { pick: [PLAZA_FRI], have: '1' });
		await book(token, { pick: [MARKET_NEXT], have: '1' });
		const friKey = (await bookingOf(DEVON, PLAZA_FRI)).source_key;
		const marketKey = (await bookingOf(DEVON, MARKET_NEXT)).source_key;

		// Future day, drop-off with N7 instructions
		await db.update(schema.person).set({ drop_off_instructions: null }).where(eq(schema.person.source_key, DEVON));
		let r = await send(token, marketKey, { n: '5', how: 'dropoff', instructions: 'Leave on porch' });
		let to = locationOf(r);
		expect(to.pathname).toBe(`/v/${token}`);
		expect(to.searchParams.get('done')).toBe(
			"Request received for 5 more sheets for Example Market on December 11th. You chose drop-off. We'll reach out soon to set a drop-off time."
		);
		expect((await db.select().from(schema.sheet_ask))[0]).toMatchObject({
			person_key: DEVON,
			booking_key: marketKey,
			count: 5,
			how: 'dropoff',
			delivery_instructions: 'Leave on porch'
		});
		expect((await db.select().from(schema.person).where(eq(schema.person.source_key, DEVON)))[0].drop_off_instructions).toBe('Leave on porch');

		// Rendered banner on /v/<token> uses notice-sheets styling
		const rendered = render(ownPage as never, { props: { data: await own.load((await ev(token, `/v/${token}${to.search}`)) as never), form: null } as never }).body;
		expect(rendered).toMatch(/class="notice-sheets[^"]*"[^>]*role="status">Request received for 5 more sheets/);

		// Future day, pickup on another shift -> new row
		r = await send(token, friKey, { n: '1', how: 'pickup' });
		expect(locationOf(r).searchParams.get('done')).toBe(
			"Request received for 1 more sheet for Test Plaza on December 5th. You chose pickup. We'll reach out soon to set a pickup time and place."
		);
		expect(await db.select().from(schema.sheet_ask)).toHaveLength(2);

		// Same-day pickup and drop-off
		vi.setSystemTime(new Date('2025-12-05T15:00:00Z'));
		r = await send(token, friKey, { n: '2', how: 'pickup' });
		expect(locationOf(r).searchParams.get('done')).toBe(
			"Request received for 2 more sheets for your shift today at Test Plaza. Because your shift is today, we'll do our best and reach out as soon as we can about pickup."
		);
		r = await send(token, friKey, { n: '1', how: 'dropoff' });
		expect(locationOf(r).searchParams.get('done')).toBe(
			"Request received for 1 more sheet for your shift today at Test Plaza. Because your shift is today, we'll do our best and reach out as soon as we can about drop-off."
		);
	});
});

describe('Item 6 & P-9: after-report thanks screen More sheets button names the next shift', () => {
	test('links to next booked shift at #shift-... before delivery, /more?shift=... after delivery, names the shift day, and hides when no next shift is booked', async () => {
		const token = await personToken(db, orgId, DEVON);
		await book(token, { pick: [PLAZA_FRI], n: '3', how: 'pickup' });
		await book(token, { pick: [MARKET_NEXT], n: '3', how: 'pickup' });
		const friKey = (await bookingOf(DEVON, PLAZA_FRI)).source_key;
		const marketKey = (await bookingOf(DEVON, MARKET_NEXT)).source_key;

		// Report after Friday's shift ends; Thursday Dec 11 shift has no sheets delivered yet -> links to #shift-<marketKey>
		vi.setSystemTime(new Date('2025-12-06T15:00:00Z'));
		await outcome(async () => report.actions.send((await ev(token, `/v/${token}/report?booking=${encodeURIComponent(friKey)}&went=no&step=check`, {})) as never));
		let data = await report.load((await ev(token, `/v/${token}/report?booking=${encodeURIComponent(friKey)}`)) as never);
		let body = render(reportPage as never, { props: { data, form: null } as never }).body;
		expect(body).toContain('More sheets for Thu Dec 11');
		expect(body).not.toContain('>I need more sheets<');
		expect(body).toContain(`href="/v/${token}#shift-${encodeURIComponent(marketKey)}"`);

		// Once sheets reach Devon, the thanks button opens the next shift's top-up page directly with the same label.
		await db.insert(schema.sheet_run).values({ org_id: orgId, kind: 'delivery', person_key: DEVON, runner: 'Rowan Sample', date: '2025-12-06', sheets: 3, done_at: new Date() });
		data = await report.load((await ev(token, `/v/${token}/report?booking=${encodeURIComponent(friKey)}`)) as never);
		body = render(reportPage as never, { props: { data, form: null } as never }).body;
		expect(body).toContain('More sheets for Thu Dec 11');
		expect(body).toContain(`href="/v/${token}/more?shift=${encodeURIComponent(marketKey)}"`);

		// If the next shift is cancelled, the button hides.
		await db.update(schema.booking).set({ state: 'cancelled' }).where(eq(schema.booking.source_key, marketKey));
		data = await report.load((await ev(token, `/v/${token}/report?booking=${encodeURIComponent(friKey)}`)) as never);
		body = render(reportPage as never, { props: { data, form: null } as never }).body;
		expect(text(body)).not.toContain('More sheets for');
	});
});
