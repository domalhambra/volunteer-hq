import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { and, eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { HOLDS_SPOT } from '../../src/lib/server/db/schema';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { rangeSentence } from '../../src/lib/server/app/schedule';
import { sheetLogLines } from '../../src/lib/server/app/exportBook';
import { eventFor, jar, outcome } from '../helpers/event';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));

import * as schedule from '../../src/routes/(app)/schedule/+page.server';
import * as people from '../../src/routes/(app)/people/+page.server';
import * as callPage from '../../src/routes/(app)/people/call/+page.server';
import * as person from '../../src/routes/(app)/people/[key]/+page.server';
import * as personSheets from '../../src/routes/(app)/people/[key]/sheets/+page.server';
import * as personReport from '../../src/routes/(app)/people/[key]/report/+page.server';
import * as newPerson from '../../src/routes/(app)/people/new/+page.server';
import * as places from '../../src/routes/(app)/places/+page.server';
import * as place from '../../src/routes/(app)/places/[key]/+page.server';
import * as newPlace from '../../src/routes/(app)/places/new/+page.server';
import * as week from '../../src/routes/(app)/week/+page.server';
import * as priorities from '../../src/routes/(app)/week/priorities/+page.server';
import * as book from '../../src/routes/(app)/book/+page.server';
import * as refill from '../../src/routes/(app)/refill/+page.server';
import * as after from '../../src/routes/(app)/after/+page.server';
import * as petition from '../../src/routes/(app)/petition/+page.server';
import * as sheets from '../../src/routes/(app)/petition/sheets/+page.server';
import * as plan from '../../src/routes/(app)/petition/plan/+page.server';
import * as giver from '../../src/routes/(app)/petition/giver/+page.server';
import giverPage from '../../src/routes/(app)/petition/giver/+page.svelte';
import * as collector from '../../src/routes/(app)/petition/collector/+page.server';
import collectorPage from '../../src/routes/(app)/petition/collector/+page.svelte';
import { markAssigned, saveSheetPlan } from '../../src/lib/server/app/sheetPlan';
import { forOrg } from '../../src/lib/server/db/scope';
import * as handoff from '../../src/routes/(app)/petition/handoff/+page.server';
import * as countRoute from '../../src/routes/(app)/petition/count/+page.server';
import countPage from '../../src/routes/(app)/petition/count/+page.svelte';
import * as importPage from '../../src/routes/(app)/import/+page.server';
import * as messages from '../../src/routes/(app)/messages/+page.server';
import * as messageStep from '../../src/routes/(app)/messages/[step=step]/+page.server';
import * as settings from '../../src/routes/(app)/settings/+page.server';
import * as move from '../../src/routes/(app)/settings/move/+page.server';
import * as changes from '../../src/routes/(app)/changes/+page.server';
import * as updates from '../../src/routes/(app)/updates/+page.server';
import * as join from '../../src/routes/(public)/join/[slug]/+page.server';
import * as signupForm from '../../src/routes/(public)/join/[slug]/new/+page.server';
import * as mine from '../../src/routes/(public)/v/[token]/+page.server';
import * as cant from '../../src/routes/(public)/v/[token]/cant/+page.server';
import { GET as exportFile } from '../../src/routes/(app)/export/file/+server';
import { placeAnchor } from '../../src/lib/schedule/placeAnchor';
import { members, moveOver, spotKeeper } from '../../src/lib/server/app/settings';
import { render } from 'svelte/server';
import { undo } from '../../src/lib/server/app/history';
import { listItems, textOf } from '../helpers/html';
import schedulePage from '../../src/routes/(app)/schedule/+page.svelte';
import peoplePage from '../../src/routes/(app)/people/+page.svelte';
import personPage from '../../src/routes/(app)/people/[key]/+page.svelte';
import personSheetsPage from '../../src/routes/(app)/people/[key]/sheets/+page.svelte';
import personReportPage from '../../src/routes/(app)/people/[key]/report/+page.svelte';
import newPersonPage from '../../src/routes/(app)/people/new/+page.svelte';
import placesPage from '../../src/routes/(app)/places/+page.svelte';
import placePage from '../../src/routes/(app)/places/[key]/+page.svelte';
import newPlacePage from '../../src/routes/(app)/places/new/+page.svelte';
import bookPage from '../../src/routes/(app)/book/+page.svelte';
import refillPage from '../../src/routes/(app)/refill/+page.svelte';
import afterPage from '../../src/routes/(app)/after/+page.svelte';
import weekPage from '../../src/routes/(app)/week/+page.svelte';
import prioritiesPage from '../../src/routes/(app)/week/priorities/+page.svelte';
import messagesPage from '../../src/routes/(app)/messages/+page.svelte';
import settingsPage from '../../src/routes/(app)/settings/+page.svelte';
import movePage from '../../src/routes/(app)/settings/move/+page.svelte';
import updatesPage from '../../src/routes/(app)/updates/+page.svelte';
import petitionPage from '../../src/routes/(app)/petition/+page.svelte';
import sheetsPage from '../../src/routes/(app)/petition/sheets/+page.svelte';
import handoffPage from '../../src/routes/(app)/petition/handoff/+page.svelte';
import planPage from '../../src/routes/(app)/petition/plan/+page.svelte';
import joinPage from '../../src/routes/(public)/join/[slug]/+page.svelte';
import signupFormPage from '../../src/routes/(public)/join/[slug]/new/+page.svelte';
import minePage from '../../src/routes/(public)/v/[token]/+page.svelte';
import cantPage from '../../src/routes/(public)/v/[token]/cant/+page.svelte';
import { personToken } from '../../src/lib/server/app/tokens';
import { placePerson } from '../../src/lib/server/app/book';

/** The export book's Sheet log columns: the layout before the pipeline restructure (2026-12-08). */
// Today's Sheet log headers (pipeline restructure, section 9).
const EXPORT_SHEET_LOG_HEADERS = ['ID', 'Status', 'Circulator', 'Sheets', 'Drop-off/pickup scheduled', 'Who delivers', 'Handoff location', 'Delivery instructions', 'Delivered on', 'Collection scheduled', 'Due for pickup', 'Who collects', 'Collect at', 'Collected on', 'Reported on shifts', 'Signatures counted', 'Signatures verified', 'Notes'];

type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;
const MARKET_THU = 'shift:place:example market:2025-12-04:09:00-12:00';
const PLAZA_FRI = 'shift:place:test plaza:2025-12-05:11:00-14:00';
const BLAKE = 'email:blake@example.org';
const DEVON = 'email:devon@example.org';

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2025-12-02T15:00:00Z'));
	vi.spyOn(console, 'error').mockImplementation(() => {});
	db = await testDb();
	held.db = db;
	orgId = await seededGroup(db);
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

const bookingOf = async (personKey: string, shiftKey: string) =>
	(await db.select().from(schema.booking).where(and(eq(schema.booking.person_key, personKey), eq(schema.booking.shift_key, shiftKey))))[0];

/** Every action that changes the schedule or the records, with a form that would work after the move and the status it gets there. */
const CHANGES: [string, () => Promise<unknown>, { redirect: 303 } | { fail: 400 }][] = [
	['people contact', async () => people.actions.contact(await eventFor(db, orgId, { form: { person: BLAKE, kind: 'talked' } })), { redirect: 303 }],
	['who to call contact', async () => callPage.actions.contact(await eventFor(db, orgId, { form: { person: BLAKE, kind: 'talked' } })), { redirect: 303 }],
	['person contact', async () => person.actions.contact(await eventFor(db, orgId, { params: { key: BLAKE }, form: { kind: 'talked' } })), { redirect: 303 }],
	['person note', async () => person.actions.note(await eventFor(db, orgId, { params: { key: BLAKE }, form: { text: 'x' } })), { redirect: 303 }],
	['person edit', async () => person.actions.edit(await eventFor(db, orgId, { params: { key: BLAKE }, form: { name: 'X' } })), { redirect: 303 }],
	['person followup', async () => person.actions.followup(await eventFor(db, orgId, { params: { key: BLAKE }, form: { when: 'tomorrow' } })), { redirect: 303 }],
	['person label', async () => person.actions.label(await eventFor(db, orgId, { params: { key: BLAKE }, form: { kind: 'group', name: 'x', on: '1' } })), { redirect: 303 }],
	['person archive', async () => person.actions.archive(await eventFor(db, orgId, { params: { key: BLAKE } })), { redirect: 303 }],
	['add person', async () => newPerson.actions.default(await eventFor(db, orgId, { form: { name: 'New Person' } })), { redirect: 303 }],
	['add place', async () => newPlace.actions.default(await eventFor(db, orgId, { form: { name: 'New Place', often: 'weekly', day: '1', start: '09:00', end: '10:00', spots: '2' } })), { redirect: 303 }],
	['place spots', async () => place.actions.spots(await eventFor(db, orgId, { params: { key: 'place:test plaza' }, form: { shift: PLAZA_FRI, spots: '5' } })), { redirect: 303 }],
	['place remove', async () => place.actions.remove(await eventFor(db, orgId, { params: { key: 'place:test plaza' } })), { redirect: 303 }],
	['place to be confirmed', async () => place.actions.confirm(await eventFor(db, orgId, { params: { key: 'place:test plaza' }, form: { on: '1' } })), { redirect: 303 }],
	['priorities', async () => priorities.actions.default(await eventFor(db, orgId, { path: '/week/priorities', form: { p1: 'place:test plaza' } })), { redirect: 303 }],
	['book', async () => book.actions.book(await eventFor(db, orgId, { form: { person: DEVON, shift: PLAZA_FRI } })), { redirect: 303 }],
	['said yes', async () => book.actions.yes(await eventFor(db, orgId, { form: { booking: (await bookingOf(BLAKE, MARKET_THU)).source_key } })), { redirect: 303 }],
	['cancel', async () => book.actions.cancel(await eventFor(db, orgId, { form: { booking: (await bookingOf(BLAKE, MARKET_THU)).source_key } })), { redirect: 303 }],
	['refill book', async () => refill.actions.book(await eventFor(db, orgId, { form: { person: DEVON, shift: PLAZA_FRI } })), { redirect: 303 }],
	['confirm', async () => book.actions.confirm(await eventFor(db, orgId, { form: { booking: (await bookingOf(BLAKE, MARKET_THU)).source_key } })), { redirect: 303 }],
	['after', async () => after.actions.save(await eventFor(db, orgId, { form: { shift: MARKET_THU } })), { redirect: 303 }],
	['record a check', async () => petition.actions.check(await eventFor(db, orgId, { form: { date: '2025-12-01', checked: '10', good: '9' } })), { redirect: 303 }],
	['plan a run', async () => plan.actions.default(await eventFor(db, orgId, { form: { kind: 'pickup', person: BLAKE, other: 'Runner', date: '2025-12-03' } })), { redirect: 303 }],
	['name who picks up', async () => collector.actions.default(await eventFor(db, orgId, { form: { booking: (await bookingOf(BLAKE, MARKET_THU)).source_key, who: 'name:', typed: 'Morgan Fixture' } })), { fail: 400 }],
	['name who gives sheets', async () => giver.actions.assign(await eventFor(db, orgId, { path: '/petition/giver', form: { booking: (await bookingOf(BLAKE, MARKET_THU)).source_key, giver: 'spot:Office front desk' } })), { fail: 400 }],
	['own sheets', async () => giver.actions.own(await eventFor(db, orgId, { path: '/petition/giver', form: { person: BLAKE, count: '5' } })), { redirect: 303 }],
	['log a handoff', async () => handoff.actions.save(await eventFor(db, orgId, { form: { personKey: BLAKE, date: '2025-12-01', what: 'dropped-off', sheets: '3' } })), { redirect: 303 }],
	['import a list', async () => importPage.actions.bring(await eventFor(db, orgId, { form: { data: '[["A","a@example.org"]]', headers: '["Name","Email"]', col0: 'name', col1: 'email' } })), { redirect: 303 }]
];

describe('mirror mode (Review Focus 3)', () => {
	test('every change action answers 403 and writes nothing', async () => {
		const before = await db.select().from(schema.change);
		const bookings = await db.select().from(schema.booking);
		for (const [name, run] of CHANGES) {
			const r = await outcome(run);
			expect(r.thrown?.status, name).toBe(403);
			expect(await db.select().from(schema.change), name).toEqual(before);
			expect(await db.select().from(schema.booking), name).toEqual(bookings);
		}
	});

	test('the schedule offers no change: every POST it offers answers 403 or changes no record', async () => {
		// A tentative person waiting a day for an answer: in a synced group this need carries Said yes and Said no.
		await db.update(schema.booking).set({ asked_at: new Date('2025-11-30T15:00:00Z') }).where(and(eq(schema.booking.org_id, orgId), eq(schema.booking.state, 'pencilled')));
		const data = (await schedule.load(await eventFor(db, orgId, { path: '/schedule?day=2025-12-04' }))) as {
			moved: boolean;
			needs: { kind?: string; actions: ({ post: string; fields?: Record<string, string> } | { href: string })[] }[];
		};
		expect(data.moved).toBe(false);
		const posts = data.needs.flatMap((n) => n.actions).filter((a): a is { post: string; fields?: Record<string, string> } => 'post' in a);
		// The seeded group has needs with keys, so the check below runs on something.
		expect(data.needs.length).toBeGreaterThan(0);
		expect(posts.length).toBeGreaterThan(0);
		expect((data.needs as { kind?: string }[]).some((n) => n.kind === 'answers')).toBe(true);
		// The schedule's own snooze keys only hide an item in the app: every mode may use them.
		const SNOOZE = new Set(['/schedule?/leave', '/schedule?/notnow', '/schedule?/bringback']);
		// Mirror offers nothing but the snooze keys: no booking, answer or refill button at all.
		expect(posts.filter((a) => !SNOOZE.has(a.post)).map((a) => a.post)).toEqual([]);
		const ROUTES: Record<string, Record<string, (e: never) => unknown>> = { '/schedule': schedule.actions, '/book': book.actions, '/refill': refill.actions, '/updates': updates.actions };
		for (const a of posts) {
			const [path, name] = a.post.split('?/');
			const action = ROUTES[path]?.[name || 'default'];
			expect(action, a.post).toBeDefined();
			const before = await db.select().from(schema.change);
			const bookings = await db.select().from(schema.booking);
			const r = await outcome(async () => action!((await eventFor(db, orgId, { path: a.post, form: a.fields ?? {} })) as never));
			if (!SNOOZE.has(a.post)) expect(r.thrown?.status, a.post).toBe(403);
			expect(await db.select().from(schema.change)).toEqual(before);
			expect(await db.select().from(schema.booking)).toEqual(bookings);
		}
	});
});

describe('Place to be confirmed on the place page (final review M3, question 13.8)', () => {
	const flat = (body: string) => body.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<!--[^>]*-->/g, '').replace(/<[^>]*>/g, ' ').replace(/&quot;/g, '"').replace(/\s+/g, ' ');
	const pageBody = async () => {
		const event = await eventFor(db, orgId, { path: '/places/x', params: { key: 'place:test plaza' } });
		return render(placePage as never, { props: { data: await place.load(event as never), form: null } as never }).body;
	};
	test('a synced group turns it on and off with Undo, and a mirror group has no key', async () => {
		expect(await pageBody()).not.toContain('Place to be confirmed');
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		expect(await pageBody()).toMatch(/aria-pressed="false"[^>]*>Place to be confirmed</);
		const r = await outcome(async () => place.actions.confirm(await eventFor(db, orgId, { params: { key: 'place:test plaza' }, form: { on: '1' } })));
		expect(r.thrown).toMatchObject({ status: 303 });
		const [p] = await db.select().from(schema.place).where(eq(schema.place.source_key, 'place:test plaza'));
		expect(p.to_confirm).toBe(true);
		const body = await pageBody();
		expect(body).toMatch(/aria-pressed="true"[^>]*>Place to be confirmed</);
		expect(flat(body)).toContain('Volunteers see "Place to be confirmed" and "We message you the place the day before." They can still book.');
		const [line] = (await db.select().from(schema.change)).filter((c) => c.table_name === 'place');
		expect(line.words).toBe('Test Plaza: place to be confirmed.');
		expect(await undo(db, orgId, line.id, 'organizer@example.org')).toMatchObject({ ok: true });
		expect((await db.select().from(schema.place).where(eq(schema.place.source_key, 'place:test plaza')))[0].to_confirm).toBe(false);
	});
});

describe('placing someone on /book by mode', () => {
	const open = async () => outcome(async () => book.load(await eventFor(db, orgId, { path: `/book?person=${encodeURIComponent(DEVON)}` })));
	const place = async () => outcome(async () => book.actions.book(await eventFor(db, orgId, { form: { person: DEVON, shift: PLAZA_FRI } })));
	const setMode = (mode: 'mirror' | 'synced' | 'moved') => db.update(schema.org).set({ mode }).where(eq(schema.org.id, orgId));

	test('synced opens /book and the place action is not a 403, and book-first: no Onboarding form note', async () => {
		await setMode('synced');
		const page = await open();
		expect(page.thrown).toBeUndefined();
		const r = await place();
		// The made-up person has no Onboarding form on file; since book-first (2026-12-08) that no longer stops
		// the booking. The seeded shift has no open Shifts row, so it answers full, not a 403.
		expect(r.thrown).toBeUndefined();
		expect(r.returned).toMatchObject({ status: 400, data: { error: 'This shift is full. Every spot is taken.' } });
	});

	test('a +1 from a synced group is a 403 and writes nothing; moved still takes it', async () => {
		await setMode('synced');
		const run = async () => outcome(async () => book.actions.book(await eventFor(db, orgId, { form: { person: DEVON, shift: PLAZA_FRI, plusone: '1' } })));
		const before = await db.select().from(schema.booking);
		expect((await run()).thrown?.status).toBe(403);
		expect(await db.select().from(schema.booking)).toEqual(before);
		await setMode('moved');
		expect((await run()).thrown).toMatchObject({ status: 303 });
		expect((await bookingOf(DEVON, PLAZA_FRI)).plus_one).toBe(true);
	});

	test('mirror answers 403 for both', async () => {
		expect((await open()).thrown?.status).toBe(403);
		expect((await place()).thrown?.status).toBe(403);
	});

	test('moving someone stays moved only', async () => {
		await setMode('synced');
		const load = await outcome(async () => book.load(await eventFor(db, orgId, { path: `/book?person=${encodeURIComponent(DEVON)}&move=b:x` })));
		expect(load.thrown?.status).toBe(403);
		const act = await outcome(async () => book.actions.book(await eventFor(db, orgId, { form: { person: DEVON, shift: PLAZA_FRI, move: 'b:x' } })));
		expect(act.thrown?.status).toBe(403);
	});
});

describe("a synced group logs calls, reminders, notes and labels in the app", () => {
	const setSynced = () => db.update(schema.org).set({ mode: 'synced', petition_on: true }).where(eq(schema.org.id, orgId));
	// The app's own records, which a read never touches (decisions, 2026-12-03): none of them reaches the workbook.
	const OWN: [string, () => Promise<unknown>][] = [
		['people contact', async () => people.actions.contact(await eventFor(db, orgId, { form: { person: BLAKE, kind: 'talked' } }))],
		['who to call contact', async () => callPage.actions.contact(await eventFor(db, orgId, { form: { person: BLAKE, kind: 'left-message' } }))],
		['person contact', async () => person.actions.contact(await eventFor(db, orgId, { params: { key: BLAKE }, form: { kind: 'no-answer' } }))],
		['person followup', async () => person.actions.followup(await eventFor(db, orgId, { params: { key: BLAKE }, form: { when: 'tomorrow', text: 'Ask about Saturday' } }))],
		['person note', async () => person.actions.note(await eventFor(db, orgId, { params: { key: BLAKE }, form: { text: 'Prefers texts' } }))],
		['person label', async () => person.actions.label(await eventFor(db, orgId, { params: { key: BLAKE }, form: { kind: 'group', name: 'Ward 2', on: '1' } }))]
	];

	test.each(OWN)('%s saves, and queues nothing for the workbook', async (_name, run) => {
		await setSynced();
		const writes = await db.select().from(schema.sheet_write);
		const r = await outcome(run);
		expect(r.thrown).toMatchObject({ status: 303 });
		expect(await db.select().from(schema.sheet_write)).toEqual(writes);
	});

	test('the person page shows the call log, reminder, notes and labels, and no runner tick', async () => {
		await setSynced();
		for (const [, run] of OWN) await outcome(run);
		const data = await person.load(await eventFor(db, orgId, { path: '/people/x', params: { key: BLAKE } }));
		const body = render(personPage as never, { props: { data, form: null } as never }).body;
		expect(body).toContain('What happened just now?');
		expect(body).toContain('Save the reminder');
		expect(body).toMatch(/Your reminder for [^:]+: Ask about Saturday/);
		expect(body).toContain('Prefers texts');
		expect(body).toContain('Good to know when you place');
		expect(body).not.toContain('Can deliver and pick up petition sheets');
		expect((data as { history: { words: string }[] }).history.map((h) => h.words)).toEqual(expect.arrayContaining(['We talked', 'Left a message', 'No answer']));
	});

	test('the runner tick and the edits that a read writes over stay moved only', async () => {
		await setSynced();
		const runner = await outcome(async () => person.actions.runner(await eventFor(db, orgId, { params: { key: BLAKE }, form: { on: '1' } })));
		expect(runner.thrown?.status).toBe(403);
		const edit = await outcome(async () => person.actions.edit(await eventFor(db, orgId, { params: { key: BLAKE }, form: { name: 'X' } })));
		expect(edit.thrown?.status).toBe(403);
	});
});

describe('a run with no runner (PF20)', () => {
	test('the plan page sends a run with no runner back to Who has sheets', async () => {
		await moveOver(db, orgId, new Date());
		const [run] = await db
			.insert(schema.sheet_run)
			.values({ org_id: orgId, kind: 'pickup', person_key: BLAKE, runner: null, date: '2025-12-03' })
			.returning();
		const r = await outcome(async () => plan.load(await eventFor(db, orgId, { path: `/petition/plan?run=${run.id}` })));
		expect(r.thrown).toMatchObject({ status: 303, location: '/petition/sheets' });
	});

	test('fill= opens the plan form prefilled from the open run; run= still shows the words for the runner', async () => {
		await moveOver(db, orgId, new Date());
		const [run] = await db
			.insert(schema.sheet_run)
			.values({ org_id: orgId, kind: 'delivery', person_key: BLAKE, runner: null, date: '2025-12-20', where_text: '12 Sample St NE', sheets: 40 })
			.returning();
		const data = (await plan.load(await eventFor(db, orgId, { path: `/petition/plan?fill=${run.id}` }))) as Record<string, unknown>;
		expect(data).toMatchObject({ stage: 'plan', kind: 'delivery', personKey: BLAKE, runId: run.id, date: '2025-12-20', where: '12 Sample St NE', sheets: 40 });
		const body = render(planPage as never, { props: { data, form: null } as never }).body;
		expect(body).toMatch(new RegExp(`<input type="hidden" name="runId" value="${run.id}"`));
		expect(body).toMatch(/<input type="radio" name="date" value="2025-12-20" checked/);
		expect(body).toMatch(/<input id="where"[^>]*value="12 Sample St NE"/);
		// A run called off is not opened, like a done one (S11).
		await db.update(schema.sheet_run).set({ flag: 'cancelled' }).where(eq(schema.sheet_run.id, run.id));
		const cancelled = await outcome(async () => plan.load(await eventFor(db, orgId, { path: `/petition/plan?fill=${run.id}` })));
		expect(cancelled.thrown?.status).toBe(404);
		await db.update(schema.sheet_run).set({ flag: null }).where(eq(schema.sheet_run.id, run.id));
		// Another group's run, or one that already has a runner, is not opened.
		await db.update(schema.sheet_run).set({ runner: 'Alex Sample' }).where(eq(schema.sheet_run.id, run.id));
		const filled = await outcome(async () => plan.load(await eventFor(db, orgId, { path: `/petition/plan?fill=${run.id}` })));
		expect(filled.thrown?.status).toBe(404);
		// run= keeps its meaning: the words for the runner after a save.
		const words = (await plan.load(await eventFor(db, orgId, { path: `/petition/plan?run=${run.id}` }))) as { stage: string };
		expect(words.stage).toBe('words');
		// G22: the words carry the runner's own link, not a per-run one.
		await db.update(schema.sheet_run).set({ runner_key: DEVON }).where(eq(schema.sheet_run.id, run.id));
		const own = (await plan.load(await eventFor(db, orgId, { path: `/petition/plan?run=${run.id}` }))) as { message: { body: string } };
		expect(own.message.body).toContain(`/v/${await personToken(db, orgId, DEVON)}`);
		expect(own.message.body).not.toContain('/r/');
	});
});

describe('after the move, the same actions work', () => {
	beforeEach(async () => {
		await moveOver(db, orgId, new Date());
	});

	test.each(CHANGES)('%s gets its moved-mode status', async (name, run, expected) => {
		const r = await outcome(run);
		if ('redirect' in expected) {
			expect(r.thrown?.status, name).toBe(expected.redirect);
		} else {
			expect(r.thrown, name).toBeUndefined();
			expect((r.returned as { status?: number } | undefined)?.status, name).toBe(expected.fail);
		}
	});

	test('a booking from the page writes a history line and its Undo', async () => {
		const r = await outcome(async () => book.actions.book(await eventFor(db, orgId, { form: { person: DEVON, shift: PLAZA_FRI } })));
		expect(r.thrown).toMatchObject({ status: 303 });
		expect((await bookingOf(DEVON, PLAZA_FRI)).state).toBe('booked');
		const [line] = await db.select().from(schema.change);
		const undo = await outcome(async () => changes.actions.undo(await eventFor(db, orgId, { form: { change: line.id } })));
		expect(undo.thrown).toMatchObject({ status: 303 });
		expect(await bookingOf(DEVON, PLAZA_FRI)).toBeUndefined();
	});

	test('a back path with a backslash falls back, so an answer form cannot redirect off the site', async () => {
		const booking = (await bookingOf(BLAKE, MARKET_THU)).source_key;
		const yes = (back: string) => outcome(async () => book.actions.yes(await eventFor(db, orgId, { form: { booking, back } })));
		for (const back of ['/\\evil.org', '//evil.org']) {
			expect((await yes(back)).thrown).toMatchObject({ status: 303, location: '/schedule' });
		}
		expect((await yes('/schedule?day=2025-12-05')).thrown).toMatchObject({ status: 303, location: '/schedule?day=2025-12-05' });
	});

	test('the move made repeating shifts from what the workbook showed', async () => {
		const rules = await db.select().from(schema.shift_rule).where(eq(schema.shift_rule.org_id, orgId));
		expect(rules.length).toBeGreaterThan(0);
		expect(rules.find((r) => r.place_key === 'place:example market')).toMatchObject({ weekday: 4, start_time: '09:00', end_time: '12:00', spots: 2 });
	});
});

describe('the move over', () => {
	test('needs a typed yes, and can go back until the first change', async () => {
		const no = await outcome(async () => move.actions.move(await eventFor(db, orgId, { form: { yes: 'ok' } })));
		expect(no.returned).toMatchObject({ status: 400 });
		const yes = await outcome(async () => move.actions.move(await eventFor(db, orgId, { form: { yes: ' Yes ' } })));
		expect(yes.thrown).toMatchObject({ status: 303, location: '/schedule' });
		const [g] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
		expect(g.mode).toBe('moved');
		expect(g.slug).toMatch(/^made-up-group-[0-9a-f]{6}$/);
		const back = await outcome(async () => settings.actions.moveback(await eventFor(db, orgId)));
		expect(back.thrown).toMatchObject({ status: 303 });
		expect((await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0].mode).toBe('mirror');
		expect(await db.select().from(schema.shift_rule)).toEqual([]);
	});

	test('after a change, moving back is refused', async () => {
		await moveOver(db, orgId, new Date());
		await placePerson(db, orgId, 'America/New_York', { personKey: DEVON, shiftKey: PLAZA_FRI, source: 'organizer', by: 'x' });
		const back = await outcome(async () => settings.actions.moveback(await eventFor(db, orgId)));
		expect(back.returned).toMatchObject({ status: 400 });
	});
});

describe('viewers (Review Focus 5)', () => {
	const ORGANIZER_LOADS: [string, () => Promise<unknown>][] = [
		['people', async () => people.load(await eventFor(db, orgId, { role: 'viewer', path: '/people' }))],
		['person', async () => person.load(await eventFor(db, orgId, { role: 'viewer', params: { key: BLAKE }, path: '/people/x' }))],
		['places', async () => places.load(await eventFor(db, orgId, { role: 'viewer', path: '/places' }))],
		['week', async () => week.load(await eventFor(db, orgId, { role: 'viewer', path: '/week' }))],
		['messages', async () => messages.load(await eventFor(db, orgId, { role: 'viewer', path: '/messages' }))],
		['settings', async () => settings.load(await eventFor(db, orgId, { role: 'viewer', path: '/settings' }))],
		['sheets', async () => sheets.load(await eventFor(db, orgId, { role: 'viewer', path: '/petition/sheets' }))],
		['updates', async () => updates.load(await eventFor(db, orgId, { role: 'viewer', path: '/updates' }))]
	];
	test('every organizer page answers 403 to a viewer', async () => {
		for (const [name, run] of ORGANIZER_LOADS) {
			expect((await outcome(run)).thrown?.status, name).toBe(403);
		}
	});

	test('the old What changed address sends everyone to Updates with a 308', async () => {
		const out = await outcome(async () => changes.load(await eventFor(db, orgId, { path: '/changes' })));
		expect(out.thrown).toMatchObject({ status: 308, location: '/updates' });
	});

	test('the schedule shows short names only, no needs, and no private event unless allowed', async () => {
		const [ev] = await db.select().from(schema.event).where(eq(schema.event.org_id, orgId));
		await db.update(schema.event).set({ private: true }).where(eq(schema.event.id, ev.id));
		const load = async (seesPrivate: boolean) =>
			(await schedule.load(await eventFor(db, orgId, { role: 'viewer', seesPrivate, path: '/schedule?zoom=28&day=2025-12-01' }))) as {
				shifts: { where: { key: string }; people: { name: string; personKey: string }[] }[];
				needs: unknown[];
			};
		const plain = await load(false);
		expect(plain.needs).toEqual([]);
		expect(plain.shifts.some((s) => s.where.key === ev.source_key)).toBe(false);
		for (const s of plain.shifts) for (const p of s.people) {
			expect(p.name).toMatch(/^\S+( \S\.)?$/);
			expect(p.personKey).toBe('');
		}
		expect((await load(true)).shifts.some((s) => s.where.key === ev.source_key)).toBe(true);
	});

	test('signed out goes to the front page', async () => {
		expect((await outcome(async () => schedule.load(await eventFor(db, orgId, { signedOut: true, path: '/schedule' })))).thrown).toMatchObject({ status: 303, location: '/' });
	});
});

describe('volunteer links (Review Focus 4)', () => {
	beforeEach(async () => {
		await moveOver(db, orgId, new Date());
	});

	test('opening the can\'t-make-it page changes nothing; the button does', async () => {
		const token = await personToken(db, orgId, BLAKE);
		const key = (await db.select().from(schema.booking).where(and(eq(schema.booking.person_key, BLAKE), eq(schema.booking.state, 'confirmed'))))[0].source_key;
		const ev = await eventFor(db, orgId, { params: { token }, path: `/v/${token}/cant?booking=${encodeURIComponent(key)}` });
		const before = await db.select().from(schema.booking);
		await cant.load(ev);
		expect(await db.select().from(schema.booking)).toEqual(before);
		const r = await outcome(async () => cant.actions.cancel(await eventFor(db, orgId, { params: { token }, path: `/v/${token}/cant?booking=${encodeURIComponent(key)}` })));
		expect(r.thrown).toMatchObject({ status: 303 });
		expect((await db.select().from(schema.booking).where(eq(schema.booking.source_key, key)))[0].state).toBe('cancelled');
	});

	test('a link cannot touch another person\'s booking', async () => {
		const token = await personToken(db, orgId, DEVON);
		const key = (await bookingOf(BLAKE, MARKET_THU)).source_key;
		const r = await outcome(async () => cant.actions.cancel(await eventFor(db, orgId, { params: { token }, path: `/v/${token}/cant?booking=${encodeURIComponent(key)}` })));
		expect(r.returned).toMatchObject({ status: 404 });
		expect((await bookingOf(BLAKE, MARKET_THU)).state).toBe('pencilled');
	});

	test('my shifts says how full each is and shows no one else, and open spots', async () => {
		const token = await personToken(db, orgId, BLAKE);
		const data = (await mine.load(await eventFor(db, orgId, { params: { token }, path: `/v/${token}` }))) as { mine: { shift: { filled: number; spots: number } }[]; spots: unknown[] };
		for (const m of data.mine) expect(m.shift).not.toHaveProperty('partners');
		for (const other of ['avery@', 'casey@', 'devon@', '555', 'Casey', 'Avery']) expect(JSON.stringify(data)).not.toContain(other);
	});

	test('open spots show how many are open and never who is booked there', async () => {
		const [g] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
		const placed = await placePerson(db, orgId, 'America/New_York', { personKey: BLAKE, shiftKey: PLAZA_FRI, source: 'organizer', by: 'x' });
		expect(placed.ok).toBe(true);
		const token = await personToken(db, orgId, DEVON);
		const signUp = (await signupForm.load(await eventFor(db, orgId, { params: { slug: g.slug! }, path: `/join/${g.slug}/new?when=2w` }))) as { spots: { key: string }[] };
		const own = (await mine.load(await eventFor(db, orgId, { params: { token }, path: `/v/${token}?day=2025-12-05` }))) as { rows: { key: string; kind: string }[] };
		// Blake now holds a spot on the plaza shift, which still has one open.
		expect(signUp.spots.map((s) => s.key)).toContain(PLAZA_FRI);
		expect(own.rows.find((r) => r.key === PLAZA_FRI)?.kind).toBe('open');
		for (const spots of [signUp.spots, own.rows]) {
			for (const s of spots) expect(s).not.toHaveProperty('partners');
			expect(JSON.stringify(spots)).not.toContain('Blake');
		}
	});

	test('a link from a group in mirror mode does not work', async () => {
		const token = await personToken(db, orgId, BLAKE);
		await db.update(schema.org).set({ mode: 'mirror' }).where(eq(schema.org.id, orgId));
		expect((await outcome(async () => mine.load(await eventFor(db, orgId, { params: { token }, path: `/v/${token}` })))).thrown?.status).toBe(404);
	});

	test('sign-up matches an email to the person already there and books the picked spot', async () => {
		const [g] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
		const before = (await db.select().from(schema.person)).length;
		const r = await outcome(async () =>
			signupForm.actions.default(await eventFor(db, orgId, { params: { slug: g.slug! }, form: { name: 'Devon T', email: 'DEVON@example.org', shift: PLAZA_FRI } }))
		);
		expect(r.thrown).toMatchObject({ status: 303 });
		expect((await db.select().from(schema.person)).length).toBe(before);
		expect((await bookingOf(DEVON, PLAZA_FRI)).state).toBe('booked');
		const answers = await db.select().from(schema.signup_answer).where(eq(schema.signup_answer.person_key, DEVON));
		expect(answers.length).toBe(0);
	});

	test('sign-up with a new email makes a new person marked New', async () => {
		const [g] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
		await outcome(async () => signupForm.actions.default(await eventFor(db, orgId, { params: { slug: g.slug! }, form: { name: 'Fresh Example', email: 'fresh@example.org', area: 'Northwest' } })));
		const [p] = await db.select().from(schema.person).where(eq(schema.person.email, 'fresh@example.org'));
		expect(p).toMatchObject({ name: 'Fresh Example', is_new: true });
	});
});

describe('export', () => {
	test('one Excel file with the workbook tab names and History', async () => {
		const res = await exportFile(await eventFor(db, orgId, { path: '/export/file' }));
		expect(res.headers.get('content-type')).toContain('spreadsheetml');
		const ExcelJS = (await import('exceljs')).default;
		const book = new ExcelJS.Workbook();
		await book.xlsx.load(new Uint8Array(await res.arrayBuffer()) as never);
		expect(book.worksheets.map((w) => w.name)).toEqual(['People', 'Shifts', 'Places', 'Availability', 'Priorities', 'Sheet log', 'Change history']);
		const log = book.getWorksheet('Sheet log')!;
		// The Sheet log's columns in the export's own order: ID, then Status, then the rest.
		expect((log.getRow(1).values as unknown[]).slice(1)).toEqual(EXPORT_SHEET_LOG_HEADERS);
		const requests = await db.select().from(schema.sheet_request).where(eq(schema.sheet_request.org_id, orgId));
		expect(log.rowCount).toBe(1 + requests.length);
		const first = (log.getRow(2).values as unknown[]).slice(1);
		expect(first.slice(0, 4)).toEqual(['S0001', '', 'Avery Example', 4]);
		expect(first[EXPORT_SHEET_LOG_HEADERS.indexOf('Collected on')]).toBe('2025-12-05');
		expect(first[EXPORT_SHEET_LOG_HEADERS.indexOf('Signatures counted')]).toBe(31);
		expect(book.getWorksheet('People')!.rowCount).toBe(1 + (await db.select().from(schema.person).where(eq(schema.person.org_id, orgId))).length);
		// Places under the trimmed headers (2026-12-07), Info is in Order and Priority as TRUE or FALSE.
		const placesSheet = book.getWorksheet('Places')!;
		const placeHead = (placesSheet.getRow(1).values as unknown[]).slice(1);
		expect(placeHead).toEqual([
			'Name', 'Type', 'Area', 'Quadrant', 'Address', 'Days (locations)', 'Date (events)', 'Start time', 'End time', 'Hours', 'Notes',
			'Info is in Order', 'Priority', 'Signatures collected', 'Worth going back?', 'What volunteers said', 'Removed'
		]);
		const placeRows = (placesSheet.getRows(2, placesSheet.rowCount - 1) ?? []).map((r) => (r.values as unknown[]).slice(1));
		const market = placeRows.find((r) => r[0] === 'Example Market')!;
		expect([market[placeHead.indexOf('Info is in Order')], market[placeHead.indexOf('Priority')]]).toEqual([true, false]);
		const fair = placeRows.find((r) => r[0] === 'Example Street Fair')!;
		expect(fair[placeHead.indexOf('Hours')]).toBe('10am–4pm');
		// Start time and End time come with Hours (2026-12-09).
		expect([fair[placeHead.indexOf('Start time')], fair[placeHead.indexOf('End time')]]).toEqual(['10am', '4pm']);
		expect(typeof fair[placeHead.indexOf('Info is in Order')]).toBe('boolean');
	});

	test('a note and a contact from 9 pm in New York are dated that day, not the next', async () => {
		// 9 pm Wednesday December 3 in New York is 02:00 on December 4 in UTC.
		const at = new Date('2025-12-04T02:00:00Z');
		await db.insert(schema.note).values({ org_id: orgId, person_key: 'email:avery@example.org', at, by: 'o@example.org', text: 'Late note' });
		await db.insert(schema.contact).values({ org_id: orgId, person_key: 'email:avery@example.org', at, kind: 'talked', by: 'o@example.org' });
		const res = await exportFile(await eventFor(db, orgId, { path: '/export/file' }));
		const ExcelJS = (await import('exceljs')).default;
		const book = new ExcelJS.Workbook();
		await book.xlsx.load(new Uint8Array(await res.arrayBuffer()) as never);
		const people = book.getWorksheet('People')!;
		const head = (people.getRow(1).values as unknown[]).slice(1);
		// The People sheet names the phone column as the workbook does after the rename.
		expect(head).toContain('Phone');
		expect(head).not.toContain('Best phone');
		const row = (people.getRows(2, people.rowCount - 1) ?? []).map((r) => (r.values as unknown[]).slice(1)).find((r) => r.includes('Avery Example'))!;
		expect(String(row[head.indexOf('Notes')])).toContain('2025-12-03: Late note');
		expect(String(row[head.indexOf('Contact history')])).toContain('2025-12-03 talked');
	});

	test('the Sheet log puts a handoff logged in the app on the stack it belongs to', () => {
		const base = { id: 'x', org_id: 'o', source_row: 0, sheet_id: null, archived: false, volunteer: null, home_quadrant: null, zip: null, notes: null } as const;
		const req = (source_key: string, source_row: number, delivered: boolean) => ({
			...base, source_key, source_row, person_key: 'p', date_asked: null, home_address: null, sheets_needed: 5, who_delivers: null, delivered, who_picks_up: null, next_pickup: null, signatures_on_hand: null, estimate_as_of: null, runner_has_on: null
		});
		const hand = (source_key: string, date: string, what_happened: string, signatures: number | null = null) => ({
			...base, source_key, person_key: 'p', date, what_happened, handed_by_or_to: 'Made-up Runner', sheets: 5, signatures, where_text: null, runner_key: null
		});
		const lines = sheetLogLines(
			[req('sheetlog:S0001', 2, true), req('sheetlog:S0002', 3, false)],
			[hand('sheetlog:S0001:out', '2025-12-01', 'Blank sheets delivered'), hand('app:1', '2025-12-03', 'Filled sheets picked up', 40), hand('app:2', '2025-12-04', 'Blank sheets delivered'), hand('app:3', '2025-12-05', 'Filled sheets picked up', 9)]
		);
		expect(lines.map((l) => [l.id, l.deliveredOn, l.pickedUpOn, l.signaturesCounted])).toEqual([
			['S0001', '2025-12-01', '2025-12-03', 40],
			['S0002', '2025-12-04', '2025-12-05', 9]
		]);
		// A pickup no stack fits starts a row of its own.
		const alone = sheetLogLines([], [hand('app:9', '2025-12-06', 'Filled sheets picked up', 3)]);
		expect(alone).toMatchObject([{ id: null, deliveredOn: null, pickedUpOn: '2025-12-06', signaturesCounted: 3 }]);
	});

	test('the export writes each stack\'s planned and reported cells', async () => {
		const SPOT = 'Office front desk';
		await moveOver(db, orgId, new Date());
		await forOrg(db, orgId).insert(schema.member, { email: 'dana@example.org', name: 'Dana Organizer', role: 'organizer' });
		await db.update(schema.org).set({ drop_spots: [{ name: SPOT, taker: 'dana@example.org' }] }).where(eq(schema.org.id, orgId));
		const booking = await bookingOf(BLAKE, MARKET_THU);
		expect((await saveSheetPlan(db, orgId, 'o', [booking.source_key], { has: 'pickup', sheets: 8, deliverTo: null, wantBy: null, pickupAt: SPOT })).ok).toBe(true);
		expect((await markAssigned(db, orgId, 'o', booking.source_key, { kind: 'spot', who: SPOT, day: '2026-12-10' })).ok).toBe(true);
		await forOrg(db, orgId).insert(schema.shift_report, {
			booking_key: booking.source_key, person_key: BLAKE, shift_key: booking.shift_key, went: 'yes', signatures: 12,
			finished_at: new Date('2025-12-04T22:00:00Z'), answered_by: `volunteer:${BLAKE}`
		});
		// A run planned for Devon, who has no stack: a row of its own. A cancelled run writes nothing.
		const run = { kind: 'delivery' as const, person_key: DEVON, runner: 'Made-up Runner', runner_key: null, sheets: 5, runner_knows: true };
		await forOrg(db, orgId).insert(schema.sheet_run, { ...run, date: '2025-12-09', where_text: '1 Sample Ave NE' });
		await forOrg(db, orgId).insert(schema.sheet_run, { ...run, runner: 'Called-off Runner', date: '2025-12-11', where_text: 'Called off St', flag: 'cancelled' });

		const res = await exportFile(await eventFor(db, orgId, { path: '/export/file' }));
		const ExcelJS = (await import('exceljs')).default;
		const book = new ExcelJS.Workbook();
		await book.xlsx.load(new Uint8Array(await res.arrayBuffer()) as never);
		const log = book.getWorksheet('Sheet log')!;
		const head = (log.getRow(1).values as unknown[]).slice(1) as string[];
		const rows = (log.getRows(2, log.rowCount - 1) ?? []).map((r) => Object.fromEntries(head.map((h, i) => [h, (r.values as unknown[])[i + 1] ?? ''])));
		const cells = ['Circulator', 'Sheets', 'Drop-off/pickup scheduled', 'Who delivers', 'Handoff location', 'Who collects', 'Collect at', 'Reported on shifts'];
		const pick = (r: Record<string, unknown>) => Object.fromEntries(cells.map((h) => [h, r[h]]));
		// Blake's stack is the folded S0004 row: the plan and the report replace what the workbook read.
		expect(pick(rows.find((r) => r.ID === 'S0004')!)).toEqual({
			Circulator: 'Blake Sample',
			Sheets: 8,
			'Drop-off/pickup scheduled': '2026-12-10',
			'Who delivers': 'Volunteer picks up',
			'Handoff location': SPOT,
			'Who collects': 'Volunteer drops off',
			'Collect at': SPOT,
			// The count stays on Shifts since 2026-12-08: the workbook sums it by Stack ID.
			'Reported on shifts': ''
		});
		const [devon] = await forOrg(db, orgId).select(schema.person, eq(schema.person.source_key, DEVON));
		const devonRows = rows.filter((r) => r.Circulator === devon.name);
		expect(devonRows.map(pick)).toEqual([
			{ Circulator: devon.name, Sheets: 5, 'Drop-off/pickup scheduled': '2025-12-09', 'Who delivers': 'Made-up Runner', 'Handoff location': '1 Sample Ave NE', 'Who collects': '', 'Collect at': '', 'Reported on shifts': '' }
		]);
		// Rows read from the workbook with no stack keep what was read.
		expect(pick(rows.find((r) => r.ID === 'S0003')!)).toMatchObject({ Circulator: 'Casey Placeholder', 'Who delivers': 'Avery Example', 'Handoff location': 'Sample Library' });
		// A synced group: the read cells lead (S14), Drop-off/pickup scheduled is what the workbook read, never the app's day (2026-12-09), and no row is added.
		const exportRows = async () => {
			const again = new ExcelJS.Workbook();
			await again.xlsx.load(new Uint8Array(await (await exportFile(await eventFor(db, orgId, { path: '/export/file' }))).arrayBuffer()) as never);
			const sheet = again.getWorksheet('Sheet log')!;
			return (sheet.getRows(2, sheet.rowCount - 1) ?? []).map((r) => Object.fromEntries(head.map((h, i) => [h, (r.values as unknown[])[i + 1] ?? ''])));
		};
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		const synced = await exportRows();
		expect(synced).toHaveLength(rows.length - 1);
		expect(pick(synced.find((r) => r.ID === 'S0004')!)).toEqual({
			Circulator: 'Blake Sample', Sheets: 8, 'Drop-off/pickup scheduled': '2025-12-08', 'Who delivers': 'Volunteer picks up', 'Handoff location': '',
			'Who collects': '', 'Collect at': '', 'Reported on shifts': ''
		});
		// A mirror group's Sheet log is what the workbook read, the scheduled day too.
		await db.update(schema.org).set({ mode: 'mirror' }).where(eq(schema.org.id, orgId));
		expect((await exportRows()).find((r) => r.ID === 'S0004')!['Drop-off/pickup scheduled']).toBe('2025-12-08');
	});

	test('the export puts an old pickup on the stack it collected, never on a returning volunteer\'s new stack', async () => {
		const AVERY = 'email:avery@example.org';
		await moveOver(db, orgId, new Date());
		// Avery's first stack (S0001) had a pickup planned for November 27 and was picked up on December 5; S0002 is out; a new stack opened on December 6.
		const stack = (opened: string, sheet_log_id: string | null) =>
			forOrg(db, orgId).insert(schema.sheet_stack, { person_key: AVERY, sheet_log_id, sheets: 4, opened_at: new Date(`${opened}T15:00:00Z`) });
		await stack('2025-11-25', 'S0001');
		await stack('2025-11-28', 'S0002');
		await stack('2025-12-06', null);
		const run = { person_key: AVERY, runner_key: null, sheets: 4, runner_knows: true };
		await forOrg(db, orgId).insert(schema.sheet_run, { ...run, kind: 'pickup', runner: 'Old Runner', date: '2025-11-27', where_text: 'Old Corner' });
		await forOrg(db, orgId).insert(schema.sheet_run, { ...run, kind: 'delivery', runner: 'New Runner', date: '2025-12-09', where_text: '2 Sample Ct NW' });

		const ExcelJS = (await import('exceljs')).default;
		const book = new ExcelJS.Workbook();
		await book.xlsx.load(new Uint8Array(await (await exportFile(await eventFor(db, orgId, { path: '/export/file' }))).arrayBuffer()) as never);
		const log = book.getWorksheet('Sheet log')!;
		const head = (log.getRow(1).values as unknown[]).slice(1) as string[];
		const rows = (log.getRows(2, log.rowCount - 1) ?? []).map((r) => Object.fromEntries(head.map((h, i) => [h, (r.values as unknown[])[i + 1] ?? ''])));
		expect(rows.find((r) => r.ID === 'S0001')).toMatchObject({ 'Who collects': 'Old Runner', 'Collect at': 'Old Corner' });
		const fresh = rows.filter((r) => r.ID === '' && r.Circulator === 'Avery Example');
		expect(fresh).toHaveLength(1);
		expect(fresh[0]).toMatchObject({ 'Drop-off/pickup scheduled': '2025-12-09', 'Who delivers': 'New Runner', 'Handoff location': '2 Sample Ct NW', 'Who collects': '', 'Collect at': '' });
	});

	test('the export never names a blank pick-up as a stack\'s Who picks up (F1 fix round 2)', async () => {
		const AVERY = 'email:avery@example.org';
		await moveOver(db, orgId, new Date());
		await forOrg(db, orgId).insert(schema.sheet_stack, { person_key: AVERY, sheet_log_id: 'S0002', sheets: 4, opened_at: new Date('2025-11-28T15:00:00Z') });
		await forOrg(db, orgId).insert(schema.sheet_run, { person_key: AVERY, kind: 'pickup', blank: true, runner: 'Blank Runner', runner_key: null, sheets: 4, date: '2025-12-09', where_text: 'Blank Corner', runner_knows: true });
		const ExcelJS = (await import('exceljs')).default;
		const book = new ExcelJS.Workbook();
		await book.xlsx.load(new Uint8Array(await (await exportFile(await eventFor(db, orgId, { path: '/export/file' }))).arrayBuffer()) as never);
		const log = book.getWorksheet('Sheet log')!;
		const head = (log.getRow(1).values as unknown[]).slice(1) as string[];
		const rows = (log.getRows(2, log.rowCount - 1) ?? []).map((r) => Object.fromEntries(head.map((h, i) => [h, (r.values as unknown[])[i + 1] ?? ''])));
		expect(rows.some((r) => r['Who collects'] === 'Blank Runner' || r['Collect at'] === 'Blank Corner')).toBe(false);
	});

	test('a viewer cannot take the export', async () => {
		expect((await outcome(async () => exportFile(await eventFor(db, orgId, { role: 'viewer', path: '/export/file' })))).thrown?.status).toBe(403);
	});
});

describe('settings', () => {
	test('the last organizer cannot be removed', async () => {
		const [m] = await db.insert(schema.member).values({ org_id: orgId, email: 'only@example.org', role: 'organizer' }).returning();
		const r = await outcome(async () => settings.actions.remove(await eventFor(db, orgId, { form: { id: m.id } })));
		expect(r.returned).toMatchObject({ status: 400 });
		expect(r.returned).toMatchObject({ data: { error: 'The group needs at least one organizer.' } });
	});

	test('two removals at once leave one organizer', async () => {
		const [a, b] = await db.insert(schema.member).values([
			{ org_id: orgId, email: 'a@example.org', role: 'organizer' },
			{ org_id: orgId, email: 'b@example.org', role: 'organizer' }
		]).returning();
		const runs = await Promise.all([a, b].map((m) => outcome(async () => settings.actions.remove(await eventFor(db, orgId, { form: { id: m.id } })))));
		const left = (await db.select().from(schema.member).where(eq(schema.member.org_id, orgId))).filter((m) => m.role === 'organizer');
		expect(left).toHaveLength(1);
		expect(runs.filter((r) => (r.returned as { data?: { error?: string } } | undefined)?.data?.error === 'The group needs at least one organizer.')).toHaveLength(1);
	});

	test('removing yourself goes straight to sign-in, with no Saved message', async () => {
		const [me] = await db.insert(schema.member).values({ org_id: orgId, email: 'me@example.org', role: 'organizer' }).returning();
		await db.insert(schema.member).values({ org_id: orgId, email: 'other@example.org', role: 'organizer' });
		const event = (await eventFor(db, orgId, { form: { id: me.id }, memberId: me.id })) as unknown as { cookies: ReturnType<typeof jar> };
		const r = await outcome(async () => settings.actions.remove(event as never));
		expect(r.thrown).toMatchObject({ status: 303, location: '/sign-in' });
		expect([...event.cookies.store.keys()]).toEqual([]);
		expect(await db.select().from(schema.member).where(eq(schema.member.id, me.id))).toEqual([]);
		// Removing someone else still flashes Saved and returns to Settings.
		const other = (await db.select().from(schema.member).where(eq(schema.member.email, 'other@example.org')))[0];
		await db.insert(schema.member).values({ org_id: orgId, email: 'third@example.org', role: 'organizer' });
		const ev2 = (await eventFor(db, orgId, { form: { id: other.id }, memberId: 'someone-else' })) as unknown as { cookies: ReturnType<typeof jar> };
		const r2 = await outcome(async () => settings.actions.remove(ev2 as never));
		expect(r2.thrown).toMatchObject({ status: 303, location: '/settings' });
		expect(ev2.cookies.store.size).toBe(1);
	});

	const page = async (memberId?: string) => {
		const data = await settings.load(await eventFor(db, orgId, { path: '/settings', memberId }));
		return render(settingsPage as never, { props: { data, form: null } as never }).body;
	};
	const removeWords = (body: string) =>
		[...body.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)].map((m) => m[1].replace(/<[^>]*>/g, '').trim()).filter((w) => w.startsWith('Remove'));

	test('the add form uses the team words', async () => {
		const body = await page();
		for (const w of ['Add someone to your team', 'Their email: the Google account they will sign in with', 'Let them sign in', 'Their name', 'Organizer</strong>: everything you can do.', 'Viewer</strong>: sees the schedule'])
			expect(body).toContain(w);
		// The add form's old words, before the team words (screen review, change 36).
		for (const w of ['Google address', 'Add this address']) expect(body).not.toContain(w);
	});

	test('an organizer sets their own name and another member\'s, in every mode', async () => {
		const [me] = await db.insert(schema.member).values({ org_id: orgId, email: 'me@example.org', role: 'organizer' }).returning();
		const [other] = await db.insert(schema.member).values({ org_id: orgId, email: 'other@example.org', role: 'viewer' }).returning();
		const nameOf = async (id: string) => (await db.select().from(schema.member).where(eq(schema.member.id, id)))[0].name;
		for (const mode of ['mirror', 'synced', 'moved'] as const) {
			await db.update(schema.org).set({ mode }).where(eq(schema.org.id, orgId));
			const mineDone = await outcome(async () => settings.actions.rename(await eventFor(db, orgId, { form: { id: me.id, name: ` Jordan ${mode} ` }, memberId: me.id })));
			expect(mineDone.thrown).toMatchObject({ status: 303, location: '/settings' });
			expect(await nameOf(me.id)).toBe(`Jordan ${mode}`);
			const theirs = await outcome(async () => settings.actions.rename(await eventFor(db, orgId, { form: { id: other.id, name: 'Sam Example' }, memberId: me.id })));
			expect(theirs.thrown?.status).toBe(303);
			expect(await nameOf(other.id)).toBe('Sam Example');
		}
		// Empty clears it, so the email shows again.
		await outcome(async () => settings.actions.rename(await eventFor(db, orgId, { form: { id: other.id, name: '  ' }, memberId: me.id })));
		expect(await nameOf(other.id)).toBeNull();
	});

	test('a name cannot be set on a member of another group, or by a viewer', async () => {
		const [other] = await db.insert(schema.member).values({ org_id: orgId, email: 'other@example.org', role: 'viewer' }).returning();
		const viewer = await outcome(async () => settings.actions.rename(await eventFor(db, orgId, { role: 'viewer', form: { id: other.id, name: 'Nope' } })));
		expect(viewer.thrown?.status).toBe(403);
		const gone = await outcome(async () => settings.actions.rename(await eventFor(db, orgId, { form: { id: '00000000-0000-4000-8000-000000000000', name: 'Nope' } })));
		expect(gone.returned).toMatchObject({ status: 400 });
		expect((await db.select().from(schema.member).where(eq(schema.member.id, other.id)))[0].name).toBeNull();
	});

	test('rename, private and remove answer 400 for a malformed member id, not 500', async () => {
		for (const action of [settings.actions.rename, settings.actions.private, settings.actions.remove]) {
			const r = await outcome(async () => action(await eventFor(db, orgId, { form: { id: 'not-an-id', name: 'Nope', on: '1' } })));
			expect(r.thrown).toBeUndefined();
			expect(r.returned).toMatchObject({ status: 400 });
		}
	});

	test('each team row has a name form: Your name on your own row, Their name on the others, with a Save key', async () => {
		const [me] = await db.insert(schema.member).values({ org_id: orgId, email: 'me@example.org', role: 'organizer' }).returning();
		await db.insert(schema.member).values({ org_id: orgId, email: 'other@example.org', role: 'viewer', name: 'Sam Example' });
		const body = await page(me.id);
		expect(body.match(/action="\?\/rename"/g)).toHaveLength(2);
		expect(body).toMatch(/<label[^>]*>Your name<\/label>/);
		expect((body.match(/<label[^>]*>Their name<\/label>/g) ?? []).length).toBe(2);
		expect(body).toContain('value="Sam Example"');
		const forms = [...body.matchAll(/<form[^>]*action="\?\/rename"[\s\S]*?<\/form>/g)].map((m) => m[0]);
		expect(forms).toHaveLength(2);
		for (const f of forms) expect(f.replace(/<[^>]*>/g, ' ')).toMatch(/\bSave\b/);
	});

	test('the only organizer has no Remove button and says why', async () => {
		await db.insert(schema.member).values({ org_id: orgId, email: 'only@example.org', role: 'organizer' });
		const body = await page();
		expect(removeWords(body)).toEqual([]);
		expect(body).toContain('The only organizer. Add another before you can remove this one.');
		const data = (await settings.load(await eventFor(db, orgId, { path: '/settings' }))) as { members: { canRemove: boolean }[] };
		expect(data.members.map((m) => m.canRemove)).toEqual([false]);
	});

	test('your own row reads Remove me (signs you out)', async () => {
		const [me] = await db.insert(schema.member).values({ org_id: orgId, email: 'me@example.org', role: 'organizer' }).returning();
		await db.insert(schema.member).values({ org_id: orgId, email: 'other@example.org', role: 'organizer' });
		const words = removeWords(await page(me.id));
		expect(words.sort()).toEqual(['Remove', 'Remove me (signs you out)']);
	});

	test('Settings lists the sign-up links to copy, and no When are you free link (2026-12-08)', async () => {
		await moveOver(db, orgId, new Date());
		const [g] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
		const body = await page();
		expect(body).toContain('Links to share');
		expect(body).toContain(`http://localhost:3000/join/${g.slug}`.replace('localhost:3000', 'localhost'));
		expect(body).not.toContain(`/free/${g.slug}`);
		expect(body).toContain('Copy the sign-up link');
		expect(body).toContain(`/join/${g.slug}/new`);
		expect(body).toContain('Copy the sign-up form link');
		expect(body).not.toContain('Copy the when are you free link');
		expect(body).toContain('For new volunteers');
	});

	test('Settings refuses a Onboarding form link that is not https', async () => {
		const r = await outcome(async () => settings.actions.setupform(await eventFor(db, orgId, { form: { url: 'http://forms.example.org/setup' } })));
		expect(r.returned).toMatchObject({ status: 400 });
		const ok = await outcome(async () => settings.actions.setupform(await eventFor(db, orgId, { form: { url: 'https://forms.example.org/setup' } })));
		expect(ok.thrown?.status).toBe(303);
		expect((await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0].setup_form_url).toBe('https://forms.example.org/setup');
	});

	test("Settings refuses a form's answers sheet as the Onboarding form link: volunteers cannot open it", async () => {
		const sheet = 'https://docs.google.com/spreadsheets/d/made-up-sheet/edit?usp=sharing';
		const r = await outcome(async () => settings.actions.setupform(await eventFor(db, orgId, { form: { url: sheet } })));
		expect(r.returned).toMatchObject({ status: 400, data: { error: expect.stringContaining('answers sheet') } });
		expect((await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0].setup_form_url).not.toBe(sheet);
	});

	test('Settings saves How volunteers reach you and refuses an email with no @', async () => {
		expect(await page()).toContain('How volunteers reach you');
		const bad = await outcome(async () => settings.actions.reach(await eventFor(db, orgId, { form: { name: 'Jordan Example', phone: '(202) 555-0100', email: 'organizer.example.org' } })));
		expect(bad.returned).toMatchObject({ status: 400, data: { error: 'That email does not look right.' } });
		const twice = await outcome(async () => settings.actions.reach(await eventFor(db, orgId, { form: { email: 'a@b@example.org' } })));
		expect(twice.returned).toMatchObject({ status: 400 });
		const ok = await outcome(async () => settings.actions.reach(await eventFor(db, orgId, { form: { name: ' Jordan Example ', phone: '(202) 555-0100', email: 'organizer@example.org' } })));
		expect(ok.thrown?.status).toBe(303);
		const [g] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
		expect(g).toMatchObject({ contact_name: 'Jordan Example', contact_phone: '(202) 555-0100', contact_email: 'organizer@example.org' });
		const body = await page();
		expect(body).toContain('value="Jordan Example"');
		// Empty saves null.
		await outcome(async () => settings.actions.reach(await eventFor(db, orgId, { form: { name: '', phone: '', email: '' } })));
		expect((await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0]).toMatchObject({ contact_name: null, contact_phone: null, contact_email: null });
	});

	describe('petition sheets', () => {
		const addMembers = async () =>
			db.insert(schema.member).values([
				{ org_id: orgId, email: 'dana@example.org', name: 'Dana Example', role: 'organizer' },
				{ org_id: orgId, email: 'lane@example.org', role: 'viewer' }
			]);
		const savedSpots = async () => (await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0];
		const save = async (form: Record<string, string | string[]>, role: 'organizer' | 'viewer' = 'organizer') =>
			outcome(async () => settings.actions.sheets(await eventFor(db, orgId, { role, form })));

		test('Settings saves up to five drop spots, each with its taker, and the print switch', async () => {
			await addMembers();
			const r = await save({
				spot_name: [' Sample library  ', 'Office front desk, weekdays 9 to 5', '', 'C', 'D', 'E'],
				spot_taker: ['dana@example.org', 'lane@example.org', '', '', '', ''],
				print_own: '1'
			});
			expect(r.thrown).toMatchObject({ status: 303, location: '/settings' });
			const g = await savedSpots();
			expect(g.drop_spots).toEqual([
				{ name: 'Sample library', taker: 'dana@example.org' },
				{ name: 'Office front desk, weekdays 9 to 5', taker: 'lane@example.org' },
				{ name: 'C', taker: null },
				{ name: 'D', taker: null },
				{ name: 'E', taker: null }
			]);
			expect(g.print_own).toBe(true);
			const six = await save({ spot_name: ['1', '2', '3', '4', '5', '6'], spot_taker: ['', '', '', '', '', ''] });
			expect(six.returned).toMatchObject({ status: 400 });
			expect((await savedSpots()).drop_spots).toHaveLength(5);
			const off = await save({ spot_name: ['Sample library'], spot_taker: [''] });
			expect(off.thrown?.status).toBe(303);
			expect((await savedSpots()).print_own).toBe(false);
			const long = await save({ spot_name: ['x'.repeat(121)], spot_taker: [''] });
			expect(long.returned).toMatchObject({ status: 400 });
		});

		test('a taker who is not a member is refused', async () => {
			const r = await save({ spot_name: ['Sample library'], spot_taker: ['stranger@example.org'] });
			expect(r.returned).toMatchObject({ status: 400, data: { error: 'Choose a member, or Nobody set.' } });
			expect((await savedSpots()).drop_spots).toEqual([]);
		});

		test('a viewer cannot save drop spots', async () => {
			const r = await save({ spot_name: ['Sample library'], spot_taker: [''] }, 'viewer');
			expect(r.thrown?.status).toBe(403);
			expect((await savedSpots()).drop_spots).toEqual([]);
		});

		test('with the petition off, questions 7 and 8 stay, dimmed, with a way to turn it back on (settings redesign)', async () => {
			const off = await page();
			expect(off).toContain('8. How do petition sheets move and come back?');
			expect(off).toContain('The saved goal is kept');
			expect(off).toContain('The saved drop spots and runners are kept');
			expect(off.match(/action="\?\/petition"/g)).toHaveLength(2);
			expect(off).toContain('Turn Petition back on');
			await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
			const body = await page();
			expect(body).not.toContain('Turn Petition back on');
			for (const w of ['Petition sheets', 'Where volunteers can drop signed sheets', 'Who takes sheets here', 'For example: Office front desk, weekdays 9 to 5', 'Volunteers may print their own sheets', 'Nobody set'])
				expect(body).toContain(w);
		});

		test('drop spots save in mirror and synced too', async () => {
			for (const mode of ['mirror', 'synced'] as const) {
				await db.update(schema.org).set({ mode }).where(eq(schema.org.id, orgId));
				const r = await save({ spot_name: [`Sample library ${mode}`], spot_taker: [''] });
				expect(r.thrown).toMatchObject({ status: 303, location: '/settings' });
				expect((await savedSpots()).drop_spots).toEqual([{ name: `Sample library ${mode}`, taker: null }]);
			}
		});

		test('saving drop spots writes one history line with no Undo', async () => {
			await save({ spot_name: ['Sample library'], spot_taker: [''] });
			const lines = await db.select().from(schema.change).where(eq(schema.change.org_id, orgId));
			expect(lines).toHaveLength(1);
			expect(lines[0]).toMatchObject({ words: 'Drop spots saved.', before: null, after: null });
		});

		test('a spot whose keeper is no longer a member reads Nobody takes sheets here', async () => {
			await addMembers();
			await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
			await save({ spot_name: ['Sample library'], spot_taker: ['dana@example.org'] });
			expect(await page()).not.toContain('Nobody takes sheets here');
			const mine = await db.select().from(schema.member).where(eq(schema.member.email, 'dana@example.org'));
			await db.delete(schema.member).where(eq(schema.member.id, mine[0].id));
			expect(await page()).toContain('Nobody takes sheets here');
			expect(spotKeeper({ name: 'Sample library', taker: 'dana@example.org' }, await members(db, orgId))).toBeNull();
			expect(spotKeeper({ name: 'Sample library', taker: null }, [])).toBeNull();
			expect(spotKeeper({ name: 'x', taker: 'lane@example.org' }, [{ email: 'lane@example.org', name: null }])).toEqual({ name: 'lane' });
		});
		test('Petition sheets shows both roles: keepers need a login, runners are People marked as runners (Dom, 2026-12-06)', async () => {
			await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
			const person = (key: string, name: string, o: Record<string, unknown> = {}) =>
				db.insert(schema.person).values({ org_id: orgId, source_key: key, source_row: 900 + key.length, name, home_quadrant: 'NE', ...o });
			await person('p-alex', 'Alex Sample', { can_run_sheets: true });
			await person('p-rowan', 'Rowan Example');
			await person('p-gone', 'Gone Runner', { can_run_sheets: true, archived: true });
			const body = await page();
			const words = body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
			expect(words).toContain('Petition Keepers');
			expect(words).toContain('Needs an app login');
			expect(words).toContain('Runners');
			expect(words).toContain('No login: they use their scheduling link');
			expect(body).toContain('href="/people/p-alex"');
			expect(words).toContain('AS Alex Sample Northeast');
			expect(body).not.toContain('Rowan Example');
			expect(body).not.toContain('Gone Runner');
			expect(words).toContain('turn on Can deliver and pick up petition sheets');
		});
	});

	test('a name given on the add form is stored', async () => {
		const r = await outcome(async () => settings.actions.add(await eventFor(db, orgId, { form: { email: 'New@Example.org', name: '  Sam Rivers ', role: 'viewer' } })));
		expect(r.thrown?.status).toBe(303);
		const [m] = await db.select().from(schema.member).where(eq(schema.member.email, 'new@example.org'));
		expect(m.name).toBe('Sam Rivers');
		await outcome(async () => settings.actions.add(await eventFor(db, orgId, { form: { email: 'blank@example.org', name: '   ' } })));
		const [b] = await db.select().from(schema.member).where(eq(schema.member.email, 'blank@example.org'));
		expect(b.name).toBeNull();
	});
});

describe('messages', () => {
	/** The emails of one step of Messages by step, in the order they show. */
	const stepMessages = async (slug: string) =>
		((await messageStep.load(await eventFor(db, orgId, { path: `/messages/${slug}`, params: { step: slug } }))) as { items: { message: { about: string; kind: string; to: string[]; bcc: boolean; body: string } }[] }).items.map(
			(o) => o.message
		);

	test('tomorrow\'s reminders are offered, and I sent it is written once', async () => {
		vi.setSystemTime(new Date('2025-12-03T15:00:00Z'));
		const each = await stepMessages('remind');
		expect(each.length).toBeGreaterThan(0);
		for (const m of each) expect(m.body).not.toMatch(/https?:/);
		const about = each[0].about;
		for (let i = 0; i < 2; i++)
			await outcome(async () => messages.actions.sent(await eventFor(db, orgId, { form: { about, kind: 'reminder', person: 'email:avery@example.org' } })));
		expect(await db.select().from(schema.message_sent).where(eq(schema.message_sent.about, about))).toHaveLength(1);
	});

	type Page = { one: { about: string; body: string } | null; back: string };
	const reportsNow = async () => ({ reports: await stepMessages('after') });
	const loadPage = async (path = '/messages') => (await messages.load(await eventFor(db, orgId, { path }))) as Page;
	// The market on Thu Dec 4 ends at noon in New York.
	const AFTER_MARKET = new Date('2025-12-04T20:00:00Z');
	const marketBookings = async () => db.select().from(schema.booking).where(eq(schema.booking.shift_key, MARKET_THU));

	test('the report message carries the volunteer\'s report link', async () => {
		await moveOver(db, orgId, new Date());
		vi.setSystemTime(AFTER_MARKET);
		const data = await reportsNow();
		expect(data.reports.length).toBeGreaterThan(0);
		for (const m of data.reports) {
			expect(m.kind).toBe('report');
			expect(m.body).toMatch(/\/v\/[^/\s]+\/report\?booking=/);
		}
	});

	test('in mirror the report message asks for a reply and carries no link', async () => {
		vi.setSystemTime(AFTER_MARKET);
		const data = await reportsNow();
		expect(data.reports.length).toBeGreaterThan(0);
		for (const m of data.reports) {
			expect(m.body).not.toMatch(/https?:/);
			expect(m.body).toContain('Reply with about how many signatures');
		}
	});

	test('each person on a shift gets their own report message, never Bcc', async () => {
		await moveOver(db, orgId, new Date());
		vi.setSystemTime(AFTER_MARKET);
		const data = await reportsNow();
		const held = (await marketBookings()).filter((b) => HOLDS_SPOT.includes(b.state) && b.state !== 'pencilled');
		expect(held.length).toBeGreaterThan(0);
		for (const b of held) expect(data.reports.filter((m) => m.about === `report:${b.source_key}`)).toHaveLength(1);
		for (const m of data.reports) expect(m.bcc).toBe(false);
	});

	test('a finished report or a dismissed message is not offered; after 5 days neither', async () => {
		await moveOver(db, orgId, new Date());
		vi.setSystemTime(AFTER_MARKET);
		const [first, ...rest] = (await reportsNow()).reports;
		expect(first).toBeDefined();
		const key = first.about.slice('report:'.length);
		const b = (await marketBookings()).find((x) => x.source_key === key)!;
		await db.insert(schema.shift_report).values({
			org_id: orgId,
			booking_key: b.source_key,
			person_key: b.person_key,
			shift_key: b.shift_key,
			went: 'yes',
			answered_by: 'volunteer',
			finished_at: new Date()
		});
		expect((await reportsNow()).reports.map((m) => m.about)).not.toContain(first.about);
		if (rest[0]) {
			await outcome(async () => messages.actions.dismiss(await eventFor(db, orgId, { form: { about: rest[0].about, kind: 'report' } })));
			expect((await reportsNow()).reports.map((m) => m.about)).not.toContain(rest[0].about);
		}
		vi.setSystemTime(new Date('2025-12-12T20:00:00Z'));
		expect((await reportsNow()).reports).toEqual([]);
	});

	test('Ask about sheets links the sheets question for that booking', async () => {
		await moveOver(db, orgId, new Date());
		const b = (await marketBookings())[0];
		const data = await loadPage(`/messages?only=${encodeURIComponent(`sheets:${b.source_key}`)}`);
		expect(data.one?.body).toContain(`/sheets?booking=${encodeURIComponent(b.source_key)}`);
	});

	test('the Onboarding form message carries the group\'s Onboarding form link', async () => {
		await moveOver(db, orgId, new Date());
		await db.update(schema.org).set({ setup_form_url: 'https://example.org/setup-form' }).where(eq(schema.org.id, orgId));
		const data = await loadPage(`/messages?only=${encodeURIComponent(`setup:${BLAKE}`)}`);
		expect(data.one?.body).toContain('https://example.org/setup-form');
	});

	test('Messages can show one message and return where it came from', async () => {
		await moveOver(db, orgId, new Date());
		const b = (await marketBookings())[0];
		const about = `sheets:${b.source_key}`;
		const data = await loadPage(`/messages?only=${encodeURIComponent(about)}&from=${encodeURIComponent('/petition/sheets')}`);
		expect(data.one?.about).toBe(about);
		expect(data.back).toBe('/petition/sheets');
		const r = await outcome(async () => messages.actions.sent(await eventFor(db, orgId, { form: { about, kind: 'sheets', person: b.person_key, back: data.back } })));
		expect(r.thrown).toMatchObject({ status: 303, location: '/petition/sheets' });
		const bad = await loadPage(`/messages?only=${encodeURIComponent(about)}&from=${encodeURIComponent('//example.org')}`);
		expect(bad.back).toBe('/messages');
	});
});

describe('the organizer pages use the three controls', () => {
	const html = async (page: unknown, load: () => Promise<unknown>) =>
		render(page as never, { props: { data: await load(), form: null } as never }).body;
	/** The words on each control of a kind, e.g. 'key-primary', in page order. */
	const keys = (body: string, cls: string) =>
		[...body.matchAll(new RegExp(`<(a|button)[^>]*class="key ${cls}"[^>]*>([\\s\\S]*?)</\\1>`, 'g'))].map((m) => m[2].replace(/<[^>]*>/g, '').trim());
	const ev = (path: string, params: Record<string, string> = {}) => eventFor(db, orgId, { path, params });
	const q = encodeURIComponent;

	const PAGES: [string, () => Promise<string>][] = [
		['schedule 1 day', () => html(schedulePage, async () => schedule.load(await ev('/schedule?day=2025-12-04')))],
		['schedule 7 days', () => html(schedulePage, async () => schedule.load(await ev('/schedule?zoom=7')))],
		['schedule 28 days', () => html(schedulePage, async () => schedule.load(await ev('/schedule?zoom=28')))],
		['people', () => html(peoplePage, async () => people.load(await ev('/people')))],
		['person', () => html(personPage, async () => person.load(await ev('/people/x', { key: BLAKE })))],
		['add a person', () => html(newPersonPage, async () => ({}))],
		['places', () => html(placesPage, async () => places.load(await ev('/places')))],
		['place', () => html(placePage, async () => place.load(await ev('/places/x', { key: 'place:test plaza' })))],
		['add a place', () => html(newPlacePage, async () => ({}))],
		['book, who', () => html(bookPage, async () => book.load(await ev('/book')))],
		['book, where', () => html(bookPage, async () => book.load(await ev(`/book?person=${q(DEVON)}`)))],
		['book, when', () => html(bookPage, async () => book.load(await ev(`/book?person=${q(DEVON)}&shift=${q(PLAZA_FRI)}`)))],
		['refill', () => html(refillPage, async () => refill.load(await ev(`/refill?shift=${q(PLAZA_FRI)}`)))],
		['after', () => html(afterPage, async () => after.load(await ev(`/after?shift=${q(MARKET_THU)}`)))]
	];

	test('the book page keeps the way back on Change, so a booking after Change still returns to the Pipeline', async () => {
		await moveOver(db, orgId, new Date());
		const from = '/pipeline?stop=7&all=1';
		const body = await html(bookPage, async () => book.load(await ev(`/book?person=${q(DEVON)}&shift=${q(PLAZA_FRI)}&from=${q(from)}`)));
		const change = [...body.matchAll(/<a[^>]*href="([^"]*)"[^>]*>(?:\s|<!--[^>]*-->)*Change(?:\s|<!--[^>]*-->)*<\/a>/g)].map((m) => m[1].replace(/&amp;/g, '&'));
		expect(change).toHaveLength(1);
		const url = new URL(change[0], 'http://x');
		expect(url.searchParams.get('shift')).toBe(PLAZA_FRI);
		expect(url.searchParams.get('from')).toBe(from);
	});

	// Old classes and the page frame are checked on every source file in tests/components/restyle.test.ts.
	test('mirror: every organizer page has at most one key-primary, and write-only pages answer 403', async () => {
		const MIRROR_403 = new Set(['book, who', 'book, where', 'book, when', 'after']);
		for (const [name, run] of PAGES) {
			const r = await outcome(run);
			if (MIRROR_403.has(name)) {
				expect(r.thrown?.status, name).toBe(403);
			} else {
				expect(r.thrown, name).toBeUndefined();
				expect(keys(r.returned as string, 'key-primary').length, name).toBeLessThanOrEqual(1);
			}
		}
	});

	test('moved: every organizer page has at most one key-primary', async () => {
		await moveOver(db, orgId, new Date());
		for (const [name, run] of PAGES) {
			const r = await outcome(run);
			expect(r.thrown, name).toBeUndefined();
			expect(keys(r.returned as string, 'key-primary').length, name).toBeLessThanOrEqual(1);
		}
	});

	test('the People page: filters in a switch bank, the controls in their kinds', async () => {
		await moveOver(db, orgId, new Date());
		const body = await html(peoplePage, async () => people.load(await ev('/people')));
		expect(body).toMatch(/<nav class="bank" aria-label="Which people to show"/);
		expect(body.match(/aria-current="page"/g)).toHaveLength(1);
		expect(keys(body, 'key-action')).toEqual(expect.arrayContaining(['Bring in a list']));
		expect(keys(body, 'key-action')).not.toContain('Write an ask-who-is-free email');
		expect(keys(body, 'key-primary')).toEqual(['Add a person']);
	});

	test('the People page in the mirror has no primary and no bring-in', async () => {
		const body = await html(peoplePage, async () => people.load(await ev('/people')));
		expect(keys(body, 'key-primary')).toEqual([]);
		expect(body).not.toContain('Bring in a list');
		expect(body).not.toContain('Write an ask-who-is-free email');
	});

	test('the schedule zoom is a switch bank, and the day steps read Previous day and Next day', async () => {
		const body = await html(schedulePage, async () => schedule.load(await ev('/schedule?day=2025-12-04')));
		expect(body).toMatch(/<nav class="bank" aria-label="How much to show"/);
		expect(body).toMatch(/aria-current="page"[^>]*>1 day/);
		expect(body).toMatch(/<nav class="bank stepper"/);
		expect(body).toContain('>Previous day</a>');
		expect(body).toContain('>Next day</a>');
		expect(body).not.toContain('>Earlier</a>');
	});

	test('the 7 and 28 day views keep Earlier and Later', async () => {
		for (const zoom of [7, 28]) {
			const body = await html(schedulePage, async () => schedule.load(await ev(`/schedule?zoom=${zoom}&day=2025-12-04`)));
			expect(body).toContain('>Earlier</a>');
			expect(body).toContain('>Later</a>');
		}
	});

	test('the 28 days open on the Monday of the asked week and step by four weeks', async () => {
		const data = (await schedule.load(await ev('/schedule?zoom=28&day=2025-12-04'))) as { from: string; to: string; weeks: unknown[] };
		expect([data.from, data.to, data.weeks.length]).toEqual(['2025-12-01', '2025-12-28', 4]);
		const body = await html(schedulePage, async () => data);
		expect(body).toContain('aria-label="Monday, December 1"');
		expect(body).toContain('href="/schedule?zoom=28&amp;day=2025-12-29"');
		expect(body).toContain('href="/schedule?zoom=1&amp;day=2025-12-04"');
	});

	test('the 28-day sentence counts open spots from today onward only', async () => {
		// Saturday, December 6, 2025: Thursday and Friday of this week are past.
		vi.setSystemTime(new Date('2025-12-06T15:00:00Z'));
		const data = (await schedule.load(await ev('/schedule?zoom=28&day=2025-12-04'))) as {
			today: string; sentence: string; shifts: Parameters<typeof rangeSentence>[0];
		};
		const past = data.shifts.filter((s) => s.date < data.today);
		expect(past.some((s) => s.open > 0)).toBe(true);
		expect(data.sentence).toBe(rangeSentence(data.shifts.filter((s) => s.date >= data.today)));
		expect(data.sentence).not.toBe(rangeSentence(data.shifts));
		const body = await html(schedulePage, async () => data);
		expect(body).toContain('aria-label="Monday, December 1"');
	});

	test('one day: places grouped, each with its id, "n of m filled" and short status words', async () => {
		// The test clock reads early December 2025; the ask was on Monday, December 1.
		await db.update(schema.booking).set({ asked_at: new Date('2025-12-01T15:00:00Z') }).where(and(eq(schema.booking.org_id, orgId), eq(schema.booking.state, 'pencilled')));
		for (const day of ['2025-12-04', '2025-12-05', '2025-12-06']) {
			const data = (await schedule.load(await ev(`/schedule?day=${day}`))) as { shifts: { open: number; where: { key: string }; people: { state: string }[] }[] };
			const body = await html(schedulePage, async () => data);
			const placeKeys = [...new Set(data.shifts.map((s) => s.where.key))];
			expect(body.match(/<section class="place[ "][^>]*id="place-/g) ?? []).toHaveLength(placeKeys.length);
			for (const k of placeKeys) expect(body).toContain(`id="${placeAnchor(k)}"`);
			expect(body).toMatch(/\d+ of \d+ filled/);
			const open = data.shifts.filter((s) => s.open > 0);
			expect(keys(body, 'key-row').filter((k) => k === 'Who could fill it')).toHaveLength(open.length);
			if (data.shifts.some((s) => s.people.some((p) => p.state === 'confirmed'))) expect(body).toMatch(/>Confirmed<\/span>/);
			if (data.shifts.some((s) => s.people.some((p) => p.state === 'pencilled'))) expect(body).toMatch(/>Tentative<\/span>/);
			expect(body).not.toMatch(/Pencilled|Asked Monday/);
		}
	});

	test('mirror shows no Change menu and no Put someone here; synced shows Can\'t make it but no Coming; moved shows both', async () => {
		// Only the places: the Needs card above them has menus of its own.
		const one = async (d: string) => (await html(schedulePage, async () => schedule.load(await ev(`/schedule?day=${d}`)))).split('<div class="places')[1] ?? '';
		// Thursday is full; Friday and Saturday have open spots.
		const day = async () => (await Promise.all(['2025-12-04', '2025-12-05', '2025-12-06'].map(one))).join('');
		const mirror = await day();
		expect(mirror).toContain('Confirmed');
		expect(mirror).not.toMatch(/class="menu[ "]/);
		expect(mirror).not.toContain('Put someone here');
		expect(mirror).not.toContain("can't make it");
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		const synced = await day();
		expect(synced).toMatch(/class="menu[ "]/);
		expect(synced).toContain("can't make it");
		expect(synced).toContain('Put someone here');
		expect(synced).not.toContain('is coming');
		expect(synced).not.toContain('Move to another shift');
		await db.update(schema.org).set({ mode: 'moved' }).where(eq(schema.org.id, orgId));
		const moved = await day();
		expect(moved).toContain('Move to another shift');
		expect(moved).toContain('Put someone here');
	});

	test('after the move the schedule has one primary: Put someone somewhere', async () => {
		await moveOver(db, orgId, new Date());
		const body = await html(schedulePage, async () => schedule.load(await ev('/schedule?day=2025-12-04')));
		expect(keys(body, 'key-primary')).toEqual(['Put someone somewhere']);
	});
});

describe('the remaining pages use the controls too', () => {
	const html = async (page: unknown, load: () => Promise<unknown>) =>
		render(page as never, { props: { data: await load(), form: null } as never }).body;
	const ev = (path: string, params: Record<string, string> = {}) => eventFor(db, orgId, { path, params });
	const primaries = (body: string) => (body.match(/class="key key-primary"/g) ?? []).length;

	const PAGES: [string, () => Promise<string>][] = [
		['week', () => html(weekPage, async () => week.load(await ev('/week')))],
		['priorities', () => html(prioritiesPage, async () => priorities.load(await ev('/week/priorities')))],
		['messages', () => html(messagesPage, async () => messages.load(await ev('/messages?day=2025-12-03')))],
		['settings', () => html(settingsPage, async () => settings.load(await ev('/settings')))],
		['move over', () => html(movePage, async () => move.load(await ev('/settings/move')))],
		['updates', async () => {
			// Updates keeps a window per member, so the member is a stored row.
			const [me] = await db.insert(schema.member).values({ org_id: orgId, email: 'updates-check@example.org', role: 'organizer' }).returning();
			return html(updatesPage, async () => updates.load(await eventFor(db, orgId, { path: '/updates', memberId: me.id })));
		}],
		['petition', () => html(petitionPage, async () => petition.load(await ev('/petition')))],
		['sheets', () => html(sheetsPage, async () => sheets.load(await ev('/petition/sheets')))],
		['handoff', () => html(handoffPage, async () => handoff.load(await ev('/petition/handoff')))],
		['join', async () => html(joinPage, async () => join.load(await eventFor(db, orgId, { params: { slug: (await db.select().from(schema.org))[0].slug! } })))],
		['sign-up form', async () => html(signupFormPage, async () => signupForm.load(await eventFor(db, orgId, { params: { slug: (await db.select().from(schema.org))[0].slug! } })))],
		['my shifts', async () => {
			const token = await personToken(db, orgId, BLAKE);
			return html(minePage, async () => mine.load(await ev(`/v/${token}`, { token })));
		}],
		['can\'t make it', async () => {
			const token = await personToken(db, orgId, BLAKE);
			const key = (await bookingOf(BLAKE, MARKET_THU)).source_key;
			return html(cantPage, async () => cant.load(await ev(`/v/${token}/cant?booking=${encodeURIComponent(key)}`, { token })));
		}]
	];

	test('mirror: every remaining page has at most one primary, and shut pages answer 403 or 404', async () => {
		const MIRROR_STATUS: Record<string, number> = {
			priorities: 403,
			handoff: 403,
			join: 404,
			'sign-up form': 404,
			'my shifts': 404,
			"can't make it": 404
		};
		for (const [name, run] of PAGES) {
			const r = await outcome(run);
			if (name in MIRROR_STATUS) {
				expect(r.thrown?.status, name).toBe(MIRROR_STATUS[name]);
			} else {
				expect(r.thrown, name).toBeUndefined();
				expect(primaries(r.returned as string), name).toBeLessThanOrEqual(1);
			}
		}
	});

	test('moved: every remaining page has at most one primary, and move over redirects to /settings', async () => {
		await moveOver(db, orgId, new Date());
		for (const [name, run] of PAGES) {
			const r = await outcome(run);
			if (name === 'move over') {
				expect(r.thrown, name).toMatchObject({ status: 303, location: '/settings' });
			} else {
				expect(r.thrown, name).toBeUndefined();
				expect(primaries(r.returned as string), name).toBeLessThanOrEqual(1);
			}
		}
	});

	test('each team member is one list item, in order: who, then the role', async () => {
		await db.insert(schema.member).values({ org_id: orgId, email: 'row@example.org', role: 'viewer' });
		const data = (await settings.load(await ev('/settings'))) as { members: { email: string; role: string }[] };
		const items = listItems(await html(settingsPage, async () => data));
		const rows = data.members.map((m) => items.findIndex((t) => t.startsWith(m.email)));
		expect(rows.every((i) => i >= 0)).toBe(true);
		expect(rows).toEqual([...rows].sort((a, b) => a - b));
		expect(items[rows[data.members.findIndex((m) => m.email === 'row@example.org')]]).toMatch(/^row@example\.org Viewer\b/);
	});
});


describe('petition places (change 35)', () => {
	const PLACES = [
		{ name: 'Specimen Square', average: 31.8, shifts: 6 },
		{ name: 'Sample Farmers Market', average: 15.9, shifts: 20 },
		{ name: 'Test Grocery', average: 8, shifts: 1 }
	];
	const draw = async (byPlace: typeof PLACES) => {
		const data = await petition.load(await eventFor(db, orgId, { path: '/petition' }));
		return render(petitionPage as never, { props: { data: { ...(data as object), byPlace }, form: null } as never }).body;
	};

	test('petition places render as a list of bars, widest = largest count', async () => {
		const body = await draw(PLACES);
		const list = body.match(/<ul class="bars[^"]*"[\s\S]*?<\/ul>/)?.[0] ?? '';
		expect(list).not.toBe('');
		expect(list.match(/<li\b/g)).toHaveLength(3);
		const widths = [...list.matchAll(/class="bar-fill[^"]*" style="width:([\d.]+)%"/g)].map((m) => Number(m[1]));
		expect(widths).toEqual([100, 50, 25.2]);
		expect(list).toContain('Specimen Square');
		expect(list).toContain('6 shifts');
		expect(list).toContain('1 shift<');
		expect(body).not.toMatch(/<svg class="chart"[^>]*aria-label="Signatures per volunteer/);
	});
	// A zero largest count: tests/components/petition.test.ts (PlaceBars).
});

describe('sheets to distribute on Who has sheets and Updates (8.3, 8.4)', () => {
	// Today is Tuesday, December 2; Robin is on Thursday's Example Market shift.
	const ROBIN = 'email:robin@example.org';
	const ROBIN_THU = 'booking:robin:thu';
	const FROM = encodeURIComponent('/petition/sheets');
	const sheetsData = async () => (await sheets.load(await eventFor(db, orgId, { path: '/petition/sheets' }))) as {
		arrange: { bookingKey: string; key: { label: string; href?: string } | null }[];
	};
	const sheetsBody = async () => render(sheetsPage as never, { props: { data: await sheetsData(), form: null } as never }).body;

	async function robinOnThursday(mode: 'mirror' | 'synced' | 'moved') {
		await db.update(schema.org).set({ mode, petition_on: true }).where(eq(schema.org.id, orgId));
		await forOrg(db, orgId).insert(schema.person, { source_key: ROBIN, source_row: 0, name: 'Robin Example', phone: '202-555-0199', home_address: '12 Sample St NE' });
		await forOrg(db, orgId).insert(schema.booking, { source_key: ROBIN_THU, source_row: 0, person_key: ROBIN, shift_key: MARKET_THU, state: 'booked' });
	}
	const answer = (has: 'dropoff' | 'pickup') =>
		saveSheetPlan(db, orgId, 'o', [ROBIN_THU], { has, sheets: 20, deliverTo: has === 'dropoff' ? '12 Sample St NE' : null, wantBy: null, pickupAt: has === 'pickup' ? 'Office front desk' : null });

	test('Updates and Who has sheets name the window alike', async () => {
		await robinOnThursday('moved');
		const n = (await sheetsData()).arrange.length;
		expect(n).toBeGreaterThan(0);
		expect(await sheetsBody()).toContain(`Sheets to distribute (next 7 days) · ${n}`);
		// Updates keeps a window per member, so the member is a stored row.
		const [me] = await db.insert(schema.member).values({ org_id: orgId, email: 'dana@example.org', role: 'organizer' }).returning();
		const u = (await updates.load(await eventFor(db, orgId, { path: '/updates', memberId: me.id }))) as { groups: { kind: string; heading: string }[] };
		expect(u.groups.find((g) => g.kind === 'sheets')?.heading).toBe(`Sheets to distribute (next 7 days) · ${n}`);
		// Sheets to distribute comes right after Answers to record.
		const kinds = u.groups.map((g) => g.kind);
		expect(kinds.indexOf('sheets')).toBe(kinds.includes('answers') ? kinds.indexOf('answers') + 1 : 0);
		// Thursday is within 3 days: red on both.
		const robinRow = (await sheetsData()).arrange.find((r) => r.bookingKey === ROBIN_THU) as { late?: boolean } | undefined;
		expect(robinRow?.late).toBe(true);
		expect(textOf(await sheetsBody())).toContain('Thursday at Example Market');
		const robinItem = (u as unknown as { groups: { kind: string; rows: { words: string; late?: boolean }[] }[] }).groups.find((g) => g.kind === 'sheets')!.rows.find((r) => r.words.startsWith('Robin'));
		expect(robinItem).toMatchObject({ words: 'Robin has no sheets assigned for Thursday at Example Market.', late: true });
		const body = render(updatesPage as never, { props: { data: u, form: null } as never }).body;
		// The heading reads "distribute", the organizer's word for this job (Dom, 2026-12-06).
		expect(body).toContain(`Sheets to distribute (next 7 days) · ${n}`);
		expect(body).not.toContain('Sheets to arrange');
		expect(textOf(body)).toContain('Robin has no sheets assigned for Thursday at Example Market.');
	});

	test('mirror: the page has no arrange keys', async () => {
		await robinOnThursday('mirror');
		const body = await sheetsBody();
		expect(body).toContain('Robin Example');
		expect(body).toContain('Change it in the workbook.');
		expect((await sheetsData()).arrange.every((r) => r.key === null)).toBe(true);
		for (const key of ['Ask Robin about sheets', '/petition/giver', '/petition/plan?', 'Answer for Robin']) expect(body).not.toContain(key);
	});

	test('synced: rows say what the app wrote on the Sheet log and offer Sheets are assigned', async () => {
		await robinOnThursday('synced');
		expect(await answer('dropoff')).toMatchObject({ ok: true });
		const [stack] = await forOrg(db, orgId).select(schema.sheet_stack, eq(schema.sheet_stack.person_key, ROBIN));
		// The answer reaches the Sheet log at once (2026-12-09); this test pins the words to a write of its own, dated Dec 1.
		const answered = await forOrg(db, orgId).select(schema.sheet_write, eq(schema.sheet_write.record_key, `stack:${stack.id}`));
		expect(answered.map((w) => w.cells.Circulator)).toContain('Robin Example');
		await forOrg(db, orgId).delete(schema.sheet_write, eq(schema.sheet_write.record_key, `stack:${stack.id}`));
		await forOrg(db, orgId).update(schema.sheet_stack, { sheet_log_id: 'S0009' }, eq(schema.sheet_stack.id, stack.id));
		const at = new Date('2025-12-01T15:00:00Z');
		await forOrg(db, orgId).insert(schema.sheet_write, {
			tab: 'Sheet log',
			sheet_id: 'S0009',
			kind: 'update',
			cells: { Circulator: 'Robin Example', Sheets: '20' },
			record_key: `stack:${stack.id}`,
			created_at: at,
			written_at: at
		});
		const row = (await sheetsData()).arrange.find((r) => r.bookingKey === ROBIN_THU);
		expect(row?.key).toEqual({ label: 'Sheets are assigned', href: `/petition/giver?booking=${encodeURIComponent(ROBIN_THU)}&from=${FROM}` });
		const body = await sheetsBody();
		expect(body).toContain('The app wrote this on the Sheet log: Robin Example, Dec 1');
		expect(body).toMatch(/When the sheets reach Robin, type Delivered on on Robin(&#39;|')s Sheet log row\./);
	});

	test('synced: a pickup row offers Sheets are ready for Robin, and the giver page names a drop spot', async () => {
		await robinOnThursday('synced');
		await db.update(schema.org).set({ drop_spots: [{ name: 'Office front desk', taker: null }] }).where(eq(schema.org.id, orgId));
		await answer('pickup');
		const row = (await sheetsData()).arrange.find((r) => r.bookingKey === ROBIN_THU);
		expect(row?.key?.label).toBe('Sheets are ready for Robin');
		const back = '/pipeline?stop=2';
		const path = `/petition/giver?booking=${encodeURIComponent(ROBIN_THU)}&from=${encodeURIComponent(back)}`;
		const data = (await giver.load(await eventFor(db, orgId, { path }))) as { title: string; spots: string[]; from: string };
		expect(data).toMatchObject({ title: 'Sheets are ready for Robin', spots: ['Office front desk'], from: back });
		const page = render(giverPage as never, { props: { data, form: null } as never }).body;
		expect(page).toContain('value="spot:Office front desk"');
		const save = (from: string) =>
			outcome(async () => giver.actions.assign(await eventFor(db, orgId, { path, form: { booking: ROBIN_THU, giver: 'spot:Office front desk', day: '2025-12-04', from } })));
		expect((await save(back)).thrown).toMatchObject({ status: 303, location: back });
		const [p] = await forOrg(db, orgId).select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, ROBIN_THU));
		expect(p).toMatchObject({ giver_kind: 'spot', giver: 'Office front desk', giver_day: '2025-12-04' });
		expect((await save('//evil.example')).thrown).toMatchObject({ status: 303, location: '/petition/sheets' });
		// Assigned: the row leaves the list.
		expect((await sheetsData()).arrange.some((r) => r.bookingKey === ROBIN_THU)).toBe(false);
		// Mirror has no giver page.
		await db.update(schema.org).set({ mode: 'mirror' }).where(eq(schema.org.id, orgId));
		expect((await outcome(async () => giver.load(await eventFor(db, orgId, { path })))).thrown?.status).toBe(403);
	});

	test('moved: Plan the drop-off opens the plan form with the open run', async () => {
		await robinOnThursday('moved');
		await answer('dropoff');
		const [run] = await forOrg(db, orgId).select(schema.sheet_run, eq(schema.sheet_run.person_key, ROBIN));
		const row = (await sheetsData()).arrange.find((r) => r.bookingKey === ROBIN_THU);
		expect(row?.key).toEqual({ label: 'Plan the drop-off', href: `/petition/plan?fill=${run.id}` });
		expect(row?.key?.href).not.toMatch(/[?&]run=/);
		const form = (await plan.load(await eventFor(db, orgId, { path: row!.key!.href! }))) as { stage: string; runId: string | null; personKey: string };
		expect(form).toMatchObject({ stage: 'plan', runId: run.id, personKey: ROBIN });
	});
});

describe('the Petition sheets panel on the person page (8.2)', () => {
	// Today is Tuesday, December 2; each person is on Thursday's Example Market shift.
	const FINLEY = 'email:finley@example.org';
	const FINLEY_THU = 'booking:finley:thu';
	const AVERY = 'email:avery.sample@example.org';
	const AVERY_THU = 'booking:avery:thu';
	const q = encodeURIComponent;

	async function on(mode: 'mirror' | 'synced' | 'moved', who: 'finley' | 'avery' = 'finley') {
		await db.update(schema.org).set({ mode, petition_on: true }).where(eq(schema.org.id, orgId));
		const [key, name, booking] = who === 'finley' ? [FINLEY, 'Finley Mock', FINLEY_THU] : [AVERY, 'Avery Sample', AVERY_THU];
		await forOrg(db, orgId).insert(schema.person, { source_key: key, source_row: 0, name, phone: '202-555-0111', home_address: '12 Sample St NE' });
		await forOrg(db, orgId).insert(schema.booking, { source_key: booking, source_row: 0, person_key: key, shift_key: MARKET_THU, state: 'booked' });
		return key;
	}
	const load = async (key: string) => (await person.load(await eventFor(db, orgId, { path: `/people/${q(key)}`, params: { key } }))) as never as Record<string, any>;
	const page = async (key: string) => render(personPage as never, { props: { data: await load(key), form: null } as never }).body;

	test('the panel lists each shift ahead with its tag, return line and key', async () => {
		const key = await on('moved');
		await saveSheetPlan(db, orgId, 'o', [FINLEY_THU], { has: 'dropoff', sheets: 20, deliverTo: '12 Sample St NE', wantBy: null, pickupAt: null });
		const data = await load(key);
		expect(data.sheetsPanel.lines).toHaveLength(1);
		expect(data.sheetsPanel.lines[0]).toMatchObject({
			bookingKey: FINLEY_THU,
			tag: { words: 'Needs a drop-off' },
			returnLine: 'After: pick up from 12 Sample St NE',
			key: { label: 'Plan the drop-off' }
		});
		const body = await page(key);
		expect(body).toContain('Petition sheets');
		expect(body).toContain('Needs a drop-off');
		expect(body).toContain('After: pick up from 12 Sample St NE');
		expect(body).toContain('Plan the drop-off');
		// The petition off: no panel.
		await db.update(schema.org).set({ petition_on: false }).where(eq(schema.org.id, orgId));
		expect((await load(key)).sheetsPanel).toBeNull();
		expect(await page(key)).not.toContain('Petition sheets');
	});

	test('what the person has: the record against what they say, and the red gap line', async () => {
		const key = await on('moved', 'avery');
		await saveSheetPlan(db, orgId, 'o', [AVERY_THU], { has: 'have', sheets: 20, deliverTo: null, wantBy: null, pickupAt: null });
		await forOrg(db, orgId).insert(schema.handoff, { source_key: 'h1', source_row: 0, person_key: key, date: '2025-11-28', what_happened: 'Blank sheets delivered', sheets: 40 });
		// Avery also runs sheets: a later stock row is not Avery's own sheets out, so "since" keeps the drop-off's day (C3, PF11).
		await forOrg(db, orgId).insert(schema.handoff, { source_key: 'h-stock', source_row: 0, person_key: key, runner_key: key, date: '2025-11-30', what_happened: 'Blank sheets delivered', sheets: 60 });
		await forOrg(db, orgId).update(schema.person, { home_address: null }, eq(schema.person.source_key, key));
		const body = await page(key);
		expect(body).toContain('What Avery has');
		expect(body).toContain('Avery says about 20. The record shows 40 out since November 28.');
		expect(body).toMatch(/<p class="[^"]*\bgap\b[^"]*">Gave sheets with no address on file<\/p>/);
		// One panel: the line is not also above the shifts.
		expect(body.match(/Gave sheets with no address on file/g)).toHaveLength(1);
	});

	test('Answer for Finley saves a plan with the member as author', async () => {
		const key = await on('moved');
		const path = `/people/${q(key)}`;
		const done = await outcome(async () =>
			person.actions.sheets(await eventFor(db, orgId, { path, params: { key }, form: { booking: FINLEY_THU, has: 'pickup', sheets: '30', pickup_at: 'Office front desk' } }))
		);
		expect(done.thrown).toMatchObject({ status: 303, location: path });
		const [p] = await forOrg(db, orgId).select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, FINLEY_THU));
		expect(p).toMatchObject({ has: 'pickup', sheets: 30, answered_by: 'someone@example.org' });
		const [line] = await db.select().from(schema.change).where(eq(schema.change.by, 'someone@example.org'));
		expect(line).toBeDefined();
		// A booking that is not this person's is refused.
		await on('moved', 'avery');
		const bad = await outcome(async () => person.actions.sheets(await eventFor(db, orgId, { path, params: { key }, form: { booking: AVERY_THU, has: 'unsure' } })));
		expect((bad.returned as { status: number }).status).toBe(400);
		// Mirror answers 403.
		await db.update(schema.org).set({ mode: 'mirror' }).where(eq(schema.org.id, orgId));
		const m = await outcome(async () => person.actions.sheets(await eventFor(db, orgId, { path, params: { key }, form: { booking: FINLEY_THU, has: 'unsure' } })));
		expect(m.thrown?.status).toBe(403);
	});

	test('the job page saves and returns to where it came from', async () => {
		const key = await on('moved');
		const path = `/people/${q(key)}/sheets?booking=${q(FINLEY_THU)}&from=${q('/pipeline?stop=2')}`;
		const data = (await personSheets.load(await eventFor(db, orgId, { path, params: { key } }))) as never as { first: string; from: string; booking: string };
		expect(data).toMatchObject({ first: 'Finley', from: '/pipeline?stop=2', booking: FINLEY_THU });
		const body = render(personSheetsPage as never, { props: { data, form: null } as never }).body;
		expect(body).toContain('Answer for Finley');
		const save = (from: string) =>
			outcome(async () => personSheets.actions.default(await eventFor(db, orgId, { path, params: { key }, form: { booking: FINLEY_THU, has: 'unsure', from } })));
		expect((await save('/pipeline?stop=2')).thrown).toMatchObject({ status: 303, location: '/pipeline?stop=2' });
		expect((await save('//evil.example')).thrown).toMatchObject({ status: 303, location: `/people/${q(key)}` });
		// Someone else's booking is a missing page.
		await on('moved', 'avery');
		const other = `/people/${q(key)}/sheets?booking=${q(AVERY_THU)}`;
		expect((await outcome(async () => personSheets.load(await eventFor(db, orgId, { path: other, params: { key } })))).thrown?.status).toBe(404);
	});

	test('mirror: the panel has no keys and says Change it in the workbook', async () => {
		const key = await on('mirror');
		const body = await page(key);
		expect(body).toContain('Petition sheets');
		expect(body).toContain('Shift soon, no sheets');
		expect(body).toContain('Change it in the workbook.');
		for (const gone of ['Answer for Finley', '/petition/giver', '/petition/plan?', 'Ask Finley about sheets']) expect(body).not.toContain(gone);
		expect((await load(key)).sheetsPanel.lines.every((l: { key: unknown }) => l.key === null)).toBe(true);
	});

	test('synced: the panel shows the Sheet log\'s giver and what the app planned', async () => {
		const key = await on('synced');
		await db.update(schema.org).set({ drop_spots: [{ name: 'Office front desk', taker: null }] }).where(eq(schema.org.id, orgId));
		await saveSheetPlan(db, orgId, 'o', [FINLEY_THU], { has: 'dropoff', sheets: 20, deliverTo: '12 Sample St NE', wantBy: null, pickupAt: null });
		const [stack] = await forOrg(db, orgId).select(schema.sheet_stack, eq(schema.sheet_stack.person_key, key));
		await forOrg(db, orgId).update(schema.sheet_stack, { sheet_log_id: 'S0009' }, eq(schema.sheet_stack.id, stack.id));
		const at = new Date('2025-12-01T15:00:00Z');
		await forOrg(db, orgId).insert(schema.sheet_write, {
			tab: 'Sheet log',
			sheet_id: 'S0009',
			kind: 'update',
			cells: { Circulator: 'Finley Mock', 'Who delivers': 'Alex Sample' },
			record_key: `stack:${stack.id}`,
			created_at: at,
			written_at: at
		});
		// A later read shows Morgan, typed over the app's Alex.
		const read = new Date('2025-12-01T16:00:00Z');
		const [run] = await forOrg(db, orgId).insert(schema.import_run, { started_at: read, finished_at: read, ok: true, columns: { 'Sheet log': { ID: 0, Circulator: 1, 'Who delivers': 2 } } });
		await forOrg(db, orgId).insert(schema.import_row, { run_id: run.id, tab: 'Sheet log', row_number: 5, cells: ['S0009', 'Finley Mock', 'Morgan Fixture'] });
		const body = await page(key);
		expect(body).toContain('Who delivers reads Morgan Fixture on the Sheet log, the app planned Alex Sample.');
	});

	test('synced: a dropped link says the app stopped writing, with Link again', async () => {
		const key = await on('synced');
		await saveSheetPlan(db, orgId, 'o', [FINLEY_THU], { has: 'dropoff', sheets: 20, deliverTo: '12 Sample St NE', wantBy: null, pickupAt: null });
		const [stack] = await forOrg(db, orgId).select(schema.sheet_stack, eq(schema.sheet_stack.person_key, key));
		await forOrg(db, orgId).update(schema.sheet_stack, { unlinked_at: new Date() }, eq(schema.sheet_stack.id, stack.id));
		const body = await page(key);
		expect(body).toMatch(/The app stopped writing to Finley(&#39;|')s stack/);
		expect(body).toContain('Link again');
	});

	test('moved: Yes, Avery has 20 is one press with Undo; A different number opens the handoff form prefilled', async () => {
		const key = await on('moved', 'avery');
		await saveSheetPlan(db, orgId, 'o', [AVERY_THU], { has: 'have', sheets: 20, deliverTo: null, wantBy: null, pickupAt: null });
		const data = await load(key);
		const line = data.sheetsPanel.lines[0];
		expect(line.key).toMatchObject({ label: 'Yes, Avery has 20', post: '/petition/giver?/own', fields: { person: key, count: '20', from: `/people/${q(key)}` } });
		expect(line.different).toBe(`/petition/handoff?person=${q(key)}&kind=dropped-off&sheets=20`);
		const body = await page(key);
		expect(body).toContain('Yes, Avery has 20');
		expect(body).toContain('A different number');
		expect(body).toContain(`href="/petition/handoff?person=${q(key)}&amp;kind=dropped-off&amp;sheets=20"`);
		// The press posts to the giver page's own action, writes one handoff, and returns here with Undo.
		const press = await outcome(async () => giver.actions.own(await eventFor(db, orgId, { path: '/petition/giver', form: line.key.fields })));
		expect(press.thrown).toMatchObject({ status: 303, location: `/people/${q(key)}` });
		expect(await forOrg(db, orgId).select(schema.handoff, eq(schema.handoff.person_key, key))).toHaveLength(1);
		// The handoff form opens with the count filled in.
		const start = (await handoff.load(await eventFor(db, orgId, { path: line.different }))) as { start: { sheets: string; what: string; personKey: string } };
		expect(start.start).toMatchObject({ sheets: '20', what: 'dropped-off', personKey: key });
	});
	test('two sheet counts: both as badges, the choice on /petition/count, then one line with Undo (G13)', async () => {
		const key = await on('moved');
		const scoped = forOrg(db, orgId);
		await scoped.insert(schema.person, { source_key: 'email:alex@example.org', source_row: 0, name: 'Alex Sample', can_run_sheets: true });
		await scoped.insert(schema.shift_report, { booking_key: FINLEY_THU, person_key: key, shift_key: MARKET_THU, went: 'yes', signatures: 140, sheets: 6, return_how: 'pickup', answered_by: `volunteer:${key}` });
		await scoped.insert(schema.sheet_run, { kind: 'pickup', person_key: key, runner: 'Alex Sample', runner_key: 'email:alex@example.org', date: '2025-12-05', done_at: new Date(), taken: 5 });
		const path = `/people/${q(key)}`;
		const counts = (await load(key)).sheetsPanel.counts;
		expect(counts).toEqual([expect.objectContaining({ reported: '6 sheets, Finley reported, 140 signatures', taken: '5 sheets, Alex picked up', chosen: null })]);
		// W14: a heading names whose sheets and the shift, and both counts are sheet badges.
		expect(counts[0].heading).toMatch(/^Finley's sheets( from [A-Z][a-z]+( [A-Z][a-z]+ \d+)?)?$/);
		expect(counts[0].badges).toEqual([
			{ n: 6, unit: 'sheets', what: 'Finley reported, 140 signatures', tone: 'said' },
			{ n: 5, unit: 'sheets', what: 'Alex picked up', tone: 'said' }
		]);
		let body = await page(key);
		expect(body).toContain('Until you choose, totals use the lower count, 5.');
		expect(body).toMatch(/sheets( from [^<]+)?: two counts<\/strong>/);
		expect(body).toContain("Alex's 5 is right");
		expect(body).toContain("Finley's 6 is right");
		expect(body).toContain('A different number');
		// P6: before a choice, the card says what totals use.
		expect(body).toContain('Until you choose, totals use the lower count, 5.');

		// "A different number": How many sheets came back?
		const countPath = `/petition/count?booking=${q(FINLEY_THU)}&from=${q(path)}`;
		const data = await countRoute.load(await eventFor(db, orgId, { path: countPath }));
		expect(render(countPage as never, { props: { data, form: null } as never }).body).toContain('How many sheets came back?');
		const bad = await outcome(async () => countRoute.actions.other(await eventFor(db, orgId, { path: countPath, form: { booking: FINLEY_THU, sheets: 'some', back: path } })));
		expect((bad.returned as { status: number }).status).toBe(400);
		const other = await outcome(async () => countRoute.actions.other(await eventFor(db, orgId, { path: countPath, form: { booking: FINLEY_THU, sheets: '7', back: path } })));
		expect(other.thrown).toMatchObject({ status: 303, location: path });
		const report = async () => (await scoped.select(schema.shift_report, eq(schema.shift_report.booking_key, FINLEY_THU)))[0];
		expect(await report()).toMatchObject({ count_final: 7, count_from: 'other', signatures: 140 });

		// "Alex's 5 is right" from the person page, back to it.
		const chose = await outcome(async () => countRoute.actions.choose(await eventFor(db, orgId, { path: '/petition/count', form: { booking: FINLEY_THU, from: 'run', back: path } })));
		expect(chose.thrown).toMatchObject({ status: 303, location: path });
		expect(await report()).toMatchObject({ count_final: 5, count_from: 'run' });
		body = await page(key);
		// The mockup's line (P6): whose count, who chose, the weekday, date and time; no doubled word.
		expect(body).toContain("Alex's count, chosen by you Tue Dec 2, 10 am");
		// W14: the card names whose sheets and which shift, with ": two counts" only before a choice.
		expect(body).toMatch(/Finley&#39;s sheets( from [A-Z][a-z]+)?<\/strong>|Finley's sheets( from [A-Z][a-z]+)?<\/strong>/);
		expect(body).toContain('That stays in the history.');
		expect(body).not.toContain('chosen chosen');
		expect(body).not.toContain('Until you choose');
		expect(body).toContain('Finley reported 6.');
		expect(body).toContain('action="/changes?/undo"');
		expect(body).not.toContain("Alex's 5 is right");

		// A refused press from Updates (no booking in the address) goes back there with the words, not to a 404.
		const fromUpdates = await eventFor(db, orgId, { path: '/petition/count', form: { booking: 'no-such-booking', from: 'run', back: '/updates' } });
		const refused = await outcome(async () => countRoute.actions.choose(fromUpdates));
		expect(refused.thrown).toMatchObject({ status: 303, location: '/updates' });
		const said = JSON.parse((fromUpdates as unknown as { cookies: { get: (k: string) => string } }).cookies.get('vhq_flash'));
		expect(said.words).toBe('There are not two sheet counts for that shift any more.');

		// Guarded by changer (PF29): a synced group answers 403.
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		expect((await outcome(async () => countRoute.load(await eventFor(db, orgId, { path: countPath })))).thrown?.status).toBe(403);
	});
});

describe('Enter <first>\'s report (8.2)', () => {
	const FINLEY = 'email:finley@example.org';
	const AVERY = 'email:avery.sample@example.org';
	const q = encodeURIComponent;
	const reportOf = async (booking: string) => (await forOrg(db, orgId).select(schema.shift_report, eq(schema.shift_report.booking_key, booking)))[0];

	async function on(mode: 'mirror' | 'synced' | 'moved', key: string, name: string, booking: string) {
		await db.update(schema.org).set({ mode, petition_on: true }).where(eq(schema.org.id, orgId));
		await forOrg(db, orgId).insert(schema.person, { source_key: key, source_row: 0, name, phone: '202-555-0111', home_address: '12 Sample St NE' });
		await forOrg(db, orgId).insert(schema.booking, { source_key: booking, source_row: 0, person_key: key, shift_key: MARKET_THU, state: 'confirmed' });
	}

	test("Enter Finley's report works in synced and moved, and is refused in mirror", async () => {
		// Friday: Thursday's Example Market shift is over.
		vi.setSystemTime(new Date('2025-12-05T15:00:00Z'));
		await on('moved', FINLEY, 'Finley Mock', 'booking:finley:thu');
		// The fold on the person page.
		const data = (await person.load(await eventFor(db, orgId, { path: `/people/${q(FINLEY)}`, params: { key: FINLEY } }))) as never as Record<string, any>;
		expect(data.sheetsPanel.report.booking).toBe('booking:finley:thu');
		expect(render(personPage as never, { props: { data, form: null } as never }).body).toContain("Enter Finley's report");
		// The job page, from Updates.
		const path = `/people/${q(FINLEY)}/report?booking=${q('booking:finley:thu')}&from=${q('/updates')}`;
		const page = (await personReport.load(await eventFor(db, orgId, { path, params: { key: FINLEY } }))) as never as Record<string, any>;
		expect(page).toMatchObject({ first: 'Finley', from: '/updates', report: { booking: 'booking:finley:thu', locked: null } });
		const body = render(personReportPage as never, { props: { data: page, form: null } as never }).body;
		expect(body).toContain("Enter Finley's report");
		expect(body.match(/class="key key-primary"/g)).toHaveLength(1);
		const save = (form: Record<string, string>, at = path, key = FINLEY) => outcome(async () => personReport.actions.default(await eventFor(db, orgId, { path: at, params: { key }, form })));
		const done = await save({ booking: 'booking:finley:thu', went: 'yes', signatures: '34', sheets: '6', busy: 'busy', way: 'pickup', pickup_where: '12 Sample St NE', pickup_when: 'after 5 pm', from: '/updates' });
		expect(done.thrown).toMatchObject({ status: 303, location: '/updates' });
		expect(await reportOf('booking:finley:thu')).toMatchObject({ went: 'yes', signatures: 34, sheets: 6, busy: 'busy', return_how: 'pickup', return_where: '12 Sample St NE', return_when: 'after 5 pm', answered_by: 'someone@example.org' });
		expect((await reportOf('booking:finley:thu')).finished_at).not.toBeNull();
		expect((await bookingOf(FINLEY, MARKET_THU)).with_circulator).toBe(34);
		// A count that is not a number is refused.
		const bad = await save({ booking: 'booking:finley:thu', went: 'yes', signatures: 'lots' });
		expect((bad.returned as { status: number }).status).toBe(400);

		// Synced: the fold's action on the person page saves Avery's "did not go".
		await on('synced', AVERY, 'Avery Sample', 'booking:avery:thu');
		const fold = await outcome(async () =>
			person.actions.report(await eventFor(db, orgId, { path: `/people/${q(AVERY)}`, params: { key: AVERY }, form: { booking: 'booking:avery:thu', went: 'no', way: 'blank-none' } }))
		);
		expect(fold.thrown).toMatchObject({ status: 303, location: `/people/${q(AVERY)}` });
		expect(await reportOf('booking:avery:thu')).toMatchObject({ went: 'no', return_how: 'none' });
		expect((await bookingOf(AVERY, MARKET_THU)).attendance).toBe('no-show');
		// Someone else's booking is refused.
		const other = await save({ booking: 'booking:avery:thu', went: 'yes', signatures: '3' });
		expect((other.returned as { status: number }).status).toBe(400);

		// Mirror: the page, its save and the fold's action answer 403.
		await db.update(schema.org).set({ mode: 'mirror' }).where(eq(schema.org.id, orgId));
		expect((await outcome(async () => personReport.load(await eventFor(db, orgId, { path, params: { key: FINLEY } })))).thrown?.status).toBe(403);
		expect((await save({ booking: 'booking:finley:thu', went: 'no' })).thrown?.status).toBe(403);
		const m = await outcome(async () => person.actions.report(await eventFor(db, orgId, { params: { key: FINLEY }, form: { booking: 'booking:finley:thu', went: 'no' } })));
		expect(m.thrown?.status).toBe(403);
		const mirrorData = (await person.load(await eventFor(db, orgId, { path: `/people/${q(FINLEY)}`, params: { key: FINLEY } }))) as never as Record<string, any>;
		expect(render(personPage as never, { props: { data: mirrorData, form: null } as never }).body).not.toContain('Enter Finley');
	});

	test('the saved words say the report is in only once it finished', async () => {
		vi.setSystemTime(new Date('2025-12-05T15:00:00Z'));
		await on('moved', FINLEY, 'Finley Mock', 'booking:finley:thu');
		const path = `/people/${q(FINLEY)}/report?booking=${q('booking:finley:thu')}&from=${q('/updates')}`;
		const save = async (form: Record<string, string>) => {
			const ev = await eventFor(db, orgId, { path, params: { key: FINLEY }, form });
			const r = await outcome(() => personReport.actions.default(ev));
			const raw = (ev as unknown as { cookies: { store: Map<string, string> } }).cookies.store.get('vhq_flash');
			return { r, words: raw ? (JSON.parse(raw) as { words: string }).words : null };
		};
		// The petition is on and no way back is chosen: saved, not finished.
		const part = await save({ booking: 'booking:finley:thu', went: 'yes', signatures: '34', from: '/updates' });
		expect(part.r.thrown).toMatchObject({ status: 303, location: '/updates' });
		expect((await reportOf('booking:finley:thu')).finished_at).toBeNull();
		expect(part.words).toBe("Saved. Finley's report is not finished yet: choose how the sheets get back.");
		const whole = await save({ booking: 'booking:finley:thu', went: 'yes', signatures: '34', way: 'pickup', pickup_where: '12 Sample St NE', from: '/updates' });
		expect((await reportOf('booking:finley:thu')).finished_at).not.toBeNull();
		expect(whole.words).toBe("Saved. Finley's report is in.");
	});

	test('the person page shows the last report, and the job page keeps a saved drop-off time', async () => {
		vi.setSystemTime(new Date('2025-12-05T15:00:00Z'));
		await on('moved', FINLEY, 'Finley Mock', 'booking:finley:thu');
		await db.update(schema.org).set({ drop_spots: [{ name: 'office front desk', taker: null }] }).where(eq(schema.org.id, orgId));
		const path = `/people/${q(FINLEY)}/report?booking=${q('booking:finley:thu')}&from=${q('/updates')}`;
		const before = (await person.load(await eventFor(db, orgId, { path: `/people/${q(FINLEY)}`, params: { key: FINLEY } }))) as never as Record<string, any>;
		expect(before.sheetsPanel.lastReport).toBeNull();
		await outcome(async () =>
			personReport.actions.default(
				await eventFor(db, orgId, { path, params: { key: FINLEY }, form: { booking: 'booking:finley:thu', went: 'yes', signatures: '34', busy: 'busy', go_back: 'yes', way: 'dropoff:office front desk', dropoff_when_0: 'Monday', from: '/updates' } })
			)
		);
		const data = (await person.load(await eventFor(db, orgId, { path: `/people/${q(FINLEY)}`, params: { key: FINLEY } }))) as never as Record<string, any>;
		const line = 'Thursday at Example Market: went, 34 signatures, busy, worth going back. Way back: drops them at the office front desk, Monday.';
		expect(data.sheetsPanel.lastReport).toBe(line);
		expect(render(personPage as never, { props: { data, form: null } as never }).body).toContain(line);
		// The job page prefills the saved time under its drop spot.
		const page = (await personReport.load(await eventFor(db, orgId, { path, params: { key: FINLEY } }))) as never as Record<string, any>;
		expect(page.report.values).toMatchObject({ way: 'dropoff:office front desk', dropoffWhen: 'Monday' });
		expect(render(personReportPage as never, { props: { data: page, form: null } as never }).body).toMatch(/name="dropoff_when_0" value="Monday"/);
	});

	test('mirror: the collect list has no keys', async () => {
		vi.setSystemTime(new Date('2025-12-06T15:00:00Z'));
		await on('mirror', FINLEY, 'Finley Mock', 'booking:finley:thu');
		await forOrg(db, orgId).update(schema.booking, { with_circulator: 34 }, eq(schema.booking.source_key, 'booking:finley:thu'));
		const data = (await sheets.load(await eventFor(db, orgId, { path: '/petition/sheets' }))) as never as Record<string, any>;
		// The list's words are tests/routes/petitionStages.test.ts; here, that a mirror group gets no key.
		expect(data.collect.some((e: { people: { key: string }[] }) => e.people[0].key === FINLEY)).toBe(true);
		expect(data.collect.every((e: { keys: unknown[]; type: string | null }) => e.keys.length === 0 && e.type === null)).toBe(true);
		const body = render(sheetsPage as never, { props: { data, form: null } as never }).body;
		for (const key of ['Call or text', 'Choose who picks up', 'Got them', '/petition/plan?kind=pickup']) expect(body).not.toContain(key);
	});
});

describe('naming who picks up (9, S10, G24)', () => {
	// Saturday: Finley reported 34 signatures from Thursday's Example Market shift and asked for a pickup at home.
	const FINLEY = 'email:finley@example.org';
	const B = 'booking:finley:thu';
	const DANA = 'dana@example.org';
	const q = encodeURIComponent;
	type Entry = { people: { key: string }[]; keys: { label: string; href: string }[]; type: string | null; wrote: string | null };
	const sheetsData = async () => (await sheets.load(await eventFor(db, orgId, { path: '/petition/sheets' }))) as never as { collect: Entry[] } & Record<string, unknown>;
	const finleyRow = async () => (await sheetsData()).collect.find((e) => e.people[0].key === FINLEY)!;
	const planOf = async () => (await forOrg(db, orgId).select(schema.sheet_plan, eq(schema.sheet_plan.booking_key, B)))[0];

	async function finleyReported(mode: 'synced' | 'moved', when: string | null = null) {
		vi.setSystemTime(new Date('2025-12-06T15:00:00Z'));
		await db.update(schema.org).set({ mode, petition_on: true }).where(eq(schema.org.id, orgId));
		await db.insert(schema.member).values({ org_id: orgId, email: DANA, role: 'organizer', name: 'Dana Organizer' });
		const s = forOrg(db, orgId);
		await s.insert(schema.person, { source_key: FINLEY, source_row: 0, name: 'Finley Mock', phone: '202-555-0111', home_address: '12 Sample St NE' });
		await s.insert(schema.booking, { source_key: B, source_row: 0, person_key: FINLEY, shift_key: MARKET_THU, state: 'confirmed', with_circulator: 34 });
		await saveSheetPlan(db, orgId, DANA, [B], { has: 'have', sheets: 10, deliverTo: null, wantBy: null, pickupAt: null });
		await s.insert(schema.shift_report, {
			booking_key: B,
			person_key: FINLEY,
			shift_key: MARKET_THU,
			went: 'yes',
			signatures: 34,
			return_how: 'pickup',
			return_where: '12 Sample St NE',
			return_when: when,
			answered_by: `volunteer:${FINLEY}`,
			finished_at: new Date('2025-12-04T20:00:00Z')
		});
	}

	test('synced: Name who picks up opens the job page and its save names the collector', async () => {
		await finleyReported('synced');
		const before = await finleyRow();
		const path = `/petition/collector?booking=${q(B)}&from=${q('/petition/sheets#still-out')}`;
		expect(before.keys).toEqual([{ label: 'Name who picks up', href: path }]);
		expect(before.type).toBeNull();
		// Updates: the pickup item has the same key, back to Updates.
		const [me] = await db.select().from(schema.member).where(eq(schema.member.email, DANA));
		const u = (await updates.load(await eventFor(db, orgId, { path: '/updates', memberId: me.id }))) as { groups: { rows: { id: string; actions: { label: string; href?: string }[] }[] }[] };
		const item = u.groups.flatMap((g) => g.rows).find((r) => r.id === `pickup-unplanned:${B}`)!;
		expect(item.actions[0]).toEqual({ label: 'Name who picks up', href: `/petition/collector?booking=${q(B)}&from=${q('/updates')}` });
		expect(item.actions.some((a) => a.label === 'Plan the pickup')).toBe(false);

		const data = (await collector.load(await eventFor(db, orgId, { path }))) as never as Record<string, any>;
		expect(data).toMatchObject({ title: 'Name who picks up', job: 'pickup', first: 'Finley', where: '12 Sample St NE', from: '/petition/sheets#still-out' });
		const page = render(collectorPage as never, { props: { data, form: null } as never }).body;
		expect(page).toContain('Name who picks up');
		expect(page).toContain(`value="member:${DANA}"`);
		expect(page.match(/class="key key-primary"/g)).toHaveLength(1);
		const save = (form: Record<string, string>) => outcome(async () => collector.actions.default(await eventFor(db, orgId, { path, form: { booking: B, from: '/petition/sheets', ...form } })));
		expect((await save({ who: 'nobody' })).returned).toMatchObject({ status: 400 });
		expect((await save({ who: `member:${DANA}`, where: '12 Sample St NE', day: '2025-12-08' })).thrown).toMatchObject({ status: 303, location: '/petition/sheets' });
		expect(await planOf()).toMatchObject({ collector: DANA, collect_on: '2025-12-08' });
		// Named: the item leaves Updates; the row now carries the words to type.
		const after = await finleyRow();
		expect(after.keys).toEqual([]);
		expect(after.type).toBe("When someone has them, type Collected on on Finley's Sheet log row.");
		// A typed name works without script too.
		expect((await save({ who: 'name:', typed: 'Morgan Fixture' })).thrown).toMatchObject({ status: 303 });
		expect((await planOf()).collector).toBe('Morgan Fixture');
		// Mirror has no collector page.
		await db.update(schema.org).set({ mode: 'mirror' }).where(eq(schema.org.id, orgId));
		expect((await outcome(async () => collector.load(await eventFor(db, orgId, { path })))).thrown?.status).toBe(403);
	});

	test('synced: words to type only for cells the app never writes', async () => {
		await finleyReported('synced');
		await outcome(async () =>
			collector.actions.default(await eventFor(db, orgId, { form: { booking: B, who: `member:${DANA}`, where: '12 Sample St NE' } }))
		);
		// No time yet: Add the time, on its own job page.
		const row = await finleyRow();
		const time = `/petition/collector?booking=${q(B)}&job=time&from=${q('/petition/sheets#still-out')}`;
		expect(row.keys).toEqual([{ label: 'Add the time', href: time }]);
		const data = (await collector.load(await eventFor(db, orgId, { path: time }))) as never as Record<string, any>;
		expect(data).toMatchObject({ title: 'Add the time', job: 'time' });
		expect((await outcome(async () => collector.actions.default(await eventFor(db, orgId, { path: time, form: { booking: B, job: 'time', when: 'Monday after 5 pm' } })))).thrown).toMatchObject({ status: 303 });
		expect((await forOrg(db, orgId).select(schema.shift_report, eq(schema.shift_report.booking_key, B)))[0].return_when).toBe('Monday after 5 pm');
		expect((await planOf()).collect_on).toBeNull();

		// What the app wrote on the stack's row, with the Circulator and the day.
		const plan = await planOf();
		await forOrg(db, orgId).update(schema.sheet_stack, { sheet_log_id: 'S0009' }, eq(schema.sheet_stack.id, plan.stack_id!));
		const at = new Date('2025-12-06T15:00:00Z');
		await forOrg(db, orgId).insert(schema.sheet_write, {
			tab: 'Sheet log',
			sheet_id: 'S0009',
			kind: 'update',
			cells: { Circulator: 'Finley Mock', 'Who collects': 'Dana Organizer', 'Collect at': '12 Sample St NE' },
			record_key: `stack:${plan.stack_id}`,
			created_at: at,
			written_at: at
		});
		const data2 = await sheetsData();
		const mine = data2.collect.find((e) => e.people[0].key === FINLEY)!;
		expect(mine.wrote).toBe('Finley Mock, Dec 6');
		expect(mine.keys).toEqual([]);
		const body = render(sheetsPage as never, { props: { data: data2, form: null } as never }).body;
		expect(body).toContain('The app wrote this on the Sheet log: Finley Mock, Dec 6');
		expect(body).toMatch(/When someone has them, type Collected on on Finley(&#39;|')s Sheet log row\./);
		// Never words to type for a cell the app writes, and no moved keys.
		for (const gone of ['type Who collects', 'type Collect at', 'type Collection scheduled', 'type Who picks up', 'type Pick up at', 'type Due back', 'Got them', 'Plan the pickup', 'Choose who picks up']) expect(body).not.toContain(gone);
	});

	test('moved: Choose who picks up opens the collector page and a runner fills the pickup run', async () => {
		await finleyReported('moved', 'after 5 pm');
		await forOrg(db, orgId).insert(schema.person, { source_key: 'email:alex@example.org', source_row: 0, name: 'Alex Sample', can_run_sheets: true });
		const path = `/petition/collector?booking=${q(B)}&from=${q('/petition/sheets#still-out')}`;
		expect((await finleyRow()).keys).toEqual([{ label: 'Choose who picks up', href: path }]);
		const data = (await collector.load(await eventFor(db, orgId, { path }))) as never as Record<string, any>;
		expect(data).toMatchObject({ title: 'Choose who picks up', job: 'pickup', from: '/petition/sheets#still-out' });
		expect(render(collectorPage as never, { props: { data, form: null } as never }).body).toContain('value="runner:email:alex@example.org"');
		const saved = await outcome(async () =>
			collector.actions.default(await eventFor(db, orgId, { path, form: { booking: B, who: 'runner:email:alex@example.org', day: '2025-12-08', from: '/petition/sheets#still-out' } }))
		);
		expect(saved.thrown).toMatchObject({ status: 303, location: '/petition/sheets#still-out' });
		const runs = await forOrg(db, orgId).select(schema.sheet_run, eq(schema.sheet_run.person_key, FINLEY));
		expect(runs).toEqual([expect.objectContaining({ kind: 'pickup', runner: 'Alex Sample', runner_key: 'email:alex@example.org', date: '2025-12-08' })]);
	});

	test('synced: Choose who receives them names who takes a drop-off at a spot with no keeper', async () => {
		await finleyReported('synced', 'Monday');
		await db.update(schema.org).set({ drop_spots: [{ name: 'office front desk', taker: null }] }).where(eq(schema.org.id, orgId));
		await forOrg(db, orgId).update(schema.shift_report, { return_how: 'dropoff', return_where: 'office front desk' }, eq(schema.shift_report.booking_key, B));
		const dropRow = async () => ((await sheetsData()) as never as { dropoffs: Entry[] }).dropoffs.find((e) => e.people[0].key === FINLEY)!;
		const path = `/petition/collector?booking=${q(B)}&job=receive&from=${q('/petition/sheets#still-out')}`;
		expect((await dropRow()).keys).toEqual([{ label: 'Choose who receives them', href: path }]);
		const data = (await collector.load(await eventFor(db, orgId, { path }))) as never as Record<string, any>;
		expect(data).toMatchObject({ title: 'Choose who receives them', job: 'receive', where: 'office front desk' });
		const page = render(collectorPage as never, { props: { data, form: null } as never }).body;
		expect(page).toContain("Who receives Finley");
		expect(page).toContain(`value="member:${DANA}"`);
		const saved = await outcome(async () => collector.actions.default(await eventFor(db, orgId, { path, form: { booking: B, job: 'receive', who: `member:${DANA}`, where: 'office front desk', from: '/petition/sheets' } })));
		expect(saved.thrown).toMatchObject({ status: 303, location: '/petition/sheets' });
		expect(await planOf()).toMatchObject({ collector: DANA, return_how: 'dropoff', return_where: 'office front desk' });
		// Someone takes them now: the words to type for the cells the app never writes, and no key.
		const after = await dropRow();
		expect(after.keys).toEqual([]);
		expect(after.type).toBe("When they arrive, type Collected on on Finley's Sheet log row.");
	});
});
