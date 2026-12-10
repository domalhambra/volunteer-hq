import { beforeEach, describe, expect, test, vi } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { render } from 'svelte/server';
import { createRawSnippet } from 'svelte';
import * as schema from '../../src/lib/server/db/schema';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { eventFor, outcome } from '../helpers/event';
import { controls, elements } from '../helpers/html';
import { personStops, stopMove, stopNow } from '../../src/lib/server/app/pipeline';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));
vi.mock('$app/state', () => ({ page: { url: new URL('http://localhost/'), state: {} } }));

import * as people from '../../src/routes/(app)/people/+page.server';
import PeoplePage from '../../src/routes/(app)/people/+page.svelte';
import * as person from '../../src/routes/(app)/people/[key]/+page.server';
import PersonPage from '../../src/routes/(app)/people/[key]/+page.svelte';
import * as book from '../../src/routes/(app)/book/+page.server';
import * as changes from '../../src/routes/(app)/changes/+page.server';
import * as messages from '../../src/routes/(app)/messages/+page.server';
import MessagesPage from '../../src/routes/(app)/messages/+page.svelte';
import * as sheets from '../../src/routes/(app)/petition/sheets/+page.server';
import SheetsPage from '../../src/routes/(app)/petition/sheets/+page.svelte';
import * as after from '../../src/routes/(app)/after/+page.server';
import * as callList from '../../src/routes/(app)/people/call/+page.server';
import * as callPage from '../../src/routes/(app)/people/[key]/call/+page.server';
import * as report from '../../src/routes/(app)/people/[key]/report/+page.server';
import * as collector from '../../src/routes/(app)/petition/collector/+page.server';
import DayRow from '../../src/lib/components/DayRow.svelte';
import StopDisc from '../../src/lib/components/StopDisc.svelte';
import Layout from '../../src/routes/(app)/+layout.svelte';

// Made-up people only: the made-up workbook, plus Rowan Example as a new signup.
type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;
const PLAZA_FRI = 'shift:place:test plaza:2025-12-05:11:00-14:00';
const ROWAN = 'new:rowan';
const group = async () => (await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0];

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2025-12-02T15:00:00Z'));
	vi.spyOn(console, 'error').mockImplementation(() => {});
	db = await testDb();
	held.db = db;
	orgId = await seededGroup(db);
	await db.update(schema.org).set({ mode: 'moved', petition_on: true }).where(eq(schema.org.id, orgId));
	await db.insert(schema.person).values({ org_id: orgId, source_key: ROWAN, source_row: 900, name: 'Rowan Example', phone: '202-555-0100', email: 'rowan@example.org', is_new: true });
	await db.insert(schema.signup_answer).values({ org_id: orgId, source_key: 'su-rowan', source_row: 901, tab: 'Signups', person_key: ROWAN, submitted_on: '2025-12-01', answers: [] });
});

const draw = async (route: { load: (e: never) => unknown }, Page: unknown, path: string, params: Record<string, string> = {}) => {
	const data = (await route.load(await eventFor(db, orgId, { path, params }))) as Record<string, unknown>;
	return render(Page as never, { props: { data, form: null } as never }).body;
};
const text = (html: string) => html.replace(/<!--[^>]*-->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

describe('the stop marker', () => {
	test('People shows the disc and tag, and keeps its own keys plus Plan it (P8)', async () => {
		const body = await draw(people, PeoplePage, '/people?show=all');
		const rows = elements(body, 'li').filter((li) => elements(li.html, 'span').some((e) => e.attrs.role === 'img' && e.attrs['aria-label']?.startsWith('Stop ')));
		const rowan = rows.find((r) => r.text.includes('Rowan Example'))!;
		const disc = elements(rowan.html, 'span').find((e) => e.attrs.role === 'img')!;
		expect(disc.attrs['aria-label']).toBe('Stop 1, Volunteer signed up');
		// The disc, the name, then the stop's tag.
		expect(rowan.text).toMatch(/^1 Rowan Example Signed up\b/);
		expect(rows.length).toBeGreaterThan(1);
		for (const r of rows) {
			// Every key but the person's own name link.
			const keys = [...controls(r.html).filter((c) => !/^\/people\/[^/?#]+$/.test(c.attrs.href ?? '')), ...elements(r.html, 'summary')].map((c) => c.text);
			expect(keys.length).toBeGreaterThan(0);
			for (const k of keys) expect(k, k).toMatch(/^(Call|Text|Email|Place \S+|After a call|Left a message|No answer|Can't help now|Plan it)$/);
		}
	});

	test('P8: a person waiting for a drop-off has Plan it on People, opening the plan form', async () => {
		const [shift] = await db.select().from(schema.shift).where(and(eq(schema.shift.org_id, orgId), eq(schema.shift.source_key, PLAZA_FRI)));
		await db.update(schema.person).set({ home_address: '12 Sample St NE' }).where(and(eq(schema.person.org_id, orgId), eq(schema.person.source_key, ROWAN)));
		const ev = await eventFor(db, orgId, { path: '/book', form: { person: ROWAN, shift: shift.source_key, how: 'book' } });
		await outcome(() => (book.actions.book as never as (e: never) => unknown)(ev as never));
		const [b] = await db.select().from(schema.booking).where(and(eq(schema.booking.org_id, orgId), eq(schema.booking.person_key, ROWAN)));
		const { saveSheetPlan } = await import('../../src/lib/server/app/sheetPlan');
		await saveSheetPlan(db, orgId, `volunteer:${ROWAN}`, [b.source_key], { has: 'dropoff', sheets: 40, deliverTo: '12 Sample St NE', wantBy: null, pickupAt: null });
		const body = await draw(people, PeoplePage, '/people?show=all');
		const rowan = body.split('<li>').slice(1).find((r) => r.includes('Rowan Example'))!;
		expect(rowan).toContain('aria-label="Stop 2, Volunteer assigned"');
		expect(rowan.replace(/<!--[^>]*-->/g, '')).toMatch(/href="\/petition\/plan\?fill=[^"&]+&amp;from=%2Fpeople"[^>]*>Plan it</);
	});

	test('the person page shows the strip and the next step', async () => {
		const body = await draw(person, PersonPage, `/people/${encodeURIComponent(ROWAN)}`, { key: ROWAN });
		expect(body).toContain('aria-label="Stop 1 of 7, Volunteer signed up"');
		expect(body.match(/class="seg[ "]/g)).toHaveLength(7);
		expect(text(body)).toContain('1 Volunteer signed up. Next: give them a spot.');
		expect(body).toMatch(/href="\/pipeline\?stop=1"[^>]*>See the pipeline/);
	});

	test('the schedule row shows the disc and the sheet tag', () => {
		const place = {
			placeKey: 'pl',
			name: 'Fixture Park',
			slots: [
				{
					key: 's1',
					date: '2025-12-05',
					start: '10:00',
					end: '12:00',
					spots: 4,
					open: 3,
					where: { kind: 'place', name: 'Fixture Park', private: false },
					people: [{ bookingKey: 'b1', personKey: 'p1', name: 'Avery Sample', short: 'Avery S.', state: 'confirmed', plusOne: false, sheet: { words: '40 sheets in hand', tone: 'ready' } }]
				}
			]
		};
		const body = render(DayRow as never, {
			props: { place, organizer: true, moved: true, canAnswer: true, today: '2025-12-02', stops: { p1: { n: 4, name: 'Volunteer committed and with sheets' } } } as never
		}).body;
		expect(body).toContain('aria-label="Stop 4, Volunteer committed and with sheets"');
		expect(body.indexOf('Stop 4,')).toBeLessThan(body.indexOf('Avery Sample'));
		expect(body).toContain('40 sheets in hand');
	});

	test('a save that moves a person names the move and offers Go to 2', async () => {
		expect(await stopNow(db, await group(), ROWAN)).toBe(1);
		const ev = await eventFor(db, orgId, { path: '/book', form: { person: ROWAN, shift: PLAZA_FRI, how: 'book' } });
		const { thrown } = await outcome(() => book.actions.book(ev));
		expect(thrown?.status).toBe(303);
		const f = JSON.parse((ev as unknown as { cookies: { get: (k: string) => string } }).cookies.get('vhq_flash'));
		expect(f.undo).toBeTruthy();
		expect(f.next).toMatchObject({ n: 2, name: 'Volunteer assigned', href: '/pipeline?stop=2' });
		expect(f.next.words).toMatch(/^Rowan moved to 2 Volunteer assigned\. Next stop: \d+ waiting for someone to give them sheets\.$/);
		const frame = { orgName: 'Made-up Group', who: 'a@example.test', role: 'organizer', mode: 'moved', petitionOn: true, lastMatched: '', readError: null, toFix: null, workbook: null, flash: f };
		const shell = render(Layout, { props: { data: { frame }, children: createRawSnippet(() => ({ render: () => '<main>page</main>' })) } as never }).body;
		expect(shell).toMatch(/href="\/pipeline\?stop=2"[^>]*>Go to 2</);
		expect(shell).toContain('>Undo<');
	});

	test('a save that does not move a person says where they still are', async () => {
		const g = await group();
		const marks = (await personStops(db, g, new Date())).of;
		const [key, at] = [...marks].find(([, s]) => s.n === 2)!;
		const said = await stopMove(db, g, key, 2);
		expect(said?.words).toMatch(new RegExp(`^\\S+ is still at 2 Volunteer assigned: no runner yet\\.$`));
		expect(at.name).toBe('Volunteer assigned');
	});

	test('Undo after a move still works', async () => {
		const ev = await eventFor(db, orgId, { path: '/book', form: { person: ROWAN, shift: PLAZA_FRI, how: 'book' } });
		await outcome(() => book.actions.book(ev));
		const f = JSON.parse((ev as unknown as { cookies: { get: (k: string) => string } }).cookies.get('vhq_flash'));
		expect(await stopNow(db, await group(), ROWAN)).toBe(2);
		await outcome(async () => changes.actions.undo(await eventFor(db, orgId, { form: { change: f.undo } })));
		const left = await db.select().from(schema.booking).where(and(eq(schema.booking.org_id, orgId), eq(schema.booking.person_key, ROWAN)));
		expect(left.filter((b) => b.state !== 'cancelled')).toHaveLength(0);
		expect(await stopNow(db, await group(), ROWAN)).toBe(1);
	});

	test('each job screen ends with Next in the pipeline', async () => {
		for (const [route, Page, path] of [
			[messages, MessagesPage, '/messages'],
			[sheets, SheetsPage, '/petition/sheets']
		] as const) {
			const body = await draw(route, Page, path);
			const at = body.lastIndexOf('Next in the pipeline');
			expect(at, path).toBeGreaterThan(0);
			expect(body.indexOf('</main>', at), path).toBeGreaterThan(at);
		}
		const nextOf = async (route: { load: (e: never) => unknown }, path: string) =>
			((await route.load(await eventFor(db, orgId, { path }))) as { nextStop: { n: number } | null }).nextStop;
		expect((await nextOf(after, `/after?shift=${encodeURIComponent(PLAZA_FRI)}`))?.n).toBe(6);
		expect((await nextOf(callList, '/people/call'))?.n).toBe(2);
	});

	test('a single message points to the stop that message moves people to (D8)', async () => {
		const nextOf = async (only: string) =>
			((await messages.load(await eventFor(db, orgId, { path: `/messages?only=${encodeURIComponent(only)}` }) as never)) as { nextStop: { n: number } | null }).nextStop;
		expect((await nextOf('report:any'))?.n).toBe(6);
		expect((await nextOf('sheets:any'))?.n).toBe(3);
		expect((await nextOf('setup:any'))?.n).toBe(3);
		await db.update(schema.org).set({ petition_on: false }).where(eq(schema.org.id, orgId));
		expect((await nextOf('report:any'))?.n).toBe(5);
	});

	test('a single message does not say how many are waiting (D8)', async () => {
		const body = text(await draw(messages, MessagesPage, '/messages?only=report%3Aany'));
		expect(body).toContain('There is nothing to send for that now.');
		expect(body).toContain('Next in the pipeline: 6 Sheet return planned');
		expect(body).not.toContain('Nothing waiting to send');
	});

	test('the disc has an accessible name and is never a color-only signal', () => {
		const body = render(StopDisc as never, { props: { n: 3, name: 'Sheets assigned to volunteer' } as never }).body;
		expect(body).toContain('role="img"');
		expect(body).toContain('aria-label="Stop 3, Sheets assigned to volunteer"');
		expect(text(body)).toBe('3');
	});
});

describe('after any job, the note names the move (10.3, I10)', () => {
	const THU = PLAZA_FRI;
	const noteOf = (ev: unknown) => JSON.parse((ev as { cookies: { get: (k: string) => string } }).cookies.get('vhq_flash')) as { words: string; next?: { n: number; words: string } };
	const run = async (fn: (ev: never) => unknown, opts: Parameters<typeof eventFor>[2]) => {
		const ev = await eventFor(db, orgId, opts);
		const r = await outcome(() => fn(ev as never));
		expect(r.thrown?.status, JSON.stringify(r.returned ?? r.thrown)).toBe(303);
		return noteOf(ev);
	};

	test('a call outcome that does not move them says where they still are', async () => {
		const note = await run(callPage.actions.outcome as never, { path: '/people/x/call', params: { key: ROWAN }, form: { kind: 'talked' } });
		expect(note.next?.words).toBe('Rowan is still at 1 Volunteer signed up: no spot yet.');
	});

	test('the report, naming who collects, and Got them each name the move', async () => {
		await run(book.actions.book as never, { path: '/book', form: { person: ROWAN, shift: THU, how: 'book' } });
		const [b] = await db.select().from(schema.booking).where(and(eq(schema.booking.org_id, orgId), eq(schema.booking.person_key, ROWAN)));
		await db.insert(schema.sheet_plan).values({ org_id: orgId, booking_key: b.source_key, person_key: ROWAN, shift_key: b.shift_key, has: 'have', sheets: 4, answered_at: new Date('2025-12-02T15:00:00Z'), answered_by: 'volunteer:new:rowan', giver_kind: 'own', giver: 'own', assigned_at: new Date('2025-12-02T15:00:00Z') });
		// Saturday: Friday's Test Plaza shift is over.
		vi.setSystemTime(new Date('2025-12-06T15:00:00Z'));
		const reported = await run(report.actions.default as never, { path: '/people/x/report', params: { key: ROWAN }, form: { booking: b.source_key, went: 'yes', signatures: '20', sheets: '4' } });
		expect(reported.next?.n).toBe(5);
		expect(reported.next?.words).toBe('Rowan is still at 5 After action: Volunteer signature collection report: no way back yet.');
		const named = await run(collector.actions.default as never, { path: '/petition/collector', form: { booking: b.source_key, who: 'name:', typed: 'Morgan Fixture', where: '12 Sample St NE', day: '2025-12-08' } });
		expect(named.next).toMatchObject({ n: 6 });
		expect(named.next?.words).toMatch(/^Rowan moved to 6 Sheet return planned\./);
		const got = await run(sheets.actions.received as never, { path: '/petition/sheets', form: { bookings: JSON.stringify([b.source_key]) } });
		expect(got.next).toMatchObject({ n: 7 });
		expect(got.next?.words).toMatch(/^Rowan moved to 7 Signatures collected by campaign\./);
	});

	test('naming who picks up on one shift, while a later shift holds them at 5, says which shift (B1)', async () => {
		await db.insert(schema.person).values({ org_id: orgId, source_key: 'email:alex@example.org', source_row: 902, name: 'Alex Sample', can_run_sheets: true });
		await run(book.actions.book as never, { path: '/book', form: { person: ROWAN, shift: THU, how: 'book' } });
		const [b] = await db.select().from(schema.booking).where(and(eq(schema.booking.org_id, orgId), eq(schema.booking.person_key, ROWAN)));
		const LATER = 'shift:place:test plaza:2025-12-05:17:00-19:00';
		await db.insert(schema.shift).values({ org_id: orgId, source_key: LATER, source_row: 0, place_key: 'place:test plaza', date: '2025-12-05', start_time: '17:00', end_time: '19:00', spots: 3 });
		await run(book.actions.book as never, { path: '/book', form: { person: ROWAN, shift: LATER, how: 'book' } });
		vi.setSystemTime(new Date('2025-12-06T15:00:00Z'));
		await run(report.actions.default as never, { path: '/people/x/report', params: { key: ROWAN }, form: { booking: b.source_key, went: 'yes', signatures: '20', sheets: '4', way: 'pickup', pickup_where: '12 Sample St NE', pickup_when: 'after 5' } });
		for (const day of ['2025-12-08', '2025-12-12']) {
			const named = await run(collector.actions.default as never, { path: '/petition/collector', form: { booking: b.source_key, who: 'runner:email:alex@example.org', where: '', day } });
			// Friday evening's shift has no report, so Rowan stays at 5; the note says that, not "no pickup planned".
			expect(named.next, day).toMatchObject({ n: 5 });
			expect(named.next?.words, day).toMatch(/^Saved for this shift\. Rowan is still at 5 After action: Volunteer signature collection report for Fri Dec 5 · Test Plaza: /);
			expect(named.next?.words, day).not.toContain('no pickup planned');
		}
	});
});
