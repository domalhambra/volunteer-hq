import { beforeEach, describe, expect, test, vi } from 'vitest';
import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { eventFor, jar, outcome } from '../helpers/event';
import { takeFlash } from '../../src/lib/server/app/guard';
import { HIDEABLE_PAGES, hiddenPages, shown } from '../../src/lib/pages';

const held = vi.hoisted(() => ({ db: null as unknown, path: '/schedule' }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));
vi.mock('$app/state', () => ({ page: { get url() { return new URL(`http://localhost${held.path}`); } } }));

import * as layoutServer from '../../src/routes/(app)/+layout.server';
import Layout from '../../src/routes/(app)/+layout.svelte';
import * as settings from '../../src/routes/(app)/settings/+page.server';
import * as changes from '../../src/routes/(app)/changes/+page.server';
import * as schedule from '../../src/routes/(app)/schedule/+page.server';
import schedulePage from '../../src/routes/(app)/schedule/+page.svelte';
import * as openBoard from '../../src/routes/(app)/schedule/open/+page.server';
import openBoardPage from '../../src/routes/(app)/schedule/open/+page.svelte';
import * as week from '../../src/routes/(app)/week/+page.server';
import weekPage from '../../src/routes/(app)/week/+page.svelte';
import * as book from '../../src/routes/(app)/book/+page.server';
import bookPage from '../../src/routes/(app)/book/+page.svelte';
import * as messages from '../../src/routes/(app)/messages/+page.server';
import messagesPage from '../../src/routes/(app)/messages/+page.svelte';
import * as person from '../../src/routes/(app)/people/[key]/+page.server';
import personPage from '../../src/routes/(app)/people/[key]/+page.svelte';
import * as runners from '../../src/routes/(app)/petition/runners/+page.server';
import runnersPage from '../../src/routes/(app)/petition/runners/+page.svelte';
import * as sheets from '../../src/routes/(app)/petition/sheets/+page.server';
import sheetsPage from '../../src/routes/(app)/petition/sheets/+page.svelte';
import * as pipeline from '../../src/routes/(app)/pipeline/+page.server';
import pipelinePage from '../../src/routes/(app)/pipeline/+page.svelte';
import * as updates from '../../src/routes/(app)/updates/+page.server';
import updatesPage from '../../src/routes/(app)/updates/+page.svelte';
import * as refill from '../../src/routes/(app)/refill/+page.server';
import refillPage from '../../src/routes/(app)/refill/+page.svelte';
import { moveOver } from '../../src/lib/server/app/settings';
import { forOrg } from '../../src/lib/server/db/scope';

type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;

const AVERY = 'email:avery@example.org';

const flashOf = (ev: unknown) => takeFlash((ev as { cookies: ReturnType<typeof jar> }).cookies as never);

async function group() {
	return (await db.select().from(schema.org).where(eq(schema.org.id, orgId)))[0];
}

beforeEach(async () => {
	db = await testDb();
	held.db = db;
	held.path = '/schedule';
	orgId = await seededGroup(db);
	await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
});

describe('hidden pages: menu and frame helper', () => {
	test('exposes frame.hidden and removes hidden pages and the Messages waiting pill from the menu', async () => {
		const loadMenu = async (role: 'organizer' | 'viewer' = 'organizer') => {
			const data = (await layoutServer.load(await eventFor(db, orgId, { path: '/schedule', role }))) as {
				frame: { hidden: string[]; waiting: number | null; [k: string]: unknown };
			};
			const html = render(Layout, {
				props: {
					data,
					children: createRawSnippet(() => ({ render: () => '<main>page</main>' }))
				} as never
			}).body;
			const nav = html.slice(html.indexOf('<nav'), html.indexOf('</nav>'));
			return { frame: data.frame, nav };
		};

		const full = await loadMenu('organizer');
		expect(full.frame.hidden).toEqual([]);
		for (const href of ['/schedule', '/pipeline', '/people', '/places', '/messages', '/petition', '/updates', '/settings']) {
			expect(full.nav).toContain(`href="${href}"`);
		}
		expect(full.frame.waiting).toBeTypeOf('number');
		if (full.frame.waiting) expect(full.nav).toContain('waiting');

		await db.update(schema.org).set({ petition_on: false, hidden_pages: ['pipeline', 'people', 'places', 'messages', 'updates'] }).where(eq(schema.org.id, orgId));
		const minimal = await loadMenu('organizer');
		expect(minimal.frame.hidden).toEqual(['pipeline', 'people', 'places', 'messages', 'petition', 'updates']);
		expect(minimal.frame.waiting).toBeNull();
		expect(minimal.nav).toContain('href="/schedule"');
		expect(minimal.nav).toContain('href="/settings"');
		for (const href of ['/pipeline', '/people', '/places', '/messages', '/petition', '/updates']) {
			expect(minimal.nav).not.toContain(`href="${href}"`);
		}
		expect(minimal.nav).not.toContain('waiting');

		const viewer = await loadMenu('viewer');
		expect(viewer.nav).toContain('href="/schedule"');
		expect(viewer.nav).not.toContain('href="/petition"');
	});

	test('shown() and hiddenPages() use petition_on as the single source of truth for Petition', () => {
		expect(hiddenPages({ petition_on: false, hidden_pages: ['people'] })).toEqual(['people', 'petition']);
		expect(hiddenPages({ petition_on: true, hidden_pages: ['people'] })).toEqual(['people']);
		expect(shown('petition', ['people', 'petition'])).toBe(false);
		expect(shown('schedule', ['people', 'petition'])).toBe(true);
	});
});

describe('hidden pages: redirects to /schedule', () => {
	const SUBPAGES: Record<(typeof HIDEABLE_PAGES)[number], string[]> = {
		pipeline: ['/pipeline', '/pipeline?stop=2'],
		people: ['/people', '/people/call', `/people/${encodeURIComponent(AVERY)}`, '/people/new'],
		places: ['/places', '/places/new', `/places/${encodeURIComponent('place:test plaza')}`],
		messages: ['/messages', '/messages/before', '/messages/tomorrow'],
		petition: ['/petition', '/petition/sheets', '/petition/runners', '/petition/stages'],
		updates: ['/updates']
	};

	test.each(HIDEABLE_PAGES)('hiding %s redirects its address and sub-pages to /schedule for the whole team', async (page) => {
		if (page === 'petition') {
			await db.update(schema.org).set({ petition_on: false }).where(eq(schema.org.id, orgId));
		} else {
			await db.update(schema.org).set({ hidden_pages: [page] }).where(eq(schema.org.id, orgId));
		}
		for (const path of SUBPAGES[page]) {
			for (const role of ['organizer', 'viewer'] as const) {
				const out = await outcome(async () => layoutServer.load(await eventFor(db, orgId, { path, role })));
				expect(out.thrown, `${role} ${path}`).toMatchObject({ status: 303, location: '/schedule' });
			}
		}
		// Schedule and Settings stay reachable.
		for (const openPath of ['/schedule', '/schedule/open', '/settings']) {
			const ok = await outcome(async () => layoutServer.load(await eventFor(db, orgId, { path: openPath })));
			expect(ok.thrown, openPath).toBeUndefined();
		}
	});
});

describe('settings pages action and Undo', () => {
	test('refuses non-organizers', async () => {
		const viewer = await outcome(async () => settings.actions.pages(await eventFor(db, orgId, { role: 'viewer', form: { page: 'people', on: '0' } })));
		expect(viewer.thrown?.status).toBe(403);
		const signedOut = await outcome(async () => settings.actions.pages(await eventFor(db, orgId, { signedOut: true, form: { page: 'people', on: '0' } })));
		expect(signedOut.thrown).toMatchObject({ status: 303, location: '/' });
	});

	test('refuses Schedule, Settings, and unknown pages', async () => {
		for (const page of ['schedule', 'settings', 'Schedule', 'Settings', 'bogus', '']) {
			const res = await outcome(async () => settings.actions.pages(await eventFor(db, orgId, { form: { page, on: '0' } })));
			expect(res.returned, page).toMatchObject({ status: 400 });
		}
		expect((await group()).hidden_pages).toEqual([]);
	});

	test('saves hidden_pages or petition_on, flashes an Undo token, and /changes?/undo reverses it', async () => {
		// Hide People -> Undo -> restores People
		const evHide = await eventFor(db, orgId, { path: '/settings', form: { page: 'people', on: '0' }, email: 'morgan@example.org' });
		const hideRes = await outcome(async () => settings.actions.pages(evHide));
		expect(hideRes.thrown).toMatchObject({ status: 303, location: '/settings' });
		expect((await group()).hidden_pages).toEqual(['people']);

		const hideFlash = flashOf(evHide);
		expect(hideFlash?.words).toContain('People');
		expect(hideFlash?.undo).toBeTruthy();

		const evUndo = await eventFor(db, orgId, { path: '/changes', form: { change: hideFlash!.undo! }, email: 'morgan@example.org' });
		const undoRes = await outcome(async () => changes.actions.undo(evUndo));
		expect(undoRes.thrown?.status).toBe(303);
		expect((await group()).hidden_pages).toEqual([]);
		expect(flashOf(evUndo)?.words).toContain('Undone.');

		// Hide Petition via pages action -> writes petition_on (not hidden_pages) -> Undo restores petition_on
		const evPet = await eventFor(db, orgId, { path: '/settings', form: { page: 'petition', on: '0' }, email: 'morgan@example.org' });
		const petRes = await outcome(async () => settings.actions.pages(evPet));
		expect(petRes.thrown).toMatchObject({ status: 303, location: '/settings' });
		expect((await group()).petition_on).toBe(false);
		expect((await group()).hidden_pages).toEqual([]);

		const petFlash = flashOf(evPet);
		expect(petFlash?.undo).toBeTruthy();
		await outcome(async () => changes.actions.undo(await eventFor(db, orgId, { path: '/changes', form: { change: petFlash!.undo! }, email: 'morgan@example.org' })));
		expect((await group()).petition_on).toBe(true);
	});

	test('refuses Undo if hidden_pages changed again since, while allowing petition_on to undo independently', async () => {
		const ev1 = await eventFor(db, orgId, { form: { page: 'people', on: '0' } });
		await outcome(async () => settings.actions.pages(ev1));
		const f1 = flashOf(ev1)!;

		const ev2 = await eventFor(db, orgId, { form: { page: 'places', on: '0' } });
		await outcome(async () => settings.actions.pages(ev2));
		const f2 = flashOf(ev2)!;
		expect((await group()).hidden_pages).toEqual(['people', 'places']);

		// Old people change is stale because places changed hidden_pages since.
		const stale = await eventFor(db, orgId, { form: { change: f1.undo! } });
		await outcome(async () => changes.actions.undo(stale));
		expect(flashOf(stale)?.words).toContain('That cannot be undone.');
		expect((await group()).hidden_pages).toEqual(['people', 'places']);

		// Toggling petition_on does not block undoing places.
		await outcome(async () => settings.actions.pages(await eventFor(db, orgId, { form: { page: 'petition', on: '0' } })));
		await outcome(async () => changes.actions.undo(await eventFor(db, orgId, { form: { change: f2.undo! } })));
		expect((await group()).hidden_pages).toEqual(['people']);
	});
});

describe('hidden pages: links elsewhere disappear and person links become plain names', () => {
	test('Schedule hides TodayBoard pipeline link, Messages for this day, and renders person names as plain text', async () => {
		await db.update(schema.org).set({ hidden_pages: ['pipeline', 'people', 'messages'] }).where(eq(schema.org.id, orgId));
		const frame = ((await layoutServer.load(await eventFor(db, orgId, { path: '/schedule' }))) as { frame: unknown }).frame;
		const data = (await schedule.load(await eventFor(db, orgId, { path: '/schedule?day=2025-12-04' }))) as Record<string, unknown>;
		const body = render(schedulePage as never, { props: { data: { ...data, frame }, form: null } as never }).body;

		expect(body).not.toContain('Open the pipeline');
		expect(body).not.toContain('href="/pipeline');
		expect(body).not.toContain('Messages for this day');
		expect(body).not.toContain('href="/messages');
		expect(body).not.toContain('href="/people');
		expect(body).toContain('Avery Example');
	});

	test('Schedule open, Week, Messages, Book, Person, and Runners hide links to hidden pages', async () => {
		await moveOver(db, orgId, new Date());
		await forOrg(db, orgId).update(schema.person, { can_run_sheets: true }, eq(schema.person.source_key, AVERY));
		await db.update(schema.org).set({ hidden_pages: ['pipeline', 'people', 'places', 'messages'] }).where(eq(schema.org.id, orgId));
		const frame = ((await layoutServer.load(await eventFor(db, orgId, { path: '/schedule' }))) as { frame: unknown }).frame;

		const openData = (await openBoard.load(await eventFor(db, orgId, { path: '/schedule/open' }))) as Record<string, unknown>;
		expect(render(openBoardPage as never, { props: { data: { ...openData, frame }, form: null } as never }).body).not.toContain('/people/call');

		const weekData = (await week.load(await eventFor(db, orgId, { path: '/week' }))) as Record<string, unknown>;
		expect(render(weekPage as never, { props: { data: { ...weekData, frame }, form: null } as never }).body).not.toContain('href="/people/');

		const bookNoPeople = (await book.load(await eventFor(db, orgId, { path: '/book?q=zzzznotfound' }))) as Record<string, unknown>;
		expect(render(bookPage as never, { props: { data: { ...bookNoPeople, frame }, form: null } as never }).body).not.toContain('Add a person');

		const bookNoPlaces = (await book.load(await eventFor(db, orgId, { path: `/book?person=${encodeURIComponent(AVERY)}&wq=zzzznotfound` }))) as Record<string, unknown>;
		expect(render(bookPage as never, { props: { data: { ...bookNoPlaces, frame }, form: null } as never }).body).not.toContain('Add a place');

		// When Messages is visible but People & Pipeline are hidden:
		await db.update(schema.org).set({ hidden_pages: ['pipeline', 'people'] }).where(eq(schema.org.id, orgId));
		const msgFrame = ((await layoutServer.load(await eventFor(db, orgId, { path: '/messages' }))) as { frame: unknown }).frame;
		const msgData = (await messages.load(await eventFor(db, orgId, { path: '/messages' }))) as Record<string, unknown>;
		const msgBody = render(messagesPage as never, { props: { data: { ...msgData, frame: msgFrame }, form: null } as never }).body;
		expect(msgBody).not.toContain('/people/ask-free');
		expect(msgBody).not.toContain('Next in the pipeline');

		// When Petition is visible but People is hidden:
		const runData = (await runners.load(await eventFor(db, orgId, { path: '/petition/runners' }))) as Record<string, unknown>;
		const runBody = render(runnersPage as never, { props: { data: { ...runData, frame: msgFrame }, form: null } as never }).body;
		expect(runBody).toContain('Avery Example');
		expect(runBody).not.toContain('href="/people/');

		// When People is visible but Pipeline & Messages are hidden:
		await db.update(schema.org).set({ hidden_pages: ['pipeline', 'messages'] }).where(eq(schema.org.id, orgId));
		const pFrame = ((await layoutServer.load(await eventFor(db, orgId, { path: `/people/${encodeURIComponent(AVERY)}` }))) as { frame: unknown }).frame;
		const pData = (await person.load(await eventFor(db, orgId, { path: `/people/${encodeURIComponent(AVERY)}`, params: { key: AVERY } }))) as Record<string, unknown>;
		const pBody = render(personPage as never, { props: { data: { ...pData, frame: pFrame }, form: null } as never }).body;
		expect(pBody).not.toContain('See the pipeline');
		expect(pBody).not.toContain('Write the message with the link');
	});

	test('Pipeline, Updates, Refill, and Petition sheets hide links to hidden pages and render plain names', async () => {
		await moveOver(db, orgId, new Date());
		await db.update(schema.org).set({ hidden_pages: ['people', 'messages'] }).where(eq(schema.org.id, orgId));
		const frame = ((await layoutServer.load(await eventFor(db, orgId, { path: '/schedule' }))) as { frame: unknown }).frame;

		const [me] = await db.insert(schema.member).values({ org_id: orgId, email: 'org@example.org', role: 'organizer' }).returning();
		const plData = (await pipeline.load(await eventFor(db, orgId, { path: '/pipeline?view=board&stop=1', memberId: me.id }))) as Record<string, unknown>;
		const plBody = render(pipelinePage as never, { props: { data: { ...plData, frame }, form: null } as never }).body;
		expect(plBody).not.toContain('href="/people/');
		expect(plBody).not.toContain('href="/messages');

		const upData = (await updates.load(await eventFor(db, orgId, { path: '/updates', memberId: me.id }))) as Record<string, unknown>;
		const upBody = render(updatesPage as never, { props: { data: { ...upData, frame }, form: null } as never }).body;
		expect(upBody).not.toContain('href="/people/');
		expect(upBody).not.toContain('href="/messages');

		const rfData = (await refill.load(await eventFor(db, orgId, { path: '/refill?shift=shift:place:example%20market:2025-12-04:09:00-12:00' }))) as Record<string, unknown>;
		const rfBody = render(refillPage as never, { props: { data: { ...rfData, frame }, form: null } as never }).body;
		expect(rfBody).not.toContain('href="/people/');
		expect(rfBody).not.toContain('Look through everyone');

		const shData = (await sheets.load(await eventFor(db, orgId, { path: '/petition/sheets' }))) as Record<string, unknown>;
		const shBody = render(sheetsPage as never, { props: { data: { ...shData, frame }, form: null } as never }).body;
		expect(shBody).not.toContain('href="/people/');
		expect(shBody).not.toContain('href="/messages');
	});
});
