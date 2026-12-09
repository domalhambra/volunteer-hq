import { beforeEach, describe, expect, test, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { render } from 'svelte/server';
import * as schema from '../../src/lib/server/db/schema';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { eventFor, outcome } from '../helpers/event';
import { isJobPath, jobAction, withFrom } from '../../src/lib/components/jobLink';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));
vi.mock('$app/state', () => ({ page: { url: new URL('http://localhost/'), state: {} } }));

import * as people from '../../src/routes/(app)/people/+page.server';
import PeoplePage from '../../src/routes/(app)/people/+page.svelte';
import * as person from '../../src/routes/(app)/people/[key]/+page.server';
import PersonPage from '../../src/routes/(app)/people/[key]/+page.svelte';
import * as schedule from '../../src/routes/(app)/schedule/+page.server';
import SchedulePage from '../../src/routes/(app)/schedule/+page.svelte';
import * as places from '../../src/routes/(app)/places/+page.server';
import PlacesPage from '../../src/routes/(app)/places/+page.svelte';
import * as place from '../../src/routes/(app)/places/[key]/+page.server';
import PlacePage from '../../src/routes/(app)/places/[key]/+page.svelte';
import * as messages from '../../src/routes/(app)/messages/+page.server';
import MessagesPage from '../../src/routes/(app)/messages/+page.svelte';
import * as sheets from '../../src/routes/(app)/petition/sheets/+page.server';
import SheetsPage from '../../src/routes/(app)/petition/sheets/+page.svelte';
import * as refill from '../../src/routes/(app)/refill/+page.server';
import RefillPage from '../../src/routes/(app)/refill/+page.svelte';
import * as newPerson from '../../src/routes/(app)/people/new/+page.server';
import * as call from '../../src/routes/(app)/people/[key]/call/+page.server';
import * as link from '../../src/routes/(app)/messages/link/+page.server';
import * as handoff from '../../src/routes/(app)/petition/handoff/+page.server';
import * as book from '../../src/routes/(app)/book/+page.server';
import BookPage from '../../src/routes/(app)/book/+page.svelte';
import * as importPage from '../../src/routes/(app)/import/+page.server';
import ImportPage from '../../src/routes/(app)/import/+page.svelte';
import PlacePageForEdit from '../../src/routes/(app)/places/[key]/+page.svelte';
import HandoffPage from '../../src/routes/(app)/petition/handoff/+page.svelte';

// Made-up people only: the made-up workbook, plus Rowan Example as a new signup.
type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;
const PLAZA_FRI = 'shift:place:test plaza:2025-12-05:11:00-14:00';
const BLAKE = 'email:blake@example.org';
const ROWAN = 'new:rowan';

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2025-12-02T15:00:00Z'));
	vi.spyOn(console, 'error').mockImplementation(() => {});
	db = await testDb();
	held.db = db;
	orgId = await seededGroup(db);
	await db.update(schema.org).set({ mode: 'moved', petition_on: true }).where(eq(schema.org.id, orgId));
	await db.insert(schema.person).values({ org_id: orgId, source_key: ROWAN, source_row: 900, name: 'Rowan Example', phone: '202-555-0100', email: 'rowan@example.org', is_new: true });
});

const draw = async (
	route: { load: (e: never) => unknown },
	Page: unknown,
	path: string,
	params: Record<string, string> = {}
): Promise<string> => {
	const data = (await route.load(await eventFor(db, orgId, { path, params }))) as Record<string, unknown>;
	return render(Page as never, { props: { data: { frame: {}, ...data }, form: null } as never }).body;
};
const unescape = (s: string) => s.replace(/&amp;/g, '&');
const anchors = (body: string) =>
	[...body.matchAll(/<a\b[^>]*>/g)].map((m) => {
		const tag = m[0];
		return { tag, href: unescape(tag.match(/href="([^"]*)"/)?.[1] ?? ''), job: /\sdata-job(=|\s|>)/.test(tag) };
	});

/** Every link to a job page carries data-job and a same-site `from`; phone and text links never do. */
function expectMarked(body: string, from: string) {
	const all = anchors(body);
	const jobs = all.filter((a) => isJobPath(a.href));
	expect(jobs.length).toBeGreaterThan(0);
	for (const a of jobs) {
		expect(a.job, a.href).toBe(true);
		expect(new URL(a.href, 'http://localhost').searchParams.get('from'), a.href).toBe(from);
	}
	for (const a of all.filter((x) => /^(tel|sms|mailto):/.test(x.href))) expect(a.job, a.href).toBe(false);
}

describe('job paths, decided by the path and never the label', () => {
	test('isJobPath, withFrom and jobAction', () => {
		expect(isJobPath('/book?person=x')).toBe(true);
		expect(isJobPath('/people/x/call#text')).toBe(true);
		expect(isJobPath('/places/x?edit=1')).toBe(true);
		expect(isJobPath('/places/x')).toBe(false);
		expect(isJobPath('/people/x')).toBe(false);
		expect(isJobPath('tel:2025550100')).toBe(false);
		expect(isJobPath('sms:2025550100')).toBe(false);
		expect(withFrom('/people/x/call#text', '/people')).toBe('/people/x/call?from=%2Fpeople#text');
		expect(withFrom('/book?person=x', '/schedule?day=2025-12-05')).toBe('/book?person=x&from=%2Fschedule%3Fday%3D2025-12-05');
		expect(jobAction('/petition/plan?kind=delivery', '/updates')).toEqual({ href: '/petition/plan?kind=delivery&from=%2Fupdates', job: true });
		expect(jobAction('/people/x', '/updates')).toEqual({ href: '/people/x', job: false });
		// This screen's from replaces one a key brought with it.
		expect(withFrom('/messages?only=r%3A1&from=%2Fupdates', '/schedule')).toBe('/messages?only=r%3A1&from=%2Fschedule');
		expect(withFrom('/book?from=%2Fupdates&person=p', '/people')).toBe('/book?person=p&from=%2Fpeople');
	});
});

describe('each marked screen sends its job keys with data-job and from', () => {
	test('People: Add, Bring in, Place, and Call and Text for a new person only', async () => {
		const body = await draw(people, PeoplePage, '/people?show=all');
		expectMarked(body, '/people');
		expect(body).toMatch(/href="\/people\/new%3Arowan\/call\?from=%2Fpeople" data-job/);
		expect(body).toMatch(/href="tel:[^"]*"/);
	});

	test('the person page: Put somewhere and the link message', async () => {
		const body = await draw(person, PersonPage, `/people/${encodeURIComponent(BLAKE)}`, { key: BLAKE });
		expectMarked(body, `/people/${encodeURIComponent(BLAKE)}`);
	});

	test('Schedule: Put someone somewhere and the day rows', async () => {
		const body = await draw(schedule, SchedulePage, '/schedule');
		const jobs = anchors(body).filter((a) => isJobPath(a.href));
		expect(jobs.length).toBeGreaterThan(0);
		for (const a of jobs) {
			expect(a.job, a.href).toBe(true);
			expect(new URL(a.href, 'http://localhost').searchParams.get('from'), a.href).toMatch(/^\/schedule/);
		}
	});

	test('Places and a place: Add days and times, Change days, times or spots', async () => {
		const list = await draw(places, PlacesPage, '/places');
		for (const a of anchors(list).filter((x) => isJobPath(x.href))) expect(a.job && a.href.includes('from=%2Fplaces')).toBe(true);
		const one = await draw(place, PlacePage, '/places/place%3Atest%20plaza', { key: 'place:test plaza' });
		expectMarked(one, '/places/place%3Atest%20plaza');
	});

	test('Messages: no ask-who-is-free email since the pipeline restructure (2026-12-08)', async () => {
		const body = await draw(messages, MessagesPage, '/messages');
		expect(body).not.toContain('/people/ask-free');
		for (const a of anchors(body).filter((x) => isJobPath(x.href))) expect(a.job).toBe(true);
	});

	test('Who has sheets: plan and handoff keys', async () => {
		expectMarked(await draw(sheets, SheetsPage, '/petition/sheets'), '/petition/sheets');
	});

	test('Refill: Ask X and the week email are not jobs (I9)', async () => {
		const body = await draw(refill, RefillPage, `/refill?shift=${encodeURIComponent(PLAZA_FRI)}`);
		const asks = anchors(body).filter((a) => a.href.startsWith('/refill/ask'));
		expect(asks.length).toBeGreaterThan(0);
		for (const a of asks) expect(a.job || a.href.includes('from='), a.href).toBe(false);
		expect(isJobPath('/refill/ask?shift=s&person=p')).toBe(false);
		expect(isJobPath('/week/email')).toBe(false);
		const msgs = anchors(await draw(messages, MessagesPage, '/messages')).find((a) => a.href === '/week/email');
		expect(msgs?.job).toBe(false);
	});
});

describe('each job page returns to from, and refuses an outside from', () => {
	test('Add a person', async () => {
		const go = async (from: string) =>
			(await outcome(async () => newPerson.actions.default(await eventFor(db, orgId, { path: '/people/new', form: { name: 'Avery Sample', from } })))).thrown;
		expect(await go('/pipeline?stop=1')).toMatchObject({ status: 303, location: '/pipeline?stop=1' });
		expect((await go('https://example.invalid'))?.location).toMatch(/^\/people\//);
		expect((await newPerson.load(await eventFor(db, orgId, { path: '/people/new?from=%2Fpeople' })) as { from: string }).from).toBe('/people');
	});

	test('the call page: an outcome returns to from; Said yes carries from on to Book', async () => {
		const go = async (kind: string, from: string) =>
			(await outcome(async () => call.actions.outcome(await eventFor(db, orgId, { path: `/people/x/call`, params: { key: ROWAN }, form: { kind, from } })))).thrown;
		expect(await go('no-answer', '/people')).toMatchObject({ status: 303, location: '/people' });
		expect((await go('no-answer', '//example.invalid'))?.location).toBe(`/people/${encodeURIComponent(ROWAN)}`);
		expect((await go('said-yes', '/pipeline?stop=1'))?.location).toBe(`/book?person=${encodeURIComponent(ROWAN)}&from=${encodeURIComponent('/pipeline?stop=1')}`);
	});

	test('the link message: its way back is from, or the person', async () => {
		const at = async (q: string) => ((await link.load(await eventFor(db, orgId, { path: `/messages/link?person=${encodeURIComponent(BLAKE)}${q}` }))) as { from: string }).from;
		expect(await at('&from=%2Fpipeline%3Fstop%3D2')).toBe('/pipeline?stop=2');
		expect(await at('&from=https%3A%2F%2Fexample.invalid')).toBe(`/people/${encodeURIComponent(BLAKE)}`);
	});

	test('Log a handoff: the load offers from, refusing an outside one', async () => {
		const at = async (q: string) => ((await handoff.load(await eventFor(db, orgId, { path: `/petition/handoff${q}` }))) as { from: string }).from;
		expect(await at('?from=%2Fpipeline%3Fstop%3D3')).toBe('/pipeline?stop=3');
		expect(await at('?from=%2F%5Cexample.invalid')).toBe('/petition/sheets');
	});
});

describe('without script, every job save returns to from (I8)', () => {
	const FROM = '/pipeline?stop=2';
	const Q = encodeURIComponent(FROM);
	const go = async (fn: () => unknown) => (await outcome(fn)).thrown;
	/** The form's own address keeps from, so a refusal's re-render still knows it. */
	const actionsOf = (body: string) => [...body.matchAll(/<form method="POST" action="([^"]*)"/g)].map((m) => unescape(m[1]));

	test('Book: the save returns to from; an outside from falls back; the form keeps from', async () => {
		const save = (from: string) => async () => book.actions.book(await eventFor(db, orgId, { path: `/book?from=${Q}`, form: { person: ROWAN, shift: PLAZA_FRI, how: 'book', from } }));
		expect(await go(save(FROM))).toMatchObject({ status: 303, location: FROM });
		const body = await draw(book, BookPage, `/book?person=${encodeURIComponent(BLAKE)}&shift=${encodeURIComponent(PLAZA_FRI)}&from=${Q}`);
		expect(actionsOf(body).some((a) => a === `?/book&from=${Q}`)).toBe(true);
	});

	test('Bring in a list: from rides through the read step and the bring', async () => {
		const body = await draw(importPage, ImportPage, `/import?from=${Q}`);
		expect(actionsOf(body)).toContain(`?/read&from=${Q}`);
		const bring = (from: string) => async () =>
			importPage.actions.bring(await eventFor(db, orgId, { path: `/import?/bring&from=${Q}`, form: { data: '[["Avery Sample","avery.sample@example.org"]]', headers: '["Name","Email"]', col0: 'name', col1: 'email', from } }));
		expect(await go(bring(FROM))).toMatchObject({ status: 303, location: FROM });
		expect(await go(bring('https://example.invalid'))).toMatchObject({ status: 303, location: '/people?show=new' });
	});

	test('Change days, times or spots returns to from; the form keeps it', async () => {
		const KEY = 'place:test plaza';
		const change = (from: string) => async () =>
			place.actions.change(await eventFor(db, orgId, { path: `/places/x?/change&from=${Q}`, params: { key: KEY }, form: { name: 'Test Plaza', day: '5', start: '11:00', end: '14:00', spots: '4', from } }));
		expect(await go(change(FROM))).toMatchObject({ status: 303, location: FROM });
		expect(await go(change('//example.invalid'))).toMatchObject({ status: 303, location: `/places/${encodeURIComponent(KEY)}` });
		const body = await draw(place, PlacePageForEdit, `/places/x?edit=1&from=${Q}`, { key: KEY });
		expect(actionsOf(body)).toContain(`?/change&from=${Q}`);
	});

	test('Refill: Put them here returns to from', async () => {
		const save = (from: string) => async () =>
			refill.actions.book(await eventFor(db, orgId, { path: `/refill?/book&from=${Q}`, form: { person: ROWAN, shift: PLAZA_FRI, from } }));
		expect(await go(save(FROM))).toMatchObject({ status: 303, location: FROM });
		const body = await draw(refill, RefillPage, `/refill?shift=${encodeURIComponent(PLAZA_FRI)}&from=${Q}`);
		const books = actionsOf(body).filter((x) => x.startsWith('?/book'));
		expect(books.length).toBeGreaterThan(0);
		for (const a of books) expect(a).toBe(`?/book&from=${Q}`);
	});

	test('Log a handoff: the review and the save keep from; the back link is from', async () => {
		const body = await draw(handoff, HandoffPage, `/petition/handoff?from=${Q}`);
		expect(actionsOf(body)).toContain(`?/review&from=${Q}`);
		expect(body).toMatch(new RegExp(`<a class="back" href="${FROM.replace(/[?]/g, '\\?')}"`));
	});
});

describe('the red team keys (3, 4, 5)', () => {
	test('the collector, the count and the report pages open as jobs', () => {
		expect(isJobPath('/petition/collector?booking=b1&job=time')).toBe(true);
		expect(isJobPath('/petition/count?booking=b1')).toBe(true);
		expect(isJobPath(`/people/${encodeURIComponent(BLAKE)}/report?booking=b1`)).toBe(true);
	});

	test('Updates rows about a person carry the stop disc', async () => {
		const { needPerson } = await import('../../src/lib/server/app/pipeline');
		expect(needPerson({ id: 'x', kind: 'sheets', words: 'w', at: new Date(), actions: [{ label: 'Call Rowan', href: '/people/new%3Arowan/call' }] } as never)).toBe(ROWAN);
		expect(needPerson({ id: 'y', kind: 'sheets', words: 'w', at: new Date(), actions: [{ label: 'Plan', href: '/petition/plan?kind=delivery&person=p9' }] } as never)).toBe('p9');
		// B6: an item that names its person wins over a first link to someone else ("Call Dell" on Bryn's item).
		expect(needPerson({ id: 'z', kind: 'sheets', words: 'w', at: new Date(), person: 'bryn', actions: [{ label: 'Call Dell', href: '/people/dell/call' }] } as never)).toBe('bryn');
		const updates = await import('../../src/routes/(app)/updates/+page.server');
		const UpdatesPage = (await import('../../src/routes/(app)/updates/+page.svelte')).default;
		const [me] = await db.insert(schema.member).values({ org_id: orgId, email: 'dana.organizer@example.org', role: 'organizer', name: 'Dana Organizer' }).returning();
		const data = (await updates.load(await eventFor(db, orgId, { path: '/updates', memberId: me.id }))) as { groups: { rows: { id: string }[] }[]; stops: Record<string, { n: number }> };
		const marked = Object.keys(data.stops);
		expect(marked.length).toBeGreaterThan(0);
		const body = render(UpdatesPage as never, { props: { data, form: null } as never }).body;
		expect(body).toMatch(/aria-label="Stop \d, [^"]+"/);
	});

	test("a run's Call key goes to the call page", async () => {
		const { runNeeds } = await import('../../src/lib/server/app/runner');
		await db.insert(schema.sheet_run).values({ org_id: orgId, kind: 'delivery', person_key: ROWAN, runner: 'Blake Sample', runner_key: BLAKE, date: '2025-12-01', sheets: 40, flag: 'not_come' });
		const [g] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
		const items = await runNeeds(db, g, new Date());
		const call = items.flatMap((i) => i.actions).find((a) => a.label === 'Call Blake');
		expect(call).toMatchObject({ href: `/people/${encodeURIComponent(BLAKE)}/call` });
	});
});
