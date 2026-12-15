import { and, eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { render } from 'svelte/server';
import * as schema from '../../src/lib/server/db/schema';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { makeWorkbook } from '../fixtures/workbook';
import { eventFor, outcome } from '../helpers/event';
import { moveOver } from '../../src/lib/server/app/settings';
import { personToken } from '../../src/lib/server/app/tokens';
import { placePerson } from '../../src/lib/server/app/book';
import { BUDDY_PAIR } from '../../src/lib/server/app/buddy';

// "I already have sheets" books straight away (Dec 8, S2-9). Made-up rows only.
const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));
import * as own from '../../src/routes/(public)/v/[token]/+page.server';
import ownPage from '../../src/routes/(public)/v/[token]/+page.svelte';

type Db = Awaited<ReturnType<typeof testDb>>;
const ZONE = 'America/New_York';
const DEVON = 'email:devon@example.org';
const CASEY = 'email:casey@example.org';
const PLAZA_FRI = 'shift:place:test plaza:2025-12-05:11:00-14:00';
const MARKET_NEXT = 'shift:place:example market:2025-12-11:09:00-12:00';
const LIBRARY_NEXT = 'shift:place:sample library:2025-12-11:19:30-20:30';
const text = (body: string) => body.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<!--[^>]*-->/g, '').replace(/<[^>]*>/g, ' ').replace(/&#39;/g, "'").replace(/\s+/g, ' ');
const enc = (v: string) => new URLSearchParams({ v }).toString().slice(2);
const q = (key: string) => `pick=${enc(key)}`;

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

type Data = { screen: string; steps: string[]; picks: { step: string } };
const ev = (token: string, path: string, form?: Record<string, string | string[]>) => eventFor(db, orgId, { params: { token }, path, form, signedOut: true });
const load = async (token: string, query = '') => (await own.load((await ev(token, `/v/${token}${query}`)) as never)) as unknown as Data;
const page = async (token: string, query = '') => {
	const data = await load(token, query);
	return { data, body: render(ownPage as never, { props: { data, form: null } as never }).body };
};
const book = async (token: string, form: Record<string, string | string[]>) => outcome(async () => own.actions.book((await ev(token, `/v/${token}`, form)) as never));
const locationOf = (r: { thrown?: unknown }) => new URL((r.thrown as { location: string }).location, 'http://x');
const bookingOf = async (personKey: string, shiftKey: string) =>
	(await db.select().from(schema.booking).where(and(eq(schema.booking.person_key, personKey), eq(schema.booking.shift_key, shiftKey))))[0];
const planOf = async (bookingKey: string) => (await db.select().from(schema.sheet_plan).where(eq(schema.sheet_plan.booking_key, bookingKey)))[0];
const counts = async () => ({
	bookings: (await db.select().from(schema.booking)).length,
	plans: (await db.select().from(schema.sheet_plan)).length,
	changes: (await db.select().from(schema.change)).length
});
/** What the Sheets step's form sends with "I already have sheets": its hidden fields, any buddy answer, and the key's own name. */
const haveForm = (shift: string, extra: Record<string, string> = {}) => ({ pick: [shift], want: 'need', ...extra, have: '1' });

describe('I already have sheets books straight away (S2-9)', () => {
	test('one POST books the picked shift and lands on You\'re booked', async () => {
		const token = await personToken(db, orgId, DEVON);
		const sheets = await page(token, `?${q(PLAZA_FRI)}&step=sheets`);
		expect(sheets.data.screen).toBe('sheets');
		// The have path has no Check and book step.
		expect(sheets.data.steps).toEqual(['pick', 'sheets']);
		const bar = sheets.body.match(/<ol class="steps[\s\S]*?<\/ol>/)![0];
		expect(text(bar)).not.toContain('Finish your booking');
		const r = await book(token, haveForm(PLAZA_FRI));
		expect(r.thrown).toMatchObject({ status: 303 });
		const to = locationOf(r);
		expect(to.searchParams.getAll('done')).toEqual([PLAZA_FRI]);
		expect((await bookingOf(DEVON, PLAZA_FRI)).state).toBe('booked');
		const done = await page(token, to.search);
		expect(done.data.screen).toBe('done');
		const t = text(done.body);
		expect(t).toContain("You're booked");
		expect(t).toContain('Book your next shift');
		expect(done.body).toContain(`href="/v/${token}#open-spots"`);
	});

	test('saves the same sheets answer as have, then Book on Check and book', async () => {
		const pick = ({ has, sheets, deliver_to, want_by, pickup_at, return_how, return_where, answered_by }: typeof schema.sheet_plan.$inferSelect) => ({ has, sheets, deliver_to, want_by, pickup_at, return_how, return_where, answered_by });
		// First the Check and book form for a have answer: the pick and have=1.
		await book(await personToken(db, orgId, DEVON), { pick: [PLAZA_FRI], have: '1' });
		const fromCheck = await planOf((await bookingOf(DEVON, PLAZA_FRI)).source_key);
		// Then the same volunteer in a fresh group, from the Sheets step.
		db = await testDb();
		held.db = db;
		orgId = await seededGroup(db, makeWorkbook());
		await moveOver(db, orgId, new Date());
		await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
		await book(await personToken(db, orgId, DEVON), haveForm(PLAZA_FRI));
		const fromSheets = await planOf((await bookingOf(DEVON, PLAZA_FRI)).source_key);
		expect(fromSheets).toMatchObject({ has: 'have', answered_by: `volunteer:${DEVON}` });
		expect(pick(fromSheets)).toEqual(pick(fromCheck));
	});

	test('a shift taken first books nothing and says so where the volunteer can pick again', async () => {
		const token = await personToken(db, orgId, DEVON);
		await db.update(schema.shift).set({ spots: 1 }).where(eq(schema.shift.source_key, LIBRARY_NEXT));
		await placePerson(db, orgId, ZONE, { personKey: CASEY, shiftKey: LIBRARY_NEXT, source: 'organizer', by: 'x' });
		const r = await book(token, haveForm(LIBRARY_NEXT));
		const to = locationOf(r);
		const words = 'Thursday, Dec 11th at Sample Library filled up before you booked.';
		// The same words as Book on Check and book.
		const fromCheck = locationOf(await book(token, { pick: [LIBRARY_NEXT], have: '1' }));
		expect(to.searchParams.get('done')).toBe(words);
		expect(fromCheck.searchParams.get('done')).toBe(words);
		expect(await bookingOf(DEVON, LIBRARY_NEXT)).toBeUndefined();
		const after = await page(token, to.search);
		expect(after.data.screen).toBe('cal');
		expect(text(after.body)).toContain(words);
		expect(after.body).toMatch(/class="cal[ "]/);
	});

	test('a GET never books, whatever the query says', async () => {
		const token = await personToken(db, orgId, DEVON);
		const before = await counts();
		for (const query of [`?${q(PLAZA_FRI)}&step=sheets&have=1`, `?${q(PLAZA_FRI)}&step=sheets&want=need&have=1&buddy=yes&mate=Sammy+S.`, `?${q(PLAZA_FRI)}&step=check&have=1&buddy=no`, `?/book&${q(PLAZA_FRI)}&have=1`])
			await page(token, query);
		expect(await counts()).toEqual(before);
		expect(await bookingOf(DEVON, PLAZA_FRI)).toBeUndefined();
	});

	test('changing a shift: the Sheets step says what it replaces, and have books the swap', async () => {
		const token = await personToken(db, orgId, DEVON);
		await placePerson(db, orgId, ZONE, { personKey: DEVON, shiftKey: PLAZA_FRI, source: 'organizer', by: 'x' });
		const old = (await bookingOf(DEVON, PLAZA_FRI)).source_key;
		const { data, body } = await page(token, `?${q(MARKET_NEXT)}&step=check&swap=${enc(old)}`);
		expect(data.screen).toBe('sheets');
		expect(text(body)).toContain('This replaces your Friday, Dec 5th shift at Test Plaza.');
		expect(body).toContain(`name="swap" value="${old}"`);
		const r = await book(token, haveForm(MARKET_NEXT, { swap: old }));
		const to = locationOf(r);
		expect(to.searchParams.getAll('done')).toEqual([MARKET_NEXT]);
		expect(to.searchParams.get('moved')).toContain('We moved you from');
		expect(await bookingOf(DEVON, PLAZA_FRI)).toMatchObject({ state: 'cancelled', cancel_reason: 'swapped' });
	});
});

describe('Want a buddy? on the Sheets step (S2-9)', () => {
	test('asked above the two sheet choices, in the same form, with its own h2 heading and neither radio checked by default (P-6)', async () => {
		await db.update(schema.person).set({ wants_buddy: false }).where(eq(schema.person.source_key, DEVON));
		const token = await personToken(db, orgId, DEVON);
		const { body } = await page(token, `?${q(PLAZA_FRI)}&step=sheets`);
		const form = body.match(/<form method="GET"[\s\S]*?<\/form>/)![0];
		expect(form).toMatch(/<h2[^>]*>Want a buddy\?<\/h2>/);
		expect(form.indexOf('Would you like to request a buddy?')).toBeGreaterThan(-1);
		expect(form.indexOf('Would you like to request a buddy?')).toBeLessThan(form.indexOf('I need sheets'));
		expect(form.indexOf('I need sheets')).toBeLessThan(form.indexOf('I already have sheets'));
		expect(form).toMatch(/name="buddy" value="yes"/);
		expect(form).not.toMatch(/id="buddy-yes"[^>]*checked/);
		expect(form).not.toMatch(/id="buddy-no"[^>]*checked/);
		expect(form).toMatch(/for="buddy-yes">Yes<\/label>/);
		expect(form).toMatch(/for="buddy-no">No<\/label>/);
		expect(form).not.toContain('Wants Buddy');
		expect(form).not.toContain('No Buddy Wanted');
		// The Sheets step is a GET form: a typed name must never ride in the address.
		expect(form).not.toMatch(/name="mate"/);
	});

	test('the have path saves Yes with no name, and the organizer pairs them', async () => {
		const token = await personToken(db, orgId, DEVON);
		const before = (await db.select().from(schema.person).where(eq(schema.person.source_key, DEVON)))[0].requested_buddy;
		const r = await book(token, haveForm(PLAZA_FRI, { buddy: 'yes' }));
		expect(locationOf(r).searchParams.get('note')).toBe(BUDDY_PAIR);
		expect((await bookingOf(DEVON, PLAZA_FRI)).wants_buddy).toBe(true);
		expect((await db.select().from(schema.person).where(eq(schema.person.source_key, DEVON)))[0].requested_buddy).toBe(before);
	});

	test('unanswered on the have path books as before', async () => {
		const token = await personToken(db, orgId, DEVON);
		const r = await book(token, haveForm(PLAZA_FRI));
		expect(locationOf(r).searchParams.get('note')).toBeNull();
		expect((await bookingOf(DEVON, PLAZA_FRI)).wants_buddy).toBeNull();
	});

	test('the need path carries the answer to Check and book, shows it once, and saves it', async () => {
		const token = await personToken(db, orgId, DEVON);
		// "I need sheets" with No: the count opens, with No still chosen.
		const need = await page(token, `?${q(PLAZA_FRI)}&want=need&buddy=no&step=sheets`);
		expect(need.data.screen).toBe('sheets');
		expect(need.data.steps).toEqual(['pick', 'sheets', 'check']);
		expect(need.body).toMatch(/name="buddy" value="no" checked/);
		// Next: Check and book shows the same answer, not a second question.
		const check = await page(token, `?${q(PLAZA_FRI)}&want=need&buddy=no&n=3&how=pickup&step=check`);
		expect(check.data.screen).toBe('check');
		const t = text(check.body);
		expect(t).toContain('Buddy No.');
		expect(t).not.toContain('Wants Buddy');
		expect(t).not.toContain('No Buddy Wanted');
		expect(check.body).not.toContain('id="buddy-yes"');
		expect(check.body).toContain('<input type="hidden" name="buddy" value="no"/>');
		await book(token, { pick: [PLAZA_FRI], n: '3', how: 'pickup', buddy: 'no' });
		const b = await bookingOf(DEVON, PLAZA_FRI);
		expect(b.wants_buddy).toBe(false);
		expect(await planOf(b.source_key)).toMatchObject({ has: 'pickup', sheets: 3 });
	});

	test('Yes on the need path: Check and book shows the answer, asks no name, and a name in the address or the post is ignored', async () => {
		const token = await personToken(db, orgId, DEVON);
		const check = await page(token, `?${q(PLAZA_FRI)}&want=need&buddy=yes&mate=Sammy+S.&n=3&how=pickup&step=check`);
		const t = text(check.body);
		expect(t).toContain('Yes, if another volunteer is free.');
		expect(t).not.toContain('Wants Buddy');
		expect(t).not.toContain('Anyone in mind?');
		expect(check.body).not.toContain('Sammy');
		expect(check.body).not.toMatch(/name="mate"/);
		const hrefs = [...check.body.matchAll(/href="([^"]*step=sheets[^"]*)"/g)].map((m) => m[1].replace(/&amp;/g, '&'));
		expect(hrefs.length).toBeGreaterThanOrEqual(2);
		for (const h of hrefs) {
			expect(h).not.toContain('mate=');
			const back = await page(token, h.slice(h.indexOf('?')));
			expect(back.data.screen).toBe('sheets');
			expect(back.body).toMatch(/name="buddy" value="yes" checked/);
		}
		const r = await book(token, { pick: [PLAZA_FRI], n: '3', how: 'pickup', buddy: 'yes', mate: 'Sammy S.' });
		expect(locationOf(r).searchParams.get('note')).toBe(BUDDY_PAIR);
		expect((await db.select().from(schema.person).where(eq(schema.person.source_key, DEVON)))[0].requested_buddy).toBeNull();
	});

	test('with the petition off, Check and book asks buddy; with the petition on, a holder sees it on the Sheets step', async () => {
		const token = await personToken(db, orgId, DEVON);
		await db.insert(schema.handoff).values({ org_id: orgId, source_key: 'h1', source_row: 2, person_key: DEVON, date: '2025-11-20', what_happened: 'Blank sheets delivered', sheets: 10 });
		const held = await page(token, `?${q(PLAZA_FRI)}&step=check`);
		expect(held.data.steps).toEqual(['pick', 'sheets']);
		expect(held.data.screen).toBe('sheets');
		expect(held.body).toContain('id="buddy-yes"');
		await db.update(schema.org).set({ petition_on: false }).where(eq(schema.org.id, orgId));
		const off = await page(token, `?${q(PLAZA_FRI)}&step=check`);
		expect(off.data.steps).toEqual(['pick', 'check']);
		expect(off.body).toContain('id="buddy-yes"');
	});
});

describe('I need sheets is unchanged (S2-9)', () => {
	test('the count opens in a form that posts to Next, Enter means Next, and Check and book books', async () => {
		const token = await personToken(db, orgId, DEVON);
		const { body } = await page(token, `?${q(PLAZA_FRI)}&want=need&step=sheets`);
		// It posts, so a drop-off note never rides in the address; `?/sheets` sends the rest on by GET (2026-12-11).
		const form = body.match(/<form method="POST" action="\?\/sheets"[\s\S]*?<\/form>/)![0];
		expect(text(form)).toContain('Each sheet has 10 signature rows. How many sheets would you like?');
		// The first key in the form is Next, so Enter in the count box goes on, never books.
		expect(form.match(/<button[^>]*>/)![0]).toMatch(/name="step" value="check"/);
		expect(form.match(/<button[^>]*>/)![0]).not.toContain('formaction');
		const check = await page(token, `?${q(PLAZA_FRI)}&want=need&n=3&how=dropoff&step=check`);
		expect(check.data.screen).toBe('check');
		expect(text(check.body)).toContain('Book this shift');
		const before = await counts();
		const r = await book(token, { pick: [PLAZA_FRI], n: '3', how: 'dropoff' });
		expect(locationOf(r).searchParams.getAll('done')).toEqual([PLAZA_FRI]);
		expect((await counts()).bookings).toBe(before.bookings + 1);
		expect(await planOf((await bookingOf(DEVON, PLAZA_FRI)).source_key)).toMatchObject({ has: 'dropoff', sheets: 3 });
	});
});
