import { and, eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { render } from 'svelte/server';
import * as schema from '../../src/lib/server/db/schema';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { makeWorkbook } from '../fixtures/workbook';
import { eventFor, jar, outcome } from '../helpers/event';
import { moveOver } from '../../src/lib/server/app/settings';
import { personToken } from '../../src/lib/server/app/tokens';
import { picksQuery } from '../../src/lib/schedule/picks';

// The booking's drop-off note stays out of every address, and the Booked screen says only what is true now
// (live test, 2026-12-11). Made-up rows and a made-up note only.
const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));
import * as own from '../../src/routes/(public)/v/[token]/+page.server';
import ownPage from '../../src/routes/(public)/v/[token]/+page.svelte';
import * as more from '../../src/routes/(public)/v/[token]/more/+page.server';

type Db = Awaited<ReturnType<typeof testDb>>;
const DEVON = 'email:devon@example.org';
const PLAZA_FRI = 'shift:place:test plaza:2025-12-05:11:00-14:00';
const MARKET_NEXT = 'shift:place:example market:2025-12-11:09:00-12:00';
const NOTE = 'Gate code 4417, blue door';
const STALE = "won't be confirmed until someone contacts";
const text = (body: string) => body.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<!--[^>]*-->/g, '').replace(/<[^>]*>/g, ' ').replace(/&#39;/g, "'").replace(/\s+/g, ' ');
const enc = (v: string) => new URLSearchParams({ v }).toString().slice(2);
const unescape = (v: string) => v.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

let db: Db;
let orgId: string;
let cookies: ReturnType<typeof jar>;
let logged: unknown[][];

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2025-12-02T15:00:00Z'));
	logged = [];
	for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) vi.spyOn(console, level).mockImplementation((...args: unknown[]) => void logged.push(args));
	db = await testDb();
	held.db = db;
	orgId = await seededGroup(db, makeWorkbook());
	await moveOver(db, orgId, new Date());
	await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
	// One browser: the same cookie jar across every request of a test.
	cookies = jar();
});
afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

const ev = async (token: string, path: string, form?: Record<string, string | string[]>) => {
	const e = (await eventFor(db, orgId, { params: { token }, path, form, signedOut: true })) as unknown as { cookies: unknown };
	e.cookies = cookies;
	return e as never;
};
const page = async (token: string, path: string) => {
	const data = await own.load(await ev(token, path));
	return { data, body: render(ownPage as never, { props: { data, form: null } as never }).body };
};
const press = async (token: string, name: 'sheets' | 'book', form: Record<string, string | string[]>) => {
	const r = await outcome(async () => own.actions[name](await ev(token, `/v/${token}`, form)));
	expect(r.thrown).toMatchObject({ status: 303 });
	return (r.thrown as { location: string }).location;
};
const bookingOf = async (personKey: string, shiftKey: string) =>
	(await db.select().from(schema.booking).where(and(eq(schema.booking.person_key, personKey), eq(schema.booking.shift_key, shiftKey))))[0];

/** Every address a rendered page can send the browser to: links, form actions, button formactions, a meta refresh. */
const addressesIn = (body: string) => [...body.matchAll(/\b(?:href|action|formaction|content|src)="([^"]*)"/g)].map((m) => unescape(m[1]));
/** Every string in the page data that is an address (starts with / or ?). */
const addressesInData = (data: unknown): string[] => {
	if (typeof data === 'string') return /^[/?]/.test(data) ? [data] : [];
	if (Array.isArray(data)) return data.flatMap(addressesInData);
	if (data && typeof data === 'object') return Object.values(data).flatMap(addressesInData);
	return [];
};
/** Fails when any address carries the note, raw or encoded, or an `instructions` parameter. */
const noNoteIn = (addresses: string[]) => {
	for (const a of addresses) {
		expect(a).not.toContain('instructions=');
		expect(a).not.toContain('deliverTo=');
		expect(decodeURIComponent(a.replace(/\+/g, ' '))).not.toContain(NOTE);
		expect(decodeURIComponent(a.replace(/\+/g, ' '))).not.toContain('99 Cedar St');
		expect(a).not.toContain('4417');
	}
};
/** The fields a no-script browser sends from the form whose action is `action`: its hidden inputs. */
const hiddenFields = (body: string, action: string) => {
	const form = body.match(new RegExp(`<form[^>]*action="${action.replace(/[?/]/g, (c) => `\\${c}`)}"[^>]*>([\\s\\S]*?)</form>`))![1];
	const out: Record<string, string[]> = {};
	for (const m of form.matchAll(/<input type="hidden" name="([^"]*)" value="([^"]*)"/g)) (out[m[1]] ??= []).push(unescape(m[2]));
	return out;
};

describe('the drop-off note never rides in an address (2026-12-11)', () => {
	test('with the questions open, the Sheets step form posts, so its note goes in the body', async () => {
		const token = await personToken(db, orgId, DEVON);
		const closed = await page(token, `/v/${token}?pick=${enc(PLAZA_FRI)}&step=sheets`);
		// Before I need sheets is pressed there is no note box, and the form may stay a GET.
		expect(closed.body).not.toContain('name="instructions"');
		expect(closed.body).not.toContain('name="deliverTo"');
		const open = await page(token, `/v/${token}?pick=${enc(PLAZA_FRI)}&step=sheets&want=need`);
		const form = open.body.match(/<form[^>]*class="sheets[^"]*"[^>]*>[\s\S]*?<\/form>/)![0];
		expect(form).toContain('name="deliverTo"');
		expect(form).toContain('value="400 Example St SW, 20024"');
		expect(form).toContain('name="instructions"');
		expect(form).toMatch(/^<form[^>]*method="POST"/);
		expect(form).toMatch(/^<form[^>]*action="\?\/sheets"/);
		// No key in it turns the post back into a GET.
		expect(form).not.toMatch(/formmethod="get"/i);
	});

	test('edited Drop-off address rides in the cookie and saves on Book without touching GET URLs', async () => {
		const token = await personToken(db, orgId, DEVON);
		const seen: string[] = [];
		const toCheck = await press(token, 'sheets', {
			step: 'check',
			pick: [PLAZA_FRI],
			want: 'need',
			buddy: 'no',
			n: '3',
			how: 'dropoff',
			deliverTo: ' 99 Cedar St ',
			instructions: NOTE
		});
		seen.push(toCheck);
		const check = await page(token, toCheck);
		const fields = hiddenFields(check.body, '?/book');
		expect(fields.deliverTo).toEqual(['99 Cedar St']);
		expect(fields.instructions).toEqual([NOTE]);
		seen.push(...addressesIn(check.body), ...addressesInData(check.data));
		const sheets = await page(token, (check.data as { changeSheetsHref: string }).changeSheetsHref);
		expect(sheets.body).toContain('value="99 Cedar St"');
		seen.push(...addressesIn(sheets.body), ...addressesInData(sheets.data));
		await press(token, 'book', fields);
		const b = await bookingOf(DEVON, PLAZA_FRI);
		const [plan] = await db.select().from(schema.sheet_plan).where(eq(schema.sheet_plan.booking_key, b.source_key));
		expect(plan).toMatchObject({ has: 'dropoff', sheets: 3, deliver_to: '99 Cedar St', delivery_instructions: NOTE });
		noNoteIn(seen);
	});

	test('Sheets, Check and book, Book and Booked: no address the flow makes carries the note, and the note is saved', async () => {
		const token = await personToken(db, orgId, DEVON);
		const seen: string[] = [];

		// Next on the Sheets step: what the form posts.
		const toCheck = await press(token, 'sheets', { step: 'check', pick: [PLAZA_FRI], want: 'need', buddy: 'no', n: '3', how: 'dropoff', instructions: `  ${NOTE}  ` });
		seen.push(toCheck);
		const next = new URL(toCheck, 'http://x');
		expect(next.pathname).toBe(`/v/${token}`);
		expect(Object.fromEntries(next.searchParams)).toEqual({ step: 'check', pick: PLAZA_FRI, want: 'need', buddy: 'no', n: '3', how: 'dropoff' });

		// Check and book: the note is in Book's POST form, and in no link.
		const check = await page(token, toCheck);
		expect((check.data as { screen: string }).screen).toBe('check');
		expect(text(check.body)).toContain("3 sheets, you will need them dropped off. Your shift won't be confirmed until someone contacts you to schedule the sheet drop-off.");
		const fields = hiddenFields(check.body, '?/book');
		expect(fields.instructions).toEqual([NOTE]);
		expect(check.body).toMatch(/<form method="POST" action="\?\/book">/);
		seen.push(...addressesIn(check.body), ...addressesInData(check.data));

		// Back and Change from Check and book open the Sheets step with the note still typed, from no address.
		const change = (check.data as { changeSheetsHref: string }).changeSheetsHref;
		const sheets = await page(token, change);
		expect((sheets.data as { screen: string }).screen).toBe('sheets');
		expect(sheets.body).toContain(`>${NOTE}</textarea>`);
		seen.push(...addressesIn(sheets.body), ...addressesInData(sheets.data));

		// Book: the body Check and book's form sends.
		const booked = await press(token, 'book', fields);
		seen.push(booked);
		const b = await bookingOf(DEVON, PLAZA_FRI);
		const [plan] = await db.select().from(schema.sheet_plan).where(eq(schema.sheet_plan.booking_key, b.source_key));
		expect(plan).toMatchObject({ has: 'dropoff', sheets: 3, delivery_instructions: NOTE });
		// Once booked, the browser keeps no copy.
		expect(cookies.store.size).toBe(0);

		const done = await page(token, booked);
		expect((done.data as { screen: string }).screen).toBe('done');
		seen.push(...addressesIn(done.body), ...addressesInData(done.data));

		expect(seen.length).toBeGreaterThan(20);
		noNoteIn(seen);
		// Nothing logged the note on the way.
		expect(JSON.stringify(logged)).not.toContain('4417');
	});

	test('a refused count goes back with the error, the note still typed, and no note in the address', async () => {
		const token = await personToken(db, orgId, DEVON);
		const back = await press(token, 'sheets', { step: 'check', pick: [PLAZA_FRI], want: 'need', n: '', how: 'dropoff', instructions: NOTE });
		noNoteIn([back]);
		const again = await page(token, back);
		expect((again.data as { screen: string }).screen).toBe('sheets');
		expect(text(again.body)).toContain('How many sheets? Type a number.');
		expect(again.body).toContain(`>${NOTE}</textarea>`);
		noNoteIn([...addressesIn(again.body), ...addressesInData(again.data)]);
	});

	test('choosing pickup forgets a kept note, and a kept note belongs to its own shift only', async () => {
		const token = await personToken(db, orgId, DEVON);
		await press(token, 'sheets', { step: 'check', pick: [PLAZA_FRI], want: 'need', n: '3', how: 'dropoff', instructions: NOTE });
		expect(cookies.store.size).toBe(1);
		// Another shift's Sheets step does not offer this shift's note.
		const other = await page(token, `/v/${token}?pick=${enc(MARKET_NEXT)}&step=sheets&want=need`);
		expect(other.body).not.toContain(NOTE);
		// Pickup: the note is dropped, and Book saves none.
		const toCheck = await press(token, 'sheets', { step: 'check', pick: [PLAZA_FRI], want: 'need', n: '3', how: 'pickup', instructions: NOTE });
		expect(cookies.store.size).toBe(0);
		const check = await page(token, toCheck);
		expect(check.body).not.toContain(NOTE);
		await press(token, 'book', hiddenFields(check.body, '?/book'));
		const [plan] = await db.select().from(schema.sheet_plan).where(eq(schema.sheet_plan.booking_key, (await bookingOf(DEVON, PLAZA_FRI)).source_key));
		expect(plan).toMatchObject({ has: 'pickup', delivery_instructions: null });
	});

	test('an old link with the note in its address neither shows nor saves it', async () => {
		const token = await personToken(db, orgId, DEVON);
		const old = await page(token, `/v/${token}?pick=${enc(PLAZA_FRI)}&step=check&n=3&how=dropoff&instructions=${enc(NOTE)}`);
		expect((old.data as { screen: string }).screen).toBe('check');
		expect(old.body).not.toContain(NOTE);
		noNoteIn([...addressesIn(old.body), ...addressesInData(old.data)]);
	});

	test('picksQuery never writes a note, whatever the picks hold', () => {
		const q = picksQuery({ shifts: [PLAZA_FRI], step: 'check', sheets: { have: false, count: 3, how: 'dropoff', instructions: NOTE }, swap: null, day: null });
		noNoteIn([`?${q}`]);
		expect(new URLSearchParams(q).get('how')).toBe('dropoff');
	});

	test('pressed twice, Next lands on the same page and writes nothing', async () => {
		const token = await personToken(db, orgId, DEVON);
		const before = { changes: (await db.select().from(schema.change)).length, bookings: (await db.select().from(schema.booking)).length };
		const form = { step: 'check', pick: [PLAZA_FRI], want: 'need', n: '3', how: 'dropoff', instructions: NOTE };
		expect(await press(token, 'sheets', form)).toBe(await press(token, 'sheets', form));
		expect({ changes: (await db.select().from(schema.change)).length, bookings: (await db.select().from(schema.booking)).length }).toEqual(before);
	});
});

describe('the Booked screen says only what is true now (2026-12-11)', () => {
	const bookedScreen = async (token: string, shift: string) => text((await page(token, `/v/${token}?done=${enc(shift)}`)).body);

	test('a drop-off still waiting shows the line; once the sheets are in hand, the chip says so and the line goes', async () => {
		const token = await personToken(db, orgId, DEVON);
		await press(token, 'book', { pick: [PLAZA_FRI], n: '3', how: 'dropoff', instructions: NOTE });
		const waiting = await bookedScreen(token, PLAZA_FRI);
		expect(waiting).toContain('We will contact you to make sure you have sheets.');
		expect(waiting).toContain(STALE);

		await db.insert(schema.sheet_run).values({ org_id: orgId, kind: 'delivery', person_key: DEVON, runner: 'Rowan Sample', date: '2025-12-03', sheets: 3, done_at: new Date('2025-12-03T15:00:00Z') });
		vi.setSystemTime(new Date('2025-12-03T16:00:00Z'));
		const inHand = await bookedScreen(token, PLAZA_FRI);
		expect(inHand).toContain('Booked, sheets in hand');
		expect(inHand).not.toContain(STALE);
		expect(inHand).not.toContain('you will need them dropped off');
	});

	test('a booking made with sheets already in hand shows no drop-off line beside its chip', async () => {
		const token = await personToken(db, orgId, DEVON);
		await press(token, 'book', { pick: [PLAZA_FRI], n: '3', how: 'dropoff' });
		await db.insert(schema.sheet_run).values({ org_id: orgId, kind: 'delivery', person_key: DEVON, runner: 'Rowan Sample', date: '2025-12-03', sheets: 3, done_at: new Date('2025-12-03T15:00:00Z') });
		vi.setSystemTime(new Date('2025-12-03T16:00:00Z'));
		await press(token, 'book', { pick: [MARKET_NEXT], n: '2', how: 'dropoff' });
		const t = await bookedScreen(token, MARKET_NEXT);
		expect(t).toContain('Booked, sheets in hand');
		expect(t).not.toContain(STALE);
	});

	test('after a top-up ask, the first answer is not shown as if it were the current one', async () => {
		const token = await personToken(db, orgId, DEVON);
		await press(token, 'book', { pick: [PLAZA_FRI], n: '3', how: 'dropoff' });
		await db.insert(schema.sheet_run).values({ org_id: orgId, kind: 'delivery', person_key: DEVON, runner: 'Rowan Sample', date: '2025-12-03', sheets: 3, done_at: new Date('2025-12-03T15:00:00Z') });
		vi.setSystemTime(new Date('2025-12-03T16:00:00Z'));
		const key = (await bookingOf(DEVON, PLAZA_FRI)).source_key;
		const sent = await outcome(async () => more.actions.send(await ev(token, `/v/${token}/more?shift=${encodeURIComponent(key)}`, { n: '2', how: 'dropoff' })));
		expect(sent.thrown).toMatchObject({ status: 303 });
		const t = await bookedScreen(token, PLAZA_FRI);
		expect(t).not.toContain('3 sheets, you will need them dropped off');
		expect(t).not.toContain(STALE);
	});
});
