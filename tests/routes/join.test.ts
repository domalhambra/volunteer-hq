import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { readFileSync } from 'node:fs';
import { render } from 'svelte/server';
import * as schema from '../../src/lib/server/db/schema';
import { findByPhoneOrEmail } from '../../src/lib/server/app/volunteer';
import { needsFor } from '../../src/lib/server/app/needs';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { eventFor, jar, outcome } from '../helpers/event';
import { placePerson } from '../../src/lib/server/app/book';
import { makeWorkbook, withExtraColumn, withSetupForms } from '../fixtures/workbook';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));

import * as join from '../../src/routes/(public)/join/[slug]/+page.server';
import joinPage from '../../src/routes/(public)/join/[slug]/+page.svelte';

type Db = Awaited<ReturnType<typeof testDb>>;
const SLUG = 'made-up-group';
const SETUP = 'https://forms.example.org/setup';
const AVERY = 'email:avery@example.org';
const DEVON = 'email:devon@example.org';
const PLAZA_FRI = 'shift:place:test plaza:2025-12-05:11:00-14:00';

let db: Db;
let orgId: string;

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2025-12-02T15:00:00Z'));
	vi.spyOn(console, 'error').mockImplementation(() => {});
	db = await testDb();
	held.db = db;
	// IDs on Shifts, so a booking can be written by ID.
	const wb = withExtraColumn(withSetupForms(makeWorkbook(), ['Avery Example', 'Blake Sample', 'Casey Placeholder']), 'Shifts', 'ID', 16);
	wb['Shifts'] = wb['Shifts'].map((r, i) => (i === 0 ? r : Object.assign(r.slice(), { 16: `id${i + 1}` })));
	// One open row (no Volunteer, no Status) beside Friday's Test Plaza row: one row per spot.
	const h = wb['Shifts'][0] as string[];
	const open = wb['Shifts'][4].slice();
	[open[h.indexOf('Volunteer')], open[h.indexOf('Status')], open[h.indexOf('Notes')], open[16]] = ['', '', '', 'open9'];
	wb['Shifts'].push(open);
	orgId = await seededGroup(db, wb);
	await db.update(schema.org).set({ mode: 'synced', slug: SLUG, setup_form_url: SETUP }).where(eq(schema.org.id, orgId));
});
afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

/** The cookies the last sign-up post set: the next page load carries them, as the browser does. */
let carried: ReturnType<typeof jar> | null = null;
const post = async (form: Record<string, string | string[]>) => {
	const e = (await eventFor(db, orgId, { params: { slug: SLUG }, path: `/join/${SLUG}`, form, signedOut: true })) as unknown as { cookies: ReturnType<typeof jar> };
	carried = e.cookies;
	return outcome(async () => join.actions.default(e as never));
};
const returned = <T>(r: Awaited<ReturnType<typeof post>>) => ((r.returned as { data?: T })?.data ?? r.returned) as T;
const html = (data: unknown, form: unknown) => render(joinPage as never, { props: { data, form } as never }).body;
const primaries = (body: string) => (body.match(/class="key key-primary"/g) ?? []).length;

describe('the fallback in a synced group (D13)', () => {
	test('the fallback finds by phone digits or by email, either one', async () => {
		for (const typed of ['(202) 555-0101', '+1 202 555 0101', '2025550101', 'AVERY@example.org', ' avery@example.org ']) {
			expect(await findByPhoneOrEmail(db, orgId, typed), typed).toEqual({ personKey: AVERY });
		}
		for (const typed of ['', '555-0101', 'nobody@example.org', 'Avery Example']) {
			expect(await findByPhoneOrEmail(db, orgId, typed), typed).toBeNull();
		}
	});

	test('two people with one phone find no one', async () => {
		await db.update(schema.person).set({ phone: '2025550101' }).where(eq(schema.person.source_key, DEVON));
		expect(await findByPhoneOrEmail(db, orgId, '202-555-0101')).toBeNull();
	});

	test('the page opens with only the find step: no spots, no names', async () => {
		const data = await join.load(await eventFor(db, orgId, { params: { slug: SLUG }, path: `/join/${SLUG}`, signedOut: true }));
		expect(data).toMatchObject({ fallback: true, spots: [] });
		const body = html(data, null);
		expect(body).toContain('Your phone number or email');
		expect(primaries(body)).toBe(1);
	});

	test('someone not found by link, phone or email is told to fill in the Onboarding form, with its link', async () => {
		const people = (await db.select().from(schema.person)).length;
		const r = await post({ who: 'nobody@example.org', name: 'Fresh Example', email: 'nobody@example.org', shift: PLAZA_FRI });
		expect(r.returned).toMatchObject({ status: 400, data: { setup: { url: SETUP }, who: 'nobody@example.org' } });
		// It never adds a person, and books nothing.
		expect((await db.select().from(schema.person)).length).toBe(people);
		expect(await db.select().from(schema.booking).where(eq(schema.booking.source, 'fallback'))).toEqual([]);
		const body = html({ group: 'Made-up Group', fallback: true, setupUrl: SETUP, spots: [], areas: [], done: null }, returned(r));
		expect(text(body)).toContain('Fill in the Onboarding form first');
		expect(text(body)).toContain('We can’t book a spot for you yet.');
		expect(body).toMatch(new RegExp(`<a class="key key-primary" href="${SETUP}"[^>]*>(<!---->)?Open the Onboarding form`));
		for (const step of ['Fill it in and send it.', 'Your organizer sends you a link to your own page.', 'Already sent it?']) expect(text(body)).toContain(step);
		// One primary action, and the find step stays below to try again with what was typed.
		expect(primaries(body)).toBe(1);
		expect(body).toContain('value="nobody@example.org"');
	});

	test('someone found but without the Onboarding form on file gets the same answer, so the page never says who is on People', async () => {
		const missing = await post({ who: 'nobody@example.org', shift: PLAZA_FRI });
		const found = await post({ who: 'devon@example.org', shift: PLAZA_FRI });
		expect(found.returned).toMatchObject({ status: 400, data: { setup: { url: SETUP } } });
		const strip = (r: Awaited<ReturnType<typeof post>>) => ({ ...returned<Record<string, unknown>>(r), who: undefined });
		expect(strip(found)).toEqual(strip(missing));
		expect(await db.select().from(schema.booking).where(eq(schema.booking.source, 'fallback'))).toEqual([]);
	});

	test('with no Onboarding form address, the steps say to ask the organizer for it', async () => {
		await db.update(schema.org).set({ setup_form_url: null }).where(eq(schema.org.id, orgId));
		const r = await post({ who: 'nobody@example.org' });
		expect(r.returned).toMatchObject({ status: 400, data: { setup: { url: null } } });
		const body = html({ group: 'Made-up Group', fallback: true, setupUrl: null, spots: [], areas: [], done: null }, returned(r));
		expect(text(body)).toContain('Ask your organizer for the Onboarding form.');
		expect(body).not.toContain('Open the Onboarding form');
	});

	test('a fallback booking shows nothing about the person, cannot cancel, and is flagged (D13)', async () => {
		// Find: the open spots only. Not even a first name.
		const found = returned<{ step: string; spots: { key: string }[] }>(await post({ who: '202-555-0101' }));
		expect(found.step).toBe('pick');
		expect(found).not.toHaveProperty('first');
		// What they typed comes back to them in the form; nothing stored about anyone does.
		const text = JSON.stringify({ ...found, who: undefined });
		for (const secret of ['Avery', 'Example', 'avery@', '555-0101', 'Blake', 'Casey', 'Devon']) expect(text).not.toContain(secret);
		expect(found.spots.map((s) => s.key)).toContain(PLAZA_FRI);
		// The picker: a list and a day strip of the same spots, each spot its own Book button, no primary over them.
		const pick = html({ group: 'Made-up Group', fallback: true, spots: [], areas: [], done: null, missed: 0 }, found);
		expect(primaries(pick)).toBeLessThanOrEqual(1);
		expect(pick).toContain('By day');
		expect(pick).toContain('Pick a day');
		expect(pick.match(new RegExp(`name="shift" value="${PLAZA_FRI}"`, 'g'))).toHaveLength(2);
		for (const secret of ['Avery', 'Blake', 'Casey', 'Devon']) expect(pick).not.toContain(secret);

		// Book one spot: Tentative, written to Shifts, marked as a fallback booking.
		const booked = returned<{ booked: { where: string; words: string } }>(await post({ who: '202-555-0101', shift: PLAZA_FRI }));
		expect(booked.booked).toEqual({ where: 'Test Plaza', words: expect.any(String) });
		const page = html({ group: 'Made-up Group', fallback: true, spots: [], areas: [], done: null, missed: 0 }, booked);
		expect(page).toContain("Booked. You'll get a message to confirm.");
		expect(page).not.toContain('Avery');
		const [b] = await db.select().from(schema.booking).where(and(eq(schema.booking.person_key, AVERY), eq(schema.booking.shift_key, PLAZA_FRI), eq(schema.booking.source, 'fallback')));
		expect(b).toMatchObject({ state: 'booked', source: 'fallback' });
		expect(b.source_key).toBe(`row:${b.sheet_id}`);
		const [w] = await db.select().from(schema.sheet_write).where(eq(schema.sheet_write.record_key, b.source_key));
		expect(w.cells).toMatchObject({ Volunteer: 'Avery Example', Status: 'Tentative' });

		// It cannot cancel or change: the page has one action, and a cancel posted to it is only a find.
		const tries = await post({ who: '202-555-0101', booking: b.source_key, cancel: '1' });
		expect(returned<{ step: string }>(tries).step).toBe('pick');
		expect((await db.select().from(schema.booking).where(eq(schema.booking.source_key, b.source_key)))[0].state).toBe('booked');
		expect(Object.keys(join.actions)).toEqual(['default']);

		// Flagged on needs.
		const [g] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
		const needs = (await needsFor(db, g, new Date())).items;
		const item = needs.find((n) => n.id === `fallback:${b.source_key}`);
		expect(item?.words).toContain('Booked without their link: check it was them.');
	});

	test('a refusal never names another of the person\'s shifts', async () => {
		// Avery is already at Example Market on Thursday 9 to noon; a clash there says only that it did not work.
		await db.insert(schema.shift).values({ org_id: orgId, source_key: 'shift:clash', source_row: 0, place_key: 'place:test plaza', date: '2025-12-04', start_time: '10:00', end_time: '11:00', spots: 3 });
		const r = await post({ who: 'avery@example.org', shift: 'shift:clash' });
		expect(r.returned).toMatchObject({ status: 400 });
		expect(JSON.stringify(r.returned)).not.toContain('Example Market');
	});

	test('a moved group\'s sign-up page still signs people up', async () => {
		await db.update(schema.org).set({ mode: 'moved' }).where(eq(schema.org.id, orgId));
		const data = await join.load(await eventFor(db, orgId, { params: { slug: SLUG }, path: `/join/${SLUG}`, signedOut: true }));
		expect(data).toMatchObject({ fallback: false });
		await post({ name: 'Fresh Example', email: 'fresh@example.org' });
		expect((await db.select().from(schema.person).where(eq(schema.person.email, 'fresh@example.org'))).length).toBe(1);
	});

	test('a mirror group\'s page is closed', async () => {
		await db.update(schema.org).set({ mode: 'mirror' }).where(eq(schema.org.id, orgId));
		const r = await outcome(async () => join.load(await eventFor(db, orgId, { params: { slug: SLUG }, path: `/join/${SLUG}` })));
		expect(r.thrown?.status).toBe(404);
	});
});

const text = (body: string) => body.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<!--[^>]*-->/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const noKeys = (body: string) => expect(text(body)).not.toMatch(/Coming|another spot instead/);

describe('the sign-up page says who it is for, lists spots, and says what happens next', () => {
	const loadAt = async (query = '') => join.load(await eventFor(db, orgId, { params: { slug: SLUG }, path: `/join/${SLUG}${query}`, signedOut: true }));
	const move = () => db.update(schema.org).set({ mode: 'moved' }).where(eq(schema.org.id, orgId));

	test('before the move over, the sign-up note links the Onboarding form', async () => {
		const body = html(await loadAt(), null);
		expect(text(body)).toContain('Before the move over, this page is only for people the group already has');
		expect(body).toMatch(new RegExp(`<a href="${SETUP}"[^>]*>Onboarding form</a>`));
	});

	test('with no Onboarding form link, the note has no link', async () => {
		await db.update(schema.org).set({ setup_form_url: null }).where(eq(schema.org.id, orgId));
		const body = html(await loadAt(), null);
		expect(text(body)).toContain('New people go to the Onboarding form.');
		expect(body).not.toContain(SETUP);
	});

	test('the sign-up page lists spots with the same filters and count', async () => {
		await move();
		const data = (await loadAt('?when=2w')) as { spots: { key: string }[]; total: number };
		const body = html(data, null);
		expect(text(body)).toContain('Pick spots');
		expect(text(body)).toContain('You can skip this');
		for (const w of ['Next 3 days', 'This week', 'Next 2 weeks', 'Mornings', 'Afternoons', 'Evenings', 'Part of town']) expect(text(body)).toContain(w);
		expect(text(body)).toContain(`Showing ${data.spots.length} of ${data.total} open spots`);
		expect(data.spots.map((s) => s.key)).toContain(PLAZA_FRI);
		// One form carries the About you fields and the spots, with one primary key.
		expect(body.match(/<form /g)).toHaveLength(1);
		expect(body).toContain('id="join-form"');
		expect(body).toContain('name="shift"');
		expect(body).toContain('form="join-form"');
		expect(primaries(body)).toBe(1);
		// A filter narrows the list and the count follows.
		const eve = (await loadAt('?when=2w&tod=eve')) as { spots: unknown[]; total: number };
		expect(eve.spots.length).toBeLessThan(data.spots.length);
		expect(eve.total).toBe(data.total);
		noKeys(body);
	});

	test('a filter key submits the form: what was typed stays, the filter applies, and nothing typed goes in the address', async () => {
		await move();
		const typed = { name: 'Rowan Placeholder', email: 'rowan@example.org', phone: '2025550142', note: 'Weekends are best', area: ['Northwest', 'Southeast'], when: '2w', tod: 'any', part: '' };
		const r = await post({ ...typed, filter: 'tod:pm' });
		expect(r.thrown).toBeUndefined();
		const got = returned<{ name: string; email: string; phone: string; note: string; areas: string[]; query: { when: string; tod: string; part: string | null }; spots: { start: string }[]; total: number }>(r);
		expect(got).toMatchObject({ name: typed.name, email: typed.email, phone: typed.phone, note: typed.note, areas: typed.area, query: { when: '2w', tod: 'pm', part: null } });
		const all = (await loadAt('?when=2w')) as { spots: unknown[]; total: number };
		// The one open spot is a morning one: Afternoons shows none of it, and Mornings shows it.
		expect(all.spots.length).toBeGreaterThan(0);
		expect(got.spots).toEqual([]);
		expect(got.total).toBe(all.total);
		const am = returned<{ spots: { key: string }[]; picked: string[] }>(await post({ ...typed, filter: 'tod:am', shift: PLAZA_FRI }));
		expect(am.spots.map((x) => x.key)).toContain(PLAZA_FRI);
		expect(am.picked).toEqual([PLAZA_FRI]);
		// Nobody was added and nothing was booked: a filter only re-draws the page.
		expect((await db.select().from(schema.person).where(eq(schema.person.email, typed.email))).length).toBe(0);
		// The page that comes back has the fields filled and the filter chosen.
		const data = await loadAt('?when=2w');
		const body = html({ ...(data as object), spots: got.spots, total: got.total, query: { ...got.query, swap: null } }, { ...got, filtered: true });
		expect(body).toContain('value="Rowan Placeholder"');
		expect(body).toContain('value="rowan@example.org"');
		expect(body).toContain('value="2025550142"');
		expect(body).toMatch(/<input[^>]*name="area"[^>]*value="Northwest"[^>]*checked|<input[^>]*checked[^>]*name="area"[^>]*value="Northwest"/);
		expect(body).toContain('Weekends are best');
		expect(body).toMatch(/<button[^>]*aria-current="true"[^>]*value="tod:pm"|<button[^>]*value="tod:pm"[^>]*aria-current="true"/);
	});

	test('the filter keys are buttons in the sign-up form, not links, and Enter in a field still signs up', async () => {
		await move();
		const body = html(await loadAt('?when=2w'), null);
		expect(body.match(/<button[^>]*name="filter"/g)!.length).toBeGreaterThanOrEqual(11);
		expect(body).not.toMatch(/<a[^>]*href="\?when=/);
		expect(body).not.toMatch(/<a[^>]*href="\?[^"]*tod=/);
		expect(body.match(/<form /g)).toHaveLength(1);
		// The first submit key in the page is the sign-up key, so Enter in a field is a sign-up, not a filter.
		const firstSubmit = body.match(/<button[^>]*type="submit"[^>]*>/)![0];
		expect(firstSubmit).not.toContain('name="filter"');
	});

	test('a filter that matches nothing still leaves one Sign me up key', async () => {
		await move();
		const r = returned<{ spots: unknown[]; total: number; query: object }>(await post({ name: 'Rowan Placeholder', email: 'rowan@example.org', when: '2w', tod: 'any', part: '', filter: 'tod:pm' }));
		expect(r.spots).toEqual([]);
		const body = html(await loadAt('?when=2w'), r);
		expect(text(body)).toContain('No open spots match');
		expect(primaries(body)).toBe(1);
		expect(body).toMatch(/<button[^>]*class="key key-primary"[^>]*form="join-form"|<button[^>]*form="join-form"[^>]*class="key key-primary"/);
	});

	test('a sign-up that fails keeps the checked parts of town and the note', async () => {
		await move();
		const r = await post({ name: '', email: 'rowan@example.org', area: ['Northwest', 'Southeast'], note: 'Weekends are best', shift: PLAZA_FRI });
		const got = returned<{ areas: string[]; note: string }>(r);
		expect(got).toMatchObject({ areas: ['Northwest', 'Southeast'], note: 'Weekends are best' });
		const body = html(await loadAt('?when=2w'), got);
		expect(body).toMatch(/<input[^>]*name="area"[^>]*value="Southeast"[^>]*checked|<input[^>]*checked[^>]*name="area"[^>]*value="Southeast"/);
		expect(body).toContain('Weekends are best');
		expect(body).toMatch(/<input[^>]*name="shift"[^>]*value="shift:place:test plaza:2025-12-05:11:00-14:00"[^>]*checked|<input[^>]*checked[^>]*name="shift"/);
	});

	test('a filter keeps a checked spot it hides, as a hidden field', async () => {
		await move();
		const r = returned<{ spots: unknown[]; picked: string[] }>(await post({ name: 'Rowan Placeholder', email: 'rowan@example.org', when: '2w', tod: 'any', part: '', shift: PLAZA_FRI, filter: 'tod:pm' }));
		expect(r.spots).toEqual([]);
		expect(r.picked).toEqual([PLAZA_FRI]);
		const body = html(await loadAt('?when=2w'), r);
		expect(body).toMatch(/<input[^>]*type="hidden"[^>]*name="shift"[^>]*value="shift:place:test plaza:2025-12-05:11:00-14:00"|<input[^>]*name="shift"[^>]*type="hidden"/);
	});

	test('with no open spots the page still has one Sign me up key', async () => {
		await move();
		const body = html({ ...((await loadAt('?tod=eve&when=3d')) as object), spots: [], total: 0 }, null);
		expect(text(body)).toContain('Sign me up');
		expect(primaries(body)).toBe(1);
	});

	test('after signing up, each spot shows its details and four next steps', async () => {
		await move();
		const r = await post({ name: 'Rowan Placeholder', email: 'rowan@example.org', shift: PLAZA_FRI });
		const loc = (r.thrown as { location: string }).location;
		const url = new URL(loc, 'http://localhost');
		const next = (await eventFor(db, orgId, { params: { slug: SLUG }, path: `${url.pathname}${url.search}`, signedOut: true })) as unknown as { cookies: unknown };
		next.cookies = carried;
		const data = await join.load(next as never);
		const body = html(data, null);
		const t = text(body);
		expect(t).toContain("You're in, Rowan");
		expect(t).toContain('Your spots 1 spot');
		expect(t).toContain('Test Plaza');
		// A moved group's sign-up is stored as booked, so the page says Booked, as the own link does.
		expect(t).toContain('Booked');
		expect(t).not.toContain('Tentative');
		expect(t).toMatch(/\d+ of \d+ spots filled/);
		expect(t).toContain('What happens next');
		const steps = body.match(/<ol class="steps[^"]*">([\s\S]*?)<\/ol>/)![1];
		expect(steps.match(/<li>/g)).toHaveLength(4);
		for (const w of ['Today or tomorrow:', 'Two days before each spot:', 'Before your first spot:', 'Plans change?']) expect(steps).toContain(w);
		// What is in the address names no one but the first name they typed.
		expect(loc).not.toContain('rowan@');
		noKeys(body);
	});

	test('only spots with a recent sign-up booking are listed; crafted keys are dropped', async () => {
		await move();
		const MARKET_THU = 'shift:place:example market:2025-12-04:09:00-12:00';
		const names = async (query: string) => ((await loadAt(query)) as { took: { key: string }[] }).took.map((t) => t.key);
		const r = await post({ name: 'Rowan Placeholder', email: 'rowan@example.org', shift: PLAZA_FRI });
		const own = new URL((r.thrown as { location: string }).location, 'http://localhost').search;
		expect(await names(own)).toEqual([PLAZA_FRI]);
		// A full shift nobody signed up for through this page: not shown, silently.
		expect(await names(`?done=1&s=${encodeURIComponent(MARKET_THU)}`)).toEqual([]);
		// A crafted key beside a real one: only the real one is listed.
		expect(await names(`?done=1&s=${encodeURIComponent(MARKET_THU)}&s=${encodeURIComponent(PLAZA_FRI)}`)).toEqual([PLAZA_FRI]);
		// An hour later the address shows nothing.
		vi.setSystemTime(new Date('2025-12-02T16:01:00Z'));
		expect(await names(own)).toEqual([]);
	});

	test('the result page says the word for its own sign-up, never another person\'s booking', async () => {
		await move();
		const status = async (query: string) => text(html(await loadAt(query), null));
		const rowan = await post({ name: 'Rowan Placeholder', email: 'rowan@example.org', shift: PLAZA_FRI });
		const rowanUrl = new URL((rowan.thrown as { location: string }).location, 'http://localhost').search;
		// A second sign-up a minute later, then that booking moves to Coming.
		vi.setSystemTime(new Date('2025-12-02T15:01:00Z'));
		await post({ name: 'Sam Placeholder', email: 'sam@example.org', shift: PLAZA_FRI });
		const sam = (await db.select().from(schema.person).where(eq(schema.person.email, 'sam@example.org')))[0];
		await db.update(schema.booking).set({ state: 'confirmed' }).where(eq(schema.booking.person_key, sam.source_key));
		const t = await status(rowanUrl);
		expect(t).toContain('Booked');
		expect(t).not.toContain('Coming');
		expect(t).not.toContain('Waiting for your answer');
		// A crafted key for the same shift shows the sign-up word, not anyone's stored state.
		const crafted = await status(`?done=1&s=${encodeURIComponent(PLAZA_FRI)}`);
		expect(crafted).toContain('Booked');
		expect(crafted).not.toContain('Coming');
	});

	test('a later edit does not restart the hour', async () => {
		await move();
		const r = await post({ name: 'Rowan Placeholder', email: 'rowan@example.org', shift: PLAZA_FRI });
		const own = new URL((r.thrown as { location: string }).location, 'http://localhost').search;
		const b = (await db.select().from(schema.booking).where(eq(schema.booking.source, 'signup')))[0];
		await db.insert(schema.change).values({ org_id: orgId, at: new Date('2025-12-02T15:50:00Z'), by: 'organizer', words: 'Edited.', table_name: 'booking', record_key: b.source_key });
		vi.setSystemTime(new Date('2025-12-02T16:05:00Z'));
		expect(((await loadAt(own)) as { took: unknown[] }).took).toEqual([]);
	});

	test('a synced group lists no spots from the address', async () => {
		const data = (await loadAt(`?done=1&s=${encodeURIComponent(PLAZA_FRI)}`)) as { took: unknown[] };
		expect(data.took).toEqual([]);
	});

	test('a synced group shows no Coming and no swap, and a posted swap is ignored', async () => {
		noKeys(html(await loadAt(), null));
		const found = returned<{ step: string; spots: unknown[] }>(await post({ who: '202-555-0101' }));
		noKeys(html({ group: 'Made-up Group', fallback: true, spots: [], areas: [], done: null, missed: 0 }, found));
		// Avery holds a booking; a swap naming it changes nothing about it.
		const before = await db.select().from(schema.booking).where(eq(schema.booking.person_key, AVERY));
		const r = await post({ who: '202-555-0101', shift: PLAZA_FRI, swap: before[0]?.source_key ?? 'x' });
		expect(returned<{ booked: unknown }>(r).booked).toBeTruthy();
		const after = await db.select().from(schema.booking).where(eq(schema.booking.person_key, AVERY));
		for (const b of before) expect(after.find((a) => a.source_key === b.source_key)).toMatchObject({ state: b.state });
		expect(after.length).toBe(before.length + 1);
	});
});

describe('the sign-up page: filters without a name, more days, overlaps and the first name', () => {
	const move = () => db.update(schema.org).set({ mode: 'moved' }).where(eq(schema.org.id, orgId));
	const loadAt = async (query = '') => join.load(await eventFor(db, orgId, { params: { slug: SLUG }, path: `/join/${SLUG}${query}`, signedOut: true }));
	const CLASH = 'shift:clash-fri';
	const addClash = () =>
		db.insert(schema.shift).values({ org_id: orgId, source_key: CLASH, source_row: 0, place_key: 'place:example market', date: '2025-12-05', start_time: '12:00', end_time: '15:00', spots: 3 });

	test('every filter key skips the browser checks, so a filter works before a name is typed', async () => {
		await move();
		const body = html(await loadAt('?when=3d'), null);
		const keys = body.match(/<button[^>]*name="filter"[^>]*>/g)!;
		expect(keys.length).toBeGreaterThanOrEqual(11);
		for (const k of keys) expect(k, k).toContain('formnovalidate');
	});

	test('a filter post with no name and half an email is handled as a filter', async () => {
		await move();
		const r = await post({ name: '', email: 'half@', when: '2w', tod: 'any', part: '', filter: 'tod:am' });
		expect(r.thrown).toBeUndefined();
		expect(returned<{ filtered: boolean; query: { tod: string } }>(r)).toMatchObject({ filtered: true, query: { tod: 'am' } });
		expect((await db.select().from(schema.person)).find((p) => p.email === 'half@')).toBeUndefined();
	});

	test('Show more days is a submit key of the form, not a link, and posting it keeps the typed fields and checked spots', async () => {
		await move();
		const body = html(await loadAt('?when=3d'), null);
		expect(body).not.toMatch(/<a[^>]*>\s*Show more days/);
		const more = body.match(/<button[^>]*>(?:<!---->)?\s*Show more days\s*(?:<!---->)?<\/button>/)![0];
		expect(more).toContain('name="filter"');
		expect(more).toContain('value="when:week"');
		expect(more).toContain('formnovalidate');
		expect(more).toContain('form="join-form"');
		const typed = { name: 'Rowan Placeholder', email: 'rowan@example.org', phone: '2025550142', note: 'Weekends are best', area: ['Northwest'], when: '3d', tod: 'any', part: '' };
		const r = returned<{ name: string; email: string; query: { when: string }; picked: string[]; areas: string[] }>(await post({ ...typed, shift: PLAZA_FRI, filter: 'when:week' }));
		expect(r).toMatchObject({ name: typed.name, email: typed.email, query: { when: 'week' }, picked: [PLAZA_FRI], areas: ['Northwest'] });
		expect((await db.select().from(schema.booking).where(eq(schema.booking.source, 'signup'))).length).toBe(0);
	});

	const note = (r: Awaited<ReturnType<typeof post>>, e: { cookies: ReturnType<typeof jar> }) => ({ location: (r.thrown as { location: string }).location, e });
	const signedUp = async (form: Record<string, string | string[]>) => {
		const e = (await eventFor(db, orgId, { params: { slug: SLUG }, path: `/join/${SLUG}`, form, signedOut: true })) as unknown as { cookies: ReturnType<typeof jar> };
		const r = await outcome(async () => join.actions.default(e as never));
		return note(r, e);
	};
	const landing = async (s: { location: string; e: { cookies: ReturnType<typeof jar> } }) => {
		const url = new URL(s.location, 'http://localhost');
		const l = (await eventFor(db, orgId, { params: { slug: SLUG }, path: `${url.pathname}${url.search}`, signedOut: true })) as unknown as { cookies: ReturnType<typeof jar> };
		l.cookies = s.e.cookies;
		return (await join.load(l as never)) as { notes: string[]; first: string };
	};

	test('two checked spots at the same time: one booked, the other said to be skipped for the clash', async () => {
		await move();
		await addClash();
		const s = await signedUp({ name: 'Rowan Placeholder', email: 'rowan@example.org', shift: [PLAZA_FRI, CLASH] });
		const mine = await db.select().from(schema.booking).where(eq(schema.booking.source, 'signup'));
		expect(mine.map((b) => b.shift_key)).toEqual([PLAZA_FRI]);
		const data = await landing(s);
		expect(data.notes).toEqual(['Example Market, noon to 3 pm was skipped: it is at the same time as Test Plaza.']);
		const t = text(html(data, null));
		expect(t).toContain('was skipped: it is at the same time as Test Plaza.');
		expect(t).not.toContain('taken before you');
	});

	test('two identical skip notes render without a duplicate key error', async () => {
		await move();
		const data = await landing(await signedUp({ name: 'Rowan Placeholder', email: 'rowan@example.org', shift: PLAZA_FRI }));
		const twice = 'Example Market, noon to 3 pm was skipped: it is at the same time as Test Plaza.';
		const body = text(html({ ...data, notes: [twice, twice] }, null));
		expect(body.split(twice).length - 1).toBe(2);
		// Svelte checks duplicate keys only in the browser (no DOM here), so guard the source: the notes list must not be keyed by the note text.
		const source = readFileSync(new URL('../../src/routes/(public)/join/[slug]/+page.svelte', import.meta.url), 'utf8');
		expect(source).not.toMatch(/\{#each data\.notes as n \(n\)\}/);
	});

	test('a full spot is said to be taken by someone else first, and any other refusal gets the neutral sentence', async () => {
		await move();
		const full = 'shift:one-spot';
		await db.insert(schema.shift).values({ org_id: orgId, source_key: full, source_row: 0, place_key: 'place:test plaza', date: '2025-12-06', start_time: '09:00', end_time: '10:00', spots: 1 });
		await placePerson(db, orgId, 'America/New_York', { personKey: AVERY, shiftKey: full, source: 'organizer', by: 'x' });
		const s = await signedUp({ name: 'Rowan Placeholder', email: 'rowan@example.org', shift: [PLAZA_FRI, full, 'shift:nowhere'] });
		const data = await landing(s);
		expect(data.notes.join(' ')).toContain('1 was taken by someone else first.');
		expect(data.notes.join(' ')).toContain('1 of those spots was not open any more.');
	});

	test('the first name never goes in the address, and the next page still greets by it', async () => {
		await move();
		const s = await signedUp({ name: 'Rowan Placeholder', email: 'rowan@example.org', shift: PLAZA_FRI });
		expect(s.location).not.toContain('Rowan');
		expect(s.location).not.toMatch(/[?&]n=/);
		const data = await landing(s);
		expect(data.first).toBe('Rowan');
		expect(text(html(data, null))).toContain("You're in, Rowan");
		// Read once: a second look has no name.
		expect(((await landing(s)) as { first: string }).first).toBe('');
	});
});

describe('the sign-up page asks about petition sheets (S18, S1)', () => {
	const move = async () => {
		await db.update(schema.org).set({ mode: 'moved', petition_on: true, print_own: true }).where(eq(schema.org.id, orgId));
		await db.insert(schema.shift).values({ org_id: orgId, source_key: MARKET_SAT, source_row: 0, place_key: 'place:example market', date: '2025-12-09', start_time: '09:00', end_time: '12:00', spots: 3 });
	};
	const loadAt = async (query = '') => join.load(await eventFor(db, orgId, { params: { slug: SLUG }, path: `/join/${SLUG}${query}`, signedOut: true }));
	const signUp = async (form: Record<string, string | string[]>) => {
		const e = (await eventFor(db, orgId, { params: { slug: SLUG }, path: `/join/${SLUG}`, form, signedOut: true })) as unknown as { cookies: ReturnType<typeof jar> };
		const r = await outcome(async () => join.actions.default(e as never));
		const url = new URL((r.thrown as { location: string }).location, 'http://localhost');
		const l = (await eventFor(db, orgId, { params: { slug: SLUG }, path: `${url.pathname}${url.search}`, signedOut: true })) as unknown as { cookies: ReturnType<typeof jar> };
		l.cookies = e.cookies;
		return { data: (await join.load(l as never)) as never, location: url };
	};
	const plans = () => db.select().from(schema.sheet_plan);
	const MARKET_SAT = 'shift:market-tue';

	test('the moved sign-up saves one sheets answer for every spot picked', async () => {
		await move();
		const extra = 'shift:second-fri';
		await db.insert(schema.shift).values({ org_id: orgId, source_key: extra, source_row: 0, place_key: 'place:example market', date: '2025-12-08', start_time: '09:00', end_time: '12:00', spots: 3 });
		const body = text(html(await loadAt('?when=2w'), null));
		expect(body).toContain('Petition sheets (if you picked a spot)');
		expect(body).toContain("I'll print my own");
		const s = await signUp({ name: 'Rowan Placeholder', email: 'rowan@example.org', shift: [PLAZA_FRI, extra], has: 'have', sheets: '12' });
		const rows = await plans();
		expect(rows).toHaveLength(2);
		for (const p of rows) expect(p).toMatchObject({ has: 'have', sheets: 12, answered_by: expect.stringMatching(/^volunteer:app:/) });
		expect(text(html(s.data, null))).toContain('You have sheets: bring them, and a pen.');
	});

	test('re-booking a spot once cancelled still saves the sheets answer', async () => {
		await move();
		await signUp({ name: 'Rowan Placeholder', email: 'rowan@example.org', shift: MARKET_SAT });
		await db.update(schema.booking).set({ state: 'cancelled' }).where(and(eq(schema.booking.source, 'signup'), eq(schema.booking.shift_key, MARKET_SAT)));
		const s = await signUp({ name: 'Rowan Placeholder', email: 'rowan@example.org', shift: MARKET_SAT, has: 'have', sheets: '10' });
		const live = (await db.select().from(schema.booking).where(and(eq(schema.booking.source, 'signup'), eq(schema.booking.shift_key, MARKET_SAT)))).filter((b) => b.state !== 'cancelled');
		expect(live).toHaveLength(1);
		expect(await plans()).toMatchObject([{ booking_key: live[0].source_key, has: 'have', sheets: 10 }]);
		expect(text(html(s.data, null))).not.toContain('Your sheets answer was not saved.');
	});

	test('printing is offered only when the group allows it', async () => {
		await move();
		await db.update(schema.org).set({ print_own: false }).where(eq(schema.org.id, orgId));
		const body = text(html(await loadAt('?when=2w'), null));
		expect(body).toContain('Petition sheets (if you picked a spot)');
		expect(body).not.toContain("I'll print my own");
		const off = await signUp({ name: 'Rowan Placeholder', email: 'rowan@example.org', shift: PLAZA_FRI });
		expect(await plans()).toHaveLength(0);
		expect(text(html(off.data, null))).toContain('Before your first spot:');
	});

	test('with the petition off the page asks nothing about sheets', async () => {
		await db.update(schema.org).set({ mode: 'moved' }).where(eq(schema.org.id, orgId));
		expect(text(html(await loadAt('?when=2w'), null))).not.toContain('Petition sheets');
		await signUp({ name: 'Rowan Placeholder', email: 'rowan@example.org', shift: PLAZA_FRI, has: 'have' });
		expect(await plans()).toHaveLength(0);
	});

	test('a new person may give a drop-off address', async () => {
		await move();
		const s = await signUp({ name: 'Rowan Placeholder', email: 'rowan@example.org', shift: PLAZA_FRI, has: 'dropoff', sheets: '30', address: '12 Sample St NE' });
		expect(await plans()).toMatchObject([{ has: 'dropoff', sheets: 30, deliver_to: '12 Sample St NE' }]);
		expect(text(html(s.data, null))).toContain('Your organizer drops sheets at the address you gave before your first spot.');
		expect(text(html(await loadAt('?when=2w'), null))).toContain('Please drop some off');
	});

	test('a person matched by email gives no address, and a posted one is dropped', async () => {
		await move();
		const s = await signUp({ name: 'Avery Example', email: 'avery@example.org', shift: MARKET_SAT, has: 'dropoff', sheets: '40', address: '1 Stranger Way' });
		const rows = (await plans()).filter((p) => p.person_key === AVERY);
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({ has: 'dropoff', deliver_to: null });
		expect(JSON.stringify(await db.select().from(schema.sheet_run))).not.toContain('Stranger');
		expect(JSON.stringify(await db.select().from(schema.sheet_request))).not.toContain('Stranger');
		const t = text(html(s.data, null));
		expect(t).toContain('Your organizer will confirm where to bring them.');
		expect(t).not.toContain('at the address you gave');
		expect(t).not.toContain('Stranger');
	});

	test('a person matched by phone is treated the same', async () => {
		await move();
		await signUp({ name: 'Avery Example', phone: '202-555-0101', shift: MARKET_SAT, has: 'dropoff', address: '1 Stranger Way' });
		expect((await plans()).filter((p) => p.person_key === AVERY)[0]).toMatchObject({ deliver_to: null });
	});

	test('What happens next is worded from the answer', async () => {
		await move();
		const said = async (form: Record<string, string>, email: string) => text(html((await signUp({ name: 'Rowan Placeholder', email, shift: PLAZA_FRI, ...form })).data, null));
		expect(await said({ has: 'print' }, 'a@example.org')).toContain('You print your own: bring them all back after, used or not.');
	});

	test('a bad answer or count books nothing', async () => {
		await move();
		const r = await post({ name: 'Rowan Placeholder', email: 'rowan@example.org', shift: PLAZA_FRI, has: 'dropoff', sheets: 'many' });
		expect(returned<{ error: string }>(r).error).toBe('Type a number of sheets.');
		// Over the shared ceiling (re-check 4).
		const big = await post({ name: 'Rowan Placeholder', email: 'rowan@example.org', shift: PLAZA_FRI, has: 'dropoff', sheets: '10001' });
		expect(returned<{ error: string }>(big).error).toBe('Type a number of sheets.');
		expect((await db.select().from(schema.booking).where(eq(schema.booking.source, 'signup'))).length).toBe(0);
	});

	test('the synced fallback never asks about sheets', async () => {
		await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
		const form = text(html(await loadAt(), null));
		expect(form).not.toContain('Petition sheets');
		const r = await post({ who: '202-555-0101', shift: PLAZA_FRI, has: 'dropoff', address: '1 Stranger Way' });
		const booked = returned<{ booked: unknown }>(r);
		expect(booked.booked).toBeTruthy();
		expect(await plans()).toHaveLength(0);
		const t = text(html(await loadAt(), r.returned));
		expect(t).toContain('Your organizer will ask about petition sheets when they check the booking.');
		expect(t).not.toContain('Petition sheets');
	});
});
