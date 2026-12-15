// Dennis's round 2 on the volunteer pages (2026-12-12): a started shift goes back with a notice (B1),
// a shift within the hour is booked by phone when sheets are needed (B2, C1), and the footer (C5).
import { and, eq } from 'drizzle-orm';
import { createRawSnippet } from 'svelte';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { render } from 'svelte/server';
import * as schema from '../../src/lib/server/db/schema';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { makeWorkbook } from '../fixtures/workbook';
import { controls } from '../helpers/html';
import { eventFor, outcome } from '../helpers/event';
import { moveOver } from '../../src/lib/server/app/settings';
import { personToken } from '../../src/lib/server/app/tokens';
import { saveSheetPlan } from '../../src/lib/server/app/sheetPlan';
import { groupContact } from '../../src/lib/schedule/contact';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));
vi.mock('$app/state', () => ({ navigating: { to: null } }));
vi.mock('$app/navigation', () => ({ afterNavigate: () => {} }));
import * as publicLayoutLoad from '../../src/routes/(public)/+layout.server';
import PublicLayout from '../../src/routes/(public)/+layout.svelte';
import * as own from '../../src/routes/(public)/v/[token]/+page.server';
import ownPage from '../../src/routes/(public)/v/[token]/+page.svelte';
import * as sheets from '../../src/routes/(public)/v/[token]/sheets/+page.server';
import sheetsPage from '../../src/routes/(public)/v/[token]/sheets/+page.svelte';
import * as cant from '../../src/routes/(public)/v/[token]/cant/+page.server';
import * as more from '../../src/routes/(public)/v/[token]/more/+page.server';
import * as signup from '../../src/routes/(public)/join/[slug]/new/+page.server';
import ContactFooter from '../../src/lib/components/ContactFooter.svelte';
import CallDennis from '../../src/lib/components/CallDennis.svelte';

type Db = Awaited<ReturnType<typeof testDb>>;
const BLAKE = 'email:blake@example.org';
const DEVON = 'email:devon@example.org';
// Thursday 9 am Eastern (14:00Z); Blake is booked on it in the made-up workbook.
const MARKET_THU = 'shift:place:example market:2025-12-04:09:00-12:00';
// Friday 11 am Eastern (16:00Z), open.
const PLAZA_FRI = 'shift:place:test plaza:2025-12-05:11:00-14:00';
const STARTED = "Oops! This shift has already started, so it can't be changed here. Please book another shift.";
const text = (body: string) => body.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<!--[^>]*-->/g, '').replace(/<[^>]*>/g, ' ').replace(/&#39;/g, "'").replace(/\s+/g, ' ');
const enc = (v: string) => new URLSearchParams({ v }).toString().slice(2);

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
const locationOf = (r: { thrown?: unknown }) => new URL((r.thrown as { location: string }).location, 'http://x');
const bookingOf = async (personKey: string, shiftKey: string) =>
	(await db.select().from(schema.booking).where(and(eq(schema.booking.person_key, personKey), eq(schema.booking.shift_key, shiftKey))))[0];
const ownLoad = async (token: string, query = '') => (await own.load((await ev(token, `/v/${token}${query}`)) as never)) as unknown as Record<string, unknown>;
const ownBody = async (token: string, query = '') => render(ownPage as never, { props: { data: await ownLoad(token, query), form: null } as never }).body;
const counts = async () => ({
	bookings: JSON.stringify(await db.select().from(schema.booking).orderBy(schema.booking.source_key)),
	plans: (await db.select().from(schema.sheet_plan)).length,
	asks: (await db.select().from(schema.sheet_ask)).length,
	changes: (await db.select().from(schema.change)).length
});
const startedNotice = (r: { thrown?: unknown }) => {
	expect(r.thrown).toMatchObject({ status: 303 });
	expect(locationOf(r).searchParams.get('done')).toBe(STARTED);
};

describe('B1: a started shift goes back to the page with the notice, and nothing changes', () => {
	const blakeOnThursday = async () => {
		const token = await personToken(db, orgId, BLAKE);
		const key = (await bookingOf(BLAKE, MARKET_THU)).source_key;
		await saveSheetPlan(db, orgId, 'x', [key], { has: 'have', sheets: null, deliverTo: null, wantBy: null, pickupAt: null });
		// Thursday 9:30 am Eastern: the shift started half an hour ago.
		vi.setSystemTime(new Date('2025-12-04T14:30:00Z'));
		return { token, key };
	};

	test('the sheets page, its have and need saves, the cant page and its actions, the more page and send, and I\'ll be there', async () => {
		const { token, key } = await blakeOnThursday();
		const before = await counts();
		const qs = `?booking=${enc(key)}`;
		startedNotice(await outcome(async () => sheets.load((await ev(token, `/v/${token}/sheets${qs}`)) as never)));
		startedNotice(await outcome(async () => sheets.actions.have((await ev(token, `/v/${token}/sheets${qs}`, {})) as never)));
		startedNotice(await outcome(async () => sheets.actions.need((await ev(token, `/v/${token}/sheets${qs}`, { n: '3', how: 'pickup' })) as never)));
		startedNotice(await outcome(async () => cant.load((await ev(token, `/v/${token}/cant${qs}`)) as never)));
		for (const action of ['cancel', 'putback', 'why'] as const)
			startedNotice(await outcome(async () => cant.actions[action]((await ev(token, `/v/${token}/cant${qs}`, { why: 'other' })) as never)));
		startedNotice(await outcome(async () => own.actions.confirm((await ev(token, `/v/${token}`, { booking: key })) as never)));
		// I need more sheets stays open until the shift ends, by design (D2a: a top-up mid-shift); once it no longer
		// takes an ask, the volunteer's own booking goes back with the notice instead of not found.
		const during = (await more.load((await ev(token, `/v/${token}/more?shift=${enc(key)}`)) as never)) as { shiftKey: string };
		expect(during.shiftKey).toBe(key);
		vi.setSystemTime(new Date('2025-12-04T17:01:00Z'));
		const before2 = await counts();
		startedNotice(await outcome(async () => more.load((await ev(token, `/v/${token}/more?shift=${enc(key)}`)) as never)));
		startedNotice(await outcome(async () => more.actions.send((await ev(token, `/v/${token}/more?shift=${enc(key)}`, { n: '3', how: 'pickup' })) as never)));
		expect(await counts()).toEqual(before2);
		// Never cancelled, never changed (C2).
		expect(await counts()).toEqual(before);
		expect((await bookingOf(BLAKE, MARKET_THU)).state).not.toBe('cancelled');
		// The page shows the notice.
		expect(text(await ownBody(token, `?done=${enc(STARTED)}`))).toContain(STARTED);
	});

	test('a booking that is not theirs still says not found', async () => {
		const { key } = await blakeOnThursday();
		const devon = await personToken(db, orgId, DEVON);
		const page = await outcome(async () => sheets.load((await ev(devon, `/v/${devon}/sheets?booking=${enc(key)}`)) as never));
		expect(page.thrown).toMatchObject({ status: 404 });
		const confirm = await outcome(async () => own.actions.confirm((await ev(devon, `/v/${devon}`, { booking: key })) as never));
		expect(confirm.returned).toMatchObject({ status: 404 });
		const cancel = await outcome(async () => cant.actions.cancel((await ev(devon, `/v/${devon}/cant?booking=${enc(key)}`, {})) as never));
		expect(JSON.stringify(cancel)).not.toContain('already started');
	});

	test('before the start the pages work as before', async () => {
		const token = await personToken(db, orgId, BLAKE);
		const key = (await bookingOf(BLAKE, MARKET_THU)).source_key;
		vi.setSystemTime(new Date('2025-12-04T13:59:00Z'));
		const data = (await sheets.load((await ev(token, `/v/${token}/sheets?booking=${enc(key)}`)) as never)) as { keys: string[] };
		expect(data.keys).toEqual([key]);
	});
});

describe('B2 and C1: a shift within the hour', () => {
	// Friday 10:20 am Eastern: Test Plaza starts in 40 minutes.
	const soon = () => vi.setSystemTime(new Date('2025-12-05T15:20:00Z'));

	test('the day row shows the two ways, with a call and a text link, and Pick this shift', async () => {
		soon();
		const token = await personToken(db, orgId, DEVON);
		const data = await ownLoad(token, '?day=2025-12-05');
		const row = (data.rows as { key: string; lastHour: string | null }[]).find((r) => r.key === PLAZA_FRI)!;
		expect(row.lastHour).toBe('Starts in 40 minutes');
		const body = render(ownPage as never, { props: { data, form: null } as never }).body;
		const t = text(body);
		expect(t).toContain('Starts in 40 minutes: two ways to book');
		expect(t).toContain('I already have petition sheets');
		expect(t).toContain('I need petition sheets');
		expect(t).toContain("There isn't time to get sheets to you online. Call or text Dennis to book this shift.");
		expect(body).toContain('href="tel:+12029051153"');
		expect(body).toContain('href="sms:+12029051153"');
		expect(controls(body).some((c) => c.text === 'Pick this shift')).toBe(true);
	});

	test('more than an hour ahead, or with the petition off, the row is plain', async () => {
		vi.setSystemTime(new Date('2025-12-05T14:59:00Z'));
		const token = await personToken(db, orgId, DEVON);
		const early = await ownLoad(token, '?day=2025-12-05');
		expect((early.rows as { key: string; lastHour: string | null }[]).find((r) => r.key === PLAZA_FRI)!.lastHour).toBeNull();
		soon();
		await db.update(schema.org).set({ petition_on: false }).where(eq(schema.org.id, orgId));
		const off = await ownLoad(token, '?day=2025-12-05');
		expect((off.rows as { key: string; lastHour: string | null }[]).find((r) => r.key === PLAZA_FRI)!.lastHour).toBeNull();
	});

	test('the Sheets step swaps I need sheets for the call card; I already have sheets still books', async () => {
		soon();
		const token = await personToken(db, orgId, DEVON);
		const body = await ownBody(token, `?pick=${enc(PLAZA_FRI)}&step=sheets&want=need`);
		const t = text(body);
		expect(t).toContain('Your shift at Test Plaza starts at 11 am, in 40 minutes.');
		expect(t).toContain('It starts too soon for us to get sheets to you online. Call or text Dennis to book this shift.');
		expect(body).toContain('href="tel:+12029051153"');
		expect(controls(body).some((c) => c.text === 'I need sheets')).toBe(false);
		// The need questions stay shut even with want=need in the address.
		expect(t).not.toContain('How many sheets would you like?');
		expect(controls(body).some((c) => c.text === 'I already have sheets')).toBe(true);
		const r = await outcome(async () => own.actions.book((await ev(token, `/v/${token}`, { pick: PLAZA_FRI, have: '1' })) as never));
		expect(locationOf(r).searchParams.getAll('done')).toEqual([PLAZA_FRI]);
		expect((await bookingOf(DEVON, PLAZA_FRI)).state).toBe('booked');
	});

	test('last-hour rule stays the same for a holder, with I already have sheets as primary', async () => {
		await db.insert(schema.handoff).values({ org_id: orgId, source_key: 'h-last-hour', source_row: 2, person_key: DEVON, date: '2025-11-20', what_happened: 'Blank sheets delivered', sheets: 5 });
		soon();
		const token = await personToken(db, orgId, DEVON);
		const body = await ownBody(token, `?pick=${enc(PLAZA_FRI)}&step=sheets`);
		const t = text(body);
		expect(t).toContain('You have 5 sheets from Thu, Nov 20.');
		expect(t).toContain('Your shift at Test Plaza starts at 11 am, in 40 minutes.');
		const haveBtn = controls(body).find((c) => c.text === 'I already have sheets');
		expect(haveBtn?.attrs.class).toContain('key-primary');
		expect(body.match(/class="[^"]*\bkey-primary\b/g)).toHaveLength(1);
		const r = await outcome(async () => own.actions.book((await ev(token, `/v/${token}`, { pick: PLAZA_FRI, n: '3', how: 'pickup' })) as never));
		expect(locationOf(r).searchParams.get('late')).toBe('1');
		expect(await bookingOf(DEVON, PLAZA_FRI)).toBeUndefined();
	});

	test('the server refuses a need answer from a stale page, and writes nothing', async () => {
		soon();
		const token = await personToken(db, orgId, DEVON);
		const before = await counts();
		for (const how of ['pickup', 'dropoff']) {
			const r = await outcome(async () => own.actions.book((await ev(token, `/v/${token}`, { pick: PLAZA_FRI, n: '3', how })) as never));
			expect(r.thrown).toMatchObject({ status: 303 });
			expect(locationOf(r).searchParams.get('step')).toBe('sheets');
			expect(locationOf(r).searchParams.get('late')).toBe('1');
			const s = await outcome(async () => own.actions.sheets((await ev(token, `/v/${token}`, { pick: PLAZA_FRI, n: '3', how, want: 'need' })) as never));
			expect(locationOf(s).searchParams.get('late')).toBe('1');
			expect(locationOf(s).searchParams.get('n')).toBeNull();
		}
		expect(await counts()).toEqual(before);
		const t = text(await ownBody(token, `?pick=${enc(PLAZA_FRI)}&step=sheets&late=1`));
		expect(t).toContain('This shift starts within the hour, so there isn\'t time to get sheets to you online. Call or text Dennis at 202-905-1153 to book it.');
	});

	test('a booked shift within the hour: I actually need sheets shows the call card and the need save is refused', async () => {
		const token = await personToken(db, orgId, DEVON);
		await outcome(async () => own.actions.book((await ev(token, `/v/${token}`, { pick: PLAZA_FRI, have: '1' })) as never));
		const key = (await bookingOf(DEVON, PLAZA_FRI)).source_key;
		soon();
		const data = await sheets.load((await ev(token, `/v/${token}/sheets?booking=${enc(key)}&want=need`)) as never);
		const body = render(sheetsPage as never, { props: { data, form: null } as never }).body;
		expect(text(body)).toContain('Your shift starts in 40 minutes, too soon for us to get sheets to you online. Call or text Dennis.');
		expect(controls(body).some((c) => c.text === 'I need sheets')).toBe(false);
		expect(text(body)).not.toContain('How many sheets would you like?');
		const r = await outcome(async () => sheets.actions.need((await ev(token, `/v/${token}/sheets?booking=${enc(key)}`, { n: '3', how: 'pickup' })) as never));
		expect(r.returned).toMatchObject({ status: 400, data: { error: "This shift starts within the hour, so there isn't time to get sheets to you online. Call or text Dennis at 202-905-1153." } });
		expect((await db.select().from(schema.sheet_plan).where(eq(schema.sheet_plan.booking_key, key)))[0].has).toBe('have');
	});
});

describe('C5: the footer and the call card', () => {
	test('the footer links the email and gives text or call as plain words', () => {
		const body = render(ContactFooter as never, { props: {} as never }).body;
		const flat = body.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<!--[^>]*-->/g, '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
		expect(flat).toBe('Questions? Ask Dennis Jaffe, Volunteer Coordinator. Email Dennis@JainForDC.com. Text or call 202-905-1153.');
		expect(body).toContain('href="mailto:Dennis@JainForDC.com"');
		expect(body).not.toContain('href="sms:');
		expect(body).not.toContain('href="tel:');
	});

	test('the call card is two plain links, so it needs no script', () => {
		const body = render(CallDennis as never, { props: {} as never }).body;
		const links = controls(body);
		expect(links.map((l) => l.attrs.href)).toEqual(['tel:+12029051153', 'sms:+12029051153']);
		expect(text(body)).toContain('Call Dennis');
		expect(text(body)).toContain('202-905-1153');
		expect(text(body)).toContain('Text Dennis');
	});

	test('with a made-up Settings contact, the footer, last-hour cards and each refusal show only that contact; with none set, they show the fallback', async () => {
		const madeUp = { contact_name: 'Sam Example', contact_phone: '202-555-0142', contact_email: 'sam@example.com' };
		const children = createRawSnippet(() => ({ render: () => '<main>page</main>' }));
		const renderLayout = async (params: Record<string, string>, path: string) => {
			const data = await publicLayoutLoad.load((await eventFor(db, orgId, { params, path, signedOut: true })) as never);
			return render(PublicLayout as never, { props: { data, children } as never }).body;
		};
		const assertOnlyMadeUp = (body: string) => {
			expect(body).not.toContain('Dennis');
			expect(body).not.toContain('Volunteer Coordinator');
			expect(body).not.toContain('202-905-1153');
			expect(body).not.toContain('12029051153');
			expect(body).not.toContain('JainForDC');
		};

		// Fallback when Settings contact is unset: footer via layout load.
		const token = await personToken(db, orgId, DEVON);
		await db.update(schema.org).set({ slug: 'made-up-group' }).where(eq(schema.org.id, orgId));
		const fallbackLayout = await renderLayout({ token }, `/v/${token}`);
		expect(fallbackLayout).toContain('Questions? Ask Dennis Jaffe, Volunteer Coordinator.');
		expect(fallbackLayout).toContain('Dennis@JainForDC.com');
		expect(fallbackLayout).toContain('202-905-1153');
		// The contact shows at the top of the page and again at the foot (Dom, 2026-12-15).
		expect(fallbackLayout.split('href="mailto:Dennis@JainForDC.com"').length - 1).toBe(2);
		expect(fallbackLayout.indexOf('<aside')).toBeLessThan(fallbackLayout.indexOf('<footer'));
		expect(fallbackLayout.indexOf('href="mailto:Dennis@JainForDC.com"')).toBeLessThan(fallbackLayout.indexOf('<div class="public'));

		// Made-up Settings contact: footer on token, join slug, and component renders.
		await db.update(schema.org).set(madeUp).where(eq(schema.org.id, orgId));
		const contact = groupContact(madeUp);
		const footerBody = render(ContactFooter as never, { props: { contact } as never }).body;
		expect(footerBody).toContain('Questions? Ask Sam Example.');
		expect(footerBody).toContain('mailto:sam@example.com');
		expect(footerBody).not.toContain('sms:');
		expect(footerBody).not.toContain('tel:');
		expect(footerBody).toContain('202-555-0142');
		assertOnlyMadeUp(footerBody);

		const callBody = render(CallDennis as never, { props: { contact } as never }).body;
		expect(callBody).toContain('Call Sam Example');
		expect(callBody).toContain('Text Sam Example');
		expect(callBody).toContain('href="tel:+12025550142"');
		expect(callBody).toContain('href="sms:+12025550142"');
		assertOnlyMadeUp(callBody);

		for (const [params, path] of [
			[{ token }, `/v/${token}`],
			[{ slug: 'made-up-group' }, '/join/made-up-group']
		] as const) {
			const layoutBody = await renderLayout(params, path);
			expect(layoutBody).toContain('sam@example.com');
			expect(layoutBody).toContain('202-555-0142');
			expect(layoutBody).not.toContain('tel:');
			assertOnlyMadeUp(layoutBody);
		}

		// Last-hour day row card and Sheets step card on /v/[token].
		vi.setSystemTime(new Date('2025-12-05T15:20:00Z'));
		const dayBody = await ownBody(token, '?day=2025-12-05');
		expect(text(dayBody)).toContain('Call or text Sam Example to book this shift.');
		expect(text(dayBody)).toContain('Suggest a place and time. Sam Example will look at it and get back to you.');
		expect(dayBody).toContain('href="tel:+12025550142"');
		assertOnlyMadeUp(dayBody);

		const stepBody = await ownBody(token, `?pick=${enc(PLAZA_FRI)}&step=sheets&want=need`);
		expect(text(stepBody)).toContain('Call or text Sam Example to book this shift.');
		expect(stepBody).toContain('href="tel:+12025550142"');
		assertOnlyMadeUp(stepBody);

		// Refusal on /v/[token]?late=1.
		const refusedStep = await ownBody(token, `?pick=${enc(PLAZA_FRI)}&step=sheets&late=1`);
		expect(text(refusedStep)).toContain("This shift starts within the hour, so there isn't time to get sheets to you online. Call or text Sam Example at 202-555-0142 to book it.");
		assertOnlyMadeUp(refusedStep);

		// Refusal on /join/[slug]/new.
		const joinRefusal = await outcome(async () =>
			signup.actions.default(
				(await eventFor(db, orgId, {
					params: { slug: 'made-up-group' },
					path: '/join/made-up-group/new',
					form: { name: 'Rowan Placeholder', email: 'rowan@example.com', shift: PLAZA_FRI, has: 'pickup', sheets: '3' },
					signedOut: true
				})) as never
			)
		);
		expect(joinRefusal.returned).toMatchObject({
			status: 400,
			data: { error: "This shift starts within the hour, so there isn't time to get sheets to you online. Call or text Sam Example at 202-555-0142 to book it. If you already have sheets, you can book it here." }
		});

		// Booked shift within the hour: /v/[token]/sheets card and ?/need refusal.
		vi.setSystemTime(new Date('2025-12-02T15:00:00Z'));
		await outcome(async () => own.actions.book((await ev(token, `/v/${token}`, { pick: PLAZA_FRI, have: '1' })) as never));
		const key = (await bookingOf(DEVON, PLAZA_FRI)).source_key;
		vi.setSystemTime(new Date('2025-12-05T15:20:00Z'));
		const sheetsData = await sheets.load((await ev(token, `/v/${token}/sheets?booking=${enc(key)}&want=need`)) as never);
		const sheetsBody = render(sheetsPage as never, { props: { data: sheetsData, form: null } as never }).body;
		expect(text(sheetsBody)).toContain('Call or text Sam Example.');
		expect(sheetsBody).toContain('href="tel:+12025550142"');
		assertOnlyMadeUp(sheetsBody);

		const needRefusal = await outcome(async () => sheets.actions.need((await ev(token, `/v/${token}/sheets?booking=${enc(key)}`, { n: '3', how: 'pickup' })) as never));
		expect(needRefusal.returned).toMatchObject({
			status: 400,
			data: { error: "This shift starts within the hour, so there isn't time to get sheets to you online. Call or text Sam Example at 202-555-0142." }
		});
	});
});
