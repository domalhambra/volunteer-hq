import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { readFileSync } from 'node:fs';
import { render } from 'svelte/server';
import * as schema from '../../src/lib/server/db/schema';
import { findByPhoneOrEmail } from '../../src/lib/server/app/volunteer';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { controls, elements } from '../helpers/html';
import { eventFor, jar, outcome } from '../helpers/event';
import { placePerson } from '../../src/lib/server/app/book';
import { makeWorkbook, withExtraColumn, withSetupForms } from '../fixtures/workbook';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));

import * as join from '../../src/routes/(public)/join/[slug]/+page.server';
import joinPage from '../../src/routes/(public)/join/[slug]/+page.svelte';
import * as signup from '../../src/routes/(public)/join/[slug]/new/+page.server';
import signupPage from '../../src/routes/(public)/join/[slug]/new/+page.svelte';
import { COLLECTING_ID } from '../../src/lib/schedule/collecting';
import * as own from '../../src/routes/(public)/v/[token]/+page.server';
import ownPage from '../../src/routes/(public)/v/[token]/+page.svelte';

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
	[open[h.indexOf('Volunteer')], open[h.indexOf('Status')], open[h.indexOf('Notes')], open[h.indexOf('ID')]] = ['', '', '', 'open9'];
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
/** A post to the moved group's full sign-up form, `/join/<slug>/new` (spec 13.6). */
const post = async (form: Record<string, string | string[]>) => {
	const e = (await eventFor(db, orgId, { params: { slug: SLUG }, path: `/join/${SLUG}/new`, form, signedOut: true })) as unknown as { cookies: ReturnType<typeof jar> };
	carried = e.cookies;
	return outcome(async () => signup.actions.default(e as never));
};
/** A post to the sign-up link, `/join/<slug>`: the finder (spec 5). */
const find = async (form: Record<string, string | string[]>) =>
	outcome(async () => join.actions.default((await eventFor(db, orgId, { params: { slug: SLUG }, path: `/join/${SLUG}`, form, signedOut: true })) as never));
const returned = <T>(r: Awaited<ReturnType<typeof post>>) => ((r.returned as { data?: T })?.data ?? r.returned) as T;
const html = (data: unknown, form: unknown) => render(signupPage as never, { props: { data, form } as never }).body;
const finderHtml = (data: unknown, form: unknown) => render(joinPage as never, { props: { data, form } as never }).body;
const loadFinder = async () => join.load((await eventFor(db, orgId, { params: { slug: SLUG }, path: `/join/${SLUG}`, signedOut: true })) as never);
const primaries = (body: string) => (body.match(/class="key key-primary"/g) ?? []).length;

const text = (body: string) => body.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<!--[^>]*-->/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const noKeys = (body: string) => expect(text(body)).not.toMatch(/Coming|another spot instead/);

const WORDS = {
	title: 'Book a shift',
	intro: "Type the phone number or email you gave us when you signed up. This will take you to a page to see shifts to book and shifts you've already booked.",
	pending: 'Thanks, we have your details',
	pendingWhy: 'Lea or Dennis looks at every new sign-up first, and may call you.',
	notFound: "We couldn't find you"
};
const HELD = 'email:sam.held@example.org';
const MODES = ['moved', 'synced'] as const;
const setMode = (mode: (typeof MODES)[number]) => db.update(schema.org).set({ mode }).where(eq(schema.org.id, orgId));
/** A made-up person who came in through the Onboarding form and is not yet reviewed (spec 5). */
const addHeld = () =>
	db.insert(schema.person).values({ org_id: orgId, source_key: HELD, source_row: 0, name: 'Sam Held', email: 'sam.held@example.org', phone: '2025550199', source_tab: 'Form responses (raw)', is_new: true });
const people = async () => (await db.select().from(schema.person)).length;
const tokensOf = (key: string) => db.select().from(schema.token).where(and(eq(schema.token.person_key, key), eq(schema.token.kind, 'person')));

describe('the sign-up link finds the person, then sends them to their own link (spec 5)', () => {
	test('the page is one field and Continue, with the spec words above it, in both modes', async () => {
		for (const mode of MODES) {
			await setMode(mode);
			const data = await loadFinder();
			const body = finderHtml(data, null);
			const t = text(body);
			expect(t, mode).toContain(WORDS.title);
			expect(t, mode).toContain(WORDS.intro);
			expect(t, mode).toContain('Your phone number or email');
			expect(t, mode).toContain('Continue');
			expect(t, mode).toContain("Our emails come from a JainForDC.com address. Check your spam folder if you don't see your scheduling link or shift emails.");
			expect(t, mode).toContain('New here? Open the volunteer sign-up form');
			expect(controls(body).find((c) => c.text === 'Open the volunteer sign-up form')?.attrs.href, mode).toBe(SETUP);
			expect(body, mode).toMatch(/<a [^>]*target="_blank"[^>]*rel="noopener noreferrer"[^>]*>Open the volunteer sign-up form<\/a>/);
			expect(primaries(body), mode).toBe(1);
			expect(body.match(/<form /g), mode).toHaveLength(1);
			expect(body.match(/<input(?![^>]*type="hidden")(?![^>]*name="website")[^>]*>/g), mode).toHaveLength(1);
			// No spots, no calendar, no sign-up fields, no names.
			expect(body, mode).not.toContain('name="shift"');
			expect(body, mode).not.toContain('name="name"');
			for (const secret of ['Avery', 'Blake', 'Casey', 'Devon']) expect(body, mode).not.toContain(secret);
		}
	});

	test('a found, reviewed person is sent to their own link with the first-visit line, by their existing token', async () => {
		for (const mode of MODES) {
			await setMode(mode);
			const before = await tokensOf(AVERY);
			const r = await find({ who: '(202) 555-0101' });
			expect(r.thrown, mode).toMatchObject({ status: 303 });
			const location = (r.thrown as { location: string }).location;
			const [tok] = await tokensOf(AVERY);
			expect(location, mode).toBe(`/v/${tok.token}?first=1`);
			if (before.length) expect(tok.token).toBe(before[0].token);
			// The same token on a second find, by email this time.
			const again = await find({ who: 'AVERY@example.org' });
			expect((again.thrown as { location: string }).location, mode).toBe(location);
			expect(await tokensOf(AVERY), mode).toHaveLength(1);
		}
	});

	test('a person with no own link yet gets one made, the way the app makes them', async () => {
		expect(await tokensOf(AVERY)).toHaveLength(0);
		const r = await find({ who: 'avery@example.org' });
		const [tok] = await tokensOf(AVERY);
		expect(tok).toMatchObject({ kind: 'person', revoked_at: null });
		expect((r.thrown as { location: string }).location).toBe(`/v/${tok.token}?first=1`);
	});

	test('the own link greets a first visit, and only a first visit', async () => {
		const r = await find({ who: 'avery@example.org' });
		const location = new URL((r.thrown as { location: string }).location, 'http://localhost');
		const token = location.pathname.split('/')[2];
		const loadOwn = async (query: string) => {
			const data = await own.load((await eventFor(db, orgId, { params: { token }, path: `/v/${token}${query}`, signedOut: true })) as never);
			return text(render(ownPage as never, { props: { data, form: null } as never }).body);
		};
		const LINE = 'This is your Volunteer Scheduling Page. Bookmark it to come back.';
		expect(await loadOwn(location.search)).toContain(LINE);
		expect(await loadOwn('')).not.toContain(LINE);
	});

	test('a held person sees the pending words, with no calendar and no sheets, and is not redirected', async () => {
		await addHeld();
		for (const mode of MODES) {
			await setMode(mode);
			for (const who of ['sam.held@example.org', '202-555-0199']) {
				const r = await find({ who });
				expect(r.thrown, `${mode} ${who}`).toBeUndefined();
				const t = text(finderHtml(await loadFinder(), returned(r)));
				expect(t).toContain(WORDS.pending);
				expect(t).toContain(WORDS.pendingWhy);
				expect(t).toContain('After that, they send you your scheduling link. You book shifts there, and they get petition sheets to you.');
				expect(t).toContain("Our emails come from a JainForDC.com address. Check your spam folder if you don't see your scheduling link or shift emails.");
				expect(t).toContain('There is nothing else to do for now.');
				for (const gone of ['Continue', 'Pick a day', 'sheets?', 'Sam']) expect(t).not.toContain(gone);
			}
		}
		// No own link was made for them.
		expect(await tokensOf(HELD)).toHaveLength(0);
	});

	test('a held person marked reviewed is sent to their own link', async () => {
		await addHeld();
		await db.update(schema.person).set({ reviewed_at: new Date(), reviewed_by: 'organizer@example.org' }).where(eq(schema.person.source_key, HELD));
		const r = await find({ who: 'sam.held@example.org' });
		expect((r.thrown as { location: string }).location).toMatch(/^\/v\/[A-Za-z0-9_-]{40,}\?first=1$/);
	});

	test('not found: We couldn\'t find you, with Try again and the Onboarding form link', async () => {
		for (const mode of MODES) {
			await setMode(mode);
			const r = await find({ who: 'nobody@example.org' });
			expect(r.returned, mode).toMatchObject({ status: 400 });
			const body = finderHtml(await loadFinder(), returned(r));
			const t = text(body);
			expect(t, mode).toContain(WORDS.notFound);
			expect(t, mode).toContain('nobody@example.org is not on our volunteer list.');
			expect(t, mode).toContain('Check it and try again. If you are new, fill in the volunteer sign-up form first. An organizer then sends you your scheduling link.');
			const retry = elements(body, 'form').find((f) => controls(f.html).some((c) => c.text === 'Try again'));
			expect(retry?.attrs.method, mode).toBe('POST');
			const fields = Object.fromEntries(elements(retry!.html, 'input').map((i) => [i.attrs.name, i.attrs.value]));
			expect(fields, mode).toEqual({ who: 'nobody@example.org', retry: '1' });
			expect(controls(retry!.html).find((c) => c.text === 'Try again')?.attrs.type, mode).toBe('submit');
			expect(controls(body).find((c) => c.text === 'Open the volunteer sign-up form')?.attrs.href, mode).toBe(SETUP);
			expect(body, mode).toMatch(/<a [^>]*target="_blank"[^>]*rel="noopener noreferrer"[^>]*>Open the volunteer sign-up form<\/a>/);
			expect(primaries(body), mode).toBe(1);
		}
	});

	test('Try again returns the find step with what was typed, looks nothing up, and keeps it out of the address', async () => {
		const tokens = (await db.select().from(schema.token)).length;
		const r = await find({ who: 'avery@example.org', retry: '1' });
		expect(r.thrown).toBeUndefined();
		expect(returned(r)).toEqual({ screen: 'find', who: 'avery@example.org' });
		const body = finderHtml(await loadFinder(), returned(r));
		expect(text(body)).toContain(WORDS.title);
		expect(body).toMatch(/<input id="who"[^>]*value="avery@example.org"/);
		expect((await db.select().from(schema.token)).length).toBe(tokens);
		expect(Object.keys(join.actions)).toEqual(['default']);
	});

	test('a moved group with no volunteer sign-up form address points new people to its own sign-up form; a synced one says to ask', async () => {
		await db.update(schema.org).set({ setup_form_url: null }).where(eq(schema.org.id, orgId));
		await setMode('moved');
		const movedFind = finderHtml(await loadFinder(), null);
		expect(movedFind).toMatch(new RegExp(`<a [^>]*href="/join/${SLUG}/new"[^>]*>Open the volunteer sign-up form</a>`));
		expect(movedFind).not.toContain('target="_blank"');
		const moved = finderHtml(await loadFinder(), returned(await find({ who: 'nobody@example.org' })));
		expect(moved).toMatch(new RegExp(`<a [^>]*href="/join/${SLUG}/new"[^>]*>Open the volunteer sign-up form</a>`));
		await setMode('synced');
		const syncedFind = finderHtml(await loadFinder(), null);
		expect(text(syncedFind)).not.toContain('Open the volunteer sign-up form');
		const synced = text(finderHtml(await loadFinder(), returned(await find({ who: 'nobody@example.org' }))));
		expect(synced).toContain('Ask your organizer for the volunteer sign-up form.');
		expect(synced).not.toContain('Open the volunteer sign-up form');
	});

	test('an empty find asks again; an archived person is not found', async () => {
		const empty = await find({ who: '  ' });
		expect(returned<{ error: string }>(empty).error).toBe('Type your phone number or email.');
		expect(text(finderHtml(await loadFinder(), returned(empty)))).toContain(WORDS.title);
		await db.update(schema.person).set({ archived: true }).where(eq(schema.person.source_key, AVERY));
		expect(text(finderHtml(await loadFinder(), returned(await find({ who: 'avery@example.org' }))))).toContain(WORDS.notFound);
	});

	test('two people on one phone: the finder asks for a first name, names no one, and the right name opens that person', async () => {
		await db.update(schema.person).set({ phone: '2025550102' }).where(eq(schema.person.source_key, DEVON));
		await db.update(schema.person).set({ phone: '2025550102' }).where(eq(schema.person.source_key, AVERY));
		const tokens = (await db.select().from(schema.token)).length;
		const ask = await find({ who: '202-555-0102' });
		expect(returned(ask)).toEqual({ screen: 'shared', who: '202-555-0102', by: 'phone', ask: 'first', tried: false });
		const body = finderHtml(await loadFinder(), returned(ask));
		expect(text(body)).toContain('More than one person uses this number');
		expect(body).toMatch(/<input id="first"/);
		expect(body).toMatch(/<input type="hidden" name="who" value="202-555-0102"/);
		expect(text(body)).not.toMatch(/Avery|Devon/);
		expect(primaries(body)).toBe(1);
		// A name that is not one of them asks again, and still names no one.
		const wrong = await find({ who: '202-555-0102', first: 'Robin' });
		expect(returned(wrong)).toEqual({ screen: 'shared', who: '202-555-0102', by: 'phone', ask: 'first', tried: true });
		expect(text(finderHtml(await loadFinder(), returned(wrong)))).toContain('That name is not one we have for this number.');
		expect((await db.select().from(schema.token)).length).toBe(tokens);
		// The right first name, in any case, opens that person's own link.
		const right = await find({ who: '2025550102', first: '  avery ' });
		const location = (right.thrown as { location: string }).location;
		expect(location).toMatch(/^\/v\/[^/?]+\?first=1$/);
		const [person] = await db.select().from(schema.person).where(eq(schema.person.source_key, AVERY));
		const [tok] = await db.select().from(schema.token).where(eq(schema.token.token, location.split('/')[2].split('?')[0]));
		expect(tok.person_key).toBe(person.source_key);
	});

	// 2026-12-28: a second People row with an organizer's own email made the finder say "We couldn't find you".
	const SHARED = [
		{ by: 'phone', who: '202-555-0102', set: { phone: '2025550102' }, head: 'More than one person uses this number', wrong: 'That name is not one we have for this number.' },
		{ by: 'email', who: 'Home@example.org', set: { email: 'home@example.org' }, head: 'More than one person uses this email', wrong: 'That name is not one we have for this email. Type it the way you gave it to us, or use your phone number.' }
	] as const;
	const share = async (set: { phone?: string; email?: string }, devon: string, avery: string) => {
		await db.update(schema.person).set({ ...set, name: devon }).where(eq(schema.person.source_key, DEVON));
		await db.update(schema.person).set({ ...set, name: avery }).where(eq(schema.person.source_key, AVERY));
	};
	const opened = async (r: Awaited<ReturnType<typeof find>>) => {
		const token = (r.thrown as { location: string }).location.split('/')[2].split('?')[0];
		return (await db.select().from(schema.token).where(eq(schema.token.token, token)))[0].person_key;
	};

	test.each(SHARED)('two people on one $by: never "not found"; the first name opens the right page', async ({ by, who, set, head, wrong }) => {
		await share(set, 'Devon Sample', 'Avery Example');
		const ask = await find({ who });
		expect(returned(ask)).toEqual({ screen: 'shared', who, by, ask: 'first', tried: false });
		const body = finderHtml(await loadFinder(), returned(ask));
		expect(text(body)).toContain(head);
		expect(text(body)).not.toMatch(/Avery|Devon|not on our volunteer list/);
		expect(text(finderHtml(await loadFinder(), returned(await find({ who, first: 'Robin' }))))).toContain(wrong);
		expect(await opened(await find({ who, first: 'avery' }))).toBe(AVERY);
		expect(await opened(await find({ who, first: 'Devon' }))).toBe(DEVON);
	});

	test.each(SHARED)('two people on one $by with one first name: it asks for first and last, which opens the right page', async ({ by, who, set, head }) => {
		await share(set, 'Sam Sample', 'Example, Sam');
		const ask = await find({ who, first: 'Sam' });
		expect(returned(ask)).toEqual({ screen: 'shared', who, by, ask: 'full', tried: true });
		const body = finderHtml(await loadFinder(), returned(ask));
		expect(text(body)).toContain(head);
		expect(text(body)).toContain('Type your first and last name, the way you gave them to us.');
		expect(body).toMatch(/<input id="full"/);
		expect(body).not.toMatch(/<input id="first"/);
		expect(text(body)).not.toMatch(/Sample|Example,/);
		expect(primaries(body)).toBe(1);
		expect(await opened(await find({ who, full: 'sam  EXAMPLE' }))).toBe(AVERY);
		expect(await opened(await find({ who, full: 'Sam Q. Sample' }))).toBe(DEVON);
		// The whole name typed at the first step settles it at once.
		expect(await opened(await find({ who, first: 'Sam Example' }))).toBe(AVERY);
	});

	test.each(SHARED)('two people on one $by that no name tells apart: it stops and gives the contact, and makes no link', async ({ by, who, set }) => {
		await share(set, 'Sam Sample', 'Sam Sample');
		const tokens = (await db.select().from(schema.token)).length;
		for (const full of ['Sam Sample', 'Sam Nobody']) {
			const r = await find({ who, full });
			expect(returned(r)).toEqual({ screen: 'shared', who, by, ask: 'none', tried: false });
			const body = finderHtml(await loadFinder(), returned(r));
			expect(text(body)).toMatch(/We can't tell which page is yours\. Contact .+ and we'll sort it out\./);
			expect(body).not.toMatch(/id="(first|full)"/);
			expect(primaries(body)).toBe(1);
		}
		expect((await db.select().from(schema.token)).length).toBe(tokens);
	});

	test('book-first: a synced group sends a found person without the Onboarding form to their scheduling link, which shows the calendar', async () => {
		const r = await find({ who: 'devon@example.org' });
		const location = (r.thrown as { location: string }).location;
		const token = location.split('/')[2].split('?')[0];
		const data = (await own.load((await eventFor(db, orgId, { params: { token }, path: location, signedOut: true })) as never)) as Record<string, unknown>;
		expect(data).not.toHaveProperty('setupNeeded');
		const days = data.days as { date: string; state: string }[];
		expect(days.length).toBeGreaterThan(0);
		expect(days.some((d) => d.state === 'open')).toBe(true);
	});

	test('the sign-up link never creates a person or books a spot, in any mode, whatever is posted (spec 5)', async () => {
		await addHeld();
		const posts: Record<string, string | string[]>[] = [
			{ who: 'avery@example.org' },
			{ who: 'sam.held@example.org' },
			{ who: 'nobody@example.org' },
			{ who: '' },
			// What the old "Find me" and the old moved form sent, together and apart.
			{ who: 'fresh@example.org', name: 'Fresh Example', email: 'fresh@example.org', phone: '2025550177', shift: PLAZA_FRI },
			{ name: 'Fresh Example', email: 'fresh@example.org', shift: PLAZA_FRI, has: 'have' },
			{ who: '202-555-0101', shift: PLAZA_FRI },
			{ who: 'fresh@example.org', website: 'https://example.org' }
		];
		for (const mode of ['moved', 'synced', 'mirror'] as const) {
			await db.update(schema.org).set({ mode }).where(eq(schema.org.id, orgId));
			for (const form of posts) {
				const persons = await people();
				const bookings = (await db.select().from(schema.booking)).length;
				const answers = (await db.select().from(schema.signup_answer)).length;
				await find(form);
				const label = `${mode} ${JSON.stringify(form)}`;
				expect(await people(), label).toBe(persons);
				expect((await db.select().from(schema.booking)).length, label).toBe(bookings);
				expect((await db.select().from(schema.signup_answer)).length, label).toBe(answers);
			}
		}
		expect(await db.select().from(schema.person).where(eq(schema.person.email, 'fresh@example.org'))).toEqual([]);
		expect(Object.keys(join.actions)).toEqual(['default']);
	});

	test('the full sign-up form lives at /join/<slug>/new, for a moved group only', async () => {
		await setMode('moved');
		const r = await post({ name: 'Fresh Example', email: 'fresh@example.org' });
		expect((r.thrown as { location: string }).location).toMatch(new RegExp(`^/join/${SLUG}/new\\?done=`));
		expect(await db.select().from(schema.person).where(eq(schema.person.email, 'fresh@example.org'))).toHaveLength(1);
		for (const mode of ['synced', 'mirror'] as const) {
			await setMode(mode as never);
			const shut = await outcome(async () => signup.load((await eventFor(db, orgId, { params: { slug: SLUG }, path: `/join/${SLUG}/new`, signedOut: true })) as never));
			expect(shut.thrown?.status, mode).toBe(404);
			const posted = await post({ name: 'Other Example', email: 'other@example.org' });
			expect(posted.returned, mode).toMatchObject({ status: 404 });
			expect(await db.select().from(schema.person).where(eq(schema.person.email, 'other@example.org')), mode).toEqual([]);
		}
	});

	test('a mirror group\'s sign-up link is closed', async () => {
		await db.update(schema.org).set({ mode: 'mirror' }).where(eq(schema.org.id, orgId));
		const r = await outcome(async () => loadFinder());
		expect(r.thrown?.status).toBe(404);
	});

	test('nothing typed is logged', async () => {
		await addHeld();
		const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((k) => vi.spyOn(console, k).mockImplementation(() => {}));
		for (const mode of MODES) {
			await setMode(mode);
			for (const who of ['avery@example.org', '202-555-0101', 'sam.held@example.org', 'nobody@example.org', '202-555-0123']) await find({ who });
		}
		const said = JSON.stringify(spies.flatMap((s) => s.mock.calls));
		for (const typed of ['avery', '555-0101', '5550101', 'sam.held', 'nobody', '0123']) expect(said).not.toContain(typed);
	});
});

describe('the sign-up page says who it is for, lists spots, and says what happens next', () => {
	const loadAt = async (query = '') => signup.load(await eventFor(db, orgId, { params: { slug: SLUG }, path: `/join/${SLUG}/new${query}`, signedOut: true }));
	const move = () => db.update(schema.org).set({ mode: 'moved' }).where(eq(schema.org.id, orgId));

	test('a ticked place has a priority place block, starred time and group heading; an evening filter leaves no priority block or star', async () => {
		await move();
		await db.update(schema.place).set({ priority: true }).where(and(eq(schema.place.org_id, orgId), eq(schema.place.source_key, 'place:test plaza')));
		const allHtml = html(await loadAt('?when=2w'), null);
		const all = text(allHtml);
		expect(allHtml).not.toContain('priority-badge');
		expect(allHtml).toMatch(/class="[^"]*place-block[^"]*is-priority/);
		expect(allHtml).toMatch(/<span class="time-star[^"]*" aria-hidden="true">★<\/span> /);
		expect(all).toContain('priority shift');
		expect(all).toContain('★ Priority shifts: please consider these first');
		expect(all).toContain('1 place');
		expect(all).not.toContain('★ Priority shift: please consider these first.');
		const eve = html(await loadAt('?when=2w&tod=eve'), null);
		expect(eve).not.toContain('priority-badge');
		expect(eve).not.toContain('is-priority');
		expect(eve).not.toContain('time-star');
	});

	test('the sign-up page lists spots with the same filters and count', async () => {
		await move();
		const data = (await loadAt('?when=2w')) as { spots: { key: string }[]; total: number };
		const body = html(data, null);
		expect(text(body)).toContain('Pick shifts');
		expect(text(body)).toContain('You can skip this');
		for (const w of ['Next 3 days', 'This week', 'Next 2 weeks', 'Morning', 'Afternoon', 'Evening']) expect(text(body)).toContain(w);
		// Part of town gave way to Ward (2026-12-09); with no place in a ward, there is no Ward filter.
		expect(text(body)).not.toContain('Part of town');
		expect(text(body)).toContain(`Showing ${data.spots.length} of ${data.total} open shifts`);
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

	test('the Ward filter offers All and each ward with an open spot, and narrows the spots', async () => {
		await move();
		// Made-up: Test Plaza's Area is a ward; the other places name none.
		await db.update(schema.place).set({ area: 'Ward 6' }).where(and(eq(schema.place.org_id, orgId), eq(schema.place.name, 'Test Plaza')));
		const data = (await loadAt('?when=2w')) as { spots: { key: string; ward: string | null }[]; wards: string[] };
		expect(data.wards).toEqual(['Ward 6']);
		expect(data.spots.find((s) => s.key === PLAZA_FRI)?.ward).toBe('Ward 6');
		const body = html(data, null);
		expect(body).toMatch(/<button[^>]*value="ward:6"[^>]*>Ward 6<\/button>/);
		expect(body).toMatch(/<button[^>]*value="ward:"[^>]*>Any<\/button>/);
		const six = (await loadAt('?when=2w&ward=6')) as { spots: { key: string }[]; query: { ward: string | null } };
		expect(six.query.ward).toBe('Ward 6');
		expect(six.spots.map((s) => s.key)).toEqual([PLAZA_FRI]);
		const two = (await loadAt('?when=2w&ward=2')) as { spots: unknown[]; wards: string[] };
		expect(two.spots).toEqual([]);
		// The chosen ward stays a key even with nothing in it, so it reads as chosen.
		expect(two.wards).toEqual(['Ward 2', 'Ward 6']);
		// The form's filter key does the same, with the other filters kept.
		const posted = returned<{ spots: { key: string }[]; query: object }>(await post({ name: 'Rowan Placeholder', email: 'rowan@example.org', when: '2w', tod: 'am', ward: '', filter: 'ward:6' }));
		expect(posted.query).toEqual({ when: '2w', tod: 'am', ward: 'Ward 6' });
		expect(posted.spots.map((s) => s.key)).toEqual([PLAZA_FRI]);
	});

	test('a filter key submits the form: what was typed stays, the filter applies, and nothing typed goes in the address', async () => {
		await move();
		const typed = { name: 'Rowan Placeholder', email: 'rowan@example.org', phone: '2025550142', note: 'Weekends are best', area: ['Northwest', 'Southeast'], when: '2w', tod: 'any', ward: '' };
		const r = await post({ ...typed, filter: 'tod:pm' });
		expect(r.thrown).toBeUndefined();
		const got = returned<{ name: string; email: string; phone: string; note: string; areas: string[]; query: { when: string; tod: string; ward: string | null }; spots: { start: string }[]; total: number }>(r);
		expect(got).toMatchObject({ name: typed.name, email: typed.email, phone: typed.phone, note: typed.note, areas: typed.area, query: { when: '2w', tod: 'pm', ward: null } });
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
		expect(body.match(/<button[^>]*name="filter"/g)!.length).toBeGreaterThanOrEqual(7);
		expect(body).not.toMatch(/<a[^>]*href="\?when=/);
		expect(body).not.toMatch(/<a[^>]*href="\?[^"]*tod=/);
		expect(body.match(/<form /g)).toHaveLength(1);
		// The first submit key in the page is the sign-up key, so Enter in a field is a sign-up, not a filter.
		const firstSubmit = body.match(/<button[^>]*type="submit"[^>]*>/)![0];
		expect(firstSubmit).not.toContain('name="filter"');
	});

	test('a filter that matches nothing still leaves one Sign me up key', async () => {
		await move();
		const r = returned<{ spots: unknown[]; total: number; query: object }>(await post({ name: 'Rowan Placeholder', email: 'rowan@example.org', when: '2w', tod: 'any', ward: '', filter: 'tod:pm' }));
		expect(r.spots).toEqual([]);
		const body = html(await loadAt('?when=2w'), r);
		expect(text(body)).toContain('No open shifts match');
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
		const r = returned<{ spots: unknown[]; picked: string[] }>(await post({ name: 'Rowan Placeholder', email: 'rowan@example.org', when: '2w', tod: 'any', ward: '', shift: PLAZA_FRI, filter: 'tod:pm' }));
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
		const data = await signup.load(next as never);
		const body = html(data, null);
		const t = text(body);
		expect(t).toContain("You're in, Rowan");
		expect(t).toContain('Your shifts 1 shift');
		expect(t).toContain('Test Plaza');
		// A moved group's sign-up is stored as booked, so the page says Booked, as the own link does.
		expect(t).toContain('Booked');
		expect(t).not.toContain('Tentative');
		expect(t).toMatch(/\d+ of \d+ volunteers booked/);
		expect(t).toContain('What happens next');
		expect(t).toContain("Our emails come from a JainForDC.com address. Check your spam folder if you don't see your scheduling link or shift emails.");
		const steps = body.match(/<ol class="steps[^"]*">([\s\S]*?)<\/ol>/)![1];
		expect(steps.match(/<li>/g)).toHaveLength(4);
		for (const w of ['Today or tomorrow:', 'Two days before each shift:', 'Before your first shift:', 'Plans change?']) expect(steps).toContain(w);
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

});

describe('the sign-up page: filters without a name, more days, overlaps and the first name', () => {
	const move = () => db.update(schema.org).set({ mode: 'moved' }).where(eq(schema.org.id, orgId));
	const loadAt = async (query = '') => signup.load(await eventFor(db, orgId, { params: { slug: SLUG }, path: `/join/${SLUG}/new${query}`, signedOut: true }));
	const CLASH = 'shift:clash-fri';
	const addClash = () =>
		db.insert(schema.shift).values({ org_id: orgId, source_key: CLASH, source_row: 0, place_key: 'place:example market', date: '2025-12-05', start_time: '12:00', end_time: '15:00', spots: 3 });

	test('every filter key skips the browser checks, so a filter works before a name is typed', async () => {
		await move();
		await db.update(schema.place).set({ area: 'Ward 6' }).where(and(eq(schema.place.org_id, orgId), eq(schema.place.name, 'Test Plaza')));
		const body = html(await loadAt('?when=2w'), null);
		const keys = body.match(/<button[^>]*name="filter"[^>]*>/g)!;
		// When 3, Time of day 4, Ward 2 (All, Ward 6).
		expect(keys.length).toBeGreaterThanOrEqual(9);
		expect(keys.some((k) => k.includes('value="ward:6"'))).toBe(true);
		for (const k of keys) expect(k, k).toContain('formnovalidate');
	});

	test('a filter post with no name and half an email is handled as a filter', async () => {
		await move();
		const r = await post({ name: '', email: 'half@', when: '2w', tod: 'any', ward: '', filter: 'tod:am' });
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
		const typed = { name: 'Rowan Placeholder', email: 'rowan@example.org', phone: '2025550142', note: 'Weekends are best', area: ['Northwest'], when: '3d', tod: 'any', ward: '' };
		const r = returned<{ name: string; email: string; query: { when: string }; picked: string[]; areas: string[] }>(await post({ ...typed, shift: PLAZA_FRI, filter: 'when:week' }));
		expect(r).toMatchObject({ name: typed.name, email: typed.email, query: { when: 'week' }, picked: [PLAZA_FRI], areas: ['Northwest'] });
		expect((await db.select().from(schema.booking).where(eq(schema.booking.source, 'signup'))).length).toBe(0);
	});

	const note = (r: Awaited<ReturnType<typeof post>>, e: { cookies: ReturnType<typeof jar> }) => ({ location: (r.thrown as { location: string }).location, e });
	const signedUp = async (form: Record<string, string | string[]>) => {
		const e = (await eventFor(db, orgId, { params: { slug: SLUG }, path: `/join/${SLUG}/new`, form, signedOut: true })) as unknown as { cookies: ReturnType<typeof jar> };
		const r = await outcome(async () => signup.actions.default(e as never));
		return note(r, e);
	};
	const landing = async (s: { location: string; e: { cookies: ReturnType<typeof jar> } }) => {
		const url = new URL(s.location, 'http://localhost');
		const l = (await eventFor(db, orgId, { params: { slug: SLUG }, path: `${url.pathname}${url.search}`, signedOut: true })) as unknown as { cookies: ReturnType<typeof jar> };
		l.cookies = s.e.cookies;
		return (await signup.load(l as never)) as { notes: string[]; first: string };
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
		const source = readFileSync(new URL('../../src/routes/(public)/join/[slug]/new/+page.svelte', import.meta.url), 'utf8');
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
	const loadAt = async (query = '') => signup.load(await eventFor(db, orgId, { params: { slug: SLUG }, path: `/join/${SLUG}/new${query}`, signedOut: true }));
	const signUp = async (form: Record<string, string | string[]>) => {
		const e = (await eventFor(db, orgId, { params: { slug: SLUG }, path: `/join/${SLUG}/new`, form, signedOut: true })) as unknown as { cookies: ReturnType<typeof jar> };
		const r = await outcome(async () => signup.actions.default(e as never));
		const url = new URL((r.thrown as { location: string }).location, 'http://localhost');
		const l = (await eventFor(db, orgId, { params: { slug: SLUG }, path: `${url.pathname}${url.search}`, signedOut: true })) as unknown as { cookies: ReturnType<typeof jar> };
		l.cookies = e.cookies;
		return { data: (await signup.load(l as never)) as never, location: url };
	};
	const plans = () => db.select().from(schema.sheet_plan);
	const MARKET_SAT = 'shift:market-tue';

	test('the moved sign-up saves one sheets answer for every spot picked', async () => {
		await move();
		const extra = 'shift:second-fri';
		await db.insert(schema.shift).values({ org_id: orgId, source_key: extra, source_row: 0, place_key: 'place:example market', date: '2025-12-08', start_time: '09:00', end_time: '12:00', spots: 3 });
		const body = text(html(await loadAt('?when=2w'), null));
		expect(body).toContain('Petition sheets (if you picked a shift)');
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
		expect(body).toContain('Petition sheets (if you picked a shift)');
		expect(body).not.toContain("I'll print my own");
		const off = await signUp({ name: 'Rowan Placeholder', email: 'rowan@example.org', shift: PLAZA_FRI });
		expect(await plans()).toHaveLength(0);
		expect(text(html(off.data, null))).toContain('Before your first shift:');
	});

	test('with the petition off the page asks nothing about sheets', async () => {
		await db.update(schema.org).set({ mode: 'moved' }).where(eq(schema.org.id, orgId));
		expect(text(html(await loadAt('?when=2w'), null))).not.toContain('Petition sheets');
		await signUp({ name: 'Rowan Placeholder', email: 'rowan@example.org', shift: PLAZA_FRI, has: 'have' });
		expect(await plans()).toHaveLength(0);
	});

	test('no sheets asked for online in the last hour before the shift; own sheets still book (B2)', async () => {
		await move();
		// Test Plaza on Friday starts at 11 am in New York (16:00Z): 30 minutes to go.
		vi.setSystemTime(new Date('2025-12-05T15:30:00Z'));
		const before = (await db.select().from(schema.booking)).length;
		const form = { name: 'Rowan Placeholder', email: 'rowan@example.org', shift: PLAZA_FRI, has: 'dropoff', sheets: '4' };
		const e = await eventFor(db, orgId, { params: { slug: SLUG }, path: `/join/${SLUG}/new`, form, signedOut: true });
		const late = await outcome(async () => signup.actions.default(e as never));
		expect(late.thrown).toBeUndefined();
		expect(JSON.stringify(late)).toContain('starts within the hour');
		expect(await plans()).toEqual([]);
		expect((await db.select().from(schema.booking)).length).toBe(before);
		// With their own sheets, the same shift still books here.
		const own = await signUp({ name: 'Rowan Placeholder', email: 'rowan@example.org', shift: PLAZA_FRI, has: 'have' });
		expect(own.location.pathname).toContain('/new');
		expect((await db.select().from(schema.booking)).length).toBe(before + 1);
	});

	test('the form has no address box, and a new person\'s posted address is ignored (Dec 8)', async () => {
		await move();
		const body = html(await loadAt('?when=2w'), null);
		expect(text(body)).toContain('I will need them dropped off');
		expect(body).not.toMatch(/name="address"/);
		expect(text(body)).not.toContain('what is your address');
		const s = await signUp({ name: 'Rowan Placeholder', email: 'rowan@example.org', shift: PLAZA_FRI, has: 'dropoff', sheets: '30', address: '12 Sample St NE' });
		// Saved as a drop-off with no address, as if the box were left empty: the organizer sets it by phone.
		expect(await plans()).toMatchObject([{ has: 'dropoff', sheets: 30, deliver_to: null }]);
		for (const table of [schema.sheet_run, schema.sheet_request, schema.person, schema.signup_answer]) {
			expect(JSON.stringify(await db.select().from(table))).not.toContain('Sample St');
		}
		expect(text(html(s.data, null))).toContain("You'll hear from us soon to schedule drop-off.");
		expect(text(html(await loadAt('?when=2w'), null))).toContain('I will need them dropped off');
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

});

describe('the sign-up form asks the buddy question (Dec 8)', () => {
	const move = () => db.update(schema.org).set({ mode: 'moved' }).where(eq(schema.org.id, orgId));
	const loadAt = async (query = '') => signup.load(await eventFor(db, orgId, { params: { slug: SLUG }, path: `/join/${SLUG}/new${query}`, signedOut: true }));
	const signUp = async (form: Record<string, string | string[]>) => {
		const e = (await eventFor(db, orgId, { params: { slug: SLUG }, path: `/join/${SLUG}/new`, form, signedOut: true })) as unknown as { cookies: ReturnType<typeof jar> };
		const r = await outcome(async () => signup.actions.default(e as never));
		const url = new URL((r.thrown as { location: string }).location, 'http://localhost');
		const l = (await eventFor(db, orgId, { params: { slug: SLUG }, path: `${url.pathname}${url.search}`, signedOut: true })) as unknown as { cookies: ReturnType<typeof jar> };
		l.cookies = e.cookies;
		return (await signup.load(l as never)) as { buddy: string | null };
	};
	const personOf = async (email: string) => (await db.select().from(schema.person).where(eq(schema.person.email, email)))[0];
	const bookingOf = async (key: string) =>
		(await db.select().from(schema.booking).where(and(eq(schema.booking.person_key, key), eq(schema.booking.shift_key, PLAZA_FRI))))[0];

	test('the form shows the buddy question with no name box (Dom, 2026-12-09), in the sign-up form', async () => {
		await move();
		const body = html(await loadAt('?when=2w'), null);
		expect(text(body)).toContain('Would you like to request a buddy?');
		expect(text(body)).not.toContain('Anyone in mind?');
		expect(body).toMatch(/<input[^>]*name="buddy" value="yes"[^>]*form="join-form"/);
		expect(body).toMatch(/<input[^>]*name="buddy" value="no"[^>]*form="join-form"/);
		expect(body).toMatch(/for="buddy-yes">Yes<\/label>/);
		expect(body).toMatch(/for="buddy-no">No<\/label>/);
		expect(body).not.toContain('Wants Buddy');
		expect(body).not.toContain('No Buddy Wanted');
		expect(body).not.toMatch(/name="mate"/);
		expect(body).not.toMatch(/name="buddy"[^>]*checked/);
		expect(primaries(body)).toBe(1);
	});

	test('Yes, No, and no answer; a posted name is ignored', async () => {
		await move();
		const yes = await signUp({ name: 'Rowan Placeholder', email: 'rowan@example.org', shift: PLAZA_FRI, buddy: 'yes', mate: 'Sammy S.' });
		const rowan = await personOf('rowan@example.org');
		expect(rowan.wants_buddy).toBe(true);
		expect((await bookingOf(rowan.source_key)).wants_buddy).toBe(true);
		expect(rowan.requested_buddy).toBeNull();
		expect(yes.buddy).toBe("Thanks. You requested a buddy. If we find one, we'll let you know!");
		const no = await signUp({ name: 'Sky Example', email: 'sky@example.org', shift: PLAZA_FRI, buddy: 'no', mate: 'Ignored Name' });
		const sky = await personOf('sky@example.org');
		expect(sky.wants_buddy).toBe(false);
		expect((await bookingOf(sky.source_key)).wants_buddy).toBe(false);
		expect(sky.requested_buddy).toBeNull();
		expect(no.buddy).toBeNull();
		const none = await signUp({ name: 'Quinn Example', email: 'quinn@example.org', shift: PLAZA_FRI });
		const quinn = await personOf('quinn@example.org');
		expect(quinn.wants_buddy).toBeNull();
		expect((await bookingOf(quinn.source_key)).wants_buddy).toBeNull();
		expect(none.buddy).toBeNull();
	});

	test('with no spot booked nothing is saved for it', async () => {
		await move();
		const data = await signUp({ name: 'Rowan Placeholder', email: 'rowan@example.org', buddy: 'yes', mate: 'Sammy S.' });
		const rowan = await personOf('rowan@example.org');
		expect(rowan.wants_buddy).toBeNull();
		expect(rowan.requested_buddy).toBeNull();
		expect(data.buddy).toBeNull();
	});

	test('an error or a filter keeps the buddy answer', async () => {
		await move();
		const failed = returned<{ error: string; buddy: string }>(await post({ name: '', email: 'rowan@example.org', shift: PLAZA_FRI, buddy: 'yes' }));
		expect(failed).toMatchObject({ error: 'Write your name.', buddy: 'yes' });
		const body = html(await loadAt('?when=2w'), failed);
		expect(body).toMatch(/<input[^>]*name="buddy" value="yes"[^>]*checked/);
		const filtered = returned<{ buddy: string }>(await post({ name: 'Rowan Placeholder', email: 'rowan@example.org', buddy: 'no', when: '2w', tod: 'any', ward: '', filter: 'tod:am' }));
		expect(filtered).toMatchObject({ buddy: 'no' });
		expect(html(await loadAt('?when=2w'), { ...filtered, filtered: true })).toMatch(/<input[^>]*name="buddy" value="no"[^>]*checked/);
		expect((await db.select().from(schema.booking).where(eq(schema.booking.source, 'signup'))).length).toBe(0);
	});
});

describe('What to do when you collect signatures, on the sign-up link (Dom, 2026-12-29)', () => {
	beforeEach(async () => {
		await db.update(schema.org).set({ petition_on: true }).where(eq(schema.org.id, orgId));
	});
	test('the find step shows it at the foot with no sign-in, and one line near the top jumps to it', async () => {
		const body = finderHtml(await loadFinder(), null);
		expect(elements(body, 'section').filter((s) => s.attrs.id === COLLECTING_ID)).toHaveLength(1);
		const jumps = elements(body, 'a').filter((a) => a.attrs.href === `#${COLLECTING_ID}`);
		expect(jumps).toHaveLength(1);
		// The line is above the field; the instructions are below everything the finder needs.
		expect(body.indexOf(`href="#${COLLECTING_ID}"`)).toBeLessThan(body.indexOf('id="who"'));
		expect(body.indexOf(`id="${COLLECTING_ID}"`)).toBeGreaterThan(body.indexOf('Open the volunteer sign-up form'));
		expect(primaries(body)).toBe(1);
	});

	test("the campaign's website shows only to a group whose contact is at that address", async () => {
		const words = async () => elements(finderHtml(await loadFinder(), null), 'section').find((s) => s.attrs.id === COLLECTING_ID)!.text;
		expect(await words()).toContain('Website URLs: https://JainForDC.com and https://DCBOE.org (Board of Elections)');
		await db.update(schema.org).set({ contact_name: 'Sam Example', contact_email: 'sam@example.com' }).where(eq(schema.org.id, orgId));
		expect(await words()).toContain('Website URL: https://DCBOE.org (Board of Elections)');
		expect(await words()).not.toContain('JainForDC');
	});

	test("the find form names its own address, so an email link's # is not carried to the person's page", async () => {
		const body = finderHtml(await loadFinder(), null);
		const find = elements(body, 'form').find((f) => (f.attrs.class ?? '').includes('find'));
		expect(find?.attrs.action).toBe(`/join/${SLUG}`);
	});

	test('the screens after the find step, and a group with the petition off, do not show it', async () => {
		const missed = finderHtml(await loadFinder(), returned(await find({ who: 'nobody@example.org' })));
		expect(missed).not.toContain(COLLECTING_ID);
		await db.update(schema.org).set({ petition_on: false }).where(eq(schema.org.id, orgId));
		expect(finderHtml(await loadFinder(), null)).not.toContain(COLLECTING_ID);
	});
});
