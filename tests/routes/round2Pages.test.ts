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
import { controls, elements } from '../helpers/html';
import { eventFor, outcome } from '../helpers/event';
import { moveOver } from '../../src/lib/server/app/settings';
import { personToken, replacePersonToken } from '../../src/lib/server/app/tokens';
import { saveSheetPlan } from '../../src/lib/server/app/sheetPlan';
import { CONTACT, groupContact, type Contact } from '../../src/lib/schedule/contact';
import { forOrg } from '../../src/lib/server/db/scope';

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
import cantPage from '../../src/routes/(public)/v/[token]/cant/+page.svelte';
import * as more from '../../src/routes/(public)/v/[token]/more/+page.server';
import morePage from '../../src/routes/(public)/v/[token]/more/+page.svelte';
import * as report from '../../src/routes/(public)/v/[token]/report/+page.server';
import reportPage from '../../src/routes/(public)/v/[token]/report/+page.svelte';
import * as suggest from '../../src/routes/(public)/v/[token]/suggest/+page.server';
import suggestPage from '../../src/routes/(public)/v/[token]/suggest/+page.svelte';
import * as join from '../../src/routes/(public)/join/[slug]/+page.server';
import joinPage from '../../src/routes/(public)/join/[slug]/+page.svelte';
import * as signup from '../../src/routes/(public)/join/[slug]/new/+page.server';
import signupPage from '../../src/routes/(public)/join/[slug]/new/+page.svelte';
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

describe('C5: the footer, the page-head contact card, and the call card', () => {
	const flatten = (html: string) =>
		html
			.replace(/<style[\s\S]*?<\/style>/g, '')
			.replace(/<!--[^>]*-->/g, '')
			.replace(/<[^>]*>/g, '')
			.replace(/\s+/g, ' ')
			.trim();

	test('ContactFooter renders all 5 fallback branches cleanly in both foot and head modes', () => {
		const branches: { label: string; contact?: Contact; expected: string; hasEmail: boolean; hasReach: boolean }[] = [
			{
				label: '1a: default CONTACT (ask + email + phone)',
				contact: undefined,
				expected: 'Questions? Ask Dennis Jaffe, Volunteer Coordinator. Email Dennis@JainForDC.com. Text or call 202-905-1153.',
				hasEmail: true,
				hasReach: true
			},
			{
				label: '1b: ask + email only',
				contact: { name: 'Sam', fullName: 'Sam Example', title: null, email: 'sam@example.com', phone: null, dial: null },
				expected: 'Questions? Ask Sam Example. Email sam@example.com.',
				hasEmail: true,
				hasReach: true
			},
			{
				label: '1c: ask + phone only',
				contact: { name: 'Sam', fullName: 'Sam Example', title: 'Lead', email: null, phone: '202-555-0142', dial: '+12025550142' },
				expected: 'Questions? Ask Sam Example, Lead. Text or call 202-555-0142.',
				hasEmail: false,
				hasReach: true
			},
			{
				label: '1d: ask only (no email, no phone)',
				contact: { name: 'Sam', fullName: 'Sam Example', title: null, email: null, phone: null, dial: null },
				expected: 'Questions? Ask Sam Example.',
				hasEmail: false,
				hasReach: false
			},
			{
				label: '2: no ask, email + phone',
				contact: { name: 'your organizer', fullName: null, title: null, email: 'sam@example.com', phone: '202-555-0142', dial: '+12025550142' },
				expected: 'Questions? Email sam@example.com. Text or call 202-555-0142.',
				hasEmail: true,
				hasReach: false
			},
			{
				label: '3: no ask, email only',
				contact: { name: 'your organizer', fullName: null, title: null, email: 'sam@example.com', phone: null, dial: null },
				expected: 'Questions? Email sam@example.com.',
				hasEmail: true,
				hasReach: false
			},
			{
				label: '4: no ask, phone only',
				contact: { name: 'your organizer', fullName: null, title: null, email: null, phone: '202-555-0142', dial: '+12025550142' },
				expected: 'Questions? Text or call 202-555-0142.',
				hasEmail: false,
				hasReach: false
			},
			{
				label: '5: no ask, neither email nor phone',
				contact: { name: 'your organizer', fullName: null, title: null, email: null, phone: null, dial: null },
				expected: 'Questions? Ask your organizer.',
				hasEmail: false,
				hasReach: false
			}
		];

		for (const b of branches) {
			for (const place of ['foot', 'head'] as const) {
				const props = {
					...(b.contact ? { contact: b.contact } : {}),
					...(place === 'head' ? { place: 'head' as const } : {})
				};
				const body = render(ContactFooter as never, { props: props as never }).body;
				expect(flatten(body), `${b.label} (${place})`).toBe(b.expected);
				expect(body, `${b.label} (${place})`).not.toContain('href="sms:');
				expect(body, `${b.label} (${place})`).not.toContain('href="tel:');
				if (b.hasEmail) {
					const email = (b.contact ?? CONTACT).email!;
					expect(body, `${b.label} (${place})`).toContain(`href="mailto:${email}"`);
				}
				const hasReachEl = elements(body, 'span').some((s) => (s.attrs.class ?? '').split(/\s+/).includes('reach'));
				expect(hasReachEl, `${b.label} (${place})`).toBe(b.hasReach);
				if (place === 'foot') {
					const footers = elements(body, 'footer');
					expect(footers, `${b.label} (foot)`).toHaveLength(1);
					expect(footers[0].attrs.class).toContain('contact');
					expect(footers[0].attrs.class).not.toContain('contact-head');
					expect(footers[0].attrs['aria-label']).toBeUndefined();
					expect(elements(body, 'aside')).toHaveLength(0);
				} else {
					const asides = elements(body, 'aside');
					expect(asides, `${b.label} (head)`).toHaveLength(1);
					expect(asides[0].attrs.class).toContain('contact');
					expect(asides[0].attrs.class).toContain('contact-head');
					expect(asides[0].attrs['aria-label']).toBe('Contact');
					expect(elements(body, 'footer')).toHaveLength(0);
				}
			}
		}
	});

	test('the call card is two plain links, so it needs no script', () => {
		const body = render(CallDennis as never, { props: {} as never }).body;
		const links = controls(body);
		expect(links.map((l) => l.attrs.href)).toEqual(['tel:+12029051153', 'sms:+12029051153']);
		expect(text(body)).toContain('Call Dennis');
		expect(text(body)).toContain('202-905-1153');
		expect(text(body)).toContain('Text Dennis');
	});

	test('public layout wraps in .public-frame with only the bottom footer; entry pages place the head contact card with Settings isolation', async () => {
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
		const contactAsidesOf = (body: string) =>
			elements(body, 'aside').filter((a) => a.attrs['aria-label'] === 'Contact');
		const expectHeadCardInPageHead = (body: string, label: string) => {
			const heads = elements(body, 'div').filter((d) => (d.attrs.class ?? '').split(/\s+/).includes('page-head'));
			expect(heads, `${label} .page-head count`).toHaveLength(1);
			const asides = contactAsidesOf(heads[0].html);
			expect(asides, `${label} contact aside in .page-head`).toHaveLength(1);
			expect(asides[0].attrs.class).toContain('contact-head');
			expect(asides[0].html).toContain('href="mailto:sam@example.com"');
			expect(asides[0].text).toContain('Questions? Ask Sam Example.');
			expect(asides[0].text).toContain('202-555-0142');
			expect(asides[0].html).not.toContain('tel:');
			expect(asides[0].html).not.toContain('sms:');
			assertOnlyMadeUp(asides[0].html);
			expect(contactAsidesOf(body), `${label} total contact asides`).toHaveLength(1);
		};

		// Fallback when Settings contact is unset: layout wraps in .public-frame and renders ONLY the bottom <footer>.
		const token = await personToken(db, orgId, DEVON);
		await db.update(schema.org).set({ slug: 'made-up-group' }).where(eq(schema.org.id, orgId));
		const fallbackLayout = await renderLayout({ token }, `/v/${token}`);
		expect(fallbackLayout).toContain('class="public-frame');
		expect(fallbackLayout).toContain('Questions? Ask Dennis Jaffe, Volunteer Coordinator.');
		expect(fallbackLayout).toContain('Dennis@JainForDC.com');
		expect(fallbackLayout).toContain('202-905-1153');
		expect(fallbackLayout.split('href="mailto:Dennis@JainForDC.com"').length - 1).toBe(1);
		expect(fallbackLayout.slice(0, fallbackLayout.indexOf('<div class="public"'))).not.toContain('<aside');
		expect(elements(fallbackLayout, 'footer')).toHaveLength(1);

		// Made-up Settings contact: footer, layout, call card, and entry page-head cards.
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
			expect(layoutBody.split('href="mailto:sam@example.com"').length - 1).toBe(1);
			expect(contactAsidesOf(layoutBody)).toHaveLength(0);
			assertOnlyMadeUp(layoutBody);
		}

		// Positive page-head: /v/[token] volunteer calendar (without and with ?first=1 welcome).
		for (const query of ['', '?first=1']) {
			const calBody = await ownBody(token, query);
			expectHeadCardInPageHead(calBody, `/v/[token]${query}`);
			if (query === '?first=1') expect(text(calBody)).toContain('This is your Volunteer Scheduling Page.');
		}

		// Positive page-head: /v/[token]?cal=runs runner Sheet runs view.
		const runnerKey = 'email:casey@example.org';
		await db.update(schema.person).set({ can_run_sheets: true }).where(eq(schema.person.source_key, runnerKey));
		await forOrg(db, orgId).insert(schema.member, { email: 'dana@example.org', role: 'organizer', name: 'Dana Organizer' });
		const runId = (
			await forOrg(db, orgId).insert(schema.sheet_run, {
				kind: 'delivery',
				person_key: DEVON,
				runner: 'Casey Placeholder',
				runner_key: runnerKey,
				date: '2025-12-04',
				sheets: 20,
				assigned_by: 'dana@example.org'
			})
		)[0].id;
		const runnerToken = await personToken(db, orgId, runnerKey);
		expectHeadCardInPageHead(await ownBody(runnerToken, '?cal=runs'), '/v/[token]?cal=runs');

		// Positive page-head: /join/[slug] across all 4 screen states (find, pending, shared, notfound).
		const joinData = await join.load((await eventFor(db, orgId, { params: { slug: 'made-up-group' }, path: '/join/made-up-group', signedOut: true })) as never);
		expectHeadCardInPageHead(render(joinPage as never, { props: { data: joinData, form: null } as never }).body, '/join/[slug] find');
		expectHeadCardInPageHead(
			render(joinPage as never, { props: { data: joinData, form: { screen: 'pending' } } as never }).body,
			'/join/[slug] pending'
		);
		expectHeadCardInPageHead(
			render(joinPage as never, { props: { data: joinData, form: { screen: 'shared', who: '202-555-0100', tried: false } } as never }).body,
			'/join/[slug] shared'
		);
		expectHeadCardInPageHead(
			render(joinPage as never, { props: { data: joinData, form: { screen: 'notfound', who: 'nobody@example.com', setupUrl: null } } as never }).body,
			'/join/[slug] notfound'
		);

		// Positive page-head: /join/[slug]/new across form, filtered POST, validation error, and done !== null.
		const newData = await signup.load((await eventFor(db, orgId, { params: { slug: 'made-up-group' }, path: '/join/made-up-group/new', signedOut: true })) as never);
		expectHeadCardInPageHead(render(signupPage as never, { props: { data: newData, form: null } as never }).body, '/join/[slug]/new form');
		const filteredForm = (
			await outcome(async () =>
				signup.actions.default(
					(await eventFor(db, orgId, {
						params: { slug: 'made-up-group' },
						path: '/join/made-up-group/new',
						form: { name: 'Rowan Placeholder', email: 'rowan@example.com', filter: 'tod:morning' },
						signedOut: true
					})) as never
				)
			)
		).returned;
		expectHeadCardInPageHead(render(signupPage as never, { props: { data: newData, form: filteredForm } as never }).body, '/join/[slug]/new filtered');
		const invalidForm = (
			await outcome(async () =>
				signup.actions.default(
					(await eventFor(db, orgId, {
						params: { slug: 'made-up-group' },
						path: '/join/made-up-group/new',
						form: { name: '', email: '' },
						signedOut: true
					})) as never
				)
			)
		).returned as { data: unknown };
		expectHeadCardInPageHead(render(signupPage as never, { props: { data: newData, form: invalidForm.data } as never }).body, '/join/[slug]/new error');
		const doneData = await signup.load(
			(await eventFor(db, orgId, { params: { slug: 'made-up-group' }, path: '/join/made-up-group/new?done=0', signedOut: true })) as never
		);
		expectHeadCardInPageHead(render(signupPage as never, { props: { data: doneData, form: null } as never }).body, '/join/[slug]/new done');

		// Negative placement: booking steps, runs.finish, TurnedOff, and short sub-pages have NO contact aside.
		const sheetsStepData = await ownLoad(token, `?pick=${enc(PLAZA_FRI)}&step=sheets`);
		expect(sheetsStepData.screen).toBe('sheets');
		expect(contactAsidesOf(render(ownPage as never, { props: { data: sheetsStepData, form: null } as never }).body)).toHaveLength(0);
		const checkStepData = await ownLoad(token, `?pick=${enc(PLAZA_FRI)}&step=check&n=3&how=pickup`);
		expect(checkStepData.screen).toBe('check');
		expect(contactAsidesOf(render(ownPage as never, { props: { data: checkStepData, form: null } as never }).body)).toHaveLength(0);
		const blakeToken = await personToken(db, orgId, BLAKE);
		const doneDataView = await ownLoad(blakeToken, `?done=${enc(MARKET_THU)}`);
		expect(doneDataView.screen).toBe('done');
		expect(contactAsidesOf(render(ownPage as never, { props: { data: doneDataView, form: null } as never }).body)).toHaveLength(0);
		expect(contactAsidesOf(await ownBody(runnerToken, `?cal=runs&finish=${runId}`))).toHaveLength(0);
		const oldAveryToken = await personToken(db, orgId, 'email:avery@example.org');
		await replacePersonToken(db, orgId, 'email:avery@example.org');
		const offData = await ownLoad(oldAveryToken);
		expect(offData).toMatchObject({ off: true });
		expect(contactAsidesOf(render(ownPage as never, { props: { data: offData, form: null } as never }).body)).toHaveLength(0);

		const blakeBookingKey = (await bookingOf(BLAKE, MARKET_THU)).source_key;
		const cantData = await cant.load((await ev(blakeToken, `/v/${blakeToken}/cant?booking=${enc(blakeBookingKey)}`)) as never);
		expect(contactAsidesOf(render(cantPage as never, { props: { data: cantData, form: null } as never }).body)).toHaveLength(0);
		await saveSheetPlan(db, orgId, 'x', [blakeBookingKey], { has: 'have', sheets: null, deliverTo: null, wantBy: null, pickupAt: null });
		const moreData = await more.load((await ev(blakeToken, `/v/${blakeToken}/more?shift=${enc(blakeBookingKey)}`)) as never);
		expect(contactAsidesOf(render(morePage as never, { props: { data: moreData, form: null } as never }).body)).toHaveLength(0);
		const suggestData = await suggest.load((await ev(blakeToken, `/v/${blakeToken}/suggest`)) as never);
		expect(contactAsidesOf(render(suggestPage as never, { props: { data: suggestData, form: null } as never }).body)).toHaveLength(0);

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

		// Booked shift within the hour: /v/[token]/sheets card (also no contact aside) and ?/need refusal.
		vi.setSystemTime(new Date('2025-12-02T15:00:00Z'));
		await outcome(async () => own.actions.book((await ev(token, `/v/${token}`, { pick: PLAZA_FRI, have: '1' })) as never));
		const key = (await bookingOf(DEVON, PLAZA_FRI)).source_key;
		vi.setSystemTime(new Date('2025-12-05T15:20:00Z'));
		const sheetsData = await sheets.load((await ev(token, `/v/${token}/sheets?booking=${enc(key)}&want=need`)) as never);
		const sheetsBody = render(sheetsPage as never, { props: { data: sheetsData, form: null } as never }).body;
		expect(contactAsidesOf(sheetsBody)).toHaveLength(0);
		expect(text(sheetsBody)).toContain('Call or text Sam Example.');
		expect(sheetsBody).toContain('href="tel:+12025550142"');
		assertOnlyMadeUp(sheetsBody);

		const needRefusal = await outcome(async () => sheets.actions.need((await ev(token, `/v/${token}/sheets?booking=${enc(key)}`, { n: '3', how: 'pickup' })) as never));
		expect(needRefusal.returned).toMatchObject({
			status: 400,
			data: { error: "This shift starts within the hour, so there isn't time to get sheets to you online. Call or text Sam Example at 202-555-0142." }
		});

		// Ended shift: /v/[token]/report has no contact aside.
		const reportData = await report.load((await ev(blakeToken, `/v/${blakeToken}/report?booking=${enc(blakeBookingKey)}`)) as never);
		expect(contactAsidesOf(render(reportPage as never, { props: { data: reportData, form: null } as never }).body)).toHaveLength(0);
	});
});
