import { and, eq, isNull } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { makeWorkbook, withExtraColumn, withSetupForms } from '../fixtures/workbook';
import { render } from 'svelte/server';
import { eventFor, outcome } from '../helpers/event';
import { moveOver } from '../../src/lib/server/app/settings';
import { personToken, replacePersonToken, runnerTokenFor } from '../../src/lib/server/app/tokens';
import * as oldRunner from '../../src/routes/(public)/r/[token]/+page.server';
import { primaryKey } from '../../src/lib/server/app/runner';
import { placePerson } from '../../src/lib/server/app/book';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));
import { actions as personActions, load as personLoad } from '../../src/routes/(app)/people/[key]/+page.server';
import { load as linkMessageLoad } from '../../src/routes/(app)/messages/link/+page.server';
import * as mine from '../../src/routes/(public)/v/[token]/+page.server';
import * as free from '../../src/routes/(public)/free/[slug]/+page.server';
import freePage from '../../src/routes/(public)/free/[slug]/+page.svelte';
import * as ask from '../../src/routes/(public)/a/[token]/+page.server';
import * as cant from '../../src/routes/(public)/v/[token]/cant/+page.server';
import minePage from '../../src/routes/(public)/v/[token]/+page.svelte';
import cantPage from '../../src/routes/(public)/v/[token]/cant/+page.svelte';
import * as sheets from '../../src/routes/(public)/v/[token]/sheets/+page.server';
import sheetsPage from '../../src/routes/(public)/v/[token]/sheets/+page.svelte';
import * as report from '../../src/routes/(public)/v/[token]/report/+page.server';
import reportPage from '../../src/routes/(public)/v/[token]/report/+page.svelte';
import { saveReturn, saveSheetPlan } from '../../src/lib/server/app/sheetPlan';
import * as updates from '../../src/routes/(app)/updates/+page.server';

type Db = Awaited<ReturnType<typeof testDb>>;
const AVERY = 'email:avery@example.org';
let db: Db;
let orgId: string;

async function org() {
	return (await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0];
}

async function event(role: 'organizer' | 'viewer', path: string) {
	return {
		locals: { member: { id: 'm1', org_id: orgId, email: 'a@example.org', role, sees_private: true }, org: await org(), operator: null },
		params: { key: AVERY },
		url: new URL(`http://localhost${path}`),
		cookies: { get: () => undefined, set: () => {}, delete: () => {} },
		request: new Request(`http://localhost${path}`, { method: 'POST', body: new FormData() })
	} as never;
}

const linkOf = async () =>
	(await forOrg(db, orgId).select(schema.token, and(eq(schema.token.person_key, AVERY), eq(schema.token.kind, 'person'))))[0];

beforeEach(async () => {
	vi.spyOn(console, 'error').mockImplementation(() => {});
	db = await testDb();
	held.db = db;
	orgId = await seededGroup(db, makeWorkbook());
});
afterEach(() => vi.restoreAllMocks());

describe("a person's own link in a synced group", () => {
	test('an organizer makes the link, sees it on the person page, and writes the message with it', async () => {
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		await expect(Promise.resolve().then(async () => personActions.link(await event('organizer', `/people/${AVERY}`)))).rejects.toMatchObject({ status: 303 });
		const made = await linkOf();
		expect(made).toBeDefined();
		const page = (await personLoad(await event('organizer', `/people/${AVERY}`))) as { link: string | null; links: boolean };
		expect(page.links).toBe(true);
		expect(page.link).toBe(`http://localhost/v/${made.token}`);
		const message = (await linkMessageLoad(await event('organizer', `/messages/link?person=${encodeURIComponent(AVERY)}`))) as { message: { body: string } };
		expect(message.message.body).toContain(`/v/${made.token}`);
		// A new link turns the old one off.
		await expect(Promise.resolve().then(async () => personActions.newlink(await event('organizer', `/people/${AVERY}`)))).rejects.toMatchObject({ status: 303 });
		const all = await forOrg(db, orgId).select(schema.token, eq(schema.token.person_key, AVERY));
		expect(all.filter((t) => !t.revoked_at).map((t) => t.token)).not.toContain(made.token);
	});

	test('a viewer cannot make a link, and a mirror group has none', async () => {
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		await expect(Promise.resolve().then(async () => personActions.link(await event('viewer', `/people/${AVERY}`)))).rejects.toMatchObject({ status: 403 });
		await db.update(schema.org).set({ mode: 'mirror' }).where(eq(schema.org.id, orgId));
		await expect(Promise.resolve().then(async () => personActions.link(await event('organizer', `/people/${AVERY}`)))).rejects.toMatchObject({ status: 403 });
		const page = (await personLoad(await event('organizer', `/people/${AVERY}`))) as { link: string | null; links: boolean };
		expect(page).toMatchObject({ link: null, links: false });
		expect(await linkOf()).toBeUndefined();
	});
});

const BLAKE = 'email:blake@example.org';
const DEVON = 'email:devon@example.org';
const MARKET_THU = 'shift:place:example market:2025-12-04:09:00-12:00';
const PLAZA_FRI = 'shift:place:test plaza:2025-12-05:11:00-14:00';
const FAIR_SAT = 'shift:event:2025-12-06:example street fair:2025-12-06:10:00-13:00';
const MARKET_NEXT = 'shift:place:example market:2025-12-11:09:00-12:00';
const LIBRARY_NEXT = 'shift:place:sample library:2025-12-11:19:30-20:30';
const MARKET_FRI_PM = 'shift:place:example market:2025-12-05:12:00-15:00';
const LIBRARY_FRI_PM = 'shift:place:sample library:2025-12-05:13:00-16:00';
const text = (body: string) => body.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<!--[^>]*-->/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

describe('a volunteer own link: spots, swaps and filters', () => {
	let slug: string;

	beforeEach(async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2025-12-02T15:00:00Z'));
		db = await testDb();
		held.db = db;
		orgId = await seededGroup(db, makeWorkbook());
		await moveOver(db, orgId, new Date());
		slug = (await org()).slug!;
		return () => vi.useRealTimers();
	});

	const addShift = (source_key: string, place_key: string, date: string, start_time: string, end_time: string, spots: number) =>
		db.insert(schema.shift).values({ org_id: orgId, source_key, source_row: 0, place_key, date, start_time, end_time, spots });
	const ev = async (token: string, path: string, form?: Record<string, string | string[]>) => eventFor(db, orgId, { params: { token }, path, form, signedOut: true });
	const page = async (token: string, query = '') => {
		const data = await mine.load((await ev(token, `/v/${token}${query}`)) as never);
		return render(minePage as never, { props: { data, form: null } as never }).body;
	};
	const take = async (token: string, form: Record<string, string | string[]>) => outcome(async () => mine.actions.take((await ev(token, `/v/${token}`, form)) as never));
	const bookingOf = async (personKey: string, shiftKey: string) =>
		(await db.select().from(schema.booking).where(and(eq(schema.booking.person_key, personKey), eq(schema.booking.shift_key, shiftKey))))[0];
	const doneOf = (r: { thrown?: unknown }) => decodeURIComponent(new URL((r.thrown as { location: string }).location, 'http://x').searchParams.get('done') ?? '');

	test('the shift says how full it is and names nobody else', async () => {
		const token = await personToken(db, orgId, BLAKE);
		const body = await page(token);
		expect(text(body)).toContain('2 of 2 spots filled here');
		for (const other of ['Casey', 'Avery', "You'll be with"]) expect(body).not.toContain(other);
		const data = (await mine.load((await ev(token, `/v/${token}`)) as never)) as { mine: { shift: object }[] };
		for (const m of data.mine) expect(m.shift).toMatchObject({ filled: expect.any(Number), spots: expect.any(Number) });
		expect(JSON.stringify(data.mine)).not.toContain('partners');
	});

	test('the first one here is told so', async () => {
		const token = await personToken(db, orgId, DEVON);
		await placePerson(db, orgId, 'America/New_York', { personKey: DEVON, shiftKey: PLAZA_FRI, source: 'organizer', by: 'x' });
		expect(text(await page(token))).toContain("You're the first one here");
	});

	test('I want another spot instead links to the open spots with swap set', async () => {
		const token = await personToken(db, orgId, BLAKE);
		const key = (await bookingOf(BLAKE, FAIR_SAT)).source_key;
		const body = await page(token);
		expect(body).toContain(`href="/v/${token}?swap=${encodeURIComponent(key)}#open-spots"`);
		expect(text(body)).toContain('your spot stays yours until you pick a new one');
	});

	test('a swapped spot is left out of the list; a real cancel still shows as Can\'t make it', async () => {
		const token = await personToken(db, orgId, BLAKE);
		const fair = (await bookingOf(BLAKE, FAIR_SAT)).source_key;
		await db.update(schema.booking).set({ state: 'cancelled', cancel_reason: 'swapped' }).where(eq(schema.booking.source_key, fair));
		await placePerson(db, orgId, 'America/New_York', { personKey: BLAKE, shiftKey: MARKET_NEXT, source: 'organizer', by: 'x' });
		const real = (await bookingOf(BLAKE, MARKET_NEXT)).source_key;
		await db.update(schema.booking).set({ state: 'cancelled' }).where(eq(schema.booking.source_key, real));
		const data = (await mine.load((await ev(token, `/v/${token}`)) as never)) as { mine: { bookingKey: string }[] };
		const keys = data.mine.map((m) => m.bookingKey);
		expect(keys).not.toContain(fair);
		expect(keys).toContain(real);
		expect(text(await page(token))).toContain("Can't make it");
	});

	test('taking three spots at once books all three', async () => {
		const token = await personToken(db, orgId, DEVON);
		const r = await take(token, { shift: [PLAZA_FRI, MARKET_NEXT, LIBRARY_NEXT] });
		expect(r.thrown).toMatchObject({ status: 303 });
		expect(doneOf(r)).toBe('You took 3 spots. They are on your list below.');
		for (const k of [PLAZA_FRI, MARKET_NEXT, LIBRARY_NEXT]) expect((await bookingOf(DEVON, k)).state).toBe('booked');
	});

	test('a spot taken meanwhile is skipped and said so', async () => {
		const token = await personToken(db, orgId, DEVON);
		await placePerson(db, orgId, 'America/New_York', { personKey: BLAKE, shiftKey: LIBRARY_NEXT, source: 'organizer', by: 'x' });
		const r = await take(token, { shift: [MARKET_NEXT, LIBRARY_NEXT] });
		expect(doneOf(r)).toBe('You took 1 spot. They are on your list below. 1 was taken by someone else first.');
		expect(await bookingOf(DEVON, LIBRARY_NEXT)).toBeUndefined();
		expect((await bookingOf(DEVON, MARKET_NEXT)).state).toBe('booked');
	});

	test('only full spots are taken by someone else first; any other failure gets the neutral sentence', async () => {
		await addShift('shift:past', 'place:example market', '2025-12-01', '09:00', '12:00', 2);
		const token = await personToken(db, orgId, DEVON);
		await placePerson(db, orgId, 'America/New_York', { personKey: BLAKE, shiftKey: LIBRARY_NEXT, source: 'organizer', by: 'x' });
		// One full, one already started, one free.
		const mixed = await take(token, { shift: [MARKET_NEXT, LIBRARY_NEXT, 'shift:past'] });
		expect(doneOf(mixed)).toBe('You took 1 spot. They are on your list below. 1 was taken by someone else first. 1 of those spots was not open any more.');
		// Only a started spot and a spot that is not on the schedule: neutral, never "taken".
		const other = await take(token, { shift: [PLAZA_FRI, 'shift:past', 'shift:nowhere'] });
		expect(doneOf(other)).toBe('You took 1 spot. They are on your list below. 2 of those spots were not open any more.');
	});

	test('pressing the take key with nothing checked says to check a spot first', async () => {
		const token = await personToken(db, orgId, DEVON);
		const r = await take(token, {});
		expect(r.returned).toMatchObject({ status: 400, data: { error: 'Check at least one spot first.' } });
	});

	test('none open books nothing and says so', async () => {
		const token = await personToken(db, orgId, DEVON);
		const r = await take(token, { shift: [MARKET_THU] });
		expect(r.returned).toMatchObject({ status: 400, data: { error: 'Those spots are not open any more.' } });
	});

	test('a spot overlapping a held shift is disabled and says why', async () => {
		await addShift(MARKET_FRI_PM, 'place:example market', '2025-12-05', '12:00', '15:00', 2);
		const token = await personToken(db, orgId, DEVON);
		await placePerson(db, orgId, 'America/New_York', { personKey: DEVON, shiftKey: PLAZA_FRI, source: 'organizer', by: 'x' });
		const body = await page(token, '?when=2w');
		expect(body).toMatch(/<input[^>]*type="checkbox"[^>]*disabled/);
		expect(text(body)).toContain("can't be checked");
		// The free spots still have a live checkbox.
		expect(body).toContain(`value="${MARKET_NEXT}"`);
		expect(body).not.toContain(`value="${MARKET_FRI_PM}"`);
	});

	test('two checked spots at the same time: the second is skipped', async () => {
		await addShift(MARKET_FRI_PM, 'place:example market', '2025-12-05', '12:00', '15:00', 2);
		await addShift(LIBRARY_FRI_PM, 'place:sample library', '2025-12-05', '13:00', '16:00', 2);
		const token = await personToken(db, orgId, DEVON);
		const r = await take(token, { shift: [LIBRARY_FRI_PM, MARKET_FRI_PM] });
		expect(doneOf(r)).toBe('You took 1 spot. They are on your list below. Sample Library, 1 to 4 pm was skipped: it is at the same time as Example Market.');
		expect((await bookingOf(DEVON, MARKET_FRI_PM)).state).toBe('booked');
		expect(await bookingOf(DEVON, LIBRARY_FRI_PM)).toBeUndefined();
	});

	test('swap releases the old spot only when a new one is booked', async () => {
		const token = await personToken(db, orgId, DEVON);
		await placePerson(db, orgId, 'America/New_York', { personKey: DEVON, shiftKey: PLAZA_FRI, source: 'organizer', by: 'x' });
		const old = (await bookingOf(DEVON, PLAZA_FRI)).source_key;
		// Nothing open in the post: the old booking stays.
		const none = await take(token, { shift: [MARKET_THU], swap: old });
		expect(none.returned).toMatchObject({ status: 400 });
		expect((await bookingOf(DEVON, PLAZA_FRI)).state).toBe('booked');
		// Someone else's booking is no swap.
		const other = (await bookingOf('email:avery@example.org', MARKET_THU)).source_key;
		await take(token, { shift: [MARKET_NEXT], swap: other });
		expect((await bookingOf('email:avery@example.org', MARKET_THU)).state).toBe('confirmed');
		// A new spot booked: the old one is cancelled for the reason swapped.
		const r = await take(token, { shift: [LIBRARY_NEXT], swap: old });
		expect(r.thrown).toMatchObject({ status: 303 });
		const gone = await bookingOf(DEVON, PLAZA_FRI);
		expect(gone).toMatchObject({ state: 'cancelled', cancel_reason: 'swapped' });
		expect((await bookingOf(DEVON, LIBRARY_NEXT)).state).toBe('booked');
	});

	test('a new spot may overlap the spot being swapped out', async () => {
		await addShift(MARKET_FRI_PM, 'place:example market', '2025-12-05', '12:00', '15:00', 2);
		const token = await personToken(db, orgId, DEVON);
		await placePerson(db, orgId, 'America/New_York', { personKey: DEVON, shiftKey: PLAZA_FRI, source: 'organizer', by: 'x' });
		const old = (await bookingOf(DEVON, PLAZA_FRI)).source_key;
		const r = await take(token, { shift: [MARKET_FRI_PM], swap: old });
		expect(r.thrown).toMatchObject({ status: 303 });
		expect((await bookingOf(DEVON, PLAZA_FRI)).state).toBe('cancelled');
		expect((await bookingOf(DEVON, MARKET_FRI_PM)).state).toBe('booked');
	});

	test('filters are links and the count reads Showing n of total', async () => {
		await addShift(MARKET_FRI_PM, 'place:example market', '2025-12-05', '12:00', '15:00', 2);
		const token = await personToken(db, orgId, DEVON);
		const all = text(await page(token, '?when=2w'));
		const total = Number(/Showing (\d+) of (\d+) open spots\./.exec(all)![2]);
		const body = await page(token, '?when=2w&tod=am');
		const shown = /Showing (\d+) of (\d+) open spots\./.exec(text(body))!;
		expect(Number(shown[2])).toBe(total);
		expect(Number(shown[1])).toBeLessThan(total);
		expect(text(body)).toContain(`Showing ${shown[1]} of ${total} open spots.`);
		expect(body).toMatch(/<a href="[^"]*tod=pm[^"]*"/);
		expect(body).toMatch(/aria-current="page"[^>]*>\s*Mornings/);
		// The default shows the next three days, and Show more days widens it one step.
		const base = await page(token);
		expect(base).toContain('when=week');
		expect(text(base)).toContain('Show more days');
		expect(text(await page(token, '?when=2w'))).not.toContain('Show more days');
	});

	test('the open spots are one plain POST form of checkboxes with one button', async () => {
		const token = await personToken(db, orgId, DEVON);
		const body = await page(token, '?when=2w');
		expect(body.match(/<form method="POST" action="\?\/take"/g)).toHaveLength(1);
		expect(body).toContain('type="checkbox"');
		expect(body).toContain('name="shift"');
		expect(text(body)).toContain('Sign me up for the spots I checked');
		expect((body.match(/class="key key-primary"/g) ?? []).length).toBeLessThanOrEqual(1);
	});

	test('the page ends with Tell us when you are free', async () => {
		const token = await personToken(db, orgId, DEVON);
		const body = await page(token);
		expect(body).toContain(`href="/free/${slug}?from=${token}"`);
		expect(text(body)).toContain('None of these work?');
		expect(body.lastIndexOf('Tell us when you are free')).toBeGreaterThan(body.indexOf('open-spots'));
	});

	test("Can't make it offers I want another spot instead", async () => {
		const token = await personToken(db, orgId, BLAKE);
		const key = (await bookingOf(BLAKE, FAIR_SAT)).source_key;
		const data = await cant.load((await ev(token, `/v/${token}/cant?booking=${encodeURIComponent(key)}`)) as never);
		const body = render(cantPage as never, { props: { data, form: null } as never }).body;
		expect(body).toContain(`href="/v/${token}?swap=${encodeURIComponent(key)}#open-spots"`);
		expect(text(body)).toContain('I want another spot instead');
		expect(text(body)).toContain('your current spot stays yours until you choose');
	});

	test('after cancelling, See open spots sits beside Put me back', async () => {
		const token = await personToken(db, orgId, BLAKE);
		const key = (await bookingOf(BLAKE, FAIR_SAT)).source_key;
		await outcome(async () => cant.actions.cancel((await ev(token, `/v/${token}/cant?booking=${encodeURIComponent(key)}`)) as never));
		const data = await cant.load((await ev(token, `/v/${token}/cant?booking=${encodeURIComponent(key)}&done=1`)) as never);
		const body = render(cantPage as never, { props: { data, form: null } as never }).body;
		expect(text(body)).toContain('Put me back');
		expect(body).toContain(`href="/v/${token}#open-spots"`);
		expect(text(body)).toContain('See open spots');
		expect(text(body)).toContain('Put me back gives you the spot again. See open spots shows other times you could take.');
		expect(text(body)).not.toContain('Could another time work?');
	});
});

describe('a volunteer own link in a synced group', () => {
	beforeEach(async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2025-12-02T15:00:00Z'));
		db = await testDb();
		held.db = db;
		// IDs on Shifts, one open row for Friday's Test Plaza, and the Onboarding form on file.
		const wb = withExtraColumn(withSetupForms(makeWorkbook(), ['Avery Example', 'Blake Sample', 'Casey Placeholder']), 'Shifts', 'ID', 16);
		wb['Shifts'] = wb['Shifts'].map((r, i) => (i === 0 ? r : Object.assign(r.slice(), { 16: `id${i + 1}` })));
		const h = wb['Shifts'][0] as string[];
		const open = wb['Shifts'][4].slice();
		[open[h.indexOf('Volunteer')], open[h.indexOf('Status')], open[h.indexOf('Notes')], open[16]] = ['', '', '', 'open9'];
		wb['Shifts'].push(open);
		orgId = await seededGroup(db, wb);
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		return () => vi.useRealTimers();
	});

	test('a synced link shows no I want another spot instead and ignores swap', async () => {
		const token = await personToken(db, orgId, BLAKE);
		const ev = (path: string, form?: Record<string, string>) => eventFor(db, orgId, { params: { token }, path, form, signedOut: true });
		const body = render(minePage as never, { props: { data: await mine.load((await ev(`/v/${token}`)) as never), form: null } as never }).body;
		expect(text(body)).not.toContain('I want another spot instead');
		expect(body).not.toContain('swap=');
		// Can't make it stays, and the cant page offers no swap either.
		expect(text(body)).toContain("I can't make it");
		const old = (await db.select().from(schema.booking).where(and(eq(schema.booking.person_key, BLAKE), eq(schema.booking.shift_key, MARKET_THU))))[0];
		const r = await outcome(async () => mine.actions.take((await ev(`/v/${token}`, { shift: PLAZA_FRI, swap: old.source_key })) as never));
		expect(r.thrown).toMatchObject({ status: 303 });
		const now = (await db.select().from(schema.booking).where(eq(schema.booking.source_key, old.source_key)))[0];
		expect(now.state).toBe(old.state);
		expect(now.cancel_reason).toBeNull();
		const cantData = await cant.load((await eventFor(db, orgId, { params: { token }, path: `/v/${token}/cant?booking=${encodeURIComponent(old.source_key)}`, signedOut: true })) as never);
		const cantBody = render(cantPage as never, { props: { data: cantData, form: null } as never }).body;
		expect(text(cantBody)).not.toContain('I want another spot instead');
	});
});

describe('a volunteer own link in a synced group: no confirm, no free-times panel', () => {
	beforeEach(async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2025-12-02T15:00:00Z'));
		db = await testDb();
		held.db = db;
		const wb = withExtraColumn(withSetupForms(makeWorkbook(), ['Avery Example', 'Blake Sample', 'Casey Placeholder']), 'Shifts', 'ID', 16);
		wb['Shifts'] = wb['Shifts'].map((r, i) => (i === 0 ? r : Object.assign(r.slice(), { 16: `id${i + 1}` })));
		orgId = await seededGroup(db, wb);
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		return () => vi.useRealTimers();
	});

	test('a booked shift within 48 hours shows no I\'ll be there, and there is no None of these work panel', async () => {
		const token = await personToken(db, orgId, BLAKE);
		await db.update(schema.booking).set({ state: 'booked' }).where(and(eq(schema.booking.person_key, BLAKE), eq(schema.booking.shift_key, MARKET_THU)));
		const data = (await mine.load((await eventFor(db, orgId, { params: { token }, path: `/v/${token}`, signedOut: true })) as never)) as { mine: { shift: { key: string }; state: string; start: Date; canConfirm: boolean }[] };
		const thu = data.mine.find((m) => m.shift.key === MARKET_THU)!;
		// Booked, and under 48 hours away: it would show the key if the gate broke.
		expect(thu.state).toBe('booked');
		expect(thu.start.getTime() - Date.now()).toBeLessThan(48 * 3_600_000);
		expect(thu.canConfirm).toBe(false);
		const body = render(minePage as never, { props: { data, form: null } as never }).body;
		expect(text(body)).not.toContain("I'll be there");
		expect(text(body)).not.toContain('None of these work?');
	});
});

describe('a mirror group has no own link to reach', () => {
	beforeEach(async () => {
		db = await testDb();
		held.db = db;
		orgId = await seededGroup(db, makeWorkbook());
	});

	test('a live link is not found, and no action reads or writes', async () => {
		const token = await personToken(db, orgId, BLAKE);
		await db.update(schema.org).set({ mode: 'mirror' }).where(eq(schema.org.id, orgId));
		const before = JSON.stringify(await db.select().from(schema.booking).where(eq(schema.booking.org_id, orgId)));
		const key = (await db.select().from(schema.booking).where(eq(schema.booking.person_key, BLAKE)))[0].source_key;
		const ev = (path: string, form?: Record<string, string>) => eventFor(db, orgId, { params: { token }, path, form, signedOut: true });
		const runs = [
			async () => mine.load((await ev(`/v/${token}`)) as never),
			async () => mine.actions.confirm((await ev(`/v/${token}`, { booking: key })) as never),
			async () => mine.actions.take((await ev(`/v/${token}`, { shift: PLAZA_FRI, swap: key })) as never),
			async () => cant.load((await ev(`/v/${token}/cant?booking=${encodeURIComponent(key)}`)) as never),
			async () => cant.actions.cancel((await ev(`/v/${token}/cant?booking=${encodeURIComponent(key)}`)) as never)
		];
		for (const run of runs) expect((await outcome(async () => run())).thrown?.status).toBe(404);
		expect(JSON.stringify(await db.select().from(schema.booking).where(eq(schema.booking.org_id, orgId)))).toBe(before);
	});
});

describe('links that are turned off, and When are you free', () => {
	let slug: string;
	const NOBODY = 'x'.repeat(43);
	beforeEach(async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2025-12-02T15:00:00Z'));
		db = await testDb();
		held.db = db;
		orgId = await seededGroup(db, makeWorkbook());
		await moveOver(db, orgId, new Date());
		slug = (await org()).slug!;
		return () => vi.useRealTimers();
	});
	const ev = (path: string, opts: { token?: string; form?: Record<string, string | string[]>; params?: Record<string, string> } = {}) =>
		eventFor(db, orgId, { params: opts.params ?? { token: opts.token ?? '' }, path, form: opts.form, signedOut: true });
	const off = async () => {
		const old = await personToken(db, orgId, BLAKE);
		await replacePersonToken(db, orgId, BLAKE);
		return old;
	};
	const offPage = async (token: string) => {
		const data = await mine.load((await ev(`/v/${token}`, { token })) as never);
		return { data, body: render(minePage as never, { props: { data, form: null } as never }).body };
	};
	const contact = (c: Record<string, string | null>) => db.update(schema.org).set(c).where(eq(schema.org.id, orgId));

	test('a saved phone that is not ten digits is not given a country code', async () => {
		await contact({ contact_name: 'Jordan Example', contact_phone: '555-0100' });
		const { body } = await offPage(await off());
		expect(body).toContain('href="tel:5550100"');
		expect(body).not.toContain('tel:+');
		await contact({ contact_phone: '1 (202) 555-0100' });
		expect((await offPage(await off())).body).toContain('href="tel:+12025550100"');
	});

	test('a turned-off own link shows the group, Call, Text and Email keys with the saved contact', async () => {
		await contact({ contact_name: 'Jordan Example', contact_phone: '(202) 555-0100', contact_email: 'organizer@example.org' });
		const { data, body } = await offPage(await off());
		expect(data).toMatchObject({ off: true });
		expect(text(body)).toContain('This link is turned off');
		expect(text(body)).toContain('Your shifts have not changed.');
		expect(text(body)).toContain('Ask Jordan for a new link');
		expect(body).toContain('href="tel:+12025550100"');
		expect(body).toContain('href="sms:+12025550100?&amp;body=Hi%20Jordan%2C%20my%20Volunteer%20HQ%20link%20for');
		expect(body).toContain('href="mailto:organizer%40example.org?subject=');
		for (const k of ['Call Jordan', 'Text Jordan', 'Email Jordan']) expect(text(body)).toContain(k);
		expect((body.match(/class="key key-primary"/g) ?? []).length).toBe(1);
		// A moved group can send them on to both public pages.
		expect(body).toContain(`href="/join/${slug}"`);
		expect(body).toContain(`href="/free/${slug}"`);
		// Nothing about their shifts or anyone else.
		for (const w of ['Hi Blake', 'Casey', 'Avery']) expect(body).not.toContain(w);
	});

	test('the contact email is encoded in the mailto link, so it cannot add headers', async () => {
		await contact({ contact_email: 'a@b.org?bcc=x' });
		const { body } = await offPage(await off());
		expect(body).toContain('href="mailto:a%40b.org%3Fbcc%3Dx?subject=');
		expect(body).not.toContain('mailto:a@b.org?bcc');
	});

	test('before the move over, a turned-off link offers the sign-up page alone', async () => {
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		const { body } = await offPage(await off());
		expect(body).toContain(`href="/join/${slug}"`);
		expect(body).not.toContain('/free/');
	});

	test('a turned-off link with no contact saved says Ask your organizer for a new link', async () => {
		const { body } = await offPage(await off());
		expect(text(body)).toContain('Ask your organizer for a new link');
		expect(body).not.toContain('tel:');
		expect(body).not.toContain('mailto:');
	});

	test('an unknown link says We could not find this link and shows no contact', async () => {
		await contact({ contact_name: 'Jordan Example', contact_phone: '(202) 555-0100' });
		for (const run of [async () => mine.load((await ev(`/v/${NOBODY}`, { token: NOBODY })) as never), async () => ask.load((await ev(`/a/${NOBODY}`, { token: NOBODY })) as never)]) {
			const r = await outcome(async () => run());
			expect(r.thrown?.status).toBe(404);
			expect(r.thrown?.body?.message).toContain('We could not find this link');
			expect(JSON.stringify(r.thrown)).not.toContain('Jordan');
		}
	});

	test('a turned-off link keeps its other pages off too', async () => {
		await contact({ contact_name: 'Jordan Example' });
		const old = await off();
		const data = await cant.load((await ev(`/v/${old}/cant?booking=x`, { token: old })) as never);
		expect(data).toMatchObject({ off: true, who: 'Jordan' });
		// Its buttons still do nothing.
		const r = await outcome(async () => mine.actions.take((await ev(`/v/${old}`, { token: old, form: { shift: PLAZA_FRI } })) as never));
		expect(r.thrown?.status).toBe(404);
	});

	// The cookies the last send set: the next page load carries them, as the browser does.
	let carried: unknown = null;
	const send = async (form: Record<string, string | string[]>) => {
		const e = (await ev(`/free/${slug}`, { params: { slug }, form })) as unknown as { cookies: unknown };
		carried = e.cookies;
		const r = await outcome(async () => free.actions.default(e as never));
		return (r.thrown as { status: number; location: string }).location;
	};
	const freePageAt = async (location: string) => {
		const url = new URL(location, 'http://localhost');
		const next = (await eventFor(db, orgId, { params: { slug }, path: `${url.pathname}${url.search}`, signedOut: true })) as unknown as { cookies: unknown };
		next.cookies = carried;
		const data = await free.load(next as never);
		return { data, body: render(freePage as never, { props: { data, form: null } as never }).body };
	};

	test('after sending free times, the page repeats them and gives the date of the next step', async () => {
		const where = await send({ email: 'fresh@example.org', name: 'Fresh Example', day: ['1', '3'], time: 'Mornings', area: ['Southeast', 'Southwest'] });
		const { body } = await freePageAt(where);
		const t = text(body);
		expect(t).toContain('Thank you, Fresh');
		expect(t).toContain('What you told us');
		expect(t).toContain('Monday, December 8 to Sunday, December 14');
		expect(t).toContain('Monday, Wednesday');
		expect(t).toContain('Mornings');
		expect(t).toContain('Southeast, Southwest');
		expect(t).toContain('By Saturday, December 6:');
		expect(t).toContain('Change my answers');
		// No tokens and no spots to take for someone the page does not know.
		expect(t).not.toContain('Take this spot');
	});

	test('after sending free times from an own link, spots that fit show; from the public link they do not', async () => {
		const token = await personToken(db, orgId, DEVON);
		const where = await send({ from: token, day: '4', time: 'Mornings' });
		expect(where).toContain(`from=${token}`);
		const own = await freePageAt(where);
		const keys = (own.data as { done: { fits: { key: string }[] } }).done.fits.map((f) => f.key);
		// Thursday morning fits; Thursday evening does not.
		expect(keys).toContain(MARKET_NEXT);
		expect(keys).not.toContain(LIBRARY_NEXT);
		expect(text(own.body)).toContain('Want to pick now?');
		// Its own panel, after What happens next, not a paragraph inside it.
		const panels = [...own.body.matchAll(/<section class="paper panel">[\s\S]*?<\/section>/g)].map((m) => m[0]);
		const pick = panels.find((p) => p.includes('<h2>Want to pick now?</h2>'));
		expect(pick).toBeTruthy();
		expect(panels.find((p) => p.includes('<h2>What happens next</h2>'))).not.toContain('Want to pick now?');
		expect(own.body).toContain(`action="/v/${token}?/take"`);
		expect(own.body).toContain('Take this spot');
		// The same days from the public page, signed as the same person's email: nothing to take.
		const pub = await freePageAt(await send({ email: 'devon@example.org', day: '4', time: 'Mornings' }));
		expect(text(pub.body)).not.toContain('Take this spot');
		expect((pub.data as { done: { fits: unknown[] } }).done.fits).toEqual([]);
		// A name typed on the own link's page is not needed: the saved person is the one who answered.
		const [a] = await db.select().from(schema.availability).where(eq(schema.availability.person_key, DEVON));
		expect(a).toMatchObject({ thu: true, times_they_can_do: 'Mornings' });
	});

	test('a spot at the same time as one they hold is not offered', async () => {
		const token = await personToken(db, orgId, DEVON);
		await placePerson(db, orgId, 'America/New_York', { personKey: DEVON, shiftKey: LIBRARY_NEXT, source: 'organizer', by: 'x' });
		await db.insert(schema.shift).values({ org_id: orgId, source_key: 'shift:clash-next', source_row: 0, place_key: 'place:test plaza', date: '2025-12-11', start_time: '19:00', end_time: '21:00', spots: 3 });
		const own = await freePageAt(await send({ from: token, day: '4', time: 'Evenings' }));
		expect((own.data as { done: { fits: { key: string }[] } }).done.fits.map((f) => f.key)).not.toContain('shift:clash-next');
	});

	test('the own link page and the free page show no Coming and no swap, and a synced group has no free page', async () => {
		const token = await personToken(db, orgId, DEVON);
		const { body } = await freePageAt(await send({ from: token, day: '4' }));
		expect(text(body)).not.toMatch(/Coming|another spot instead/);
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		const r = await outcome(async () => free.load((await ev(`/free/${slug}`, { params: { slug } })) as never));
		expect(r.thrown?.status).toBe(404);
	});
});

describe('the volunteer sheets screens after sign-up', () => {
	const HOME = '12 Sample St NE';
	const setup = async (mode: 'moved' | 'synced' | 'mirror' = 'moved') => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2025-12-02T15:00:00Z'));
		db = await testDb();
		held.db = db;
		const wb = mode === 'synced' ? withExtraColumn(withSetupForms(makeWorkbook(), ['Avery Example', 'Blake Sample', 'Casey Placeholder', 'Devon Testwell']), 'Shifts', 'ID', 16) : makeWorkbook();
		if (mode === 'synced') {
			wb['Shifts'] = wb['Shifts'].map((r, i) => (i === 0 ? r : Object.assign(r.slice(), { 16: `id${i + 1}` })));
			// One open row for Friday's Test Plaza, as the synced own-link tests have.
			const h = wb['Shifts'][0] as string[];
			const open = wb['Shifts'][4].slice();
			[open[h.indexOf('Volunteer')], open[h.indexOf('Status')], open[h.indexOf('Notes')], open[16]] = ['', '', '', 'open9'];
			wb['Shifts'].push(open);
		}
		orgId = await seededGroup(db, wb);
		if (mode === 'moved') await moveOver(db, orgId, new Date());
		else await db.update(schema.org).set({ mode }).where(eq(schema.org.id, orgId));
		await db.update(schema.org).set({ petition_on: true, print_own: true, drop_spots: [{ name: 'Office front desk', taker: null }] }).where(eq(schema.org.id, orgId));
	};
	afterEach(() => vi.useRealTimers());

	const ev = (token: string, path: string, form?: Record<string, string | string[]>) => eventFor(db, orgId, { params: { token }, path, form, signedOut: true });
	const bookingOf = async (personKey: string, shiftKey: string) =>
		(await db.select().from(schema.booking).where(and(eq(schema.booking.person_key, personKey), eq(schema.booking.shift_key, shiftKey))))[0];
	const qs = (keys: string[], step: string, more = '') => `?${keys.map((k) => `booking=${encodeURIComponent(k)}`).join('&')}&step=${step}${more}`;
	const view = async (token: string, keys: string[], step: string, more = '') => {
		const path = `/v/${token}/sheets${qs(keys, step, more)}`;
		const data = await sheets.load((await ev(token, path)) as never);
		return { data, body: render(sheetsPage as never, { props: { data, form: null } as never }).body };
	};
	const post = (token: string, keys: string[], step: string, action: 'has' | 'details' | 'back', form: Record<string, string | string[]>, more = '') =>
		outcome(async () => (sheets.actions as Record<string, (e: never) => unknown>)[action]((await ev(token, `/v/${token}/sheets${qs(keys, step, more)}`, form)) as never));
	const plan = async (key: string) => (await db.select().from(schema.sheet_plan).where(eq(schema.sheet_plan.booking_key, key)))[0];
	const locationOf = (r: { thrown?: unknown }) => new URL((r.thrown as { location: string }).location, 'http://x');
	const doneOf = (r: { thrown?: unknown }) => locationOf(r).searchParams.get('done') ?? '';
	const devon = async () => {
		const token = await personToken(db, orgId, DEVON);
		await db.update(schema.person).set({ home_address: HOME }).where(eq(schema.person.source_key, DEVON));
		await placePerson(db, orgId, 'America/New_York', { personKey: DEVON, shiftKey: PLAZA_FRI, source: 'organizer', by: 'x' });
		return { token, key: (await bookingOf(DEVON, PLAZA_FRI)).source_key };
	};

	test('taking spots with the petition on goes to the sheets question', async () => {
		await setup();
		const token = await personToken(db, orgId, DEVON);
		await placePerson(db, orgId, 'America/New_York', { personKey: BLAKE, shiftKey: LIBRARY_NEXT, source: 'organizer', by: 'x' });
		const r = await outcome(async () => mine.actions.take((await ev(token, `/v/${token}`, { shift: [PLAZA_FRI, MARKET_NEXT, LIBRARY_NEXT] })) as never));
		expect(r.thrown).toMatchObject({ status: 303 });
		const to = locationOf(r);
		expect(to.pathname).toBe(`/v/${token}/sheets`);
		const keys = [(await bookingOf(DEVON, PLAZA_FRI)).source_key, (await bookingOf(DEVON, MARKET_NEXT)).source_key];
		expect(to.searchParams.getAll('booking').sort()).toEqual(keys.sort());
		expect(to.searchParams.get('took')).toBe('1');
		// What was not taken rides along to the question.
		expect(to.searchParams.get('note') ?? '').toContain('taken by someone else');
		// With the petition off the list is where it goes.
		await db.update(schema.org).set({ petition_on: false }).where(eq(schema.org.id, orgId));
		const casey = await personToken(db, orgId, 'email:casey@example.org');
		const off = await outcome(async () => mine.actions.take((await ev(casey, `/v/${casey}`, { shift: [MARKET_NEXT] })) as never));
		expect(locationOf(off).pathname).toBe(`/v/${casey}`);
	});

	test('the question offers the answers, printing only when allowed', async () => {
		await setup();
		const { token, key } = await devon();
		const body = (await view(token, [key], 'has', '&took=1')).body;
		const t = text(body);
		expect(t).toContain('You took the spot.');
		expect(text((await view(token, [key], 'has')).body)).not.toContain('You took');
		expect(t).not.toContain('taken by someone else');
		expect(text((await view(token, [key], 'has', `&took=1&note=${encodeURIComponent('1 was taken by someone else first.')}`)).body)).toContain('1 was taken by someone else first.');
		expect(t).toContain('Do you have petition sheets for this shift?');
		for (const w of ['Yes, I have sheets', "I'll print my own", "I'll pick some up", 'Please drop some off', 'Not sure yet']) expect(t).toContain(w);
		expect(t).toContain('We keep a record of every sheet, so they all come back with their signatures.');
		await db.update(schema.org).set({ print_own: false }).where(eq(schema.org.id, orgId));
		expect(text((await view(token, [key], 'has')).body)).not.toContain("I'll print my own");
	});

	test('the answers are row keys and the screen has no primary', async () => {
		await setup();
		const { token, key } = await devon();
		const body = (await view(token, [key], 'has')).body;
		expect((body.match(/key-row/g) ?? []).length).toBe(5);
		expect(body).not.toContain('key-primary');
		for (const v of ['have', 'print', 'pickup', 'dropoff', 'unsure']) expect(body).toContain(`name="has" value="${v}"`);
		const r = await post(token, [key], 'has', 'has', { has: 'pickup' });
		expect(locationOf(r).searchParams.get('step')).toBe('details');
		expect(locationOf(r).searchParams.get('has')).toBe('pickup');
		const unsure = await post(token, [key], 'has', 'has', { has: 'unsure' });
		expect(locationOf(unsure).searchParams.get('step')).toBe('back');
		expect((await plan(key)).has).toBe('unsure');
	});

	test('several spots read as several, and the question is plural', async () => {
		await setup();
		const { token, key } = await devon();
		await placePerson(db, orgId, 'America/New_York', { personKey: DEVON, shiftKey: MARKET_NEXT, source: 'organizer', by: 'x' });
		const key2 = (await bookingOf(DEVON, MARKET_NEXT)).source_key;
		const t = text((await view(token, [key, key2], 'has', '&took=1')).body);
		expect(t).toContain('You took 2 spots. They are on your list.');
		expect(t).toContain('Do you have petition sheets for these shifts?');
	});

	test('a volunteer with sheets on record sees the count first', async () => {
		await setup();
		const { token, key } = await devon();
		await db.insert(schema.handoff).values({ org_id: orgId, source_key: 'h1', source_row: 2, person_key: DEVON, date: '2025-11-20', what_happened: 'Blank sheets delivered', sheets: 10 });
		expect(text((await view(token, [key], 'has')).body)).toContain('Our record says you have 10 sheets.');
		const details = text((await view(token, [key], 'details', '&has=have')).body);
		expect(details).toContain('About how many blank sheets do you have?');
		expect((await view(token, [key], 'details', '&has=have')).body).toContain('value="10"');
		const other = await personToken(db, orgId, BLAKE);
		const bk = (await bookingOf(BLAKE, MARKET_THU)).source_key;
		expect(text((await view(other, [bk], 'has')).body)).not.toContain('Our record says');
	});

	test('each choice asks its own details', async () => {
		await setup();
		const { token, key } = await devon();
		const ask = async (has: string) => text((await view(token, [key], 'details', `&has=${has}`)).body);
		expect(await ask('print')).toContain('About how many will you print?');
		expect(await ask('print')).toContain('Bring them all back after the shift, used or not.');
		const pick = await ask('pickup');
		expect(pick).toContain('About how many sheets do you need?');
		expect(pick).toContain('Your organizer will text you where and when to pick them up.');
		expect(pick).toContain('Office front desk');
		expect(pick).toContain('Wherever the organizer says');
		expect(pick).toContain('A guess is fine.');
		expect(await ask('have')).toContain('Skip this');
		expect(await ask('dropoff')).toContain('Skip this');
	});

	test('a drop-off prefills the address on People and requires one', async () => {
		await setup();
		const { token, key } = await devon();
		const d = await view(token, [key], 'details', '&has=dropoff');
		expect(text(d.body)).toContain('Where should we drop them off?');
		expect(text(d.body)).toContain(HOME);
		expect(d.body).toMatch(/value="home"[^>]*checked|checked[^>]*value="home"/);
		expect(text(d.body)).toContain('Somewhere else');
		expect(text(d.body)).toContain('We drop them off before your shift.');
		const skipped = await post(token, [key], 'details', 'details', { has: 'dropoff', skip: '1' }, '&has=dropoff');
		expect(locationOf(skipped).searchParams.get('step')).toBe('back');
		expect(await plan(key)).toMatchObject({ has: 'dropoff', deliver_to: null, sheets: null });
		const nothing = await post(token, [key], 'details', 'details', { has: 'dropoff', where: 'other', other: '  ', sheets: '30' }, '&has=dropoff');
		expect(nothing.returned).toMatchObject({ status: 400, data: { error: 'We need an address to bring them to.' } });
		const ok = await post(token, [key], 'details', 'details', { has: 'dropoff', where: 'home', sheets: '30' }, '&has=dropoff');
		expect(locationOf(ok).searchParams.get('step')).toBe('back');
		expect(await plan(key)).toMatchObject({ has: 'dropoff', deliver_to: HOME, sheets: 30 });
		// With no address on People the field is the only way in.
		await db.update(schema.person).set({ home_address: null, unit: null }).where(eq(schema.person.source_key, DEVON));
		const bare = text((await view(token, [key], 'details', '&has=dropoff')).body);
		expect(bare).not.toContain('Somewhere else');
		expect(bare).toContain('Where should we drop them off?');
	});

	test('By when is filled with the shift day', async () => {
		await setup();
		const { token, key } = await devon();
		expect((await view(token, [key], 'details', '&has=dropoff')).body).toContain('value="2025-12-05"');
		await post(token, [key], 'details', 'details', { has: 'dropoff', where: 'home', sheets: '20', want_by: '' }, '&has=dropoff');
		expect((await plan(key)).want_by).toBe('2025-12-05');
	});

	test('the way back is preselected from the answer', async () => {
		await setup();
		const { token, key } = await devon();
		await post(token, [key], 'details', 'details', { has: 'dropoff', where: 'home', sheets: '30' }, '&has=dropoff');
		const b = await view(token, [key], 'back');
		const t = text(b.body);
		expect(t).toContain('After your shift, how will the signed sheets get back to us?');
		expect(t).toContain(`Pick them up from me at ${HOME}`);
		expect(t).toContain("I'll drop them at the Office front desk");
		expect(t).toContain("I'll hand them to the organizer at the shift");
		expect(t).toContain("I'll decide after the shift");
		expect(t).toContain('You can change this after the shift.');
		expect(b.body).toMatch(/name="way"[^>]*value="pickup"[^>]*checked|checked[^>]*value="pickup"/);
		// A pickup answer goes back to the place they picked up from.
		await placePerson(db, orgId, 'America/New_York', { personKey: DEVON, shiftKey: MARKET_NEXT, source: 'organizer', by: 'x' });
		const next = (await bookingOf(DEVON, MARKET_NEXT)).source_key;
		await post(token, [next], 'details', 'details', { has: 'pickup', sheets: '30', pickup_at: 'Office front desk' }, '&has=pickup');
		expect((await view(token, [next], 'back')).body).toMatch(/value="dropoff:Office front desk"[^>]*checked|checked[^>]*value="dropoff:Office front desk"/);
	});

	test('Save keeps the way back and says what happens to the sheets', async () => {
		await setup();
		const { token, key } = await devon();
		await post(token, [key], 'details', 'details', { has: 'dropoff', where: 'home', sheets: '30' }, '&has=dropoff');
		const r = await post(token, [key], 'back', 'back', { way: 'dropoff:Office front desk' });
		expect(locationOf(r).pathname).toBe(`/v/${token}`);
		expect(doneOf(r)).toBe(`Thank you. Sheets: Needs a drop-off, 30 sheets, ${HOME}, by Friday. After: drops them at the Office front desk.`);
		expect(await plan(key)).toMatchObject({ return_how: 'dropoff', return_where: 'Office front desk' });
		// The own link shows the line and the Change key.
		const data = await mine.load((await ev(token, `/v/${token}`)) as never);
		const body = render(minePage as never, { props: { data, form: null } as never }).body;
		expect(text(body)).toContain('Needs a drop-off');
		expect(body).toContain(`/v/${token}/sheets?booking=${encodeURIComponent(key)}`);
		expect(text(body)).toContain('Change');
	});

	test('a booking with no plan asks Do you have sheets for this shift?', async () => {
		await setup();
		const { token } = await devon();
		const data = await mine.load((await ev(token, `/v/${token}`)) as never);
		expect(text(render(minePage as never, { props: { data, form: null } as never }).body)).toContain('Do you have sheets for this shift?');
	});

	test('Skip this saves the answer without choosing a way back', async () => {
		await setup();
		const { token, key } = await devon();
		const s = await post(token, [key], 'details', 'details', { has: 'have', skip: '1' }, '&has=have');
		expect(locationOf(s).searchParams.get('step')).toBe('back');
		expect((await plan(key)).has).toBe('have');
		const r = await post(token, [key], 'back', 'back', { skip: '1' });
		expect(doneOf(r)).toBe(`Thank you. Sheets: Has sheets. After: pick up from ${HOME}.`);
		expect((await plan(key)).return_how).toBe('pickup');
		// A Skip with a bad count still saves the answer, and a no-count have saves with none.
		expect((await plan(key)).sheets).toBeNull();
	});

	test('a pickup way back with no address asks for one', async () => {
		await setup();
		const { token, key } = await devon();
		await db.update(schema.person).set({ home_address: null }).where(eq(schema.person.source_key, DEVON));
		await post(token, [key], 'details', 'details', { has: 'have', sheets: '5' }, '&has=have');
		const r = await post(token, [key], 'back', 'back', { way: 'pickup', pickup_where: '' });
		expect(r.returned).toMatchObject({ status: 400, data: { error: 'We need an address to come to.' } });
	});

	test("another person's booking key is refused", async () => {
		await setup();
		const { token } = await devon();
		const theirs = (await bookingOf(BLAKE, MARKET_THU)).source_key;
		for (const run of [
			async () => sheets.load((await ev(token, `/v/${token}/sheets${qs([theirs], 'has')}`)) as never),
			() => post(token, [theirs], 'has', 'has', { has: 'have' }).then((r) => r.returned ?? r.thrown),
			() => post(token, [theirs], 'details', 'details', { has: 'have', sheets: '3' }, '&has=have').then((r) => r.returned ?? r.thrown)
		]) {
			const r = await outcome(run);
			const got = (r.thrown ?? r.returned) as { status?: number; body?: { message?: string }; data?: { error?: string } };
			expect(got.status).toBe(404);
			expect(got.body?.message ?? got.data?.error).toBe('That shift is not yours.');
		}
		expect(await plan(theirs)).toBeUndefined();
		expect((await outcome(async () => sheets.load((await ev(token, `/v/${token}/sheets`)) as never))).thrown?.status).toBe(404);
	});

	test('synced: the screens work and write nothing to the workbook', async () => {
		await setup('synced');
		const { token, key } = await devon();
		// The booking itself wrote its Shifts row; the screens add nothing to that.
		const before = JSON.stringify(await db.select().from(schema.sheet_write));
		const r = await post(token, [key], 'details', 'details', { has: 'have', sheets: '12' }, '&has=have');
		expect(locationOf(r).searchParams.get('step')).toBe('back');
		expect((await plan(key)).has).toBe('have');
		await post(token, [key], 'back', 'back', { way: 'handover' });
		expect((await plan(key)).return_how).toBe('handover');
		// No giver is named, so nothing is queued for the workbook (PF5).
		expect(JSON.stringify(await db.select().from(schema.sheet_write))).toBe(before);
	});

	test('mirror: the sheets page is not found', async () => {
		await setup();
		const { token, key } = await devon();
		await db.update(schema.org).set({ mode: 'mirror' }).where(eq(schema.org.id, orgId));
		for (const run of [
			async () => sheets.load((await ev(token, `/v/${token}/sheets${qs([key], 'has')}`)) as never),
			() => post(token, [key], 'has', 'has', { has: 'have' }).then((r) => r.returned ?? r.thrown)
		]) expect(((await outcome(run)).thrown ?? (await outcome(run)).returned) as never).toMatchObject({ status: 404 });
		expect(await plan(key)).toBeUndefined();
	});

	test('the petition off: the sheets page is not found', async () => {
		await setup();
		const { token, key } = await devon();
		await db.update(schema.org).set({ petition_on: false }).where(eq(schema.org.id, orgId));
		expect((await outcome(async () => sheets.load((await ev(token, `/v/${token}/sheets${qs([key], 'has')}`)) as never))).thrown?.status).toBe(404);
	});

	test("the page shows no other volunteer's name", async () => {
		await setup();
		const { token, key } = await devon();
		await post(token, [key], 'details', 'details', { has: 'have', sheets: '5' }, '&has=have');
		for (const step of ['has', 'details', 'back']) {
			const { body, data } = await view(token, [key], step, '&has=have');
			for (const other of ['Avery', 'Blake', 'Casey']) expect(body).not.toContain(other);
			expect(JSON.stringify(data)).not.toMatch(/Avery|Blake|Casey/);
		}
	});
	describe('the volunteer report screens', () => {
		const LABEL = 'Your signature collection report';
		/** The Friday shift has ended: 3 pm in New York. */
		const late = () => vi.setSystemTime(new Date('2025-12-05T20:00:00Z'));
		const rurl = (key: string, step?: string) => `/v/x/report?booking=${encodeURIComponent(key)}${step ? `&step=${step}` : ''}`;
		const rview = async (token: string, key: string, step?: string) => {
			const data = (await report.load((await ev(token, rurl(key, step).replace('/x/', `/${token}/`))) as never)) as Record<string, unknown> & { step: string };
			return { data, body: render(reportPage as never, { props: { data, form: null } as never }).body };
		};
		const rpost = (token: string, key: string, action: string, form: Record<string, string | string[]> = {}) =>
			outcome(async () => (report.actions as Record<string, (e: never) => unknown>)[action]((await ev(token, rurl(key).replace('/x/', `/${token}/`), form)) as never));
		const stepOf = (r: { thrown?: unknown; returned?: unknown }) => {
			expect(r.thrown, JSON.stringify(r.returned)).toMatchObject({ status: 303 });
			return locationOf(r).searchParams.get('step');
		};
		const reportRow = async (key: string) => (await db.select().from(schema.shift_report).where(eq(schema.shift_report.booking_key, key)))[0];
		const ownPage = async (token: string, query = '') => {
			const data = (await mine.load((await ev(token, `/v/${token}${query}`)) as never)) as { report: { bookingKey: string; question: string } | null };
			return { data, body: render(minePage as never, { props: { data, form: null } as never }).body };
		};
		const through = async (token: string, key: string) => {
			expect(stepOf(await rpost(token, key, 'went', { went: 'yes' }))).toBe('count');
			expect(stepOf(await rpost(token, key, 'count', { signatures: '34', sheets: '6' }))).toBe('place');
		};

		test('the own link leads with How did it go when a report is due', async () => {
			await setup();
			const { token, key } = await devon();
			expect((await ownPage(token)).data.report).toBeNull();
			late();
			const { data } = await ownPage(token);
			expect(data.report).toMatchObject({ bookingKey: key, question: 'How did it go at Test Plaza on Friday?' });
			const { body } = await ownPage(token, '?when=2w');
			const t = text(body);
			expect(t).toContain('How did it go at Test Plaza on Friday?');
			expect(t).toContain('Tell us how it went');
			expect(body).toContain(`/v/${token}/report?booking=${encodeURIComponent(key)}`);
			// The open spots key is outlined while a report is due.
			expect(body).toContain('key-action');
			expect(body.indexOf('Tell us how it went')).toBeLessThan(body.indexOf('Your shifts'));
		});

		test('each screen carries the label Your signature collection report', async () => {
			await setup();
			const { token, key } = await devon();
			late();
			expect(text((await rview(token, key)).body)).toContain(LABEL);
			await through(token, key);
			expect(text((await rview(token, key, 'place')).body)).toContain(LABEL);
			expect(text((await rview(token, key, 'back')).body)).toContain(LABEL);
			await db.insert(schema.handoff).values({ org_id: orgId, source_key: 'h1', source_row: 2, person_key: DEVON, date: '2025-11-20', what_happened: 'Blank sheets delivered', sheets: 10 });
			expect(text((await rview(token, key, 'blank')).body)).toContain(LABEL);
			await db.update(schema.shift_report).set({ finished_at: new Date() }).where(eq(schema.shift_report.booking_key, key));
			expect(text((await rview(token, key, 'thanks')).body)).toContain(LABEL);
		});

		test('Yes, I went then the counts then the place then the way back', async () => {
			await setup();
			const { token, key } = await devon();
			const none = await devonSecond();
			late();
			const first = text((await rview(token, key)).body);
			expect(first).toContain('How did it go at Test Plaza on Friday?');
			expect(first).toContain('Did you go?');
			for (const w of ['Yes, I went', "No, I couldn't go"]) expect(first).toContain(w);
			expect(stepOf(await rpost(token, key, 'went', { went: 'yes' }))).toBe('count');
			const count = text((await rview(token, key, 'count')).body);
			for (const w of ['About how many signatures did you get?', 'About how many sheets have signatures?', 'A guess is fine. We count them again when they come back.', 'Next', 'I got none']) expect(count).toContain(w);
			const bad = await rpost(token, key, 'count', { signatures: '' });
			expect(bad.returned).toMatchObject({ status: 400, data: { error: 'Type a number of signatures.' } });
			expect(stepOf(await rpost(token, key, 'count', { signatures: '34', sheets: '6' }))).toBe('place');
			const place = text((await rview(token, key, 'place')).body);
			for (const w of ['Tell us about the place', 'Busy, good for signing', 'Some people', 'Quiet', 'Worth going back if it happens again?', 'Anything we should know about it?', 'Skip this']) expect(place).toContain(w);
			expect(stepOf(await rpost(token, key, 'place', { busy: 'busy', go_back: 'maybe', note: 'Near the doors' }))).toBe('back');
			expect(await reportRow(key)).toMatchObject({ went: 'yes', signatures: 34, sheets: 6, busy: 'busy', go_back: 'maybe', note: 'Near the doors' });
			const back = text((await rview(token, key, 'back')).body);
			for (const w of ['How will the signed sheets get back to us?', 'When is a good time? (a guess is fine)', "I'll drop them at the Office front desk", 'I already gave them to someone', 'Not sure yet', 'Save']) expect(back).toContain(w);
			expect(back).not.toContain('Keep them for my shift');
			// I got none is a count of 0.
			expect(stepOf(await rpost(none.token, none.key, 'went', { went: 'yes' }))).toBe('count');
			await rpost(none.token, none.key, 'none');
			expect(await reportRow(none.key)).toMatchObject({ signatures: 0 });
		});

		const devonSecond = async () => {
			const casey = 'email:casey@example.org';
			const token = await personToken(db, orgId, casey);
			await placePerson(db, orgId, 'America/New_York', { personKey: casey, shiftKey: PLAZA_FRI, source: 'organizer', by: 'x' });
			return { token, key: (await bookingOf(casey, PLAZA_FRI)).source_key };
		};

		test("No, I couldn't go asks about held sheets and ends with Sorry you couldn't make it", async () => {
			await setup();
			const { token, key } = await devon();
			const other = await devonSecond();
			late();
			// With no sheets held it ends at once.
			expect(stepOf(await rpost(token, key, 'went', { went: 'no' }))).toBe('thanks');
			const t = text((await rview(token, key, 'thanks')).body);
			expect(t).toContain("Sorry you couldn't make it. Thanks for telling us.");
			expect(t).toContain('Go again?');
			// With sheets on record the question comes first.
			await db.insert(schema.handoff).values({ org_id: orgId, source_key: 'h2', source_row: 3, person_key: 'email:casey@example.org', date: '2025-11-20', what_happened: 'Blank sheets delivered', sheets: 10 });
			expect(stepOf(await rpost(other.token, other.key, 'went', { went: 'no' }))).toBe('blank');
			const blank = text((await rview(other.token, other.key, 'blank')).body);
			for (const w of ['Do you still have the blank sheets?', "Yes, I'll keep them for my next shift", "Yes, and I'll give them back", "No, I don't have any"]) expect(blank).toContain(w);
		});

		test('back: a pickup with an address and a drop spot are saved and go to thanks', async () => {
			await setup();
			const { token, key } = await devon();
			late();
			await through(token, key);
			// A pickup with the address and a time.
			expect(stepOf(await rpost(token, key, 'place', { skip: '1' }))).toBe('back');
			expect(stepOf(await rpost(token, key, 'back', { way: 'pickup', pickup_where: '9 Elm St', pickup_when: 'after 5' }))).toBe('thanks');
			expect(await reportRow(key)).toMatchObject({ return_how: 'pickup', return_where: '9 Elm St', return_when: 'after 5' });
			// Changing it to a drop spot, with its own time.
			expect(stepOf(await rpost(token, key, 'back', { way: 'dropoff:Office front desk', dropoff_when_0: 'Monday' }))).toBe('thanks');
			expect(await reportRow(key)).toMatchObject({ return_how: 'dropoff', return_where: 'Office front desk', return_when: 'Monday' });
			expect((await rview(token, key, 'thanks')).data.step).toBe('thanks');
		});

		test('back: a refusal shows its words', async () => {
			await setup();
			const { token, key } = await devon();
			late();
			await through(token, key);
			await db.update(schema.person).set({ home_address: null, unit: null }).where(eq(schema.person.source_key, DEVON));
			const none = await rpost(token, key, 'back', { way: 'pickup' });
			expect(none.returned).toMatchObject({ status: 400, data: { error: 'We need an address to come to.' } });
			const missing = await rpost(token, key, 'back', {});
			expect(missing.returned).toMatchObject({ status: 400, data: { error: 'Choose how the sheets get back.' } });
			expect((await reportRow(key)).return_how).toBeNull();
		});

		test('blank: keep with a later booking, and give-back with a way back', async () => {
			await setup();
			const keep = await devonSecond();
			await db.insert(schema.handoff).values({ org_id: orgId, source_key: 'h3', source_row: 4, person_key: 'email:casey@example.org', date: '2025-11-20', what_happened: 'Blank sheets delivered', sheets: 10 });
			await placePerson(db, orgId, 'America/New_York', { personKey: 'email:casey@example.org', shiftKey: MARKET_NEXT, source: 'organizer', by: 'x' });
			late();
			expect(stepOf(await rpost(keep.token, keep.key, 'went', { went: 'no' }))).toBe('blank');
			expect(stepOf(await rpost(keep.token, keep.key, 'blank', { blank: 'keep' }))).toBe('thanks');
			// It keeps the sheets for the person's next booking after this shift.
			const kept = (await reportRow(keep.key)).return_where;
			expect(kept).not.toBe(keep.key);
			const [laterBooking] = await db.select().from(schema.booking).where(eq(schema.booking.source_key, kept!));
			expect(laterBooking.person_key).toBe('email:casey@example.org');
			expect(await reportRow(keep.key)).toMatchObject({ return_how: 'keep' });
			// Give back with a way back posted along with it.
			expect(stepOf(await rpost(keep.token, keep.key, 'blank', { blank: 'give-back', way: 'dropoff:Office front desk' }))).toBe('thanks');
			expect(await reportRow(keep.key)).toMatchObject({ return_how: 'dropoff', return_where: 'Office front desk' });
			// A refusal shows its words.
			const bad = await rpost(keep.token, keep.key, 'blank', { blank: 'give-back', way: 'dropoff:Nowhere' });
			expect(bad.returned).toMatchObject({ status: 400, data: { error: 'Choose where you will drop them.' } });
			const nothing = await rpost(keep.token, keep.key, 'blank', {});
			expect(nothing.returned).toMatchObject({ status: 400, data: { error: 'Choose one.' } });
		});

		test('the way back is preselected from the sheets plan', async () => {
			await setup();
			const { token, key } = await devon();
			await db.insert(schema.member).values({ org_id: orgId, email: 'dana@example.org', role: 'organizer', name: 'Dana Organizer' });
			const by = `volunteer:${DEVON}`;
			const choose = async (answer: Parameters<typeof saveSheetPlan>[4], how?: 'dropoff' | 'handover') => {
				await saveSheetPlan(db, orgId, by, [key], answer);
				if (how) await saveReturn(db, orgId, by, [key], { how, where: how === 'dropoff' ? 'Office front desk' : null });
			};
			await choose({ has: 'have', sheets: 5, deliverTo: null, wantBy: null, pickupAt: null });
			late();
			await through(token, key);
			// Sheets in hand and an address: pick them up from home.
			let way = (await rview(token, key, 'back')).data.way as { chosen: string; pickupAddress: string };
			expect(way).toMatchObject({ chosen: 'pickup', pickupAddress: HOME });
			await db.update(schema.sheet_plan).set({ return_how: 'dropoff', return_where: 'Office front desk' }).where(eq(schema.sheet_plan.booking_key, key));
			way = (await rview(token, key, 'back')).data.way as typeof way;
			expect(way.chosen).toBe('dropoff:Office front desk');
			// The sign-up "hand to the organizer" lands on a member row.
			await db.update(schema.sheet_plan).set({ return_how: 'handover', return_where: null }).where(eq(schema.sheet_plan.booking_key, key));
			const handover = await rview(token, key, 'back');
			expect((handover.data.way as typeof way).chosen).toMatch(/^member:/);
			expect(text(handover.body)).toContain("I'll hand them to Dana Organizer at the shift");
			void choose;
		});

		test('Keep them for my shift shows only with a later booking', async () => {
			await setup();
			const { token, key } = await devon();
			late();
			await through(token, key);
			expect(text((await rview(token, key, 'back')).body)).not.toContain('Keep them for my shift');
			await placePerson(db, orgId, 'America/New_York', { personKey: DEVON, shiftKey: MARKET_NEXT, source: 'organizer', by: 'x' });
			expect(text((await rview(token, key, 'back')).body)).toContain('Keep them for my shift on Thursday');
		});

		test('the thank-you page names no other volunteer', async () => {
			await setup();
			const { token, key } = await devon();
			late();
			await through(token, key);
			await db.update(schema.org).set({ petition_on: false }).where(eq(schema.org.id, orgId));
			expect(stepOf(await rpost(token, key, 'place'))).toBe('thanks');
			const { body, data } = await rview(token, key, 'thanks');
			const t = text(body);
			expect(t).toContain('Thank you, Devon.');
			expect(t).toContain('34 signatures from Test Plaza.');
			expect(t).toContain('Your signatures count toward the goal once they are checked.');
			for (const other of ['Avery', 'Blake', 'Casey']) expect(body).not.toContain(other);
			expect(JSON.stringify(data)).not.toMatch(/Avery|Blake|Casey/);
		});

		test('Go again offers the same place first when worth going back', async () => {
			await setup();
			await db.insert(schema.shift).values({ org_id: orgId, source_key: MARKET_FRI_PM, source_row: 0, place_key: 'place:example market', date: '2025-12-05', start_time: '12:00', end_time: '15:00', spots: 2 });
			const token = await personToken(db, orgId, DEVON);
			await placePerson(db, orgId, 'America/New_York', { personKey: DEVON, shiftKey: MARKET_FRI_PM, source: 'organizer', by: 'x' });
			const key = (await bookingOf(DEVON, MARKET_FRI_PM)).source_key;
			vi.setSystemTime(new Date('2025-12-05T21:00:00Z'));
			await through(token, key);
			await db.update(schema.org).set({ petition_on: false }).where(eq(schema.org.id, orgId));
			expect(stepOf(await rpost(token, key, 'place', { go_back: 'yes' }))).toBe('thanks');
			const { data, body } = await rview(token, key, 'thanks');
			const again = data.again as { key: string; words: string }[];
			expect(again.length).toBeGreaterThan(0);
			expect(again.length).toBeLessThanOrEqual(3);
			expect(again[0].key).toBe(MARKET_NEXT);
			const t = text(body);
			expect(t).toContain('Go again?');
			expect(t).toContain('Take this spot');
			expect(t).toContain('Pick your next shift');
			// With a shift already ahead the panel shows it instead.
			await placePerson(db, orgId, 'America/New_York', { personKey: DEVON, shiftKey: LIBRARY_NEXT, source: 'organizer', by: 'x' });
			const ahead = text((await rview(token, key, 'thanks')).body);
			expect(ahead).toContain('Your next shift');
			expect(ahead).toContain('See your shifts');
			expect(ahead).not.toContain('Take this spot');
		});

		test('a spot taken from Go again goes to the sheets question with Has sheets preselected when sheets were kept', async () => {
			await setup();
			const { token, key } = await devon();
			late();
			await through(token, key);
			await db.update(schema.person).set({ usual_days: 'Thu' }).where(eq(schema.person.source_key, DEVON));
			await db.update(schema.shift_report).set({ return_how: 'keep', finished_at: new Date() }).where(eq(schema.shift_report.booking_key, key));
			const { body } = await rview(token, key, 'thanks');
			expect(body).toMatch(/name="has"[^>]*value="have"|value="have"[^>]*name="has"/);
			const r = await outcome(async () => mine.actions.take((await ev(token, `/v/${token}`, { shift: MARKET_NEXT, has: 'have' })) as never));
			expect(r.thrown).toMatchObject({ status: 303 });
			const to = locationOf(r);
			expect(to.pathname).toBe(`/v/${token}/sheets`);
			expect(to.searchParams.get('has')).toBe('have');
			expect(to.searchParams.get('step')).toBe('has');
			const taken = (await bookingOf(DEVON, MARKET_NEXT)).source_key;
			const page = await view(token, [taken], 'has', '&has=have');
			expect((page.data as { has: string }).has).toBe('have');
			expect(text(page.body)).toContain('You told us you still have your sheets.');
			// Without it nothing is preselected.
			expect((await view(token, [taken], 'has')).data).toMatchObject({ has: null });
		});

		test('Skip this on the place screen is not asked again on return', async () => {
			await setup();
			const { token, key } = await devon();
			late();
			await through(token, key);
			await db.update(schema.org).set({ petition_on: false }).where(eq(schema.org.id, orgId));
			expect(stepOf(await rpost(token, key, 'place', { skip: '1' }))).toBe('thanks');
			expect((await rview(token, key)).data.step).toBe('thanks');
			expect(await reportRow(key)).toMatchObject({ busy: null, go_back: null, note: null });
		});

		test('synced: the report works and With circulator is queued', async () => {
			await setup('synced');
			const { token, key } = await devon();
			late();
			expect(stepOf(await rpost(token, key, 'went', { went: 'yes' }))).toBe('count');
			expect(stepOf(await rpost(token, key, 'count', { signatures: '34' }))).toBe('place');
			expect(await reportRow(key)).toMatchObject({ signatures: 34 });
			const writes = await db.select().from(schema.sheet_write);
			expect(writes.some((w) => w.cells['With circulator'] === '34')).toBe(true);
			expect(text((await rview(token, key, 'place')).body)).toContain(LABEL);
		});

		test('mirror: the report page is not found', async () => {
			await setup();
			const { token, key } = await devon();
			late();
			await db.update(schema.org).set({ mode: 'mirror' }).where(eq(schema.org.id, orgId));
			expect((await outcome(() => rview(token, key))).thrown?.status).toBe(404);
			const r = await rpost(token, key, 'went', { went: 'yes' });
			expect((r.thrown ?? r.returned) as never).toMatchObject({ status: 404 });
			expect(await reportRow(key)).toBeUndefined();
		});

		test("another person's booking is not found", async () => {
			await setup();
			const { token } = await devon();
			const theirs = (await bookingOf(BLAKE, MARKET_THU)).source_key;
			late();
			expect((await outcome(() => rview(token, theirs))).thrown?.status).toBe(404);
			const r = await rpost(token, theirs, 'went', { went: 'yes' });
			expect((r.thrown ?? r.returned) as never).toMatchObject({ status: 404 });
		});

		test('a locked report is read only', async () => {
			await setup();
			const { token, key } = await devon();
			late();
			expect(stepOf(await rpost(token, key, 'went', { went: 'yes' }))).toBe('count');
			await db.update(schema.booking).set({ retriever: 'Alex Sample' }).where(eq(schema.booking.source_key, key));
			const { data, body } = await rview(token, key, 'count');
			expect(data.step).toBe('locked');
			const t = text(body);
			expect(t).toContain('Picked up. Thank you.');
			expect(t).toContain(LABEL);
			expect(body).not.toContain('<form');
			const r = await rpost(token, key, 'count', { signatures: '50' });
			expect(r.returned).toMatchObject({ status: 400 });
			expect((await reportRow(key)).signatures).toBeNull();
		});
	});
});

describe("a runner's own link (G6, G11, G12, C3, C4)", () => {
	const CASEY = 'email:casey@example.org';
	const DANA = 'dana@example.org';
	let devonRun: string;
	let averyRun: string;

	const setup = async (mode: 'moved' | 'synced' | 'mirror' = 'moved') => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2025-12-02T15:00:00Z'));
		db = await testDb();
		held.db = db;
		orgId = await seededGroup(db, makeWorkbook());
		if (mode === 'moved') await moveOver(db, orgId, new Date());
		else await db.update(schema.org).set({ mode }).where(eq(schema.org.id, orgId));
		await db.update(schema.org).set({ petition_on: true, drop_spots: [{ name: 'Campaign office', taker: DANA }] }).where(eq(schema.org.id, orgId));
		const scoped = forOrg(db, orgId);
		await scoped.insert(schema.member, { email: DANA, role: 'organizer', name: 'Dana Organizer' });
		await db.update(schema.person).set({ can_run_sheets: true }).where(eq(schema.person.source_key, CASEY));
		await db.update(schema.person).set({ home_address: '9 Fixture Rd SW' }).where(eq(schema.person.source_key, DEVON));
		await scoped.insert(schema.handoff, { source_key: 'app:stock', source_row: 0, person_key: CASEY, date: '2025-12-01', what_happened: 'Blank sheets delivered', sheets: 60, runner_key: CASEY });
		await scoped.insert(schema.handoff, { source_key: 'app:carried', source_row: 0, person_key: BLAKE, date: '2025-12-01', what_happened: 'Signed sheets with runner', handed_by_or_to: 'Casey Placeholder', sheets: 10, signatures: 30, runner_key: CASEY });
		devonRun = (await scoped.insert(schema.sheet_run, { kind: 'pickup', person_key: DEVON, runner: null, date: '2025-12-02', where_text: 'after 5 pm' }))[0].id;
		averyRun = (await scoped.insert(schema.sheet_run, { kind: 'delivery', person_key: AVERY, runner: 'Casey Placeholder', runner_key: CASEY, date: '2025-12-04', sheets: 40 }))[0].id;
	};
	afterEach(() => vi.useRealTimers());

	const ev = (token: string, path: string, form?: Record<string, string | string[]>) => eventFor(db, orgId, { params: { token }, path, form, signedOut: true });
	const page = async (personKey: string) => {
		const token = await personToken(db, orgId, personKey);
		const data = await mine.load((await ev(token, `/v/${token}`)) as never);
		return { token, body: render(minePage as never, { props: { data, form: null } as never }).body };
	};
	const post = async (personKey: string, action: string, form: Record<string, string>) => {
		const token = await personToken(db, orgId, personKey);
		return outcome(async () => (mine.actions as Record<string, (e: never) => unknown>)[action]((await ev(token, `/v/${token}`, form)) as never));
	};
	const runOf = async (id: string) => (await db.select().from(schema.sheet_run).where(eq(schema.sheet_run.id, id)))[0];
	const danaId = async () => (await db.select().from(schema.member).where(eq(schema.member.email, DANA)))[0].id;
	const RUNNER = ["What you're carrying", 'Your runs', 'Sheets to move near you'];

	test('the sections come in the mockup order, runner sections before Your shifts, each with a banded heading (P5)', async () => {
		await setup();
		const { body } = await page(CASEY);
		const words = text(body);
		const at = [...RUNNER, 'Your shifts'].map((h) => words.indexOf(h));
		expect(at.every((n) => n >= 0)).toBe(true);
		expect([...at].sort((a, b) => a - b)).toEqual(at);
		expect(body.match(/class="plate band\b/g)?.length).toBe(4);
	});

	test("Your sheets (G14): the giver, the badge, I got them; They haven't come from the run's date on", async () => {
		await setup();
		let words = text((await page(AVERY)).body);
		expect(words).toContain('Your sheets for Thursday');
		expect(words).toContain('Casey');
		expect(words).toContain('40 sheets Thu Dec 4 to 100 Example St NW');
		expect(words).toContain('I got them');
		expect(words).not.toContain("They haven't come");
		// A day early: refused.
		expect((await post(AVERY, 'notcome', { run: averyRun })).returned).toMatchObject({ status: 400 });
		await db.update(schema.sheet_run).set({ date: '2025-12-02' }).where(eq(schema.sheet_run.id, averyRun));
		const { body } = await page(AVERY);
		expect(text(body)).toContain("They haven't come");
		// G21: with no report due, I got them is the one filled key.
		expect(body.match(/key-primary/g)?.length).toBe(1);
		expect(body).toMatch(/key-primary"><!---->I got them</);
		expect((await post(AVERY, 'notcome', { run: averyRun })).thrown).toMatchObject({ status: 303 });
		expect((await runOf(averyRun)).flag).toBe('not_come');
		words = text((await page(AVERY)).body);
		expect(words).toContain('Thanks, we told your organizer.');
		expect(words).toContain('They came after all');
		// The runner sees a line on the run.
		expect(text((await page(CASEY)).body)).toContain("Avery says the sheets haven't come. If you delivered them, press Done and your organizer sees both.");
		expect((await post(AVERY, 'came', { run: averyRun })).thrown).toMatchObject({ status: 303 });
		expect((await runOf(averyRun)).flag).toBeNull();
		expect((await post(AVERY, 'gotblank', { run: averyRun })).thrown).toMatchObject({ status: 303 });
		expect((await runOf(averyRun)).done_at).not.toBeNull();
		const [h] = await db.select().from(schema.handoff).where(eq(schema.handoff.source_key, (await db.select().from(schema.handoff).where(eq(schema.handoff.runner_key, CASEY))).find((x) => x.person_key === AVERY)!.source_key));
		expect(h).toMatchObject({ person_key: AVERY, what_happened: 'Blank sheets delivered', sheets: 40 });
		expect(text((await page(AVERY)).body)).not.toContain('Your sheets for');
	});

	test('Your sheets is not on a synced link, and its keys answer 404', async () => {
		await setup('synced');
		expect(text((await page(AVERY)).body)).not.toContain('Your sheets for');
		expect((await post(AVERY, 'gotblank', { run: averyRun })).thrown).toMatchObject({ status: 404 });
	});

	test('a called-off delivery shows on the runner\'s link with no keys', async () => {
		await setup();
		await db.update(schema.sheet_run).set({ flag: 'cancelled' }).where(eq(schema.sheet_run.id, averyRun));
		const words = text((await page(CASEY)).body);
		expect(words).toContain('This run is off. Keep the 40 sheets for another run.');
		expect(words).toContain('0 to do');
	});

	test('a report due leads, then I got them, then Done, then the open spots', async () => {
		expect(primaryKey({ reportDue: true, deliveryDue: true, runDue: true })).toBe('report');
		expect(primaryKey({ reportDue: false, deliveryDue: true, runDue: true })).toBe('got-them');
		expect(primaryKey({ reportDue: false, deliveryDue: false, runDue: true })).toBe('done');
		expect(primaryKey({ reportDue: false, deliveryDue: false, runDue: false })).toBe('spots');
		await setup();
		// Casey's next run is Thursday: Done on it leads, whatever its date (G21, M2).
		let body = (await page(CASEY)).body;
		expect(body.match(/key-primary/g)?.length).toBe(1);
		expect(body).toMatch(/key-primary"><!---->Done: I delivered them</);
		// The run is due today: Done leads, and only Done.
		await db.update(schema.sheet_run).set({ date: '2025-12-02' }).where(eq(schema.sheet_run.id, averyRun));
		body = (await page(CASEY)).body;
		expect(body.match(/key-primary/g)?.length).toBe(1);
		expect(body).toMatch(/key-primary"><!---->Done: I delivered them</);
		// Casey is also waiting on sheets due today: I got them leads over Done.
		await forOrg(db, orgId).insert(schema.sheet_run, { kind: 'delivery', person_key: CASEY, runner: 'Devon Testwell', runner_key: DEVON, date: '2025-12-02', sheets: 20 });
		body = (await page(CASEY)).body;
		expect(body.match(/key-primary/g)?.length).toBe(1);
		expect(body).toMatch(/key-primary"><!---->I got them</);
	});

	test("the old runner link goes to the runner's own link", async () => {
		await setup();
		const token = await runnerTokenFor(db, orgId, averyRun);
		const own = await personToken(db, orgId, CASEY);
		const r = await outcome(async () => oldRunner.load((await ev(token, `/r/${token}`)) as never));
		expect(r.thrown).toMatchObject({ status: 303, location: `/v/${own}` });
		expect('actions' in oldRunner).toBe(false);
		// A run with no runner's key keeps the link problem.
		const open = await runnerTokenFor(db, orgId, devonRun);
		expect((await outcome(async () => oldRunner.load((await ev(open, `/r/${open}`)) as never))).thrown).toMatchObject({ status: 404 });
	});

	test('an old runner link never leads to a later runner of the same run (C1)', async () => {
		await setup();
		await db.update(schema.person).set({ can_run_sheets: true }).where(eq(schema.person.source_key, BLAKE));
		expect((await post(CASEY, 'takerun', { run: devonRun })).thrown).toMatchObject({ status: 303 });
		const old = await runnerTokenFor(db, orgId, devonRun);
		const personTokens = async (key: string) => (await db.select().from(schema.token).where(eq(schema.token.person_key, key))).filter((x) => x.kind === 'person').length;
		// Casey's link goes to Casey's own link while Casey has the run.
		expect((await outcome(async () => oldRunner.load((await ev(old, `/r/${old}`)) as never))).thrown).toMatchObject({
			status: 303,
			location: `/v/${await personToken(db, orgId, CASEY)}`
		});
		// Casey gives it back and Blake takes it: the old link is turned off, and goes nowhere near Blake.
		expect((await post(CASEY, 'cantdo', { run: devonRun })).thrown).toMatchObject({ status: 303 });
		expect((await post(BLAKE, 'takerun', { run: devonRun })).thrown).toMatchObject({ status: 303 });
		const blakeTokens = await personTokens(BLAKE);
		const r = await outcome(async () => oldRunner.load((await ev(old, `/r/${old}`)) as never));
		expect(r.thrown).toBeUndefined();
		expect(r.returned).toMatchObject({ off: true });
		expect(await personTokens(BLAKE)).toBe(blakeTokens);
		// A link issued to nobody in particular (made before C1) never redirects.
		const [legacy] = await forOrg(db, orgId).insert(schema.token, { token: 'L'.repeat(43), kind: 'runner', run_id: devonRun, created_at: new Date() });
		expect((await outcome(async () => oldRunner.load((await ev(legacy.token, `/r/${legacy.token}`)) as never))).thrown).toMatchObject({ status: 404 });
	});

	test('New link also stops the runner links, and an old runner link never makes an own link (red team)', async () => {
		await setup();
		const old = await runnerTokenFor(db, orgId, averyRun);
		await personToken(db, orgId, CASEY);
		await replacePersonToken(db, orgId, CASEY);
		const ownLinks = async () => (await db.select().from(schema.token).where(eq(schema.token.person_key, CASEY))).filter((x) => x.kind === 'person' && !x.revoked_at).length;
		const before = await ownLinks();
		const r = await outcome(async () => oldRunner.load((await ev(old, `/r/${old}`)) as never));
		expect(r.thrown?.status === 303).toBe(false);
		expect(await ownLinks()).toBe(before);
		// A fresh runner link with no live own link goes nowhere either: it never mints one.
		const fresh = await runnerTokenFor(db, orgId, averyRun);
		await db.update(schema.token).set({ revoked_at: new Date() }).where(and(eq(schema.token.person_key, CASEY), eq(schema.token.kind, 'person')));
		const r2 = await outcome(async () => oldRunner.load((await ev(fresh, `/r/${fresh}`)) as never));
		expect(r2.thrown?.status === 303).toBe(false);
		expect(await ownLinks()).toBe(0);
		// A finished run's link stops.
		await personToken(db, orgId, CASEY);
		const live = await runnerTokenFor(db, orgId, averyRun);
		await db.update(schema.sheet_run).set({ done_at: new Date() }).where(eq(schema.sheet_run.id, averyRun));
		const r3 = await outcome(async () => oldRunner.load((await ev(live, `/r/${live}`)) as never));
		expect(r3.thrown?.status === 303).toBe(false);
	});

	test("What you're carrying shows blank and signed sheets, the signed with the keeper line", async () => {
		await setup();
		const { body } = await page(CASEY);
		const words = text(body);
		expect(words).toContain('60 blank sheets on the record');
		expect(words).toContain('10 signed sheets from Blake, picked up Mon');
		// P10: a large number with a paper icon, not a small tag; signed sheets on a graphite edge.
		const carry = body.slice(body.indexOf("What you're carrying"), body.indexOf('Your runs'));
		expect(carry).toMatch(/<span class="need( svelte-[a-z0-9]+)?">\s*<span class="paper-icon[^"]*" aria-hidden="true"><\/span>\s*<b[^>]*>60<\/b>/);
		expect(carry).toMatch(/<span class="need signed[^"]*">\s*<span class="paper-icon[^"]*" aria-hidden="true"><\/span>\s*<b[^>]*>10<\/b>/);
		expect(carry).not.toMatch(/class="badge[ "]/);
		expect(words).toContain('Bring the 10 signed sheets to Dana, the Petition Keeper, by Thu Dec 11. Dana is at the campaign office. They count as back when Dana says they arrived.');
	});

	test('each run shows the stock before it, and its keys', async () => {
		await setup();
		const words = text((await page(CASEY)).body);
		expect(words).toContain('Drop 40 sheets with Avery');
		expect(words).toContain('100 Example St NW');
		expect(words).toContain('Needs 40. You have 60.');
		for (const key of ["Got it, I'll go", 'Done', "I can't do it"]) expect(words).toContain(key);
	});

	test('the open list shows the street and part of town, never a name or a house number', async () => {
		await setup();
		const words = text((await page(CASEY)).body);
		const near = words.slice(words.indexOf('Sheets to move near you'));
		expect(near).toContain('Pick up signed sheets, Fixture Rd SW');
		expect(near).toContain("I'll take it");
		expect(near).not.toContain('Devon');
		expect(near).not.toContain('9 Fixture');
		// The four-part map names the runner's part.
		expect(near).toContain('You are in Northeast');
	});

	test("I'll take it sets the runner once; a second taker is told someone took it first", async () => {
		await setup();
		const first = await post(CASEY, 'takerun', { run: devonRun });
		expect(first.thrown).toMatchObject({ status: 303 });
		expect(await runOf(devonRun)).toMatchObject({ runner: 'Casey Placeholder', runner_key: CASEY });
		await db.update(schema.person).set({ can_run_sheets: true }).where(eq(schema.person.source_key, AVERY));
		const second = await post(AVERY, 'takerun', { run: devonRun });
		expect(second.returned).toMatchObject({ status: 400, data: { error: 'Someone took that one first.' } });
		// Once taken, Casey's runs show the name and the full address.
		const words = text((await page(CASEY)).body);
		expect(words).toContain('Pick up signed sheets from Devon');
		expect(words).toContain('9 Fixture Rd SW');
	});

	test('a person not marked Can deliver and pick up sees no runner sections and cannot take a run', async () => {
		await setup();
		const words = text((await page(BLAKE)).body);
		for (const h of RUNNER) expect(words).not.toContain(h);
		expect((await post(BLAKE, 'takerun', { run: devonRun })).thrown).toMatchObject({ status: 403 });
		expect((await runOf(devonRun)).runner).toBeNull();
	});

	test('Recommend someone else: a pop-up with the runners, and a recommendation asks nobody (G18)', async () => {
		await setup();
		await db.update(schema.person).set({ can_run_sheets: true }).where(eq(schema.person.source_key, AVERY));
		const { body } = await page(CASEY);
		const words = text(body);
		const near = words.slice(words.indexOf('Sheets to move near you'));
		expect(near).toContain('Recommend someone else');
		expect(near).toContain('Someone else');
		expect(near).toContain('Send to your organizer');
		// A pop-up (7e9db8ca): the key is a plain link that opens its dialog; closed until asked for.
		expect(body).not.toContain('<details class="recommend');
		expect(body).toMatch(new RegExp(`<a class="key key-row" href="\\?recommend=${devonRun}#recommend-${devonRun}"[^>]*>Recommend someone else</a>`));
		expect(body).toMatch(new RegExp(`<dialog class="pop[^"]*" id="recommend-${devonRun}" aria-labelledby="recommend-${devonRun}-title">`));
		expect(body).toMatch(/name="who" value="email:avery@example\.org"/);
		// Each runner with their part of town against the run and their runs this week.
		const pop = text(body.slice(body.indexOf(`id="recommend-${devonRun}"`)));
		expect(pop).toContain('Who would you recommend?');
		expect(pop).toMatch(/Avery Example NW · (same part of town|next part over|across town) Runs sheets · no runs this week/);
		expect(pop).toContain('Someone else Write in who');
		// Its address opens it, with no script.
		const token = await personToken(db, orgId, CASEY);
		const opened = await mine.load((await ev(token, `/v/${token}?recommend=${devonRun}`)) as never);
		const shown = render(minePage as never, { props: { data: opened, form: { error: 'Choose a runner, or write someone in.' } } as never }).body;
		expect(shown).toMatch(new RegExp(`<dialog class="pop[^"]*" id="recommend-${devonRun}" aria-labelledby="recommend-${devonRun}-title" open`));
		expect(text(shown.slice(shown.indexOf(`id="recommend-${devonRun}"`)))).toContain('Choose a runner, or write someone in.');
		expect(shown).toContain(`action="?recommend=${devonRun}&amp;/recommend"`);
		// Casey is not listed to Casey.
		expect(body).not.toMatch(/name="who" value="email:casey@example\.org"/);
		const sent = await post(CASEY, 'recommend', { run: devonRun, who: AVERY, note: 'Lives nearby' });
		expect(sent.thrown).toMatchObject({ status: 303 });
		expect((await runOf(devonRun)).runner).toBeNull();
		const [row] = await db.select().from(schema.run_suggestion);
		expect(row).toMatchObject({ run_id: devonRun, by: CASEY, person_key: AVERY, note: 'Lives nearby', closed_at: null });
		expect(await db.select().from(schema.message_sent)).toEqual([]);
		// Nothing chosen: refused.
		expect((await post(CASEY, 'recommend', { run: devonRun })).returned).toMatchObject({ status: 400 });
		// Not a runner: 403.
		expect((await post(BLAKE, 'recommend', { run: devonRun, who: AVERY })).thrown).toMatchObject({ status: 403 });
	});

	test('a recommendation sent from the own link is an item on Updates, and its keys work (G18)', async () => {
		await setup();
		await db.update(schema.person).set({ can_run_sheets: true }).where(eq(schema.person.source_key, AVERY));
		expect((await post(CASEY, 'recommend', { run: devonRun, who: AVERY, note: 'Lives on Mock Ave.' })).thrown).toMatchObject({ status: 303 });
		const load = async () => (await updates.load((await eventFor(db, orgId, { memberId: await danaId(), path: '/updates' })) as never)) as unknown as { groups: { rows: { id: string; words: string; actions: { label: string; post?: string; fields?: Record<string, string> }[] }[] }[] };
		const item = () => load().then((d) => d.groups.flatMap((g) => g.rows).find((r) => r.id.startsWith('run-suggested:')));
		const it = await item();
		expect(it).toBeDefined();
		expect(it!.words).toBe('Casey recommends Avery Example for Devon\'s pickup, today after 5 pm. "Lives on Mock Ave."');
		expect(it!.actions.map((a) => a.label)).toEqual(['Make Avery the runner', 'Call Avery', 'Not now']);
		// Make Avery the runner, posted as the Updates row posts it.
		const make = it!.actions[0];
		expect(make.post).toBe('/updates?/suggestion');
		const e = await eventFor(db, orgId, { memberId: await danaId(), path: '/updates', form: { ...make.fields!, back: '/updates' } });
		const done = await outcome(() => updates.actions.suggestion(e as never));
		expect(done.thrown).toMatchObject({ status: 303 });
		expect(await runOf(devonRun)).toMatchObject({ runner_key: AVERY });
		expect(await item()).toBeUndefined();
	});

	test('Not now on Updates closes a recommendation and leaves the run open (G18)', async () => {
		await setup();
		await db.update(schema.person).set({ can_run_sheets: true }).where(eq(schema.person.source_key, AVERY));
		await post(CASEY, 'recommend', { run: devonRun, who: AVERY });
		const rows = async () => ((await updates.load((await eventFor(db, orgId, { memberId: await danaId(), path: '/updates' })) as never)) as unknown as { groups: { rows: { id: string; actions: { label: string; fields?: Record<string, string> }[] }[] }[] }).groups.flatMap((g) => g.rows).filter((r) => r.id.startsWith('run-suggested:'));
		const [it] = await rows();
		const notNow = it.actions.find((a) => a.label === 'Not now')!;
		const e = await eventFor(db, orgId, { memberId: await danaId(), path: '/updates', form: notNow.fields! });
		expect((await outcome(() => updates.actions.suggestion(e as never))).thrown).toMatchObject({ status: 303 });
		expect(await rows()).toEqual([]);
		expect((await runOf(devonRun)).runner).toBeNull();
	});

	test("Got it, I'll go sets runner_knows", async () => {
		await setup();
		expect((await post(CASEY, 'going', { run: averyRun })).thrown).toMatchObject({ status: 303 });
		expect((await runOf(averyRun)).runner_knows).toBe(true);
		expect(text((await page(CASEY)).body)).toContain('You said you will go.');
	});

	test("I can't do it puts the run back on the open list", async () => {
		await setup();
		expect((await post(CASEY, 'cantdo', { run: averyRun })).thrown).toMatchObject({ status: 303 });
		expect(await runOf(averyRun)).toMatchObject({ runner: null, runner_key: null });
	});

	test('Done on a delivery logs it, and the sheets come off the stock', async () => {
		await setup();
		expect((await post(CASEY, 'rundone', { run: averyRun, sheets: '40' })).thrown).toMatchObject({ status: 303 });
		expect((await runOf(averyRun)).done_at).not.toBeNull();
		expect(text((await page(CASEY)).body)).toContain('20 blank sheets');
		// Pressed again: refused, and said so, not "marked done".
		const again = await post(CASEY, 'rundone', { run: averyRun, sheets: '40' });
		expect(again.returned).toMatchObject({ status: 400, data: { error: 'That run is not yours any more, or it is already done. Nothing was saved.' } });
	});

	test('Done on a run given to someone else is refused and saves nothing', async () => {
		await setup();
		await db.update(schema.sheet_run).set({ runner: 'Devon Testwell', runner_key: DEVON }).where(eq(schema.sheet_run.id, averyRun));
		const r = await post(CASEY, 'rundone', { run: averyRun, sheets: '40' });
		expect(r.returned).toMatchObject({ status: 400, data: { error: 'That run is not yours any more, or it is already done. Nothing was saved.' } });
		expect((await runOf(averyRun)).done_at).toBeNull();
	});

	test('a short run names the Petition Keeper with no signed sheets carried', async () => {
		await setup();
		await db.delete(schema.handoff).where(eq(schema.handoff.source_key, 'app:carried'));
		await db.update(schema.handoff).set({ sheets: 30 }).where(eq(schema.handoff.source_key, 'app:stock'));
		const words = text((await page(CASEY)).body);
		expect(words).toContain('Needs 40. You have 30. Get 10 more from Dana first.');
	});

	test('a stock never logged shows no count, never a negative one', async () => {
		await setup();
		// No stock logged; Casey delivers 40 to Avery, so the ledger reads below zero.
		await db.delete(schema.handoff).where(eq(schema.handoff.source_key, 'app:stock'));
		await forOrg(db, orgId).insert(schema.sheet_run, { kind: 'delivery', person_key: DEVON, runner: 'Casey Placeholder', runner_key: CASEY, date: '2025-12-05', sheets: 25 });
		expect((await post(CASEY, 'rundone', { run: averyRun, sheets: '40' })).thrown).toMatchObject({ status: 303 });
		const after = text((await page(CASEY)).body);
		expect(after).toContain('Blank sheets: not counted yet');
		expect(after).toContain('Needs 25.');
		expect(after).not.toContain('You have');
		expect(after).not.toMatch(/-\d+/);
		expect(after).not.toContain('Use sheets from my stock');
	});

	test("a runner's own shift takes sheets from stock", async () => {
		await setup();
		const booking = (await db.select().from(schema.booking).where(eq(schema.booking.person_key, CASEY))).find((b) => b.state !== 'cancelled')!;
		expect(text((await page(CASEY)).body)).toContain('Use sheets from my stock');
		expect((await post(CASEY, 'fromstock', { booking: booking.source_key, sheets: '15' })).thrown).toMatchObject({ status: 303 });
		expect(text((await page(CASEY)).body)).toContain('45 blank sheets');
	});

	test('M13: run rows say Today and Tomorrow where true; B10: the separator keeps its spaces', async () => {
		await setup();
		await db.update(schema.sheet_run).set({ date: '2025-12-03' }).where(eq(schema.sheet_run.id, averyRun));
		const words = text((await page(CASEY)).body);
		const runs = words.slice(words.indexOf('Your runs'), words.indexOf('Sheets to move near you'));
		// W15: the day leads the row, then what to do; the place on the line under it.
		expect(runs).toContain('Tomorrow, Wed Dec 3 · Drop 40 sheets with Avery 100 Example St NW, 2B · Open in maps');
		// Open in maps is a Google Maps search for the run's address (Dom, 2026-12-06).
		expect((await page(CASEY)).body).toContain('href="https://www.google.com/maps/search/?api=1&amp;query=100%20Example%20St%20NW%2C%202B"');
		const near = words.slice(words.indexOf('Sheets to move near you'));
		expect(near).toContain('Today, Tue Dec 2 · Pick up signed sheets, Fixture Rd SW');
		expect(words).not.toMatch(/\S· /);
	});

	test('M14: Sheets to move show the part of town against the runner, the shift, and a stock warning', async () => {
		await setup();
		const scoped = forOrg(db, orgId);
		await scoped.insert(schema.shift, { source_key: 's-blake', source_row: 900, date: '2025-12-06', start_time: '10:00', end_time: '12:00', spots: 4 });
		await scoped.insert(schema.booking, { source_key: 'b-blake', source_row: 900, person_key: BLAKE, shift_key: 's-blake', state: 'booked' });
		await db.update(schema.person).set({ home_quadrant: 'NE', home_address: '5 Mock Ave NE' }).where(eq(schema.person.source_key, BLAKE));
		await scoped.insert(schema.sheet_run, { kind: 'delivery', person_key: BLAKE, runner: null, date: '2025-12-05', sheets: 25 });
		const words = text((await page(CASEY)).body);
		const near = words.slice(words.indexOf('Sheets to move near you'));
		expect(near).toContain('Fri Dec 5 · Drop off blank sheets, Mock Ave NE · near you');
		expect(near).toContain('For a shift Sat Dec 6 · 25 sheets');
		// 60 on the record, 40 promised to Avery: 20 left for 25 asked.
		expect(near).toContain("Needs 25. After Avery's drop you have 20. Get 5 more from Dana first.");
		expect(near).toMatch(/Pick up signed sheets, Fixture Rd SW · (next part over|across town)/);
	});

	test('M15: Recommend someone else preselects the nearest runner, and Send is filled only while it is open', async () => {
		await setup();
		await db.update(schema.person).set({ can_run_sheets: true }).where(eq(schema.person.source_key, AVERY));
		const closed = (await page(CASEY)).body;
		// The first runner listed is the one chosen.
		expect(closed.match(/<input[^>]*name="who"[^>]*>/)?.[0]).toMatch(/value="email:avery@example\.org" required="" checked=""/);
		expect(closed.match(/key-primary/g)?.length).toBe(1);
		expect(closed).toMatch(/key-primary"><!---->Done: I delivered them</);
		const token = await personToken(db, orgId, CASEY);
		const data = await mine.load((await ev(token, `/v/${token}?recommend=${devonRun}`)) as never);
		const open = render(minePage as never, { props: { data, form: null } as never }).body;
		expect(open.match(/key-primary/g)?.length).toBe(1);
		expect(open).toMatch(/key-primary"><!---->Send to your organizer</);
		// B14: the write-in fields take the app's text input styling.
		expect(open).toMatch(new RegExp(`id="recommend-${devonRun}-name" name="name" type="text"`));
		expect(open).toMatch(new RegExp(`id="recommend-${devonRun}-note" name="note" type="text"`));
	});

	test('M16: Your sheets sits above Your shifts, banded, with the giver line and the sheet badge', async () => {
		await setup();
		const { body } = await page(AVERY);
		const words = text(body);
		expect(words.indexOf('Your sheets for Thursday')).toBeGreaterThan(-1);
		expect(words.indexOf('Your sheets for Thursday')).toBeLessThan(words.indexOf('Your shifts'));
		expect(body).toMatch(/class="plate band[^"]*"><h2[^>]*>Your sheets for Thursday<\/h2>/);
		expect(words).toContain('Casey brings them');
		expect(body).toMatch(/<span class="need[^"]*">\s*<span class="paper-icon[^"]*" aria-hidden="true"><\/span>\s*<b[^>]*>40<\/b>/);
	});

	test("M17: after They haven't come, one thank-you with the giver and the day, and the page returns to that row", async () => {
		await setup();
		await db.update(schema.sheet_run).set({ date: '2025-12-02' }).where(eq(schema.sheet_run.id, averyRun));
		const sent = await post(AVERY, 'notcome', { run: averyRun });
		const token = await personToken(db, orgId, AVERY);
		expect(sent.thrown).toMatchObject({ status: 303, location: `/v/${token}#sheets-${averyRun}` });
		const words = text((await page(AVERY)).body);
		const thanks = 'Thanks, we told your organizer. Casey was due Tue Dec 2. Someone will be in touch before your shift.';
		expect(words).toContain(thanks);
		expect(words.split('Thanks, we told your organizer').length).toBe(2);
	});

	test('B15: the shift card stops saying Needs a drop-off once a runner is named, and reads in hand after I got them', async () => {
		await setup();
		const [b] = (await db.select().from(schema.booking).where(eq(schema.booking.person_key, AVERY))).filter((x) => schema.HOLDS_SPOT.includes(x.state));
		const { saveSheetPlan } = await import('../../src/lib/server/app/sheetPlan');
		expect((await saveSheetPlan(db, orgId, `volunteer:${AVERY}`, [b.source_key], { has: 'dropoff', sheets: 40, deliverTo: '100 Example St NW', wantBy: null, pickupAt: null })).ok).toBe(true);
		// The plan made its own open run; Casey's run is the one with a runner.
		await db.delete(schema.sheet_run).where(and(eq(schema.sheet_run.person_key, AVERY), isNull(schema.sheet_run.runner)));
		let words = text((await page(AVERY)).body);
		const card = () => words.slice(words.indexOf('Your shifts'));
		expect(card()).not.toContain('Needs a drop-off');
		expect(card()).toContain('Sheets: Casey brings 40, Thu Dec 4');
		await db.update(schema.sheet_run).set({ date: '2025-12-02' }).where(eq(schema.sheet_run.id, averyRun));
		expect((await post(AVERY, 'gotblank', { run: averyRun })).thrown).toMatchObject({ status: 303 });
		words = text((await page(AVERY)).body);
		expect(card()).toContain('Sheets: 40 in hand');
	});

	test('the Updates item for sheets that have not come names the shift', async () => {
		await setup();
		await db.update(schema.sheet_run).set({ date: '2025-12-02' }).where(eq(schema.sheet_run.id, averyRun));
		await post(AVERY, 'notcome', { run: averyRun });
		const { runNeeds } = await import('../../src/lib/server/app/runner');
		const items = await runNeeds(db, await org(), new Date());
		const item = items.find((i) => i.id === `run-not-come:${averyRun}`)!;
		expect(item.words).toMatch(/^Avery's 40 sheets haven't come\. Casey was due Tue Dec 2\. Avery's shift is \w{3} \w{3} \d+\.$/);
	});

	test('Done asks a sheet count only: a delivery keeps the plan count behind a link, a pickup asks the signed sheets (Dom, 2026-12-06)', async () => {
		await setup();
		expect((await post(CASEY, 'takerun', { run: devonRun })).thrown).toMatchObject({ status: 303 });
		const body = (await page(CASEY)).body;
		// The delivery: the planned 40 goes in unless Casey opens the link.
		expect(body).toMatch(/<details class="other[^"]*"><summary[^>]*>Dropped a different number\?<\/summary>/);
		expect(body).toContain(`id="sheets-${averyRun}"`);
		expect(body).toMatch(new RegExp(`id="sheets-${averyRun}"[^>]*value="40"`));
		// The pickup: the signed sheets only, no signature guess.
		expect(text(body)).toContain('How many signed sheets did you get?');
		expect(text(body)).not.toContain('signatures are on them');
		// A signature count sent anyway is not stored.
		expect((await post(CASEY, 'rundone', { run: devonRun, sheets: '5', signatures: '30' })).thrown).toMatchObject({ status: 303 });
		const [r] = await db.select().from(schema.sheet_run).where(eq(schema.sheet_run.id, devonRun));
		expect(r).toMatchObject({ taken: 5, signatures: null });
	});

	test('B3: Done on a pickup and the carrying note name the same Petition Keeper; M16: They haven\'t come is a text link', async () => {
		await setup();
		expect((await post(CASEY, 'takerun', { run: devonRun })).thrown).toMatchObject({ status: 303 });
		let words = text((await page(CASEY)).body);
		expect(words).toContain('Done: I have them');
		const done = await post(CASEY, 'rundone', { run: devonRun, sheets: '5', signatures: '' });
		expect(decodeURIComponent((done.thrown as { location: string }).location)).toContain('Thank you. Bring the signed sheets to Dana, the Petition Keeper.');
		words = text((await page(CASEY)).body);
		expect(words).toContain('Bring the 5 signed sheets to Dana, the Petition Keeper');
		expect(words).not.toContain('your organizer by');
		// With no keeper on file, both say the Petition Keeper.
		await db.update(schema.org).set({ drop_spots: [] }).where(eq(schema.org.id, orgId));
		words = text((await page(CASEY)).body);
		expect(words).toContain('Bring the 5 signed sheets to the Petition Keeper by');
		await db.update(schema.sheet_run).set({ date: '2025-12-02' }).where(eq(schema.sheet_run.id, averyRun));
		const body = (await page(AVERY)).body;
		expect(body).toMatch(/<button class="textlink[^"]*">They haven't come<\/button>/);
		expect(body.match(/key-primary/g)?.length).toBe(1);
	});

	test('synced and mirror own links show no runner sections', async () => {
		await setup('synced');
		const words = text((await page(CASEY)).body);
		for (const h of RUNNER) expect(words).not.toContain(h);
		expect((await post(CASEY, 'takerun', { run: devonRun })).thrown).toMatchObject({ status: 404 });
		// Mirror: the own link is not found at all, and no action reaches a run.
		await setup('mirror');
		expect((await outcome(() => page(CASEY))).thrown).toMatchObject({ status: 404 });
		expect((await post(CASEY, 'takerun', { run: devonRun })).thrown).toMatchObject({ status: 404 });
		expect((await runOf(devonRun)).runner).toBeNull();
	});
});
