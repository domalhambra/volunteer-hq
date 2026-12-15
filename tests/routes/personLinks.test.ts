import { and, eq, isNull } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { makeWorkbook, withExtraColumn, withSetupForms } from '../fixtures/workbook';
import { render } from 'svelte/server';
import { controls, elements } from '../helpers/html';
import { eventFor, outcome } from '../helpers/event';
import { moveOver } from '../../src/lib/server/app/settings';
import { personToken, replacePersonToken, runnerTokenFor } from '../../src/lib/server/app/tokens';
import * as oldRunner from '../../src/routes/(public)/r/[token]/+page.server';
import { primaryKey } from '../../src/lib/server/app/runner';
import { load as problemsLoad } from '../../src/routes/home/problems/+page.server';
import { asTyped, sheetsHolding, shown } from '../helpers/fakeSheets';
import { syncedCompute as compute, syncedWorkbook as synced } from '../helpers/syncedWorkbook';
import { runRead } from '../../src/lib/server/mirror/run';
import { token as googleToken } from '../mirror/google';
import { clockCell, dateCell } from '../../src/lib/server/sync/shiftCells';
import { JUST_TAKEN, placePerson } from '../../src/lib/server/app/book';

const held = vi.hoisted(() => ({
	db: null as unknown,
	writer: null as null | { checkRow?: unknown; writeRow?: unknown; appendRow?: unknown }
}));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));
vi.mock('../../src/lib/server/sync/sheets', async (importOriginal) => {
	const actual = await importOriginal<typeof import('../../src/lib/server/sync/sheets')>();
	return {
		...actual,
		checkRow: (...args: Parameters<typeof actual.checkRow>) =>
			args[4]?.fetch ? actual.checkRow(...args) : held.writer?.checkRow ? (held.writer.checkRow as typeof actual.checkRow)(...args) : actual.checkRow(...args),
		writeRow: (...args: Parameters<typeof actual.writeRow>) =>
			args[4]?.fetch ? actual.writeRow(...args) : held.writer?.writeRow ? (held.writer.writeRow as typeof actual.writeRow)(...args) : actual.writeRow(...args),
		appendRow: (...args: Parameters<typeof actual.appendRow>) =>
			args[4]?.fetch ? actual.appendRow(...args) : held.writer?.appendRow ? (held.writer.appendRow as typeof actual.appendRow)(...args) : actual.appendRow(...args)
	};
});
import { actions as personActions, load as personLoad } from '../../src/routes/(app)/people/[key]/+page.server';
import { load as linkMessageLoad } from '../../src/routes/(app)/messages/link/+page.server';
import * as mine from '../../src/routes/(public)/v/[token]/+page.server';
import * as free from '../../src/routes/(public)/free/[slug]/+server';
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
afterEach(() => {
	held.writer = null;
	vi.restoreAllMocks();
});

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
	/** Book (4.3): the picks posted from Check and book. */
	const book = async (token: string, form: Record<string, string | string[]>) => outcome(async () => mine.actions.book((await ev(token, `/v/${token}`, form)) as never));
	const enc = (v: string) => new URLSearchParams({ v }).toString().slice(2);
	const bookingOf = async (personKey: string, shiftKey: string) =>
		(await db.select().from(schema.booking).where(and(eq(schema.booking.person_key, personKey), eq(schema.booking.shift_key, shiftKey))))[0];
	const doneOf = (r: { thrown?: unknown }) => decodeURIComponent(new URL((r.thrown as { location: string }).location, 'http://x').searchParams.get('done') ?? '');
	const where = (r: { thrown?: unknown }) => new URL((r.thrown as { location: string }).location, 'http://x').searchParams;

	test('the shift says how full it is and names nobody else', async () => {
		const token = await personToken(db, orgId, BLAKE);
		const body = await page(token);
		expect(text(body)).toContain('2 of 2 volunteers booked here');
		for (const other of ['Casey', 'Avery', "You'll be with"]) expect(body).not.toContain(other);
		const data = (await mine.load((await ev(token, `/v/${token}`)) as never)) as { mine: { shift: object }[] };
		for (const m of data.mine) expect(m.shift).toMatchObject({ filled: expect.any(Number), spots: expect.any(Number) });
		expect(JSON.stringify(data.mine)).not.toContain('partners');
	});

	test('the first one here sees the spot count instead of a special message', async () => {
		const token = await personToken(db, orgId, DEVON);
		await placePerson(db, orgId, 'America/New_York', { personKey: DEVON, shiftKey: PLAZA_FRI, source: 'organizer', by: 'x' });
		const t = text(await page(token));
		expect(t).toContain('1 of 3 volunteers booked here.');
		expect(t).not.toContain("You're the first one here");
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

	test('a pick that filled up is named and extra picks are ignored (one shift per booking)', async () => {
		const token = await personToken(db, orgId, DEVON);
		await placePerson(db, orgId, 'America/New_York', { personKey: BLAKE, shiftKey: LIBRARY_NEXT, source: 'organizer', by: 'x' });
		const r = await book(token, { pick: [LIBRARY_NEXT, MARKET_NEXT] });
		expect(doneOf(r)).toBe('Thursday, Dec 11th at Sample Library filled up before you booked.');
		expect(await bookingOf(DEVON, LIBRARY_NEXT)).toBeUndefined();
		expect(await bookingOf(DEVON, MARKET_NEXT)).toBeUndefined();
	});

	test('a full pick is named; any other closed pick gets the neutral sentence', async () => {
		await addShift('shift:past', 'place:example market', '2025-12-01', '09:00', '12:00', 2);
		const token = await personToken(db, orgId, DEVON);
		await placePerson(db, orgId, 'America/New_York', { personKey: BLAKE, shiftKey: LIBRARY_NEXT, source: 'organizer', by: 'x' });
		const full = await book(token, { pick: [LIBRARY_NEXT] });
		expect(doneOf(full)).toBe('Thursday, Dec 11th at Sample Library filled up before you booked.');
		const past = await book(token, { pick: ['shift:past'] });
		expect(doneOf(past)).toBe('1 of those spots was not open any more.');
	});

	test('Book with nothing picked goes back to the calendar', async () => {
		const token = await personToken(db, orgId, DEVON);
		const r = await book(token, {});
		expect((r.thrown as { location: string }).location).toBe(`/v/${token}`);
	});

	test('none open books nothing and says so', async () => {
		const token = await personToken(db, orgId, DEVON);
		const r = await book(token, { pick: [MARKET_THU] });
		expect(doneOf(r)).toBe('Thursday, Dec 4th at Example Market filled up before you booked.');
		expect(await bookingOf(DEVON, MARKET_THU)).toBeUndefined();
	});

	test('a shift at the same time as a held one says so, with no Pick key', async () => {
		await addShift(MARKET_FRI_PM, 'place:example market', '2025-12-05', '12:00', '15:00', 2);
		const token = await personToken(db, orgId, DEVON);
		await placePerson(db, orgId, 'America/New_York', { personKey: DEVON, shiftKey: PLAZA_FRI, source: 'organizer', by: 'x' });
		const data = (await mine.load((await ev(token, `/v/${token}?day=2025-12-05`)) as never)) as { rows: { key: string; kind: string }[] };
		expect(data.rows.find((r) => r.key === MARKET_FRI_PM)?.kind).toBe('clash');
		const body = await page(token, '?day=2025-12-05');
		expect(text(body)).toContain('You have a shift at this time.');
		expect(body).not.toContain(`pick=${enc(MARKET_FRI_PM)}`);
	});

	test('a shift at the same time as an already-booked shift is skipped', async () => {
		await addShift(MARKET_FRI_PM, 'place:example market', '2025-12-05', '12:00', '15:00', 2);
		await addShift(LIBRARY_FRI_PM, 'place:sample library', '2025-12-05', '13:00', '16:00', 2);
		const token = await personToken(db, orgId, DEVON);
		await book(token, { pick: [MARKET_FRI_PM] });
		const r = await book(token, { pick: [LIBRARY_FRI_PM] });
		expect(doneOf(r)).toBe('Sample Library, 1 to 4 pm was skipped: it is at the same time as Example Market.');
		expect((await bookingOf(DEVON, MARKET_FRI_PM)).state).toBe('booked');
		expect(await bookingOf(DEVON, LIBRARY_FRI_PM)).toBeUndefined();
	});

	test('swap releases the old spot only when a new one is booked', async () => {
		const token = await personToken(db, orgId, DEVON);
		await placePerson(db, orgId, 'America/New_York', { personKey: DEVON, shiftKey: PLAZA_FRI, source: 'organizer', by: 'x' });
		const old = (await bookingOf(DEVON, PLAZA_FRI)).source_key;
		// Nothing open in the post: the old booking stays.
		await book(token, { pick: [MARKET_THU], swap: old });
		expect((await bookingOf(DEVON, PLAZA_FRI)).state).toBe('booked');
		// Someone else's booking is no swap.
		const other = (await bookingOf('email:avery@example.org', MARKET_THU)).source_key;
		await book(token, { pick: [MARKET_NEXT], swap: other });
		expect((await bookingOf('email:avery@example.org', MARKET_THU)).state).toBe('confirmed');
		// A new spot booked: the old one is cancelled for the reason swapped, and the Booked screen says where from.
		const r = await book(token, { pick: [LIBRARY_NEXT], swap: old });
		expect(r.thrown).toMatchObject({ status: 303 });
		expect(where(r).get('moved')).toBe('We moved you from Friday, Dec 5th, Test Plaza. That shift is open for someone else now.');
		const gone = await bookingOf(DEVON, PLAZA_FRI);
		expect(gone).toMatchObject({ state: 'cancelled', cancel_reason: 'swapped' });
		expect((await bookingOf(DEVON, LIBRARY_NEXT)).state).toBe('booked');
	});

	test('a new spot may overlap the spot being swapped out', async () => {
		await addShift(MARKET_FRI_PM, 'place:example market', '2025-12-05', '12:00', '15:00', 2);
		const token = await personToken(db, orgId, DEVON);
		await placePerson(db, orgId, 'America/New_York', { personKey: DEVON, shiftKey: PLAZA_FRI, source: 'organizer', by: 'x' });
		const old = (await bookingOf(DEVON, PLAZA_FRI)).source_key;
		const r = await book(token, { pick: [MARKET_FRI_PM], swap: old });
		expect(r.thrown).toMatchObject({ status: 303 });
		expect((await bookingOf(DEVON, PLAZA_FRI)).state).toBe('cancelled');
		expect((await bookingOf(DEVON, MARKET_FRI_PM)).state).toBe('booked');
	});

	test("Can't make it offers I want a different shift instead", async () => {
		const token = await personToken(db, orgId, BLAKE);
		const key = (await bookingOf(BLAKE, FAIR_SAT)).source_key;
		const data = await cant.load((await ev(token, `/v/${token}/cant?booking=${encodeURIComponent(key)}`)) as never);
		const body = render(cantPage as never, { props: { data, form: null } as never }).body;
		expect(body).toContain(`href="/v/${token}?swap=${encodeURIComponent(key)}#open-spots"`);
		expect(text(body)).toContain('I want a different shift instead');
		expect(text(body)).toContain('your current shift stays yours until you choose');
	});

	test("after cancelling, See open shifts sits beside I changed my mind, don't cancel", async () => {
		const token = await personToken(db, orgId, BLAKE);
		const key = (await bookingOf(BLAKE, FAIR_SAT)).source_key;
		await outcome(async () => cant.actions.cancel((await ev(token, `/v/${token}/cant?booking=${encodeURIComponent(key)}`)) as never));
		const data = await cant.load((await ev(token, `/v/${token}/cant?booking=${encodeURIComponent(key)}&done=1`)) as never);
		const body = render(cantPage as never, { props: { data, form: null } as never }).body;
		expect(text(body)).toContain("I changed my mind, don't cancel");
		expect(body).toContain(`href="/v/${token}#open-spots"`);
		expect(text(body)).toContain('See open shifts');
		expect(text(body)).toContain("I changed my mind, don't cancel gives you the shift again. See open shifts shows other times you could take.");
		expect(text(body)).not.toContain('Could another time work?');
	});

	test('a second cancel on an already cancelled booking goes to the done page with no error', async () => {
		const token = await personToken(db, orgId, BLAKE);
		const key = (await bookingOf(BLAKE, FAIR_SAT)).source_key;
		const url = `/v/${token}/cant?booking=${encodeURIComponent(key)}`;
		await outcome(async () => cant.actions.cancel((await ev(token, url)) as never));
		const again = await outcome(async () => cant.actions.cancel((await ev(token, url)) as never));
		expect(JSON.stringify(again)).not.toContain('already said they cannot make it');
		expect(JSON.stringify(again)).toContain('done=1');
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
		[open[h.indexOf('Volunteer')], open[h.indexOf('Status')], open[h.indexOf('Notes')], open[h.indexOf('ID')]] = ['', '', '', 'open9'];
		wb['Shifts'].push(open);
		orgId = await seededGroup(db, wb);
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		return () => vi.useRealTimers();
	});

	test('a synced link shows no Change to another shift and ignores swap', async () => {
		const token = await personToken(db, orgId, BLAKE);
		const ev = (path: string, form?: Record<string, string>) => eventFor(db, orgId, { params: { token }, path, form, signedOut: true });
		const body = render(minePage as never, { props: { data: await mine.load((await ev(`/v/${token}`)) as never), form: null } as never }).body;
		// No Change to another shift: tests/routes/ownLink.test.ts. Here, no swap link and a swap posted is ignored.
		expect(body).not.toContain('swap=');
		// Can't make it stays, and the cant page offers no swap either.
		expect(text(body)).toContain("I can't make it");
		const old = (await db.select().from(schema.booking).where(and(eq(schema.booking.person_key, BLAKE), eq(schema.booking.shift_key, MARKET_THU))))[0];
		const r = await outcome(async () => mine.actions.book((await ev(`/v/${token}`, { pick: PLAZA_FRI, swap: old.source_key })) as never));
		expect(r.thrown).toMatchObject({ status: 303 });
		const now = (await db.select().from(schema.booking).where(eq(schema.booking.source_key, old.source_key)))[0];
		expect(now.state).toBe(old.state);
		expect(now.cancel_reason).toBeNull();
		const cantData = await cant.load((await eventFor(db, orgId, { params: { token }, path: `/v/${token}/cant?booking=${encodeURIComponent(old.source_key)}`, signedOut: true })) as never);
		const cantBody = render(cantPage as never, { props: { data: cantData, form: null } as never }).body;
		expect(text(cantBody)).not.toContain('I want another shift instead');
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

describe('links that are turned off, and the retired When are you free page', () => {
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

	test('a turned-off own link shows the group, Call, Message and Email keys with the saved contact', async () => {
		await contact({ contact_name: 'Jordan Example', contact_phone: '(202) 555-0100', contact_email: 'organizer@example.org' });
		const { data, body } = await offPage(await off());
		expect(data).toMatchObject({ off: true });
		expect(text(body)).toContain('This link is turned off');
		expect(text(body)).toContain('Your shifts have not changed.');
		expect(text(body)).toContain('Ask Jordan for a new link');
		expect(body).toContain('href="tel:+12025550100"');
		expect(body).toContain('href="sms:+12025550100?&amp;body=Hi%20Jordan%2C%20my%20Volunteer%20HQ%20link%20for');
		expect(body).toContain('href="mailto:organizer%40example.org?subject=');
		for (const k of ['Call Jordan', 'Message Jordan', 'Email Jordan']) expect(text(body)).toContain(k);
		expect((body.match(/class="key key-primary"/g) ?? []).length).toBe(1);
		// A moved group can send them on to the sign-up link; When are you free is retired (2026-12-08).
		expect(body).toContain(`href="/join/${slug}"`);
		expect(body).not.toContain('/free/');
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
		for (const run of [async () => mine.load((await ev(`/v/${NOBODY}`, { token: NOBODY })) as never)]) {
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

	const visit = async (search = '') => {
		const r = await outcome(async () => free.GET((await ev(`/free/${slug}${search}`, { params: { slug } })) as never));
		return r.thrown as { status: number; location?: string };
	};

	test('the old When are you free address sends anyone to the sign-up link', async () => {
		expect(await visit()).toMatchObject({ status: 303, location: `/join/${slug}` });
		expect(await visit('?from=not-a-real-token')).toMatchObject({ status: 303, location: `/join/${slug}` });
	});

	test('from a scheduling link, it sends the volunteer to My usual days on their page', async () => {
		const token = await personToken(db, orgId, DEVON);
		expect(await visit(`?from=${token}`)).toMatchObject({ status: 303, location: `/v/${token}#usual-days` });
	});

	test('a synced group redirects too; an unknown address is not open', async () => {
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		expect(await visit()).toMatchObject({ status: 303, location: `/join/${slug}` });
		const r = await outcome(async () => free.GET((await ev('/free/no-such-group', { params: { slug: 'no-such-group' } })) as never));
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
			[open[h.indexOf('Volunteer')], open[h.indexOf('Status')], open[h.indexOf('Notes')], open[h.indexOf('ID')]] = ['', '', '', 'open9'];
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
	const post = (token: string, keys: string[], step: string, action: 'have' | 'need', form: Record<string, string | string[]>, more = '') =>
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

	test('a shift posted from another page goes in the picked tray, and nothing is booked (4.3)', async () => {
		await setup();
		const token = await personToken(db, orgId, DEVON);
		const r = await outcome(async () => mine.actions.take((await ev(token, `/v/${token}`, { shift: [PLAZA_FRI, MARKET_NEXT] })) as never));
		expect(r.thrown).toMatchObject({ status: 303 });
		const to = locationOf(r);
		expect(to.pathname).toBe(`/v/${token}`);
		expect(to.searchParams.getAll('pick')).toEqual([PLAZA_FRI, MARKET_NEXT]);
		expect(await bookingOf(DEVON, PLAZA_FRI)).toBeUndefined();
		expect(await bookingOf(DEVON, MARKET_NEXT)).toBeUndefined();
	});

	test('Change opens the booking sheets screen: the two choices, then the count and the way to get them', async () => {
		await setup();
		const { token, key } = await devon();
		// An old Change link (step=has) and a bare one both open the same screen.
		for (const more of ['', '&took=1&has=print']) {
			const { body } = await view(token, [key], 'has', more);
			const t = text(body);
			expect(t).toContain('Petition sheets');
			expect(t).toContain('I need sheets');
			expect(t).toContain('I already have sheets');
			expect(t).not.toContain('How many sheets would you like?');
			expect(body).not.toContain('key-primary');
		}
		const { body } = await view(token, [key], 'has', '&want=need');
		const t = text(body);
		expect(t).toContain('Each sheet has 10 signature rows. How many sheets would you like?');
		expect(t).toContain('How do you want to get them?');
		expect(t).toContain('I can pick them up');
		expect(t).toContain('I will need them dropped off');
		expect((body.match(/key-primary/g) ?? []).length).toBe(1);
		expect(t).toContain('Save');
		expect(body).toContain(`href="/v/${token}"`);
		expect(body).toContain(`action="?/need&amp;booking=${encodeURIComponent(key)}"`);
		expect(body).toContain(`formaction="?/have&amp;booking=${encodeURIComponent(key)}"`);
		// No way-back question, no buddy question, and none of the old page's answers.
		for (const view_ of [body, (await view(token, [key], 'has')).body]) {
			const words = text(view_).toLowerCase();
			for (const gone of ['how will the signed sheets get back', 'decide after the shift', "i'll print my own", 'not sure yet', 'want a buddy', 'yes, i have sheets']) {
				expect(words).not.toContain(gone);
			}
		}
	});

	test('the screen opens on the answer the booking has', async () => {
		await setup();
		const { token, key } = await devon();
		await saveSheetPlan(db, orgId, 'x', [key], { has: 'dropoff', sheets: 7, deliverTo: null, wantBy: null, pickupAt: null, addressLater: true });
		const need = await view(token, [key], 'has');
		expect(need.body).toContain('value="7"');
		expect(need.body).toMatch(/value="dropoff"[^>]*checked|checked[^>]*value="dropoff"/);
		expect(need.body).toMatch(/aria-current="true"[^>]*>I need sheets|>I need sheets/);
		expect(text(need.body)).toContain('How do you want to get them?');
		await saveSheetPlan(db, orgId, 'x', [key], { has: 'have', sheets: null, deliverTo: null, wantBy: null, pickupAt: null });
		const have = await view(token, [key], 'has');
		expect(text(have.body)).not.toContain('How do you want to get them?');
		expect(have.body).toMatch(/aria-current="true"[^>]*>I already have sheets/);
	});

	test('Save on I need sheets saves the count and the way, then thanks on the scheduling page', async () => {
		await setup();
		const { token, key } = await devon();
		const r = await post(token, [key], 'has', 'need', { n: '3', how: 'pickup' });
		expect(locationOf(r).pathname).toBe(`/v/${token}`);
		expect(doneOf(r)).toBe("Sheet pickup requested (3 sheets). We'll reach out soon to set a pickup time and place. Your shift will stay tentative until pickup is scheduled.");
		expect(await plan(key)).toMatchObject({ has: 'pickup', sheets: 3, deliver_to: null, pickup_at: null });
		const d = await post(token, [key], 'has', 'need', { n: '1', how: 'dropoff' });
		expect(doneOf(d)).toBe("Sheet drop-off requested (1 sheet). We'll reach out soon to set a drop-off time. Your shift will stay tentative until drop-off is scheduled.");
		// A drop-off saves with no address (Dec 7) and wants them by the shift's day.
		expect(await plan(key)).toMatchObject({ has: 'dropoff', sheets: 1, deliver_to: null, want_by: '2025-12-05' });
	});

	test('the thanks speaks only for the shift changed, not the other shifts (audit A2, 2026-12-09)', async () => {
		await setup();
		const { token, key } = await devon();
		await placePerson(db, orgId, 'America/New_York', { personKey: DEVON, shiftKey: MARKET_NEXT, source: 'organizer', by: 'x' });
		const r = await post(token, [key], 'has', 'need', { n: '2', how: 'dropoff' });
		expect(doneOf(r)).toBe("Sheet drop-off requested (2 sheets). We'll reach out soon to set a drop-off time. Your shift will stay tentative until drop-off is scheduled.");
	});

	test('Save with no count or no way says what is missing and keeps what was typed', async () => {
		await setup();
		const { token, key } = await devon();
		const none = await post(token, [key], 'has', 'need', { n: '', how: 'pickup' });
		// B4 (2026-12-12): the count's own message, shown under the box.
		expect(none.returned).toMatchObject({ status: 400, data: { countError: 'How many sheets? Type a number.', typed: { n: '', how: 'pickup' } } });
		const noneData = await sheets.load((await ev(token, `/v/${token}/sheets${qs([key], 'has')}`)) as never);
		const noneBody = render(sheetsPage as never, { props: { data: noneData, form: (none.returned as { data: unknown }).data } as never }).body;
		expect(noneBody.indexOf('How many sheets? Type a number.')).toBeGreaterThan(noneBody.indexOf('name="n"'));
		expect(noneBody).toContain('aria-invalid="true"');
		const noWay = await post(token, [key], 'has', 'need', { n: '4' });
		expect(noWay.returned).toMatchObject({ status: 400, data: { error: 'Pick how you want to get them.' } });
		expect(await plan(key)).toBeUndefined();
		const data = await sheets.load((await ev(token, `/v/${token}/sheets${qs([key], 'has')}`)) as never);
		const body = render(sheetsPage as never, { props: { data, form: { error: 'Pick how you want to get them.', typed: { n: '4', how: '' } } } as never }).body;
		expect(text(body)).toContain('Pick how you want to get them.');
		expect(body).toContain('value="4"');
	});

	test('I already have sheets saves have at once, then thanks on the scheduling page', async () => {
		await setup();
		const { token, key } = await devon();
		await saveSheetPlan(db, orgId, 'x', [key], { has: 'pickup', sheets: 3, deliverTo: null, wantBy: null, pickupAt: null });
		const r = await post(token, [key], 'has', 'have', {});
		expect(locationOf(r).pathname).toBe(`/v/${token}`);
		expect(doneOf(r)).toBe('Thanks. Your shift shows sheets in hand.');
		expect(await plan(key)).toMatchObject({ has: 'have', sheets: null });
		// Several bookings read as several.
		await placePerson(db, orgId, 'America/New_York', { personKey: DEVON, shiftKey: MARKET_NEXT, source: 'organizer', by: 'x' });
		const key2 = (await bookingOf(DEVON, MARKET_NEXT)).source_key;
		// B3 and B18 (2026-12-12): the Sheets step's own lines, not "This covers your shifts...".
		const both = text((await view(token, [key, key2], 'has')).body);
		expect(both).toContain('Use only the official sheets we give you, or use a printer that can print 8½ × 14.');
		expect(both).toContain("Whenever you need more sheets, please tell us! You can go to your Volunteer Scheduling Page and tap 'I need more sheets for this shift.'");
		expect(both).not.toContain('This covers your');
		expect(doneOf(await post(token, [key, key2], 'has', 'have', {}))).toBe('Thanks. Your shifts show sheets in hand.');
		expect((await plan(key2)).has).toBe('have');
	});

	test('B9 (2026-12-12): a need-sheets booking offers no I actually don\'t need sheets on the scheduling page', async () => {
		await setup();
		const { token, key } = await devon();
		await post(token, [key], 'has', 'need', { n: '30', how: 'dropoff' });
		const data = await mine.load((await ev(token, `/v/${token}`)) as never);
		const body = render(minePage as never, { props: { data, form: null } as never }).body;
		const t = text(body);
		expect(t).toContain('You need 30 petition sheets by');
		expect(t).toContain('You asked for a drop-off. We will message you to schedule it.');
		expect(t).not.toContain("I actually don't need sheets");
		expect(t).not.toContain('I actually need sheets');
		expect(t).not.toContain('Change sheets');
		expect(body).not.toContain(`/sheets?/have&amp;booking=${encodeURIComponent(key)}`);
	});

	test('have sheets shows I actually need sheets, a link that opens the count and the way', async () => {
		await setup();
		const { token, key } = await devon();
		await post(token, [key], 'has', 'have', {});
		const data = await mine.load((await ev(token, `/v/${token}`)) as never);
		const body = render(minePage as never, { props: { data, form: null } as never }).body;
		const t = text(body);
		expect(t).toContain('I actually need sheets');
		expect(t).not.toContain("I actually don't need sheets");
		expect(body).toContain(`href="/v/${token}/sheets?booking=${encodeURIComponent(key)}&amp;want=need"`);
		const { data: d } = await view(token, [key], 'has', '&want=need');
		expect((d as { want?: string }).want).toBe('need');
	});

	test('a booking with no plan asks Do you have sheets for this shift?', async () => {
		await setup();
		const { token } = await devon();
		const data = await mine.load((await ev(token, `/v/${token}`)) as never);
		expect(text(render(minePage as never, { props: { data, form: null } as never }).body)).toContain('Do you have sheets for this shift?');
	});

	test('the way back chosen before stays: the report asks it', async () => {
		await setup();
		const { token, key } = await devon();
		await post(token, [key], 'has', 'need', { n: '5', how: 'pickup' });
		await saveReturn(db, orgId, 'x', [key], { how: 'handover', where: null });
		await post(token, [key], 'has', 'need', { n: '6', how: 'dropoff' });
		expect(await plan(key)).toMatchObject({ has: 'dropoff', sheets: 6, return_how: 'handover' });
	});

	test("another person's booking key is refused", async () => {
		await setup();
		const { token } = await devon();
		const theirs = (await bookingOf(BLAKE, MARKET_THU)).source_key;
		for (const run of [
			async () => sheets.load((await ev(token, `/v/${token}/sheets${qs([theirs], 'has')}`)) as never),
			() => post(token, [theirs], 'has', 'have', {}).then((r) => r.returned ?? r.thrown),
			() => post(token, [theirs], 'has', 'need', { n: '3', how: 'pickup' }).then((r) => r.returned ?? r.thrown)
		]) {
			const r = await outcome(run);
			const got = (r.thrown ?? r.returned) as { status?: number; body?: { message?: string }; data?: { error?: string } };
			expect(got.status).toBe(404);
			expect(got.body?.message ?? got.data?.error).toBe('That shift is not yours.');
		}
		expect(await plan(theirs)).toBeUndefined();
		expect((await outcome(async () => sheets.load((await ev(token, `/v/${token}/sheets`)) as never))).thrown?.status).toBe(404);
	});

	test('synced: I already have sheets writes no Sheet log row and moves Tentative to Confirmed with sheets (V5)', async () => {
		await setup('synced');
		const { token, key } = await devon();
		const r = await post(token, [key], 'has', 'have', {});
		expect(locationOf(r).pathname).toBe(`/v/${token}`);
		expect((await plan(key)).has).toBe('have');
		const writes = await db.select().from(schema.sheet_write);
		// Own sheets write no Sheet log row until a report has a count; Shifts Status updates to Confirmed with sheets.
		expect(writes.filter((w) => w.tab === 'Sheet log')).toEqual([]);
		expect(writes).toHaveLength(1);
		expect(writes[0].cells.Status).toBe('Confirmed with sheets');
	});

	test('mirror: the sheets page is not found', async () => {
		await setup();
		const { token, key } = await devon();
		await db.update(schema.org).set({ mode: 'mirror' }).where(eq(schema.org.id, orgId));
		for (const run of [
			async () => sheets.load((await ev(token, `/v/${token}/sheets${qs([key], 'has')}`)) as never),
			() => post(token, [key], 'has', 'have', {}).then((r) => r.returned ?? r.thrown)
		]) {
			const r = await outcome(run);
			expect((r.thrown ?? r.returned) as never).toMatchObject({ status: 404 });
		}
		expect(await plan(key)).toBeUndefined();
	});

	test('the petition off: the sheets page is not found', async () => {
		await setup();
		const { token, key } = await devon();
		await db.update(schema.org).set({ petition_on: false }).where(eq(schema.org.id, orgId));
		expect((await outcome(async () => sheets.load((await ev(token, `/v/${token}/sheets${qs([key], 'has')}`)) as never))).thrown?.status).toBe(404);
		expect((await post(token, [key], 'has', 'have', {})).thrown).toMatchObject({ status: 404 });
	});

	test("the page shows no other volunteer's name", async () => {
		await setup();
		const { token, key } = await devon();
		await post(token, [key], 'has', 'need', { n: '5', how: 'pickup' });
		for (const more of ['', '&want=need']) {
			const { body, data } = await view(token, [key], 'has', more);
			for (const other of ['Avery', 'Blake', 'Casey']) expect(body).not.toContain(other);
			expect(JSON.stringify(data)).not.toMatch(/Avery|Blake|Casey/);
		}
	});

	describe('the after-shift follow-up (spec 6, D1)', () => {
		/** Saturday 10 am in New York: the day after Friday's Test Plaza shift. */
		const dayAfter = () => vi.setSystemTime(new Date('2025-12-06T15:00:00Z'));
		const rbase = (token: string, key: string) => `/v/${token}/report?booking=${encodeURIComponent(key)}`;
		/** Opens an address: the page, or where it redirected. */
		const open = async (token: string, path: string) => {
			const r = await outcome(async () => report.load((await ev(token, path)) as never));
			if (r.thrown) {
				expect(r.thrown).toMatchObject({ status: 303 });
				return { to: (r.thrown as { location: string }).location, data: null as never, body: '' };
			}
			const data = r.returned as Record<string, unknown> & { step: string };
			return { to: null, data, body: render(reportPage as never, { props: { data, form: null } as never }).body };
		};
		/** Follows redirects the way a browser does, and answers the page it lands on. */
		const go = async (token: string, path: string) => {
			let at = path;
			for (let i = 0; i < 5; i++) {
				const r = await open(token, at);
				if (!r.to) return { ...r, at };
				at = r.to;
			}
			throw new Error('too many redirects');
		};
		const loadAt = (token: string, path: string) => outcome(async () => report.load((await ev(token, path)) as never));
		const sendAt = (token: string, path: string) => outcome(async () => report.actions.send((await ev(token, path.replace('/report?', '/report?/send&'))) as never));
		const counts = async () => {
			return {
				reports: (await db.select().from(schema.shift_report)).length,
				changes: (await db.select().from(schema.change)).length,
				asks: (await db.select().from(schema.sheet_ask)).length,
				runs: (await db.select().from(schema.sheet_run)).length,
				bookings: JSON.stringify(await db.select().from(schema.booking).orderBy(schema.booking.source_key))
			};
		};
		const ownPage = async (token: string) => {
			const data = (await mine.load((await ev(token, `/v/${token}`)) as never)) as { report: { bookingKey: string; question: string; line: string } | null };
			return { data, body: render(minePage as never, { props: { data, form: null } as never }).body };
		};
		const primaries = (body: string) => (body.match(/class="key key-primary"/g) ?? []).length;
		const reportRow = async (key: string) => (await db.select().from(schema.shift_report).where(eq(schema.shift_report.booking_key, key)))[0];
		const FULL = 'went=yes&sig=34&back=pickup&checked=ok&place=good';

		test('the own link opens with the band once the shift ends on its own day, until a report is sent', async () => {
			await setup();
			const { token, key } = await devon();
			// Friday 11 am to 2 pm EST (16:00 to 19:00 UTC): 1:59 pm is before shift end -> no band.
			vi.setSystemTime(new Date('2025-12-05T18:59:00Z'));
			expect((await ownPage(token)).data.report).toBeNull();
			// 2:01 pm on the shift's own day -> band shows and the report page accepts it.
			vi.setSystemTime(new Date('2025-12-05T19:01:00Z'));
			const sameDay = await ownPage(token);
			// C3 (mockup 5B, 2026-12-12): with the petition on the band leads with getting the signed sheets back.
			expect(sameDay.data.report).toMatchObject({
				bookingKey: key,
				question: 'Next: get your signed sheets back to us',
				where: 'Test Plaza',
				when: 'Friday, December 5th, 11 am to 2 pm',
				line: 'Signed sheets only count once they reach us, so someone has to be scheduled to collect them.'
			});
			expect((await go(token, rbase(token, key))).data.step).toBe('shift');
			// Also still shows the day after with exact W6a-W6c copy, until Send.
			dayAfter();
			const { data, body } = await ownPage(token);
			expect(data.report).toMatchObject({ bookingKey: key, question: 'Next: get your signed sheets back to us', where: 'Test Plaza' });
			const t = text(body);
			expect(body).toMatch(/class="fu-band[ "]/);
			expect(body).toContain('aria-label="Return your signed sheets"');
			expect(t).toContain('Next: get your signed sheets back to us');
			expect(controls(body).find((c) => c.text === 'Return sheets')?.attrs.href).toBe(`/v/${token}/report?booking=${encodeURIComponent(key)}`);
			expect(t).not.toContain('Send report and schedule pickup');
			// Order as in the mockup: heading, the shift chip, the key, then the line.
			const band = body.slice(body.indexOf('class="fu-band'));
			expect(band.indexOf('Test Plaza')).toBeLessThan(band.indexOf('Return sheets'));
			expect(band.indexOf('Return sheets')).toBeLessThan(band.indexOf('Signed sheets only count once they reach us'));
			expect(body.indexOf('Return sheets')).toBeLessThan(body.indexOf('Your shifts'));
			expect(await sendAt(token, `${rbase(token, key)}&${FULL}`)).toMatchObject({ thrown: { status: 303 } });
			expect((await ownPage(token)).data.report).toBeNull();
		});

		test('a shift with no end time shows the band 3 hours after start on its own day', async () => {
			await setup();
			const { token } = await devon();
			// Devon's Friday shift starts at 11:00 EST (16:00Z). Clear end_time so start + 3 hours is 14:00 EST (19:00Z).
			await db.update(schema.shift).set({ end_time: '' }).where(eq(schema.shift.source_key, PLAZA_FRI));
			vi.setSystemTime(new Date('2025-12-05T18:59:00Z'));
			expect((await ownPage(token)).data.report).toBeNull();
			vi.setSystemTime(new Date('2025-12-05T19:01:00Z'));
			expect((await ownPage(token)).data.report).toMatchObject({ question: 'Next: get your signed sheets back to us', when: 'Friday, December 5th, 11 am' });
			// With the petition off the band keeps its question and the day in a sentence.
			await db.update(schema.org).set({ petition_on: false }).where(eq(schema.org.id, orgId));
			expect((await ownPage(token)).data.report).toMatchObject({
				question: 'How did your shift at Test Plaza go?',
				line: 'It was Friday, December 5th, at 11 am. Send a short report.'
			});
		});

		test('a page opened before the Shifts row got its ID still works after the read re-keys the booking', async () => {
			await setup('synced');
			const { token, key: made } = await devon();
			// The page carries the key the read gave the row before its ID: booking:<person>|<shift>. The read
			// that sees the stamped ID moves the booking to row:<ID> (second fifteen-volunteer run, 2026-12-08).
			const key = `booking:${DEVON}|${PLAZA_FRI}`;
			await db.update(schema.booking).set({ source_key: 'row:stampedID01' }).where(eq(schema.booking.source_key, made));
			dayAfter();
			expect((await go(token, rbase(token, key))).data.step).toBe('shift');
			expect(await sendAt(token, `${rbase(token, key)}&${FULL}`)).toMatchObject({ thrown: { status: 303 } });
			expect(await reportRow('row:stampedID01')).toBeTruthy();
			expect(await reportRow(key)).toBeUndefined();
			// The sheets page and I can't make it follow the same way.
			vi.setSystemTime(new Date('2025-12-01T15:00:00Z'));
			const s = (await sheets.load((await ev(token, `/v/${token}/sheets${qs([key], 'has')}`)) as never)) as { bookingQs: string };
			expect(s.bookingQs).toBe(`booking=${encodeURIComponent('row:stampedID01')}`);
			const c = (await cant.load((await ev(token, `/v/${token}/cant?booking=${encodeURIComponent(key)}`)) as never)) as { booking: string };
			expect(c.booking).toBe('row:stampedID01');
			// Someone else's old key is still refused.
			const other = `booking:${BLAKE}|${PLAZA_FRI}`;
			expect((await loadAt(token, rbase(token, other))).thrown).toMatchObject({ status: 404 });
		});

		test('Your shift (Did you go with the signed sheets), Your sheets, The place, Check and send, then Thanks, in the mockup words (B17)', async () => {
			await setup();
			const { token, key } = await devon();
			dayAfter();
			let p = await go(token, rbase(token, key));
			expect(p.data.step).toBe('shift');
			expect(p.data.steps).toEqual([
				{ key: 'shift', words: 'Your shift' },
				{ key: 'place', words: 'The place' },
				{ key: 'check', words: 'Check and send' }
			]);
			let t = text(p.body);
			for (const w of [
				'Your shift report',
				'Friday, December 5th, 11 am to 2 pm, Test Plaza',
				'Answer a few quick questions so we can schedule pickup of your signed sheets and log your shift.',
				'Did you go to your shift?',
				'Yes, I went',
				'I petitioned somewhere else',
				"No, I couldn't make it",
				// The signed-sheets questions are on the same page, not a screen of their own.
				'How many signatures did you get?',
				'A guess is fine.',
				'(Each sheet holds up to 10 signatures.)',
				'Signed sheets are precious. How should they get back to us?',
				'Please pick them up from me',
				"I'll bring them to you",
				"You'll hear from us soon to schedule pickup or drop-off. Only an organizer collects signed sheets.",
				'Next',
				'Back'
			])
				expect(t).toContain(w);
			// The dropped answers are gone.
			for (const w of ['Yes, as planned', 'Yes, at a different time', 'Yes, at a different place', 'What time did you go?', "No, I couldn't go"]) expect(t).not.toContain(w);
			// Three radio buttons in one group, nothing chosen yet, and no choice key for went.
			expect(p.body.match(/type="radio" name="went"/g)).toHaveLength(3);
			expect(p.body).not.toMatch(/name="went"[^>]*checked/);
			expect(p.body).not.toContain('value="went:');
			expect(primaries(p.body)).toBe(1);
			// No other shift ahead: no blank-sheets question.
			expect(t).not.toContain('Do you have blank sheets left');
			// Next with nothing chosen says what is missing, on the same step.
			p = await go(token, `${rbase(token, key)}&step=shift&go=next`);
			expect(p.data.step).toBe('shift');
			expect(text(p.body)).toContain('Pick one answer.');
			// Yes with no count: the count's words, on the same step, with Yes still chosen.
			p = await go(token, `${rbase(token, key)}&went=yes&step=shift&go=next`);
			expect(p.data.step).toBe('shift');
			expect(text(p.body)).toContain('Type how many signatures you got. A guess is fine.');
			expect(p.body).toMatch(/value="yes"[^>]*checked|checked[^>]*value="yes"/);
			p = await go(token, `${rbase(token, key)}&went=yes&sig=34&back=bring&step=shift&go=next`);
			expect(p.data.step).toBe('sheets');
			expect(p.data.steps).toEqual([
				{ key: 'shift', words: 'Your shift' },
				{ key: 'sheets', words: 'Your sheets' },
				{ key: 'place', words: 'The place' },
				{ key: 'check', words: 'Check and send' }
			]);
			p = await go(token, `${rbase(token, key)}&went=yes&sig=34&back=bring&checked=ok&step=sheets&go=next`);
			expect(p.data.step).toBe('place');
			t = text(p.body);
			for (const w of ['What was the place like?', 'This tells us whether to schedule it again, and when.', 'Busy. Worth going back.', 'Worth going back, at a different time', 'Not worth going back', 'Anything else about the place? (you can skip this)']) expect(t).toContain(w);
			// The place step carries the earlier answers as hidden fields.
			expect(p.body).toContain('type="hidden" name="went" value="yes"');
			expect(p.body).toContain('type="hidden" name="sig" value="34"');
			expect(p.body).toContain('type="hidden" name="checked" value="ok"');
			p = await go(token, `${rbase(token, key)}&went=yes&sig=34&back=bring&checked=ok&step=place&set=place:time`);
			expect(text(p.body)).toContain('What time would be better? (you can skip this)');
			p = await go(token, `${p.at.replace('&step=place', '')}&time=Evenings&note=Shady&step=place&go=next`);
			expect(p.data.step).toBe('check');
			t = text(p.body);
			for (const w of ['Check and send', 'Nothing is sent until you press the blue button.', 'Yes, I went', "34 signatures. I'll bring them to you.", 'Checked. All good.', 'Worth going back, at a different time (Evenings). Shady', 'Change', 'Send']) expect(t).toContain(w);
			expect(primaries(p.body)).toBe(1);
			// Did you go and the count both change on Your shift; Your sheets changes on Your sheets.
			const changes = [...p.body.matchAll(/href="([^"]*)"[^>]*>Change</g)].map((m) => m[1].replace(/&amp;/g, '&'));
			expect(changes.filter((h) => h.includes('step=shift'))).toHaveLength(2);
			expect(changes.filter((h) => h.includes('step=sheets'))).toHaveLength(1);
			// Send, then Thanks.
			const sent = await sendAt(token, p.at);
			expect(sent.thrown).toMatchObject({ status: 303, location: rbase(token, key) });
			p = await go(token, rbase(token, key));
			expect(p.data.step).toBe('thanks');
			t = text(p.body);
			for (const w of [
				'Thanks, Devon',
				'We have you down for 34 signatures from Test Plaza.',
				"You'll hear from the team soon to schedule getting your signed sheets back.",
				'Next steps',
				"Schedule your signed sheets back: you'll hear from the team soon to set up pickup or drop-off.",
				'Book your next shift when you are ready.',
				'Your answer about Test Plaza helps us time the next shift there.',
				'Book your next shift',
				'Know a good place to petition? (you can skip this)'
			])
				expect(t).toContain(w);
			expect(t).not.toContain('You flagged something on your sheets');
			expect(t).not.toContain('I need more sheets');
			expect(primaries(p.body)).toBe(1);
			expect(await reportRow(key)).toMatchObject({ went: 'yes', signatures: 34, return_how: 'handover', go_back: 'yes', note: 'Better time: Evenings · Shady' });
		});

		test('Your sheets step: checklist copy, no-JS reveal, validation, Check and send, and Dennis contact on Thanks after a flag', async () => {
			await setup('synced');
			const { token, key } = await devon();
			dayAfter();
			const base = `${rbase(token, key)}&went=yes&sig=12&back=pickup`;
			let p = await go(token, `${base}&step=sheets`);
			expect(p.data.step).toBe('sheets');
			let t = text(p.body);
			for (const w of [
				'Your sheets',
				'Before you hand in your signed sheets, check each one:',
				"Your name and full address, with unit number and zip code, are clearly printed in the circulator affidavit. Best done before anyone signs. If they're missing and the sheet leaves your hands, no one else can fill them in.",
				"Every signer's row has a month and day. If one is missing or wrong, flag it below.",
				'You signed the affidavit clearly.',
				'You dated it with 26 or 2026, on or after the latest date a signer wrote on that sheet. You may correct your own date if you initial it.',
				'Did you check every sheet?',
				'Yes, all good',
				"Yes, and there's something I couldn't fix",
				"What couldn't you fix?"
			])
				expect(t).toContain(w);
			expect(p.body.match(/type="radio" name="checked"/g)).toHaveLength(2);
			expect(p.body).toContain('name="flag"');
			expect(p.body).not.toMatch(/<(input|select|textarea)[^>]*\brequired\b/);

			// Next with no answer shows the prompt message.
			p = await go(token, `${base}&step=sheets&go=next`);
			expect(p.data.step).toBe('sheets');
			expect(text(p.body)).toContain('Say whether you checked every sheet.');

			// Next with flag selected but empty explanation shows the flag message.
			p = await go(token, `${base}&checked=flag&step=sheets&go=next`);
			expect(p.data.step).toBe('sheets');
			expect(text(p.body)).toContain("Say what you couldn't fix.");

			// Check and send shows Your sheets row with Change link to step=sheets.
			p = await go(token, `${base}&checked=flag&flag=Missing+date+on+row+3&place=good&step=check`);
			expect(p.data.step).toBe('check');
			expect(text(p.body)).toContain('Checked. Flagged: Missing date on row 3');
			const sheetChange = [...p.body.matchAll(/href="([^"]*)"[^>]*>Change</g)].map((m) => m[1].replace(/&amp;/g, '&')).find((h) => h.includes('step=sheets'));
			expect(sheetChange).toBeTruthy();

			// Send saves "Sheets flagged: ..." in shift_report.note and Thanks asks to contact Dennis.
			expect((await sendAt(token, p.at)).thrown).toMatchObject({ status: 303, location: rbase(token, key) });
			expect(await reportRow(key)).toMatchObject({ note: 'Sheets flagged: Missing date on row 3' });
			p = await go(token, rbase(token, key));
			expect(p.data.step).toBe('thanks');
			t = text(p.body);
			expect(t).toContain('You flagged something on your sheets. Please let Dennis know: email Dennis@JainForDC.com or call or text 202-905-1153');
			expect(p.body).toContain('href="mailto:Dennis@JainForDC.com"');
			expect(p.body).toContain('href="tel:+12029051153"');
			expect(p.body).toContain('>202-905-1153</a>.');

			// When Settings has its own contact, the flagged-sheets notice shows that contact instead of the fallback.
			await db.update(schema.org).set({ contact_name: 'Sam Example', contact_phone: '202-555-0142', contact_email: 'sam@example.com' }).where(eq(schema.org.id, orgId));
			p = await go(token, rbase(token, key));
			t = text(p.body);
			expect(t).toContain('You flagged something on your sheets. Please let Sam Example know: email sam@example.com or call or text 202-555-0142');
			expect(p.body).toContain('href="mailto:sam@example.com"');
			expect(p.body).toContain('href="tel:+12025550142"');
			expect(p.body).toContain('>202-555-0142</a>.');
			expect(p.body).not.toContain('Dennis');
			expect(p.body).not.toContain('202-905-1153');
			expect(p.body).not.toContain('JainForDC');
		});

		test('the place fields are in the page for every answer, labelled, so the reveal needs no JavaScript (B17)', async () => {
			await setup();
			const { token, key } = await devon();
			dayAfter();
			for (const went of ['', 'yes', 'place', 'no']) {
				const p = await go(token, `${rbase(token, key)}${went ? `&went=${went}` : ''}&step=shift`);
				const t = text(p.body);
				for (const w of ['If you petitioned somewhere else', 'Where did you go?', 'Pick a place', 'Not on the list? Type the place', 'If you petitioned']) expect(t).toContain(w);
				expect(p.body).toContain('name="instead"');
				expect(p.body).toContain('name="insteadOther"');
				expect(p.body).toContain('name="sig"');
				// No field is required, so a hidden one never blocks Next.
				expect(p.body).not.toMatch(/<(input|select)[^>]*\brequired\b/);
			}
			// The page holds no script of its own: the reveal is the page's CSS, and the form is a plain GET.
			const p = await go(token, rbase(token, key));
			expect(p.body).toMatch(/<form method="GET"/);
		});

		test('I petitioned somewhere else: the Places list, a typed place, validation, Check and send, and what Send writes (B17)', async () => {
			await setup('synced');
			const { token, key } = await devon();
			dayAfter();
			let p = await go(token, `${rbase(token, key)}&went=place&step=shift`);
			let t = text(p.body);
			for (const w of ['Where did you go?', 'Pick a place', 'Example Market', 'Sample Library', 'Test Plaza', 'Not on the list? Type the place']) expect(t).toContain(w);
			expect(t).not.toContain('Somewhere not on the list');
			expect(p.body).toContain('placeholder="Name of the place, Metro stop, or intersection"');

			// Next with no place picked and none typed shows its validation message, before the count's.
			p = await go(token, `${rbase(token, key)}&went=place&step=shift&go=next`);
			expect(p.data.step).toBe('shift');
			expect(text(p.body)).toContain('Pick where you went, or type the place.');
			// A name not on the Places list reads as not picked.
			p = await go(token, `${rbase(token, key)}&went=place&instead=Nowhere+Hall&sig=12&back=pickup&step=shift&go=next`);
			expect(p.data.step).toBe('shift');
			expect(text(p.body)).toContain('Pick where you went, or type the place.');

			// A listed place carries to Check and send.
			p = await go(token, `${rbase(token, key)}&went=place&instead=Example+Market&sig=12&back=pickup&checked=ok&place=good&step=check`);
			expect(p.data.step).toBe('check');
			expect(text(p.body)).toContain('I petitioned somewhere else: Example Market');

			// A typed place alone shows on Check and send; Send keeps Status Went, writes the place to Report note, and leaves Went instead to blank.
			p = await go(token, `${rbase(token, key)}&went=place&insteadOther=Columbia+Heights+Metro&sig=12&back=pickup&checked=ok&place=good&step=check`);
			expect(p.data.step).toBe('check');
			expect(text(p.body)).toContain('I petitioned somewhere else: Columbia Heights Metro');
			expect((await sendAt(token, p.at)).thrown).toMatchObject({ status: 303 });
			expect(await reportRow(key)).toMatchObject({ went: 'yes', went_instead_to: null, note: 'Went instead to: Columbia Heights Metro', signatures: 12 });
			const writes = await db.select().from(schema.sheet_write);
			const own = writes.find((w) => w.cells.Status === 'Went' && w.cells['Signatures reported'] === '12');
			// This made-up workbook has no Report note column; tests/app/reportCells.test.ts checks that write.
			expect(own).toBeTruthy();
			expect(own && 'Went instead to' in own.cells).toBe(false);
			expect(own && 'Worth going back' in own.cells).toBe(false);
			// Thanks says nothing about timing the booked place.
			t = text((await go(token, rbase(token, key))).body);
			expect(t).toContain('Thanks, Devon');
			expect(t).not.toContain('Your answer about Test Plaza');
		});

		test('I petitioned somewhere else with a listed place and a typed one: both on Check and send', async () => {
			await setup();
			const { token, key } = await devon();
			dayAfter();
			const p = await go(token, `${rbase(token, key)}&went=place&instead=Example+Market&insteadOther=North+gate&sig=12&back=pickup&checked=ok&place=good&step=check`);
			expect(text(p.body)).toContain('I petitioned somewhere else: Example Market (North gate)');
			await sendAt(token, p.at);
			expect(await reportRow(key)).toMatchObject({ went: 'yes', went_instead_to: 'Example Market', note: 'Went instead to: North gate' });
		});

		test('an address from before the change, with "at a different time", asks Did you go again', async () => {
			await setup();
			const { token, key } = await devon();
			dayAfter();
			const p = await go(token, `${rbase(token, key)}&went=time&what=Came+at+noon&sig=34&back=bring&place=good&step=check`);
			expect(p.data.step).toBe('shift');
			expect(p.body).not.toMatch(/name="went"[^>]*checked/);
			expect(p.body).not.toContain('Came at noon');
			const r = await sendAt(token, `${rbase(token, key)}&went=time&what=Came+at+noon&sig=34&back=bring&place=good&step=check`);
			expect((r.thrown as { location: string }).location).toContain('step=shift');
			expect(await reportRow(key)).toBeUndefined();
		});

		test('opening any step writes nothing; only Send does', async () => {
			await setup();
			const { token, key } = await devon();
			await placePerson(db, orgId, 'America/New_York', { personKey: DEVON, shiftKey: MARKET_NEXT, source: 'organizer', by: 'x' });
			dayAfter();
			const before = await counts();
			for (const q of ['', '&went=yes&step=shift&go=next', '&went=yes&sig=4&back=pickup&step=shift&set=blank:more', '&went=yes&sig=4&back=pickup&blank=more&n=3&how=dropoff&step=shift&go=next', '&went=yes&sig=4&back=pickup&blank=more&n=3&how=dropoff&checked=ok&step=sheets&go=next', '&went=yes&sig=4&back=pickup&blank=more&n=3&how=dropoff&checked=ok&place=no&step=place&go=next', '&went=yes&sig=4&back=pickup&blank=more&n=3&how=dropoff&checked=ok&place=no&step=check']) {
				await go(token, `${rbase(token, key)}${q}`);
			}
			expect(await counts()).toEqual(before);
			await sendAt(token, `${rbase(token, key)}&went=yes&sig=4&back=pickup&blank=more&n=3&how=dropoff&checked=ok&place=no&step=check`);
			expect((await counts()).reports).toBe(before.reports + 1);
		});

		test("No, I couldn't make it: two steps, the signature questions skipped, then Thanks", async () => {
			await setup();
			const { token, key } = await devon();
			dayAfter();
			const p = await go(token, `${rbase(token, key)}&went=no&step=shift`);
			expect(p.data.steps).toEqual([{ key: 'shift', words: 'Your shift' }, { key: 'check', words: 'Check and send' }]);
			// A count typed before choosing No is dropped, and Next goes straight to Check and send.
			const check = await go(token, `${rbase(token, key)}&went=no&sig=5&back=pickup&step=shift&go=next`);
			expect(check.data.step).toBe('check');
			expect(check.at).not.toContain('sig=');
			expect(text(check.body)).toContain("No, I couldn't make it");
			expect(text(check.body)).not.toContain('signatures');
			await sendAt(token, check.at);
			const t = text((await go(token, rbase(token, key))).body);
			for (const w of ['Thanks, Devon', 'Thanks for telling us.', 'Keep any blank sheets for your next shift.', 'Book your next shift']) expect(t).toContain(w);
			expect(t).not.toContain('I need more sheets');
			expect(await reportRow(key)).toMatchObject({ went: 'no', signatures: null, go_back: null });
		});

		test('no blank-sheets question, even with another booking ahead (pipeline restructure, 2026-12-08): count and way back only', async () => {
			await setup();
			const { token, key } = await devon();
			await placePerson(db, orgId, 'America/New_York', { personKey: DEVON, shiftKey: MARKET_NEXT, source: 'organizer', by: 'x' });
			dayAfter();
			const p = await go(token, `${rbase(token, key)}&went=yes&sig=4&back=pickup&step=shift`);
			const t = text(p.body);
			expect(t).toContain('How many signatures did you get?');
			expect(t).toContain('Signed sheets are precious. How should they get back to us?');
			for (const w of ['Do you have blank sheets left', 'Yes, I have enough', 'No, I need more', 'How many sheets would you like?']) expect(t).not.toContain(w);
			// Old answers in the address are dropped: Send asks for no sheets.
			const at = `${rbase(token, key)}&went=yes&sig=4&back=pickup&blank=more&n=3&how=dropoff&checked=ok&place=good&step=check`;
			const check = text((await go(token, at)).body);
			expect(check).not.toContain('Blank sheets');
			// A note after "Busy. Worth going back." gets one full stop, never two (eight-volunteer run, 2026-12-07).
			const noted = text((await go(token, `${at}&note=Shady`)).body);
			expect(noted).toContain('Busy. Worth going back. Shady');
			expect(noted).not.toContain('..');
			await sendAt(token, at);
			expect(await db.select().from(schema.sheet_ask)).toEqual([]);
			const [r] = await db.select().from(schema.shift_report).where(eq(schema.shift_report.booking_key, key));
			expect(r).toMatchObject({ went: 'yes', signatures: 4, return_how: 'pickup' });
		});

		test('1.6 & P-9: Thanks screen More sheets button names next booked shift (top-up if delivered, else scheduling page anchor) and hides with none', async () => {
			await setup();
			const { token, key } = await devon();
			// Cancel Devon's pre-existing Monday shift so Devon has no next booked shift first.
			await db.update(schema.booking).set({ state: 'cancelled' }).where(and(eq(schema.booking.person_key, DEVON), eq(schema.booking.shift_key, 'shift:place:test plaza:2025-12-08:11:00-14:00')));
			dayAfter();
			await sendAt(token, `${rbase(token, key)}&${FULL}&step=check`);
			let thanks = await go(token, rbase(token, key));
			expect(text(thanks.body)).not.toContain('More sheets for');

			// Book a next shift without sheets delivered -> button names the shift and links to volunteer page at that shift.
			await placePerson(db, orgId, 'America/New_York', { personKey: DEVON, shiftKey: MARKET_NEXT, source: 'organizer', by: 'x' });
			const nextKey = (await bookingOf(DEVON, MARKET_NEXT)).source_key;
			thanks = await go(token, rbase(token, key));
			expect(text(thanks.body)).toContain('More sheets for Thu Dec 11');
			expect(thanks.body).toContain(`href="/v/${token}#shift-${encodeURIComponent(nextKey)}"`);

			// Once sheets are delivered for that next shift -> button links to its top-up request page.
			await db.insert(schema.sheet_run).values({ org_id: orgId, kind: 'delivery', person_key: DEVON, runner: 'Rowan Sample', date: '2025-12-06', sheets: 4, done_at: new Date('2025-12-06T12:00:00Z') });
			thanks = await go(token, rbase(token, key));
			expect(text(thanks.body)).toContain('More sheets for Thu Dec 11');
			expect(thanks.body).toContain(`href="/v/${token}/more?shift=${encodeURIComponent(nextKey)}"`);
		});

		test('Send pressed twice saves once, and Back after Send shows Thanks again', async () => {
			await setup();
			const { token, key } = await devon();
			await placePerson(db, orgId, 'America/New_York', { personKey: DEVON, shiftKey: MARKET_NEXT, source: 'organizer', by: 'x' });
			dayAfter();
			const at = `${rbase(token, key)}&went=yes&sig=4&back=pickup&blank=more&n=3&how=pickup&checked=ok&place=good&step=check`;
			expect((await sendAt(token, at)).thrown).toMatchObject({ status: 303 });
			const after = await counts();
			expect((await sendAt(token, at)).thrown).toMatchObject({ status: 303, location: rbase(token, key) });
			expect(await counts()).toEqual(after);
			// The browser's Back lands on Check and send's address: it shows Thanks, with no Send.
			const back = await go(token, at);
			expect(back.data.step).toBe('thanks');
			expect(back.body).not.toContain('?/send');
		});

		test('a tampered address: answers out of range read as unanswered, a step past the gap falls back, Send writes nothing', async () => {
			await setup();
			const { token, key } = await devon();
			dayAfter();
			const before = await counts();
			// Check and send with a bad count shows the Sheets step instead.
			let p = await go(token, `${rbase(token, key)}&went=yes&sig=-3&back=pickup&place=good&step=check`);
			expect(p.data.step).toBe('shift');
			p = await go(token, `${rbase(token, key)}&went=perhaps&step=place`);
			expect(p.data.step).toBe('shift');
			// Send with incomplete answers goes to the first gap, saying what is missing.
			const r = await sendAt(token, `${rbase(token, key)}&went=yes&sig=99999&back=pickup&place=good&step=check`);
			expect(r.thrown).toMatchObject({ status: 303 });
			const to = (r.thrown as { location: string }).location;
			expect(to).toContain('step=shift');
			expect(text((await go(token, to)).body)).toContain('Type how many signatures you got. A guess is fine.');
			expect(await counts()).toEqual(before);
			// Another person's booking, or none: not found.
			const theirs = (await bookingOf(BLAKE, MARKET_THU)).source_key;
			expect((await loadAt(token, `${rbase(token, theirs)}&${FULL}&step=check`)).thrown?.status).toBe(404);
			expect((await sendAt(token, `${rbase(token, theirs)}&${FULL}&step=check`)).thrown).toMatchObject({ status: 404 });
			expect((await loadAt(token, `/v/${token}/report`)).thrown?.status).toBe(404);
			expect(await counts()).toEqual(before);
		});

		test('Know a good place to petition? saves under Thanks, and only once the report is sent', async () => {
			await setup();
			const { token, key } = await devon();
			dayAfter();
			const placesAt = (path: string, form: Record<string, string>) => outcome(async () => report.actions.places((await ev(token, path.replace('/report?', '/report?/places&'), form)) as never));
			expect((await placesAt(rbase(token, key), { places: 'Library steps' })).returned).toMatchObject({ status: 400, data: { error: 'Send your answers first.' } });
			expect(await reportRow(key)).toBeUndefined();
			await sendAt(token, `${rbase(token, key)}&${FULL}&step=check`);
			expect((await placesAt(rbase(token, key), { places: 'Library steps' })).thrown).toMatchObject({ status: 303 });
			expect((await reportRow(key)).places).toBe('Library steps');
			const t = text((await go(token, `${rbase(token, key)}&saved=1`)).body);
			expect(t).toContain('Saved. Thank you.');
		});

		test('Send before the shift ends is refused with its words; a locked report is read only', async () => {
			await setup();
			const { token, key } = await devon();
			vi.setSystemTime(new Date('2025-12-05T17:00:00Z'));
			const early = await sendAt(token, `${rbase(token, key)}&${FULL}&step=check`);
			expect(early.returned).toMatchObject({ status: 400, data: { error: 'You can tell us how it went once the shift is over.' } });
			dayAfter();
			await db.update(schema.booking).set({ retriever: 'Alex Sample' }).where(eq(schema.booking.source_key, key));
			const p = await go(token, `${rbase(token, key)}&${FULL}&step=check`);
			expect(p.data.step).toBe('locked');
			expect(text(p.body)).toContain('Picked up. Thank you.');
			expect(p.body).not.toContain('<form');
			expect((await sendAt(token, `${rbase(token, key)}&${FULL}&step=check`)).returned).toMatchObject({ status: 400 });
			expect(await reportRow(key)).toBeUndefined();
		});

		test('the petition off: Your shift asks only Did you go, then The place', async () => {
			await setup();
			const { token, key } = await devon();
			await db.update(schema.org).set({ petition_on: false }).where(eq(schema.org.id, orgId));
			dayAfter();
			const own = await ownPage(token);
			expect(own.data.report?.line).toBe('It was Friday, December 5th, from 11 am to 2 pm. Send a short report.');
			expect(text(own.body)).toContain('Send shift report');
			const first = await go(token, rbase(token, key));
			expect(text(first.body)).toContain('Did you go to your shift?');
			expect(text(first.body)).not.toContain('How many signatures did you get?');
			const p = await go(token, `${rbase(token, key)}&went=yes&step=shift&go=next`);
			expect(p.data.step).toBe('place');
			await sendAt(token, `${rbase(token, key)}&went=yes&place=no&step=check`);
			const t = text((await go(token, rbase(token, key))).body);
			expect(t).not.toContain('I need more sheets');
			expect(t).not.toContain('signatures');
		});

		test('synced: Send queues the count for Signatures reported, and Status Went', async () => {
			await setup('synced');
			const { token, key } = await devon();
			dayAfter();
			expect((await sendAt(token, `${rbase(token, key)}&went=yes&sig=34&back=bring&checked=ok&place=good&step=check`)).thrown).toMatchObject({ status: 303 });
			expect(await reportRow(key)).toMatchObject({ signatures: 34, return_how: 'handover' });
			const writes = await db.select().from(schema.sheet_write);
			expect(writes.some((w) => w.cells['Signatures reported'] === '34' && w.cells.Status === 'Went')).toBe(true);
		});

		test('mirror: the follow-up is not found', async () => {
			await setup();
			const { token, key } = await devon();
			dayAfter();
			await db.update(schema.org).set({ mode: 'mirror' }).where(eq(schema.org.id, orgId));
			expect((await loadAt(token, rbase(token, key))).thrown?.status).toBe(404);
			expect((await sendAt(token, `${rbase(token, key)}&${FULL}&step=check`)).thrown).toMatchObject({ status: 404 });
			expect(await reportRow(key)).toBeUndefined();
		});

		test('fix round 1: a count of 0 leaves the count line out of Thanks; each choice group is named by its question', async () => {
			await setup();
			const { token, key } = await devon();
			await placePerson(db, orgId, 'America/New_York', { personKey: DEVON, shiftKey: MARKET_NEXT, source: 'organizer', by: 'x' });
			dayAfter();
			const first = await go(token, rbase(token, key));
			// Did you go is a fieldset named by its legend; the place fields are a group named by their line.
			expect(first.body).toMatch(/<fieldset[^>]*class="rq went[^"]*"[^>]*><legend[^>]*>Did you go to your shift\?<\/legend>/);
			expect(first.body).toContain('aria-labelledby="follow-l"');
			const sheets = await go(token, `${rbase(token, key)}&went=yes&step=shift`);
			expect(sheets.body).not.toContain('q-blank');
			expect((await go(token, `${rbase(token, key)}&went=yes&sig=0&blank=enough&step=place`)).body).toContain('aria-labelledby="q-place"');
			await sendAt(token, `${rbase(token, key)}&went=yes&sig=0&blank=enough&place=no&step=check`);
			const t = text((await go(token, rbase(token, key))).body);
			expect(t).not.toContain('0 signatures');
			expect(t).not.toContain("You'll hear from the team soon to schedule getting your signed sheets back.");
			expect(t).not.toContain('Schedule your signed sheets back:');
			expect(t).toContain('Your answer about Test Plaza helps us time the next shift there.');
		});

		test('no screen shows another volunteer', async () => {
			await setup();
			const { token, key } = await devon();
			dayAfter();
			for (const q of ['', `&${FULL}&step=shift`, `&${FULL}&step=sheets`, `&${FULL}&step=place`, `&${FULL}&step=check`]) {
				const { body, data } = await go(token, `${rbase(token, key)}${q}`);
				for (const other of ['Avery', 'Blake', 'Casey']) expect(body).not.toContain(other);
				expect(JSON.stringify(data)).not.toMatch(/Avery|Blake|Casey/);
			}
		});
	});
});

describe("a runner's own link: Sheet runs (spec 7, G11, G12, G14, C1, C3)", () => {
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
		devonRun = (await scoped.insert(schema.sheet_run, { kind: 'pickup', person_key: DEVON, runner: null, date: '2025-12-02', where_text: 'after 5 pm', assigned_by: DANA }))[0].id;
		averyRun = (await scoped.insert(schema.sheet_run, { kind: 'delivery', person_key: AVERY, runner: 'Casey Placeholder', runner_key: CASEY, date: '2025-12-04', sheets: 40, assigned_by: DANA }))[0].id;
	};
	afterEach(() => vi.useRealTimers());
	/** The pool on, and Dana asked the runners about Devon's pickup (spec 7). */
	const askDevon = async () => {
		await db.update(schema.org).set({ runner_pool: true }).where(eq(schema.org.id, orgId));
		await db.update(schema.sheet_run).set({ asked: true }).where(eq(schema.sheet_run.id, devonRun));
	};

	const ev = (token: string, path: string, form?: Record<string, string | string[]>) => eventFor(db, orgId, { params: { token }, path, form, signedOut: true });
	const page = async (personKey: string, query = '') => {
		const token = await personToken(db, orgId, personKey);
		const data = await mine.load((await ev(token, `/v/${token}${query}`)) as never);
		return { token, data, body: render(minePage as never, { props: { data, form: null } as never }).body };
	};
	const runsPage = (personKey: string, extra = '') => page(personKey, `?cal=runs${extra}`);
	const post = async (personKey: string, action: string, form: Record<string, string>, query = '') => {
		const token = await personToken(db, orgId, personKey);
		return outcome(async () => (mine.actions as Record<string, (e: never) => unknown>)[action]((await ev(token, `/v/${token}${query}`, form)) as never));
	};
	const runOf = async (id: string) => (await db.select().from(schema.sheet_run).where(eq(schema.sheet_run.id, id)))[0];
	const danaId = async () => (await db.select().from(schema.member).where(eq(schema.member.email, DANA)))[0].id;
	const RUNNER = ['Volunteer shifts', 'Sheet runs', "What you're carrying", 'Your sheet runs'];

	test('the switch: Volunteer shifts or Sheet runs with the count, for a runner only', async () => {
		await setup();
		const shifts = await page(CASEY);
		let words = text(shifts.body);
		expect(words).toContain('Volunteer shifts');
		expect(words).toContain('Sheet runs 1 yours');
		// The switch's keys set their own text colour (the "Whose runs" white-on-white fix).
		const calSwitch = elements(shifts.body, 'nav').find((n) => n.attrs['aria-label'] === 'Which calendar');
		const current = controls(calSwitch!.html).filter((c) => c.attrs['aria-current'] === 'page');
		expect(current.map((c) => c.text)).toEqual(['Volunteer shifts']);
		expect(current[0].attrs.href).toMatch(/^\/v\/[^/?]+$/);
		// Volunteer shifts is the normal page: no runs, no counts, no addresses of others.
		expect(words).not.toContain('Drop off 40');
		expect(words).not.toContain("What you're carrying");
		expect(words).toContain('Your shifts');
		// With the pool on, the count adds the runs asked of the runners.
		await askDevon();
		words = text((await page(CASEY)).body);
		expect(words).toContain('Sheet runs 1 yours, 1 asked');
		// A plain volunteer never sees the switch, runs, counts or addresses, whatever the address says.
		const plain = text((await page(BLAKE, '?cal=runs')).body);
		for (const h of RUNNER) expect(plain).not.toContain(h);
		expect(plain).not.toContain('Fixture Rd');
		expect(plain).not.toContain('Devon');
	});

	test('Sheet runs: what you carry, the amber band and the run calendar, a run with Call, Text, When and where, Done', async () => {
		await setup();
		const { body } = await runsPage(CASEY);
		const words = text(body);
		const at = ["What you're carrying", 'How many sheets do you have with you right now?', 'Your sheet runs', 'Thursday, December 4th'].map((h) => words.indexOf(h));
		expect(at.every((n) => n >= 0)).toBe(true);
		expect([...at].sort((a, b) => a - b)).toEqual(at);
		// Filled in from the ledger.
		const carry = Object.fromEntries(elements(body, 'input').filter((i) => i.attrs.type === 'number').map((i) => [i.attrs.name, i.attrs.value]));
		expect(carry).toMatchObject({ blank: '60', signed: '10' });
		expect(words).toContain('Bring the 10 signed sheets to Dana, the Petition Keeper, by Thu Dec 11.');
		expect(elements(body, 'h2').map((h) => h.text)).toContain('Your sheet runs');
		expect(words).toContain('Your organizer gives you each run. Pick a day to see yours.');
		// The calendar: amber, the run day a link with the run in its label.
		expect(elements(body, 'section').some((e) => e.attrs['aria-label'] === 'Sheet runs, December 2025')).toBe(true);
		expect(body).toMatch(/aria-label="Thu 4 December, 1 run for you"/);
		expect(body).toMatch(/aria-label="Fri 5 December, no runs for you"/);
		// The day's run: everything the runner needs, the volunteer's number only here.
		const day = text(body.slice(body.indexOf('aria-label="Runs on Thursday, December 4th"')));
		expect(day).toContain('Drop off Drop off 40 blank sheets for Avery');
		expect(day).toContain('100 Example St NW, 2B · Open in maps');
		expect(day).toContain('Assigned to you by Dana');
		expect(day).toContain('Needs 40. You have 60.');
		expect(day).toContain('Call Avery Text Avery 202 555 0101');
		expect(body).toContain('href="tel:2025550101"');
		expect(body).toContain('href="sms:2025550101"');
		expect(day).toContain('When and where (you can skip this)');
		expect(day).toContain("I can't do it");
		// The mockup's runs screen has no filled key: Done is a row key (review M2).
		expect(body).not.toContain('key-primary');
		const done = controls(body).find((c) => c.text === 'Done: I dropped them off');
		expect(done?.attrs.href).toContain('finish=');
		// Devon's pickup is nobody's yet and the pool is off: not on Casey's runs.
		expect(words).not.toContain('Devon');
		expect(words).not.toContain('Fixture Rd');
	});

	test('a day opens as a sheet over the calendar on a phone, and Close goes back', async () => {
		await setup();
		const { body, data } = await runsPage(CASEY, '&day=2025-12-04');
		// Not modal: the page stays in reach, so no aria-modal (final review M7).
		expect(body).toMatch(/<div class="sheet[^"]*" role="dialog" aria-label="Runs on Thursday, December 4th">/);
		expect(body).not.toContain('aria-modal');
		expect((data as unknown as { runner: { closeHref: string } }).runner.closeHref).toMatch(/\?cal=runs&month=2025-12$/);
		// Without a day in the address the sheet stays shut; the desktop still shows the first run day beside the calendar.
		expect((await runsPage(CASEY)).body).not.toContain('role="dialog"');
	});

	test('When and where: Save, then it reads as a line with Change, and the runner knows of the run', async () => {
		await setup();
		const sent = await post(CASEY, 'whenwhere', { run: averyRun, when: "Thu 9 am, at Avery's door" }, '?cal=runs&month=2025-12&day=2025-12-04');
		expect(sent.thrown).toMatchObject({ status: 303 });
		expect(decodeURIComponent((sent.thrown as { location: string }).location)).toMatch(/\?cal=runs&month=2025-12&day=2025-12-04&done=Saved\. Dana sees when and where\.$/);
		expect(await runOf(averyRun)).toMatchObject({ when_where: "Thu 9 am, at Avery's door", when_where_by: `volunteer:${CASEY}`, runner_knows: true });
		const { body } = await runsPage(CASEY);
		expect(text(body)).toContain("When and where: Thu 9 am, at Avery's door Change");
		expect(body).not.toContain(`id="side-when-${averyRun}"`);
		// Change opens the field again with the line in it.
		const open = (await runsPage(CASEY, `&day=2025-12-04&edit=${averyRun}`)).body;
		expect(open).toMatch(new RegExp(`id="side-when-${averyRun}" name="when" type="text"[^>]*value="Thu 9 am, at Avery's door"`));
		// An empty line is refused where it was typed.
		expect((await post(CASEY, 'whenwhere', { run: averyRun, when: ' ' })).returned).toMatchObject({ status: 400, data: { run: averyRun } });
	});

	test('How many sheets do you have: Update makes the ledger say what was typed', async () => {
		await setup();
		const sent = await post(CASEY, 'carry', { blank: '50', signed: '12' }, '?cal=runs');
		expect(decodeURIComponent((sent.thrown as { location: string }).location)).toContain('Saved. You have 50 blank and 12 signed sheets.');
		const { body } = await runsPage(CASEY);
		expect(body).toMatch(/id="carry-blank"[^>]*value="50"/);
		expect(body).toMatch(/id="carry-signed"[^>]*value="12"/);
		expect((await post(CASEY, 'carry', { blank: '', signed: '12' })).returned).toMatchObject({ status: 400, data: { error: 'Type both numbers.' } });
		// The same counts again: said as saved, and nothing written (review M5).
		const rows = (await db.select().from(schema.handoff)).length;
		const same = await post(CASEY, 'carry', { blank: '50', signed: '12' }, '?cal=runs');
		expect(decodeURIComponent((same.thrown as { location: string }).location)).toContain('Saved. You have 50 blank and 12 signed sheets.');
		expect((await db.select().from(schema.handoff)).length).toBe(rows);
		expect((await post(BLAKE, 'carry', { blank: '1', signed: '1' })).thrown).toMatchObject({ status: 403 });
	});

	test('Done on a drop-off asks the count with the plan filled in, logs it, and takes the sheets off the stock', async () => {
		await setup();
		const { body } = await runsPage(CASEY, `&finish=${averyRun}`);
		const words = text(body);
		expect(words).toContain('Dropped off for Avery');
		expect(words).toContain('How many blank sheets did you drop off?');
		expect(words).toContain('The planned number is filled in. Change it if it was different.');
		expect(body).toMatch(/id="run-count" name="sheets" type="number"[^>]*value="40"/);
		expect(body.match(/key-primary/g)?.length).toBe(1);
		expect(body).toMatch(/key-primary"><!---->Save</);
		// An empty count is refused with the mockup's words (review M3).
		expect((await post(CASEY, 'rundone', { run: averyRun, sheets: '' })).returned).toMatchObject({ status: 400, data: { error: 'Type a number. A guess is fine.' } });
		expect((await runOf(averyRun)).done_at).toBeNull();
		const done = await post(CASEY, 'rundone', { run: averyRun, sheets: '40' });
		expect(decodeURIComponent((done.thrown as { location: string }).location)).toContain('cal=runs&done=Saved. Avery has 40 sheets.');
		expect((await runOf(averyRun)).done_at).not.toBeNull();
		expect((await runsPage(CASEY)).body).toMatch(/id="carry-blank"[^>]*value="20"/);
		// Pressed again (A7): the same done page, nothing saved twice.
		const again = await post(CASEY, 'rundone', { run: averyRun, sheets: '40' });
		expect(decodeURIComponent((again.thrown as { location: string }).location)).toContain('cal=runs&done=Saved. Avery has 40 sheets.');
	});

	test('Done on a run given to someone else is refused and saves nothing', async () => {
		await setup();
		await db.update(schema.sheet_run).set({ runner: 'Devon Testwell', runner_key: DEVON }).where(eq(schema.sheet_run.id, averyRun));
		const r = await post(CASEY, 'rundone', { run: averyRun, sheets: '40' });
		expect(r.returned).toMatchObject({ status: 400, data: { error: 'That run is not yours any more, or it is already done. Nothing was saved.' } });
		expect((await runOf(averyRun)).done_at).toBeNull();
	});

	test("an asked run: dashed, I'll call them, then it is Casey's; Done asks the signed sheets only (B3)", async () => {
		await setup();
		await askDevon();
		let body = (await runsPage(CASEY, '&day=2025-12-02')).body;
		expect(body).toMatch(/aria-label="Tue 2 December, 1 asked of the runners"/);
		let day = text(body.slice(body.indexOf('aria-label="Runs on Tuesday, December 2nd"')));
		expect(day).toContain('Dana asked the runners');
		// The mockup's asked run: what, when, then "part · near street" (review M4).
		expect(day).toContain('Pick up signed sheets After a shift, from Tuesday, Dec 2nd Southwest · near Fixture Rd SW');
		expect(day).toContain("I'll call them");
		// Only the street until it is Casey's: no name, no house number, no phone.
		expect(day).not.toContain('Devon');
		expect(day).not.toContain('9 Fixture');
		expect(body).not.toContain('tel:2025550104');
		const took = await post(CASEY, 'takerun', { run: devonRun }, '?cal=runs&day=2025-12-02');
		expect(decodeURIComponent((took.thrown as { location: string }).location)).toContain("It's yours. Devon's number and address are on the run now.");
		expect(await runOf(devonRun)).toMatchObject({ runner: 'Casey Placeholder', runner_key: CASEY });
		body = (await runsPage(CASEY, '&day=2025-12-02')).body;
		day = text(body.slice(body.indexOf('aria-label="Runs on Tuesday, December 2nd"')));
		expect(day).toContain('Pick up signed sheets from Devon');
		expect(day).toContain('9 Fixture Rd SW');
		expect(body).toContain('href="tel:2025550104"');
		expect(text((await runsPage(CASEY, `&finish=${devonRun}`)).body)).toContain('How many signed sheets did you get? A guess is fine.');
		// A signature count sent anyway is not stored.
		const done = await post(CASEY, 'rundone', { run: devonRun, sheets: '5', signatures: '30' });
		expect(decodeURIComponent((done.thrown as { location: string }).location)).toContain("Saved. You're carrying 15 signed sheets.");
		expect(await runOf(devonRun)).toMatchObject({ taken: 5, signatures: null });
		expect(text((await runsPage(CASEY)).body)).toContain('Bring the 15 signed sheets to Dana, the Petition Keeper');
		// With no keeper on file, the Petition Keeper.
		await db.update(schema.org).set({ drop_spots: [] }).where(eq(schema.org.id, orgId));
		expect(text((await runsPage(CASEY)).body)).toContain('Bring the 15 signed sheets to the Petition Keeper by');
	});

	test('blank sheets back read as blank, and Done puts them in the runner stock, never signed custody (F1 fix I1)', async () => {
		await setup();
		const scoped = forOrg(db, orgId);
		await scoped.insert(schema.handoff, { source_key: 'app:devon-blank', source_row: 0, person_key: DEVON, date: '2025-12-01', what_happened: 'Blank sheets delivered', sheets: 6 });
		const blankRun = (await scoped.insert(schema.sheet_run, { kind: 'pickup', blank: true, person_key: DEVON, runner: 'Casey Placeholder', runner_key: CASEY, date: '2025-12-02', sheets: 6, assigned_by: DANA }))[0].id;
		const body = (await runsPage(CASEY, '&day=2025-12-02')).body;
		const day = text(body.slice(body.indexOf('aria-label="Runs on Tuesday, December 2nd"')));
		expect(day).toContain('Pick up 6 blank sheets from Devon');
		expect(day).not.toContain('signed sheets from Devon');
		expect(text((await runsPage(CASEY, `&finish=${blankRun}`)).body)).toContain('How many blank sheets did you get?');
		const done = await post(CASEY, 'rundone', { run: blankRun, sheets: '6' });
		expect(decodeURIComponent((done.thrown as { location: string }).location)).toContain('Saved. You have 66 blank sheets.');
		expect(await runOf(blankRun)).toMatchObject({ taken: 6, flag: null });
		const rows = await scoped.select(schema.handoff);
		expect(rows.filter((h) => h.person_key === DEVON && h.what_happened === 'Signed sheets with runner')).toEqual([]);
		const { sheetsOutFrom, runnerStock } = await import('../../src/lib/schedule/handoffs');
		expect(sheetsOutFrom(rows.filter((h) => h.person_key === DEVON))).toBe(0);
		expect(runnerStock(rows, CASEY)).toBe(66);
	});

	test('a run from last month is Still to do above the calendar, and can be finished and given back (review I1, M1)', async () => {
		await setup();
		await db.update(schema.sheet_run).set({ date: '2025-11-26' }).where(eq(schema.sheet_run.id, averyRun));
		const late = (await forOrg(db, orgId).insert(schema.sheet_run, { kind: 'pickup', person_key: BLAKE, runner: 'Casey Placeholder', runner_key: CASEY, date: '2025-11-28', assigned_by: DANA }))[0].id;
		let { body } = await runsPage(CASEY);
		let words = text(body);
		expect(words).toContain('Sheet runs 2 yours');
		const still = text(body.slice(body.indexOf('aria-label="Still to do"'), body.indexOf('Your sheet runs')));
		expect(still).toContain('Drop off Due Wednesday, Nov 26th Drop off 40 blank sheets for Avery');
		expect(still).toContain('Pick up Due Friday, Nov 28th Pick up signed sheets from Blake');
		expect(words.indexOf('Still to do')).toBeLessThan(words.indexOf('Your sheet runs'));
		// Done from there: the count screen, then Save.
		const href = body.match(new RegExp(`href="([^"]*finish=${averyRun})"`))![1].replace(/&amp;/g, '&');
		expect(text((await page(CASEY, href.slice(href.indexOf('?')))).body)).toContain('Dropped off for Avery');
		expect((await post(CASEY, 'rundone', { run: averyRun, sheets: '40' }, '?cal=runs')).thrown).toMatchObject({ status: 303 });
		expect((await runOf(averyRun)).done_at).not.toBeNull();
		// I can't do it from there: back to Dana.
		const back = await post(CASEY, 'cantdo', { run: late }, '?cal=runs');
		expect(decodeURIComponent((back.thrown as { location: string }).location)).toContain("Done. Dana gets Fri 28 Nov's run for Blake back to give to someone else.");
		({ body } = await runsPage(CASEY));
		words = text(body);
		expect(words).not.toContain('Still to do');
		// An asked pickup past its day stays takeable there, with the pool on.
		await askDevon();
		await db.update(schema.sheet_run).set({ date: '2025-11-30' }).where(eq(schema.sheet_run.id, devonRun));
		({ body } = await runsPage(CASEY));
		const asked = text(body.slice(body.indexOf('aria-label="Still to do"'), body.indexOf('Your sheet runs')));
		expect(asked).toContain("Pick up Due Sunday, Nov 30th Dana asked the runners Pick up signed sheets After a shift, from Sunday, Nov 30th Southwest · near Fixture Rd SW I'll call them");
		expect(text(body)).toContain('Sheet runs 0 yours, 1 asked');
	});

	test('with the pool off an unassigned run shows to no runner and cannot be taken', async () => {
		await setup();
		await db.update(schema.sheet_run).set({ asked: true }).where(eq(schema.sheet_run.id, devonRun));
		expect(text((await runsPage(CASEY, '&day=2025-12-02')).body)).not.toContain("I'll call them");
		expect((await post(CASEY, 'takerun', { run: devonRun })).returned).toMatchObject({ status: 400 });
		expect((await runOf(devonRun)).runner).toBeNull();
	});

	test("I can't do it hands the run back to the organizer who gave it, by name", async () => {
		await setup();
		const r = await post(CASEY, 'cantdo', { run: averyRun }, '?cal=runs&day=2025-12-04');
		expect(decodeURIComponent((r.thrown as { location: string }).location)).toContain("Done. Dana gets Thu 4 Dec's run for Avery back to give to someone else.");
		expect(await runOf(averyRun)).toMatchObject({ runner: null, runner_key: null });
		expect(text((await page(CASEY)).body)).toContain('Sheet runs 0 yours');
	});

	test('a called-off delivery shows on Sheet runs with no keys', async () => {
		await setup();
		await db.update(schema.sheet_run).set({ flag: 'cancelled' }).where(eq(schema.sheet_run.id, averyRun));
		const words = text((await runsPage(CASEY)).body);
		expect(words).toContain('This run is off. Keep the 40 sheets for another run.');
		expect(words).toContain('No runs for you right now.');
	});

	test('a picked shift leads, else report due, then I got them, then the open spots; Sheet runs has no filled key', async () => {
		expect(primaryKey({ reportDue: true, deliveryDue: true, runDue: true, picked: true })).toBe('spots');
		expect(primaryKey({ reportDue: true, deliveryDue: true, runDue: true })).toBe('report');
		expect(primaryKey({ reportDue: false, deliveryDue: true, runDue: true })).toBe('got-them');
		expect(primaryKey({ reportDue: false, deliveryDue: false, runDue: true })).toBe('done');
		expect(primaryKey({ reportDue: false, deliveryDue: false, runDue: false })).toBe('spots');
		await setup();
		// Casey is waiting on sheets due today: I got them leads Volunteer shifts; Done still leads Sheet runs.
		await forOrg(db, orgId).insert(schema.sheet_run, { kind: 'delivery', person_key: CASEY, runner: 'Devon Testwell', runner_key: DEVON, date: '2025-12-02', sheets: 20 });
		let body = (await page(CASEY)).body;
		expect(body.match(/key-primary/g)?.length).toBe(1);
		expect(body).toMatch(/key-primary"><!---->I got them</);
		// Sheet runs has none (the mockup, review M2).
		body = (await runsPage(CASEY)).body;
		expect(body).not.toContain('key-primary');
	});

	test('a short run names the Petition Keeper', async () => {
		await setup();
		await db.update(schema.handoff).set({ sheets: 30 }).where(eq(schema.handoff.source_key, 'app:stock'));
		expect(text((await runsPage(CASEY)).body)).toContain('Needs 40. You have 30. Get 10 more from Dana first.');
	});

	test('a stock never logged is left empty, never a negative count', async () => {
		await setup();
		await db.delete(schema.handoff).where(eq(schema.handoff.source_key, 'app:stock'));
		await forOrg(db, orgId).insert(schema.sheet_run, { kind: 'delivery', person_key: DEVON, runner: 'Casey Placeholder', runner_key: CASEY, date: '2025-12-05', sheets: 25 });
		expect((await post(CASEY, 'rundone', { run: averyRun, sheets: '40' })).thrown).toMatchObject({ status: 303 });
		const { body } = await runsPage(CASEY, '&day=2025-12-05');
		expect(body).toMatch(/id="carry-blank"[^>]*value=""/);
		const words = text(body);
		expect(words).toContain('Needs 25.');
		expect(words).not.toContain('You have 0');
		expect(words).not.toMatch(/-\d+ /);
		expect(words).not.toContain('Use sheets from my stock');
	});

	test("Use sheets from my stock is on Sheet runs, for the runner's own shift", async () => {
		await setup();
		const booking = (await db.select().from(schema.booking).where(eq(schema.booking.person_key, CASEY))).find((b) => b.state !== 'cancelled')!;
		expect(text((await page(CASEY)).body)).not.toContain('Use sheets from my stock');
		expect(text((await runsPage(CASEY)).body)).toContain('Use sheets from my stock');
		const r = await post(CASEY, 'fromstock', { booking: booking.source_key, sheets: '15' }, '?cal=runs');
		expect(decodeURIComponent((r.thrown as { location: string }).location)).toContain('cal=runs&done=Saved. 15 sheets from your stock for your shift.');
		expect((await runsPage(CASEY)).body).toMatch(/id="carry-blank"[^>]*value="45"/);
	});

	test("Your sheets (G14): the giver, the badge, I got them; They haven't come from the run's date on", async () => {
		await setup();
		let words = text((await page(AVERY)).body);
		expect(words).toContain('Your sheets for Thursday');
		expect(words).toContain('Casey');
		expect(words).toContain('40 sheets Thu Dec 4 to 100 Example St NW');
		expect(words).toContain('I got them');
		expect(words).not.toContain("They haven't come");
		// Avery is no runner: no switch, and nothing of Casey's but the first name.
		expect(words).not.toContain('Sheet runs');
		expect(words).not.toContain('202-555-0103');
		// A day early: refused.
		expect((await post(AVERY, 'notcome', { run: averyRun })).returned).toMatchObject({ status: 400 });
		await db.update(schema.sheet_run).set({ date: '2025-12-02' }).where(eq(schema.sheet_run.id, averyRun));
		const { body } = await page(AVERY);
		expect(text(body)).toContain("They haven't come");
		// G21: with no report due, I got them is the one filled key.
		expect(body.match(/key-primary/g)?.length).toBe(1);
		expect(body).toMatch(/key-primary"><!---->I got them</);
		expect(body).toMatch(/<button class="textlink[^"]*">They haven't come<\/button>/);
		expect((await post(AVERY, 'notcome', { run: averyRun })).thrown).toMatchObject({ status: 303 });
		expect((await runOf(averyRun)).flag).toBe('not_come');
		words = text((await page(AVERY)).body);
		expect(words).toContain('Thanks, we told your organizer.');
		expect(words).toContain('They came after all');
		// The runner sees a line on the run.
		expect(text((await runsPage(CASEY)).body)).toContain("Avery says the sheets haven't come. If you delivered them, press Done and your organizer sees both.");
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
		await askDevon();
		await db.update(schema.person).set({ can_run_sheets: true }).where(eq(schema.person.source_key, BLAKE));
		expect((await post(CASEY, 'takerun', { run: devonRun })).thrown).toMatchObject({ status: 303 });
		const old = await runnerTokenFor(db, orgId, devonRun);
		const personTokens = async (key: string) => (await db.select().from(schema.token).where(eq(schema.token.person_key, key))).filter((x) => x.kind === 'person').length;
		// Casey's link goes to Casey's own link while Casey has the run.
		expect((await outcome(async () => oldRunner.load((await ev(old, `/r/${old}`)) as never))).thrown).toMatchObject({
			status: 303,
			location: `/v/${await personToken(db, orgId, CASEY)}`
		});
		// Casey gives it back, it is still asked, and Blake takes it: the old link is turned off, and goes nowhere near Blake.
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

	test('a recommendation is an item on Updates, and its keys work (G18)', async () => {
		await setup();
		await askDevon();
		await db.update(schema.person).set({ can_run_sheets: true }).where(eq(schema.person.source_key, AVERY));
		const { recommend } = await import('../../src/lib/server/app/runner');
		expect(await recommend(db, orgId, CASEY, devonRun, { personKey: AVERY }, 'Lives on Mock Ave.')).toMatchObject({ ok: true });
		const load = async () => (await updates.load((await eventFor(db, orgId, { memberId: await danaId(), path: '/updates' })) as never)) as unknown as { groups: { rows: { id: string; words: string; actions: { label: string; post?: string; fields?: Record<string, string> }[] }[] }[] };
		const item = () => load().then((d) => d.groups.flatMap((g) => g.rows).find((r) => r.id.startsWith('run-suggested:')));
		const it = await item();
		expect(it!.words).toBe('Casey recommends Avery Example for Devon\'s pickup, today after 5 pm. "Lives on Mock Ave."');
		expect(it!.actions.map((a) => a.label)).toEqual(['Make Avery the runner', 'Call Avery', 'Not now']);
		const e = await eventFor(db, orgId, { memberId: await danaId(), path: '/updates', form: { ...it!.actions[0].fields!, back: '/updates' } });
		expect((await outcome(() => updates.actions.suggestion(e as never))).thrown).toMatchObject({ status: 303 });
		// The member who pressed it gave the run (spec 7), and it is no longer asked of everyone.
		const given = await runOf(devonRun);
		expect(given).toMatchObject({ runner_key: AVERY, asked: false });
		expect(given.assigned_by).toMatch(/@example\.org$/);
		expect(await item()).toBeUndefined();
	});

	test('M16: Your sheets sits above Your shifts, banded, with the giver line and the sheet badge', async () => {
		await setup();
		const { body } = await page(AVERY);
		const words = text(body);
		expect(words.indexOf('Your sheets for Thursday')).toBeGreaterThan(-1);
		expect(words.indexOf('Your sheets for Thursday')).toBeLessThan(words.indexOf('Your shifts'));
		expect(elements(body, 'h2').map((h) => h.text)).toContain('Your sheets for Thursday');
		const band = words.slice(words.indexOf('Your sheets for Thursday'), words.indexOf('Your shifts'));
		expect(band).toContain('Casey brings them');
		// The sheet badge: the count, then what it is.
		expect(band).toMatch(/\b40 sheets\b/);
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
		// B7 (2026-12-12): a named runner reads as scheduled, in the volunteer's words and with no date.
		expect(card()).toContain('Drop-off is scheduled.');
		expect(card()).not.toContain('Casey');
		expect(card()).not.toContain('We will contact you to make sure you have sheets.');
		await db.update(schema.sheet_run).set({ date: '2025-12-02' }).where(eq(schema.sheet_run.id, averyRun));
		expect((await post(AVERY, 'gotblank', { run: averyRun })).thrown).toMatchObject({ status: 303 });
		words = text((await page(AVERY)).body);
		expect(card()).toContain('You have your petition sheets. Bring them to your shift, with a pen.');
		expect(card()).toContain('Booked, sheets in hand');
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

	test('synced and mirror own links show no Sheet runs, and no run action reaches a run', async () => {
		await setup('synced');
		await db.update(schema.org).set({ runner_pool: true }).where(eq(schema.org.id, orgId));
		const words = text((await page(CASEY, '?cal=runs')).body);
		for (const h of RUNNER) expect(words).not.toContain(h);
		for (const action of ['takerun', 'cantdo', 'whenwhere', 'carry', 'rundone']) expect((await post(CASEY, action, { run: averyRun, blank: '1', signed: '1', when: 'x' })).thrown).toMatchObject({ status: 404 });
		// Mirror: the own link is not found at all, and no action reaches a run.
		await setup('mirror');
		expect((await outcome(() => page(CASEY))).thrown).toMatchObject({ status: 404 });
		expect((await post(CASEY, 'takerun', { run: devonRun })).thrown).toMatchObject({ status: 404 });
		expect((await runOf(devonRun)).runner).toBeNull();
	});
});

describe('synced volunteer booking race and immediate new-row availability on /v/[token]', () => {
	const CASEY = 'email:casey@example.org';
	const PLAZA_EARLY = 'shift:place:test plaza:2025-12-05:07:00-08:00';
	const PLAZA_LATE = 'shift:place:test plaza:2025-12-05:16:00-18:00';

	async function setupSynced() {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2025-12-02T15:00:00Z'));
		const wb = synced();
		db = await testDb();
		held.db = db;
		const g = sheetsHolding(wb, compute);
		orgId = await seededGroup(db, shown(g.wb, compute));
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		// Mark Test Plaza so Priorities don't interfere with finding shifts, and keep Onboarding on file.
		await db.insert(schema.member).values({ org_id: orgId, email: 'org@example.org', role: 'organizer', sees_private: true });
		return { g, cleanup: () => vi.useRealTimers() };
	}

	async function orgMemberId() {
		return (await forOrg(db, orgId).select(schema.member))[0].id;
	}

	test('Bug 1: a new open Shifts row with no hidden ID appears on /v/[token] right after a single runRead', async () => {
		const { g, cleanup } = await setupSynced();
		try {
			const locHeaders = g.wb['Locations'][0] as string[];
			g.wb['Locations'].push(locHeaders.map((c) => ({ Location: 'Mock Park', Quadrant: 'NE', Days: 'Sat', 'People wanted per shift': 1 }[c] ?? null)));
			const grid = g.wb['Shifts'];
			const h = grid[0] as string[];
			const fresh = h.map((c) => ({
				Date: asTyped(dateCell('2025-12-06')),
				Start: clockCell('14:00'),
				End: clockCell('16:00'),
				Time: '=TIME',
				Location: 'Mock Park',
				Spots: '=SPOTS(1)',
				ID: ''
			}[c] ?? null));
			grid.push(fresh);

			expect((await runRead(db, orgId, new Date('2025-12-02T15:01:00Z'), g.fetch, { token: googleToken })).ok).toBe(true);
			const token = await personToken(db, orgId, CASEY);
			const ev = await eventFor(db, orgId, { params: { token }, path: `/v/${token}?day=2025-12-06`, signedOut: true });
			const body = render(minePage as never, { props: { data: await mine.load(ev as never), form: null } as never }).body;
			expect(text(body)).toContain('Mock Park');
			expect(text(body)).toContain('Pick this shift');
		} finally {
			cleanup();
		}
	});

	test('Bug 2 part 1: pre-check declines a filled single row with JUST_TAKEN, picks another open row when present, and falls back when sheet is unreachable', async () => {
		const { g, cleanup } = await setupSynced();
		try {
			const grid = g.wb['Shifts'];
			const h = grid[0] as string[];
			const token = await personToken(db, orgId, CASEY);
			const postBook = async (shiftKey: string) => {
				const ev = await eventFor(db, orgId, { params: { token }, path: `/v/${token}`, form: { pick: shiftKey }, signedOut: true });
				return outcome(() => mine.actions.book(ev as never));
			};

			// 1. Only open row on PLAZA_EARLY was filled in the sheet -> "Just taken. Pick another." and never booked.
			grid.find((r) => r[h.indexOf('ID')] === 'open2')![h.indexOf('Volunteer')] = 'Avery Example';
			held.writer = g.writer;
			const refused = await postBook(PLAZA_EARLY);
			expect(refused.thrown).toMatchObject({ status: 303 });
			const refusedLoc = String((refused.thrown as { location: string }).location);
			expect(decodeURIComponent(refusedLoc)).toContain(JUST_TAKEN);
			expect(decodeURIComponent(refusedLoc)).not.toContain(PLAZA_EARLY);
			const refusedEv = await eventFor(db, orgId, { params: { token }, path: refusedLoc, signedOut: true });
			const refusedBody = text(render(minePage as never, { props: { data: await mine.load(refusedEv as never), form: null } as never }).body);
			expect(refusedBody).toContain(JUST_TAKEN);
			expect(refusedBody).not.toContain("You're booked");
			const heldEarly = (await db.select().from(schema.booking).where(and(eq(schema.booking.person_key, CASEY), eq(schema.booking.shift_key, PLAZA_EARLY))));
			expect(heldEarly).toHaveLength(0);

			// 2. First open row on PLAZA_LATE (open1) was filled in the sheet, but open3 is still open -> books open3.
			grid.find((r) => r[h.indexOf('ID')] === 'open1')![h.indexOf('Volunteer')] = 'Blake Sample';
			const pickedSecond = await postBook(PLAZA_LATE);
			expect(pickedSecond.thrown).toMatchObject({ status: 303 });
			expect(String((pickedSecond.thrown as { location: string }).location)).toContain('done=');
			const [bookedLate] = await db.select().from(schema.booking).where(and(eq(schema.booking.person_key, CASEY), eq(schema.booking.shift_key, PLAZA_LATE)));
			expect(bookedLate).toMatchObject({ state: 'booked', sheet_id: 'open3' });

			// 3. Sheet unreachable (unset service account / held.writer = null) -> still books and queues cleanly.
			held.writer = null;
			const blakeToken = await personToken(db, orgId, BLAKE);
			grid.find((r) => r[h.indexOf('ID')] === 'open2')![h.indexOf('Volunteer')] = '';
			const evUnreachable = await eventFor(db, orgId, { params: { token: blakeToken }, path: `/v/${blakeToken}`, form: { pick: PLAZA_EARLY }, signedOut: true });
			const queued = await outcome(() => mine.actions.book(evUnreachable as never));
			expect(String((queued.thrown as { location: string }).location)).toContain('done=');
			const [blakeEarly] = await db.select().from(schema.booking).where(and(eq(schema.booking.person_key, BLAKE), eq(schema.booking.shift_key, PLAZA_EARLY)));
			expect(blakeEarly).toMatchObject({ state: 'booked' });
		} finally {
			cleanup();
		}
	});

	test('Bug 2 part 2: when a held write is dropped by a read, Updates, Problems, and /v/[token] surface it and dismiss works without writing on GET', async () => {
		const { g, cleanup } = await setupSynced();
		try {
			const grid = g.wb['Shifts'];
			const h = grid[0] as string[];
			const token = await personToken(db, orgId, CASEY);
			// Fill open2 in the sheet while pre-check is unreachable so Casey gets booked -> queued write is held by writeRow.
			grid.find((r) => r[h.indexOf('ID')] === 'open2')![h.indexOf('Volunteer')] = 'Avery Example';
			held.writer = {
				checkRow: async () => ({ ok: false as const, why: 'google-error' as const }),
				writeRow: g.writer.writeRow,
				appendRow: g.writer.appendRow
			};
			const evBook = await eventFor(db, orgId, { params: { token }, path: `/v/${token}`, form: { pick: PLAZA_EARLY }, signedOut: true });
			const booked = await outcome(() => mine.actions.book(evBook as never));
			const bookedUrl = new URL(String((booked.thrown as { location: string }).location), 'http://localhost');
			expect(bookedUrl.searchParams.getAll('done')).toContain(PLAZA_EARLY);

			// Next read drops Casey's held booking.
			expect((await runRead(db, orgId, new Date('2025-12-02T15:05:00Z'), g.fetch, { token: googleToken })).ok).toBe(true);

			// Organizers see it on Updates and Problems (no sheet cell values like Avery Example).
			const mId = await orgMemberId();
			const upData = (await updates.load((await eventFor(db, orgId, { memberId: mId, path: '/updates' })) as never)) as unknown as {
				groups: { kind: string; heading: string; rows: { id: string; words: string }[] }[];
			};
			const wbGroup = upData.groups.find((gr) => gr.kind === 'workbook' && gr.heading.startsWith('Changes not saved to the workbook'));
			expect(wbGroup?.rows.some((r) => r.id.startsWith('write-dropped:') && r.words.includes('Shifts row') && !r.words.includes('Avery'))).toBe(true);

			const probData = (await problemsLoad((await eventFor(db, orgId, { memberId: mId, path: '/home/problems' })) as never)) as unknown as {
				writes: { tab: string; row?: number; words: string }[];
			};
			expect(probData.writes.some((r) => r.tab === 'Shifts' && r.words.includes('The booking was dropped when the workbook was read.'))).toBe(true);

			// Volunteer page renders the dropped notice using the volunteer's own shift day/place, and GET never clears it.
			const getBody = async () => {
				const ev = await eventFor(db, orgId, { params: { token }, path: `/v/${token}`, signedOut: true });
				return render(minePage as never, { props: { data: await mine.load(ev as never), form: null } as never }).body;
			};
			const expected = 'Your spot on Friday, Dec 5th at Test Plaza was taken in the sheet before it saved. Pick another.';
			expect(text(await getBody())).toContain(expected);
			expect(text(await getBody())).toContain(expected);

			// Dismiss POST clears it.
			const evDismiss = await eventFor(db, orgId, { params: { token }, path: `/v/${token}?/dismissnotice`, form: {}, signedOut: true });
			const dismissed = await outcome(() => mine.actions.dismissnotice(evDismiss as never));
			expect(dismissed.thrown).toMatchObject({ status: 303, location: `/v/${token}` });
			expect(text(await getBody())).not.toContain(expected);
		} finally {
			cleanup();
		}
	});
});
