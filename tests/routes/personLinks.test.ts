import { and, eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { makeWorkbook, withExtraColumn, withSetupForms } from '../fixtures/workbook';
import { render } from 'svelte/server';
import { eventFor, outcome } from '../helpers/event';
import { moveOver } from '../../src/lib/server/app/settings';
import { personToken, replacePersonToken } from '../../src/lib/server/app/tokens';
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
		// IDs on Shifts, one open row for Friday's Test Plaza, and the Setup form on file.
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

	test('a booking with no plan says Tell us about sheets', async () => {
		await setup();
		const { token } = await devon();
		const data = await mine.load((await ev(token, `/v/${token}`)) as never);
		expect(text(render(minePage as never, { props: { data, form: null } as never }).body)).toContain('Tell us about sheets');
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
});
